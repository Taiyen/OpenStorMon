"""The line under an answer says in a plain sentence, in the question's language, what a follow-up is about."""

from __future__ import annotations

import json

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.translation import SAY_TOOL
from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.compose.base import Composed, Part
from pyxbotagent.core import schemas
from pyxbotagent.core.language import english_of
from pyxbotagent.core.period import window_of
from pyxbotagent.core.refs import Column, Freshness, ObjectRef, Origin, Recipe, Result, Subject, pending_data
from pyxbotagent.testing import SAMPLE_NOW_MS, SAMPLE_THREAD_ID, StaticCatalog

TODAY = {"kind": "calendar", "calendar": "today"}
LATEST = {"kind": "latest"}
MARK = "Česky: "


def _follow_up(what: str) -> str:
    return f"Follow-up questions will be about {what}, unless you say otherwise"


def _read(name: str, measure: str, period: dict, values: str) -> list:
    return [tool_calls(("search_objects", {"query": name})),
            tool_calls(("read_metrics", {"subject": {"object_ref": "o_1"}, "measure_ref": measure,
                                         "period": period, "values": values}))]


def _compose(measure: str, language: str = "en"):
    return tool_calls(("compose_answer", {"language": language, "claims": [
        {"kind": "value", "subject": {"object_refs": ["o_1"], "selection_ref": None}, "result_refs": ["r_1"],
         "measure_ref": measure, "row": {"object_ref": "o_1"}}]}))


def _translator(request: dict) -> dict:
    asked = json.loads(request["messages"][-1]["content"])
    return tool_calls((SAY_TOOL, {"texts": [MARK + one for one in asked["texts"]]}))


@pytest.mark.parametrize("name, period, values, window", [("app01", LATEST, "last", "right now"),
                                                          ("app02", TODAY, "avg", "today so far")])
def test_the_line_under_an_answer_says_what_a_follow_up_is_about(turn, store, ctx, world, clock, kit, name, period,
                                                                 values, window):
    measure = kit.seed_cpu(store, ctx)
    world.latest_sample_at = clock() - 5 * 60_000
    message, _ = turn(f"What is the CPU usage of {name} {window}?",
                      [*_read(name, measure, period, values), _compose(measure)])
    assert not schemas.errors(message, "message")
    standing = message["standing"]
    assert standing == {"text": _follow_up(f"CPU of {name} {window}"), "refs": ["o_1", measure]}
    assert "Carrying" not in standing["text"] and "·" not in standing["text"]


