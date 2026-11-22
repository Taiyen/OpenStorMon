"""The memory store enforces its retention and size limits without ever reusing a ref, question id or turn number."""

from __future__ import annotations

import pytest

from pyxbotagent.core.bounds import json_bytes
from pyxbotagent.core.clock import ManualClock
from pyxbotagent.core.config import Config, Retention, load_config
from pyxbotagent.core.errors import Refusal
from pyxbotagent.core.ids import new_uuid
from pyxbotagent.core.protocols import Store
from pyxbotagent.core.refs import HOUR_MS, Freshness, Recipe, Result, Subject, pending_data
from pyxbotagent.core.runtime import build_runtime
from pyxbotagent.core.threads import ToolContext
from pyxbotagent.store.memory import DAY_MS, ENDED_PER_HELD_THREAD, MemoryStore
from pyxbotagent.testing import SAMPLE_NOW_MS, chat_context, mcp_context


def _put_rows(store: MemoryStore, ctx, rows: list[dict]) -> str:
    ref = store.allocate_ref(ctx, "r")
    now = store.clock()
    store.put_result(ctx, Result(ref=ref, tool="list_objects", recipe=Recipe(tool="list_objects", args={}),
                                 subject=Subject(scope={"platform": "vmware"}), shape="rows", complete=True,
                                 freshness=Freshness(read_at=now), data=pending_data(now), created_at=now),
                     {"rows": rows})
    return ref


def test_the_limits_are_fixed_and_the_removed_switches_are_not_read():
    removed = {"PYXBOT_AGENT_MEMORY_MAX_THREADS": "5", "PYXBOT_AGENT_MEMORY_MAX_DATA_MB": "2", "PYXBOT_AGENT_NG_TIMEOUT_S": "5",
               "PYXBOT_AGENT_NG_WIDE_TIMEOUT_S": "5", "PYXBOT_AGENT_RETENTION_THREAD_INACTIVITY_DAYS": "1",
               "PYXBOT_AGENT_RETENTION_RESULT_DATA_HOURS": "1", "PYXBOT_AGENT_RETENTION_RESULTS_MAX_PER_THREAD": "1",
               "PYXBOT_AGENT_CONTEXT_MAX_S": "1", "PYXBOT_AGENT_CONTEXT_SKEW_S": "1", "PYXBOT_AGENT_CONTEXT_SECRET": "s" * 32}
    config = load_config(removed)
    assert config == load_config({})
    assert (config.memory_max_threads, config.memory_max_data_mb) == (1000, 256)
    assert (config.ng_timeout_s, config.ng_wide_timeout_s) == (40.0, 20.0)
    assert config.retention == Retention(thread_inactivity_days=90, result_data_hours=24, results_max_per_thread=500)
    assert (config.context_max_lifetime_s, config.context_skew_s) == (900, 30)
    # the removed database switches are not read
    runtime = build_runtime(load_config({"PYXBOT_AGENT_STORE": "db", "XORMON_DB_URL": "postgresql://h/db"}))
    try:
        assert isinstance(runtime.store, MemoryStore)
    finally:
        runtime.close()


def test_the_service_runs_on_the_memory_store_with_its_limits_and_a_sweeper():
    runtime = build_runtime(Config(memory_max_threads=3, memory_max_data_mb=1))
    try:
        store = runtime.store
        assert isinstance(store, MemoryStore) and isinstance(store, Store)
        assert (store.max_threads, store.max_data_bytes) == (3, 1024 * 1024)
        assert store.max_ended == 3 * ENDED_PER_HELD_THREAD
        assert store._sweeper is not None and store._sweeper.running
        modes = runtime.modes()
        assert modes["store_mode"] == "memory" and modes["storage"]["threads"] == 0
    finally:
        runtime.close()
    assert store._sweeper is None


def test_past_the_thread_limit_the_longest_idle_thread_goes_and_a_running_one_stays():
    clock = ManualClock(SAMPLE_NOW_MS)
    store = MemoryStore(clock=clock, max_threads=2)
    first, second, third = (chat_context(thread_id=new_uuid()) for _ in range(3))
    store.open_thread(first)
    clock.advance(1_000)
    store.open_thread(second)
    store.begin_turn(first, turn_token=None, request_sha256="0" * 64)  # first is busy and newest now
    clock.advance(1_000)
    store.open_thread(third)
    assert store.get_thread(second) is None  # idle longest, dropped with everything under it
    assert store.get_thread(first) is not None and store.get_thread(third) is not None
    assert store.describe()["threads_dropped_for_room"] == 1
    with pytest.raises(Refusal) as refused:
        store.allocate_ref(second, "r")
    assert refused.value.code == "context_invalid"


