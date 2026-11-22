"""Relation tools: a missing kind or hidden object never silently reads as "nothing there"."""

from __future__ import annotations

from typing import Any

from pyxbotagent.compose.tables import page_of
from pyxbotagent.core import schemas
from pyxbotagent.tools import relations as rel
from pyxbotagent.tools.registry import REGISTRY

RELATION_TOOLS = ("relations", "topology", "list_topology_types", "custom_groups", "tags", "reports")


def relation_draft(subject_ref: str, result_ref: str, relation: str, row: dict[str, Any]) -> dict[str, Any]:
    return {"kind": "relation", "subject": {"object_refs": [subject_ref], "selection_ref": None},
            "result_refs": [result_ref], "relation": relation, "row": row}


def test_the_six_tools_are_registered_under_their_signatures():
    for name in RELATION_TOOLS:
        assert name in REGISTRY and name in schemas.tool_names()


def test_children_come_back_as_a_selection_with_refs_related_to_the_object(run, estate, store, ctx):
    switch = estate.hold("id-sw1", "sw01", "sanbrcd", "switch")
    ports = [estate.related(f"id-p{n}", f"port{n}", "sanbrcd", "sanport") for n in range(1, 4)]
    estate.relations("id-sw1", {"direction": "children"}, ports + [estate.related("id-f1", "fab-a", "sanbrcd",
                                                                                  "fabric")])
    outcome = run("relations", {"object_ref": switch.ref, "direction": "children"})

    answer = outcome.answer
    assert answer.extras == {"available_kinds": [{"kind": "sanport", "count": 3}, {"kind": "fabric", "count": 1}]}
    assert answer.summary["rows_are"] == "child" and answer.summary["count"] == 4
    selection = store.get_selection(ctx, answer.refs_out.selection_ref)
    assert selection.item_ids == ["id-p1", "id-p2", "id-p3", "id-f1"] and selection.complete
    first = store.get_object_ref(ctx, answer.rows[0]["object_ref"])
    assert (first.item_id, first.origin.how, first.origin.from_ref, first.verified_by) == (
        "id-p1", "relation_of", switch.ref, "relation")
    assert first.parent.item_id == "id-sw1"
    assert store.get_result(ctx, answer.refs_out.result_ref).shape == "relations"
    assert "item_id" not in answer.rows[0]
    stored = store.read_result_data(ctx, answer.refs_out.result_ref)
    assert (stored[0]["object_ref"], stored[0]["item_id"]) == (first.ref, "id-p1")


def test_a_relation_claim_finds_the_other_end_by_the_object_ref_the_model_read(run, estate, compose):
    switch = estate.hold("id-sw1", "sw01", "sanbrcd", "switch")
    estate.relations("id-sw1", {"direction": "children"},
                     [estate.related("id-p1", "port1", "sanbrcd", "sanport"),
                      estate.related("id-p2", "port2", "sanbrcd", "sanport")])
    answer = run("relations", {"object_ref": switch.ref, "direction": "children"}).answer
    port2 = answer.rows[1]["object_ref"]

    [claim] = compose(relation_draft(switch.ref, answer.refs_out.result_ref, "child", {"object_ref": port2}),
                      fresh=[answer.refs_out.result_ref])
    assert claim["verification"]["passed"], claim
    assert claim["text"] == "port2 (sanport) is a child of sw01." and claim["to_ref"] == port2


