"""Persistent quota and budget ledger.

Rate limits and the LLM budget are enforced in a shared SQLite database using
``BEGIN IMMEDIATE`` transactions, so check-and-reserve is atomic across threads
and processes that share the file. (A multi-instance public deployment would
point the same logic at a managed database with equivalent row locking; see
docs/COST_MODEL.md.)

Budget protocol for every paid call:
    1. reserve(max_estimated_cost)  -> fails with QuotaExceeded if it would cross a cap
    2. execute the provider call
    3. settle(actual usage)         -> replaces the reservation with the measured cost
       release()                    -> only when the call provably never reached the provider
       mark_unknown()               -> usage unknown (timeout, dropped connection): the full
                                       reservation stays charged
"""
from __future__ import annotations

import hashlib
import sqlite3
import threading
import time
import uuid
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path


class RateLimited(Exception):
    pass


class QuotaExceeded(Exception):
    pass


@dataclass(frozen=True)
class Limits:
    requests_per_session_per_day: int
    requests_per_ip_per_day: int
    global_daily_usd: float
    global_monthly_usd: float
    per_session_daily_tokens: int


SCHEMA = """
CREATE TABLE IF NOT EXISTS request_counts (
    scope TEXT NOT NULL, key TEXT NOT NULL, day TEXT NOT NULL, count INTEGER NOT NULL,
    PRIMARY KEY (scope, key, day));
CREATE TABLE IF NOT EXISTS reservations (
    id TEXT PRIMARY KEY, created_at REAL NOT NULL, day TEXT NOT NULL, month TEXT NOT NULL,
    session_id TEXT NOT NULL, purpose TEXT NOT NULL, status TEXT NOT NULL,
    reserved_usd REAL NOT NULL, reserved_tokens INTEGER NOT NULL,
    actual_usd REAL, input_tokens INTEGER, output_tokens INTEGER);
CREATE INDEX IF NOT EXISTS ix_res_day ON reservations(day);
CREATE INDEX IF NOT EXISTS ix_res_month ON reservations(month);
"""

# Charged amount per reservation status
CHARGE_SQL = """CASE status WHEN 'settled' THEN actual_usd WHEN 'released' THEN 0 ELSE reserved_usd END"""
TOKENS_SQL = """CASE status WHEN 'settled' THEN COALESCE(input_tokens,0)+COALESCE(output_tokens,0)
                WHEN 'released' THEN 0 ELSE reserved_tokens END"""


def hash_ip(ip: str, salt: str = "eiw") -> str:
    """IPs are stored only as salted hashes."""
    return hashlib.sha256(f"{salt}:{ip}".encode()).hexdigest()[:24]


