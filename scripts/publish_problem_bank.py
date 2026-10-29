#!/usr/bin/env python3
"""Validate and publish the locally generated knowledge-point problem bank."""

from __future__ import annotations

import argparse
import hashlib
import json
import shlex
import subprocess
import sys
import uuid
from pathlib import Path


PROJECT_ROOT = Path(__file__).resolve().parents[1]
LOCAL_BANK = PROJECT_ROOT / "app_pregenerator" / "problem_bank.json"
DEFAULT_HOST = "beihang@10.212.85.135"
REMOTE_BANK = "/opt/hangfudao/shared/problem_bank.json"

REMOTE_INSPECT = r'''
import hashlib
import json
import shutil
import sys
from pathlib import Path

path = Path(sys.argv[1])
compose = Path("/opt/hangfudao/current/docker-compose.prod.yml")
if not path.is_file():
    raise SystemExit(f"线上题库不存在：{path}")
if not compose.is_file():
    raise SystemExit(f"线上 Compose 配置不存在：{compose}")
config = compose.read_text(encoding="utf-8")
if "shared/problem_bank.json:/app/app_pregenerator/problem_bank.json" not in config:
    raise SystemExit("线上 Compose 未配置共享题库挂载，请先完成一次性部署配置")
with path.open(encoding="utf-8") as handle:
    items = json.load(handle)
if not isinstance(items, list):
    raise SystemExit("线上题库不是 JSON 数组")
ids = [item.get("id") for item in items if isinstance(item, dict)]
if len(ids) != len(items) or len(set(ids)) != len(ids):
    raise SystemExit("线上题库存在无效或重复的题目 ID")
digest = hashlib.sha256()
with path.open("rb") as handle:
    for chunk in iter(lambda: handle.read(1024 * 1024), b""):
        digest.update(chunk)
print(json.dumps({"count": len(items), "ids": ids, "sha256": digest.hexdigest(),
                  "free_bytes": shutil.disk_usage(path.parent).free}, ensure_ascii=False))
'''

REMOTE_INSTALL = r'''
import hashlib
import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

target, staged = (Path(sys.argv[1]), Path(sys.argv[2]))
expected_old_sha, expected_new_sha = sys.argv[3:5]
if staged.parent != target.parent or not staged.name.startswith(target.name + ".upload-"):
    raise SystemExit("上传暂存文件位置不正确")
if not target.is_file() or not staged.is_file() or target.is_symlink() or staged.is_symlink():
    raise SystemExit("题库文件或上传暂存文件不存在，或是符号链接")

def sha256(path):
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()

if sha256(target) != expected_old_sha:
    raise SystemExit("线上题库在检查后发生变化，已取消覆盖；请重新运行")
if sha256(staged) != expected_new_sha:
    raise SystemExit("上传文件校验失败，已取消覆盖")
with staged.open(encoding="utf-8") as handle:
    if not isinstance(json.load(handle), list):
        raise SystemExit("上传文件不是 JSON 数组")

stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
backup = target.with_name(f"{target.name}.bak-{stamp}-{os.getpid()}")
os.link(target, backup)
os.chmod(staged, 0o644)
# Flask 按 mtime 缓存题库；确保即使本地文件时间戳较旧也能触发重新加载。
old_mtime = target.stat().st_mtime
new_mtime = max(datetime.now(timezone.utc).timestamp(), old_mtime + 1)
os.utime(staged, (new_mtime, new_mtime))
os.replace(staged, target)
if sha256(target) != expected_new_sha:
    rollback = target.with_name(target.name + ".rollback-temp")
    os.link(backup, rollback)
    os.replace(rollback, target)
    raise SystemExit("发布后校验失败，已恢复旧题库")
print(json.dumps({"backup": str(backup), "sha256": expected_new_sha}, ensure_ascii=False))
'''

