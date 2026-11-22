"""A fresh, cold NG metadata cache per test, so one test's cached labels never leak into another."""

from __future__ import annotations

import pytest

from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.tools import identity


@pytest.fixture(autouse=True)
def metadata_cache(clock) -> NgMetadataCache:
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    yield cache
    identity.use_metadata_cache(None)