def test_a_chart_over_the_last_day_carries_its_period_in_words(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    message, _ = turn("Show CPU of app01 over the last 24 hours as a graph", [
        tool_calls(("search_objects", {"query": "app01"})),
        tool_calls(("read_series", {"subject": {"object_ref": "o_1"}, "measure_ref": measure,
                                    "period": {"kind": "rolling", "rolling": "lastDay"}})),
        _compose(measure)])
    assert message["blocks"][-1]["type"] == "timeseries"
    assert message["standing"]["text"] == _follow_up("CPU of app01 in the last 24 hours, ending now")


def test_the_line_is_said_in_czech_and_code_keeps_its_english(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    message, model = turn("Jaké je dnes vytížení CPU na app01?",
                          [*_read("app01", measure, {**TODAY, "words": "dnes"}, "avg"), _compose(measure, "cs"),
                           _translator])
    assert not schemas.errors(message, "message")
    english = _follow_up("CPU of app01 today so far")
    assert message["language"] == "cs" and message["standing"]["text"] == MARK + english
    assert english_of(message)["standing"]["text"] == english
    asked = json.loads(model.requests[-1]["messages"][-1]["content"])
    assert english in asked["texts"]


def _claim(number: int, text: str) -> dict:
    return {"id": f"c_{number}", "kind": "value", "text": text, "verification": {"passed": True}}


def _standing(*carried: tuple[str, str, str, list[str]] | Part) -> dict | None:
    parts = [one if isinstance(one, Part) else Part(claim=_claim(number, "A sentence."), block="value", config={},
                                                    carries=one) for number, one in enumerate(carried, start=1)]
    message = build_message(Composed(parts=parts), thread_id=SAMPLE_THREAD_ID, turn_seq=1, created_at=SAMPLE_NOW_MS,
                            trace=[], usage=None, turn_ms=0)
    return message["standing"]


def _comparison(names: list[str], measure: str, window: str, refs: list[str]) -> Part:
    """A comparison of objects as the composer builds it: each side by its object, all of them carried as one text."""
    sides = [{"subject": {"ref": ref, "label": name}} for name, ref in zip(names, refs)]
    return Part(claim=_claim(9, "A comparison."), block="comparison", config={"sides": sides},
                carries=(", ".join(dict.fromkeys(names)), measure, window, refs))


def test_a_long_list_of_objects_is_named_briefly():
    names = [f"array-{number:02d}" for number in range(1, 24)]
    standing = _standing(*[(name, "health", "now", [f"o_{number}"]) for number, name in enumerate(names, start=1)])
    assert standing["text"] == _follow_up("health of array-01, array-02, array-03 and 20 more now")
    assert standing["refs"] == [f"o_{number}" for number in range(1, 24)]


def test_objects_named_both_together_and_alone_are_named_once():
    standing = _standing(_comparison(["pve001", "pve002"], "CPU %", "the last 7 days, ending now",
                                     ["o_1", "o_2", "m_1"]),
                         ("pve001", "CPU %", "the last 7 days, ending now", ["o_1", "m_1"]),
                         ("pve002", "CPU %", "the last 7 days, ending now", ["o_2", "m_1"]))
    assert standing["text"] == _follow_up("CPU % of pve001 and pve002 in the last 7 days, ending now")
    assert standing["refs"] == ["o_1", "o_2", "m_1"]


def test_an_object_whose_name_holds_a_comma_is_named_whole():
    standing = _standing(("web, old copy", "CPU %", "right now", ["o_1", "m_1"]))
    assert standing["text"] == _follow_up("CPU % of web, old copy right now")


def test_a_compared_object_whose_name_holds_a_comma_is_named_whole():
    standing = _standing(_comparison(["app02", "web, old copy"], "CPU %", "today so far", ["o_1", "o_2", "m_1"]))
    assert standing["text"] == _follow_up("CPU % of app02 and web, old copy today so far")


def test_a_comparison_names_each_side_whole_though_a_name_holds_a_comma(store, ctx, clock, kit, fake_ng):
    """A composed comparison of two objects names each of them whole in the follow-up line."""
    measure = kit.seed_cpu(store, ctx)
    objects = [ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=item_id, platform="vmware", kind="vm", name=name,
                         verified_by="search", verified_at=clock(), status="determined", candidates_found=1,
                         origin=Origin(turn_seq=1, how="named", phrase=name))
               for name, item_id in (("app02", "vm-app02"), ("web, old copy", "vm-web-old"))]
    for one in objects:
        store.put_object_ref(ctx, one)
    window = window_of(TODAY, timezone=ctx.timezone, now_ms=clock())
    rows = [{"item_id": one.item_id, "object_ref": one.ref, "name": one.name, "unit": "%", "value": value,
             "text": f"{value:g} %"} for one, value in zip(objects, (40.5, 30.0))]
    read = store.put_result(ctx, Result(
        ref=store.allocate_ref(ctx, "r"), tool="read_metrics", recipe=Recipe(tool="read_metrics", args={}),
        subject=Subject(object_refs=[one.ref for one in objects], measure_refs=[measure]), shape="rows",
        columns=[Column(key="value", label="CPU", unit="%", kind="number")], row_count=2, window=window,
        values_mode="avg", complete=True, freshness=Freshness(read_at=clock()), data=pending_data(clock()),
        created_at=clock()), {"rows": rows, "set": None, "windows": [window.to_json()]})
    first, second = (one.ref for one in objects)
    alone = [{"kind": "value", "subject": {"object_refs": [ref], "selection_ref": None}, "result_refs": [read.ref],
              "measure_ref": measure, "row": {"object_ref": ref}} for ref in (first, second)]
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={read.ref})
    composed = compose_answer([{"kind": "comparison", "subject": {"object_refs": [first, second],
                                                                  "selection_ref": None},
                                "result_refs": [read.ref], "measure_ref": measure, "row": {"object_ref": first},
                                "row_b": {"object_ref": second}}, *alone], env)
    message = build_message(composed, thread_id=ctx.thread_id, turn_seq=1, created_at=clock(), trace=[], usage=None,
                            turn_ms=0)
    assert not schemas.errors(message, "message")
    assert all(claim["verification"]["passed"] for claim in message["claims"])
    assert message["blocks"][0]["type"] == "comparison"
    assert message["standing"]["text"] == _follow_up("CPU of app02 and web, old copy today so far")


def test_several_measures_of_one_object_are_listed_as_words():
    standing = _standing(*[("pool-01", measure, "as read now", ["o_1"])
                           for measure in ("Capacity", "Capacity used", "Capacity free")])
    assert standing["text"] == _follow_up("Capacity, Capacity used and Capacity free of pool-01 as read now")


def test_counterexample_an_answer_that_carries_nothing_has_no_line():
    assert _standing() is None
