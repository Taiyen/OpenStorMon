from __future__ import annotations

from typing import Any

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.compose.sentences import moment
from pyxbotagent.core import schemas
from pyxbotagent.core.period import periods_said
from pyxbotagent.core.refs import Subject
from pyxbotagent.testing import StaticCatalog
from pyxbotagent.tools.sets import DERIVED_OPERATION

# "today" is read at NG's own five-minute resolution, so its highest point is a peak at a moment
FIVE_MINUTES_MS = 300_000


def _course(world, values: list[float]):
    cpu = world.metric()
    host = world.obj("esxi-04", "esx-4", kind="esxi")
    window = world.window()
    points = [[window.from_ + index * FIVE_MINUTES_MS, value] for index, value in enumerate(values)]
    result = world.result("read_series", {"series": [{"item_id": host.item_id, "object_ref": host.ref, "unit": "%",
                                                      "points": points}]},
                          shape="series", window=window, summary={"bucket_minutes": 5},
                          subject=Subject(object_refs=[host.ref], measure_refs=[cpu.ref]))
    return host, cpu, window, result


def _draft(host, cpu, result, **row) -> dict[str, Any]:
    return {"kind": "value", "subject": {"object_refs": [host.ref], "selection_ref": None},
            "result_refs": [result.ref], "measure_ref": cpu.ref, "row": {"object_ref": host.ref, **row}}


def _compose(world, sentence: str | None, *drafts: dict[str, Any]) -> dict[str, Any]:
    return _composed(world, sentence, *drafts)[1]


