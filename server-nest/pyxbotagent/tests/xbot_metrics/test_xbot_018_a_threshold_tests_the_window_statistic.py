"""A threshold tests the statistic of the window it names: an average asked is the average, no statistic named is the
peak (the low for below) with the average offered, and single samples only when the person says so. The data are
placeholders; NG does the filtering and says what it judged, the tool never counts or compares values itself."""

from __future__ import annotations

import pytest

from pyxbotagent.core.parts import JUDGED, STATISTIC_ASSUMED
from pyxbotagent.testing.fake_ng import MissingRecording

CPU = {"platform": "nutanix", "kind": "vm", "key": "cpu_utilization_percent", "label": "CPU Usage %"}
POOL = {"platform": "compellent", "kind": "pool", "key": "capacity_used_percent", "label": "Capacity Used %"}
LAST_DAY = {"kind": "rolling", "rolling": "lastDay"}


def _args(kit, grain, flt, **more):
    return {"subject": {"scope": {"platform": grain["platform"], "kind": grain["kind"]}},
            "measure_ref": kit.metric(grain["platform"], grain["kind"], grain["key"], grain["label"]),
            "period": LAST_DAY, "filter": flt, **more}


def _body(kit, grain, values, metric_filter):
    start, end = kit.window(LAST_DAY)
    return {"values": values, "metric": [grain["key"]],
            "scope": {"kind": grain["kind"], "platforms": [grain["platform"]]}, "start": start, "end": end,
            "metricFilter": {"metric": grain["key"], **metric_filter}}


def _judged(statistic, operator, value, *, evaluated, passed, no_data, minutes=5):
    return {"statistic": statistic, "operator": operator, "value": value, "evaluated": evaluated, "passed": passed,
            "no_data": no_data, "resolution_minutes": minutes}


def _rows(kit, grain, values):
    return [kit.row(item, value, platform=grain["platform"], kind=grain["kind"], key=grain["key"])
            for item, value in values.items()]


@pytest.mark.parametrize("grain, sentence, threshold", [
    # the exact read of the reported turn: filter gt 25, values and sample left out
    (CPU, "Give me a list of Nutanix VMs with average CPU% above 25% over the last 24 hours.", 25),
    (POOL, "Which pools had an average capacity used above 70 % over the last 24 hours?", 70),
])
def test_an_average_asked_is_tested_on_the_average_of_the_window_and_shown_as_it(kit_m, grain, sentence, threshold):
    args = _args(kit_m, grain, {"op": "gt", "value": threshold})
    body = _body(kit_m, grain, "avg", {"operator": "gt", "value": threshold, "statistic": "avg"})
    # b and c passed, a did not, d had no sample in the window
    kit_m.aggregate(body, _rows(kit_m, grain, {"b": threshold + 5, "c": threshold + 1}), platform=grain["platform"],
                    key=grain["key"], count=4,
                    judged=_judged("avg", "gt", threshold, evaluated=3, passed=2, no_data=1))

    outcome = kit_m.read(sentence, args)

    assert outcome.ok, outcome.to_json()
    answer = outcome.answer
    assert answer.summary["values"] == "avg" and STATISTIC_ASSUMED not in answer.summary
    assert answer.summary[JUDGED] == {"set_size": 4, "passed": 2, "not_passed": 1, "undecided": 1}
    # the object without data neither passed nor failed
    assert (answer.narrowed.asked, answer.narrowed.outside) == (4, 1)
    assert answer.coverage.items_dropped.no_data == 1
    assert answer.summary["filter"].startswith("filter: average ")
    assert "sample" not in answer.summary["filter"]


@pytest.mark.parametrize("grain, sentence, op, statistic, word", [
    (CPU, "Are there any VMs with CPU% > 90% over the last 24 hours?", "gt", "max", "peak"),
    (POOL, "Which pools were below 5 % capacity used over the last 24 hours?", "lt", "min", "lowest"),
])
def test_no_statistic_named_tests_the_peak_or_the_low_and_says_so_with_the_average_offered(kit_m, grain, sentence,
                                                                                           op, statistic, word):
    threshold = 90 if op == "gt" else 5
    args = _args(kit_m, grain, {"op": op, "value": threshold})
    body = _body(kit_m, grain, statistic, {"operator": op, "value": threshold, "statistic": statistic})
    kit_m.aggregate(body, _rows(kit_m, grain, {"x": threshold + (5 if op == "gt" else -1)}), platform=grain["platform"],
                    key=grain["key"], count=3,
                    judged=_judged(statistic, op, threshold, evaluated=3, passed=1, no_data=0, minutes=5))

    outcome = kit_m.read(sentence, args)

    assert outcome.ok, outcome.to_json()
    summary = outcome.answer.summary
    # the value shown is the value tested
    assert summary["values"] == statistic
    assert summary[STATISTIC_ASSUMED].startswith(word) and "average" in summary[STATISTIC_ASSUMED]
    assert summary["filter"].startswith(f"filter: {word} ") and "5-minute" in summary["filter"]
    assert summary[JUDGED] == {"set_size": 3, "passed": 1, "not_passed": 2, "undecided": 0}


