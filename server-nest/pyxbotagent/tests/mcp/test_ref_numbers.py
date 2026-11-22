"""A ref number is handed out at most once per service run and never re-read as new after a restart; stores here are
floored at their start like a real service (unfloored stores hide what a restart does)."""

from __future__ import annotations

import pytest

from pyxbotagent.core.clock import ManualClock
from pyxbotagent.core.config import Config
from pyxbotagent.core.ids import mcp_run_floor, parse_ref, run_floor
from pyxbotagent.core.threads import ToolContext
from pyxbotagent.mcp import implicit_context_id
from pyxbotagent.mcp.call import McpCaller, call_context
from pyxbotagent.store.memory import open_memory_store
from pyxbotagent.testing import SAMPLE_NOW_MS, FakeNg, MemoryStore, mcp_context

from .conftest import TOKEN


def served_store(clock) -> MemoryStore:
    """The store a service starts with: both floors from its clock, the configured limits, no sweeper."""
    return open_memory_store(Config(service_token=TOKEN), clock, sweep_every_s=None)


@pytest.fixture(params=["floored", "served"])
def floored(request, clock, fake_ng, make_mcp):
    """The MCP routes over a store with a floor: one made with the chat's floor only, and the service's own."""
    store = MemoryStore(clock=clock, floor=run_floor(clock())) if request.param == "floored" else served_store(clock)
    return make_mcp(clock, store, fake_ng)


def searched(mcp, estate, name: str, item_id: str, context_id: str | None = None) -> str:
    estate.search(name, estate.vm(item_id, name))
    args = {"query": name, **({"context_id": context_id} if context_id else {})}
    answer = mcp.call("search_objects", args)
    assert answer["is_error"] is False, answer
    return answer["body"]["answer"]["extras"]["candidates"][0]["ref"]


def number(ref: str) -> int:
    parsed = parse_ref(ref)
    assert parsed is not None, ref
    return parsed[1]


def test_a_ref_carried_into_another_context_that_found_objects_too_is_refused_never_read_there(floored, estate):
    mcp = floored
    estate.architecture()
    first, second = mcp.begin("first"), mcp.begin("second")
    app = searched(mcp, estate, "app01", "vm-1", first)
    db = searched(mcp, estate, "db01", "vm-2", second)
    assert app != db  # one number, one object, whichever context handed it out

    carried = mcp.call("capabilities", {"object_ref": app, "kind_of": "metrics", "context_id": second})
    assert carried["is_error"] is True, carried["body"]
    assert carried["body"]["error"]["code"] == "ref_not_in_context"
    assert carried["body"]["error"]["detail"]["refs"] == {app: [first]}
    back = mcp.call("capabilities", {"object_ref": db, "kind_of": "metrics", "context_id": first})
    assert back["body"]["error"]["code"] == "ref_not_in_context"
    # in its own context each ref still reads its own object
    own = mcp.call("capabilities", {"object_ref": db, "kind_of": "metrics", "context_id": second})
    assert own["is_error"] is False
    assert mcp.store.get_object_ref(call_context(McpCaller.model_validate(mcp.caller()), second), db).item_id == "vm-2"


def test_a_ref_of_the_implicit_context_carried_into_a_begun_one_is_refused_never_read_there(floored, estate):
    mcp = floored
    estate.architecture()
    app = searched(mcp, estate, "app01", "vm-1")  # no context_id: the implicit context of the key
    begun = mcp.begin()
    db = searched(mcp, estate, "db01", "vm-2", begun)
    assert app != db

    implicit = implicit_context_id(McpCaller.model_validate(mcp.caller()))
    carried = mcp.call("capabilities", {"object_ref": app, "kind_of": "metrics", "context_id": begun})
    assert carried["body"]["error"]["code"] == "ref_not_in_context"
    assert carried["body"]["error"]["detail"]["refs"] == {app: [implicit]}
    back = mcp.call("capabilities", {"object_ref": db, "kind_of": "metrics"})
    assert back["body"]["error"]["code"] == "ref_not_in_context"
    assert back["body"]["error"]["detail"]["refs"] == {db: [begun]}


