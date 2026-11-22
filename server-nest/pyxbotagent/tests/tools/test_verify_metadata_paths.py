"""Exercises the API/chat/MCP comparison over FakeNg only; a live NG needs --live, run by hand."""

from __future__ import annotations

import dataclasses
import sys
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

_TOOLS = Path(__file__).resolve().parents[2] / "tools"
if str(_TOOLS) not in sys.path:
    sys.path.insert(0, str(_TOOLS))

import verify_metadata_paths as vmp  # noqa: E402

from pyxbotagent.catalog import NgMetadataCache  # noqa: E402
from pyxbotagent.core.runtime import Runtime  # noqa: E402
from pyxbotagent.core.config import Config  # noqa: E402
from pyxbotagent.service import create_app, placeholder_run_turn  # noqa: E402
from pyxbotagent.testing import StaticCatalog  # noqa: E402
from pyxbotagent.tools import identity  # noqa: E402
from pyxbotagent.tools.registry import REGISTRY, load_tool_modules  # noqa: E402

CLASS_ = "virtualization"
PLATFORM = "vmware"
KIND = "esxi"
GRAIN = vmp.GrainSpec(class_=CLASS_, platform=PLATFORM, kind=KIND)

METRICS_ROWS = [
    {"metric": "cpu_utilization_percent", "label": "CPU utilization", "shortcut": "CPU", "unit": "percent",
     "family": "cpu_utilization", "grain_default": True, "precision": 2},
    {"metric": "mem_used_bytes", "label": "Memory used", "shortcut": "MEM", "unit": "bytes",
     "family": "memory", "grain_default": False, "precision": 0},
]
SERVICE_TOKEN = "test-token-for-m4"
NG_KEY = "0123456789abcdef0123456789abcdef"


def record_architecture(fake_ng: Any, metrics_rows: list[dict[str, Any]]) -> None:
    fake_ng.add("GET", "architecture/classes", response=[{"class": CLASS_, "label": "Virtualization", "active": True}])
    fake_ng.add("GET", f"architecture/class/{CLASS_}/hw_types", response=[{"hw_type": PLATFORM, "label": "VMware"}])
    fake_ng.add("GET", f"architecture/class/{CLASS_}/hw_type/{PLATFORM}/subsystems",
               response=[{"subsystem": KIND, "label": "ESXi hosts"}])
    fake_ng.add("GET", f"architecture/class/{CLASS_}/hw_type/{PLATFORM}/subsystem/{KIND}/metrics",
               response=metrics_rows)


def record_one_object(fake_ng: Any, *, item_id: str = "esxi-1") -> None:
    fake_ng.add("POST", "architecture/items",
               body={"subject": {"subsystem": KIND, "class": CLASS_, "hw_type": PLATFORM}, "page": 1, "limit": 1000},
               response={"count": 1, "page": 1, "limit": 1000,
                        "items": [{"item_id": item_id, "label": "esxi-1.lab.local", "hw_type": PLATFORM,
                                  "subsystem": KIND, "class": CLASS_}]})


def record_no_objects(fake_ng: Any) -> None:
    fake_ng.add("POST", "architecture/items",
               body={"subject": {"subsystem": KIND, "class": CLASS_, "hw_type": PLATFORM}, "page": 1, "limit": 1000},
               response={"count": 0, "page": 1, "limit": 1000, "items": []})


@pytest.fixture(autouse=True)
def metadata_cache(clock) -> NgMetadataCache:
    """Scoped to this test's own clock so it doesn't leak into other tests."""
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    yield cache
    identity.use_metadata_cache(None)


@pytest.fixture(autouse=True)
def tools_loaded() -> None:
    load_tool_modules()


def _row(key: str, *, family: str = "fam", unit: str = "unit", grain_default: bool = False,
        ref: str | None = None) -> vmp.MeasureRow:
    return vmp.MeasureRow(key=key, label=key, unit=unit, family=family, grain_default=grain_default, ref=ref)


