"""Ground-truth impact of each injected effect, from counterfactual simulations.

Regenerates the dataset in memory with identical random streams and one injected
effect switched off at a time, then measures Tool C output per day over the final
7 days. Output: evaluation/ground_truth/counterfactual_impacts.json (evaluation only).
"""
from __future__ import annotations

import json
import sys
from dataclasses import replace
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from workbench.data.generator import Effects, GeneratorConfig, generate  # noqa: E402


def tool_output_per_day(tables, tool: str, start: str, end: str, days: int) -> float:
    n = sum(r["wafers_out"] for r in tables["production_runs"]
            if r["chamber_id"].startswith(tool + "-") and start <= r["day"] <= end)
    return n / days


def main() -> None:
    base = GeneratorConfig()
    start, end = base.effect_start.isoformat(), base.end_date.isoformat()
    full = Effects()
    variants = {
        "full": full,
        "no_H1": replace(full, h1_more_standby=False),
        "no_H2": replace(full, h2_chamber_slowdown=False),
        "no_H3": replace(full, h3_recipe_mix=False),
        "no_H1_H2_H3": replace(full, h1_more_standby=False, h2_chamber_slowdown=False, h3_recipe_mix=False),
    }
    out = {}
    for name, eff in variants.items():
        out[name] = tool_output_per_day(generate(replace(base, effects=eff)), "C", start, end, 7)
        print(f"{name:12s} Tool C output/day {out[name]:.2f}")
    result = {
        "_warning": "GROUND TRUTH FOR EVALUATION ONLY.",
        "window": [start, end],
        "tool_c_output_per_day": out,
        "one_at_a_time_gain_wafers_per_day": {k: out[f"no_{k}"] - out["full"] for k in ("H1", "H2", "H3")},
        "total_gap_wafers_per_day": out["no_H1_H2_H3"] - out["full"],
        "note": "Gains are not additive: effects interact multiplicatively (time x speed). "
                "H4 (sensor) has no simulated effect on output.",
    }
    result["interaction_wafers_per_day"] = result["total_gap_wafers_per_day"] - sum(result["one_at_a_time_gain_wafers_per_day"].values())
    path = ROOT / "evaluation" / "ground_truth" / "counterfactual_impacts.json"
    path.write_text(json.dumps(result, indent=2), encoding="utf-8")
    print(f"written {path.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
