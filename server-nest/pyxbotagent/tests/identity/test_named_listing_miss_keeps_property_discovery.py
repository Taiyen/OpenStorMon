"""A failed scoped name listing retains its name meaning and offers property discovery conditionally."""
import copy
import pytest
from pyxbotagent.core import schemas
from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS


def missing(estate, names, *, status=404, scope=None, conditions=None, parent=None):
    estate.architecture()
    subject = {"subsystem": "vm", "names": names, "hw_type": "vmware"}
    if scope and scope.get("class"):
        subject["class"] = "virtualization"
    if parent:
        subject["container"] = {"item_id": parent}
    body = {"subject": subject, "page": 1, "limit": 1000}
    if conditions:
        body["conditions"] = conditions
    estate.ng.add("POST", "architecture/items", body=body, error={"status": status, "body": "Not Found"})


@pytest.mark.parametrize("names,count_only", [(["Standby"], False), (["Amber", "Archive tier"], True)])
def test_missing_names_offer_existing_property_tools_only_in_the_verified_scope(run, estate, names, count_only):
    scope = {"platform": "vmware", "kind": "vm"}
    missing(estate, names)
    args = {"scope": scope, "names": names, "count_only": count_only}
    before = copy.deepcopy(args)
    outcome = run("list_objects", args, sentence="Count the objects explicitly named by the user.")
    assert outcome.refusal_code == "unknown_item"
    detail = outcome.refusal.detail
    assert detail["asked_names"] == names and args == before
    assert detail["scope_name_miss"] == {"scope": scope, "names": names, "stored_properties_unchecked": True}
    steps = detail["next_reads"]
    assert steps == [
        {"tool": "capabilities", "args": {"scope": scope, "kind_of": "properties"}},
        {"tool": "list_objects", "args": {"scope": scope}},
    ]
    for step in steps:
        assert not schemas.errors(step["args"], schemas.tool_input_ref(step["tool"]))
    assert "explicit object name" in detail["next_step"]
    assert "search_objects without a scope" in detail["next_step"]
    assert "retry_with" not in detail
    assert estate.paths("POST") == ["architecture/items"]


def test_property_discovery_keeps_container_corrected_class_and_other_conditions(run, estate, store, ctx):
    obj = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id="parent-1", platform="vmware", kind="cluster",
                    name="Chosen parent", verified_by="search", verified_at=SAMPLE_NOW_MS, status="confirmed",
                    candidates_found=1, origin=Origin(turn_seq=1, how="picked"))
    store.put_object_ref(ctx, obj)
    scope = {"class": "backup", "platform": "vmware", "kind": "vm", "container_ref": obj.ref}
    wanted = {**scope, "class": "virtualization"}
    conditions = [{"key": "memory_bytes", "op": "gt", "value": 4096, "unit": "byte"}]
    missing(estate, ["Standby"], scope=scope, conditions=conditions, parent=obj.item_id)
    outcome = run("list_objects", {"scope": scope, "names": ["Standby"], "conditions": conditions})
    assert outcome.refusal_code == "unknown_item", outcome.to_json()
    detail = outcome.refusal.detail
    assert detail["scope_name_miss"]["scope"] == wanted
    steps = detail["next_reads"]
    assert all(step["args"]["scope"] == wanted for step in steps)
    assert steps[1]["args"]["conditions"] == conditions
    for step in steps:
        assert not schemas.errors(step["args"], schemas.tool_input_ref(step["tool"]))


@pytest.mark.parametrize("status", [403, 409, 503])
def test_access_ambiguity_and_backend_failures_do_not_become_property_discovery(run, estate, status):
    missing(estate, ["Standby"], status=status)
    outcome = run("list_objects", {"scope": {"platform": "vmware", "kind": "vm"}, "names": ["Standby"]})
    assert not outcome.ok
    detail = outcome.refusal.detail
    assert "scope_name_miss" not in detail and "next_reads" not in detail
