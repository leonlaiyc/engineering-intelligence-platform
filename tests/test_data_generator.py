"""P1 data validation tests for the synthetic dataset."""
from __future__ import annotations

import re
import sqlite3
from collections import defaultdict
from datetime import date, datetime

import pytest

from workbench.data.generator import (
    CHAMBERS, LOT_SIZE, TABLE_ORDER, Effects, GeneratorConfig, generate, table_fingerprint,
)

TS = "%Y-%m-%d %H:%M:%S"


def _con(db_path):
    con = sqlite3.connect(db_path)
    con.row_factory = sqlite3.Row
    return con


def test_schema_tables_and_columns(db_path):
    con = _con(db_path)
    names = {r[0] for r in con.execute("select name from sqlite_master where type='table'")}
    assert set(TABLE_ORDER) <= names
    cols = {r[1] for r in con.execute("pragma table_info(production_runs)")}
    assert {"run_id", "chamber_id", "recipe_id", "start_ts", "end_ts", "day", "process_time_min", "wafers_out"} <= cols


def test_dataset_is_labelled_synthetic(db_path):
    con = _con(db_path)
    value = con.execute("select value from dataset_metadata where key='data_classification'").fetchone()[0]
    assert value.startswith("SYNTHETIC")


def test_foreign_keys_valid(db_path):
    con = _con(db_path)
    assert con.execute("pragma foreign_key_check").fetchall() == []


def test_primary_keys_unique(dataset_tables):
    for table, key in [("production_runs", "run_id"), ("sensor_summary", "run_id"),
                       ("equipment_events", "event_id"), ("equipment_state_log", "segment_id")]:
        keys = [r[key] for r in dataset_tables[table]]
        assert len(keys) == len(set(keys)), table


def test_no_duplicate_runs(db_path):
    con = _con(db_path)
    dup = con.execute("select chamber_id, start_ts, count(*) c from production_runs group by 1,2 having c>1").fetchall()
    assert dup == []


def test_timestamps_well_formed_and_ordered(dataset_tables):
    for table in ("equipment_state_log", "production_runs", "equipment_events"):
        for r in dataset_tables[table]:
            s, e = datetime.strptime(r["start_ts"], TS), datetime.strptime(r["end_ts"], TS)
            assert e > s, (table, r)
            if "day" in r:
                assert r["day"] == r["start_ts"][:10]


def test_state_segments_cover_each_chamber_day_exactly(db_path):
    con = _con(db_path)
    rows = con.execute("select chamber_id, day, sum(duration_min) m, count(*) n from equipment_state_log group by 1,2").fetchall()
    assert len(rows) == 6 * 60
    for r in rows:
        assert r["m"] == pytest.approx(1440.0, abs=1e-6), dict(r)


def test_state_segments_do_not_overlap_and_stay_within_day(dataset_tables):
    by_ch = defaultdict(list)
    for r in dataset_tables["equipment_state_log"]:
        by_ch[r["chamber_id"]].append((r["start_ts"], r["end_ts"], r["day"], r["duration_min"]))
    for ch, segs in by_ch.items():
        segs.sort()
        for (s1, e1, d1, m1), (s2, *_rest) in zip(segs, segs[1:]):
            assert e1 <= s2, (ch, s1, e1, s2)
        for s, e, d, m in segs:
            assert m > 0
            assert e[:10] == d or e == f"{(date.fromisoformat(d)).isoformat()} 00:00:00" or e.endswith("00:00:00")
            delta = (datetime.strptime(e, TS) - datetime.strptime(s, TS)).total_seconds() / 60
            assert delta == pytest.approx(m, abs=1e-9)


def test_runs_do_not_overlap_within_chamber(dataset_tables):
    by_ch = defaultdict(list)
    for r in dataset_tables["production_runs"]:
        by_ch[r["chamber_id"]].append((r["start_ts"], r["end_ts"]))
    for ch, runs in by_ch.items():
        runs.sort()
        for (s1, e1), (s2, _e2) in zip(runs, runs[1:]):
            assert e1 <= s2, ch


def test_productive_time_equals_sum_of_wafer_process_time(db_path):
    """KPI consistency: PRODUCTIVE state minutes == sum of run process minutes, per chamber-day."""
    con = _con(db_path)
    state = {(r[0], r[1]): r[2] for r in con.execute(
        "select chamber_id, day, sum(duration_min) from equipment_state_log where state='PRODUCTIVE' group by 1,2")}
    runs = {(r[0], r[1]): r[2] for r in con.execute(
        "select chamber_id, day, sum(process_time_min) from production_runs group by 1,2")}
    assert state.keys() == runs.keys()
    for k in state:
        assert state[k] == pytest.approx(runs[k], abs=1e-6), k


