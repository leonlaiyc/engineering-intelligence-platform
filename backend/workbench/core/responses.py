"""Response codes with fixed bilingual templates.

Expected errors are answered from these templates, never by a model call, so
they cost no tokens and cannot leak model-generated content.
"""
from __future__ import annotations

from dataclasses import dataclass
from enum import Enum


@dataclass(frozen=True)
class CodeSpec:
    layer: str           # where the decision is made
    http_status: int
    log_level: str       # logging requirement
    en: str
    zh: str
    user_action_en: str
    user_action_zh: str


class Code(str, Enum):
    SUCCESS = "SUCCESS"
    INVALID_REQUEST = "INVALID_REQUEST"
    OUT_OF_SCOPE = "OUT_OF_SCOPE"
    UNAUTHORIZED = "UNAUTHORIZED"
    ACCESS_DENIED = "ACCESS_DENIED"
    INVALID_EQUIPMENT = "INVALID_EQUIPMENT"
    INVALID_TIME_RANGE = "INVALID_TIME_RANGE"
    CLARIFICATION_REQUIRED = "CLARIFICATION_REQUIRED"
    INSUFFICIENT_EVIDENCE = "INSUFFICIENT_EVIDENCE"
    PARTIAL_DATA = "PARTIAL_DATA"
    RATE_LIMITED = "RATE_LIMITED"
    QUOTA_EXCEEDED = "QUOTA_EXCEEDED"
    VALIDATION_FAILED = "VALIDATION_FAILED"
    SERVICE_UNAVAILABLE = "SERVICE_UNAVAILABLE"


SPECS: dict[Code, CodeSpec] = {
    Code.SUCCESS: CodeSpec("response", 200, "info", "", "", "", ""),
    Code.INVALID_REQUEST: CodeSpec(
        "input validation", 400, "info",
        "The request could not be processed. Please enter a question of up to {max_chars} characters.",
        "無法處理此請求。請輸入不超過 {max_chars} 個字元的問題。",
        "Shorten or rephrase the question.", "請縮短或重新描述問題。"),
    Code.OUT_OF_SCOPE: CodeSpec(
        "intent classification", 200, "info",
        "This workbench only answers questions about plasma etching and chamber pressure control, "
        "and provides operational data for Tools A, B and C.",
        "本工作台目前只支援電漿蝕刻與腔體壓力控制相關知識，以及 Tool A、B、C 的設備營運數據查詢。",
        "Try one of the suggested questions.", "請試試建議的問題。"),
    Code.UNAUTHORIZED: CodeSpec(
        "session authentication", 401, "warning",
        "Your session is missing, invalid or expired. Please start a new demo session.",
        "工作階段不存在、無效或已過期，請重新開始示範工作階段。",
        "Reload the page to obtain a new session.", "請重新整理頁面以取得新的工作階段。"),
    Code.ACCESS_DENIED: CodeSpec(
        "function authorization", 403, "warning",
        "Your current role cannot use this function. {required_role_en}",
        "您目前的角色無法使用此功能。{required_role_zh}",
        "Switch to a sandbox role that includes this function.", "請切換到具有此功能的示範角色。"),
    Code.INVALID_EQUIPMENT: CodeSpec(
        "parameter validation", 200, "info",
        "Tool '{tool}' is not available. Supported tools: A, B, C.",
        "找不到機台「{tool}」。目前支援的機台：A、B、C。",
        "Choose Tool A, B or C.", "請選擇 Tool A、B 或 C。"),
    Code.INVALID_TIME_RANGE: CodeSpec(
        "parameter validation", 200, "info",
        "The time range must be between {min_days} and {max_days} days.",
        "查詢期間必須介於 {min_days} 到 {max_days} 天之間。",
        "Choose a period of 1 to 30 days.", "請選擇 1 到 30 天的期間。"),
    Code.CLARIFICATION_REQUIRED: CodeSpec(
        "parameter extraction", 200, "info",
        "Please tell me {missing_en}.",
        "請補充{missing_zh}。",
        "Add the missing tool or time range.", "請補充缺少的機台或期間。"),
    Code.INSUFFICIENT_EVIDENCE: CodeSpec(
        "evidence sufficiency check", 200, "info",
        "The documents available to your role do not contain enough evidence to answer this reliably.",
        "您的角色可存取的文件中，沒有足夠證據可以可靠地回答這個問題。",
        "Rephrase the question or ask about one of the supported topics.", "請重新描述問題，或詢問支援的主題。"),
    Code.PARTIAL_DATA: CodeSpec(
        "data validation", 200, "info",
        "Data returned with known gaps; see the Data Quality section before drawing conclusions.",
        "已回傳資料，但有已知缺漏；下結論前請先查看資料品質區塊。",
        "Review data quality issues.", "請檢視資料品質問題。"),
    Code.RATE_LIMITED: CodeSpec(
        "rate limit", 429, "warning",
        "You have reached today's request limit for this session. Static examples remain available.",
        "此工作階段今日的請求次數已達上限。仍可瀏覽靜態示範內容。",
        "Try again tomorrow or browse the static examples.", "請明天再試，或瀏覽靜態示範。"),
    Code.QUOTA_EXCEEDED: CodeSpec(
        "budget reservation", 429, "warning",
        "The demo's model budget for this period is used up. Static examples remain available.",
        "示範系統本期的模型使用額度已用完。仍可瀏覽靜態示範內容。",
        "Browse the static examples.", "請瀏覽靜態示範。"),
    Code.VALIDATION_FAILED: CodeSpec(
        "output validation", 200, "error",
        "The generated answer failed validation and was withheld.",
        "產生的回答未通過驗證，因此未顯示。",
        "Try rephrasing the question.", "請嘗試重新描述問題。"),
    Code.SERVICE_UNAVAILABLE: CodeSpec(
        "service", 503, "error",
        "The service is temporarily unavailable. Static examples remain available.",
        "服務暫時無法使用。仍可瀏覽靜態示範內容。",
        "Try again later.", "請稍後再試。"),
}

ROLE_NAMES = {"viewer": ("Viewer", "檢視者"), "engineer": ("Engineer", "工程師"), "analyst": ("Analyst", "分析師")}

SUGGESTED_QUESTIONS = {
    "en": [
        "How does plasma etching work?",
        "What is the role of the throttle valve?",
        "How is chamber pressure controlled?",
        "What factors affect chamber pressure stability?",
        "Provide operational data for Tool C over the past 7 days.",
    ],
    "zh-Hant": [
        "電漿蝕刻是如何運作的？",
        "節流閥的功能是什麼？",
        "腔體壓力是如何控制的？",
        "哪些因素會影響腔體壓力的穩定性？",
        "幫我整理 Tool C 最近七天的設備數據。",
    ],
}


def render(code: Code, lang: str, **kw) -> dict:
    spec = SPECS[code]
    zh = lang == "zh-Hant"
    defaults = {"max_chars": 500, "min_days": 1, "max_days": 30, "tool": "?",
                "missing_en": "the missing information", "missing_zh": "缺少的資訊",
                "required_role_en": "", "required_role_zh": ""}
    defaults.update(kw)
    return {
        "code": code.value,
        "message": (spec.zh if zh else spec.en).format(**defaults),
        "user_action": spec.user_action_zh if zh else spec.user_action_en,
        "layer": spec.layer,
    }
