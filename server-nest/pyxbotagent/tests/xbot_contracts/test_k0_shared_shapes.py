"""The shared shapes the scope, metric and answer work builds on: what the person asked about the scope (ScopeAsk),
how a condition judged a set (Judged) and the threshold's sample words of a metric filter. Every name is made up."""

from __future__ import annotations

import pytest

from pyxbotagent.core import schemas
from pyxbotagent.core.parts import JUDGED, judged_of
from pyxbotagent.core.scope_ask import NO_ASK, ScopeAsk, ScopeWord


def _word(word: str, as_: str, *, class_: str | None = None, platforms: tuple[str, ...] = (),
          kind: str | None = None, mended: bool = False) -> ScopeWord:
    return ScopeWord(word=word, as_=as_, label=word.title(), class_=class_, platforms=platforms, kind=kind,
                     mended=mended)


def test_a_word_read_one_way_binds_and_a_word_read_two_ways_binds_nothing():
    ask = ScopeAsk(words=(_word("kubernetes", "platform", class_="container", platforms=("kubernetes",)),
                          _word("clusters", "kind", platforms=("kubernetes", "vmware"), kind="cluster"),
                          _word("containers", "class", class_="container", platforms=("kubernetes",)),
                          _word("containers", "kind", platforms=("docker",), kind="container"),
                          _word("pstgresql", "platform", class_="database", platforms=("postgres",), mended=True)),
                   source="sentence")
    assert ask.platforms() == {"kubernetes", "postgres"}
    assert ask.kinds() == {"cluster"} and ask.classes() == frozenset()
    assert ask and not NO_ASK
    assert ScopeAsk(anchors=("o_1",), source="sentence")  # a named object alone is an ask


@pytest.mark.parametrize("summary, judged", [
    ({JUDGED: {"asked": 313, "not_passed": 74, "undecided": 239, "set_size": 313}},
     {"not_passed": 74, "undecided": 239, "set_size": 313}),
    ({JUDGED: {"passed": 2, "not_passed": 0, "undecided": 1, "ignored": 64, "set_size": None}},
     {"passed": 2, "not_passed": 0, "undecided": 1, "ignored": 64, "set_size": None}),
    ({JUDGED: {"passed": True, "not_passed": -1, "undecided": "3"}}, {}),
    ({"count": 3}, None),
    (None, None),
])
def test_judged_keeps_only_its_own_counts(summary, judged):
    assert judged_of(summary) == judged


@pytest.mark.parametrize("filter_, valid", [
    ({"op": "gt", "value": 25}, True),
    ({"op": "gt", "value": 25, "sample": "any"}, True),
    ({"op": "lt", "value": 5, "sample": "every"}, True),
    ({"op": "gt", "value": 25, "any_sample": False}, True),  # the old word stays for clients that send it
    ({"op": "gt", "value": 25, "sample": "sometimes"}, False),
])
def test_a_metric_filter_names_single_points_in_time_only_by_sample(filter_, valid):
    args = {"subject": {"object_ref": "o_1"}, "measure_ref": "m_1", "period": {"kind": "calendar", "calendar": "today"},
            "filter": filter_}
    assert (not schemas.errors(args, schemas.tool_input_ref("read_metrics"))) is valid
