"""Dropping MCP tool contexts for room never touches chat threads, a context mid-call, or another caller's contexts."""

from __future__ import annotations

from pyxbotagent.core.threads import ToolContext
from pyxbotagent.mcp.call import McpCaller, call_context
from pyxbotagent.store.memory import MCP_CONTEXTS_PER_CALLER
from pyxbotagent.testing import MemoryStore, chat_context


def expired(mcp, context_id: str, **caller) -> bool:
    """Whether the store let the context go (a call in it then answers context_expired)."""
    ctx = call_context(McpCaller.model_validate(mcp.caller(**caller)), context_id)
    return mcp.store.get_mcp_context(ctx) is None


def test_tool_contexts_dropped_for_room_never_push_out_what_a_chat_thread_left_behind(clock, fake_ng, make_mcp):
    store = MemoryStore(clock=clock, max_threads=5, max_ended=2, max_mcp_contexts=1)
    chat = chat_context()
    store.open_thread(chat)
    assert store.allocate_ref(chat, "r") == "r_1"
    store.delete_thread(chat)
    assert store.thread_ended(chat)

    mcp = make_mcp(clock, store, fake_ng)
    for _ in range(10):
        clock.advance(1_000)
        mcp.begin()
    assert store.describe()["mcp_contexts_dropped_for_room"] == 9
    # the thread's record is still there: a turn in it is refused, and its numbers would go on from where they were
    assert store.thread_ended(chat)
    assert store.describe()["ended_remembered"] == 1
    store.open_thread(chat)
    assert store.allocate_ref(chat, "r") == "r_2"


def test_a_context_in_the_middle_of_a_call_is_never_dropped_for_room(clock, fake_ng, estate, make_mcp):
    store = MemoryStore(clock=clock, max_mcp_contexts=1)
    mcp = make_mcp(clock, store, fake_ng)
    running = mcp.begin()
    other = mcp.caller(user_id=8)
    other_ctx = call_context(McpCaller.model_validate(other), "tc_" + "cd" * 16)

    def another_caller_begins() -> None:
        store.put_mcp_context(other_ctx, ToolContext(
            context_id=other_ctx.mcp_context_id, installation_id=other_ctx.installation_id, user_id=8,
            api_key_digest=other["api_key_digest"], implicit=False, client=other_ctx.client, created_at=clock(),
            last_activity_at=clock(), expires_at=clock() + 3_600_000))

    make_client = mcp.runtime.ng_factory

    def factory(ctx, creds):
        # the NG client is made after the call entered its context: another caller's begin_context lands now
        clock.advance(1_000)
        another_caller_begins()
        return make_client(ctx, creds)

    mcp.runtime.ng_factory = factory
    estate.architecture().search("app01", estate.vm("vm-1", "app01"))
    answer = mcp.call("search_objects", {"query": "app01", "context_id": running})
    assert answer["is_error"] is False, answer["body"]
    ref = answer["body"]["answer"]["extras"]["candidates"][0]["ref"]
    assert store.describe()["mcp_contexts_dropped_for_room"] == 0  # the limit is passed for a while instead
    mcp.runtime.ng_factory = make_client
    after = mcp.call("capabilities", {"object_ref": ref, "kind_of": "metrics", "context_id": running})
    assert after["is_error"] is False
    # once the call is over, the context is an idle one like any other
    clock.advance(10_000)
    mcp.begin(user_id=8)
    assert expired(mcp, running)


def test_one_caller_beginning_context_after_context_drops_only_their_own(clock, fake_ng, make_mcp):
    store = MemoryStore(clock=clock, max_mcp_contexts=100, max_mcp_contexts_per_caller=MCP_CONTEXTS_PER_CALLER)
    mcp = make_mcp(clock, store, fake_ng)
    others = mcp.begin(user_id=8)  # the idlest context of the store
    clock.advance(1_000)
    own = []
    for _ in range(MCP_CONTEXTS_PER_CALLER + 1):
        clock.advance(1_000)
        own.append(mcp.begin())
    assert MCP_CONTEXTS_PER_CALLER == 20
    assert expired(mcp, own[0])  # the caller's own idlest went
    assert not expired(mcp, others, user_id=8)
    assert [expired(mcp, one) for one in own[1:]] == [False] * MCP_CONTEXTS_PER_CALLER


def test_the_limit_of_the_whole_store_stays_the_outer_bound(clock, fake_ng, make_mcp):
    store = MemoryStore(clock=clock, max_mcp_contexts=4, max_mcp_contexts_per_caller=2)
    mcp = make_mcp(clock, store, fake_ng)
    others = mcp.begin(user_id=8)
    clock.advance(1_000)
    first = mcp.begin()
    clock.advance(1_000)
    mcp.begin()
    clock.advance(1_000)
    mcp.begin()  # past the caller's own two: their idlest goes, not the other user's idler one
    assert expired(mcp, first) and not expired(mcp, others, user_id=8)
    clock.advance(60_000)
    mcp.begin(user_id=9)
    clock.advance(1_000)
    mcp.begin(user_id=9)  # past four in the store: the idlest of all goes, whoever's
    assert expired(mcp, others, user_id=8)


def test_the_service_store_caps_each_caller(clock):
    from pyxbotagent.core.config import Config
    from pyxbotagent.store.memory import open_memory_store

    store = open_memory_store(Config(service_token="t" * 32), clock, sweep_every_s=None)
    assert store.max_mcp_contexts_per_caller == MCP_CONTEXTS_PER_CALLER
    assert store.describe()["max_mcp_contexts_per_caller"] == MCP_CONTEXTS_PER_CALLER


def test_a_call_without_a_context_never_pushes_out_a_conversation_the_client_keeps(clock, fake_ng, estate, make_mcp):
    store = MemoryStore(clock=clock, max_mcp_contexts=100, max_mcp_contexts_per_caller=3)
    mcp = make_mcp(clock, store, fake_ng)
    kept = []
    for _ in range(3):
        clock.advance(1_000)
        kept.append(mcp.begin())
    clock.advance(1_000)
    estate.architecture().search("app01", estate.vm("vm-1", "app01"))
    answer = mcp.call("search_objects", {"query": "app01"})  # the key's implicit context is made now
    assert answer["is_error"] is False and answer["body"]["context"]["implicit"] is True
    assert [expired(mcp, one) for one in kept] == [False] * 3
    implicit_id = answer["body"]["context"]["context_id"]
    for _ in range(3):
        clock.advance(1_000)
        mcp.begin()  # the caller's limit counts begun conversations only, so the implicit context stays
    assert not expired(mcp, implicit_id)
