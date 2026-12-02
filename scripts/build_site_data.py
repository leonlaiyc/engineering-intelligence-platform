"""Build frontend/data/site.json and static assets from real project outputs.

* Recorded examples run through the real Workbench pipeline with the offline
  mock provider and are labelled with the provider and timestamp.
* Evaluation numbers are copied from evaluation/results/*.json.
* Case-study figures and the findings report come from the executed notebook.
Nothing in site.json is typed in by hand except section prose.

Usage: python scripts/build_site_data.py
"""
from __future__ import annotations

import copy
import argparse
import html
import json
import re
import shutil
import subprocess
import sys
import tempfile
import time
from contextlib import closing
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from workbench.app import Workbench  # noqa: E402
from workbench.core.config import get_settings  # noqa: E402
from workbench.core.responses import SUGGESTED_QUESTIONS  # noqa: E402

FRONT = ROOT / "frontend"

EXAMPLES = [
    ("viewer", "How does plasma etching work?"),
    ("viewer", "節流閥的功能是什麼？"),
    ("viewer", "What factors affect chamber pressure stability?"),
    ("viewer", "What's the weather forecast for Taipei this weekend?"),
    ("viewer", "Provide operational data for Tool C over the past 7 days."),
    ("analyst", "The customer reported a decline in productivity for Tool C. Please provide its operational data for the past seven days."),
    ("analyst", "Tool A 最近 45 天的數據"),
]


def record_examples() -> list[dict]:
    s = copy.deepcopy(get_settings())
    s["llm"]["provider"] = "mock"
    manifest = json.loads((ROOT / "knowledge/source_manifest.json").read_text(encoding="utf-8"))
    public_ids = {source["source_id"] for source in manifest["sources"] if source["access_level"] == "general"}
    runtime = ROOT / "var"
    runtime.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="eiw-site-", dir=runtime) as tmp:
        temp = Path(tmp)
        s["budget"]["ledger_path"] = str(temp / "l.sqlite")
        s["logging"]["log_path"] = str(temp / "r.jsonl")
        s["logging"]["feedback_path"] = str(temp / "f.jsonl")
        wb = Workbench(settings=s)
        out = []
        # The recorder uses the ledger on this thread only. Close its cached
        # handle before removing the temporary directory on Windows.
        with closing(wb.ledger._con()):
            for role, q in EXAMPLES:
                if role not in {"viewer", "analyst"}:
                    raise ValueError("Public recordings require a role with general knowledge access only")
                body = wb.ask(wb.new_session(role)["token"], q).body
                used_ids = {citation["source_id"] for citation in body.get("citations", [])}
                used_ids.update(image["image_id"] for image in body.get("images", []))
                if not used_ids <= public_ids:
                    raise ValueError("Recording contains a non-public source")
                body.pop("request_id", None)
                out.append({"role": role, "question": q, "recorded_at": time.strftime("%Y-%m-%d"),
                            "provider": wb.provider.name, "response": body})
        return out


def md_to_html(md: str, title: str) -> str:
    """Tiny converter for the generated findings report (headings, bullets, numbered lists, bold)."""
    body, in_list = [], None
    for line in md.splitlines():
        esc = html.escape(line)
        esc = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", esc)
        m_ul, m_ol = re.match(r"^- (.*)", esc), re.match(r"^\d+\. (.*)", esc)
        tag = "ul" if m_ul else "ol" if m_ol else None
        if in_list and tag != in_list:
            body.append(f"</{in_list}>"); in_list = None
        if tag and not in_list:
            body.append(f"<{tag}>"); in_list = tag
        if m_ul or m_ol:
            body.append(f"<li>{(m_ul or m_ol).group(1)}</li>")
        elif esc.startswith("# "):
            body.append(f"<h1>{esc[2:]}</h1>")
        elif esc.startswith("## "):
            body.append(f"<h2>{esc[3:]}</h2>")
        elif esc.strip():
            body.append(f"<p>{esc}</p>")
    if in_list:
        body.append(f"</{in_list}>")
    return (f"<!DOCTYPE html><html lang='en'><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'>"
            f"<title>{html.escape(title)}</title><link rel='stylesheet' href='../styles.css'></head>"
            f"<body><main class='shell' id='main'><article class='sheet stack'><p><a href='../index.html#case-study'>← Back to case study</a></p>{''.join(body)}</article></main></body></html>")


