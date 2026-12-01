"""Natural-language parameter extraction for equipment data requests.

Deterministic rules run first (English, Traditional Chinese, mixed input). The
result is a structured request that the backend validates again before any
query runs. An optional LLM structured-output fallback can be plugged in by the
orchestrator for inputs the rules cannot parse; its output goes through the same
validation.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field

from pydantic import BaseModel, Field, field_validator

ZH_DIGITS = {"零": 0, "〇": 0, "一": 1, "二": 2, "兩": 2, "两": 2, "三": 3, "四": 4, "五": 5, "六": 6, "七": 7,
             "八": 8, "九": 9}
EN_NUMBERS = {"one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8, "nine": 9,
              "ten": 10, "eleven": 11, "twelve": 12, "thirteen": 13, "fourteen": 14, "fifteen": 15, "twenty": 20,
              "twenty-one": 21, "thirty": 30, "sixty": 60, "ninety": 90}


class EquipmentDataRequest(BaseModel):
    """Structured parameters for Function 2 (also the LLM tool/structured-output schema)."""

    intent: str = Field("equipment_data_overview", pattern="^equipment_data_overview$")
    tool_id: str = Field(..., pattern="^[A-Za-z]$", description="Tool letter, e.g. 'C'")
    lookback_days: int = Field(..., description="Number of days ending at the snapshot date")
    output_language: str = Field("en", pattern="^(en|zh-Hant)$")

    @field_validator("tool_id")
    @classmethod
    def upper(cls, v: str) -> str:
        return v.upper()


def zh_number(text: str) -> int | None:
    """Parse simple Chinese numerals up to 99 (e.g. 七, 十四, 二十, 三十)."""
    if not text:
        return None
    if all(c in ZH_DIGITS for c in text):
        return int("".join(str(ZH_DIGITS[c]) for c in text)) if len(text) > 1 else ZH_DIGITS[text]
    if "十" in text:
        left, _, right = text.partition("十")
        tens = ZH_DIGITS.get(left, None) if left else 1
        ones = ZH_DIGITS.get(right, None) if right else 0
        if tens is None or ones is None:
            return None
        return tens * 10 + ones
    return None


@dataclass
class Extraction:
    tool_id: str | None = None
    tool_raw: str | None = None          # tool mention that could not be resolved (e.g. "Tool D")
    lookback_days: int | None = None
    days_raw: str | None = None
    signals: list[str] = field(default_factory=list)

    @property
    def mentions_tool(self) -> bool:
        return self.tool_id is not None or self.tool_raw is not None


_TOOL_PATTERNS = [
    re.compile(r"\btool[\s\-_]*([a-z])(?:'s)?\b", re.I),
    re.compile(r"\btool[\s\-_]+(\d+|[a-z]\d+)\b", re.I),       # e.g. "Tool 7", "Tool D2" -> invalid id
    re.compile(r"(?:機台|設備|機器)\s*([A-Za-z0-9]+)(?![A-Za-z0-9])"),
    re.compile(r"(?<![A-Za-z])([A-Za-z])\s*(?:機台|機|設備)"),
]
_DAY_PATTERNS: list[tuple[re.Pattern, callable]] = [
    (re.compile(r"(\d+)\s*(?:days?|d\b|天|日)", re.I), lambda m: int(m.group(1))),
    (re.compile(r"\b(" + "|".join(sorted(EN_NUMBERS, key=len, reverse=True)) + r")[\s\-]*days?\b", re.I),
     lambda m: EN_NUMBERS[m.group(1).lower()]),
    (re.compile(r"([零〇一二兩两三四五六七八九十]+)\s*(?:天|日)"), lambda m: zh_number(m.group(1))),
    (re.compile(r"(\d+)\s*(?:weeks?|週|周|星期|禮拜)", re.I), lambda m: 7 * int(m.group(1))),
    (re.compile(r"([一二兩两三四]+)\s*(?:個)?\s*(?:週|周|星期|禮拜)"), lambda m: 7 * (zh_number(m.group(1)) or 0)),
    (re.compile(r"\b(two|three|four)\s+weeks?\b", re.I), lambda m: 7 * EN_NUMBERS[m.group(1).lower()]),
    (re.compile(r"\bfortnight\b", re.I), lambda m: 14),
    (re.compile(r"\b(?:past|last|previous|this)\s+week\b|\ba week\b|上週|上周|這週|這周|本週|本周", re.I), lambda m: 7),
    (re.compile(r"\b(?:past|last|previous)\s+month\b|\ba month\b|上個月|一個月|近一月", re.I), lambda m: 30),
    (re.compile(r"(\d+)\s*(?:months?|個月)", re.I), lambda m: 30 * int(m.group(1))),
    (re.compile(r"\byesterday\b|昨天|昨日", re.I), lambda m: 1),
]


def extract(text: str) -> Extraction:
    ex = Extraction()
    for pat in _TOOL_PATTERNS:
        m = pat.search(text)
        if m:
            raw = m.group(1)
            if len(raw) == 1 and raw.isalpha():
                ex.tool_id = raw.upper()
            else:
                ex.tool_raw = raw
            ex.signals.append("tool")
            break
    for pat, conv in _DAY_PATTERNS:
        m = pat.search(text)
        if m:
            ex.days_raw = m.group(0)
            ex.lookback_days = conv(m)
            ex.signals.append("days")
            break
    return ex


DATA_KEYWORDS = re.compile(
    r"\b(data|dataset|performance|productivity|output|throughput|kpi|kpis|utili[sz]ation|uptime|downtime|"
    r"operational|operations|metrics?|report|trend|wafers?)\b|數據|資料|產出|產能|效能|表現|稼動|生產力|指標|報表|狀況|趨勢",
    re.I,
)


def looks_like_data_request(text: str, ex: Extraction | None = None) -> bool:
    ex = ex or extract(text)
    return ex.mentions_tool or bool(DATA_KEYWORDS.search(text)) and "days" in ex.signals
