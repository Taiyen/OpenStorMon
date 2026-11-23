"""Explicit development-only recording of model HTTP bodies, including retries and token probes.

Headers and URL credentials are never retained. Contents may still contain user data: recordings are local,
private, and unapproved for training until reviewed. Nothing enables this transport in the service by default.
"""

from __future__ import annotations

import copy
import json
import os
import threading
import time
from pathlib import Path
from typing import Any, Iterable

import httpx


class RecordingTransport(httpx.BaseTransport):
    def __init__(self, inner: httpx.BaseTransport, *, secrets: Iterable[str] = ()) -> None:
        self.inner = inner
        self._secrets = tuple(value for value in secrets if value)
        self._entries: list[dict[str, Any]] = []
        self._lock = threading.Lock()

    def handle_request(self, request: httpx.Request) -> httpx.Response:
        started = time.monotonic()
        entry: dict[str, Any] = {"method": request.method, "path": request.url.path,
                                 "started_at_ms": int(time.time() * 1000)}
        if request.content:
            entry["request"] = json.loads(request.content)
        try:
            response = self.inner.handle_request(request)
            response.read()
            entry["status"] = response.status_code
            try:
                entry["response"] = response.json()
            except ValueError:
                entry["response_not_json"] = True
            return response
        except Exception as exc:
            entry["error_type"] = type(exc).__name__
            raise
        finally:
            entry["latency_ms"] = int((time.monotonic() - started) * 1000)
            with self._lock:
                self._entries.append(entry)

    def entries(self) -> list[dict[str, Any]]:
        with self._lock:
            return copy.deepcopy(self._entries)

    def write(self, path: str | Path, *, meta: dict[str, Any] | None = None) -> int:
        entries = self.entries()
        document = {"format": "pyxbot.model-recording/1", "training_approved": False,
                    "meta": meta or {}, "calls": entries}
        text = json.dumps(document, ensure_ascii=False, indent=2) + "\n"
        # Check decoded values too: a secret containing a quote or newline is escaped in JSON.
        def contains_secret(value: Any) -> bool:
            if isinstance(value, str):
                return any(secret in value for secret in self._secrets)
            if isinstance(value, dict):
                return any(contains_secret(key) or contains_secret(item) for key, item in value.items())
            return isinstance(value, list) and any(contains_secret(item) for item in value)

        if contains_secret(document):
            raise ValueError("A configured secret occurs in the recording; nothing was written.")
        target = Path(path)
        target.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        descriptor = os.open(target, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(descriptor, "w", encoding="utf-8") as stream:
            stream.write(text)
        return len(entries)

    def close(self) -> None:
        self.inner.close()
