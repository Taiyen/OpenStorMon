"""The offline model xbot-trained-v1 is sent exactly the frozen form it was trained on (training/contracts/trained-v1):
found by its name wherever it was pulled from, one system message, the state at the start of the user message, the
tools as it saw them, the sampling it was trained with, kept loaded after a turn, and the form's hash in the log.
Every other model keeps its own form. All addresses are placeholders."""

from __future__ import annotations

import json
import logging
from pathlib import Path
from typing import Any

import httpx
import pytest

from pyxbotagent.adapters import VerificationCache, choose_model, make_adapter, profiles
from pyxbotagent.adapters.openai_chat import OpenAIChatAdapter
from pyxbotagent.agent import prompt, runner, trained_prompt
from pyxbotagent.agent.prompt import chat_message, offered_tools, tool_schemas
from pyxbotagent.agent.runner import default_registry, form_sha256, prompt_profile_of, run_turn
from pyxbotagent.core.config import Config, ConfigError, load_config
from pyxbotagent.core.context import ModelConfig
from pyxbotagent.core.ids import new_uuid
from pyxbotagent.core.runtime import Runtime
from pyxbotagent.core.threads import MessageRecord
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, ask_request, chat_context, credentials

AGENT_ROOT = Path(__file__).resolve().parents[2]
TRAINING = AGENT_ROOT / "training" / "contracts" / "trained-v1"
ENDPOINT = "http://ollama.invalid:11434/v1/chat/completions"
#: contract.json request_shape (training/FORMAT.md section 1).
REQUEST_SHAPE = {"max_tokens": 8192, "tool_choice": "required", "reasoning_effort": "none", "temperature": 0,
                 "top_p": 1, "seed": 7, "presence_penalty": 1.5}
SENTENCE = "Show the health of all storage devices."


def ollama(model: str) -> ModelConfig:
    return ModelConfig(provider="ollama", model=model, endpoint=ENDPOINT, api_key=None, project_id=None, enabled=True,
                       source="ng-settings")


@pytest.mark.parametrize("model", ["xbot-trained-v1", "xbot-trained-v1:latest", "xormon/xbot-trained-v1:q8_0",
                                   "hf.co/xorux/xbot-trained-v1:Q8_0",
                                   "registry.local:5000/xormon/xbot-trained-v1:latest"])
def test_the_trained_model_is_known_by_its_name_wherever_it_was_pulled_from(model):
    choice = choose_model(ollama(model))
    assert choice.profile_id == "P-OLLAMA-XBOT-TRAINED-V1"
    assert prompt_profile_of(choice, "full") == trained_prompt.PROFILE


@pytest.mark.parametrize("model", ["qwen3.5:9b-ctx64k", "xbot-trained-v2", "my-xbot-trained-v1", "xbot-trained-v1x"])
def test_counterexample_other_models_keep_the_configured_form(model):
    choice = choose_model(ollama(model))
    assert choice.profile_id != "P-OLLAMA-XBOT-TRAINED-V1"
    assert prompt_profile_of(choice, "full") == "full"
    assert prompt_profile_of(choice, "compact-v1") == "compact-v1"


def test_counterexample_a_registry_prefix_is_still_not_read_past_for_other_models():
    # only our own model is matched after a registry or namespace; the others match as before
    assert profiles.profile_for("ollama", "library/qwen3.5:9b") is None
    assert profiles.profile_for("ollama", "qwen3.5:9b")["profile_id"] == "P-OLLAMA-QWEN3.5"


def answer(name: str, arguments: dict[str, Any]) -> dict[str, Any]:
    return {"id": "c", "model": "m", "usage": {"prompt_tokens": 10, "completion_tokens": 5},
            "choices": [{"index": 0, "finish_reason": "tool_calls", "message": {
                "role": "assistant", "content": None,
                "tool_calls": [{"id": "call_1", "type": "function",
                                "function": {"name": name, "arguments": json.dumps(arguments)}}]}}]}


