"""FakeNg replays recorded public API answers for tests, keyed by method+path+normalized payload; add them via
FakeNg.add(...) or load JSON files. A request with no recording raises MissingRecording, so a fixture gap fails
the test instead of silently passing."""

from __future__ import annotations

import copy
import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Iterable, Mapping

from ..core.bounds import canonical_json, json_bytes
from ..core.errors import HarnessError, NgError
from ..core.threads import NgCall

API_PREFIX = "api/public/v1/"
#: NG's data status door; recordings made before it existed never hold it.
DATA_STATUS_PATH = "data_status"
#: NG's list of OS agents, read beside an answer that shows an OS agent with its own page (compose.links).
OS_AGENTS_PATH = "architecture/os_agents"
#: NG's dictionary of vendors, read once beside the metadata of a turn; recordings made before it never hold it.
VENDORS_PATH = "hostcfg/vendors"


def _definitions_of_a_kind(path: str) -> bool:
    """architecture/class/<class>/hw_type/<platform>/subsystem/<kind>/metrics or /properties."""
    parts = path.strip("/").split("/")
    return (len(parts) == 8 and parts[0] == "architecture" and parts[1] == "class" and parts[3] == "hw_type"
            and parts[5] == "subsystem" and parts[7] in ("metrics", "properties"))


class MissingRecording(HarnessError):
    """A request the test did not record an answer for."""


def normalize_path(path: str) -> str:
    out = str(path).strip().lstrip("/")
    if out.startswith(API_PREFIX):
        out = out[len(API_PREFIX):]
    return out.rstrip("/")


def _query_value(value: Any) -> str:
    if isinstance(value, bool):
        return "true" if value else "false"
    return str(value)


def normalize_params(params: Mapping[str, Any] | None) -> dict[str, Any]:
    """A GET query as the URL carries it: empty values left out, every value a string, lists kept as lists."""
    out: dict[str, Any] = {}
    for key, value in (params or {}).items():
        if value is None or value == "" or value == [] or value == ():
            continue
        if isinstance(value, (list, tuple)):
            out[str(key)] = [_query_value(one) for one in value]
        else:
            out[str(key)] = _query_value(value)
    return out


def request_key(method: str, path: str, payload: Any = None) -> str:
    """The key a request is looked up by: method, normalized path and normalized payload."""
    method = method.upper()
    if method == "GET":
        payload = normalize_params(payload) or None
    tail = "" if payload is None else " " + canonical_json(payload)
    return f"{method} {normalize_path(path)}{tail}"


@dataclass
class Recording:
    method: str
    path: str
    params: dict[str, Any] | None = None
    body: Any = None
    response: Any = None
    error: dict[str, Any] | None = None
    note: str | None = None

    def key(self) -> str:
        return request_key(self.method, self.path, self.params if self.method.upper() == "GET" else self.body)

    def to_json(self) -> dict[str, Any]:
        out: dict[str, Any] = {"method": self.method.upper(), "path": normalize_path(self.path)}
        if self.method.upper() == "GET":
            out["params"] = self.params
        else:
            out["body"] = self.body
        if self.error is not None:
            out["error"] = self.error
        else:
            out["response"] = self.response
        if self.note:
            out["note"] = self.note
        return out

    @classmethod
    def from_json(cls, data: Mapping[str, Any]) -> "Recording":
        """A recording from its file form; `status` and `recorded_at` may ride along but don't affect what plays."""
        unknown = set(data) - {"method", "path", "params", "body", "response", "error", "note", "status",
                               "recorded_at"}
        if unknown or "method" not in data or "path" not in data:
            raise HarnessError(f"not a recording (method, path, params|body, response|error): {sorted(data)}")
        return cls(method=str(data["method"]), path=str(data["path"]), params=data.get("params"),
                   body=data.get("body"), response=data.get("response"), error=data.get("error"),
                   note=data.get("note"))