def test_a_kind_the_object_does_not_have_is_refused_with_the_kinds_it_has(run, estate):
    switch = estate.architecture().hold("id-sw1", "sw01", "sanbrcd", "switch")
    estate.relations("id-sw1", {"direction": "children", "kind": "esxi"}, [])
    estate.relations("id-sw1", {"direction": "children"},
                     [estate.related(f"id-p{n}", f"port{n}", "sanbrcd", "sanport") for n in range(1, 49)]
                     + [estate.related("id-f1", "fab-a", "sanbrcd", "fabric")])
    outcome = run("relations", {"object_ref": switch.ref, "direction": "children", "kind": "esxi"})

    assert outcome.refusal.code == "unknown_scope_value"
    assert "sanport (48), fabric (1)" in outcome.refusal.message
    assert outcome.refusal.detail["available_kinds"] == [{"kind": "sanport", "count": 48},
                                                         {"kind": "fabric", "count": 1}]
    # re-read without the kind filter only because the requested kind came back empty
    assert estate.paths().count("architecture/relations/id-sw1") == 2


def test_a_kind_word_nobody_records_is_refused_before_relations_are_read(run, estate):
    switch = estate.architecture().hold("id-sw1", "sw01", "sanbrcd", "switch")
    outcome = run("relations", {"object_ref": switch.ref, "direction": "children", "kind": "port"})
    assert outcome.refusal.code == "unknown_scope_value"
    assert {"platform": "sanbrcd", "kind": "sanport", "label": "Ports", "from": "catalog"} in outcome.refusal.detail[
        "kinds_like"]
    assert "architecture/relations/id-sw1" not in estate.paths()


def test_a_kind_hidden_from_the_caller_is_not_refused_but_said_incomplete(run, estate, store, ctx):
    host = estate.architecture().hold("id-h1", "esx01", "vmware", "esxi")
    estate.relations("id-h1", {"direction": "children", "kind": "vm"}, [], hidden=2)
    outcome = run("relations", {"object_ref": host.ref, "direction": "children", "kind": "vm"})

    answer = outcome.answer
    assert answer.coverage.items_dropped.acl == 2
    assert answer.empty.does_not_mean == ["the object is unknown"]
    assert not store.get_selection(ctx, answer.refs_out.selection_ref).complete
    assert "not visible to you" in answer.page.note


def test_objects_of_other_kinds_hidden_from_the_caller_leave_the_answer_about_one_kind_whole(run, estate, store,
                                                                                            ctx):
    # NG narrows to the kind before hiding anything, so 0 of kind vm is a true absence
    host = estate.architecture().hold("id-h1", "esx01", "vmware", "esxi")
    estate.relations("id-h1", {"direction": "children", "kind": "vm"}, [])
    estate.relations("id-h1", {"direction": "children"}, [], hidden=3)
    answer = run("relations", {"object_ref": host.ref, "direction": "children", "kind": "vm"}).answer

    assert answer.coverage is None and answer.summary["count"] == 0
    assert answer.summary["hidden_other_kinds"] == 3 and "hidden" not in answer.summary
    assert answer.empty.statement == "No related object was returned for this object in this direction."
    assert store.get_selection(ctx, answer.refs_out.selection_ref).complete
    assert any("3 objects among its children that are not visible to you; none of them is of kind 'vm'" in note
               for note in answer.notes)


def test_nothing_in_a_direction_is_an_empty_answer_with_its_meaning(run, estate, store, ctx):
    vcenter = estate.hold("id-vc", "vc01", "vmware", "cluster")
    estate.relations("id-vc", {"direction": "parents"}, [])
    outcome = run("relations", {"object_ref": vcenter.ref, "direction": "parents", "depth": 3})

    answer = outcome.answer
    assert answer.empty.statement == "No related object was returned for this object in this direction."
    assert answer.extras == {"available_kinds": []}
    assert any("ancestry only" in note for note in answer.notes)
    selection = store.get_selection(ctx, answer.refs_out.selection_ref)
    assert selection.item_ids == [] and selection.complete


def test_an_object_gone_from_ng_is_an_unknown_item(run, estate):
    vm = estate.hold("id-gone", "old01", "vmware", "vm")
    estate.ng.add("GET", "architecture/relations/id-gone", params={"direction": "parents"},
                  error={"status": 404, "body": "not found"})
    assert run("relations", {"object_ref": vm.ref, "direction": "parents"}).refusal.code == "unknown_item"


