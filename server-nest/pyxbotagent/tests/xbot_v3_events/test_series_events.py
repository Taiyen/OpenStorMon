"""Events of one series at NG's resolution: a missing sample cuts every stretch and jump; synthetic points only."""

from __future__ import annotations

import pytest

from pyxbotagent.tools.series_events import Spec, SpecError, detect, spec_of

MINUTE = 60_000
HOUR = 60 * MINUTE
START = 1_790_000_000_000 - 1_790_000_000_000 % HOUR


def found(values, spec: Spec, *, step: int = HOUR, start: int = START, end: int | None = None, precision=None):
    points = [[start + index * step, value] for index, value in enumerate(values)]
    return detect(points, spec, step_ms=step, start_ms=start, end_ms=end or start + len(values) * step,
                  precision=precision)


def spans(result) -> list[tuple[int, int]]:
    return [((one["start"] - START) // HOUR, (one["end"] - START) // HOUR) for one in result["events"]]


def test_stretches_above_a_threshold_are_cut_at_a_missing_sample_and_never_bridged():
    result = found([50, 85, 90, None, 88, 70, 95], Spec(kind="threshold_cross", op="gt", value=80))
    assert spans(result) == [(1, 2), (4, 4), (6, 6)]
    first, across, last = result["events"]
    assert (first["before"], first["after"], first["peak"], first["minutes"]) == (50, None, 90, 120)
    # the sample before 88 is across the gap, so nothing is said before it
    assert (across["before"], across["after"], across["from_start"]) == (None, 70, False)
    assert last["to_end"] is True and last["after"] is None


def test_a_threshold_met_exactly_counts_for_ge_and_not_for_gt():
    assert spans(found([79, 80, 79], Spec(kind="threshold_cross", op="ge", value=80))) == [(1, 1)]
    assert spans(found([79, 80, 79], Spec(kind="threshold_cross", op="gt", value=80))) == []


def test_a_stretch_already_past_at_the_first_sample_is_marked_so():
    [event] = found([91, 92, 50], Spec(kind="threshold_cross", op="ge", value=90))["events"]
    assert event["from_start"] is True and event["before"] is None and event["after"] == 50


def test_below_a_threshold_keeps_the_lowest_sample():
    [event] = found([30, 9, 4, 8, 30], Spec(kind="threshold_cross", op="lt", value=10))["events"]
    assert (event["peak"], event["peak_at"]) == (4, START + 2 * HOUR)


def test_count_above_counts_every_stretch_and_its_time_and_a_minimum_drops_short_ones():
    result = found([95, 50, 95, 96, 97, 50, 95], Spec(kind="count_above", op="gt", value=90))
    assert result["stretches"] == 3 and result["minutes_past"] == 300
    longer = found([95, 50, 95, 96, 97, 50, 95], Spec(kind="count_above", op="gt", value=90, min_minutes=120))
    assert spans(longer) == [(2, 4)] and longer["minutes_past"] == 180


def test_longest_above_keeps_the_longest_stretch_and_says_how_many_there_were():
    result = found([95, 50, 95, 96, 50, 97, 98], Spec(kind="longest_above", op="ge", value=95))
    assert result["stretches"] == 3 and spans(result) == [(2, 3)]


def test_jumps_are_between_neighbouring_samples_only_and_a_gap_is_no_jump():
    result = found([10, 10, 30, None, 90, 85], Spec(kind="jump", value=15))
    [event] = result["events"]
    assert (event["before"], event["after"], event["change"], event["direction"]) == (10, 30, 20, "up")
    drop = found([100, 40, 45], Spec(kind="jump", value=50, jump="percent"))["events"]
    assert [(one["direction"], round(one["percent"])) for one in drop] == [("down", -60)]


def test_a_jump_in_percent_from_zero_is_not_known_and_is_counted():
    result = found([0, 5, 6], Spec(kind="jump", value=10, jump="percent"))
    assert [(one["before"], one["after"]) for one in result["events"]] == [(5, 6)]
    assert result["from_zero"] == 1


def test_zero_stretches_follow_the_samples_at_five_minutes():
    result = found([3, 0, 0, 0, 2, 0], Spec(kind="zero"), step=5 * MINUTE)
    assert [one["minutes"] for one in result["events"]] == [15, 5]
    assert found([3, 0, 0, 0, 2, 0], Spec(kind="zero", min_minutes=10), step=5 * MINUTE)["stretches"] == 1


def test_flat_stretches_need_three_samples_unless_a_minimum_is_asked():
    values = [5, 7, 7, 9, 9, 9, 9, 4]
    [event] = found(values, Spec(kind="flatline"))["events"]
    assert (event["value"], event["minutes"]) == (9, 240)
    assert len(found(values, Spec(kind="flatline", min_minutes=120))["events"]) == 2
    # values equal at NG's precision are one stretch
    assert found([1.001, 1.004, 0.998], Spec(kind="flatline"), precision=2)["stretches"] == 1


def test_gaps_before_between_and_after_the_samples_are_said_by_the_missing_time():
    points = [[START + 2 * HOUR, 1.0], [START + 3 * HOUR, None], [START + 4 * HOUR, 2.0], [START + 5 * HOUR, 3.0]]
    result = detect(points, Spec(kind="gap"), step_ms=HOUR, start_ms=START, end_ms=START + 10 * HOUR)
    assert [(one["minutes"], one["from_start"], one["to_end"]) for one in result["events"]] == [
        (120, True, False), (60, False, False), (240, False, True)]
    middle = result["events"][1]
    assert (middle["start"], middle["end"], middle["before"], middle["after"]) == (START + 3 * HOUR, START + 4 * HOUR,
                                                                                   1.0, 2.0)


def test_a_series_without_any_sample_is_one_gap_over_the_whole_window_and_nothing_else():
    assert found([None, None], Spec(kind="gap"))["events"][0]["minutes"] == 120
    assert found([None, None], Spec(kind="threshold_cross", op="gt", value=1))["events"] == []


def test_samples_a_little_irregular_are_still_neighbours():
    points = [[START, 95.0], [START + 70 * MINUTE, 96.0], [START + 125 * MINUTE, 97.0]]
    result = detect(points, Spec(kind="threshold_cross", op="gt", value=90), step_ms=HOUR, start_ms=START,
                    end_ms=START + 3 * HOUR)
    assert len(result["events"]) == 1


@pytest.mark.parametrize("raw, said", [
    ({"kind": "threshold_cross", "value": 80}, "needs op"),
    ({"kind": "count_above", "op": "gt"}, "needs op"),
    ({"kind": "jump"}, "needs value"),
    ({"kind": "jump", "value": 5, "jump": "relative"}, "absolute or percent"),
    ({"kind": "gap", "min_duration_minutes": 0}, "at least 1"),
    ({"kind": "spike"}, "detect.kind is one of"),
])
def test_a_detect_it_cannot_run_is_said_before_anything_is_looked_at(raw, said):
    with pytest.raises(SpecError, match=said):
        spec_of(raw)


def test_counterexample_a_full_spec_is_taken_as_sent():
    spec = spec_of({"kind": "threshold_cross", "op": "ge", "value": 80, "min_duration_minutes": 30})
    assert (spec.kind, spec.op, spec.value, spec.min_minutes) == ("threshold_cross", "ge", 80.0, 30)
