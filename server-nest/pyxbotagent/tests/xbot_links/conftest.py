from __future__ import annotations

import pytest

from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.tools import identity


@pytest.fixture(autouse=True)
def own_metadata(clock):
    identity.use_metadata_cache(NgMetadataCache(clock=clock))
    yield
    identity.use_metadata_cache(None)