MAP_BODY = {"type": "vmware-vm-topology", "format": "json", "includeItemIds": True}
VMWARE_TYPES = [{"type": "vmware-vm-topology", "label": "VM - Storage"},
                {"type": "vmware-esxi-topology", "label": "ESXi - SAN Switch"}]


def _chain(vm: str, vm_id: str, datastore: str, datastore_id: str) -> dict[str, str]:
    return {"vCenter": "vc01", "vCenter ID": "id-vc", "Cluster Item": vm, "Cluster Item ID": vm_id,
            "Datastore": datastore, "Datastore ID": datastore_id}


def _typed(item_id: str, name: str, kind: str) -> dict[str, str]:
    return {"item_id": item_id, "label": name, "hw_type": "vmware", "subsystem": kind}


def _lookup(estate, ids: list[str], *, rows=None, error=None) -> None:
    estate.ng.add("POST", "exporter/configuration", body={"uuids": ids, "typed": True, "properties": []},
                  response=rows, error=error)


def test_one_object_narrows_the_map_by_id_and_the_far_ends_become_a_selection(run, estate, store, ctx):
    vm = estate.hold("id-vm1", "app01", "vmware", "vm")
    estate.ng.add("GET", "exporter/topology/types", params={"class": "virtualization", "hw_type": "vmware"},
                  response=VMWARE_TYPES)
    estate.ng.add("POST", "exporter/topology", body={**MAP_BODY, "row_item_id": "id-vm1"},
                  response=[_chain("app01", "id-vm1", "ds-a", "id-ds-a"), _chain("app01", "id-vm1", "ds-b", "id-ds-b")])
    _lookup(estate, ["id-vc"], rows=[_typed("id-vc", "vc01", "vcenter")])
    _lookup(estate, ["id-ds-a", "id-ds-b"], rows=[_typed("id-ds-a", "ds-a", "datastore"),
                                                  _typed("id-ds-b", "ds-b", "datastore")])
    outcome = run("topology", {"type": "vmware-vm-topology", "subject": {"object_ref": vm.ref}})

    answer = outcome.answer
    assert answer.extras == {"chains": 2}
    assert answer.summary["reads"] == rel.TOPOLOGY_SAYS and answer.window is None
    assert answer.summary["columns"] == ["vCenter", "Cluster Item", "Datastore"]
    assert answer.summary["label"] == "VM - Storage"
    hops = answer.rows[0]["hops"]
    assert [hop["name"] for hop in hops] == ["vc01", "app01", "ds-a"]
    assert hops[1]["object_ref"] == vm.ref and "item_id" not in hops[1]
    selection = store.get_selection(ctx, answer.refs_out.selection_ref)
    assert selection.item_ids == ["id-ds-a", "id-ds-b"] and selection.complete
    ds = store.get_object_ref(ctx, hops[2]["object_ref"])
    assert (ds.item_id, ds.kind, ds.origin.how, ds.origin.from_ref) == ("id-ds-a", "datastore", "relation_of", vm.ref)
    # stored as a table: one row per path, one cell per level
    [first, _second] = store.read_result_data(ctx, answer.refs_out.result_ref)
    assert first == {"chain": 1, "level_1": {"text": "vc01", "item_id": "id-vc"},
                     "level_2": {"text": "app01", "item_id": "id-vm1", "object_ref": vm.ref},
                     "level_3": {"text": "ds-a", "item_id": "id-ds-a", "object_ref": ds.ref}}


