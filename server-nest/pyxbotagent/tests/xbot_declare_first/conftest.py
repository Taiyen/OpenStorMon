"""The switch of the question card for the whole turns of this folder, and what reached the composer."""

from __future__ import annotations

from dataclasses import replace
from typing import Any

import pytest

from pyxbotagent.agent import runner


@pytest.fixture
def declaring(runtime):
    """The default turn of tests/conftest.py with the question card switched on (PYXBOT_AGENT_DECLARE_FIRST=1)."""
    runtime.config = replace(runtime.config, declare_first=True)
    return runtime


@pytest.fixture
def composed_with(monkeypatch) -> list[Any]:
    """What the composer was handed as the card of each answer it composed (None: no card), in order."""
    seen: list[Any] = []
    compose = runner.compose_answer

    def watched(drafts, env):
        seen.append(env.declared)
        return compose(drafts, env)

    monkeypatch.setattr(runner, "compose_answer", watched)
    return seen
