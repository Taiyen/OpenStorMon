"""What the about answer says this service does comes only from the tools it registers: every tool is either a
kind of question or plumbing, and nothing unregistered is ever offered."""

from __future__ import annotations

from jsonschema import Draft202012Validator

from pyxbotagent.compose.about import about_markdown
from pyxbotagent.core import schemas
from pyxbotagent.tools import about as about_tool
from pyxbotagent.tools.registry import REGISTRY


def test_every_tool_is_a_kind_of_question_or_plumbing():
    known = set(REGISTRY.names()) | set(schemas.tool_names())
    unmapped = sorted(known - about_tool.mapped_tools())
    assert not unmapped, (f"tools {unmapped} are neither a kind of question (QUESTION_KINDS) nor plumbing (PLUMBING) "
                          "in tools/about.py: say what the person can ask with them, or why they are no question")


def test_no_kind_of_question_names_a_tool_that_does_not_exist():
    known = set(REGISTRY.names()) | set(schemas.tool_names()) | {about_tool.TOOL_NAME}
    stale = sorted(about_tool.mapped_tools() - known)
    assert not stale, f"tools/about.py names tools this service neither registers nor signs: {stale}"


def test_no_tool_is_both_a_question_and_plumbing():
    asked = {tool for kind in about_tool.QUESTION_KINDS for tool in kind.tools}
    assert not asked & set(about_tool.PLUMBING)


def test_only_registered_tools_are_offered():
    registered = REGISTRY.names()
    offered = {one["key"] for one in about_tool.offered_kinds(registered)}
    for kind in about_tool.QUESTION_KINDS:
        assert (kind.key in offered) == any(tool in registered for tool in kind.tools), kind.key
    # the manual is offered exactly when its search is registered
    assert ("manual" in offered) == ("search_docs" in registered)


def test_a_capability_that_is_not_registered_is_never_said():
    registered = [name for name in REGISTRY.names() if name not in ("advisor", "capacity_forecast", "tags")]
    payload = {"view": "installation", "seen_by": about_tool.SEEN_BY_OWN, "class": None, "class_label": None,
               "platform": None, "platform_label": None,
               "devices_seen": 0, "areas": [], "kinds": [], "kinds_not_seen": [],
               "capabilities": [{**one, "example": None} for one in about_tool.offered_kinds(registered)],
               "limits": about_tool.limits_for(registered), "examples": []}
    text = about_markdown(payload)
    assert "NG's sizing advice" not in text and "NG's capacity forecasts" not in text
    assert "tags" not in text
    assert "I don't forecast capacity or give sizing advice." in text
    if "custom_groups" in registered:
        assert "custom groups" in text


def test_only_the_parts_that_are_registered_are_said():
    kind = next(one for one in about_tool.QUESTION_KINDS if one.key == "alerts")
    assert kind.said(["alerts_active"]) == "the alerts active now"
    assert kind.said(["alerts_active", "alert_rules"]) == "the alerts active now and the alert rules"
    assert kind.said(["list_objects"]) is None


def test_the_manual_limit_follows_the_manual_search():
    assert "I don't explain how to use the product or what a term means." in about_tool.limits_for([])
    assert "I don't explain how to use the product or what a term means." not in about_tool.limits_for(
        ["search_docs"])


def test_no_tool_writes_to_ng():
    # "I only read NG; I never change ..." rests on this: no signed tool calls NG with a writing method
    for name, signature in schemas.tool_signatures().items():
        for door in signature.get("x-ng") or []:
            assert not str(door).upper().startswith(("PUT", "PATCH", "DELETE")), (name, door)
    for door in about_tool.SIGNATURE["x-ng"]:
        assert str(door).upper().startswith(("GET", "POST")), door


def test_the_signature_takes_what_the_devices_tool_takes():
    # until tools.json signs the tool, its arguments are checked against the devices input: they must be the same
    devices = schemas.tool_signatures()["devices"]["properties"]["input"]
    assert about_tool.SIGNATURE["properties"]["input"] == devices


def test_the_signature_is_a_schema():
    Draft202012Validator.check_schema(about_tool.SIGNATURE)
    assert set(about_tool.SIGNATURE["properties"]) == {"input", "output_extras"}


def test_the_tool_is_not_switched_on_by_importing_it():
    assert about_tool.TOOL_NAME not in REGISTRY or about_tool.TOOL_NAME in schemas.tool_names()


def test_examples_about_an_object_name_it_as_ng_answered_it_and_nothing_else():
    registered = [tool for kind in about_tool.QUESTION_KINDS for tool in kind.tools]
    made = about_tool.examples_for(registered, {"name": "esxi-04.dr.lab.local", "metric": "CPU usage"})
    about_it = [made[key] for key in ("trend", "value", "alerts", "configuration") if key in made]
    assert len(about_it) == 4 and all("esxi-04.dr.lab.local" in one for one in about_it)
    # the counterexample: a question whose words NG did not give is left out, never filled with another word
    assert "rank" not in made and not [one for one in made.values() if "{" in one]
