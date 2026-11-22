"""Wraps an NgClient so each call gets min(its own limit, turn time left minus a reserve); too little left fails fast as NgCallNotSent instead of running past the turn."""

from __future__ import annotations

from typing import Any, Callable, Mapping

from .errors import NgError
from .protocols import NgClient
from .threads import NgCall

#: An NG call is not sent with less time than this; it would only fail later and hold the turn meanwhile.
MIN_NG_CALL_S = 2.0


class NgCallNotSent(NgError):
    """An NG call left unsent because the turn had no time left for it. It reads as a timeout everywhere."""

    unsent_for_time = True

    def __init__(self, path: str, left_s: float) -> None:
        super().__init__(None, str(path or "").strip().lstrip("/"), "timeout",
                         f"not sent: {max(0.0, left_s):.1f} s left for NG calls in this turn", ms=0)


class TimedNg:
    """The NgClient of a turn, each call limited to the turn's time left less `reserve_s` (see the module text)."""

    def __init__(self, inner: NgClient, remaining_s: Callable[[], float], *, reserve_s: float) -> None:
        self._inner = inner
        self._remaining_s = remaining_s
        self.reserve_s = max(0.0, float(reserve_s))

    def __repr__(self) -> str:
        return f"TimedNg({self._inner!r}, reserve_s={self.reserve_s:g})"

    @property
    def inner(self) -> NgClient:
        return self._inner

    def left_s(self) -> float:
        """How long an NG call started now may take."""
        return float(self._remaining_s()) - self.reserve_s

    def limit_for(self, path: str, asked_s: float | None) -> float:
        """The time limit for a call: what's asked for (or the client's own), capped to time left; raises NgCallNotSent if too little remains."""
        left = self.left_s()
        if left < MIN_NG_CALL_S:
            raise NgCallNotSent(path, left)
        own = asked_s if asked_s else getattr(self._inner, "timeout_s", None)
        if isinstance(own, (int, float)) and not isinstance(own, bool) and own > 0:
            return min(float(own), left)
        return left

    def get(self, path: str, params: Mapping[str, Any] | None = None, *, timeout_s: float | None = None) -> Any:
        return self._inner.get(path, params, timeout_s=self.limit_for(path, timeout_s))

    def post(self, path: str, body: Any = None, *, timeout_s: float | None = None) -> Any:
        return self._inner.post(path, body, timeout_s=self.limit_for(path, timeout_s))

    def take_calls(self) -> list[NgCall]:
        return self._inner.take_calls()

    def __getattr__(self, name: str) -> Any:
        # only reached for what this wrapper does not define itself: the wrapped client's own attributes
        if name.startswith("_"):
            raise AttributeError(name)
        return getattr(self._inner, name)


__all__ = ["MIN_NG_CALL_S", "NgCallNotSent", "TimedNg"]
