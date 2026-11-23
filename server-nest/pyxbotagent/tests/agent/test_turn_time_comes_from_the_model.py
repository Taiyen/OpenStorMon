"""A turn's time limit comes from its model's profile, each turn gets its own limit, and Nest waits longer than the
longest turn any profile may ask for. Local (Ollama) models get more time, and the person is told it's slower."""

from __future__ import annotations

import time
from pathlib import Path
from typing import Any

import pytest

from pyxbotagent.adapters import choose_model, profiles
from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent import runner
from pyxbotagent.agent.loop import ANSWER_RESERVE_S, LoopLimits, run_loop
from pyxbotagent.agent.turns import COMMIT_GRACE_S, LONGEST_TURN_S, TurnBook, TurnWatch, following
from pyxbotagent.core.context import ModelConfig
from pyxbotagent.core.ids import new_uuid
from pyxbotagent.core.model import MESSAGE_CONTRACT
from pyxbotagent.testing import ask_request

NEST_SERVICE = (Path(__file__).resolve().parents[3] / "src" / "service" / "pyxbotagent-bridge" / "agent" / "pyxbot-agent.service.ts")
#: Extra margin Nest's wait keeps for the store commit and the network round trip.
NEST_MARGIN_S = 10.0
WAIT_S = 5.0
#: An answer that reads nothing (the round in which the model puts its drafts right may ask for it again).
ANSWER = tool_calls(("compose_answer", {"claims": [
    {"kind": "unavailable", "result_refs": [], "unavailable_reason": "no_access"}]}))


def ollama(model: str) -> ModelConfig:
    return ModelConfig(provider="ollama", model=model, endpoint="http://ollama.invalid:11434/v1/chat/completions",
                       api_key=None, project_id=None, enabled=True, source="ng-settings")


def ready(handle) -> dict[str, Any]:
    block = {"id": "b_1", "type": "text", "state": "ready", "title": None, "fallback_text": "Done.", "claim_ids": [],
             "badges": [], "error": None, "config": {"markdown": "Done.", "citations": []}}
    return {"schema_version": MESSAGE_CONTRACT, "id": new_uuid(), "thread_id": handle.ctx.thread_id,
            "turn_seq": handle.seq, "role": "assistant", "state": "ready", "handler": "agent",
            "created_at": handle.clock(), "blocks": [block], "claims": [], "trace": [], "usage": None,
            "standing": None, "error": None, "turn_ms": handle.elapsed_ms()}


def every_profile() -> list[dict[str, Any]]:
    generic = [profiles.generic_profile(provider, "openai-chat-completions")
               for provider in ("openai", "ollama", "deepseek")]
    return list(profiles.PROFILES) + generic


@pytest.mark.parametrize("model, profile_id, context", [
    ("qwen3.5:9b-ctx32k", "P-OLLAMA-QWEN3.5", 256_000), ("qwen3.5:9b-q8_0", "P-OLLAMA-QWEN3.5", 256_000),
    ("gemma4:12b-ctx32k", "P-OLLAMA-GEMMA4", 128_000), ("gemma4:26b-a4b-it-qat", "P-OLLAMA-GEMMA4", 128_000),
])
def test_qwen35_and_gemma4_have_their_own_profiles_with_what_the_ollama_library_says(model, profile_id, context):
    profile = profiles.profile_for("ollama", model)
    assert profile is not None and profile["profile_id"] == profile_id
    assert profile["limits"]["context_tokens"] == context
    assert profile["capabilities"]["thinking"] is True and profile["capabilities"]["tool_calls"] is True
    assert profiles.OLLAMA_SOURCES[profile_id].startswith("https://ollama.com/library/")


def test_a_local_model_gets_the_longer_time_and_gpt41_keeps_the_time_it_was_measured_with():
    gpt = profiles.P_GPT41["limits"]
    assert (gpt["turn_timeout_s"], gpt["request_timeout_s"]) == (90, 30)
    local = [one for one in every_profile() if one["provider"] == "ollama"]
    assert {one["profile_id"] for one in local} >= {"P-OLLAMA-QWEN3.5", "P-OLLAMA-GEMMA4", profiles.GENERIC_ID}
    for profile in local:
        limits = profile["limits"]
        assert limits["turn_timeout_s"] > gpt["turn_timeout_s"], profile["profile_id"]
        assert limits["request_timeout_s"] > gpt["request_timeout_s"], profile["profile_id"]
        assert profiles.is_local(profile)
    hosted = profiles.generic_profile("openai", "openai-chat-completions")
    assert not profiles.is_local(hosted) and hosted["limits"]["turn_timeout_s"] == 90


def test_no_profile_asks_for_a_longer_turn_than_the_book_allows():
    assert max(one["limits"]["turn_timeout_s"] for one in every_profile()) <= LONGEST_TURN_S


def _nest_wait_ms(source: str) -> int:
    """The number of `export const XBOT_TIMEOUT_MS = ...;` in Nest's source, read by walking the text."""
    marker = "export const XBOT_TIMEOUT_MS = "
    at = source.index(marker) + len(marker)
    return int("".join(char for char in source[at:source.index(";", at)] if char.isdigit()))


def test_nest_waits_longer_than_the_longest_turn_agent_allows():
    waited_s = _nest_wait_ms(NEST_SERVICE.read_text(encoding="utf-8")) / 1000
    assert waited_s >= LONGEST_TURN_S + COMMIT_GRACE_S + NEST_MARGIN_S


def test_counterexample_a_nest_wait_below_the_longest_turn_is_caught():
    waited_s = _nest_wait_ms("export const XBOT_TIMEOUT_MS = 120_000;\n") / 1000
    assert waited_s == 120 and not waited_s >= LONGEST_TURN_S + COMMIT_GRACE_S + NEST_MARGIN_S


