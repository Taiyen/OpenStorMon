"""Unknown words do not establish object identity; an explicit name can still be resolved from NG.
A manual refusal needs no forced identity lookup, and model instructions never reach the person."""

from __future__ import annotations

import json
from typing import Any

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.docs import NO_PASSAGE
from pyxbotagent.tools import docs as docs_tool
from pyxbotagent.tools import identity
from pyxbotagent.tools.registry import Registry
from pyxbotagent.testing.ng_rows import search_parents

NO_PASSAGE_SAID = NO_PASSAGE.rstrip(".")


@pytest.fixture
def tools(world) -> Registry:
    # the manual and NG's own name search, in place of the world's stand-ins
    world.registry = Registry()
    docs_tool.register(world.registry)
    world.registry.tool("search_objects")(identity.search_objects)
    return world.registry


def _search(fake_ng, query: str, *rows: dict[str, Any]) -> None:
    fake_ng.add("GET", "architecture/search", params={"search": query, "limit": identity.SEARCH_READ},
                response={"metadata": {"start": 0, "end": 199, "max": max(len(rows) - 1, 0), "page": 0},
                          "items": list(rows)})


def _nothing_near(fake_ng, query: str) -> None:
    """NG's reads of names close to one nothing wears, each answering no row."""
    for part in identity.near_pieces(query):
        fake_ng.add("GET", "architecture/search",
                    params={"search": part, "name_op": "contains", "limit": identity.SEARCH_READ},
                    response={"metadata": {"start": 0, "end": 199, "max": 0, "page": 0, "total": 0,
                                           "limit": identity.SEARCH_READ,
                                           "name_filter": {"version": 1, "op": "contains", "value": part}},
                              "items": []})


def _vm(item_id: str, name: str) -> dict[str, Any]:
    return {"item_id": item_id, "label": name, "hw_type": "vmware", "class": "virtualization", "subsystem": "vm",
            **search_parents("esx-a")}


def _no_passage(ref: str):
    return tool_calls(("compose_answer", {"claims": [{"kind": "unavailable", "result_refs": [ref],
                                                       "unavailable_reason": "unsupported"}]}))


def _told(model, call: int) -> dict[str, Any]:
    """The answer the model read right before its call number `call` (from 1)."""
    return json.loads(model.requests[call - 1]["messages"][-1]["content"])


def _shown(message: dict[str, Any]) -> str:
    """What the person reads: the blocks' text, never the claims' checks."""
    return json.dumps(message["blocks"]).lower()


@pytest.mark.parametrize("word", ["qasar", "2kts"])
def test_an_explicit_name_after_a_docs_miss_is_answered_only_from_the_name_lookup(turn, tools, fake_ng, word):
    _search(fake_ng, word, _vm(f"vm-{word}", word))
    query = f"What is the object named {word}?"
    message, model = turn(query, [
        tool_calls(("search_docs", {"query": query})),
        tool_calls(("search_objects", {"query": word})),
        tool_calls(("compose_answer", {"claims": [{"kind": "existence", "result_refs": ["r_2"],
                                                   "row": {"position": 0}}]})),
    ])
    assert len(model.requests) == 3
    assert _told(model, 2)["summary"]["unknown_words"] == [word]
    assert not any("put its drafts right" in step["summary"] for step in message["trace"])
    [claim] = message["claims"]
    assert claim["kind"] == "existence" and claim["verification"]["passed"]
    assert claim["source"]["result_refs"] == ["r_2"] and claim["source"]["tool"] == "search_objects"
    assert word in claim["text"] and NO_PASSAGE_SAID.lower() not in _shown(message)


@pytest.mark.parametrize("word", ["qasar", "2kts"])
def test_an_unknown_word_needs_no_name_lookup_and_no_model_note_is_shown(turn, tools, fake_ng, word):
    message, model = turn(f"What is {word}?", [
        tool_calls(("search_docs", {"query": f"What is {word}?"})),
        _no_passage("r_1"),
    ])
    assert len(model.requests) == 2 and not fake_ng.requests
    assert _told(model, 2)["summary"]["unknown_words"] == [word]
    assert not any("put its drafts right" in step["summary"] for step in message["trace"])
    [claim] = message["claims"]
    assert claim["kind"] == "unavailable" and claim["verification"]["passed"]
    assert claim["source"]["result_refs"] == [_told(model, 2)["refs_out"]["result_ref"]] == ["r_1"]
    assert NO_PASSAGE_SAID in claim["text"]
    shown = _shown(message)
    assert NO_PASSAGE_SAID.lower() in shown
    assert not any(note in shown for note in ("search_objects", "r-reason-code", "never uses", "put it right"))


def test_counterexample_an_explicit_name_lookup_may_still_precede_the_manuals_refusal(turn, tools, fake_ng):
    _search(fake_ng, "qasar")
    _nothing_near(fake_ng, "qasar")
    query = "What is the object named qasar?"
    message, model = turn(query, [
        tool_calls(("search_docs", {"query": query})),
        tool_calls(("search_objects", {"query": "qasar"})),
        _no_passage("r_1"),
    ])
    # A genuine identity attempt does not invalidate the separate manual result.
    assert len(model.requests) == 3
    assert not any("put its drafts right" in step["summary"] for step in message["trace"])
    unavailable = [one for one in message["claims"] if one["kind"] == "unavailable"]
    assert unavailable and all(one["verification"]["passed"] for one in unavailable)
