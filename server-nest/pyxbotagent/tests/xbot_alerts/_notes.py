"""Keep the exact state explanation contract while allowing Q14's separately verified coverage statement."""
from __future__ import annotations

import re

from pyxbotagent.core.parts import SET_NOTE

_BOUNDARY = ("The public configuration does not establish resolved object membership, the rule owner's access "
             "or whether quiet hours suspend evaluation; actual rule eligibility and device health remain unverified.")
_VISIBLE = r"Among alert groups visible to you(?: (?:in|for) [^\n]+)?, "
_COVERAGE = re.compile(
    _VISIBLE + r"(?:at least )?\d+ rules? in enabled groups (?:is a configured candidate|are configured candidates)\. "
    + re.escape(_BOUNDARY) + r"(?: \d+ groups? could not be fully assessed\.)?"
    + "|" + _VISIBLE + re.escape("no enabled rule is configured. This is limited to your visible configuration "
                                 "and does not determine device health.")
    + "|" + r"Rule coverage cannot be determined from alert groups visible to you(?: (?:in|for) [^\n]+)?: "
    + r"\d+ groups? lack the requested scope, enabled state or full rule list\. " + re.escape(_BOUNDARY)
)
_MARKERS = ("Among alert groups visible to you", "Rule coverage cannot be determined from alert groups visible to you")


def _state_part(text: str) -> str:
    markers = [(text.index(marker), marker) for marker in _MARKERS if marker in text]
    assert len(markers) == 1, text
    at, marker = markers[0]
    assert text.count(marker) == 1, text
    state, coverage = text[:at].strip(), text[at:]
    assert not state or (state.startswith("The state of ") and state.endswith(".")), state
    assert "The state of " not in coverage and "left empty" not in coverage, coverage
    suffix = " Disabled groups do not evaluate their rules; other enabled groups may cover the same objects."
    assert coverage.endswith(suffix), coverage
    assert _COVERAGE.fullmatch(coverage[:-len(suffix)]), coverage
    return state


def state_note(summary: dict) -> str:
    coverage = summary["rule_coverage"]
    assert coverage["visibility"] == "caller_visible" and coverage["eligibility"] == "unknown"
    assert coverage["status"] in {"unknown", "no_visible_enabled_rules", "configured_candidate_rules"}
    return _state_part(summary[SET_NOTE])


def state_badges(message: dict) -> list[str]:
    badges = [badge["text"] for block in message["blocks"] for badge in block.get("badges") or []]
    state = [_state_part(text) if any(marker in text for marker in _MARKERS) else text for text in badges]
    explanations = [text for text in state if text.startswith("The state of ")]
    assert len(explanations) == len(set(explanations)), explanations
    return [text for text in state if text]