def write_recordings(path: str | Path, recordings: Iterable[Recording]) -> None:
    """Write recordings as one JSON file in the format FakeNg loads."""
    items = [one.to_json() for one in recordings]
    Path(path).write_text(json.dumps({"recordings": items}, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


class FakeNg:
    """Implements the NgClient interface from recordings."""

    def __init__(self, recordings: Iterable[Recording | Mapping[str, Any]] = (), *,
                 directory: str | Path | None = None) -> None:
        self._queues: dict[str, list[Recording]] = {}
        self._played: set[str] = set()
        self._calls: list[NgCall] = []
        #: Every request made, in order: (method, path, payload).
        self.requests: list[tuple[str, str, Any]] = []
        for one in recordings:
            self.add_recording(one)
        if directory is not None:
            self.load(directory)

    # -- setting up

    def add(self, method: str, path: str, *, params: Mapping[str, Any] | None = None, body: Any = None,
            response: Any = None, error: Mapping[str, Any] | None = None, note: str | None = None) -> "FakeNg":
        """Record one answer (or one error: {status, kind, body}); answers self so adds can be chained."""
        return self.add_recording(Recording(method=method, path=path, params=dict(params) if params else None,
                                            body=body, response=response, error=dict(error) if error else None,
                                            note=note))

    def add_recording(self, recording: Recording | Mapping[str, Any]) -> "FakeNg":
        one = recording if isinstance(recording, Recording) else Recording.from_json(recording)
        self._queues.setdefault(one.key(), []).append(one)
        return self

    def load(self, directory: str | Path) -> int:
        """Load every *.json file under `directory` (sorted by path); answers how many recordings were added."""
        root = Path(directory)
        if not root.is_dir():
            raise HarnessError(f"no recordings directory {root}")
        count = 0
        for path in sorted(root.rglob("*.json")):
            data = json.loads(path.read_text(encoding="utf-8"))
            items = data.get("recordings") if isinstance(data, dict) and "recordings" in data else data
            for item in items if isinstance(items, list) else [items]:
                self.add_recording(item)
                count += 1
        return count

    # -- the NgClient interface

    def get(self, path: str, params: Mapping[str, Any] | None = None, *, timeout_s: float | None = None) -> Any:
        return self._play("GET", path, dict(params) if params else None)

    def post(self, path: str, body: Any = None, *, timeout_s: float | None = None) -> Any:
        return self._play("POST", path, body)

    def take_calls(self) -> list[NgCall]:
        calls, self._calls = self._calls, []
        return calls

    # -- checking

    def unplayed(self) -> list[str]:
        """Keys recorded but never asked for."""
        return sorted(key for key in self._queues if key not in self._played)

    def _play(self, method: str, path: str, payload: Any) -> Any:
        key = request_key(method, path, payload)
        clean_path = normalize_path(path)
        self.requests.append((method, clean_path, copy.deepcopy(payload)))
        queue = self._queues.get(key)
        if not queue and method == "POST" and clean_path == DATA_STATUS_PATH:
            # an unrecorded side read of NG's data status answers as an NG without that door
            self._calls.append(NgCall(method=method, path=clean_path, status=404, ms=0, bytes=0))
            raise NgError(404, clean_path, "status", "not recorded")
        if not queue and method == "GET" and clean_path in (OS_AGENTS_PATH, VENDORS_PATH):
            # an unrecorded side read of NG's list of OS agents or of vendors answers as an NG without that door
            self._calls.append(NgCall(method=method, path=clean_path, status=404, ms=0, bytes=0))
            raise NgError(404, clean_path, "status", "not recorded")
        if (not queue and method == "GET" and clean_path == "exporter/topology/types" and isinstance(payload, dict)
                and payload.get("subsystem")):
            # an unrecorded side read of one kind's own maps answers as an NG without them
            self._calls.append(NgCall(method=method, path=clean_path, status=404, ms=0, bytes=0))
            raise NgError(404, clean_path, "status", "not recorded")
        if not queue and method == "GET" and _definitions_of_a_kind(clean_path):
            # an unrecorded side read of another kind's definitions (a word looked for on the platform's other kinds)
            # answers as an NG without them; the kinds a test reads are recorded by the test
            self._calls.append(NgCall(method=method, path=clean_path, status=404, ms=0, bytes=0))
            raise NgError(404, clean_path, "status", "not recorded")
        if not queue:
            same_path = sorted(one for one in self._queues if one.split(" ", 2)[:2] == [method, clean_path])
            raise MissingRecording(f"no NG recording for {key}. Recorded for this path: {same_path or 'none'}. "
                                   "Add one with FakeNg.add(...) or a recordings file.")
        recording = queue.pop(0) if len(queue) > 1 else queue[0]
        self._played.add(key)
        if recording.error is not None:
            status = recording.error.get("status")
            kind = recording.error.get("kind") or ("status" if status else "connection")
            self._calls.append(NgCall(method=method, path=clean_path, status=status, ms=0, bytes=0))
            raise NgError(status, clean_path, kind, recording.error.get("body"))
        self._calls.append(NgCall(method=method, path=clean_path, status=200, ms=0,
                                  bytes=json_bytes(recording.response)))
        return copy.deepcopy(recording.response)
