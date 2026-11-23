"""Name operations ("starts with", "ends with", "contains") answer a set, never a question which one; a word that
names both a class and a kind is never read as just one of them silently."""

from __future__ import annotations

import pytest

from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.core.errors import Refusal
from pyxbotagent.core.parts import SET_NOTE
from pyxbotagent.testing import FakeNg, StaticCatalog, tool_ctx
from pyxbotagent.tools import identity
from pyxbotagent.tools.identity import (CheckedScope, NgMetadata, kind_word_also_a_class, read_as_vocabulary,
                                  reading_note)


def _search_answer(rows, *, name_filter=None, total=None):
    metadata = {"start": 0, "end": 199, "page": 0, "total": len(rows) if total is None else total}
    if name_filter is not None:
        metadata["name_filter"] = name_filter
    return {"metadata": metadata, "items": list(rows)}


def _sim_rows(estate):
    return [estate.found("c-1", "SIM - vmware", "vmware", "vm"), estate.found("c-2", "SIMONE", "vmware", "vm")]


def _prefix_search(estate, response):
    estate.ng.add("GET", "architecture/search",
                  params={"search": "SIM", "name_op": "prefix", "limit": identity.SEARCH_READ}, response=response)


def test_starts_with_answers_the_set_ng_confirms_it_matched(estate, store, ctx, clock, words):
    _prefix_search(estate, _search_answer(_sim_rows(estate), name_filter={"version": 1, "op": "prefix",
                                                                           "value": "SIM"}))
    tctx = tool_ctx(call=ctx, sentence="list the objects whose name starts with SIM", catalog=words, clock=clock)
    answer = identity.search_objects(tctx, store, estate.ng, {"query": "SIM", "name_op": "prefix"})
    assert answer.summary["count"] == 2 and answer.summary["name_filter"] == {"asked": "prefix", "applied": "prefix",
                                                                              "confirmed": True}
    assert SET_NOTE not in answer.summary
    assert answer.refs_out.selection_ref and answer.refs_out.result_ref
    assert answer.extras["candidates"] == [] and answer.extras["name_op_used"] == "prefix"
    assert all(one.status == "determined" for one in store.list_object_refs(ctx))  # a set, not candidates


def test_an_ng_that_does_not_confirm_the_operation_is_said_to_have_matched_contains(estate, store, ctx, clock,
                                                                                    words):
    _prefix_search(estate, _search_answer(_sim_rows(estate)))
    tctx = tool_ctx(call=ctx, sentence="containers which start with SIM", catalog=words, clock=clock)
    answer = identity.search_objects(tctx, store, estate.ng, {"query": "SIM", "name_op": "prefix"})
    assert answer.summary["name_filter"] == {"asked": "prefix", "applied": "contains", "confirmed": False}
    assert "did not confirm" in answer.summary[SET_NOTE] and "contains 'SIM'" in answer.summary[SET_NOTE]
    assert answer.extras["name_op_used"] == "contains"
    assert any("never present the list as names that starts with" in note for note in answer.notes)


def test_nothing_starting_so_is_said_as_that(estate, store, ctx, clock, words):
    _prefix_search(estate, _search_answer([], name_filter={"version": 1, "op": "prefix", "value": "SIM"}))
    tctx = tool_ctx(call=ctx, sentence="list objects starting with SIM", catalog=words, clock=clock)
    answer = identity.search_objects(tctx, store, estate.ng, {"query": "SIM", "name_op": "prefix"})
    assert answer.empty is not None
    assert answer.empty.statement == "No object visible to you has a name that starts with 'SIM'."


def test_a_whole_name_is_searched_as_before_and_ng_is_sent_no_name_operation(estate, store, ctx, clock, run):
    estate.search("app01", estate.found("vm-1", "app01", "vmware", "vm"))
    run("search_objects", {"query": "app01"}, sentence="What is app01?")
    asked = [payload for method, path, payload in estate.ng.requests if path == "architecture/search"]
    assert asked and all("name_op" not in (one or {}) for one in asked)


def test_a_name_operation_ng_does_not_know_is_refused(estate, store, ctx, clock, words):
    tctx = tool_ctx(call=ctx, sentence="names like SIM", catalog=words, clock=clock)
    with pytest.raises(Refusal) as refused:
        identity.search_objects(tctx, store, estate.ng, {"query": "SIM", "name_op": "like"})
    assert refused.value.code == "malformed_request"


