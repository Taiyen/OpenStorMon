"""Children counted per parent through XorMon's relations: every parent listed, zero included, ties and shares said."""

from __future__ import annotations

from pyxbotagent.core.refs import Order, Recipe, Selection, SelectionOrigin

from .relworld import RelWorld

POWER = {"power": "IBM Power Systems"}
KINDS = {("power", "server"): "Server", ("power", "vm"): "LPAR"}
SERVERS = {"platform": "power", "kind": "server"}


def _frames(counts: dict[str, int]) -> RelWorld:
    """Managed systems with the LPARs XorMon relates below each, every LPAR its own object."""
    world = RelWorld(POWER, KINDS)
    for frame, count in counts.items():
        world.obj(frame, frame, "power", "server", "virtualization")
        for n in range(1, count + 1):
            lpar = world.obj(f"{frame}-lpar-{n}", f"{frame}-lpar-{n:02d}", "power", "vm", "virtualization",
                             parent=frame)
            world.relate(frame, lpar)
    return world


def test_lpars_per_managed_system_list_every_frame_with_its_count(related, drafted):
    world = _frames({"p10-srv-01": 12, "p10-srv-02": 12, "Power10": 8, "p9-new": 0})
    outcome = related(world, {"parent": {"scope": SERVERS}, "child_kind": "vm", "statistic": "count"})

    assert outcome.ok, outcome.to_json()
    answer = outcome.answer
    assert [(row["name"], row["children"]) for row in answer.rows] == [
        ("p10-srv-01", 12), ("p10-srv-02", 12), ("Power10", 8), ("p9-new", 0)]
    [claim] = drafted(world, {"kind": "count", "result_refs": [answer.refs_out.result_ref]})
    assert claim["verification"]["passed"] and claim["count"] == 4 and claim["complete"], claim
    assert claim["text"].startswith("Number of LPARs per Server: p10-srv-01 12; p10-srv-02 12; Power10 8; p9-new 0.")
    assert "p10-srv-01 and p10-srv-02 share the highest, 12 each." in claim["text"]
    assert "32 LPARs in all. 1 Server has no LPAR and is listed with 0." in claim["text"]


VMWARE = {"vmware": "VMware"}
VM_KINDS = {("vmware", "datastore"): "Datastore", ("vmware", "vm"): "VM"}
DATASTORES = {"platform": "vmware", "kind": "datastore"}


def _datastores(vms: dict[str, list[str]], names: dict[str, str] | None = None) -> RelWorld:
    """Datastores with the VMs XorMon relates below each; a VM listed under two datastores is one object under both."""
    world = RelWorld(VMWARE, VM_KINDS)
    for store_name, held in vms.items():
        world.obj(store_name, store_name, "vmware", "datastore", "virtualization")
        for vm in held:
            if vm not in world.objects:
                world.obj(vm, (names or {}).get(vm, vm), "vmware", "vm", "virtualization")
            world.relate(store_name, vm)
    return world


def test_a_vm_on_two_datastores_is_counted_under_each_and_said(related, drafted):
    world = _datastores({"vmfs-01": ["vm-a", "vm-b", "vm-c"], "vmfs-02": ["vm-c", "vm-d"]})
    outcome = related(world, {"parent": {"scope": DATASTORES}, "child_kind": "vm", "statistic": "count"})

    assert [(row["name"], row["children"]) for row in outcome.answer.rows] == [("vmfs-01", 3), ("vmfs-02", 2)]
    [claim] = drafted(world, {"kind": "count", "result_refs": [outcome.answer.refs_out.result_ref]})
    assert "4 VMs in all, each counted once." in claim["text"], claim["text"]
    assert "1 VM lies under more than one Datastore and is counted under each." in claim["text"]


