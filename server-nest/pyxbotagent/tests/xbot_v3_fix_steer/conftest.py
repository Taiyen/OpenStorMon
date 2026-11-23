"""The lab's E-series array and its ESXi hosts with their VMs' power states, under a scripted model; all made up."""

from __future__ import annotations

from typing import Any, Callable

import pytest

from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.agent.runner import held_names, run_turn
from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.compose import ComposeEnv, compose_answer, coverage_gaps
from pyxbotagent.compose.base import SeenRefusal
from pyxbotagent.core.envelope import RefsOut, ToolAnswer
from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.testing import StaticCatalog, ask_request, credentials, tool_ctx, turn_world
from pyxbotagent.tools import identity, related_aggregate
from pyxbotagent.tools import relations as relations_tools
from pyxbotagent.tools import sets as set_tools
from pyxbotagent.tools.registry import Registry, call_tool
from tests.xbot_map_membership import conftest as maps
from tests.xbot_state_condition import conftest as states
from tests.xbot_state_condition.conftest import signed_catalog  # noqa: F401


def _found(tctx, store, item_id: str, name: str, class_: str, platform: str, kind: str, query: str) -> Any:
    obj = ObjectRef(ref=store.allocate_ref(tctx.call, "o"), item_id=item_id, class_=class_, platform=platform,
                    kind=kind, name=name, verified_by="search", verified_at=tctx.now_ms(), status="determined",
                    candidates_found=1, origin=Origin(turn_seq=tctx.call.turn_seq, how="named", phrase=query))
    store.put_object_ref(tctx.call, obj)
    return obj.summary()


def _search_answer(query: str, summaries: list[Any], **summary: Any) -> ToolAnswer:
    return ToolAnswer(tool="search_objects", refs_out=RefsOut(object_refs=summaries),
                      summary={"query": query, "candidates_found": len(summaries), **summary},
                      extras={"candidates": [one.to_json() for one in summaries], "same_name_groups": []})


def _asking(runtime, registry: Registry) -> Callable[..., tuple[dict[str, Any], ScriptedAdapter]]:
    counter = {"n": 0}

    def call(message: str, steps: list[Any]):
        counter["n"] += 1
        adapter = ScriptedAdapter(steps, language="en")
        request = ask_request(message, credentials=credentials(model=turn_world.model_config()),
                              turn_token=f"turn-{counter['n']}")
        answer = run_turn(request, runtime, adapter_factory=lambda choice: adapter, registry=registry, environ={})
        return answer, adapter

    return call


@pytest.fixture
def array(fake_ng, store, ctx) -> maps.Estate:
    return maps.Estate(fake_ng, store, ctx)


@pytest.fixture
def array_labelled(fake_ng, clock, ctx, array):
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    array.labels()
    identity.ng_metadata(tool_ctx(call=ctx, clock=clock), fake_ng).all_kinds()
    yield cache
    identity.use_metadata_cache(None)


@pytest.fixture
def ask_array(runtime, array_labelled):
    """A turn over the array: the real listing and relations, and a search that misses a name outside its scope."""
    registry = Registry()

    @registry.tool("search_objects")
    def search_objects(tctx, store, ng, args):
        query = args["query"]
        found = [item_id for item_id, one in maps.OBJECTS.items() if one[0] == query]
        scope = args.get("scope") or {}
        if scope.get("kind") and found and all(maps.OBJECTS[one][2] != scope["kind"] for one in found):
            # the name is worn outside the scope asked, so nothing is listed
            return _search_answer(query, [], listed=0, candidates_found=len(found),
                                  scope_name_miss={"scope": scope, "name_query": query})
        summaries = []
        for item_id in found:
            name, platform, kind, _parent = maps.OBJECTS[item_id]
            summaries.append(_found(tctx, store, item_id, name, maps.CLASS_OF[platform], platform, kind, query))
        return _search_answer(query, summaries, listed=len(summaries))

    registry.tool("list_objects")(identity.list_objects)
    registry.tool("relations")(relations_tools.relations)
    return _asking(runtime, registry)


@pytest.fixture
def run_array(ctx, store, fake_ng, clock, array_labelled):
    """A tool called over the array the way the service calls it."""
    def call(name: str, args: dict[str, Any], *, sentence: str | None = None):
        return call_tool(name, tool_ctx(call=ctx, sentence=sentence, catalog=StaticCatalog(), clock=clock), store,
                         fake_ng, args)
    return call


@pytest.fixture
def gaps_over_array(ctx, store, fake_ng, clock, array_labelled):
    """The answer check of drafts over fresh results, with the words of the sentence read as the turn reads them."""
    def check(sentence: str, drafts: list[dict[str, Any]], asked: list[dict[str, Any]], refused: tuple[Any, ...] = ()):
        fresh = {ref for draft in drafts for ref in draft.get("result_refs") or []}
        tctx = tool_ctx(call=ctx, sentence=sentence, catalog=StaticCatalog(), clock=clock)
        seen = [SeenRefusal.of(one.tool, one.refusal.code, one.refusal.message, refs=one.refs_in,
                               detail=one.refusal.detail) for one in refused]
        env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                         fresh_results=fresh, asked=asked, sentence=sentence, refusals=seen,
                         named=list(identity.asked_scope(tctx, leave_out=held_names(tctx, store, fresh))))
        composed = compose_answer(list(drafts), env)
        return env, composed, coverage_gaps(composed, env)
    return check


@pytest.fixture
def hosts(fake_ng) -> states.Estate:
    return states.Estate(fake_ng)


@pytest.fixture
def hosts_labelled(fake_ng, clock, ctx, hosts, signed_catalog):  # noqa: F811
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    hosts.labels()
    identity.ng_metadata(tool_ctx(call=ctx, catalog=signed_catalog, clock=clock), fake_ng).all_kinds()
    yield cache
    identity.use_metadata_cache(None)


@pytest.fixture
def ask_hosts(runtime, hosts_labelled):
    """A turn over the hosts: the real relations, narrowing and figures per parent, and a search by whole name."""
    registry = Registry()

    @registry.tool("search_objects")
    def search_objects(tctx, store, ng, args):
        summaries = [_found(tctx, store, host_id, one[0], "virtualization", one[1], one[2], args["query"])
                     for host_id, one in states.HOSTS.items() if one[0] == args["query"]]
        return _search_answer(args["query"], summaries, listed=len(summaries))

    registry.tool("relations")(relations_tools.relations)
    registry.tool("narrow_selection")(set_tools.narrow_selection)
    registry.tool("aggregate_related")(related_aggregate.aggregate_related)
    return _asking(runtime, registry)
