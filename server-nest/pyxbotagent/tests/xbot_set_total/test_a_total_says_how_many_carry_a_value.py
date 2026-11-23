"""A set total says how many objects carry a value, is only ever theirs, and an average is never said as a sum."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.core.refs import GrainCount, ObjectRef, Order, Origin, Recipe, Selection, SelectionOrigin
from pyxbotagent.testing import SAMPLE_NOW_MS

from .conftest import CONFIGURATION, esxi_hosts, typed

CORES = "hw_numCpuCores"
SCOPE = {"scope": {"platform": "vmware", "kind": "esxi"}}


def _total(bench, estate, values: dict[str, Any], mode: str = "sum", *, hosts=None):
    estate.definitions().configuration(CORES, values, hosts=hosts)
    outcome = bench.run("read_properties", {"subject": SCOPE, "properties": [CORES], "set_aggregate": mode},
                        sentence="How many CPU cores are in VMware ESXi servers?")
    assert outcome.ok, outcome.to_json()
    return outcome.answer


def _first(message: dict[str, Any]) -> tuple[dict[str, Any], dict[str, Any]]:
    return message["claims"][0], message["blocks"][0]


def test_a_host_without_the_value_is_left_out_of_the_total_and_said(bench, estate):
    hosts = esxi_hosts()[:4]
    values = {hosts[0]["item_id"]: 16, hosts[1]["item_id"]: 24, hosts[2]["item_id"]: 24}
    answer = _total(bench, estate, values, hosts=hosts)
    message = bench.compose({"kind": "property", "result_refs": [answer.refs_out.result_ref], "property": CORES})

    claim, block = _first(message)
    assert claim["text"] == ("Cores across 4 VMware ESXis: total 64 of the 3 that have a value (1 has no value, "
                             "left out of the total).")
    assert claim["value"]["number"] == 64 and claim["source"]["rows_used"] == 3
    # the value block shows no sentence: what was left out stands beside the number
    assert "1 object of the set had no value or could not be read and is not in it" in [
        badge["text"] for badge in block["badges"]]
    assert block["config"]["subject"]["label"] == "4 VMware ESXis"


def test_words_where_a_number_should_be_are_left_out_like_a_missing_value(bench, estate):
    hosts = esxi_hosts()[:3]
    answer = _total(bench, estate, {hosts[0]["item_id"]: 40, hosts[1]["item_id"]: "n/a"}, hosts=hosts)
    message = bench.compose({"kind": "value", "result_refs": [answer.refs_out.result_ref]})
    claim, _block = _first(message)
    assert claim["text"] == ("Cores across 3 VMware ESXis: total 40 of the 1 that has a value (2 have no value, "
                             "left out of the total).")


def _held(bench, hosts: list[dict[str, Any]]) -> str:
    for host in hosts:
        bench.store.put_object_ref(bench.ctx, ObjectRef(
            ref=bench.store.allocate_ref(bench.ctx, "o"), item_id=host["item_id"], class_="virtualization",
            platform="vmware", kind="esxi", name=host["label"], verified_by="search", verified_at=SAMPLE_NOW_MS,
            status="determined", candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase=host["label"])))
    ref = bench.store.allocate_ref(bench.ctx, "s")
    bench.store.put_selection(bench.ctx, Selection(
        ref=ref, recipe=Recipe(tool="list_objects", args={}), item_ids=[host["item_id"] for host in hosts],
        grains=[GrainCount(platform="vmware", kind="esxi", count=len(hosts))],
        order=Order(label="in the order NG listed them"), filters=[], complete=True, total_count=len(hosts),
        origin=SelectionOrigin(turn_seq=1, operation="tool"), result_ref=None, created_at=bench.clock()))
    return ref


def test_a_held_host_ng_did_not_return_is_never_in_the_total(bench, estate):
    hosts = esxi_hosts()[:3]
    selection = _held(bench, hosts)
    estate.definitions()
    bench.ng.add("POST", CONFIGURATION, body={"uuids": [host["item_id"] for host in hosts], "typed": True,
                                             "properties": [CORES]},
                 response=[{"item_id": host["item_id"], "label": host["label"], "hw_type": "vmware",
                            "subsystem": "esxi", "parent": host["parent"],
                            "configuration": {CORES: typed(value, "Cores")}}
                           for host, value in zip(hosts[:2], (16, 24))])
    outcome = bench.run("read_properties", {"subject": {"selection_ref": selection}, "properties": [CORES],
                                            "set_aggregate": "sum"})
    assert outcome.ok, outcome.to_json()
    message = bench.compose({"kind": "value", "result_refs": [outcome.answer.refs_out.result_ref]})
    claim, _block = _first(message)
    assert claim["text"] == ("Cores across 3 VMware ESXis: total 40 of the 2 that have a value (1 could not be "
                             "read, left out of the total).")


@pytest.mark.parametrize("mode, number, said, title", [("avg", 20, "average 20", "Average of Cores"),
                                                        ("min", 16, "minimum 16", "Minimum of Cores"),
                                                        ("max", 24, "maximum 24", "Maximum of Cores")])
def test_an_average_or_an_extreme_is_said_as_such_never_as_a_sum(bench, estate, mode, number, said, title):
    hosts = esxi_hosts()[:2]
    answer = _total(bench, estate, {hosts[0]["item_id"]: 16, hosts[1]["item_id"]: 24}, mode, hosts=hosts)
    message = bench.compose({"kind": "value", "result_refs": [answer.refs_out.result_ref]})
    claim, block = _first(message)
    assert claim["text"] == f"Cores across 2 VMware ESXis: {said} (2 of 2 have a value)."
    assert claim["values_mode"] == mode and claim["value"]["number"] == number
    assert "total" not in claim["text"] and "40" not in claim["text"] and block["title"] == title


def _esxi_rows(value: float | None = 40.0) -> list[dict[str, Any]]:
    """Rows as read_metrics keeps them, with NG's labels written beside the keys."""
    return [{"item_id": host["item_id"], "object_ref": None, "name": host["label"], "platform": "vmware",
             "platform_label": "VMware", "kind": "esxi", "kind_label": "ESXi", "parent": host["parent"],
             "unit": "CPU core", "value": value, "text": f"{value:g} CPU core" if value is not None else "no value"}
            for host in esxi_hosts()]


