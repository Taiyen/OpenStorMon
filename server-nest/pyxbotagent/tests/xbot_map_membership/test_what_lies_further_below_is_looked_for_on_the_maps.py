"""What NG relates further below an object than its children is looked for on the maps that do not draw the object."""

from __future__ import annotations

import json
from typing import Any

import pytest

from pyxbotagent.adapters.scripted import tool_calls

from . import conftest as fx
from .conftest import ARRAY, SAN_MAP, SERVER_MAP, SERVER_PATHS, san_row, server_row, typed

GROUP = "hg_vmware"
VMS_BELOW = {"direction": "children", "kind": "vm", "depth": 4}
WHOLE = {"format": "json", "includeItemIds": True}
HOST_WAY = "host_oracle_02 (host) → vol_oracle_data_02 (volume)"


@pytest.fixture
def group(estate, monkeypatch):
    """The lab's host group: NG relates a host and a volume below it, and v-3 below the host; no map draws it."""
    monkeypatch.setitem(fx.OBJECTS, "g-1", (GROUP, "eseries", "host_group", ARRAY))

    def shape(direct: str) -> None:
        estate.below("g-1", "h-1", direct).below("g-1", kind="vm").no_parents_of_kind("g-1", "vm")
        estate.below("h-1", "v-3").below("v-3").below(direct)
        estate.parents("h-1", "s-1", "g-1").parents("v-3", "s-1", "p-1", "h-1").parents(direct, "s-1", "p-1", "g-1")
        estate.maps("eseries", SAN_MAP, SERVER_MAP)
        for one in (SAN_MAP, SERVER_MAP):
            estate.drawn(one, "g-1", [])
        estate.ng.add("POST", "exporter/topology", body={"type": SAN_MAP["type"], **WHOLE}, response=[san_row()])
        estate.ng.add("POST", "exporter/topology", body={"type": SERVER_MAP["type"], **WHOLE},
                      response=[server_row(*path) for path in SERVER_PATHS])

    return shape


def _typed(estate, *columns: list[str]) -> None:
    for ids in columns:
        estate.ng.add("POST", "exporter/configuration", body={"uuids": ids, "typed": True, "properties": []},
                      response=[typed(one) for one in ids])


def test_the_vms_of_a_group_whose_own_volume_has_none_come_from_the_volume_of_its_host(run, estate, group, compose):
    group("v-5")
    _typed(estate, ["e-3"], ["m-5", "m-6"], ["s-1"], ["v-3"])
    outcome = run("relations", {"object_ref": estate.hold("g-1").ref, **VMS_BELOW})

    assert outcome.refusal is None, outcome.refusal
    answer = outcome.answer
    assert [one["name"] for one in answer.rows] == ["lnx-app-017", "win-app-005"]
    assert {one["through"] for one in answer.rows} == {HOST_WAY}
    assert answer.summary["set_note"] == (f"Read from NG's {SERVER_MAP['label']} map, which links these to what NG "
                                          f"relates below {GROUP}; NG's relations do not link them to it.")
    [claim] = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]},
                      fresh=[answer.refs_out.result_ref])
    assert claim["verification"]["passed"] and claim["count"] == 2 and claim["complete"] is True, claim


def test_the_vms_of_a_group_are_those_of_its_own_volume_and_of_the_volume_of_its_host(run, estate, group, compose):
    group("v-1")
    _typed(estate, ["e-1", "e-3"], ["m-1", "m-2", "m-5", "m-6"], ["s-1"], ["v-1", "v-3"])
    # what NG answers when only the paths of the group's own volume are typed
    _typed(estate, ["e-1"], ["m-1", "m-2"], ["v-1"])
    outcome = run("relations", {"object_ref": estate.hold("g-1").ref, **VMS_BELOW})

    assert outcome.refusal is None, outcome.refusal
    answer = outcome.answer
    assert [one["name"] for one in answer.rows] == ["lnx-app-001", "lnx-app-007", "lnx-app-017", "win-app-005"]
    through = {one["name"]: one["through"] for one in answer.rows}
    assert through["lnx-app-001"] == "vol_oracle_data_01 (volume)" and through["win-app-005"] == HOST_WAY
    [claim] = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]},
                      fresh=[answer.refs_out.result_ref])
    assert claim["verification"]["passed"] and claim["count"] == 4 and claim["complete"] is True, claim


