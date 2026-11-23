"""An event claim says what XorMon's samples cover, never finds 'none' over no sample, and names whose each event is."""

from __future__ import annotations

from typing import Any

from pyxbotagent.compose.sentences import moment
from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef, ObjectRef, Origin

from .test_events_in_a_series import (HOUR, MINUTE, NOW, PASSED_80, SERIES, THREE_MONTHS, TODAY, _array, _bounds,
                                     _composed, _read, _record, _stamp)

NAMES = {"3par-1": "SIM - 3par", "3par-2": "SIM - 3par B", "3par-3": "SIM - 3par C"}
ABOVE_80 = {"kind": "count_above", "op": "gt", "value": 80}
LONGEST_80 = {"kind": "longest_above", "op": "gt", "value": 80}


def _arrays(store, ctx, items: list[str]) -> tuple[list[str], str]:
    refs = []
    for item in items:
        obj = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=item, class_="storage", platform="3par",
                        kind="device", name=NAMES[item], verified_by="search", verified_at=NOW, status="determined",
                        candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase=NAMES[item]))
        store.put_object_ref(ctx, obj)
        refs.append(obj.ref)
    used = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric",
                      grain=Grain(class_="storage", platform="3par", kind="device"), key="capacity_used_percent",
                      unit="percent", label="Capacity Used", shortcut="%", direction="higher_is_worse",
                      source="ng-metadata", origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    store.put_measure_ref(ctx, used)
    return refs, used.ref


def _record_many(fake_ng, ctx, period: dict[str, Any], minutes: int,
                 samples: dict[str, dict[int, float | None]]) -> None:
    start, end = _bounds(ctx, period)
    fake_ng.add("POST", SERIES, body={"uuids": list(samples), "metric": ["capacity_used_percent"], "start": start,
                                      "end": end, "overrideInterval": minutes, "format": "json"},
                response={"metadata": {"start": start, "end": end},
                          "items": [{"item_id": item, "label": NAMES[item], "metric": "capacity_used_percent",
                                     "unit": "percent", "timeseries": {_stamp(at): value for at, value in held.items()}}
                                    for item, held in samples.items()]})


def _start(ctx) -> int:
    return _bounds(ctx, TODAY)[0] * 1000


def _today(ctx, values: list[float | None]) -> dict[int, float | None]:
    return {_start(ctx) + index * 5 * MINUTE: value for index, value in enumerate(values)}


def _whole_today(ctx, values: dict[int, float]) -> list[float | None]:
    """Every 5-minute sample of today so far but the newest, at 50 %, with `values` put in by index."""
    count = (NOW - _start(ctx)) // (5 * MINUTE) - 1
    return [values.get(index, 50.0) for index in range(count)]


def _claim(store, ctx, clock, outcome, kind: str = "count") -> dict[str, Any]:
    assert outcome.ok, outcome.to_json()
    [claim] = _composed(store, ctx, clock, outcome.answer, kind)["claims"]
    return claim


def test_replay_none_found_over_two_weeks_of_a_three_month_window_says_what_the_samples_cover(
        store, ctx, clock, fake_ng):
    obj, used = _array(store, ctx)
    newest = NOW - NOW % HOUR - HOUR
    samples = {newest - back * HOUR: 50.0 + back % 12 for back in range(336)}
    _record(fake_ng, ctx, THREE_MONTHS, 60, samples)

    outcome = _read(store, ctx, clock, fake_ng, {"subject": {"object_ref": obj}, "measure_ref": used,
                                                 "period": THREE_MONTHS, "detect": PASSED_80},
                    "is SIM - 3par slower since it passed 80% full?")

    for kind in ("count", "absence"):
        claim = _claim(store, ctx, clock, outcome, kind)
        first = moment(min(samples), ctx.timezone)
        assert claim["text"].startswith("No stretch with Capacity Used at or above 80 % was found for SIM - 3par")
        assert (f"XorMon holds only 336 of the 2160 samples of the window for SIM - 3par, all from {first} on; events "
                "were looked for in those samples only, and the rest of the window is not known.") in claim["text"]
        assert any(check.startswith("R-COVERAGE: 336 of the 2160 samples") for check in
                   claim["verification"]["checks"])
    [value] = _composed(store, ctx, clock, outcome.answer, "value")["claims"]
    assert "336 of the 2160" in value["text"]  # both claims count the same samples


