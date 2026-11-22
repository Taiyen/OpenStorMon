"""Amounts are said on NG's own ladder (bytes binary, bits and rates decimal), by unit key, never by the printed
text; AMOUNTS and the ladders are shared word for word with the chat window's own formatter (checked below)."""

from __future__ import annotations

import json
import re
from pathlib import Path

import pytest

from pyxbotagent.compose.sentences import said_number, spoken
from pyxbotagent.core.units import BYTE_LADDER, human_amount

# (number, NG's unit key, what a person reads)
AMOUNTS = [
    (84083031528, "bytes", "78.3 GiB"),
    (125285646336, "bytes", "117 GiB"),
    (1536, "bytes", "1.5 KiB"),
    (512, "bytes", "512 B"),
    (1099511627776, "bytes", "1 TiB"),
    (2.5e6, "bytes_per_second", "2.5 MB/s"),
    (55537509, "bits_per_second", "55.5 Mb/s"),
    (141539762, "bits_per_second", "142 Mb/s"),
    (1250000000, "bits_per_second", "1.25 Gb/s"),
    (999, "bits_per_second", "999 b/s"),
    (4.2e9, "bit", "4.2 Gb"),
    (4, "gibibytes", "4 gibibytes"),
    (42.5, "percent", "42.5 %"),
]
PRINTED = {"bytes": "B", "bytes_per_second": "B/s", "bits_per_second": "b/s", "bit": "b", "gibibytes": "gibibytes",
           "percent": "%"}


@pytest.mark.parametrize(("number", "key", "said"), AMOUNTS)
def test_an_amount_is_said_on_ngs_ladder(number, key, said):
    assert spoken(number, PRINTED[key], unit_key=key) == said


def test_the_step_is_taken_on_1024_and_the_number_is_scaled_exactly():
    number, unit = human_amount(84083031528, "bytes")
    assert unit == "GiB" and number == pytest.approx(84083031528 / 1024 ** 3) and round(number, 1) == 78.3
    number, unit = human_amount(125285646336, "bytes")
    assert unit == "GiB" and round(number, 1) == 116.7
    assert human_amount(1536, "bytes") == (1.5, "KiB")
    assert human_amount(512, "bytes") == (512, "B")
    assert human_amount(1023, "bytes") == (1023, "B")
    assert human_amount(1024, "bytes") == (1, "KiB")
    assert human_amount(1099511627776, "bytes") == (1, "TiB")
    # a rate steps by 1000, as NG steps every unit but bytes
    assert human_amount(2.5e6, "bytes_per_second") == (2.5, "MB/s")
    assert human_amount(1536, "bytes_per_second") == (1.536, "kB/s")
    # the ladder ends at its last step: past PiB the number grows, the unit stays
    assert human_amount(1024 ** 6, "bytes") == (1024, "PiB")
    assert human_amount(0, "bytes") == (0, "B") and human_amount(-2048, "bytes") == (-2, "KiB")
    assert BYTE_LADDER["bytes"] == (1024, ("B", "KiB", "MiB", "GiB", "TiB", "PiB"))
    assert BYTE_LADDER["bytes_per_second"] == (1000, ("B/s", "kB/s", "MB/s", "GB/s", "TB/s", "PB/s"))


def test_bits_step_by_1000_like_every_unit_but_bytes():
    number, unit = human_amount(55537509, "bits_per_second")
    assert unit == "Mb/s" and number == pytest.approx(55.537509)
    assert human_amount(1000, "bits_per_second") == (1, "kb/s")
    assert human_amount(1024, "bits_per_second") == (1.024, "kb/s")
    assert human_amount(1e12, "bit") == (1, "Tb")
    assert BYTE_LADDER["bits_per_second"] == (1000, ("b/s", "kb/s", "Mb/s", "Gb/s", "Tb/s", "Pb/s"))
    assert BYTE_LADDER["bit"] == (1000, ("b", "kb", "Mb", "Gb", "Tb", "Pb"))
    # the raw count of bits never reaches a sentence
    assert spoken(55537509, "b/s", unit_key="bits_per_second") == "55.5 Mb/s"
    assert said_number(55537509, "b/s", unit_key="bits_per_second") == "55.5 Mb/s"


def test_every_ladder_is_a_unit_key_ng_knows_and_prints_its_first_step_as_ng_does():
    from pyxbotagent.core.units import NG_UNIT_SHORTCUTS

    for key, (_step, units) in BYTE_LADDER.items():
        assert NG_UNIT_SHORTCUTS[key] == units[0]


FORMAT_TS = Path(__file__).resolve().parents[4] / "ui-react" / "src" / "content" / "aiChat" / "agent" / "format.ts"
FORMAT_TEST_TS = FORMAT_TS.parents[1] / "test" / "format.test.ts"


def _ts_ladders(text: str) -> dict[str, tuple[int, tuple[str, ...]]]:
    block = text.split("export const AMOUNT_LADDERS", 1)[1].split("};", 1)[0]
    found = re.findall(r"^\s*(\w+): \{ step: (\d+), units: (\[[^\]]*\]) \},$", block, re.M)
    return {key: (int(step), tuple(json.loads(units))) for key, step, units in found}


def _ts_amounts(text: str) -> list[tuple[float, str, str]]:
    block = text.split("const AMOUNTS", 1)[1].split("];", 1)[0]
    found = re.findall(r'^\s*\[([-\d.e]+), "([^"]+)", "([^"]+)"\],$', block, re.M)
    return [(float(number), key, said) for number, key, said in found]


def test_the_chat_window_steps_amounts_on_the_same_ladders_and_reads_the_same_amounts():
    if not FORMAT_TS.exists() or not FORMAT_TEST_TS.exists():
        pytest.skip("ui-react is not beside this service")
    assert _ts_ladders(FORMAT_TS.read_text(encoding="utf-8")) == dict(BYTE_LADDER)
    assert _ts_amounts(FORMAT_TEST_TS.read_text(encoding="utf-8")) == [(float(n), k, s) for n, k, s in AMOUNTS]


def test_counterexample_other_keys_and_no_key_are_left_as_they_are():
    assert human_amount(4, "gibibytes") == (4, None)
    assert human_amount(42.5, "percent") == (42.5, None)
    assert human_amount(84083031528, None) == (84083031528, None)
    # no key: "B" is just text, never guessed into GiB
    assert spoken(84083031528, "B") == "84083031528 B"
    assert spoken(34.0, "%") == spoken(34.0, "%", unit_key="percent") == "34 %"


def test_ngs_own_print_is_kept_and_only_a_bare_number_is_stepped():
    assert said_number(84083031528, "B", unit_key="bytes") == "78.3 GiB"
    # NG's own printed value wins over any stepping
    assert said_number(84083031528, "B", said="78.31 GiB", unit_key="bytes") == "78.31 GiB"
    assert said_number(float("nan"), "B", unit_key="bytes") == "no value"


def test_a_configured_amount_without_ngs_print_is_stepped_by_its_key():
    from pyxbotagent.compose.tables import typed_text

    # no print of its own: stepped; NG's own print: kept as-is
    assert typed_text({"value": 17179869184, "unit": "bytes"}) == "16 GiB"
    assert typed_text({"value": 17179869184, "unit": "bytes", "text": "16.0 GiB"}) == "16.0 GiB"
    # a unit that is already printed text is never read as a key
    assert typed_text({"value": 16, "unit": "GiB"}) == "16 GiB"