SCRIPT = [answer("read_result", {"result_ref": "r_9"}),
          answer("compose_answer", {"claims": [{"kind": "unavailable", "result_refs": [],
                                                "unavailable_reason": "no_access"}], "language": "en"})]


def turn(model: str, clock, store, fake_ng, monkeypatch, *, config: Config | None = None
         ) -> tuple[dict[str, Any], list[dict[str, Any]], list[dict[str, Any]]]:
    """One turn against a stand-in Ollama: the message, the chat requests and the native /api/chat requests."""
    bodies: list[dict[str, Any]] = []
    native: list[dict[str, Any]] = []
    checked: list[dict[str, Any]] = []

    def service(request: httpx.Request) -> httpx.Response:
        if request.method == "GET":
            return httpx.Response(200, json={"models": [{"name": model, "context_length": 262_144}]})
        body = json.loads(request.content)
        if request.url.path.endswith("/api/chat"):
            native.append(body)
            return httpx.Response(200, json={"model": model, "message": {"role": "assistant", "content": ""},
                                             "done": True, "done_reason": "load"})
        if any(one["function"]["name"] == "find_host" for one in body.get("tools") or []):
            # the connection check: look the host up, then give its answer
            checked.append(body)
            if len(checked) == 1:
                return httpx.Response(200, json=answer("find_host", {"name": "app01"}))
            return httpx.Response(200, json=answer("give_answer", {"host": "app01", "cpu_percent": 42.5}))
        bodies.append(body)
        return httpx.Response(200, json=SCRIPT[min(len(bodies) - 1, len(SCRIPT) - 1)])

    # the after-turn request runs in place, so the test sees it
    monkeypatch.setattr(runner, "in_background", lambda work: work())
    runtime = Runtime(config=config or Config(), clock=clock, store=store, catalog=StaticCatalog(),
                      ng_factory=lambda ctx, creds: fake_ng)
    message = run_turn(ask_request(SENTENCE, credentials=credentials(model=ollama(model))), runtime,
                       adapter_factory=lambda choice: make_adapter(choice, transport=httpx.MockTransport(service),
                                                                   cache=VerificationCache()), environ={})
    return message, bodies, native


@pytest.mark.parametrize("declare_first", [False, True])
def test_a_turn_sends_the_trained_model_exactly_its_frozen_form(clock, store, fake_ng, monkeypatch, caplog,
                                                                 declare_first):
    caplog.set_level(logging.INFO)
    message, bodies, native = turn("xormon/xbot-trained-v1:q8_0", clock, store, fake_ng, monkeypatch,
                                   config=Config(declare_first=declare_first))
    assert message["state"] in ("ready", "partial") and len(bodies) >= 2
    first = bodies[0]
    # P1: the one system message is the frozen text; the tools are tools.json, without the question card
    assert [one["role"] for one in first["messages"]] == ["system", "user"]
    assert first["messages"][0]["content"] == (trained_prompt.FOLDER / "system-prompt.txt").read_text(encoding="utf-8")
    assert first["tools"] == json.loads((trained_prompt.FOLDER / "tools.json").read_text(encoding="utf-8"))
    # P2: the state opens the user message, the sentence closes it
    said = first["messages"][1]["content"]
    assert said.startswith("<state>\n" + prompt.WORKING_STATE_HEAD) and said.endswith("\n</state>\n\n" + SENTENCE)
    assert "\n\nNow:" in said and said.count("<state>") == 1
    # P5: the request shape it was trained with
    assert {key: first[key] for key in REQUEST_SHAPE} == REQUEST_SHAPE
    # P7: the hash its training data carries, also in the log
    assert trained_prompt.model_visible_sha256(first) == trained_prompt.FROZEN_SHA256
    assert f"model form trained-v1: sha256 {trained_prompt.FROZEN_SHA256[:12]}" in caplog.text
    # P3: later calls of the turn only add to what the first one sent
    for before, after in zip(bodies, bodies[1:]):
        assert after["messages"][:len(before["messages"])] == before["messages"]
        assert sum(one["role"] == "system" for one in after["messages"]) == 1
    # P6: asked once, after the turn, to stay loaded
    kept = [one for one in native if "keep_alive" in one]
    assert kept == [{"model": "xormon/xbot-trained-v1:q8_0", "messages": [], "keep_alive": "30m", "stream": False}]


