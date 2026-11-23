"""The .40 turns of 8. 10. over SIM - eseries and Compellent (claude-sonnet-5). 72556c93: 'Show read IOPS of each
volume of SIM - eseries and Compellent last week' read IO Read of the 16 volumes the relations listing found under
SIM - eseries, by their refs, and of the 56 Compellent volumes, right; yet the answer said 'The requested metric
samples are not shown in this answer.' and 'SIM - eseries was found but not answered': a read by ref of objects
listed under a named object was not a read of what is under it. Now it is, for the object named, an ask about it and
what it holds. 5fe8d998 (typed): the model listed both parts, joined them and gave up; its put-right sent a bare count
of the 72 volumes, the six measures unshown, and the code read did not run because the answer had data. Now an answer
whose data only lists objects whose measures the sentence names, none read, gives no data to the code read."""

from __future__ import annotations

from typing import Any, Callable

import pytest

from tests.xbot_v3_table.test_code_reads_the_table_the_model_stopped_short_of import ( declaring_table,  # noqa: F401
    SIX, TYPED, chat, code_steps, columns_of, found, gave_up, gave_up_table, listed_typed, made, real_catalog, step, table_of,
    table_read, texts, volumes_lab, world)
from tests.xbot_v3_table.test_rankings_and_questions_hold_to_the_sentence import (  # noqa: F401
    LAST_WEEK, checks, eseries_twice, offered, partial)

PARTS = "Show read IOPS of each volume of SIM - eseries and Compellent last week"
NOT_SHOWN = "The requested metric samples are not shown in this answer."
NOT_ANSWERED = "SIM - eseries was found but not answered"
NOT_HELD = "What SIM - eseries holds is not shown here."
#: What the turn asked, as the model declared it in 72556c93.
ASKED = [{"form": "contents", "about": ["o_1"], "quantity": "read IOPS per volume", "evidence": "metric"},
         {"form": "contents", "about": [], "quantity": "read IOPS per volume", "evidence": "metric"}]


def read_iops(over: Callable[[list[dict[str, Any]]], dict[str, Any]]) -> Any:
    """IO Read of the subject, last week, by the ref the look-up offered."""
    return step("read_metrics", lambda seen: {"subject": over(seen), "measure_ref": offered(seen, "IO Read"),
                                              "period": LAST_WEEK})


def refs_listed(tool: str, at: int = -1, first: int | None = None) -> Callable[[list[dict[str, Any]]], Any]:
    """The objects one listing of the tool found, by ref (the first few of them when asked)."""
    return lambda seen: {"object_refs": [one["ref"] for one in [one for one in seen if one.get("tool") == tool][at][
        "refs_out"]["object_refs"]][:first]}


def counts(seen: list[dict[str, Any]]) -> dict[str, Any]:
    """72556c93's answer: a count over each read, and its two asks."""
    reads = [one["refs_out"]["result_ref"] for one in seen if one.get("tool") == "read_metrics"]
    asked = [{**one, "about": [found(seen, "SIM - eseries")] if one["about"] else []} for one in ASKED]
    return {"claims": [{"kind": "count", "result_refs": [one]} for one in reads], "asked": asked, "language": "en"}


def values(seen: list[dict[str, Any]]) -> dict[str, Any]:
    """The put-right of 72556c93 sent as the answer: a value of each volume read by ref, a count of the others."""
    first, second = [one["refs_out"]["result_ref"] for one in seen if one.get("tool") == "read_metrics"]
    rows = [{"kind": "value", "result_refs": [first], "row": {"object_ref": ref}}
            for ref in refs_listed("relations")(seen)["object_refs"]]
    return {**counts(seen), "claims": rows + [{"kind": "count", "result_refs": [second]}]}


#: The third call of 72556c93: Compellent looked up by name (XorMon reads it as the platform).
COMPELLENT = step("search_objects", {"query": "Compellent"})


