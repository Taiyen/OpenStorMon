"""Tracks how many rows of a stored result the chat has shown, so "show more" doesn't repeat them.
Names, ids and numbers here are placeholders."""

from __future__ import annotations

import pytest
from starlette.testclient import TestClient

from pyxbotagent.agent.loop import TurnBinding, rows_read_of
from pyxbotagent.agent.turns import TurnBuffer, TurnOutput, book_for
from pyxbotagent.compose.display import column
from pyxbotagent.core.clock import ManualClock
from pyxbotagent.core.config import Config
from pyxbotagent.core.errors import Refusal
from pyxbotagent.core.ids import new_uuid
from pyxbotagent.core.model import MESSAGE_CONTRACT
from pyxbotagent.core.refs import Freshness, Recipe, Result, Subject, pending_data
from pyxbotagent.core.runtime import Runtime
from pyxbotagent.service import create_app, placeholder_run_turn
from pyxbotagent.store.rows_read import RowsRead
from pyxbotagent.testing import SAMPLE_NOW_MS, FakeNg, MemoryStore, StaticCatalog, ask_request, chat_context, \
    data_request, tool_ctx
from pyxbotagent.tools import sets

TOKEN = "service-token-for-tests"
AUTH = {"Authorization": f"Bearer {TOKEN}"}
TOTAL = 80


def _rows(count: int = TOTAL) -> list[dict]:
    # rows without NG ids: no access check is asked for them, so nothing has to be recorded
    return [{"name": f"path-{n:02d}", "value": float(n)} for n in range(1, count + 1)]


def _result(store, ctx, clock, *, shape: str = "rows", data=None) -> str:
    ref = store.allocate_ref(ctx, "r")
    now = clock()
    store.put_result(ctx, Result(ref=ref, tool="topology", recipe=Recipe(tool="topology", args={}), subject=Subject(),
                                 shape=shape, row_count=TOTAL, complete=True, freshness=Freshness(read_at=now),
                                 data=pending_data(now), created_at=now),
                     data if data is not None else {"rows": _rows()})
    return ref


def _seed_a_table(store, clock, *, drawn: int = 20, total: int = TOTAL, title: str = "VM - Storage") -> str:
    """A committed first turn whose answer drew `drawn` rows of a stored result of `total` rows."""
    made: dict[str, str] = {}

    def work(handle):
        buffer, ctx = handle.store, handle.ctx
        ref = buffer.allocate_ref(ctx, "r")
        made["ref"] = ref
        now = clock()
        buffer.put_result(ctx, Result(ref=ref, tool="topology", recipe=Recipe(tool="topology", args={}),
                                      subject=Subject(), shape="rows", row_count=total, complete=True,
                                      freshness=Freshness(read_at=now), data=pending_data(now), created_at=now),
                          {"rows": _rows(total)})
        table = {"id": "b_1", "type": "table", "state": "ready", "title": title, "fallback_text": title,
                 "claim_ids": [], "badges": [], "error": None,
                 "config": {"columns": [column("name", "Name")], "rows_inline": [[f"path-{n:02d}"]
                                                                                 for n in range(1, drawn + 1)],
                            "data_ref": {"ref": ref, "kind": "rows", "total": total, "series_index": None,
                                         "page_size": 100, "state": "present"},
                            "total_rows": total, "order": None, "status_palette": None, "collapsed": False,
                            "window": None}}
        return TurnOutput(message={
            "schema_version": MESSAGE_CONTRACT, "id": new_uuid(), "thread_id": ctx.thread_id, "turn_seq": handle.seq,
            "role": "assistant", "state": "ready", "handler": "agent", "created_at": clock(), "blocks": [table],
            "claims": [], "trace": [], "usage": None, "standing": None, "error": None, "turn_ms": 1})

    answer = book_for(store, clock=clock).run(ask_request("Show the VM - Storage map.", turn_token="seed-1",
                                                          now_ms=clock()), work)
    assert answer["state"] == "ready"
    return made["ref"]


