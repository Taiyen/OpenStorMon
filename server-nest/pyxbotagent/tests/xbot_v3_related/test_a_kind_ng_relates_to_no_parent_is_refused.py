"""A kind NG relates to none of the parents, nor links on their maps, is refused as relations does, never as 0 each."""

from __future__ import annotations

from pyxbotagent.testing import StaticCatalog, tool_ctx
from pyxbotagent.tools.registry import call_tool

from .test_children_counted_per_parent import _datastores
from .test_children_ng_keeps_only_on_maps import SWITCHES, _fabric
from .test_figures_over_children import _hosts

ESXI = {"platform": "vmware", "kind": "esxi"}


def test_servers_no_switch_links_are_refused_as_relations_refuses_one_switch(related, ctx, store, clock):
    world = _fabric([], [])
    switch = world.hold(store, ctx, "sw-1")
    single = call_tool("relations", tool_ctx(call=ctx, catalog=StaticCatalog(), clock=clock), store, world,
                       {"object_ref": switch.ref, "direction": "children", "kind": "server"})
    outcome = related(world, {"parent": {"scope": SWITCHES}, "child_kind": "server", "statistic": "count"},
                      sentence="how many hosts hang off each switch")

    assert single.refusal is not None and single.refusal.code == "unsupported", single.to_json()
    refusal = outcome.refusal
    assert refusal is not None and refusal.code == "unsupported", outcome.to_json()
    assert refusal.message.startswith("NG's relations relate no object of kind 'server' below any of the 2 Switches "
                                      "read (san-a-dc1-01 and san-a-dc1-02); the paths of NG's maps SAN Switch - "
                                      "Server and SAN All that name them hold no object of kind 'server'."), \
        refusal.message
    assert refusal.detail["why"] == "kind_related_to_none"
    assert "never that these have no server" in refusal.detail["next_step"]


def test_a_kind_no_host_has_names_the_kinds_ng_relates_below_them(related):
    world = _hosts()
    world.obj("ds-1", "ds-1", "vmware", "datastore", "virtualization")
    outcome = related(world, {"parent": {"scope": ESXI}, "child_kind": "datastore", "statistic": "count"},
                      sentence="how many datastores does each host have")

    refusal = outcome.refusal
    assert refusal is not None and refusal.code == "unsupported", outcome.to_json()
    assert "NG draws no map for them." in refusal.message, refusal.message
    assert refusal.message.endswith("Below them NG relates 10 of kind vm."), refusal.message
    assert refusal.detail["available_kinds"] == [{"kind": "vm", "count": 10}]
    assert "send the call again with it" in refusal.detail["next_step"]


def test_counter_a_datastore_without_vms_beside_one_with_them_is_listed_with_0(related, drafted):
    world = _datastores({"vmfs-01": ["vm-a"], "vmfs-02": []})
    outcome = related(world, {"parent": {"scope": {"platform": "vmware", "kind": "datastore"}}, "child_kind": "vm",
                              "statistic": "count"})

    assert outcome.ok, outcome.to_json()
    [claim] = drafted(world, {"kind": "count", "result_refs": [outcome.answer.refs_out.result_ref]})
    assert claim["verification"]["passed"] and claim["complete"], claim
    assert "1 Datastore has no VM and is listed with 0." in claim["text"], claim["text"]
