"""Where NG publishes no power state for a platform's VMs, the answer says so and counts every VM assigned as such."""

from __future__ import annotations

from typing import Any

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.testing.shown import shown

from .conftest import NUTANIX, last

ASKED = [{"form": "count", "about": ["o_1"], "in_state": "running"}]
UNPUBLISHED = ("NG does not publish the power state of the Nutanix VM objects, so whether they are running cannot be "
               "told.")


def _compose(claims: list[dict[str, Any]]) -> dict[str, Any]:
    return tool_calls(("compose_answer", {"claims": claims, "asked": ASKED, "language": "en"}))


def _children(request: dict[str, Any]) -> dict[str, Any]:
    return tool_calls(("relations", {"object_ref": "o_1", "direction": "children", "kind": "vm"}))


def _badges(message: dict[str, Any]) -> list[str]:
    return [badge["text"] for block in message["blocks"] for badge in block.get("badges") or []]


def _turn(ask, estate, after_refusal) -> tuple[dict[str, Any], Any, dict[str, Any]]:
    estate.host("n-1")
    seen: dict[str, Any] = {}

    def count_every_vm(request):
        seen["listing"] = last(request)["refs_out"]["result_ref"]
        return _compose([{"kind": "count", "result_refs": [seen["listing"]]}])

    def narrow_as_told(request):
        seen["told"] = " ".join(last(request)["error"]["detail"]["errors"])
        return tool_calls(("narrow_selection", {"selection_ref": "s_1", "conditions": [
            {"key": "power_state", "op": "eq", "value": "running"}]}))

    def then(request):
        seen["refusal"] = last(request)
        return after_refusal(seen)

    message, model = ask(f"How many VMs are running on Nutanix host {NUTANIX}?", [
        tool_calls(("search_objects", {"query": NUTANIX})), _children, count_every_vm, narrow_as_told, then])
    return message, model, seen


def test_the_refused_state_is_passed_on_beside_the_count_of_every_vm(ask, estate):
    message, model, seen = _turn(ask, estate, lambda seen: _compose([
        {"kind": "count", "result_refs": [seen["listing"]]},
        {"kind": "unavailable", "result_refs": [], "unavailable_reason": "unknown_measure"}]))
    assert "for Nutanix VM {key: 'power_state', op: 'eq', value: 'running'}" in seen["told"]
    refusal = seen["refusal"]["error"]
    assert refusal["code"] == "unknown_measure" and refusal["message"] == UNPUBLISHED
    assert refusal["detail"]["not_covered"] == [{"platform": "nutanix", "kind": "vm"}]
    assert len(model.requests) == 5
    assert [claim["kind"] for claim in message["claims"]] == ["count", "unavailable"]
    assert message["claims"][0]["text"] == f"{NUTANIX} has 8 children: 8 VMs."
    assert shown(UNPUBLISHED) in message['claims'][1]['text']
    assert not any("whatever its state" in one for one in _badges(message))


def test_a_count_sent_again_without_the_refusal_says_it_beside_the_count(ask, estate):
    message, model, _seen = _turn(ask, estate, lambda seen: _compose([
        {"kind": "count", "result_refs": [seen["listing"]]}]))
    assert [claim["text"] for claim in message["claims"]] == [f"{NUTANIX} has 8 children: 8 VMs."]
    # the one retry is spent: NG's answer is said beside the count, never as none running
    assert _badges(message) == shown([f'{UNPUBLISHED} This counts every one, whatever its state.'])