def test_two_vms_wearing_one_name_are_two_children_never_merged_by_name(related):
    world = _datastores({"vmfs-01": ["vm-1", "vm-2", "vm-3"]}, names={"vm-1": "web01", "vm-2": "web01"})
    outcome = related(world, {"parent": {"scope": DATASTORES}, "child_kind": "vm", "statistic": "count"})

    [row] = outcome.answer.rows
    assert row["children"] == 3 and outcome.answer.summary["related"]["children"]["count"] == 3


def test_seventy_parents_are_read_up_to_64_and_the_cut_is_said(related, drafted):
    world = _datastores({f"ds-{n:02d}": [f"vm-{n}"] for n in range(70)})
    outcome = related(world, {"parent": {"scope": DATASTORES}, "child_kind": "vm", "statistic": "count"})

    answer = outcome.answer
    assert answer.summary["related"]["parents"]["read"] == 64 and len(answer.rows) == 20
    assert sum(1 for _method, path, _payload in world.requests if path.startswith("architecture/relations/")) == 64
    [claim] = drafted(world, {"kind": "count", "result_refs": [answer.refs_out.result_ref]})
    assert claim["complete"] is False, claim
    assert "Only the first 64 of the 70 Datastores were read, so the rest are not in it." in claim["text"]


def test_a_parent_whose_children_ng_did_not_give_is_said_and_others_still_answer(related, drafted):
    world = _datastores({"vmfs-01": ["vm-a", "vm-b"], "vmfs-02": ["vm-c"]})
    world.failing.add("vmfs-02")
    world.hidden["vmfs-01"] = 2
    outcome = related(world, {"parent": {"scope": DATASTORES}, "child_kind": "vm", "statistic": "count"})

    rows = {row["name"]: row for row in outcome.answer.rows}
    assert rows["vmfs-01"]["children"] == 2 and rows["vmfs-02"].get("not_read") is True
    [claim] = drafted(world, {"kind": "count", "result_refs": [outcome.answer.refs_out.result_ref]})
    assert claim["complete"] is False
    assert "XorMon did not give the VMs of 1 Datastore, so it has no figure." in claim["text"], claim["text"]
    assert "2 VMs are not visible to you and are not counted." in claim["text"]



def test_an_empty_set_of_parents_is_said_as_that_never_as_zero_children(related, drafted, store, ctx, clock):
    world = _frames({"p10-srv-01": 2})
    empty = Selection(ref=store.allocate_ref(ctx, "s"), recipe=Recipe(tool="list_objects", args={"scope": SERVERS}),
                      item_ids=[], order=Order(label="in the order XorMon listed them"), complete=True, total_count=0,
                      origin=SelectionOrigin(turn_seq=1, operation="tool"), created_at=clock())
    store.put_selection(ctx, empty)
    outcome = related(world, {"parent": {"selection_ref": empty.ref}, "child_kind": "vm", "statistic": "count"})

    assert outcome.ok and outcome.answer.rows == [], outcome.to_json()
    [claim] = drafted(world, {"kind": "count", "result_refs": [outcome.answer.refs_out.result_ref]})
    assert claim["verification"]["passed"] and claim["count"] == 0, claim
    assert claim["text"] == "The set of parents asked holds no object, so no figure per parent was computed."


def test_children_hidden_under_several_parents_are_said_as_at_most_their_sum(related, drafted):
    world = _datastores({"vmfs-01": ["vm-a"], "vmfs-02": ["vm-b"]})
    world.hidden.update({"vmfs-01": 1, "vmfs-02": 2})
    outcome = related(world, {"parent": {"scope": DATASTORES}, "child_kind": "vm", "statistic": "count"})

    assert outcome.answer.summary["related"]["children"]["hidden_at_most"] is True
    assert "up to 3 are not visible to you" in outcome.answer.summary["set_note"]
    [claim] = drafted(world, {"kind": "count", "result_refs": [outcome.answer.refs_out.result_ref]})
    assert "Up to 3 VMs are not visible to you and are not counted." in claim["text"], claim["text"]
