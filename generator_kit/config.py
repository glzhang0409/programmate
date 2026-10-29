"""
配置文件 - 存放API配置和系统参数
"""

import os

# LLM API 配置：统一使用 Qwen 3.8
LLM_CONFIG = {
    "api_key": os.getenv("QWEN_API_KEY", ""),
    "base_url": os.getenv("QWEN_BASE_URL", "https://dashscope.aliyuncs.com/compatible-mode/v1"),
    "model": os.getenv("QWEN_MODEL", "qwen3.8-flash"),
    "enable_thinking": os.getenv("QWEN_ENABLE_THINKING", "false").strip().lower() in {"1", "true", "yes", "on"},
    "timeout": 120,
    "max_retries": 3,
}

# C语言数据类型范围
C_DATA_TYPES = {
    "char": {"min": -128, "max": 127},
    "unsigned char": {"min": 0, "max": 255},
    "short": {"min": -32768, "max": 32767},
    "unsigned short": {"min": 0, "max": 65535},
    "int": {"min": -2147483648, "max": 2147483647},
    "unsigned int": {"min": 0, "max": 4294967295},
    "long long": {"min": -9223372036854775808, "max": 9223372036854775807},
    "unsigned long long": {"min": 0, "max": 18446744073709551615},
}

# 测试点生成配置
TESTCASE_CONFIG = {
    "default_count": 10,  # 默认生成测试点数量
    "output_dir": "./testcases",  # 输出目录
    "include_edge_cases": True,  # 包含边界测试
    "include_overflow_test": True,  # 包含溢出测试
    "include_stress_test": True,  # 包含压力测试
}