def test_counterexample_another_ollama_model_keeps_today_s_form_and_is_not_kept_loaded(clock, store, fake_ng,
                                                                                         monkeypatch):
    message, bodies, native = turn("qwen3.5:9b-ctx64k", clock, store, fake_ng, monkeypatch)
    first = bodies[0]
    assert [one["role"] for one in first["messages"][:3]] == ["system", "system", "system"]
    assert first["messages"][-1] == {"role": "user", "content": SENTENCE}
    assert not any("<state>" in (one["content"] or "") for one in first["messages"])
    assert all(one["function"].get("description") for one in first["tools"])
    assert "top_p" not in first and "presence_penalty" not in first
    assert not [one for one in native if "keep_alive" in one]


def said(seq: int, text: str) -> MessageRecord:
    return MessageRecord(message_id=new_uuid(), thread_id=chat_context().thread_id, seq=seq, role="user", text=text,
                         created_at=SAMPLE_NOW_MS)


def answered(seq: int, text: str) -> MessageRecord:
    return MessageRecord(message_id=new_uuid(), thread_id=chat_context().thread_id, seq=seq, role="assistant",
                         created_at=SAMPLE_NOW_MS,
                         message={"claims": [], "blocks": [{"type": "value", "fallback_text": text, "config": {}}],
                                  "trace": []})


def test_older_turns_and_examples_go_inside_the_state_block_in_the_trained_form():
    records = [one for seq in range(1, 6) for one in (said(seq, f"Question number {seq}?"),
                                                      answered(seq, f"Answer number {seq}."))]
    messages = prompt.conversation_messages(
        records, turn_seq=6, kinds=["value"], objects=[], measures=[], selections=[], results=[],
        open_question=None, notes=[], page=None, now_ms=SAMPLE_NOW_MS, timezone="Europe/Prague",
        sentence="And now?", profile=trained_prompt.PROFILE, examples="Solved like this: ...")
    assert [one["role"] for one in messages] == ["system"] + ["user", "assistant"] * 3 + ["user"]
    assert messages[0]["cache_boundary"]
    said_now = messages[-1]["content"]
    older = said_now.index(prompt.OLDER_TURNS_ABOVE)
    assert "older than the ones above" in prompt.OLDER_TURNS_ABOVE
    # the turn state says the older turns are above it, and the examples come right before the sentence
    assert said_now.index(prompt.WORKING_STATE_HEAD) < older < said_now.index("Now:")
    assert "2 earlier turn(s) are said above in one line each" in said_now
    assert said_now.index("Now:") < said_now.index("Solved like this") < said_now.index("</state>")
    assert '- turn 1: "Question number 1?" -> not answered' in said_now
    assert said_now.endswith("</state>\n\nAnd now?")


def test_the_tools_the_model_was_trained_on_are_still_the_registry_s():
    """If this fails, a tool or its arguments changed: the trained model never saw that, so the training data must be
    made again (training/README.md: verify-contract) and the frozen copy renewed with it."""
    registry = default_registry()
    projected = [{"type": "function", "function": {"name": one["name"], "parameters": _ollama(_lean(one["parameters"]))}}
                 for one in tool_schemas(registry, offered_tools(registry), profile="compact-v1")]
    frozen = trained_prompt.frozen_tools()
    now = {one["function"]["name"]: one for one in projected}
    then = {one["function"]["name"]: one for one in frozen}
    changed = sorted(name for name in now.keys() & then.keys() if now[name] != then[name])
    assert (sorted(now.keys() - then.keys()), sorted(then.keys() - now.keys()), changed) == ([], [], [])
    assert projected == frozen


