"""A state read over one platform of a family keeps the sibling it left out with its stored result, and the answer
resting on it names the sibling."""

from __future__ import annotations

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.testing import StaticCatalog, tool_ctx
from pyxbotagent.tools import state  # noqa: F401 - registers the tools
from pyxbotagent.tools.registry import call_tool

TODAY = {"kind": "calendar", "calendar": "today"}
TODAY_FROM, TODAY_TO = "2026-09-23T22:00:00.000Z", "2026-09-24T08:00:00.000Z"
#: Not a real family: two platforms of this estate that record the same kind stand in for one.
FAMILY = StaticCatalog(families={"virtualization": ["vmware", "hyperv"]})


def _hyperv_vms(fake_ng, count: int) -> None:
    """NG's count of the sibling's VMs, which decides whether an answer names the sibling."""
    fake_ng.add("POST", "architecture/items", body={"subject": {"hw_type": "hyperv", "subsystem": "vm"},
                                                    "count": True}, response={"count": count})


def test_alert_events_over_one_platform_of_a_family_keep_and_say_the_sibling(ctx, store, fake_ng, clock, estate):
    estate.architecture()
    _hyperv_vms(fake_ng, 2)
    fake_ng.add("GET", "alerting/events", params={"from": TODAY_FROM, "to": TODAY_TO, "subsystem": "vm",
                                                  "hw_type": "vmware", "count": True},
                response={"from": TODAY_FROM, "to": TODAY_TO, "count": 3})
    outcome = call_tool("alert_events", tool_ctx(call=ctx, catalog=FAMILY, clock=clock), store, fake_ng,
                        {"period": TODAY, "count_only": True,
                         "subject": {"scope": {"kind": "vm", "platform": "vmware"}}})
    assert outcome.ok, outcome.to_json()
    ref = outcome.answer.refs_out.result_ref
    result = store.get_result(ctx, ref)
    schemas.validate(result.to_json(), "result#/$defs/Result")
    assert [(one.platform, one.name) for one in result.also_platforms] == [("hyperv", "Hyper-V")]

    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=FAMILY, fresh_results={ref})
    message = build_message(compose_answer([{"kind": "count", "result_refs": [ref]}], env), thread_id=ctx.thread_id,
                            turn_seq=1, created_at=clock(), trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message")
    notes = [badge["text"] for block in message["blocks"] for badge in block["badges"]]
    assert any(note.endswith("on Hyper-V (another platform of the same family) are not in this answer.")
               for note in notes), notes


def test_a_state_read_over_a_listed_set_of_one_platform_keeps_the_sibling(ctx, store, fake_ng, clock, estate):
    estate.architecture()
    _hyperv_vms(fake_ng, 2)
    fake_ng.add("POST", "architecture/items", body={"subject": {"subsystem": "vm", "hw_type": "vmware"}, "page": 1,
                                                    "limit": 1000},
                response={"count": 2, "page": 1, "limit": 1000,
                          "items": [{"item_id": one, "label": f"vm-{one}", "hw_type": "vmware", "subsystem": "vm",
                                     "parent": "esx-a"} for one in ("i-1", "i-2")]})
    tctx = tool_ctx(call=ctx, catalog=FAMILY, clock=clock)
    listed = call_tool("list_objects", tctx, store, fake_ng, {"scope": {"platform": "vmware", "kind": "vm"}})
    assert listed.ok, listed.to_json()
    fake_ng.add("GET", "alerting/events", params={"from": TODAY_FROM, "to": TODAY_TO, "subsystem": "vm",
                                                  "hw_type": "vmware", "page": 1, "limit": 1000},
                response={"from": TODAY_FROM, "to": TODAY_TO, "count": 0, "page": 1, "limit": 1000, "events": []})
    outcome = call_tool("alert_events", tctx, store, fake_ng,
                        {"period": TODAY, "subject": {"selection_ref": listed.answer.refs_out.selection_ref}})
    assert outcome.ok, outcome.to_json()
    assert [one.platform for one in outcome.answer.also_platforms] == ["hyperv"]
    result = store.get_result(ctx, outcome.answer.refs_out.result_ref)
    assert [one.platform for one in result.also_platforms] == ["hyperv"]


def test_counterexample_a_sibling_with_no_vm_is_not_kept_with_the_state_read(ctx, store, fake_ng, clock, estate):
    estate.architecture()
    _hyperv_vms(fake_ng, 0)
    fake_ng.add("GET", "alerting/events", params={"from": TODAY_FROM, "to": TODAY_TO, "subsystem": "vm",
                                                  "hw_type": "vmware", "count": True},
                response={"from": TODAY_FROM, "to": TODAY_TO, "count": 3})
    outcome = call_tool("alert_events", tool_ctx(call=ctx, catalog=FAMILY, clock=clock), store, fake_ng,
                        {"period": TODAY, "count_only": True,
                         "subject": {"scope": {"kind": "vm", "platform": "vmware"}}})
    assert outcome.ok, outcome.to_json()
    assert store.get_result(ctx, outcome.answer.refs_out.result_ref).also_platforms == []
