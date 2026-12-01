"""Synthetic equipment operations data generator.

ALL DATA PRODUCED HERE IS SYNTHETIC. It does not describe any real tool, fab or
vendor. The generator is deterministic for a given seed.

Model (deliberately simple, see docs/DATA_SPECIFICATION.md):

* 3 tools (A, B, C) x 2 chambers, 60 days, one row per processed wafer.
* Each chamber alternates between STANDBY gaps and lots of 25 wafers.
* Scheduled PM and unscheduled faults put the chamber into a DOWN state.
* Wafer process time = recipe nominal time x chamber speed factor x noise
  (x slowdown multiplier when the H2 effect is enabled).
* Wafers never cross midnight: a wafer that would not finish before 00:00 waits
  for the next day (state STANDBY, reason SHIFT_HANDOVER). This keeps daily
  aggregation exact and is documented as a simplification.

Injected ground-truth effects (Tool C, last 7 days) are switchable so that a
counterfactual dataset can be produced with identical random streams. The ground
truth description is written to a separate JSON file that the analysis code
never reads.
"""
from __future__ import annotations

import hashlib
import json
import sqlite3
from dataclasses import asdict, dataclass, field
from datetime import date, datetime, timedelta
from pathlib import Path

import numpy as np

GENERATOR_VERSION = "1.0.0"
DAY = 86_400

TOOLS = ["A", "B", "C"]
CHAMBERS = {t: [f"{t}-CH1", f"{t}-CH2"] for t in TOOLS}
CHAMBER_SPEED = {"A-CH1": 1.00, "A-CH2": 0.99, "B-CH1": 1.01, "B-CH2": 1.00, "C-CH1": 1.00, "C-CH2": 1.02}
PM_FIRST_DAY = {"A-CH1": 5, "A-CH2": 6, "B-CH1": 7, "B-CH2": 8, "C-CH1": 9, "C-CH2": 10}
FAULT_MEAN_INTERARRIVAL_DAYS = {"A": 6.0, "B": 5.0, "C": 6.0}

# Synthetic recipes. Names are generic; setpoints are illustrative values only.
RECIPES = [
    # recipe_id, name, nominal minutes per wafer, pressure setpoint (mTorr)
    ("R-S", "Synthetic short etch", 2.5, 20.0),
    ("R-M", "Synthetic medium etch", 4.0, 35.0),
    ("R-L", "Synthetic long etch", 6.0, 50.0),
]
RECIPE_IDS = [r[0] for r in RECIPES]
RECIPE_NOMINAL = {r[0]: r[2] for r in RECIPES}
RECIPE_SETPOINT = {r[0]: r[3] for r in RECIPES}
BASE_MIX = (0.40, 0.40, 0.20)

LOT_SIZE = 25
BASE_GAP_MEAN_MIN = 25.0
BASE_NO_MATERIAL_PROB = 0.30
PM_DURATION_H = 6.0
PM_INTERVAL_DAYS = 14


@dataclass(frozen=True)
class Effects:
    """Switches for injected ground-truth effects (all on for the published dataset)."""

    h1_more_standby: bool = True
    h2_chamber_slowdown: bool = True
    h3_recipe_mix: bool = True
    h4_sensor_shift: bool = True
    data_quality_issues: bool = True


@dataclass(frozen=True)
class GeneratorConfig:
    seed: int = 20261130
    start_date: date = date(2026, 10, 2)
    days: int = 60
    effects: Effects = field(default_factory=Effects)

    @property
    def end_date(self) -> date:  # last full day included
        return self.start_date + timedelta(days=self.days - 1)

    @property
    def effect_start(self) -> date:  # first day of the final 7-day window
        return self.end_date - timedelta(days=6)

    @property
    def sensor_start(self) -> date:  # latent chamber condition starts two days earlier
        return self.end_date - timedelta(days=8)


# Effect magnitudes (simulation parameters, recorded in the ground truth file)
H1_GAP_MULTIPLIER = 1.8
H1_NO_MATERIAL_PROB = 0.70
H2_MAX_SLOWDOWN = 0.15         # +15% process time when the latent condition reaches 1.0
H2_LATENT_THRESHOLD = 2.0 / 9.0  # latent ramps over 9 days; slowdown begins exactly at the final 7-day window
H3_MIX = (0.25, 0.35, 0.40)
H4_PRESSURE_BIAS_MTORR = 1.5
H4_NOISE_GROWTH = 2.0
H4_VALVE_SHIFT_PCT = 8.0
H_AFFECTED_TOOL = "C"
H2_H4_CHAMBER = "C-CH2"

