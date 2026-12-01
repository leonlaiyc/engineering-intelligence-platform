"""Fixed, parameterised SQL templates for the Equipment Data Service.

No SQL is ever composed from user or model text. Callers choose a template by
name and pass validated parameters, which are bound by the SQLite driver.
"""
from __future__ import annotations

import sqlite3
from contextlib import closing
from pathlib import Path

import pandas as pd

TEMPLATES: dict[str, str] = {
    "dataset_metadata": "SELECT key, value FROM dataset_metadata",
    "tools": "SELECT tool_id, tool_name, equipment_class, chamber_count FROM equipment ORDER BY tool_id",
    "chambers": "SELECT chamber_id, tool_id, chamber_position FROM chamber ORDER BY chamber_id",
    "recipes": "SELECT recipe_id, recipe_name, nominal_process_min, pressure_setpoint_mtorr FROM recipe ORDER BY recipe_id",
    "state_log": """
        SELECT s.segment_id, s.chamber_id, c.tool_id, s.state, s.reason_code, s.start_ts, s.end_ts, s.day,
               s.duration_min, s.event_id
        FROM equipment_state_log s JOIN chamber c ON c.chamber_id = s.chamber_id
        WHERE s.day BETWEEN :start_day AND :end_day
        ORDER BY s.chamber_id, s.start_ts""",
    "runs": """
        SELECT r.run_id, r.chamber_id, c.tool_id, r.lot_id, r.recipe_id, r.start_ts, r.end_ts, r.day,
               r.process_time_min, r.wafers_out
        FROM production_runs r JOIN chamber c ON c.chamber_id = r.chamber_id
        WHERE r.day BETWEEN :start_day AND :end_day
        ORDER BY r.chamber_id, r.start_ts""",
    "sensor": """
        SELECT s.run_id, s.chamber_id, c.tool_id, r.day, r.recipe_id, s.pressure_setpoint_mtorr,
               s.pressure_actual_mtorr, s.throttle_valve_position_pct
        FROM sensor_summary s
        JOIN production_runs r ON r.run_id = s.run_id
        JOIN chamber c ON c.chamber_id = s.chamber_id
        WHERE r.day BETWEEN :start_day AND :end_day AND c.tool_id = :tool_id
        ORDER BY s.chamber_id, r.start_ts""",
    "runs_without_sensor": """
        SELECT r.chamber_id, r.day, COUNT(*) AS runs_without_sensor
        FROM production_runs r JOIN chamber c ON c.chamber_id = r.chamber_id
        LEFT JOIN sensor_summary s ON s.run_id = r.run_id
        WHERE r.day BETWEEN :start_day AND :end_day AND c.tool_id = :tool_id AND s.run_id IS NULL
        GROUP BY r.chamber_id, r.day ORDER BY r.chamber_id, r.day""",
    "events": """
        SELECT e.event_id, e.chamber_id, c.tool_id, e.event_type, e.category, e.reason_code, e.start_ts, e.end_ts,
               e.description
        FROM equipment_events e JOIN chamber c ON c.chamber_id = e.chamber_id
        WHERE substr(e.start_ts, 1, 10) <= :end_day AND substr(e.end_ts, 1, 10) >= :start_day
          AND c.tool_id = :tool_id
        ORDER BY e.start_ts""",
}


class QueryRunner:
    """Executes named templates against the read-only dataset."""

    def __init__(self, db_path: Path | str):
        self.db_path = Path(db_path)
        if not self.db_path.exists():
            raise FileNotFoundError(f"dataset not found: {self.db_path} (run scripts/build_dataset.py)")

    def _connect(self) -> sqlite3.Connection:
        # Read-only URI connection: the data service can never modify the dataset.
        return sqlite3.connect(f"file:{self.db_path.as_posix()}?mode=ro", uri=True)

    def frame(self, template: str, **params) -> pd.DataFrame:
        sql = TEMPLATES[template]  # KeyError for unknown templates is intentional
        with closing(self._connect()) as con:
            return pd.read_sql_query(sql, con, params=params)
