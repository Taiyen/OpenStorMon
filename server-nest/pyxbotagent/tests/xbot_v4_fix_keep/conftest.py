"""The vendor-events lab, a whole turn over it and stored results of any reader, as the V4 evidence tests have them."""

from __future__ import annotations

from typing import Any

from pyxbotagent.adapters.scripted import tool_calls
from tests.xbot_v4_events.conftest import compose, events_ng, hold, lab, labelled, run  # noqa: F401
from tests.xbot_v4_fix_evid.conftest import events_turn, no_log_lines, stored  # noqa: F401


def summaries(message: dict[str, Any], kind: str) -> list[str]:
    """The trace lines of one kind, in order."""
    return [step["summary"] for step in message["trace"] if step["kind"] == kind]


def badges(message: dict[str, Any]) -> list[str]:
    return [one["text"] for block in message["blocks"] for one in block["badges"]]


def composed(claims: list[dict[str, Any]], asked: list[dict[str, Any]]) -> Any:
    """One compose_answer call of the model."""
    return tool_calls(("compose_answer", {"claims": claims, "asked": asked, "language": "en"}))