def test_a_few_missing_samples_are_said_by_their_times(store, ctx, clock, fake_ng):
    obj, used = _array(store, ctx)
    values: list[float | None] = list(_whole_today(ctx, {}))
    values[3] = values[4] = None
    _record(fake_ng, ctx, TODAY, 5, _today(ctx, values))

    outcome = _read(store, ctx, clock, fake_ng, {"subject": {"object_ref": obj}, "measure_ref": used,
                                                 "period": TODAY, "detect": PASSED_80}, "was it above 80 today?")

    text = _claim(store, ctx, clock, outcome)["text"]
    start = _start(ctx)
    third, fourth = moment(start + 15 * MINUTE, ctx.timezone), moment(start + 20 * MINUTE, ctx.timezone)
    assert f"SIM - 3par has no sample at {third} and {fourth.split()[-1]} (2 of the 120 samples of the window)" in text


def test_counterexample_a_window_sampled_whole_but_its_newest_sample_says_nothing_of_cover(
        store, ctx, clock, fake_ng):
    obj, used = _array(store, ctx)
    _record(fake_ng, ctx, TODAY, 5, _today(ctx, _whole_today(ctx, {})))

    outcome = _read(store, ctx, clock, fake_ng, {"subject": {"object_ref": obj}, "measure_ref": used,
                                                 "period": TODAY, "detect": PASSED_80}, "was it above 80 today?")

    claim = _claim(store, ctx, clock, outcome)
    assert claim["text"].startswith("No stretch with Capacity Used at or above 80 % was found for SIM - 3par today")
    assert claim["text"].endswith("in XorMon's samples 5 minutes apart.")
    assert not any(check.startswith("R-COVERAGE") for check in claim["verification"]["checks"])


def test_an_object_without_any_sample_is_never_said_as_none_found(store, ctx, clock, fake_ng):
    obj, used = _array(store, ctx)
    newest = NOW - NOW % HOUR - HOUR
    _record(fake_ng, ctx, THREE_MONTHS, 60, {newest - back * HOUR: None for back in range(5)})

    outcome = _read(store, ctx, clock, fake_ng, {"subject": {"object_ref": obj}, "measure_ref": used,
                                                 "period": THREE_MONTHS, "detect": PASSED_80}, "did it pass 80 %?")

    for kind in ("count", "absence"):
        claim = _claim(store, ctx, clock, outcome, kind)
        assert claim["kind"] == "unavailable" and claim["verification"]["passed"] is False
        assert "No stretch" not in claim["text"] and "was found" not in claim["text"]
        assert "XorMon returned no sample for SIM - 3par in it" in claim["text"]


def test_no_series_back_is_never_said_as_none_found_for_0_objects(store, ctx, clock, fake_ng):
    obj, used = _array(store, ctx)
    start, end = _bounds(ctx, THREE_MONTHS)
    fake_ng.add("POST", SERIES, body={"uuids": ["3par-1"], "metric": ["capacity_used_percent"], "start": start,
                                      "end": end, "overrideInterval": 60, "format": "json"},
                response={"metadata": {"start": start, "end": end}, "items": []})

    outcome = _read(store, ctx, clock, fake_ng, {"subject": {"object_ref": obj}, "measure_ref": used,
                                                 "period": THREE_MONTHS, "detect": PASSED_80}, "did it pass 80 %?")

    assert outcome.answer.summary["detect"]["without_samples"] == 1
    claim = _claim(store, ctx, clock, outcome)
    assert claim["kind"] == "unavailable" and claim["verification"]["passed"] is False
    assert "0 objects" not in claim["text"] and "No stretch" not in claim["text"]
    assert "XorMon returned no sample for SIM - 3par in it" in claim["text"]


