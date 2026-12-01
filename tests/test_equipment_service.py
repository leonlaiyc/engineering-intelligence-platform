"""P2 tests: Equipment Data Service, verified against an independent reference.

The reference implementation below reads the SQLite file with plain SQL and
pure-Python loops. It shares no code with workbench.equipment.service, so a bug
in the production KPI functions cannot also be present in its own answer key.
"""
from __future__ import annotations

import sqlite3
from datetime import date, timedelta

import pytest

from workbench.equipment.params import extract, looks_like_data_request, zh_number
from workbench.equipment.service import DataServiceError, EquipmentDataService

SNAPSHOT = date(2026, 11, 30)


@pytest.fixture(scope="module")
def svc(db_path):
    return EquipmentDataService(db_path, SNAPSHOT)


def reference_kpis(db_path, tool, start: date, end: date):
    con = sqlite3.connect(db_path)
    minutes = {}
    for chamber, state, reason, day, dur in con.execute(
            "select chamber_id, state, reason_code, day, duration_min from equipment_state_log"):
        if not chamber.startswith(tool + "-") or not (start.isoformat() <= day <= end.isoformat()):
            continue
        minutes[state] = minutes.get(state, 0.0) + dur
        if state == "STANDBY" and reason == "NO_MATERIAL":
            minutes["NO_MATERIAL"] = minutes.get("NO_MATERIAL", 0.0) + dur
    wafers, ptime = 0, 0.0
    for chamber, day, w, pt in con.execute("select chamber_id, day, wafers_out, process_time_min from production_runs"):
        if chamber.startswith(tool + "-") and start.isoformat() <= day <= end.isoformat():
            wafers += w
            ptime += pt
    days = (end - start).days + 1
    productive_h = minutes.get("PRODUCTIVE", 0.0) / 60
    known_h = (sum(v for k, v in minutes.items() if k != "NO_MATERIAL") - minutes.get("UNKNOWN", 0.0)) / 60
    return {
        "output_wafers": wafers,
        "productive_h": productive_h,
        "standby_h": minutes.get("STANDBY", 0.0) / 60,
        "no_material_h": minutes.get("NO_MATERIAL", 0.0) / 60,
        "unscheduled_down_h": minutes.get("UNSCHEDULED_DOWN", 0.0) / 60,
        "unknown_h": minutes.get("UNKNOWN", 0.0) / 60,
        "throughput_wph": wafers / productive_h,
        "output_per_day": wafers / days,
        "productive_share": productive_h / known_h,
        "avg_process_min": ptime / wafers,
    }


TOL = {"output_wafers": 0, "productive_h": 1e-3, "standby_h": 1e-3, "no_material_h": 1e-3,
       "unscheduled_down_h": 1e-3, "unknown_h": 1e-3, "throughput_wph": 1e-4, "output_per_day": 1e-2,
       "productive_share": 1e-4, "avg_process_min": 1e-4}


@pytest.mark.parametrize("tool,days", [("A", 1), ("A", 14), ("B", 7), ("B", 30), ("C", 7), ("C", 3), ("C", 30)])
def test_window_kpis_match_independent_reference(svc, db_path, tool, days):
    pkg = svc.data_package(tool, days)
    start = SNAPSHOT - timedelta(days=days - 1)
    ref = reference_kpis(db_path, tool, start, SNAPSHOT)
    got = pkg["descriptive"]["kpi_window"]
    for key, tol in TOL.items():
        assert got[key] == pytest.approx(ref[key], abs=tol), (key, got[key], ref[key])
    assert pkg["window"] == {"start": start.isoformat(), "end": SNAPSHOT.isoformat(), "days": days}


def test_baseline_kpis_match_reference(svc, db_path):
    pkg = svc.data_package("C", 7)
    b = pkg["baseline_window"]
    assert b == {"start": "2026-10-27", "end": "2026-11-23", "days": 28}
    ref = reference_kpis(db_path, "C", date.fromisoformat(b["start"]), date.fromisoformat(b["end"]))
    got = pkg["descriptive"]["kpi_baseline"]
    for key, tol in TOL.items():
        assert got[key] == pytest.approx(ref[key], abs=tol), key


def test_output_identity_holds(svc):
    k = svc.data_package("C", 7)["descriptive"]["kpi_window"]
    assert k["output_wafers"] == pytest.approx(k["productive_h"] * k["throughput_wph"], rel=1e-4)


def test_chamber_totals_sum_to_tool_totals(svc):
    pkg = svc.data_package("B", 14)
    tool = pkg["descriptive"]["kpi_window"]
    ch = pkg["descriptive"]["chamber_comparison"]
    assert sum(c["window"]["output_wafers"] for c in ch) == tool["output_wafers"]
    assert sum(c["window"]["productive_h"] for c in ch) == pytest.approx(tool["productive_h"], abs=1e-2)
    assert tool["observed_h"] == pytest.approx(14 * 24 * 2)  # chamber-hours, not tool-hours


