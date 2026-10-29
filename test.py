"""Compatibility entrypoint for the unified Qwen 3.8 connectivity test."""

from test_xiaohang_api import test_xiaohang_api


if __name__ == "__main__":
    raise SystemExit(0 if test_xiaohang_api() else 1)
