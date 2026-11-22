"""A stopped/replaced turn tears down its in-flight model request (closing only its own connection, even a shared
kept-alive one), and no further request goes out for it. All names and keys are placeholders."""

from __future__ import annotations

import http.server
import json
import select
import socket
import socketserver
import threading
import time
from typing import Any

import httpx

from pyxbotagent.adapters import choose_model, posting
from pyxbotagent.adapters.base import AdapterError
from pyxbotagent.adapters.openai_chat import OpenAIChatAdapter
from pyxbotagent.agent.prompt import chat_message
from pyxbotagent.agent.turns import TurnBook
from pyxbotagent.core.context import ModelConfig
from pyxbotagent.core.ids import new_uuid
from pyxbotagent.core.model import MESSAGE_CONTRACT
from pyxbotagent.core.stop import StopSignal, stop_with
from pyxbotagent.testing import ask_request
from pyxbotagent.testing.model_server import ANSWER, HOLD, ModelServer

#: How long the stand-in server holds an answer when nobody lets go of the request.
HOLD_S = 5.0
#: How soon the request has to be let go of once the turn was replaced.
LET_GO_S = 1.5


def ollama(endpoint: str) -> ModelConfig:
    return ModelConfig(provider="ollama", model="qwen3.5:9b", endpoint=endpoint, api_key=None, project_id=None,
                       enabled=True, source="ng-settings")


def request() -> dict[str, Any]:
    tools = [{"name": "search_objects", "description": "Find objects.",
              "parameters": {"type": "object", "properties": {"query": {"type": "string"}}}}]
    return {"profile_id": "P-X", "tools": tools, "tool_choice": "required", "max_output_tokens": 2000,
            "stream": False, "metadata": {"thread_id": None, "turn_seq": 1, "call_no": 1},
            "messages": [chat_message("user", "What is app01?")]}


def plain_answer() -> dict[str, Any]:
    return {"id": "c", "model": "qwen3.5:9b", "usage": {"prompt_tokens": 10, "completion_tokens": 5},
            "choices": [{"index": 0, "finish_reason": "stop",
                         "message": {"role": "assistant", "content": "It is a server."}}]}


def ready(handle) -> dict[str, Any]:
    block = {"id": "b_1", "type": "text", "state": "ready", "title": None, "fallback_text": "Done.", "claim_ids": [],
             "badges": [], "error": None, "config": {"markdown": "Done.", "citations": []}}
    return {"schema_version": MESSAGE_CONTRACT, "id": new_uuid(), "thread_id": handle.ctx.thread_id,
            "turn_seq": handle.seq, "role": "assistant", "state": "ready", "handler": "agent",
            "created_at": handle.clock(), "blocks": [block], "claims": [], "trace": [], "usage": None,
            "standing": None, "error": None, "turn_ms": handle.elapsed_ms()}


class HeldAnswers:
    """A model server on the loopback address: it answers a POST only after HOLD_S, and notes a client that went
    away before that."""

    def __init__(self) -> None:
        self.arrived = threading.Event()
        self.client_left = threading.Event()
        outer = self

        class Handler(http.server.BaseHTTPRequestHandler):
            def do_POST(self) -> None:  # noqa: N802 - the name http.server calls
                self.rfile.read(int(self.headers.get("Content-Length") or 0))
                outer.arrived.set()
                until = time.monotonic() + HOLD_S
                while time.monotonic() < until:
                    readable, _, _ = select.select([self.connection], [], [], 0.05)
                    if readable:
                        try:
                            gone = self.connection.recv(1, socket.MSG_PEEK) == b""
                        except OSError:
                            gone = True
                        if gone:
                            outer.client_left.set()
                            return
                said = json.dumps(plain_answer()).encode()
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(said)))
                self.end_headers()
                self.wfile.write(said)

            def log_message(self, *args: Any) -> None:
                return None

        self.server = socketserver.ThreadingTCPServer(("127.0.0.1", 0), Handler)
        self.server.daemon_threads = True
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    @property
    def endpoint(self) -> str:
        host, port = self.server.server_address[:2]
        return f"http://{host}:{port}/v1/chat/completions"

    def close(self) -> None:
        self.server.shutdown()
        self.server.server_close()


def _run_aside(book: TurnBook, token: str, work) -> dict[str, Any]:
    # runs the turn in its own thread; the returned dict is filled in with the answer once it's done
    answer: dict[str, Any] = {}
    thread = threading.Thread(target=lambda: answer.update(book.run(ask_request("slow", turn_token=token), work)),
                              daemon=True)
    thread.start()
    answer["_thread"] = thread
    return answer


