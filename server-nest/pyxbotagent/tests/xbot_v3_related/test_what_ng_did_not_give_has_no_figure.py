"""What NG did not give, or a map it did not draw for us, is never a figure of 0 or a parent said to have none."""

from __future__ import annotations

import pytest

from .relworld import RelWorld
from .test_children_counted_per_parent import _datastores
from .test_children_ng_keeps_only_on_maps import ALL_MAP, PATHS, SERVER_MAP, SWITCHES, _fabric
from .test_figures_over_children import _hosts, _offer

ESXI = {"platform": "vmware", "kind": "esxi"}
FAILED_HOST = "esxi-02.production.lab.local"
FIGURES = [{"statistic": "sum"}, {"statistic": "avg"}, {"statistic": "max"}, {"statistic": "min"},
           {"statistic": "sum", "preset": "minus_largest_child", "ratio_to": "cores"},
           {"statistic": "sum", "ratio_to": "cores"}, {"statistic": "count"}]


def _per_host(ctx, store, clock, related, world: RelWorld, **extra):
    vcpu = _offer(ctx, store, clock, world, {"platform": "vmware", "kind": "vm"}, "vcpu")
    if extra.get("ratio_to") == "cores":
        extra["ratio_to"] = _offer(ctx, store, clock, world, ESXI, "cores")
    measured = {} if extra.get("statistic") == "count" else {"measure_ref": vcpu}
    outcome = related(world, {"parent": {"scope": ESXI}, "child_kind": "vm", "statistic": "sum", **measured,
                              **extra})
    assert outcome.ok, outcome.to_json()
    return outcome


@pytest.mark.parametrize("figure", FIGURES)
def test_a_host_whose_vms_ng_did_not_give_has_no_figure_under_any_statistic(ctx, store, clock, related, drafted,
                                                                            figure):
    world = _hosts()
    world.failing.add("esxi-02")
    outcome = _per_host(ctx, store, clock, related, world, **figure)

    row = next(row for row in outcome.answer.rows if row["name"] == FAILED_HOST)
    assert row["not_read"] is True, row
    assert not {"value", "ratio", "headroom", "matching"} & set(row), row
    assert outcome.answer.rows[-1]["name"] == FAILED_HOST
    [claim] = drafted(world, {"kind": "count", "result_refs": [outcome.answer.refs_out.result_ref]})
    assert claim["complete"] is False, claim
    assert f"{FAILED_HOST} no figure (XorMon did not give its VMs)" in claim["text"], claim["text"]
    assert "XorMon did not give the VMs of 1 ESXi, so it has no figure." in claim["text"]
    assert "listed with 0" not in claim["text"]


def test_the_host_with_the_fewest_vcpu_is_never_one_ng_did_not_answer_for(ctx, store, clock, related, drafted):
    world = _hosts()
    world.failing.add("esxi-02")
    outcome = _per_host(ctx, store, clock, related, world, ordering={"direction": "asc", "limit": 1})

    assert [row["name"] for row in outcome.answer.rows] == ["esxi-01.production.lab.local"]
    [claim] = drafted(world, {"kind": "ranking", "result_refs": [outcome.answer.refs_out.result_ref]})
    assert claim["verification"]["passed"], claim
    assert [one["label"] for one in claim["top"]] == ["esxi-01.production.lab.local"]
    assert "XorMon did not give the VMs of 1 ESXi, so it has no figure." in claim["text"], claim["text"]


def test_hosts_none_of_which_ng_gave_the_vms_of_are_refused_by_what_ng_answered(ctx, store, clock, related):
    world = _hosts()
    world.failing.update({"esxi-01", "esxi-02", "esxi-03"})
    vcpu = _offer(ctx, store, clock, world, {"platform": "vmware", "kind": "vm"}, "vcpu")
    outcome = related(world, {"parent": {"scope": ESXI}, "child_kind": "vm", "statistic": "sum", "measure_ref": vcpu})

    refusal = outcome.refusal
    assert refusal is not None and refusal.code == "ng_error", outcome.to_json()
    assert refusal.message.startswith("NG did not give the children of any of the 3 ESXis read"), refusal.message
    assert "never that these have no vm" in refusal.detail["next_step"]


def test_a_map_ng_failed_on_never_leaves_the_switches_said_to_have_no_server(related):
    world = _fabric(PATHS, [])
    world.add("POST", "exporter/topology", body={"type": SERVER_MAP["type"], "format": "json",
                                                 "includeItemIds": True}, error={"status": 503, "body": "NG failed"})
    outcome = related(world, {"parent": {"scope": SWITCHES}, "child_kind": "server", "statistic": "count"},
                      sentence="how many hosts hang off each switch")

    refusal = outcome.refusal
    assert refusal is not None and refusal.code == "ng_error", outcome.to_json()
    assert "the map SAN Switch - Server could not be read" in refusal.message, refusal.message
    assert refusal.detail["maps_not_read"] == [SERVER_MAP["label"]] and refusal.detail["not_known"] == 2


