"""Third review of the date readings: a state at a time ('running in 2025') keeps the year; a possessive time
('last day's IOPS', 'last night's IOPS') is still a time; a relative clause or a name stays no period."""

from __future__ import annotations

import pytest

from pyxbotagent.core.period import periods_said


@pytest.mark.parametrize("sentence", ["Which VMs were running in 2025?", "Which VMs were active in 2025?",
                                      "Which ports were online in 2025?"])
def test_a_state_in_a_year_reads_the_year(sentence):
    said = periods_said(sentence)
    assert said.names_window and said.days, sentence


@pytest.mark.parametrize("sentence", ["Show last day's IOPS", "last day IOPS of the pools"])
def test_last_days_with_a_noun_after_is_still_xormons_last_day(sentence):
    assert periods_said(sentence).calendar == ("yesterday",), sentence


def test_last_nights_with_a_noun_after_is_still_a_time():
    assert periods_said("Show last night's IOPS").loose == ("last night",)


@pytest.mark.parametrize("sentence", ["When was the last day we had an alert?", "the night shift report",
                                      "Send the morning report", "What is the used capacity of pool-a, bought in 2025?"])
def test_a_relative_clause_a_name_or_a_description_names_no_period(sentence):
    said = periods_said(sentence)
    assert not said.names_window and not said.loose, sentence
