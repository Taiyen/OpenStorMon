"""HTTP transport for model adapters: one shared httpx client per protocol+address with keepalive, one retry when a
kept connection turns out closed, and in-flight requests torn down when their turn stops (so a stopped turn doesn't
keep tying up a local model). Each connection keeps a duplicated socket so a stop can shut it from another thread
without disturbing other requests sharing the same client."""

from __future__ import annotations

import contextlib
import contextvars
import logging
import socket
import threading
import time
from http.cookiejar import CookieJar, DefaultCookiePolicy
from typing import Any, Iterable, NamedTuple

import httpcore
import httpx

from ..core import logs
from ..core.stop import current_stop
from .base import AdapterError

STOPPED = "The request to the language model was let go of: its turn had stopped."
#: Chosen, not documented by any provider: long enough for a slow tool and the pause between turns.
KEEPALIVE_S = 60.0
LIMITS = httpx.Limits(max_connections=100, max_keepalive_connections=20, keepalive_expiry=KEEPALIVE_S)
#: Chosen, not measured.
MIN_RETRY_S = 1.0
CLOSED_UNDER_IT = (httpx.RemoteProtocolError, httpx.ReadError, httpx.WriteError, httpx.ConnectError)
NEW, REUSED, RETRIED = "new", "reused", "retried"
CONNECTION_STATES = (NEW, REUSED, RETRIED)
LOG = logging.getLogger("pyxbotagent.adapters")
#: Enough for the server's own words (vLLM's "Grammar error: Unimplemented keys: ..."), not a whole echoed prompt.
REFUSAL_CHARS = 500
_KEY_HEADERS = ("authorization", "x-api-key", "api-key")

#: Guards claiming a connection and shutting it so the two never interleave.
_CLAIMS = threading.Lock()


class _Request:
    """One request to the model, tracking the connections it claimed and whether it was asked to let go."""

    def __init__(self) -> None:
        self.claimed: list[_Stream] = []
        self.seen = False
        self.reused = False
        self.answered = False
        self.shut = False

    def trace(self, event: str, info: dict[str, Any]) -> None:
        # give up the connection before the pool can hand it to another request
        if event.endswith("response_closed.started"):
            self.give_up()

    def let_go(self) -> None:
        """Called from the thread that stops the turn: shut every connection this request still claims."""
        with _CLAIMS:
            self.shut = True
            for stream in self.claimed:
                if stream.owner is self:
                    stream.shut()

    def give_up(self) -> None:
        with _CLAIMS:
            for stream in self.claimed:
                if stream.owner is self:
                    stream.owner = None
            self.claimed = []

    @property
    def how(self) -> str | None:
        """new or reused; None when the request went over no connection this module saw (a stand-in transport)."""
        return (REUSED if self.reused else NEW) if self.seen else None


#: The request the thread is sending now; the backend and the connections read it.
_SENDING: contextvars.ContextVar[_Request | None] = contextvars.ContextVar("pyxbotagent_model_request", default=None)


