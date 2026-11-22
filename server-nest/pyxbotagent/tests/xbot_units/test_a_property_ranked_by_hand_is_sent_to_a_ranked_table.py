"""Servers with the highest uptime are ranked by code: when the model asked for a ranking itself (its asked form
priority) and then ranked a property read by hand (the whole read, or rows one by one), it is sent to read_table with
the direction and the count it read from the person (9 Oct: "show me 8 servers with highest uptime" gave 2 of them).
Recheck 11 Oct: never decided from the sentence's words; a pick code computes and objects the draft names stand."""

from __future__ import annotations

import json
import re

import pytest

from pyxbotagent.compose import ComposeEnv, compose_answer
from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef
from pyxbotagent.testing import StaticCatalog
from pyxbotagent.tools.measure import property_definitions_path

from .test_a_property_number_is_drawn_in_ngs_unit import CONFIGURATION, _row, _typed

DAYS = [5, 90, 12, 300, 44, 7, 120, 61, 33, 250]
SENTENCE = "show me 3 servers with highest uptime"


def _uptime(bench, fake_ng):
    bench.architecture()
    objects = [bench.obj(f"srv{n}", f"s-{n}", platform="3par", kind="device") for n in range(len(DAYS))]
    fake_ng.add("GET", property_definitions_path("3par", "device"),
                response=[{"property_name": "uptime", "label": "Uptime"}])
    uptime = MeasureRef(ref=bench.store.allocate_ref(bench.ctx, "p"), measure_kind="property",
                        grain=Grain(class_="storage", platform="3par", kind="device"), key="uptime", label="Uptime",
                        unit="day", source="ng-metadata", origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    bench.store.put_measure_ref(bench.ctx, uptime)
    held = bench.selection(objects)
    fake_ng.add("POST", CONFIGURATION, body={"uuids": [one.item_id for one in objects], "typed": True,
                                             "properties": ["uptime"]},
                response=[_row(one, {"uptime": _typed(str(days), "Uptime", "day")}) for one, days in zip(objects, DAYS)])
    answer = bench.run("read_properties", {"subject": {"selection_ref": held.ref}, "property_refs": [uptime.ref]},
                       sentence=SENTENCE)
    return answer.refs_out.result_ref, held.ref, uptime.ref


#: The model's own reading of the sentence: a ranking (top N), or the value of each object.
RANKING = [{"form": "priority", "about": [], "quantity": "uptime", "evidence": "property"}]
VALUES = [{"form": "value", "about": [], "quantity": "uptime", "evidence": "property"}]


def _composed(bench, drafts, sentence: str = SENTENCE, asked=RANKING):
    ref = drafts[0]["result_refs"][0]
    env = ComposeEnv(ctx=bench.ctx, store=bench.store, ng=bench.ng, clock=bench.clock, turn_seq=1,
                     catalog=StaticCatalog(), fresh_results={ref}, named=[], sentence=sentence, asked=asked)
    return compose_answer(drafts, env)


def _call_said(composed) -> dict:
    said = " ".join(str(part.claim["verification"]["failed"]) for part in composed.parts)
    return json.loads(re.search(r"read_table (\{.*?\}\}) ranks them", said).group(1))


def test_rows_picked_one_by_one_for_a_ranking_are_sent_to_the_ranked_table(bench, fake_ng):
    result, held, uptime = _uptime(bench, fake_ng)
    # the property named by its ref, as the model often sends it
    composed = _composed(bench, [{"kind": "property", "result_refs": [result], "row": {"position": at},
                                  "property": uptime} for at in (3, 9, 6)])
    assert composed.failed == 3
    call = _call_said(composed)
    assert {key: call[key] for key in ("selection_ref", "columns", "period", "values")} == {
        "selection_ref": held, "columns": [[uptime]], "period": {"kind": "latest"}, "values": "last"}
    # the direction and the count are the model's to send, read from the person: never guessed from the words
    assert call["order_by"]["column"] == "column_1" and call["order_by"]["limit"].startswith("<")


WHICH = [{"form": "which", "about": [], "quantity": "uptime", "evidence": "property"}]


@pytest.mark.parametrize("asked", [RANKING, WHICH, VALUES])
@pytest.mark.parametrize("sentence", [SENTENCE, "what is the uptime of my servers", "nejdéle běžící servery"])
def test_the_whole_read_drafted_is_its_table_whatever_was_declared_or_said(bench, fake_ng, sentence, asked):
    # every value shown is true: nothing is sent back for want of an order
    result, _held, _uptime_ref = _uptime(bench, fake_ng)
    composed = _composed(bench, [{"kind": "property", "result_refs": [result], "property": "uptime"}], sentence,
                         asked=asked)
    assert not composed.failed and composed.parts[0].block == "table"


@pytest.mark.parametrize("asked", [RANKING, WHICH])
def test_rows_picked_at_one_edge_for_a_declared_which_or_priority_are_sent_back(bench, fake_ng, asked):
    # the schema's top N is 'which': rows 3, 9, 6 are the three highest uptimes, picked by hand
    result, _held, _uptime_ref = _uptime(bench, fake_ng)
    composed = _composed(bench, [{"kind": "property", "result_refs": [result], "row": {"position": at},
                                  "property": "uptime"} for at in (3, 9, 6)], asked=asked)
    assert composed.failed == 3 and _call_said(composed)["order_by"]["direction"] == "desc"


def test_counterexample_rows_of_both_ends_for_a_declared_which_are_said(bench, fake_ng):
    # 5 and 300 days: no one end of the read, so no ranking made by hand
    result, _held, _uptime_ref = _uptime(bench, fake_ng)
    composed = _composed(bench, [{"kind": "property", "result_refs": [result], "row": {"position": at},
                                  "property": "uptime"} for at in (0, 3)], asked=WHICH)
    assert not composed.failed


@pytest.mark.parametrize("sentence", [SENTENCE, "show me at least 5 servers with the lowest uptime"])
def test_counterexample_a_read_the_model_did_not_ask_to_rank_stays_its_table(bench, fake_ng, sentence):
    # the model read the sentence as the uptime of each server: its words never make a ranking of it
    result, _held, _uptime_ref = _uptime(bench, fake_ng)
    composed = _composed(bench, [{"kind": "property", "result_refs": [result], "property": "uptime"}], sentence,
                         asked=VALUES)
    assert not composed.failed and composed.parts[0].block == "table"


@pytest.mark.parametrize("pick, direction", [("max", "desc"), ("min", "asc")])
@pytest.mark.parametrize("asked", [RANKING, VALUES])
def test_the_edge_picked_is_the_first_of_a_ranking_by_code_whatever_the_sentence(bench, fake_ng, pick, direction,
                                                                                 asked):
    # the model's own pick says the direction and that one is asked: no word of the sentence is read for them
    result, _held, _uptime_ref = _uptime(bench, fake_ng)
    composed = _composed(bench, [{"kind": "property", "result_refs": [result], "row": {"pick": pick},
                                  "property": "uptime"}], "show me 8 servers in pool 7 with the highest uptime",
                         asked=asked)
    said = " ".join(str(part.claim["verification"]["failed"]) for part in composed.parts)
    order = json.loads(re.search(r"call read_table (\{.*?\}\}) and draft", said).group(1))["order_by"]
    assert order == {"column": "column_1", "direction": direction, "limit": 1}


def test_counterexample_named_objects_are_never_replaced(bench, fake_ng):
    # srv3 and srv6 both high: rows of named servers stand as drafted, never re-ranked into others
    result, _held, _uptime_ref = _uptime(bench, fake_ng)
    named = [one.ref for one in bench.store.list_object_refs(bench.ctx)]
    composed = _composed(bench, [{"kind": "property", "result_refs": [result], "row": {"object_ref": named[at]},
                                  "property": "uptime"} for at in (3, 6)], "what is the uptime of srv3 and srv6")
    assert not composed.failed
    texts = " ".join(part.claim["text"] for part in composed.parts)
    assert "srv3" in texts and "srv6" in texts, texts


def test_one_row_picked_by_position_is_still_said(bench, fake_ng):
    result, _held, _uptime_ref = _uptime(bench, fake_ng)
    composed = _composed(bench, [{"kind": "property", "result_refs": [result], "row": {"position": 3},
                                  "property": "uptime"}], asked=VALUES)
    assert not composed.failed and "srv3" in composed.parts[0].claim["text"]


def test_the_uptime_of_five_named_servers_is_a_table_of_all_five(bench, fake_ng):
    # F15: a property of more than three objects is shown whole, never the first one or three of them
    result, _held, _uptime_ref = _uptime(bench, fake_ng)
    named = [one.ref for one in bench.store.list_object_refs(bench.ctx)][:5]
    composed = _composed(bench, [{"kind": "property", "result_refs": [result], "subject": {"object_refs": named},
                                  "property": "uptime"}], "what is the uptime of srv0, srv1, srv2, srv3 and srv4?")
    assert not composed.failed
    [part] = composed.parts
    assert part.block == "table" and part.config["total_rows"] == 5
    assert [row[0]["text"] if isinstance(row[0], dict) else row[0] for row in part.config["rows_inline"]] == [
        "srv0", "srv1", "srv2", "srv3", "srv4"]


def test_a_named_server_the_read_holds_no_row_of_is_said_by_name(bench, fake_ng):
    result, _held, _uptime_ref = _uptime(bench, fake_ng)
    named = [one.ref for one in bench.store.list_object_refs(bench.ctx)][:2]
    stranger = bench.obj("srv-x", "s-x", platform="3par", kind="device")
    composed = _composed(bench, [{"kind": "property", "result_refs": [result],
                                  "subject": {"object_refs": [*named, stranger.ref]}, "property": "uptime"}])
    [part] = composed.parts
    assert composed.failed and "holds no row for srv-x" in str(part.claim["verification"]["failed"])
