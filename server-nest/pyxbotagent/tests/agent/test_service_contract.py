"""POST /v1/ask answers the Message run_turn composed, validated against message.json on its way out."""

from __future__ import annotations

import functools

from starlette.testclient import TestClient

from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent import runner
from pyxbotagent.core.runtime import find_runner
from pyxbotagent.service import create_app
from pyxbotagent.testing import ask_request, credentials

TOKEN = "service-token-for-tests"


def test_the_service_finds_the_agents_runner():
    assert find_runner() is runner.run_turn


def test_an_ask_answers_the_composed_message(runtime, world, kit):
    runtime.config = type(runtime.config)(service_token=TOKEN)
    adapter = ScriptedAdapter([
        tool_calls(("search_objects", {"query": "db01"})),
        tool_calls(("compose_answer", {"claims": [{"kind": "question", "result_refs": [], "question": {
            "text": "", "why": "ambiguous_object", "allow_free_text": True,
            "options": [{"object_ref": "o_1"}, {"object_ref": "o_2"}]}}]})),
    ])
    run = functools.partial(runner.run_turn, adapter_factory=lambda choice: adapter, registry=world.registry,
                            environ={})
    app = create_app(runtime=runtime, runner=run)
    body = ask_request("CPU of db01?", credentials=credentials(model=kit.model_config()),
                       now_ms=runtime.clock()).to_json()
    with TestClient(app) as client:
        reply = client.post("/v1/ask", json=body, headers={"Authorization": f"Bearer {TOKEN}"})
    assert reply.status_code == 200, reply.text
    message = reply.json()
    assert message["state"] == "ready" and message["blocks"][0]["type"] == "question"
    assert kit.MODEL_KEY not in reply.text


def test_without_a_store_every_channel_is_refused_the_dev_one_too(runtime, world, kit):
    from pyxbotagent.testing import chat_context
    runtime.config = type(runtime.config)(service_token=TOKEN)
    runtime.store = None
    adapter = ScriptedAdapter([])
    run = functools.partial(runner.run_turn, adapter_factory=lambda choice: adapter, registry=world.registry,
                            environ={})
    app = create_app(runtime=runtime, runner=run)
    with TestClient(app) as client:
        for channel in ("chat", "dev"):
            body = ask_request("CPU of db01?", credentials=credentials(model=kit.model_config()),
                               context=chat_context(channel=channel, now_ms=runtime.clock()),
                               now_ms=runtime.clock()).to_json()
            reply = client.post("/v1/ask", json=body, headers={"Authorization": f"Bearer {TOKEN}"})
            assert reply.status_code == 400, (channel, reply.text)
            assert reply.json()["error"]["code"] == "unsupported" and "No store is running" in reply.text
    assert adapter.requests == []