def test_a_metric_total_over_a_whole_kind_names_the_kind_and_how_many_carry_a_value(bench):
    total = {"label": "esxi", "value": 480.0, "unit": "CPU core", "text": "480 CPU core", "items_count": 12,
             "items_dropped": {"acl": 0, "no_data": 0}, "mode": "sum"}
    result, metric = bench.metric_total(_esxi_rows(), total, key="cpu_total_cores", label="Total", unit="cpu_core",
                                        period={"kind": "latest"})
    message = bench.compose({"kind": "value", "result_refs": [result], "measure_ref": metric})
    claim, block = _first(message)
    assert claim["text"] == "CPU total across 12 VMware ESXis right now: total 480 CPU core (12 of 12 have a value)."
    assert block["title"] == "Total of CPU total" and block["config"]["subject"]["label"] == "12 VMware ESXis"


def test_counterexample_a_metric_total_short_of_hidden_objects_is_theirs_only(bench):
    total = {"label": "esxi", "value": 440.0, "unit": "CPU core", "text": "440 CPU core", "items_count": 11,
             "items_dropped": {"acl": 1, "no_data": 0}, "mode": "sum"}
    result, metric = bench.metric_total(_esxi_rows(), total, key="cpu_total_cores", label="Total", unit="cpu_core",
                                        period={"kind": "latest"})
    message = bench.compose({"kind": "value", "result_refs": [result], "measure_ref": metric})
    claim, _block = _first(message)
    assert claim["text"] == ("CPU total across 12 VMware ESXis right now: total 440 CPU core of the 11 that have a "
                             "value (1 could not be read, left out of the total).")


def test_the_admins_count_draft_over_a_read_asked_for_its_total_says_the_total_first(bench):
    # a count over a read of CPU total says how many hosts, never how many cores
    total = {"label": "esxi", "value": 480.0, "unit": "CPU core", "text": "480 CPU core", "items_count": 12,
             "items_dropped": {"acl": 0, "no_data": 0}, "mode": "sum"}
    result, _metric = bench.metric_total(_esxi_rows(), total, key="cpu_total_cores", label="Total", unit="cpu_core",
                                         period={"kind": "latest"})
    message = bench.compose({"kind": "count", "result_refs": [result]})
    assert [claim["kind"] for claim in message["claims"]] == ["value", "count"]
    assert message["claims"][0]["text"] == ("CPU total across 12 VMware ESXis right now: total 480 CPU core (12 of 12 "
                                            "have a value).")


@pytest.mark.parametrize("labels, noun", [(("Host", "Host"), "Hosts"), (("Host", "Node"), "objects")])
def test_a_total_over_several_platforms_names_their_kind_only_when_they_share_it(bench, labels, noun):
    rows = [{"item_id": f"{platform}-{index}", "object_ref": None, "name": f"{platform}-{index}",
             "platform": platform, "platform_label": platform.capitalize(), "kind": "host", "kind_label": label,
             "parent": None, "unit": "CPU core", "value": 32.0, "text": "32 CPU core"}
            for platform, label in zip(("nutanix", "proxmox"), labels) for index in (1, 2)]
    total = {"label": "host", "value": 128.0, "unit": "CPU core", "text": "128 CPU core", "items_count": 4,
             "items_dropped": {"acl": 0, "no_data": 0}, "mode": "sum"}
    result, metric = bench.metric_total(rows, total, key="cpu_total_cores", label="Total", unit="cpu_core",
                                        period={"kind": "latest"})
    message = bench.compose({"kind": "value", "result_refs": [result], "measure_ref": metric})
    claim, _block = _first(message)
    assert claim["text"] == f"CPU total across 4 {noun} right now: total 128 CPU core (4 of 4 have a value)."
