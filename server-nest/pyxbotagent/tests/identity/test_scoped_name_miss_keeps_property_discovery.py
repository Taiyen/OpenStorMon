"""A scoped name miss leaves property qualifiers unchecked and preserves the requested kind."""
import pytest
from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS


def hint(answer, scope, query):
    found = answer.summary.get("scope_name_miss")
    assert found == {"scope": scope, "name_query": query, "stored_properties_unchecked": True}, answer.to_json()
    steps = answer.extras["next_reads"]
    assert steps == [
        {"tool": "capabilities", "args": {"scope": scope, "kind_of": "properties"}},
        {"tool": "list_objects", "args": {"scope": scope}},
    ]
    assert all("query" not in step["args"] for step in steps)
    assert not any("exporter/configuration" in note for note in answer.notes)
    return steps


@pytest.mark.parametrize("query", ["Standby", "Archive tier", "amber"])
def test_same_name_of_another_kind_does_not_redirect_property_discovery(run, estate, query):
    scope = {"platform": "vmware", "kind": "vm"}
    estate.architecture().search(query, estate.found("other", query, "vmware", "cluster"))
    outcome = run("search_objects", {"query": query, "scope": scope})
    assert outcome.ok
    answer = outcome.answer
    hint(answer, scope, query)
    assert answer.summary["candidates_found"] == 1 and answer.summary["listed"] == 0
    assert answer.refs_out.object_refs == [] and answer.refs_out.result_ref is None
    assert answer.empty is None
    assert not any(path.endswith("/properties") for path in estate.paths())
    assert "exporter/configuration" not in estate.paths("POST")


def test_a_missing_name_retains_its_absence_while_properties_stay_unchecked(run, estate, store, ctx):
    scope = {"platform": "vmware", "kind": "vm"}
    estate.architecture().search("missing").near("missing")
    answer = run("search_objects", {"query": "missing", "scope": scope}).answer
    hint(answer, scope, "missing")
    result = store.get_result(ctx, answer.refs_out.result_ref)
    assert result.empty == answer.empty and result.complete
    assert result.summary["scope_name_miss"] == answer.summary["scope_name_miss"]


def test_discovery_keeps_the_confirmed_container_and_uses_a_list_before_properties(run, estate, store, ctx):
    obj = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id="parent-1", platform="vmware", kind="cluster",
                    name="Chosen parent", verified_by="search", verified_at=SAMPLE_NOW_MS, status="confirmed",
                    candidates_found=1, origin=Origin(turn_seq=1, how="picked"))
    store.put_object_ref(ctx, obj)
    scope = {"platform": "vmware", "kind": "vm", "container_ref": obj.ref}
    estate.architecture().search("Standby", estate.found("other", "Standby", "vmware", "cluster"))
    answer = run("search_objects", {"query": "Standby", "scope": scope}).answer
    hint(answer, scope, "Standby")
    assert any("selection_ref" in note and "read_properties" in note for note in answer.notes)


@pytest.mark.parametrize("scoped,matched_kind", [(False, "cluster"), (True, "vm")])
def test_unscoped_or_successful_name_search_is_not_a_scoped_property_miss(run, estate, scoped, matched_kind):
    estate.architecture().search("Standby", estate.found("one", "Standby", "vmware", matched_kind))
    args = {"query": "Standby", **({"scope": {"platform": "vmware", "kind": "vm"}} if scoped else {})}
    answer = run("search_objects", args).answer
    assert answer.summary["listed"] == 1
    assert "scope_name_miss" not in answer.summary and "next_reads" not in answer.extras


