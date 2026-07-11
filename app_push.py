"""
题目推送模块 - 基于跨作业代码诊断结果的个性化多题推送

目录结构：
  代码诊断/
    第三次作业/           ← 每个子文件夹代表一次作业
      编程题1.jsonl       ← 每个 JSONL 文件代表一道题的诊断结果
      编程题2.jsonl
      ...
    第四次作业/
      编程题1.jsonl
      ...

数据流：
  1. cgtoken → session['student_id_number'] = 学号
  2. 递归遍历 代码诊断/ 下所有作业文件夹及 .jsonl 文件
  3. 按学号汇总所有作业的 completed 诊断记录
  4. build_student_profile() 生成跨作业学生问题画像：
     - 以作业为维度记录每次出现的错误
     - 聚合出跨作业重复出现的薄弱知识点
     - 按「跨作业重复度 × 错误频率 × 严重程度」三维加权排序
  5. select_problems_for_student() 按薄弱点排名从本地题库选出 3-5 道题
  6. 题目列表存入 Redis；前端显示推送列表并支持逐题切换
  7. /select_push_problem 切换题目时更新 Redis 当前题并重置模块缓存
"""

import random
from flask import Blueprint, request, jsonify, session
import json
import os
import glob
import uuid

push_bp = Blueprint('push', __name__, url_prefix='/api/push')

# ==================== 路径配置 ====================
_BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DIAGNOSIS_DIR = os.path.join(_BASE_DIR, "代码诊断")
QUESTION_META_PATH = os.path.join(_BASE_DIR, "分析结果", "题目与答案.jsonl")
STUDENT_MAPPING_PATH = os.path.join(_BASE_DIR, "data", "student_mapping.json")

# ==================== 错误类型严重程度权重 ====================
# algorithm/concept 影响程序正确性，权重最高；syntax 次之；debugging 最低
ERROR_SEVERITY_WEIGHT = {
    "algorithm": 4,
    "concept":   3,
    "syntax":    2,
    "debugging": 1,
}

# ==================== 题库中实际存在的知识点 ====================
# 根据 problem_bank.json 中的 topic 字段统计得出
BANK_AVAILABLE_TOPICS = {"栈", "队列", "数组", "链表", "哈希表"}

# 诊断中可能出现但题库中没有对应题目的知识点 → 映射到题库中最近的知识点
TOPIC_TO_BANK_TOPIC = {
    "查找":     "数组",
    "排序":     "数组",
    "树":       "栈",
    "图":       "队列",
    "递归":     "栈",
    "动态规划": "数组",
    "栈与队":   "栈",       # 分析结果中的知识点名称
    "线性表":   "链表",     # 第三次作业的知识点
}

# assignment_id 前缀 → 推荐知识点（当题目元数据不全时作为 fallback）
ASSIGNMENT_ID_TO_TOPICS = {
    "hw3-linear-list":  ["链表", "数组"],
    "hw4-stack-queue":  ["栈", "队列"],
}

# 当某知识点题库耗尽时，按顺序尝试的回退知识点
TOPIC_FALLBACK_CHAIN = {
    "链表":   ["数组", "栈", "队列"],
    "数组":   ["链表", "队列", "栈"],
    "哈希表": ["数组", "链表"],
    "栈":     ["队列", "链表", "数组"],
    "队列":   ["栈", "链表", "数组"],
}

# ==================== issue 文本 → 知识点关键词映射（辅轨） ====================
TOPIC_KEYWORDS = {
    "链表":   ["链表", "结点", "节点", "指针", "head", "next", "tail", "链式", "线性表"],
    "数组":   ["数组", "下标", "索引", "array", "连续存储", "边界"],
    "哈希表": ["哈希", "散列", "hash", "词频", "频率"],
    "查找":   ["查找", "搜索", "search", "最佳适应", "适配", "寻找"],
    "排序":   ["排序", "sort", "冒泡", "快排", "插入排序"],
    "树":     ["树", "tree", "二叉树", "根节点", "叶子"],
    "栈":     ["栈", "stack", "压栈", "弹栈", "后进先出", "入栈", "出栈"],
    "队列":   ["队列", "queue", "先进先出", "循环队列", "排队", "等待"],
    "图":     ["图", "graph", "DFS", "BFS", "遍历", "邻接"],
    "递归":   ["递归", "recursion", "递推", "自调用"],
    "动态规划": ["动态规划", "dp", "状态转移", "备忘录"],
}

# 无诊断数据或无明确知识点时的回退默认知识点（从题库中选）
DEFAULT_FALLBACK_TOPICS = ["链表", "数组", "栈"]

MAX_PUSH_PROBLEMS = 5   # 每次最多推送题目数
MIN_PUSH_PROBLEMS = 3   # 每次最少推送题目数
PUSH_GUIDANCE_TYPES = ["思路", "框架", "伪代码", "核心语句"]

# ==================== 缓存 ====================
_student_mapping_cache = None
_question_meta_cache = None   # (assignment_id, question_id) → metadata dict
_diagnosis_cache = None       # 全量诊断记录列表（文件修改时间戳校验）
_diagnosis_cache_mtime = 0


