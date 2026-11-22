"""The .40 turns of 8. 10. over SIM - eseries and Compellent (claude-sonnet-5). 4371aa97 (typed): the model sent the
platform 'simeseries', and its refusal put the word right to the whole E-series platform, so the table held the
volumes of SIM - eseries - 2 too (88). Now a word made of the whole name of an object the sentence writes is said to
be that object, first, with no call put right to the platform. 94f3b87f (SIM - eseries picked): after one refused
call, the listing under the picked array and the look-up of its platform were refused as reads that 'would leave out
Dell Compellent', and the model gave up. Now a call that keeps to one part of what the question names passes; a read
keeping none of them is still stopped, and an answer leaving out a named part still says so."""

from __future__ import annotations

import json
from typing import Any

import pytest

from pyxbotagent.core.errors import NgError
from tests.xbot_v3_table.test_code_reads_the_table_the_model_stopped_short_of import (  # noqa: F401
    ITEMS, SIX, TYPED, found, gave_up, made, real_catalog, step, table_of, texts, world)
from tests.xbot_v3_table.test_rankings_and_questions_hold_to_the_sentence import (  # noqa: F401
    ESERIES_PICK, LAST_WEEK, Ranked, checks, eseries_twice, partial, picked_turn, ranked_over, told)

LEFT_OUT = "This read would leave out Dell Compellent, which the question named."
#: The volumes of the other E-series array, which no answer of these turns holds.
SECOND_ARRAY = {f"es-volume-{at}" for at in range(17, 33)}


def refused(model, tool: str) -> list[dict[str, Any]]:
    """The errors the model was told of the tool's calls, in order."""
    out = []
    for request in model.requests:
        last = request["messages"][-1]
        content = json.loads(last["content"]) if last.get("role") == "tool" else {}
        if content.get("tool") == tool and isinstance(content.get("error"), dict):
            out.append(content["error"])
    return out


def refs_of(seen: list[dict[str, Any]], label: str) -> list[str]:
    """Every ref the look-ups so far offered for a measure of that label: one column over each platform read."""
    out: list[str] = []
    for offer in (one for one in seen if one.get("tool") == "capabilities"):
        out += [one["ref"] for one in offer["refs_out"]["measure_refs"] if one["label"] == label and one["ref"] not in out]
    return out


def table_over(tool: str):
    """The six averages of the sentence over the newest set of the tool, ordered by write latency."""
    return lambda seen: {"selection_ref": made(seen, tool, "selection_ref"),
                         "columns": [refs_of(seen, one) for one in SIX], "period": LAST_WEEK, "values": "avg",
                         "order_by": {"column": "column_6", "direction": "desc", "limit": 100}}


def union(seen: list[dict[str, Any]]) -> dict[str, Any]:
    """The union of the two listings this turn made."""
    first, second = [one["refs_out"]["selection_ref"] for one in seen
                     if one.get("tool") == "list_objects" and one.get("refs_out")]
    return {"op": "union", "a": first, "b": second}


def the_table(seen: list[dict[str, Any]]) -> dict[str, Any]:
    return {"claims": [{"kind": "count", "result_refs": [made(seen, "read_table", "result_ref")]}], "language": "en"}


def tabled(message: dict[str, Any]) -> tuple[int, list[str], set[str]]:
    """The answer's count, its measure columns, and the names of its rows."""
    [claim] = message["claims"]
    assert claim["verification"]["passed"], texts(message)
    table = table_of(message)
    columns = [one["label"].split(",")[0] for one in table["config"]["columns"] if one["key"].startswith("column_")]
    return claim["count"], columns, {row[0]["text"] for row in table["config"]["rows_inline"]}


#: 4371aa97's first call: the array's name and the platform word, both sent as platforms.
SIMESERIES = {"scope": {"kind": "volume", "platforms": ["simeseries", "compellent"]}}
BOTH = {"kind": "volume", "platforms": ["eseries", "compellent"]}


@pytest.mark.parametrize("search", [{"query": "SIM - eseries"},
                                    {"query": "SIM - eseries", "scope": {"kind": "device"}}])
