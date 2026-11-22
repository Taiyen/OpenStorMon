"""A stand-in HTTP/1.1 model server on loopback that keeps connections alive between requests, for testing how the
chat client reuses/retries connections - with real sockets, since none of that happens over a mock transport.
plan(number, body) -> (seconds, what), where what is ANSWER, DROP (close silently), HOLD (wait; nothing sent if the
client leaves first), or a status code."""

from __future__ import annotations

import http.server
import json
import select
import socket
import socketserver
import threading
import time
from typing import Any, Callable

ANSWER = "answer"
DROP = "drop"
HOLD = "hold"

Plan = Callable[[int, bytes], "tuple[float, Any]"]


def completion(number: int) -> dict[str, Any]:
    """The answer to request `number`: one call of search_objects."""
    return {"id": f"chatcmpl-{number}", "model": "served-model",
            "usage": {"prompt_tokens": 10, "completion_tokens": 5},
            "choices": [{"index": 0, "finish_reason": "tool_calls",
                         "message": {"role": "assistant", "content": None,
                                     "tool_calls": [{"id": f"call_{number}", "type": "function",
                                                     "function": {"name": "search_objects",
                                                                  "arguments": json.dumps({"query": "app01"})}}]}}]}


def _gone_within(connection: socket.socket, seconds: float) -> bool:
    """True when the client closed its side of `connection` within `seconds`."""
    until = time.monotonic() + seconds
    while time.monotonic() < until:
        readable, _, _ = select.select([connection], [], [], 0.05)
        if not readable:
            continue
        try:
            return connection.recv(1, socket.MSG_PEEK) == b""
        except OSError:
            return True
    return False


class ModelServer:
    def __init__(self, plan: Plan | None = None, *, answer_headers: dict[str, str] | None = None) -> None:
        self.plan: Plan = plan or (lambda number, body: (0.0, ANSWER))
        self.answer_headers = dict(answer_headers or {})
        self.accepted = 0
        self.bodies: list[bytes] = []
        self.paths: list[str] = []
        self.headers: list[dict[str, str]] = []
        self.answered: list[int] = []
        self.client_left = threading.Event()
        self._seen = threading.Condition()
        outer = self

        class Handler(http.server.BaseHTTPRequestHandler):
            protocol_version = "HTTP/1.1"

            def setup(self) -> None:
                super().setup()
                with outer._seen:
                    outer.accepted += 1

            def do_POST(self) -> None:  # noqa: N802 - the name http.server calls
                body = self.rfile.read(int(self.headers.get("Content-Length") or 0))
                with outer._seen:
                    outer.bodies.append(body)
                    outer.paths.append(self.path)
                    outer.headers.append({key.lower(): value for key, value in self.headers.items()})
                    number = len(outer.bodies)
                    outer._seen.notify_all()
                seconds, what = outer.plan(number, body)
                if what == HOLD:
                    if _gone_within(self.connection, seconds):
                        outer.client_left.set()
                        self.close_connection = True
                        return
                elif seconds:
                    time.sleep(seconds)
                if what == DROP:
                    self.close_connection = True
                    return
                status = what if isinstance(what, int) else 200
                said = json.dumps(completion(number) if status == 200
                                  else {"error": {"type": "server_error"}}).encode()
                self.send_response(status)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(said)))
                for name, value in outer.answer_headers.items():
                    self.send_header(name, value)
                self.end_headers()
                self.wfile.write(said)
                with outer._seen:
                    outer.answered.append(number)
                    outer._seen.notify_all()

            def log_message(self, *args: Any) -> None:
                return None

        self._server = socketserver.ThreadingTCPServer(("127.0.0.1", 0), Handler)
        self._server.daemon_threads = True
        threading.Thread(target=self._server.serve_forever, daemon=True).start()

    @property
    def endpoint(self) -> str:
        host, port = self._server.server_address[:2]
        return f"http://{host}:{port}/v1/chat/completions"

    @property
    def address(self) -> str:
        host, port = self._server.server_address[:2]
        return f"http://{host}:{port}"

    def wait_for(self, count: int, timeout_s: float = 5.0) -> bool:
        """Wait until `count` requests arrived."""
        with self._seen:
            return self._seen.wait_for(lambda: len(self.bodies) >= count, timeout_s)

    def wait_answered(self, number: int, timeout_s: float = 5.0) -> bool:
        """Wait until request `number` was answered."""
        with self._seen:
            return self._seen.wait_for(lambda: number in self.answered, timeout_s)

    def close(self) -> None:
        self._server.shutdown()
        self._server.server_close()


__all__ = ["ANSWER", "DROP", "HOLD", "ModelServer", "completion"]
