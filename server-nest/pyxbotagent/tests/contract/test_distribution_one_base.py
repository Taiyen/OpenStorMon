from __future__ import annotations

from pyxbotagent.compose.sentences import distribution_sentence

DASH = "–"


def _said(bins, *, items: int, missing: int) -> str:
    return distribution_sentence(measure="Memory used", items=items, singular="VM", plural="VMs", window=None,
                                 bins=bins, unit="GiB", missing=missing)


def _shares(text: str) -> list[int]:
    """The whole percents said in brackets, in order."""
    out = []
    for piece in text.split("(")[1:]:
        number = piece.split(" %", 1)[0].lstrip("<>")
        if number.isdigit():
            out.append(int(number))
    return out


def test_with_objects_without_a_value_the_shares_are_of_the_named_base():
    said = _said([(0, 8, 140), (8, 15, 6)], items=150, missing=4)
    assert said == (f"Memory used of 150 VMs: of the 146 with a value, 140 VMs (96 %) are at 0{DASH}8 GiB and "
                    f"6 VMs (4 %) at 8{DASH}15 GiB; 4 VMs have no value.")
    assert _shares(said) == [round(140 * 100 / 146), round(6 * 100 / 146)]
    assert sum(_shares(said)) == 100


def test_counterexample_without_missing_values_the_sentence_is_the_contracts_own():
    said = _said([(0, 8, 140), (8, 15, 6), (15, 20, 0)], items=146, missing=0)
    assert said == f"Memory used of 146 VMs: 140 VMs (96 %) are at 0{DASH}8 GiB and 6 VMs (4 %) at 8{DASH}15 GiB."
    assert "with a value" not in said


def test_counterexample_nothing_binned_names_no_base():
    said = _said([(0, 8, 0)], items=5, missing=5)
    assert "with a value," not in said and said == "Memory used of 5 VMs: 5 VMs have no value."
