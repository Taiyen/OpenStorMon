"""The map estate of the membership tests, and a small NG whose relations, values and maps are read from its objects."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.testing import StaticCatalog, tool_ctx
from pyxbotagent.tools import identity
from pyxbotagent.tools.registry import call_tool, load_tool_modules
from tests.xbot_map_membership.conftest import ask, compose, estate, labelled, run, tools  # noqa: F401


@pytest.fixture
def metadata_cache(clock):
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    yield cache
    identity.use_metadata_cache(None)


@pytest.fixture
def related(ctx, store, clock, metadata_cache):
    """aggregate_related against a world, as the chat calls it; the outcome whether it answered or refused."""
    load_tool_modules()

    def call(world, args: dict[str, Any], *, sentence: str | None = None):
        outcome = call_tool("aggregate_related", tool_ctx(call=ctx, sentence=sentence, catalog=StaticCatalog(),
                                                          clock=clock), store, world, args)
        schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
        return outcome
    return call


@pytest.fixture
def drafted(ctx, store, clock):
    """The claims composed over fresh results of a world, as a turn would end."""
    def claims(world, *drafts: dict[str, Any]) -> list[dict[str, Any]]:
        fresh = {ref for draft in drafts for ref in draft.get("result_refs") or []}
        env = ComposeEnv(ctx=ctx, store=store, ng=world, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                         fresh_results=fresh)
        message = build_message(compose_answer(list(drafts), env), thread_id=ctx.thread_id, turn_seq=1,
                                created_at=clock(), trace=[], usage=None, turn_ms=0)
        problems = schemas.errors(message, "message")
        assert not problems, problems
        return message["claims"]
    return claims
