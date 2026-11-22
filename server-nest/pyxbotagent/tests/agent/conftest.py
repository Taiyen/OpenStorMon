"""The agent tests run every test in the stand-in world's NG definitions. The world itself, its stand-in tools, the
scripted model and the turn fixture are shared from tests/conftest.py (pyxbotagent.testing.turn_world)."""

from __future__ import annotations

import pytest


@pytest.fixture(autouse=True)
def ng_definitions(ng_definitions):
    # fresh metadata cache per test, so no test sees what another one cached
    return ng_definitions