def parts_turn(world, first_read: Any, draft: Callable[[list[dict[str, Any]]], Any] = counts,
               third: Any = COMPELLENT, build: Callable[[Any], Any] = eseries_twice, sentence: str = PARTS
               ) -> tuple[dict[str, Any], Any]:
    """72556c93 as the model made it, with the third call, the first read and the drafts given."""
    chat, _lab = world(build)
    return chat(sentence, [
        step("search_objects", {"query": "SIM - eseries", "scope": {"kind": "volume"}}),
        step("search_objects", {"query": "SIM - eseries"}),
        third,
        step("relations", lambda seen: {"object_ref": found(seen, "SIM - eseries"), "direction": "children",
                                        "kind": "volume"}),
        step("capabilities", lambda seen: {"scope": {"kind": "volume", "platform": "eseries",
                                                     "container_ref": found(seen, "SIM - eseries")},
                                           "query": "read IOPS"}),
        first_read,
        read_iops(lambda seen: {"scope": {"kind": "volume", "platform": "compellent"}}),
        step("compose_answer", draft),
        gave_up_table("other"), gave_up_table("other"), gave_up_table("other")])


def verified(message: dict[str, Any]) -> list[tuple[str, Any]]:
    return [(one["kind"], one.get("count")) for one in message["claims"] if one["verification"]["passed"]]


def under_the_array(seen: list[dict[str, Any]]) -> dict[str, Any]:
    return {"scope": {"kind": "volume", "platform": "eseries", "container_ref": found(seen, "SIM - eseries")}}


def children_set(seen: list[dict[str, Any]]) -> dict[str, Any]:
    return {"selection_ref": made(seen, "relations", "selection_ref")}


@pytest.mark.parametrize("over, draft", [(refs_listed("relations"), counts), (refs_listed("relations"), values),
                                         (under_the_array, counts), (children_set, counts)],
                         ids=["counts", "values", "scope", "set"])
def test_72556c93_the_volumes_read_under_the_array_answer_for_it(world, over, draft):
    message, model = parts_turn(world, read_iops(over), draft)
    # both parts stand as read, with no false badge and no round sent back
    assert (partial(message), checks(message), len(model.requests)) == ([], [], 8), (partial(message), texts(message))
    assert all(one["verification"]["passed"] for one in message["claims"]) and len(message["claims"]) == (
        2 if draft is counts else 17), texts(message)
    if draft is counts:
        assert verified(message) == [("count", 16), ("count", 56)]


def test_a_read_of_other_volumes_or_of_part_of_the_array_s_answers_less(world):
    # the 16 volumes under the array, read by ref: what it holds is shown
    whole, _model = parts_turn(world, read_iops(refs_listed("relations")))
    assert partial(whole) == [], partial(whole)
    # 3 of them: read under the array, so it is answered, but what it holds is not all shown
    some, _model = parts_turn(world, read_iops(refs_listed("relations", first=3)))
    assert partial(some) == [NOT_HELD], partial(some)
    # 16 Compellent volumes by ref: nothing under the array is read
    compellent = step("list_objects", {"scope": {"kind": "volume", "platform": "compellent"}})
    other, _model = parts_turn(world, read_iops(refs_listed("list_objects", first=16)), third=compellent)
    assert NOT_ANSWERED in partial(other) and NOT_SHOWN in partial(other), partial(other)
    # the five highest under the array: a ranking of part of what it holds
    top = step("read_metrics", lambda seen: {"subject": under_the_array(seen), "measure_ref": offered(seen, "IO Read"),
                                             "period": LAST_WEEK, "ordering": {"direction": "desc", "limit": 5}})
    ranked, _model = parts_turn(world, top, lambda seen: {**counts(seen), "claims": [
        {"kind": "ranking", "result_refs": [made(seen, "read_metrics", "result_ref", 0)], "top_n": 5},
        {"kind": "count", "result_refs": [made(seen, "read_metrics", "result_ref")]}]})
    assert NOT_HELD in partial(ranked), partial(ranked)
    # every E-series volume, those of the other array too: the read is wider than the array named
    wider, _model = parts_turn(world, read_iops(lambda seen: {"scope": {"kind": "volume", "platform": "eseries"}}))
    assert "it was read over every E-series Volume, not over those of SIM - eseries" in texts(wider), texts(wider)


def union_count(seen: list[dict[str, Any]]) -> dict[str, Any]:
    """5fe8d998's put-right: a count over the union of the two listings, declared as a table of them."""
    return declaring_table({"claims": [{"kind": "count", "result_refs": [made(seen, "combine_selections", "result_ref")],
                                        "note": "all volumes from SIM - eseries and Compellent"}], "language": "en"})(seen)


