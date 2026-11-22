"""A map whose ids NG did not type is not known to hold none of the kind, so it is said as unsure and stays offered."""

from __future__ import annotations

import pytest

from .conftest import SAN_MAP, SERVER_MAP, san_row, server_row, typed

VMS_BELOW = {"direction": "children", "kind": "vm"}
TYPED = "exporter/configuration"
#: How NG leaves an id untyped, and how the answer says it.
LEFT = {"timeout": ({"kind": "timeout", "body": "late"}, "1 object could not be checked"),
        "403": ({"status": 403, "body": "forbidden"}, "1 object was not confirmed as an object you may see")}


def _typed_or(estate, ids: list[str], error: dict | None = None) -> None:
    body = {"uuids": ids, "typed": True, "properties": []}
    if error is None:
        estate.ng.add("POST", TYPED, body=body, response=[typed(one) for one in ids])
    else:
        estate.ng.add("POST", TYPED, body=body, error=error)


def _narrowed(estate, one: dict[str, str], item_id: str, rows: list[dict[str, str]]) -> None:
    estate.ng.add("POST", "exporter/topology", body={"type": one["type"], "format": "json", "includeItemIds": True,
                                                     "row_item_id": item_id}, response=rows)


def _volume_of_both_maps(estate) -> None:
    estate.below("v-5", kind="vm").below("v-5").no_parents_of_kind("v-5", "vm")
    estate.maps("eseries", SAN_MAP, SERVER_MAP).kind_maps("vmware", "vm")


@pytest.mark.parametrize("how", list(LEFT))
def test_a_vm_path_whose_vm_ng_did_not_type_is_unsure_never_none(run, estate, compose, how):
    # the Server/VM map links the volume to one VM, but NG never types that VM
    error, said = LEFT[how]
    _volume_of_both_maps(estate)
    _narrowed(estate, SAN_MAP, "v-5", [])
    _narrowed(estate, SERVER_MAP, "v-5", [server_row("e-2", "m-4", "v-5")])
    _typed_or(estate, ["e-2"])
    _typed_or(estate, ["m-4"], error)
    _typed_or(estate, ["s-1"])
    outcome = run("relations", {"object_ref": estate.hold("v-5").ref, **VMS_BELOW})

    assert outcome.answer is None
    refusal = outcome.refusal
    assert refusal.code == "unsupported"
    assert refusal.message.endswith(
        "The paths of Storage - SAN Switch that name vol_backup_01 hold no object of kind 'vm'; on the paths of "
        f"Storage - Server/VM that name vol_backup_01, {said}, so whether they hold an object of kind 'vm' is not "
        "known.")
    assert "Storage - Server/VM that name vol_backup_01 hold no" not in refusal.message
    # the map NG left unsure may still be the person's pick, and nothing says every map was read to the end
    assert refusal.detail["types"] == [SERVER_MAP]
    assert "none is offered" not in (refusal.detail.get("next_step") or "")

    [claim] = compose({"kind": "unavailable", "result_refs": [], "unavailable_reason": "unsupported"}, fresh=[],
                      refused=(outcome,))
    assert claim["kind"] == "unavailable" and claim["verification"]["passed"], claim
    for none_said in ("no vm", "none", "not used", "no related"):
        assert none_said not in claim["text"].lower()


@pytest.mark.parametrize("how", list(LEFT))
def test_an_answer_beside_a_map_ng_left_unsure_may_not_be_all(run, estate, compose, how):
    error, said = LEFT[how]
    _volume_of_both_maps(estate)
    _narrowed(estate, SAN_MAP, "v-5", [{**san_row(), "Storage Item": "vol_backup_01", "Storage Item ID": "v-5"}])
    _typed_or(estate, ["sw-1"])
    _typed_or(estate, ["sp-1"], error)
    _typed_or(estate, ["s-1"])
    estate.drawn(SERVER_MAP, "v-5", [server_row("e-2", "m-4", "v-5")])
    answer = run("relations", {"object_ref": estate.hold("v-5").ref, **VMS_BELOW}).answer

    assert [one["name"] for one in answer.rows] == ["lnx-app-009"]
    assert answer.summary["map"]["label"] == SERVER_MAP["label"]
    assert answer.summary["set_note"].endswith(f"On the paths of Storage - SAN Switch, {said}, so these may not be "
                                               "all of them.")
    assert answer.summary["judged"]["undecided"] == 1
    [claim] = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]},
                      fresh=[answer.refs_out.result_ref])
    assert claim["verification"]["passed"], claim
    assert claim["complete"] is False


def test_an_array_whose_vms_ng_did_not_type_reads_no_part_of_a_whole_map(run, estate):
    # NG failing on the map of the array itself is said as that, not searched again over its parts
    _typed_or(estate, ["m-1", "m-2", "m-3", "m-4", "m-5", "m-6"], LEFT["timeout"][0])
    stor = estate.array().kind_maps("vmware", "vm").hold("s-1")
    for one in (SAN_MAP, SERVER_MAP):
        estate.ng.add("POST", "exporter/topology", body={"type": one["type"], "format": "json",
                                                         "includeItemIds": True}, response=[])
    refusal = run("relations", {"object_ref": stor.ref, **VMS_BELOW, "depth": 4}).refusal

    assert refusal.code == "unsupported"
    assert ("on the paths of Storage - Server/VM that name SIM - eseries, 6 objects could not be checked"
            in refusal.message)
    assert refusal.detail["types"] == [SERVER_MAP]
    reads = [body for method, path, body in estate.ng.requests if path == "exporter/topology"]
    assert sorted(body["type"] for body in reads) == sorted([SAN_MAP["type"], SERVER_MAP["type"]])
    assert all(body.get("row_item_id") == "s-1" for body in reads)


def test_counterpart_the_same_map_typed_whole_answers_complete(run, estate, compose):
    _volume_of_both_maps(estate)
    estate.drawn(SAN_MAP, "v-5", [{**san_row(), "Storage Item": "vol_backup_01", "Storage Item ID": "v-5"}])
    estate.drawn(SERVER_MAP, "v-5", [server_row("e-2", "m-4", "v-5")])
    answer = run("relations", {"object_ref": estate.hold("v-5").ref, **VMS_BELOW}).answer

    assert [one["name"] for one in answer.rows] == ["lnx-app-009"]
    assert "may not be all" not in answer.summary["set_note"]
    [claim] = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]},
                      fresh=[answer.refs_out.result_ref])
    assert claim["verification"]["passed"] and claim["complete"] is True, claim