def test_suggested_existing_tools_discover_stored_values_then_filter_the_requested_kind(run, estate, store, ctx):
    scope = {"platform": "hyperv", "kind": "vm"}
    estate.architecture().search("Standby", estate.found("other", "Standby", "hyperv", "host"))
    estate.ng.add("GET", "architecture/class/virtualization/hw_type/hyperv/subsystem/vm/properties",
                  params={"typed": "true"}, response=[])
    estate.ng.add("GET", "exporter/v1/props/hyperv/vm", response=[])
    estate.ng.add("GET", "architecture/class/virtualization/hw_type/hyperv/subsystem/vm/metrics", response=[])
    rows = [estate.found(f"vm-{i}", f"guest-{i}", "hyperv", "vm") for i in range(3)]
    estate.ng.add("POST", "architecture/items",
                  body={"subject": {"subsystem": "vm", "hw_type": "hyperv"}, "page": 1, "limit": 1000},
                  response={"count": 3, "items": rows})
    for row in rows:
        estate.ng.add("GET", "global_status", params={"item_id": row["item_id"]}, response=[])
    configs = [{**row, "configuration": {"lifecycle_band": {
        "raw": value, "value": value, "type": "string", "unit": None, "label": "Lifecycle band"}}}
        for row, value in zip(rows, ["Standby", "Live", "Standby"])]
    estate.ng.add("POST", "exporter/configuration",
                  body={"subject": {"class": "virtualization", "hw_type": "hyperv", "subsystem": "vm"},
                        "typed": True}, response=configs)
    estate.ng.add("POST", "exporter/configuration",
                  body={"uuids": [row["item_id"] for row in rows], "typed": True, "properties": ["lifecycle_band"]},
                  response=configs)
    found = run("search_objects", {"query": "Standby", "scope": scope}).answer
    steps = hint(found, scope, "Standby")
    offer = run(steps[0]["tool"], steps[0]["args"])
    assert offer.ok and offer.answer.summary["stored_properties_unchecked"]
    listed = run(steps[1]["tool"], steps[1]["args"])
    assert listed.ok and listed.answer.summary["count"] == 3
    ref = listed.answer.refs_out.selection_ref
    properties = run("read_properties", {"subject": {"selection_ref": ref}})
    assert properties.ok, properties.to_json()
    [key] = properties.answer.summary["properties"]
    assert key == "lifecycle_band"
    kept = run("narrow_selection", {"selection_ref": ref,
                                   "conditions": [{"key": key, "op": "eq", "value": "Standby"}]})
    assert kept.ok, kept.to_json()
    selection = store.get_selection(ctx, kept.answer.refs_out.selection_ref)
    assert selection.item_ids == ["vm-0", "vm-2"] and selection.total_count == 2
    assert {(one.platform, one.kind) for one in selection.grains} == {("hyperv", "vm")}


def test_a_partly_read_name_search_does_not_turn_the_hint_into_an_absence(run, estate):
    scope = {"platform": "vmware", "kind": "vm"}
    estate.architecture()
    estate.ng.add("GET", "architecture/search", params={"search": "Standby", "limit": 200}, response={
        "metadata": {"start": 0, "end": 0, "max": 19, "total": 20, "page": 0, "limit": 1},
        "items": [estate.found("other", "Standby", "vmware", "cluster")]})
    estate.ng.add("GET", "architecture/search", params={"search": "Standby", "limit": 200,
                                                        "subsystem": "vm", "hw_type": "vmware"}, response={
        "metadata": {"start": 0, "end": 0, "max": 0, "total": 0, "page": 0}, "items": []})
    outcome = run("search_objects", {"query": "Standby", "scope": scope})
    assert outcome.ok, outcome.to_json()
    hint(outcome.answer, scope, "Standby")
    assert outcome.answer.empty is None and outcome.answer.refs_out.result_ref is None


def test_discovery_scope_uses_the_platforms_verified_class(run, estate):
    estate.architecture().search("Standby", estate.found("other", "Standby", "vmware", "cluster"))
    answer = run("search_objects", {"query": "Standby",
                                    "scope": {"class": "backup", "platform": "vmware", "kind": "vm"}}).answer
    hint(answer, {"class": "virtualization", "platform": "vmware", "kind": "vm"}, "Standby")
