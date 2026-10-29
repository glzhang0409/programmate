"""Unified Qwen configuration for every runtime LLM call."""

import os


DEFAULT_QWEN_BASE_URL = "https://dashscope.aliyuncs.com/compatible-mode/v1"
DEFAULT_QWEN_MODEL = "qwen3.8-flash"
DEFAULT_QWEN_ENABLE_THINKING = False


def _read_bool_env(name, default=False):
    raw_value = os.getenv(name)
    if raw_value is None:
        return default
    normalized = raw_value.strip().lower()
    if normalized in {"1", "true", "yes", "on"}:
        return True
    if normalized in {"0", "false", "no", "off"}:
        return False
    raise ValueError(f"{name} 必须是 true/false、1/0、yes/no 或 on/off")


def get_qwen_settings():
    base_url = os.getenv("QWEN_BASE_URL", DEFAULT_QWEN_BASE_URL).strip().rstrip("/")
    api_key = os.getenv("QWEN_API_KEY", "").strip()
    model = os.getenv("QWEN_MODEL", DEFAULT_QWEN_MODEL).strip()
    if not api_key:
        raise ValueError("QWEN_API_KEY 未配置，请在 .env 中设置")
    return base_url, api_key, model


def get_qwen_enable_thinking():
    """Return whether DashScope thinking mode should be enabled."""
    return _read_bool_env("QWEN_ENABLE_THINKING", DEFAULT_QWEN_ENABLE_THINKING)


def get_qwen_extra_body():
    """Extra OpenAI-compatible request fields understood by DashScope."""
    return {"enable_thinking": get_qwen_enable_thinking()}


def build_qwen_client(timeout=120):
    from openai import OpenAI

    base_url, api_key, model = get_qwen_settings()
    return OpenAI(api_key=api_key, base_url=base_url, timeout=timeout), model


def qwen_chat_completions_url():
    base_url, _, _ = get_qwen_settings()
    return f"{base_url}/chat/completions"
