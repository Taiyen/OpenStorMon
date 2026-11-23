"""Test doubles keep the laws of the real parts: FakeNg replays by request; MemoryStore checks owners, hands out
refs once, expires data, commits a turn whole or not at all."""

from __future__ import annotations

import json

import pytest

from pyxbotagent.core.catalog_api import Catalog
from pyxbotagent.core.context import request_digest
from pyxbotagent.core.errors import NgError, Refusal
from pyxbotagent.core.ids import new_uuid
from pyxbotagent.core.protocols import NgClient, RefStore, Store
from pyxbotagent.core.refs import HOUR_MS, Freshness, ObjectRef, Origin, Recipe, Result, Subject, data_state_of
from pyxbotagent.core.threads import MessageRecord, ToolCall, TurnCommit
from pyxbotagent.testing import FakeNg, MemoryStore, MissingRecording, StaticCatalog, chat_context, mcp_context


def test_fake_ng_replays_by_normalized_request():
    ng = FakeNg().add("GET", "architecture/search", params={"q": "app01", "limit": 10}, response=[{"item_id": "a"}])
    assert isinstance(ng, NgClient)
    assert ng.get("/api/public/v1/architecture/search", {"limit": "10", "q": "app01"}) == [{"item_id": "a"}]
    ng.add("POST", "exporter/timeseries/aggregate", body={"uuids": ["a"], "metric": "cpu"}, response={"rows": []})
    assert ng.post("exporter/timeseries/aggregate", {"metric": "cpu", "uuids": ["a"]}) == {"rows": []}
    assert [call.path for call in ng.take_calls()] == ["architecture/search", "exporter/timeseries/aggregate"]
    assert ng.take_calls() == []


def test_fake_ng_fails_the_test_on_a_missing_recording():
    ng = FakeNg().add("GET", "architecture/search", params={"q": "app01"}, response=[])
    with pytest.raises(MissingRecording) as missing:
        ng.get("architecture/search", {"q": "app02"})
    assert "architecture/search" in str(missing.value)


def test_fake_ng_plays_errors_and_sequences_in_order():
    ng = FakeNg()
    ng.add("POST", "exporter/configuration", body={"uuids": ["a"]}, response={"rows": []})
    ng.add("POST", "exporter/configuration", body={"uuids": ["a"]},
           error={"status": 403, "kind": "status", "body": "Item not visible"})
    assert ng.post("exporter/configuration", {"uuids": ["a"]}) == {"rows": []}
    for _ in range(2):  # the last recording repeats
        with pytest.raises(NgError) as failed:
            ng.post("exporter/configuration", {"uuids": ["a"]})
        assert failed.value.status == 403
        assert failed.value.refusal(asked_ids=["a"]).code == "no_access"


def test_fake_ng_loads_recording_files(tmp_path):
    (tmp_path / "search.json").write_text(json.dumps({"recordings": [
        {"method": "GET", "path": "architecture/search", "params": {"q": "db01"}, "response": [{"item_id": "d"}]},
    ]}), encoding="utf-8")
    ng = FakeNg(directory=tmp_path)
    assert ng.get("architecture/search", {"q": "db01"}) == [{"item_id": "d"}]
    assert ng.unplayed() == []


def _object_ref(ref: str, item_id: str = "abc-123") -> ObjectRef:
    return ObjectRef(ref=ref, item_id=item_id, platform="vmware", kind="vm", name="app01", verified_by="search",
                     verified_at=1, status="candidate", candidates_found=2, origin=Origin(turn_seq=1, how="named"))


def _result(ref: str, now: int) -> Result:
    return Result(ref=ref, tool="read_metrics", recipe=Recipe(tool="read_metrics", args={}), subject=Subject(),
                  shape="rows", complete=True, freshness=Freshness(read_at=now), created_at=now,
                  data=data_state_of([], now_ms=now, hours=1))


def test_memory_store_is_a_store(store):
    assert isinstance(store, Store) and isinstance(store, RefStore)
    assert isinstance(StaticCatalog(), Catalog)


def test_refs_are_handed_out_once_and_read_back_as_copies(store, ctx):
    first, second = store.allocate_ref(ctx, "o"), store.allocate_ref(ctx, "o")
    assert (first, second) == ("o_1", "o_2")
    store.put_object_ref(ctx, _object_ref(first))
    read = store.get_object_ref(ctx, first)
    read.name = "changed"
    assert store.get_object_ref(ctx, first).name == "app01"
    assert [one.ref for one in store.object_refs_for_item(ctx, "abc-123")] == ["o_1"]
    with pytest.raises(ValueError):
        store.put_object_ref(ctx, _object_ref("o_9"))  # never handed out


