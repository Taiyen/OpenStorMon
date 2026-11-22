"""Objects of one name whose parents share a name too are told apart by what NG lists above those parents: a place
the person's sentence names ('port2 under FgT1x', FgT1x above port2's switch) singles one out. The places are read
once per competing object, kept with its ref, and never read for more than a few objects at once."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.core import schemas
from pyxbotagent.testing import StaticCatalog, tool_ctx
from pyxbotagent.tools import identity
from pyxbotagent.tools.registry import call_tool
from pyxbotagent.testing.ng_rows import search_parents

PLACE_READ = {"direction": "ancestry", "depth": identity.ABOVE_DEPTH}


def _search(fake_ng, query: str, rows: list[dict[str, Any]]) -> None:
    fake_ng.add("GET", "architecture/search", params={"search": query, "limit": identity.SEARCH_READ},
                response={"metadata": {"start": 0, "end": 199, "max": max(len(rows) - 1, 0), "page": 0},
                          "items": rows})


def _above(fake_ng, item_id: str, *rows: tuple[str, str, str, str, int]) -> None:
    fake_ng.add("GET", f"architecture/relations/{item_id}", params=PLACE_READ, response={
        "direction": "ancestry", "items": [{"item_id": one, "label": label, "hw_type": platform, "subsystem": kind,
                                            "depth": depth, "is_root": False}
                                           for one, label, platform, kind, depth in rows]})


# two FortiGates, each with a FortiSwitch named Switch01, each switch with a port2
PORTS = {"port-x": ("sw-x", "fgt-x", "FgT1x"), "port-1": ("sw-1", "fgt-1", "FgT1")}


def _ports(fake_ng) -> None:
    rows = [{"item_id": port, "label": "port2", "hw_type": "fortiswitch", "class": "lan", "subsystem": "physical",
             **search_parents("Switch01", switch, kind="device"),
             "parents": [{"item_id": switch, "label": "Switch01", "hw_type": "fortiswitch", "subsystem": "device"}]}
            for port, (switch, _gate, _name) in PORTS.items()]
    _search(fake_ng, "port2", rows)
    for port, (switch, gate, name) in PORTS.items():
        _above(fake_ng, port, (switch, "Switch01", "fortiswitch", "device", 1),
               (gate, name, "fortigate", "device", 2))


# two VMware VMs named db01, each on a host named esx-1, the hosts in two vCenters
VMS = {"vm-east": ("host-east", "vc-east"), "vm-west": ("host-west", "vc-west")}


def _vms(fake_ng) -> None:
    rows = [{"item_id": vm, "label": "db01", "hw_type": "vmware", "class": "virtualization", "subsystem": "vm",
             **search_parents("esx-1", host, kind="esxi")}
            for vm, (host, _vcenter) in VMS.items()]
    _search(fake_ng, "db01", rows)
    for vm, (host, vcenter) in VMS.items():
        _above(fake_ng, vm, (host, "esx-1", "vmware", "esxi", 1), (f"cl-{vcenter}", "Prod", "vmware", "cluster", 2),
               (f"vcenter-{vcenter}", vcenter, "vmware", "vcenter", 3))


@pytest.fixture
def run(ctx, store, fake_ng, clock):
    def call(name: str, args: dict[str, Any], *, sentence: str | None = None):
        outcome = call_tool(name, tool_ctx(call=ctx, sentence=sentence, catalog=StaticCatalog(), clock=clock),
                            store, fake_ng, args)
        schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
        return outcome

    return call


def _placed(fake_ng) -> list[str]:
    return [path for _method, path, payload in fake_ng.requests
            if path.startswith("architecture/relations/") and payload == PLACE_READ]


def _by_item(store, ctx, answer) -> dict[str, Any]:
    return {store.get_object_ref(ctx, one["ref"]).item_id: store.get_object_ref(ctx, one["ref"])
            for one in answer.extras["candidates"]}


@pytest.mark.parametrize(("setup", "query", "sentence", "meant", "word", "above"), [
    (_ports, "port2", "PoE power of port2 under FgT1x right now", "port-x", "FgT1x", ["FgT1x"]),
    (_vms, "db01", "CPU usage of db01 in vc-west today", "vm-west", "vc-west", ["Prod", "vc-west"]),
])
def test_a_place_above_the_parents_singles_out_the_object_it_holds(run, fake_ng, store, ctx, setup, query, sentence,
                                                                    meant, word, above):
    setup(fake_ng)
    answer = run("search_objects", {"query": query}, sentence=sentence).answer
    found = _by_item(store, ctx, answer)
    assert found[meant].status == "determined" and word in found[meant].origin.matched_words
    assert [one.status for item, one in found.items() if item != meant] == ["candidate"]
    # one read per object of the name, and what was read stays with each ref: no second read to name it later
    assert sorted(_placed(fake_ng)) == sorted(f"architecture/relations/{item}" for item in found)
    assert [one.name for one in found[meant].containers] == above


@pytest.mark.parametrize(("setup", "query", "sentence"), [
    (_ports, "port2", "PoE power of port2 right now"),
    (_vms, "db01", "CPU usage of db01 today"),
])
def test_a_sentence_that_names_no_place_leaves_every_object_a_candidate(run, fake_ng, store, ctx, setup, query,
                                                                        sentence):
    setup(fake_ng)
    answer = run("search_objects", {"query": query}, sentence=sentence).answer
    assert {one.status for one in _by_item(store, ctx, answer).values()} == {"candidate"}


def test_more_objects_of_one_name_than_a_few_are_not_read_one_by_one(run, fake_ng, store, ctx):
    count = identity.MAX_ABOVE_READS + 1
    rows = [{"item_id": f"port-{number}", "label": "port2", "hw_type": "fortiswitch", "class": "lan",
             "subsystem": "physical", **search_parents("Switch01", f"sw-{number}", kind="device")}
            for number in range(count)]
    _search(fake_ng, "port2", rows)
    answer = run("search_objects", {"query": "port2"}, sentence="PoE power of port2 under FgT1x").answer
    assert {one.status for one in _by_item(store, ctx, answer).values()} == {"candidate"}
    assert _placed(fake_ng) == []


def test_every_direct_parent_ng_lists_with_a_row_can_single_it_out_without_a_read(run, fake_ng, store, ctx):
    # the row's parent is the same host name; the cluster, another direct parent NG lists, differs
    rows = [{"item_id": vm, "label": "app01", "hw_type": "vmware", "class": "virtualization", "subsystem": "vm",
             **search_parents("esx-1", f"host-{vm}", kind="esxi"),
             "parents": [{"item_id": f"host-{vm}", "label": "esx-1", "hw_type": "vmware", "subsystem": "esxi"},
                         {"item_id": f"cl-{vm}", "label": cluster, "hw_type": "vmware", "subsystem": "cluster"}]}
            for vm, cluster in (("vm-a", "Gold"), ("vm-b", "Silver"))]
    _search(fake_ng, "app01", rows)
    answer = run("search_objects", {"query": "app01"}, sentence="memory of app01 in cluster Silver").answer
    found = _by_item(store, ctx, answer)
    assert found["vm-b"].status == "determined" and "Silver" in found["vm-b"].origin.matched_words
    assert found["vm-a"].status == "candidate"
    assert _placed(fake_ng) == []


# the lab's Veeam job and backup of one name: the job sits right under its VBR, the backup under Backups below it
VEEAM = "Daily-VMware-Dev-57a7b317-veeambr-1"


def _veeam(fake_ng, backup_vbr: str) -> None:
    def parent(item_id: str, label: str, kind: str) -> dict[str, Any]:
        return {"item_id": item_id, "label": label, "hw_type": "veeambr", "subsystem": kind}

    rows = [{"item_id": "vb-job", "label": VEEAM, "hw_type": "veeambr", "class": "backup", "subsystem": "vmbackup",
             "parents": [parent("jobs-1", "Jobs", "jobs_id"), parent("vbr-1", "SIM - veeambr", "device")]},
            {"item_id": "vb-backup", "label": VEEAM, "hw_type": "veeambr", "class": "backup", "subsystem": "backup",
             "parents": [parent("backups-1", "Backups", "backups_id")]}]
    _search(fake_ng, VEEAM, rows)
    _above(fake_ng, "vb-job", ("jobs-1", "Jobs", "veeambr", "jobs_id", 1),
           ("vbr-1", "SIM - veeambr", "veeambr", "device", 1))
    _above(fake_ng, "vb-backup", ("backups-1", "Backups", "veeambr", "backups_id", 1),
           (f"id-{backup_vbr}", backup_vbr, "veeambr", "device", 2))


def test_counterexample_a_parent_beside_the_first_never_picks_an_object_another_of_its_name_sits_under(
        run, fake_ng, store, ctx):
    _veeam(fake_ng, "SIM - veeambr")
    answer = run("search_objects", {"query": VEEAM}, sentence=f"show {VEEAM} on SIM - veeambr").answer
    found = _by_item(store, ctx, answer)
    assert {item_id: one.status for item_id, one in found.items()} == {"vb-job": "candidate",
                                                                       "vb-backup": "candidate"}
    assert sorted(_placed(fake_ng)) == ["architecture/relations/vb-backup", "architecture/relations/vb-job"]


def test_a_parent_beside_the_first_picks_its_object_once_the_others_are_read_elsewhere(run, fake_ng, store, ctx):
    _veeam(fake_ng, "SIM - veeambr - 2")
    answer = run("search_objects", {"query": VEEAM}, sentence=f"show {VEEAM} on SIM - veeambr").answer
    found = _by_item(store, ctx, answer)
    assert found["vb-job"].status == "determined" and "SIM - veeambr" in found["vb-job"].origin.matched_words
    assert found["vb-backup"].status == "candidate"


def test_ng_not_answering_where_they_are_leaves_them_candidates(run, fake_ng, store, ctx):
    rows = [{"item_id": port, "label": "port2", "hw_type": "fortiswitch", "class": "lan", "subsystem": "physical",
             **search_parents("Switch01", switch, kind="device")}
            for port, (switch, _gate, _name) in PORTS.items()]
    _search(fake_ng, "port2", rows)
    for port in PORTS:
        fake_ng.add("GET", f"architecture/relations/{port}", params=PLACE_READ,
                    error={"status": 502, "kind": "status", "body": "Bad Gateway"})
    answer = run("search_objects", {"query": "port2"}, sentence="PoE power of port2 under FgT1x").answer
    found = _by_item(store, ctx, answer)
    assert {one.status for one in found.values()} == {"candidate"}
    assert all(one.containers is None for one in found.values())


def test_what_is_above_leaves_out_the_parent_and_what_ng_lists_more_than_once(fake_ng):
    _above(fake_ng, "vm-1", ("host-1", "esx-1", "vmware", "esxi", 1), ("ds-1", "ds-1", "vmware", "datastore", 1),
           ("ds-2", "ds-2", "vmware", "datastore", 1), ("cl-1", "Prod", "vmware", "cluster", 2),
           ("vc-1", "vc-east", "vmware", "vcenter", 3))
    found = identity.read_above(fake_ng, "vm-1", "host-1")
    assert [(one.name, one.kind, one.platform) for one in found] == [("Prod", "cluster", "vmware"),
                                                                      ("vc-east", "vcenter", "vmware")]
    # a parent on another platform keeps its own (a FortiGate above a FortiSwitch)
    _above(fake_ng, "port-x", ("sw-x", "Switch01", "fortiswitch", "device", 1),
           ("fgt-x", "FgT1x", "fortigate", "device", 2))
    [gate] = identity.read_above(fake_ng, "port-x", "sw-x")
    assert (gate.name, gate.platform) == ("FgT1x", "fortigate")


def _twins(fake_ng, above: dict[str, list[tuple[str, str, str, str, int, bool]] | None]) -> None:
    """Two VMs named db01 on hosts named esx-1, with what NG lists above each: (id, name, platform, kind, depth,
    is_root); None when NG does not answer."""
    rows = [{"item_id": vm, "label": "db01", "hw_type": "vmware", "class": "virtualization", "subsystem": "vm",
             **search_parents("esx-1", f"host-{vm}", kind="esxi")} for vm in above]
    _search(fake_ng, "db01", rows)
    for vm, levels in above.items():
        if levels is None:
            fake_ng.add("GET", f"architecture/relations/{vm}", params=PLACE_READ,
                        error={"status": 502, "kind": "status", "body": "Bad Gateway"})
            continue
        fake_ng.add("GET", f"architecture/relations/{vm}", params=PLACE_READ, response={
            "direction": "ancestry", "depth_max": identity.ABOVE_DEPTH,
            "items": [{"item_id": one, "label": label, "hw_type": platform, "subsystem": kind, "depth": depth,
                       "is_root": root} for one, label, platform, kind, depth, root in levels]})


def _host(vm: str) -> tuple[str, str, str, str, int, bool]:
    return f"host-{vm}", "esx-1", "vmware", "esxi", 1, False


@pytest.mark.parametrize(("cluster", "sentence", "catalog"), [
    ("Cluster", "which cluster is db01 in", StaticCatalog()),  # NG's own key of the kind
    ("Storage", "storage of db01", StaticCatalog(kind_words={"storage": [("vmware", "datastore")]})),
    ("VMware", "db01 in vmware", StaticCatalog()),  # NG's key of the platform
])
def test_a_kind_or_platform_word_is_never_read_as_the_name_of_a_place(fake_ng, store, ctx, clock, cluster, sentence,
                                                                       catalog):
    _twins(fake_ng, {vm: [_host(vm), (f"cl-{vm}", name, "vmware", "cluster", 2, False),
                          (f"vc-{vm}", "vc-east", "vmware", "vcenter", 3, True)]
                     for vm, name in (("vm-a", cluster), ("vm-b", "Prod"))})
    outcome = call_tool("search_objects", tool_ctx(call=ctx, sentence=sentence, catalog=catalog, clock=clock), store,
                        fake_ng, {"query": "db01"})
    assert {one.status for one in _by_item(store, ctx, outcome.answer).values()} == {"candidate"}


def test_a_place_past_the_depth_read_leaves_both_candidates(run, fake_ng, store, ctx):
    # both are in vc-east; vm-b's vCenter sits one level deeper (a resource pool), past what one read covers
    _twins(fake_ng, {"vm-a": [_host("vm-a"), ("cl-a", "Prod", "vmware", "cluster", 2, False),
                              ("vc-a", "vc-east", "vmware", "vcenter", 3, True)],
                     "vm-b": [_host("vm-b"), ("rp-b", "Pool", "vmware", "resource_pool", 2, False),
                              ("cl-b", "Prod", "vmware", "cluster", 3, False)]})
    answer = run("search_objects", {"query": "db01"}, sentence="CPU of db01 in vc-east").answer
    assert {one.status for one in _by_item(store, ctx, answer).values()} == {"candidate"}


def test_a_place_singles_one_out_when_the_other_read_reached_its_roots(run, fake_ng, store, ctx):
    _twins(fake_ng, {"vm-a": [_host("vm-a"), ("rp-a", "Pool", "vmware", "resource_pool", 2, False),
                              ("cl-a", "Prod", "vmware", "cluster", 3, False)],
                     "vm-b": [_host("vm-b"), ("vc-b", "vc-west", "vmware", "vcenter", 2, True)]})
    answer = run("search_objects", {"query": "db01"}, sentence="CPU of db01 in Prod").answer
    found = _by_item(store, ctx, answer)
    assert found["vm-a"].status == "determined" and "Prod" in found["vm-a"].origin.matched_words
    assert found["vm-b"].status == "candidate"


def test_a_place_does_not_single_one_out_when_ng_did_not_answer_for_the_other(run, fake_ng, store, ctx):
    _twins(fake_ng, {"vm-a": [_host("vm-a"), ("vc-a", "vc-east", "vmware", "vcenter", 2, True)], "vm-b": None})
    answer = run("search_objects", {"query": "db01"}, sentence="CPU of db01 in vc-east").answer
    assert {one.status for one in _by_item(store, ctx, answer).values()} == {"candidate"}
