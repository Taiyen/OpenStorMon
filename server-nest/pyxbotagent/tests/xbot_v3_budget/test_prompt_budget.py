"""Prompt size: compact-v1, the offline profile, fits 64k; the full profile is held only to its model's context."""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path

import pytest

from pyxbotagent.adapters import choose_model, fit
from pyxbotagent.agent import prompt
from pyxbotagent.compose import COMPOSED_KINDS
from tests.adapters.test_request_fits_the_context import (ANSWERED, COMPOSED, GPT, LOOKED_UP, Service, ollama,
                                                          refused_for_size, served, the_chats_first_request,
                                                          whole_turn)
from tests.xbot_v3_budget.grown_full_profile import grown

ROOT = Path(__file__).resolve().parents[2]
OFFLINE = "qwen3.5:9b-ctx64k"
OFFLINE_CONTEXT = 65_536


@pytest.fixture(autouse=True)
def fresh_counts():
    fit.forget_counts()
    yield
    fit.forget_counts()


@pytest.fixture
def full_profile_past_64k(monkeypatch):
    monkeypatch.setattr(prompt, "INSTRUCTIONS", grown(prompt.INSTRUCTIONS))


def first_system_message(body: dict) -> str:
    return body["messages"][0]["content"]


def test_the_compact_first_request_and_the_models_answer_fit_a_64k_offline_model():
    choice = choose_model(ollama(OFFLINE))
    _, first = the_chats_first_request(choice, profile="compact-v1")
    assert first + choice.limit("max_output_tokens") <= OFFLINE_CONTEXT


def test_an_offline_turn_with_the_compact_profile_on_a_64k_server_reaches_the_model(clock, store, fake_ng):
    service = Service(LOOKED_UP, ANSWERED, then=COMPOSED, running=served(OFFLINE_CONTEXT, OFFLINE))
    message = whole_turn(clock, store, fake_ng, ollama(OFFLINE), service, "turn-offline-64k-1", profile="compact-v1")
    assert refused_for_size(message) == [] and len(service.bodies) > 2
    assert first_system_message(service.bodies[2]) == prompt.instructions(COMPOSED_KINDS, profile="compact-v1")


def test_a_full_profile_past_64k_is_still_refused_by_a_64k_server_before_anything_is_sent(
        full_profile_past_64k, clock, store, fake_ng):
    choice = choose_model(ollama(OFFLINE))
    _, first = the_chats_first_request(choice)
    assert first + choice.limit("max_output_tokens") > OFFLINE_CONTEXT
    service = Service(LOOKED_UP, ANSWERED, then=COMPOSED, running=served(OFFLINE_CONTEXT, OFFLINE))
    said = refused_for_size(whole_turn(clock, store, fake_ng, ollama(OFFLINE), service, "turn-offline-full-1"))
    assert said and f"{OFFLINE_CONTEXT:,}" in said[0] and f"{first:,}" in said[0]
    assert "Nothing was cut off" in said[0] and "num_ctx" in said[0]
    assert len(service.bodies) == 2


def test_a_full_profile_past_64k_is_sent_whole_to_gpt41(full_profile_past_64k, clock, store, fake_ng):
    choice = choose_model(GPT)
    _, first = the_chats_first_request(choice)
    assert first > OFFLINE_CONTEXT
    service = Service(LOOKED_UP, ANSWERED, then=COMPOSED)
    message = whole_turn(clock, store, fake_ng, GPT, service, "turn-gpt-grown-1")
    assert refused_for_size(message) == [] and len(service.bodies) > 2
    assert first_system_message(service.bodies[2]) == prompt.instructions(COMPOSED_KINDS)


def test_no_context_fit_test_holds_the_full_profile_to_64k():
    # the whole fit-test file runs again in its own process with the full instructions grown past a 64k model
    run = subprocess.run([sys.executable, "-m", "pytest", "-q", "-p", "no:cacheprovider",
                          "-p", "tests.xbot_v3_budget.grown_full_profile",
                          "tests/adapters/test_request_fits_the_context.py"],
                         cwd=ROOT, capture_output=True, text=True, timeout=600)
    failed = [line for line in run.stdout.splitlines() if line.startswith(("FAILED", "ERROR"))]
    assert run.returncode == 0, failed or run.stdout[-2000:] + run.stderr[-2000:]