def _turn_two(store, clock, sentence: str | None = "show more"):
    ctx = chat_context().with_turn(2)
    buffer = TurnBuffer(store, ctx, seq=2, clock=clock, result_data_hours=24)
    return buffer, tool_ctx(call=ctx, sentence=sentence, catalog=StaticCatalog(), clock=clock)


def test_how_far_the_window_read_only_grows_and_goes_with_its_owner():
    noted = RowsRead()
    assert noted.note("t-1", "r_1", 40) == 40
    assert noted.note("t-1", "r_1", 80) == 80
    # counterpart: a page further up, or read again, never shrinks what the person already has
    assert noted.note("t-1", "r_1", 20) == 80 and noted.note("t-1", "r_1", 0) == 80
    assert noted.of("t-2") == {}
    noted.drop("t-1")
    assert noted.of("t-1") == {}


def test_the_store_notes_it_only_for_a_result_of_the_callers_own_thread(store, ctx, clock):
    ref = _result(store, ctx, clock)
    assert store.note_rows_read(ctx, ref, 60) == 60
    assert store.rows_read(ctx) == {ref: 60}
    stranger = chat_context(user_id=77)
    with pytest.raises(Refusal):
        store.note_rows_read(stranger, ref, 80)
    assert store.rows_read(stranger) == {}
    with pytest.raises(Refusal):
        store.note_rows_read(ctx, "r_99", 10)  # not a result of this thread


def _client(store: MemoryStore, clock: ManualClock) -> TestClient:
    runtime = Runtime(config=Config(service_token=TOKEN), clock=clock, store=store,
                      ng_factory=lambda ctx, creds: FakeNg())
    return TestClient(create_app(runtime=runtime, runner=placeholder_run_turn))


def test_a_page_of_rows_the_window_read_is_noted_for_the_thread():
    clock = ManualClock(SAMPLE_NOW_MS)
    store = MemoryStore(clock=clock)
    ctx = chat_context()
    store.open_thread(ctx)
    ref = _result(store, ctx, clock)
    client = _client(store, clock)
    response = client.post("/v1/data", json=data_request(ref, offset=20, limit=60, now_ms=clock()).to_json(),
                           headers=AUTH)
    assert response.status_code == 200, response.text
    assert store.rows_read(ctx) == {ref: 80}


def test_a_page_of_a_series_is_not_rows_in_front_of_the_person():
    clock = ManualClock(SAMPLE_NOW_MS)
    store = MemoryStore(clock=clock)
    ctx = chat_context()
    store.open_thread(ctx)
    series = {"series": [{"name": "app01", "points": [[SAMPLE_NOW_MS - n * 60_000, float(n)] for n in range(30)]}]}
    ref = _result(store, ctx, clock, shape="series", data=series)
    response = _client(store, clock).post("/v1/data", json=data_request(ref, limit=10, now_ms=clock()).to_json(),
                                          headers=AUTH)
    assert response.status_code == 200, response.text
    assert store.rows_read(ctx) == {}


def test_show_more_over_a_list_the_window_read_whole_reads_only_its_end(store, clock):
    ref = _seed_a_table(store, clock)
    store.note_rows_read(chat_context(), ref, TOTAL)
    buffer, tctx = _turn_two(store, clock)
    assert rows_read_of(buffer, tctx.call) == {ref: TOTAL}
    binding = TurnBinding.of_store("show more", buffer, tctx, 2)
    assert binding.continued == () and [one.result_ref for one in binding.shown_whole] == [ref]
    assert "all 80 shown" in binding.said()
    refused = None
    try:
        binding.check("topology", {"subject": {"object_ref": "o_1"}, "type": ""}, store=buffer, tctx=tctx,
                      made_now=set())
    except Refusal as exc:
        refused = exc
    assert refused is not None and refused.code == "malformed_request"
    assert f"read_result {ref} offset 80" in refused.detail["next_step"]
    assert ref not in refused.message  # the sentence is for the person
    binding.check("read_result", {"result_ref": ref, "paging": {"offset": 80}}, store=buffer, tctx=tctx,
                  made_now=set())