def test_a_map_is_its_table_and_a_page_of_it_serves_the_same_cells(run, estate, store, ctx):
    vcenter = estate.hold("id-vc", "vc01", "vmware", "vcenter")
    estate.ng.add("GET", "exporter/topology/types", params={"class": "virtualization", "hw_type": "vmware"},
                  response=VMWARE_TYPES)
    estate.ng.add("POST", "exporter/topology", body={**MAP_BODY, "row_item_id": "id-vc"},
                  response=[_chain("app01", "id-vm1", "ds-a", "id-ds-a")])
    _lookup(estate, ["id-vm1"], rows=[_typed("id-vm1", "app01", "vm")])
    _lookup(estate, ["id-ds-a"], rows=[_typed("id-ds-a", "ds-a", "datastore")])
    answer = run("topology", {"type": "vmware-vm-topology", "subject": {"object_ref": vcenter.ref}}).answer
    ref = answer.refs_out.result_ref

    page = page_of(store.get_result(ctx, ref), store.read_result_data(ctx, ref), access_checked_at=0)
    assert page["total"] == 1
    assert [column["label"] for column in page["columns"]] == ["vCenter", "Cluster Item", "Datastore"]
    assert page["rows"] == [[{"text": "vc01", "item_id": "id-vc"}, {"text": "app01", "item_id": "id-vm1"},
                             {"text": "ds-a", "item_id": "id-ds-a"}]]


def test_several_objects_keep_only_the_chains_that_name_them_by_id(run, estate):
    one = estate.hold("id-vm1", "app01", "vmware", "vm")
    two = estate.hold("id-vm2", "app02", "vmware", "vm")
    estate.ng.add("GET", "exporter/topology/types", params={"class": "virtualization", "hw_type": "vmware"},
                  response=VMWARE_TYPES)
    estate.ng.add("POST", "exporter/topology", body=MAP_BODY,
                  response=[_chain("app01", "id-vm1", "ds-a", "id-ds-a"), _chain("app01", "id-vm9", "ds-a", "id-ds-a"),
                            _chain("app02", "id-vm2", "ds-b", "unmapped-ds")])
    _lookup(estate, ["id-vc"], rows=[_typed("id-vc", "vc01", "vcenter")])
    _lookup(estate, ["id-ds-a", "unmapped-ds"], error={"status": 403, "body": "not visible"})
    # a refused id doesn't take the rest of its column down with it: re-asked in halves
    _lookup(estate, ["id-ds-a"], rows=[_typed("id-ds-a", "ds-a", "datastore")])
    _lookup(estate, ["unmapped-ds"], error={"status": 403, "body": "not visible"})
    outcome = run("topology", {"type": "vmware-vm-topology", "subject": {"object_refs": [one.ref, two.ref]}})

    answer = outcome.answer
    assert answer.extras == {"chains": 2}
    assert [row["hops"][1]["name"] for row in answer.rows] == ["app01", "app02"]  # same name, other id, dropped
    assert answer.refs_out.selection_ref is not None
    assert any("NG did not confirm some ids of Datastore" in note for note in answer.notes)
    assert answer.summary["cells_not_confirmed"] == {"Datastore": 1}


def test_an_unknown_map_type_is_refused_and_an_empty_map_says_what_it_does_not_mean(run, estate):
    estate.ng.add("POST", "exporter/topology", body={**MAP_BODY, "type": "vm-maps"},
                  error={"status": 404, "body": {"statusCode": 404, "message": "Topology type vm-maps not found"}})
    refused = run("topology", {"type": "vm-maps"})
    assert refused.refusal.code == "unknown_scope_value" and "list_topology_types" not in refused.refusal.message
    assert "list_topology_types" in refused.refusal.detail["next_step"]

    estate.ng.add("POST", "exporter/topology", body={**MAP_BODY, "requireConnection": True}, response=[])
    empty = run("topology", {"type": "vmware-vm-topology", "require_connection": True}).answer
    assert empty.empty.does_not_mean == ["not connected", "no dependencies"]
    assert empty.extras == {"chains": 0}


def test_a_scope_does_not_narrow_a_map(run):
    outcome = run("topology", {"type": "vmware-vm-topology", "subject": {"scope": {"platform": "vmware",
                                                                                   "kind": "vm"}}})
    assert outcome.refusal.code == "malformed_request"


