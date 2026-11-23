"""An address search that matches a set answers the set (never a question, except eq on several objects); and a
listing's word condition, when it keeps nothing, is judged against the values NG actually records."""

from __future__ import annotations

from typing import Any

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.testing import StaticCatalog


def _search(estate, params: dict[str, Any], rows: list[dict[str, Any]]) -> None:
    estate.ng.add("GET", "architecture/search", params=params,
                  response={"metadata": {"start": 0, "end": 199, "max": 0, "page": 0, "total": len(rows),
                                         "limit": params["limit"]}, "items": rows})


def _hosts(estate, count: int) -> list[dict[str, Any]]:
    return [dict(estate.found(f"id-{n}", f"db0{n}", "vmware", "vm"), matched_ips=[f"10.22.111.{n}"])
            for n in range(count)]


def test_the_beginning_of_an_address_answers_the_set_it_found(run, estate, store, ctx, clock, fake_ng):
    _search(estate, {"ip_op": "prefix", "limit": 200, "ip": "10.22"}, _hosts(estate, 6))
    answer = run("find_by_address", {"value": "10.22", "operator": "prefix"},
                 sentence="find IP starts with 10.22").answer
    made = store.get_selection(ctx, answer.refs_out.selection_ref)
    assert made.total_count == 6 and made.complete
    held = [store.get_object_ref(ctx, one.ref) for one in answer.refs_out.object_refs]
    assert len(held) == 6 and {one.status for one in held} == {"determined"}
    assert "candidates" not in answer.extras
    # the set is counted and listed from its result, never asked about
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={answer.refs_out.result_ref})
    message = build_message(compose_answer([{"kind": "count", "result_refs": [answer.refs_out.result_ref]}], env),
                            thread_id=ctx.thread_id, turn_seq=1, created_at=clock(), trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message")
    [claim] = message["claims"]
    assert claim["kind"] == "count" and claim["count"] == 6 and message["blocks"][0]["type"] == "table"


def test_several_objects_of_one_whole_address_are_still_a_question(run, estate, store, ctx):
    rows = [dict(estate.found("id-a", "db01", "vmware", "vm"), matched_ips=["10.22.111.5"]),
            dict(estate.found("id-b", "db02", "vmware", "vm"), matched_ips=["10.22.111.5"])]
    _search(estate, {"ip_op": "eq", "limit": 10, "ip": "10.22.111.5"}, rows)
    answer = run("find_by_address", {"value": "10.22.111.5"}, sentence="What is 10.22.111.5?").answer
    assert answer.refs_out.selection_ref is None
    assert {one["status"] for one in answer.extras["candidates"]} == {"candidate"}


def test_a_range_of_parts_of_addresses_is_refused_never_filled_in(run, estate):
    outcome = run("find_by_address", {"value": "10.22-12.22", "operator": "range"},
                  sentence="objects with an IP between 10.22 and 12.22")
    assert outcome.refusal_code == "malformed_request" and estate.ng.requests == []
    refusal = outcome.refusal
    assert refusal.message.startswith("A range needs two whole addresses")
    assert refusal.detail["not_whole"] == ["10.22", "12.22"] and refusal.detail["for_person"] is True
    outcome = run("find_by_address", {"value": "x", "operator": "range", "ip_from": "10.22.0.1", "ip_to": "12.22"})
    assert outcome.refusal_code == "malformed_request" and outcome.refusal.detail["not_whole"] == ["12.22"]


def test_a_range_of_two_whole_addresses_is_read_as_a_set(run, estate, store, ctx):
    _search(estate, {"ip_op": "range", "limit": 200, "ip": "10.22.0.1", "ip_from": "10.22.0.1",
                     "ip_to": "10.22.0.254"}, _hosts(estate, 2))
    answer = run("find_by_address", {"value": "10.22.0.1-10.22.0.254"}).answer
    assert answer.extras["operator_used"] == "range"
    assert store.get_selection(ctx, answer.refs_out.selection_ref).total_count == 2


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


def _list(run, value: str, **more: Any):
    return run("list_objects", {"scope": {"platform": "vmware", "kind": "vm"},
                                "conditions": [{"key": "power_state", "op": "eq", "value": value}], **more},
               sentence=f"List VMware VMs that are {value}")


def test_a_word_no_object_carries_is_none_passed_with_the_values_they_have(run, estate):
    estate.architecture()
    _listing(estate, "running")
    _values(estate, ["on", "on", "off"])
    outcome = _list(run, "running")
    assert outcome.ok, outcome.to_json()
    answer = outcome.answer
    assert answer.extras["count"] == 0 and answer.narrowed.asked == answer.narrowed.outside == 3
    # the word stays the person's: nothing reads it as "on"
    assert answer.narrowed.by == "Power state is running"
    assert answer.summary["values_not_carried"] == ("No object has Power state 'running'; the values they have "
                                                    "are on (2), off (1).")


def test_a_count_of_a_word_no_object_carries_is_none_passed_the_same_way(run, estate):
    estate.architecture()
    estate.ng.add("POST", "architecture/items",
                  body={"subject": {"subsystem": "vm", "hw_type": "vmware"},
                        "conditions": [{"key": "power_state", "op": "eq", "value": "running"}], "count": True},
                  response={"count": 0})
    _values(estate, ["on", "off"])
    answer = _list(run, "running", count_only=True).answer
    assert answer.narrowed.asked == answer.narrowed.outside == 2
    assert "'running'" in answer.summary["values_not_carried"]


def test_a_value_no_object_has_now_is_a_real_nothing(run, estate):
    estate.architecture()
    _listing(estate, "suspended")
    _values(estate, ["on", "off"])
    answer = _list(run, "suspended").answer
    assert answer.extras["count"] == 0 and answer.empty is not None
    assert answer.narrowed.outside == answer.narrowed.asked == 2


def test_two_reads_that_disagree_never_say_none_passed(run, estate):
    estate.architecture()
    _listing(estate, "suspended")
    _values(estate, ["on", "off", "suspended"])
    answer = _list(run, "suspended").answer
    assert answer.narrowed is None and any("disagree" in note for note in answer.notes)


def test_a_word_condition_that_kept_objects_reads_no_values(run, estate):
    estate.architecture()
    _listing(estate, "on", count=2)
    answer = _list(run, "on").answer
    assert answer.extras["count"] == 2 and "exporter/configuration" not in estate.paths("POST")
