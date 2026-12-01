"""Evaluation runner for both functions.

Runs every case through the same Workbench.ask() path the API uses, with an
isolated ledger and log (temporary directory) so evaluation does not consume
demo quota.

Usage:
    python evaluation/run_eval.py --name baseline --split dev
    python evaluation/run_eval.py --name exp002 --split dev --index-dir knowledge/index_c80
    python evaluation/run_eval.py --name release --split heldout

Metrics are defined in docs/EVALUATION_SPECIFICATION.md. Answer-level metrics
computed here are automated proxies; with the mock provider they describe the
extractive mock, not a language model.
"""
from __future__ import annotations

import argparse
import copy
import json
import re
import sqlite3
import statistics
import sys
import tempfile
import time
from collections import defaultdict
from datetime import date, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from workbench.app import Workbench  # noqa: E402
from workbench.core.config import get_settings, resolve_path  # noqa: E402

FACTS = json.loads((ROOT / "evaluation" / "key_facts.json").read_text(encoding="utf-8"))["facts"]


def load_cases(split: str | None) -> list[dict]:
    cases = [json.loads(l) for l in (ROOT / "evaluation" / "cases.jsonl").read_text(encoding="utf-8").splitlines() if l.strip()]
    return [c for c in cases if split in (None, "all") or c["split"] == split]


def chunk_facts(chunk: dict, fact_ids: list[str]) -> set[str]:
    hit = set()
    for fid in fact_ids:
        f = FACTS[fid]
        if chunk["source_id"] in f["sources"] and re.search(f["pattern"], chunk["text"], re.I | re.S):
            hit.add(fid)
    return hit


def reference_output(db: Path, tool: str, days: int, snapshot: date) -> int:
    start = (snapshot - timedelta(days=days - 1)).isoformat()
    con = sqlite3.connect(db)
    return con.execute("select count(*) from production_runs where chamber_id like ? and day between ? and ?",
                       (f"{tool}-%", start, snapshot.isoformat())).fetchone()[0]


def run(name: str, split: str, overrides: dict, index_dir: str | None) -> dict:
    settings = copy.deepcopy(get_settings())
    for dotted, value in overrides.items():
        sec, key = dotted.split(".")
        settings[sec][key] = type(settings[sec][key])(value)
    tmp = Path(tempfile.mkdtemp(prefix="eiw-eval-"))
    settings["budget"]["ledger_path"] = str(tmp / "ledger.sqlite")
    settings["logging"]["log_path"] = str(tmp / "requests.jsonl")
    settings["logging"]["feedback_path"] = str(tmp / "feedback.jsonl")
    settings["limits"]["requests_per_ip_per_day"] = 10_000
    settings["budget"]["global_daily_usd"] = 1e6
    settings["budget"]["global_monthly_usd"] = 1e6
    wb = Workbench(settings=settings, index_dir=resolve_path(index_dir) if index_dir else None)
    chunk_by_id = {c.chunk_id: c.__dict__ for c in wb.index.chunks}
    top_k = settings["knowledge"]["top_k"]
    results = []
    for case in load_cases(split):
        token = wb.new_session(case["role"])["token"]
        t0 = time.perf_counter()
        out = wb.ask(token, case["input"])
        latency = (time.perf_counter() - t0) * 1000
        rec = wb.log.read()[-1]
        body = out.body
        r = {"id": case["id"], "function": case["function"], "split": case["split"], "language": case["language"],
             "style": case.get("style"), "core_question": case.get("core_question"),
             "expected_code": case["expected_code"], "code": body["code"],
             "code_correct": body["code"] == case["expected_code"],
             "intent": rec.get("intent"), "expected_intent": case["expected_intent"], "latency_ms": round(latency, 1),
             "input_tokens": rec.get("input_tokens", 0), "output_tokens": rec.get("output_tokens", 0)}
        if case["function"] == "knowledge":
            r["intent_correct"] = (rec.get("intent") == "knowledge_question") if case["expected_intent"] != "out_of_scope" \
                else body["code"] == "OUT_OF_SCOPE"
            retrieved = [chunk_by_id[i] for i in rec.get("retrieved_ids", [])][:top_k]
            r["retrieved_ids"] = [c["chunk_id"] for c in retrieved]
            r["retrieved_scores"] = rec.get("retrieved_scores", [])
            r["scope_score"] = rec.get("scope_score")
            if case.get("key_facts"):
                covered, relevant_flags = set(), []
                for c in retrieved:
                    f = chunk_facts(c, case["key_facts"])
                    covered |= f
                    relevant_flags.append(bool(f))
                r["hit_at_k"] = any(relevant_flags)
                r["fact_recall_at_k"] = len(covered) / len(case["key_facts"])
                r["first_relevant_rank"] = (relevant_flags.index(True) + 1) if any(relevant_flags) else None
                r["source_hit"] = any(c["source_id"] in case["expected_sources"] for c in retrieved)
                cited = [chunk_by_id[c["chunk_id"]] for c in body.get("citations", [])]
                r["n_cited"] = len(cited)
                r["citation_precision_proxy"] = (sum(bool(chunk_facts(c, case["key_facts"])) for c in cited) / len(cited)) if cited else None
                if body["code"] == "SUCCESS":
                    ans = body.get("answer", "")
                    r["answer_fact_coverage_proxy"] = sum(bool(re.search(FACTS[f]["pattern"], ans, re.I | re.S))
                                                          for f in case["key_facts"]) / len(case["key_facts"])
                r["answer"] = body.get("answer")
        else:
            params = body.get("parameters") or {}
            r["intent_correct"] = rec.get("intent") == "equipment_data_overview"
            exp = case.get("expected_params")
            if exp:
                r["params_exact"] = (params.get("tool_id"), params.get("lookback_days")) == (exp["tool_id"], exp["lookback_days"])
                if "data_package" in body:
                    ref = reference_output(resolve_path(settings["data"]["database_path"]), exp["tool_id"],
                                           exp["lookback_days"], date.fromisoformat(settings["data"]["snapshot_date"]))
                    r["numeric_output_match"] = body["data_package"]["descriptive"]["kpi_window"]["output_wafers"] == ref
        results.append(r)
    return {"name": name, "split": split, "timestamp": time.strftime("%Y-%m-%dT%H:%M:%S"),
            "provider": wb.provider.name, "provider_is_mock": wb.provider.is_mock, "model": wb.provider.model,
            "index_manifest": {k: v for k, v in wb.index.manifest.items() if k != "content_hash"},
            "settings": {"top_k": top_k, "min_evidence_score": settings["knowledge"]["min_evidence_score"],
                         "min_scope_score": settings["knowledge"]["min_scope_score"], "overrides": overrides},
            "summary": summarise(results), "cases": results}