class _Stream(httpcore.NetworkStream):
    """A connection of the pool, with the duplicate of its socket that can shut it from another thread."""

    def __init__(self, inner: httpcore.NetworkStream, held: socket.socket | None, opened_for: _Request | None) -> None:
        self._inner = inner
        self._held = held
        self._opened_for = opened_for
        #: The request that uses this connection now, if any.
        self.owner: _Request | None = None

    def claim(self) -> _Request | None:
        request = _SENDING.get()
        if request is None:
            return None
        with _CLAIMS:
            if self.owner is not request:
                self.owner = request
                request.claimed.append(self)
                request.seen = True
                request.reused = self._opened_for is not request
            if request.shut:
                self.shut()
        return request

    def shut(self) -> None:
        """Shut the connection (the caller holds _CLAIMS)."""
        if self._held is not None:
            with contextlib.suppress(OSError):
                self._held.shutdown(socket.SHUT_RDWR)

    def read(self, max_bytes: int, timeout: float | None = None) -> bytes:
        request = self.claim()
        data = self._inner.read(max_bytes, timeout)
        if data and request is not None:
            request.answered = True
        return data

    def write(self, buffer: bytes, timeout: float | None = None) -> None:
        self.claim()
        self._inner.write(buffer, timeout)

    def close(self) -> None:
        try:
            self._inner.close()
        finally:
            self._release()

    def start_tls(self, ssl_context: Any, server_hostname: str | None = None,
                  timeout: float | None = None) -> httpcore.NetworkStream:
        # TLS is wrapped around the connection's socket; the duplicate taken before it stays what shuts it
        try:
            self._inner = self._inner.start_tls(ssl_context, server_hostname, timeout)
        except BaseException:
            self._release()
            raise
        return self

    def get_extra_info(self, info: str) -> Any:
        return self._inner.get_extra_info(info)

    def _release(self) -> None:
        with _CLAIMS:
            held, self._held = self._held, None
        if held is not None:
            with contextlib.suppress(OSError):
                held.close()


class _Backend(httpcore.NetworkBackend):
    """httpcore's own backend, with every connection it opens kept so that a stop can find and shut it."""

    def __init__(self) -> None:
        self._inner = httpcore.SyncBackend()

    def connect_tcp(self, host: str, port: int, timeout: float | None = None, local_address: str | None = None,
                    socket_options: Iterable[Any] | None = None) -> httpcore.NetworkStream:
        request = self._opening()
        stream = self._inner.connect_tcp(host, port, timeout=timeout, local_address=local_address,
                                         socket_options=socket_options)
        return _kept(stream, request)

    def connect_unix_socket(self, path: str, timeout: float | None = None,
                            socket_options: Iterable[Any] | None = None) -> httpcore.NetworkStream:
        request = self._opening()
        stream = self._inner.connect_unix_socket(path, timeout=timeout, socket_options=socket_options)
        return _kept(stream, request)

    def sleep(self, seconds: float) -> None:
        self._inner.sleep(seconds)

    @staticmethod
    def _opening() -> _Request | None:
        # the request now goes over a connection opened for it, whatever it went over before
        request = _SENDING.get()
        if request is not None:
            request.reused = False
        return request


def _kept(stream: httpcore.NetworkStream, request: _Request | None) -> _Stream:
    sock = stream.get_extra_info("socket")
    held = None
    if isinstance(sock, socket.socket):
        with contextlib.suppress(OSError):
            held = sock.dup()
    kept = _Stream(stream, held, request)
    # a connection opened for a request is that request's from the start, its TLS handshake included
    kept.claim()
    return kept


_BACKEND = _Backend()
_CLIENTS: dict[tuple[str, str, Any], httpx.Client] = {}
_CLIENTS_LOCK = threading.Lock()


def _no_cookies() -> CookieJar:
    """A shared client must not carry a cookie from one turn/person's requests into another's."""
    return CookieJar(policy=DefaultCookiePolicy(allowed_domains=[]))


def _new_client(transport: httpx.BaseTransport | None) -> httpx.Client:
    if transport is not None:
        return httpx.Client(transport=transport, timeout=None, cookies=_no_cookies())
    client = httpx.Client(limits=LIMITS, timeout=None, cookies=_no_cookies())
    # route every pool's connections through our backend, so a stop can find and shut them
    for one in (client._transport, *client._mounts.values()):
        pool = getattr(one, "_pool", None)
        if pool is not None:
            pool._network_backend = _BACKEND
    return client


def client_for(protocol: str, url: str, transport: httpx.BaseTransport | None) -> httpx.Client:
    """The one client of this process for `protocol` and `url`; a stand-in transport gets one of its own."""
    key = (protocol, url, transport)
    with _CLIENTS_LOCK:
        client = _CLIENTS.get(key)
        if client is None:
            client = _CLIENTS[key] = _new_client(transport)
        return client


