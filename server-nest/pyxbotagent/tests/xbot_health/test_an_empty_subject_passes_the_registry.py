"""An empty subject names nothing: where a tool lets the subject be left out it is read as left out, else refused."""

from __future__ import annotations

import pytest

from pyxbotagent.core import schemas
from pyxbotagent.tools.registry import Registry

SUBJECT_DEFS = ("tools#/$defs/SubjectArg", "tools#/$defs/AreaSubjectArg")


def _subject_tools(*, optional: bool) -> list[str]:
    """Every tool whose subject argument names a set, read from the signatures, with the subject optional or not."""
    found = []
    for name in schemas.tool_names():
        ref = schemas.tool_input_ref(name)
        required = schemas.tool_signatures()[name]["properties"]["input"].get("required", [])
        if any("subject" in schemas.fields_using(ref, one) for one in SUBJECT_DEFS) and \
                ("subject" not in required) == optional:
            found.append(name)
    return found


TODAY = {"kind": "calendar", "calendar": "today"}
#: The other arguments of a valid call of each tool that takes a subject, so only the subject decides the outcome.
BESIDE = {"topology": {"type": "storage"}, "alerts_active": {}, "alert_events": {"period": TODAY}, "health": {},
          "health_history": {},
          "capacity_forecast": {}, "logs": {"period": TODAY}, "read_metrics": {"measure_ref": "m_1", "period": TODAY},
          "read_series": {"measure_ref": "m_1", "period": TODAY},
          "distribution": {"measure_ref": "m_1", "period": TODAY}, "read_properties": {}, "advisor": {},
          "configuration_changes": {"period": TODAY},
          "platform_events": {}}
#: A valid call of each tool whose own scope may be left out, so only the empty scope beside it can be refused.
SCOPE_CALLS = {"search_objects": {"query": "app01"}, "find_by_address": {"value": "10.0.0.1"}, "capabilities": {},
               "aggregate_objects": {"selection_ref": "s_1", "operation": "count", "language": "en"},
               "read_capacity_table": {"selection_ref": "s_1", "period": {"kind": "latest"},
                                       "values": "last", "columns": ["total"]}}


def _scope_tools() -> list[str]:
    return [name for name in schemas.tool_names()
            if "scope" in schemas.fields_using(schemas.tool_input_ref(name), "tools#/$defs/ScopeArg")
            and "scope" not in schemas.tool_signatures()[name]["properties"]["input"].get("required", [])]


def _stubbed(name: str) -> tuple[Registry, list]:
    registry, ran = Registry(), []

    @registry.tool(name)
    def stub(tctx, store, ng, args):
        ran.append(args)

    return registry, ran


def test_the_tools_whose_subject_may_be_left_out_are_found():
    assert {"health", "alerts_active", "alert_events", "logs"} <= set(_subject_tools(optional=True))
    assert "read_metrics" in _subject_tools(optional=False)
    assert set(_subject_tools(optional=True) + _subject_tools(optional=False)) == set(BESIDE)
    assert set(_scope_tools()) == set(SCOPE_CALLS)
    for name, beside in BESIDE.items():
        assert schemas.is_valid({**beside, "subject": {"object_ref": "o_1"}}, schemas.tool_input_ref(name))


@pytest.mark.parametrize("name", _subject_tools(optional=True))
def test_an_empty_subject_reaches_the_tool_as_left_out(tctx, store, fake_ng, name):
    registry, ran = _stubbed(name)
    outcome = registry.call(name, tctx, store, fake_ng, {**BESIDE[name], "subject": {}})
    assert outcome.refusal_code != "malformed_request"
    assert ran == [BESIDE[name]]


def test_the_other_arguments_beside_an_empty_subject_are_kept(tctx, store, fake_ng):
    registry, ran = _stubbed("health")
    registry.call("health", tctx, store, fake_ng, {"subject": {}, "severity": "critical"})
    assert ran == [{"severity": "critical"}]


@pytest.mark.parametrize("name", _subject_tools(optional=True))
def test_an_empty_scope_inside_the_subject_reaches_the_tool_as_left_out(tctx, store, fake_ng, name):
    registry, ran = _stubbed(name)
    outcome = registry.call(name, tctx, store, fake_ng, {**BESIDE[name], "subject": {"scope": {}}})
    assert outcome.refusal_code != "malformed_request"
    assert ran == [BESIDE[name]]


@pytest.mark.parametrize("name", _subject_tools(optional=False))
def test_counterexample_a_subject_that_must_be_named_is_still_refused_empty(tctx, store, fake_ng, name):
    registry, ran = _stubbed(name)
    outcome = registry.call(name, tctx, store, fake_ng, {**BESIDE[name], "subject": {}})
    assert outcome.refusal_code == "malformed_request" and not ran
    assert outcome.refusal.message.startswith(f"The arguments of {name} do not match its signature: subject")


@pytest.mark.parametrize("name", sorted(SCOPE_CALLS))
def test_counterexample_an_empty_scope_of_its_own_is_still_refused(tctx, store, fake_ng, name):
    assert schemas.is_valid(SCOPE_CALLS[name], schemas.tool_input_ref(name))
    registry, ran = _stubbed(name)
    outcome = registry.call(name, tctx, store, fake_ng, {**SCOPE_CALLS[name], "scope": {}})
    assert outcome.refusal_code == "malformed_request" and not ran
    assert outcome.refusal.message.startswith(f"The arguments of {name} do not match its signature:")
    assert "scope:" in outcome.refusal.message


@pytest.mark.parametrize("args", [{"scope": {}}, {"subject": {}, "scope": {}}, {"subject": {}, "colour": "red"}])
def test_counterexample_an_empty_subject_does_not_let_another_wrong_argument_through(tctx, store, fake_ng, args):
    registry, ran = _stubbed("health")
    outcome = registry.call("health", tctx, store, fake_ng, args)
    assert outcome.refusal_code == "malformed_request" and not ran


def test_health_sent_an_empty_subject_answers_like_health_sent_none(run, lab, fake_ng):
    s = lab.status
    rows = [s("d1", "arr-1", "error"), s("d2", "arr-2", "ok"), s("d3", "arr-3", "unknown", ignored=True)]
    fake_ng.add("GET", "global_status", response=rows)
    fake_ng.add("GET", "global_status", response=rows)
    empty = run("health", {"subject": {}, "severity": "critical"})
    left_out = run("health", {"severity": "critical"})
    assert empty.ok and left_out.ok
    assert [row["name"] for row in empty.answer.rows] == [row["name"] for row in left_out.answer.rows] == ["arr-1"]
    assert empty.answer.summary == left_out.answer.summary
