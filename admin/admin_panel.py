import json
import os
import sys
import time
import threading
from functools import wraps
from typing import Any, Dict, List, Optional
from concurrent.futures import ThreadPoolExecutor, as_completed

from flask import Blueprint, Response, current_app, jsonify, request, session
from openai import OpenAI

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.dirname(BASE_DIR)
if PROJECT_ROOT not in sys.path:
    sys.path.insert(0, PROJECT_ROOT)
if BASE_DIR not in sys.path:
    sys.path.insert(0, BASE_DIR)

from retriever import LeetCodeRetriever
from app_pregenerator.batch_generator import build_client as build_batch_client, generate_full_problem_pipeline
from generator_kit import generate_cases
from admin import bank_store
from app_pregenerator.homework_pregenerator import (
    DEFAULT_API_KEY,
    DEFAULT_BASE_URL,
    DEFAULT_MODEL,
    build_core_messages,
    build_framework_prompt,
    build_pseudocode_messages,
    build_standard_answer_prompt,
    build_thought_messages,
    extract_leaf_nodes_from_framework,
    format_leaf_nodes_for_prompt,
    load_homework_data,
    redact_standard_answer_for_completion,
)

admin_bp = Blueprint("admin_panel", __name__)

ADMIN_SETTINGS_PATH = os.path.join(BASE_DIR, "admin_settings.json")
BATCH_JOBS_PATH = os.path.join(BASE_DIR, "admin_batch_jobs.json")
LOCAL_APP_PREGENERATOR_DIR = os.path.join(PROJECT_ROOT, "app_pregenerator")
ADMIN_DATA_DIR = str(bank_store.DATA_DIR)
KNOWLEDGE_BANK_PATH = str(bank_store.db_path())
HOMEWORK_BANK_PATH = str(bank_store.db_path())
LEETCODE_DB_PATH = os.path.join(PROJECT_ROOT, "leetcode_db.json")

bank_store.init_from_legacy_json(force=False)
TOPIC_TO_LEETCODE = {
    '栈': 'Stack',
    '队列': 'Queue',
    '数组': 'Array',
    '链表': 'Linked List',
    '哈希表': 'Hash Table',
    '散列表': 'Hash Table',
    '堆': 'Heap (Priority Queue)',
    '优先队列': 'Heap (Priority Queue)',
    '树': 'Tree',
    '二叉树': 'Binary Tree',
    '二叉搜索树': 'Binary Search Tree',
    '图': 'Graph',
    'DFS': 'Depth-First Search',
    'BFS': 'Breadth-First Search',
    '最短路': 'Shortest Path',
    '最小生成树': 'Minimum Spanning Tree',
    '拓扑排序': 'Topological Sort',
    '排序': 'Sorting',
    '查找': 'Binary Search',
    '动态规划': 'Dynamic Programming',
    '贪心': 'Greedy',
    '回溯': 'Backtracking',
    '递归': 'Recursion'
}

KNOWLEDGE_TOPIC_ORDER = [
    '数组', '队列', '栈', '链表', '哈希表', '散列表', '堆', '优先队列',
    '树', '二叉树', '二叉搜索树', 'AVL', '红黑树', 'B树', '字典树', 'Trie',
    '图', 'DFS', 'BFS', '最短路', '最小生成树', '拓扑排序',
    '排序', '查找', '动态规划', '贪心', '回溯', '递归'
]

DIFF_MAP = {
    '简单': 'Easy',
    '中等': 'Medium',
    '困难': 'Hard'
}

BATCH_STATE = {
    "current_job_id": None,
    "jobs": [],
    "logs": {},
    "lock": threading.Lock(),
}
BANK_LOCK = threading.Lock()

DEFAULT_TESTCASE_COUNT = 6
DEFAULT_JOB_RETRIES = 3


def default_admin_settings() -> Dict[str, Any]:
    return {
        "admin_password": os.getenv("ADMIN_PASSWORD", "zgl666"),
        "llm": {
            "base_url": os.getenv("AKR_BASE_URL", DEFAULT_BASE_URL),
            "api_key": os.getenv("AKR_API_KEY", DEFAULT_API_KEY),
            "model": os.getenv("ADMIN_MODEL", DEFAULT_MODEL),
        }
    }


def load_json_file(path: str, fallback):
    if not os.path.exists(path):
        return fallback
    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return fallback


def save_json_file(path: str, data: Any) -> None:
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)


def load_jobs() -> List[Dict[str, Any]]:
    jobs = bank_store.load_jobs()
    if jobs:
        return jobs
    legacy = load_json_file(BATCH_JOBS_PATH, [])
    for job in legacy if isinstance(legacy, list) else []:
        bank_store.save_job(job)
    return bank_store.load_jobs()


def persist_jobs() -> None:
    for job in BATCH_STATE["jobs"]:
        bank_store.save_job(job)


def load_admin_settings() -> Dict[str, Any]:
    legacy = load_json_file(ADMIN_SETTINGS_PATH, default_admin_settings())
    settings = bank_store.load_setting("admin_settings", legacy)
    merged = default_admin_settings()
    merged.update({k: v for k, v in settings.items() if k != "llm"})
    merged["llm"].update(settings.get("llm", {}))
    return merged


def save_admin_settings(settings: Dict[str, Any]) -> None:
    current = load_admin_settings()
    current["admin_password"] = settings.get("admin_password", current["admin_password"])
    current["llm"].update(settings.get("llm", {}))
    bank_store.save_setting("admin_settings", current)


def append_job_log(job_id: str, message: str) -> None:
    timestamp = time.strftime("%H:%M:%S")
    line = f"[{timestamp}] {message}"
    bank_store.append_job_log(job_id, message)
    with BATCH_STATE["lock"]:
        logs = BATCH_STATE["logs"].setdefault(job_id, [])
        logs.append(line)
        BATCH_STATE["logs"][job_id] = logs[-300:]


def get_job(job_id: str) -> Optional[Dict[str, Any]]:
    for job in BATCH_STATE["jobs"]:
        if job.get("id") == job_id:
            return job
    return None


def update_job(job_id: str, **fields) -> Optional[Dict[str, Any]]:
    with BATCH_STATE["lock"]:
        job = get_job(job_id)
        if not job:
            return None
        job.update(fields)
        persist_jobs()
        return job


class JobCancelled(RuntimeError):
    pass


def is_job_cancelled(job_id: str) -> bool:
    job = get_job(job_id)
    return bool(job and job.get("cancel_requested"))


def check_job_cancelled(job_id: str) -> None:
    if is_job_cancelled(job_id):
        raise JobCancelled("任务已被手动取消")


def serialize_job(job: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "id": job.get("id"),
        "type": job.get("type"),
        "scope": job.get("scope"),
        "status": job.get("status"),
        "created_at": job.get("created_at"),
        "started_at": job.get("started_at"),
        "finished_at": job.get("finished_at"),
        "total": job.get("total", 0),
        "completed": job.get("completed", 0),
        "failed": job.get("failed", 0),
        "cancel_requested": bool(job.get("cancel_requested")),
        "meta": job.get("meta", {}),
    }


