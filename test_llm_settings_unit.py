import os
import unittest
from unittest.mock import patch

import llm_settings


class QwenSettingsTest(unittest.TestCase):
    def test_fast_defaults(self):
        with patch.dict(os.environ, {"QWEN_API_KEY": "test-key"}, clear=True):
            _, _, model = llm_settings.get_qwen_settings()
            self.assertEqual(model, "qwen3.8-flash")
            self.assertEqual(llm_settings.get_qwen_extra_body(), {"enable_thinking": False})

    def test_explicit_thinking_override(self):
        with patch.dict(
            os.environ,
            {"QWEN_API_KEY": "test-key", "QWEN_ENABLE_THINKING": "true"},
            clear=True,
        ):
            self.assertEqual(llm_settings.get_qwen_extra_body(), {"enable_thinking": True})

    def test_invalid_thinking_value_is_rejected(self):
        with patch.dict(
            os.environ,
            {"QWEN_API_KEY": "test-key", "QWEN_ENABLE_THINKING": "sometimes"},
            clear=True,
        ):
            with self.assertRaisesRegex(ValueError, "QWEN_ENABLE_THINKING"):
                llm_settings.get_qwen_enable_thinking()


if __name__ == "__main__":
    unittest.main()
