"""Relations through NG's maps: maps that link the very same objects answer without a question; maps that differ ask."""

from __future__ import annotations

from tests.xbot_map_membership import conftest as fx
from tests.xbot_map_membership.conftest import ARRAY, SAN_MAP, SERVER_MAP, SERVER_PATHS, server_row, typed

ALL_MAP = {"type": "san-overview", "label": "SAN All"}
HOSTS_MAP = {"type": "storage-host-topology", "label": "Storage - Hosts"}
VMS = {"direction": "children", "kind": "vm"}
WHOLE = {"format": "json", "includeItemIds": True}
GROUP = "hg_vmware"


def _typed(estate, *columns: list[str]) -> None:
    for ids in columns:
        estate.ng.add("POST", "exporter/configuration", body={"uuids": ids, "typed": True, "properties": []},
                      response=[typed(one) for one in ids])


def _group_on_two_maps(estate, monkeypatch, second: dict[str, str], second_paths: list[tuple[str, str, str]]) -> None:
    """A host group whose host's volume two whole maps draw; NG relates no VM to the group itself."""
    monkeypatch.setitem(fx.OBJECTS, "g-1", (GROUP, "eseries", "host_group", ARRAY))
    estate.below("g-1", "h-1", "v-5").below("g-1", kind="vm").no_parents_of_kind("g-1", "vm")
    estate.below("h-1", "v-3").below("v-3").below("v-5")
    estate.parents("h-1", "s-1", "g-1").parents("v-3", "s-1", "p-1", "h-1").parents("v-5", "s-1", "p-1", "g-1")
    estate.maps("eseries", SERVER_MAP, second)
    for one in (SERVER_MAP, second):
        estate.drawn(one, "g-1", [])
    estate.ng.add("POST", "exporter/topology", body={"type": SERVER_MAP["type"], **WHOLE},
                  response=[server_row(*path) for path in SERVER_PATHS])
    estate.ng.add("POST", "exporter/topology", body={"type": second["type"], **WHOLE},
                  response=[server_row(*path) for path in second_paths])


def test_the_trace_two_maps_holding_the_same_objects_below_the_object_answer_without_a_question(
        run, estate, monkeypatch, compose):
    # relations children of a kind with depth 4, while two maps hold that kind below the object
    _group_on_two_maps(estate, monkeypatch, ALL_MAP, SERVER_PATHS)
    _typed(estate, ["e-3"], ["m-5", "m-6"], ["s-1"], ["v-3"])
    outcome = run("relations", {"object_ref": estate.hold("g-1").ref, **VMS, "depth": 4},
                  sentence=f"which VMs use {GROUP}")

    assert outcome.refusal is None, outcome.refusal
    answer = outcome.answer
    assert [one["name"] for one in answer.rows] == ["lnx-app-017", "win-app-005"]
    assert answer.summary["maps"] == [SERVER_MAP, ALL_MAP]
    assert answer.summary["set_note"].startswith(
        f"Read from NG's maps {SERVER_MAP['label']} and {ALL_MAP['label']}, which link the same objects; each links "
        f"these to what NG relates below {GROUP}")
    [claim] = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]},
                      fresh=[answer.refs_out.result_ref])
    assert claim["verification"]["passed"] and claim["count"] == 2 and claim["complete"] is True, claim


def test_one_object_on_two_maps_that_link_the_same_vm_is_answered_from_both(run, estate):
    estate.bare_volume("v-5")
    estate.maps("eseries", SAN_MAP, SERVER_MAP, HOSTS_MAP)
    estate.drawn(SERVER_MAP, "v-5", [server_row("e-2", "m-4", "v-5")])
    estate.drawn(HOSTS_MAP, "v-5", [server_row("e-2", "m-4", "v-5")])
    answer = run("relations", {"object_ref": estate.hold("v-5").ref, **VMS}, sentence="Which VMs use vol_backup_01?"
                 ).answer

    assert answer is not None
    assert [one["name"] for one in answer.rows] == ["lnx-app-009"]
    assert answer.summary["maps"] == [SERVER_MAP, HOSTS_MAP] and answer.summary["map"] == SERVER_MAP
    assert "without asking which map" in " ".join(answer.notes)


def test_what_the_rows_are_names_every_map_that_links_them(run, estate):
    estate.bare_volume("v-5")
    estate.maps("eseries", SAN_MAP, SERVER_MAP, HOSTS_MAP)
    estate.drawn(SERVER_MAP, "v-5", [server_row("e-2", "m-4", "v-5")])
    estate.drawn(HOSTS_MAP, "v-5", [server_row("e-2", "m-4", "v-5")])
    answer = run("relations", {"object_ref": estate.hold("v-5").ref, **VMS}, sentence="Which VMs use vol_backup_01?"
                 ).answer

    assert answer is not None
    rows_are = answer.summary["rows_are"]
    assert rows_are.startswith(f"objects of kind vm that NG's maps {SERVER_MAP['label']} and {HOSTS_MAP['label']} "
                               "each link to vol_backup_01"), rows_are
    assert rows_are.endswith(f"on the way on {SERVER_MAP['label']}"), rows_are


def test_what_the_rows_are_names_the_one_map_read_alone(run, estate):
    estate.bare_volume("v-5")
    estate.maps("eseries", SAN_MAP, SERVER_MAP)
    estate.drawn(SERVER_MAP, "v-5", [server_row("e-2", "m-4", "v-5")])
    answer = run("relations", {"object_ref": estate.hold("v-5").ref, **VMS}, sentence="Which VMs use vol_backup_01?"
                 ).answer

    assert answer is not None and "maps" not in answer.summary
    assert answer.summary["rows_are"].startswith(
        f"objects of kind vm that NG's {SERVER_MAP['label']} map links to vol_backup_01"), answer.summary["rows_are"]
    assert answer.summary["rows_are"].endswith("on the way"), answer.summary["rows_are"]


def test_maps_where_one_links_more_objects_than_the_other_are_still_asked(run, estate):
    estate.bare_volume("v-5")
    estate.maps("eseries", SAN_MAP, SERVER_MAP, HOSTS_MAP)
    estate.drawn(SERVER_MAP, "v-5", [server_row("e-2", "m-4", "v-5")])
    estate.drawn(HOSTS_MAP, "v-5", [server_row("e-2", "m-4", "v-5"), server_row("e-1", "m-2", "v-5")])
    outcome = run("relations", {"object_ref": estate.hold("v-5").ref, **VMS}, sentence="Which VMs use vol_backup_01?")

    refusal = outcome.refusal
    assert refusal is not None and refusal.code == "ambiguous_subject", outcome.to_json()
    assert refusal.detail["why"] == "kind_on_several_maps" and refusal.detail["types"] == [SERVER_MAP, HOSTS_MAP]


def test_showing_a_topology_is_still_the_persons_pick_even_where_the_maps_agree(run, estate):
    estate.bare_volume("v-5")
    estate.maps("eseries", SERVER_MAP, HOSTS_MAP)
    outcome = run("topology", {"subject": {"object_ref": estate.hold("v-5").ref}, "type": ""},
                  sentence="show the topology of vol_backup_01")

    refusal = outcome.refusal
    assert refusal is not None and refusal.code == "ambiguous_subject", outcome.to_json()
    assert estate.map_reads() == []