def test_runs_fall_inside_productive_segments(db_path):
    con = _con(db_path)
    outside = con.execute("""
        select count(*) from production_runs r
        where not exists (select 1 from equipment_state_log s where s.chamber_id=r.chamber_id
          and s.state='PRODUCTIVE' and s.start_ts<=r.start_ts and s.end_ts>=r.end_ts)""").fetchone()[0]
    assert outside == 0


def test_down_segments_link_to_events(db_path):
    con = _con(db_path)
    bad = con.execute("""select count(*) from equipment_state_log
        where state in ('SCHEDULED_DOWN','UNSCHEDULED_DOWN') and event_id is null""").fetchone()[0]
    assert bad == 0
    # event duration equals the sum of its (midnight-split) segments
    rows = con.execute("""select e.event_id, (julianday(e.end_ts)-julianday(e.start_ts))*1440 ev_min, sum(s.duration_min) seg_min
        from equipment_events e join equipment_state_log s on s.event_id=e.event_id group by e.event_id""").fetchall()
    assert rows
    for r in rows:
        if r["event_id"].startswith("EV-B-CH1"):
            continue  # DQ-1 collection gap may truncate a B-CH1 segment
        assert r["ev_min"] == pytest.approx(r["seg_min"], abs=1e-3), r["event_id"]


def test_missing_value_handling_is_explicit(db_path):
    con = _con(db_path)
    nulls = con.execute("select count(*) from sensor_summary where pressure_actual_mtorr is null").fetchone()[0]
    invalid = con.execute("select count(*) from sensor_summary where pressure_actual_mtorr < 0").fetchone()[0]
    assert nulls > 0 and invalid == 5
    # Every run has a sensor row except the documented sensor outage chamber-day
    missing = con.execute("""select r.chamber_id, r.day, count(*) from production_runs r
        left join sensor_summary s on s.run_id=r.run_id where s.run_id is null group by 1,2""").fetchall()
    assert [(m[0], m[1]) for m in missing] == [("C-CH1", "2026-11-27")]


def test_unknown_state_only_for_documented_gap(db_path):
    con = _con(db_path)
    rows = con.execute("select chamber_id, start_ts, end_ts from equipment_state_log where state='UNKNOWN'").fetchall()
    assert len(rows) == 1 and rows[0]["chamber_id"] == "B-CH1"
    start, end = rows[0]["start_ts"], rows[0]["end_ts"]
    assert "2026-11-27 07:50:00" <= start <= "2026-11-27 08:00:00"
    assert "2026-11-27 12:00:00" <= end <= "2026-11-27 12:10:00"
    runs_in_gap = con.execute("""select count(*) from production_runs where chamber_id='B-CH1'
        and end_ts>? and start_ts<?""", (start, end)).fetchone()[0]
    assert runs_in_gap == 0


def test_lots_have_at_most_lot_size_wafers(db_path):
    con = _con(db_path)
    assert con.execute("select max(c) from (select count(*) c from production_runs group by lot_id)").fetchone()[0] <= LOT_SIZE
    # a lot uses one recipe
    assert con.execute("select count(*) from (select lot_id from production_runs group by lot_id having count(distinct recipe_id)>1)").fetchone()[0] == 0


def test_seed_reproducibility():
    cfg = GeneratorConfig(days=12)
    assert table_fingerprint(generate(cfg)) == table_fingerprint(generate(cfg))
    other = GeneratorConfig(days=12, seed=7)
    assert table_fingerprint(generate(cfg)) != table_fingerprint(generate(other))


def test_effect_switches_keep_pre_window_history_identical():
    """Counterfactual runs share random streams: production history before the effect window is identical."""
    on, off = GeneratorConfig(days=20), GeneratorConfig(days=20, effects=Effects(False, False, False, False, False))
    def pre(cfg):
        return [{k: v for k, v in r.items() if k != "run_id"}  # run_id is a global sequence number
                for r in generate(cfg)["production_runs"] if r["day"] < cfg.sensor_start.isoformat()]
    assert pre(on) == pre(off)


def test_chamber_and_tool_aggregation_consistency(db_path):
    """Tool totals equal the sum of their chambers (no chamber-hours double counting)."""
    con = _con(db_path)
    for tool, chambers in CHAMBERS.items():
        tool_total = con.execute("select sum(wafers_out) from production_runs r join chamber c using(chamber_id) where c.tool_id=?", (tool,)).fetchone()[0]
        ch_total = sum(con.execute("select sum(wafers_out) from production_runs where chamber_id=?", (ch,)).fetchone()[0] for ch in chambers)
        assert tool_total == ch_total


def test_ground_truth_not_referenced_by_service_code():
    """Ground truth is only produced by the generator; no service or analysis module reads it."""
    from pathlib import Path
    root = Path(__file__).resolve().parents[1] / "backend" / "workbench"
    offenders = [p for p in root.rglob("*.py")
                 if p.name != "generator.py" and re.search(r"ground_truth", p.read_text(encoding="utf-8"))]
    assert offenders == []
