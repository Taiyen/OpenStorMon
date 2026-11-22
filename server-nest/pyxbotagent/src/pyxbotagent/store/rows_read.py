"""Tracks how far the chat window has scrolled each stored result's rows on its own, so "show more" continues where
the window already is instead of re-sending rows. In-memory only - a restart forgets it, and "show more" then
continues after what the answer itself drew."""

from __future__ import annotations

import threading
from collections import OrderedDict

#: At most this many owners (threads) keep a note; the one written to longest ago is forgotten first.
MAX_OWNERS = 10_000
#: At most this many results per owner keep a note; the oldest note goes first.
MAX_RESULTS_PER_OWNER = 200


class RowsRead:
    """owner id -> result ref -> how many rows from the first one the window has read. Safe to share between
    threads."""

    def __init__(self, *, max_owners: int = MAX_OWNERS, max_results: int = MAX_RESULTS_PER_OWNER) -> None:
        self._lock = threading.Lock()
        self._by_owner: OrderedDict[str, OrderedDict[str, int]] = OrderedDict()
        self._max_owners = max(1, int(max_owners))
        self._max_results = max(1, int(max_results))

    def note(self, owner_id: str, ref: str, upto: int) -> int:
        """Records that the window read `ref` up to row `upto`; a smaller number than before is ignored (high-water mark)."""
        if isinstance(upto, bool) or not isinstance(upto, int) or upto <= 0:
            return self.of(owner_id).get(ref, 0)
        with self._lock:
            held = self._by_owner.pop(owner_id, None) or OrderedDict()
            reached = max(held.pop(ref, 0), upto)
            held[ref] = reached
            while len(held) > self._max_results:
                held.popitem(last=False)
            self._by_owner[owner_id] = held
            while len(self._by_owner) > self._max_owners:
                self._by_owner.popitem(last=False)
            return reached

    def of(self, owner_id: str) -> dict[str, int]:
        """What the window read of each result of this owner (a copy; empty when it read nothing on its own)."""
        with self._lock:
            held = self._by_owner.get(owner_id)
            return dict(held) if held else {}

    def drop(self, owner_id: str) -> None:
        with self._lock:
            self._by_owner.pop(owner_id, None)


__all__ = ["MAX_OWNERS", "MAX_RESULTS_PER_OWNER", "RowsRead"]
