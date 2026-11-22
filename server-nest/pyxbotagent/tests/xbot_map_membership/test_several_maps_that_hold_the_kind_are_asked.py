"""Only the maps that link the object to the kind are asked about, and the words of the pick then read that map."""

from __future__ import annotations

import pytest

from .conftest import SAN_MAP, SERVER_MAP, server_row

VMS_BELOW = {"direction": "children", "kind": "vm"}
HOSTS_MAP = {"type": "storage-host-topology", "label": "Storage - Hosts"}
ASKED = "Which VMs use vol_backup_01?"


def _three_maps(estate):
    """The SAN map holds no VM; the Server/VM map and another map both link the volume to VMs."""
    estate.bare_volume("v-5")
    estate.maps("eseries", SAN_MAP, SERVER_MAP, HOSTS_MAP)
    estate.drawn(SERVER_MAP, "v-5", [server_row("e-2", "m-4", "v-5")])
    estate.drawn(HOSTS_MAP, "v-5", [server_row("e-1", "m-2", "v-5")])


def test_two_maps_holding_vms_are_asked_and_the_one_holding_none_is_not_offered(run, estate, compose):
    _three_maps(estate)
    outcome = run("relations", {"object_ref": estate.hold("v-5").ref, **VMS_BELOW}, sentence=ASKED)

    refusal = outcome.refusal
    assert refusal is not None and refusal.code == "ambiguous_subject"
    assert refusal.message == ("NG draws 2 maps for vol_backup_01 that link it to objects of kind 'vm' (Storage - "
                               "Server/VM and Storage - Hosts), and the question does not say which one is meant.")
    assert refusal.detail["types"] == [SERVER_MAP, HOSTS_MAP]
    assert "send this relations call again" in refusal.detail["next_step"]
    [claim] = compose({"kind": "question", "result_refs": [], "question": {
        "text": "", "why": "other", "allow_free_text": True,
        "options": [{"value": SERVER_MAP["type"]}, {"value": HOSTS_MAP["type"]}]}}, fresh=[], refused=(outcome,))
    assert [one["label"] for one in claim["options"]] == [SERVER_MAP["label"], HOSTS_MAP["label"]], claim


@pytest.mark.parametrize("picked, vm", [(SERVER_MAP, "lnx-app-009"), (HOSTS_MAP, "lnx-app-007")])
def test_after_the_pick_the_map_picked_answers(run, estate, picked, vm):
    _three_maps(estate)
    # a click keeps the question's words and adds the label of the option picked
    answer = run("relations", {"object_ref": estate.hold("v-5").ref, **VMS_BELOW},
                 sentence=f"{ASKED}\n{picked['label']}").answer
    assert answer is not None
    assert [one["name"] for one in answer.rows] == [vm] and answer.summary["map"]["label"] == picked["label"]