def test_map_types_of_a_class_are_checked_and_listed(run, estate):
    estate.architecture()
    estate.ng.add("GET", "exporter/topology/types", params={"class": "virtualization", "hw_type": "vmware"},
                  response=[{"type": "vmware-vm-topology", "label": "VM - Storage"}])
    answer = run("list_topology_types", {"class": "virtualization", "platform": "vmware"}).answer
    assert answer.extras["types"] == [{"type": "vmware-vm-topology", "label": "VM - Storage"}]
    assert answer.rows == answer.extras["types"]

    assert run("list_topology_types", {"class": "virtualisation"}).refusal.code == "unknown_scope_value"
    wrong = run("list_topology_types", {"class": "san", "platform": "vmware"})
    assert wrong.refusal.code == "unknown_scope_value" and "not 'san'" in wrong.refusal.message


GROUPS = [
    {"custom_group_id": "g-1", "label": "Prod DB", "class": "virtualization", "hw_type": "vmware",
     "subsystem": "vm", "group_id": None, "shared": True},
    {"custom_group_id": "g-2", "label": "Test", "class": "virtualization", "hw_type": "vmware", "subsystem": "vm",
     "group_id": 3, "shared": False},
    {"custom_group_id": "g-3", "label": "test", "class": "virtualization", "hw_type": "vmware", "subsystem": "vm",
     "group_id": 4, "shared": False},
]


def test_members_of_a_named_group_are_a_selection_of_exact_objects(run, estate, store, ctx):
    estate.ng.add("GET", "custom_groups", response=GROUPS)
    estate.ng.add("GET", "custom_groups/g-1/items",
                  response=[{"item_id": "id-db1", "label": "db01", "hw_type": "vmware", "subsystem": "vm"},
                            {"item_id": "id-db2", "label": "db02", "hw_type": "vmware", "subsystem": "vm"}])
    answer = run("custom_groups", {"op": "members", "group": "prod db"}).answer

    assert answer.extras["group"]["custom_group_id"] == "g-1" and answer.extras["group"]["name"] == "Prod DB"
    assert answer.summary["counted"] == rel.MEMBERS_SAY
    selection = store.get_selection(ctx, answer.refs_out.selection_ref)
    assert selection.item_ids == ["id-db1", "id-db2"] and selection.complete
    member = store.get_object_ref(ctx, answer.rows[0]["object_ref"])
    assert (member.item_id, member.status, member.origin.how) == ("id-db1", "determined", "listed")
    stored = store.read_result_data(ctx, answer.refs_out.result_ref)
    assert stored["group"]["name"] == "Prod DB" and stored["rows"][0]["object_ref"] == member.ref


def test_a_group_name_two_groups_wear_is_asked_back_and_an_unknown_one_offers_names_like_it(run, estate):
    estate.ng.add("GET", "custom_groups", response=GROUPS)
    twice = run("custom_groups", {"op": "detail", "group": "TEST"})
    assert twice.refusal.code == "ambiguous_subject"
    assert [one["custom_group_id"] for one in twice.refusal.detail["candidates"]] == ["g-2", "g-3"]

    unknown = run("custom_groups", {"op": "members", "group": "prod"})
    assert unknown.refusal.code == "unknown_item"
    assert [one["name"] for one in unknown.refusal.detail["like"]] == ["Prod DB"]


def test_a_group_without_visible_members_does_not_say_it_is_empty(run, estate):
    estate.ng.add("GET", "custom_groups", response=GROUPS)
    estate.ng.add("GET", "custom_groups/g-2/items", response=[])
    answer = run("custom_groups", {"op": "members", "group": "g-2"}).answer
    assert answer.empty.statement == "No member was returned for this group."
    assert answer.empty.does_not_mean == ["the group is empty"]


