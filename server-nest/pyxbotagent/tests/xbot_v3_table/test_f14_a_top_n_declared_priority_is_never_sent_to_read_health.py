"""F14: a top N drafted with asked form 'priority' ("top 5 databases by rollback share") is never sent to read health
and alerts_active, and the person reads no "what needs attention first" note. Recheck 11 Oct: no word of the sentence
decides it; a ranking the model drafted shows no note, a priority without a ranking is told to read health."""

from __future__ import annotations

import pytest

from pyxbotagent.compose import compose_answer
from pyxbotagent.compose.asked import coverage_gaps, gap_badges

from .conftest import LAST_WEEK
from .test_a_share_of_two_columns_is_ranked_by_code import SHARE, _env, _estate, _night_reads


def _ranked(fake_ng, run) -> str:
    estate = _estate(fake_ng)
    estate.ranked("xactrollback", direction="desc", limit=20)
    estate.measured("xactcommit")
    estate.table()
    held = _night_reads(run)
    answer = run("read_table", {"selection_ref": held["selection"], "columns": [[held["rollback"]], [held["commit"]]],
                                "period": LAST_WEEK, "values": "avg", "derived": SHARE,
                                "order_by": {"column": "derived_2", "direction": "desc", "limit": 5}})
    return answer.refs_out.result_ref


def _gaps(fake_ng, run, ctx, store, clock, sentence: str, quantity: str):
    result = _ranked(fake_ng, run)
    env = _env(ctx, store, fake_ng, clock, result, asked=[{"form": "priority", "about": [], "quantity": quantity}])
    env.sentence = sentence
    composed = compose_answer([{"kind": "ranking", "result_refs": [result], "top_n": 5}], env)
    assert not composed.failed
    return coverage_gaps(composed, env), composed


@pytest.mark.parametrize("sentence, quantity", [
    ("top 5 databases by rollback share", "top 5 databases by rollback share"),
    ("which databases need attention first?", "databases needing attention"),
    ("nejvíc rollbacků mají které databáze?", "rollback share"),
])
def test_a_ranking_drafted_for_a_declared_priority_shows_no_note_whatever_the_sentence(fake_ng, run, ctx, store, clock,
                                                                                      sentence, quantity):
    # recheck 11 Oct: GPT-4.1 declares priority for every top N; no word of the sentence decides it. The model is
    # told both ways (a top N ranks by the quantity, health and alerts are for what needs attention first), the person
    # reads no "what needs attention first" note: the ranking says what it is ordered by
    gaps, composed = _gaps(fake_ng, run, ctx, store, clock, sentence, quantity)
    assert [gap.form for gap in gaps] == ["priority"] and "Read no health" in gaps[0].told
    assert not gap_badges(gaps)
    assert "first)" in composed.parts[0].claim["text"], composed.parts[0].claim["text"]