def test_every_context_of_a_run_takes_its_numbers_from_one_counter_per_kind(clock):
    store = served_store(clock)
    contexts = [mcp_context(mcp_context_id="tc_" + f"{n:032x}") for n in (1, 2)]
    contexts.append(mcp_context(mcp_context_id="tc_" + f"{3:032x}", user_id=8))  # another caller shares it too
    for ctx in contexts:
        store.put_mcp_context(ctx, ToolContext(
            context_id=ctx.mcp_context_id, installation_id=ctx.installation_id, user_id=ctx.user_id,
            api_key_digest="0123456789abcdef", implicit=False, client=ctx.client, created_at=clock(),
            last_activity_at=clock(), expires_at=clock() + 3_600_000))
    handed = [store.allocate_ref(ctx, kind) for kind in ("o", "s", "r", "m", "p") for ctx in contexts * 2]
    assert len(handed) == len(set(handed))
    assert min(number(ref) for ref in handed) == mcp_run_floor(clock()) + 1


def test_a_ref_from_a_run_that_handed_out_more_refs_than_it_lived_seconds_is_never_read_after_a_restart(estate,
                                                                                                        make_mcp):
    started = ManualClock(SAMPLE_NOW_MS)
    run1 = make_mcp(started, served_store(started), estate.ng)
    estate.architecture()
    first = searched(run1, estate, "app01", "vm-1")
    implicit = call_context(McpCaller.model_validate(run1.caller()),
                            implicit_context_id(McpCaller.model_validate(run1.caller())))
    # ten seconds of listings: two thousand object refs, far more than the seconds the run lived
    started.advance(10_000)
    old = [first] + [run1.store.allocate_ref(implicit, "o") for _ in range(2_000)]
    kept = old[1_500]  # a ref the client kept from before the restart

    restarted = ManualClock(started() + 5_000)
    run2 = make_mcp(restarted, served_store(restarted), FakeNg())
    stale = run2.call("capabilities", {"object_ref": kept, "kind_of": "metrics"})
    assert stale["is_error"] is True
    assert stale["body"]["error"]["code"] == "context_expired"
    assert stale["body"]["error"]["detail"]["refs"] == [kept]
    # the implicit context comes back under the same id; nothing it hands out now is a number of the earlier run
    again = call_context(McpCaller.model_validate(run2.caller()),
                         implicit_context_id(McpCaller.model_validate(run2.caller())))
    new = [run2.store.allocate_ref(again, "o") for _ in range(2_000)]
    assert min(number(ref) for ref in new) > max(number(ref) for ref in old)
    assert run2.call("capabilities", {"object_ref": kept, "kind_of": "metrics"})["body"]["error"]["code"] == \
        "context_expired"


def test_in_a_context_begun_in_this_run_a_ref_it_never_held_is_unknown_never_a_restart(clock, fake_ng, estate,
                                                                                        make_mcp):
    mcp = make_mcp(clock, served_store(clock), fake_ng)
    estate.architecture()
    begun = mcp.begin()
    real = searched(mcp, estate, "app01", "vm-1", begun)
    typo = real[:-1]  # one digit short: a number far below the floor
    for ref in ("o_1", typo):
        answer = mcp.call("capabilities", {"object_ref": ref, "kind_of": "metrics", "context_id": begun})
        assert answer["is_error"] is True
        error = answer["body"]["error"]
        assert error["code"] == "unknown_ref", error
        assert "find the object again in this context" in error["detail"]["next_step"].lower()
        assert "restart" not in error["message"].lower()
    ctx = call_context(McpCaller.model_validate(mcp.caller()), begun)
    assert mcp.store.get_mcp_context(ctx).state == "open"
    own = mcp.call("capabilities", {"object_ref": real, "kind_of": "metrics", "context_id": begun})
    assert own["is_error"] is False


def test_in_the_implicit_context_a_ref_from_before_the_start_still_says_the_context_is_gone(clock, fake_ng, make_mcp):
    mcp = make_mcp(clock, served_store(clock), fake_ng)
    answer = mcp.call("capabilities", {"object_ref": "o_1", "kind_of": "metrics"})
    assert answer["body"]["error"]["code"] == "context_expired"
    assert "begin_context" in answer["body"]["error"]["detail"]["next_step"]
