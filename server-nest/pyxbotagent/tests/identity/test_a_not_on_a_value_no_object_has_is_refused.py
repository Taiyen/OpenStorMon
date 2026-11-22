"""A 'not' condition on a word no object carries would keep every object ("toolsStatus is not running" where NG
writes guestToolsRunning and guestToolsNotRunning listed all 152 VMs as without tools): the listing is refused with
the values the objects do carry, never answered as 'all passed'. A word some object carries is listed as asked."""

from __future__ import annotations

from typing import Any

SUBJECT = {"subsystem": "vm", "hw_type": "vmware"}
STATES = ["guestToolsRunning", "guestToolsRunning", "guestToolsNotRunning"]


def _values(estate) -> None:
    estate.ng.add("POST", "exporter/configuration",
                  body={"subject": SUBJECT, "typed": True, "properties": ["toolsStatus"]},
                  response=[{"item_id": f"vm-{n}", "label": f"app0{n}", "hw_type": "vmware", "subsystem": "vm",
                             "configuration": {"toolsStatus": {"value": state, "raw": state, "type": "string",
                                                               "label": "Tools Status"}}}
                            for n, state in enumerate(STATES)])


def _listing(estate, value: str, kept: list[int]) -> None:
    estate.ng.add("POST", "architecture/items",
                  body={"subject": SUBJECT, "conditions": [{"key": "toolsStatus", "op": "ne", "value": value}],
                        "page": 1, "limit": 1000},
                  response={"count": len(kept), "page": 1, "limit": 1000, "items": [
                      {"item_id": f"vm-{n}", "label": f"app0{n}", "hw_type": "vmware", "subsystem": "vm"}
                      for n in kept]})


def _list(run, value: str) -> Any:
    return run("list_objects", {"scope": {"platform": "vmware", "kind": "vm"},
                                "conditions": [{"key": "toolsStatus", "op": "neq", "value": value}]},
               sentence="show VMs where VMware tools are not running")


def test_not_a_word_no_vm_carries_is_refused_with_the_values_they_have(run, estate):
    estate.architecture()
    _values(estate)
    outcome = _list(run, "running")
    assert not outcome.ok and outcome.refusal.code == "unknown_scope_value", outcome.to_json()
    message = outcome.refusal.message
    assert "No object has Tools Status 'running'" in message
    assert "guestToolsRunning (2), guestToolsNotRunning (1)" in message
    detail = outcome.refusal.detail
    assert detail["not_a_value"] == ["running"] and detail["op"] == "neq"
    assert [one["value"] for one in detail["values_recorded"]] == ["guestToolsRunning", "guestToolsNotRunning"]
    # nothing was listed: NG's listing would have kept every VM
    assert not [path for method, path, _body in estate.ng.requests if path.endswith("architecture/items")]


def test_not_a_value_some_vm_carries_is_listed_as_asked(run, estate):
    estate.architecture()
    _values(estate)
    _listing(estate, "guestToolsRunning", kept=[2])
    outcome = _list(run, "guestToolsRunning")
    assert outcome.ok, outcome.to_json()
    assert outcome.answer.extras.get("count") == 1 or outcome.answer.summary.get("count") == 1
