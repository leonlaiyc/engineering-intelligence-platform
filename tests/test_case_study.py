"""P3 tests: case study notebook structure and ground-truth separation."""
from __future__ import annotations

import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "analytics"))

import build_notebook  # noqa: E402


def _cells():
    return build_notebook.build().cells


def test_ground_truth_only_used_after_marker():
    cells = _cells()
    marker = next(i for i, c in enumerate(cells) if c.source.startswith(build_notebook.GT_MARKER))
    before = "\n".join(c.source for c in cells[:marker])
    assert "ground_truth" not in before and "counterfactual" not in before.lower().replace("counterfactual datasets", "")
    # nothing after the appendix produces analysis outputs that feed the report
    after = "\n".join(c.source for c in cells[marker:])
    assert "CUSTOMER_FINDINGS_REPORT" not in after and "findings_summary" not in after


def test_every_step_uses_given_use_to():
    md = "\n".join(c.source for c in _cells() if c.cell_type == "markdown")
    for step in range(1, 7):
        assert f"## Step {step}." in md
    assert md.count("**Given**") >= 6 and md.count("**use**") >= 6 and md.count("**to**") >= 6


def test_parameters_cell_is_tagged():
    params = [c for c in _cells() if "parameters" in c.metadata.get("tags", [])]
    assert len(params) == 1 and "TOOL_ID" in params[0].source and "LOOKBACK_DAYS" in params[0].source


def test_notebook_reuses_function2_service():
    src = "\n".join(c.source for c in _cells() if c.cell_type == "code")
    assert "EquipmentDataService" in src and "data_package(" in src
    assert "sqlite3" not in src  # no second, independent query path


@pytest.mark.slow
def test_notebook_executes_for_another_tool(tmp_path, db_path):
    """Re-run the notebook for a different tool/window from a clean kernel."""
    import nbformat
    from nbclient import NotebookClient
    nb = build_notebook.build()
    params = next(c for c in nb.cells if "parameters" in c.metadata.get("tags", []))
    params.source = f'TOOL_ID = "A"\nLOOKBACK_DAYS = 10\nSNAPSHOT_DATE = "2026-11-30"\nDB_PATH = r"{db_path}"'
    # Do not overwrite the published report/figures during tests: redirect outputs.
    for c in nb.cells:
        c.source = c.source.replace('ROOT / "analytics" / "outputs"', f'Path(r"{tmp_path}")') \
                           .replace('ROOT / "docs" / "case_study"', f'Path(r"{tmp_path}")')
    NotebookClient(nb, timeout=600, kernel_name="python3", resources={"metadata": {"path": str(ROOT)}}).execute()
    errors = [o for c in nb.cells if c.cell_type == "code" for o in c.get("outputs", []) if o.output_type == "error"]
    assert errors == []
    assert (tmp_path / "CUSTOMER_FINDINGS_REPORT_TOOL_A.md").exists()