def test_past_the_data_limit_the_data_read_longest_ago_expires_and_its_identity_stays():
    clock = ManualClock(SAMPLE_NOW_MS)
    row = {"item_id": "vm-1", "name": "x" * 400}
    store = MemoryStore(clock=clock, max_data_bytes=int(json_bytes({"rows": [row]}) * 2.5))
    ctx = chat_context()
    store.open_thread(ctx)
    first = _put_rows(store, ctx, [row])
    clock.advance(1_000)
    second = _put_rows(store, ctx, [row])
    clock.advance(1_000)
    store.read_result_data(ctx, first)  # first was read more recently than second
    clock.advance(1_000)
    third = _put_rows(store, ctx, [row])
    assert store.get_result(ctx, second).data.state == "expired"
    assert store.get_result(ctx, first).data.state == "present"
    assert store.get_result(ctx, third).data.state == "present"
    assert store.describe()["data_bytes"] <= store.max_data_bytes
    assert store.get_thread(ctx).bytes_stored == store.describe()["data_bytes"]


def test_the_sweep_keeps_the_retention_and_the_byte_count():
    clock = ManualClock(SAMPLE_NOW_MS)
    store = MemoryStore(clock=clock, max_threads=10)
    ctx = chat_context()
    store.open_thread(ctx)
    ref = _put_rows(store, ctx, [{"item_id": "vm-1", "name": "app01"}])
    clock.advance(25 * HOUR_MS)
    assert store.sweep()["result_data_expired"] == 1
    assert store.get_result(ctx, ref).data.state == "expired" and store.describe()["data_bytes"] == 0
    clock.advance(90 * DAY_MS)
    assert store.sweep()["threads_deleted"] == 1
    assert store.describe()["threads"] == 0


def _used(store: MemoryStore, ctx) -> tuple[str, str, int]:
    """A turn's worth of numbers: a result, a question id and a turn number."""
    result = _put_rows(store, ctx, [{"item_id": "vm-1", "name": "app01"}])
    question = store.allocate_ref(ctx, "q")
    seq = store.begin_turn(ctx, turn_token=None, request_sha256="0" * 64).seq
    store.end_turn(ctx, seq, state="error")
    return result, question, seq


@pytest.mark.parametrize("how", ["room", "sweep", "delete"])
def test_a_thread_opened_again_goes_on_numbering_whatever_ended_it(how):
    clock = ManualClock(SAMPLE_NOW_MS)
    store = MemoryStore(clock=clock, max_threads=1)
    ctx = chat_context()
    store.open_thread(ctx)
    old_result, old_question, old_seq = _used(store, ctx)
    if how == "room":
        clock.advance(1_000)
        store.open_thread(chat_context(thread_id=new_uuid()))
    elif how == "sweep":
        clock.advance(91 * DAY_MS)
        assert store.sweep()["threads_deleted"] == 1
    else:
        assert store.delete_thread(ctx)
    assert store.get_thread(ctx) is None
    store.open_thread(ctx)
    new_result, new_question, new_seq = _used(store, ctx)
    assert (new_result, new_question) == ("r_2", "q_2") and (old_result, old_question) == ("r_1", "q_1")
    assert new_seq == old_seq + 1
    with pytest.raises(Refusal) as refused:
        store.get_result(ctx, old_result)  # an old DataRef reads "not held", never the new result
    assert refused.value.code == "unknown_ref"


def test_a_remembered_thread_stays_its_owners_and_the_records_have_a_limit():
    store = MemoryStore(clock=ManualClock(SAMPLE_NOW_MS), max_ended=1)
    first, second = chat_context(), chat_context(thread_id=new_uuid())
    for ctx in (first, second):
        store.open_thread(ctx)
        _put_rows(store, ctx, [{"item_id": "vm-1", "name": "app01"}])
    store.delete_thread(first)
    with pytest.raises(Refusal) as refused:
        store.open_thread(chat_context(user_id=99))  # the same id, another user
    assert refused.value.code == "ref_not_in_context"
    store.delete_thread(second)  # past the limit the oldest record goes
    assert store.describe()["ended_remembered"] == 1
    store.open_thread(second)
    assert store.allocate_ref(second, "r") == "r_2"


def test_a_tool_context_forgotten_by_the_sweep_goes_on_numbering_when_saved_again():
    clock = ManualClock(SAMPLE_NOW_MS)
    store = MemoryStore(clock=clock)
    ctx = mcp_context()

    def save() -> None:
        store.put_mcp_context(ctx, ToolContext(
            context_id=ctx.mcp_context_id, installation_id=ctx.installation_id, user_id=ctx.user_id,
            api_key_digest="0123456789abcdef", implicit=False, client=ctx.client, created_at=clock(),
            last_activity_at=clock(), expires_at=clock() + HOUR_MS))

    save()
    assert store.allocate_ref(ctx, "r") == "r_1"
    clock.advance(91 * DAY_MS)
    store.sweep()
    assert store.get_mcp_context(ctx) is None
    save()
    assert store.allocate_ref(ctx, "r") == "r_2"
