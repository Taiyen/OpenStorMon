"""After a top 5, the ranking's measure read again is said as assumed even when the answer rests on a pick of that
read, and a lookup whose word found nothing does not make it this question's measure."""

from __future__ import annotations

from typing import Any

from pyxbotagent.adapters.scripted import tool_calls

from .conftest import DATABASES, LATEST, SIZE, compose
from .test_another_place_of_a_ranking_is_of_all_it_ranked import _smallest_database, _top5_databases

SAID = "Assumed from your previous question: the same measure (Size). Name the measure if you meant another."


def _said(message: dict[str, Any]) -> list[str]:
    return [badge["text"] for block in message["blocks"] for badge in block.get("badges") or []]


def test_the_smallest_picked_from_a_carried_read_says_the_measure_was_assumed(turn, estate):
    # review M3: the pick of the carried read lost the line
    _top5_databases(turn, estate)
    second, _working = _smallest_database(turn, estate, "and the smallest one?")
    assert second["claims"][0]["verification"]["passed"]
    assert _said(second).count(SAID) == 1
    assert any(check.startswith("R-CARRIED: m_1") for check in second["claims"][0]["verification"]["checks"])


def test_totals_looked_up_with_no_match_do_not_offer_the_old_size(turn, estate):
    # review M2: capabilities found nothing for 'totals' and listed Size: the read passed without a word
    _top5_databases(turn, estate)
    estate.of_set(estate.databases, SIZE)
    second, _model = turn("show all totals of these databases", [
        tool_calls(("capabilities", {"scope": DATABASES, "query": "totals"})),
        tool_calls(("read_metrics", {"subject": {"selection_ref": "s_1"}, "measure_ref": "m_1", "period": LATEST})),
        compose({"kind": "count", "result_refs": ["r_5"]})])
    assert [step["refusal_code"] for step in second["trace"] if step.get("refusal_code")] == []
    assert second["claims"][0]["verification"]["passed"] and _said(second).count(SAID) == 1
