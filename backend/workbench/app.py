"""Request orchestration shared by the REST API and the evaluation runner.

Order of checks (cheap and deterministic first):
    input validation -> session authentication -> rate limit -> intent classification
    -> function authorisation -> parameter validation -> service
    (knowledge: scope -> authorised retrieval -> sufficiency -> budget reservation -> LLM
     -> output validation; equipment: fixed SQL templates -> Python statistics)
    -> structured log
There is no response cache, so no cache can leak across roles.
"""
from __future__ import annotations

import json
import re
import time
import uuid
from dataclasses import dataclass
from datetime import date
from pathlib import Path
from typing import Any

from .core.auth import Permission, Role, Session, TokenError, TokenSigner, allowed_access_levels, has_permission
from .core.config import get_settings, resolve_path
from .core.ledger import Ledger, Limits, QuotaExceeded, RateLimited, hash_ip
from .core.logs import FEEDBACK_CATEGORIES, JsonlLog, now_iso
from .core.responses import ROLE_NAMES, SUGGESTED_QUESTIONS, Code, render
from .equipment.params import extract, looks_like_data_request
from .equipment.service import DataServiceError, EquipmentDataService
from .knowledge.index import VectorIndex, build_embedder
from .knowledge.service import PROMPT_VERSION, KnowledgeService
from .llm.providers import LLMProvider, ProviderError, build_provider, cost_usd, estimate_tokens

CJK = re.compile(r"[㐀-鿿豈-﫿]")


def detect_language(text: str) -> str:
    return "zh-Hant" if CJK.search(text) else "en"


@dataclass
class Outcome:
    http_status: int
    body: dict


