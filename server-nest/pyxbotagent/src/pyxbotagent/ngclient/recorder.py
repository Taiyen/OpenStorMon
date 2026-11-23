"""RecordingNg wraps a live NG client, keeping every call's request and answer/error for replay in tests (see FakeNg).
Requests carry no headers, so no key is ever recorded; write() also refuses if a given secret appears in the text."""

from __future__ import annotations

import copy
import json
import threading
from pathlib import Path
from typing import Any, Iterable, Mapping

from ..core.clock import Clock, system_clock
from ..core.errors import NgError
from ..core.protocols import NgClient
from ..core.threads import NgCall
from ..testing.fake_ng import Recording
from .http import clean_params, clean_path


class RecordingNg:
    """Implements the NgClient interface over another client and keeps every call with its answer or error."""

    def __init__(self, inner: NgClient, *, clock: Clock = system_clock) -> None:
        self.inner = inner
        self.clock = clock
        self._lock = threading.Lock()
        self._entries: list[dict[str, Any]] = []

    @property
    def wide_timeout_s(self) -> float | None:
        return getattr(self.inner, "wide_timeout_s", None)

    # -- the NgClient interface

    def get(self, path: str, params: Mapping[str, Any] | None = None, *, timeout_s: float | None = None) -> Any:
        sent = clean_params(params) or None
        return self._through({"method": "GET", "path": clean_path(path), "params": sent},
                             lambda: self.inner.get(path, params, timeout_s=timeout_s))

    def post(self, path: str, body: Any = None, *, timeout_s: float | None = None) -> Any:
        return self._through({"method": "POST", "path": clean_path(path), "body": copy.deepcopy(body)},
                             lambda: self.inner.post(path, body, timeout_s=timeout_s))

    def take_calls(self) -> list[NgCall]:
        return self.inner.take_calls()

    # -- keeping

    def _through(self, entry: dict[str, Any], call) -> Any:
        entry["recorded_at"] = int(self.clock())
        try:
            answer = call()
        except NgError as exc:
            error: dict[str, Any] = {"status": exc.status, "kind": exc.kind, "body": exc.body}
            data = getattr(exc, "data", None)
            if data is not None:
                error["data"] = copy.deepcopy(data)
            entry["error"] = error
            self._keep(entry)
            raise
        entry["response"] = copy.deepcopy(answer)
        self._keep(entry)
        return answer

    def _keep(self, entry: dict[str, Any]) -> None:
        with self._lock:
            self._entries.append(entry)

    def note_last(self, note: str | None) -> None:
        """Attach a note (why this request is in the set) to the recording made last."""
        with self._lock:
            if self._entries and note:
                self._entries[-1]["note"] = str(note)

    def entries(self) -> list[dict[str, Any]]:
        """The recordings in their file form, in the order the calls finished."""
        with self._lock:
            return copy.deepcopy(self._entries)

    def recordings(self) -> list[Recording]:
        return [Recording.from_json(entry) for entry in self.entries()]

    def document(self, meta: Mapping[str, Any] | None = None) -> dict[str, Any]:
        """The file content: {"meta": ..., "recordings": [...]}; FakeNg reads the recordings and ignores the meta."""
        out: dict[str, Any] = {}
        if meta:
            out["meta"] = dict(meta)
        out["recordings"] = self.entries()
        return out

    def write(self, path: str | Path, *, meta: Mapping[str, Any] | None = None, secrets: Iterable[str] = (),
              overwrite: bool = False) -> int:
        """Write the recordings as one JSON file; answers how many. Refuses to overwrite an existing file unless
        told to, and refuses to write at all when one of `secrets` appears in the text."""
        target = Path(path)
        if target.exists() and not overwrite:
            raise FileExistsError(f"{target} exists; pass overwrite=True to replace it")
        document = self.document(meta)
        text = json.dumps(document, ensure_ascii=False, indent=2) + "\n"
        for secret in secrets:
            if secret and secret in text:
                raise ValueError("a secret appears in the recordings; nothing was written")
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(text, encoding="utf-8")
        return len(document["recordings"])


__all__ = ["RecordingNg"]
