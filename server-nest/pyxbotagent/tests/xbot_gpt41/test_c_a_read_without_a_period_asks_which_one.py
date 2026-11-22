"""GPT-4.1 measurement 9 Oct, group C: a read sent without its period, in a conversation that names none, gets no
schema error: a top N of newest values is told to read right now (Lukáš 10 Oct), an average or a peak to ask which
period; a read of how big something is reads its newest value. Recheck 11 Oct: a read of newest values is handed no
question to send (GPT-4.1 asked 'which period?' for "Which server is the busiest by CPU?")."""

from __future__ import annotations

import json
from types import SimpleNamespace
from typing import Any

import pytest

from tests.conftest import *  # noqa: F401,F403
from tests.xbot_v3_table.conftest import metadata_cache  # noqa: F401
from tests.xbot_v3_table.test_code_reads_the_table_the_model_stopped_short_of import (  # noqa: F401
    VOLUME_METRICS, gave_up, real_catalog, step, world)
from tests.xbot_v3_table.test_rankings_and_questions_hold_to_the_sentence import (LAST_WEEK, Ranked, eseries_twice,
                                                                                   offered)
from pyxbotagent.adapters.scripted import tool_calls

TAGGED = "Give me top 10 VMs by cpu% under tag Production"


def told(model: Any, at: int) -> dict[str, Any]:
    return json.loads(model.requests[at]["messages"][-1]["content"])


def as_suggested(request: dict[str, Any]) -> Any:
    """The call the refusal suggested, sent as it says: its arguments and the sentence's language."""
    suggested = json.loads(request["messages"][-1]["content"])["error"]["detail"]["suggested_call"]
    return tool_calls((suggested["tool"], {**suggested["arguments"], "language": "en"}))


def ranked_without_period(seen: list[dict[str, Any]]) -> dict[str, Any]:
    return {"subject": {"scope": {"kind": "volume", "platform": "eseries"}}, "measure_ref": offered(seen, "IO Read"),
            "ordering": {"direction": "desc", "limit": 10}}


def offer() -> Any:
    return step("capabilities", {"scope": {"kind": "volume", "platform": "eseries"}, "query": "read iops"})


def averaged_without_period(seen: list[dict[str, Any]]) -> dict[str, Any]:
    return {**ranked_without_period(seen), "values": "avg"}


def test_a_top_n_without_a_period_is_told_to_read_right_now_not_its_signature(world):
    chat, _lab = world(eseries_twice)
    _message, model = chat(TAGGED, [offer(), step("read_metrics", ranked_without_period)] + [gave_up("other")] * 3)
    error = told(model, 2)["error"]
    assert "signature" not in error["message"] and "required property" not in error["message"], error["message"]
    # the model reads the sentence: the period said, or now; no question is handed to it for a read of now, and
    # nothing beside the message tells it to ask (review 11 Oct: detail.next_step still said "ask which period")
    assert "{kind: latest}" in error["message"] and "their words" in error["message"], error["message"]
    assert "retry_with" not in error["detail"] and "suggested_call" not in error["detail"], error["detail"]
    assert "{kind: latest}" in error["detail"]["next_step"] and "Only a statistic" in error["detail"]["next_step"]


def test_a_top_n_without_a_period_and_another_slip_is_still_told_now(world):
    chat, _lab = world(eseries_twice)
    _message, model = chat(TAGGED, [offer(), step("read_metrics", lambda seen: {**ranked_without_period(seen),
                                                                               "bogus": 1})]
                           + [gave_up("other")] * 3)
    detail = told(model, 2)["error"]["detail"]
    assert "{kind: latest}" in detail["next_step"] and "suggested_call" not in detail, detail


def eseries_now(ng) -> Any:
    """eseries_twice whose by-id door gives each volume's newest sample, as a read of now takes its time from it."""
    lab = eseries_twice(ng)
    played = ng._play

    def play(method: str, path: str, payload: Any) -> Any:
        if method == "POST" and isinstance(payload, dict) and payload.get("uuids") and "aggregate" in path:
            key = payload["metric"][0]
            ng.requests.append((method, path, json.loads(json.dumps(payload))))
            return {"items": [{"item_id": one["item_id"], "metric": key,
                               "timeseries": {str(payload["end"]): lab.value(one, key, "last")}}
                              for one in lab.items if one["item_id"] in payload["uuids"]]}
        return played(method, path, payload)

    ng._play = play
    return lab