def test_recipe_distribution_matches_reference(svc, db_path):
    pkg = svc.data_package("C", 7)
    con = sqlite3.connect(db_path)
    rows = con.execute("""select recipe_id, count(*) from production_runs where chamber_id like 'C-%'
                          and day between '2026-11-24' and '2026-11-30' group by 1""").fetchall()
    ref = dict(rows)
    total = sum(ref.values())
    for r in pkg["diagnostic"]["recipe_distribution"]:
        assert r["wafers_window"] == ref[r["recipe_id"]]
        assert r["share_window"] == pytest.approx(ref[r["recipe_id"]] / total, abs=1e-4)


def test_sensor_daily_matches_reference(svc, db_path):
    pkg = svc.data_package("C", 7)
    con = sqlite3.connect(db_path)
    vals = [r[0] - r[1] for r in con.execute("""select s.pressure_actual_mtorr, s.pressure_setpoint_mtorr
        from sensor_summary s join production_runs r using(run_id)
        where s.chamber_id='C-CH2' and r.day='2026-11-30' and s.pressure_actual_mtorr >= 0""")]
    row = next(r for r in pkg["diagnostic"]["sensor_daily"] if r["chamber_id"] == "C-CH2" and r["day"] == "2026-11-30")
    assert row["n_valid"] == len(vals)
    assert row["pressure_dev_mean"] == pytest.approx(sum(vals) / len(vals), abs=1e-4)


def test_data_quality_reports_known_issues(svc):
    q = svc.data_package("C", 7)["data_quality"]
    assert q["status"] == "PARTIAL_DATA"
    assert any(i["type"] == "SENSOR_ROWS_MISSING" and i["chamber_id"] == "C-CH1" for i in q["issues"])
    qb = svc.data_package("B", 7)["data_quality"]
    assert any(i["type"] == "STATE_DATA_GAP" and i["chamber_id"] == "B-CH1" for i in qb["issues"])
    assert qb["completeness"]["state_known_fraction"] < 1.0


def test_package_is_labelled_synthetic(svc):
    pkg = svc.data_package("A", 5)
    assert pkg["data_source"]["classification"] == "SYNTHETIC"
    assert pkg["data_source"]["snapshot_date"] == "2026-11-30"


@pytest.mark.parametrize("tool,days,code", [("D", 7, "INVALID_EQUIPMENT"), ("", 7, "INVALID_EQUIPMENT"),
                                            ("A", 0, "INVALID_TIME_RANGE"), ("A", 31, "INVALID_TIME_RANGE"),
                                            ("A", -3, "INVALID_TIME_RANGE")])
def test_invalid_parameters_rejected(svc, tool, days, code):
    with pytest.raises(DataServiceError) as exc:
        svc.data_package(tool, days)
    assert exc.value.code == code


def test_sql_injection_like_tool_rejected(svc):
    with pytest.raises(DataServiceError):
        svc.data_package("A'; DROP TABLE production_runs;--", 7)


def test_analysis_frame_consistent_with_package(svc):
    df = svc.analysis_frame("C", 7)
    pkg = svc.data_package("C", 7)
    win = df[df.period == "window"]
    assert int(win["output_wafers"].sum()) == pkg["descriptive"]["kpi_window"]["output_wafers"]
    assert set(df["data_classification"]) == {"SYNTHETIC"}
    assert len(win) == 14  # 2 chambers x 7 days


def test_baseline_truncated_at_dataset_start(db_path):
    svc = EquipmentDataService(db_path, date(2026, 10, 20))
    pkg = svc.data_package("A", 10)
    assert pkg["baseline_window"]["start"] == "2026-10-02"
    assert any("truncated" in s for s in pkg["data_quality"]["limitations"])


@pytest.mark.parametrize("text,tool,days", [
    ("Show me Tool A's data over the past 14 days.", "A", 14),
    ("幫我整理 Tool B 最近七天的設備數據。", "B", 7),
    ("Tool C 最近 7 days 的 performance 如何？", "C", 7),
    ("The customer reported a decline in productivity for Tool C. Please provide its operational data for the past seven days.", "C", 7),
    ("C機台過去兩週的產出", "C", 14),
    ("tool-b last 3 days", "B", 3),
    ("機台A 近三十天 KPI", "A", 30),
    ("Tool A output last week", "A", 7),
])
def test_parameter_extraction(text, tool, days):
    ex = extract(text)
    assert (ex.tool_id, ex.lookback_days) == (tool, days)
    assert looks_like_data_request(text, ex)


def test_parameter_extraction_missing_and_invalid():
    assert extract("How is Tool C doing?").lookback_days is None
    assert extract("show data for the past 10 days").tool_id is None
    assert extract("Tool 7 for 40 days").tool_raw == "7"
    assert extract("what tool to use for etching").tool_id is None


def test_zh_numbers():
    assert [zh_number(x) for x in ["七", "十", "十四", "二十", "三十", "二十一", "兩"]] == [7, 10, 14, 20, 30, 21, 2]
