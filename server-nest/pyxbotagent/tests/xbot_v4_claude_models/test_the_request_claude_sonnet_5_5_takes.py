"""Every request to Claude Sonnet 5.5 is one its documentation accepts: no forced tool, no temperature."""

from __future__ import annotations

import json

import httpx

from pyxbotagent.adapters import VerificationCache, make_adapter
from pyxbotagent.adapters import base as adapter_base
from pyxbotagent.adapters.anthropic import NO_TOOL_CALL, TOOL_RULE, AnthropicMessagesAdapter, named_tool_reminder
from pyxbotagent.agent.prompt import chat_message
from pyxbotagent.agent.runner import run_turn
from pyxbotagent.core.config import Config
from pyxbotagent.core.envelope import ToolAnswer
from pyxbotagent.core.runtime import Runtime
from pyxbotagent.testing import StaticCatalog, ask_request, credentials
from pyxbotagent.tools.registry import Registry

from .conftest import FORCED_REFUSED, KEY, SONNET_55, documented_refusal, message, settings, tool_use

TOOLS = [
    {"name": "search_objects", "description": "Find objects.",
     "parameters": {"type": "object", "properties": {"query": {"type": "string"}}, "required": ["query"]}},
    {"name": "compose_answer", "description": "End the turn.",
     "parameters": {"type": "object", "properties": {"claims": {"type": "array"}}, "required": ["claims"]}},
]


def opening() -> list[dict]:
    return [chat_message("system", "rules", cache_boundary=True), chat_message("system", "working state"),
            chat_message("user", "CPU of app01?")]


def request(choice, tool_choice="required") -> dict:
    return {"profile_id": choice.profile_id, "messages": opening(), "tools": TOOLS, "tool_choice": tool_choice,
            "max_output_tokens": choice.limit("max_output_tokens"), "stream": False,
            "metadata": {"thread_id": None, "turn_seq": 1, "call_no": 1}}


def texts(system: list[dict]) -> list[str]:
    return [one["text"] for one in system]


def test_the_body_asks_for_a_tool_without_forcing_one_and_leaves_thinking_and_temperature_to_the_model():
    choice = adapter_base.choose_model(settings())
    adapter = AnthropicMessagesAdapter(choice)
    body = adapter.body_of(request(choice))
    assert body["model"] == SONNET_55 and body["max_tokens"] == choice.limit("max_output_tokens")
    assert body["tool_choice"] == {"type": "auto", "disable_parallel_tool_use": True}
    assert body["output_config"] == {"effort": "medium"}
    assert "thinking" not in body and "temperature" not in body
    # the rule a model that cannot be forced reads joins the cached prefix right after the marked block
    assert texts(body["system"]) == ["rules", TOOL_RULE, "working state"]
    assert body["system"][1]["cache_control"] == {"type": "ephemeral"}
    assert documented_refusal(body) is None and KEY not in json.dumps(body)


def test_a_named_tool_is_asked_for_in_words_and_never_forced():
    choice = adapter_base.choose_model(settings())
    body = AnthropicMessagesAdapter(choice).body_of(request(choice, {"name": "compose_answer"}))
    assert body["tool_choice"] == {"type": "auto", "disable_parallel_tool_use": True}
    assert body["messages"][-1]["content"][-1] == {"type": "text", "text": named_tool_reminder("compose_answer")}
    assert documented_refusal(body) is None


def test_counterexample_sonnet_5_is_still_forced_as_before():
    choice = adapter_base.choose_model(settings("claude-sonnet-5"))
    body = AnthropicMessagesAdapter(choice).body_of(request(choice))
    assert body["tool_choice"] == {"type": "any", "disable_parallel_tool_use": True}
    assert TOOL_RULE not in texts(body["system"])


def test_counterexample_the_stand_in_server_refuses_what_the_documentation_refuses():
    choice = adapter_base.choose_model(settings("claude-sonnet-5"))
    forced = AnthropicMessagesAdapter(choice).body_of(request(choice))
    assert documented_refusal(forced) == FORCED_REFUSED
    taken = {**forced, "tool_choice": {"type": "auto"}}
    assert documented_refusal(taken) is None
    for refused in ({"temperature": 0}, {"thinking": {"type": "disabled"}},
                    {"thinking": {"type": "enabled", "budget_tokens": 2000}}, {"max_tokens": 200_000}):
        assert documented_refusal({**taken, **refused}) is not None


def test_a_text_only_reply_is_asked_once_more_without_forcing():
    bodies: list[dict] = []
    replies = [{**message({"type": "text", "text": "app01 runs at 25 %."}), "stop_reason": "end_turn"},
               message(tool_use("search_objects", {"query": "app01"}, "toolu_01"))]

    def reply(req: httpx.Request) -> httpx.Response:
        bodies.append(json.loads(req.content))
        refusal = documented_refusal(bodies[-1])
        return (httpx.Response(400, json={"type": "error", "error": {"type": "invalid_request_error",
                                                                     "message": refusal}})
                if refusal else httpx.Response(200, json=replies[len(bodies) - 1]))

    choice = adapter_base.choose_model(settings())
    adapter = AnthropicMessagesAdapter(choice, transport=httpx.MockTransport(reply))
    response = adapter.complete(request(choice), timeout_s=30)
    assert [one["name"] for one in response["tool_calls"]] == ["search_objects"] and len(bodies) == 2
    assert bodies[1]["messages"][-1]["content"][-1]["text"].endswith(NO_TOOL_CALL)
    assert all(one["tool_choice"]["type"] == "auto" for one in bodies)


def test_the_connection_check_and_a_whole_turn_run_on_a_server_that_refuses_what_sonnet_5_5_refuses(
        sonnet_server, clock, store, fake_ng):
    registry = Registry()

    @registry.tool("alerts_active")
    def alerts_active(tctx, store_, ng, args):
        return ToolAnswer(tool="alerts_active")

    cache = VerificationCache()
    runtime = Runtime(config=Config(), clock=clock, store=store, catalog=StaticCatalog(),
                      ng_factory=lambda ctx, creds: fake_ng)
    said = run_turn(ask_request("What is firing right now?", credentials=credentials(model=settings()),
                                turn_token="turn-sonnet-55"),
                    runtime, adapter_factory=lambda choice: make_adapter(choice, transport=sonnet_server.transport,
                                                                         cache=cache),
                    registry=registry, environ={})

    assert sonnet_server.refused == []
    assert said["claims"][0]["kind"] == "unavailable"
    check, turn = sonnet_server.bodies[:2], sonnet_server.bodies[2:]
    assert [one["tools"][0]["name"] for one in check] == ["find_host", "find_host"] and len(turn) >= 2
    assert all(one["model"] == SONNET_55 and one["tool_choice"]["type"] == "auto" for one in sonnet_server.bodies)
    # the turn only grows at its end, so the model's own thinking replays validly
    for later in turn[1:]:
        assert later["system"] == turn[0]["system"] and later["tools"] == turn[0]["tools"]
        assert later["messages"][:len(turn[0]["messages"])] == turn[0]["messages"]
    assert turn[1]["messages"][len(turn[0]["messages"])]["content"][0]["type"] == "thinking"
    assert KEY not in json.dumps(sonnet_server.bodies) and KEY not in json.dumps(said)
