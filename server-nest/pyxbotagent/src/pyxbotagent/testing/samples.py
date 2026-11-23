"""Ready-made contexts, credentials and requests for tests. Every value is a placeholder: the key is not a key, the
address does not resolve, the ids name nothing real."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from ..core.ask import AskRequest
from ..core.catalog_api import Catalog
from ..core.clock import Clock, ManualClock
from ..core.context import CallContext, Client, Credentials
from ..core.datapage import DataRequest
from ..core.protocols import ToolCtx
from .static_catalog import StaticCatalog

#: The time the samples are held at: a Thursday, 10:00 in Prague (08:00 UTC).
SAMPLE_NOW_MS = int(datetime(2026, 9, 24, 8, 0, tzinfo=timezone.utc).timestamp() * 1000)
SAMPLE_THREAD_ID = "5f0c2a4e-8d7b-4c1e-9a3f-2b6d8e1f0a7c"
SAMPLE_MCP_CONTEXT_ID = "tc_" + "0123456789abcdef" * 2
SAMPLE_INSTALLATION = "lab-test"
SAMPLE_USER_ID = 7
SAMPLE_TIMEZONE = "Europe/Prague"
#: Five minutes: what a context lives in these samples.
SAMPLE_LIFETIME_MS = 300_000


def chat_context(*, now_ms: int = SAMPLE_NOW_MS, **overrides: Any) -> CallContext:
    """A chat context issued at `now_ms`, valid for five minutes."""
    fields: dict[str, Any] = {
        "installation_id": SAMPLE_INSTALLATION, "user_id": SAMPLE_USER_ID, "group_ids": [3],
        "thread_id": SAMPLE_THREAD_ID, "mcp_context_id": None, "turn_seq": None, "timezone": SAMPLE_TIMEZONE,
        "channel": "chat", "client": Client(kind="harness", name="pytest", version=None),
        "issued_at": now_ms, "expires_at": now_ms + SAMPLE_LIFETIME_MS,
    }
    fields.update(overrides)
    return CallContext(**fields)


def mcp_context(*, now_ms: int = SAMPLE_NOW_MS, **overrides: Any) -> CallContext:
    fields: dict[str, Any] = {
        "thread_id": None, "mcp_context_id": SAMPLE_MCP_CONTEXT_ID, "channel": "mcp",
        "client": Client(kind="mcp-client", name="pytest", version=None),
    }
    fields.update(overrides)
    return chat_context(now_ms=now_ms, **fields)


def credentials(**overrides: Any) -> Credentials:
    fields: dict[str, Any] = {"ng_api_key": "not-a-real-key-0123456789", "ng_base_url": "https://ng.invalid",
                              "model": None}
    fields.update(overrides)
    return Credentials(**fields)


def ask_request(message: str = "What is the CPU of app01 today?", *, now_ms: int = SAMPLE_NOW_MS,
                **overrides: Any) -> AskRequest:
    fields: dict[str, Any] = {
        "context": chat_context(now_ms=now_ms), "credentials": credentials(), "message": message,
        "turn_token": "turn-1", "page_context": None, "answer_to": None, "stream": False, "dev_options": None,
    }
    fields.update(overrides)
    return AskRequest(**fields)


def data_request(ref: str = "r_1", *, now_ms: int = SAMPLE_NOW_MS, **overrides: Any) -> DataRequest:
    """A read of one page of a stored result of the sample thread, as Nest forwards it."""
    fields: dict[str, Any] = {
        "context": chat_context(now_ms=now_ms), "credentials": credentials(), "thread_id": SAMPLE_THREAD_ID,
        "ref": ref, "offset": 0, "limit": 25, "series_index": None,
    }
    fields.update(overrides)
    return DataRequest(**fields)


def tool_ctx(*, call: CallContext | None = None, sentence: str | None = None, catalog: Catalog | None = None,
             clock: Clock | None = None) -> ToolCtx:
    """What a tool receives beside its arguments; a held clock at SAMPLE_NOW_MS unless another is given."""
    return ToolCtx(call=call or chat_context(), sentence=sentence, catalog=catalog or StaticCatalog(),
                   now=clock or ManualClock(SAMPLE_NOW_MS))