def test_a_matching_grain_is_reported_as_a_match() -> None:
    api = vmp.PathResult(rows={"cpu": _row("cpu", grain_default=True)}, usual_keys={"cpu"})
    chat = vmp.PathResult(rows={"cpu": _row("cpu", grain_default=True, ref="m_1")}, usual_keys={"cpu"})
    mcp = vmp.PathResult(rows={"cpu": _row("cpu", grain_default=True, ref="m_1")}, usual_keys={"cpu"})
    report = vmp.compare_grain("virtualization/vmware/esxi", api, chat, mcp, read=None)
    assert report.verdict == "match", report.problems
    assert report.problems == []
    assert report.open_items == []


def test_a_family_that_disagrees_is_reported_as_a_difference() -> None:
    api = vmp.PathResult(rows={"cpu": _row("cpu", family="cpu_utilization")}, usual_keys=set())
    chat = vmp.PathResult(rows={"cpu": _row("cpu", family="cpu_utilization", ref="m_1")}, usual_keys=set())
    mcp = vmp.PathResult(rows={"cpu": _row("cpu", family="something_else", ref="m_1")}, usual_keys=set())
    report = vmp.compare_grain("tape/ibmts4500/drive", api, chat, mcp, read=None)
    assert report.verdict == "differ"
    assert any("family" in problem and "something_else" in problem for problem in report.problems)


def test_a_missing_key_is_reported_as_a_difference() -> None:
    api = vmp.PathResult(rows={"cpu": _row("cpu"), "mem": _row("mem")}, usual_keys=set())
    chat = vmp.PathResult(rows={"cpu": _row("cpu", ref="m_1"), "mem": _row("mem", ref="m_2")}, usual_keys=set())
    mcp = vmp.PathResult(rows={"cpu": _row("cpu", ref="m_1")}, usual_keys=set())  # mem never came back over MCP
    report = vmp.compare_grain("tape/ibmts4500/device", api, chat, mcp, read=None)
    assert report.verdict == "differ"
    assert any("missing" in problem and "mem" in problem for problem in report.problems)


def test_a_usual_measure_that_disagrees_with_grain_default_is_a_difference() -> None:
    api = vmp.PathResult(rows={"cpu": _row("cpu", grain_default=True), "mem": _row("mem", grain_default=False)},
                         usual_keys={"cpu"})
    chat = vmp.PathResult(rows={"cpu": _row("cpu", grain_default=True, ref="m_1"),
                               "mem": _row("mem", grain_default=False, ref="m_2")}, usual_keys={"cpu"})
    # MCP names the wrong key as usual: mem instead of cpu
    mcp = vmp.PathResult(rows={"cpu": _row("cpu", grain_default=True, ref="m_1"),
                              "mem": _row("mem", grain_default=False, ref="m_2")}, usual_keys={"mem"})
    report = vmp.compare_grain("virtualization/vmware/esxi", api, chat, mcp, read=None)
    assert report.verdict == "differ"
    assert any("usual measure" in problem for problem in report.problems)


def test_an_empty_grain_is_reported_as_empty_not_as_a_difference() -> None:
    api = vmp.PathResult()
    chat = vmp.PathResult()
    mcp = vmp.PathResult()
    report = vmp.compare_grain("storage/powerstore/volume", api, chat, mcp, read=None)
    assert report.verdict == "empty"
    assert report.problems == []


def test_a_road_that_could_not_be_asked_is_incomplete_not_a_silent_match() -> None:
    api = vmp.PathResult(rows={"cpu": _row("cpu")}, usual_keys=set())
    chat = vmp.PathResult(rows={"cpu": _row("cpu", ref="m_1")}, usual_keys=set())
    mcp = vmp.PathResult(incomplete="no live object of virtualization/vmware/esxi was found")
    report = vmp.compare_grain("virtualization/vmware/esxi", api, chat, mcp, read=None)
    assert report.verdict == "incomplete"
    assert report.problems == []
    assert any("MCP" in item for item in report.open_items)