@pytest.mark.parametrize("grain, flt, statistic", [
    (CPU, {"op": "gt", "value": 25, "sample": "any"}, "max"),
    (POOL, {"op": "lt", "value": 5, "sample": "any"}, "min"),
    (CPU, {"op": "gt", "value": 25, "sample": "every"}, "min"),
    # the old word of older callers means the same
    (CPU, {"op": "gt", "value": 25, "any_sample": True}, "max"),
    (POOL, {"op": "gt", "value": 70, "any_sample": False}, "min"),
])
def test_single_samples_only_when_said_and_then_as_the_peak_or_the_low(kit_m, grain, flt, statistic):
    args = _args(kit_m, grain, flt)
    body = _body(kit_m, grain, statistic, {"operator": flt["op"], "value": flt["value"], "statistic": statistic})
    kit_m.aggregate(body, [], platform=grain["platform"], key=grain["key"], count=2,
                    judged=_judged(statistic, flt["op"], flt["value"], evaluated=2, passed=0, no_data=0))

    outcome = kit_m.read(f"Which {grain['kind']}s were ever past the line at any time over the last 24 hours?", args)

    assert outcome.ok, outcome.to_json()
    assert outcome.answer.summary["values"] == statistic and STATISTIC_ASSUMED not in outcome.answer.summary
    assert "any" not in kit_m.ng.requests[0][2]["metricFilter"]


def test_counterexample_the_average_said_but_the_peak_sent_is_refused_before_ng(kit_m):
    args = _args(kit_m, CPU, {"op": "gt", "value": 25}, values="max")
    outcome = kit_m.read("Give me a list of Nutanix VMs with average CPU% above 25% over the last 24 hours.", args)
    assert outcome.refusal_code == "malformed_request" and outcome.refusal.detail["why"] == "other_statistic"
    assert kit_m.ng.requests == []


def test_without_the_persons_sentence_a_statistic_sent_is_tested_and_none_sent_is_the_peak(kit_m):
    named = _args(kit_m, POOL, {"op": "gt", "value": 70}, values="avg")
    kit_m.aggregate(_body(kit_m, POOL, "avg", {"operator": "gt", "value": 70, "statistic": "avg"}), [],
                    platform=POOL["platform"], key=POOL["key"], count=1,
                    judged=_judged("avg", "gt", 70, evaluated=1, passed=0, no_data=0))
    outcome = kit_m.read(None, named)
    assert outcome.ok and STATISTIC_ASSUMED not in outcome.answer.summary

    unnamed = _args(kit_m, CPU, {"op": "gt", "value": 90})
    kit_m.aggregate(_body(kit_m, CPU, "max", {"operator": "gt", "value": 90, "statistic": "max"}), [],
                    platform=CPU["platform"], key=CPU["key"], count=1,
                    judged=_judged("max", "gt", 90, evaluated=1, passed=0, no_data=0))
    outcome = kit_m.read(None, unnamed)
    assert outcome.ok and outcome.answer.summary[STATISTIC_ASSUMED].startswith("peak")


def test_a_ranking_with_a_threshold_tests_what_it_ranks_by(kit_m):
    args = _args(kit_m, CPU, {"op": "gt", "value": 50}, ordering={"direction": "desc", "limit": 3})
    body = _body(kit_m, CPU, "avg", {"operator": "gt", "value": 50, "statistic": "avg"})
    body["ordering"] = {"direction": "desc", "limit": 8}
    kit_m.aggregate(body, [], platform=CPU["platform"], key=CPU["key"], count=2,
                    judged=_judged("avg", "gt", 50, evaluated=2, passed=0, no_data=0))
    outcome = kit_m.read("Which 3 Nutanix VMs had the highest CPU above 50 % over the last 24 hours?", args)
    assert outcome.ok, outcome.to_json()
    assert outcome.answer.summary["values"] == "avg" and STATISTIC_ASSUMED not in outcome.answer.summary


def test_an_ng_that_does_not_know_the_statistic_refuses_and_no_other_filter_is_tried(kit_m):
    args = _args(kit_m, CPU, {"op": "gt", "value": 25})
    body = _body(kit_m, CPU, "avg", {"operator": "gt", "value": 25, "statistic": "avg"})
    kit_m.aggregate(body, [], platform=CPU["platform"], key=CPU["key"], count=0,
                    error={"status": 400, "kind": "status", "body": '"metricFilter.statistic" is not allowed'})
    outcome = kit_m.read("Give me a list of Nutanix VMs with average CPU% above 25% over the last 24 hours.", args)
    assert not outcome.ok
    assert len(kit_m.ng.requests) == 1 and "any" not in kit_m.ng.requests[0][2]["metricFilter"]