def listed_and_joined() -> list[Any]:
    """5fe8d998 up to its first look-up: the array found, the volumes under it and Compellent's listed and joined."""
    return [step("search_objects", {"query": "SIM - eseries", "scope": {"kind": "volume"}}),
            step("search_objects", {"query": "SIM - eseries"}),
            step("list_objects", lambda seen: {"scope": {"kind": "volume", "platform": "eseries",
                                                         "container_ref": found(seen, "SIM - eseries")}}),
            step("list_objects", {"scope": {"kind": "volume", "platform": "compellent"}}),
            step("combine_selections", lambda seen: {"op": "union", "a": made(seen, "list_objects", "selection_ref", 0),
                                                     "b": made(seen, "list_objects", "selection_ref", 1)})]


#: The rest of 5fe8d998: look-ups, no draft (refused), a draft of nothing yet, two more look-ups, the bare count.
L5FE8D998 = [step("capabilities", {"scope": {"kind": "volume"}, "query": "IOPS"}),
             step("capabilities", {"scope": {"kind": "volume", "platform": "eseries"}, "query": "latency"}),
             step("compose_answer", declaring_table({"language": "en", "claims": []})),
             step("compose_answer", declaring_table({"language": "en", "claims": [
                 {"kind": "unavailable", "result_refs": [], "unavailable_reason": "needs_more_reads",
                  "note": "still gathering data"}]})),
             step("capabilities", {"scope": {"kind": "volume", "platform": "compellent"}, "query": "latency"}),
             step("capabilities", {"scope": {"kind": "volume", "platform": "eseries"}, "query": "data transfer"}),
             step("compose_answer", union_count)]
SECOND_ARRAY = {f"es-volume-{at}" for at in range(17, 33)}


def test_5fe8d998_a_bare_list_of_the_volumes_is_read_by_code_as_the_table_asked(fake_ng, chat, store, ctx):
    eseries_twice(fake_ng)
    message, model = chat(TYPED, listed_and_joined() + L5FE8D998 + [gave_up_table("other")])
    read = table_read(message, store, ctx)
    args = read.recipe.args
    assert (message["claims"][0]["count"], columns_of(message), args["values"], args["period"]) == (
        72, [f"{one}, avg, the last 7 days, ending now" for one in SIX], "avg", LAST_WEEK)
    # 11 Oct: "Sort by write latency" is no order code reads from the sentence's words
    assert "order_by" not in args
    rows = table_of(message)["config"]["rows_inline"]
    assert not {row[0]["text"] for row in rows} & SECOND_ARRAY
    # no model call of its own, and no badge of what is not shown
    assert (len(model.requests), partial(message)) == (12, []), partial(message)
    assert [one["tool"] for one in code_steps(message) if one["kind"] == "tool"] == ["read_table"]


def first_answer(chat, sentence: str, steps: list[Any], draft: Callable[[list[dict[str, Any]]], Any]
                 ) -> dict[str, Any]:
    message, _model = chat(sentence, steps + [step("compose_answer", declaring_table(draft)), gave_up_table("other")])
    return message


def test_a_count_of_the_platform_s_volumes_beside_a_refusal_is_read_by_code(world):
    # the 56 Compellent volumes counted beside 'other': a bare list of what the sentence asks the measures of
    chat, _lab = world(volumes_lab)
    message = first_answer(chat, TYPED, listed_typed(), lambda seen: {"claims": [
        {"kind": "count", "result_refs": [made(seen, "list_objects", "result_ref", 1)]},
        {"kind": "unavailable", "result_refs": [], "unavailable_reason": "other"}], "language": "en"})
    assert ([(one["kind"], one["count"]) for one in message["claims"]], code_steps(message) != []) == (
        [("count", 72)], True), texts(message)
    # the bare list stays where the sentence asks no measure of the volumes
    chat, _lab = world(volumes_lab)
    bare = "Show me a table of all storage volumes from SIM - eseries and Compellent."
    listed = first_answer(chat, bare, listed_and_joined(), union_count)
    assert (verified(listed), code_steps(listed), partial(listed)) == ([("count", 72)], [], []), texts(listed)
    assert [one["label"] for one in table_of(listed)["config"]["columns"]] == ["Name", "Platform", "Kind"]


