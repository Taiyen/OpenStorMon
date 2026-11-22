"""Hardware identifiers use NG's actual substring field, never an IP operation."""

import pytest

from pyxbotagent.compose import ComposeEnv, compose_answer
from pyxbotagent.testing import StaticCatalog


@pytest.mark.parametrize("field,value,canonical", [
    ("wwn", "50:00:09:73:00:00:01:23", "5000097300000123"),
    ("wwn", "50-00-09-73-00-00-01-23", "5000097300000123"),
    ("wwn", "50000973000001AB", "50000973000001ab"),
    ("mac", "00:11:AA:33:44:55", "0011aa334455"),
    ("mac", "00-11-AA-33-44-55", "0011aa334455"),
    ("mac", "0011.AA33.4455", "0011aa334455"),
    ("volid", "60:00:AB:CD", "6000abcd"),
    ("volid", "12345", "12345"),
    ("wwn", "ABCD", "abcd"),
])
def test_explicit_identifier_fields_keep_substring_semantics_and_their_population(
        run, estate, store, ctx, field, value, canonical):
    estate.architecture()
    rows = [estate.found("one", "same", "vmware", "vm"), estate.found("two", "same", "vmware", "vm")]
    estate.ng.add("GET", "architecture/search", params={field: canonical, "limit": 200},
                  response={"metadata": {"total": 2, "limit": 200}, "items": rows})
    outcome = run("find_by_address", {"field": field, "value": value})
    assert outcome.ok, outcome.to_json()
    answer = outcome.answer
    assert answer.extras["operator_used"] == "contains"
    assert answer.extras["field_used"] == field and answer.extras["value_normalized"] == canonical
    assert "candidates" not in answer.extras
    selection = store.get_selection(ctx, answer.refs_out.selection_ref)
    assert selection.complete and selection.item_ids == ["one", "two"]
    result = store.get_result(ctx, answer.refs_out.result_ref)
    assert result.summary["address_field"] == field and result.summary["address_value"] == canonical
    assert result.recipe.args["field"] == field and result.recipe.args["value"] == canonical
    assert any("substring" in note for note in answer.notes)
    assert not any("matched_ip" in row for row in answer.rows)


@pytest.mark.parametrize("operator", ["eq", "prefix", "suffix", "range", "subnet"])
def test_identifier_fields_do_not_claim_unsupported_exact_or_ip_operations(run, estate, operator):
    outcome = run("find_by_address", {"field": "wwn", "value": "5000097300000123", "operator": operator})
    assert outcome.refusal_code == "unsupported"
    assert "contains" in outcome.refusal.message and not estate.ng.requests


@pytest.mark.parametrize("args", [
    {"field": "mac", "value": "00:GG:22:33:44:55"},
    {"field": "wwn", "value": "%"},
    {"field": "volid", "value": "ab_cd"},
    {"field": "mac", "value": "00112233445566"},
    {"field": "wwn", "value": "5000097300000123", "ip_from": "10.0.0.1"},
])
def test_invalid_identifier_shapes_or_ip_bounds_are_refused_before_ng(run, estate, args):
    outcome = run("find_by_address", args)
    assert outcome.refusal_code == "malformed_request" and not estate.ng.requests


@pytest.mark.parametrize("value", ["50:00:09:73:00:00:01:23", "5000097300000123", "00:11:22:33:44:55",
                                    "0011.2233.4455"])
def test_ambiguous_hardware_identifier_without_a_field_is_not_silently_an_ip(run, estate, value):
    outcome = run("find_by_address", {"value": value})
    assert outcome.refusal_code == "malformed_request" and not estate.ng.requests
    assert "field" in outcome.refusal.message


def test_explicit_ip_can_name_an_ipv6_that_also_looks_like_a_wwn(run, estate):
    value = "50:00:09:73:00:00:01:23"
    estate.ng.add("GET", "architecture/search", params={"ip": value, "ip_op": "eq", "limit": 10},
                  response={"metadata": {"total": 0, "limit": 10}, "items": []})
    outcome = run("find_by_address", {"field": "ip", "value": value})
    assert outcome.ok and outcome.answer.extras["operator_used"] == "eq"


def test_identifier_empty_answer_names_the_actual_field_and_substring_read(run, estate, store, ctx, clock):
    estate.ng.add("GET", "architecture/search", params={"wwn": "abcd", "limit": 200},
                  response={"metadata": {"total": 0, "limit": 200}, "items": []})
    outcome = run("find_by_address", {"field": "wwn", "value": "ABCD"})
    assert outcome.ok, outcome.to_json()
    answer = outcome.answer
    env = ComposeEnv(ctx=ctx, store=store, ng=None, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={answer.refs_out.result_ref})
    composed = compose_answer([{"kind": "absence", "result_refs": [answer.refs_out.result_ref]}], env)
    [part] = composed.parts
    assert part.claim["verification"]["passed"]
    assert "WWN substring" in part.claim["text"]


def test_identifier_search_keeps_scope_and_does_not_claim_a_complete_partial_response(run, estate, store, ctx):
    estate.architecture()
    estate.ng.add("GET", "architecture/search", params={"mac": "abcd", "limit": 200,
                                                         "hw_type": "vmware", "subsystem": "vm"},
                  response={"metadata": {"total": 250, "limit": 200},
                            "items": [estate.found("one", "visible-one", "vmware", "vm")]})
    outcome = run("find_by_address", {"field": "mac", "value": "AB:CD",
                                      "scope": {"platform": "vmware", "kind": "vm"}})
    assert outcome.ok, outcome.to_json()
    selection = store.get_selection(ctx, outcome.answer.refs_out.selection_ref)
    assert selection.item_ids == ["one"] and not selection.complete and selection.total_count == 250


@pytest.mark.parametrize("total", [1, 250])
@pytest.mark.parametrize("field,source", [("wwn", "storage mappings"), ("mac", "non-storage interface"),
                                          ("volid", "lun_id")])
def test_positive_identifier_search_tells_the_person_its_substring_source(
        run, estate, store, ctx, clock, total, field, source):
    from pyxbotagent.compose.message import build_message
    estate.architecture()
    estate.ng.add("GET", "architecture/search", params={field: "abcd", "limit": 200},
                  response={"metadata": {"total": total, "limit": 200},
                            "items": [estate.found("one", "visible-one", "vmware", "vm")]})
    answer = run("find_by_address", {"field": field, "value": "AB:CD"}).answer
    env = ComposeEnv(ctx=ctx, store=store, ng=None, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={answer.refs_out.result_ref})
    composed = compose_answer([{"kind": "count", "result_refs": [answer.refs_out.result_ref]}], env)
    message = build_message(composed, thread_id=ctx.thread_id, turn_seq=1, created_at=clock(), trace=[],
                            usage=None, turn_ms=0)
    visible = " ".join(block["fallback_text"] + " " + " ".join(badge["text"] for badge in block["badges"])
                       for block in message["blocks"])
    assert field.upper() in visible and "substring" in visible and source in visible
    assert any("substring" in badge["text"] and source in badge["text"]
               for part in composed.parts for badge in part.badges)