def test_counterexample_two_periods_keep_the_old_sample_filter(kit_m):
    args = _args(kit_m, CPU, {"op": "gt", "value": 25}, period={"kind": "calendar", "calendar": "today"},
                 compare_period={"kind": "calendar", "calendar": "yesterday"}, values="avg")
    # what was sent is all this checks: NG's answer is not recorded
    with pytest.raises(MissingRecording):
        kit_m.read("Which Nutanix VMs had an average CPU above 25 % today compared with yesterday?", args)
    sent = kit_m.ng.requests[-1][2]["metricFilter"]
    assert sent["any"] is True and "statistic" not in sent


@pytest.mark.parametrize("grain, sentence, flt", [
    # the model sent a sample with an average named: the average is still what is tested
    (CPU, "Give me a list of Nutanix VMs with average CPU% above 25% over the last 24 hours.",
     {"op": "gt", "value": 25, "sample": "any"}),
    (POOL, "Which pools had an average capacity used below 5 % over the last 24 hours?",
     {"op": "lt", "value": 5, "sample": "every"}),
    # the old word of older callers, both ways
    (POOL, "Which pools had an average capacity used above 70 % over the last 24 hours?",
     {"op": "gt", "value": 70, "any_sample": True}),
    (CPU, "Give me a list of Nutanix VMs with average CPU% above 25% over the last 24 hours.",
     {"op": "gt", "value": 25, "any_sample": False}),
])
@pytest.mark.parametrize("sent", [None, "avg"])
def test_a_statistic_named_wins_over_a_sample_sent_with_it(kit_m, grain, sentence, flt, sent):
    more = {"values": sent} if sent else {}
    args = _args(kit_m, grain, flt, **more)
    body = _body(kit_m, grain, "avg", {"operator": flt["op"], "value": flt["value"], "statistic": "avg"})
    kit_m.aggregate(body, _rows(kit_m, grain, {"a": flt["value"] + 1}), platform=grain["platform"], key=grain["key"],
                    count=2, judged=_judged("avg", flt["op"], flt["value"], evaluated=2, passed=1, no_data=0))

    outcome = kit_m.read(sentence, args)

    assert outcome.ok, outcome.to_json()
    sent_filter = kit_m.ng.requests[0][2]["metricFilter"]
    assert sent_filter["statistic"] == "avg" and "any" not in sent_filter
    summary = outcome.answer.summary
    assert summary["values"] == "avg" and STATISTIC_ASSUMED not in summary
    assert summary["filter"].startswith("filter: average ") and "sample" not in summary["filter"]
    # the answer's words are taken from what was tested, never from the sample in the call
    stored = kit_m.store.read_result_data(kit_m.ctx, outcome.answer.refs_out.result_ref)
    assert stored["filter"] == {"statistic": "avg", "sample": None, "resolution_minutes": 5}


@pytest.mark.parametrize("grain, flt, sent", [
    (CPU, {"op": "gt", "value": 25, "sample": "any"}, "max"),
    (POOL, {"op": "gt", "value": 70, "any_sample": True}, "max"),
])
def test_counterexample_a_sampled_statistic_sent_against_the_named_average_is_refused_before_ng(kit_m, grain, flt,
                                                                                                 sent):
    args = _args(kit_m, grain, flt, values=sent)
    outcome = kit_m.read(f"Which {grain['kind']}s had an average {grain['label']} above {flt['value']} % over the "
                         "last 24 hours?", args)
    assert outcome.refusal_code == "malformed_request" and outcome.refusal.detail["why"] == "other_statistic"
    assert kit_m.ng.requests == []


@pytest.mark.parametrize("grain, flt, statistic", [
    (CPU, {"op": "gt", "value": 90, "sample": "any"}, "max"),
    (POOL, {"op": "lt", "value": 5, "any_sample": True}, "min"),
])
def test_a_named_statistic_that_agrees_with_the_sample_keeps_the_sample(kit_m, grain, flt, statistic):
    word = "peak" if statistic == "max" else "lowest"
    args = _args(kit_m, grain, flt)
    body = _body(kit_m, grain, statistic, {"operator": flt["op"], "value": flt["value"], "statistic": statistic})
    kit_m.aggregate(body, [], platform=grain["platform"], key=grain["key"], count=2,
                    judged=_judged(statistic, flt["op"], flt["value"], evaluated=2, passed=0, no_data=0))
    outcome = kit_m.read(f"Which {grain['kind']}s had a {word} {grain['label']} past the line over the last 24 "
                         "hours?", args)
    assert outcome.ok, outcome.to_json()
    assert outcome.answer.summary["values"] == statistic


