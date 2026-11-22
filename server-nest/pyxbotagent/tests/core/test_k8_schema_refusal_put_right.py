"""A call that does not match its signature is told by what the shape it was meant as lacks, with the shapes the
argument takes in one line; when the call is obviously put right by moving its words to where the tool takes them,
the refusal carries that whole call. A tool's own put-right changes become a whole call only when it is valid."""

from __future__ import annotations

import pytest

from pyxbotagent.core import schemas
from pyxbotagent.core.errors import PUT_RIGHT, RETRY_WITH, Refusal
from pyxbotagent.tools.registry import Registry

OPAQUE = "is not valid under any of the given schemas"
LATEST = {"kind": "latest"}


@pytest.fixture
def registry() -> Registry:
    return Registry()


def _stub(registry: Registry, name: str, behave=None) -> list:
    ran: list = []

    @registry.tool(name)
    def stub(tctx, store, ng, args):
        ran.append(args)
        if behave is not None:
            behave(args)

    return ran


@pytest.mark.parametrize("tool, subject, told", [
    # the kind said beside the scope, not in it
    ("read_metrics", {"scope": {"platform": "linux", "kind": "lpar"}, "kind": "lpar"},
     "subject: Additional properties are not allowed ('kind' was unexpected)"),
    # platforms beside the scope, and the scope without its kind
    ("distribution", {"scope": {"platform": "netapp"}, "platforms": ["netapp"]},
     "subject: Additional properties are not allowed ('platforms' was unexpected)"),
    ("read_series", {"scope": {"class": "storage"}}, "subject/scope: 'kind' is a required property"),
])
def test_a_subject_of_the_wrong_shape_is_told_what_it_lacks_and_every_shape_it_takes(registry, tctx, store,
                                                                                      fake_ng, tool, subject, told):
    ran = _stub(registry, tool)
    outcome = registry.call(tool, tctx, store, fake_ng, {"subject": subject, "measure_ref": "m_1", "period": LATEST})
    assert outcome.refusal_code == "malformed_request" and not ran
    message = outcome.refusal.message
    assert told in message and OPAQUE not in message
    # the accepted shapes, one line, read from the signature itself
    assert "subject takes one of {object_ref} | {object_refs} | {selection_ref} | {scope: {" in message
    assert "kind," in message.split("{scope:", 1)[1]
    assert outcome.refusal.detail["wrong_args"] == ["subject"]
    # nothing to move up here: no whole call is offered
    assert RETRY_WITH not in outcome.refusal.detail
    schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")


@pytest.mark.parametrize("tool, args, fixed", [
    ("search_objects", {"query": "db01", "scope": {"class": "storage"}}, {"query": "db01", "class": "storage"}),
    ("find_by_address", {"value": "10.0.0.1", "scope": {"platform": "vmware"}},
     {"value": "10.0.0.1", "platform": "vmware"}),
])
def test_words_sent_inside_a_scope_the_tool_takes_on_their_own_come_back_as_the_call_put_right(
        registry, tctx, store, fake_ng, tool, args, fixed):
    ran = _stub(registry, tool)
    outcome = registry.call(tool, tctx, store, fake_ng, args)
    assert outcome.refusal_code == "malformed_request" and not ran
    assert "scope: 'kind' is a required property" in outcome.refusal.message
    retry = outcome.refusal.detail[RETRY_WITH]
    assert retry == fixed and schemas.is_valid(retry, schemas.tool_input_ref(tool))


def test_a_scope_that_only_lacks_its_kind_gets_no_call_put_right(registry, tctx, store, fake_ng):
    ran = _stub(registry, "topology")
    outcome = registry.call("topology", tctx, store, fake_ng, {"type": "lan", "subject": {"scope": {"class": "x"}}})
    assert outcome.refusal_code == "malformed_request" and not ran
    assert "subject/scope: 'kind' is a required property" in outcome.refusal.message
    assert RETRY_WITH not in outcome.refusal.detail


def _refuses_with(changes):
    def behave(args):
        raise Refusal("unknown_item", "No object of that kind is named so.", detail={PUT_RIGHT: changes})
    return behave


@pytest.mark.parametrize("args, changes, fixed", [
    ({"scope": {"kind": "vm", "container_ref": "o_1"}, "names": ["web01"]}, {"names": None},
     {"scope": {"kind": "vm", "container_ref": "o_1"}}),
    ({"scope": {"kind": "port", "container_ref": "o_2"}, "names": ["p1"], "count_only": True}, {"names": None},
     {"scope": {"kind": "port", "container_ref": "o_2"}, "count_only": True}),
])
def test_a_tools_put_right_becomes_the_whole_call_when_it_is_valid(registry, tctx, store, fake_ng, args, changes,
                                                                    fixed):
    _stub(registry, "list_objects", _refuses_with(changes))
    detail = registry.call("list_objects", tctx, store, fake_ng, args).refusal.detail
    assert detail[RETRY_WITH] == fixed and PUT_RIGHT not in detail


def test_a_put_right_that_is_not_valid_is_dropped(registry, tctx, store, fake_ng):
    # without its scope the listing is not a call at all
    _stub(registry, "list_objects", _refuses_with({"scope": None}))
    detail = registry.call("list_objects", tctx, store, fake_ng, {"scope": {"kind": "vm"}}).refusal.detail
    assert RETRY_WITH not in detail and PUT_RIGHT not in detail
