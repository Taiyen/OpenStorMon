"""Time as epoch milliseconds, behind a callable so tests can hold it still."""

from __future__ import annotations

import time
from typing import Callable

#: A clock: called with nothing, answers the current time in epoch milliseconds.
Clock = Callable[[], int]


def system_clock() -> int:
    return int(time.time() * 1000)


class ManualClock:
    """A clock that moves only when told to."""

    def __init__(self, now_ms: int) -> None:
        self.now_ms = int(now_ms)

    def __call__(self) -> int:
        return self.now_ms

    def advance(self, ms: int) -> int:
        self.now_ms += int(ms)
        return self.now_ms

    def set(self, now_ms: int) -> None:
        self.now_ms = int(now_ms)
