"""The cores, threads and memory of the ESXi hosts are one total each through the whole chat."""

from __future__ import annotations

import json
from typing import Any

import pytest

from pyxbotagent.adapters.scripted import tool_calls

from .conftest import ESXI, SCOPE, esxi_hosts


def _last(request: dict[str, Any]) -> dict[str, Any]:
    return json.loads(request["messages"][-1]["content"])


def _offered(request: dict[str, Any], label: str) -> str:
    return next(one["ref"] for one in _last(request)["extras"]["measures"] if one["label"] == label)


def _turn(query: str, label: str, quantity: str, subject: dict[str, Any] | None = None) -> list[Any]:
    """A model that picks the offered measure by NG's label, asks for its total and says what it totalled."""
    def compose(request: dict[str, Any]) -> dict[str, Any]:
        made = _last(request)["refs_out"]
        return tool_calls(("compose_answer", {
            "claims": [{"kind": "value", "result_refs": [made["result_ref"]]}],
            "asked": [{"form": "total", "about": [made["selection_ref"] or "s_1"], "quantity": quantity}],
            "language": "en"}))

    return [tool_calls(("capabilities", {"scope": ESXI, "kind_of": "properties", "query": query})),
            lambda request: tool_calls(("read_properties", {"subject": subject or SCOPE, "set_aggregate": "sum",
                                                            "property_refs": [_offered(request, label)]})),
            compose]


def _said(message: dict[str, Any]) -> list[str]:
    assert all(claim["verification"]["passed"] for claim in message["claims"])
    return [claim["text"] for claim in message["claims"]]


@pytest.mark.parametrize("question, query, label, quantity, said", [
    ("How many CPU cores are in VMware ESXi servers?", "cpu cores", "Cores", "CPU cores",
     "Cores across 12 VMware ESXis: total 480 (12 of 12 have a value)."),
    ("How many CPU threads do the VMware ESXi servers have in total?", "threads", "Threads", "CPU threads",
     "Threads across 12 VMware ESXis: total 960 (12 of 12 have a value)."),
    ("How much memory do all VMware ESXi servers have in total?", "memory", "Memory total", "memory",
     "Memory total across 12 VMware ESXis: total 3 TiB (12 of 12 have a value).")])
def test_the_cores_threads_and_memory_of_the_esxi_hosts_are_one_total_each(ask, estate, question, query, label,
                                                                           quantity, said):
    estate.esxi()
    message, model = ask(question, _turn(query, label, quantity))
    assert _said(message) == [said]
    assert [block["type"] for block in message["blocks"]] == ["value"]
    assert len(model.requests) == 3


def test_the_threads_follow_the_cores_in_the_same_thread(ask, estate):
    estate.esxi()
    first, _model = ask("How many CPU cores are in VMware ESXi servers?", _turn("cpu", "Cores", "CPU cores"))
    second, _model = ask("and how many threads?", _turn("thread", "Threads", "threads", {"selection_ref": "s_1"}))
    assert _said(first) == ["Cores across 12 VMware ESXis: total 480 (12 of 12 have a value)."]
    assert _said(second) == ["Threads across 12 VMware ESXis: total 960 (12 of 12 have a value)."]
    assert second["turn_seq"] == 2


def test_the_cloned_hosts_of_one_name_are_each_counted_once(ask, estate):
    # esxi-01 to esxi-03 stand under all three vCenters: NG lists twelve objects, and each is one host
    estate.esxi()
    names = [host["label"] for host in esxi_hosts()]
    assert len(names) == 12 and len(set(names)) == 6
    message, _model = ask("How many CPU cores are in VMware ESXi servers?", _turn("cpu cores", "Cores", "CPU cores"))
    [claim] = message["claims"]
    assert claim["value"]["number"] == 480 and claim["text"].startswith("Cores across 12 VMware ESXis")


def test_a_host_without_the_value_is_left_out_of_the_total_and_said(ask, estate):
    estate.esxi(without={"hw_numCpuCores": [esxi_hosts()[4]["item_id"]]})
    message, _model = ask("How many CPU cores are in VMware ESXi servers?", _turn("cpu cores", "Cores", "CPU cores"))
    assert _said(message) == ["Cores across 12 VMware ESXis: total 440 of the 11 that have a value (1 has no value, "
                              "left out of the total)."]


def test_a_first_pick_of_the_cpu_clock_is_put_right_to_the_cores(ask, estate):
    estate.esxi()
    steps = _turn("cpu", "CPU total", "CPU cores")
    steps += [lambda request: tool_calls(("read_properties", {"subject": SCOPE, "properties": ["hw_numCpuCores"],
                                                              "set_aggregate": "sum"})),
              steps[2]]
    message, _model = ask("How many CPU cores are in VMware ESXi servers?", steps)
    assert _said(message) == ["Cores across 12 VMware ESXis: total 480 (12 of 12 have a value)."]