def _composed(world, sentence: str | None, *drafts: dict[str, Any]):
    env = ComposeEnv(ctx=world.ctx, store=world.store, ng=world.ng, clock=world.clock, turn_seq=1,
                     catalog=StaticCatalog(), fresh_results=set(world.fresh), names=world.names(),
                     said=periods_said(sentence) if sentence is not None else None)
    composed = compose_answer(list(drafts), env)
    message = build_message(composed, thread_id=world.ctx.thread_id, turn_seq=1, created_at=world.clock(),
                            trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message"), schemas.errors(message, "message")
    return composed, message


def _pick(world, host, cpu, source, rule: str, index: int, value: float, *, time: int | None = None):
    # shaped as pick_from_result actually stores it: one row plus a summary naming the source and the operation
    time = source.window.from_ + index * FIVE_MINUTES_MS if time is None else time
    head = {"item_id": host.item_id, "object_ref": host.ref, "unit": "%"}
    record = {"rule": rule, "item_id": host.item_id, "object_ref": host.ref, "unit": "%", "series_index": 0,
              "point_index": index, "time": time, "value": value, "row": head}
    return world.result("pick_from_result", {"rows": [record]}, shape="value", window=source.window, rows=1,
                        values_mode=source.values_mode, args={"result_ref": source.ref, "rule": rule},
                        summary={"derived": {"operation": DERIVED_OPERATION[rule], "from_result": source.ref},
                                 "rule": rule, "measure_ref": cpu.ref, "measure_refs": [cpu.ref]},
                        subject=Subject(object_refs=[host.ref], measure_refs=[cpu.ref]))


def test_the_average_named_leads_with_the_peak_beside_it_and_no_chart(world):
    host, cpu, window, result = _course(world, [20.0, 61.0, 21.0])
    message = _compose(world, "What was the average CPU of esxi-04 today?", _draft(host, cpu, result))
    # the sentence stands above the card; the course is not drawn
    assert [block["type"] for block in message["blocks"]] == ["text", "value"]
    [claim] = message["claims"]
    assert claim["value"]["number"] == 34.0 and claim["values_mode"] == "avg" and "peak" not in claim
    assert claim["source"]["derived"] == {"operation": "mean", "from_result": result.ref}
    peak_at = window.from_ + FIVE_MINUTES_MS
    assert f"average 34 %, peak 61 % at {moment(peak_at, window.timezone)}." in claim["text"]
    assert [(one["what"], one["value"]["number"], one["at"]) for one in claim["beside"]] == [("peak", 61.0, peak_at)]


def test_the_peak_named_is_the_highest_point_with_its_time_and_the_average_beside_it(world):
    host, cpu, window, result = _course(world, [20.0, 61.0, 21.0])
    message = _compose(world, "What was the peak CPU of esxi-04 today?", _draft(host, cpu, result))
    assert [block["type"] for block in message["blocks"]] == ["text", "value"]
    [claim] = message["claims"]
    assert claim["value"]["number"] == 61.0 and claim["at"] == window.from_ + FIVE_MINUTES_MS
    assert f"maximum 61 % at {moment(claim['at'], window.timezone)}, average 34 %." in claim["text"]


def test_picks_the_words_do_not_name_are_left_out_beside_the_course(world):
    host, cpu, _window, result = _course(world, [20.0, 61.0, 21.0])
    message = _compose(world, "Show CPU of esxi-04 today", _draft(host, cpu, result),
                       _draft(host, cpu, result, pick="max"), _draft(host, cpu, result, pick="min"))
    assert [block["type"] for block in message["blocks"]] == ["text", "timeseries"]
    [claim] = message["claims"]
    assert "average 34 %, peak 61 %" in claim["text"]


def test_a_lone_pick_the_words_do_not_name_is_read_as_the_course(world):
    host, cpu, _window, result = _course(world, [20.0, 61.0, 21.0])
    message = _compose(world, "Show CPU of esxi-04 today", _draft(host, cpu, result, pick="min"))
    [claim] = message["claims"]
    assert [block["type"] for block in message["blocks"]] == ["text", "timeseries"]
    assert "average 34 %, peak 61 %" in claim["text"] and "20 %" not in claim["text"]


def test_counterexample_a_latest_sample_the_words_ask_for_is_that_sample(world):
    host, cpu, _window, result = _course(world, [20.0, 61.0, 21.0])
    message = _compose(world, "What is the CPU of esxi-04 right now?", _draft(host, cpu, result, pick="last"))
    [claim] = message["claims"]
    assert "latest 21 %" in claim["text"] and "peak" not in claim


def test_counterexample_without_the_persons_words_the_drafts_stand(world):
    host, cpu, _window, result = _course(world, [20.0, 61.0, 21.0])
    message = _compose(world, None, _draft(host, cpu, result), _draft(host, cpu, result, pick="max"))
    assert len(message["claims"]) == 2


def test_picks_made_with_the_tool_are_left_out_beside_the_course_they_were_taken_from(world):
    host, cpu, _window, result = _course(world, [20.0, 61.0, 21.0])
    peak, low = _pick(world, host, cpu, result, "max", 1, 61.0), _pick(world, host, cpu, result, "min", 0, 20.0)
    composed, message = _composed(world, "Show CPU of esxi-04 today", _draft(host, cpu, result),
                                  _draft(host, cpu, peak), _draft(host, cpu, low))
    assert [block["type"] for block in message["blocks"]] == ["text", "timeseries"]
    [claim] = message["claims"]
    assert "average 34 %, peak 61 %" in claim["text"]
    left_out = [note for note in composed.notes if "was left out" in note]
    assert len(left_out) == 2 and any(peak.ref in note for note in left_out) and any(low.ref in note
                                                                                     for note in left_out)


def test_a_lone_picked_sample_the_words_do_not_name_is_read_as_its_course(world):
    host, cpu, _window, result = _course(world, [20.0, 61.0, 21.0])
    low = _pick(world, host, cpu, result, "min", 0, 20.0)
    message = _compose(world, "Show CPU of esxi-04 today", _draft(host, cpu, low))
    assert [block["type"] for block in message["blocks"]] == ["text", "timeseries"]
    [claim] = message["claims"]
    assert "average 34 %, peak 61 %" in claim["text"] and "20 %" not in claim["text"]
    # the answer rests on the course it said, not on the pick nobody asked for
    assert claim["source"]["result_refs"] == [result.ref]


def test_one_course_gets_one_answer_when_only_unnamed_picks_were_drafted(world):
    host, cpu, _window, result = _course(world, [20.0, 61.0, 21.0])
    peak, low = _pick(world, host, cpu, result, "max", 1, 61.0), _pick(world, host, cpu, result, "min", 0, 20.0)
    composed, message = _composed(world, "Show CPU of esxi-04 today", _draft(host, cpu, peak),
                                  _draft(host, cpu, low))
    [claim] = message["claims"]
    assert "average 34 %, peak 61 %" in claim["text"]
    assert [block["type"] for block in message["blocks"]] == ["text", "timeseries"]
    assert not any("repeated word for word" in note for note in composed.notes)


def test_counterexample_two_statistics_named_are_two_picked_values(world):
    host, cpu, window, result = _course(world, [20.0, 61.0, 21.0])
    low, peak = _pick(world, host, cpu, result, "min", 0, 20.0), _pick(world, host, cpu, result, "max", 1, 61.0)
    composed, message = _composed(world, "What were the lowest and highest CPU of esxi-04 today?",
                                  _draft(host, cpu, low), _draft(host, cpu, peak))
    assert [block["type"] for block in message["blocks"]] == ["value", "value"]
    lowest, highest = message["claims"]
    assert lowest["value"]["number"] == 20.0 and lowest["at"] == window.from_
    assert highest["value"]["number"] == 61.0 and highest["at"] == window.from_ + FIVE_MINUTES_MS
    assert not any("was left out" in note for note in composed.notes)


def test_counterexample_a_newest_sample_the_words_ask_for_is_that_sample_with_its_time(world):
    host, cpu, window, result = _course(world, [20.0, 61.0, 21.0])
    newest = _pick(world, host, cpu, result, "newest", 2, 21.0)
    message = _compose(world, "What is the CPU of esxi-04 right now?", _draft(host, cpu, newest))
    assert [block["type"] for block in message["blocks"]] == ["value"]
    [claim] = message["claims"]
    assert "latest 21 %" in claim["text"] and claim["at"] == window.from_ + 2 * FIVE_MINUTES_MS
    assert "peak" not in claim


def test_counterexample_without_the_persons_words_a_picked_sample_stands(world):
    host, cpu, _window, result = _course(world, [20.0, 61.0, 21.0])
    peak = _pick(world, host, cpu, result, "max", 1, 61.0)
    message = _compose(world, None, _draft(host, cpu, peak))
    assert [block["type"] for block in message["blocks"]] == ["value"]
    [claim] = message["claims"]
    assert claim["value"]["number"] == 61.0 and claim["source"]["result_refs"] == [peak.ref]


def test_counterexample_a_pick_over_rows_is_no_course_and_stands(world):
    cpu = world.metric(kind="esxi")
    host = world.obj("esxi-04", "esx-4", kind="esxi")
    other = world.obj("esxi-05", "esx-5", kind="esxi")
    rows = [{"item_id": host.item_id, "object_ref": host.ref, "name": "esxi-04", "platform": "vmware",
             "kind": "esxi", "value": 61.0, "unit": "%"},
            {"item_id": other.item_id, "object_ref": other.ref, "name": "esxi-05", "platform": "vmware",
             "kind": "esxi", "value": 40.0, "unit": "%"}]
    window = world.window()
    ranked = world.result("read_metrics", {"rows": rows}, window=window, values_mode="avg", rows=2,
                          subject=Subject(measure_refs=[cpu.ref]))
    record = {"rule": "max", "item_id": host.item_id, "object_ref": host.ref, "unit": "%", "position": 0,
              "column": "value", "value": 61.0, "row": rows[0]}
    top = world.result("pick_from_result", {"rows": [record]}, shape="value", window=window, rows=1,
                       values_mode="avg", args={"result_ref": ranked.ref, "rule": "max"},
                       summary={"derived": {"operation": "max", "from_result": ranked.ref}, "rule": "max",
                                "measure_ref": cpu.ref, "measure_refs": [cpu.ref]},
                       subject=Subject(measure_refs=[cpu.ref]))
    message = _compose(world, "Show CPU of the ESXi hosts today", _draft(host, cpu, top))
    assert [block["type"] for block in message["blocks"]] == ["value"]
    [claim] = message["claims"]
    assert claim["value"]["number"] == 61.0 and claim["source"]["result_refs"] == [top.ref]


def test_counterexample_a_pick_over_a_course_read_step_by_step_stays_its_card(world):
    cpu = world.metric(kind="esxi")
    host = world.obj("esxi-04", "esx-4", kind="esxi")
    window = world.window({"kind": "calendar", "calendar": "this_week"})
    day = 86_400_000
    peaks = [(window.from_ + 3_600_000, 40.0), (window.from_ + day + 7_200_000, 72.0)]
    steps = [{"label": f"day {index + 1}", "from": window.from_ + index * day, "to": window.from_ + (index + 1) * day,
              "partial": False, "value": value, "text": f"{value} %", "at": at, "samples": 288}
             for index, (at, value) in enumerate(peaks)]
    stepped = world.result("read_series", {"series": [{"item_id": host.item_id, "object_ref": host.ref, "unit": "%",
                                                       "points": [[at, value] for at, value in peaks],
                                                       "steps": steps}]},
                           shape="series", window=window, values_mode="max",
                           summary={"bucket_minutes": 5, "step": {"every": "day", "values": "max", "steps": 2,
                                                                  "sample_minutes": 5}},
                           subject=Subject(object_refs=[host.ref], measure_refs=[cpu.ref]))
    highest = _pick(world, host, cpu, stepped, "max", 1, 72.0, time=peaks[1][0])
    for sentence in ("What was the highest of the daily CPU peaks of esxi-04 this week?",
                     "Show the CPU of esxi-04 per day this week"):
        message = _compose(world, sentence, _draft(host, cpu, highest))
        assert [block["type"] for block in message["blocks"]] == ["value"], sentence
        [claim] = message["claims"]
        assert claim["value"]["number"] == 72.0 and claim["source"]["result_refs"] == [highest.ref], sentence


def test_counterexample_a_first_sample_the_words_cannot_name_stands_as_picked(world):
    # the words have no name for "oldest", so the law does not weigh it; the model's pick stands as drafted
    host, cpu, window, result = _course(world, [20.0, 61.0, 21.0])
    first = _pick(world, host, cpu, result, "oldest", 0, 20.0)
    for sentence in ("What was the first CPU sample of esxi-04 today?",
                     "What was the CPU of esxi-04 at the start of today?"):
        composed, message = _composed(world, sentence, _draft(host, cpu, first))
        assert [block["type"] for block in message["blocks"]] == ["value"], sentence
        [claim] = message["claims"]
        assert claim["value"]["number"] == 20.0 and claim["at"] == window.from_, sentence
        assert claim["source"]["result_refs"] == [first.ref], sentence


def test_counterexample_a_first_sample_in_the_drafts_row_stands_the_same_way(world):
    # same case, but the pick is in the draft's own row over the course, not via pick_from_result
    host, cpu, window, result = _course(world, [20.0, 61.0, 21.0])
    message = _compose(world, "What was the first CPU sample of esxi-04 today?", _draft(host, cpu, result,
                                                                                         pick="first"))
    assert [block["type"] for block in message["blocks"]] == ["timeseries"]
    [claim] = message["claims"]
    assert claim["value"]["number"] == 20.0 and claim["at"] == window.from_
    assert "average" not in claim["text"] and "peak" not in claim


def test_the_course_drafted_beside_the_statistics_named_is_left_out(world):
    # both named statistics are covered by picks, so the course drafted beside them is dropped
    host, cpu, _window, result = _course(world, [20.0, 61.0, 21.0])
    low, peak = _pick(world, host, cpu, result, "min", 0, 20.0), _pick(world, host, cpu, result, "max", 1, 61.0)
    composed, message = _composed(world, "What were the lowest and highest CPU of esxi-04 today?",
                                  _draft(host, cpu, result), _draft(host, cpu, low), _draft(host, cpu, peak))
    assert [block["type"] for block in message["blocks"]] == ["value", "value"]
    assert [claim["value"]["number"] for claim in message["claims"]] == [20.0, 61.0]
    assert any("was left out" in note and result.ref in note for note in composed.notes)


def test_the_course_drafted_beside_the_one_statistic_named_is_that_statistic_once(world):
    host, cpu, window, result = _course(world, [20.0, 61.0, 21.0])
    peak = _pick(world, host, cpu, result, "max", 1, 61.0)
    for drafts in ((_draft(host, cpu, result), _draft(host, cpu, peak)),
                   (_draft(host, cpu, result), _draft(host, cpu, result, pick="max"))):
        message = _compose(world, "What was the peak CPU of esxi-04 today?", *drafts)
        assert [block["type"] for block in message["blocks"]] == ["text", "value"]
        [claim] = message["claims"]
        assert claim["value"]["number"] == 61.0 and claim["at"] == window.from_ + FIVE_MINUTES_MS


def test_the_course_drafted_beside_the_newest_sample_asked_for_is_left_out(world):
    host, cpu, window, result = _course(world, [20.0, 61.0, 21.0])
    newest = _pick(world, host, cpu, result, "newest", 2, 21.0)
    message = _compose(world, "What is the CPU of esxi-04 right now?", _draft(host, cpu, result),
                       _draft(host, cpu, newest))
    assert [block["type"] for block in message["blocks"]] == ["value"]
    [claim] = message["claims"]
    assert "latest 21 %" in claim["text"] and claim["at"] == window.from_ + 2 * FIVE_MINUTES_MS


def test_counterexample_the_course_stays_when_the_picks_beside_it_carry_part_of_what_was_named(world):
    # only "lowest" was picked; the course still carries "highest", so it stays beside the lowest's card
    host, cpu, _window, result = _course(world, [20.0, 61.0, 21.0])
    low = _pick(world, host, cpu, result, "min", 0, 20.0)
    message = _compose(world, "What were the lowest and highest CPU of esxi-04 today?", _draft(host, cpu, result),
                       _draft(host, cpu, low))
    assert [block["type"] for block in message["blocks"]] == ["text", "timeseries", "value"]
    course, lowest = message["claims"]
    assert "average 34 %, peak 61 %" in course["text"] and lowest["value"]["number"] == 20.0


def test_counterexample_the_course_alone_under_two_statistics_named_is_the_course(world):
    host, cpu, _window, result = _course(world, [20.0, 61.0, 21.0])
    message = _compose(world, "What were the lowest and highest CPU of esxi-04 today?", _draft(host, cpu, result))
    assert [block["type"] for block in message["blocks"]] == ["text", "timeseries"]
    [claim] = message["claims"]
    assert "average 34 %, peak 61 %" in claim["text"]


def test_the_course_of_a_picked_sample_is_read_at_the_series_the_sample_was_picked_from(world):
    # the draft's row index (0) points into the one-row pick; the course itself must be read at the pick's own
    # series index (1), not at the draft's
    cpu = world.metric()
    one = world.obj("app01", "vm-1", kind="vm")
    two = world.obj("app02", "vm-2", kind="vm")
    window = world.window()
    series = [{"item_id": obj.item_id, "object_ref": obj.ref, "unit": "%",
               "points": [[window.from_ + index * FIVE_MINUTES_MS, value] for index, value in enumerate(values)]}
              for obj, values in ((one, [5.0, 7.0, 6.0]), (two, [20.0, 61.0, 21.0]))]
    course = world.result("read_series", {"series": series}, shape="series", window=window,
                          summary={"bucket_minutes": 5}, subject=Subject(object_refs=[one.ref, two.ref],
                                                                         measure_refs=[cpu.ref]))
    head = {"item_id": two.item_id, "object_ref": two.ref, "unit": "%"}
    record = {"rule": "max", "item_id": two.item_id, "object_ref": two.ref, "unit": "%", "series_index": 1,
              "point_index": 1, "time": window.from_ + FIVE_MINUTES_MS, "value": 61.0, "row": head}
    peak = world.result("pick_from_result", {"rows": [record]}, shape="value", window=window, rows=1,
                        args={"result_ref": course.ref, "rule": "max", "series_index": 1},
                        summary={"derived": {"operation": "max", "from_result": course.ref}, "rule": "max",
                                 "measure_ref": cpu.ref, "measure_refs": [cpu.ref]},
                        subject=Subject(object_refs=[two.ref], measure_refs=[cpu.ref]))
    draft = {"kind": "value", "subject": {"object_refs": [two.ref], "selection_ref": None},
             "result_refs": [peak.ref], "measure_ref": cpu.ref, "row": {"object_ref": two.ref, "series_index": 0}}
    message = _compose(world, "What was the CPU of app01 and app02 today?", draft)
    assert [block["type"] for block in message["blocks"]] == ["text", "timeseries"]
    [claim] = message["claims"]
    assert claim["verification"]["passed"] and "app02" in claim["text"]
    assert "average 34 %, peak 61 %" in claim["text"] and claim["source"]["result_refs"] == [course.ref]
