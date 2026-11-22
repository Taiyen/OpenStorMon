"""Test doubles of the core interfaces: FakeNg (recorded NG answers), MemoryStore (the service's own memory store),
StaticCatalog (a catalog from dictionaries), ready-made samples and the parents NG names inside its rows (ng_rows)."""

from .fake_ng import FakeNg, MissingRecording, Recording, request_key, write_recordings
from .memory_store import MemoryStore
from .ng_rows import as_search_row, parent_object, root_parent, search_parents
from .samples import (SAMPLE_MCP_CONTEXT_ID, SAMPLE_NOW_MS, SAMPLE_THREAD_ID, ask_request, chat_context, credentials,
                      data_request, mcp_context, tool_ctx)
from .static_catalog import StaticCatalog

__all__ = [
    "FakeNg", "MissingRecording", "Recording", "request_key", "write_recordings", "MemoryStore", "StaticCatalog",
    "SAMPLE_NOW_MS", "SAMPLE_THREAD_ID", "SAMPLE_MCP_CONTEXT_ID", "ask_request", "chat_context", "credentials",
    "data_request", "mcp_context", "tool_ctx", "as_search_row", "parent_object", "root_parent", "search_parents",
]
