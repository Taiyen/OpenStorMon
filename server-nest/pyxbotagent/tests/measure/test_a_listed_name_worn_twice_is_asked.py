"""A row of a listing proves which object it is, never that no other object wears its name. When a later sentence
names a listed object by a name two objects wear ('Switch01' twice), a read of that row is refused before anything
is read: both become candidates of one question. A name worn once, a sentence that does not say the name, and a read
about every wearer change nothing."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.core.refs import ObjectRef, Origin, Parent
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, tool_ctx
from pyxbotagent.tools import identity, measure  # noqa: F401  (registers the tools)
from pyxbotagent.tools.registry import REGISTRY
from pyxbotagent.testing.ng_rows import search_parents

CONFIGURATION = "exporter/configuration"
NAME = "Switch01"
SWITCHES = {"sw-a": ("fgt-a", "FGT-Branch"), "sw-b": ("fgt-b", "FGT-HQ")}


def _architecture(ng) -> None:
    ng.add("GET", "architecture/classes", response=[{"class": "lan", "label": "LAN", "active": True}])
    ng.add("GET", "architecture/class/lan/hw_types", response=[{"hw_type": "fortiswitch", "label": "FortiSwitch"}])
    ng.add("GET", "architecture/class/lan/hw_type/fortiswitch/subsystems",
           response=[{"subsystem": "device", "label": "FortiSwitch"}])
    ng.add("GET", "exporter/v1/props/fortiswitch/device",
           response=[{"property_name": "os_version", "label": "OS Version"}])


def _row(item_id: str) -> dict[str, Any]:
    parent_id, parent = SWITCHES[item_id]
    return {"item_id": item_id, "label": NAME, "hw_type": "fortiswitch", "class": "lan", "subsystem": "device",
            **search_parents(parent, parent_id, kind="device", platform="fortigate")}


def _search(ng, *item_ids: str) -> None:
    rows = [_row(one) for one in item_ids]
    ng.add("GET", "architecture/search", params={"search": NAME, "limit": identity.SEARCH_READ},
           response={"metadata": {"start": 0, "end": 199, "max": max(len(rows) - 1, 0), "page": 0}, "items": rows})


def _configured(ng, *item_ids: str) -> None:
    cell = {"raw": "7.4", "value": "7.4", "unit": None, "type": "string", "label": "OS Version"}
    ng.add("POST", CONFIGURATION, body={"uuids": list(item_ids), "typed": True, "properties": ["os_version"]},
           response=[{"item_id": one, "label": NAME, "hw_type": "fortiswitch", "subsystem": "device",
                      "parent": None, "configuration": {"os_version": cell}} for one in item_ids])


def _listed(store, ctx, item_id: str) -> str:
    parent_id, parent = SWITCHES[item_id]
    ref = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=item_id, class_="lan", platform="fortiswitch",
                    kind="device", name=NAME, parent=Parent(item_id=parent_id, name=parent, kind="device"),
                    verified_by="listing", verified_at=SAMPLE_NOW_MS, status="determined", candidates_found=1,
                    origin=Origin(turn_seq=1, how="listed", phrase=None, from_ref=None, matched_words=None))
    store.put_object_ref(ctx, ref)
    return ref.ref


@pytest.fixture
def read(ctx, store, fake_ng, clock):
    _architecture(fake_ng)

    def call(refs: list[str], sentence: str):
        subject = {"object_ref": refs[0]} if len(refs) == 1 else {"object_refs": refs}
        outcome = REGISTRY.call("read_properties", tool_ctx(call=ctx, sentence=sentence, catalog=StaticCatalog(),
                                                            clock=clock), store, fake_ng,
                                {"subject": subject, "properties": ["OS Version"]})
        schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
        return outcome

    return call


def _searched(fake_ng) -> list[str]:
    return [path for method, path, _payload in fake_ng.requests if path == "architecture/search"]


def _compose(ctx, store, clock, draft: dict[str, Any], fresh: set[str]) -> dict[str, Any]:
    env = ComposeEnv(ctx=ctx, store=store, ng=None, clock=clock, turn_seq=1, catalog=StaticCatalog(), refusals=[],
                     fresh_results=fresh)
    message = build_message(compose_answer([draft], env), thread_id=ctx.thread_id, turn_seq=1, created_at=clock(),
                            trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message"), schemas.errors(message, "message")
    return message


def _property(ref: str, result: str) -> dict[str, Any]:
    return {"kind": "property", "subject": {"object_refs": [ref], "selection_ref": None}, "result_refs": [result],
            "row": {"object_ref": ref}, "property": "os_version"}


def test_a_listed_row_named_by_a_name_two_objects_wear_is_asked_about(read, store, ctx, fake_ng, clock):
    first, second = _listed(store, ctx, "sw-a"), _listed(store, ctx, "sw-b")
    _search(fake_ng, "sw-a", "sw-b")
    outcome = read([first], "how many ports i have under Switch01")
    assert outcome.refusal_code == "ambiguous_subject"
    assert outcome.refusal.message.startswith(f"More than one object wears the name {NAME}")
    assert sorted(outcome.refusal.detail["object_refs"]) == sorted([first, second])
    assert not [path for _method, path, _payload in fake_ng.requests if path == CONFIGURATION]
    for ref in (first, second):
        held = store.get_object_ref(ctx, ref)
        assert (held.status, held.candidates_found, held.origin.how, held.origin.phrase) == (
            "candidate", 2, "named", NAME)
    # the question the model drafts for the one it read offers both
    question = {"kind": "question", "result_refs": [], "question": {
        "text": "Which one?", "why": "ambiguous_object", "allow_free_text": True, "options": [{"object_ref": first}]}}
    [claim] = _compose(ctx, store, clock, question, set())["claims"]
    assert claim["kind"] == "question"
    assert sorted(option["object_ref"] for option in claim["options"]) == sorted([first, second])


def test_counterpart_a_listed_name_worn_once_stays_the_one(read, store, ctx, fake_ng, clock):
    only = _listed(store, ctx, "sw-a")
    _search(fake_ng, "sw-a")
    _configured(fake_ng, "sw-a")
    answer = read([only], "what OS runs on Switch01").answer
    held = store.get_object_ref(ctx, only)
    assert (held.status, held.candidates_found) == ("determined", 1)
    result = answer.refs_out.result_ref
    [claim] = _compose(ctx, store, clock, _property(only, result), {result})["claims"]
    assert claim["kind"] == "property" and claim["value"] == "7.4"


def test_counterpart_a_sentence_that_does_not_say_the_name_reads_the_row(read, store, ctx, fake_ng):
    first, _second = _listed(store, ctx, "sw-a"), _listed(store, ctx, "sw-b")
    _configured(fake_ng, "sw-a")
    assert read([first], "and what OS runs on the first one?").ok
    assert _searched(fake_ng) == []
    assert store.get_object_ref(ctx, first).status == "determined"


def test_counterpart_a_read_about_every_object_wearing_the_name_chooses_none(read, store, ctx, fake_ng):
    first, second = _listed(store, ctx, "sw-a"), _listed(store, ctx, "sw-b")
    _search(fake_ng, "sw-a", "sw-b")
    _configured(fake_ng, "sw-a", "sw-b")
    assert read([first, second], "what OS runs on both Switch01").ok
    assert [store.get_object_ref(ctx, ref).status for ref in (first, second)] == ["determined", "determined"]


def test_counterpart_a_name_read_in_part_is_settled_by_ngs_exact_read(read, store, ctx, fake_ng):
    only = _listed(store, ctx, "sw-a")
    # NG matched 976 names containing the words and 1 was read; its exact read of the name answers that one
    fake_ng.add("GET", "architecture/search", params={"search": NAME, "limit": identity.SEARCH_READ},
                response={"metadata": {"start": 0, "end": 199, "max": 975, "page": 0}, "items": [_row("sw-a")]})
    fake_ng.add("POST", "architecture/items", body={"subject": {"names": [NAME]}, "page": 1, "limit": 50},
                response={"count": 1, "items": [_row("sw-a")]})
    _configured(fake_ng, "sw-a")
    assert read([only], "what OS runs on Switch01").ok
    assert store.get_object_ref(ctx, only).status == "determined"
