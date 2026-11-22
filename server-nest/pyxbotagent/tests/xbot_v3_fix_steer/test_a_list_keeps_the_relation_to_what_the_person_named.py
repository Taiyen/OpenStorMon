"""'Datastores using storage X' is answered from what NG relates to X, never by a list of every datastore."""

from __future__ import annotations

import json
from typing import Any

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS

from tests.xbot_map_membership.conftest import ARRAY, OBJECTS, SAN_MAP, SERVER_MAP

ASKED = f'Show me datastores using storage "{ARRAY}".'
QUANTITY = f'datastores using storage "{ARRAY}"'
DATASTORES = ["d-1", "d-2", "d-3"]
WHOLE_MAP = {"format": "json", "includeItemIds": True}


def _last(request: dict[str, Any]) -> dict[str, Any]:
    return json.loads(request["messages"][-1]["content"])


def _told(request: dict[str, Any]) -> str:
    return " ".join(_last(request)["error"]["detail"]["errors"])


def _every_datastore(array) -> None:
    """NG's listing of the kind across the installation, and the array whose maps hold no datastore."""
    array.ng.add("POST", "architecture/items", body={"subject": {"subsystem": "datastore"}, "page": 1, "limit": 1000},
                 response={"count": len(DATASTORES), "page": 1, "limit": 1000,
                           "items": [maps_row(one) for one in DATASTORES]})
    array.array()
    array.below("s-1", kind="datastore")
    array.no_parents_of_kind("s-1", "datastore")
    for one in (SAN_MAP, SERVER_MAP):
        array.ng.add("POST", "exporter/topology", body={"type": one["type"], **WHOLE_MAP}, response=[])
    # this world's NG lists no map for datastores on the platform that records them
    array.kind_maps("vmware", "datastore")


def maps_row(item_id: str) -> dict[str, Any]:
    name, platform, kind, parent = OBJECTS[item_id]
    return {"item_id": item_id, "label": name, "hw_type": platform, "class": "virtualization", "subsystem": kind,
            "parent": parent}


def _texts(message: dict[str, Any]) -> list[str]:
    return [claim["text"] for claim in message["claims"]]


def test_the_eseries_turn_replayed_ends_with_what_ngs_relations_and_maps_say(ask_array, array):
    # the calls of the lab's turn: a search kept to a kind the array is not, every datastore listed and counted
    _every_datastore(array)
    seen: dict[str, Any] = {}

    def every_datastore(request):
        assert _last(request)["summary"]["listed"] == 0
        return tool_calls(("list_objects", {"scope": {"kind": "datastore"}, "count_only": False}))

    def count_them(request):
        listing = _last(request)
        seen["list"] = listing["refs_out"]["result_ref"]
        return tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": [seen["list"]]}],
                                              "language": "en", "asked": [{
                                                  "form": "which", "about": [listing["refs_out"]["selection_ref"]],
                                                  "quantity": QUANTITY}]}))

    def search_as_told(request):
        seen["told"] = _told(request)
        return tool_calls(("search_objects", {"query": ARRAY}))

    def relations_as_told(request):
        array_ref = _last(request)["refs_out"]["object_refs"][0]["ref"]
        return tool_calls(("relations", {"object_ref": array_ref, "direction": "children", "kind": "datastore",
                                         "depth": 4}))

    def say_the_refusal(request):
        refused = _last(request)
        seen["refusal"] = refused["error"]
        return tool_calls(("compose_answer", {"claims": [{"kind": "unavailable", "result_refs": [],
                                                          "unavailable_reason": refused["error"]["code"]}],
                                              "language": "en", "asked": [{"form": "which", "about": [],
                                                                           "quantity": QUANTITY}]}))

    message, model = ask_array(ASKED, [
        tool_calls(("search_objects", {"query": ARRAY, "scope": {"kind": "storage"}})),
        every_datastore,
        count_them,
        search_as_told,
        relations_as_told,
        say_the_refusal,
    ])

    told = seen["told"]
    assert "relations from it" in told and "kind datastore" in told and "search_objects" in told, told
    assert "Read E-series itself" not in told
    assert seen["refusal"]["code"] == "unsupported", seen["refusal"]
    assert len(model.requests) == 6
    texts = _texts(message)
    assert len(texts) == 1 and texts[0].startswith("I could not answer this"), texts
    assert "vmfs-prod-01" not in json.dumps(message["blocks"])


def _every_datastore_listed(run_array, array) -> dict[str, Any]:
    _every_datastore(array)
    listing = run_array("list_objects", {"scope": {"kind": "datastore"}, "count_only": False})
    assert listing.ok, listing.to_json()
    return {"kind": "count", "result_refs": [listing.answer.refs_out.result_ref]}


def test_a_list_of_every_datastore_beside_the_named_array_is_sent_to_its_relations(run_array, array,
                                                                                   gaps_over_array):
    stor = array.hold("s-1")
    drafted = _every_datastore_listed(run_array, array)
    item = {"form": "which", "about": [], "quantity": QUANTITY}
    env, composed, gaps = gaps_over_array(ASKED, [drafted], [item])

    assert [gap.form for gap in gaps] == ["which"], [gap.told for gap in gaps]
    told = gaps[0].told
    assert f"not read from {stor.ref} ({ARRAY})" in told and f"relations from {stor.ref}" in told, told
    assert "kind datastore" in told
    assert gaps[0].said == f"What is listed here is not read as related to {ARRAY}."
    from pyxbotagent.compose.asked import _gives
    assert not _gives(env, item, composed.parts[0])