def summarize_job_meta(job: Dict[str, Any]) -> str:
    meta = job.get("meta", {})
    if job.get("type") == "knowledge_batch":
        return f"{meta.get('topic','')} / {meta.get('difficulty','')} / 目标 {meta.get('target_count',0)} 道"
    if job.get("type") == "knowledge_multi_default_plan":
        topics = meta.get("topics", [])
        topic_text = "、".join(topics[:5]) + ("..." if len(topics) > 5 else "")
        return f"多知识点默认配额 / {len(topics)} 个知识点 / {topic_text}"
    if job.get("type") in {"knowledge_testcase_single", "knowledge_testcase_batch"}:
        return f"{meta.get('topic','全部')} / {meta.get('difficulty','全部难度')} / 补测试点 {meta.get('target_count', meta.get('item_count', 0))} 道"
    if job.get("type") == "homework_batch":
        items = meta.get("items", [])
        grouped: Dict[str, List[int]] = {}
        for item in items:
            grouped.setdefault(item.get("homework_key", ""), []).append(int(item.get("problem_index", 0)) + 1)
        parts = []
        for key, nums in grouped.items():
            nums.sort()
            parts.append(f"{key}: 第{', '.join(map(str, nums))}题")
        return "；".join(parts)
    return ""


def create_job(job_type: str, scope: str, total: int, meta: Dict[str, Any]) -> Dict[str, Any]:
    job = {
        "id": f"job_{int(time.time() * 1000)}",
        "type": job_type,
        "scope": scope,
        "status": "queued",
        "created_at": time.strftime("%Y-%m-%d %H:%M:%S"),
        "started_at": None,
        "finished_at": None,
        "total": total,
        "completed": 0,
        "failed": 0,
        "cancel_requested": False,
        "meta": meta,
    }
    with BATCH_STATE["lock"]:
        BATCH_STATE["jobs"].insert(0, job)
        persist_jobs()
    append_job_log(job["id"], f"任务已创建：{scope}")
    return job


def bootstrap_batch_state() -> None:
    jobs = load_jobs()
    BATCH_STATE["jobs"] = jobs if isinstance(jobs, list) else []
    for job in BATCH_STATE["jobs"]:
        if job.get("status") in {"running", "queued"}:
            job["status"] = "interrupted"
            job["finished_at"] = time.strftime("%Y-%m-%d %H:%M:%S")
            BATCH_STATE["logs"].setdefault(job.get("id", ""), []).append(
                f"[{time.strftime('%H:%M:%S')}] 进程重启，任务状态已恢复为 interrupted"
            )
    for job in BATCH_STATE["jobs"]:
        BATCH_STATE["logs"].setdefault(job.get("id", ""), [])
    persist_jobs()
    # 进程重启后不恢复运行中的任务，只保留历史
    BATCH_STATE["current_job_id"] = None