def test_of_two_objects_the_one_without_samples_stays_out_of_the_none_found(store, ctx, clock, fake_ng):
    refs, used = _arrays(store, ctx, ["3par-1", "3par-2"])
    whole = _whole_today(ctx, {})
    _record_many(fake_ng, ctx, TODAY, 5, {"3par-1": _today(ctx, whole), "3par-2": _today(ctx, [None] * len(whole))})

    outcome = _read(store, ctx, clock, fake_ng, {"subject": {"object_refs": refs}, "measure_ref": used,
                                                 "period": TODAY, "detect": PASSED_80}, "did they pass 80 % today?")

    claim = _claim(store, ctx, clock, outcome)
    assert claim["text"].startswith("No stretch with Capacity Used at or above 80 % was found for SIM - 3par today")
    assert "SIM - 3par B has no sample in the window, so nothing was looked for there." in claim["text"]
    assert claim["subject"]["object_refs"] == [refs[0]]


def test_counterexample_a_series_without_a_sample_still_has_its_gap(store, ctx, clock, fake_ng):
    obj, used = _array(store, ctx)
    newest = NOW - NOW % HOUR - HOUR
    _record(fake_ng, ctx, THREE_MONTHS, 60, {newest - back * HOUR: None for back in range(5)})

    outcome = _read(store, ctx, clock, fake_ng, {"subject": {"object_ref": obj}, "measure_ref": used,
                                                 "period": THREE_MONTHS, "detect": {"kind": "gap"}},
                    "when did SIM - 3par stop sending data?")

    claim = _claim(store, ctx, clock, outcome)
    assert claim["kind"] == "count" and claim["count"] == 1
    assert "from the start of the window at" in claim["text"] and ", the end of the window" in claim["text"]


def test_the_longest_stretch_over_two_objects_is_the_longest_of_both_and_names_its_object(
        store, ctx, clock, fake_ng):
    refs, used = _arrays(store, ctx, ["3par-1", "3par-2"])
    short = _whole_today(ctx, {1: 85})
    long = _whole_today(ctx, {2: 85, 3: 86, 4: 87, 5: 88})
    _record_many(fake_ng, ctx, TODAY, 5, {"3par-1": _today(ctx, short), "3par-2": _today(ctx, long)})

    outcome = _read(store, ctx, clock, fake_ng, {"subject": {"object_refs": refs}, "measure_ref": used,
                                                 "period": TODAY, "detect": LONGEST_80},
                    "which array was above 80 % the longest today?")

    assert outcome.answer.summary["detect"]["longest_of_all"]["name"] == "SIM - 3par B"
    message = _composed(store, ctx, clock, outcome.answer)
    [claim] = message["claims"]
    start = moment(_start(ctx) + 10 * MINUTE, ctx.timezone)
    assert f"5 minutes apart: SIM - 3par B from {start} to " in claim["text"]
    assert "(20 minutes, peak 88 %); 2 such stretches in all." in claim["text"]
    assert "(5 minutes, peak 85 %)" not in claim["text"]
    rows = message["blocks"][0]["config"]["rows_inline"]
    assert rows[0][0]["text"] == "SIM - 3par B" and rows[1][0]["text"] == "SIM - 3par"


def test_longest_stretches_of_the_same_length_on_two_objects_are_both_said(store, ctx, clock, fake_ng):
    refs, used = _arrays(store, ctx, ["3par-1", "3par-2"])
    _record_many(fake_ng, ctx, TODAY, 5, {"3par-1": _today(ctx, _whole_today(ctx, {6: 90, 7: 91})),
                                          "3par-2": _today(ctx, _whole_today(ctx, {2: 85, 3: 86}))})

    outcome = _read(store, ctx, clock, fake_ng, {"subject": {"object_refs": refs}, "measure_ref": used,
                                                 "period": TODAY, "detect": LONGEST_80}, "which was above 80 longest?")

    text = _claim(store, ctx, clock, outcome)["text"]
    assert "5 minutes apart, 2 of the same length: SIM - 3par B from" in text
    assert "; SIM - 3par from" in text and "(10 minutes, peak 91 %)" in text and "(10 minutes, peak 86 %)" in text


