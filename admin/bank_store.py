"""SQLite-backed global problem bank for Hangfudao.

The database is intentionally independent from the student-history SQLAlchemy DB.
This keeps deployment simple: one application container plus one mounted /data
folder containing hangfudao_bank.db.
"""
from __future__ import annotations

import json
import os
import sqlite3
import threading
import time
from contextlib import contextmanager
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional, Tuple

APP_ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = Path(os.getenv("HANGFUDAO_DATA_DIR", APP_ROOT / "data"))
DEFAULT_DB_PATH = Path(os.getenv("HANGFUDAO_BANK_DB", DATA_DIR / "hangfudao_bank.db"))

_DB_LOCK = threading.RLock()
_SCHEMA_LOCK = threading.Lock()
_SCHEMA_READY: set[str] = set()


def utc_now() -> str:
    return datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S")


def db_path() -> Path:
    path = Path(os.getenv("HANGFUDAO_BANK_DB", str(DEFAULT_DB_PATH)))
    path.parent.mkdir(parents=True, exist_ok=True)
    return path


@contextmanager
def connect() -> Iterable[sqlite3.Connection]:
    path = db_path()
    ensure_schema(path)
    conn = sqlite3.connect(str(path), timeout=30, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA foreign_keys=ON")
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def ensure_schema(path: Optional[Path] = None) -> None:
    path = path or db_path()
    key = str(path.resolve())
    if key in _SCHEMA_READY:
        return
    with _SCHEMA_LOCK:
        if key in _SCHEMA_READY:
            return
        path.parent.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(str(path), timeout=30)
        try:
            conn.execute("PRAGMA journal_mode=WAL")
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS problem_templates (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    external_id TEXT UNIQUE NOT NULL,
                    source_type TEXT NOT NULL DEFAULT 'knowledge',
                    topic TEXT NOT NULL DEFAULT '',
                    difficulty TEXT NOT NULL DEFAULT '',
                    title TEXT NOT NULL DEFAULT '',
                    problem_text TEXT NOT NULL DEFAULT '',
                    standard_answer TEXT NOT NULL DEFAULT '',
                    language TEXT NOT NULL DEFAULT 'C',
                    evaluation_mode TEXT NOT NULL DEFAULT 'ai',
                    status TEXT NOT NULL DEFAULT 'ready',
                    quality_status TEXT NOT NULL DEFAULT 'unchecked',
                    generated_by_job_id TEXT NOT NULL DEFAULT '',
                    homework_key TEXT NOT NULL DEFAULT '',
                    homework_name TEXT NOT NULL DEFAULT '',
                    problem_index INTEGER,
                    io_mode TEXT NOT NULL DEFAULT '',
                    input_file TEXT NOT NULL DEFAULT '',
                    output_file TEXT NOT NULL DEFAULT '',
                    raw_json TEXT NOT NULL DEFAULT '{}',
                    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                );

                CREATE TABLE IF NOT EXISTS problem_modules (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    problem_id INTEGER NOT NULL,
                    module_name TEXT NOT NULL,
                    content TEXT NOT NULL DEFAULT '',
                    UNIQUE(problem_id, module_name),
                    FOREIGN KEY(problem_id) REFERENCES problem_templates(id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS problem_test_cases (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    problem_id INTEGER NOT NULL,
                    case_index INTEGER NOT NULL,
                    input TEXT NOT NULL DEFAULT '',
                    expected_output TEXT NOT NULL DEFAULT '',
                    description TEXT NOT NULL DEFAULT '',
                    is_sample INTEGER NOT NULL DEFAULT 0,
                    is_hidden INTEGER NOT NULL DEFAULT 0,
                    UNIQUE(problem_id, case_index),
                    FOREIGN KEY(problem_id) REFERENCES problem_templates(id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS generation_jobs (
                    id TEXT PRIMARY KEY,
                    type TEXT NOT NULL,
                    scope TEXT NOT NULL,
                    status TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    started_at TEXT,
                    finished_at TEXT,
                    total INTEGER NOT NULL DEFAULT 0,
                    completed INTEGER NOT NULL DEFAULT 0,
                    failed INTEGER NOT NULL DEFAULT 0,
                    meta_json TEXT NOT NULL DEFAULT '{}'
                );

                CREATE TABLE IF NOT EXISTS generation_job_logs (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    job_id TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    message TEXT NOT NULL,
                    FOREIGN KEY(job_id) REFERENCES generation_jobs(id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS admin_settings (
                    key TEXT PRIMARY KEY,
                    value_json TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS import_state (
                    source_path TEXT PRIMARY KEY,
                    source_mtime REAL NOT NULL,
                    source_size INTEGER NOT NULL,
                    imported_at TEXT NOT NULL
                );

                CREATE INDEX IF NOT EXISTS idx_problem_topic_diff
                    ON problem_templates(topic, difficulty, status, source_type);
                CREATE INDEX IF NOT EXISTS idx_problem_homework
                    ON problem_templates(homework_key, problem_index, source_type);
                CREATE INDEX IF NOT EXISTS idx_jobs_created
                    ON generation_jobs(created_at DESC);
                CREATE INDEX IF NOT EXISTS idx_job_logs_job
                    ON generation_job_logs(job_id, id);
                """
            )
            conn.commit()
            _SCHEMA_READY.add(key)
        finally:
            conn.close()


def normalize_test_cases(test_cases: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    normalized: List[Dict[str, Any]] = []
    for idx, case in enumerate(test_cases or [], start=1):
        if not isinstance(case, dict):
            continue
        input_data = case.get("input", "")
        output_data = case.get("output", case.get("expected_output", ""))
        if input_data is None or output_data is None:
            continue
        normalized.append({
            "index": int(case.get("index", idx) or idx),
            "input": str(input_data),
            "output": str(output_data),
            "description": case.get("description", ""),
        })
    return normalized


def infer_title(item: Dict[str, Any]) -> str:
    if item.get("title"):
        return str(item["title"])
    problem = item.get("problem", "") or item.get("description", "") or ""
    for line in str(problem).splitlines():
        stripped = line.strip().strip("# ").strip()
        if stripped:
            return stripped[:120]
    return ""


def item_to_row(item: Dict[str, Any], source_type: str) -> Dict[str, Any]:
    external_id = str(item.get("id") or "")
    if not external_id:
        if source_type == "homework":
            external_id = f"homework:{item.get('homework_key','')}:{item.get('problem_index', 0)}"
        else:
            external_id = f"knowledge:{item.get('topic','')}:{item.get('difficulty','')}:{int(time.time() * 1000000)}"
    test_cases = normalize_test_cases(item.get("test_cases", []))
    return {
        "external_id": external_id,
        "source_type": source_type,
        "topic": str(item.get("topic", "")),
        "difficulty": str(item.get("difficulty", "")),
        "title": infer_title(item),
        "problem_text": str(item.get("problem", item.get("description", "")) or ""),
        "standard_answer": str(item.get("standard_answer", "") or ""),
        "language": str(item.get("language", "C") or "C"),
        "evaluation_mode": str(item.get("evaluation_mode") or ("testcase" if test_cases else "ai")),
        "status": str(item.get("status", "ready") or "ready"),
        "quality_status": str(item.get("quality_status", "unchecked") or "unchecked"),
        "generated_by_job_id": str(item.get("generated_by_job_id", "") or ""),
        "homework_key": str(item.get("homework_key", "") or ""),
        "homework_name": str(item.get("homework_name", "") or ""),
        "problem_index": item.get("problem_index"),
        "io_mode": str(item.get("ioMode", item.get("io_mode", "")) or ""),
        "input_file": str(item.get("inputFile", item.get("input_file", "")) or ""),
        "output_file": str(item.get("outputFile", item.get("output_file", "")) or ""),
        "modules": item.get("modules") or {},
        "test_cases": test_cases,
        "raw_json": json.dumps(item, ensure_ascii=False),
    }


def row_to_item(conn: sqlite3.Connection, row: sqlite3.Row) -> Dict[str, Any]:
    item: Dict[str, Any]
    try:
        item = json.loads(row["raw_json"] or "{}")
        if not isinstance(item, dict):
            item = {}
    except Exception:
        item = {}
    # ``raw_json`` is an internal persistence snapshot.  Do not return it to
    # API callers; otherwise editing/saving an item can recursively embed prior
    # snapshots and make single-item responses grow to megabytes.
    item.pop("raw_json", None)
    item.update({
        "id": row["external_id"],
        "topic": row["topic"],
        "difficulty": row["difficulty"],
        "title": row["title"],
        "problem": row["problem_text"],
        "standard_answer": row["standard_answer"],
        "language": row["language"],
        "evaluation_mode": row["evaluation_mode"],
        "status": row["status"],
        "source_type": row["source_type"],
    })
    if row["source_type"] == "homework":
        item.update({
            "homework_key": row["homework_key"],
            "homework_name": row["homework_name"],
            "problem_index": row["problem_index"],
        })
    modules = {
        m["module_name"]: m["content"]
        for m in conn.execute(
            "SELECT module_name, content FROM problem_modules WHERE problem_id=? ORDER BY id",
            (row["id"],),
        ).fetchall()
    }
    if modules:
        item["modules"] = modules
    item["test_cases"] = [
        {
            "index": tc["case_index"],
            "input": tc["input"],
            "output": tc["expected_output"],
            "description": tc["description"],
        }
        for tc in conn.execute(
            "SELECT case_index, input, expected_output, description FROM problem_test_cases WHERE problem_id=? ORDER BY case_index",
            (row["id"],),
        ).fetchall()
    ]
    return item


def upsert_problem(item: Dict[str, Any], source_type: str = "knowledge") -> Dict[str, Any]:
    item = dict(item)
    item.pop("raw_json", None)
    row = item_to_row(item, source_type)
    now = utc_now()
    with _DB_LOCK, connect() as conn:
        conn.execute(
            """
            INSERT INTO problem_templates (
                external_id, source_type, topic, difficulty, title, problem_text,
                standard_answer, language, evaluation_mode, status, quality_status,
                generated_by_job_id, homework_key, homework_name, problem_index,
                io_mode, input_file, output_file, raw_json, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(external_id) DO UPDATE SET
                source_type=excluded.source_type,
                topic=excluded.topic,
                difficulty=excluded.difficulty,
                title=excluded.title,
                problem_text=excluded.problem_text,
                standard_answer=excluded.standard_answer,
                language=excluded.language,
                evaluation_mode=excluded.evaluation_mode,
                status=excluded.status,
                quality_status=excluded.quality_status,
                generated_by_job_id=excluded.generated_by_job_id,
                homework_key=excluded.homework_key,
                homework_name=excluded.homework_name,
                problem_index=excluded.problem_index,
                io_mode=excluded.io_mode,
                input_file=excluded.input_file,
                output_file=excluded.output_file,
                raw_json=excluded.raw_json,
                updated_at=excluded.updated_at
            """,
            (
                row["external_id"], row["source_type"], row["topic"], row["difficulty"],
                row["title"], row["problem_text"], row["standard_answer"], row["language"],
                row["evaluation_mode"], row["status"], row["quality_status"], row["generated_by_job_id"],
                row["homework_key"], row["homework_name"], row["problem_index"], row["io_mode"],
                row["input_file"], row["output_file"], row["raw_json"], now, now,
            ),
        )
        problem_id = conn.execute(
            "SELECT id FROM problem_templates WHERE external_id=?", (row["external_id"],)
        ).fetchone()["id"]
        conn.execute("DELETE FROM problem_modules WHERE problem_id=?", (problem_id,))
        for name, content in (row["modules"] or {}).items():
            conn.execute(
                "INSERT INTO problem_modules(problem_id, module_name, content) VALUES (?, ?, ?)",
                (problem_id, str(name), str(content or "")),
            )
        conn.execute("DELETE FROM problem_test_cases WHERE problem_id=?", (problem_id,))
        for idx, case in enumerate(row["test_cases"], start=1):
            conn.execute(
                """
                INSERT INTO problem_test_cases(problem_id, case_index, input, expected_output, description)
                VALUES (?, ?, ?, ?, ?)
                """,
                (problem_id, int(case.get("index", idx) or idx), case.get("input", ""), case.get("output", ""), case.get("description", "")),
            )
    return {**item, "id": row["external_id"]}


def list_problems(source_type: Optional[str] = None, topic: str = "", difficulty: str = "") -> List[Dict[str, Any]]:
    clauses = ["status != 'disabled'"]
    params: List[Any] = []
    if source_type:
        clauses.append("source_type=?")
        params.append(source_type)
    if topic:
        clauses.append("topic=?")
        params.append(topic)
    if difficulty:
        clauses.append("difficulty=?")
        params.append(difficulty)
    sql = "SELECT * FROM problem_templates WHERE " + " AND ".join(clauses) + " ORDER BY updated_at DESC, id DESC"
    with connect() as conn:
        return [row_to_item(conn, row) for row in conn.execute(sql, params).fetchall()]


def list_problem_summaries(source_type: Optional[str] = None, topic: str = "", difficulty: str = "") -> List[Dict[str, Any]]:
    """Return lightweight rows for admin list views.

    This intentionally does not call ``row_to_item()`` because list pages only
    need metadata.  Loading full items expands modules and test cases for every
    row, which is slow for large knowledge banks.
    """
    clauses = ["status != 'disabled'"]
    params: List[Any] = []
    if source_type:
        clauses.append("source_type=?")
        params.append(source_type)
    if topic:
        clauses.append("topic=?")
        params.append(topic)
    if difficulty:
        clauses.append("difficulty=?")
        params.append(difficulty)
    sql = """
        SELECT
            id,
            external_id,
            source_type,
            topic,
            difficulty,
            title,
            problem_text,
            evaluation_mode,
            homework_key,
            homework_name,
            problem_index,
            (
                SELECT COUNT(1)
                FROM problem_test_cases
                WHERE problem_test_cases.problem_id = problem_templates.id
            ) AS test_case_count
        FROM problem_templates
        WHERE {where}
        ORDER BY updated_at DESC, id DESC
    """.format(where=" AND ".join(clauses))
    with connect() as conn:
        rows = conn.execute(sql, params).fetchall()
        return [
            {
                "id": row["external_id"],
                "source_type": row["source_type"],
                "topic": row["topic"],
                "difficulty": row["difficulty"],
                "title": row["title"],
                "problem": row["problem_text"],
                "evaluation_mode": row["evaluation_mode"],
                "homework_key": row["homework_key"],
                "homework_name": row["homework_name"],
                "problem_index": row["problem_index"],
                "test_case_count": int(row["test_case_count"] or 0),
            }
            for row in rows
        ]


def get_random_problem(
    source_type: Optional[str] = None,
    topics: Optional[List[str]] = None,
    topic: str = "",
    difficulty: str = "",
    require_ready: bool = False,
) -> Optional[Dict[str, Any]]:
    """Return one random problem matching filters without materializing the whole bank.

    ``list_problems(source_type="knowledge")`` expands every row through
    ``row_to_item()``, which also loads modules and test cases.  The student
    page only needs one question, so querying a single candidate avoids a slow
    full-bank scan on every knowledge-point click.
    """
    clauses = ["status != 'disabled'", "problem_text != ''"]
    params: List[Any] = []
    if source_type:
        clauses.append("source_type=?")
        params.append(source_type)

    selected_topics = [str(t) for t in (topics or []) if str(t or "").strip()]
    if topic and not selected_topics:
        selected_topics = [topic]
    if selected_topics:
        placeholders = ",".join("?" for _ in selected_topics)
        clauses.append(f"topic IN ({placeholders})")
        params.extend(selected_topics)

    if difficulty:
        clauses.append("difficulty=?")
        params.append(difficulty)

    if require_ready:
        clauses.append("standard_answer != ''")
        clauses.append(
            "EXISTS (SELECT 1 FROM problem_modules WHERE problem_modules.problem_id = problem_templates.id)"
        )

    sql = (
        "SELECT * FROM problem_templates WHERE "
        + " AND ".join(clauses)
        + " ORDER BY RANDOM() LIMIT 1"
    )
    with connect() as conn:
        row = conn.execute(sql, params).fetchone()
        return row_to_item(conn, row) if row else None


def get_problem(external_id: str) -> Optional[Dict[str, Any]]:
    with connect() as conn:
        row = conn.execute("SELECT * FROM problem_templates WHERE external_id=?", (external_id,)).fetchone()
        return row_to_item(conn, row) if row else None


def shrink_large_test_cases(limit: int = 2000) -> int:
    """Trim oversized generated test-case blobs for admin/UI usability.

    A few LLM-generated stress tests can be close to 1MB per field.  They make
    the admin detail modal and student Redis payloads unnecessarily huge.  Keep
    the row and mark the truncation in description so it is obvious in admin.
    """
    limit = int(limit)
    changed = 0
    with _DB_LOCK, connect() as conn:
        rows = conn.execute(
            """
            SELECT id, input, expected_output, description
            FROM problem_test_cases
            WHERE length(input) > ? OR length(expected_output) > ?
            """,
            (limit, limit),
        ).fetchall()
        for row in rows:
            original_input = row["input"] or ""
            original_output = row["expected_output"] or ""
            new_input = original_input
            new_output = original_output
            notes: List[str] = []
            if len(original_input) > limit:
                new_input = original_input[:limit] + "\n... [truncated oversized generated input]"
                notes.append(f"input truncated from {len(original_input)} chars")
            if len(original_output) > limit:
                new_output = original_output[:limit] + "\n... [truncated oversized generated output]"
                notes.append(f"output truncated from {len(original_output)} chars")
            desc = row["description"] or ""
            if notes and "truncated oversized generated" not in desc:
                desc = (desc + "\n" if desc else "") + "; ".join(notes)
            conn.execute(
                "UPDATE problem_test_cases SET input=?, expected_output=?, description=? WHERE id=?",
                (new_input, new_output, desc, row["id"]),
            )
            changed += 1
    return changed


def get_homework_problem(homework_key: str, problem_index: int) -> Optional[Dict[str, Any]]:
    with connect() as conn:
        row = conn.execute(
            "SELECT * FROM problem_templates WHERE source_type='homework' AND homework_key=? AND problem_index=?",
            (homework_key, int(problem_index)),
        ).fetchone()
        return row_to_item(conn, row) if row else None


def list_homework_generated() -> List[Dict[str, Any]]:
    return list_problems(source_type="homework")


def count_problems(source_type: Optional[str] = None, topic: str = "", difficulty: str = "") -> int:
    clauses = ["status != 'disabled'"]
    params: List[Any] = []
    if source_type:
        clauses.append("source_type=?")
        params.append(source_type)
    if topic:
        clauses.append("topic=?")
        params.append(topic)
    if difficulty:
        clauses.append("difficulty=?")
        params.append(difficulty)
    sql = "SELECT COUNT(*) FROM problem_templates WHERE " + " AND ".join(clauses)
    with connect() as conn:
        return int(conn.execute(sql, params).fetchone()[0])


def save_job(job: Dict[str, Any]) -> None:
    with _DB_LOCK, connect() as conn:
        conn.execute(
            """
            INSERT INTO generation_jobs(id, type, scope, status, created_at, started_at, finished_at, total, completed, failed, meta_json)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                type=excluded.type, scope=excluded.scope, status=excluded.status,
                started_at=excluded.started_at, finished_at=excluded.finished_at,
                total=excluded.total, completed=excluded.completed, failed=excluded.failed,
                meta_json=excluded.meta_json
            """,
            (
                job.get("id"), job.get("type"), job.get("scope"), job.get("status"),
                job.get("created_at"), job.get("started_at"), job.get("finished_at"),
                int(job.get("total", 0) or 0), int(job.get("completed", 0) or 0), int(job.get("failed", 0) or 0),
                json.dumps(job.get("meta", {}), ensure_ascii=False),
            ),
        )


def load_jobs(limit: int = 200) -> List[Dict[str, Any]]:
    with connect() as conn:
        rows = conn.execute("SELECT * FROM generation_jobs ORDER BY created_at DESC LIMIT ?", (limit,)).fetchall()
    jobs = []
    for row in rows:
        try:
            meta = json.loads(row["meta_json"] or "{}")
        except Exception:
            meta = {}
        jobs.append({
            "id": row["id"],
            "type": row["type"],
            "scope": row["scope"],
            "status": row["status"],
            "created_at": row["created_at"],
            "started_at": row["started_at"],
            "finished_at": row["finished_at"],
            "total": row["total"],
            "completed": row["completed"],
            "failed": row["failed"],
            "meta": meta,
        })
    return jobs


def append_job_log(job_id: str, message: str) -> None:
    with _DB_LOCK, connect() as conn:
        conn.execute(
            "INSERT INTO generation_job_logs(job_id, created_at, message) VALUES (?, ?, ?)",
            (job_id, datetime.utcnow().strftime("%H:%M:%S"), message),
        )


def get_job_logs(job_id: str, limit: int = 200) -> List[str]:
    with connect() as conn:
        rows = conn.execute(
            "SELECT created_at, message FROM generation_job_logs WHERE job_id=? ORDER BY id DESC LIMIT ?",
            (job_id, limit),
        ).fetchall()
    return [f"[{row['created_at']}] {row['message']}" for row in reversed(rows)]


def save_setting(key: str, value: Any) -> None:
    with _DB_LOCK, connect() as conn:
        conn.execute(
            "INSERT INTO admin_settings(key, value_json, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json, updated_at=excluded.updated_at",
            (key, json.dumps(value, ensure_ascii=False), utc_now()),
        )


def load_setting(key: str, fallback: Any) -> Any:
    with connect() as conn:
        row = conn.execute("SELECT value_json FROM admin_settings WHERE key=?", (key,)).fetchone()
    if not row:
        return fallback
    try:
        return json.loads(row["value_json"])
    except Exception:
        return fallback


def should_import_source(path: Path) -> bool:
    if not path.exists():
        return False
    stat = path.stat()
    with connect() as conn:
        row = conn.execute("SELECT source_mtime, source_size FROM import_state WHERE source_path=?", (str(path),)).fetchone()
    return not row or float(row["source_mtime"]) != float(stat.st_mtime) or int(row["source_size"]) != int(stat.st_size)


def mark_imported(path: Path) -> None:
    stat = path.stat()
    with connect() as conn:
        conn.execute(
            "INSERT INTO import_state(source_path, source_mtime, source_size, imported_at) VALUES (?, ?, ?, ?) ON CONFLICT(source_path) DO UPDATE SET source_mtime=excluded.source_mtime, source_size=excluded.source_size, imported_at=excluded.imported_at",
            (str(path), float(stat.st_mtime), int(stat.st_size), utc_now()),
        )


def import_json_file(path: str | Path, source_type: str, force: bool = False) -> int:
    path = Path(path)
    if not path.exists():
        return 0
    if not force and not should_import_source(path):
        return 0
    with path.open("r", encoding="utf-8") as f:
        data = json.load(f)
    if not isinstance(data, list):
        return 0
    count = 0
    for item in data:
        if isinstance(item, dict):
            upsert_problem(item, source_type=source_type)
            count += 1
    mark_imported(path)
    return count


def init_from_legacy_json(force: bool = False) -> Dict[str, int]:
    candidates = {
        "knowledge": [
            DATA_DIR / "problem_bank.json",
            APP_ROOT / "admin" / "data" / "problem_bank.json",
            APP_ROOT / "app_pregenerator" / "problem_bank.json",
        ],
        "homework": [
            DATA_DIR / "homework_guidance_bank.json",
            APP_ROOT / "admin" / "data" / "homework_guidance_bank.json",
            APP_ROOT / "app_pregenerator" / "homework_guidance_bank.json",
        ],
    }
    imported = {"knowledge": 0, "homework": 0}
    for source_type, paths in candidates.items():
        for path in paths:
            if path.exists():
                imported[source_type] += import_json_file(path, source_type=source_type, force=force)
                break
    return imported
