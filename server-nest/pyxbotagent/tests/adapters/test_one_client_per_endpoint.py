"""Connection reuse and one-retry-only behavior of the shared HTTP client. All names, keys and addresses are placeholders."""

from __future__ import annotations

import inspect
import json
import threading
import time
from typing import Any

import httpcore
import httpx
import pytest

from pyxbotagent.adapters import choose_model, posting
from pyxbotagent.adapters.base import AdapterError
from pyxbotagent.adapters.openai_chat import OpenAIChatAdapter
from pyxbotagent.agent.prompt import chat_message
from pyxbotagent.core import schemas
from pyxbotagent.core.context import ModelConfig
from pyxbotagent.core.stop import StopSignal, stop_with
from pyxbotagent.testing.model_server import ANSWER, DROP, HOLD, ModelServer

PROTOCOL = "openai-chat-completions"
BODY = {"model": "placeholder-model", "messages": [{"role": "user", "content": "What is app01?"}]}
HEADERS = {"Content-Type": "application/json"}
PROXY_VARS = ("HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "NO_PROXY", "http_proxy", "https_proxy", "all_proxy",
              "no_proxy")


@pytest.fixture(autouse=True)
def no_proxy_from_the_shell(monkeypatch):
    """The loopback server is spoken to directly, whatever proxy the shell running the tests has set."""
    for name in PROXY_VARS:
        monkeypatch.delenv(name, raising=False)
    posting.reset_clients()
    yield
    posting.reset_clients()


@pytest.fixture
def served():
    made: list[ModelServer] = []

    def make(plan=None) -> ModelServer:
        made.append(ModelServer(plan))
        return made[-1]

    yield make
    for one in made:
        one.close()


def send(server: ModelServer, *, timeout_s: float = 10.0) -> posting.Posted:
    return posting.post(server.endpoint, body=BODY, headers=HEADERS, transport=None, timeout_s=timeout_s,
                        protocol=PROTOCOL)


def plan_of(*steps: tuple[float, Any]):
    """A plan that answers request n with steps[n - 1], and every later request at once."""
    return lambda number, body: steps[number - 1] if number <= len(steps) else (0.0, ANSWER)

def test_two_calls_to_one_address_go_through_one_client_and_one_connection(served):
    server = served()
    first, second = send(server), send(server)
    assert first.response.status_code == second.response.status_code == 200
    assert server.accepted == 1
    assert (first.connection, second.connection) == ("new", "reused")
    assert posting.client_for(PROTOCOL, server.endpoint, None) is posting.client_for(PROTOCOL, server.endpoint, None)


def test_another_address_gets_its_own_client(served):
    one, other = served(), served()
    assert posting.client_for(PROTOCOL, one.endpoint, None) is not posting.client_for(PROTOCOL, other.endpoint, None)
    send(one), send(other)
    assert one.accepted == other.accepted == 1


def test_a_stand_in_transport_gets_a_client_of_its_own():
    seen: list[bytes] = []

    def service(request: httpx.Request) -> httpx.Response:
        seen.append(request.content)
        return httpx.Response(200, json={"ok": True})

    transport = httpx.MockTransport(service)
    posted = posting.post("https://llm.invalid/v1/chat/completions", body=BODY, headers=HEADERS,
                          transport=transport, timeout_s=5, protocol=PROTOCOL)
    assert posted.response.json() == {"ok": True} and len(seen) == 1
    # nothing is known of a connection a stand-in transport never opened
    assert posted.connection is None
    assert posting.client_for(PROTOCOL, "https://llm.invalid/v1/chat/completions", transport) is not \
        posting.client_for(PROTOCOL, "https://llm.invalid/v1/chat/completions", None)


def test_a_cookie_the_provider_sets_is_never_sent_with_a_later_request(served):
    # a shared client would otherwise carry one request's cookie into another turn's request
    made = ModelServer(answer_headers={"Set-Cookie": "edge_session=placeholder; Path=/"})
    try:
        send(made), send(made)
        assert made.accepted == 1 and all("cookie" not in one for one in made.headers)
    finally:
        made.close()