def test_the_frozen_form_hashes_to_its_contract_with_the_profile_s_request():
    choice = choose_model(ollama("xbot-trained-v1"))
    assert form_sha256(choice, "full") == trained_prompt.FROZEN_SHA256
    assert form_sha256(choose_model(ollama("qwen3.5:9b")), "full") is None


@pytest.mark.skipif(not TRAINING.is_dir(), reason="the training folder is not in this checkout")
def test_the_chat_s_copy_is_the_training_contract():
    for name in ("system-prompt.txt", "tools.json"):
        assert (trained_prompt.FOLDER / name).read_bytes() == (TRAINING / name).read_bytes(), name
    contract = json.loads((TRAINING / "contract.json").read_text(encoding="utf-8"))
    assert contract["model_visible_sha256"] == trained_prompt.FROZEN_SHA256
    assert contract["message_layout"] == trained_prompt.MESSAGE_LAYOUT and contract["render"] == trained_prompt.RENDER
    assert contract["request_shape"] == REQUEST_SHAPE and contract["state_markers"] == ["<state>", "</state>"]


def test_keep_loaded_asks_ollama_s_own_interface_and_a_failure_only_says_no():
    asked: list[tuple[str, dict[str, Any]]] = []

    def service(request: httpx.Request) -> httpx.Response:
        asked.append((request.url.path, json.loads(request.content)))
        return httpx.Response(500 if len(asked) > 1 else 200, json={"done": True})

    adapter = OpenAIChatAdapter(choose_model(ollama("xbot-trained-v1")), transport=httpx.MockTransport(service))
    assert adapter.keep_loaded() is True and adapter.keep_loaded() is False
    assert asked[0] == ("/api/chat", {"model": "xbot-trained-v1", "messages": [], "keep_alive": "30m",
                                      "stream": False})
    # a model that does not ask to stay loaded is not asked
    other = OpenAIChatAdapter(choose_model(ollama("qwen3.5:9b")), transport=httpx.MockTransport(service))
    assert other.keep_loaded() is False and len(asked) == 2


def test_the_profile_can_also_be_set_for_a_pilot_and_nothing_else_is_accepted():
    assert load_config({"PYXBOT_AGENT_PROMPT_PROFILE": "trained-v1"}).prompt_profile == "trained-v1"
    with pytest.raises(ConfigError):
        load_config({"PYXBOT_AGENT_PROMPT_PROFILE": "trained-v2"})


# The trained form's projection (training/xbot_training/contract.py): the lean schema, then Ollama 0.34.4's typed
# tool struct.
_LEAN_DROP = {"description", "default", "examples", "title", "minimum", "maximum", "exclusiveMinimum",
              "exclusiveMaximum", "minLength", "maxLength", "pattern", "format", "minItems", "maxItems", "uniqueItems",
              "multipleOf"}
_PROPERTY_KEEP = ("anyOf", "type", "items", "description", "enum", "properties", "required")
_TOP_KEEP = ("type", "$defs", "items", "required", "properties")


def _lean(value: Any) -> Any:
    if isinstance(value, list):
        return [_lean(one) for one in value]
    if not isinstance(value, dict):
        return value
    return {key: (item if key in ("const", "enum") else _lean(item)) for key, item in value.items()
            if key not in _LEAN_DROP}


def _property(value: Any) -> Any:
    if not isinstance(value, dict):
        return value
    out: dict[str, Any] = {}
    for key in _PROPERTY_KEEP:
        if key not in value:
            continue
        if key == "anyOf":
            out[key] = [_property(one) for one in value[key]]
        elif key == "properties":
            out[key] = {name: _property(inner) for name, inner in value[key].items()}
        else:
            out[key] = value[key]
    return out


def _ollama(params: dict[str, Any]) -> dict[str, Any]:
    out = {key: ({name: _property(inner) for name, inner in params[key].items()} if key == "properties"
                 else params[key]) for key in _TOP_KEEP if key in params}
    out.setdefault("type", "object")
    return {key: out[key] for key in _TOP_KEEP if key in out}
