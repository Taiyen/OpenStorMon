"""Second review of the code read: a part searched that matched a whole name is that name; a kind the set is not of
stops the read; an ended turn says a standing XorMon error and offers no bare list for a measure question; a bare
concept keeps every side; everyday glue words do not stop the read."""

from __future__ import annotations

from typing import Any

import pytest

from tests.xbot_v3_table.test_code_reads_the_table_the_model_stopped_short_of import (  # noqa: F401
    SEARCH, TYPED, VOLUME_METRICS, WHICH, Lab, chat, code_steps, found, gave_up, gave_up_table, listed_typed, made, put_right_typed,
    real_catalog, step, storage_lab, texts, volumes_lab, world)

EMPTY = [step("compose_answer", {"claims": [], "language": "en"}),
         step("compose_answer", {"claims": [], "language": "en"})]


class SearchingLab(Lab):
    """XorMon's search answers every object whose name holds the query."""

    def answer(self, method: str, path: str, payload: Any) -> Any:
        if method == "GET" and path == SEARCH and isinstance(payload, dict) and payload.get("search"):
            query = str(payload["search"]).casefold()
            rows = [{**self.row(one), "parents": []} for one in self.items if query in one["label"].casefold()]
            return {"metadata": {"start": 0, "end": 199, "max": max(len(rows) - 1, 0), "page": 0,
                                 "total": len(rows), "limit": 10}, "items": rows}
        return super().answer(method, path, payload)


def two_eseries(ng) -> Lab:
    lab = SearchingLab(ng)
    lab.kind("eseries", "E-series", "device", "Device", metrics={},
             members=[("es-device", "SIM - eseries", None), ("es-2", "LAB - eseries", None)])
    lab.kind("eseries", "E-series", "volume", "Volume", metrics=VOLUME_METRICS,
             members=[(f"es-{at}", f"es-volume-{at:02d}", "es-device" if at <= 4 else "es-2") for at in range(1, 9)])
    return lab.record()


def esxi_hosts(ng) -> Lab:
    lab = SearchingLab(ng, class_="virtualization", class_label="Server")
    lab.kind("vmware", "VMware", "esxi", "ESXi", metrics={"cpu_utilization_percent": ("CPU %", "percent")},
             members=[("esx-4", "esxi-04.dr.lab.local", None), ("esx-5", "esxi-05.dr.lab.local", None)])
    lab.kind("vmware", "VMware", "vm", "VM", metrics={"cpu_utilization_percent": ("CPU %", "percent")},
             members=[(f"vm-{at}", f"app-vm-{at}", "esx-4" if at <= 3 else "esx-5") for at in range(1, 6)])
    return lab.record()


def count_over(tool: str):
    return lambda seen: {"claims": [{"kind": "count", "result_refs": [made(seen, tool, "result_ref")]}],
                         "language": "en"}


def partial_badges(message: dict[str, Any]) -> list[str]:
    return [badge["text"] for block in message["blocks"] for badge in block.get("badges") or []
            if badge.get("kind") == "partial"]


def test_a_part_searched_that_matched_the_whole_name_is_that_name(world):
    chat_, _lab = world(two_eseries)
    message, _ = chat_("How many volumes does SIM - eseries have?", [
        step("search_objects", {"query": "SIM"}),
        step("list_objects", lambda seen: {"scope": {"kind": "volume", "container_ref": found(seen, "SIM - eseries")}}),
        step("compose_answer", count_over("list_objects")), step("compose_answer", count_over("list_objects"))])
    assert not [one for one in partial_badges(message) if "found but not answered" in one], partial_badges(message)
    chat_, _lab = world(esxi_hosts)
    message, _ = chat_("How many VMs run on esxi-04.dr.lab.local?", [
        step("search_objects", {"query": "esxi-04"}),
        step("relations", lambda seen: {"object_ref": found(seen, "esxi-04.dr.lab.local"), "direction": "children",
                                        "kind": "vm"}),
        step("compose_answer", count_over("relations")), step("compose_answer", count_over("relations"))])
    assert not [one for one in partial_badges(message) if "found but not answered" in one], partial_badges(message)
    # 10df3064: the device's whole name searched within volumes, then every volume of the platform listed
    chat_, _lab = world(two_eseries)
    message, _ = chat_("How many volumes does SIM - eseries have?", [
        step("search_objects", {"query": "SIM - eseries", "scope": {"kind": "volume"}}),
        step("list_objects", {"scope": {"kind": "volume", "platforms": ["eseries"]}}),
        step("compose_answer", count_over("list_objects")), step("compose_answer", count_over("list_objects"))])
    assert "SIM - eseries was found but not answered" in " ".join(partial_badges(message)), partial_badges(message)