REMOTE_RESTART = r'''
set -euo pipefail
EXPECTED_SHA="$1"
EXPECTED_COUNT="$2"
sudo -v
PROJECTS="$(sudo docker ps --filter 'label=com.docker.compose.service=nginx' --format '{{.Label "com.docker.compose.project"}}')"
if [ -z "$PROJECTS" ] || [ "$(printf '%s\n' "$PROJECTS" | wc -l)" -ne 1 ]; then
    echo '无法唯一确定正在对外服务的 Docker Compose 项目，已停止操作' >&2
    exit 1
fi
PROJECT="$PROJECTS"
EXISTING="$(sudo docker ps --filter "label=com.docker.compose.project=$PROJECT" --filter 'label=com.docker.compose.service=flask-app' -q)"
if [ -z "$EXISTING" ] || [ "$(printf '%s\n' "$EXISTING" | wc -l)" -ne 1 ]; then
    echo '无法唯一确定正在对外服务的 Flask 容器，已停止操作' >&2
    exit 1
fi
COMPOSE="$(readlink -f /opt/hangfudao/current/docker-compose.prod.yml)"
echo "正在更新线上项目：$PROJECT"
sudo docker compose -p "$PROJECT" --env-file /opt/hangfudao/shared/.env -f "$COMPOSE" up -d --force-recreate --no-deps flask-app
CID="$(sudo docker ps --filter "label=com.docker.compose.project=$PROJECT" --filter 'label=com.docker.compose.service=flask-app' -q)"
if [ -z "$CID" ] || [ "$(printf '%s\n' "$CID" | wc -l)" -ne 1 ]; then
    echo '重建后无法确定 Flask 容器' >&2
    exit 1
fi
LIVE_SHA="$(sudo docker exec "$CID" sha256sum /app/app_pregenerator/problem_bank.json | awk '{print $1}')"
LIVE_COUNT="$(sudo docker exec "$CID" python3 -c 'import json; print(len(json.load(open("/app/app_pregenerator/problem_bank.json"))))')"
if [ "$LIVE_SHA" != "$EXPECTED_SHA" ] || [ "$LIVE_COUNT" != "$EXPECTED_COUNT" ]; then
    echo "容器题库校验失败：实际 $LIVE_COUNT 道，SHA256=$LIVE_SHA" >&2
    exit 1
fi
for attempt in $(seq 1 18); do
    STATUS="$(sudo docker inspect --format '{{.State.Health.Status}}' "$CID")"
    if [ "$STATUS" = healthy ]; then
        curl --fail --silent --show-error http://127.0.0.1/healthz >/dev/null
        echo "上线完成：$LIVE_COUNT 道题；Flask 与网页入口均健康"
        exit 0
    fi
    sleep 5
done
echo '题库已进入容器，但服务健康检查未通过，请检查线上日志' >&2
exit 1
'''


class PublishError(Exception):
    pass


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def inspect_local() -> tuple[int, set[str], str, int]:
    if not LOCAL_BANK.is_file():
        raise PublishError(f"本地题库不存在：{LOCAL_BANK}")
    before = LOCAL_BANK.stat()
    try:
        with LOCAL_BANK.open(encoding="utf-8") as handle:
            items = json.load(handle)
    except (OSError, json.JSONDecodeError) as exc:
        raise PublishError(f"本地题库读取失败：{exc}") from exc
    if not isinstance(items, list) or not items:
        raise PublishError("本地题库必须是非空 JSON 数组")
    ids: set[str] = set()
    for index, item in enumerate(items, 1):
        if not isinstance(item, dict):
            raise PublishError(f"第 {index} 道题不是 JSON 对象")
        for key in ("id", "topic", "difficulty", "problem", "standard_answer"):
            if not isinstance(item.get(key), str) or not item[key].strip():
                raise PublishError(f"第 {index} 道题缺少有效的 {key}")
        if not isinstance(item.get("modules"), dict) or not item["modules"]:
            raise PublishError(f"第 {index} 道题缺少预加载模块 modules")
        for module in ("思路", "框架", "伪代码", "核心语句"):
            value = item["modules"].get(module)
            if not isinstance(value, str) or not value.strip():
                raise PublishError(f"第 {index} 道题缺少预加载内容：{module}")
        if item["id"] in ids:
            raise PublishError(f"本地题库存在重复 ID：{item['id']}")
        ids.add(item["id"])
    digest = sha256_file(LOCAL_BANK)
    after = LOCAL_BANK.stat()
    if (before.st_size, before.st_mtime_ns) != (after.st_size, after.st_mtime_ns):
        raise PublishError("本地题库在检查过程中发生变化；请等待批量任务完成后重试")
    return len(items), ids, digest, after.st_size


