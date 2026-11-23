"""A server whose chat template takes one system message only, first (Qwen 3.5 and later on vLLM), gets the turn's
system messages joined into one; every other server gets them as they are. All keys and addresses are placeholders."""

from __future__ import annotations

import json

import httpx

from pyxbotagent.adapters import OpenAIChatAdapter, choose_model
from pyxbotagent.adapters.openai_chat import parse_response
from pyxbotagent.core.context import ModelConfig

QWEN = "https://qwen.invalid/v1/chat/completions"
#: What vLLM answers when Qwen's chat template refuses the request.
REFUSED = {"error": {"message": "System message must be at the beginning. None", "type": "BadRequestError",
                     "code": 400}}
ANSWERED = {"id": "c", "model": "qwen-placeholder", "usage": {"prompt_tokens": 50, "completion_tokens": 5},
            "choices": [{"index": 0, "finish_reason": "tool_calls", "message": {
                "role": "assistant", "content": None,
                "tool_calls": [{"id": "call_1", "type": "function",
                                "function": {"name": "compose_answer", "arguments": "{}"}}]}}]}


class Server:
    """Answers like vLLM with a Qwen template: a second system message is refused, anything else answered."""

    def __init__(self, *, takes_one_system: bool = True) -> None:
        self.takes_one_system = takes_one_system
        self.sent: list[list[dict]] = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        messages = json.loads(request.content)["messages"]
        self.sent.append(messages)
        later_system = any(one["role"] == "system" for one in messages[1:])
        return httpx.Response(400, json=REFUSED) if later_system and self.takes_one_system else httpx.Response(
            200, json=ANSWERED)


def config(endpoint: str = QWEN) -> ModelConfig:
    return ModelConfig(provider="openai", model="qwen-placeholder", endpoint=endpoint, api_key="placeholder-key-0000",
                       project_id=None, enabled=True, source="ng-settings")


def turn_request() -> dict:
    return {"profile_id": "P-X", "tool_choice": "required", "max_output_tokens": 2000, "stream": False,
            "tools": [{"name": "compose_answer", "description": "End the turn.",
                       "parameters": {"type": "object", "properties": {}}}],
            "metadata": {"thread_id": None, "turn_seq": 1, "call_no": 1},
            "messages": [{"role": "system", "content": "rules"}, {"role": "system", "content": "working state"},
                         {"role": "user", "content": "CPU of app01?"},
                         {"role": "assistant", "content": "It is 42 %."},
                         {"role": "system", "content": "state"}, {"role": "user", "content": "And app02?"}]}


def test_a_refused_layout_is_sent_again_with_one_system_message_and_kept():
    server = Server()
    adapter = OpenAIChatAdapter(choose_model(config()), transport=httpx.MockTransport(server))
    answer = adapter.complete(turn_request(), timeout_s=30)
    assert answer["tool_calls"][0]["name"] == "compose_answer"
    assert [one["role"] for one in server.sent[-1]] == ["system", "user", "assistant", "user"]
    assert server.sent[-1][0]["content"] == "rules\n\nworking state\n\nstate"
    assert [one["content"] for one in server.sent[-1][1:]] == ["CPU of app01?", "It is 42 %.", "And app02?"]
    # the next request goes straight in the layout the server takes
    refused = len(server.sent)
    adapter.complete(turn_request(), timeout_s=30)
    assert len(server.sent) == refused + 1


def test_a_server_that_takes_them_gets_them_as_they_are():
    server = Server(takes_one_system=False)
    adapter = OpenAIChatAdapter(choose_model(config("https://llm.invalid/v1/chat/completions")),
                                transport=httpx.MockTransport(server))
    adapter.complete(turn_request(), timeout_s=30)
    assert [one["role"] for one in server.sent[-1]] == ["system", "system", "user", "assistant", "system", "user"]


def test_a_call_without_arguments_said_as_null_is_a_call_without_arguments():
    for said in ("null", "\nnull", " null "):
        data = {**ANSWERED, "choices": [{"index": 0, "finish_reason": "tool_calls", "message": {
            "role": "assistant", "content": None,
            "tool_calls": [{"id": "call_1", "type": "function", "function": {"name": "devices", "arguments": said}}]}}]}
        [call] = parse_response(data, configured_model="qwen-placeholder", latency_ms=1)["tool_calls"]
        assert call["arguments"] == {} and call["arguments_valid"], said
    data["choices"][0]["message"]["tool_calls"][0]["function"]["arguments"] = "[1]"
    assert not parse_response(data, configured_model="qwen-placeholder", latency_ms=1)["tool_calls"][0][
        "arguments_valid"]