def eval_block() -> dict:
    res = ROOT / "evaluation" / "results"
    runs = [("baseline_dev", "Baseline (dev)"), ("release_v1_dev", "Release v1 (dev)"), ("release_v1_heldout", "Release v1 (held-out)")]
    data = {k: json.loads((res / f"{k}.json").read_text(encoding="utf-8")) for k, _ in runs if (res / f"{k}.json").exists()}

    def f(v):
        if v is None:
            return "–"
        if "rate" in v:
            return f"{v['correct']}/{v['total']}"
        if "mean" in v:
            return "–" if v["mean"] is None else f"{v['mean']:.2f} (n={v['n']})"
        return f"{v['count']}/{v['total']}"
    metrics = [("Knowledge: response code correct", "knowledge", "response_code_accuracy"),
               ("Knowledge: Hit Rate@5 (in-scope)", "knowledge", "hit_rate_at_k"),
               ("Knowledge: key-fact recall@5 (mean)", "knowledge", "fact_recall_at_k"),
               ("Knowledge: false rejections", "knowledge", "false_rejection"),
               ("Knowledge: refused when it should refuse", "knowledge", "refused_when_should_refuse"),
               ("Knowledge: exact rejection code", "knowledge", "correct_rejection_rate"),
               ("Knowledge: citation precision (automated proxy)", "knowledge", "citation_precision_proxy"),
               ("Knowledge: answer fact coverage (automated proxy)", "knowledge", "answer_fact_coverage_proxy"),
               ("Data: response code correct", "equipment", "response_code_accuracy"),
               ("Data: parameter exact match", "equipment", "parameter_exact_match"),
               ("Data: output matches independent SQL", "equipment", "numeric_output_match")]
    rows = [{"metric": label, "values": [f(data[k]["summary"][sec].get(key)) if k in data else "–" for k, _ in runs]}
            for label, sec, key in metrics]
    return {"columns": [lbl for k, lbl in runs], "rows": rows,
            "note": "All runs used the offline mock provider: retrieval, routing, refusal and parameter metrics are real; "
                    "answer-quality metrics with a real language model are pending (no API key configured). "
                    "Paraphrases of the same question are correlated, so these counts are not independent samples."}


def export_notebook() -> None:
    """Export the saved notebook with a readable light-theme syntax palette."""
    target = FRONT / "case-study"
    target.mkdir(parents=True, exist_ok=True)
    subprocess.run([sys.executable, "-m", "nbconvert", "--to", "html", "--output-dir", str(target),
                    "--output", "notebook", str(ROOT / "analytics" / "tool_productivity_investigation.ipynb")],
                   check=True, capture_output=True)
    notebook = target / "notebook.html"
    style = """<style id="eip-notebook-contrast">
.jp-Notebook .jp-Cell:not(.jp-mod-active) :is(.jp-InputPrompt, .jp-OutputPrompt) {
  opacity: 1;
  color: #445449;
}
[data-jp-theme-light="true"] {
  --jp-mirror-editor-comment-color: #476148;
  --jp-mirror-editor-number-color: #385c40;
  --jp-mirror-editor-operator-color: #644b38;
}
</style>
"""
    original = notebook.read_text(encoding="utf-8")
    if "</head>" not in original:
        raise ValueError("nbconvert did not produce an HTML head")
    notebook.write_text(original.replace("</head>", style + "</head>", 1), encoding="utf-8")


