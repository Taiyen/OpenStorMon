"""'Which VMs are powered off on host X' lists the VMs NG records as off, never every VM assigned."""

from __future__ import annotations

from typing import Any

from pyxbotagent.adapters.scripted import tool_calls

from .conftest import ESXI, last

QUESTION = f"Which VMs are powered off on ESXi server {ESXI}?"
ASKED = [{"form": "which", "about": ["o_1"], "in_state": "powered off"}]
OFF = [f"app-{n:02d}" for n in range(9, 15)]


def _compose(result_ref: str) -> dict[str, Any]:
    return tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": [result_ref]}], "asked": ASKED,
                                          "language": "en"}))


def _listed(message: dict[str, Any]) -> list[str]:
    [claim] = message["claims"]
    assert claim["kind"] == "count" and claim["count"] == len(OFF), claim["text"]
    [table] = [block for block in message["blocks"] if block["type"] == "table"]
    return sorted(row[0]["text"] if isinstance(row[0], dict) else row[0] for row in table["config"]["rows_inline"])


def _narrow(request: dict[str, Any]) -> dict[str, Any]:
    return tool_calls(("narrow_selection", {"selection_ref": "s_1", "conditions": [
        {"key": "powerState", "op": "eq", "value": "powered off"}]}))


def test_the_vms_narrowed_by_the_state_are_listed_without_a_retry(ask, estate):
    estate.host("e-2")
    message, model = ask(QUESTION, [
        tool_calls(("search_objects", {"query": ESXI})),
        tool_calls(("relations", {"object_ref": "o_1", "direction": "children", "kind": "vm"})),
        _narrow,
        lambda request: _compose(last(request)["refs_out"]["result_ref"]),
    ])
    assert len(model.requests) == 4
    assert _listed(message) == OFF


def test_a_list_of_every_vm_is_sent_back_once_and_then_lists_the_six_off(ask, estate):
    estate.host("e-2")
    told: list[str] = []

    def narrow_as_told(request):
        told.append(" ".join(last(request)["error"]["detail"]["errors"]))
        return _narrow(request)

    message, model = ask(QUESTION, [
        tool_calls(("search_objects", {"query": ESXI})),
        tool_calls(("relations", {"object_ref": "o_1", "direction": "children", "kind": "vm"})),
        lambda request: _compose(last(request)["refs_out"]["result_ref"]),
        narrow_as_told,
        lambda request: _compose(last(request)["refs_out"]["result_ref"]),
    ])
    assert "the person asked for the ones powered off, and the drafts list every one of s_1 (14 objects)" in told[0]
    assert "value: 'powered off'" in told[0]
    assert _listed(message) == OFF
