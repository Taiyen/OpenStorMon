"""The registry checks arguments before a tool runs, turns every failure into a typed refusal, bounds the answer,
and lets a hole in the test fixtures fail the test."""

from __future__ import annotations

import pytest

from pyxbotagent.core import schemas
from pyxbotagent.core.envelope import RefsOut, ToolAnswer
from pyxbotagent.core.errors import NgError, Refusal
from pyxbotagent.core.runtime import find_entry, module_exists
from pyxbotagent.testing import MissingRecording
from pyxbotagent.tools.registry import Registry, load_tool_modules

GOOD_ARGS = {"query": "app01"}


@pytest.fixture
def registry() -> Registry:
    return Registry()


def _search_tool(registry: Registry, behave):
    @registry.tool("search_objects")
    def search_objects(tctx, store, ng, args):
        return behave(tctx, store, ng, args)

    return search_objects


def _answer_from_ng(tctx, store, ng, args):
    hits = ng.get("architecture/search", {"q": args["query"]})
    store.allocate_ref(tctx.call, "o")
    return ToolAnswer(tool="search_objects", refs_out=RefsOut(),
                      extras={"candidates": [], "same_name_groups": [], "hits": len(hits)})


def test_a_good_call_answers_bounded_with_its_ng_calls(registry, tctx, store, fake_ng):
    _search_tool(registry, _answer_from_ng)
    fake_ng.add("GET", "architecture/search", params={"q": "app01"}, response=[{"item_id": "a"}])
    outcome = registry.call("search_objects", tctx, store, fake_ng, GOOD_ARGS)
    assert outcome.ok and outcome.refusal_code is None
    assert 0 < outcome.answer.bytes == outcome.answer_bytes
    assert [(call.method, call.path, call.status) for call in outcome.ng_calls] == [
        ("GET", "architecture/search", 200)]
    schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")


@pytest.mark.parametrize("args", [{}, {"query": ""}, {"query": "x", "colour": "red"}, "app01", {"query": 5}])
def test_arguments_that_break_the_signature_are_refused_before_the_tool_runs(registry, tctx, store, fake_ng, args):
    ran = []
    _search_tool(registry, lambda *a: ran.append(a))
    outcome = registry.call("search_objects", tctx, store, fake_ng, args)
    assert outcome.refusal_code == "malformed_request"
    assert not ran
    schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")


def test_an_unknown_tool_is_refused(registry, tctx, store, fake_ng):
    outcome = registry.call("launch_rocket", tctx, store, fake_ng, {})
    assert outcome.refusal_code == "unknown_tool"


@pytest.mark.parametrize("raised, code", [
    (Refusal("unknown_ref", "o_9 is not held"), "unknown_ref"),
    (NgError(403, "architecture/search", "status", "Item not visible"), "no_access"),
    (NgError(None, "architecture/search", "timeout"), "timeout"),
    (NgError(500, "architecture/search", "status", "boom"), "ng_error"),
    (KeyError("items"), "internal_error"),
])
def test_every_failure_inside_a_tool_becomes_a_typed_refusal(registry, tctx, store, fake_ng, raised, code):
    def fail(*_args):
        raise raised

    _search_tool(registry, fail)
    outcome = registry.call("search_objects", tctx, store, fake_ng, GOOD_ARGS)
    assert outcome.refusal_code == code
    assert outcome.to_json()["error"]["contract"] == "agent.tools/1"


def test_an_answer_that_breaks_its_extras_contract_is_refused(registry, tctx, store, fake_ng):
    @registry.tool("list_objects")
    def list_objects(tctx, store, ng, args):
        return ToolAnswer(tool="list_objects", extras={"count": "many"})

    outcome = registry.call("list_objects", tctx, store, fake_ng, {"scope": {"kind": "vm"}})
    assert outcome.refusal_code == "internal_error"
    assert "broke its contract" in outcome.refusal.message


def test_a_missing_recording_fails_the_test_instead_of_answering(registry, tctx, store, fake_ng):
    _search_tool(registry, _answer_from_ng)
    with pytest.raises(MissingRecording):
        registry.call("search_objects", tctx, store, fake_ng, GOOD_ARGS)


