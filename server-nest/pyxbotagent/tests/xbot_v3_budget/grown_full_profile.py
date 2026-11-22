"""A pytest plugin that grows the full profile's instructions past what a 64k model holds, in every test."""

from __future__ import annotations

import pytest

GROWN_BY_WORDS = 8_000


def grown(instructions: str) -> str:
    return instructions + "\n" + " ".join(["guidance"] * GROWN_BY_WORDS)


@pytest.fixture(autouse=True)
def full_profile_past_64k(monkeypatch):
    from pyxbotagent.agent import prompt

    monkeypatch.setattr(prompt, "INSTRUCTIONS", grown(prompt.INSTRUCTIONS))
