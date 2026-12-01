"""Structured request logging and optional feedback.

One JSON object per line. Full question and answer text are NOT stored unless
``[logging] store_full_text = true``. Secrets, tokens and document content are
never logged; only authorised document IDs are.
"""
from __future__ import annotations

import json
import threading
import time
from pathlib import Path

_LOCK = threading.Lock()

FEEDBACK_CATEGORIES = {"wrong_answer", "missing_citation", "wrong_citation", "wrong_numbers", "language",
                       "should_have_answered", "should_have_refused", "slow", "other"}


class JsonlLog:
    def __init__(self, path: Path):
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)

    def write(self, record: dict) -> None:
        line = json.dumps(record, ensure_ascii=False, default=str)
        with _LOCK, open(self.path, "a", encoding="utf-8") as fh:
            fh.write(line + "\n")

    def read(self) -> list[dict]:
        if not self.path.exists():
            return []
        with open(self.path, encoding="utf-8") as fh:
            return [json.loads(l) for l in fh if l.strip()]


def now_iso() -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
