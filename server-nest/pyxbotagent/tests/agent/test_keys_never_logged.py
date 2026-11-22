from __future__ import annotations

import json
import logging

import httpx
import pytest
from starlette.testclient import TestClient

from pyxbotagent.adapters import OpenAIChatAdapter
from pyxbotagent.adapters.scripted import ScriptedAdapter, tool_calls
from pyxbotagent.agent.runner import run_turn
from pyxbotagent.core.config import Config
from pyxbotagent.core.envelope import ToolAnswer
from pyxbotagent.core.logs import HIDDEN, HidingFormatter, LINE_FORMAT, configure_logging, hidden_in, hide
from pyxbotagent.core.refs import Freshness, Recipe, Result, Subject, pending_data
from pyxbotagent.core.runtime import Runtime
from pyxbotagent.ngclient.factory import client_factory
from pyxbotagent.service import create_app, placeholder_run_turn
from pyxbotagent.testing import ask_request, credentials, data_request

NG_KEY = "ng-key-of-this-call-0123456789abcdef"
REMOTE_KEY = "remote-fixed-key-for-the-log-test-0001"
SERVICE_TOKEN = "service-token-for-the-log-test-000001"
AUTH = {"Authorization": f"Bearer {SERVICE_TOKEN}"}


def _ng_that_repeats_the_key() -> httpx.MockTransport:
    def answer(request: httpx.Request) -> httpx.Response:
        return httpx.Response(401, json={"statusCode": 401, "message": f"Invalid apiKey {request.headers['apiKey']}"})

    return httpx.MockTransport(answer)


def _provider_that_repeats_the_key() -> httpx.MockTransport:
    def answer(request: httpx.Request) -> httpx.Response:
        key = request.headers["authorization"].removeprefix("Bearer ")
        return httpx.Response(401, json={"error": {"message": f"Incorrect API key provided: {key}",
                                                   "type": "invalid_request_error", "code": "invalid_api_key"}})

    return httpx.MockTransport(answer)


def _everything_logged(caplog) -> str:
    parts = [caplog.text]
    formatter = logging.Formatter()
    for record in caplog.records:
        parts.append(record.getMessage())
        parts.append(repr(record.args))
        if record.exc_info:
            parts.append(formatter.formatException(record.exc_info))
    return "\n".join(parts)


@pytest.fixture
def ng_runtime(clock, store, agent_catalog):
    """A runtime whose NG client is the real HTTP client over an NG that refuses the key and repeats it."""
    factory = client_factory(Config(ng_base_url="https://ng.test"), transport=_ng_that_repeats_the_key())
    return Runtime(config=Config(service_token=SERVICE_TOKEN), clock=clock, store=store, catalog=agent_catalog,
                   ng_factory=factory)


def test_no_key_reaches_a_log_over_turns_and_data_reads_where_things_fail(caplog, ng_runtime, store, ctx, world,
                                                                             kit):
    caplog.set_level(logging.DEBUG)
    caplog.set_level(logging.DEBUG, logger="pyxbotagent")

    @world.registry.tool("alerts_active")
    def asks_ng(tctx, store_, ng, args):
        ng.get("alerting/active")  # NG refuses the key and repeats it
        return ToolAnswer(tool="alerts_active")

    creds = credentials(ng_api_key=NG_KEY, model=kit.model_config())
    # 1. a turn whose tool meets NG refusing the key and repeating it
    model = ScriptedAdapter([tool_calls(("alerts_active", {})),
                             tool_calls(("compose_answer", {"claims": [
                                 {"kind": "unavailable", "result_refs": [], "unavailable_reason": "no_access"}]}))])
    message = run_turn(ask_request("What is firing right now?", credentials=creds, turn_token="t-1"), ng_runtime,
                       adapter_factory=lambda choice: model, registry=world.registry, environ={})
    assert message["claims"][0]["reason_code"] == "no_access"
    # 2. a turn whose model provider refuses its key and repeats it
    provider = lambda choice: OpenAIChatAdapter(choice, transport=_provider_that_repeats_the_key())  # noqa: E731
    failed = run_turn(ask_request("CPU of app01?", credentials=creds, turn_token="t-2"), ng_runtime,
                      adapter_factory=provider, registry=world.registry, environ={})
    assert failed["claims"][0]["kind"] == "unavailable"
    # 3. requests whose bodies are wrong, credentials included, and a data read NG refuses
    client = TestClient(create_app(runtime=ng_runtime, runner=placeholder_run_turn))  # no model is ever called
    ask = ask_request("CPU of app01?", credentials=creds, turn_token="t-3").to_json()
    ask["credentials"]["copy_of_the_key"] = NG_KEY
    assert client.post("/v1/ask", json=ask, headers=AUTH).status_code == 400
    ref = store.allocate_ref(ctx, "r")
    store.put_result(ctx, Result(ref=ref, tool="alerts_active", recipe=Recipe(tool="alerts_active", args={}),
                                 subject=Subject(object_refs=[]), shape="rows", complete=True,
                                 freshness=Freshness(read_at=1), data=pending_data(1), created_at=1),
                     {"rows": [{"item_id": "vm-1", "name": "app01"}]})
    read = data_request(ref, credentials=creds).to_json()
    assert client.post("/v1/data", json=read, headers=AUTH).status_code >= 400
    assert client.post("/v1/data", json={**read, "credentials": {**read["credentials"], "extra": NG_KEY}},
                       headers=AUTH).status_code == 400

    logged = _everything_logged(caplog)
    assert caplog.records  # the failures were logged - just never with a key
    for secret in (NG_KEY, kit.MODEL_KEY, SERVICE_TOKEN):
        assert secret not in logged
    # and the key NG repeated reached neither the model nor the answer
    shown = json.dumps([model.requests, message])
    assert NG_KEY not in shown and "[key]" in shown


def test_the_services_own_handler_blanks_every_secret_it_was_told_about():
    hide(REMOTE_KEY, "short")
    service_level = logging.getLogger("pyxbotagent").level
    handler = configure_logging(stream=None)
    try:
        record = logging.LogRecord("pyxbotagent.store.memory", logging.INFO, __file__, 1, "read with %s", (REMOTE_KEY,),
                                   None)
        line = handler.format(record)
        assert REMOTE_KEY not in line and HIDDEN in line and "pyxbotagent.store.memory" in line
        assert hidden_in("short words stay") == "short words stay"
        assert logging.getLogger("pyxbotagent.store.memory").isEnabledFor(logging.INFO)
        assert isinstance(handler.formatter, HidingFormatter) and handler.formatter._fmt == LINE_FORMAT
    finally:
        logging.getLogger().removeHandler(handler)
        logging.getLogger("pyxbotagent").setLevel(service_level)
