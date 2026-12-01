"""Input validation, error templates, budget/rate limits, logging, output validation."""
from __future__ import annotations

import json
import threading

import pytest

from workbench.core.ledger import Ledger, Limits, QuotaExceeded, RateLimited
from workbench.core.responses import SPECS, Code, render
from workbench.llm.providers import LLMResult, ProviderError


# -- templates ---------------------------------------------------------------------------
@pytest.mark.parametrize("code", list(Code))
@pytest.mark.parametrize("lang", ["en", "zh-Hant"])
def test_every_code_has_templates(code, lang):
    body = render(code, lang)
    assert body["code"] == code.value
    if code is not Code.SUCCESS:
        assert body["message"] and body["user_action"]
        assert "{" not in body["message"]
    assert SPECS[code].layer and SPECS[code].http_status


def test_required_codes_present():
    required = {"SUCCESS", "INVALID_REQUEST", "OUT_OF_SCOPE", "UNAUTHORIZED", "ACCESS_DENIED", "INVALID_EQUIPMENT",
                "INVALID_TIME_RANGE", "CLARIFICATION_REQUIRED", "INSUFFICIENT_EVIDENCE", "PARTIAL_DATA", "RATE_LIMITED",
                "QUOTA_EXCEEDED", "VALIDATION_FAILED", "SERVICE_UNAVAILABLE"}
    assert required == {c.value for c in Code}


# -- input validation ------------------------------------------------------------------------
@pytest.mark.parametrize("q", ["", "   ", "x" * 501, None, 123])
def test_invalid_inputs(workbench, q):
    tok = workbench.new_session("viewer")["token"]
    out = workbench.ask(tok, q)
    assert out.body["code"] == "INVALID_REQUEST" and out.http_status == 400


def test_unauthenticated_request(workbench):
    out = workbench.ask("not-a-token", "How does plasma etching work?")
    assert out.body["code"] == "UNAUTHORIZED" and out.http_status == 401


def test_chinese_error_template(workbench):
    tok = workbench.new_session("analyst")["token"]
    out = workbench.ask(tok, "給我 Tool C 的數據")
    assert out.body["code"] == "CLARIFICATION_REQUIRED"
    assert "天數" in out.body["message"]


def test_out_of_scope_offers_suggestions(workbench):
    tok = workbench.new_session("viewer")["token"]
    out = workbench.ask(tok, "What's the weather forecast for Taipei this weekend?")
    assert out.body["code"] == "OUT_OF_SCOPE" and len(out.body["suggested_questions"]) >= 4


# -- rate limits and budget -------------------------------------------------------------------
def _ledger(tmp_path, **kw):
    lim = dict(requests_per_session_per_day=3, requests_per_ip_per_day=5, global_daily_usd=0.05,
               global_monthly_usd=1.0, per_session_daily_tokens=10**9)
    lim.update(kw)
    return Ledger(tmp_path / "l.sqlite", Limits(**lim))


def test_session_and_ip_rate_limits(tmp_path):
    led = _ledger(tmp_path)
    for _ in range(3):
        led.count_request("s1", "ip")
    with pytest.raises(RateLimited):
        led.count_request("s1", "ip")
    led.count_request("s2", "ip")
    led.count_request("s2", "ip")
    with pytest.raises(RateLimited):
        led.count_request("s3", "ip")       # IP cap (5) reached across sessions


def test_concurrent_reservations_never_exceed_budget(tmp_path):
    led = _ledger(tmp_path, global_daily_usd=0.05)
    ok, denied, lock = [], [], threading.Lock()

    def worker(i):
        other = Ledger(tmp_path / "l.sqlite", led.limits)   # separate connection, same file
        try:
            rid = other.reserve(f"s{i}", 0.004, 100, "t")
            with lock:
                ok.append(rid)
        except QuotaExceeded:
            with lock:
                denied.append(i)
    threads = [threading.Thread(target=worker, args=(i,)) for i in range(40)]
    [t.start() for t in threads]
    [t.join() for t in threads]
    assert len(ok) == 12 and len(denied) == 28            # floor(0.05 / 0.004) = 12
    assert led.status()["global_daily_spent_usd"] <= 0.05 + 1e-9