TAGS = [
    {"tag_id": "t-1", "label": "prod", "category": "env"},
    {"tag_id": "t-2", "label": "prod", "category": "tier"},
    {"tag_id": "t-3", "label": "gold", "category": None},
]


def test_objects_carrying_a_tag_are_a_selection_and_a_shared_label_needs_its_category(run, estate, store, ctx):
    estate.ng.add("GET", "tags", response=TAGS)
    assert run("tags", {"op": "items", "tag": "prod"}).refusal.code == "ambiguous_subject"

    estate.ng.add("GET", "tags/t-2/items", response={
        "tag_id": "t-2", "label": "prod", "category": "tier",
        "items": [{"item_id": "id-vm1", "label": "app01", "hw_type": "vmware", "subsystem": "vm"}]})
    answer = run("tags", {"op": "items", "tag": "prod", "category": "Tier"}).answer
    assert answer.extras["tag"] == {"tag_id": "t-2", "name": "prod", "category": "tier"}
    assert store.get_selection(ctx, answer.refs_out.selection_ref).item_ids == ["id-vm1"]

    assert run("tags", {"op": "list", "category": "colour"}).refusal.code == "unknown_scope_value"


def test_a_member_of_claim_names_the_tag_by_its_name_when_the_model_sent_its_id(run, estate, store, ctx, compose):
    vm = estate.hold("id-vm1", "app01", "vmware", "vm")
    estate.ng.add("GET", "tags", response=TAGS)
    estate.ng.add("GET", "tags/t-3/items", response={
        "tag_id": "t-3", "label": "gold", "category": None,
        "items": [{"item_id": "id-vm1", "label": "app01", "hw_type": "vmware", "subsystem": "vm"}]})
    answer = run("tags", {"op": "items", "tag": "t-3"}).answer
    ref = answer.refs_out.result_ref

    assert store.read_result_data(ctx, ref)["tag"]["name"] == "gold"
    [claim] = compose(relation_draft(vm.ref, ref, "member_of", {"object_ref": vm.ref}), fresh=[ref])
    assert claim["verification"]["passed"] and claim["text"] == "app01 is a member of gold (tag)."


def test_tags_of_an_object_and_the_admin_only_door(run, estate):
    vm = estate.hold("id-vm1", "app01", "vmware", "vm")
    estate.ng.add("GET", "tags/items/id-vm1", response={"item_id": "id-vm1", "label": "app01", "tags": []})
    answer = run("tags", {"op": "of_object", "object_ref": vm.ref}).answer
    assert answer.empty.does_not_mean == ["the object is unknown"]

    estate.ng.add("GET", "tags/categories", error={"status": 403, "body": "Forbidden resource"})
    refused = run("tags", {"op": "categories"})
    assert refused.refusal.code == "no_access" and "admin API key" in refused.refusal.message


REPORT = {"report_id": "r-1", "label": "Weekly capacity", "disabled": False,
          "schedule": {"freq": "WEEKLY", "weekday": ["MO"], "hour": [6], "tzid": "Europe/Prague"},
          "last_run_at": "2026-09-21T06:00:00.000Z", "shared": True, "group_id": None,
          "recipients": [{"mail_group_id": 5, "label": "Ops", "mails_count": 3}], "items_count": 1}


def test_an_existing_report_is_read_with_its_recipients_and_last_run_and_nothing_is_made(run, estate):
    estate.ng.add("GET", "reports", response=[REPORT])
    estate.ng.add("GET", "reports/r-1", response={**REPORT, "time_range": {"type": "last_week"}, "items": [
        {"report_item_id": "ri-1", "class": "storage", "hw_type": "netapp", "subsystem": "volume",
         "type": "capacity", "format": "pdf"}]})
    answer = run("reports", {"op": "detail", "report": "weekly capacity"}).answer

    report = answer.extras["report"]
    assert (report["report_id"], report["last_run_at"]) == ("r-1", "2026-09-21T06:00:00.000Z")
    # a recipient group is named by its address count only; addresses themselves are never listed
    assert report["recipients"] == [{"mail_group_id": 5, "name": "Ops", "addresses": 3, "note": "3 addresses"}]
    [row] = answer.rows  # what existence/property claims point at
    assert (row["name"], row["schedule"]["freq"], row["items"][0]["platform"]) == ("Weekly capacity", "WEEKLY",
                                                                                   "netapp")
    assert set(estate.paths("POST")) == set()  # reports are only ever read