def main() -> None:
    (FRONT / "data").mkdir(exist_ok=True)
    figs_dst = FRONT / "assets" / "case-study"
    figs_dst.mkdir(parents=True, exist_ok=True)
    fig_alt = {
        "step1_daily_output_by_tool.png": "Step 1: daily output by tool; Tool C drops in the final seven days while A and B do not.",
        "step2_decomposition.png": "Step 2: contributions to the change in Tool C output per day (log points).",
        "step3_h2_process_time_ewma.png": "Step 3 (H2): recipe-adjusted process time with EWMA limits for each Tool C chamber.",
        "step3_h4_pressure_deviation_ewma.png": "Step 3 (H4): pressure deviation with EWMA limits for each Tool C chamber.",
    }
    for name in fig_alt:
        shutil.copy(ROOT / "analytics" / "outputs" / "figures" / name, figs_dst / name)
    summary = json.loads((ROOT / "analytics" / "outputs" / "findings_summary_tool_C.json").read_text(encoding="utf-8"))
    gt = json.loads((ROOT / "evaluation" / "ground_truth" / "ground_truth.json").read_text(encoding="utf-8"))
    injected = {e["id"]: f"yes ({', '.join(e['affected']['chambers'])})" for e in gt["injected_effects"]}
    injected["H4.1"] = "no causal link (shared driver)"
    (FRONT / "case-study").mkdir(exist_ok=True)
    report_md = (ROOT / "docs" / "case_study" / "CUSTOMER_FINDINGS_REPORT_TOOL_C.md").read_text(encoding="utf-8")
    (FRONT / "case-study" / "report.html").write_text(md_to_html(report_md, "Customer findings report: Tool C"), encoding="utf-8")
    export_notebook()

    manifest = json.loads((ROOT / "knowledge" / "source_manifest.json").read_text(encoding="utf-8"))
    experiments = json.loads((ROOT / "evaluation" / "experiments.json").read_text(encoding="utf-8"))
    site = {
        "generated_at": time.strftime("%Y-%m-%dT%H:%M:%S"),
        "suggested_questions": SUGGESTED_QUESTIONS,
        "examples": record_examples(),
        "case_study": {
            "steps": [
                {"title": "Understand the problem", "given_use_to": "Given fleet output and history, use descriptive and comparative statistics (HAC errors), to size and localise the decline."},
                {"title": "Decompose", "given_use_to": "Given productive time, output and process time, use an exact KPI decomposition with shift-share, to separate time, mix and speed."},
                {"title": "Test hypotheses", "given_use_to": "Given states, recipes, process times and sensors, use fixed-effects DiD, chi-square and EWMA, to assess H1-H4.1."},
                {"title": "Quantify impact", "given_use_to": "Given effect sizes, use log-share allocation and one-at-a-time scenarios, to estimate wafers/day at stake (with interaction)."},
                {"title": "Recommend", "given_use_to": "Given evidence and impact, use comparative ranking, to propose who should investigate what first (no repair instructions)."},
                {"title": "Validate", "given_use_to": "Given future data, use DiD, EWMA monitoring and minimum detectable change, to confirm an improvement without false wins."},
            ],
            "figures": [{"src": f"assets/case-study/{n}", "alt": a} for n, a in fig_alt.items()],
            "verdicts": [{"hypothesis": k, "verdict": v, "injected": injected.get(k, "-")} for k, v in summary["verdicts"].items()],
            "report_url": "case-study/report.html", "notebook_url": "case-study/notebook.html",
        },
        "architecture": [
            {"component": "API", "choice": "FastAPI + Pydantic (extra fields forbidden)", "why": "Typed validation; role cannot be smuggled in the body."},
            {"component": "Auth", "choice": "HMAC-signed sandbox session tokens", "why": "Role comes from the server-issued token only."},
            {"component": "Vector store", "choice": "NumPy flat index (cosine), versioned files", "why": "~90 chunks; exact search; ACL mask applied before scoring."},
            {"component": "Embeddings", "choice": "paraphrase-multilingual-MiniLM-L12-v2 (local ONNX)", "why": "Chinese queries over English sources; no per-call cost."},
            {"component": "LLM", "choice": "Provider interface: mock (default) / Claude via official SDK", "why": "Runs offline; real model is a config switch."},
            {"component": "Budget", "choice": "SQLite ledger, BEGIN IMMEDIATE reserve/settle", "why": "Atomic under concurrency; unknown usage stays charged."},
            {"component": "Data", "choice": "SQLite + fixed SQL templates + pandas", "why": "No text-to-SQL; numbers never come from a model."},
            {"component": "Analytics", "choice": "statsmodels / SciPy notebook", "why": "Explainable methods a human analyst can rerun and defend."},
        ],
        "evaluation": eval_block(),
        "experiments": experiments,
        "references": [{"title": s["title"], "publisher": s["publisher"], "version": s["version"],
                        "license": s["license"], "url": s["source_url"]} for s in manifest["sources"]
                       if s.get("access_level") == "general"],
    }
    (FRONT / "data" / "site.json").write_text(json.dumps(site, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"wrote frontend/data/site.json with {len(site['examples'])} recorded examples")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--notebook-only", action="store_true", help="Export the saved notebook without recording new examples.")
    if parser.parse_args().notebook_only:
        export_notebook()
    else:
        main()
