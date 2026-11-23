"""Shared fixtures of the adapter tests."""
from __future__ import annotations

import pytest

from pyxbotagent.adapters import profiles


@pytest.fixture
def openai_strict_on(monkeypatch):
    """OpenAI asked with compose_answer in its strict form. The chat keeps it off (see profiles, strict_tools), but
    the strict road stays built and is tested with the switch on."""
    monkeypatch.setitem(profiles._SHAPE_OF_PROVIDER["openai"], "strict_tools", True)
