"""A map NG turned down is said by what NG answered: a licence only for 402, access for 401 and 403, time for time."""

from __future__ import annotations

import pytest

from pyxbotagent.core import schemas
from pyxbotagent.core.deadline import TimedNg
from pyxbotagent.testing import StaticCatalog, tool_ctx
from pyxbotagent.tools.registry import call_tool

from .conftest import SAN_MAP, SERVER_MAP

VMS_BELOW = {"direction": "children", "kind": "vm"}
HOLDS_NONE = "The paths of Storage - SAN Switch that name vol_backup_01 hold no object of kind 'vm'; "
NARROWED = {"type": SERVER_MAP["type"], "format": "json", "includeItemIds": True, "row_item_id": "v-5"}


def _volume_whose_server_map_is_turned_down(estate, error: dict | None) -> None:
    estate.below("v-5", kind="vm").below("v-5").no_parents_of_kind("v-5", "vm")
    estate.maps("eseries", SAN_MAP, SERVER_MAP).kind_maps("vmware", "vm")
    estate.drawn(SAN_MAP, "v-5", [])
    if error is not None:
        estate.ng.add("POST", "exporter/topology", body=NARROWED, error=error)


@pytest.mark.parametrize("status", [403, 401])
def test_a_map_ng_did_not_let_you_read_is_said_as_access_never_as_a_licence(run, estate, compose, status):
    _volume_whose_server_map_is_turned_down(estate, {"status": status, "body": "forbidden"})
    outcome = run("relations", {"object_ref": estate.hold("v-5").ref, **VMS_BELOW})

    refusal = outcome.refusal
    assert refusal.code == "unsupported"
    assert refusal.message.endswith(HOLDS_NONE + "Storage - Server/VM (NG did not confirm access to it) could not "
                                                 "be read.")
    assert refusal.detail["types"] == [SERVER_MAP]
    [claim] = compose({"kind": "unavailable", "result_refs": [], "unavailable_reason": "unsupported"}, fresh=[],
                      refused=(outcome,))
    assert claim["verification"]["passed"], claim
    assert "licence" not in claim["text"] and "did not confirm access to it" in claim["text"]


def test_counterpart_a_map_ng_answered_402_for_is_said_as_its_licence(run, estate):
    _volume_whose_server_map_is_turned_down(estate, {"status": 402, "body": "no licence"})
    refusal = run("relations", {"object_ref": estate.hold("v-5").ref, **VMS_BELOW}).refusal
    assert refusal.message.endswith(HOLDS_NONE + "Storage - Server/VM (NG has no API licence for it) could not be "
                                                 "read.")


def test_a_map_the_turn_had_no_time_left_for_says_so(estate, store, ctx, clock, labelled):
    _volume_whose_server_map_is_turned_down(estate, None)
    san_read = ("POST", "exporter/topology", {**NARROWED, "type": SAN_MAP["type"]})
    # the turn has time until the first map is read, and none after
    timed = TimedNg(estate.ng, lambda: 0.5 if san_read in estate.ng.requests else 60.0, reserve_s=0.0)
    outcome = call_tool("relations", tool_ctx(call=ctx, catalog=StaticCatalog(), clock=clock), store, timed,
                        {"object_ref": estate.hold("v-5").ref, **VMS_BELOW})
    schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")

    assert outcome.refusal.message.endswith(HOLDS_NONE + "Storage - Server/VM (the turn had no time left to read "
                                                         "it) could not be read.")
    assert outcome.refusal.detail["types"] == [SERVER_MAP]
