"""A listing whose condition kept nothing is a result: "none passed", with the word as the person asked it and the
values the objects do carry beside it (the word is never swapped for one NG records)."""

from __future__ import annotations

from typing import Any

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.testing import StaticCatalog


def _listing(estate, value: str, count: int = 0) -> None:
    estate.ng.add("POST", "architecture/items",
                  body={"subject": {"subsystem": "vm", "hw_type": "vmware"},
                        "conditions": [{"key": "power_state", "op": "eq", "value": value}], "page": 1,
                        "limit": 1000},
                  response={"count": count, "page": 1, "limit": 1000, "items": [
                      {"item_id": f"vm-{n}", "label": f"app0{n}", "hw_type": "vmware", "subsystem": "vm"}
                      for n in range(count)]})


def _values(estate, states: list[str]) -> None:
    estate.ng.add("POST", "exporter/configuration",
                  body={"subject": {"subsystem": "vm", "hw_type": "vmware"}, "typed": True,
                        "properties": ["power_state"]},
                  response=[{"item_id": f"vm-{n}", "label": f"app0{n}", "hw_type": "vmware", "subsystem": "vm",
                             "configuration": {"power_state": {"value": state, "raw": state, "type": "string",
                                                               "label": "Power state"}}}
                            for n, state in enumerate(states)])