class Workbench:
    def __init__(self, settings: dict | None = None, provider: LLMProvider | None = None,
                 index_dir: Path | None = None, embedder=None, signer: TokenSigner | None = None):
        self.settings = settings or get_settings()
        s = self.settings
        self.signer = signer or TokenSigner(ttl_seconds=s["auth"]["token_ttl_seconds"])
        self.ledger = Ledger(resolve_path(s["budget"]["ledger_path"]), Limits(
            s["limits"]["requests_per_session_per_day"], s["limits"]["requests_per_ip_per_day"],
            s["budget"]["global_daily_usd"], s["budget"]["global_monthly_usd"], s["budget"]["per_session_daily_tokens"]))
        self.log = JsonlLog(resolve_path(s["logging"]["log_path"]))
        self.feedback_log = JsonlLog(resolve_path(s["logging"]["feedback_path"]))
        self.provider = provider or build_provider(s)
        self.data = EquipmentDataService(resolve_path(s["data"]["database_path"]),
                                         date.fromisoformat(s["data"]["snapshot_date"]),
                                         s["data"]["min_lookback_days"], s["data"]["max_lookback_days"],
                                         s["data"]["baseline_days"])
        kcfg = s["knowledge"]
        idx_dir = index_dir or resolve_path(kcfg["index_dir"])
        self.index = VectorIndex.load(idx_dir)
        self.embedder = embedder or build_embedder(self.index.manifest["embedding_backend"],
                                                   self.index.manifest["embedding_model"],
                                                   str(resolve_path(kcfg.get("model_cache_dir", ".cache/fastembed"))))
        captions = json.loads(resolve_path("knowledge/image_captions.json").read_text(encoding="utf-8"))
        self.image_meta = {i["image_id"]: i for i in captions["images"]}
        self.knowledge = KnowledgeService(self.index, self.embedder, s, self.image_meta)

    # -- sessions ----------------------------------------------------------------
    def new_session(self, role: str) -> dict:
        token, sess = self.signer.issue(Role(role))
        return {"token": token, "role": sess.role.value, "expires_at": sess.expires_at,
                "notice": "Sandbox demo session. Roles demonstrate access control; this is not enterprise authentication."}

    def authenticate(self, token: str | None) -> Session:
        return self.signer.verify(token)

    # -- main entry ----------------------------------------------------------------
    def ask(self, token: str | None, question: Any, output_language: str = "auto", ip: str = "0.0.0.0") -> Outcome:
        t0 = time.perf_counter()
        rid = uuid.uuid4().hex[:16]
        rec: dict[str, Any] = {"request_id": rid, "timestamp": now_iso(), "prompt_version": PROMPT_VERSION,
                               "index_version": self.index.manifest.get("index_version"),
                               "dataset_version": self.settings["data"]["dataset_version"],
                               "model": self.provider.model, "provider": self.provider.name}
        lang = "en"
        try:
            out = self._ask(rec, token, question, output_language, ip)
            lang = rec.get("language", "en")
        except Exception as exc:  # noqa: BLE001 - last-resort guard; details go to the log, not the user
            rec["error"] = type(exc).__name__
            out = self._reply(rec, Code.SERVICE_UNAVAILABLE, lang)
        rec["latency_ms"] = round((time.perf_counter() - t0) * 1000, 1)
        rec["response_code"] = out.body["code"]
        if self.settings["logging"]["store_full_text"] and isinstance(question, str):
            rec["question_text"] = question
        self.log.write(rec)
        out.body["request_id"] = rid
        return out

    def _reply(self, rec: dict, code: Code, lang: str, **kw) -> Outcome:
        from .core.responses import SPECS
        body = render(code, lang, **kw)
        if code in (Code.OUT_OF_SCOPE, Code.INSUFFICIENT_EVIDENCE):
            body["suggested_questions"] = SUGGESTED_QUESTIONS[lang]
        if code in (Code.RATE_LIMITED, Code.QUOTA_EXCEEDED, Code.SERVICE_UNAVAILABLE):
            body["static_demo"] = "/static-demo.html"
        return Outcome(SPECS[code].http_status, body)

    def _ask(self, rec: dict, token, question, output_language: str, ip: str) -> Outcome:
        max_chars = self.settings["limits"]["max_input_chars"]
        # 1. input validation
        if not isinstance(question, str) or not question.strip() or len(question) > max_chars \
                or output_language not in ("auto", "en", "zh-Hant"):
            rec["stage"] = "input_validation"
            return self._reply(rec, Code.INVALID_REQUEST, detect_language(question) if isinstance(question, str) else "en",
                               max_chars=max_chars)
        question = question.strip()
        lang = detect_language(question) if output_language == "auto" else output_language
        rec["language"] = lang
        rec["input_language"] = detect_language(question)
        # 2. session authentication
        try:
            sess = self.authenticate(token)
        except TokenError as exc:
            rec["stage"], rec["auth"] = "authentication", str(exc)
            return self._reply(rec, Code.UNAUTHORIZED, lang)
        rec["session"] = sess.session_id[:8]
        rec["role"] = sess.role.value
        # 3. rate limit
        try:
            quota = self.ledger.count_request(sess.session_id, hash_ip(ip))
            rec["session_requests_remaining"] = quota["session_remaining"]
        except RateLimited as exc:
            rec["stage"], rec["rate_limit_scope"] = "rate_limit", str(exc)
            return self._reply(rec, Code.RATE_LIMITED, lang)
        # 4. intent classification (deterministic rules first, embeddings for scope)
        ex = extract(question)
        if looks_like_data_request(question, ex):
            rec["intent"] = "equipment_data_overview"
            return self._equipment(rec, sess, ex, lang)
        rec["intent"] = "knowledge_question"
        return self._knowledge(rec, sess, question, lang)

    # -- Function 2 ------------------------------------------------------------------
    def _equipment(self, rec: dict, sess: Session, ex, lang: str) -> Outcome:
        if not has_permission(sess.role, Permission.EQUIPMENT_DATA):
            rec["authorization"] = "denied"
            return self._reply(rec, Code.ACCESS_DENIED, lang,
                               required_role_en="Equipment data requires the Analyst role.",
                               required_role_zh="設備數據需要「分析師」角色。")
        rec["authorization"] = "granted"
        if ex.tool_raw and not ex.tool_id:
            return self._reply(rec, Code.INVALID_EQUIPMENT, lang, tool=ex.tool_raw[:12])
        missing_en, missing_zh = [], []
        if not ex.tool_id:
            missing_en.append("which tool (A, B or C)"); missing_zh.append("機台（A、B 或 C）")
        if ex.lookback_days is None:
            missing_en.append("how many days to look back (1-30)"); missing_zh.append("查詢天數（1–30 天）")
        if missing_en:
            return self._reply(rec, Code.CLARIFICATION_REQUIRED, lang,
                               missing_en=" and ".join(missing_en), missing_zh="與".join(missing_zh))
        try:
            pkg = self.data.data_package(ex.tool_id, ex.lookback_days)
        except DataServiceError as exc:
            rec["params"] = {"tool_id": ex.tool_id, "lookback_days": ex.lookback_days}
            code = Code(exc.code)
            return self._reply(rec, code, lang, tool=ex.tool_id)
        rec["params"] = {"tool_id": pkg["request"]["tool_id"], "lookback_days": ex.lookback_days}
        code = Code.PARTIAL_DATA if pkg["data_quality"]["status"] == "PARTIAL_DATA" else Code.SUCCESS
        body = render(code, lang) if code != Code.SUCCESS else {"code": "SUCCESS", "message": "", "user_action": ""}
        body.update({"intent": "equipment_data_overview",
                     "parameters": {"intent": "equipment_data_overview", "tool_id": pkg["request"]["tool_id"],
                                    "lookback_days": ex.lookback_days, "output_language": lang},
                     "data_package": pkg,
                     "related_knowledge": SUGGESTED_QUESTIONS[lang][2:4]})
        return Outcome(200, body)

    # -- Function 1 ------------------------------------------------------------------
    def _knowledge(self, rec: dict, sess: Session, question: str, lang: str) -> Outcome:
        levels = allowed_access_levels(sess.role)
        rec["authorization"] = "granted"
        rec["allowed_access_levels"] = sorted(levels)
        k = self.knowledge
        qvec, hits = k.retrieve(question, levels)
        scope = k.scope_score(qvec)
        rec["scope_score"] = round(scope, 4)
        rec["retrieved_ids"] = [h.chunk.chunk_id for h in hits]
        rec["retrieved_scores"] = [round(h.score, 4) for h in hits]
        if scope < self.settings["knowledge"]["min_scope_score"]:
            return self._reply(rec, Code.OUT_OF_SCOPE, lang)
        if not k.sufficient(hits):
            return self._reply(rec, Code.INSUFFICIENT_EVIDENCE, lang)
        evidence = k.build_context(hits)
        system = k.system_prompt(lang, words=int(self.settings["budget"].get("answer_target_tokens", 600) * 0.6))
        user = k.render_user_prompt(question, evidence)
        max_out = self.settings["budget"]["max_output_tokens"]
        est_in = estimate_tokens(system + user)
        reserve_usd = cost_usd(est_in, max_out, self.settings)
        try:
            rid = self.ledger.reserve(sess.session_id, reserve_usd, est_in + max_out, "knowledge_answer")
        except QuotaExceeded as exc:
            rec["budget"] = str(exc)
            return self._reply(rec, Code.QUOTA_EXCEEDED, lang)
        try:
            result = self.provider.generate(system, user, max_out)
        except ProviderError as exc:
            (self.ledger.mark_unknown if exc.reached_provider else self.ledger.release)(rid)
            rec["provider_error"] = str(exc)[:200]
            return self._reply(rec, Code.SERVICE_UNAVAILABLE, lang)
        # A mock call costs nothing: it is settled at $0 (the reservation above still exercises the budget gate
        # at the configured model's prices). Real providers are settled at measured token usage.
        actual = 0.0 if self.provider.is_mock else cost_usd(result.input_tokens, result.output_tokens, self.settings)
        if result.usage_known:
            self.ledger.settle(rid, result.input_tokens, result.output_tokens, actual)
        else:
            self.ledger.mark_unknown(rid)
        rec.update({"input_tokens": result.input_tokens, "output_tokens": result.output_tokens,
                    "total_tokens": result.input_tokens + result.output_tokens, "estimated_cost_usd": round(actual, 6)})
        status, cited, err = k.validate(result.text, evidence)
        rec["validation"] = status
        if status == "insufficient":
            return self._reply(rec, Code.INSUFFICIENT_EVIDENCE, lang)
        if status == "invalid":
            rec["validation_error"] = err
            return self._reply(rec, Code.VALIDATION_FAILED, lang)
        by_id = {e.eid: e for e in evidence}
        citations = [k.citation_record(by_id[c]) for c in cited]
        rec["cited_ids"] = [c["chunk_id"] for c in citations]
        limitations = []
        if any(c["source_id"].startswith("PAT-") for c in citations):
            limitations.append("Patent evidence describes one claimed approach, not general industry practice."
                               if lang == "en" else "專利證據描述的是一種申請保護的方法，不代表業界普遍做法。")
        if self.provider.is_mock:
            limitations.append("MOCK PROVIDER: this answer was assembled extractively from the retrieved evidence by an "
                               "offline mock. It is not generated by a language model and says nothing about model quality."
                               if lang == "en" else
                               "模擬模式：此回答由離線模擬器直接擷取檢索到的證據組成，並非語言模型生成，不代表模型品質。")
        status_info = self.ledger.status(sess.session_id)
        body = {"code": "SUCCESS", "intent": "knowledge_question", "answer": result.text, "citations": citations,
                "images": k.images_for(hits), "limitations": limitations,
                "usage": {"input_tokens": result.input_tokens, "output_tokens": result.output_tokens,
                          "estimated_cost_usd": round(actual, 6), "provider": self.provider.name, "model": result.model,
                          "session_requests_remaining": status_info.get("session_requests_remaining"),
                          "global_daily_remaining_usd": status_info["global_daily_remaining_usd"]}}
        return Outcome(200, body)

    # -- feedback -------------------------------------------------------------------
    def feedback(self, token: str | None, request_id: str, helpful: bool, category: str | None) -> Outcome:
        try:
            sess = self.authenticate(token)
        except TokenError:
            return Outcome(401, render(Code.UNAUTHORIZED, "en"))
        if not re.fullmatch(r"[0-9a-f]{16}", request_id or "") or (category and category not in FEEDBACK_CATEGORIES):
            return Outcome(400, render(Code.INVALID_REQUEST, "en"))
        self.feedback_log.write({"timestamp": now_iso(), "request_id": request_id, "session": sess.session_id[:8],
                                 "helpful": bool(helpful), "category": category})
        return Outcome(200, {"code": "SUCCESS"})

    def role_names(self) -> dict:
        return {r: {"en": v[0], "zh-Hant": v[1]} for r, v in ROLE_NAMES.items()}