def test_4371aa97_a_word_made_of_the_array_s_name_sends_the_model_to_the_array(world, search):
    chat, _lab = world(eseries_twice)
    message, model = chat(TYPED, [
        step("list_objects", SIMESERIES),
        # as the refusal tells: the array found by its name, the volumes under it, Compellent's, one table
        step("search_objects", search),
        step("list_objects", lambda seen: {"scope": {"kind": "volume", "container_ref": found(seen, "SIM - eseries")}}),
        step("list_objects", {"scope": {"kind": "volume", "platform": "compellent"}}),
        step("combine_selections", union),
        step("capabilities", {"scope": BOTH}),
        step("read_table", table_over("combine_selections")),
        step("compose_answer", the_table)])
    [error] = refused(model, "list_objects")
    assert error["message"] == ("'SIM - eseries' in the question is the name of an E-series Device in XorMon, not a "
                                "platform: platform 'simeseries' is not a platform NG lists for this installation.")
    assert error["detail"]["next_step"] == ("Find 'SIM - eseries' with search_objects by that name and read what is "
                                            "under it (scope.container_ref), not the whole platform E-series "
                                            "(eseries).")
    # no call put right to the platform
    assert "retry_with" not in error["detail"] and "platforms_like" not in error["detail"], error
    assert error["detail"]["object_named"]["objects"] == [{"name": "SIM - eseries", "platform": "eseries",
                                                           "kind": "device"}]
    count, columns, names = tabled(message)
    assert (count, columns, names & SECOND_ARRAY) == (72, list(SIX), set()), texts(message)
    assert LEFT_OUT not in json.dumps(model.requests) and len(model.requests) == 8


class Refusing(Ranked):
    """As NG's items door: a platform it does not know is refused (400), never counted as empty."""

    def answer(self, method: str, path: str, payload: Any) -> Any:
        subject = payload.get("subject") if isinstance(payload, dict) and path == ITEMS else None
        if method == "POST" and isinstance(subject, dict) and subject.get("hw_type") not in (None, *self.platforms):
            raise NgError(400, path, "status", "unknown hw_type")
        return super().answer(method, path, payload)


def asked_first(world, sentence: str, word: str, tool: str = "list_objects") -> tuple[dict[str, Any], list[str]]:
    """What the refusal of the word sent as a platform beside Compellent said, and what NG was searched for."""
    chat, lab = world(eseries_twice)
    lab.__class__ = Refusing
    scope = {"kind": "volume", "platforms": [word, "compellent"]}
    calls = [step("list_objects", {"scope": scope})] if tool == "list_objects" else [
        step("capabilities", {"scope": {"kind": "volume", "platform": "compellent"}}),
        step("read_metrics", ranked_over(scope))]
    _message, model = chat(sentence, calls + [gave_up("other"), gave_up("other")])
    searched = [one[2]["search"] for one in lab.ng.requests if one[1] == "architecture/search"]
    return refused(model, tool)[0], searched


def test_a_word_no_name_the_sentence_writes_is_made_of_keeps_today_s_platform_hint(world):
    # the listing door and the measures door both say the name first, after one search of it
    for tool in ("list_objects", "read_metrics"):
        error, searched = asked_first(world, TYPED, "simeseries", tool)
        assert error["message"].startswith("'SIM - eseries' in the question is the name of an E-series Device"), error
        assert searched == ["SIM - eseries"] and "retry_with" not in error["detail"], error
    # 'eseries storage' is written, but no object wears it: the platform hint and its call put right stand
    error, searched = asked_first(world, TYPED.replace("SIM - eseries", "the eseries storage"), "eseries_storage")
    assert error["message"] == ("platform 'eseries_storage' is not a platform NG lists for this installation. It may "
                                "stand for E-series. An unknown word says nothing about what is monitored; it may be "
                                "the name of an object or a connection instead."), error
    assert error["detail"]["retry_with"] == {"scope": BOTH} and "object_named" not in error["detail"]
    assert searched == ["eseries storage"]
    # a word naming no platform and no object: today's words, after the one search that found nothing
    error, searched = asked_first(world, TYPED.replace("SIM - eseries", "Zorbex"), "zorbex")
    assert error["message"] == ("platform 'zorbex' is not a platform NG lists for this installation. An unknown word "
                                "says nothing about what is monitored; it may be the name of an object or a "
                                "connection instead. The sentence names compellent (Dell Compellent) by NG's "
                                "vocabulary."), error
    assert error["detail"]["next_step"] == ("search_objects looks a word that names no platform up as the name of an "
                                            "object or a connection. The platforms the sentence names are, as NG's "
                                            "keys: compellent.") and "object_named" not in error["detail"]
    assert searched == ["Zorbex"]
    # NG's own name of a platform is read as the platform, never looked up as a name
    error, searched = asked_first(world, TYPED.replace("SIM - eseries and Compellent", "Dell Compellent and E-series"),
                                  "dell_compellent")
    assert "It may stand for Dell Compellent." in error["message"] and searched == [], error


#: 94f3b87f with SIM - eseries picked: one refused call carrying Compellent, then one call per part.
PICKED = [step("search_objects", {"query": "Compellent", "scope": {"kind": "storage", "platform": "compellent"}}),
          step("list_objects", {"scope": {"kind": "volume", "platform": "compellent"}}),
          step("list_objects", {"scope": {"kind": "volume", "platform": "eseries", "container_ref": "o_1"}}),
          step("combine_selections", union),
          step("capabilities", {"scope": {"kind": "volume", "platform": "eseries"}}),
          step("capabilities", {"scope": {"kind": "volume", "platform": "compellent"}}),
          step("read_table", table_over("combine_selections")),
          step("compose_answer", the_table)]


