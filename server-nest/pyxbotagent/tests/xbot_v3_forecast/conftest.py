"""A stand-in installation for the forecast tests: storage pools and VMware datastores; every name is a placeholder."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, tool_ctx, turn_world
from pyxbotagent.tools import identity, state
from pyxbotagent.tools.registry import Registry, call_tool
from tests.xbot_v3_forecast.forecastworld import CLASS_OF, record_estate


@pytest.fixture(autouse=True)
def metadata_cache(clock) -> NgMetadataCache:
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    yield cache
    identity.use_metadata_cache(None)


@pytest.fixture
def estate(fake_ng):
    record_estate(fake_ng)
    return fake_ng


@pytest.fixture
def ng_definitions(fake_ng, clock, tctx, metadata_cache):
    """This installation's definitions in place of the shared world's."""
    record_estate(fake_ng)
    identity.ng_metadata(tctx, fake_ng).all_kinds()
    yield metadata_cache


@pytest.fixture
def world() -> turn_world.World:
    """Only the real tools a test registers, never the shared world's stand-ins."""
    held = turn_world.World()
    held.registry = Registry()
    held.registry.tool("capacity_forecast")(state.capacity_forecast)
    held.registry.tool("search_objects")(identity.search_objects)
    return held


@pytest.fixture
def put_object(store, ctx):
    def put(item_id: str, name: str, *, platform: str, kind: str) -> str:
        ref = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=item_id, class_=CLASS_OF.get(platform),
                        platform=platform, kind=kind, name=name, verified_by="search", verified_at=SAMPLE_NOW_MS,
                        status="determined", candidates_found=1,
                        origin=Origin(turn_seq=1, how="named", phrase=name, from_ref=None, matched_words=None))
        store.put_object_ref(ctx, ref)
        return ref.ref

    return put


@pytest.fixture
def run(ctx, store, fake_ng, clock):
    def call(args: dict[str, Any], *, sentence: str | None = None):
        outcome = call_tool("capacity_forecast", tool_ctx(call=ctx, sentence=sentence, catalog=StaticCatalog(),
                                                          clock=clock), store, fake_ng, args)
        schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
        return outcome

    return call


@pytest.fixture
def stored(store, ctx):
    def read(ref: str):
        return store.get_result(ctx, ref), store.read_result_data(ctx, ref)

    return read


@pytest.fixture
def compose(ctx, store, clock):
    def claims(*drafts: dict[str, Any]) -> list[dict[str, Any]]:
        for draft in drafts:
            schemas.validate(draft, "claim#/$defs/ClaimDraft")
        env = ComposeEnv(ctx=ctx, store=store, ng=None, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                         fresh_results={one.ref for one in store.list_results(ctx)})
        message = build_message(compose_answer(list(drafts), env), thread_id=ctx.thread_id, turn_seq=1,
                                created_at=clock(), trace=[], usage=None, turn_ms=0)
        assert not schemas.errors(message, "message")
        for claim in message["claims"]:
            print(f"{claim['kind']}: {claim['text']}")  # shown when a test fails
        return message["claims"]

    return claims
