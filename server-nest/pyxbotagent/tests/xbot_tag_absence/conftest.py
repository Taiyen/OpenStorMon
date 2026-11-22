"""A small stand-in installation for the tag absence tests, whose every name and id is a placeholder."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.compose.base import SeenRefusal
from pyxbotagent.core import schemas
from pyxbotagent.core.refs import Freshness, Recipe, Result, Subject, pending_data
from pyxbotagent.testing import StaticCatalog, turn_world
from pyxbotagent.tools import identity
from pyxbotagent.tools.registry import Registry


@pytest.fixture
def ng_definitions(fake_ng, clock, tctx):
    """No class, platform or kind of NG is needed here: a cache of the test's own, holding none."""
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    fake_ng.add("GET", "architecture/classes", response=[])
    identity.ng_metadata(tctx, fake_ng).all_kinds()
    yield cache
    identity.use_metadata_cache(None)


@pytest.fixture
def world() -> turn_world.World:
    """A turn's tools are the real ones each test registers, never the shared world's stand-ins."""
    held = turn_world.World()
    held.registry = Registry()
    return held


class Bench:
    """Stored results made by hand, and the composer run over drafts of them."""

    def __init__(self, store, ctx, clock, fake_ng) -> None:
        self.store, self.ctx, self.clock, self.ng = store, ctx, clock, fake_ng
        self.fresh: set[str] = set()

    def result(self, tool: str, rows: list[dict[str, Any]], *, args: dict[str, Any], subject: Subject,
               complete: bool = True) -> Result:
        now = self.clock()
        made = Result(ref=self.store.allocate_ref(self.ctx, "r"), tool=tool, recipe=Recipe(tool=tool, args=args),
                      subject=subject, shape="rows", columns=[], row_count=len(rows), summary={}, window=None,
                      complete=complete, freshness=Freshness(read_at=now), data=pending_data(now), created_at=now)
        kept = self.store.put_result(self.ctx, made, {"rows": rows})
        self.fresh.add(kept.ref)
        return kept

    def compose(self, *drafts: dict[str, Any], refusals: tuple[SeenRefusal, ...] = ()) -> dict[str, Any]:
        env = ComposeEnv(ctx=self.ctx, store=self.store, ng=self.ng, clock=self.clock, turn_seq=1,
                         catalog=StaticCatalog(), fresh_results=set(self.fresh), refusals=list(refusals))
        message = build_message(compose_answer(list(drafts), env), thread_id=self.ctx.thread_id, turn_seq=1,
                                created_at=self.clock(), trace=[], usage=None, turn_ms=0)
        assert not schemas.errors(message, "message")
        return message


@pytest.fixture
def bench(store, ctx, clock, fake_ng) -> Bench:
    return Bench(store, ctx, clock, fake_ng)
