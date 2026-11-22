from __future__ import annotations

from typing import Any

from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.adapters.verify import Verification
from pyxbotagent.agent.runner import run_turn
from pyxbotagent.testing import ask_request, credentials

UNSUPPORTED = {"kind": "unavailable", "result_refs": [], "unavailable_reason": "unsupported"}


def _turn(runtime, world, kit, adapter: ScriptedAdapter, token: str) -> dict[str, Any]:
    request = ask_request("What can you tell me?", credentials=credentials(model=kit.model_config()),
                          turn_token=token)
    return run_turn(request, runtime, adapter_factory=lambda choice: adapter, registry=world.registry, environ={})


def _checks(message: dict[str, Any]) -> list[str]:
    return [one["summary"] for one in message["trace"] if one["kind"] == "check"]


def test_a_checked_model_is_said_in_the_trace_once(runtime, world, kit):
    adapter = ScriptedAdapter([tool_calls(("compose_answer", {"claims": [UNSUPPORTED]}))] * 2)
    verification = Verification(verified={"at": 1, "admitted": True, "checks": [
        {"name": "reachable", "ok": True, "note": None}, {"name": "tool_call_roundtrip", "ok": True, "note": None}]})
    adapter.connection_check = type("Check", (), {"verification": verification})()
    message = _turn(runtime, world, kit, adapter, "turn-check-1")
    said = [one for one in _checks(message) if one.startswith("model check:")]
    assert said == ["model check: admitted (reachable ok, tool_call_roundtrip ok)"]
    assert kit.MODEL_KEY not in str(message)


def test_a_stand_in_model_without_a_check_adds_no_line(runtime, world, kit):
    adapter = ScriptedAdapter([tool_calls(("compose_answer", {"claims": [UNSUPPORTED]}))] * 2)
    message = _turn(runtime, world, kit, adapter, "turn-check-2")
    assert not [one for one in _checks(message) if one.startswith("model check:")]
