"""Background sweeper: periodically expires stale result data, drops idle threads past retention, and marks expired
MCP contexts. Reads already treat stale data as expired on their own, so a late sweep never serves stale data -
it only frees room; a failed sweep is logged and retried next tick."""

from __future__ import annotations

import logging
import threading
from typing import Any

LOG = logging.getLogger("pyxbotagent.store.sweeper")

#: How often the store is swept while the service runs.
SWEEP_EVERY_S = 600.0


class Sweeper:
    def __init__(self, store: Any, *, every_s: float = SWEEP_EVERY_S) -> None:
        if every_s <= 0:
            raise ValueError("a sweep interval is above zero")
        self.store = store
        self.every_s = float(every_s)
        self.last: dict[str, int] | None = None
        self._stop = threading.Event()
        self._thread: threading.Thread | None = None

    def start(self) -> "Sweeper":
        if self._thread is None:
            self._thread = threading.Thread(target=self._run, name="pyxbotagent-store-sweeper", daemon=True)
            self._thread.start()
        return self

    def sweep_once(self) -> dict[str, int] | None:
        try:
            self.last = self.store.sweep()
        except Exception:  # noqa: BLE001 - a failed sweep is retried at the next tick
            LOG.exception("the store sweep failed; it runs again in %.0f s", self.every_s)
            return None
        if any(self.last.values()):
            LOG.info("store sweep: %s", self.last)
        return self.last

    def _run(self) -> None:
        while not self._stop.wait(self.every_s):
            self.sweep_once()

    def stop(self, timeout_s: float = 5.0) -> None:
        self._stop.set()
        if self._thread is not None:
            self._thread.join(timeout_s)
            self._thread = None

    @property
    def running(self) -> bool:
        return self._thread is not None and self._thread.is_alive()


__all__ = ["Sweeper", "SWEEP_EVERY_S"]