def test_counterexample_a_ranking_direction_is_not_a_statistic_named_for_the_threshold(kit_m):
    args = _args(kit_m, CPU, {"op": "gt", "value": 90, "sample": "any"}, ordering={"direction": "asc", "limit": 3})
    body = _body(kit_m, CPU, "avg", {"operator": "gt", "value": 90, "statistic": "max"})
    body["ordering"] = {"direction": "asc", "limit": 8}
    kit_m.aggregate(body, [], platform=CPU["platform"], key=CPU["key"], count=2,
                    judged=_judged("max", "gt", 90, evaluated=2, passed=0, no_data=0))
    outcome = kit_m.read("Which 3 Nutanix VMs had the lowest CPU among those ever above 90 % over the last 24 hours?",
                         args)
    assert outcome.ok, outcome.to_json()
    assert kit_m.ng.requests[0][2]["metricFilter"]["statistic"] == "max"


@pytest.mark.parametrize("grain, flt, statistic, values, expected", [
    (CPU, {"op": "gt", "value": 25}, "avg", "avg", "filter: average CPU Usage % above 25 % over the window"),
    (POOL, {"op": "lt", "value": 5}, "min", "min",
     "filter: lowest Capacity Used % below 5 % (the lowest 5-minute point in the window)"),
    (CPU, {"op": "gt", "value": 90, "sample": "any"}, "max", "avg",
     "filter: peak CPU Usage % above 90 % (the highest 5-minute point in the window); the values shown are the "
     "average"),
    # two windows keep the single-sample filter: the average shown is not what was tested
    (POOL, {"op": "gt", "value": 70, "any_sample": False}, None, "avg",
     "filter: Capacity Used % above 70 % at every sample in the window; the values shown are the average"),
])
def test_the_filter_words_say_what_was_tested_and_what_is_shown(kit_m, grain, flt, statistic, values, expected):
    from pyxbotagent.tools.measure import _filter_words
    ref = kit_m.store.get_measure_ref(kit_m.ctx, kit_m.metric(grain["platform"], grain["kind"], grain["key"],
                                                              grain["label"]))
    assert _filter_words(flt, ref, values, statistic, 5) == expected


@pytest.mark.parametrize("grain, flt, statistic, sentence", [
    (CPU, {"op": "gt", "value": 50}, "max",
     "What is the total CPU of Nutanix VMs using more than 50 % over the last 24 hours?"),
    (POOL, {"op": "lt", "value": 5}, "min",
     "What is the total capacity used of pools below 5 % over the last 24 hours?"),
    (CPU, {"op": "gt", "value": 50, "sample": "any"}, "max",
     "What is the total CPU of Nutanix VMs that were ever above 50 % at any time over the last 24 hours?"),
])
def test_a_set_total_adds_up_averages_while_the_threshold_tests_its_own_statistic(kit_m, grain, flt, statistic,
                                                                                    sentence):
    args = _args(kit_m, grain, flt, set_aggregate="sum")
    body = {**_body(kit_m, grain, "avg", {"operator": flt["op"], "value": flt["value"], "statistic": statistic}),
            "set_aggregate": "sum"}
    kit_m.aggregate(body, [], platform=grain["platform"], key=grain["key"], count=2,
                    judged=_judged(statistic, flt["op"], flt["value"], evaluated=2, passed=0, no_data=0))

    outcome = kit_m.read(sentence, args)

    assert outcome.ok, outcome.to_json()
    summary = outcome.answer.summary
    word = "peak" if statistic == "max" else "lowest"
    assert summary["values"] == "avg"
    assert summary["filter"].startswith(f"filter: {word} ") and summary["filter"].endswith("shown are the average")
    assert "total" in summary[STATISTIC_ASSUMED] and "average" in summary[STATISTIC_ASSUMED]


def test_counterexample_a_statistic_named_for_a_set_total_is_the_one_added_up(kit_m):
    args = _args(kit_m, CPU, {"op": "gt", "value": 50}, set_aggregate="sum")
    body = {**_body(kit_m, CPU, "max", {"operator": "gt", "value": 50, "statistic": "max"}), "set_aggregate": "sum"}
    kit_m.aggregate(body, [], platform=CPU["platform"], key=CPU["key"], count=2,
                    judged=_judged("max", "gt", 50, evaluated=2, passed=0, no_data=0))
    outcome = kit_m.read("What is the sum of the peak CPU of Nutanix VMs above 50 % over the last 24 hours?", args)
    assert outcome.ok, outcome.to_json()
    assert outcome.answer.summary["values"] == "max" and STATISTIC_ASSUMED not in outcome.answer.summary
