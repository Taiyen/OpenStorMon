"""Q09b keeps empty reads as evidence without choosing an implicit standing window."""

import pytest

from pyxbotagent.agent.turns import TurnBuffer, TurnOutput, book_for
from pyxbotagent.core.envelope import empty_meaning
from pyxbotagent.core.ids import new_uuid
from pyxbotagent.core.model import MESSAGE_CONTRACT
from pyxbotagent.core.period import TurnWindow, parse_period, window_of
from pyxbotagent.core.refs import Freshness, Recipe, Result, Subject, pending_data
from pyxbotagent.core.threads import working_state
from pyxbotagent.testing import ask_request

TODAY = {"kind": "calendar", "calendar": "today"}


def save(buffer, ctx, clock, period):
    ref = buffer.allocate_ref(ctx, "r")
    window = window_of(period, timezone=ctx.timezone, now_ms=clock())
    result = Result(ref=ref, tool="read_metrics", recipe=Recipe(tool="read_metrics", args={"period": period},
                    period_asked=parse_period(period), window=window), subject=Subject(), shape="rows",
                    window=window, empty=empty_meaning("read_metrics"), complete=True,
                    freshness=Freshness(read_at=clock()), data=pending_data(clock()), created_at=clock())
    buffer.put_result(ctx, result, {"rows": []})
    return ref


@pytest.mark.parametrize("sentence, period, bound", [
    ("CPU of app01?", TODAY, False),
    ("CPU of app01 today?", TODAY, True),
    ("CPU app01 dnes?", {**TODAY, "words": "dnes"}, True),
])
def test_empty_read_binding_survives_a_committed_turn(store, ctx, clock, sentence, period, bound):
    def work(handle):
        ref = save(handle.store, handle.ctx, clock, period)
        turn = TurnWindow(sentence)
        note = turn.accepted(period, successful=False)
        handle.store.note_window(handle.ctx, ref, note, period_binding=turn.binds(period))
        return TurnOutput(message={
            "schema_version": MESSAGE_CONTRACT, "id": new_uuid(), "thread_id": handle.ctx.thread_id,
            "turn_seq": handle.seq, "role": "assistant", "state": "ready", "handler": "agent",
            "created_at": clock(), "blocks": [], "claims": [], "trace": [], "usage": None,
            "standing": None, "error": None, "turn_ms": 1})

    message = book_for(store, clock=clock).run(ask_request(sentence, now_ms=clock()), work)
    assert message["state"] == "ready"
    reopened = TurnBuffer(store, ctx.with_turn(2), seq=2, clock=clock, result_data_hours=24)
    [result] = reopened.list_results(ctx)
    assert result.summary["period_binding"] is bound
    assert result.empty is not None and reopened.read_result_data(ctx, result.ref) == {"rows": []}
    state = working_state([], turn_seq=2, results=reopened.list_results(ctx))
    assert (state.window is not None) is bound
    assert (result.window.note is not None) is not bound


def test_a_legacy_result_without_the_new_marker_keeps_its_window(store, ctx, clock):
    ref = save(store, ctx, clock, TODAY)
    result = store.get_result(ctx, ref)
    assert "period_binding" not in result.summary
    assert working_state([], turn_seq=2, results=[result]).window == result.window.label


def test_binding_metadata_does_not_replace_an_existing_window_note(store, ctx, clock):
    buffer = TurnBuffer(store, ctx.with_turn(2), seq=2, clock=clock, result_data_hours=24)
    ref = save(buffer, ctx, clock, TODAY)
    assert buffer.note_window(ctx, ref, "original note")
    assert buffer.note_window(ctx, ref, "new note", period_binding=False)
    result = buffer.get_result(ctx, ref)
    assert result.summary == {"period_binding": False}
    assert result.window.note == result.recipe.window.note == "original note"
    assert not buffer.note_window(ctx, ref, None, period_binding=False)
