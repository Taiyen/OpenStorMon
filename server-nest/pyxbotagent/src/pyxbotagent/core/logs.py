"""Service log setup: one stderr handler, service records from INFO up (needed to explain e.g. "data is no longer kept"), everyone else from WARNING; every registered secret is written as "[hidden]"."""

from __future__ import annotations

import logging
import sys
import threading
from typing import IO, Iterable

#: The logger every part of the service writes under (pyxbotagent.store.memory, pyxbotagent.turns, ...).
SERVICE_LOGGER = "pyxbotagent"
LINE_FORMAT = "%(asctime)s %(levelname)s %(name)s: %(message)s"
HIDDEN = "[hidden]"
#: Shorter strings are not hidden: they would blank out ordinary words, and no key is that short.
MIN_SECRET_CHARS = 8

_SECRETS: set[str] = set()
_LOCK = threading.Lock()


def hide(*secrets: str | None) -> None:
    """Register secrets the log must never show."""
    with _LOCK:
        _SECRETS.update(one for one in secrets if isinstance(one, str) and len(one) >= MIN_SECRET_CHARS)


def hidden_in(text: str) -> str:
    """The text with every registered secret replaced, longest first (a secret that contains another)."""
    with _LOCK:
        secrets = sorted(_SECRETS, key=len, reverse=True)
    for secret in secrets:
        if secret in text:
            text = text.replace(secret, HIDDEN)
    return text


class HidingFormatter(logging.Formatter):
    """A formatter that writes no registered secret, in the message or in a traceback."""

    def format(self, record: logging.LogRecord) -> str:
        return hidden_in(super().format(record))


class _ServiceHandler(logging.StreamHandler):
    """The handler configure_logging installs; a second call replaces it instead of adding another."""


def configure_logging(*, level: int = logging.INFO, stream: IO[str] | None = None,
                      secrets: Iterable[str | None] = ()) -> logging.Handler:
    """Set the service's logging up (once per process; a repeated call replaces the handler it made)."""
    hide(*secrets)
    root = logging.getLogger()
    for handler in list(root.handlers):
        if isinstance(handler, _ServiceHandler):
            root.removeHandler(handler)
    handler = _ServiceHandler(stream if stream is not None else sys.stderr)
    handler.setFormatter(HidingFormatter(LINE_FORMAT))
    root.addHandler(handler)
    logging.getLogger(SERVICE_LOGGER).setLevel(level)
    return handler


__all__ = ["HIDDEN", "HidingFormatter", "LINE_FORMAT", "SERVICE_LOGGER", "configure_logging", "hidden_in", "hide"]