def remote_python(host: str, code: str, *args: str) -> dict:
    command = shlex.join(["python3", "-c", code, *args])
    completed = subprocess.run(
        ["ssh", "-o", "BatchMode=yes", "-o", "ConnectTimeout=10", host, command],
        text=True, capture_output=True, check=False,
    )
    if completed.returncode:
        raise PublishError(completed.stderr.strip() or completed.stdout.strip() or "远程检查失败")
    try:
        return json.loads(completed.stdout)
    except json.JSONDecodeError as exc:
        raise PublishError(f"无法读取服务器校验结果：{completed.stdout[:300]}") from exc


def main() -> int:
    parser = argparse.ArgumentParser(description="校验并发布本地知识点题库到线上服务器")
    parser.add_argument("--host", default=DEFAULT_HOST, help=f"SSH 目标（默认 {DEFAULT_HOST}）")
    parser.add_argument("--dry-run", action="store_true", help="仅检查，不上传或重建容器")
    parser.add_argument("--restart", action="store_true", help="题库内容未变时也重建线上 Flask 容器")
    parser.add_argument("--allow-removals", action="store_true", help="允许本地题库删掉线上已有题目")
    args = parser.parse_args()

    count, local_ids, local_sha, local_size = inspect_local()
    remote = remote_python(args.host, REMOTE_INSPECT, REMOTE_BANK)
    remote_ids = set(remote["ids"])
    missing = remote_ids - local_ids
    added = local_ids - remote_ids
    print(f"本地 {count} 道；线上 {remote['count']} 道；新增 {len(added)} 道；将移除 {len(missing)} 道")
    if missing and not args.allow_removals:
        examples = "、".join(sorted(missing)[:5])
        raise PublishError(f"本地缺少线上已有题目，已停止覆盖（例如：{examples}）。先合并题库，再发布")

    changed = local_sha != remote["sha256"]
    if not changed and not args.restart:
        print("本地与线上题库完全一致，无需发布")
        return 0
    if changed and remote["free_bytes"] < local_size + 64 * 1024 * 1024:
        raise PublishError("服务器剩余空间不足以安全上传新题库")
    if args.dry_run:
        print("检查通过；尚未上传或重建容器")
        return 0

    backup = None
    if changed:
        staged = f"{REMOTE_BANK}.upload-{uuid.uuid4().hex}"
        print("正在上传题库暂存文件……", flush=True)
        subprocess.run(["rsync", "-a", "--progress", str(LOCAL_BANK), f"{args.host}:{staged}"], check=True)
        installed = remote_python(args.host, REMOTE_INSTALL, REMOTE_BANK, staged, remote["sha256"], local_sha)
        backup = installed["backup"]
        print(f"线上文件已更新；旧版备份：{backup}", flush=True)

    print("正在重建实际对外服务的 Flask 容器；如提示 sudo，请在终端输入服务器密码……", flush=True)
    remote_command = shlex.join(["bash", "-lc", REMOTE_RESTART, "--", local_sha, str(count)])
    completed = subprocess.run(["ssh", "-tt", args.host, remote_command], check=False)
    if completed.returncode:
        note = f"；旧版备份：{backup}" if backup else ""
        raise PublishError(f"线上容器重建或验证未完成{note}。请勿将本次发布视为成功")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (PublishError, subprocess.CalledProcessError) as exc:
        print(f"发布失败：{exc}", file=sys.stderr)
        sys.exit(1)
