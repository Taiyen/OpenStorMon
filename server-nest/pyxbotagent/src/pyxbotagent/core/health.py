"""Health decisions shared by the tool contract and chat rendering; device counts never include connections."""

from dataclasses import dataclass
from typing import Any, Literal, Mapping

COLLECTION_CONDITIONS = frozenset({"error", "trouble", "not_ok", "down"})


@dataclass(frozen=True)
class HealthAssessment:
    outcome: Literal["matched", "collection_problem", "undetermined", "not_matched"]
    complete: bool


def assess_health(verdict: Mapping[str, Any], *, complete: bool = True) -> HealthAssessment:
    condition = verdict.get("condition") or "trouble"
    collection_relevant = condition in COLLECTION_CONDITIONS
    collection_problem = collection_relevant and bool(verdict.get("collection_problem_count"))
    collection_unread = collection_relevant and bool(verdict.get("collection_unread"))
    unknown = condition in ("error", "warning", "trouble") and bool(verdict.get("unknown_count"))
    no_state = verdict.get("no_state") or {}
    whole = (complete and not unknown and not verdict.get("unread") and not collection_unread
             and not collection_problem and not no_state.get("count") and int(verdict.get("watched") or 0) > 0)
    if int(verdict.get("hit_count") or 0) > 0:
        return HealthAssessment("matched", whole)
    if collection_problem:
        return HealthAssessment("collection_problem", False)
    return HealthAssessment("not_matched" if whole else "undetermined", whole)