def test_an_answer_showing_some_measures_or_listing_nothing_is_left_to_its_badges(world):
    def two_columns(seen: list[dict[str, Any]]) -> dict[str, Any]:
        return {"selection_ref": made(seen, "combine_selections", "selection_ref"),
                "columns": [[offered(seen, "IO Read")], [offered(seen, "IO Write")]], "period": LAST_WEEK,
                "values": "avg"}

    # the bare count is read by code
    chat, _lab = world(volumes_lab)
    bare = first_answer(chat, TYPED, listed_and_joined() + L5FE8D998[:1], union_count)
    assert code_steps(bare) and verified(bare) == [("count", 72)], texts(bare)
    # two of the six measures read over the same set: partial, as it stands
    chat, _lab = world(volumes_lab)
    some = first_answer(chat, TYPED, listed_and_joined() + L5FE8D998[:1] + [step("read_table", two_columns)],
                        lambda seen: {"claims": [{"kind": "count", "result_refs": [made(seen, "read_table",
                                                                                         "result_ref")]}],
                                      "language": "en"})
    assert (code_steps(some), verified(some)) == ([], [("count", 72)]), texts(some)
    assert [one.split(" of the ")[0] for one in partial(some)] == [
        "The read throughput, write throughput, read latency and write latency"] * 2, partial(some)
    # nothing listed: no set for code to read, the answer as it stands
    chat, _lab = world(volumes_lab)
    nothing, _model = chat(TYPED, [step("search_objects", {"query": "SIM - eseries"}),
                                   step("capabilities", {"scope": {"kind": "volume"}, "query": "IOPS"}),
                                   gave_up_table("other"), gave_up_table("other")])
    assert (code_steps(nothing), [one["kind"] for one in nothing["claims"]]) == ([], ["unavailable"]), texts(nothing)


def missing_six(ng) -> Any:
    """NG returns no value for six of the array's volumes."""
    lab = eseries_twice(ng)
    lab.missing = {f"es-{at}" for at in range(1, 7)}
    return lab


def all_reads(seen: list[dict[str, Any]]) -> dict[str, Any]:
    """A count over every read of the turn, with 72556c93's asks."""
    reads = [one["refs_out"]["result_ref"] for one in seen if one.get("tool") in ("read_metrics", "read_table")]
    return {**counts(seen), "claims": [{"kind": "count", "result_refs": [one]} for one in reads]}


def test_an_empty_listing_under_the_array_proves_nothing_of_what_it_holds(world):
    # no device under the array: an empty listing beside 3 of its 16 volumes
    devices = step("list_objects", lambda seen: {"scope": {"kind": "device", "platform": "eseries",
                                                           "container_ref": found(seen, "SIM - eseries")}})
    message, _model = parts_turn(world, read_iops(refs_listed("relations", first=3)), third=devices)
    assert partial(message) == [NOT_HELD], partial(message)


def test_volumes_with_no_value_are_not_shown_by_a_read_over_them(world):
    message, _model = parts_turn(world, read_iops(children_set), build=missing_six)
    assert verified(message)[0] == ("count", 10) and partial(message) == [NOT_HELD], partial(message)


def test_a_table_ordered_over_every_row_shows_what_the_array_holds(world):
    ordered = step("read_table", lambda seen: {"selection_ref": made(seen, "relations", "selection_ref"),
                                               "columns": [[offered(seen, "IO Read")]], "period": LAST_WEEK,
                                               "values": "avg",
                                               "order_by": {"column": "column_1", "direction": "desc", "limit": 16}})
    message, _model = parts_turn(world, ordered, all_reads)
    assert (partial(message), verified(message)) == ([], [("count", 16), ("count", 56)]), partial(message)


def test_a_listing_longer_than_a_page_of_refs_read_whole_shows_what_the_array_holds(world):
    # SIM - compellent holds 28 volumes: a listing keeps refs of its first page only
    chat, _lab = world(volumes_lab)
    name = "SIM - compellent"
    message, _model = chat(f"Show read IOPS of each volume of {name} last week", [
        step("search_objects", {"query": name}),
        step("relations", lambda seen: {"object_ref": found(seen, name), "direction": "children", "kind": "volume"}),
        step("capabilities", lambda seen: {"scope": {"kind": "volume", "platform": "compellent",
                                                     "container_ref": found(seen, name)}, "query": "read IOPS"}),
        read_iops(children_set),
        step("compose_answer", lambda seen: {"claims": [{"kind": "count", "result_refs": [
            made(seen, "read_metrics", "result_ref")]}], "asked": [{**ASKED[0], "about": [found(seen, name)]}],
            "language": "en"}),
        gave_up_table("other"), gave_up_table("other")])
    assert (partial(message), verified(message)) == ([], [("count", 28)]), partial(message)


ABOVE = "Which volumes of SIM - eseries had read IOPS above 100 last week?"
WHICH_ABOVE = {"form": "which", "about": ["o_1"], "quantity": "read IOPS above 100", "evidence": "metric"}
NOT_APPLIED = "The condition asked for (above 100) is not applied here."