def test_a_failed_read_is_a_difference_even_when_the_keys_agree() -> None:
    api = vmp.PathResult(rows={"cpu": _row("cpu")}, usual_keys=set())
    chat = vmp.PathResult(rows={"cpu": _row("cpu", ref="m_1")}, usual_keys=set())
    mcp = vmp.PathResult(rows={"cpu": _row("cpu", ref="m_1")}, usual_keys=set())
    read = vmp.ReadCheck(read_metrics_ok=False, read_metrics_note="timeout", read_series_ok=True)
    report = vmp.compare_grain("virtualization/vmware/esxi", api, chat, mcp, read=read)
    assert report.verdict == "differ"
    assert any("read_metrics" in problem for problem in report.problems)


def test_fetch_api_rows_reads_the_grains_metrics_endpoint_directly(fake_ng) -> None:
    record_architecture(fake_ng, METRICS_ROWS)
    rows = vmp.fetch_api_rows(fake_ng, GRAIN)
    assert set(rows) == {"cpu_utilization_percent", "mem_used_bytes"}
    assert rows["cpu_utilization_percent"].family == "cpu_utilization"
    assert rows["cpu_utilization_percent"].grain_default is True
    assert rows["mem_used_bytes"].grain_default is False
    # asked exactly the grain's own metrics path, nothing else
    assert fake_ng.requests == [("GET", f"architecture/class/{CLASS_}/hw_type/{PLATFORM}/subsystem/{KIND}/metrics",
                                None)]


def test_fetch_api_rows_on_a_grain_without_metrics_is_an_honest_empty(fake_ng) -> None:
    record_architecture(fake_ng, [])
    rows = vmp.fetch_api_rows(fake_ng, GRAIN)
    assert rows == {}


def test_collect_measures_via_the_registry_matches_the_raw_rows(fake_ng, tctx, store) -> None:
    record_architecture(fake_ng, METRICS_ROWS)
    record_one_object(fake_ng)
    api_rows = vmp.fetch_api_rows(fake_ng, GRAIN)
    caller = vmp.InProcessCaller(REGISTRY, tctx, store, fake_ng)
    usual = {key for key, row in api_rows.items() if row.grain_default}
    result = vmp.collect_measures(caller, GRAIN, api_rows.keys(), usual)
    assert result.incomplete is None
    assert set(result.rows) == set(api_rows)
    assert result.rows["cpu_utilization_percent"].family == "cpu_utilization"
    assert result.rows["cpu_utilization_percent"].unit == "percent"
    assert result.usual_keys == {"cpu_utilization_percent"}


def test_collect_measures_with_no_live_object_is_incomplete_not_empty(fake_ng, tctx, store) -> None:
    record_architecture(fake_ng, METRICS_ROWS)
    record_no_objects(fake_ng)
    caller = vmp.InProcessCaller(REGISTRY, tctx, store, fake_ng)
    result = vmp.collect_measures(caller, GRAIN, ["cpu_utilization_percent"], set())
    assert result.incomplete is not None
    assert result.rows == {}


def test_collect_measures_on_a_grain_with_no_metrics_is_an_honest_empty_not_a_refusal(fake_ng, tctx, store) -> None:
    record_architecture(fake_ng, [])
    record_one_object(fake_ng)
    caller = vmp.InProcessCaller(REGISTRY, tctx, store, fake_ng)
    result = vmp.collect_measures(caller, GRAIN, [], set())
    assert result.incomplete is None
    assert result.rows == {}
    assert result.usual_keys == set()


def test_verify_grain_without_an_mcp_caller_is_incomplete_never_a_silent_match(fake_ng, tctx, store) -> None:
    """Two roads out of three agreeing is reported as incomplete, never as a match."""
    record_architecture(fake_ng, METRICS_ROWS)
    record_one_object(fake_ng)
    report = vmp.verify_grain(GRAIN, ng=fake_ng, registry=REGISTRY, tctx=tctx, store=store, mcp_caller=None)
    assert report.verdict == "incomplete"
    assert report.problems == []
    assert any("MCP" in item for item in report.open_items)


def _mcp_service(clock, store, fake_ng) -> TestClient:
    runtime = Runtime(config=Config(service_token=SERVICE_TOKEN), clock=clock, store=store,
                      ng_factory=lambda ctx, creds: fake_ng, catalog=StaticCatalog())
    return TestClient(create_app(runtime=runtime, runner=placeholder_run_turn))