def _container_estate(ctx, clock) -> NgMetadata:
    ng = FakeNg()
    ng.add("GET", "architecture/classes", response=[{"class": "container", "label": "Container", "active": True}])
    ng.add("GET", "architecture/class/container/hw_types", response=[{"hw_type": "kubernetes",
                                                                        "label": "Kubernetes"}])
    ng.add("GET", "architecture/class/container/hw_type/kubernetes/subsystems",
           response=[{"subsystem": "container", "label": "Container"}, {"subsystem": "pod", "label": "Pod"}])
    return NgMetadata(NgMetadataCache(clock=clock).view(ctx, ng))


def test_a_word_that_names_a_class_and_a_kind_is_read_as_both(ctx, clock):
    meta = _container_estate(ctx, clock)
    tctx = tool_ctx(call=ctx, sentence="get list of containers which starts with SIM", catalog=StaticCatalog(),
                    clock=clock)
    readings = read_as_vocabulary(tctx, meta, "containers", platforms=["kubernetes"])
    assert [(one.as_, one.class_ or one.kind) for one in readings] == [("class", "container"), ("kind", "container")]
    note = reading_note("containers", readings, [])
    assert "names both" in note and "read both" in note and "ask which one is meant" in note


def test_a_word_that_names_only_a_class_is_still_the_class(ctx, clock):
    meta = _container_estate(ctx, clock)
    tctx = tool_ctx(call=ctx, sentence="devices of class container", catalog=StaticCatalog(), clock=clock)
    # no platform named whose kinds would include it, and no catalog word for a kind: only the class
    readings = read_as_vocabulary(tctx, meta, "container")
    assert [one.as_ for one in readings] == ["class"]


def test_a_listing_of_the_kind_says_the_word_also_names_the_class(ctx, clock):
    meta = _container_estate(ctx, clock)
    tctx = tool_ctx(call=ctx, sentence="get list of containers which starts with SIM", catalog=StaticCatalog(),
                    clock=clock)
    checked = CheckedScope(meta=meta, kind="container", platforms=["kubernetes"])
    word, readings = kind_word_also_a_class(tctx, checked)
    assert word == "containers" and {one.as_ for one in readings} == {"class", "kind"}


def test_a_listing_under_a_named_container_or_of_another_kind_has_one_reading(ctx, clock, store):
    from pyxbotagent.core.refs import ObjectRef, Origin

    meta = _container_estate(ctx, clock)
    tctx = tool_ctx(call=ctx, sentence="list the containers of pod web", catalog=StaticCatalog(), clock=clock)
    pod = ObjectRef(ref="o_1", item_id="p-1", platform="kubernetes", kind="pod", name="web", verified_by="search",
                    verified_at=clock(), status="determined", candidates_found=1,
                    origin=Origin(turn_seq=1, how="named", phrase="web"))
    assert kind_word_also_a_class(tctx, CheckedScope(meta=meta, kind="container", platforms=["kubernetes"],
                                                     container=pod)) is None
    pods = tool_ctx(call=ctx, sentence="list the pods", catalog=StaticCatalog(), clock=clock)
    assert kind_word_also_a_class(pods, CheckedScope(meta=meta, kind="pod", platforms=["kubernetes"])) is None


def test_a_measure_word_before_the_name_narrows_nothing_and_is_not_said_to_name_nothing(estate, store, ctx, clock):
    _prefix_search(estate, _search_answer(_sim_rows(estate), name_filter={"version": 1, "op": "prefix",
                                                                           "value": "SIM"}))
    catalog = StaticCatalog(measure_words={"cpu": ("cpu_utilization", "cpu_consumption")})
    tctx = tool_ctx(call=ctx, sentence="list the cpu hogs whose name starts with SIM", catalog=catalog, clock=clock)
    assert [one.as_ for one in read_as_vocabulary(tctx, None, "cpu")] == ["measure"]
    answer = identity.search_objects(tctx, store, estate.ng, {"query": "SIM", "name_op": "prefix"})
    assert answer.summary["count"] == 2
    assert SET_NOTE not in answer.summary and "read_as" not in answer.summary
    assert not any("belongs to" in note for note in answer.notes)
