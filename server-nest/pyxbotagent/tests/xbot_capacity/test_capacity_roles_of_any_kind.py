"""Live 11 Oct: NG declares capacity roles for oVirt storage domains, XenServer SRs, ECS buckets and more, and the
capacity table refused every kind but pools and datastores. Its columns are the roles NG declares for the kind;
a kind NG declares none for, with no usual capacity metric either, is refused by name with where to look."""

from __future__ import annotations

from pyxbotagent.testing import tool_ctx
from pyxbotagent.tools.registry import call_tool

from .test_capacity_table import ROLES, world
from .test_capacity_table_review_regressions import _access

OVIRT = {"kind": "storage_domain", "platform": "ovirt", "class_": "virtualization"}


def test_a_storage_domain_is_read_by_the_roles_ng_declares_for_it(fake_ng, run):
    answer = run("read_capacity_table", world(fake_ng, **OVIRT))
    assert [row["total"]["value"] for row in answer.rows] == [3072, 6144]
    assert [row["free"]["value"] for row in answer.rows] == [1024, 2048]
    assert answer.summary["task_complete"]


def test_a_held_set_of_storage_domains_is_read_the_same_way(fake_ng, run):
    args = world(fake_ng, **OVIRT)
    listed = run("list_objects", {"scope": args["scope"]})
    _access(fake_ng, ["id-0", "id-1"])
    answer = run("read_capacity_table", {"selection_ref": listed.refs_out.selection_ref,
                                         **{key: args[key] for key in ("columns", "values", "period")}})
    assert [row["used"]["value"] for row in answer.rows] == [2048, 4096]


def test_a_kind_with_no_role_and_no_usual_metric_is_refused_by_name_with_where_to_look(fake_ng, ctx, store, clock):
    outcome = call_tool("read_capacity_table", tool_ctx(call=ctx, clock=clock), store, fake_ng,
                        world(fake_ng, roles=False, **OVIRT))
    assert not outcome.ok and outcome.refusal_code == "unknown_measure"
    assert outcome.refusal.message == "NG declares no metric of ovirt Storage_Domains as their total, used or free capacity."
    assert ("capabilities with scope {platform: ovirt, kind: storage_domain} and kind_of metrics"
            in outcome.refusal.detail["next_step"])
    assert outcome.refusal.detail["columns"] == ROLES


def test_a_held_set_with_no_role_is_pointed_back_at_itself_never_at_the_whole_kind(fake_ng, run, ctx, store, clock):
    args = world(fake_ng, roles=False, **OVIRT)
    listed = run("list_objects", {"scope": args["scope"]})
    _access(fake_ng, ["id-0", "id-1"])
    held = listed.refs_out.selection_ref
    outcome = call_tool("read_capacity_table", tool_ctx(call=ctx, clock=clock), store, fake_ng,
                        {"selection_ref": held, **{key: args[key] for key in ("columns", "values", "period")}})
    assert not outcome.ok and outcome.refusal_code == "unknown_measure"
    assert f"over selection_ref {held} under the names NG gives it" in outcome.refusal.detail["next_step"]