@pytest.mark.parametrize("sentence", [TAGGED, "Which server is the busiest by CPU?", "Nejvytíženější svazky E-series"])
def test_a_top_n_read_again_right_now_as_told_is_read(world, sentence):
    chat, _lab = world(eseries_now)
    _message, model = chat(sentence, [offer(), step("read_metrics", ranked_without_period),
                                      step("read_metrics", lambda seen: {**ranked_without_period(seen),
                                                                         "period": {"kind": "latest"}})]
                           + [gave_up("other")] * 3)
    assert "error" in told(model, 2) and "error" not in told(model, 3), told(model, 3)


def test_an_average_top_n_without_a_period_is_told_to_ask_which_one(world):
    chat, _lab = world(eseries_twice)
    _message, model = chat(TAGGED, [offer(), step("read_metrics", averaged_without_period)] + [gave_up("other")] * 3)
    error = told(model, 2)["error"]
    assert "signature" not in error["message"], error["message"]
    suggested = error["detail"]["suggested_call"]
    assert suggested["tool"] == "compose_answer"
    assert suggested["arguments"]["claims"][0]["question"]["why"] == "missing_period"


def test_the_question_it_was_told_to_ask_reaches_the_person(world):
    chat, _lab = world(eseries_twice)
    message, _model = chat(TAGGED, [offer(), step("read_metrics", averaged_without_period), as_suggested]
                           + [gave_up("other")] * 3)
    claim = message["claims"][0]
    assert claim["kind"] == "question" and claim["verification"]["passed"], claim


def eseries_sized(ng) -> Any:
    """SIM - eseries with 16 volumes whose size NG keeps as a metric too."""
    lab = Ranked(ng)
    lab.kind("eseries", "E-series", "device", "Device", metrics={}, members=[("es-device", "SIM - eseries", None)])
    lab.kind("eseries", "E-series", "volume", "Volume",
             metrics={**VOLUME_METRICS, "capacity_total": ("Capacity Total", "bytes")},
             members=[(f"es-{at}", f"es-volume-{at:02d}", "es-device") for at in range(1, 17)])
    return lab.record()


def largest_without_period(seen: list[dict[str, Any]]) -> dict[str, Any]:
    return {"subject": {"scope": {"kind": "volume", "platform": "eseries"}},
            "measure_ref": offered(seen, "Capacity Total"), "ordering": {"direction": "desc", "limit": 1}}


def test_which_one_is_the_largest_without_a_period_reads_the_newest_size(world):
    chat, _lab = world(eseries_sized)
    _message, model = chat("Which one is the largest?", [
        step("capabilities", {"scope": {"kind": "volume", "platform": "eseries"}, "query": "capacity"}),
        step("read_metrics", largest_without_period)] + [gave_up("other")] * 3)
    detail = told(model, 2)["error"]["detail"]
    # the newest value of a size is offered as data; the model sends it, nothing is sent for it
    assert held(detail) == [("the newest value, as a size is now", {"kind": "latest"})] and "retry_with" not in detail


def held(detail: dict[str, Any]) -> list[tuple[str, dict[str, Any]]]:
    return [(one["from"], {key: value for key, value in one["period"].items() if value is not None})
            for one in detail.get("held_periods") or []]


def test_a_follow_up_without_a_period_reads_the_conversations_window(world):
    chat, _lab = world(eseries_twice)
    chat("Show the top 10 E-series volumes by read IOPS last week",
         [offer(), step("read_metrics", lambda seen: {**ranked_without_period(seen), "period": LAST_WEEK})]
         + [gave_up("other")] * 3)
    _message, model = chat("And their write IOPS?", [
        step("capabilities", {"scope": {"kind": "volume", "platform": "eseries"}, "query": "write iops"}),
        step("read_metrics", lambda seen: {"subject": {"scope": {"kind": "volume", "platform": "eseries"}},
                                           "measure_ref": offered(seen, "IO Write")})] + [gave_up("other")] * 3)
    detail = told(model, 2)["error"]["detail"]
    assert held(detail) == [("the period this conversation reads", LAST_WEEK)] and "retry_with" not in detail, detail


