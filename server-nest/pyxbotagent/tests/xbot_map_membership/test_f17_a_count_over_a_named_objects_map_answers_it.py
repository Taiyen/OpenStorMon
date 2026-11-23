"""F17: a count or a listing over the map of an object the sentence names by its name answers the question about that
object ("how many storages are connected to fab-a-sw01?"); before, the one count draft was refused with "o_1 was
named by the person, and no draft answers for it"."""

from __future__ import annotations

from pyxbotagent.compose import ComposeEnv, compose_answer
from pyxbotagent.compose.asked import coverage_gaps
from pyxbotagent.testing import StaticCatalog

from .conftest import san_row

ZONING = {"type": "zoning", "label": "Zoning"}
SENTENCE = "how many storages are connected to fab-a-sw01?"


def _gaps(run, estate, ctx, store, fake_ng, clock, sentence: str = SENTENCE) -> list:
    switch = estate.hold("sw-1")
    estate.maps("brocade", ZONING)
    estate.drawn(ZONING, "sw-1", [san_row()])
    answer = run("topology", {"subject": {"object_ref": switch.ref}, "type": ZONING["type"]}, sentence=sentence).answer
    ref = answer.refs_out.result_ref
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={ref}, sentence=sentence)
    composed = compose_answer([{"kind": "count", "result_refs": [ref]}], env)
    assert not composed.failed, [part.claim["verification"] for part in composed.parts]
    return coverage_gaps(composed, env)


def test_a_count_over_the_named_switchs_map_answers_for_the_switch(run, estate, ctx, store, fake_ng, clock):
    assert [gap.form for gap in _gaps(run, estate, ctx, store, fake_ng, clock)] == []


def test_what_is_on_the_named_switchs_map_is_answered_for_the_switch(run, estate, ctx, store, fake_ng, clock):
    # the listing of a map is its rows, drafted as the count over it; asked as "what", not "how many"
    sentence = "what storage is on the map of fab-a-sw01?"
    assert [gap.form for gap in _gaps(run, estate, ctx, store, fake_ng, clock, sentence)] == []
