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


@pytest.fixture()
def settings_factory(tmp_path, db_path):
    """Settings with every runtime file redirected into a per-test temp directory."""
    import copy

    from workbench.core.config import get_settings

    def make(**overrides):
        s = copy.deepcopy(get_settings())
        s["data"]["database_path"] = str(db_path)
        s["budget"]["ledger_path"] = str(tmp_path / "ledger.sqlite")
        s["logging"]["log_path"] = str(tmp_path / "requests.jsonl")
        s["logging"]["feedback_path"] = str(tmp_path / "feedback.jsonl")
        for dotted, value in overrides.items():
            sec, key = dotted.split("__")
            s[sec][key] = value
        return s
    return make


@pytest.fixture(scope="session")
def shared_embedder():
    """The real local multilingual embedder (loaded once)."""
    from workbench.core.config import get_settings, resolve_path
    from workbench.knowledge.index import build_embedder
    k = get_settings()["knowledge"]
    return build_embedder(k["embedding_backend"], k["embedding_model"], str(resolve_path(k["model_cache_dir"])))


@pytest.fixture()
def workbench(settings_factory, shared_embedder):
    from workbench.app import Workbench
    from workbench.core.auth import TokenSigner
    return Workbench(settings=settings_factory(), embedder=shared_embedder, signer=TokenSigner("test-secret", 3600))