def which_above(declared: bool) -> Callable[[list[dict[str, Any]]], Any]:
    def draft(seen: list[dict[str, Any]]) -> dict[str, Any]:
        claims = [{"kind": "count", "result_refs": [made(seen, "read_metrics", "result_ref", 0)]}]
        asked = [{**WHICH_ABOVE, "about": [found(seen, "SIM - eseries")]}] if declared else []
        return {"claims": claims, **({"asked": asked} if asked else {}), "language": "en"}
    return draft


@pytest.mark.parametrize("declared", [True, False], ids=["asked", "sentence"])
def test_which_volumes_above_a_threshold_need_a_read_that_applies_it(world, declared):
    # every one of the 16 counted: the threshold the question asks is not applied
    every, _model = parts_turn(world, read_iops(children_set), which_above(declared), sentence=ABOVE)
    assert NOT_APPLIED in partial(every), partial(every)
    # read with the threshold as a filter: applied
    passing = step("read_metrics", lambda seen: {"subject": children_set(seen), "measure_ref": offered(seen, "IO Read"),
                                                 "period": LAST_WEEK, "filter": {"op": "gt", "value": 100}})
    applied, _model = parts_turn(world, passing, which_above(declared), sentence=ABOVE)
    assert NOT_APPLIED not in partial(applied) and verified(applied), (partial(applied), texts(applied))


def test_one_kind_held_whole_does_not_stand_for_another_kind_under_the_array(world):
    # SIM - compellent's one pool read whole, 3 of its 28 volumes read: what it holds is not shown (a sentence naming
    # the volumes refuses the pool read itself, R-SUBJECT; this one names no kind)
    chat, _lab = world(lambda ng: volumes_lab(ng, pools=True))
    name = "SIM - compellent"

    def children_of(kind: str) -> Any:
        return step("relations", lambda seen: {"object_ref": found(seen, name), "direction": "children", "kind": kind})

    def offer(kind: str) -> Any:
        return step("capabilities", lambda seen: {"scope": {"kind": kind, "platform": "compellent",
                                                            "container_ref": found(seen, name)}, "query": "read IOPS"})

    def draft(seen: list[dict[str, Any]]) -> dict[str, Any]:
        reads = [one["refs_out"]["result_ref"] for one in seen if one.get("tool") == "read_metrics"]
        return {"claims": [{"kind": "count", "result_refs": [one]} for one in reads],
                "asked": [{**ASKED[0], "about": [found(seen, name)]}], "language": "en"}

    message, _model = chat(f"Show read IOPS of everything {name} holds, last week", [
        step("search_objects", {"query": name}), children_of("pool"), offer("pool"),
        read_iops(refs_listed("relations")), children_of("volume"), offer("volume"),
        read_iops(refs_listed("relations", first=3)),
        step("compose_answer", draft), gave_up_table("other"), gave_up_table("other")])
    assert any(f"contents: no draft shows what o_1 ({name}) holds" in one for one in checks(message)), checks(message)


def test_a_count_of_the_listing_is_no_count_of_those_above_a_threshold(world):
    # the relations listing judges its own rows, which is no threshold on read IOPS
    chat, _lab = world(volumes_lab)
    message, _model = chat("How many volumes of SIM - eseries had read IOPS above 100 last week?", [
        step("search_objects", {"query": "SIM - eseries"}),
        step("relations", lambda seen: {"object_ref": found(seen, "SIM - eseries"), "direction": "children",
                                        "kind": "volume"}),
        step("compose_answer", lambda seen: {"claims": [{"kind": "count", "result_refs": [
            made(seen, "relations", "result_ref")]}], "language": "en"}),
        gave_up_table("other"), gave_up_table("other")])
    assert NOT_APPLIED in partial(message), partial(message)


@pytest.mark.parametrize("text, said", [
    ("How many volumes are under 3PAR?", None),
    ("Show the volumes under 3PAR", None),
    ("How many 3PAR volumes were there over 24h?", None),
    ("Which volumes had read IOPS above 100 last week?", "above 100"),
    ("volumes with more than 2 TB free", "more than 2"),
    ("pools over 2tb", "over 2tb"),
])
def test_a_threshold_is_a_number_never_a_name_or_a_period_written_on(text, said):
    from pyxbotagent.compose.asked import threshold_said

    assert threshold_said(text) == said
