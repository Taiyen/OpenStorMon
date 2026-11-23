"""Whole turns with the real tools over a PostgreSQL estate, the question card switched on: a ranking by the card's
measure passes at once; a ranking by another measure than the card orders by sends the model back once with the
order and the measure named, and the ranking it reads then is the answer, without the one by the other measure."""

from __future__ import annotations

import json
from typing import Any

import pytest

from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.declared import DECLARE_TOOL
from pyxbotagent.agent.runner import default_registry, run_turn
from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.core import schemas
from pyxbotagent.core.config import Config
from pyxbotagent.core.runtime import Runtime
from pyxbotagent.testing import StaticCatalog, ask_request, credentials, turn_world
from pyxbotagent.tools import identity

from tests.xbot_v3_table.conftest import LAST_WEEK, call_with
from tests.xbot_v3_table.test_a_share_of_two_columns_is_ranked_by_code import SCOPE, _estate

from .cards import card, order

QUESTION = "top 5 postgres databases by rollbacks over the last 7 days"
TOP_ROLLBACKS = card("ranking", measures=[("a", "rollbacks")], kind_words="postgres databases",
                     window="the last 7 days", order=order("a", "desc", 5))
ORDERING = {"direction": "desc", "limit": 5}


@pytest.fixture(autouse=True)
def metadata_cache(clock):
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    yield cache
    identity.use_metadata_cache(None)


@pytest.fixture
def turn(clock, store, fake_ng):
    """One turn of the service with its real tools and the question card on: turn(steps) -> (Message, model)."""
    runtime = Runtime(config=Config(declare_first=True), clock=clock, store=store, catalog=StaticCatalog(),
                      ng_factory=lambda ctx, creds: fake_ng)

    def play(steps: list[Any]) -> tuple[dict[str, Any], ScriptedAdapter]:
        adapter = ScriptedAdapter(steps)
        request = ask_request(QUESTION, credentials=credentials(model=turn_world.model_config()),
                              turn_token="turn-declare-first")
        answer = run_turn(request, runtime, adapter_factory=lambda choice: adapter, registry=default_registry(),
                          environ={})
        assert not schemas.errors(answer, "message"), schemas.errors(answer, "message")
        return answer, adapter

    return play


@pytest.fixture
def estate(fake_ng):
    held = _estate(fake_ng)
    held.ranked("xactrollback", direction="desc", limit=5)
    held.ranked("xactcommit", direction="desc", limit=5)
    return held


def _measure(answer: dict[str, Any]) -> str:
    return answer["refs_out"]["measure_refs"][0]["ref"]


def _rankings(message: dict[str, Any]) -> list[dict[str, Any]]:
    return [claim for claim in message["claims"] if claim["kind"] == "ranking"]


def _badges(message: dict[str, Any]) -> list[str]:
    return [badge["text"] for block in message["blocks"] for badge in block.get("badges") or []
            if badge.get("kind") == "partial"]


def test_a_ranking_by_the_cards_measure_passes_at_once(estate, turn):
    steps = [
        tool_calls((DECLARE_TOOL, TOP_ROLLBACKS)),
        tool_calls(("capabilities", {"scope": SCOPE, "query": "rollback"})),
        call_with("read_metrics", lambda answer: {"subject": {"scope": SCOPE}, "measure_ref": _measure(answer),
                                                  "period": LAST_WEEK, "ordering": ORDERING}),
        call_with("compose_answer", lambda answer: {"claims": [{
            "kind": "ranking", "result_refs": [answer["refs_out"]["result_ref"]], "top_n": 5, "covers": ["a"]}],
            "language": "en"}),
    ]
    message, model = turn(steps)
    assert len(model.requests) == 4, message["trace"]
    [ranking] = _rankings(message)
    assert ranking["verification"]["passed"] and len(ranking["top"]) == 5 and "Rollbacks" in ranking["text"]
    assert _badges(message) == []


def test_a_ranking_by_another_measure_is_sent_back_once_and_the_cards_ranking_is_the_answer(estate, turn):
    refs: dict[str, str] = {}
    steps = [
        tool_calls((DECLARE_TOOL, TOP_ROLLBACKS)),
        tool_calls(("capabilities", {"scope": SCOPE, "query": "rollback"})),
        call_with("capabilities", lambda answer: (refs.update(rollbacks=_measure(answer)),
                                                  {"scope": SCOPE, "query": "commit"})[1]),
        # the model ranks by commits, and marks the ranking as answering nothing of the card
        call_with("read_metrics", lambda answer: (refs.update(commits=_measure(answer)), {
            "subject": {"scope": SCOPE}, "measure_ref": refs["commits"], "period": LAST_WEEK,
            "ordering": ORDERING})[1]),
        call_with("compose_answer", lambda answer: {"claims": [{
            "kind": "ranking", "result_refs": [answer["refs_out"]["result_ref"]], "top_n": 5}], "language": "en"}),
        # sent back: it reads the ranking the card orders by and drafts it as answering the card's measure
        lambda request: tool_calls(("read_metrics", {"subject": {"scope": SCOPE}, "measure_ref": refs["rollbacks"],
                                                     "period": LAST_WEEK, "ordering": ORDERING})),
        call_with("compose_answer", lambda answer: {"claims": [{
            "kind": "ranking", "result_refs": [answer["refs_out"]["result_ref"]], "top_n": 5, "covers": ["a"]}],
            "language": "en"}),
    ]
    message, model = turn(steps)
    assert len(model.requests) == 7, message["trace"]
    told = json.loads(next(one["content"] for one in reversed(model.requests[5]["messages"]) if one["role"] == "tool"))
    errors = told["error"]["detail"]["errors"]
    assert errors[0] == ('the card ranks by a ("rollbacks") and the ranking drawn answers no measure of the card (its '
                         'covers name none): read the ranking by a and draft it with covers ["a"]; a ranking by '
                         'another measure answers another question')
    assert errors[1].startswith('the card\'s measure a ("rollbacks") is answered by no claim')
    assert any(step["summary"].startswith("answer check: 2 part(s) of the question not given (card_order: ")
               for step in message["trace"])
    [ranking] = _rankings(message)
    assert ranking["verification"]["passed"] and "Rollbacks" in ranking["text"]
    assert not any("Commits" in claim["text"] for claim in message["claims"])
    assert _badges(message) == []
