"""F4: 'what devices have tag development?' - a tag's members are of several kinds, so 'devices' there is a generic
word: the members are answered with their kinds and a note that XorMon does not file them all as devices. A
kind word over any other read stays strict (R-SUBJECT)."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.core.scope_ask import ScopeWord
from pyxbotagent.core.refs import Freshness, Recipe, Result, Subject, pending_data
from pyxbotagent.testing import StaticCatalog, tool_ctx
from pyxbotagent.tools import relations  # noqa: F401  (registers the tags tool)
from pyxbotagent.tools.registry import call_tool

SENTENCE = "What devices have tag development?"
WHICH = [{"form": "which", "about": []}]
TAG = {"tag_id": "t-1", "label": "development", "category": None}
MEMBERS = [{"item_id": "vm-1", "label": "dev-vm", "hw_type": "vmware", "subsystem": "vm", "class": "virtualization"},
           {"item_id": "vol-1", "label": "dev-vol", "hw_type": "netapp", "subsystem": "volume", "class": "storage"}]
NOT_DEVICES = "XorMon files the objects tagged development as vm and volume, not as devices."


def _word(word: str, kind: str) -> ScopeWord:
    return ScopeWord(word=word, as_="kind", label=kind.title(), class_=None, platforms=("netapp",), kind=kind)


def _tagged(ctx, store, clock, fake_ng, members=MEMBERS) -> str:
    fake_ng.add("GET", "tags", response=[TAG])
    fake_ng.add("GET", "tags/t-1/items", response={**TAG, "items": members})
    outcome = call_tool("tags", tool_ctx(call=ctx, sentence=SENTENCE, catalog=StaticCatalog(), clock=clock), store,
                        fake_ng, {"op": "items", "tag": "development"})
    assert outcome.ok, outcome.to_json()
    return outcome.answer.refs_out.result_ref


def _message(ctx, store, clock, fake_ng, refs: list[str], named: list[Any], sentence: str = SENTENCE,
             draft: str = "count") -> dict[str, Any]:
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results=set(refs), asked=WHICH, named=named)
    env.sentence = sentence
    message = build_message(compose_answer([{"kind": draft, "result_refs": refs}], env), thread_id=ctx.thread_id,
                            turn_seq=1, created_at=clock(), trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message")
    return message


def test_the_members_of_a_tag_are_answered_with_their_kinds_and_a_note(ctx, store, clock, fake_ng):
    ref = _tagged(ctx, store, clock, fake_ng)
    message = _message(ctx, store, clock, fake_ng, [ref], [_word("devices", "device")])
    [claim] = message["claims"]
    assert claim["verification"]["passed"], claim
    assert claim["text"] == f"2 objects carrying the tag (vmware vm: 1, netapp volume: 1). {NOT_DEVICES}"
    # the members are listed, each with its kind
    [table] = [block for block in message["blocks"] if block["type"] == "table"]
    assert "kind" in [column["key"] for column in table["config"]["columns"]]
    assert {"dev-vm", "dev-vol"} <= {cell.get("text") if isinstance(cell, dict) else cell
                                     for row in table["config"]["rows_inline"] for cell in row}


def test_a_tag_whose_members_include_the_kind_asked_needs_no_note(ctx, store, clock, fake_ng):
    members = MEMBERS + [{"item_id": "dev-1", "label": "arr-1", "hw_type": "netapp", "subsystem": "device",
                          "class": "storage"}]
    ref = _tagged(ctx, store, clock, fake_ng, members)
    [claim] = _message(ctx, store, clock, fake_ng, [ref], [_word("devices", "device")])["claims"]
    assert claim["verification"]["passed"] and "not as devices" not in claim["text"]


def test_counterexample_a_kind_word_that_is_no_generic_one_still_needs_its_kind_among_a_tags_members(
        ctx, store, clock, fake_ng):
    ref = _tagged(ctx, store, clock, fake_ng)
    [claim] = _message(ctx, store, clock, fake_ng, [ref], [_word("hosts", "host")],
                       sentence="Which hosts are tagged development?")["claims"]
    assert not claim["verification"]["passed"]
    assert claim["text"].endswith("the objects read are not the requested Host.")


def test_counterexample_a_kind_word_over_another_read_is_still_refused(ctx, store, clock, fake_ng):
    now = clock()
    rows = [{"item_id": "vm-1", "name": "dev-vm", "platform": "vmware", "kind": "vm"}]
    made = Result(ref=store.allocate_ref(ctx, "r"), tool="list_objects", recipe=Recipe(tool="list_objects", args={}),
                  subject=Subject(scope={"platform": "vmware", "kind": "vm"}), shape="rows", columns=[],
                  row_count=1, summary={}, window=None, complete=True, freshness=Freshness(read_at=now),
                  data=pending_data(now), created_at=now)
    kept = store.put_result(ctx, made, {"rows": rows})
    [claim] = _message(ctx, store, clock, fake_ng, [kept.ref], [_word("devices", "device")],
                       sentence="What devices are there?")["claims"]
    assert not claim["verification"]["passed"]
    assert claim["text"].endswith("the objects read are not the requested Device.")