def test_a_peak_of_a_size_without_a_period_is_asked_not_read_as_the_newest(world):
    chat, _lab = world(eseries_sized)
    _message, model = chat("What was the peak capacity of the E-series volumes?", [
        step("capabilities", {"scope": {"kind": "volume", "platform": "eseries"}, "query": "capacity"}),
        step("read_metrics", lambda seen: {**largest_without_period(seen), "values": "max"})] + [gave_up("other")] * 3)
    detail = told(model, 2)["error"]["detail"]
    assert "retry_with" not in detail and detail["suggested_call"]["tool"] == "compose_answer", detail
    assert ("the newest value, as a size is now", {"kind": "latest"}) not in held(detail)


def test_which_one_is_the_largest_after_a_ranking_of_yesterday_reads_the_newest_size(world):
    chat, _lab = world(eseries_sized)
    chat("Show the top 10 E-series volumes by read IOPS yesterday",
         [offer(), step("read_metrics", lambda seen: {**ranked_without_period(seen),
                                                      "period": {"kind": "calendar", "calendar": "yesterday"}})]
         + [gave_up("other")] * 3)
    _message, model = chat("Which one is the largest?", [
        step("capabilities", {"scope": {"kind": "volume", "platform": "eseries"}, "query": "capacity"}),
        step("read_metrics", largest_without_period)] + [gave_up("other")] * 3)
    detail = told(model, 2)["error"]["detail"]
    # the newest size first, the conversation's window beside it: the model picks
    assert [one[0] for one in held(detail)] == ["the newest value, as a size is now",
                                                 "the period this conversation reads"], detail


def test_a_period_named_in_words_earlier_this_turn_comes_before_the_conversations(world):
    chat, _lab = world(eseries_twice)
    chat("Show the top 10 E-series volumes by read IOPS last week",
         [offer(), step("read_metrics", lambda seen: {**ranked_without_period(seen), "period": LAST_WEEK})]
         + [gave_up("other")] * 3)
    yesterday = {"kind": "calendar", "calendar": "yesterday", "words": "včera"}
    _message, model = chat("A jaké bylo jejich IOPS čtení a zápisu včera?", [
        offer(), step("read_metrics", lambda seen: {"subject": {"scope": {"kind": "volume", "platform": "eseries"}},
                                                    "measure_ref": offered(seen, "IO Read"), "period": yesterday}),
        step("read_metrics", lambda seen: {"subject": {"scope": {"kind": "volume", "platform": "eseries"}},
                                           "measure_ref": offered(seen, "IO Write")})] + [gave_up("other")] * 3)
    detail = told(model, 3)["error"]["detail"]
    [first, second] = held(detail)
    assert first[0] == "the period this turn already reads" and first[1]["calendar"] == "yesterday", detail
    assert second == ("the period this conversation reads", LAST_WEEK)


def test_counterexample_a_sentence_in_other_words_is_told_it_may_name_its_own_period(world):
    chat, _lab = world(eseries_twice)
    chat("Show the top 10 E-series volumes by read IOPS last week",
         [offer(), step("read_metrics", lambda seen: {**ranked_without_period(seen), "period": LAST_WEEK})]
         + [gave_up("other")] * 3)
    _message, model = chat("A co včera?", [offer(), step("read_metrics", ranked_without_period)]
                           + [gave_up("other")] * 3)
    detail = told(model, 2)["error"]["detail"]
    # 'včera' is no period the parser reads: the conversation's window is data, never a call to send as it stands
    assert "retry_with" not in detail and held(detail) == [("the period this conversation reads", LAST_WEEK)]


@pytest.mark.parametrize("name, args, current", [
    ("read_capacity_table", {"values": "last"}, True),
    ("read_capacity_table", {"values": "avg"}, False),
    ("read_table", {"columns": [["p_1"], ["p_2"]], "values": "last"}, True),
    ("read_table", {"columns": [["p_1"]], "series": {"kind": "trend"}}, False),
    ("read_metrics", {"measure_ref": "p_1", "ordering": {"by": "change_percent", "direction": "desc"}}, False),
])
def test_the_newest_value_is_read_only_for_sizes_and_configuration_as_they_are(name, args, current):
    from pyxbotagent.agent.loop import _reads_current
    assert _reads_current(SimpleNamespace(tctx=SimpleNamespace(sentence="Which one is the largest?")), name,
                          args) is current


