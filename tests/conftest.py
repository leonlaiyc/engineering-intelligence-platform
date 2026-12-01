from __future__ import annotations

import os
from pathlib import Path

import pytest

from workbench.data.generator import GeneratorConfig, build, generate

ROOT = Path(__file__).resolve().parents[1]


@pytest.fixture(scope="session")
def dataset_tables():
    """In-memory tables for the published configuration (generated once per test session)."""
    return generate(GeneratorConfig())


@pytest.fixture(scope="session")
def db_path(tmp_path_factory) -> Path:
    """A freshly generated SQLite dataset, isolated from the working copy."""
    path = tmp_path_factory.mktemp("data") / "equipment.sqlite"
    build(path, None, GeneratorConfig())
    os.environ["EIW_DATA__DATABASE_PATH"] = str(path)
    return path