def lab_with_hosts(ng) -> Lab:
    lab = Lab(ng)
    lab.kind("3par", "3PAR", "device", "Device", metrics={}, members=[("3par-array", "3PAR 1", None)])
    lab.kind("3par", "3PAR", "volume", "Volume", metrics=VOLUME_METRICS,
             members=[(f"3par-v{at}", f"3par-vol-{at}", "3par-array") for at in range(1, 6)])
    lab.kind("3par", "3PAR", "host", "Host", metrics={"read_io": ("IO Read", "IOPS")},
             members=[("3par-h1", "esx-a", "3par-array"), ("3par-h2", "esx-b", "3par-array")])
    return lab.record()


def lab_with_snapshots(ng) -> Lab:
    lab = Lab(ng)
    lab.kind("3par", "3PAR", "device", "Device", metrics={}, members=[("3par-array", "3PAR 1", None)])
    lab.kind("3par", "3PAR", "volume", "Volume", metrics=VOLUME_METRICS,
             members=[(f"3par-v{at}", f"3par-vol-{at}", "3par-array") for at in range(1, 6)])
    lab.kind("3par", "3PAR", "snapshot", "Snapshot", metrics={}, members=[("3par-s1", "snap-1", "3par-array")])
    lab.kind("3par", "3PAR", "pool", "Pool", metrics={"read_io": ("IO Read", "IOPS")},
             members=[("3par-p1", "pool-a", "3par-array")])
    return lab.record()


@pytest.mark.parametrize("build, sentence", [
    (lab_with_hosts, "Show read IOPS of each volume of the 3PAR hosts last week"),
    (lab_with_hosts, "Show read IOPS of each 3PAR volume and host last week"),
    (lab_with_snapshots, "Show read IOPS of each 3PAR volume with snapshots last week"),
    (lab_with_snapshots, "Show read IOPS of each 3PAR volume per pool last week"),
])
def test_a_kind_the_set_is_not_of_stops_the_code_read(world, build, sentence):
    chat_, lab = world(build)
    message, _ = chat_(sentence, [step("list_objects", {"scope": {"kind": "volume", "platform": "3par"}}),
                                  gave_up_table("other"), gave_up_table("other")])
    assert (code_steps(message), lab.reads) == ([], []), sentence


def test_a_standing_xormon_error_is_said_when_the_turn_ends_without_drafts(world):
    chat_, lab = world(volumes_lab)
    lab.broken = {"resp_t_w"}

    def read_one(seen):
        offer = [one for one in seen if one.get("tool") == "capabilities"][-1]
        ref = next(one["ref"] for one in offer["refs_out"]["measure_refs"] if one["label"] == "Latency Write")
        return {"subject": {"selection_ref": made(seen, "combine_selections", "selection_ref")}, "measure_ref": ref,
                "period": {"kind": "rolling", "rolling": "lastWeek"}, "values": "avg"}

    message, _ = chat_(TYPED, listed_typed()[1:2] + listed_typed()[3:6] + [
        step("capabilities", {"scope": {"kind": "volume", "platforms": ["eseries", "compellent"]},
                              "query": "write latency"}), step("read_metrics", read_one)] + EMPTY)
    said = texts(message)
    assert ("did not read" not in said and "XorMon" in said and "name the object" not in said), said