def test_counterexample_a_group_ng_gives_no_count_for_carries_no_note():
    from pyxbotagent.tools.relations import _recipients
    assert _recipients([{"mail_group_id": 6, "label": "Night", "mails_count": None}]) == [
        {"mail_group_id": 6, "name": "Night", "addresses": None}]
    assert _recipients([{"mail_group_id": 7, "label": "Day", "mails_count": 1}])[0]["note"] == "1 address"


def test_no_report_by_a_name_does_not_say_none_exist_and_names_the_ones_like_it(run, estate):
    estate.ng.add("GET", "reports", response=[REPORT])
    answer = run("reports", {"op": "list", "report": "Weekly"}).answer
    assert answer.empty.does_not_mean == ["none exist"]
    assert any("'Weekly capacity'" in note for note in answer.notes)
    estate.ng.add("GET", "reports/mail-groups", response=[{"mail_group_id": 5, "label": "Ops", "mails_count": 3,
                                                           "shared": True, "group_id": None, "reports_count": 2}])
    groups = run("reports", {"op": "mail_groups"}).answer
    assert groups.rows == [{"mail_group_id": 5, "name": "Ops", "mails_count": 3, "reports_count": 2,
                            "shared": True}]


def test_parents_read_without_a_kind_keep_the_class_and_ngs_labels_of_every_row(run, estate, store, ctx):
    host = estate.architecture().hold("id-esx4", "esxi-04", "vmware", "esxi")
    estate.relations("id-esx4", {"direction": "parents"},
                     [estate.related("id-cl1", "DR", "vmware", "cluster"),
                      estate.related("id-ds1", "vmfs-prod-01", "vmware", "datastore")])
    answer = run("relations", {"object_ref": host.ref, "direction": "parents"}).answer
    stored = store.read_result_data(ctx, answer.refs_out.result_ref)
    # NG's relation rows carry no class or labels; both come from a separate metadata read
    assert {(row["name"], row["class"], row["class_label"], row["platform_label"], row["kind_label"])
            for row in stored} == {("DR", "virtualization", "Virtualization", "VMware", "Clusters"),
                                   ("vmfs-prod-01", "virtualization", "Virtualization", "VMware", "Datastores")}
    assert {one.class_ for one in answer.refs_out.object_refs} == {"virtualization"}
    assert not [key for row in answer.rows for key in row if key.endswith("_label") or key == "ui_path"]


def test_counterexample_ng_refusing_its_classes_keeps_the_keys_and_answers(run, estate, store, ctx):
    estate.ng.add("GET", "architecture/classes", error={"status": 500, "body": "Internal Server Error"})
    host = estate.hold("id-esx4", "esxi-04", "vmware", "esxi")
    estate.relations("id-esx4", {"direction": "parents"}, [estate.related("id-cl1", "DR", "vmware", "cluster")])
    outcome = run("relations", {"object_ref": host.ref, "direction": "parents"})
    assert outcome.ok, outcome.refusal
    [row] = store.read_result_data(ctx, outcome.answer.refs_out.result_ref)
    assert (row["platform"], row["kind"], row["class_label"], row["platform_label"]) == ("vmware", "cluster", None,
                                                                                         None)
    assert [(call.path, call.status) for call in outcome.ng_calls if call.path == "architecture/classes"] == [
        ("architecture/classes", 500)]