def reset_clients() -> None:
    """Close every client this process holds and forget them: when the service stops, and between tests."""
    with _CLIENTS_LOCK:
        clients = list(_CLIENTS.values())
        _CLIENTS.clear()
    for client in clients:
        with contextlib.suppress(Exception):
            client.close()


class Posted(NamedTuple):
    """The provider's reply, and how the request reached it: new, reused or retried (None when nothing is known of
    the connection - a stand-in transport opens none)."""

    response: httpx.Response
    connection: str | None


def _closed_under(exc: httpx.HTTPError, request: _Request) -> bool:
    """True when the request failed because the kept connection it went over was closed before any answer came."""
    return isinstance(exc, CLOSED_UNDER_IT) and request.reused and not request.answered


def _log_refusal(url: httpx.URL, response: httpx.Response, headers: httpx.Headers) -> None:
    """Log what the model's server said when it refused a request; the chat shows only the status and type."""
    text = " ".join(response.text.split())
    for name in _KEY_HEADERS:
        value = headers.get(name) or ""
        # the longer one first, so no part of the key is left behind
        for secret in (value, value.removeprefix("Bearer ").strip()):
            if len(secret) >= logs.MIN_SECRET_CHARS:
                text = text.replace(secret, logs.HIDDEN)
    LOG.warning("the language model service %s://%s%s answered %s: %s", url.scheme, url.netloc.decode(), url.path,
                response.status_code, text[:REFUSAL_CHARS] or "(no text)")


def post(url: str, *, body: dict[str, Any], headers: dict[str, str], transport: httpx.BaseTransport | None,
         timeout_s: float, protocol: str = "") -> Posted:
    """POSTs `body`, retrying once on a dead kept connection; raises AdapterError if the turn stopped."""
    stop = current_stop()
    client = client_for(protocol, url, transport)
    deadline = time.monotonic() + max(1.0, float(timeout_s))
    content: bytes | None = None
    sent_headers: Any = headers
    retried = False
    while True:
        if stop is not None and stop.stopped:
            raise AdapterError("internal_error", STOPPED)
        request = _Request()
        left = max(0.0, deadline - time.monotonic())
        built = client.build_request("POST", url, json=body if content is None else None, content=content,
                                     headers=sent_headers, timeout=httpx.Timeout(left),
                                     extensions={"trace": request.trace})
        # a second try sends exactly the bytes of the first
        content, sent_headers = built.content, built.headers
        waiting = stop.while_waiting(request.let_go) if stop is not None else contextlib.nullcontext()
        token = _SENDING.set(request)
        try:
            with waiting:
                response = client.send(built)
        except httpx.HTTPError as exc:
            if stop is not None and stop.stopped:
                raise AdapterError("internal_error", STOPPED) from None
            if retried or not _closed_under(exc, request) or deadline - time.monotonic() < MIN_RETRY_S:
                raise
            retried = True
            continue
        finally:
            _SENDING.reset(token)
            request.give_up()
        if response.status_code >= 400:
            _log_refusal(built.url, response, built.headers)
        return Posted(response, RETRIED if retried else request.how)


def counted(*states: str | None) -> dict[str, int] | None:
    """How the requests of one call reached the model, counted (AdapterResponse.connection); None when nothing is
    known of any of them."""
    known = [one for one in states if one in CONNECTION_STATES]
    if not known:
        return None
    return {state: known.count(state) for state in CONNECTION_STATES}


def added(*counts: dict[str, int] | None) -> dict[str, int] | None:
    """The counts of several calls taken together; None when none of them knows anything."""
    known = [one for one in counts if isinstance(one, dict)]
    if not known:
        return None
    return {state: sum(int(one.get(state) or 0) for one in known) for state in CONNECTION_STATES}


__all__ = ["CONNECTION_STATES", "KEEPALIVE_S", "LIMITS", "MIN_RETRY_S", "NEW", "Posted", "REUSED", "RETRIED",
           "STOPPED", "added", "client_for", "counted", "post", "reset_clients"]