def test_every_event_over_several_objects_names_its_object_and_one_without_any_is_said(
        store, ctx, clock, fake_ng):
    refs, used = _arrays(store, ctx, ["3par-1", "3par-2", "3par-3"])
    _record_many(fake_ng, ctx, TODAY, 5, {"3par-1": _today(ctx, _whole_today(ctx, {1: 85})),
                                          "3par-2": _today(ctx, _whole_today(ctx, {2: 85, 3: 86, 4: 87, 5: 88})),
                                          "3par-3": _today(ctx, _whole_today(ctx, {}))})

    outcome = _read(store, ctx, clock, fake_ng, {"subject": {"object_refs": refs}, "measure_ref": used,
                                                 "period": TODAY, "detect": ABOVE_80}, "when were they above 80?")

    text = _claim(store, ctx, clock, outcome)["text"]
    start = _start(ctx)
    assert text.startswith("2 stretches with Capacity Used above 80 % found for SIM - 3par, SIM - 3par B and "
                           "SIM - 3par C today")
    assert f"SIM - 3par in the one sample at {moment(start + 5 * MINUTE, ctx.timezone)} (5 minutes, peak 85 %)" in text
    assert f"SIM - 3par B from {moment(start + 10 * MINUTE, ctx.timezone)} to " in text
    assert "In all: SIM - 3par 5 minutes, SIM - 3par B 20 minutes." in text
    assert "None for SIM - 3par C." in text


def test_counterexample_events_of_one_object_are_said_without_its_name_again(store, ctx, clock, fake_ng):
    obj, used = _array(store, ctx)
    _record(fake_ng, ctx, TODAY, 5, _today(ctx, _whole_today(ctx, {2: 85, 3: 86})))

    outcome = _read(store, ctx, clock, fake_ng, {"subject": {"object_ref": obj}, "measure_ref": used,
                                                 "period": TODAY, "detect": ABOVE_80}, "when was it above 80?")

    text = _claim(store, ctx, clock, outcome)["text"]
    assert f"5 minutes apart: from {moment(_start(ctx) + 10 * MINUTE, ctx.timezone)} to " in text
    assert "None for" not in text and "In all 10 minutes." in text


def test_a_jump_in_percent_says_the_changes_from_zero_it_could_not_count(store, ctx, clock, fake_ng):
    obj, used = _array(store, ctx)
    _record(fake_ng, ctx, TODAY, 5, _today(ctx, [0.0, 40.0, 41.0, 10.0]))

    outcome = _read(store, ctx, clock, fake_ng, {"subject": {"object_ref": obj}, "measure_ref": used,
                                                 "period": TODAY, "detect": {"kind": "jump", "value": 50,
                                                                             "jump": "percent"}}, "when did it drop?")

    text = _claim(store, ctx, clock, outcome)["text"]
    assert text.startswith("1 change of Capacity Used by 50 % of its value or more from one sample to the next found")
    assert "1 change starts from a sample at 0, which gives no percent; it is not counted." in text


def test_an_absolute_jump_of_a_percentage_is_said_in_percentage_points(store, ctx, clock, fake_ng):
    obj, used = _array(store, ctx)
    _record(fake_ng, ctx, TODAY, 5, _today(ctx, [50.0, 70.0, 71.0]))

    outcome = _read(store, ctx, clock, fake_ng, {"subject": {"object_ref": obj}, "measure_ref": used,
                                                 "period": TODAY, "detect": {"kind": "jump", "value": 15}},
                    "when did it jump?")

    text = _claim(store, ctx, clock, outcome)["text"]
    assert text.startswith("1 change of Capacity Used by 15 percentage points or more from one sample to the next")
    assert "(+20 percentage points)" in text


def test_the_model_is_shown_at_most_fifty_events_in_all(store, ctx, clock, fake_ng):
    items = ["3par-1", "3par-2", "3par-3"]
    refs, used = _arrays(store, ctx, items)
    spiky = {index: 90.0 for index in range(1, 80, 2)}
    _record_many(fake_ng, ctx, TODAY, 5, {item: _today(ctx, _whole_today(ctx, spiky)) for item in items})

    outcome = _read(store, ctx, clock, fake_ng, {"subject": {"object_refs": refs}, "measure_ref": used,
                                                 "period": TODAY, "detect": ABOVE_80}, "when were they above 80?")

    assert outcome.ok, outcome.to_json()
    listed = [len(one["events"]["listed"]) for one in outcome.answer.extras["series"]]
    assert sum(listed) <= 50 and listed[0] == 10
    assert outcome.answer.summary["detect"]["found"] == 120
    assert outcome.answer.summary["detect"]["listed"].startswith(f"{sum(listed)} of the 120 events")