def test_registration_needs_a_signature_and_happens_once(registry):
    with pytest.raises(ValueError):
        registry.tool("launch_rocket")
    _search_tool(registry, _answer_from_ng)
    with pytest.raises(ValueError):
        _search_tool(registry, _answer_from_ng)
    assert registry.names() == ["search_objects"]
    assert "$ref" not in str(registry.input_schema("search_objects"))


def test_tool_modules_and_parts_are_found_by_name():
    assert "registry" not in load_tool_modules()
    assert module_exists("pyxbotagent.tools.registry")
    assert not module_exists("pyxbotagent.no_such_part.runner")
    assert find_entry("pyxbotagent.no_such_part", "open_store") is None
    with pytest.raises(ImportError):
        find_entry("pyxbotagent.tools.registry", "no_such_entry")


def test_alerts_active_takes_right_now_as_a_period_and_no_other_period(registry, tctx, store, fake_ng):
    # what fired over a period is alert_events, not this tool
    ran = []

    @registry.tool("alerts_active")
    def alerts_active(tctx, store, ng, args):
        ran.append(args)
        return ToolAnswer(tool="alerts_active", extras={"read_at": tctx.now_ms(), "levels": {}})

    for args in ({"period": {"kind": "latest"}}, {"period": None}, {}):
        assert registry.call("alerts_active", tctx, store, fake_ng, args).ok
    assert ran == [{"period": {"kind": "latest"}}, {"period": None}, {}]
    for period in ({"kind": "calendar", "calendar": "today"}, {"kind": "rolling", "rolling": "lastDay"},
                   {"kind": "latest", "window": "x"}):
        outcome = registry.call("alerts_active", tctx, store, fake_ng, {"period": period})
        assert outcome.refusal_code == "malformed_request"
    assert len(ran) == 3
    # the model reads where another period goes in the signature itself
    said = schemas.tool_signatures()["alerts_active"]["properties"]["input"]["properties"]["period"]["description"]
    assert "alert_events" in said


PERIOD_DEF = "urn:xormon:pyxbot:agent:schema:period#/$defs/Period"
#: The accepted-shapes text of the period parser, which the model can correct a call from.
PERIOD_SHAPES = "{kind: calendar, calendar:"
OPAQUE = "not valid under any of the given schemas"


def _period_fields() -> list[tuple[str, str]]:
    """Every (tool, argument) whose schema is the shared period, found in the raw signatures."""
    found = []
    for name, signature in schemas.tool_signatures().items():
        for key, spec in signature["properties"]["input"].get("properties", {}).items():
            options = [spec, *spec.get("anyOf", []), *spec.get("oneOf", [])]
            if any(option.get("$ref") == PERIOD_DEF for option in options if isinstance(option, dict)):
                found.append((name, key))
    return found


def _stub_tool(registry: Registry, name: str, ran: list):
    @registry.tool(name)
    def stub(tctx, store, ng, args):
        ran.append(args)

    return stub


def test_the_shared_period_is_taken_by_several_tools():
    assert len({name for name, _ in _period_fields()}) >= 5


@pytest.mark.parametrize("name, key", _period_fields())
def test_a_period_of_the_wrong_shape_is_refused_with_every_accepted_shape(registry, tctx, store, fake_ng, name,
                                                                          key):
    ran: list = []
    _stub_tool(registry, name, ran)
    outcome = registry.call(name, tctx, store, fake_ng, {key: {"kind": "this_hour"}})
    assert outcome.refusal_code == "malformed_request" and not ran
    message = outcome.refusal.message
    assert PERIOD_SHAPES in message and key in message and OPAQUE not in message
    assert any(OPAQUE in problem for problem in outcome.refusal.detail["errors"])
    schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")


def test_a_wrong_period_beside_another_wrong_argument_names_both(registry, tctx, store, fake_ng):
    # jsonschema ranks the subject's problem first here; the period's shapes must still be told
    ran: list = []
    _stub_tool(registry, "distribution", ran)
    args = {"subject": {}, "measure_ref": "x", "period": {"kind": "this_hour"}}
    assert not schemas.errors(args, schemas.tool_input_ref("distribution"))[0].startswith("period")
    outcome = registry.call("distribution", tctx, store, fake_ng, args)
    message = outcome.refusal.message
    assert PERIOD_SHAPES in message and "Also subject" in message and not ran


