"""Configuration loading.

All limits and paths come from ``config/settings.toml``. Individual keys can be
overridden with environment variables named ``EIW_<SECTION>__<KEY>`` (for example
``EIW_BUDGET__GLOBAL_DAILY_USD=0.25``). Paths are resolved relative to the
repository root.
"""
from __future__ import annotations

import os
import tomllib
from copy import deepcopy
from functools import lru_cache
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[3]
DEFAULT_CONFIG = REPO_ROOT / "config" / "settings.toml"


def _coerce(value: str, current: Any) -> Any:
    if isinstance(current, bool):
        return value.lower() in {"1", "true", "yes", "on"}
    if isinstance(current, int):
        return int(value)
    if isinstance(current, float):
        return float(value)
    return value


def load_settings(path: Path | None = None, env: dict[str, str] | None = None) -> dict[str, Any]:
    env = os.environ if env is None else env
    with open(path or DEFAULT_CONFIG, "rb") as fh:
        settings = tomllib.load(fh)
    settings = deepcopy(settings)
    for key, value in env.items():
        if not key.startswith("EIW_") or "__" not in key:
            continue
        section, _, name = key[4:].lower().partition("__")
        if section in settings and name in settings[section]:
            settings[section][name] = _coerce(value, settings[section][name])
    return settings


@lru_cache(maxsize=1)
def get_settings() -> dict[str, Any]:
    return load_settings()


def resolve_path(relative: str) -> Path:
    p = Path(relative)
    return p if p.is_absolute() else REPO_ROOT / p