def _mcp_caller(client: TestClient, clock) -> vmp.McpHttpCaller:
    now = int(clock())
    caller_fields = {"installation_id": "lab-test", "user_id": 7, "group_ids": [3], "timezone": "Europe/Prague",
                    "api_key_digest": vmp._key_digest(NG_KEY),
                    "client": {"kind": "mcp-client", "name": "test", "version": None},
                    "issued_at": now, "expires_at": now + 300_000, "ui_base": None}
    caller = vmp.McpHttpCaller(http=client, token=SERVICE_TOKEN, caller=caller_fields, ng_api_key=NG_KEY)
    caller.begin()
    return caller


def test_mcp_caller_finds_an_object_and_reads_its_capabilities(clock, store, fake_ng) -> None:
    record_architecture(fake_ng, METRICS_ROWS)
    record_one_object(fake_ng)
    client = _mcp_service(clock, store, fake_ng)
    caller = _mcp_caller(client, clock)
    object_ref = caller.find_one_object(GRAIN)
    assert object_ref is not None
    answer, refusal = caller.capabilities(object_ref, query=None)
    assert refusal is None, refusal
    keys = {row["key"] for row in answer["refs_out"]["measure_refs"]}
    assert keys == {"cpu_utilization_percent", "mem_used_bytes"}


def test_collect_measures_over_mcp_matches_the_raw_rows(clock, store, fake_ng) -> None:
    record_architecture(fake_ng, METRICS_ROWS)
    record_one_object(fake_ng)
    api_rows = vmp.fetch_api_rows(fake_ng, GRAIN)
    client = _mcp_service(clock, store, fake_ng)
    caller = _mcp_caller(client, clock)
    usual = {key for key, row in api_rows.items() if row.grain_default}
    result = vmp.collect_measures(caller, GRAIN, api_rows.keys(), usual)
    assert result.incomplete is None
    assert set(result.rows) == set(api_rows)
    assert result.usual_keys == {"cpu_utilization_percent"}


def test_a_wrong_family_read_back_over_mcp_is_caught_by_compare_grain(clock, store, fake_ng) -> None:
    """A real MCP answer fed into compare_grain against a hand-tampered API row, to catch a real disagreement."""
    record_architecture(fake_ng, METRICS_ROWS)
    record_one_object(fake_ng)
    api_rows = vmp.fetch_api_rows(fake_ng, GRAIN)
    usual = {key for key, row in api_rows.items() if row.grain_default}
    client = _mcp_service(clock, store, fake_ng)
    mcp_result = vmp.collect_measures(_mcp_caller(client, clock), GRAIN, api_rows.keys(), usual)
    assert mcp_result.incomplete is None

    # disagree on purpose to check compare_grain actually catches it
    api = vmp.PathResult(rows=dict(api_rows), usual_keys=usual)
    key = "cpu_utilization_percent"
    api.rows[key] = dataclasses.replace(api.rows[key], family="a_family_ng_never_named")

    report = vmp.compare_grain(str(GRAIN), api, vmp.PathResult(rows=dict(api_rows), usual_keys=usual), mcp_result,
                              read=None)
    assert report.verdict == "differ"
    assert any("family" in problem and "a_family_ng_never_named" in problem for problem in report.problems)


def test_without_live_nothing_is_sent_and_the_run_stops(capsys) -> None:
    code = vmp.main(["--xbot-base-url", vmp.DEFAULT_XBOT_BASE_URL])
    assert code == 0
    assert "nothing was sent" in capsys.readouterr().err


def test_port_8610_is_refused_before_anything_else_runs(capsys) -> None:
    """Refused before NG or the service token are even read."""
    code = vmp.main(["--live", "--xbot-base-url", "http://127.0.0.1:8610"], environ={})
    assert code == 2
    assert "8610" in capsys.readouterr().err


def test_a_malformed_grains_file_is_refused_with_a_plain_sentence(tmp_path, capsys) -> None:
    bad = tmp_path / "grains.json"
    bad.write_text("{}", encoding="utf-8")
    code = vmp.main(["--grains", str(bad)])
    assert code == 2
    assert "grains" in capsys.readouterr().err
