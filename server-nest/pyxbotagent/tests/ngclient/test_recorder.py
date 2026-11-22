"""The replay double plays back exactly what the recorder wrote, minus the key; without --live nothing is sent."""

from __future__ import annotations

import importlib.util
import json
from pathlib import Path

import httpx
import pytest

from pyxbotagent.core.envelope import ToolAnswer
from pyxbotagent.core.errors import NgError
from pyxbotagent.ngclient import NgHttpClient
from pyxbotagent.ngclient.recorder import RecordingNg
from pyxbotagent.testing import FakeNg
from pyxbotagent.tools.registry import Registry

KEY = "live-key-never-in-a-file-0123456789"
RECORD_NG = Path(__file__).resolve().parents[2] / "tools" / "record_ng.py"


def lab_handler(request: httpx.Request) -> httpx.Response:
    path = request.url.path.removeprefix("/api/public/v1/")
    if path == "architecture/search":
        return httpx.Response(200, json={"statusCode": 200, "data": {"items": [{"item_id": "a", "label": "app01"}]}})
    if path == "exporter/configuration":
        return httpx.Response(403, json={"statusCode": 403, "message": "Item not visible"})
    if path == "architecture/classes":
        return httpx.Response(200, json={"statusCode": 200, "data": [{"class": "virtualization"}]})
    return httpx.Response(404, json={"statusCode": 404, "message": "no route"})


def live(handler=lab_handler) -> NgHttpClient:
    return NgHttpClient("https://lab.test", KEY, transport=httpx.MockTransport(handler))


def test_recordings_replay_the_same_answers_and_errors(tmp_path):
    recorder = RecordingNg(live(), clock=lambda: 1_700_000_000_000)
    answer = recorder.get("architecture/search", {"q": "app01", "limit": 10, "skip": None})
    with pytest.raises(NgError):
        recorder.post("exporter/configuration", {"uuids": ["a"], "typed": True, "properties": []})
    recorder.note_last("access check of a lost object")
    assert [call.path for call in recorder.take_calls()] == ["architecture/search", "exporter/configuration"]

    target = tmp_path / "set" / "lab.json"
    assert recorder.write(target, meta={"note": "unit test"}, secrets=[KEY]) == 2
    text = target.read_text(encoding="utf-8")
    assert KEY not in text
    assert json.loads(text)["meta"] == {"note": "unit test"}

    fake = FakeNg(directory=tmp_path / "set")
    assert fake.get("architecture/search", {"q": "app01", "limit": "10"}) == answer
    with pytest.raises(NgError) as failed:
        fake.post("exporter/configuration", {"uuids": ["a"], "typed": True, "properties": []})
    assert failed.value.status == 403 and failed.value.refusal(asked_ids=["a"]).code == "no_access"
    assert fake.unplayed() == []


def test_the_recorder_refuses_to_write_a_secret_or_over_a_file(tmp_path):
    recorder = RecordingNg(FakeNg().add("GET", "architecture/classes", response=[{"note": KEY}]))
    recorder.get("architecture/classes")
    with pytest.raises(ValueError):
        recorder.write(tmp_path / "x.json", secrets=[KEY])
    assert not (tmp_path / "x.json").exists()
    (tmp_path / "y.json").write_text("{}", encoding="utf-8")
    with pytest.raises(FileExistsError):
        recorder.write(tmp_path / "y.json")


def load_cli():
    spec = importlib.util.spec_from_file_location("record_ng_cli", RECORD_NG)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_without_live_nothing_is_sent(tmp_path):
    cli = load_cli()
    plan = tmp_path / "plan.json"
    plan.write_text(json.dumps({"requests": [{"method": "GET", "path": "architecture/classes"}]}), encoding="utf-8")
    sent = []
    transport = httpx.MockTransport(lambda request: sent.append(request) or httpx.Response(200, json=[]))
    code = cli.main(["requests", "--plan", str(plan), "--out", str(tmp_path / "out.json")],
                    environ={"PYXBOT_AGENT_NG_OVERRIDE_API_KEY": KEY, "PYXBOT_AGENT_NG_BASE_URL": "https://lab.test"},
                    transport=transport)
    assert code == 0 and sent == [] and not (tmp_path / "out.json").exists()


def test_a_live_plan_is_written_in_the_replay_format(tmp_path):
    cli = load_cli()
    plan = tmp_path / "plan.json"
    plan.write_text(json.dumps({"requests": [
        {"method": "GET", "path": "architecture/search", "params": {"q": "app01"}, "note": "one name"},
        {"method": "POST", "path": "exporter/configuration", "body": {"uuids": ["a"], "typed": True}},
    ]}), encoding="utf-8")
    out = tmp_path / "fixtures" / "lab.json"
    code = cli.main(["requests", "--plan", str(plan), "--out", str(out), "--live"],
                    environ={"PYXBOT_AGENT_NG_OVERRIDE_API_KEY": KEY, "PYXBOT_AGENT_NG_OVERRIDE_BASE_URL": "https://lab.test"},
                    transport=httpx.MockTransport(lab_handler))
    assert code == 0
    document = json.loads(out.read_text(encoding="utf-8"))
    assert KEY not in out.read_text(encoding="utf-8")
    assert document["meta"]["answered"] == 1 and document["meta"]["refused"] == 1
    assert document["recordings"][0]["note"] == "one name"
    assert FakeNg(directory=out.parent).get("architecture/search", {"q": "app01"})["items"][0]["label"] == "app01"


def test_a_live_run_without_a_key_stops(tmp_path):
    cli = load_cli()
    plan = tmp_path / "plan.json"
    plan.write_text(json.dumps({"requests": [{"method": "GET", "path": "architecture/classes"}]}), encoding="utf-8")
    code = cli.main(["requests", "--plan", str(plan), "--out", str(tmp_path / "o.json"), "--live"],
                    environ={"PYXBOT_AGENT_NG_BASE_URL": "https://lab.test"}, transport=httpx.MockTransport(lab_handler))
    assert code == 2 and not (tmp_path / "o.json").exists()


def test_a_tool_script_records_what_the_tools_asked(tmp_path, catalog):
    registry = Registry()

    @registry.tool("platforms")
    def platforms(tctx, store, ng, args):
        ng.get("architecture/classes")
        return ToolAnswer(tool="platforms", extras={"platforms": [], "families": []})

    cli = load_cli()
    script = tmp_path / "script.json"
    script.write_text(json.dumps({"sentence": "which platforms do you watch",
                                  "calls": [{"tool": "platforms", "args": {}}]}), encoding="utf-8")
    out = tmp_path / "tools.json"
    code = cli.main(["tools", "--script", str(script), "--out", str(out), "--live"],
                    environ={"PYXBOT_AGENT_NG_OVERRIDE_API_KEY": KEY, "PYXBOT_AGENT_NG_BASE_URL": "https://lab.test"},
                    transport=httpx.MockTransport(lab_handler), registry=registry, catalog=catalog)
    assert code == 0
    document = json.loads(out.read_text(encoding="utf-8"))
    assert [(one["method"], one["path"]) for one in document["recordings"]] == [("GET", "architecture/classes")]
    assert document["meta"]["calls"][0]["tool"] == "platforms" and isinstance(document["meta"]["now_ms"], int)