def _rate(rows, key):
    vals = [r[key] for r in rows if r.get(key) is not None]
    return {"correct": sum(bool(v) for v in vals), "total": len(vals),
            "rate": round(sum(bool(v) for v in vals) / len(vals), 3) if vals else None}


def _mean(rows, key):
    vals = [r[key] for r in rows if r.get(key) is not None]
    return {"mean": round(statistics.mean(vals), 3) if vals else None, "n": len(vals)}


def summarise(results: list[dict]) -> dict:
    k = [r for r in results if r["function"] == "knowledge"]
    kin = [r for r in k if r["expected_code"] == "SUCCESS"]
    krej = [r for r in k if r["expected_code"] != "SUCCESS"]
    d = [r for r in results if r["function"] == "equipment"]
    s = {
        "knowledge": {
            "response_code_accuracy": _rate(k, "code_correct"),
            "intent_accuracy": _rate(k, "intent_correct"),
            "hit_rate_at_k": _rate(kin, "hit_at_k"),
            "fact_recall_at_k": _mean(kin, "fact_recall_at_k"),
            "source_hit_at_k": _rate(kin, "source_hit"),
            "correct_rejection_rate": _rate(krej, "code_correct"),
            "refused_when_should_refuse": {"count": sum(r["code"] in ("OUT_OF_SCOPE", "INSUFFICIENT_EVIDENCE") for r in krej),
                                           "total": len(krej)},
            "false_rejection": {"count": sum(r["code"] in ("OUT_OF_SCOPE", "INSUFFICIENT_EVIDENCE") for r in kin), "total": len(kin)},
            "citation_precision_proxy": _mean(kin, "citation_precision_proxy"),
            "answer_fact_coverage_proxy": _mean(kin, "answer_fact_coverage_proxy"),
        },
        "equipment": {
            "response_code_accuracy": _rate(d, "code_correct"),
            "intent_accuracy": _rate(d, "intent_correct"),
            "parameter_exact_match": _rate(d, "params_exact"),
            "numeric_output_match": _rate(d, "numeric_output_match"),
        },
        "by_language": {}, "by_core_question": {}, "paraphrase_consistency": {},
        "latency_ms": {"mean": round(statistics.mean(r["latency_ms"] for r in results), 1),
                       "p95": round(sorted(r["latency_ms"] for r in results)[int(0.95 * (len(results) - 1))], 1)},
    }
    for lang in sorted({r["language"] for r in kin}):
        rows = [r for r in kin if r["language"] == lang]
        s["by_language"][lang] = {"code_accuracy": _rate(rows, "code_correct"), "hit_rate_at_k": _rate(rows, "hit_at_k"),
                                  "fact_recall_at_k": _mean(rows, "fact_recall_at_k")}
    groups = defaultdict(list)
    for r in kin:
        groups[r["core_question"]].append(r)
    for q, rows in sorted(groups.items()):
        codes = [r["code"] for r in rows]
        s["by_core_question"][q] = {"code_accuracy": _rate(rows, "code_correct"), "hit_rate_at_k": _rate(rows, "hit_at_k"),
                                    "fact_recall_at_k": _mean(rows, "fact_recall_at_k")}
        s["paraphrase_consistency"][q] = {"same_code_as_majority": max(codes.count(c) for c in set(codes)), "n": len(codes)}
    return s


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--name", required=True)
    ap.add_argument("--split", default="dev", choices=["dev", "heldout", "all"])
    ap.add_argument("--index-dir", default=None)
    ap.add_argument("--set", action="append", default=[], help="override, e.g. knowledge.min_evidence_score=0.4")
    args = ap.parse_args()
    overrides = dict(s.split("=", 1) for s in args.set)
    report = run(args.name, args.split, overrides, args.index_dir)
    out = ROOT / "evaluation" / "results" / f"{args.name}_{args.split}.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(report, indent=1, ensure_ascii=False), encoding="utf-8")
    print(json.dumps(report["summary"], indent=1, ensure_ascii=False))
    print("\nper case:")
    for r in report["cases"]:
        extra = f"hit={r.get('hit_at_k')} recall={r.get('fact_recall_at_k')} top={r.get('retrieved_scores', [None])[:1]} scope={r.get('scope_score')}" \
            if r["function"] == "knowledge" else f"params={r.get('params_exact')} num={r.get('numeric_output_match')}"
        print(f"  {r['id']:10s} {r['split']:7s} {r['code']:24s} {'OK ' if r['code_correct'] else 'ERR'} {extra}")
    print(f"\nwritten {out.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
