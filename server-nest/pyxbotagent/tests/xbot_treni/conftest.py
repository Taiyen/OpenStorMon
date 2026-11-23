"""A fresh NG metadata cache per test, so the process-wide cache is left alone."""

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
