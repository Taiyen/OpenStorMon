"""A name the model searches together with the word of the kind its scope asks ('drive 1.3' in a scope of Drives)
is the object of that kind named by the rest ('1.3'), looked up when nothing wears the whole query (4 Oct: "Nothing
under Drive 1 matches 'drive 1.3'" although the array's drive 1.3 was listed a call later)."""

from __future__ import annotations

from typing import Any

from pyxbotagent.core import schemas
from pyxbotagent.testing import StaticCatalog, tool_ctx
from pyxbotagent.tools import identity
from pyxbotagent.tools.registry import call_tool
from pyxbotagent.testing.ng_rows import search_parents

DRIVE = {"item_id": "d-13", "label": "1.3", "hw_type": "nimble", "class": "storage", "subsystem": "drive",
         **search_parents("NIMBLE-AF40-PROD01", "arr-1", kind="array")}


def _estate(fake_ng, *, found: dict[str, list[dict[str, Any]]]) -> None:
    fake_ng.add("GET", "architecture/classes", response=[{"class": "storage", "label": "Storage", "active": True}])
    fake_ng.add("GET", "architecture/class/storage/hw_types", response=[{"hw_type": "nimble", "label": "HPE Nimble"}])
    fake_ng.add("GET", "architecture/class/storage/hw_type/nimble/subsystems",
                response=[{"subsystem": "array", "label": "Array"}, {"subsystem": "drive", "label": "Drive"}])
    for query, rows in found.items():
        fake_ng.add("GET", "architecture/search", params={"search": query, "limit": identity.SEARCH_READ},
                    response={"metadata": {"start": 0, "end": 199, "max": max(len(rows) - 1, 0), "page": 0},
                              "items": rows})


def _search(ctx, store, fake_ng, clock, query: str):
    outcome = call_tool("search_objects", tool_ctx(call=ctx, catalog=StaticCatalog(), clock=clock,
                                                   sentence=f"how many media errors does {query} have?"),
                        store, fake_ng, {"query": query, "scope": {"kind": "drive", "platform": "nimble"}})
    schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
    assert outcome.ok, outcome.to_json()
    return outcome.answer


def test_the_kind_word_before_a_name_is_left_out_when_nothing_wears_the_whole_query(ctx, store, fake_ng, clock):
    _estate(fake_ng, found={"drive 1.3": [], "1.3": [DRIVE]})
    answer = _search(ctx, store, fake_ng, clock, "drive 1.3")
    [obj] = answer.refs_out.object_refs
    assert store.get_object_ref(ctx, obj.ref).item_id == "d-13"
    assert any("the name '1.3' was looked up" in note for note in answer.notes or [])


def test_counterexample_an_object_wearing_the_whole_query_is_found_as_asked(ctx, store, fake_ng, clock):
    whole = {**DRIVE, "item_id": "d-x", "label": "drive 1.3"}
    _estate(fake_ng, found={"drive 1.3": [whole]})
    answer = _search(ctx, store, fake_ng, clock, "drive 1.3")
    [obj] = answer.refs_out.object_refs
    assert store.get_object_ref(ctx, obj.ref).item_id == "d-x"
    assert not any("was looked up" in note for note in answer.notes or [])