@pytest.mark.parametrize("args, expected", [
    ({"subject": {"object_ref": "o_1"}, "measure_ref": "m_1"}, "'period' is a required property"),
    ({"subject": {"object_ref": "o_1"}, "measure_ref": "x", "period": {"kind": "calendar", "calendar": "today"}},
     "measure_ref: 'x' does not match"),
])
def test_other_problems_keep_the_schema_message(registry, tctx, store, fake_ng, args, expected):
    ran: list = []
    _stub_tool(registry, "read_series", ran)
    outcome = registry.call("read_series", tctx, store, fake_ng, args)
    assert outcome.refusal_code == "malformed_request" and not ran
    assert expected in outcome.refusal.message and PERIOD_SHAPES not in outcome.refusal.message


# ----------------------------------------------------------------------------- the person's words for a period

WORDED = [{"kind": "calendar", "calendar": "yesterday", "words": "včera"},
          {"kind": "rolling", "rolling": "lastHour", "words": "the last hour"},
          {"kind": "explicit", "start": 1_758_000_000_000, "end": 1_758_003_600_000, "words": "od 10 do 11"},
          {"kind": "latest", "words": "teď"},
          {"kind": "date", "date": "2026-09-20", "words": "20. září"}]


@pytest.mark.parametrize("period", WORDED)
def test_the_words_of_a_period_are_signed_and_never_reach_the_tool(registry, tctx, store, fake_ng, period):
    ran: list = []
    _stub_tool(registry, "read_metrics", ran)
    args = {"subject": {"object_refs": ["o_1"]}, "measure_ref": "m_1", "period": period,
            "compare_period": {"kind": "previous"}}
    sent = {**args, "period": dict(period)}
    # the stub answers nothing, so the call ends refused after the tool ran
    assert registry.call("read_metrics", tctx, store, fake_ng, sent).refusal_code == "internal_error"
    assert ran == [{**args, "period": {key: value for key, value in period.items() if key != "words"}}]
    # the caller's own arguments keep the words: the turn's window reads them
    assert sent["period"]["words"] == period["words"]


@pytest.mark.parametrize("period", [{"kind": "previous", "words": "the week before"},
                                    {"kind": "start_to_end", "words": "start against end"}])
def test_counterexample_a_period_taken_from_another_carries_no_words(registry, tctx, store, fake_ng, period):
    ran: list = []
    _stub_tool(registry, "read_metrics", ran)
    args = {"subject": {"object_refs": ["o_1"]}, "measure_ref": "m_1",
            "period": {"kind": "calendar", "calendar": "this_week"}, "compare_period": period}
    assert registry.call("read_metrics", tctx, store, fake_ng, args).refusal_code == "malformed_request"
    assert not ran


def test_right_now_of_the_active_alerts_takes_the_persons_words_too(registry, tctx, store, fake_ng):
    ran: list = []

    @registry.tool("alerts_active")
    def alerts_active(tctx, store, ng, args):
        ran.append(args)
        return ToolAnswer(tool="alerts_active", extras={"read_at": tctx.now_ms(), "levels": {}})

    assert registry.call("alerts_active", tctx, store, fake_ng, {"period": {"kind": "latest", "words": "teď"}}).ok
    assert ran == [{"period": {"kind": "latest"}}]


def test_a_wrong_period_with_words_is_still_told_by_its_accepted_shapes(registry, tctx, store, fake_ng):
    ran: list = []
    _stub_tool(registry, "read_series", ran)
    args = {"subject": {"object_refs": ["o_1"]}, "measure_ref": "m_1",
            "period": {"kind": "calendar", "calendar": "yesteday", "words": "včera"}}
    outcome = registry.call("read_series", tctx, store, fake_ng, args)
    assert outcome.refusal_code == "malformed_request" and not ran
    assert PERIOD_SHAPES in outcome.refusal.message
    # the words are no part of what is wrong with it
    assert not any("Extra inputs" in problem for problem in outcome.refusal.detail["errors"])