def test_vms_found_where_the_depth_stopped_the_reading_are_not_said_as_all(run, estate, group, compose):
    group("v-5")
    _typed(estate, ["e-3"], ["m-5", "m-6"], ["s-1"], ["v-3"])
    outcome = run("relations", {"object_ref": estate.hold("g-1").ref, **VMS_BELOW, "depth": 2})

    assert outcome.refusal is None, outcome.refusal
    answer = outcome.answer
    assert [one["name"] for one in answer.rows] == ["lnx-app-017", "win-app-005"]
    assert answer.summary["set_note"] == (f"Read from NG's {SERVER_MAP['label']} map, which links these to what NG "
                                          f"relates below {GROUP}. What lies below 1 object that NG relates below "
                                          f"{GROUP} was not read or looked for on the map, so these may not be all "
                                          "of them.")
    [claim] = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]},
                      fresh=[answer.refs_out.result_ref])
    assert claim["verification"]["passed"] and claim["complete"] is False, claim


def _told(request: dict[str, Any]) -> dict[str, Any]:
    return json.loads(request["messages"][-1]["content"])


def test_the_turn_asking_which_vms_use_the_host_group_lists_them(ask, estate, group):
    group("v-5")
    _typed(estate, ["e-3"], ["m-5", "m-6"], ["s-1"], ["v-3"])

    def the_way_down(request: dict[str, Any]) -> dict[str, Any]:
        return tool_calls(("relations", _told(request)["error"]["detail"]["retry_with"]))

    def count_them(request: dict[str, Any]) -> dict[str, Any]:
        told = _told(request)
        assert "error" not in told, told
        return tool_calls(("compose_answer", {"claims": [{"kind": "count",
                                                          "result_refs": [told["refs_out"]["result_ref"]]}],
                                              "language": "en"}))

    message, _model = ask(f"Which VMs use host group {GROUP}?", [
        tool_calls(("search_objects", {"query": GROUP, "name_op": "eq"})),
        tool_calls(("relations", {"object_ref": "o_1", "direction": "children", "kind": "vm"})),
        the_way_down,
        count_them,
    ])
    [claim] = message["claims"]
    assert claim["kind"] == "count" and claim["count"] == 2, claim
    shown = json.dumps(message["blocks"], ensure_ascii=False)
    assert "lnx-app-017" in shown and "win-app-005" in shown
    assert "hold no object" not in shown


def test_counterpart_a_group_whose_every_part_was_looked_for_is_said_as_holding_none(run, estate, monkeypatch):
    monkeypatch.setitem(fx.OBJECTS, "g-1", (GROUP, "eseries", "host_group", ARRAY))
    estate.below("g-1", "h-1").below("g-1", kind="vm").no_parents_of_kind("g-1", "vm")
    estate.below("h-1", "v-5").below("v-5")
    estate.maps("eseries", SAN_MAP, SERVER_MAP).kind_maps("vmware", "vm")
    for one in (SAN_MAP, SERVER_MAP):
        estate.drawn(one, "g-1", [])
    estate.ng.add("POST", "exporter/topology", body={"type": SAN_MAP["type"], **WHOLE}, response=[san_row()])
    estate.ng.add("POST", "exporter/topology", body={"type": SERVER_MAP["type"], **WHOLE},
                  response=[server_row(*path) for path in SERVER_PATHS])
    refusal = run("relations", {"object_ref": estate.hold("g-1").ref, **VMS_BELOW}).refusal

    assert refusal.code == "unsupported"
    assert refusal.message.endswith(f"The paths of these maps that name {GROUP} or what NG relates below it hold no "
                                    "object of kind 'vm'.")
    assert refusal.detail["types"] == []
    assert "none is offered" in refusal.detail["next_step"]
