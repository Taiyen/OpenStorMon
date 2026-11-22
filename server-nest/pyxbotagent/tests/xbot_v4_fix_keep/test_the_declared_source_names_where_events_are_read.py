"""The asked.evidence description names the three sources a request for events of unsaid origin may be read from."""

from __future__ import annotations

import pytest

from pyxbotagent.agent import prompt
from pyxbotagent.agent.runner import default_registry
from pyxbotagent.compose.evidence import _accepted

SAID = "events for rule_events, device_events or logs when whose is not said"


def _evidence_described(tool_name: str) -> str:
    tools = {one["name"]: one for one in prompt.tool_schemas(default_registry(), [tool_name])}
    asked = tools[tool_name]["parameters"]["properties"]["asked"]
    held = next(one for one in [asked, *asked.get("allOf", [])] if "items" in one and "type" in one)
    return held["items"]["properties"]["evidence"]["description"]


@pytest.mark.parametrize("tool_name", ["compose_answer", "aggregate_objects"])
def test_events_of_unsaid_origin_name_the_sources_the_check_accepts(tool_name):
    described = _evidence_described(tool_name)
    assert SAID in described and "those three" not in described
    named = SAID.removeprefix("events for ").split(" when ")[0].replace(" or ", ", ").split(", ")
    assert frozenset(named) == _accepted("events")