def admin_required(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        if not session.get("admin_authenticated"):
            return jsonify({"error": "未登录"}), 401
        return fn(*args, **kwargs)
    return wrapper


def mask_api_key(api_key: str) -> str:
    if not api_key:
        return ""
    if len(api_key) <= 8:
        return "*" * len(api_key)
    return api_key[:4] + "*" * (len(api_key) - 8) + api_key[-4:]


def build_client_and_model() -> tuple[OpenAI, str]:
    settings = load_admin_settings()
    llm = settings["llm"]
    base_url = (llm.get("base_url") or "").strip()
    api_key = (llm.get("api_key") or "").strip()
    model = (llm.get("model") or "").strip()
    if not base_url.startswith(("http://", "https://")):
        raise ValueError("Base URL 必须以 http:// 或 https:// 开头")
    if not api_key:
        raise ValueError("API Key 不能为空")
    if not model:
        raise ValueError("Model 不能为空")
    client = OpenAI(api_key=api_key, base_url=base_url)
    return client, llm["model"]


def call_llm(messages: List[Dict[str, str]], temperature: float = 0.6, timeout: int = 120) -> str:
    client, model = build_client_and_model()
    response = client.chat.completions.create(
        model=model,
        messages=messages,
        temperature=temperature,
        timeout=timeout,
        stream=True,
    )
    parts = []
    for chunk in response:
        if not getattr(chunk, "choices", None):
            continue
        delta = getattr(chunk.choices[0], "delta", None)
        if not delta:
            continue
        piece = getattr(delta, "content", None)
        if piece:
            parts.append(piece)
    content = "".join(parts).strip()
    if content:
        return content
    raise ValueError("LLM流式返回成功但正文为空（delta.content 为空）")


def test_llm_connection() -> Dict[str, Any]:
    client, model = build_client_and_model()
    response = client.chat.completions.create(
        model=model,
        messages=[{"role": "user", "content": "请只回答 OK"}],
        temperature=0,
        timeout=60,
        stream=True,
    )
    parts = []
    finish_reason = None
    chunk_count = 0
    for chunk in response:
        chunk_count += 1
        if not getattr(chunk, "choices", None):
            continue
        choice = chunk.choices[0]
        if getattr(choice, "finish_reason", None):
            finish_reason = choice.finish_reason
        delta = getattr(choice, "delta", None)
        if not delta:
            continue
        piece = getattr(delta, "content", None)
        if piece:
            parts.append(piece)
    usable_text = "".join(parts).strip()

    return {
        "model": model,
        "finish_reason": finish_reason,
        "content": usable_text or None,
        "reasoning_content": None,
        "usable_text": usable_text,
        "usage": None,
        "chunk_count": chunk_count,
    }


def get_generator_llm_config() -> Dict[str, Any]:
    settings = load_admin_settings()
    llm = settings["llm"]
    return {
        "api_key": (llm.get("api_key") or "").strip(),
        "base_url": (llm.get("base_url") or "").strip(),
        "model": (llm.get("model") or "").strip(),
        "timeout": 120,
        "max_retries": DEFAULT_JOB_RETRIES,
    }


def load_knowledge_bank() -> List[Dict[str, Any]]:
    return bank_store.list_problems(source_type="knowledge")


def save_knowledge_bank(items: List[Dict[str, Any]]) -> None:
    for item in items:
        bank_store.upsert_problem(item, source_type="knowledge")


def normalize_test_cases(test_cases: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    normalized = []
    for idx, case in enumerate(test_cases or [], start=1):
        if not isinstance(case, dict):
            continue
        input_data = case.get("input", "")
        output_data = case.get("output", case.get("expected_output", ""))
        if input_data is None or output_data is None:
            continue
        normalized.append({
            "index": case.get("index", idx),
            "input": str(input_data),
            "output": str(output_data),
            "description": case.get("description", ""),
        })
    return normalized


def ensure_knowledge_item_test_cases(item: Dict[str, Any], force: bool = False, logger=None) -> Dict[str, Any]:
    existing = normalize_test_cases(item.get("test_cases", []))
    if existing and not force:
        item["test_cases"] = existing
        item["evaluation_mode"] = item.get("evaluation_mode") or "testcase"
        return item

    problem_text = (item.get("problem") or "").strip()
    if not problem_text:
        raise ValueError("题面为空，无法生成测试点")

    if logger:
        logger("开始生成测试点")
    test_cases = normalize_test_cases(
        generate_cases(
            problem_text,
            count=DEFAULT_TESTCASE_COUNT,
            llm_config=get_generator_llm_config()
        )
    )
    if not test_cases:
        raise ValueError("测试点生成结果为空")

    item["test_cases"] = test_cases
    item["evaluation_mode"] = "testcase"
    item["test_case_generated_at"] = time.strftime("%Y-%m-%d %H:%M:%S")
    if logger:
        logger(f"测试点生成完成，共 {len(test_cases)} 个")
    return item


def load_homework_bank() -> List[Dict[str, Any]]:
    return bank_store.list_homework_generated()


def save_homework_bank(items: List[Dict[str, Any]]) -> None:
    for item in items:
        bank_store.upsert_problem(item, source_type="homework")


def find_knowledge_item(item_id: str) -> Optional[Dict[str, Any]]:
    return bank_store.get_problem(item_id)


def upsert_knowledge_item(new_item: Dict[str, Any]) -> Dict[str, Any]:
    with BANK_LOCK:
        return bank_store.upsert_problem(new_item, source_type="knowledge")


def find_homework_item(homework_key: str, problem_index: int) -> Optional[Dict[str, Any]]:
    return bank_store.get_homework_problem(homework_key, int(problem_index))


def upsert_homework_item(new_item: Dict[str, Any]) -> Dict[str, Any]:
    with BANK_LOCK:
        return bank_store.upsert_problem(new_item, source_type="homework")


def build_knowledge_prompt(topic: str, difficulty: str, seed: Optional[Dict[str, Any]]) -> str:
    seed_context = ""
    if seed:
        seed_context = (
            f"【参考种子题目】\n"
            f"标题：{seed.get('title','')}\n"
            f"描述：{seed.get('content','')}\n"
            f"要求：请围绕其核心机制改写，不要照抄。"
        )

    return f"""你是一名专业的C语言数据结构与算法出题专家。请生成一道关于【{topic}】的【{difficulty}】难度编程题，并提供参考代码。

{seed_context}

输出要求：
1. 只输出 JSON
2. JSON 包含 `problem` 和 `standard_answer`
3. `problem` 为 Markdown 题面
4. `standard_answer` 为完整、可运行、带必要注释的 C 代码
"""


def generate_knowledge_pipeline(topic: str, difficulty: str, logger=None) -> Dict[str, Any]:
    retriever = LeetCodeRetriever(LEETCODE_DB_PATH)
    settings = load_admin_settings()
    llm = settings["llm"]
    client = build_batch_client(api_key=llm["api_key"], base_url=llm["base_url"])
    result = generate_full_problem_pipeline(
        retriever=retriever,
        topic=topic,
        difficulty=difficulty,
        client_instance=client,
        model_name=llm["model"],
        logger=logger,
    )
    if not result:
        raise ValueError("知识点题目生成失败，请检查模型配置或稍后重试")
    result["id"] = f"{topic}_{difficulty}_{int(time.time()*1000)}"
    return result


def generate_homework_pipeline(homework_key: str, problem_index: int, logger=None) -> Dict[str, Any]:
    homework_data = load_homework_data()
    homework_info = homework_data[homework_key]
    problem = homework_info["problems"][problem_index]
    problem_text = problem["description"]
    if logger:
        logger(f"开始生成作业题：{homework_key} / 第{problem_index + 1}题 / {problem.get('title','')}")

    if logger:
        logger("开始生成标准答案")
    standard_answer = call_llm([{"role": "user", "content": build_standard_answer_prompt(problem_text)}])
    if logger:
        logger("标准答案生成完成，开始生成思路")
    thought = call_llm(build_thought_messages(problem_text, standard_answer))
    if logger:
        logger("思路生成完成，开始生成代码框架")
    framework = call_llm([{"role": "user", "content": build_framework_prompt(problem_text, standard_answer, thought)}])
    helpers = {
        "extract_leaf_nodes_from_framework": extract_leaf_nodes_from_framework,
        "format_leaf_nodes_for_prompt": format_leaf_nodes_for_prompt,
        "redact_standard_answer": redact_standard_answer_for_completion,
    }
    if logger:
        logger("代码框架生成完成，开始生成伪代码")
    pseudocode = call_llm(build_pseudocode_messages(problem_text, standard_answer, thought, framework, helpers))
    if logger:
        logger("伪代码生成完成，开始生成代码补全")
    core = call_llm(build_core_messages(problem_text, standard_answer, thought, framework, pseudocode, helpers))
    if logger:
        logger("代码补全生成完成")

    return {
        "homework_key": homework_key,
        "homework_name": homework_info.get("name", homework_key),
        "problem_index": problem_index,
        "title": problem.get("title", ""),
        "problem": problem_text,
        "standard_answer": standard_answer,
        "modules": {
            "思路": thought,
            "框架": framework,
            "伪代码": pseudocode,
            "核心语句": core,
        },
        "generated_at": time.strftime("%Y-%m-%d %H:%M:%S"),
    }


def run_batch_job(job: Dict[str, Any], runner):
    job_id = job["id"]

    def _target():
        with BATCH_STATE["lock"]:
            BATCH_STATE["current_job_id"] = job_id
        update_job(job_id, status="running", started_at=time.strftime("%Y-%m-%d %H:%M:%S"))
        append_job_log(job_id, "任务开始执行")
        try:
            runner(job_id)
            job = get_job(job_id)
            if job and job.get("status") == "cancelled":
                append_job_log(job_id, "任务已取消")
            else:
                update_job(job_id, status="completed", finished_at=time.strftime("%Y-%m-%d %H:%M:%S"))
                append_job_log(job_id, "任务执行完成")
        except JobCancelled as e:
            update_job(job_id, status="cancelled", finished_at=time.strftime("%Y-%m-%d %H:%M:%S"))
            append_job_log(job_id, str(e))
        except Exception as e:
            update_job(job_id, status="failed", finished_at=time.strftime("%Y-%m-%d %H:%M:%S"))
            append_job_log(job_id, f"任务失败：{e}")
        finally:
            with BATCH_STATE["lock"]:
                if BATCH_STATE["current_job_id"] == job_id:
                    BATCH_STATE["current_job_id"] = None

    thread = threading.Thread(target=_target, daemon=True)
    thread.start()


def run_with_retry(job_id: str, action_name: str, func, retries: int = DEFAULT_JOB_RETRIES):
    last_error = None
    for attempt in range(1, retries + 1):
        check_job_cancelled(job_id)
        try:
            if attempt > 1:
                append_job_log(job_id, f"{action_name} 第 {attempt}/{retries} 次尝试")
            return func()
        except Exception as e:
            check_job_cancelled(job_id)
            last_error = e
            append_job_log(job_id, f"{action_name} 失败：{e}")
            if attempt < retries:
                time.sleep(min(2 * attempt, 6))
    raise RuntimeError(f"{action_name} 连续失败 {retries} 次：{last_error}")


DEFAULT_KNOWLEDGE_PLAN = {"简单": 30, "中等": 20, "困难": 10}


def normalize_workers(value: Any) -> int:
    workers = int(value or 1)
    if workers <= 0:
        raise ValueError("workers 必须大于 0")
    return workers


def normalize_topic_list(value: Any) -> List[str]:
    if isinstance(value, str):
        raw_topics = [x.strip() for x in value.replace("，", ",").split(",")]
    elif isinstance(value, list):
        raw_topics = [str(x).strip() for x in value]
    else:
        raw_topics = []
    topics: List[str] = []
    seen = set()
    for topic in raw_topics:
        if not topic or topic in seen:
            continue
        topics.append(topic)
        seen.add(topic)
    return topics


def run_knowledge_item_generation(job_id: str, topic: str, difficulty: str, label: str = "") -> Dict[str, Any]:
    check_job_cancelled(job_id)
    prefix = f"{label} " if label else ""
    item = run_with_retry(
        job_id,
        f"{prefix}知识点题生成 {topic}/{difficulty}",
        lambda: generate_knowledge_pipeline(topic, difficulty, logger=lambda msg: append_job_log(job_id, f"[{prefix}{topic}/{difficulty}] {msg}")),
    )
    run_with_retry(
        job_id,
        f"{prefix}测试点生成 {item.get('id', topic)}",
        lambda: ensure_knowledge_item_test_cases(item, force=True, logger=lambda msg: append_job_log(job_id, f"[{prefix}测试点] {msg}")),
    )
    check_job_cancelled(job_id)
    upsert_knowledge_item(item)
    return item


def run_knowledge_plan_batch(job_id: str, topic: str, quotas: Dict[str, int], workers: int):
    check_job_cancelled(job_id)
    tasks: List[Dict[str, Any]] = []
    for difficulty, target_count in quotas.items():
        target_count = int(target_count)
        existing_count = bank_store.count_problems(source_type="knowledge", topic=topic, difficulty=difficulty)
        need = max(0, target_count - existing_count)
        append_job_log(job_id, f"{topic}/{difficulty} 当前已有 {existing_count} 道，目标 {target_count} 道，需要补 {need} 道")
        for i in range(need):
            tasks.append({"topic": topic, "difficulty": difficulty, "index": i + 1, "need": need})
    update_job(job_id, total=len(tasks), meta={**(get_job(job_id).get("meta", {}) if get_job(job_id) else {}), "item_count": len(tasks), "workers": workers})
    if not tasks:
        append_job_log(job_id, "无需生成，所有难度均已达到目标数量")
        return

    append_job_log(job_id, f"开始并发生成，共 {len(tasks)} 道，并发数 {workers}")
    completed = 0
    failed = 0
    errors: List[str] = []
    with ThreadPoolExecutor(max_workers=workers) as executor:
        futures = []
        for seq, task in enumerate(tasks, start=1):
            check_job_cancelled(job_id)
            label = f"#{seq}/{len(tasks)}"
            futures.append(executor.submit(run_knowledge_item_generation, job_id, task["topic"], task["difficulty"], label))
        for future in as_completed(futures):
            if is_job_cancelled(job_id):
                executor.shutdown(wait=False, cancel_futures=True)
                raise JobCancelled("任务已被手动取消")
            try:
                item = future.result()
                completed += 1
                append_job_log(job_id, f"生成成功：{item.get('id')}")
            except Exception as e:
                failed += 1
                errors.append(str(e))
                append_job_log(job_id, f"生成失败：{e}")
            update_job(job_id, completed=completed, failed=failed)
    if errors:
        raise RuntimeError(f"并发知识点任务失败 {failed} 道：{errors[0]}")


def run_multi_knowledge_plan_batch(job_id: str, topics: List[str], quotas: Dict[str, int], workers: int):
    check_job_cancelled(job_id)
    tasks: List[Dict[str, Any]] = []
    for topic in topics:
        for difficulty, target_count in quotas.items():
            target_count = int(target_count)
            existing_count = bank_store.count_problems(source_type="knowledge", topic=topic, difficulty=difficulty)
            need = max(0, target_count - existing_count)
            append_job_log(job_id, f"{topic}/{difficulty} 当前已有 {existing_count} 道，目标 {target_count} 道，需要补 {need} 道")
            for i in range(need):
                tasks.append({
                    "topic": topic,
                    "difficulty": difficulty,
                    "index": i + 1,
                    "need": need,
                })

    meta = {**(get_job(job_id).get("meta", {}) if get_job(job_id) else {})}
    meta.update({"item_count": len(tasks), "workers": workers})
    update_job(job_id, total=len(tasks), meta=meta)
    if not tasks:
        append_job_log(job_id, "无需生成，所有选中知识点均已达到目标数量")
        return

    append_job_log(job_id, f"开始多知识点并发生成，共 {len(tasks)} 道，并发数 {workers}")
    completed = 0
    failed = 0
    errors: List[str] = []
    with ThreadPoolExecutor(max_workers=workers) as executor:
        futures = []
        for seq, task in enumerate(tasks, start=1):
            check_job_cancelled(job_id)
            label = f"#{seq}/{len(tasks)} {task['topic']}/{task['difficulty']}"
            futures.append(executor.submit(run_knowledge_item_generation, job_id, task["topic"], task["difficulty"], label))
        for future in as_completed(futures):
            if is_job_cancelled(job_id):
                executor.shutdown(wait=False, cancel_futures=True)
                raise JobCancelled("任务已被手动取消")
            try:
                item = future.result()
                completed += 1
                append_job_log(job_id, f"生成成功：{item.get('topic')}/{item.get('difficulty')} / {item.get('id')}")
            except Exception as e:
                failed += 1
                errors.append(str(e))
                append_job_log(job_id, f"生成失败：{e}")
            update_job(job_id, completed=completed, failed=failed)
    if errors:
        raise RuntimeError(f"多知识点任务失败 {failed} 道：{errors[0]}")


def generate_homework_item_for_batch(job_id: str, homework_key: str, problem_index: int, label: str = "") -> Dict[str, Any]:
    check_job_cancelled(job_id)
    prefix = f"{label} " if label else ""
    result = run_with_retry(
        job_id,
        f"{prefix}作业题生成 {homework_key}/#{problem_index + 1}",
        lambda: generate_homework_pipeline(homework_key, problem_index, logger=lambda msg: append_job_log(job_id, f"[{prefix}作业流水线] {msg}")),
    )
    check_job_cancelled(job_id)
    upsert_homework_item(result)
    return result


def collect_missing_homework_items(scope: str = "all", homework_key: str = "") -> List[Dict[str, Any]]:
    homework_data = load_homework_data()
    existing = {
        (item.get("homework_key"), int(item.get("problem_index", -1)))
        for item in load_homework_bank()
    }
    valid_items: List[Dict[str, Any]] = []
    for key, info in homework_data.items():
        if scope == "current" and key != homework_key:
            continue
        for idx, _problem in enumerate(info.get("problems", [])):
            if (key, idx) not in existing:
                valid_items.append({"homework_key": key, "problem_index": idx})
    return valid_items


def run_knowledge_batch(job_id: str, topic: str, difficulty: str, target_count: int):
    check_job_cancelled(job_id)
    current_count = bank_store.count_problems(source_type="knowledge", topic=topic, difficulty=difficulty)
    need = max(0, target_count - current_count)
    append_job_log(job_id, f"当前已有 {current_count} 道，目标 {target_count} 道，需要补 {need} 道")
    update_job(job_id, total=need, meta={**get_job(job_id).get("meta", {}), "current_count": current_count})
    if need == 0:
        append_job_log(job_id, "无需生成，已达到目标数量")
        return

    completed = 0
    failed = 0
    for i in range(need):
        check_job_cancelled(job_id)
        append_job_log(job_id, f"开始生成第 {i + 1}/{need} 道")
        try:
            item = run_with_retry(
                job_id,
                f"知识点题生成 {topic}/{difficulty}",
                lambda: generate_knowledge_pipeline(topic, difficulty, logger=lambda msg: append_job_log(job_id, f"[知识点流水线] {msg}")),
            )
            run_with_retry(
                job_id,
                f"测试点生成 {item.get('id', topic)}",
                lambda: ensure_knowledge_item_test_cases(item, force=True, logger=lambda msg: append_job_log(job_id, f"[测试点] {msg}")),
            )
            check_job_cancelled(job_id)
            upsert_knowledge_item(item)
            completed += 1
            update_job(job_id, completed=completed, failed=failed)
            append_job_log(job_id, f"生成成功：{item.get('id')}")
        except JobCancelled:
            raise
        except Exception as e:
            failed += 1
            update_job(job_id, completed=completed, failed=failed)
            append_job_log(job_id, f"生成失败：{e}")
            raise RuntimeError(f"批量任务终止：第 {i + 1} 道题连续失败 {DEFAULT_JOB_RETRIES} 次")


def run_homework_batch(job_id: str, homework_items: List[Dict[str, Any]], workers: int = 1):
    check_job_cancelled(job_id)
    total = len(homework_items)
    update_job(job_id, total=total, meta={**(get_job(job_id).get("meta", {}) if get_job(job_id) else {}), "workers": workers})
    completed = 0
    failed = 0
    errors: List[str] = []
    append_job_log(job_id, f"开始生成作业题，共 {total} 题，并发数 {workers}")
    with ThreadPoolExecutor(max_workers=workers) as executor:
        futures = []
        for idx, item in enumerate(homework_items, start=1):
            check_job_cancelled(job_id)
            hk = item["homework_key"]
            pi = int(item["problem_index"])
            label = f"#{idx}/{total}"
            append_job_log(job_id, f"提交生成：{hk} / 第 {pi + 1} 题")
            futures.append(executor.submit(generate_homework_item_for_batch, job_id, hk, pi, label))
        for future in as_completed(futures):
            if is_job_cancelled(job_id):
                executor.shutdown(wait=False, cancel_futures=True)
                raise JobCancelled("任务已被手动取消")
            try:
                result = future.result()
                completed += 1
                append_job_log(job_id, f"生成成功：{result.get('homework_key')} / 第 {int(result.get('problem_index', 0)) + 1} 题")
            except Exception as e:
                failed += 1
                errors.append(str(e))
                append_job_log(job_id, f"生成失败：{e}")
            update_job(job_id, completed=completed, failed=failed)
    if errors:
        raise RuntimeError(f"作业批量任务失败 {failed} 题：{errors[0]}")


def run_single_knowledge_job(job_id: str, topic: str, difficulty: str):
    check_job_cancelled(job_id)
    update_job(job_id, total=1)
    append_job_log(job_id, "开始执行单题知识点生成")
    item = run_with_retry(
        job_id,
        f"知识点单题生成 {topic}/{difficulty}",
        lambda: generate_knowledge_pipeline(topic, difficulty, logger=lambda msg: append_job_log(job_id, f"[知识点流水线] {msg}")),
    )
    run_with_retry(
        job_id,
        f"单题测试点生成 {item.get('id', topic)}",
        lambda: ensure_knowledge_item_test_cases(item, force=True, logger=lambda msg: append_job_log(job_id, f"[测试点] {msg}")),
    )
    check_job_cancelled(job_id)
    upsert_knowledge_item(item)
    update_job(job_id, completed=1)
    append_job_log(job_id, f"生成成功：{item.get('id')}")


def run_single_knowledge_testcase_job(job_id: str, item_id: str, force: bool = True):
    check_job_cancelled(job_id)
    update_job(job_id, total=1)
    item = find_knowledge_item(item_id)
    if not item:
        raise ValueError("题目不存在")
    append_job_log(job_id, f"开始生成测试点：{item_id}")
    run_with_retry(
        job_id,
        f"测试点生成 {item_id}",
        lambda: ensure_knowledge_item_test_cases(item, force=force, logger=lambda msg: append_job_log(job_id, f"[测试点] {msg}")),
    )
    check_job_cancelled(job_id)
    upsert_knowledge_item(item)
    update_job(job_id, completed=1)
    append_job_log(job_id, f"测试点生成成功：{item_id}")


def run_knowledge_testcase_batch(job_id: str, items: List[Dict[str, Any]], force: bool = False):
    check_job_cancelled(job_id)
    total = len(items)
    update_job(job_id, total=total)
    completed = 0
    failed = 0
    for idx, item in enumerate(items, start=1):
        check_job_cancelled(job_id)
        item_id = item.get("id", "")
        append_job_log(job_id, f"开始处理第 {idx}/{total} 题：{item_id}")
        try:
            run_with_retry(
                job_id,
                f"批量测试点生成 {item_id}",
                lambda: ensure_knowledge_item_test_cases(item, force=force, logger=lambda msg: append_job_log(job_id, f"[测试点] {msg}")),
            )
            check_job_cancelled(job_id)
            upsert_knowledge_item(item)
            completed += 1
            update_job(job_id, completed=completed, failed=failed)
            append_job_log(job_id, f"测试点生成成功：{item_id}")
        except JobCancelled:
            raise
        except Exception as e:
            failed += 1
            update_job(job_id, completed=completed, failed=failed)
            append_job_log(job_id, f"测试点生成失败：{item_id} / {e}")
            raise RuntimeError(f"批量任务终止：{item_id} 连续失败 {DEFAULT_JOB_RETRIES} 次")


def run_single_homework_job(job_id: str, homework_key: str, problem_index: int):
    check_job_cancelled(job_id)
    update_job(job_id, total=1)
    append_job_log(job_id, "开始执行单题作业生成")
    item = generate_homework_pipeline(homework_key, int(problem_index), logger=lambda msg: append_job_log(job_id, f"[作业流水线] {msg}"))
    check_job_cancelled(job_id)
    upsert_homework_item(item)
    update_job(job_id, completed=1)
    append_job_log(job_id, f"生成成功：{homework_key}/第{int(problem_index)+1}题")


ADMIN_EXTRA_SCRIPT = r"""
<script>
(function () {
    function $(id) { return document.getElementById(id); }
    async function adminExtraApi(path, options = {}) {
        const res = await fetch(path, {
            credentials: 'include',
            headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
            ...options,
        });
        const text = await res.text();
        let data = {};
        try { data = text ? JSON.parse(text) : {}; } catch { data = { raw: text }; }
        if (!res.ok) throw new Error(data.error || data.raw || `HTTP ${res.status}`);
        return data;
    }
    function status(text, isError) {
        const el = $('editor-status') || $('list-status');
        if (!el) return;
        el.textContent = text || '';
        el.style.color = isError ? '#b42318' : '#1d4ed8';
    }
    function workersValue(id) {
        const v = Number(($(id) || {}).value || 3);
        if (!Number.isFinite(v) || v <= 0) throw new Error('并发数必须大于 0');
        return v;
    }
    function installKnowledgeControls() {
        const box = $('knowledge-controls');
        if (!box || $('knowledge-default-plan-btn')) return;
        const wrap = document.createElement('div');
        wrap.className = 'stack';
        wrap.innerHTML = `
            <div class="row">
                <input id="knowledge-workers" type="number" min="1" value="3" placeholder="并发数">
                <button id="knowledge-default-plan-btn" class="success">默认配额 30/20/10</button>
            </div>
            <select id="knowledge-multi-topics" multiple size="8"></select>
            <div class="row">
                <button id="knowledge-multi-preview-btn" class="secondary">预估需生成</button>
                <button id="knowledge-select-all-topics-btn" class="secondary">全选知识点</button>
                <button id="knowledge-multi-default-plan-btn" class="warn">批量默认配额</button>
            </div>
            <div id="knowledge-multi-preview" class="muted"></div>
            <div class="muted">默认补齐：简单 30、中等 20、困难 10。上方按钮只补当前知识点；下方多选后可一键排队多个知识点。</div>
        `;
        box.appendChild(wrap);
        const sourceSelect = $('knowledge-topic');
        const multiSelect = $('knowledge-multi-topics');
        if (sourceSelect && multiSelect) {
            multiSelect.innerHTML = Array.from(sourceSelect.options)
                .filter(opt => opt.value)
                .map(opt => `<option value="${opt.value}">${opt.textContent}</option>`)
                .join('');
        }
        $('knowledge-default-plan-btn').onclick = async () => {
            try {
                const topic = $('knowledge-topic').value.trim();
                if (!topic) throw new Error('请先选择知识点 Tag');
                status('正在创建默认配额任务...');
                const data = await adminExtraApi('/api/admin/jobs/knowledge-default-plan', {
                    method: 'POST',
                    body: JSON.stringify({
                        topic,
                        quotas: { '简单': 30, '中等': 20, '困难': 10 },
                        workers: workersValue('knowledge-workers'),
                    }),
                });
                status(`默认配额任务已创建：${data.job?.id || ''}`);
            } catch (e) { status(e.message, true); }
        };
        $('knowledge-select-all-topics-btn').onclick = () => {
            Array.from($('knowledge-multi-topics').options).forEach(opt => { opt.selected = true; });
            status('已全选知识点');
        };
        $('knowledge-multi-preview-btn').onclick = async () => {
            try {
                const topics = Array.from($('knowledge-multi-topics').selectedOptions).map(opt => opt.value).filter(Boolean);
                if (!topics.length) throw new Error('请先在多选框中选择知识点');
                const data = await adminExtraApi('/api/admin/jobs/knowledge-multi-default-plan/preview', {
                    method: 'POST',
                    body: JSON.stringify({
                        topics,
                        quotas: { '简单': 30, '中等': 20, '困难': 10 },
                    }),
                });
                const detail = (data.rows || [])
                    .filter(row => row.need > 0)
                    .slice(0, 8)
                    .map(row => `${row.topic}/${row.difficulty} 缺 ${row.need}`)
                    .join('；');
                $('knowledge-multi-preview').textContent = `预计需要生成 ${data.total_need || 0} 道` + (detail ? `：${detail}${(data.rows || []).filter(row => row.need > 0).length > 8 ? ' ...' : ''}` : '');
                status('预估完成');
            } catch (e) { status(e.message, true); }
        };
        $('knowledge-multi-default-plan-btn').onclick = async () => {
            try {
                const topics = Array.from($('knowledge-multi-topics').selectedOptions).map(opt => opt.value).filter(Boolean);
                if (!topics.length) throw new Error('请先在多选框中选择知识点');
                status(`正在创建多知识点默认配额任务：${topics.length} 个知识点...`);
                const data = await adminExtraApi('/api/admin/jobs/knowledge-multi-default-plan', {
                    method: 'POST',
                    body: JSON.stringify({
                        topics,
                        quotas: { '简单': 30, '中等': 20, '困难': 10 },
                        workers: workersValue('knowledge-workers'),
                    }),
                });
                status(`多知识点默认配额任务已创建：${data.job?.id || ''}`);
            } catch (e) { status(e.message, true); }
        };
    }
    function installHomeworkControls() {
        const box = $('homework-controls');
        if (!box || $('homework-missing-all-btn')) return;
        const wrap = document.createElement('div');
        wrap.className = 'stack';
        wrap.innerHTML = `
            <div class="row">
                <input id="homework-workers" type="number" min="1" value="3" placeholder="并发数">
                <button id="homework-select-all-visible-btn" class="secondary">全选当前列表</button>
            </div>
            <div class="row">
                <button id="homework-missing-current-btn" class="success">补齐当前作业未生成</button>
                <button id="homework-missing-all-btn" class="warn">补齐全部作业未生成</button>
            </div>
        `;
        box.appendChild(wrap);
        $('homework-select-all-visible-btn').onclick = () => {
            document.querySelectorAll('.homework-batch-checkbox').forEach(el => { el.checked = true; });
            status('已全选当前列表');
        };
        $('homework-missing-current-btn').onclick = async () => {
            try {
                const homeworkKey = $('homework-key').value;
                status('正在创建当前作业补齐任务...');
                const data = await adminExtraApi('/api/admin/jobs/homework-missing', {
                    method: 'POST',
                    body: JSON.stringify({ scope: 'current', homework_key: homeworkKey, workers: workersValue('homework-workers') }),
                });
                status(`当前作业补齐任务已创建：${data.job?.id || ''}`);
            } catch (e) { status(e.message, true); }
        };
        $('homework-missing-all-btn').onclick = async () => {
            try {
                status('正在创建全部作业补齐任务...');
                const data = await adminExtraApi('/api/admin/jobs/homework-missing', {
                    method: 'POST',
                    body: JSON.stringify({ scope: 'all', workers: workersValue('homework-workers') }),
                });
                status(`全部作业补齐任务已创建：${data.job?.id || ''}`);
            } catch (e) { status(e.message, true); }
        };
    }
    function installExtraControls() {
        installKnowledgeControls();
        installHomeworkControls();
    }
    window.addEventListener('DOMContentLoaded', installExtraControls);
    window.addEventListener('load', installExtraControls);
    setTimeout(installExtraControls, 1000);
})();
</script>
"""

@admin_bp.route("/admin")
def admin_page():
    html_path = os.path.join(current_app.static_folder, "admin", "index.html")
    with open(html_path, "r", encoding="utf-8") as f:
        html = f.read()
    # Extra controls have been promoted into static/admin/index.html and
    # static/admin/admin.js.  Serve the static page directly to avoid duplicate
    # controls and make browser cache behavior easier to reason about.
    return Response(html, mimetype="text/html")


@admin_bp.route("/api/admin/session", methods=["GET"])
def admin_session():
    return jsonify({"authenticated": bool(session.get("admin_authenticated"))})


@admin_bp.route("/api/admin/login", methods=["POST"])
def admin_login():
    password = (request.json or {}).get("password", "")
    settings = load_admin_settings()
    if password != settings.get("admin_password"):
        return jsonify({"error": "密码错误"}), 401
    session["admin_authenticated"] = True
    return jsonify({"ok": True})


@admin_bp.route("/api/admin/logout", methods=["POST"])
@admin_required
def admin_logout():
    session.pop("admin_authenticated", None)
    return jsonify({"ok": True})


@admin_bp.route("/api/admin/settings", methods=["GET"])
@admin_required
def get_admin_settings():
    settings = load_admin_settings()
    return jsonify({
        "admin_password": settings.get("admin_password", ""),
        "llm": {
            "base_url": settings["llm"].get("base_url", ""),
            "api_key": settings["llm"].get("api_key", ""),
            "api_key_masked": mask_api_key(settings["llm"].get("api_key", "")),
            "model": settings["llm"].get("model", ""),
        }
    })


@admin_bp.route("/api/admin/settings", methods=["PUT"])
@admin_required
def update_admin_settings():
    data = request.json or {}
    llm = data.get("llm", {})
    settings = load_admin_settings()
    if data.get("admin_password"):
        settings["admin_password"] = data["admin_password"]
    settings["llm"].update({
        "base_url": llm.get("base_url", settings["llm"]["base_url"]),
        "api_key": llm.get("api_key", settings["llm"]["api_key"]),
        "model": llm.get("model", settings["llm"]["model"]),
    })
    save_admin_settings(settings)
    return jsonify({"ok": True})


@admin_bp.route("/api/admin/settings/test", methods=["POST"])
@admin_required
def test_admin_settings():
    try:
        result = test_llm_connection()
        if result["usable_text"]:
            return jsonify({
                "ok": True,
                "message": f"模型连通成功：{result['usable_text']}",
                "details": result,
            })
        return jsonify({
            "ok": False,
            "message": "接口可达，但模型返回空正文（content/reasoning_content 都为空）",
            "details": result,
        }), 502
    except Exception as e:
        return jsonify({
            "ok": False,
            "error": str(e),
        }), 500


@admin_bp.route("/api/admin/summary", methods=["GET"])
@admin_required
def admin_summary():
    homework_data = load_homework_data()
    return jsonify({
        "knowledge_count": bank_store.count_problems(source_type="knowledge"),
        "homework_generated_count": bank_store.count_problems(source_type="homework"),
        "current_job_id": BATCH_STATE["current_job_id"],
        "knowledge_topics": KNOWLEDGE_TOPIC_ORDER,
        "homework_catalog": [
            {
                "key": key,
                "name": value.get("name", key),
                "problem_count": len(value.get("problems", [])),
            }
            for key, value in homework_data.items()
        ],
    })


@admin_bp.route("/api/admin/knowledge/list", methods=["GET"])
@admin_required
def knowledge_list():
    topic = request.args.get("topic", "").strip()
    difficulty = request.args.get("difficulty", "").strip()
    items = bank_store.list_problem_summaries(source_type="knowledge", topic=topic, difficulty=difficulty)
    simplified = [
        {
            "id": item.get("id"),
            "topic": item.get("topic", ""),
            "difficulty": item.get("difficulty", ""),
            "title": (item.get("problem", "").splitlines()[0] or "").replace("#", "").strip()[:80] if item.get("problem") else "",
            "preview": next((line.strip() for line in item.get("problem", "").splitlines() if line.strip() and not line.strip().startswith("#")), "")[:120],
            "has_test_cases": int(item.get("test_case_count", 0) or 0) > 0,
            "test_case_count": int(item.get("test_case_count", 0) or 0),
            "evaluation_mode": item.get("evaluation_mode", "ai"),
        }
        for item in items
    ]
    return jsonify({"items": simplified})


@admin_bp.route("/api/admin/knowledge/item", methods=["GET"])
@admin_required
def knowledge_item():
    item_id = request.args.get("id", "")
    item = find_knowledge_item(item_id)
    if not item:
        return jsonify({"error": "题目不存在"}), 404
    item["test_cases"] = normalize_test_cases(item.get("test_cases", []))
    item["evaluation_mode"] = item.get("evaluation_mode") or ("testcase" if item["test_cases"] else "ai")
    return jsonify(item)


@admin_bp.route("/api/admin/knowledge/item", methods=["PUT"])
@admin_required
def update_knowledge_item():
    item = request.json or {}
    if not item.get("id"):
        return jsonify({"error": "缺少 id"}), 400
    upsert_knowledge_item(item)
    return jsonify({"ok": True})


@admin_bp.route("/api/admin/knowledge/generate", methods=["POST"])
@admin_required
def generate_knowledge():
    data = request.json or {}
    topic = data.get("topic", "").strip()
    difficulty = data.get("difficulty", "").strip()
    if not topic or not difficulty:
        return jsonify({"error": "缺少 topic 或 difficulty"}), 400
    job = create_job(
        job_type="knowledge_single",
        scope=f"知识点单题生成：{topic}/{difficulty}",
        total=1,
        meta={"topic": topic, "difficulty": difficulty},
    )
    run_batch_job(job, lambda job_id: run_single_knowledge_job(job_id, topic, difficulty))
    return jsonify({"job": serialize_job(job)})


@admin_bp.route("/api/admin/knowledge/testcases/generate", methods=["POST"])
@admin_required
def generate_knowledge_testcases():
    data = request.json or {}
    item_id = data.get("id", "").strip()
    if not item_id:
        return jsonify({"error": "缺少题目 id"}), 400
    job = create_job(
        job_type="knowledge_testcase_single",
        scope=f"知识点题测试点生成：{item_id}",
        total=1,
        meta={"item_id": item_id},
    )
    run_batch_job(job, lambda job_id: run_single_knowledge_testcase_job(job_id, item_id, True))
    return jsonify({"job": serialize_job(job)})


@admin_bp.route("/api/admin/homework/list", methods=["GET"])
@admin_required
def homework_list():
    homework_key = request.args.get("homework_key", "").strip()
    homework_data = load_homework_data()
    bank_map = {
        (item.get("homework_key"), item.get("problem_index")): item
        for item in load_homework_bank()
    }
    items = []
    for key, info in homework_data.items():
        if homework_key and key != homework_key:
            continue
        for idx, problem in enumerate(info.get("problems", [])):
            existing = bank_map.get((key, idx))
            items.append({
                "homework_key": key,
                "homework_name": info.get("name", key),
                "problem_index": idx,
                "title": problem.get("title", ""),
                "generated": bool(existing),
            })
    return jsonify({"items": items})


@admin_bp.route("/api/admin/homework/item", methods=["GET"])
@admin_required
def homework_item():
    homework_key = request.args.get("homework_key", "")
    problem_index = request.args.get("problem_index", type=int)
    generated = find_homework_item(homework_key, problem_index)
    if generated:
        return jsonify(generated)

    homework_data = load_homework_data()
    if homework_key not in homework_data or problem_index is None or problem_index >= len(homework_data[homework_key]["problems"]):
        return jsonify({"error": "题目不存在"}), 404

    problem = homework_data[homework_key]["problems"][problem_index]
    return jsonify({
        "homework_key": homework_key,
        "homework_name": homework_data[homework_key].get("name", homework_key),
        "problem_index": problem_index,
        "title": problem.get("title", ""),
        "problem": problem.get("description", ""),
        "standard_answer": "",
        "modules": {"思路": "", "框架": "", "伪代码": "", "核心语句": ""},
    })


@admin_bp.route("/api/admin/homework/item", methods=["PUT"])
@admin_required
def update_homework_item():
    item = request.json or {}
    if item.get("homework_key") is None or item.get("problem_index") is None:
        return jsonify({"error": "缺少 homework_key 或 problem_index"}), 400
    upsert_homework_item(item)
    return jsonify({"ok": True})


@admin_bp.route("/api/admin/homework/generate", methods=["POST"])
@admin_required
def generate_homework():
    data = request.json or {}
    homework_key = data.get("homework_key", "")
    problem_index = data.get("problem_index")
    if homework_key == "" or problem_index is None:
        return jsonify({"error": "缺少 homework_key 或 problem_index"}), 400
    job = create_job(
        job_type="homework_single",
        scope=f"作业题单题生成：{homework_key}/第{int(problem_index)+1}题",
        total=1,
        meta={"homework_key": homework_key, "problem_index": int(problem_index)},
    )
    run_batch_job(job, lambda job_id: run_single_homework_job(job_id, homework_key, int(problem_index)))
    return jsonify({"job": serialize_job(job)})


@admin_bp.route("/api/admin/jobs", methods=["GET"])
@admin_required
def list_jobs():
    jobs = [serialize_job(job) for job in BATCH_STATE["jobs"][:50]]
    current_job = serialize_job(get_job(BATCH_STATE["current_job_id"])) if BATCH_STATE["current_job_id"] else None
    return jsonify({"current_job": current_job, "jobs": jobs})


@admin_bp.route("/api/admin/jobs/cancel", methods=["POST"])
@admin_required
def cancel_job():
    data = request.json or {}
    job_id = data.get("job_id") or BATCH_STATE["current_job_id"]
    if not job_id:
        return jsonify({"error": "缺少 job_id，且当前没有运行中的任务"}), 400

    job = get_job(job_id)
    if not job:
        return jsonify({"error": "任务不存在"}), 404
    if job.get("status") in {"completed", "failed", "cancelled", "interrupted"}:
        return jsonify({"job": serialize_job(job), "message": f"任务已是 {job.get('status')} 状态"})

    update_job(job_id, cancel_requested=True, status="cancelling")
    append_job_log(job_id, "收到手动取消请求；当前正在执行的单次请求结束后将停止后续队列")
    return jsonify({"job": serialize_job(get_job(job_id)), "message": "已请求取消任务"})


@admin_bp.route("/api/admin/jobs/logs", methods=["GET"])
@admin_required
def job_logs():
    job_id = request.args.get("job_id", "")
    logs = BATCH_STATE["logs"].get(job_id, [])
    if not logs:
        logs = bank_store.get_job_logs(job_id, 200)
    return jsonify({"job_id": job_id, "logs": logs[-200:]})


@admin_bp.route("/api/admin/jobs/knowledge-batch", methods=["POST"])
@admin_required
def create_knowledge_batch():
    if BATCH_STATE["current_job_id"]:
        return jsonify({"error": "当前已有批处理任务在运行"}), 409

    data = request.json or {}
    topic = data.get("topic", "").strip()
    difficulty = data.get("difficulty", "").strip()
    target_count = int(data.get("target_count", 0))
    if not topic or not difficulty or target_count <= 0:
        return jsonify({"error": "缺少 topic/difficulty/target_count"}), 400

    existing_count = bank_store.count_problems(source_type="knowledge", topic=topic, difficulty=difficulty)
    job = create_job(
        job_type="knowledge_batch",
        scope=f"知识点题批量生成：{topic}/{difficulty}",
        total=max(0, target_count - existing_count),
        meta={
            "topic": topic,
            "difficulty": difficulty,
            "target_count": target_count,
            "existing_count": existing_count,
        },
    )
    run_batch_job(job, lambda job_id: run_knowledge_batch(job_id, topic, difficulty, target_count))
    return jsonify({"job": serialize_job(job)})


@admin_bp.route("/api/admin/jobs/knowledge-testcase-batch", methods=["POST"])
@admin_required
def create_knowledge_testcase_batch():
    if BATCH_STATE["current_job_id"]:
        return jsonify({"error": "当前已有批处理任务在运行"}), 409

    data = request.json or {}
    topic = data.get("topic", "").strip()
    difficulty = data.get("difficulty", "").strip()
    force = bool(data.get("force", False))

    if force:
        summaries = bank_store.list_problem_summaries(source_type="knowledge", topic=topic, difficulty=difficulty)
    else:
        summaries = [
            item
            for item in bank_store.list_problem_summaries(source_type="knowledge", topic=topic, difficulty=difficulty)
            if int(item.get("test_case_count", 0) or 0) == 0
        ]
    items = [find_knowledge_item(str(item.get("id", ""))) for item in summaries]
    items = [item for item in items if item]

    if not items:
        return jsonify({"error": "没有需要生成测试点的题目"}), 400

    job = create_job(
        job_type="knowledge_testcase_batch",
        scope=f"知识点题批量补测试点：{topic or '全部'}/{difficulty or '全部'}",
        total=len(items),
        meta={
            "topic": topic or "全部",
            "difficulty": difficulty or "全部难度",
            "item_count": len(items),
            "force": force,
        },
    )
    run_batch_job(job, lambda job_id: run_knowledge_testcase_batch(job_id, items, force=force))
    return jsonify({"job": serialize_job(job)})




@admin_bp.route("/api/admin/jobs/knowledge-default-plan", methods=["POST"])
@admin_required
def create_knowledge_default_plan():
    if BATCH_STATE["current_job_id"]:
        return jsonify({"error": "当前已有批处理任务在运行"}), 409

    data = request.json or {}
    topic = data.get("topic", "").strip()
    quotas = data.get("quotas") or DEFAULT_KNOWLEDGE_PLAN
    workers = normalize_workers(data.get("workers", 3))
    if not topic:
        return jsonify({"error": "缺少 topic"}), 400
    normalized_quotas = {str(k): int(v) for k, v in quotas.items() if int(v) >= 0}
    if not normalized_quotas:
        return jsonify({"error": "缺少有效 quotas"}), 400

    job = create_job(
        job_type="knowledge_default_plan",
        scope=f"知识点默认配额生成：{topic} / 简单30 中等20 困难10",
        total=0,
        meta={"topic": topic, "quotas": normalized_quotas, "workers": workers},
    )
    run_batch_job(job, lambda job_id: run_knowledge_plan_batch(job_id, topic, normalized_quotas, workers))
    return jsonify({"job": serialize_job(job)})


@admin_bp.route("/api/admin/jobs/knowledge-multi-default-plan/preview", methods=["POST"])
@admin_required
def preview_knowledge_multi_default_plan():
    data = request.json or {}
    topics = normalize_topic_list(data.get("topics", []))
    quotas = data.get("quotas") or DEFAULT_KNOWLEDGE_PLAN
    if not topics:
        return jsonify({"error": "缺少 topics"}), 400
    normalized_quotas = {str(k): int(v) for k, v in quotas.items() if int(v) >= 0}
    rows = []
    total_need = 0
    for topic in topics:
        for difficulty, target_count in normalized_quotas.items():
            existing_count = bank_store.count_problems(source_type="knowledge", topic=topic, difficulty=difficulty)
            need = max(0, int(target_count) - existing_count)
            total_need += need
            rows.append({
                "topic": topic,
                "difficulty": difficulty,
                "target_count": int(target_count),
                "existing_count": existing_count,
                "need": need,
            })
    return jsonify({"topics": topics, "quotas": normalized_quotas, "rows": rows, "total_need": total_need})


@admin_bp.route("/api/admin/jobs/knowledge-multi-default-plan", methods=["POST"])
@admin_required
def create_knowledge_multi_default_plan():
    if BATCH_STATE["current_job_id"]:
        return jsonify({"error": "当前已有批处理任务在运行"}), 409

    data = request.json or {}
    topics = normalize_topic_list(data.get("topics", []))
    quotas = data.get("quotas") or DEFAULT_KNOWLEDGE_PLAN
    workers = normalize_workers(data.get("workers", 3))
    if not topics:
        return jsonify({"error": "缺少 topics"}), 400
    normalized_quotas = {str(k): int(v) for k, v in quotas.items() if int(v) >= 0}
    if not normalized_quotas:
        return jsonify({"error": "缺少有效 quotas"}), 400

    topic_preview = "、".join(topics[:6]) + ("..." if len(topics) > 6 else "")
    job = create_job(
        job_type="knowledge_multi_default_plan",
        scope=f"多知识点默认配额生成：{len(topics)} 个知识点 / {topic_preview}",
        total=0,
        meta={"topics": topics, "quotas": normalized_quotas, "workers": workers},
    )
    run_batch_job(job, lambda job_id: run_multi_knowledge_plan_batch(job_id, topics, normalized_quotas, workers))
    return jsonify({"job": serialize_job(job)})


@admin_bp.route("/api/admin/jobs/homework-missing", methods=["POST"])
@admin_required
def create_homework_missing_batch():
    if BATCH_STATE["current_job_id"]:
        return jsonify({"error": "当前已有批处理任务在运行"}), 409

    data = request.json or {}
    scope = data.get("scope", "all")
    homework_key = data.get("homework_key", "")
    workers = normalize_workers(data.get("workers", 3))
    if scope not in {"all", "current"}:
        return jsonify({"error": "scope 必须是 all 或 current"}), 400
    valid_items = collect_missing_homework_items(scope=scope, homework_key=homework_key)
    if not valid_items:
        return jsonify({"error": "没有未生成的作业题"}), 400

    scope_text = f"当前作业 {homework_key}" if scope == "current" else "全部作业"
    job = create_job(
        job_type="homework_missing_batch",
        scope=f"作业题补齐生成：{scope_text} / 共 {len(valid_items)} 题",
        total=len(valid_items),
        meta={"items": valid_items, "scope": scope, "homework_key": homework_key, "workers": workers},
    )
    run_batch_job(job, lambda job_id: run_homework_batch(job_id, valid_items, workers))
    return jsonify({"job": serialize_job(job)})

@admin_bp.route("/api/admin/jobs/homework-batch", methods=["POST"])
@admin_required
def create_homework_batch():
    if BATCH_STATE["current_job_id"]:
        return jsonify({"error": "当前已有批处理任务在运行"}), 409

    data = request.json or {}
    items = data.get("items", [])
    valid_items = []
    for item in items:
        hk = item.get("homework_key")
        pi = item.get("problem_index")
        if hk is None or pi is None:
            continue
        valid_items.append({"homework_key": hk, "problem_index": int(pi)})
    if not valid_items:
        return jsonify({"error": "没有可生成的题目"}), 400

    job = create_job(
        job_type="homework_batch",
        scope=f"作业题批量生成：共 {len(valid_items)} 题",
        total=len(valid_items),
        meta={"items": valid_items},
    )
    run_batch_job(job, lambda job_id: run_homework_batch(job_id, valid_items, normalize_workers(data.get("workers", 1))))
    return jsonify({"job": serialize_job(job)})


bootstrap_batch_state()
