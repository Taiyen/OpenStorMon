"""NgHttpClient: HTTP client for one call's NG access (own key, no shared instance); unwraps NG's {statusCode, data} and raises NgHttpError with the key stripped out.
Retries only a connection that never opened; every call is logged (never key/body) for take_calls()."""

from __future__ import annotations

import json
import logging
import ssl
import threading
import time
import weakref
from typing import Any, Mapping

import httpx

from .. import __version__
from ..core.bounds import json_text
from ..core.threads import NgCall
from .errors import NgHttpError
from .tls import CertificateUnavailable, pinned_context

LOG = logging.getLogger("pyxbotagent.ngclient")

API_ROOT = "api/public/v1"
#: How long one call may take, whole answer included.
DEFAULT_TIMEOUT_S = 40.0
#: How long a wide call (a scope over a whole kind) may take before the caller splits it by platform.
DEFAULT_WIDE_TIMEOUT_S = 20.0
#: At most this many calls of one client run at the same time (a split by platform).
MAX_PARALLEL_CALLS = 8
#: Characters NG's own message may keep in an error.
ERROR_BODY_CHARS = 300
#: What stands in an error where NG repeated the key of the call.
KEY_BLANKED = "[key]"

KeySource = str  # "credentials" or "env-override"


class _DeadlinePassed(Exception):
    """The answer was still arriving when the call's time was up."""


def api_root_of(base_url: str) -> str:
    """Base URL normalized to the public API root; idempotent if already appended."""
    base = str(base_url or "").strip().rstrip("/")
    if base.endswith("/" + API_ROOT):
        return base
    return f"{base}/{API_ROOT}"


def clean_path(path: str) -> str:
    """Normalizes a path to match trace/recording format; raises ValueError if it could escape the API root (quote segments first with quote_segment)."""
    out = str(path or "").strip().lstrip("/")
    if out.startswith(API_ROOT + "/"):
        out = out[len(API_ROOT) + 1:]
    out = out.rstrip("/")
    if not out:
        raise ValueError("an NG path is needed")
    if "://" in out or any(ch in out for ch in "?#\\") or any(ord(ch) <= 0x20 or ord(ch) == 0x7F for ch in out):
        raise ValueError(f"{out!r} is not a path under the public API root; quote names with quote_segment")
    if any(part in ("", ".", "..") for part in out.split("/")):
        raise ValueError(f"{out!r} is not a path under the public API root")
    return out


def quote_segment(value: Any) -> str:
    """Quotes one path segment (e.g. an object name in relations/<name>)."""
    from urllib.parse import quote

    return quote(str(value), safe="")


def _query_value(value: Any) -> str:
    if isinstance(value, bool):
        return "true" if value else "false"
    return str(value)


def clean_params(params: Mapping[str, Any] | None) -> dict[str, Any]:
    """Query as sent: blanks dropped, lists as repeated keys; the replay double must normalize queries the same way to match recordings."""
    out: dict[str, Any] = {}
    for key, value in (params or {}).items():
        if value is None or value == "" or value == [] or value == ():
            continue
        if isinstance(value, (list, tuple)):
            out[str(key)] = [_query_value(one) for one in value]
        else:
            out[str(key)] = _query_value(value)
    return out


def _said(parsed: Any) -> str:
    if isinstance(parsed, dict):
        for key in ("message", "error"):
            value = parsed.get(key)
            if isinstance(value, list):
                value = "; ".join(str(one) for one in value)
            if value:
                return str(value)
        return ""
    if parsed is None:
        return ""
    return parsed if isinstance(parsed, str) else json_text(parsed)


def _status_of(value: Any) -> int | None:
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def unwrap(status: int, parsed: Any, path: str, *, ms: int | None = None) -> Any:
    """Unwraps NG's {statusCode, data} envelope; the wrapped statusCode only overrides an HTTP 2xx, otherwise the HTTP status is authoritative."""
    wrapped = isinstance(parsed, dict) and "statusCode" in parsed
    code = status
    if wrapped and status < 300:
        code = _status_of(parsed.get("statusCode")) or status
    if code >= 300:
        data = parsed.get("data") if isinstance(parsed, dict) else None
        raise NgHttpError(code, path, "status", _said(parsed)[:ERROR_BODY_CHARS], ms=ms, data=data)
    if wrapped and "data" in parsed:
        return parsed["data"]
    return parsed


