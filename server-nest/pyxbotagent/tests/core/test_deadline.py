"""NG calls are held to the time a turn has left, and a slow NG can never eat the time compose_answer needs."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.adapters.scripted import text, tool_calls
from pyxbotagent.agent.loop import ANSWER_RESERVE_S, LoopLimits, run_loop
from pyxbotagent.agent.prompt import chat_message
from pyxbotagent.core.deadline import MIN_NG_CALL_S, NgCallNotSent, TimedNg
from pyxbotagent.core.errors import NgError
from pyxbotagent.core.threads import NgCall
from pyxbotagent.ngclient.errors import meaning_of, refusal_for
from pyxbotagent.tools.registry import Registry


class SlowNg:
    # `left` is the turn's clock; uses up whatever time it is given, then fails as a timeout
    timeout_s = 40.0
    wide_timeout_s = 20.0

    def __init__(self, left: list[float], *, slow: bool = True) -> None:
        self.left = left
        self.slow = slow
        self.limits: list[float | None] = []
        self.closed = False

    def _call(self, path: str, timeout_s: float | None) -> Any:
        self.limits.append(timeout_s)
        if not self.slow:
            return {"ok": True}
        self.left[0] -= timeout_s if timeout_s else self.timeout_s
        raise NgError(None, path, "timeout", "no whole answer in time")

    def get(self, path: str, params: Any = None, *, timeout_s: float | None = None) -> Any:
        return self._call(path, timeout_s)

    def post(self, path: str, body: Any = None, *, timeout_s: float | None = None) -> Any:
        return self._call(path, timeout_s)

    def take_calls(self) -> list[NgCall]:
        return [NgCall(method="GET", path="architecture/search", status=None, ms=0, bytes=0)]

    def close(self) -> None:
        self.closed = True


def test_a_call_gets_the_smaller_of_its_limit_and_the_time_the_turn_has_left():
    left = [100.0]
    inner = SlowNg(left, slow=False)
    ng = TimedNg(inner, lambda: left[0], reserve_s=15.0)
    ng.get("architecture/search")
    left[0] = 30.0
    ng.post("exporter/timeseries/aggregate", {})
    left[0] = 100.0
    ng.post("exporter/timeseries/aggregate", {}, timeout_s=20.0)
    left[0] = 25.0
    ng.get("architecture/search", timeout_s=20.0)
    assert inner.limits == [40.0, 15.0, 20.0, 10.0]


def test_a_call_without_time_left_is_not_sent_and_refuses_as_a_timeout():
    left = [15.0 + MIN_NG_CALL_S - 0.5]
    inner = SlowNg(left, slow=False)
    ng = TimedNg(inner, lambda: left[0], reserve_s=15.0)
    with pytest.raises(NgCallNotSent) as caught:
        ng.get("/architecture/search", {"q": "app01"})
    assert inner.limits == []  # nothing went to NG
    exc = caught.value
    assert exc.kind == "timeout" and exc.status is None and meaning_of(exc) == "timeout"
    for refusal in (exc.refusal(), refusal_for(exc)):
        assert refusal.code == "timeout"
        assert refusal.message == "The turn had no time left to ask the public API on architecture/search."
    # a call that was sent and took too long still says so
    slow = NgError(None, "architecture/search", "timeout")
    assert slow.refusal().message == "The public API did not answer on architecture/search in time."


def test_everything_else_is_the_wrapped_clients():
    left = [60.0]
    inner = SlowNg(left, slow=False)
    ng = TimedNg(inner, lambda: left[0], reserve_s=2.0)
    assert ng.wide_timeout_s == 20.0 and ng.take_calls()[0].path == "architecture/search"
    ng.close()
    assert inner.closed and ng.inner is inner
    with pytest.raises(AttributeError):
        ng._not_there  # noqa: B018


def test_a_slow_ng_never_eats_the_time_the_answer_needs(store, tctx, ctx):
    left = [60.0]
    inner = SlowNg(left)
    registry = Registry()
    seen: list[str] = []

    @registry.tool("search_objects")
    def search_objects(tctx, store, ng, args):
        for _ in range(3):
            try:
                ng.get("architecture/search", {"q": args["query"]})
            except NgError as exc:
                seen.append(type(exc).__name__)
        raise NgError(None, "architecture/search", "timeout")

    model = ScriptedAdapter([tool_calls(("search_objects", {"query": "app01"})), text("done")])
    out = run_loop(adapter=model, profile_id="P-GPT41", messages=[chat_message("user", "CPU of app01?")],
                   tools=[{"name": "search_objects"}, {"name": "compose_answer"}], registry=registry, tctx=tctx,
                   store=store, ng=inner, limits=LoopLimits(), checkpoint=lambda: None,
                   remaining_s=lambda: left[0], clock=tctx.now, turn_seq=1, thread_id=ctx.thread_id)
    # 1st call gets its full 40s, 2nd only what's left above the reserve, 3rd is never sent
    assert inner.limits == [40.0, 60.0 - 40.0 - ANSWER_RESERVE_S]
    assert seen == ["NgError", "NgError", "NgCallNotSent"]
    assert left[0] == ANSWER_RESERVE_S
    assert out.refusals and out.refusals[0][1] == "timeout"
    # answer is then asked for by name, with whatever time is left
    assert model.requests[0]["tool_choice"] == "required"
    assert model.requests[1]["tool_choice"] == {"name": "compose_answer"}
    assert model.timeouts[1] <= ANSWER_RESERVE_S
    assert "compose_answer asked by name" in out.trace[-1]["summary"]
