"""Print a compact side-by-side of evaluation runs: python evaluation/compare.py baseline_dev exp002_dev ..."""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent / "results"
KEYS = [("knowledge", "response_code_accuracy"), ("knowledge", "hit_rate_at_k"), ("knowledge", "fact_recall_at_k"),
        ("knowledge", "false_rejection"), ("knowledge", "correct_rejection_rate"), ("knowledge", "refused_when_should_refuse"),
        ("knowledge", "citation_precision_proxy"), ("equipment", "response_code_accuracy"), ("equipment", "parameter_exact_match")]


def fmt(v):
    if "rate" in v:
        return f"{v['correct']}/{v['total']}"
    if "mean" in v:
        return f"{v['mean']}"
    return f"{v['count']}/{v['total']}"


runs = [json.loads((ROOT / f"{n}.json").read_text(encoding="utf-8")) for n in sys.argv[1:]]
print(f"{'metric':45s}" + "".join(f"{r['name'] + '/' + r['split']:>22s}" for r in runs))
for sec, key in KEYS:
    print(f"{sec + '.' + key:45s}" + "".join(f"{fmt(r['summary'][sec][key]):>22s}" for r in runs))
print(f"{'latency p95 ms':45s}" + "".join(f"{r['summary']['latency_ms']['p95']:>22}" for r in runs))
for r in runs:
    fails = [c["id"] + ":" + c["code"] for c in r["cases"] if not c["code_correct"]]
    print(r["name"], "failures:", fails)