# Data quality injections
DQ_STATE_GAP = ("B-CH1", 56, 8 * 3600, 12 * 3600)   # chamber, day index, start sec, end sec
DQ_SENSOR_OUTAGE = ("C-CH1", 56)                     # chamber, day index (sensor rows missing)
DQ_NULL_RATE = 0.004
DQ_INVALID_VALUES = 5


def _seed_for(*parts: object, base: int) -> int:
    digest = hashlib.sha256(("|".join(map(str, (base, *parts)))).encode()).hexdigest()
    return int(digest[:16], 16)


def _ts(start: date, seconds: int) -> str:
    return (datetime.combine(start, datetime.min.time()) + timedelta(seconds=int(seconds))).strftime("%Y-%m-%d %H:%M:%S")


def _day_str(start: date, seconds: int) -> str:
    return (start + timedelta(days=int(seconds) // DAY)).isoformat()


class _ChamberSim:
    def __init__(self, cfg: GeneratorConfig, chamber_id: str):
        self.cfg = cfg
        self.chamber_id = chamber_id
        self.tool_id = chamber_id[0]
        self.rng = np.random.default_rng(_seed_for("lots", chamber_id, base=cfg.seed))
        self.fault_rng = np.random.default_rng(_seed_for("faults", chamber_id, base=cfg.seed))
        self.segments: list[list] = []   # [state, reason, start, end, event_id]
        self.runs: list[dict] = []
        self.events: list[dict] = []
        self.horizon = cfg.days * DAY
        self.effect_start_s = (cfg.effect_start - cfg.start_date).days * DAY
        self.sensor_start_s = (cfg.sensor_start - cfg.start_date).days * DAY
        self.downs = self._plan_downs()

    # -- planning -----------------------------------------------------------
    def _plan_downs(self) -> list[dict]:
        downs = []
        d = PM_FIRST_DAY[self.chamber_id]
        n = 0
        while d < self.cfg.days:
            start = d * DAY + 7 * 3600  # PM starts 07:00
            downs.append({"type": "PM", "start": start, "dur": int(PM_DURATION_H * 3600), "idx": n})
            n += 1
            d += PM_INTERVAL_DAYS
        t = 0.0
        mean = FAULT_MEAN_INTERARRIVAL_DAYS[self.tool_id] * DAY
        k = 0
        while True:
            t += self.fault_rng.exponential(mean)
            if t >= self.horizon:
                break
            dur = int(np.clip(self.fault_rng.lognormal(np.log(75 * 60), 0.5), 20 * 60, 8 * 3600))
            code = ["PROCESS_ALARM", "TRANSFER_ALARM", "VACUUM_ALARM"][int(self.fault_rng.integers(0, 3))]
            downs.append({"type": "FAULT", "start": int(t), "dur": dur, "idx": k, "code": code})
            k += 1
        downs.sort(key=lambda x: x["start"])
        return downs

    # -- effects ------------------------------------------------------------
    def _latent(self, t: int) -> float:
        """Latent chamber condition index for H2/H4 (0 before onset, ramps to 1 at horizon)."""
        if self.chamber_id != H2_H4_CHAMBER or t < self.sensor_start_s:
            return 0.0
        return min(1.0, (t - self.sensor_start_s) / (self.horizon - self.sensor_start_s))

    def _in_effect_window(self, t: int) -> bool:
        return self.tool_id == H_AFFECTED_TOOL and t >= self.effect_start_s

    # -- emission -----------------------------------------------------------
    def _emit(self, state: str, reason: str, start: int, end: int, event_id: str | None = None) -> None:
        """Append a state segment, splitting at midnight boundaries."""
        while start < end:
            boundary = (start // DAY + 1) * DAY
            stop = min(end, boundary)
            last = self.segments[-1] if self.segments else None
            if last and last[0] == state and last[1] == reason and last[3] == start and last[4] == event_id \
                    and last[2] // DAY == start // DAY:
                last[3] = stop
            else:
                self.segments.append([state, reason, start, stop, event_id])
            start = stop

    def _do_down(self, down: dict, t: int) -> int:
        start = max(t, down["start"])
        end = min(self.horizon, start + down["dur"])
        if down["type"] == "PM":
            event_id = f"EV-{self.chamber_id}-PM{down['idx']:02d}"
            state, reason, desc = "SCHEDULED_DOWN", "PREVENTIVE_MAINTENANCE", "Scheduled preventive maintenance"
        else:
            event_id = f"EV-{self.chamber_id}-F{down['idx']:02d}"
            state, reason, desc = "UNSCHEDULED_DOWN", down["code"], f"Unscheduled stop ({down['code']})"
        self._emit(state, reason, start, end, event_id)
        self.events.append({
            "event_id": event_id, "chamber_id": self.chamber_id, "event_type": down["type"],
            "category": state, "reason_code": reason, "start_s": start, "end_s": end, "description": desc,
        })
        return end

    # -- main loop ----------------------------------------------------------
    def run(self) -> None:
        eff = self.cfg.effects
        t = 0
        lot_no = 0
        down_i = 0

        def pending_down(now: int):
            nonlocal down_i
            while down_i < len(self.downs) and self.downs[down_i]["start"] + self.downs[down_i]["dur"] <= now:
                down_i += 1  # down window fully elapsed while busy: it was absorbed (skipped)
            if down_i < len(self.downs) and self.downs[down_i]["start"] <= now:
                d = self.downs[down_i]
                down_i += 1
                return d
            return None

        while t < self.horizon:
            # Draw all random numbers for this lot up front so that streams are
            # identical whether or not effects are enabled.
            u_recipe = self.rng.random()
            gap_draw = self.rng.exponential(1.0)
            u_reason = self.rng.random()
            wafer_noise = self.rng.lognormal(0.0, 0.03, LOT_SIZE)
            p_noise = self.rng.normal(0.0, 0.30, LOT_SIZE)
            v_noise = self.rng.normal(0.0, 1.5, LOT_SIZE)

            in_window = self._in_effect_window(t)
            mix = H3_MIX if (in_window and eff.h3_recipe_mix) else BASE_MIX
            recipe = RECIPE_IDS[int(np.searchsorted(np.cumsum(mix), u_recipe, side="right").clip(0, 2))]
            gap_mean = BASE_GAP_MEAN_MIN * (H1_GAP_MULTIPLIER if (in_window and eff.h1_more_standby) else 1.0)
            p_nomat = H1_NO_MATERIAL_PROB if (in_window and eff.h1_more_standby) else BASE_NO_MATERIAL_PROB
            reason = "NO_MATERIAL" if u_reason < p_nomat else "IDLE"

            # Standby gap before the lot (interrupted by any down event)
            gap_end = min(self.horizon, t + int(gap_draw * gap_mean * 60))
            while t < gap_end:
                nxt = self.downs[down_i]["start"] if down_i < len(self.downs) else None
                if nxt is not None and nxt < gap_end:
                    if nxt > t:
                        self._emit("STANDBY", reason, t, nxt)
                    t = self._do_down(self.downs[down_i], max(t, nxt))
                    down_i += 1
                else:
                    self._emit("STANDBY", reason, t, gap_end)
                    t = gap_end
            if t >= self.horizon:
                break

            lot_id = f"LOT-{self.chamber_id}-{lot_no:05d}"
            lot_no += 1
            for w in range(LOT_SIZE):
                d = pending_down(t)
                while d is not None:
                    t = self._do_down(d, t)
                    d = pending_down(t)
                if t >= self.horizon:
                    break
                latent = self._latent(t)
                slow = 1.0
                if eff.h2_chamber_slowdown and latent > H2_LATENT_THRESHOLD:
                    slow += H2_MAX_SLOWDOWN * (latent - H2_LATENT_THRESHOLD) / (1 - H2_LATENT_THRESHOLD)
                dur = int(round(RECIPE_NOMINAL[recipe] * CHAMBER_SPEED[self.chamber_id] * wafer_noise[w] * slow * 60))
                next_midnight = (t // DAY + 1) * DAY
                if t + dur > next_midnight:
                    self._emit("STANDBY", "SHIFT_HANDOVER", t, next_midnight)
                    t = next_midnight
                    d = pending_down(t)
                    while d is not None:
                        t = self._do_down(d, t)
                        d = pending_down(t)
                    if t >= self.horizon:
                        break
                self._emit("PRODUCTIVE", "PROCESSING", t, t + dur)
                sensor_latent = latent if eff.h4_sensor_shift else 0.0
                setpoint = RECIPE_SETPOINT[recipe]
                actual = setpoint + H4_PRESSURE_BIAS_MTORR * sensor_latent + p_noise[w] * (1 + H4_NOISE_GROWTH * sensor_latent)
                valve = 35.0 + (setpoint - 35.0) * 0.4 + H4_VALVE_SHIFT_PCT * sensor_latent + v_noise[w]
                self.runs.append({
                    "chamber_id": self.chamber_id, "lot_id": lot_id, "recipe_id": recipe,
                    "start_s": t, "end_s": t + dur, "setpoint": setpoint,
                    "actual": round(float(actual), 3), "valve": round(float(valve), 2),
                })
                t += dur


def generate(cfg: GeneratorConfig | None = None) -> dict[str, list[dict]]:
    """Run the simulation and return table rows (no I/O)."""
    cfg = cfg or GeneratorConfig()
    tables: dict[str, list[dict]] = {k: [] for k in (
        "equipment", "chamber", "recipe", "equipment_state_log", "production_runs",
        "sensor_summary", "equipment_events", "dataset_metadata")}

    for t in TOOLS:
        tables["equipment"].append({"tool_id": t, "tool_name": f"Tool {t}", "equipment_class": "Synthetic plasma etch tool",
                                    "chamber_count": 2})
        for i, ch in enumerate(CHAMBERS[t], start=1):
            tables["chamber"].append({"chamber_id": ch, "tool_id": t, "chamber_position": i})
    for rid, name, nominal, sp in RECIPES:
        tables["recipe"].append({"recipe_id": rid, "recipe_name": name, "nominal_process_min": nominal,
                                 "pressure_setpoint_mtorr": sp})

    seg_no = run_no = 0
    for t in TOOLS:
        for ch in CHAMBERS[t]:
            sim = _ChamberSim(cfg, ch)
            sim.run()
            for state, reason, s, e, ev in sim.segments:
                seg_no += 1
                tables["equipment_state_log"].append({
                    "segment_id": seg_no, "chamber_id": ch, "state": state, "reason_code": reason,
                    "start_ts": _ts(cfg.start_date, s), "end_ts": _ts(cfg.start_date, e),
                    "day": _day_str(cfg.start_date, s), "duration_min": (e - s) / 60.0, "event_id": ev,
                    "_s": s, "_e": e,
                })
            for r in sim.runs:
                run_no += 1
                rid = f"RUN-{run_no:07d}"
                tables["production_runs"].append({
                    "run_id": rid, "chamber_id": ch, "lot_id": r["lot_id"], "recipe_id": r["recipe_id"],
                    "start_ts": _ts(cfg.start_date, r["start_s"]), "end_ts": _ts(cfg.start_date, r["end_s"]),
                    "day": _day_str(cfg.start_date, r["start_s"]), "process_time_min": (r["end_s"] - r["start_s"]) / 60.0,
                    "wafers_out": 1, "_s": r["start_s"],
                })
                tables["sensor_summary"].append({
                    "run_id": rid, "chamber_id": ch, "pressure_setpoint_mtorr": r["setpoint"],
                    "pressure_actual_mtorr": r["actual"], "throttle_valve_position_pct": r["valve"],
                    "_s": r["start_s"],
                })
            for ev in sim.events:
                tables["equipment_events"].append({
                    "event_id": ev["event_id"], "chamber_id": ch, "event_type": ev["event_type"],
                    "category": ev["category"], "reason_code": ev["reason_code"],
                    "start_ts": _ts(cfg.start_date, ev["start_s"]), "end_ts": _ts(cfg.start_date, ev["end_s"]),
                    "description": ev["description"],
                })

    if cfg.effects.data_quality_issues:
        _inject_data_quality(tables, cfg)

    for name in ("equipment_state_log", "production_runs", "sensor_summary"):
        for row in tables[name]:
            row.pop("_s", None)
            row.pop("_e", None)

    tables["dataset_metadata"] = [
        {"key": "data_classification", "value": "SYNTHETIC - generated data, not from any real equipment"},
        {"key": "generator_version", "value": GENERATOR_VERSION},
        {"key": "seed", "value": str(cfg.seed)},
        {"key": "start_date", "value": cfg.start_date.isoformat()},
        {"key": "snapshot_date", "value": cfg.end_date.isoformat()},
        {"key": "days", "value": str(cfg.days)},
        {"key": "time_convention", "value": "Local fab time, no timezone; all durations in chamber-minutes"},
        {"key": "effects", "value": json.dumps(asdict(cfg.effects), sort_keys=True)},
    ]
    return tables


def _inject_data_quality(tables: dict[str, list[dict]], cfg: GeneratorConfig) -> None:
    rng = np.random.default_rng(_seed_for("dq", base=cfg.seed))

    # DQ-1: state/production collector gap on one chamber -> UNKNOWN state, no runs
    ch, day_idx, s0, s1 = DQ_STATE_GAP
    g0, g1 = day_idx * DAY + s0, day_idx * DAY + s1
    # Snap the gap outward to wafer boundaries so no run is half inside the gap.
    for r in tables["production_runs"]:
        if r["chamber_id"] == ch and r["_s"] < g1 and r["_s"] + int(round(r["process_time_min"] * 60)) > g0:
            g0 = min(g0, r["_s"])
            g1 = max(g1, r["_s"] + int(round(r["process_time_min"] * 60)))
    new_log = []
    for row in tables["equipment_state_log"]:
        if row["chamber_id"] != ch or row["_e"] <= g0 or row["_s"] >= g1:
            new_log.append(row)
            continue
        # split the overlapping segment into before / after pieces
        if row["_s"] < g0:
            new_log.append({**row, "end_ts": _ts(cfg.start_date, g0), "duration_min": (g0 - row["_s"]) / 60.0, "_e": g0})
        if row["_e"] > g1:
            new_log.append({**row, "start_ts": _ts(cfg.start_date, g1), "duration_min": (row["_e"] - g1) / 60.0, "_s": g1})
    new_log.append({"segment_id": None, "chamber_id": ch, "state": "UNKNOWN", "reason_code": "DATA_COLLECTION_GAP",
                    "start_ts": _ts(cfg.start_date, g0), "end_ts": _ts(cfg.start_date, g1),
                    "day": _day_str(cfg.start_date, g0), "duration_min": (g1 - g0) / 60.0, "event_id": None,
                    "_s": g0, "_e": g1})
    new_log.sort(key=lambda r: (r["chamber_id"], r["_s"]))
    for i, row in enumerate(new_log, start=1):
        row["segment_id"] = i
    tables["equipment_state_log"] = new_log
    dropped = {r["run_id"] for r in tables["production_runs"] if r["chamber_id"] == ch and g0 <= r["_s"] < g1}
    tables["production_runs"] = [r for r in tables["production_runs"] if r["run_id"] not in dropped]
    tables["sensor_summary"] = [r for r in tables["sensor_summary"] if r["run_id"] not in dropped]

    # DQ-2: sensor collector outage for one chamber-day (runs exist, sensor rows missing)
    ch2, day2 = DQ_SENSOR_OUTAGE
    tables["sensor_summary"] = [r for r in tables["sensor_summary"]
                                if not (r["chamber_id"] == ch2 and r["_s"] // DAY == day2)]

    # DQ-3: sporadic missing values; DQ-4: a few physically invalid readings
    sensor = tables["sensor_summary"]
    null_mask = rng.random(len(sensor)) < DQ_NULL_RATE
    for row, is_null in zip(sensor, null_mask):
        if is_null:
            row["pressure_actual_mtorr"] = None
    candidates = [i for i, r in enumerate(sensor) if r["pressure_actual_mtorr"] is not None]
    for i in rng.choice(candidates, size=DQ_INVALID_VALUES, replace=False):
        sensor[int(i)]["pressure_actual_mtorr"] = -1.0


SCHEMA_SQL = """
CREATE TABLE dataset_metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE equipment (
    tool_id TEXT PRIMARY KEY, tool_name TEXT NOT NULL, equipment_class TEXT NOT NULL,
    chamber_count INTEGER NOT NULL CHECK (chamber_count > 0));
CREATE TABLE chamber (
    chamber_id TEXT PRIMARY KEY, tool_id TEXT NOT NULL REFERENCES equipment(tool_id),
    chamber_position INTEGER NOT NULL);
CREATE TABLE recipe (
    recipe_id TEXT PRIMARY KEY, recipe_name TEXT NOT NULL,
    nominal_process_min REAL NOT NULL CHECK (nominal_process_min > 0),
    pressure_setpoint_mtorr REAL NOT NULL);
CREATE TABLE equipment_state_log (
    segment_id INTEGER PRIMARY KEY, chamber_id TEXT NOT NULL REFERENCES chamber(chamber_id),
    state TEXT NOT NULL CHECK (state IN ('PRODUCTIVE','STANDBY','SCHEDULED_DOWN','UNSCHEDULED_DOWN','UNKNOWN')),
    reason_code TEXT NOT NULL, start_ts TEXT NOT NULL, end_ts TEXT NOT NULL, day TEXT NOT NULL,
    duration_min REAL NOT NULL CHECK (duration_min > 0), event_id TEXT REFERENCES equipment_events(event_id));
CREATE TABLE production_runs (
    run_id TEXT PRIMARY KEY, chamber_id TEXT NOT NULL REFERENCES chamber(chamber_id), lot_id TEXT NOT NULL,
    recipe_id TEXT NOT NULL REFERENCES recipe(recipe_id), start_ts TEXT NOT NULL, end_ts TEXT NOT NULL,
    day TEXT NOT NULL, process_time_min REAL NOT NULL CHECK (process_time_min > 0),
    wafers_out INTEGER NOT NULL CHECK (wafers_out >= 0));
CREATE TABLE sensor_summary (
    run_id TEXT PRIMARY KEY REFERENCES production_runs(run_id), chamber_id TEXT NOT NULL REFERENCES chamber(chamber_id),
    pressure_setpoint_mtorr REAL NOT NULL, pressure_actual_mtorr REAL, throttle_valve_position_pct REAL);
CREATE TABLE equipment_events (
    event_id TEXT PRIMARY KEY, chamber_id TEXT NOT NULL REFERENCES chamber(chamber_id), event_type TEXT NOT NULL,
    category TEXT NOT NULL, reason_code TEXT NOT NULL, start_ts TEXT NOT NULL, end_ts TEXT NOT NULL,
    description TEXT NOT NULL);
CREATE INDEX ix_state_chamber_day ON equipment_state_log(chamber_id, day);
CREATE INDEX ix_runs_chamber_day ON production_runs(chamber_id, day);
CREATE INDEX ix_sensor_chamber ON sensor_summary(chamber_id);
"""

TABLE_ORDER = ["dataset_metadata", "equipment", "chamber", "recipe", "equipment_events",
               "equipment_state_log", "production_runs", "sensor_summary"]


def write_sqlite(tables: dict[str, list[dict]], path: Path) -> None:
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.exists():
        path.unlink()
    con = sqlite3.connect(path)
    try:
        con.execute("PRAGMA foreign_keys = ON")
        con.executescript(SCHEMA_SQL)
        for name in TABLE_ORDER:
            rows = tables[name]
            if not rows:
                continue
            cols = list(rows[0].keys())
            con.executemany(
                f"INSERT INTO {name} ({', '.join(cols)}) VALUES ({', '.join('?' * len(cols))})",
                [tuple(r[c] for c in cols) for r in rows],
            )
        con.commit()
    finally:
        con.close()


def table_fingerprint(tables: dict[str, list[dict]]) -> str:
    """Order-sensitive hash of all table contents (used by the reproducibility test)."""
    h = hashlib.sha256()
    for name in TABLE_ORDER:
        for row in tables[name]:
            h.update(json.dumps(row, sort_keys=True, default=str).encode())
    return h.hexdigest()


def ground_truth(cfg: GeneratorConfig | None = None) -> dict:
    """Description of the injected effects. Written to a separate file; never read by analysis code."""
    cfg = cfg or GeneratorConfig()
    return {
        "_warning": "GROUND TRUTH FOR EVALUATION ONLY. Analysis code must not read this file.",
        "data_classification": "SYNTHETIC",
        "seed": cfg.seed,
        "dataset_window": [cfg.start_date.isoformat(), cfg.end_date.isoformat()],
        "case": "Tool C productivity decline over the final 7 days",
        "injected_effects": [
            {"id": "H1", "name": "Productive time reduction (more standby / waiting for material)",
             "affected": {"tool": "C", "chambers": CHAMBERS["C"]}, "start_date": cfg.effect_start.isoformat(),
             "expected_direction": "standby time up, productive time down, NO_MATERIAL share up",
             "simulated_magnitude": {"inter_lot_gap_mean_multiplier": H1_GAP_MULTIPLIER,
                                     "no_material_reason_probability": [BASE_NO_MATERIAL_PROB, H1_NO_MATERIAL_PROB]}},
            {"id": "H2", "name": "Processing speed reduction in one chamber",
             "affected": {"tool": "C", "chambers": [H2_H4_CHAMBER]}, "start_date": cfg.effect_start.isoformat(),
             "expected_direction": "per-wafer process time up for the same recipe",
             "simulated_magnitude": {"max_process_time_increase": H2_MAX_SLOWDOWN,
                                     "latent_threshold": H2_LATENT_THRESHOLD,
                                     "note": "Slowdown = 0 until the latent condition index exceeds the threshold "
                                             "(2 days after latent onset, i.e. the first day of the final 7-day window), "
                                             "then grows linearly to +15% at the end of the last day."}},
            {"id": "H3", "name": "Recipe mix shift toward the long recipe",
             "affected": {"tool": "C", "chambers": CHAMBERS["C"]}, "start_date": cfg.effect_start.isoformat(),
             "expected_direction": "share of R-L up, average nominal minutes per wafer up",
             "simulated_magnitude": {"baseline_mix_S_M_L": BASE_MIX, "shifted_mix_S_M_L": H3_MIX}},
            {"id": "H4", "name": "Pressure sensor deviation and valve position shift",
             "affected": {"tool": "C", "chambers": [H2_H4_CHAMBER]}, "start_date": cfg.sensor_start.isoformat(),
             "expected_direction": "pressure deviation (actual - setpoint) mean and spread up; valve position up",
             "simulated_magnitude": {"max_pressure_bias_mtorr": H4_PRESSURE_BIAS_MTORR,
                                     "max_noise_multiplier": 1 + H4_NOISE_GROWTH,
                                     "max_valve_shift_pct": H4_VALVE_SHIFT_PCT}},
        ],
        "h2_h4_relationship": (
            "H2 and H4 are both driven by one latent 'chamber condition index' that ramps from 0 to 1 starting "
            f"{cfg.sensor_start.isoformat()}. The sensor shift does NOT cause the slowdown in the simulation; they "
            "share a common driver. The sensor shift starts 2 days before the slowdown becomes non-zero. "
            "A real investigation could only establish association (H4.1), not mechanism."
        ),
        "interactions": (
            "H1 changes available productive time; H2 and H3 change minutes per wafer. Output loss from H2 and H3 "
            "interacts multiplicatively with productive time, so isolated effects are not exactly additive. "
            "Counterfactual datasets reuse identical random streams (see scripts/build_counterfactuals.py)."
        ),
        "known_data_quality_issues": [
            {"id": "DQ-1", "chamber": DQ_STATE_GAP[0],
             "date": (cfg.start_date + timedelta(days=DQ_STATE_GAP[1])).isoformat(),
             "window": "about 08:00-12:00 (snapped outward to wafer boundaries)", "description": "State and production collection gap: state UNKNOWN, no runs recorded"},
            {"id": "DQ-2", "chamber": DQ_SENSOR_OUTAGE[0],
             "date": (cfg.start_date + timedelta(days=DQ_SENSOR_OUTAGE[1])).isoformat(),
             "description": "Sensor summary missing for every run of the day (runs exist)"},
            {"id": "DQ-3", "description": f"~{DQ_NULL_RATE:.1%} of pressure_actual_mtorr values are NULL at random"},
            {"id": "DQ-4", "description": f"{DQ_INVALID_VALUES} physically invalid pressure readings (-1.0 mTorr)"},
        ],
        "non_injected_context": [
            "Scheduled PM: every 14 days per chamber, 6 h, staggered start days; Tool C has no PM in the final 7 days.",
            "Unscheduled faults: Poisson arrivals per chamber (mean 6 days A/C, 5 days B), lognormal durations.",
            "Wafers never cross midnight (SHIFT_HANDOVER standby) - simulation simplification.",
        ],
    }


def build(db_path: Path, ground_truth_path: Path | None = None, cfg: GeneratorConfig | None = None) -> str:
    cfg = cfg or GeneratorConfig()
    tables = generate(cfg)
    write_sqlite(tables, db_path)
    if ground_truth_path is not None:
        Path(ground_truth_path).parent.mkdir(parents=True, exist_ok=True)
        Path(ground_truth_path).write_text(json.dumps(ground_truth(cfg), indent=2), encoding="utf-8")
    return table_fingerprint(tables)
