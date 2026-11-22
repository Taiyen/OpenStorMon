"""F18 (factory coverage round, 9 Oct): a device NG forecasts "365+" days to 90 % and to 100 % was answered "more
than 365 days to 90 %", and the answer check still said no forecast was given, as the days are no number. A level
beyond NG's horizon, its threshold kept, is a forecast given; a part with no level, value or capacity is not."""

from __future__ import annotations

from types import SimpleNamespace

from pyxbotagent.compose.asked import _forecast_given

NINETY = {"number": 90, "unit": "%", "text": "90 %"}


def _part(**claim):
    return SimpleNamespace(claim={"days_to_threshold": None, "threshold": None, "predicted": None,
                                  "capacity_now": None, **claim})


def test_a_level_beyond_the_horizon_is_a_forecast_given():
    assert _forecast_given(_part(threshold=NINETY))


def test_days_a_predicted_value_or_the_capacity_now_are_given_as_before():
    assert _forecast_given(_part(days_to_threshold=12, threshold=NINETY))
    assert _forecast_given(_part(predicted={"number": 5, "unit": "TB", "text": "5 TB"}))
    assert _forecast_given(_part(capacity_now={"used": "80 %"}))


def test_a_forecast_part_with_nothing_said_is_not_given():
    assert not _forecast_given(_part())