def test_show_more_over_a_list_drawn_in_part_still_pages_its_rest(store, clock):
    ref = _seed_a_table(store, clock)
    buffer, tctx = _turn_two(store, clock)
    binding = TurnBinding.of_store("show more", buffer, tctx, 2)
    assert [one.result_ref for one in binding.continued] == [ref] and binding.shown_whole == ()
    assert (binding.continued[0].shown, binding.continued[0].total) == (20, 80)


def test_a_sentence_that_names_something_new_is_not_held_by_a_list_shown_whole(store, clock):
    ref = _seed_a_table(store, clock)
    store.note_rows_read(chat_context(), ref, TOTAL)
    buffer, tctx = _turn_two(store, clock, "show all hosts of cluster Production")
    binding = TurnBinding.of_store("show all hosts of cluster Production", buffer, tctx, 2)
    assert binding.shown_whole == () and binding.said() is None
    binding.check("list_objects", {"scope": {"kind": "host"}}, store=buffer, tctx=tctx, made_now=set())


def test_the_end_of_a_list_shown_whole_answers_that_nothing_is_left(store, clock, fake_ng):
    ref = _seed_a_table(store, clock)
    store.note_rows_read(chat_context(), ref, TOTAL)
    buffer, tctx = _turn_two(store, clock)
    answer = sets.read_result(tctx, buffer, fake_ng, {"result_ref": ref, "paging": {"offset": TOTAL}})
    assert answer.rows == [] and answer.summary["rows_already_shown"] == TOTAL
    assert answer.summary["page_read"] == {"result_ref": ref, "offset": TOTAL, "size": answer.page.page_size,
                                           "shown": TOTAL}
    assert answer.page.rows_in_selection == TOTAL and answer.page.next_offset is None
    assert any("all 80 rows" in note for note in answer.notes)


def test_the_end_of_a_list_the_person_has_only_in_part_is_refused_with_where_to_continue(store, clock, fake_ng):
    ref = _seed_a_table(store, clock)
    buffer, tctx = _turn_two(store, clock)
    with pytest.raises(Refusal) as refused:
        sets.read_result(tctx, buffer, fake_ng, {"result_ref": ref, "paging": {"offset": TOTAL}})
    assert refused.value.detail["shown"] == 20 and "from offset 20" in refused.value.detail["next_step"]
    # a page from where the person stopped is read as before, and says how far they have the list
    page = sets.read_result(tctx, buffer, fake_ng, {"result_ref": ref, "paging": {"offset": 20}})
    assert page.summary["page_read"]["shown"] == 20 and page.rows


def test_what_the_window_read_counts_in_the_working_state_the_model_reads(store, clock):
    from pyxbotagent.agent.prompt import conversation_messages

    ref = _seed_a_table(store, clock)
    store.note_rows_read(chat_context(), ref, TOTAL)
    ctx = chat_context()
    records = store.list_messages(ctx)
    said = conversation_messages(records, turn_seq=2, kinds=["count"], objects=[], measures=[], selections=[],
                                 results=store.list_results(ctx), open_question=None, notes=[], page=None,
                                 now_ms=clock(), timezone="Europe/Prague", sentence="show more",
                                 loaded=store.rows_read(ctx))
    working = said[1]["content"]
    assert f"all 80 shown, nothing is left (more of it: read_result {ref} offset 80" in working
    # counterpart: without what the window read, the state says 20 of 80 and where the rest begins
    before = conversation_messages(records, turn_seq=2, kinds=["count"], objects=[], measures=[], selections=[],
                                   results=store.list_results(ctx), open_question=None, notes=[], page=None,
                                   now_ms=clock(), timezone="Europe/Prague", sentence="show more")
    assert f"20 of 80 shown, the rest is stored (read_result {ref} offset 20)" in before[1]["content"]