class Ledger:
    def __init__(self, path: Path | str, limits: Limits, clock=time.time):
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.limits = limits
        self.clock = clock
        self._local = threading.local()
        self._con().executescript(SCHEMA)   # executescript manages its own transaction

    def _con(self) -> sqlite3.Connection:
        con = getattr(self._local, "con", None)
        if con is None:
            con = sqlite3.connect(self.path, timeout=30, isolation_level=None, check_same_thread=False)
            con.execute("PRAGMA journal_mode=WAL")
            con.execute("PRAGMA busy_timeout=30000")
            self._local.con = con
        return con

    @contextmanager
    def _tx(self):
        con = self._con()
        con.execute("BEGIN IMMEDIATE")
        try:
            yield con
            con.execute("COMMIT")
        except BaseException:
            con.execute("ROLLBACK")
            raise

    def _day_month(self) -> tuple[str, str]:
        now = datetime.fromtimestamp(self.clock(), tz=timezone.utc)
        return now.strftime("%Y-%m-%d"), now.strftime("%Y-%m")

    # -- rate limits -------------------------------------------------------------
    def count_request(self, session_id: str, ip_hash: str) -> dict:
        day, _ = self._day_month()
        with self._tx() as con:
            used = {}
            for scope, key, cap in (("session", session_id, self.limits.requests_per_session_per_day),
                                    ("ip", ip_hash, self.limits.requests_per_ip_per_day)):
                row = con.execute("SELECT count FROM request_counts WHERE scope=? AND key=? AND day=?",
                                  (scope, key, day)).fetchone()
                n = row[0] if row else 0
                if n >= cap:
                    raise RateLimited(scope)
                used[scope] = n
            for scope, key in (("session", session_id), ("ip", ip_hash)):
                con.execute("""INSERT INTO request_counts(scope,key,day,count) VALUES (?,?,?,1)
                               ON CONFLICT(scope,key,day) DO UPDATE SET count=count+1""", (scope, key, day))
        return {"session_remaining": self.limits.requests_per_session_per_day - used["session"] - 1}

    # -- budget -------------------------------------------------------------------
    def reserve(self, session_id: str, max_usd: float, max_tokens: int, purpose: str) -> str:
        day, month = self._day_month()
        rid = uuid.uuid4().hex
        with self._tx() as con:
            spent_day = con.execute(f"SELECT COALESCE(SUM({CHARGE_SQL}),0) FROM reservations WHERE day=?", (day,)).fetchone()[0]
            spent_month = con.execute(f"SELECT COALESCE(SUM({CHARGE_SQL}),0) FROM reservations WHERE month=?", (month,)).fetchone()[0]
            sess_tokens = con.execute(f"SELECT COALESCE(SUM({TOKENS_SQL}),0) FROM reservations WHERE day=? AND session_id=?",
                                      (day, session_id)).fetchone()[0]
            if spent_day + max_usd > self.limits.global_daily_usd + 1e-12:
                raise QuotaExceeded("global_daily")
            if spent_month + max_usd > self.limits.global_monthly_usd + 1e-12:
                raise QuotaExceeded("global_monthly")
            if sess_tokens + max_tokens > self.limits.per_session_daily_tokens:
                raise QuotaExceeded("session_tokens")
            con.execute("""INSERT INTO reservations(id,created_at,day,month,session_id,purpose,status,reserved_usd,reserved_tokens)
                           VALUES (?,?,?,?,?,?, 'reserved', ?, ?)""",
                        (rid, self.clock(), day, month, session_id, purpose, max_usd, max_tokens))
        return rid

    def settle(self, rid: str, input_tokens: int, output_tokens: int, actual_usd: float) -> None:
        with self._tx() as con:
            con.execute("""UPDATE reservations SET status='settled', input_tokens=?, output_tokens=?, actual_usd=?
                           WHERE id=? AND status='reserved'""", (input_tokens, output_tokens, actual_usd, rid))

    def release(self, rid: str) -> None:
        """Only for calls that provably never reached a paid provider."""
        with self._tx() as con:
            con.execute("UPDATE reservations SET status='released' WHERE id=? AND status='reserved'", (rid,))

    def mark_unknown(self, rid: str) -> None:
        """Usage unknown: keep the full reservation charged (conservative settlement)."""
        with self._tx() as con:
            con.execute("UPDATE reservations SET status='unknown' WHERE id=? AND status='reserved'", (rid,))

    def status(self, session_id: str | None = None) -> dict:
        day, month = self._day_month()
        con = self._con()
        spent_day = con.execute(f"SELECT COALESCE(SUM({CHARGE_SQL}),0) FROM reservations WHERE day=?", (day,)).fetchone()[0]
        spent_month = con.execute(f"SELECT COALESCE(SUM({CHARGE_SQL}),0) FROM reservations WHERE month=?", (month,)).fetchone()[0]
        out = {
            "global_daily_remaining_usd": round(max(0.0, self.limits.global_daily_usd - spent_day), 6),
            "global_monthly_remaining_usd": round(max(0.0, self.limits.global_monthly_usd - spent_month), 6),
            "global_daily_spent_usd": round(spent_day, 6),
        }
        if session_id:
            row = con.execute("SELECT count FROM request_counts WHERE scope='session' AND key=? AND day=?",
                              (session_id, day)).fetchone()
            out["session_requests_remaining"] = self.limits.requests_per_session_per_day - (row[0] if row else 0)
            out["session_tokens_used"] = con.execute(
                f"SELECT COALESCE(SUM({TOKENS_SQL}),0) FROM reservations WHERE day=? AND session_id=?",
                (day, session_id)).fetchone()[0]
        return out
