"""Equipment Data Service (Function 2).

Turns a validated (tool_id, lookback_days) request into a deterministic Data
Package. Every number in the package is computed here with pandas from rows
returned by fixed SQL templates. No language model touches these values.

Time accounting convention
--------------------------
All time KPIs are in **chamber-hours**. A tool with 2 chambers observed for one
day contributes 48 chamber-hours. Tool-level time totals are the sum of the
chamber totals; they are never reported as wall-clock tool-hours.

KPI definitions (see docs/DATA_SPECIFICATION.md for the full table)
    output_wafers          = number of wafers completed (sum of wafers_out)
    productive_h           = PRODUCTIVE state chamber-hours
    standby_h              = STANDBY chamber-hours (all reasons)
    no_material_h          = STANDBY chamber-hours with reason NO_MATERIAL
    scheduled_down_h       = SCHEDULED_DOWN chamber-hours
    unscheduled_down_h     = UNSCHEDULED_DOWN chamber-hours
    unknown_h              = UNKNOWN (no data) chamber-hours
    observed_h             = sum of all states (= calendar chamber-hours)
    known_h                = observed_h - unknown_h
    productive_share       = productive_h / known_h
    throughput_wph         = output_wafers / productive_h   (wafers per productive chamber-hour)
    output_per_day         = output_wafers / days
    avg_process_min        = mean process minutes per wafer
Identity: output_wafers == productive_h * throughput_wph.
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import date, timedelta
from typing import Any

import numpy as np
import pandas as pd

from .queries import QueryRunner

STATES = ["PRODUCTIVE", "STANDBY", "SCHEDULED_DOWN", "UNSCHEDULED_DOWN", "UNKNOWN"]

UNITS = {
    "output_wafers": "wafers",
    "productive_h": "chamber-hours",
    "standby_h": "chamber-hours",
    "no_material_h": "chamber-hours",
    "scheduled_down_h": "chamber-hours",
    "unscheduled_down_h": "chamber-hours",
    "unknown_h": "chamber-hours",
    "observed_h": "chamber-hours",
    "productive_share": "fraction of known time (0-1)",
    "throughput_wph": "wafers per productive chamber-hour",
    "output_per_day": "wafers per day",
    "avg_process_min": "minutes per wafer",
    "pressure_dev_mtorr": "mTorr (actual - setpoint)",
    "valve_position_pct": "percent open",
}


@dataclass(frozen=True)
class Window:
    start: date
    end: date

    @property
    def days(self) -> int:
        return (self.end - self.start).days + 1

    def as_params(self) -> dict[str, str]:
        return {"start_day": self.start.isoformat(), "end_day": self.end.isoformat()}

    def as_dict(self) -> dict[str, Any]:
        return {"start": self.start.isoformat(), "end": self.end.isoformat(), "days": self.days}


class DataServiceError(ValueError):
    def __init__(self, code: str, detail: str):
        super().__init__(detail)
        self.code = code


def _r(x: float | None, nd: int = 3) -> float | None:
    if x is None or (isinstance(x, float) and (np.isnan(x) or np.isinf(x))):
        return None
    return round(float(x), nd)


def compute_kpis(state: pd.DataFrame, runs: pd.DataFrame, days: int) -> dict[str, float | None]:
    """Core KPI computation shared by the API, the export and the case study notebook."""
    by_state = state.groupby("state")["duration_min"].sum() / 60.0 if len(state) else pd.Series(dtype=float)
    get = lambda s: float(by_state.get(s, 0.0))  # noqa: E731
    no_mat = float(state.loc[(state["state"] == "STANDBY") & (state["reason_code"] == "NO_MATERIAL"),
                             "duration_min"].sum() / 60.0) if len(state) else 0.0
    observed = float(by_state.sum()) if len(by_state) else 0.0
    unknown = get("UNKNOWN")
    known = observed - unknown
    productive = get("PRODUCTIVE")
    output = int(runs["wafers_out"].sum()) if len(runs) else 0
    return {
        "output_wafers": output,
        "productive_h": _r(productive),
        "standby_h": _r(get("STANDBY")),
        "no_material_h": _r(no_mat),
        "scheduled_down_h": _r(get("SCHEDULED_DOWN")),
        "unscheduled_down_h": _r(get("UNSCHEDULED_DOWN")),
        "unknown_h": _r(unknown),
        "observed_h": _r(observed),
        "productive_share": _r(productive / known, 4) if known > 0 else None,
        "throughput_wph": _r(output / productive, 4) if productive > 0 else None,
        "output_per_day": _r(output / days, 2) if days > 0 else None,
        "avg_process_min": _r(runs["process_time_min"].mean(), 4) if len(runs) else None,
    }


def _pct_change(new: float | None, old: float | None) -> float | None:
    if new is None or old in (None, 0):
        return None
    return _r((new - old) / old, 4)


class EquipmentDataService:
    def __init__(self, db_path, snapshot_date: date, min_days: int = 1, max_days: int = 30, baseline_days: int = 28):
        self.q = QueryRunner(db_path)
        self.snapshot_date = snapshot_date
        self.min_days, self.max_days, self.baseline_days = min_days, max_days, baseline_days
        meta = self.q.frame("dataset_metadata")
        self.metadata = dict(zip(meta["key"], meta["value"]))
        self.dataset_start = date.fromisoformat(self.metadata["start_date"])
        tools = self.q.frame("tools")
        self.tools = list(tools["tool_id"])
        chambers = self.q.frame("chambers")
        self.chambers = chambers.groupby("tool_id")["chamber_id"].apply(list).to_dict()

    # -- validation ----------------------------------------------------------
    def validate(self, tool_id: str, lookback_days: int) -> tuple[str, Window, Window | None]:
        tool = str(tool_id).strip().upper()
        if tool not in self.tools:
            raise DataServiceError("INVALID_EQUIPMENT", f"unknown tool '{tool_id}'")
        if not isinstance(lookback_days, int) or isinstance(lookback_days, bool):
            raise DataServiceError("INVALID_TIME_RANGE", "lookback_days must be an integer")
        if not (self.min_days <= lookback_days <= self.max_days):
            raise DataServiceError("INVALID_TIME_RANGE",
                                   f"lookback_days must be between {self.min_days} and {self.max_days}")
        window = Window(self.snapshot_date - timedelta(days=lookback_days - 1), self.snapshot_date)
        b_end = window.start - timedelta(days=1)
        b_start = max(self.dataset_start, b_end - timedelta(days=self.baseline_days - 1))
        baseline = Window(b_start, b_end) if b_end >= self.dataset_start else None
        return tool, window, baseline

    # -- package ---------------------------------------------------------------
    def data_package(self, tool_id: str, lookback_days: int) -> dict[str, Any]:
        tool, window, baseline = self.validate(tool_id, lookback_days)
        full = Window(baseline.start if baseline else window.start, window.end)
        state_all = self.q.frame("state_log", **full.as_params())
        runs_all = self.q.frame("runs", **full.as_params())
        in_win = lambda df: df[(df["day"] >= window.start.isoformat()) & (df["day"] <= window.end.isoformat())]  # noqa: E731
        in_base = (lambda df: df[(df["day"] >= baseline.start.isoformat()) & (df["day"] <= baseline.end.isoformat())]) \
            if baseline else (lambda df: df.iloc[0:0])

        s_tool, r_tool = state_all[state_all.tool_id == tool], runs_all[runs_all.tool_id == tool]
        s_w, r_w = in_win(s_tool), in_win(r_tool)
        s_b, r_b = in_base(s_tool), in_base(r_tool)

        kpi_window = compute_kpis(s_w, r_w, window.days)
        kpi_base = compute_kpis(s_b, r_b, baseline.days) if baseline else None
        historical = self._historical(kpi_window, kpi_base, window, baseline)

        chambers = []
        for ch in self.chambers[tool]:
            kw = compute_kpis(s_w[s_w.chamber_id == ch], r_w[r_w.chamber_id == ch], window.days)
            kb = compute_kpis(s_b[s_b.chamber_id == ch], r_b[r_b.chamber_id == ch], baseline.days) if baseline else None
            chambers.append({"chamber_id": ch, "window": kw, "baseline": kb})

        comparable = []
        for other in self.tools:
            k = compute_kpis(in_win(state_all[state_all.tool_id == other]), in_win(runs_all[runs_all.tool_id == other]),
                             window.days)
            kb = compute_kpis(in_base(state_all[state_all.tool_id == other]), in_base(runs_all[runs_all.tool_id == other]),
                              baseline.days) if baseline else None
            comparable.append({"tool_id": other, "is_requested_tool": other == tool, "window": k, "baseline": kb,
                               "output_per_day_change": _pct_change(k["output_per_day"], kb["output_per_day"] if kb else None)})

        daily = self._daily(s_tool[s_tool.day >= full.start.isoformat()], r_tool)
        sensor_daily, sensor_quality = self._sensor(tool, full, window)
        quality = self._quality(tool, window, s_w, r_w, sensor_quality, baseline, lookback_days)

        return {
            "request": {"tool_id": tool, "lookback_days": lookback_days},
            "data_source": {
                "classification": "SYNTHETIC",
                "description": self.metadata.get("data_classification"),
                "dataset_version": f"generator {self.metadata.get('generator_version')} / seed {self.metadata.get('seed')}",
                "snapshot_date": self.snapshot_date.isoformat(),
                "time_convention": self.metadata.get("time_convention"),
            },
            "window": window.as_dict(),
            "baseline_window": baseline.as_dict() if baseline else None,
            "units": UNITS,
            "descriptive": {
                "kpi_window": kpi_window,
                "kpi_baseline": kpi_base,
                "historical_comparison": historical,
                "chamber_comparison": chambers,
                "comparable_tools": comparable,
            },
            "diagnostic": {
                "state_distribution": self._state_distribution(s_w, s_b),
                "standby_reasons": self._standby_reasons(s_w, s_b),
                "recipe_distribution": self._recipe_distribution(r_w, r_b),
                "chamber_recipe_process_time": self._chamber_recipe(r_w, r_b),
                "sensor_daily": sensor_daily,
                "events": self._events(tool, window),
                "notes": [
                    "Diagnostic data supports further investigation; it does not establish a root cause.",
                    "Pressure deviation = actual - setpoint per wafer; invalid (<0) readings and NULLs are excluded.",
                ],
            },
            "daily_trend": daily,
            "data_quality": quality,
        }

    # -- helpers ---------------------------------------------------------------
    def _historical(self, kw, kb, window, baseline):
        if kb is None:
            return {"available": False, "reason": "no baseline days before the requested window"}
        rows = []
        for key in ("output_per_day", "throughput_wph", "productive_share", "avg_process_min"):
            rows.append({"kpi": key, "window": kw[key], "baseline": kb[key], "pct_change": _pct_change(kw[key], kb[key])})
        per_day = lambda k, kp, d: _r(kp[k] / d, 3) if kp[k] is not None else None  # noqa: E731
        for key in ("productive_h", "standby_h", "no_material_h", "unscheduled_down_h", "scheduled_down_h"):
            w, b = per_day(key, kw, window.days), per_day(key, kb, baseline.days)
            rows.append({"kpi": f"{key}_per_day", "window": w, "baseline": b, "pct_change": _pct_change(w, b)})
        return {"available": True, "rows": rows}

    def _daily(self, state: pd.DataFrame, runs: pd.DataFrame) -> list[dict]:
        out = []
        days = sorted(set(state["day"]))
        for d in days:
            sd, rd = state[state.day == d], runs[runs.day == d]
            row = {"day": d}
            row.update(compute_kpis(sd, rd, 1))
            for ch in sorted(set(state.chamber_id)):
                row[f"output_{ch}"] = int(rd.loc[rd.chamber_id == ch, "wafers_out"].sum())
                pt = rd.loc[rd.chamber_id == ch, "process_time_min"]
                row[f"avg_process_min_{ch}"] = _r(pt.mean(), 4) if len(pt) else None
            out.append(row)
        return out

    def _state_distribution(self, s_w, s_b):
        def dist(df):
            tot = df["duration_min"].sum()
            return {s: _r(df.loc[df.state == s, "duration_min"].sum() / tot, 4) if tot else None for s in STATES}
        return {"window": dist(s_w), "baseline": dist(s_b) if len(s_b) else None}

    def _standby_reasons(self, s_w, s_b):
        def dist(df):
            sb = df[df.state == "STANDBY"]
            return {k: _r(v / 60.0) for k, v in sb.groupby("reason_code")["duration_min"].sum().items()}
        return {"window_h": dist(s_w), "baseline_h": dist(s_b) if len(s_b) else None}

    def _recipe_distribution(self, r_w, r_b):
        recipes = self.q.frame("recipes")
        rows = []
        for _, rec in recipes.iterrows():
            rid = rec["recipe_id"]
            nw, nb = int((r_w.recipe_id == rid).sum()), int((r_b.recipe_id == rid).sum())
            rows.append({
                "recipe_id": rid, "recipe_name": rec["recipe_name"], "nominal_process_min": rec["nominal_process_min"],
                "wafers_window": nw, "share_window": _r(nw / len(r_w), 4) if len(r_w) else None,
                "wafers_baseline": nb, "share_baseline": _r(nb / len(r_b), 4) if len(r_b) else None,
            })
        return rows

    def _chamber_recipe(self, r_w, r_b):
        rows = []
        for (ch, rid), g in r_w.groupby(["chamber_id", "recipe_id"]):
            gb = r_b[(r_b.chamber_id == ch) & (r_b.recipe_id == rid)]
            mw = g["process_time_min"].mean()
            mb = gb["process_time_min"].mean() if len(gb) else None
            rows.append({"chamber_id": ch, "recipe_id": rid, "wafers_window": int(len(g)),
                         "mean_process_min_window": _r(mw, 4), "mean_process_min_baseline": _r(mb, 4),
                         "pct_change": _pct_change(_r(mw, 6), _r(mb, 6))})
        return rows

    def _sensor(self, tool, full: Window, window: Window):
        s = self.q.frame("sensor", tool_id=tool, **full.as_params())
        s["invalid"] = s["pressure_actual_mtorr"] < 0
        s["is_null"] = s["pressure_actual_mtorr"].isna()
        valid = s[~s["invalid"] & ~s["is_null"]].copy()
        valid["dev"] = valid["pressure_actual_mtorr"] - valid["pressure_setpoint_mtorr"]
        rows = []
        for (ch, d), g in valid.groupby(["chamber_id", "day"]):
            allg = s[(s.chamber_id == ch) & (s.day == d)]
            rows.append({"chamber_id": ch, "day": d, "n_valid": int(len(g)),
                         "pressure_dev_mean": _r(g["dev"].mean(), 4), "pressure_dev_std": _r(g["dev"].std(), 4),
                         "valve_position_mean": _r(g["throttle_valve_position_pct"].mean(), 3),
                         "n_null": int(allg["is_null"].sum()), "n_invalid": int(allg["invalid"].sum())})
        sw = s[(s.day >= window.start.isoformat())]
        quality = {"sensor_rows": int(len(sw)), "null_pressure": int(sw["is_null"].sum()),
                   "invalid_pressure": int(sw["invalid"].sum())}
        return rows, quality

    def _events(self, tool, window):
        ev = self.q.frame("events", tool_id=tool, **window.as_params())
        return ev.drop(columns=["tool_id"]).to_dict(orient="records")

    def _quality(self, tool, window, s_w, r_w, sensor_quality, baseline, lookback_days):
        missing = self.q.frame("runs_without_sensor", tool_id=tool, **window.as_params())
        unknown = s_w[s_w.state == "UNKNOWN"][["chamber_id", "start_ts", "end_ts", "reason_code", "duration_min"]]
        issues = []
        for _, u in unknown.iterrows():
            issues.append({"type": "STATE_DATA_GAP", "chamber_id": u.chamber_id,
                           "detail": f"No state or production data {u.start_ts} to {u.end_ts} ({u.duration_min:.0f} min)"})
        for _, m in missing.iterrows():
            issues.append({"type": "SENSOR_ROWS_MISSING", "chamber_id": m.chamber_id,
                           "detail": f"{int(m.runs_without_sensor)} runs on {m.day} have no sensor summary"})
        if sensor_quality["null_pressure"]:
            issues.append({"type": "NULL_VALUES", "chamber_id": None,
                           "detail": f"{sensor_quality['null_pressure']} NULL pressure readings excluded"})
        if sensor_quality["invalid_pressure"]:
            issues.append({"type": "INVALID_VALUES", "chamber_id": None,
                           "detail": f"{sensor_quality['invalid_pressure']} physically invalid (<0 mTorr) pressure readings excluded"})
        limitations = [
            "All data is synthetic and generated for demonstration; it does not describe real equipment.",
            "Time KPIs are chamber-hours; they are not wall-clock tool-hours.",
            "Comparable-tool comparison does not control for recipe mix; compare within recipe before drawing conclusions.",
            "Wafers never cross midnight in this dataset (simulation simplification).",
        ]
        if baseline is None:
            limitations.append("No historical baseline is available before the requested window.")
        elif baseline.days < self.baseline_days:
            limitations.append(f"Baseline truncated to {baseline.days} days by the start of the dataset.")
        if not unknown.empty:
            limitations.append("Output and time totals exclude periods with no data (UNKNOWN); affected days understate output.")
        n_sensor_expected = int(len(r_w))
        completeness = {
            "state_known_fraction": _r(1 - s_w.loc[s_w.state == "UNKNOWN", "duration_min"].sum() / s_w["duration_min"].sum(), 4)
            if len(s_w) else None,
            "sensor_row_fraction": _r(sensor_quality["sensor_rows"] / n_sensor_expected, 4) if n_sensor_expected else None,
        }
        status = "PARTIAL_DATA" if issues else "COMPLETE"
        return {"status": status, "issues": issues, "completeness": completeness,
                "available_tables": ["equipment_state_log", "production_runs", "sensor_summary", "equipment_events", "recipe"],
                "limitations": limitations, "units": UNITS, "snapshot_date": self.snapshot_date.isoformat(),
                "data_source": "Synthetic SQLite dataset (data/equipment.sqlite)"}

    # -- analysis-ready export ---------------------------------------------------
    def analysis_frame(self, tool_id: str, lookback_days: int) -> pd.DataFrame:
        """Chamber-day table used for CSV export and the case study."""
        tool, window, baseline = self.validate(tool_id, lookback_days)
        full = Window(baseline.start if baseline else window.start, window.end)
        state = self.q.frame("state_log", **full.as_params())
        runs = self.q.frame("runs", **full.as_params())
        sensor_rows, _ = self._sensor(tool, full, window)
        sensor = pd.DataFrame(sensor_rows)
        rows = []
        for ch in self.chambers[tool]:
            for d in sorted(set(state.loc[state.chamber_id == ch, "day"])):
                sd = state[(state.chamber_id == ch) & (state.day == d)]
                rd = runs[(runs.chamber_id == ch) & (runs.day == d)]
                k = compute_kpis(sd, rd, 1)
                mix = rd["recipe_id"].value_counts(normalize=True)
                row = {"tool_id": tool, "chamber_id": ch, "day": d,
                       "period": "window" if d >= window.start.isoformat() else "baseline", **k}
                for rid in ("R-S", "R-M", "R-L"):
                    row[f"share_{rid}"] = _r(float(mix.get(rid, 0.0)), 4)
                    pt = rd.loc[rd.recipe_id == rid, "process_time_min"]
                    row[f"mean_process_min_{rid}"] = _r(pt.mean(), 4) if len(pt) else None
                if not sensor.empty:
                    srow = sensor[(sensor.chamber_id == ch) & (sensor.day == d)]
                    row["pressure_dev_mean"] = srow["pressure_dev_mean"].iloc[0] if len(srow) else None
                    row["pressure_dev_std"] = srow["pressure_dev_std"].iloc[0] if len(srow) else None
                    row["valve_position_mean"] = srow["valve_position_mean"].iloc[0] if len(srow) else None
                    row["sensor_n_valid"] = int(srow["n_valid"].iloc[0]) if len(srow) else 0
                rows.append(row)
        df = pd.DataFrame(rows)
        df.insert(0, "data_classification", "SYNTHETIC")
        return df


DATA_DICTIONARY = [
    ("data_classification", "text", "-", "Always SYNTHETIC: generated demonstration data"),
    ("tool_id", "text", "-", "Tool identifier (A, B, C)"),
    ("chamber_id", "text", "-", "Chamber identifier, <tool>-CH<n>"),
    ("day", "date", "-", "Calendar day (local fab time)"),
    ("period", "text", "-", "'window' = requested lookback window, 'baseline' = preceding comparison days"),
    ("output_wafers", "integer", "wafers", "Wafers completed in the chamber-day"),
    ("productive_h", "real", "chamber-hours", "Time in PRODUCTIVE state"),
    ("standby_h", "real", "chamber-hours", "Time in STANDBY state (all reasons)"),
    ("no_material_h", "real", "chamber-hours", "STANDBY time with reason NO_MATERIAL"),
    ("scheduled_down_h", "real", "chamber-hours", "Time in SCHEDULED_DOWN state (e.g. preventive maintenance)"),
    ("unscheduled_down_h", "real", "chamber-hours", "Time in UNSCHEDULED_DOWN state (alarms / faults)"),
    ("unknown_h", "real", "chamber-hours", "Time with no state data (collection gap)"),
    ("observed_h", "real", "chamber-hours", "Sum of all state time (24 per chamber-day)"),
    ("productive_share", "real", "fraction", "productive_h / (observed_h - unknown_h)"),
    ("throughput_wph", "real", "wafers / productive chamber-hour", "output_wafers / productive_h"),
    ("output_per_day", "real", "wafers / day", "output_wafers / number of days"),
    ("avg_process_min", "real", "minutes / wafer", "Mean wafer process time"),
    ("share_R-S|R-M|R-L", "real", "fraction", "Share of wafers run with each synthetic recipe"),
    ("mean_process_min_R-*", "real", "minutes / wafer", "Mean wafer process time for that recipe"),
    ("pressure_dev_mean", "real", "mTorr", "Mean of (actual - setpoint) chamber pressure over valid readings"),
    ("pressure_dev_std", "real", "mTorr", "Standard deviation of (actual - setpoint)"),
    ("valve_position_mean", "real", "% open", "Mean throttle valve position"),
    ("sensor_n_valid", "integer", "readings", "Valid sensor readings (NULL and <0 excluded)"),
]