def test_the_named_array_in_the_ask_itself_is_steered_the_same_way(run_array, array, gaps_over_array):
    stor = array.hold("s-1")
    drafted = _every_datastore_listed(run_array, array)
    _env, _composed, gaps = gaps_over_array(ASKED, [drafted], [{"form": "count", "about": [stor.ref],
                                                                "quantity": "datastores"}])
    assert [gap.form for gap in gaps] == ["count"] and f"relations from {stor.ref}" in gaps[0].told, gaps


def test_counterexample_vms_read_from_the_arrays_map_keep_the_relation(run_array, array, gaps_over_array):
    stor = array.array().hold("s-1")
    asked = f'Show me all VMs using storage "{ARRAY}".'
    vms = run_array("relations", {"object_ref": stor.ref, "direction": "children", "kind": "vm", "depth": 4},
                    sentence=asked)
    assert vms.ok, vms.to_json()
    item = {"form": "which", "about": [], "quantity": f'VMs using storage "{ARRAY}"'}
    env, composed, gaps = gaps_over_array(asked, [{"kind": "count", "result_refs": [vms.answer.refs_out.result_ref]}],
                                          [item])
    assert gaps == []
    from pyxbotagent.compose.asked import _gives
    assert _gives(env, item, composed.parts[0])


def test_counterexample_an_array_held_from_before_and_not_asked_about_leaves_the_list_as_it_is(
        run_array, array, store, ctx, gaps_over_array):
    store.put_object_ref(ctx, ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id="s-1", class_="storage",
                                        platform="eseries", kind="device", name=ARRAY, verified_by="relation",
                                        verified_at=SAMPLE_NOW_MS, status="determined", candidates_found=1,
                                        origin=Origin(turn_seq=1, how="relation_of", phrase=None)))
    drafted = _every_datastore_listed(run_array, array)
    _env, _composed, gaps = gaps_over_array("how many datastores are there", [drafted],
                                            [{"form": "count", "about": [], "quantity": "datastores"}])
    assert gaps == []


def test_counterexample_a_kind_the_named_platform_records_keeps_the_steer_to_its_own_listing(
        run_array, array, gaps_over_array):
    array.ng.add("POST", "architecture/items", body={"subject": {"subsystem": "datastore"}, "page": 1, "limit": 1000},
                 response={"count": 1, "page": 1, "limit": 1000, "items": [maps_row("d-1")]})
    listing = run_array("list_objects", {"scope": {"kind": "datastore"}, "count_only": False})
    sentence = "list the vmware datastores and the eseries pools"
    _env, _composed, gaps = gaps_over_array(sentence, [{"kind": "count",
                                                        "result_refs": [listing.answer.refs_out.result_ref]}],
                                            [{"form": "which", "about": [], "quantity": "vmware datastores"},
                                             {"form": "which", "about": [], "quantity": "eseries pools"}])
    scope = [gap.told for gap in gaps if gap.form == "scope"]
    assert len(scope) == 1 and "Read E-series itself" in scope[0], [gap.told for gap in gaps]


def test_a_list_of_every_datastore_beside_the_arrays_refusal_is_still_refused(run_array, array, gaps_over_array):
    stor = array.hold("s-1")
    drafted = _every_datastore_listed(run_array, array)
    refused = run_array("relations", {"object_ref": stor.ref, "direction": "children", "kind": "datastore",
                                      "depth": 4}, sentence=ASKED)
    assert refused.refusal is not None and refused.refusal.code == "unsupported", refused.to_json()
    honest = {"kind": "unavailable", "result_refs": [], "unavailable_reason": "unsupported"}
    item = {"form": "which", "about": [], "quantity": QUANTITY}

    _env, composed, gaps = gaps_over_array(ASKED, [drafted, honest], [item], refused=(refused,))
    assert all(part.claim["verification"]["passed"] for part in composed.parts)
    assert [gap.form for gap in gaps] == ["which"] and f"relations from {stor.ref}" in gaps[0].told, gaps

    # the refusal alone says why, so nothing is left to ask
    _env, _composed, gaps = gaps_over_array(ASKED, [honest], [item], refused=(refused,))
    assert gaps == []


def test_counterexample_a_list_for_another_part_beside_the_arrays_relations_is_no_gap(run_array, array,
                                                                                     gaps_over_array):
    stor = array.hold("s-1")
    drafted = _every_datastore_listed(run_array, array)
    sentence = f'Show me all VMs using storage "{ARRAY}" and how many datastores are there'
    vms = run_array("relations", {"object_ref": stor.ref, "direction": "children", "kind": "vm", "depth": 4},
                    sentence=sentence)
    assert vms.ok, vms.to_json()
    _env, _composed, gaps = gaps_over_array(
        sentence, [{"kind": "count", "result_refs": [vms.answer.refs_out.result_ref]}, drafted],
        [{"form": "which", "about": [], "quantity": f'VMs using storage "{ARRAY}"'},
         {"form": "count", "about": [], "quantity": "datastores"}])
    assert gaps == [], [gap.told for gap in gaps]