def test_each_turn_runs_with_its_own_limit_not_the_limit_of_the_first_turn(store, clock):
    book = TurnBook(store, clock=clock, turn_timeout_s=WAIT_S, replace_wait_s=0.1)

    def stuck(handle):
        time.sleep(1.0)
        return ready(handle)

    first = book.run(ask_request("slow", turn_token="t-1"), stuck, turn_timeout_s=0.3)
    assert first["state"] == "cancelled" and first["error"]["code"] == "timeout"
    assert "0.3 seconds" in first["error"]["message"]

    second = book.run(ask_request("slow again", turn_token="t-2"), stuck, turn_timeout_s=3.0)
    assert second["state"] == "ready"


def test_counterexample_a_turn_asking_for_more_than_the_longest_turn_is_held_to_it(store, clock):
    book = TurnBook(store, clock=clock, turn_timeout_s=WAIT_S, replace_wait_s=0.1)
    seen: dict[str, float] = {}

    def work(handle):
        seen["left"] = handle.remaining_s()
        return ready(handle)

    assert book.run(ask_request("long", turn_token="t-1"), work, turn_timeout_s=10_000)["state"] == "ready"
    assert LONGEST_TURN_S - 5 < seen["left"] <= LONGEST_TURN_S


@pytest.mark.parametrize("model, limit", [
    (None, 90), (ollama("qwen3.5:9b-ctx32k"), 240), (ollama("gemma4:12b-ctx32k"), 240), (ollama("phi4"), 240),
])
def test_run_turn_gives_the_book_the_turn_time_of_the_model_profile(turn, kit, monkeypatch, model, limit):
    asked: list[Any] = []
    original = TurnBook.run

    def recording(self, request, work, *, turn_timeout_s=None):
        asked.append(turn_timeout_s)
        return original(self, request, work, turn_timeout_s=turn_timeout_s)

    monkeypatch.setattr(TurnBook, "run", recording)
    config = kit.model_config() if model is None else model
    turn("Anything firing?", [ANSWER] * 3, model=config)
    assert asked == [limit]


def test_a_model_that_cannot_be_used_runs_by_the_books_own_limit(turn, kit, monkeypatch):
    asked: list[Any] = []
    original = TurnBook.run

    def recording(self, request, work, *, turn_timeout_s=None):
        asked.append(turn_timeout_s)
        return original(self, request, work, turn_timeout_s=turn_timeout_s)

    monkeypatch.setattr(TurnBook, "run", recording)
    message, model = turn("Anything firing?", [], model=kit.model_config(provider="Ollama (self-hosted)"))
    assert asked == [None] and model.requests == []
    assert message["claims"][0]["reason_code"] == "unsupported"


def test_the_last_model_call_keeps_a_share_of_the_models_own_call_time():
    assert LoopLimits.of_profile(profiles.P_GPT41).answer_reserve_s == ANSWER_RESERVE_S == 15
    local = LoopLimits.of_profile(choose_model(ollama("qwen3.5:9b-ctx32k")).profile)
    assert local.answer_reserve_s == local.request_timeout_s / 2 > ANSWER_RESERVE_S


def _asked_by_name(limits: LoopLimits, left_s: float, tctx, store, clock) -> Any:
    """What the loop asks the model for when `left_s` of the turn is left: a tool call, or compose_answer by name."""
    from pyxbotagent.adapters import ScriptedAdapter
    from pyxbotagent.tools.registry import Registry

    model = ScriptedAdapter([tool_calls(("compose_answer", {"claims": [
        {"kind": "unavailable", "result_refs": [], "unavailable_reason": "no_access"}]}))])
    run_loop(adapter=model, profile_id="P-X", messages=[{"role": "user", "content": "Anything?", "tool_calls": None,
                                                         "tool_call_id": None, "provider_extra": None,
                                                         "cache_boundary": False}],
             tools=[{"name": "compose_answer", "description": "End.", "parameters": {"type": "object"}}],
             registry=Registry(), tctx=tctx, store=store, ng=None, limits=limits, checkpoint=lambda: None,
             remaining_s=lambda: left_s, clock=clock, turn_seq=1, thread_id=None)
    return model.requests[0]["tool_choice"]


def test_a_local_model_is_asked_for_its_answer_while_there_is_still_time_for_it(tctx, store, clock):
    gpt = LoopLimits.of_profile(profiles.P_GPT41)
    local = LoopLimits.of_profile(choose_model(ollama("qwen3.5:9b-ctx32k")).profile)
    # 40 s left: GPT-4.1 may still read, a local model is asked for compose_answer while it has time to write it
    assert _asked_by_name(gpt, 40.0, tctx, store, clock) == "required"
    assert _asked_by_name(local, 40.0, tctx, store, clock) == {"name": "compose_answer"}


def _notes(turn, config) -> list[str]:
    heard: list[dict[str, Any]] = []
    with following(TurnWatch(heard.append)):
        turn("Anything firing?", [ANSWER] * 3, model=config)
    return [str(one.get("note") or "") for one in heard if one.get("event") == "status"]


def test_the_person_reads_that_a_local_model_is_slower_while_it_is_asked(turn):
    notes = _notes(turn, ollama("qwen3.5:9b-ctx32k"))
    said = [one for one in notes if "local model" in one]
    assert said and all("up to 4 min" in one for one in said)
    assert runner.LOCAL_MODEL_NOTE.format(minutes=4) in said


def test_gpt41_says_nothing_about_a_local_model(turn, kit):
    assert not any("local model" in one for one in _notes(turn, kit.model_config()))
