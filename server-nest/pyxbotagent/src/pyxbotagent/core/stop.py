"""Lets a stopped turn release whatever it's waiting on right now (e.g. a model request), instead of a local model
finishing an answer nobody's waiting for. The signal for the current thread's work is found with current_stop()."""

from __future__ import annotations

import contextlib
import contextvars
import logging
import threading
from typing import Callable, Iterator

LOG = logging.getLogger("pyxbotagent.stop")


class StopSignal:
    """Stopped once, from any thread; waits are released immediately, including ones started after the stop."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._stopped = False
        self._waiting: dict[int, Callable[[], None]] = {}
        self._next = 0

    @property
    def stopped(self) -> bool:
        with self._lock:
            return self._stopped

    def stop(self) -> None:
        with self._lock:
            if self._stopped:
                return
            self._stopped = True
            waiting = list(self._waiting.values())
            self._waiting.clear()
        for let_go in waiting:
            _let_go(let_go)

    @contextlib.contextmanager
    def while_waiting(self, let_go: Callable[[], None]) -> Iterator[None]:
        """While the block runs, a stop calls `let_go` (from the thread that stops the work)."""
        with self._lock:
            now = self._stopped
            if not now:
                key = self._next
                self._next += 1
                self._waiting[key] = let_go
        if now:
            _let_go(let_go)
        try:
            yield
        finally:
            if not now:
                with self._lock:
                    self._waiting.pop(key, None)


def _let_go(let_go: Callable[[], None]) -> None:
    try:
        let_go()
    except Exception:  # noqa: BLE001 - letting go is best effort; the stopped work ends either way
        LOG.exception("letting go of a stopped piece of work failed")


_CURRENT: contextvars.ContextVar[StopSignal | None] = contextvars.ContextVar("pyxbotagent_stop", default=None)


def current_stop() -> StopSignal | None:
    """The stop signal of the work running in this thread, or None outside such work."""
    return _CURRENT.get()


def stop_with(signal: StopSignal | None) -> None:
    """The work running in this thread from now on stops with `signal`."""
    _CURRENT.set(signal)


__all__ = ["StopSignal", "current_stop", "stop_with"]
