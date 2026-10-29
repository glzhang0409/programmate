#!/usr/bin/env python3
"""Test the single configured Qwen 3.8 connection."""

from dotenv import load_dotenv

from llm_settings import build_qwen_client, get_qwen_extra_body, get_qwen_settings


load_dotenv()


def test_xiaohang_api():
    try:
        base_url, _, model = get_qwen_settings()
        client, model = build_qwen_client(timeout=60)
        print(f"测试 Qwen 3.8：{base_url} / {model}")
        response = client.chat.completions.create(
            model=model,
            messages=[{"role": "user", "content": "只回复 OK"}],
            temperature=0,
            max_tokens=16,
            timeout=60,
            extra_body=get_qwen_extra_body(),
        )
        content = (response.choices[0].message.content or "").strip()
        print(f"响应：{content}")
        return bool(content)
    except Exception as error:
        print(f"Qwen 3.8 测试失败：{error}")
        return False


if __name__ == "__main__":
    raise SystemExit(0 if test_xiaohang_api() else 1)
