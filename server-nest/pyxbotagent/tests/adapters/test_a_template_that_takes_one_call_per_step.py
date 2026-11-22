"""A server whose chat template takes one tool call per step (Llama 3.1 and 3.3 on vLLM) gets a step with several calls
split into one step per call, each followed by its own result; every other server gets the step as it is. All keys and
addresses are placeholders."""

from __future__ import annotations

import json

import httpx

from pyxbotagent.adapters import OpenAIChatAdapter, choose_model
from pyxbotagent.adapters.openai_chat import one_call_per_step
from pyxbotagent.core.context import ModelConfig

LLAMA = "https://llama.invalid/v1/chat/completions"
#: What vLLM answers when the Llama template refuses the request.
REFUSED = {"error": {"message": "This model only supports single tool-calls at once!", "type": "BadRequestError",
                     "code": 400}}
ANSWERED = {"id": "c", "model": "llama-placeholder", "usage": {"prompt_tokens": 50, "completion_tokens": 5},
            "choices": [{"index": 0, "finish_reason": "tool_calls", "message": {
                "role": "assistant", "content": None,
                "tool_calls": [{"id": "call_9", "type": "function",
                                "function": {"name": "compose_answer", "arguments": "{}"}}]}}]}


class Server:
    """Answers like vLLM with a Llama template: a step with more than one tool call is refused."""

    def __init__(self, *, takes_one_call: bool = True) -> None:
        self.takes_one_call = takes_one_call
        self.sent: list[list[dict]] = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        messages = json.loads(request.content)["messages"]
        self.sent.append(messages)
        several = any(len(one.get("tool_calls") or []) > 1 for one in messages)
        return httpx.Response(400, json=REFUSED) if several and self.takes_one_call else httpx.Response(
            200, json=ANSWERED)


def config(endpoint: str = LLAMA) -> ModelConfig:
    return ModelConfig(provider="openai", model="llama-placeholder", endpoint=endpoint, api_key="placeholder-key-0000",
                       project_id=None, enabled=True, source="ng-settings")


def turn_request() -> dict:
    return {"profile_id": "P-X", "tool_choice": "required", "max_output_tokens": 2000, "stream": False,
            "tools": [{"name": "compose_answer", "description": "End the turn.",
                       "parameters": {"type": "object", "properties": {}}}],
            "metadata": {"thread_id": None, "turn_seq": 1, "call_no": 3},
            "messages": [{"role": "system", "content": "rules"},
                         {"role": "user", "content": "What is connected to DS-07?"},
                         {"role": "assistant", "content": None,
                          "tool_calls": [{"id": "call_a", "name": "about", "arguments": {"class": "storage"}},
                                         {"id": "call_b", "name": "search_docs", "arguments": {"query": "DS-07"}}]},
                         {"role": "tool", "tool_call_id": "call_a", "content": "about storage"},
                         {"role": "tool", "tool_call_id": "call_b", "content": "nothing in the manual"}]}


def steps(messages: list[dict]) -> list[tuple]:
    return [(one["role"], one.get("tool_call_id") or [call["id"] for call in one.get("tool_calls") or []] or None)
            for one in messages]


def test_a_refused_step_is_sent_again_one_call_at_a_time_and_kept():
    server = Server()
    adapter = OpenAIChatAdapter(choose_model(config()), transport=httpx.MockTransport(server))
    answer = adapter.complete(turn_request(), timeout_s=30)
    assert answer["tool_calls"][0]["name"] == "compose_answer"
    assert steps(server.sent[-1]) == [("system", None), ("user", None), ("assistant", ["call_a"]), ("tool", "call_a"),
                                      ("assistant", ["call_b"]), ("tool", "call_b")]
    # the next request goes straight in the layout the server takes
    refused = len(server.sent)
    adapter.complete(turn_request(), timeout_s=30)
    assert len(server.sent) == refused + 1


def test_a_server_that_takes_several_calls_gets_them_as_they_are():
    server = Server(takes_one_call=False)
    adapter = OpenAIChatAdapter(choose_model(config("https://llm.invalid/v1/chat/completions")),
                                transport=httpx.MockTransport(server))
    adapter.complete(turn_request(), timeout_s=30)
    assert steps(server.sent[-1])[2] == ("assistant", ["call_a", "call_b"])


def test_each_call_is_followed_by_its_own_result_and_the_reasoning_stays_with_the_first():
    messages = [{"role": "assistant", "content": "", "reasoning": "two reads",
                 "tool_calls": [{"id": "a"}, {"id": "b"}, {"id": "c"}]},
                {"role": "tool", "tool_call_id": "c", "content": "C"},
                {"role": "tool", "tool_call_id": "a", "content": "A"},
                {"role": "tool", "tool_call_id": "b", "content": "B"},
                {"role": "user", "content": "next"}]
    split = one_call_per_step(messages)
    assert [one.get("content") for one in split if one["role"] == "tool"] == ["A", "B", "C"]
    assert [one.get("reasoning") for one in split if one["role"] == "assistant"] == ["two reads", None, None]
    assert split[-1] == {"role": "user", "content": "next"}
    assert one_call_per_step([{"role": "assistant", "content": "x", "tool_calls": [{"id": "a"}]}]) == [
        {"role": "assistant", "content": "x", "tool_calls": [{"id": "a"}]}]