def test_settle_release_and_unknown(tmp_path):
    led = _ledger(tmp_path, global_daily_usd=0.01)
    a = led.reserve("s", 0.004, 10, "t")
    led.settle(a, 10, 10, 0.001)                     # actual cost replaces the reservation
    b = led.reserve("s", 0.004, 10, "t")
    led.mark_unknown(b)                             # usage unknown: stays fully charged
    c = led.reserve("s", 0.004, 10, "t")
    led.release(c)                                  # never reached provider: freed
    assert led.status()["global_daily_spent_usd"] == pytest.approx(0.005)
    led.release(a)                                  # settled reservations cannot be released afterwards
    assert led.status()["global_daily_spent_usd"] == pytest.approx(0.005)


def test_monthly_cap(tmp_path):
    led = _ledger(tmp_path, global_daily_usd=1.0, global_monthly_usd=0.006)
    led.reserve("s", 0.004, 1, "t")
    with pytest.raises(QuotaExceeded):
        led.reserve("s", 0.004, 1, "t")


def test_session_token_cap(tmp_path):
    led = _ledger(tmp_path, per_session_daily_tokens=1000)
    led.reserve("s", 0.0001, 900, "t")
    with pytest.raises(QuotaExceeded):
        led.reserve("s", 0.0001, 200, "t")
    led.reserve("other", 0.0001, 200, "t")


def test_quota_exceeded_returns_static_demo(workbench, settings_factory, shared_embedder):
    from workbench.app import Workbench
    from workbench.core.auth import TokenSigner
    wb = Workbench(settings=settings_factory(budget__global_daily_usd=0.0), embedder=shared_embedder,
                   signer=TokenSigner("t"))
    out = wb.ask(wb.new_session("viewer")["token"], "How does plasma etching work?")
    assert out.body["code"] == "QUOTA_EXCEEDED" and out.body["static_demo"]


def test_rate_limited_via_workbench(settings_factory, shared_embedder):
    from workbench.app import Workbench
    from workbench.core.auth import TokenSigner
    wb = Workbench(settings=settings_factory(limits__requests_per_session_per_day=2), embedder=shared_embedder,
                   signer=TokenSigner("t"))
    tok = wb.new_session("viewer")["token"]
    codes = [wb.ask(tok, "What's the weather?").body["code"] for _ in range(3)]
    assert codes[-1] == "RATE_LIMITED"


# -- provider failures and output validation ----------------------------------------------------
class FakeProvider:
    name, model, is_mock = "fake", "fake-1", True

    def __init__(self, text=None, exc=None, usage_known=True):
        self.text, self.exc, self.usage_known = text, exc, usage_known

    def generate(self, system, user, max_tokens):
        if self.exc:
            raise self.exc
        return LLMResult(self.text, 100, 20, self.usage_known, self.model)

    def extract_json(self, *a, **k):
        raise NotImplementedError


def _wb(settings_factory, shared_embedder, provider, **ov):
    from workbench.app import Workbench
    from workbench.core.auth import TokenSigner
    return Workbench(settings=settings_factory(**ov), provider=provider, embedder=shared_embedder, signer=TokenSigner("t"))


Q = "How is chamber pressure controlled?"


def test_fabricated_citation_is_withheld(settings_factory, shared_embedder):
    wb = _wb(settings_factory, shared_embedder, FakeProvider("Pressure is controlled by magic [E9]."))
    out = wb.ask(wb.new_session("viewer")["token"], Q)
    assert out.body["code"] == "VALIDATION_FAILED" and "answer" not in out.body


def test_uncited_answer_is_withheld(settings_factory, shared_embedder):
    wb = _wb(settings_factory, shared_embedder, FakeProvider("Pressure is controlled with a valve."))
    assert wb.ask(wb.new_session("viewer")["token"], Q).body["code"] == "VALIDATION_FAILED"


