"""Names and ids in this file are placeholders."""

from __future__ import annotations

import pytest

from pyxbotagent.core import schemas
from pyxbotagent.core.ask import Binding
from pyxbotagent.core.context import request_digest
from pyxbotagent.core.ids import new_uuid
from pyxbotagent.core.threads import MessageRecord, TurnCommit
from pyxbotagent.testing import MemoryStore

PICK = Binding.model_validate({"type": "object", "range": {"start": 9, "end": 17}, "text": "app-prod",
                               "target": {"item_id": "k8s-ns-app-prod-c2", "platform": "kubernetes",
                                          "kind": "namespace"}})


def _commit(store, ctx, *, bindings) -> None:
    start = store.begin_turn(ctx, turn_token=None, request_sha256=request_digest("show cpu app-prod", None, bindings))
    user = MessageRecord(message_id=new_uuid(), thread_id=ctx.thread_id, seq=start.seq, role="user",
                         text="show cpu app-prod", bindings=bindings, created_at=1)
    assistant = MessageRecord(message_id=new_uuid(), thread_id=ctx.thread_id, seq=start.seq, role="assistant",
                              message={"state": "ready", "blocks": []}, created_at=1)
    assert store.commit_turn(ctx, TurnCommit(seq=start.seq, last_seq_at_start=start.last_seq_at_start,
                                             user_message=user, assistant_message=assistant))


def test_the_row_of_a_message_says_its_picks_in_storage_json():
    record = MessageRecord(message_id=new_uuid(), thread_id="5f0c2a4e-8d7b-4c1e-9a3f-2b6d8e1f0a7c", seq=1,
                           role="user", text="show cpu app-prod", bindings=[PICK], created_at=1)
    assert not schemas.errors(record.to_json(), "storage#/$defs/messages")
    plain = MessageRecord(message_id=new_uuid(), thread_id="5f0c2a4e-8d7b-4c1e-9a3f-2b6d8e1f0a7c", seq=1,
                          role="user", text="show cpu", created_at=1)
    assert plain.bindings is None and not schemas.errors(plain.to_json(), "storage#/$defs/messages")


@pytest.fixture
def memory(clock, ctx) -> MemoryStore:
    store = MemoryStore(clock=clock)
    store.open_thread(ctx)
    return store


def test_the_memory_store_keeps_the_picks_of_a_turn_as_well(memory, ctx):
    _commit(memory, ctx, bindings=[PICK])
    _commit(memory, ctx, bindings=None)
    users = [one for one in memory.list_messages(ctx) if one.role == "user"]
    assert [one.bindings for one in users] == [[PICK], None]
