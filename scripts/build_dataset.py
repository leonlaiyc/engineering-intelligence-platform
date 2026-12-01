"""Build the synthetic SQLite dataset and the separate ground-truth file.

Usage: python scripts/build_dataset.py
"""
from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from workbench.data.generator import build  # noqa: E402

if __name__ == "__main__":
    fp = build(ROOT / "data" / "equipment.sqlite", ROOT / "evaluation" / "ground_truth" / "ground_truth.json")
    print(f"dataset written to data/equipment.sqlite (fingerprint {fp[:16]})")
    print("ground truth written to evaluation/ground_truth/ground_truth.json (evaluation only)")
