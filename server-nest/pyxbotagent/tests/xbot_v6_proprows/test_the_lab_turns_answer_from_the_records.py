"""The .40 turns of 3-4 Oct replayed with a scripted model: the reads that ended in 'not recorded' now find the
records the objects store."""

from __future__ import annotations

import json
from typing import Any

import pytest

from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.runner import run_turn
from pyxbotagent.testing import ask_request, credentials, turn_world
from tests.xbot_v6_proprows.conftest import Lab

DB2 = {"scope": {"platform": "db2", "kind": "dbfolder"}}


def replies(request: dict[str, Any]) -> list[dict[str, Any]]:
    return [json.loads(one["content"]) for one in request["messages"] if one.get("role") == "tool"]


def last_result(request: dict[str, Any]) -> str:
    return next(one["refs_out"]["result_ref"] for one in reversed(replies(request))
                if isinstance(one.get("refs_out"), dict) and one["refs_out"].get("result_ref"))


@pytest.fixture
def chat(runtime):
    lab = Lab()
    runtime.ng_factory = lambda _ctx, _credentials: lab

    def run(sentence: str, steps: list[Any]):
        model = ScriptedAdapter(steps, language="en")
        message = run_turn(ask_request(sentence, credentials=credentials(model=turn_world.model_config())), runtime,
                           adapter_factory=lambda _choice: model, environ={})
        return message, model
    return run


def test_database_0759_a_kind_db2_does_not_record_is_read_from_the_records_db2size_keeps(chat):
    steps = [
        tool_calls(("list_objects", {"scope": {"kind": "tablespace", "platform": "db2"}})),
        tool_calls(("read_properties", {"subject": DB2, "rows": {"property": "tablespace"}})),
        tool_calls(("read_properties", {"subject": DB2, "rows": {"property": "db2size", "where": "Used % > 80"}})),
        lambda request: tool_calls(("compose_answer", {"language": "en", "claims": [
            {"kind": "property", "result_refs": [last_result(request)], "property": "Used %"}]})),
        tool_calls(),
    ]
    message, model = chat("any db2 tablespace above 80% used?", steps)
    said = replies(model.requests[2])
    assert said[0]["error"]["code"] == "unknown_scope_value"
    assert said[1]["error"]["code"] == "unknown_measure" and "db2size" in said[1]["error"]["detail"]["offers"]
    found = replies(model.requests[3])[2]
    assert [row["properties"]["Name"] for row in found["rows"]] == ["USERSPACE1"]
    # what the answer shows is the record that passed, with the database that keeps it; no other record is said
    shown = [row for block in message["blocks"] if block["type"] == "table" for row in block["config"]["rows_inline"]]
    assert [(row[0]["text"], row[4], row[-1]) for row in shown] == [("DB2-PROD-01", "USERSPACE1", "81")]
    assert not any(word in claim["text"] for claim in message["claims"] for word in ("72", "SYSCATSPACE"))


def test_vmware_2735_snapshots_are_ranked_by_the_size_each_one_keeps(chat):
    steps = [
        tool_calls(("read_properties", {"subject": {"scope": {"platform": "vmware", "kind": "vm"}},
                                        "rows": {"property": "snapshot_list", "order_by": "size desc", "limit": 10}})),
        lambda request: tool_calls(("compose_answer", {"language": "en", "claims": [
            {"kind": "property", "result_refs": [last_result(request)], "property": "size"}]})),
        tool_calls(),
    ]
    message, model = chat("top 10 VMs by snapshot size", steps)
    rows = replies(model.requests[1])[0]["rows"]
    assert [row["name"] for row in rows][:3] == ["win-app-055", "lnx-app-015", "lnx-app-043"]
    claim = message["claims"][0]
    assert claim["verification"]["passed"] and claim["text"].startswith("size: win-app-055 70824010710")
    table = next(block for block in message["blocks"] if block["type"] == "table")
    assert table["config"]["total_rows"] == 5
