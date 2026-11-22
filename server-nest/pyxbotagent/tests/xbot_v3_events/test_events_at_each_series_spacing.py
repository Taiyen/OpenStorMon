"""Objects sampled at different spacing in one read: each object's events and cover are found at its own spacing."""

from __future__ import annotations

from typing import Any

from pyxbotagent.compose.sentences import moment
from pyxbotagent.testing.shown import shown

from .test_events_in_a_series import MINUTE, NOW, TODAY, _array, _composed, _read, _record
from .test_events_say_what_was_sampled import ABOVE_80, LONGEST_80, _arrays, _record_many, _start

BOTH = "in NG's samples, for SIM - 3par 5 minutes apart and for SIM - 3par B 10 minutes apart"


def _today_every(ctx, minutes: int, high: dict[int, float], missing: frozenset[int] = frozenset()
                 ) -> dict[int, float | None]:
    """Every sample `minutes` apart of today so far but the newest, at 50 %, `high` put in and `missing` left null."""
    count = (NOW - _start(ctx)) // (minutes * MINUTE) - 1
    return {_start(ctx) + index * minutes * MINUTE: None if index in missing else high.get(index, 50.0)
            for index in range(count)}


def _fine(ctx) -> dict[int, float | None]:
    """5 minutes apart: above 80 % at 00:50, 00:55 and 01:05, 01:10, the sample at 01:00 missing."""
    return _today_every(ctx, 5, {10: 90.0, 11: 90.0, 13: 90.0, 14: 90.0}, frozenset({12}))


def _coarse(ctx) -> dict[int, float | None]:
    """10 minutes apart: above 80 % at 01:40 and 01:50."""
    return _today_every(ctx, 10, {10: 85.0, 11: 85.0})


def _two_spacings(store, ctx, clock, fake_ng, detect: dict[str, Any], fine=None, coarse=None):
    refs, used = _arrays(store, ctx, ["3par-1", "3par-2"])
    _record_many(fake_ng, ctx, TODAY, 5, {"3par-1": fine or _fine(ctx), "3par-2": coarse or _coarse(ctx)})
    outcome = _read(store, ctx, clock, fake_ng, {"subject": {"object_refs": refs}, "measure_ref": used,
                                                 "period": TODAY, "detect": detect},
                    "which array was above 80 % the longest today?")
    assert outcome.ok, outcome.to_json()
    return outcome


def _at(ctx, minutes: int) -> str:
    return moment(_start(ctx) + minutes * MINUTE, ctx.timezone)


