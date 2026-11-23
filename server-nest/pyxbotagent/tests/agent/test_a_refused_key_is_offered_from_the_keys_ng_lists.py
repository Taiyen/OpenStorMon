"""When NG refuses a condition key and lists the keys its items carry, the refusal offers those that hold every
word of it, and the same call with one of them runs; any other change stays refused."""

from __future__ import annotations

from copy import deepcopy
import json

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.ngclient.errors import NgHttpError
from tests.agent.test_refused_filter_discovery import SCOPE, DiscoveryWorld, compose, limit
from tests.xbot_aggregate.test_aggregate import chat

AVAILABLE = ["alert_id", "read_status", "pin_status", "client_name"]
ASKED = {"key": "status", "op": "eq", "value": "unread"}
LIST = {"scope": SCOPE, "conditions": [ASKED], "count_only": True}


class AlertWorld(DiscoveryWorld):
    """Alerts NG keeps with read and pin status; a filter on 'status' is refused with the keys they carry."""

    def _play(self, method, path, payload):
        if (method == "POST" and path == "architecture/items" and isinstance(payload, dict)
                and any(one.get("key") == "status" for one in payload.get("conditions") or [])):
            self.requests.append((method, path, deepcopy(payload)))
            raise NgHttpError(400, path, body="Unknown property", data={
                "property": "status", "available": AVAILABLE, "available_total": len(AVAILABLE)})
        if (method == "POST" and path == "architecture/items" and isinstance(payload, dict)
                and payload.get("count") and any(one.get("key") in ("read_status", "pin_status")
                                                 for one in payload.get("conditions") or [])):
            self.requests.append((method, path, deepcopy(payload)))
            return {"count": 2}
        return super()._play(method, path, payload)


def _swapped(key: str) -> dict:
    fixed = deepcopy(LIST)
    fixed["conditions"][0]["key"] = key
    return fixed


def _offer(model) -> dict:
    reply = next(json.loads(one["content"]) for one in model.requests[1]["messages"][::-1] if one["role"] == "tool")
    return reply["error"]["detail"]




def test_an_offered_key_runs_and_answers(runtime):
    message, model = chat(runtime, AlertWorld(), "how many unread commvault alerts are there?", [
        tool_calls(("list_objects", LIST)), tool_calls(("list_objects", _swapped("read_status"))),
        compose("r_1"), tool_calls()])
    detail = _offer(model)
    assert detail["condition_key_offers"]["keys"] == ["read_status", "pin_status"], detail
    assert "read_status, pin_status" in detail["next_step"] and "property_discovery" not in detail, detail
    steps = [step for step in message["trace"] if step.get("tool") == "list_objects"]
    assert [step.get("refusal_code") for step in steps] == ["ng_error", None], steps
    assert any(one["kind"] == "count" and one["count"] == 2 for one in message["claims"]), message["claims"]


def test_a_key_that_was_not_offered_stays_refused(runtime):
    message, _model = chat(runtime, AlertWorld(), "how many unread commvault alerts are there?", [
        tool_calls(("list_objects", LIST)), tool_calls(("list_objects", _swapped("client_name"))),
        limit(), tool_calls()])
    steps = [step for step in message["trace"] if step.get("tool") == "list_objects"]
    assert "not run again" in steps[1]["summary"], steps


def test_an_offered_key_with_another_value_stays_refused(runtime):
    changed = _swapped("read_status")
    changed["conditions"][0]["value"] = "read"
    message, _model = chat(runtime, AlertWorld(), "how many unread commvault alerts are there?", [
        tool_calls(("list_objects", LIST)), tool_calls(("list_objects", changed)), limit(), tool_calls()])
    steps = [step for step in message["trace"] if step.get("tool") == "list_objects"]
    assert "not run again" in steps[1]["summary"], steps


def test_no_listed_key_holds_the_word_so_discovery_is_offered_as_before(runtime):
    message, model = chat(runtime, DiscoveryWorld(), "How many standby workers?", [
        tool_calls(("list_objects", {"scope": SCOPE, "conditions": [{"key": "state", "op": "eq", "value": "standby"}],
                                     "count_only": True})), limit(), tool_calls()])
    detail = _offer(model)
    assert "condition_key_offers" not in detail and "property_discovery" in detail, detail