# ==================== 题目元数据加载 ====================

def load_question_metadata():
    """
    从 分析结果/题目与答案.jsonl 加载题目元数据。
    提供 (assignment_id, question_id) → {knowledge_point, title, difficulty, ...} 的映射。
    用于动态获取每道诊断题目对应的知识点（比硬编码更准确）。
    """
    global _question_meta_cache
    if _question_meta_cache is not None:
        return _question_meta_cache

    _question_meta_cache = {}
    if not os.path.exists(QUESTION_META_PATH):
        return _question_meta_cache

    try:
        with open(QUESTION_META_PATH, "r", encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if not line:
                    continue
                try:
                    item = json.loads(line)
                    key = (item.get("assignment_id", ""), item.get("question_id", ""))
                    _question_meta_cache[key] = item
                except json.JSONDecodeError:
                    pass
    except Exception as e:
        print(f"[Push] 加载题目元数据失败: {e}")

    return _question_meta_cache


def get_question_knowledge_points(assignment_id, question_id):
    """
    获取指定题目对应的知识点列表（映射到题库可用知识点）。

    优先级：
    1. 从 分析结果/题目与答案.jsonl 中读取 knowledge_point 字段
    2. 从 ASSIGNMENT_ID_TO_TOPICS 按作业 ID 推断
    3. 返回空列表（由调用方 fallback 到关键词扫描）
    """
    meta = load_question_metadata()
    item = meta.get((assignment_id, question_id))

    if item:
        kp = item.get("knowledge_point", "")
        if kp:
            # 将元数据中的知识点（如"栈与队"）拆解为题库可用知识点
            resolved = _resolve_knowledge_point_to_bank_topics(kp)
            if resolved:
                return resolved

    # Fallback: 按 assignment_id 推断
    for prefix, topics in ASSIGNMENT_ID_TO_TOPICS.items():
        if assignment_id and assignment_id.startswith(prefix):
            return topics

    return []


def _resolve_knowledge_point_to_bank_topics(kp):
    """
    将分析结果中的知识点名称解析为题库中的知识点列表。
    例如：'栈与队' → ['栈', '队列']；'链表' → ['链表']
    """
    # 直接匹配题库知识点
    if kp in BANK_AVAILABLE_TOPICS:
        return [kp]

    # 复合知识点拆解
    if "栈" in kp and "队" in kp:
        return ["栈", "队列"]
    if "线性" in kp or "链" in kp:
        return ["链表", "数组"]

    # 查映射表
    mapped = TOPIC_TO_BANK_TOPIC.get(kp)
    if mapped:
        return [mapped]

    return []


# ==================== 学生信息映射 ====================

def load_student_mapping():
    """
    加载 data/student_mapping.json（学号 → {name, notes}）。
    若文件不存在则返回空 dict，不影响正常流程。
    """
    global _student_mapping_cache
    if _student_mapping_cache is not None:
        return _student_mapping_cache
    if not os.path.exists(STUDENT_MAPPING_PATH):
        _student_mapping_cache = {}
        return _student_mapping_cache
    try:
        with open(STUDENT_MAPPING_PATH, "r", encoding="utf-8") as f:
            data = json.load(f)
        _student_mapping_cache = {k: v for k, v in data.items() if not k.startswith("_")}
    except Exception as e:
        print(f"[Push] 加载学生映射文件失败: {e}")
        _student_mapping_cache = {}
    return _student_mapping_cache


# ==================== 诊断文件递归读取 ====================

def load_all_diagnosis():
    """
    递归遍历 代码诊断/ 目录下所有作业文件夹的 .jsonl 文件。

    目录结构：
      代码诊断/
        第三次作业/编程题1.jsonl, 编程题2.jsonl, ...
        第四次作业/编程题1.jsonl, 编程题2.jsonl, ...

    每条记录额外注入 _assignment_folder 字段（作业文件夹名），
    用于后续按作业维度汇总。

    使用轻量缓存：通过目录和所有 .jsonl 文件的最新修改时间判断是否需要重新加载。
    """
    global _diagnosis_cache, _diagnosis_cache_mtime

    if not os.path.exists(DIAGNOSIS_DIR):
        print(f"[Push] 代码诊断目录不存在: {DIAGNOSIS_DIR}")
        return []

    # 检查缓存有效性（递归取所有诊断文件的最新修改时间，避免子文件更新后缓存不刷新）
    current_mtime = get_diagnosis_latest_mtime()
    if _diagnosis_cache is not None and current_mtime <= _diagnosis_cache_mtime:
        return _diagnosis_cache

    records = []

    # 遍历所有作业子文件夹
    for entry in sorted(os.listdir(DIAGNOSIS_DIR)):
        folder_path = os.path.join(DIAGNOSIS_DIR, entry)
        if not os.path.isdir(folder_path):
            continue  # 跳过非文件夹（如 .DS_Store）

        assignment_folder = entry  # 例如 "第三次作业"、"第四次作业"

        # 读取该作业文件夹下所有 .jsonl 文件
        for jsonl_file in sorted(glob.glob(os.path.join(folder_path, "*.jsonl"))):
            try:
                with open(jsonl_file, "r", encoding="utf-8") as f:
                    for line_no, line in enumerate(f, 1):
                        line = line.strip()
                        if not line:
                            continue
                        try:
                            record = json.loads(line)
                            # 注入作业文件夹名，方便后续按作业维度分析
                            record["_assignment_folder"] = assignment_folder
                            record["_source_file"] = os.path.basename(jsonl_file)
                            records.append(record)
                        except json.JSONDecodeError as je:
                            print(f"[Push] JSONL 解析失败 ({jsonl_file}:{line_no}): {je}")
            except Exception as e:
                print(f"[Push] 读取诊断文件失败 {jsonl_file}: {e}")

    _diagnosis_cache = records
    _diagnosis_cache_mtime = current_mtime
    print(f"[Push] 已加载 {len(records)} 条诊断记录（来自 {DIAGNOSIS_DIR} 的所有作业文件夹）")
    return records


def get_diagnosis_latest_mtime():
    latest = os.path.getmtime(DIAGNOSIS_DIR)
    for root, _, files in os.walk(DIAGNOSIS_DIR):
        try:
            latest = max(latest, os.path.getmtime(root))
        except OSError:
            pass
        for filename in files:
            if not filename.endswith(".jsonl"):
                continue
            path = os.path.join(root, filename)
            try:
                latest = max(latest, os.path.getmtime(path))
            except OSError:
                pass
    return latest


def get_student_diagnosis(student_id):
    """
    根据学号从所有作业文件夹的诊断记录中筛选该学生的 completed 记录。
    返回列表，按作业→题目顺序排列。
    """
    all_records = load_all_diagnosis()
    return [
        r for r in all_records
        if r.get("student_id") == student_id
        and r.get("analysis_status") == "completed"
    ]


# ==================== 跨作业学生问题画像 ====================

def build_student_profile(student_id, records):
    """
    构建学生跨作业问题画像。

    遍历该学生在所有作业中的全部 completed 诊断记录，生成：
    1. assignments: 按作业维度的问题明细
    2. summary: 跨作业汇总（薄弱知识点、错误类型、推荐优先级）

    推荐优先级评分公式：
      score = Σ (severity_weight × issue_count × track_bonus × assignment_diversity_bonus)

    其中：
    - severity_weight: 错误类型权重 (algorithm=4, concept=3, syntax=2, debugging=1)
    - issue_count: 该类别下的 issue 条目数
    - track_bonus: A轨（题目元数据映射）命中 ×2，B轨（关键词扫描）×1
    - assignment_diversity_bonus: 若同一知识点在 2+ 作业中出现，得分 ×1.5

    Returns:
        {
            "student_id": ...,
            "student_name": ...,
            "total_records": int,
            "assignments": [
                {
                    "assignment_folder": "第四次作业",
                    "assignment_id": "hw4-stack-queue",
                    "questions": [
                        {
                            "question_id": "编程题3",
                            "question_title": "函数调用关系",
                            "knowledge_points": ["栈", "队列"],
                            "errors": [
                                {"error_type": "algorithm", "count": 1, "summaries": [...]}
                            ]
                        }
                    ]
                }
            ],
            "weak_points": [
                {
                    "knowledge_point": "栈",
                    "score": 28.0,
                    "count": 12,
                    "severity": "high",
                    "issue_types": {"algorithm": 8, "debugging": 4},
                    "assignment_count": 2,
                    "related_assignments": ["第三次作业", "第四次作业"],
                    "sources": ["编程题1", "编程题3"]
                }, ...
            ]
        }
    """
    topic_data = {}         # knowledge_point → aggregated stats
    assignment_details = {} # assignment_folder → {assignment_id, questions: {question_id → data}}
    student_name = ""

    for record in records:
        if not student_name:
            student_name = record.get("student_name", "")

        assignment_folder = record.get("_assignment_folder", "未知作业")
        assignment_id = record.get("assignment_id", "")
        question_id = record.get("question_id", "")
        question_title = record.get("question_title", question_id)
        issues = record.get("issues", {})

        # ── 按作业维度记录明细 ──
        if assignment_folder not in assignment_details:
            assignment_details[assignment_folder] = {
                "assignment_folder": assignment_folder,
                "assignment_id": assignment_id,
                "questions": {},
            }
        ad = assignment_details[assignment_folder]
        if question_id not in ad["questions"]:
            ad["questions"][question_id] = {
                "question_id": question_id,
                "question_title": question_title,
                "knowledge_points": [],
                "errors": [],
            }
        qd = ad["questions"][question_id]

        # ── 确定该题目的知识点（三轨优先级） ──
        # A轨：从题目元数据精确获取
        mapped_topics = set(get_question_knowledge_points(assignment_id, question_id))

        for err_type, issue_list in issues.items():
            if not isinstance(issue_list, list) or not issue_list:
                continue

            weight = ERROR_SEVERITY_WEIGHT.get(err_type, 1)
            issue_count = len(issue_list)
            summaries = [iss.get("summary", "") for iss in issue_list if isinstance(iss, dict)]

            # 记录作业维度明细
            qd["errors"].append({
                "error_type": err_type,
                "count": issue_count,
                "summaries": summaries[:3],  # 最多保留 3 条摘要
            })

            # B轨：issue 文本关键词扫描（补充信号）
            all_text = " ".join(
                (iss.get("summary", "") + " " + iss.get("detail", ""))
                for iss in issue_list if isinstance(iss, dict)
            ).lower()

            scanned_topics = set()
            for topic, keywords in TOPIC_KEYWORDS.items():
                for kw in keywords:
                    if kw.lower() in all_text:
                        scanned_topics.add(topic)
                        break

            # 合并 A+B 轨结果
            all_topics = mapped_topics | scanned_topics
            if not all_topics:
                # 无任何映射命中时，使用默认
                all_topics = mapped_topics or set(DEFAULT_FALLBACK_TOPICS[:1])

            # ── 聚合知识点得分 ──
            for topic in all_topics:
                if topic not in topic_data:
                    topic_data[topic] = {
                        "knowledge_point": topic,
                        "score": 0.0,
                        "count": 0,
                        "severity_max_weight": 0,
                        "issue_types": {},
                        "sources": set(),           # question_id 集合
                        "assignment_folders": set(), # 出现过的作业文件夹
                    }
                td = topic_data[topic]
                track_bonus = 2 if topic in mapped_topics else 1
                td["score"] += weight * issue_count * track_bonus
                td["count"] += issue_count
                td["severity_max_weight"] = max(td["severity_max_weight"], weight)
                td["issue_types"][err_type] = td["issue_types"].get(err_type, 0) + issue_count
                if question_id:
                    td["sources"].add(question_id)
                td["assignment_folders"].add(assignment_folder)

        # 记录该题目的知识点到作业维度
        qd["knowledge_points"] = sorted(mapped_topics) if mapped_topics else []

    # ── 应用跨作业多样性加成 ──
    # 同一知识点在多个不同作业中出现，说明是持续性薄弱点，得分 ×1.5
    for td in topic_data.values():
        assignment_count = len(td["assignment_folders"])
        if assignment_count >= 2:
            td["score"] *= 1.5

    # ── 序列化输出 ──
    weak_points = []
    for topic, td in topic_data.items():
        w = td["severity_max_weight"]
        severity = "high" if w >= 3 else ("medium" if w == 2 else "low")
        weak_points.append({
            "knowledge_point": topic,
            "score": td["score"],
            "count": td["count"],
            "severity": severity,
            "issue_types": td["issue_types"],
            "assignment_count": len(td["assignment_folders"]),
            "related_assignments": sorted(td["assignment_folders"]),
            "sources": sorted(td["sources"]),
        })

    weak_points.sort(key=lambda x: x["score"], reverse=True)

    # 构造 assignments 列表
    assignments_list = []
    for folder in sorted(assignment_details.keys()):
        ad = assignment_details[folder]
        questions_list = sorted(ad["questions"].values(), key=lambda q: q["question_id"])
        assignments_list.append({
            "assignment_folder": ad["assignment_folder"],
            "assignment_id": ad["assignment_id"],
            "questions": questions_list,
        })

    return {
        "student_id": student_id,
        "student_name": student_name,
        "total_records": len(records),
        "assignments": assignments_list,
        "weak_points": weak_points,
    }


# ==================== 题目选取辅助函数 ====================

def _extract_title(problem_text):
    """从 Markdown 格式的题目文本中提取标题（取第一个 # 或 ## 行）。"""
    if not problem_text:
        return "练习题"
    for line in problem_text.strip().split("\n"):
        line = line.strip()
        if line.startswith("## "):
            return line[3:].strip()
        if line.startswith("# "):
            return line[2:].strip()
    return problem_text.strip()[:30]


def _build_reason(weak_point, actual_topic):
    """
    根据薄弱点信息生成"推荐原因"文本，体现跨作业诊断依据。
    例如："你在第三次作业和第四次作业中多次出现「栈」相关错误（共8处，较严重），建议重点练习"
    """
    kp = weak_point.get("knowledge_point", "")
    count = weak_point.get("count", 0)
    assignments = weak_point.get("related_assignments", [])
    severity = weak_point.get("severity", "medium")
    assignment_count = weak_point.get("assignment_count", 1)

    severity_label = {"high": "较严重", "medium": "中等", "low": "轻微"}.get(severity, "")

    if actual_topic != kp:
        return f"与你的薄弱知识点「{kp}」相关，推荐补充练习「{actual_topic}」"

    # 构造作业来源描述
    if assignment_count >= 2:
        assignment_str = "和".join(assignments[:2])
        if len(assignments) > 2:
            assignment_str += f"等{len(assignments)}次作业"
        reason = f"你在{assignment_str}中多次出现「{kp}」相关错误"
    elif assignments:
        reason = f"你在{assignments[0]}中出现「{kp}」相关错误"
    else:
        reason = f"根据代码诊断，你存在「{kp}」方面的问题"

    if severity_label:
        reason += f"（{severity_label}）"

    reason += "，建议重点练习"
    return reason


def _resolve_bank_topic(topic):
    """
    将诊断知识点解析为题库中实际存在的知识点。
    若 topic 本身在题库中则直接返回；否则查 TOPIC_TO_BANK_TOPIC 映射。
    """
    if topic in BANK_AVAILABLE_TOPICS:
        return topic
    return TOPIC_TO_BANK_TOPIC.get(topic, None)


def select_problems_for_student(weak_points, max_count=MAX_PUSH_PROBLEMS):
    """
    从本地题库中为学生选择匹配其薄弱知识点的题目组合。

    策略：
    1. 优先覆盖得分最高的 2-4 个薄弱知识点（映射到题库实际知识点）
    2. 每个知识点最多选 1 道（多薄弱点时）或最多 2 道（只有 1 个薄弱点时）
    3. 如果某知识点无可选题目，按 TOPIC_FALLBACK_CHAIN 回退
    4. 总量不足 MIN_PUSH_PROBLEMS 时，用第一薄弱点的额外题目补足
    5. 确保不同学生的薄弱点不同时，推送题目组合也不同（random.choice）

    Returns: [{"index", "title", "knowledge_point", "difficulty", "reason",
               "problem", "standard_answer", "modules", "local_problem_id"}, ...]
    """
    from app_xiaohang_enhanced import load_local_problem_bank

    bank = load_local_problem_bank()
    if not bank:
        return []

    # 按知识点建立索引（只索引有完整内容的题目）
    bank_by_topic = {}
    for item in bank:
        topic = item.get("topic", "")
        if topic and item.get("problem"):
            if topic not in bank_by_topic:
                bank_by_topic[topic] = []
            bank_by_topic[topic].append(item)

    selected = []
    used_ids = set()
    topic_slot_counts = {}   # 记录每个实际 bank_topic 已使用的题目数

    # 每个知识点允许的最大题目数：薄弱点少则可多选同一知识点
    max_per_bank_topic = 2 if len(weak_points) <= 1 else 1

    for wp in weak_points:
        if len(selected) >= max_count:
            break
        diag_topic = wp["knowledge_point"]
        bank_topic = _resolve_bank_topic(diag_topic)

        # 尝试主知识点，再尝试回退链
        candidates_topic = bank_topic
        candidates = []
        if bank_topic:
            candidates = [
                it for it in bank_by_topic.get(bank_topic, [])
                if it.get("id") not in used_ids
            ]

        if not candidates:
            # 查回退链
            for fallback in TOPIC_FALLBACK_CHAIN.get(bank_topic or diag_topic, []):
                fallback_cands = [
                    it for it in bank_by_topic.get(fallback, [])
                    if it.get("id") not in used_ids
                ]
                if fallback_cands:
                    candidates = fallback_cands
                    candidates_topic = fallback
                    break

        if not candidates or not candidates_topic:
            continue

        # 已用足该 bank_topic 的配额
        if topic_slot_counts.get(candidates_topic, 0) >= max_per_bank_topic:
            continue

        # 优先选有完整模块（standard_answer + modules）的题目
        ready = [it for it in candidates if it.get("standard_answer") and it.get("modules")]
        pool = ready or candidates
        chosen = random.choice(pool)

        used_ids.add(chosen.get("id", ""))
        topic_slot_counts[candidates_topic] = topic_slot_counts.get(candidates_topic, 0) + 1

        selected.append({
            "index": len(selected),
            "title": _extract_title(chosen.get("problem", "")),
            "knowledge_point": candidates_topic,
            "diag_knowledge_point": diag_topic,
            "difficulty": chosen.get("difficulty", "简单"),
            "reason": _build_reason(wp, candidates_topic),
            "problem": chosen.get("problem", ""),
            "standard_answer": chosen.get("standard_answer", ""),
            "modules": chosen.get("modules", {}),
            "test_cases": chosen.get("test_cases", []),
            "local_problem_id": str(chosen.get("id", "")),
        })

    # 不足 MIN_PUSH_PROBLEMS 时，用最高优先薄弱点额外补题
    if len(selected) < MIN_PUSH_PROBLEMS and weak_points:
        top_diag_topic = weak_points[0]["knowledge_point"]
        top_bank_topic = _resolve_bank_topic(top_diag_topic) or "链表"
        for item in bank_by_topic.get(top_bank_topic, []):
            if len(selected) >= max_count:
                break
            if item.get("id") not in used_ids:
                used_ids.add(item.get("id", ""))
                selected.append({
                    "index": len(selected),
                    "title": _extract_title(item.get("problem", "")),
                    "knowledge_point": top_bank_topic,
                    "diag_knowledge_point": top_diag_topic,
                    "difficulty": item.get("difficulty", "简单"),
                    "reason": f"继续巩固「{top_bank_topic}」知识点",
                    "problem": item.get("problem", ""),
                    "standard_answer": item.get("standard_answer", ""),
                    "modules": item.get("modules", {}),
                    "test_cases": item.get("test_cases", []),
                    "local_problem_id": str(item.get("id", "")),
                })

    # 如果仍然为空，从默认知识点各取一道
    if not selected:
        for def_topic in DEFAULT_FALLBACK_TOPICS:
            for item in bank_by_topic.get(def_topic, []):
                if item.get("id") not in used_ids:
                    used_ids.add(item.get("id", ""))
                    selected.append({
                        "index": len(selected),
                        "title": _extract_title(item.get("problem", "")),
                        "knowledge_point": def_topic,
                        "diag_knowledge_point": def_topic,
                        "difficulty": item.get("difficulty", "简单"),
                        "reason": f"推荐练习「{def_topic}」基础题目",
                        "problem": item.get("problem", ""),
                        "standard_answer": item.get("standard_answer", ""),
                        "modules": item.get("modules", {}),
                        "test_cases": item.get("test_cases", []),
                        "local_problem_id": str(item.get("id", "")),
                    })
                    if len(selected) >= MIN_PUSH_PROBLEMS:
                        break
            if len(selected) >= MIN_PUSH_PROBLEMS:
                break

    # 修正 index 字段
    for i, p in enumerate(selected):
        p["index"] = i

    return selected


def get_available_push_modules(problem):
    modules = problem.get("modules") or {}
    return [name for name in PUSH_GUIDANCE_TYPES if modules.get(name)]


def save_push_practice_problem(student_id, topic, difficulty, problem_info):
    """为当前推送题创建/复用 PracticeProblem，保证提交记录可关联到题目。"""
    session.pop('current_practice_problem_id', None)
    try:
        from models import save_practice_problem
        pp = save_practice_problem(
            student_id=student_id or "anonymous",
            topic=topic or "",
            difficulty=difficulty or "简单",
            problem_text=problem_info.get("problem", ""),
            standard_answer=problem_info.get("standard_answer", ""),
            language="C",
            source="local_problem_bank",
            local_problem_id=str(problem_info.get("local_problem_id", "")),
            evaluation_mode=problem_info.get("evaluation_mode", "ai"),
            test_cases=problem_info.get("test_cases", []),
        )
        session['current_practice_problem_id'] = pp.id
        return pp.id
    except Exception as db_err:
        print(f"[Push] 持久化推送题失败: {db_err}")
        return None


# ==================== API 路由 ====================

@push_bp.route('/init_push_session', methods=['POST'])
def init_push_session():
    """
    初始化题目推送会话。

    流程：
    1. 从 session 中获取 student_id
    2. 递归遍历所有作业文件夹，汇总该学生所有 completed 记录
    3. build_student_profile() 生成跨作业问题画像，三维加权聚合薄弱知识点
    4. select_problems_for_student() 从题库中选出 3-5 道覆盖多知识点的题目
    5. 将题目列表存入 Redis（push_problems:{session_id}）
    6. 同时用第一道题初始化 xiaohang 当前题（供模块系统使用）
    7. 返回精简的题目列表（不含 standard_answer/modules，这些留在 Redis）

    错误码：
    - NO_STUDENT：未登录或 cgtoken 未验证
    - NO_DIAGNOSIS：无 completed 诊断记录（回退到默认题库）
    - NO_TOPICS：有诊断但无明确知识点（回退到默认题库）
    """
    from app_xiaohang_enhanced import (
        get_redis_client, prime_guidance_outputs_from_problem,
        clear_all_guidance_outputs, normalize_test_cases, sync_problem_test_cases,
    )

    # ── 1. 获取学生 ID ──
    student_id = session.get("student_id_number")
    if not student_id:
        return jsonify({
            "error": "未找到学生信息，请检查登录状态或 cgtoken",
            "error_code": "NO_STUDENT"
        }), 401

    # ── 2. 查找全部诊断记录 ──
    diagnosis_records = get_student_diagnosis(student_id)
    error_hint = None

    if not diagnosis_records:
        source_info = "暂无该学生的代码诊断结果，将推送默认知识点题目"
        error_hint = "NO_DIAGNOSIS"
        profile = {
            "student_id": student_id, "student_name": "",
            "total_records": 0, "assignments": [], "weak_points": []
        }
    else:
        # ── 3. 构建跨作业学生问题画像 ──
        profile = build_student_profile(student_id, diagnosis_records)
        if not profile["weak_points"]:
            source_info = "代码诊断中未发现明确薄弱知识点，将推送默认知识点题目"
            error_hint = "NO_TOPICS"
        else:
            top_kps = [wp["knowledge_point"] for wp in profile["weak_points"][:3]]
            n_assignments = len(profile.get("assignments", []))
            source_info = f"已分析{n_assignments}次作业诊断结果，为你定制覆盖多个薄弱知识点的题目：" + "、".join(top_kps)

    # ── 4. 获取学生姓名 ──
    student_name = profile.get("student_name", "")
    if not student_name and diagnosis_records:
        student_name = diagnosis_records[0].get("student_name", "")
    if not student_name:
        mapping = load_student_mapping()
        student_name = mapping.get(student_id, {}).get("name", "")
    profile["student_name"] = student_name

    # ── 5. 选题 ──
    problems = select_problems_for_student(profile["weak_points"])

    # 无论如何至少要有题目（二次兜底）
    if not problems:
        from app_xiaohang_enhanced import load_local_problem_bank
        bank = load_local_problem_bank()
        for item in bank[:MAX_PUSH_PROBLEMS]:
            problems.append({
                "index": len(problems),
                "title": _extract_title(item.get("problem", "")),
                "knowledge_point": item.get("topic", ""),
                "diag_knowledge_point": item.get("topic", ""),
                "difficulty": item.get("difficulty", "简单"),
                "reason": "推荐基础练习题目",
                "problem": item.get("problem", ""),
                "standard_answer": item.get("standard_answer", ""),
                "modules": item.get("modules", {}),
                "test_cases": item.get("test_cases", []),
                "local_problem_id": str(item.get("id", "")),
            })

    # ── 6. 初始化会话 ──
    session_id = str(uuid.uuid4())
    session['xiaohang_session_id'] = session_id
    session['xiaohang_topics'] = [p["knowledge_point"] for p in problems[:1]]
    session['xiaohang_difficulty'] = problems[0].get("difficulty", "简单") if problems else "简单"
    session['xiaohang_correct_count'] = 0
    session['xiaohang_model'] = session.get('xiaohang_model', 'loopcoder40b')
    session['xiaohang_language'] = 'C'
    session['push_mode'] = True

    # ── 7. 存入 Redis ──
    try:
        redis_client = get_redis_client()
        push_key = f"push_problems:{session_id}"
        redis_client.setex(push_key, 7200, json.dumps(problems, ensure_ascii=False))

        # 用第一道题初始化 xiaohang 当前题（含测试用例规范化和评测模式判定）
        if problems:
            first = problems[0]
            first_topic = first.get("knowledge_point", "")
            normalized_tc = normalize_test_cases(first.get("test_cases", []))
            problem_info = {
                "problem": first["problem"],
                "standard_answer": first.get("standard_answer", ""),
                "standard_answer_language": "C",
                "modules": first.get("modules", {}),
                "topics": [first_topic] if first_topic else [],
                "topic": first_topic,
                "difficulty": first.get("difficulty", "简单"),
                "local_problem_id": first.get("local_problem_id", ""),
                "test_cases": normalized_tc,
                "evaluation_mode": "testcase" if normalized_tc else "ai",
                "source": "push_problem_bank",
                "push_problem_index": 0,
                "push_mode": True,
            }
            practice_problem_id = save_push_practice_problem(
                student_id,
                first_topic,
                first.get("difficulty", "简单"),
                problem_info
            )
            if practice_problem_id:
                problem_info["practice_problem_id"] = practice_problem_id
            problem_key = f"xiaohang_problem:{session_id}"
            sync_problem_test_cases(redis_client, problem_key, problem_info)
            clear_all_guidance_outputs(session_id)
            prime_guidance_outputs_from_problem(session_id, problem_info)
    except Exception as e:
        print(f"[Push] Redis 存储失败: {e}")

    # ── 8. 构造返回数据（隐藏 standard_answer 和 modules） ──
    problems_for_frontend = [
        {
            "index": p["index"],
            "title": p["title"],
            "knowledge_point": p["knowledge_point"],
            "diag_knowledge_point": p.get("diag_knowledge_point", p["knowledge_point"]),
            "difficulty": p["difficulty"],
            "reason": p["reason"],
            "problem": p["problem"],    # 题目正文（前端显示需要）
            "available_modules": get_available_push_modules(p),
        }
        for p in problems
    ]

    # 只返回前端需要的薄弱点摘要（含跨作业信息）
    weak_points_summary = [
        {
            "knowledge_point": wp["knowledge_point"],
            "count": wp["count"],
            "severity": wp["severity"],
            "assignment_count": wp.get("assignment_count", 1),
            "related_assignments": wp.get("related_assignments", []),
        }
        for wp in profile.get("weak_points", [])[:5]
    ]

    return jsonify({
        "session_id":      session_id,
        "student_id":      student_id,
        "student_name":    student_name,
        "source_info":     source_info,
        "error_hint":      error_hint,
        "diagnosis_count": len(diagnosis_records),
        "weak_points":     weak_points_summary,
        "problems":        problems_for_frontend,
        "message":         "推送会话初始化成功",
    })


@push_bp.route('/select_push_problem', methods=['POST'])
def select_push_problem():
    """
    切换当前推送题目。

    流程：
    1. 从 Redis 读取本次推送的题目列表
    2. 取 problem_index 对应的题目
    3. 清空旧的模块输出缓存
    4. 将新题目写入 xiaohang_problem:{session_id}
    5. 若题目有预置模块，调用 prime_guidance_outputs_from_problem 预热
    6. 返回 available_modules 给前端（前端据此只生成缺失模块）
    """
    from app_xiaohang_enhanced import (
        get_redis_client, prime_guidance_outputs_from_problem,
        clear_all_guidance_outputs, normalize_test_cases, sync_problem_test_cases,
    )

    session_id = session.get("xiaohang_session_id")
    if not session_id:
        return jsonify({"error": "会话未初始化"}), 400

    data = request.get_json(silent=True) or {}
    raw_problem_index = data.get("problem_index", 0)

    try:
        problem_index = int(raw_problem_index)
    except (TypeError, ValueError):
        return jsonify({"error": f"题目序号 {raw_problem_index} 无效"}), 400

    try:
        redis_client = get_redis_client()
        push_key = f"push_problems:{session_id}"
        raw = redis_client.get(push_key)
        if not raw:
            return jsonify({"error": "推送题目列表已过期，请重新进入推送模式"}), 400

        problems = json.loads(raw)
        if not isinstance(problems, list) or problem_index < 0 or problem_index >= len(problems):
            return jsonify({"error": f"题目序号 {problem_index} 超出范围（共 {len(problems)} 道）"}), 400

        chosen = problems[problem_index]
        chosen_topic = chosen.get("knowledge_point", "")
        normalized_tc = normalize_test_cases(chosen.get("test_cases", []))
        eval_mode = "testcase" if normalized_tc else "ai"
        problem_info = {
            "problem": chosen.get("problem", ""),
            "standard_answer": chosen.get("standard_answer", ""),
            "standard_answer_language": "C",
            "modules": chosen.get("modules", {}),
            "topics": [chosen_topic] if chosen_topic else [],
            "topic": chosen_topic,
            "difficulty": chosen.get("difficulty", "简单"),
            "local_problem_id": chosen.get("local_problem_id", ""),
            "test_cases": normalized_tc,
            "evaluation_mode": eval_mode,
            "source": "push_problem_bank",
            "push_problem_index": problem_index,
            "push_mode": True,
        }
        practice_problem_id = save_push_practice_problem(
            session.get("student_id_number"),
            chosen_topic,
            chosen.get("difficulty", "简单"),
            problem_info
        )
        if practice_problem_id:
            problem_info["practice_problem_id"] = practice_problem_id

        # 清空旧模块缓存，写入新题目（sync_problem_test_cases 同时规范化并持久化到 Redis）
        clear_all_guidance_outputs(session_id)
        problem_key = f"xiaohang_problem:{session_id}"
        sync_problem_test_cases(redis_client, problem_key, problem_info)

        # 更新 session 中的知识点信息
        session['xiaohang_topics'] = [chosen.get("knowledge_point", "")]
        session['xiaohang_difficulty'] = chosen.get("difficulty", "简单")

        # 预热模块（若题目有预置内容）
        available_modules = get_available_push_modules(chosen)
        has_modules = bool(available_modules)
        if has_modules:
            prime_guidance_outputs_from_problem(session_id, problem_info)

        return jsonify({
            "success": True,
            "has_modules": has_modules,
            "available_modules": available_modules,
            "problem_index": problem_index,
            "knowledge_point": chosen.get("knowledge_point", ""),
            "difficulty": chosen.get("difficulty", "简单"),
        })

    except Exception as e:
        print(f"[Push] select_push_problem 失败: {e}")
        return jsonify({"error": f"切换题目失败: {str(e)}"}), 500


@push_bp.route('/student_diagnosis', methods=['GET'])
def get_student_diagnosis_api():
    """
    获取当前学生的完整跨作业问题画像（调试/展示用途）。
    递归遍历所有作业文件夹，汇总该学生的全部 completed 记录，
    返回按作业维度的问题明细 + 跨作业薄弱知识点排名。
    """
    student_id = session.get("student_id_number")
    if not student_id:
        return jsonify({"error": "未登录或无法识别学生身份"}), 401

    records = get_student_diagnosis(student_id)
    if not records:
        return jsonify({
            "student_id": student_id,
            "student_name": "",
            "total_records": 0,
            "assignments": [],
            "weak_points": [],
            "message": "暂无该学生的代码诊断结果"
        })

    profile = build_student_profile(student_id, records)

    return jsonify({
        "student_id":       profile["student_id"],
        "student_name":     profile["student_name"],
        "total_records":    profile["total_records"],
        "assignments":      profile["assignments"],
        "weak_points":      profile["weak_points"],
    })


@push_bp.route('/get_student_by_id', methods=['GET'])
def get_student_by_id():
    """
    根据 student_id 查询学生学号和姓名（来自 student_mapping.json 或诊断文件）。
    Query param: student_id
    """
    target_id = request.args.get('student_id', '').strip()
    if not target_id:
        return jsonify({"error": "缺少 student_id 参数"}), 400

    mapping = load_student_mapping()
    entry = mapping.get(target_id)
    if entry:
        return jsonify({
            "student_id": target_id,
            "name": entry.get("name", ""),
            "source": "mapping_file"
        })

    all_records = load_all_diagnosis()
    for r in all_records:
        if r.get("student_id") == target_id and r.get("student_name"):
            return jsonify({
                "student_id": target_id,
                "name": r.get("student_name", ""),
                "source": "diagnosis_file"
            })

    return jsonify({
        "error": f"未找到学号为 {target_id} 的学生信息",
        "error_code": "STUDENT_NOT_FOUND"
    }), 404
