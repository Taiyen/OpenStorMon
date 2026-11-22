"""K7: what the model reads about the ask: 'what is monitored' is the devices listing, 'what is X doing' is its
health, a report or group's contents are its detail read, custom groups narrow by class/platform/kind, an empty
read points at the properties its note names, and compose_answer takes the ask restated in a closed list."""

from __future__ import annotations

from pyxbotagent.agent.prompt import COMPOSE_TOOL, INSTRUCTIONS, TOOL_PURPOSES, tool_schemas
from pyxbotagent.compose.asked import FORMS
from pyxbotagent.tools.registry import Registry


def test_the_rules_send_each_ask_to_the_read_that_gives_it():
    text = " ".join(INSTRUCTIONS.split())
    assert '"what is monitored" by devices (one count draft)' in text
    assert "'what is X doing' is health of X" in text
    assert "'what does report or group X contain': reports or custom_groups op detail" in text
    assert ("When an empty read's note names configuration properties that hold the fact, read them "
            "(read_properties)") in text
    assert "A comparison gives every side." in text
    assert "claim drafts that point at results and rows, and asked (what the person asked, restated)" in text
    assert "alert_rules or custom_groups with a scope" in text


def test_custom_groups_say_they_narrow_by_class_platform_and_kind():
    assert "class, platform and kind keep only the groups for them" in TOOL_PURPOSES["custom_groups"]
    [schema] = [one for one in tool_schemas(Registry(), [COMPOSE_TOOL])]
    asked = schema["parameters"]["properties"]["asked"]
    listed = asked["items"]["properties"]["form"]["enum"]
    assert tuple(listed) == FORMS
    assert "never a fact" in asked["description"]