def test_a_measure_question_ending_without_drafts_offers_no_bare_list(world):
    chat_, _lab = world(volumes_lab)
    message, _ = chat_("Show a table of the queue depth of each volume of SIM - eseries last week", [
        step("search_objects", {"query": "SIM - eseries"}),
        step("list_objects", lambda seen: {"scope": {"kind": "volume", "container_ref": found(seen, "SIM - eseries")}}),
        step("capabilities", lambda seen: {"scope": {"kind": "volume", "platform": "eseries"},
                                           "query": "queue depth"})] + EMPTY)
    assert "You can ask me to show" not in texts(message), texts(message)


def test_both_latencies_said_bare_keep_every_side(world, monkeypatch):
    from pyxbotagent.agent import runner

    monkeypatch.setattr(runner._TurnWork, "complete_read", lambda self, composed, **kw: composed)
    chat_, _lab = world(volumes_lab)
    message, _ = chat_(WHICH, listed_typed()[:-1] + [gave_up_table("other"), gave_up_table("other")])
    said = texts(message)
    assert "did not read their read IOPS, write IOPS and latency" in said, said


@pytest.mark.parametrize("sentence", [
    "I'd like to see read IOPS for every volume of 3PAR and NetApp during the last 7 days",
    "List all 3PAR and NetApp volumes together with their read and write IOPS from the last week",
])
def test_everyday_glue_words_do_not_stop_the_code_read(world, sentence):
    chat_, _lab = world(storage_lab)
    message, _ = chat_(sentence, [
        step("list_objects", {"scope": {"kind": "volume", "platform": "3par"}}),
        step("list_objects", {"scope": {"kind": "volume", "platform": "netapp"}}),
        step("combine_selections", lambda seen: {"op": "union", "a": made(seen, "list_objects", "selection_ref", 0),
                                                 "b": made(seen, "list_objects", "selection_ref", 1)}),
        gave_up_table("other"), gave_up_table("other")])
    assert code_steps(message) and message["claims"][0]["verification"]["passed"], texts(message)


def volumes_and_another_platforms_storage(ng) -> Lab:
    """The Lenovo estate beside a platform whose kind is called Storage, as Proxmox and XenServer have on .40."""
    lab = Lab(ng)
    lab.kind("eseries", "E-series", "device", "Device", metrics={}, members=[("es-device", "SIM - eseries", None)])
    lab.kind("eseries", "E-series", "volume", "Volume", metrics=VOLUME_METRICS,
             members=[(f"es-{at}", f"es-volume-{at:02d}", "es-device") for at in range(1, 17)])
    lab.kind("compellent", "Dell Compellent", "device", "Device", metrics={},
             members=[("sc-1", "SIM - compellent", None), ("sc-2", "SIM - compellent - 2", None)])
    lab.kind("compellent", "Dell Compellent", "volume", "Volume", metrics=VOLUME_METRICS,
             members=[(f"sc-v{at}", f"sc-volume-{at:02d}", "sc-1" if at <= 28 else "sc-2") for at in range(1, 57)])
    lab.kind("proxmox", "Proxmox", "storage", "Storage", metrics={}, members=[("pve-st1", "local-lvm", None)])
    return lab.record()


def test_a_kind_only_another_platform_records_does_not_stop_the_code_read(world):
    # ace64ba7: 'storage volumes' while Proxmox and XenServer record a kind called Storage
    chat_, lab = world(volumes_and_another_platforms_storage)
    message, _ = chat_(TYPED, listed_typed() + [gave_up_table("other", "placeholder")] + put_right_typed("other", "placeholder_noop"))
    assert code_steps(message) and message["claims"][0]["count"] == 72, texts(message)
