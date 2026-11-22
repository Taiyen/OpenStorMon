"""Parts of a pool past the limit kept are said as not looked for, so its answer or refusal is never said as whole."""

from __future__ import annotations

from pyxbotagent.tools import relations as relations_tools

from .conftest import SAN_MAP, SERVER_MAP, SERVER_PATHS, VMS, san_row, server_row, typed

VMS_BELOW = {"direction": "children", "kind": "vm", "depth": 4}
POOL = "Pool_NVMe_Tier0"


def _pool_drawn_through_its_volumes(estate, server_rows: list[dict[str, str]]) -> None:
    """The maps draw the array and its volumes, never the pool, which holds five volumes."""
    estate.array().kind_maps("vmware", "vm")
    estate.below("p-1", kind="vm").no_parents_of_kind("p-1", "vm")
    for one in (SAN_MAP, SERVER_MAP):
        estate.drawn(one, "p-1", [])
    whole = {"format": "json", "includeItemIds": True}
    estate.ng.add("POST", "exporter/topology", body={"type": SAN_MAP["type"], **whole}, response=[san_row()])
    estate.ng.add("POST", "exporter/topology", body={"type": SERVER_MAP["type"], **whole}, response=server_rows)


def _typed_in_fours(estate, *columns: list[str]) -> None:
    for ids in columns:
        for start in range(0, len(ids), 4):
            batch = ids[start:start + 4]
            estate.ng.add("POST", "exporter/configuration", body={"uuids": batch, "typed": True, "properties": []},
                          response=[typed(one) for one in batch])


def test_a_pool_with_more_volumes_than_are_kept_may_not_have_every_vm(run, estate, compose, monkeypatch):
    monkeypatch.setattr(relations_tools, "MAX_END_OBJECTS", 4)
    _pool_drawn_through_its_volumes(estate, [server_row(*path) for path in SERVER_PATHS])
    _typed_in_fours(estate, ["e-1", "e-2", "e-3"], ["m-1", "m-2", "m-3", "m-4", "m-5", "m-6"], ["s-1"],
                    ["v-1", "v-2", "v-3", "v-4"])
    answer = run("relations", {"object_ref": estate.hold("p-1").ref, **VMS_BELOW}).answer

    assert sorted(one["name"] for one in answer.rows) == VMS
    assert answer.summary["set_note"].endswith(f"1 object more that NG relates below {POOL} was not looked for on the "
                                               "map, so these may not be all of them.")
    [claim] = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]},
                      fresh=[answer.refs_out.result_ref])
    assert claim["verification"]["passed"] and claim["complete"] is False, claim


def test_a_pool_whose_kept_volumes_hold_no_vm_is_not_said_as_holding_none(run, estate, monkeypatch):
    # only the volume past the limit is on a VM path
    monkeypatch.setattr(relations_tools, "MAX_END_OBJECTS", 4)
    _pool_drawn_through_its_volumes(estate, [server_row("e-3", "m-5", "v-5")])
    refusal = run("relations", {"object_ref": estate.hold("p-1").ref, **VMS_BELOW}).refusal

    assert refusal.code == "unsupported"
    assert refusal.message.endswith(f"The paths of these maps that name {POOL} or what NG relates below it hold no "
                                    f"object of kind 'vm', but 1 object more that NG relates below {POOL} was not "
                                    "looked for on them.")
    assert refusal.detail["types"] == [SAN_MAP, SERVER_MAP]
    assert "none is offered" not in (refusal.detail.get("next_step") or "")


def test_counterpart_a_pool_whose_volumes_are_all_kept_is_answered_whole(run, estate, compose):
    _pool_drawn_through_its_volumes(estate, [server_row(*path) for path in SERVER_PATHS])
    _typed_in_fours(estate, ["e-1", "e-2", "e-3"], ["s-1"])
    answer = run("relations", {"object_ref": estate.hold("p-1").ref, **VMS_BELOW}).answer

    assert sorted(one["name"] for one in answer.rows) == VMS
    assert "not looked for" not in answer.summary["set_note"]
    [claim] = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]},
                      fresh=[answer.refs_out.result_ref])
    assert claim["verification"]["passed"] and claim["complete"] is True, claim
