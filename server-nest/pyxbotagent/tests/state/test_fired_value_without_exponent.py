"""A number quoted in a sentence is written out in full, never in code's exponent form (1.5e+06)."""

from __future__ import annotations

import pytest

from pyxbotagent.core.units import plain_number
from pyxbotagent.tools.state import _fired_words, _rule_words


@pytest.mark.parametrize("number, said", [
    (1_500_000, "1500000"), (1_500_000.0, "1500000"), (0.0001, "0.0001"), (0.00001234, "0.00001234"),
    (123_456_789, "123456789"), (-2.25, "-2.25"), (-0.0, "0"), (1e21, "1000000000000000000000"),
])
def test_a_number_is_written_out_without_an_exponent(number, said):
    assert plain_number(number) == said
    assert "e+" not in plain_number(number) and "e-" not in plain_number(number)


def test_counterexample_a_number_that_reads_well_stays_as_it_was():
    assert plain_number(18683.566666) == "18683.6"
    assert plain_number(90) == "90"


def test_the_words_of_a_fired_rule_carry_no_exponent():
    said = _fired_words("IO rate", 1_500_000, 0.0001, "Storage IO")
    assert said == "IO rate: value 1500000, limit 0.0001 (alert group Storage IO)"
    assert "e+" not in said and "e-" not in said
    assert _rule_words("io_rate", 1_500_000, "above") == "io_rate above 1500000"
    assert _fired_words("CPU", 18683.566666, 90, None) == "CPU: value 18683.6, limit 90"