@pytest.mark.parametrize("ref, code", [("o_2", "unknown_ref"), ("s_1", "wrong_ref_kind")])
def test_a_missing_or_wrong_ref_is_refused(store, ctx, ref, code):
    with pytest.raises(Refusal) as refused:
        store.get_object_ref(ctx, ref)
    assert refused.value.code == code


def test_another_users_thread_is_not_in_context(store, ctx):
    store.put_object_ref(ctx, _object_ref(store.allocate_ref(ctx, "o")))
    for other in (chat_context(user_id=8), chat_context(installation_id="other-install")):
        with pytest.raises(Refusal) as refused:
            store.get_object_ref(other, "o_1")
        assert refused.value.code == "ref_not_in_context"
    with pytest.raises(Refusal) as refused:
        store.get_object_ref(mcp_context(), "o_1")
    assert refused.value.code == "context_invalid"  # no tool context was begun


def test_result_data_expires_while_the_identity_stays(store, ctx, clock):
    ref = store.allocate_ref(ctx, "r")
    saved = store.put_result(ctx, _result(ref, clock()), [{"item_id": "a", "value": 1.5}])
    assert saved.data.state == "present" and saved.data.expires_at == clock() + 24 * HOUR_MS
    clock.advance(23 * HOUR_MS)
    assert store.read_result_data(ctx, ref) == [{"item_id": "a", "value": 1.5}]  # and the expiry moves on
    clock.advance(23 * HOUR_MS)
    assert store.get_result(ctx, ref).data.state == "present"
    clock.advance(2 * HOUR_MS)
    with pytest.raises(Refusal) as refused:
        store.read_result_data(ctx, ref)
    assert refused.value.code == "result_expired"
    assert store.get_result(ctx, ref).data.state == "expired"


def _message(role: str, seq: int, ctx) -> MessageRecord:
    return MessageRecord(message_id=new_uuid(), thread_id=ctx.thread_id, seq=seq, role=role,
                         text="hi" if role == "user" else None,
                         message=None if role == "user" else {"state": "ready"}, created_at=1)


def test_a_newer_turn_cancels_the_running_one_and_the_old_commit_is_stale(store, ctx):
    digest = request_digest("hi", None)
    first = store.begin_turn(ctx, turn_token="t-1", request_sha256=digest)
    second = store.begin_turn(ctx, turn_token="t-2", request_sha256=digest)
    assert (first.seq, second.seq, second.running_before) == (1, 2, 1)
    assert store.cancel_turn(ctx, first.seq, by_seq=second.seq, reason="replaced")
    ref = store.allocate_ref(ctx, "o")  # cancelled turn's number is gone for good
    stale = TurnCommit(seq=first.seq, last_seq_at_start=first.last_seq_at_start,
                       user_message=_message("user", 1, ctx), assistant_message=_message("assistant", 1, ctx),
                       object_refs=[_object_ref(ref)])
    assert store.commit_turn(ctx, stale) is False
    assert store.list_object_refs(ctx) == []

    fresh = TurnCommit(seq=second.seq, last_seq_at_start=second.last_seq_at_start,
                       user_message=_message("user", 2, ctx), assistant_message=_message("assistant", 2, ctx),
                       tool_calls=[ToolCall(turn_seq=2, step=1, tool="search_objects", args={"query": "app01"},
                                            ok=True, at=1)])
    assert store.commit_turn(ctx, fresh) is True
    thread = store.get_thread(ctx)
    assert (thread.last_seq, thread.running_seq, thread.next_seq) == (2, None, 2)
    assert [(one.seq, one.role) for one in store.list_messages(ctx)] == [(2, "user"), (2, "assistant")]
    assert store.get_turn(ctx, 1).state == "cancelled" and store.get_turn(ctx, 2).state == "done"
    assert store.find_turn(ctx, "t-2").seq == 2
    assert store.allocate_ref(ctx, "o") == "o_2"
    assert [call.call_seq for call in store.list_tool_calls(ctx)] == [1]


def test_a_thread_is_deleted_whole(store, ctx):
    store.put_object_ref(ctx, _object_ref(store.allocate_ref(ctx, "o")))
    assert store.delete_thread(ctx) is True
    assert store.get_thread(ctx) is None
    # reopened under the same id: empty, but counters carry on, o_1 is never reused
    assert store.open_thread(ctx).ref_counters.o == 1
    with pytest.raises(Refusal) as refused:
        store.get_object_ref(ctx, "o_1")
    assert refused.value.code == "unknown_ref"
    assert store.allocate_ref(ctx, "o") == "o_2"