VMWARE_KINDS = [{"subsystem": "esxi", "label": "ESXi"}, {"subsystem": "datacenter", "label": "Datacenter"},
                {"subsystem": "cluster", "label": "Cluster"}, {"subsystem": "vcenter", "label": "vCenter"},
                {"subsystem": "datastore", "label": "Datastore"}]


def _vmware_estate(estate):
    ng = estate.ng
    ng.add("GET", "architecture/classes", response=[{"class": "virtualization", "label": "Virtualization",
                                                     "active": True}])
    ng.add("GET", "architecture/class/virtualization/hw_types", response=[{"hw_type": "vmware", "label": "VMware"}])
    ng.add("GET", "architecture/class/virtualization/hw_type/vmware/subsystems", response=VMWARE_KINDS)


def test_direct_parents_without_levels_are_grouped_by_kind_and_said_with_their_counts(run, estate, store, ctx,
                                                                                       compose):
    _vmware_estate(estate)
    host = estate.hold("esx-4", "esxi-04.dr.lab.local", "vmware", "esxi")
    rows = [estate.related("dc-1", "DC-Simulator", "vmware", "datacenter"),
            estate.related("cl-1", "DR", "vmware", "cluster"),
            estate.related("vc-1", "SIM - vmware", "vmware", "vcenter")]
    rows += [estate.related(f"ds-{n}", f"vmfs-prod-0{n}", "vmware", "datastore") for n in range(1, 5)]
    estate.ng.add("GET", "architecture/relations/esx-4", params={"direction": "ancestry"},
                  response={"item": {"item_id": "esx-4"}, "direction": "ancestry", "depth_max": 1, "items": rows,
                            "items_dropped": 0})
    answer = run("relations", {"object_ref": host.ref, "direction": "ancestry"}).answer

    result = store.get_result(ctx, answer.refs_out.result_ref)
    assert [one.key for one in result.columns] == ["object_ref", "item_id", "name", "class", "platform", "kind",
                                                   "is_root"]
    stored = store.read_result_data(ctx, answer.refs_out.result_ref)
    assert {row["class_label"] for row in stored} == {"Virtualization"}
    # grouped by kind in the order of available_kinds, NG's order within each kind
    assert answer.summary["available_kinds"] == [{"kind": "datastore", "count": 4}, {"kind": "datacenter", "count": 1},
                                                 {"kind": "cluster", "count": 1}, {"kind": "vcenter", "count": 1}]
    assert [row["name"] for row in stored] == ["vmfs-prod-01", "vmfs-prod-02", "vmfs-prod-03", "vmfs-prod-04",
                                               "DC-Simulator", "DR", "SIM - vmware"]
    assert answer.page.order == "grouped by kind, then by name"
    selection = store.get_selection(ctx, answer.refs_out.selection_ref)
    assert selection.item_ids == [row["item_id"] for row in stored]
    assert selection.order.label == "grouped by kind, then by name"

    ref = answer.refs_out.result_ref
    [claim] = compose({"kind": "count", "result_refs": [ref]}, fresh=[ref])
    assert claim["verification"]["passed"], claim
    assert claim["text"] == ("esxi-04.dr.lab.local has 7 parents: 4 Datastores, 1 Datacenter, 1 Cluster, "
                             "1 vCenter.")


def test_counterexample_children_of_one_kind_keep_the_count_of_their_kind(run, estate, store, ctx, compose):
    switch = estate.hold("id-sw1", "sw01", "sanbrcd", "switch")
    estate.relations("id-sw1", {"direction": "children"},
                     [estate.related(f"id-p{n}", f"port{n}", "sanbrcd", "sanport") for n in range(1, 4)])
    answer = run("relations", {"object_ref": switch.ref, "direction": "children"}).answer
    ref = answer.refs_out.result_ref
    [claim] = compose({"kind": "count", "result_refs": [ref]}, fresh=[ref])
    # no label known for this kind, so its key is said as words rather than a made-up label
    assert claim["text"] == "sw01 has 3 children: 3 sanports."