def test_many_threads_share_one_client_safely(served):
    server = served(lambda number, body: (0.05, ANSWER))
    failures: list[BaseException] = []
    answers: list[int] = []
    lock = threading.Lock()

    def five() -> None:
        for _ in range(5):
            try:
                posted = send(server)
                with lock:
                    answers.append(posted.response.status_code)
            except BaseException as exc:  # noqa: BLE001 - every failure is what the test counts
                with lock:
                    failures.append(exc)

    threads = [threading.Thread(target=five) for _ in range(8)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(30)
    assert not failures and answers == [200] * 40
    # the connections were kept and used again: at most one per thread at a time
    assert server.accepted <= 8


def test_the_adapter_says_how_each_request_reached_the_model(served):
    server = served()
    config = ModelConfig(provider="openai", model="placeholder-model", endpoint=server.endpoint, api_key="sk-x",
                         project_id=None, enabled=True, source="ng-settings")
    adapter = OpenAIChatAdapter(choose_model(config))
    request = {"profile_id": "P-X", "tools": [], "tool_choice": "required", "max_output_tokens": 100,
               "stream": False, "metadata": {"thread_id": None, "turn_seq": 1, "call_no": 1},
               "messages": [chat_message("user", "What is app01?")]}
    first = adapter.complete_once(request, timeout_s=10)
    second = adapter.complete_once(request, timeout_s=10)
    assert first["connection"] == {"new": 1, "reused": 0, "retried": 0}
    assert second["connection"] == {"new": 0, "reused": 1, "retried": 0}
    assert not schemas.errors(second, "model-profile#/$defs/AdapterResponse")

def test_a_kept_connection_the_server_closed_is_asked_once_more_with_the_same_bytes(served):
    server = served(plan_of((0.0, ANSWER), (0.0, DROP)))
    send(server)
    posted = send(server)
    assert posted.response.status_code == 200 and posted.connection == "retried"
    assert len(server.bodies) == 3 and server.bodies[2] == server.bodies[1]
    assert server.accepted == 2


def test_counterexample_a_request_that_fails_on_a_new_connection_is_not_sent_again(served):
    server = served(plan_of((0.0, DROP)))
    with pytest.raises(httpx.RemoteProtocolError):
        send(server)
    assert len(server.bodies) == 1 and server.accepted == 1


def test_counterexample_an_answer_of_the_server_is_not_asked_again(served):
    server = served(plan_of((0.0, ANSWER), (0.0, 500)))
    send(server)
    posted = send(server)
    assert posted.response.status_code == 500 and posted.connection == "reused"
    assert len(server.bodies) == 2


def test_counterexample_a_request_out_of_time_is_not_sent_again(served):
    server = served(plan_of((0.0, ANSWER), (3.0, ANSWER)))
    send(server)
    started = time.monotonic()
    with pytest.raises(httpx.TimeoutException):
        send(server, timeout_s=1.5)
    assert time.monotonic() - started < 2.5
    assert len(server.bodies) == 2


def test_the_second_try_gets_only_what_is_left_of_the_first_ones_time(served):
    # the kept connection fails after 0.6 s; the second try would need 1.8 s, and only 1.4 s of the 2 s are left
    server = served(plan_of((0.0, ANSWER), (0.6, DROP), (1.8, ANSWER)))
    send(server)
    started = time.monotonic()
    with pytest.raises(httpx.TimeoutException):
        send(server, timeout_s=2.0)
    assert time.monotonic() - started < 2.5
    assert len(server.bodies) == 3


def test_counterexample_no_second_try_with_less_than_a_second_left(served):
    server = served(plan_of((0.0, ANSWER), (1.3, DROP)))
    send(server)
    with pytest.raises(httpx.RemoteProtocolError):
        send(server, timeout_s=2.0)
    assert len(server.bodies) == 2


def test_counterexample_a_request_whose_turn_stopped_is_not_sent_again(served):
    server = served(plan_of((0.0, ANSWER), (5.0, HOLD)))
    send(server)
    signal = StopSignal()
    caught: list[BaseException] = []

    def asking() -> None:
        stop_with(signal)
        try:
            send(server)
        except BaseException as exc:  # noqa: BLE001 - what the stopped call ended with is the point
            caught.append(exc)

    thread = threading.Thread(target=asking)
    thread.start()
    assert server.wait_for(2)
    signal.stop()
    thread.join(3)
    assert not thread.is_alive()
    assert isinstance(caught[0], AdapterError) and caught[0].message == posting.STOPPED
    assert server.client_left.wait(1.5)
    assert len(server.bodies) == 2

def test_the_http_libraries_are_the_versions_the_letting_go_was_built_on():
    # pins the httpx/httpcore internals the stop-signal logic relies on, so an upgrade fails here, not silently later
    assert httpx.__version__.startswith("0.28."), httpx.__version__
    assert httpcore.__version__.startswith("1.0."), httpcore.__version__
    assert "network_backend" in inspect.signature(httpcore.ConnectionPool).parameters
    for name in ("read", "write", "close", "start_tls", "get_extra_info"):
        assert callable(getattr(httpcore.NetworkStream, name, None)), name


def test_a_proxy_from_the_environment_is_still_used_and_its_connection_still_found(served, monkeypatch):
    proxy = served()
    monkeypatch.setenv("HTTP_PROXY", proxy.address)
    posting.reset_clients()
    posted = posting.post("http://model.invalid/v1/chat/completions", body=BODY, headers=HEADERS, transport=None,
                          timeout_s=5, protocol=PROTOCOL)
    assert posted.response.status_code == 200 and posted.connection == "new"
    # the request went to the proxy in the absolute form a proxy is asked with
    assert proxy.paths == ["http://model.invalid/v1/chat/completions"]
    assert json.loads(proxy.bodies[0]) == BODY
