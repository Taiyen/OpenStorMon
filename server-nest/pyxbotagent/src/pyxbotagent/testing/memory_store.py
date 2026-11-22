"""MemoryStore for the tests: the very store the service runs on in memory mode (pyxbotagent.store.memory), so the tests
and the service keep one set of laws. Built without limits and without a sweeper unless a test asks for them."""

from __future__ import annotations

from ..store.memory import DAY_MS, MemoryStore

__all__ = ["DAY_MS", "MemoryStore"]