def test_replay_a_missing_sample_of_the_finer_object_still_cuts_its_stretch(store, ctx, clock, fake_ng):
    outcome = _two_spacings(store, ctx, clock, fake_ng, ABOVE_80)

    data = store.read_result_data(ctx, outcome.answer.refs_out.result_ref)
    start = _start(ctx)
    found = {item: [((row["start"] - start) // MINUTE, (row["end"] - start) // MINUTE, row["minutes"])
                    for row in data["events"]["rows"] if row["item_id"] == item] for item in ("3par-1", "3par-2")}
    assert found == {"3par-1": [(50, 55, 10), (65, 70, 10)], "3par-2": [(100, 110, 20)]}
    assert [one["resolution_minutes"] for one in data["events"]["objects"]] == [5, 10]


def test_replay_the_longest_of_two_objects_sampled_at_different_spacing_is_the_truly_longest(
        store, ctx, clock, fake_ng):
    outcome = _two_spacings(store, ctx, clock, fake_ng, LONGEST_80)

    assert outcome.answer.summary["detect"]["longest_of_all"]["name"] == "SIM - 3par B"
    message = _composed(store, ctx, clock, outcome.answer)
    [claim] = message["claims"]
    assert claim["verification"]["passed"] is True
    assert shown(f'{BOTH}: SIM - 3par B from {_at(ctx, 100)} to {_at(ctx, 110)} (20 minutes, peak 85 %); 3 such stretches in all.') in claim['text']
    assert "30 minutes" not in claim["text"]
    # the missing sample of the finer object is said; the coarser object's samples are all there at its spacing
    assert (f"SIM - 3par has no sample at {_at(ctx, 60)} (1 of the 120 samples of the window); no event is looked for "
            "across a missing sample.") in claim["text"]
    assert "SIM - 3par B has no sample" not in claim["text"] and "of the 60 samples" not in claim["text"]


def test_time_past_a_threshold_is_counted_per_object_at_its_own_spacing(store, ctx, clock, fake_ng):
    outcome = _two_spacings(store, ctx, clock, fake_ng, ABOVE_80)

    message = _composed(store, ctx, clock, outcome.answer)
    [claim] = message["claims"]
    assert claim["count"] == 3
    assert claim["text"].startswith("3 stretches with Capacity Used above 80 % found for SIM - 3par and SIM - 3par B")
    assert shown(f'{BOTH}: SIM - 3par from {_at(ctx, 50)} to {_at(ctx, 55)} (10 minutes, peak 90 %)') in claim['text']
    assert "In all: SIM - 3par 20 minutes, SIM - 3par B 20 minutes." in claim["text"]
    table = message["blocks"][0]
    assert [one["label"] for one in table["config"]["columns"]][:2] == ["Object", "Samples apart"]
    assert [row[1] for row in table["config"]["rows_inline"]] == ["5 minutes", "5 minutes", "10 minutes"]
    notes = [badge["text"] for badge in table["badges"] if badge["kind"] == "note"]
    assert any(note.startswith(f"Times are those of XorMon's samples, for SIM - 3par 5 minutes apart and for SIM - 3par B "
                               "10 minutes apart, each object's events found at its own spacing") for note in notes)


def test_a_gap_of_the_finer_object_shorter_than_the_coarser_spacing_is_found(store, ctx, clock, fake_ng):
    outcome = _two_spacings(store, ctx, clock, fake_ng, {"kind": "gap"})

    [claim] = _composed(store, ctx, clock, outcome.answer)["claims"]
    assert claim["count"] == 1
    assert shown(f'{BOTH}: SIM - 3par from {_at(ctx, 60)} to the next sample at {_at(ctx, 65)} (5 minutes). None for SIM - 3par B.') in claim['text']


def test_the_model_is_told_each_series_spacing_when_they_differ(store, ctx, clock, fake_ng):
    outcome = _two_spacings(store, ctx, clock, fake_ng, ABOVE_80)

    summary = outcome.answer.summary["detect"]
    assert "resolution_minutes" not in summary
    assert summary["said"].startswith("NG's samples, for SIM - 3par 5 minutes apart and for SIM - 3par B 10 minutes "
                                      "apart, each object's events found at its own spacing")
    assert [one["events"]["resolution_minutes"] for one in outcome.answer.extras["series"]] == [5, 10]


def test_counterexample_objects_at_one_spacing_say_it_once_without_a_spacing_column(store, ctx, clock, fake_ng):
    outcome = _two_spacings(store, ctx, clock, fake_ng, ABOVE_80,
                            coarse=_today_every(ctx, 5, {20: 85.0, 21: 85.0}))

    assert outcome.answer.summary["detect"]["resolution_minutes"] == 5
    assert all("resolution_minutes" not in one["events"] for one in outcome.answer.extras["series"])
    message = _composed(store, ctx, clock, outcome.answer)
    [claim] = message["claims"]
    assert "in XorMon's samples 5 minutes apart: SIM - 3par from" in claim["text"]
    assert "in NG's samples, for" not in claim["text"]
    assert "Samples apart" not in [one["label"] for one in message["blocks"][0]["config"]["columns"]]


def test_counterexample_an_object_without_samples_gives_no_spacing_of_its_own(store, ctx, clock, fake_ng):
    outcome = _two_spacings(store, ctx, clock, fake_ng, ABOVE_80,
                            coarse={at: None for at in _today_every(ctx, 10, {})})

    assert outcome.answer.summary["detect"]["resolution_minutes"] == 5
    [claim] = _composed(store, ctx, clock, outcome.answer)["claims"]
    assert "in XorMon's samples 5 minutes apart: from" in claim["text"]
    assert "SIM - 3par B has no sample in the window, so nothing was looked for there." in claim["text"]


def test_samples_finer_than_the_read_asked_for_are_cut_at_their_own_spacing(store, ctx, clock, fake_ng):
    obj, used = _array(store, ctx)
    high = {index: 90.0 for index in (10, 11, 12, 16, 17, 18)}
    _record(fake_ng, ctx, TODAY, 5, _today_every(ctx, 1, high, frozenset({13, 14, 15})))

    outcome = _read(store, ctx, clock, fake_ng, {"subject": {"object_ref": obj}, "measure_ref": used,
                                                 "period": TODAY, "detect": ABOVE_80}, "when was it above 80 today?")

    assert outcome.ok, outcome.to_json()
    assert outcome.answer.summary["detect"]["resolution_minutes"] == 1
    [claim] = _composed(store, ctx, clock, outcome.answer)["claims"]
    assert claim["count"] == 2
    assert (f"in XorMon's samples 1 minute apart: from {_at(ctx, 10)} to {_at(ctx, 12)} (3 minutes, peak 90 %); from "
            f"{_at(ctx, 16)} to {_at(ctx, 18)} (3 minutes, peak 90 %).") in claim["text"]
    assert "(3 of the 600 samples of the window)" in claim["text"]