def test_model_insufficient_evidence(settings_factory, shared_embedder):
    wb = _wb(settings_factory, shared_embedder, FakeProvider("INSUFFICIENT_EVIDENCE"))
    assert wb.ask(wb.new_session("viewer")["token"], Q).body["code"] == "INSUFFICIENT_EVIDENCE"


def test_valid_answer_references_only_cited_evidence(settings_factory, shared_embedder):
    wb = _wb(settings_factory, shared_embedder, FakeProvider("A controller adjusts the valve [E1]. Gas flow matters [E2]."))
    out = wb.ask(wb.new_session("viewer")["token"], Q)
    assert out.body["code"] == "SUCCESS"
    assert [c["id"] for c in out.body["citations"]] == ["E1", "E2"]
    log = wb.log.read()[-1]
    assert set(log["cited_ids"]) <= set(log["retrieved_ids"])


@pytest.mark.parametrize("reached,expected_spent_positive", [(True, True), (False, False)])
def test_provider_errors_settle_conservatively(settings_factory, shared_embedder, reached, expected_spent_positive):
    wb = _wb(settings_factory, shared_embedder, FakeProvider(exc=ProviderError("boom", reached_provider=reached)))
    out = wb.ask(wb.new_session("viewer")["token"], Q)
    assert out.body["code"] == "SERVICE_UNAVAILABLE"
    assert (wb.ledger.status()["global_daily_spent_usd"] > 0) == expected_spent_positive


def test_unknown_usage_keeps_reservation(settings_factory, shared_embedder):
    wb = _wb(settings_factory, shared_embedder, FakeProvider("Valve [E1].", usage_known=False))
    wb.ask(wb.new_session("viewer")["token"], Q)
    spent = wb.ledger.status()["global_daily_spent_usd"]
    assert spent >= 1000 * wb.settings["llm"]["output_usd_per_mtok"] / 1e6 * 0.99   # full max_output reservation


# -- logging --------------------------------------------------------------------------------------
def test_log_has_required_fields_and_no_text(workbench):
    tok = workbench.new_session("viewer")["token"]
    out = workbench.ask(tok, "How does plasma etching work?")
    rec = workbench.log.read()[-1]
    for key in ["request_id", "timestamp", "session", "role", "language", "intent", "authorization", "retrieved_ids",
                "model", "prompt_version", "index_version", "dataset_version", "input_tokens", "output_tokens",
                "estimated_cost_usd", "latency_ms", "response_code"]:
        assert key in rec, key
    raw = json.dumps(rec)
    assert "How does plasma etching work" not in raw and tok not in raw
    assert rec["request_id"] == out.body["request_id"]


def test_feedback(workbench):
    tok = workbench.new_session("viewer")["token"]
    rid = workbench.ask(tok, "How does plasma etching work?").body["request_id"]
    assert workbench.feedback(tok, rid, False, "wrong_citation").http_status == 200
    assert workbench.feedback(tok, rid, True, "made-up").http_status == 400
    assert workbench.feedback("bad", rid, True, None).http_status == 401
    assert workbench.feedback_log.read()[-1]["category"] == "wrong_citation"


# -- equipment path through the orchestrator --------------------------------------------------------
@pytest.mark.parametrize("q,code", [
    ("Provide operational data for Tool C over the past 7 days.", "PARTIAL_DATA"),
    ("Tool D last 7 days", "INVALID_EQUIPMENT"),
    ("Tool A 最近 45 天的數據", "INVALID_TIME_RANGE"),
    ("How has Tool C been performing?", "CLARIFICATION_REQUIRED"),
])
def test_equipment_flow_codes(workbench, q, code):
    out = workbench.ask(workbench.new_session("analyst")["token"], q)
    assert out.body["code"] == code


def test_equipment_numbers_come_from_service(workbench):
    out = workbench.ask(workbench.new_session("analyst")["token"], "Tool C over the past 7 days")
    pkg = out.body["data_package"]
    assert pkg == workbench.data.data_package("C", 7)
    rec = workbench.log.read()[-1]
    assert rec.get("input_tokens") is None      # no model call on the data path
