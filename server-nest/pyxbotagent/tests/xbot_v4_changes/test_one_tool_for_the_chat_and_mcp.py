"""The chat and an MCP client read the Change Tracker through one tool, with the same schema and rights."""

from __future__ import annotations

import json

from pyxbotagent.agent import prompt
from pyxbotagent.agent.runner import default_registry
from pyxbotagent.core import schemas
from pyxbotagent.store.access import CONFIGURATION_PATH

TOOL = "configuration_changes"
VMS = {"scope": {"kind": "vm"}}
EVERY_VM = {"subsystem": "vm"}
#: Words of the chat's own way to answer that an MCP client never reads.
CHAT_WORDS = ("compose_answer", "draft", "composer", "claim", "working state")


def _listed(mcp) -> dict:
    return next(one for one in mcp.tools()["tools"] if one["name"] == TOOL)


def test_an_mcp_client_is_offered_the_whole_schema_in_its_own_words(mcp):
    tool = _listed(mcp)

    whole = schemas.inline(schemas.tool_input_ref(TOOL))
    assert set(tool["inputSchema"]["properties"]) == set(whole["properties"]) | {"context_id"}
    # a client can check the shape it sends: the subject and the period keep their own schemas
    assert tool["inputSchema"]["properties"]["period"] != {"type": "object"}
    assert "$ref" not in json.dumps(tool["inputSchema"])
    text = tool["description"].lower()
    assert "change tracker" in text and not [word for word in CHAT_WORDS if word in text]
    assert (tool["area"], tool["summary"]) == ("metrics", "Reads the configuration changes XorMon's Change Tracker "
                                                          "recorded for a period.")


def test_the_model_is_offered_the_tool_with_its_purpose_and_the_claims_it_backs():
    registry = default_registry()
    [offered] = prompt.tool_schemas(registry, [TOOL])

    assert offered["description"].startswith("Configuration changes NG's Change Tracker recorded")
    assert "Backs claims: count, absence." in offered["description"]
    assert set(offered["parameters"]["properties"]) == {"subject", "period", "properties", "event_kinds", "view"}
    assert TOOL in prompt.offered_tools(registry)


def test_an_mcp_call_reads_the_door_as_the_chat_does(mcp, estate, run, kit):
    estate.answers(kit.body(EVERY_VM), kit.answer("objects", kit.AUGUST, events=1780, objects=3))
    estate.answers(kit.body(EVERY_VM), kit.answer("objects", kit.AUGUST, events=1780, objects=3))

    called = mcp.call(TOOL, {"subject": VMS, "period": kit.LAST_MONTH})
    chat = run(TOOL, {"subject": VMS, "period": kit.LAST_MONTH}).answer

    assert called["is_error"] is False, called
    answer = called["body"]["answer"]
    assert answer["summary"]["count"] == chat.summary["count"] == 3
    assert [row["name"] for row in answer["rows"]] == [row["name"] for row in chat.rows]
    first, second = estate.asked()
    assert first == second


def test_an_mcp_call_with_a_ref_it_was_never_given_reads_nothing(mcp, estate, kit):
    called = mcp.call(TOOL, {"subject": {"object_ref": "o_7"}, "period": kit.LAST_MONTH})

    assert called["is_error"] is True
    assert called["body"]["error"]["code"] in ("unknown_ref", "ref_not_in_context")
    assert estate.asked() == []


def test_an_mcp_client_of_an_ng_without_the_door_is_told_it_cannot_be_answered(mcp, estate, kit):
    estate.answers(kit.body(EVERY_VM), error={"status": 404,
                                              "body": "Cannot POST /api/public/v1/configuration/changes"})

    called = mcp.call(TOOL, {"subject": VMS, "period": kit.LAST_MONTH})

    assert called["is_error"] is True
    assert called["body"]["error"]["code"] == "unsupported" and "Change Tracker" in called["body"]["error"]["message"]


def test_an_mcp_client_pages_the_rows_it_was_answered_with_as_the_chat_does(mcp, estate, fake_ng, kit):
    rows = [kit.event("5000-029", "lnx-app-029", at=f"2026-08-31T21:{minute:02d}:09.628000Z") for minute in range(25)]
    estate.answers(kit.body(EVERY_VM, view="events"), kit.answer("events", rows, events=25, objects=1))
    # the next page is read only after NG says again that the caller may see the object
    fake_ng.add("POST", CONFIGURATION_PATH, body={"uuids": ["5000-029"], "typed": True, "properties": []}, response=[])

    first = mcp.call(TOOL, {"subject": VMS, "period": kit.LAST_MONTH, "view": "events"})["body"]["answer"]
    rest = mcp.call("read_result", {"result_ref": first["refs_out"]["result_ref"],
                                    "paging": {"offset": first["page"]["next_offset"]}})

    assert first["page"]["rows_in_selection"] == 25 and len(first["rows"]) == first["page"]["next_offset"]
    assert rest["is_error"] is False, rest
    assert len(first["rows"]) + len(rest["body"]["answer"]["rows"]) == 25
    assert len(estate.asked()) == 1
    assert [path for method, path, _body in fake_ng.requests if path.endswith(CONFIGURATION_PATH)]


def test_the_instructions_send_recorded_changes_to_the_tracker_and_keep_properties_out_of_readings():
    text = " ".join(prompt.INSTRUCTIONS.split())
    assert ("A p_ ref is a configuration property: NG keeps only its current value, never a course over time; the "
            "changes NG recorded are configuration_changes.") in text
    assert "never a history" not in text
    # a property drawn over time is still refused
    assert "never sent to read_series, read_metrics or distribution" in text