HOURLY = {"kind": "calendar", "calendar": "yesterday", "step": {"every": "hour", "values": "avg"}}


@pytest.mark.parametrize("name, standing, period", [
    ("read_metrics", HOURLY, {"kind": "calendar", "calendar": "yesterday"}),
    ("read_series", HOURLY, {"kind": "calendar", "calendar": "yesterday", "step": {"every": "hour", "values": "avg"}}),
    ("read_metrics", {"kind": "latest"}, {"kind": "latest"}),  # a read of now is followed by now
])
def test_the_conversations_period_keeps_its_step_only_for_a_chart(name, standing, period):
    from pyxbotagent.agent.loop import _held_periods
    from pyxbotagent.core.period import TurnWindow
    turn = SimpleNamespace(window=TurnWindow("And the other ones?", standing=standing),
                           tctx=SimpleNamespace(sentence="And the other ones?"))
    [(source, held)] = _held_periods(turn, name, {"values": "avg"})
    assert source == "conversation" and {key: value for key, value in held.items() if value is not None} == period


def local_chat(clock, real_catalog, build) -> Any:
    """chat(sentence, steps) on a local model, whose put-rights the loop may send itself."""
    from pyxbotagent.adapters import ScriptedAdapter
    from pyxbotagent.agent.runner import default_registry, run_turn
    from pyxbotagent.core.config import Config
    from pyxbotagent.core.runtime import Runtime
    from pyxbotagent.store.memory import MemoryStore
    from pyxbotagent.testing import ask_request, chat_context, credentials
    from pyxbotagent.testing.fake_ng import FakeNg as TestNg
    from tests.xbot_training_fix.test_bod2_the_tools_take_ngs_names_and_the_period_said import LOCAL

    ng = TestNg()
    build(ng)
    store = MemoryStore(clock=clock)
    store.open_thread(chat_context())
    runtime = Runtime(config=Config(), clock=clock, store=store, catalog=real_catalog, ng_factory=lambda c, k: ng)
    turns = {"n": 0}

    def run(sentence: str, steps: list[Any]) -> tuple[dict[str, Any], Any]:
        turns["n"] += 1
        model = ScriptedAdapter(steps, language="en")
        message = run_turn(ask_request(sentence, credentials=credentials(model=LOCAL), turn_token=f"local-{turns['n']}"),
                           runtime, adapter_factory=lambda choice: model, registry=default_registry(), environ={})
        return message, model

    return run


def test_a_local_models_read_without_a_period_is_not_sent_with_the_conversations_by_the_loop(clock, real_catalog,
                                                                                              metadata_cache):
    chat = local_chat(clock, real_catalog, eseries_twice)
    chat("Show the top 10 E-series volumes by read IOPS last week",
         [offer(), step("read_metrics", lambda seen: {**ranked_without_period(seen), "period": LAST_WEEK})]
         + [gave_up("other")] * 3)
    message, model = chat("A co včera?", [offer(), step("read_metrics", ranked_without_period)]
                          + [gave_up("other")] * 3)
    assert not any("the loop sent the call put right" in one["summary"] for one in message["trace"])
    assert "retry_with" not in told(model, 2)["error"]["detail"]


@pytest.mark.parametrize("sentence", [
    "What was the lowest read IOPS of the E-series volumes?",
    "Top 10 E-series volumes by average read IOPS",
    "Top 10 E-series volumes with the highest read IOPS",
    "Nejvyšší IOPS čtení svazků E-series",
])
def test_the_ways_a_read_without_a_period_is_told_follow_its_call_never_the_sentences_words(world, sentence):
    # the model reads the sentence: the same call is told the same ways whatever words the sentence has
    chat, _lab = world(eseries_twice)
    _message, model = chat(sentence, [offer(), step("read_metrics", ranked_without_period)] + [gave_up("other")] * 3)
    error = told(model, 2)["error"]
    assert error["message"].startswith("read_metrics reads over a period") and "{kind: latest}" in error["message"]
    assert "suggested_call" not in error["detail"]