def test_94f3b87f_the_listing_under_the_picked_array_and_its_look_up_pass(picked_turn):
    message, model = picked_turn(eseries_twice, TYPED, "SIM - eseries", ESERIES_PICK, PICKED)
    calls = [(one["tool"], one["ok"]) for one in message["trace"] if one["kind"] == "tool"]
    assert calls == [("search_objects", False), ("list_objects", True), ("list_objects", True),
                     ("combine_selections", True), ("capabilities", True), ("capabilities", True),
                     ("read_table", True), ("compose_answer", True)], calls
    count, columns, names = tabled(message)
    assert (count, columns, names & SECOND_ARRAY) == (72, list(SIX), set()), texts(message)
    assert LEFT_OUT not in json.dumps(model.requests)
    # negatives: a read of every volume of the array's platform, or a look-up over every platform, keeps no part the
    # question names: still stopped once, with Compellent given back
    for tool, scope in (("list_objects", {"kind": "volume", "platform": "eseries"}),
                        ("capabilities", {"kind": "volume"})):
        _message, model = picked_turn(eseries_twice, TYPED, "SIM - eseries", ESERIES_PICK, [
            PICKED[0], step(tool, {"scope": scope}), gave_up("other"), gave_up("other")])
        [error] = refused(model, tool)
        assert (error["message"], error["detail"]["why"]) == (LEFT_OUT, "scope_dropped"), error


def test_an_answer_over_the_picked_array_alone_still_says_compellent_is_left_out(picked_turn):
    message, model = picked_turn(eseries_twice, TYPED, "SIM - eseries", ESERIES_PICK, [
        PICKED[0], PICKED[2], PICKED[4], step("read_table", table_over("list_objects")),
        step("compose_answer", the_table), step("compose_answer", the_table)])
    # the listing under the array and the look-up of its platform ran; the answer over them alone is no whole answer
    assert [one["ok"] for one in message["trace"] if one["tool"] in ("list_objects", "capabilities")
            and one["kind"] == "tool"] == [True, True]
    assert "the person named Dell Compellent (platform compellent) and no draft is about it" in told(model), told(model)
    count, _columns, names = tabled(message)
    assert (count, names & SECOND_ARRAY) == (16, set()) and partial(message) == [
        "None of what is shown here is for Dell Compellent."], partial(message)
    assert any("1 part(s) of the question not given" in one for one in checks(message)), checks(message)



@pytest.mark.parametrize("sentence", [
    "Show read IOPS of each volume of SIM - eseries and Compellent last week",
    "Show me a table of the read IOPS of the volumes of SIM - eseries and Compellent over the last 7 days",
])
def test_a_platform_the_question_names_beside_a_typed_array_is_not_left_out_silently(world, sentence):
    # the per-part listing now passes; an answer over the array alone must still say Compellent is not in it
    chat_, _lab = world(eseries_twice)
    over_table = step("compose_answer", lambda seen: {"claims": [{"kind": "count", "result_refs": [
        made(seen, "read_table", "result_ref")]}], "language": "en"})
    message, _model = chat_(sentence, [
        step("list_objects", {"scope": {"kind": "volume", "platforms": ["simeseries", "compellent"]}}),
        step("search_objects", {"query": "SIM - eseries"}),
        step("list_objects", lambda seen: {"scope": {"kind": "volume", "container_ref": found(seen, "SIM - eseries")}}),
        step("capabilities", {"scope": {"kind": "volume", "platform": "eseries"}}),
        step("read_table", lambda seen: {"selection_ref": made(seen, "list_objects", "selection_ref"),
                                         "columns": [refs_of(seen, "IO Read")], "period": LAST_WEEK, "values": "avg"}),
        over_table, over_table])
    assert "None of what is shown here is for Dell Compellent." in json.dumps(message), texts(message)


def test_in_total_and_on_the_array_in_one_clause_keeps_both_counts(world):
    chat_, _lab = world(eseries_twice)
    counts = step("compose_answer", lambda seen: {"claims": [
        {"kind": "count", "result_refs": [made(seen, "list_objects", "result_ref", 0)]},
        {"kind": "count", "result_refs": [made(seen, "list_objects", "result_ref", 1)]}], "language": "en"})
    message, _model = chat_("How many volumes are there in total and on SIM - eseries?", [
        step("search_objects", {"query": "SIM - eseries"}),
        step("list_objects", {"scope": {"kind": "volume", "platforms": ["eseries", "compellent"]}}),
        step("list_objects", lambda seen: {"scope": {"kind": "volume", "container_ref": found(seen, "SIM - eseries")}}),
        counts, counts])
    assert [one["verification"]["passed"] for one in message["claims"]] == [True, True], texts(message)
    assert "not over those of SIM - eseries" not in json.dumps(message)