def test_a_list_of_maps_ng_failed_on_never_leaves_the_switches_said_to_have_no_server(related):
    world = _fabric(PATHS, PATHS)
    world.add("GET", "exporter/topology/types", params={"class": "san", "hw_type": "sanbrcd"},
              error={"status": 503, "body": "NG failed"})
    outcome = related(world, {"parent": {"scope": SWITCHES}, "child_kind": "server", "statistic": "count"})

    refusal = outcome.refusal
    assert refusal is not None and refusal.code == "ng_error", outcome.to_json()
    assert "NG did not give the list of their maps, so no map was read" in refusal.message, refusal.message


def test_a_map_ng_failed_on_beside_one_that_links_leaves_the_switch_it_does_not_link_unknown(related, drafted):
    world = _fabric([("sw-1", "srv-1"), ("sw-1", "srv-2")], [])
    world.add("POST", "exporter/topology", body={"type": ALL_MAP["type"], "format": "json", "includeItemIds": True},
              error={"status": 503, "body": "NG failed"})
    outcome = related(world, {"parent": {"scope": SWITCHES}, "child_kind": "server", "statistic": "count"})

    assert outcome.ok, outcome.to_json()
    rows = {row["name"]: row for row in outcome.answer.rows}
    assert rows["san-a-dc1-01"]["children"] == 2 and rows["san-a-dc1-02"].get("not_known") is True, rows
    assert "value" not in rows["san-a-dc1-02"]
    [claim] = drafted(world, {"kind": "count", "result_refs": [outcome.answer.refs_out.result_ref]})
    assert claim["complete"] is False, claim
    assert "XorMon's map SAN All could not be read." in claim["text"], claim["text"]
    assert ("Whether 1 Switch has Servers is not known from XorMon's maps, so it has no figure."
            in claim["text"]), claim["text"]
    assert "listed with 0" not in claim["text"]


def test_map_cells_ng_could_not_check_never_leave_the_switches_said_to_have_no_server(related):
    world = _fabric(PATHS, [])
    world.add("POST", "exporter/configuration", body={"uuids": ["srv-1", "srv-2", "srv-3"], "typed": True,
                                                      "properties": []}, error={"status": 503, "body": "NG failed"})
    outcome = related(world, {"parent": {"scope": SWITCHES}, "child_kind": "server", "statistic": "count"})

    refusal = outcome.refusal
    assert refusal is not None and refusal.code == "unsupported", outcome.to_json()
    assert "3 cells on the paths naming 2 of them could not be checked" in refusal.message, refusal.message


def test_an_average_over_a_host_without_vms_is_said_as_none_computed_never_as_listed_with_0(
        ctx, store, clock, related, drafted):
    world = _hosts()
    world.obj("esxi-04", "esxi-04.production.lab.local", "vmware", "esxi", "virtualization", values={"cores": 40})
    outcome = _per_host(ctx, store, clock, related, world, statistic="avg")

    [claim] = drafted(world, {"kind": "count", "result_refs": [outcome.answer.refs_out.result_ref]})
    assert "esxi-04.production.lab.local no VM." in claim["text"], claim["text"]
    assert "1 ESXi has no VM, so no average is computed for it." in claim["text"]
    assert "listed with 0" not in claim["text"]


def test_counter_a_sum_over_a_host_without_vms_is_0_and_said_as_listed_with_0(ctx, store, clock, related, drafted):
    world = _hosts()
    world.obj("esxi-04", "esxi-04.production.lab.local", "vmware", "esxi", "virtualization", values={"cores": 40})
    outcome = _per_host(ctx, store, clock, related, world)

    [claim] = drafted(world, {"kind": "count", "result_refs": [outcome.answer.refs_out.result_ref]})
    assert claim["complete"] is True, claim
    assert "esxi-04.production.lab.local 0." in claim["text"], claim["text"]
    assert "1 ESXi has no VM and is listed with 0." in claim["text"]


def test_a_datastore_whose_vms_are_all_hidden_is_never_said_to_have_none(related, drafted):
    world = _datastores({"vmfs-01": ["vm-a"], "vmfs-02": []})
    world.hidden["vmfs-02"] = 2
    outcome = related(world, {"parent": {"scope": {"platform": "vmware", "kind": "datastore"}}, "child_kind": "vm",
                              "statistic": "count"})

    [claim] = drafted(world, {"kind": "count", "result_refs": [outcome.answer.refs_out.result_ref]})
    assert "vmfs-02 0 (2 VMs not visible to you)" in claim["text"], claim["text"]
    assert "has no VM" not in claim["text"] and "listed with 0" not in claim["text"]
    assert "2 VMs are not visible to you and are not counted." in claim["text"]
