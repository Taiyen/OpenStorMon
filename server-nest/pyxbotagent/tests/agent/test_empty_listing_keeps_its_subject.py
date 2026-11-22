"""An empty listing is said in the person's words and keeps its subject: the tag, the custom group, what its own
arguments narrowed it to, or - when the listing has none of its own - what the same tool could not find a moment
before."""

from __future__ import annotations

import json
from typing import Any

import pytest

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.compose.base import SeenRefusal
from pyxbotagent.compose.display import NO_NAMES, DisplayNames
from pyxbotagent.core import schemas
from pyxbotagent.testing import StaticCatalog, tool_ctx
from pyxbotagent.tools import identity, relations, state  # noqa: F401 - registers the tools
from pyxbotagent.tools.registry import call_tool


@pytest.fixture
def run(ctx, store, fake_ng, clock):
    def call(name: str, args: dict[str, Any]):
        return call_tool(name, tool_ctx(call=ctx, catalog=StaticCatalog(), clock=clock), store, fake_ng, args)

    return call


def _said(store, ctx, clock, fake_ng, ref: str, refusals: list[SeenRefusal] = (),
          names: DisplayNames = NO_NAMES) -> dict[str, Any]:
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     refusals=list(refusals), fresh_results={ref}, names=names)
    composed = compose_answer([{"kind": "absence", "result_refs": [ref]}], env)
    message = build_message(composed, thread_id=ctx.thread_id, turn_seq=1, created_at=clock(), trace=[], usage=None,
                            turn_ms=0)
    assert not schemas.errors(message, "message")
    [claim] = message["claims"]
    assert claim["verification"]["passed"], claim
    assert "returned" not in json.dumps(message["blocks"])
    return claim


def test_a_tag_nobody_can_see_then_an_empty_list_of_tags_is_said_as_both(run, store, ctx, clock, fake_ng):
    fake_ng.add("GET", "tags", response=[])
    refused = run("tags", {"op": "items", "tag": "Production"}).refusal
    assert refused.code == "unknown_item"
    listed = run("tags", {"op": "list"}).answer
    seen = SeenRefusal.of("tags", refused.code, refused.message, detail=refused.detail)
    claim = _said(store, ctx, clock, fake_ng, listed.refs_out.result_ref, [seen])
    assert claim["text"] == "No tag named 'Production' is visible to you. XorMon shows you no tags."


def test_an_empty_list_without_a_refusal_before_it_is_said_alone(run, store, ctx, clock, fake_ng):
    fake_ng.add("GET", "tags/categories", response=[])
    listed = run("tags", {"op": "categories"}).answer
    assert _said(store, ctx, clock, fake_ng, listed.refs_out.result_ref)["text"] == "XorMon shows you no tag categories."


def test_an_empty_tag_and_an_empty_custom_group_are_named(run, store, ctx, clock, fake_ng):
    fake_ng.add("GET", "tags", response=[{"tag_id": "t-3", "label": "gold", "category": None}])
    fake_ng.add("GET", "tags/t-3/items", response={"items": []})
    tagged = run("tags", {"op": "items", "tag": "gold"}).answer
    assert _said(store, ctx, clock, fake_ng, tagged.refs_out.result_ref)["text"] == "Nothing carries the tag gold."
    fake_ng.add("GET", "custom_groups", response=[{"custom_group_id": "g-1", "label": "SOR"}])
    fake_ng.add("GET", "custom_groups/g-1/items", response={"items": []})
    members = run("custom_groups", {"op": "members", "group": "SOR"}).answer
    assert _said(store, ctx, clock, fake_ng, members.refs_out.result_ref)["text"] == \
        "The custom group SOR has no members."


def test_counterexample_a_listing_narrowed_by_its_own_words_is_never_said_as_none_at_all(run, store, ctx, clock,
                                                                                        fake_ng):
    fake_ng.add("GET", "custom_groups", response=[{"custom_group_id": "g-1", "label": "SOR"}])
    named = run("custom_groups", {"op": "list", "group": "Backups"}).answer
    claim = _said(store, ctx, clock, fake_ng, named.refs_out.result_ref)
    assert "XorMon shows you no custom groups" not in claim["text"]
    assert claim["text"] == 'XorMon shows you no custom group named "Backups".'


def _devices(subject: dict) -> tuple:
    """XorMon's device listing narrowed by XorMon to the subject, answering none."""
    return ("POST", "architecture/items", {"subject": {"devices": True, **subject}, "page": 1, "limit": 1000},
            {"count": 0, "items": []})


REPORT = {"report_id": "rep-1", "label": "Daily capacity", "disabled": False, "schedule": "daily"}
ALERT_GROUP = {"alerting_group_id": "ag-7", "label": "Ping", "alertType": "metric", "class": "storage",
               "hw_type": "customip", "subsystem": "device", "disabled": False, "alerts": []}


@pytest.mark.parametrize(("tool", "args", "ng", "said"), [
    ("reports", {"op": "list", "report": "Weekly SLA"}, [("reports", [REPORT])],
     'XorMon shows you no scheduled report named "Weekly SLA".'),
    ("reports", {"op": "mail_groups", "report": "Ops"},
     [("reports/mail-groups", [{"mail_group_id": "mg-1", "label": "Storage team", "mails_count": 2}])],
     'XorMon shows you no mail group named "Ops".'),
    # the group asked by its id is said by the name NG gave it
    ("alert_rules", {"group": "ag-7"}, [("alerting/groups", {"message": "ok", "data": [ALERT_GROUP]}),
                                        ("alerting/alerts/ag-7", {"message": "ok", "data": []})],
     "XorMon shows you no alert rules in the alert group Ping."),
    ("devices", {"platform": "hyperv"}, [_devices({"hw_type": "hyperv"})], "XorMon lists no monitored devices on Hyper-V."),
    ("devices", {"class": "virtualization"}, [_devices({"class": "virtualization"})],
     "XorMon lists no monitored devices in the Virtualization class."),
    # a platform names its own class, so the class is not said beside it
    ("devices", {"class": "virtualization", "platform": "vmware"},
     [_devices({"class": "virtualization", "hw_type": "vmware"})], "XorMon lists no monitored devices on VMware."),
])
def test_an_empty_listing_narrowed_by_its_own_words_says_what_it_was_narrowed_to(run, store, ctx, clock, fake_ng,
                                                                                  tool, args, ng, said):
    for one in ng:
        if len(one) == 2:
            fake_ng.add("GET", one[0], response=one[1])
        else:
            fake_ng.add(one[0], one[1], body=one[2], response=one[3])
    answer = run(tool, args).answer
    names = DisplayNames(classes={"virtualization": "Virtualization"},
                         platforms={"vmware": "VMware", "hyperv": "Hyper-V"})
    claim = _said(store, ctx, clock, fake_ng, answer.refs_out.result_ref, names=names)
    assert claim["text"] == said
    assert "these filters" not in claim["text"]


def test_a_narrowed_listing_after_a_refusal_of_the_same_name_says_it_once(run, store, ctx, clock, fake_ng):
    fake_ng.add("GET", "custom_groups", response=[{"custom_group_id": "g-1", "label": "SOR"}])
    refused = run("custom_groups", {"op": "members", "group": "Backups"}).refusal
    assert refused.code == "unknown_item"
    named = run("custom_groups", {"op": "list", "group": "Backups"}).answer
    seen = SeenRefusal.of("custom_groups", refused.code, refused.message, detail=refused.detail)
    claim = _said(store, ctx, clock, fake_ng, named.refs_out.result_ref, [seen])
    assert claim["text"] == 'XorMon shows you no custom group named "Backups".'