def test_a_replaced_turn_lets_go_of_the_model_request_it_has_in_flight(store, clock):
    server = HeldAnswers()
    try:
        adapter = OpenAIChatAdapter(choose_model(ollama(server.endpoint)))
        book = TurnBook(store, clock=clock, turn_timeout_s=30, replace_wait_s=0.3)
        ended = threading.Event()

        def asking(handle):
            try:
                adapter.complete_once(request(), timeout_s=20)
            except AdapterError:
                pass
            ended.set()
            handle.raise_if_stopped()
            return ready(handle)

        first = _run_aside(book, "t-held", asking)
        assert server.arrived.wait(5)
        second = book.run(ask_request("something else", turn_token="t-new"), ready)
        first["_thread"].join(5)
        assert first["state"] == "cancelled" and second["state"] == "ready"
        # the model's server saw the client go, and the replaced turn's call ended with it
        assert server.client_left.wait(LET_GO_S)
        assert ended.wait(LET_GO_S)
    finally:
        server.close()


def test_no_reminder_goes_out_for_a_turn_that_has_stopped(store, clock):
    # a plain answer is normally followed by a reminder, but not once the turn that asked has stopped
    bodies: list[dict[str, Any]] = []
    arrived, answer_now = threading.Event(), threading.Event()

    def service(request_: httpx.Request) -> httpx.Response:
        bodies.append(json.loads(request_.content))
        arrived.set()
        answer_now.wait(5)
        return httpx.Response(200, json=plain_answer())

    adapter = OpenAIChatAdapter(choose_model(ollama("http://ollama.invalid:11434")),
                                transport=httpx.MockTransport(service))
    assert adapter.reminders > 0
    book = TurnBook(store, clock=clock, turn_timeout_s=30, replace_wait_s=0.3)
    ended = threading.Event()

    def asking(handle):
        try:
            adapter.complete(request(), timeout_s=20)
        except AdapterError:
            pass
        ended.set()
        handle.raise_if_stopped()
        return ready(handle)

    first = _run_aside(book, "t-reminded", asking)
    assert arrived.wait(5)
    book.run(ask_request("something else", turn_token="t-newer"), ready)
    answer_now.set()
    assert ended.wait(5)
    first["_thread"].join(5)
    assert first["state"] == "cancelled"
    assert len(bodies) == 1


def said(text: str) -> dict[str, Any]:
    return {**request(), "messages": [chat_message("user", text)]}


def test_a_replaced_turn_lets_go_of_its_request_on_a_kept_connection_and_of_nothing_else(store, clock):
    def plan(number: int, body: bytes):
        text = json.loads(body)["messages"][-1]["content"]
        return {"slow": (HOLD_S, HOLD), "other turn": (1.0, ANSWER)}.get(text, (0.0, ANSWER))

    posting.reset_clients()
    server = ModelServer(plan)
    try:
        choice = choose_model(ollama(server.endpoint))
        adapter = OpenAIChatAdapter(choice)
        book = TurnBook(store, clock=clock, turn_timeout_s=30, replace_wait_s=0.3)
        ended = threading.Event()

        def asking(handle):
            adapter.complete_once(said("quick"), timeout_s=20)
            try:
                adapter.complete_once(said("slow"), timeout_s=20)
            except AdapterError:
                pass
            ended.set()
            handle.raise_if_stopped()
            return ready(handle)

        first = _run_aside(book, "t-kept", asking)
        assert server.wait_for(2)
        # the second request of the turn went out over the connection its first request left open
        assert server.accepted == 1

        # meanwhile another turn asks the same server, and is answered after a second
        other: dict[str, Any] = {}

        def another_turn() -> None:
            stop_with(StopSignal())
            other["answer"] = OpenAIChatAdapter(choice).complete_once(said("other turn"), timeout_s=20)

        elsewhere = threading.Thread(target=another_turn, daemon=True)
        elsewhere.start()
        assert server.wait_for(3)

        book.run(ask_request("something else", turn_token="t-newer"), ready)
        assert server.client_left.wait(LET_GO_S)
        assert ended.wait(LET_GO_S)
        first["_thread"].join(5)
        assert first["state"] == "cancelled"
        # counter-example: the other turn's request on the same server was not let go of
        elsewhere.join(5)
        assert other["answer"]["tool_calls"][0]["name"] == "search_objects"
        assert server.wait_answered(3)
    finally:
        server.close()
        posting.reset_clients()