@pytest.mark.parametrize("values", ["avg", "max", "sum"])
@pytest.mark.parametrize("sentence", ["Which server is the busiest by CPU?", "Top 10 E-series volumes by read IOPS"])
def test_a_statistic_over_a_period_is_handed_its_question_whatever_the_sentence(world, sentence, values):
    # the call says it: a statistic over a period has no now to read, so the question is handed
    chat, _lab = world(eseries_twice)
    _message, model = chat(sentence, [offer(), step("read_metrics", lambda seen: {**ranked_without_period(seen),
                                                                                 "values": values})]
                           + [gave_up("other")] * 3)
    detail = told(model, 2)["error"]["detail"]
    assert detail["suggested_call"]["arguments"]["claims"][0]["question"]["why"] == "missing_period", detail
    assert "ask which period" in detail["next_step"] and "{kind: latest}" not in detail["next_step"]


@pytest.mark.parametrize("values", ["avg", "max"])
def test_a_size_read_with_a_statistic_and_no_period_is_told_it_is_read_now_unless_the_person_asked_one(world, values):
    # live 11 Oct: "show me top 5 databases on Pstgresql by size" sent values avg and no period, and asked which
    chat, _lab = world(eseries_sized)
    _message, model = chat("Show me the 5 largest E-series volumes by capacity", [
        step("capabilities", {"scope": {"kind": "volume", "platform": "eseries"}, "query": "capacity"}),
        step("read_metrics", lambda seen: {**largest_without_period(seen), "values": values})]
        + [gave_up("other")] * 3)
    error = told(model, 2)["error"]
    # one voice: the message and the next step both say now unless the person asked the statistic
    assert "a statistic of a size" in error["message"] and "{kind: latest} and values last" in error["message"]
    assert "never choose" not in error["message"].casefold()
    assert "{kind: latest}" in error["detail"]["next_step"]
    # the question stays at hand for a person who did ask an average or a peak of it
    assert error["detail"]["suggested_call"]["arguments"]["claims"][0]["question"]["why"] == "missing_period"


def test_a_rate_read_with_a_statistic_and_no_period_is_not_told_it_is_a_size(world):
    chat, _lab = world(eseries_twice)
    _message, model = chat("Top 10 E-series volumes by read IOPS", [
        offer(), step("read_metrics", lambda seen: {**ranked_without_period(seen), "values": "avg"})]
        + [gave_up("other")] * 3)
    error = told(model, 2)["error"]
    assert "a statistic of a size" not in error["message"] and "{kind: latest}" not in error["detail"]["next_step"]


@pytest.mark.parametrize("key, label, family, unit, size", [
    ("size", "Size", "capacity", "bytes", True),  # live 11 Oct: PostgreSQL's database Size is in NG's capacity family
    ("capacity_used", "Used", "capacity_used", "bytes", True),
    ("tempbytes", "Temp bytes", "generic", "bytes", False),  # bytes outside a family of sizes are no size
    ("size_percent", "Size %", "capacity", "percent", False),  # a percent of a size is not one
])
def test_a_size_is_a_capacity_or_a_metric_ng_puts_in_a_family_of_sizes(store, ctx, key, label, family, unit, size):
    from pyxbotagent.agent.loop import _reads_current
    from pyxbotagent.core.model import Grain
    from pyxbotagent.core.refs import MeasureOrigin, MeasureRef

    measure = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric", key=key, family=family,
                         grain=Grain(class_="database", platform="postgres", kind="db"), unit=unit, label=label,
                         source="ng-metadata", origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    store.put_measure_ref(ctx, measure)
    turn = SimpleNamespace(store=store, tctx=SimpleNamespace(call=ctx, sentence="top 5 databases by size"))
    assert _reads_current(turn, "read_metrics", {"measure_ref": measure.ref}) is size
    # a statistic sent with it is still no read of now: the model is told both ways (MISSING_PERIOD_SIZE)
    assert _reads_current(turn, "read_metrics", {"measure_ref": measure.ref, "values": "avg"}) is False