def _compose(answer, store, ctx, clock, fake_ng, kind: str) -> dict[str, Any]:
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={answer.refs_out.result_ref})
    message = build_message(compose_answer([{"kind": kind, "result_refs": [answer.refs_out.result_ref]}], env),
                            thread_id=ctx.thread_id, turn_seq=1, created_at=clock(), trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message")
    return message


def _list(run, value: str):
    return run("list_objects", {"scope": {"platform": "vmware", "kind": "vm"},
                                "conditions": [{"key": "power_state", "op": "eq", "value": value}]},
               sentence=f"Which VMware VMs are {value}?").answer


def test_a_count_of_nothing_under_a_condition_is_said_as_none_passed_with_the_values(
        run, estate, store, ctx, clock, fake_ng):
    estate.architecture()
    _listing(estate, "off")
    _values(estate, ["on", "on", "on"])
    answer = _list(run, "off")
    message = _compose(answer, store, ctx, clock, fake_ng, "count")
    [claim] = message["claims"]
    assert claim["kind"] == "none_passed" and claim["verification"]["passed"], claim
    assert claim["text"].startswith('None of the 3 objects matched "Power state is off"')
    badges = [badge["text"] for block in message["blocks"] for badge in block["badges"]]
    assert "No object has Power state 'off'; the values they have are on (3)." in badges


def test_a_word_ng_does_not_use_is_never_read_as_one_it_does(run, estate, store, ctx, clock, fake_ng):
    estate.architecture()
    _listing(estate, "running")
    _values(estate, ["on", "on"])
    message = _compose(_list(run, "running"), store, ctx, clock, fake_ng, "none_passed")
    [claim] = message["claims"]
    assert claim["kind"] == "none_passed" and "running" in claim["text"] and "is on" not in claim["text"]
    said = " ".join(badge["text"] for block in message["blocks"] for badge in block["badges"])
    assert "'running'" in said and "on (2)" in said


def test_a_listing_that_kept_objects_says_no_values_beside_it(run, estate, store, ctx, clock, fake_ng):
    estate.architecture()
    _listing(estate, "on", count=2)
    answer = _list(run, "on")
    assert answer.narrowed is None and "values_not_carried" not in answer.summary
    [claim] = _compose(answer, store, ctx, clock, fake_ng, "count")["claims"]
    assert claim["kind"] == "count" and claim["count"] == 2


def test_a_platform_where_the_condition_kept_nothing_is_said_beside_the_objects_of_the_others(
        run, estate, store, ctx, clock, fake_ng):
    # 6 Oct: 'unused ports on SAN devices' counted Brocade's 25 'unused' ports; Brocade REST API writes 'free' and was
    # left out without a word
    estate.architecture()
    condition = [{"key": "power_state", "op": "eq", "value": "off"}]
    estate.ng.add("POST", "architecture/items",
                  body={"subject": {"class": "virtualization", "subsystem": "vm"}, "conditions": condition, "page": 1,
                        "limit": 1000},
                  response={"count": 2, "page": 1, "limit": 1000, "items": [
                      {"item_id": f"vm-{n}", "label": f"app0{n}", "hw_type": "vmware", "subsystem": "vm"}
                      for n in range(2)]})
    estate.ng.add("POST", "exporter/configuration",
                  body={"subject": {"class": "virtualization", "subsystem": "vm", "hw_type": "hyperv"}, "typed": True,
                        "properties": ["power_state"]},
                  response=[{"item_id": f"hv-{n}", "label": f"hv0{n}", "hw_type": "hyperv", "subsystem": "vm",
                             "configuration": {"power_state": {"value": state, "raw": state, "type": "string",
                                                               "label": "Power state"}}}
                            for n, state in enumerate(["stopped", "running", "running"])])
    answer = run("list_objects", {"scope": {"class": "virtualization", "kind": "vm"}, "conditions": condition},
                 sentence="Which VMs are off?").answer
    assert answer.summary["count"] == 2
    said = answer.summary["values_not_carried"]
    assert said.startswith("On Hyper-V: No object has Power state 'off'") and "running (2)" in said
    badges = [badge["text"] for block in _compose(answer, store, ctx, clock, fake_ng, "count")["blocks"]
              for badge in block["badges"]]
    assert said in badges


def _hyperv_listing(estate, condition, states: list[str], *, count_only: bool = False) -> None:
    estate.architecture()
    body = {"subject": {"class": "virtualization", "subsystem": "vm"}, "conditions": condition}
    if count_only:
        estate.ng.add("POST", "architecture/items", body={**body, "count": True},
                      response={"count": 2, "page": 1, "limit": 1000, "items": []})
        for platform, count in (("vmware", 2), ("hyperv", 0)):
            estate.ng.add("POST", "architecture/items",
                          body={"subject": {"class": "virtualization", "subsystem": "vm", "hw_type": platform},
                                "conditions": condition, "count": True},
                          response={"count": count, "page": 1, "limit": 1000, "items": []})
    else:
        estate.ng.add("POST", "architecture/items", body={**body, "page": 1, "limit": 1000},
                      response={"count": 2, "page": 1, "limit": 1000, "items": [
                          {"item_id": f"vm-{n}", "label": f"app0{n}", "hw_type": "vmware", "subsystem": "vm"}
                          for n in range(2)]})
    estate.ng.add("POST", "exporter/configuration",
                  body={"subject": {"class": "virtualization", "subsystem": "vm", "hw_type": "hyperv"}, "typed": True,
                        "properties": ["power_state"]},
                  response=[{"item_id": f"hv-{n}", "label": f"hv0{n}", "hw_type": "hyperv", "subsystem": "vm",
                             "configuration": {"power_state": {"value": state, "raw": state, "type": "string",
                                                               "label": "Power state"}}}
                            for n, state in enumerate(states)])


def test_a_count_alone_says_the_platform_where_the_condition_kept_nothing_too(run, estate):
    condition = [{"key": "power_state", "op": "eq", "value": "off"}]
    _hyperv_listing(estate, condition, ["stopped", "running"], count_only=True)
    answer = run("list_objects", {"scope": {"class": "virtualization", "kind": "vm"}, "conditions": condition,
                                  "count_only": True}, sentence="How many VMs are off?").answer
    assert answer.summary["count"] == 2
    assert answer.summary["values_not_carried"].startswith("On Hyper-V: No object has Power state 'off'")


def test_a_word_another_platform_writes_otherwise_is_said_as_it_writes_it(run, estate):
    condition = [{"key": "power_state", "op": "eq", "value": "powered off"}]
    _hyperv_listing(estate, condition, ["powered_off", "running"])
    answer = run("list_objects", {"scope": {"class": "virtualization", "kind": "vm"}, "conditions": condition},
                 sentence="Which VMs are powered off?").answer
    said = answer.summary["values_not_carried"]
    assert said.startswith("On Hyper-V: No object has Power state 'powered off'; NG writes it 'powered_off'")
