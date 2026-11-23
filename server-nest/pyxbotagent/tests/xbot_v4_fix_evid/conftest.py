"""The vendor-events lab of the V4 events tests, a whole turn over it, and stored results of any reader."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.agent.runner import default_registry, run_turn
from pyxbotagent.compose import ComposeEnv
from pyxbotagent.compose.base import Part
from pyxbotagent.core.config import Config
from pyxbotagent.core.period import window_of
from pyxbotagent.core.refs import Freshness, Recipe, Result, Subject, pending_data
from pyxbotagent.core.runtime import Runtime
from pyxbotagent.testing import StaticCatalog, ask_request, credentials, turn_world
from tests.xbot_v4_events.conftest import compose, events_ng, hold, lab, labelled, run  # noqa: F401


@pytest.fixture
def no_log_lines(events_ng, monkeypatch):
    """NG's logs door answers no line for these objects."""
    answer = events_ng._answer

    def answered(method: str, clean: str, payload: Any) -> Any:
        if method == "POST" and clean == "logs":
            return {"items": []}
        return answer(method, clean, payload)

    monkeypatch.setattr(events_ng, "_answer", answered)
    return events_ng


@pytest.fixture
def events_turn(events_ng, clock, store, labelled):
    """One turn of the chat over the lab: turn(sentence, steps) -> (message, scripted model)."""
    def run_one(sentence: str, steps: list[Any]) -> tuple[dict[str, Any], ScriptedAdapter]:
        runtime = Runtime(config=Config(), clock=clock, store=store, catalog=StaticCatalog(),
                          ng_factory=lambda ctx, creds: events_ng)
        model = ScriptedAdapter(steps)
        message = run_turn(ask_request(sentence, credentials=credentials(model=turn_world.model_config()),
                                       turn_token="turn-evidence"), runtime, adapter_factory=lambda choice: model,
                           registry=default_registry(), environ={})
        return message, model
    return run_one


@pytest.fixture
def stored(store, ctx, clock):
    """A compose view and a stored result of a reader with a passed part over it, as the composer binds them."""
    env = ComposeEnv(ctx=ctx, store=store, ng=None, clock=clock, turn_seq=1, catalog=StaticCatalog())
    window = window_of({"kind": "calendar", "calendar": "today"}, timezone=ctx.timezone, now_ms=clock())

    def part(tool: str, kind: str = "count") -> Part:
        made = Result(ref=store.allocate_ref(ctx, "r"), tool=tool, recipe=Recipe(tool=tool, args={}, window=window),
                      subject=Subject(), shape="rows", columns=[], row_count=0, summary={}, empty=None,
                      window=window, complete=True, freshness=Freshness(read_at=clock()), values_mode=None,
                      data=pending_data(clock()), created_at=clock())
        kept = store.put_result(ctx, made, {"rows": []})
        env.fresh_results.add(kept.ref)
        return Part(claim={"kind": kind, "source": {"result_refs": [kept.ref]}, "verification": {"passed": True}},
                    block="table", config={"columns": []})

    part.env = env
    return part
