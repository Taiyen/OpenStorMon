"""The cores and threads turns replayed call for call through the runner, then the model following the check."""

from __future__ import annotations

import json
from typing import Any

from pyxbotagent.adapters.scripted import tool_calls

from .conftest import ESXI, SCOPE

CORES = "How many CPU cores are in VMware ESXi servers?"
THREADS = "How many CPU threads do the VMware ESXi servers have in total?"


def _last(request: dict[str, Any]) -> dict[str, Any]:
    return json.loads(request["messages"][-1]["content"])


def _offered(request: dict[str, Any], label: str, unit: str | None = None) -> str:
    return next(one["ref"] for one in _last(request)["extras"]["measures"]
                if one["label"] == label and (unit is None or one["unit"] == unit))


def _made(request: dict[str, Any], what: str = "result_ref") -> str:
    return _last(request)["refs_out"][what]


def _compose(claim: dict[str, Any], asked: list[dict[str, Any]]) -> dict[str, Any]:
    return tool_calls(("compose_answer", {"claims": [claim], "asked": asked, "language": "en"}))


def _told_key(request: dict[str, Any]) -> str:
    """The property the answer check names, as a model reads it off the check's message."""
    told = _last(request)["error"]["detail"]["errors"][0]
    return told.split("read_properties properties [", 1)[1].split("]", 1)[0]


def _total_of(request: dict[str, Any], subject: dict[str, Any]) -> dict[str, Any]:
    return tool_calls(("read_properties", {"subject": subject, "properties": [_told_key(request)],
                                           "set_aggregate": "sum"}))


def _value(request: dict[str, Any], quantity: str) -> dict[str, Any]:
    return _compose({"kind": "value", "result_refs": [_made(request)]},
                    [{"form": "total", "about": [_made(request, "selection_ref")], "quantity": quantity}])


def _texts(message: dict[str, Any]) -> list[str]:
    return [claim["text"] for claim in message["claims"]]


def test_the_cores_turn_as_called_now_offers_the_cores_and_a_table_answers_which(ask, estate):
    # the calls as the model made them: CPU total read by the offered ref, a property draft, form which
    estate.esxi()
    message, model = ask(CORES, [
        tool_calls(("capabilities", {"scope": ESXI, "kind_of": "properties", "query": "cpu"})),
        lambda request: tool_calls(("read_properties", {"subject": SCOPE,
                                                        "property_refs": [_offered(request, "CPU total")]})),
        lambda request: _compose({"kind": "property", "result_refs": [_made(request)],
                                  "property": _last(request)["summary"]["property_refs"][0]["ref"]},
                                 [{"form": "which", "about": [_made(request, "selection_ref")]}]),
    ])
    offered = [one["label"] for one in _last(model.requests[1])["extras"]["measures"]]
    assert "Cores" in offered and "Threads" in offered
    read = _last(model.requests[2])["summary"]
    assert read["other_properties"]["hw_numCpuCores"] == "Cores" and "set_total" in read
    # the table names every host, so no count is asked for in its place
    assert len(model.requests) == 3
    assert [block["type"] for block in message["blocks"]] == ["table"]


def test_the_cores_turn_with_the_ask_restated_ends_in_the_cores_total_never_in_ghz(ask, estate):
    estate.esxi()
    message, model = ask(CORES, [
        tool_calls(("capabilities", {"scope": ESXI, "kind_of": "properties", "query": "cpu"})),
        lambda request: tool_calls(("read_properties", {"subject": SCOPE, "set_aggregate": "sum",
                                                        "property_refs": [_offered(request, "CPU total")]})),
        lambda request: _value(request, "CPU cores"),
        lambda request: _total_of(request, SCOPE),
        lambda request: _value(request, "CPU cores"),
    ])
    assert _texts(message) == ["Cores across 12 VMware ESXis: total 480 (12 of 12 have a value)."]
    assert "Hz" not in json.dumps(message["claims"])
    assert _told_key(model.requests[3]) == "hw_numCpuCores"


def test_the_threads_follow_up_read_as_a_table_ends_in_the_total_960(ask, estate):
    estate.esxi()
    first, _model = ask(CORES, [
        tool_calls(("capabilities", {"scope": ESXI, "kind_of": "properties", "query": "cpu cores"})),
        lambda request: tool_calls(("read_properties", {"subject": SCOPE, "set_aggregate": "sum",
                                                        "property_refs": [_offered(request, "Cores")]})),
        lambda request: _value(request, "CPU cores"),
    ])
    assert _texts(first) == ["Cores across 12 VMware ESXis: total 480 (12 of 12 have a value)."]
    held = {"selection_ref": "s_1"}
    # an object ref the thread does not hold, the kind's offer for 'thread', Threads read by the set
    message, model = ask("and how many threads?", [
        tool_calls(("capabilities", {"object_ref": "o_1", "query": "thread"})),
        tool_calls(("capabilities", {"scope": ESXI, "query": "thread"})),
        lambda request: tool_calls(("read_properties", {"subject": held,
                                                        "property_refs": [_offered(request, "Threads")]})),
        lambda request: _compose({"kind": "property", "result_refs": [_made(request)]},
                                 [{"form": "total", "about": ["s_1"], "quantity": "threads"}]),
        lambda request: _total_of(request, held),
        lambda request: _compose({"kind": "value", "result_refs": [_made(request)]},
                                 [{"form": "total", "about": ["s_1"], "quantity": "threads"}]),
    ])
    assert _last(model.requests[4])["error"]["detail"]["errors"][0].startswith("no draft gives the total of threads")
    assert _texts(message) == ["Threads across 12 VMware ESXis: total 960 (12 of 12 have a value)."]


def test_a_count_of_the_hosts_drafted_for_the_cores_is_put_right_to_their_total(ask, estate):
    estate.esxi()
    message, model = ask(CORES, [
        tool_calls(("capabilities", {"scope": ESXI, "query": "cpu"})),
        lambda request: tool_calls(("read_metrics", {"subject": SCOPE, "period": {"kind": "latest"},
                                                     "measure_ref": _offered(request, "Total", "cpu_core")})),
        lambda request: _compose({"kind": "count", "result_refs": [_made(request)]},
                                 [{"form": "total", "about": [_made(request, "selection_ref")],
                                   "quantity": "CPU cores"}]),
        lambda request: _total_of(request, SCOPE),
        lambda request: _value(request, "CPU cores"),
    ])
    assert _told_key(model.requests[3]) == "hw_numCpuCores"
    assert _texts(message) == ["Cores across 12 VMware ESXis: total 480 (12 of 12 have a value)."]


def test_the_cores_metric_total_drafted_for_the_threads_is_put_right_to_960(ask, estate):
    estate.esxi()
    message, model = ask(THREADS, [
        tool_calls(("capabilities", {"scope": ESXI, "query": "cpu"})),
        lambda request: tool_calls(("read_metrics", {"subject": SCOPE, "period": {"kind": "latest"},
                                                     "set_aggregate": "sum",
                                                     "measure_ref": _offered(request, "Total", "cpu_core")})),
        lambda request: _compose({"kind": "value", "result_refs": [_made(request)]},
                                 [{"form": "total", "about": [_made(request, "selection_ref")],
                                   "quantity": "CPU threads"}]),
        lambda request: _total_of(request, SCOPE),
        lambda request: _value(request, "CPU threads"),
    ])
    assert _told_key(model.requests[3]) == "hw_numCpuThreads"
    assert _texts(message) == ["Threads across 12 VMware ESXis: total 960 (12 of 12 have a value)."]
    assert "480" not in json.dumps(message["claims"])
