"""The started service asks NG for its definitions revision, so page titles and withheld columns are read."""

from __future__ import annotations

import importlib.util
from pathlib import Path

import uvicorn

from pyxbotagent.catalog import metadata
from pyxbotagent.catalog.metadata import NgMetadataCache


def _run_service_module():
    path = Path(__file__).resolve().parents[2] / "run_service.py"
    spec = importlib.util.spec_from_file_location("pyxbotagent_run_service_start_for_tests", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _start(monkeypatch, cache: NgMetadataCache) -> list[bool]:
    run_service = _run_service_module()
    seen: list[bool] = []
    monkeypatch.setenv("PYXBOT_AGENT_HOST", "127.0.0.1")
    monkeypatch.setenv("PYXBOT_AGENT_PORT", "18610")
    monkeypatch.setenv("PYXBOT_AGENT_SERVICE_TOKEN", "test-token")
    monkeypatch.setattr(metadata, "DEFAULT_CACHE", cache)
    monkeypatch.setattr("pyxbotagent.core.logs.configure_logging", lambda: None)
    monkeypatch.setattr(run_service, "_stop_with_parent", lambda: None)
    monkeypatch.setattr(run_service, "_port_in_use", lambda host, port: False)
    monkeypatch.setattr(uvicorn, "run", lambda app, **kwargs: seen.append(metadata.DEFAULT_CACHE.checks_revisions))
    assert run_service.main() == 0
    return seen


def test_the_started_service_checks_ngs_revision_before_it_serves(monkeypatch):
    assert _start(monkeypatch, NgMetadataCache()) == [True]


def test_counterexample_an_app_built_for_a_test_keeps_the_checks_off(monkeypatch):
    from pyxbotagent.core.config import load_config
    from pyxbotagent.core.runtime import build_runtime
    from pyxbotagent.service import create_app

    monkeypatch.setattr(metadata, "DEFAULT_CACHE", NgMetadataCache())
    config = load_config({"PYXBOT_AGENT_HOST": "127.0.0.1", "PYXBOT_AGENT_PORT": "18610"})
    runtime = build_runtime(config)
    try:
        create_app(runtime=runtime)
    finally:
        runtime.close()
    assert not metadata.DEFAULT_CACHE.checks_revisions