class NgHttpClient:
    """NG client for one call; transport is for tests (httpx.MockTransport)."""

    def __init__(self, base_url: str, api_key: str, *, timeout_s: float = DEFAULT_TIMEOUT_S,
                 wide_timeout_s: float = DEFAULT_WIDE_TIMEOUT_S, insecure: bool = False, ca_file: str = "",
                 source: KeySource = "credentials", transport: httpx.BaseTransport | None = None,
                 connect_retries: int = 1) -> None:
        self.api_root = api_root_of(base_url)
        self.timeout_s = float(timeout_s)
        #: A caller that splits a wide call reads this for the first, wide try.
        self.wide_timeout_s = float(wide_timeout_s)
        self.insecure = bool(insecure)
        self.ca_file = "" if self.insecure else str(ca_file or "")
        #: Where the key came from: the call's credentials, or the environment of a dev tool (record_ng).
        self.source = source
        self.connect_retries = max(0, int(connect_retries))
        # uncompressed: gzipped answers over ~1KB have made NG hang instead of responding for whole-kind aggregates
        self._headers = {"apiKey": api_key, "Accept": "application/json", "Accept-Encoding": "identity",
                         "User-Agent": f"pyxbotagent/{__version__}"}
        self._transport = transport
        self._http: httpx.Client | None = None
        self._closer: weakref.finalize | None = None
        self._closed = False
        self._lock = threading.Lock()
        self._calls: list[NgCall] = []

    def __repr__(self) -> str:
        return f"NgHttpClient({self.api_root!r}, source={self.source!r})"

    def _without_key(self, exc: NgHttpError) -> NgHttpError:
        """The error with the key of this client blanked out of what NG said and sent beside it."""
        key = self._headers.get("apiKey") or ""
        if not key:
            return exc
        if key in exc.body:
            exc.body = exc.body.replace(key, KEY_BLANKED)
        if exc.data is not None and key in json_text(exc.data):
            exc.data = None
        return exc

    # -- the NgClient interface

    def get(self, path: str, params: Mapping[str, Any] | None = None, *, timeout_s: float | None = None) -> Any:
        return self._call("GET", path, clean_params(params), None, timeout_s)

    def post(self, path: str, body: Any = None, *, timeout_s: float | None = None) -> Any:
        return self._call("POST", path, None, body, timeout_s)

    def take_calls(self) -> list[NgCall]:
        with self._lock:
            calls, self._calls = self._calls, []
        return calls

    # -- lifetime

    def close(self) -> None:
        with self._lock:
            self._closed = True
            if self._closer is not None:
                self._closer()
            self._http = None

    def __enter__(self) -> "NgHttpClient":
        return self

    def __exit__(self, *exc: Any) -> None:
        self.close()

    def _client(self) -> httpx.Client:
        with self._lock:
            if self._closed:
                raise RuntimeError("this NG client is closed")
            if self._http is None:
                # trust_env off: no proxy from the environment ever sees the key; the API is spoken to directly
                self._http = httpx.Client(
                    verify=self._verify(), transport=self._transport, follow_redirects=False, trust_env=False,
                    limits=httpx.Limits(max_connections=MAX_PARALLEL_CALLS + 2,
                                        max_keepalive_connections=MAX_PARALLEL_CALLS))
                self._closer = weakref.finalize(self, self._http.close)
            return self._http

    def _verify(self) -> bool | ssl.SSLContext:
        if self.insecure:
            return False
        if self.ca_file and self._transport is None:  # a transport of its own never uses the context
            return pinned_context(self.ca_file)
        return True

    def _record(self, method: str, path: str, status: int | None, ms: int, size: int) -> None:
        with self._lock:
            self._calls.append(NgCall(method=method, path=path, status=status, ms=ms, bytes=size))

    def _call(self, method: str, path: str, params: dict[str, Any] | None, body: Any,
              timeout_s: float | None) -> Any:
        clean = clean_path(path)
        limit = float(timeout_s) if timeout_s else self.timeout_s
        if limit <= 0:
            raise ValueError("an NG call needs a time limit above zero")
        content = None
        headers = dict(self._headers)
        if body is not None:
            content = json.dumps(body, ensure_ascii=False, separators=(",", ":"), default=str).encode("utf-8")
            headers["Content-Type"] = "application/json"
        attempt = 0
        while True:
            try:
                return self._once(method, clean, params, content, headers, limit)
            except NgHttpError as exc:
                if exc.not_sent and attempt < self.connect_retries:
                    attempt += 1
                    continue
                raise self._without_key(exc) from None

    def _fail(self, method: str, path: str, started: float, size: int, kind: str, said: str,
              status: int | None = None, *, not_sent: bool = False) -> NgHttpError:
        ms = int((time.monotonic() - started) * 1000)
        self._record(method, path, status, ms, size)
        LOG.warning("NG %s %s did not answer (%s) after %d ms", method, path, kind, ms)
        return NgHttpError(status, path, kind, said, ms=ms, not_sent=not_sent)

    def _once(self, method: str, path: str, params: dict[str, Any] | None, content: bytes | None,
              headers: dict[str, str], limit: float) -> Any:
        url = f"{self.api_root}/{path}"
        started = time.monotonic()
        deadline = started + limit
        status: int | None = None
        size = 0
        chunks: list[bytes] = []
        try:
            http = self._client()
        except CertificateUnavailable as exc:
            LOG.warning("%s", exc)
            raise self._fail(method, path, started, size, "connection", str(exc), not_sent=True) from None
        try:
            with http.stream(method, url, params=params or None, content=content, headers=headers,
                             timeout=httpx.Timeout(limit)) as response:
                status = response.status_code
                for chunk in response.iter_bytes():
                    chunks.append(chunk)
                    size += len(chunk)
                    if time.monotonic() > deadline:
                        raise _DeadlinePassed()
        except (_DeadlinePassed, httpx.TimeoutException):
            raise self._fail(method, path, started, size, "timeout", f"no whole answer within {limit:g} s") from None
        except httpx.ConnectError as exc:
            raise self._fail(method, path, started, size, "connection", type(exc).__name__, not_sent=True) from None
        except (httpx.RemoteProtocolError, httpx.ReadError, httpx.DecodingError) as exc:
            kind = "incomplete" if status is not None else "connection"
            raise self._fail(method, path, started, size, kind, type(exc).__name__) from None
        except httpx.HTTPError as exc:
            raise self._fail(method, path, started, size, "connection", type(exc).__name__) from None
        ms = int((time.monotonic() - started) * 1000)
        self._record(method, path, status, ms, size)
        raw = b"".join(chunks)
        parsed: Any = None
        if raw.strip():
            try:
                parsed = json.loads(raw.decode("utf-8"))
            except (UnicodeDecodeError, ValueError):
                said = raw[:ERROR_BODY_CHARS].decode("utf-8", "replace")
                if status >= 300:
                    LOG.warning("NG %s %s answered %s after %d ms", method, path, status, ms)
                    raise NgHttpError(status, path, "status", said, ms=ms) from None
                LOG.warning("NG %s %s answered %s with a body that is not JSON", method, path, status)
                raise NgHttpError(status, path, "not_json", said, ms=ms) from None
        try:
            return unwrap(status, parsed, path, ms=ms)
        except NgHttpError as exc:
            LOG.warning("NG %s %s answered %s after %d ms", method, path, exc.status, ms)
            raise


__all__ = ["API_ROOT", "DEFAULT_TIMEOUT_S", "DEFAULT_WIDE_TIMEOUT_S", "MAX_PARALLEL_CALLS", "NgHttpClient",
           "api_root_of", "clean_params", "clean_path", "quote_segment", "unwrap"]
