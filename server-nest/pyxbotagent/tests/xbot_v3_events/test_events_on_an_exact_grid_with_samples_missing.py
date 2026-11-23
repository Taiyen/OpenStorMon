"""A 10-minute device missing samples keeps its own 10 minutes: a missing sample cuts, and none is bridged unsaid."""

from __future__ import annotations

import pytest

from .test_events_in_a_series import MINUTE, NOW, TODAY, _array, _composed, _read, _record
from .test_events_say_what_was_sampled import _start

COUNT_80 = {"kind": "count_above", "op": "gt", "value": 80}
# offsets in minutes of samples on a 10-minute device's own grid, some of its samples missing
MISSING = {"gaps 20 40 30 20": [0, 20, 60, 90, 110], "gaps 30 20 30 20 30": [0, 30, 50, 80, 100, 130],
           "gaps 20 30 30 20 40 20": [0, 20, 50, 80, 100, 140, 160]}


def _today(store, ctx, clock, fake_ng, offsets):
    obj, used = _array(store, ctx)
    count = (NOW - _start(ctx)) // (5 * MINUTE)
    grid = {_start(ctx) + index * 5 * MINUTE: None for index in range(count)}
    grid.update({_start(ctx) + offset * MINUTE: 90.0 for offset in offsets})
    _record(fake_ng, ctx, TODAY, 5, grid)
    outcome = _read(store, ctx, clock, fake_ng, {"subject": {"object_ref": obj}, "measure_ref": used,
                                                 "period": TODAY, "detect": COUNT_80}, "how long above 80 today?")
    assert outcome.ok, outcome.to_json()
    data = store.read_result_data(ctx, outcome.answer.refs_out.result_ref)
    [claim] = _composed(store, ctx, clock, outcome.answer)["claims"]
    print("\n" + claim["text"])
    return data, claim


@pytest.mark.parametrize("name", sorted(MISSING))
def test_a_ten_minute_device_missing_samples_is_not_read_coarser_than_its_own_grid(store, ctx, clock, fake_ng, name):
    data, claim = _today(store, ctx, clock, fake_ng, MISSING[name])
    [one] = data["events"]["objects"]
    assert one["resolution_minutes"] == 10, (name, one, claim["text"])
    assert len(data["events"]["rows"]) == len(MISSING[name]), (name, claim["text"])
