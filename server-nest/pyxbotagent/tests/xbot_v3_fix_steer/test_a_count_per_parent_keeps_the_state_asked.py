"""'How many VMs are running on host X' read as a figure per parent counts the children kept to the state asked."""

from __future__ import annotations

import json
from typing import Any

import pytest

from pyxbotagent.adapters.scripted import tool_calls

from tests.xbot_state_condition.conftest import ESXI, HOSTS, NUTANIX

QUESTION = f"How many VMs are running on ESXi server {ESXI}?"
QUANTITY = f"VMs running on ESXi server {ESXI}"
RUNNING = [{"key": "power_state", "op": "eq", "value": "running"}]


@pytest.fixture
def agent_catalog(signed_catalog):
    return signed_catalog


def _seen(hosts, host_id: str):
    """The host and its VMs, with the host itself as NG's access check answers it."""
    name, platform, kind, _vms = HOSTS[host_id]
    hosts.host(host_id)
    hosts.ng.add("POST", "exporter/configuration", body={"uuids": [host_id], "typed": True, "properties": []},
                 response=[{"item_id": host_id, "label": name, "hw_type": platform, "subsystem": kind,
                            "parent": None, "configuration": {}}])
    return hosts


def _last(request: dict[str, Any]) -> dict[str, Any]:
    return json.loads(request["messages"][-1]["content"])


def _told(request: dict[str, Any]) -> str:
    return " ".join(_last(request)["error"]["detail"]["errors"])


def _host(request: dict[str, Any]) -> str:
    return _last(request)["refs_out"]["object_refs"][0]["ref"]


def _per_host(host: str, **more: Any) -> dict[str, Any]:
    return tool_calls(("aggregate_related", {"parent": {"object_ref": host}, "child_kind": "vm", **more}))


def _compose(request: dict[str, Any], host: str, **asked: Any) -> dict[str, Any]:
    return tool_calls(("compose_answer", {
        "claims": [{"kind": "count", "result_refs": [_last(request)["refs_out"]["result_ref"]]}],
        "asked": [{"form": "count", "about": [host], "quantity": QUANTITY, "evidence": "inventory", **asked}],
        "language": "en"}))


def _texts(message: dict[str, Any]) -> list[str]:
    return [claim["text"] for claim in message["claims"]]


def _checks(message: dict[str, Any]) -> list[str]:
    return [one["summary"] for one in message["trace"] if one["kind"] == "check"]


def test_the_esxi_02_pick_replayed_with_its_state_counts_the_8_running(ask_hosts, hosts):
    # the calls after the pick on the lab: the VMs per host counted, then the count drafted with the state asked
    _seen(hosts, "e-2")
    held: dict[str, Any] = {}

    def count_every_vm(request):
        held["host"] = _host(request)
        return _per_host(held["host"], statistic="count")

    def draft_it(request):
        return _compose(request, held["host"], in_state="running")

    def count_as_told(request):
        held["told"] = _told(request)
        return _per_host(held["host"], statistic="count_where", conditions=RUNNING)

    def draft_again(request):
        return _compose(request, held["host"], in_state="running")

    message, model = ask_hosts(QUESTION, [tool_calls(("search_objects", {"query": ESXI})), count_every_vm, draft_it,
                                          count_as_told, draft_again])

    told = held["told"]
    assert "aggregate_related" in told and "count_where" in told, told
    assert "{key: 'power_state', op: 'eq', value: 'running'}" in told and "poweredOn" in told, told
    assert len(model.requests) == 5
    assert _texts(message) == [f'Number of VMs matching "Power State is running" per ESXi: {ESXI} 8. 8 of the 14 VMs '
                               'match.']


def test_a_count_kept_to_running_from_the_start_passes_as_it_stands(ask_hosts, hosts):
    _seen(hosts, "e-2")
    held: dict[str, Any] = {}

    def count_running(request):
        held["host"] = _host(request)
        return _per_host(held["host"], statistic="count_where", conditions=RUNNING)

    message, model = ask_hosts(QUESTION, [tool_calls(("search_objects", {"query": ESXI})), count_running,
                                          lambda request: _compose(request, held["host"], in_state="running")])
    assert len(model.requests) == 3
    assert not [one for one in _checks(message) if one.startswith("answer check")]
    assert _texts(message) == [f'Number of VMs matching "Power State is running" per ESXi: {ESXI} 8. 8 of the 14 VMs '
                               'match.']


def test_counterexample_an_ask_without_a_state_takes_every_vm_as_before(ask_hosts, hosts):
    # the words of the sentence are never read for a state: only the ask restated says one
    _seen(hosts, "e-2")
    held: dict[str, Any] = {}

    def count_every_vm(request):
        held["host"] = _host(request)
        return _per_host(held["host"], statistic="count")

    message, model = ask_hosts(QUESTION, [tool_calls(("search_objects", {"query": ESXI})), count_every_vm,
                                          lambda request: _compose(request, held["host"])])
    assert len(model.requests) == 3
    assert _texts(message) == [f"Number of VMs per ESXi: {ESXI} 14. 14 VMs in all."]


def test_a_count_kept_to_another_property_is_still_sent_to_the_state(ask_hosts, hosts):
    _seen(hosts, "e-2")
    held: dict[str, Any] = {}

    def count_by_name(request):
        held["host"] = _host(request)
        return _per_host(held["host"], statistic="count_where",
                         conditions=[{"key": "name", "op": "contains", "value": "app", "axis": "column"}])

    def draft_it(request):
        return _compose(request, held["host"], in_state="running")

    def stop(request):
        held["told"] = _told(request)
        return tool_calls()

    _message, _model = ask_hosts(QUESTION, [tool_calls(("search_objects", {"query": ESXI})), count_by_name, draft_it,
                                            stop])
    assert "count_where" in held["told"] and "'power_state'" in held["told"], held["told"]


def test_vms_whose_state_ng_does_not_publish_are_said_beside_the_count(ask_hosts, hosts):
    _seen(hosts, "n-1").definitions("nutanix", "vm")
    held: dict[str, Any] = {}

    def count_every_vm(request):
        held["host"] = _host(request)
        return _per_host(held["host"], statistic="count")

    def keep_running(request):
        held["every"] = _last(request)["refs_out"]["result_ref"]
        return _per_host(held["host"], statistic="count_where", conditions=RUNNING)

    def say_both(request):
        refused = _last(request)["error"]
        assert refused["code"] == "unknown_measure", refused
        return tool_calls(("compose_answer", {
            "claims": [{"kind": "count", "result_refs": [held["every"]]},
                       {"kind": "unavailable", "result_refs": [], "unavailable_reason": "unknown_measure"}],
            "asked": [{"form": "count", "about": [held["host"]], "quantity": "VMs", "in_state": "running"}],
            "language": "en"}))

    message, model = ask_hosts(f"How many VMs are running on Nutanix host {NUTANIX}?", [
        tool_calls(("search_objects", {"query": NUTANIX})), count_every_vm, keep_running, say_both])
    assert len(model.requests) == 4
    assert not [one for one in _checks(message) if one.startswith("answer check")], _checks(message)
    assert [claim["kind"] for claim in message["claims"]] == ["count", "unavailable"]
