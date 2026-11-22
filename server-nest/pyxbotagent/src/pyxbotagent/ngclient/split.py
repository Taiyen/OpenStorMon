"""Wide NG scope calls: try the whole kind first (its own shorter timeout); on timeout or 502/503/504 with no exact objects named, split by platform in parallel and merge/rerank the rows.
Set aggregates and two-window rankings can't be merged from parts, so they are never split."""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from typing import Any, Iterable, Sequence

from ..core.errors import NgError
from ..core.protocols import NgClient
from .http import DEFAULT_WIDE_TIMEOUT_S, MAX_PARALLEL_CALLS

#: Statuses of a wide call that a split may get around (the gateway gave up on a long walk).
SPLIT_STATUSES = frozenset({502, 503, 504})


@dataclass(frozen=True)
class SplitReport:
    reason: str
    platforms: list[str]
    answered: list[str]
    failed: list[dict[str, Any]] = field(default_factory=list)
    first_timeout_s: float | None = None

    def note(self) -> str:
        """One sentence for the answer's notes."""
        if self.reason == "timeout":
            why = (f"did not answer within {self.first_timeout_s:g} s" if self.first_timeout_s
                   else "did not answer in time")
        else:
            why = f"failed ({self.reason})"
        said = (f"The call over {len(self.platforms)} platforms {why}; each platform was asked on its own, in "
                f"parallel, and the rows were merged")
        if self.failed:
            said += f"; no answer from {', '.join(one['platform'] for one in self.failed)}"
        return said + "."

    def to_json(self) -> dict[str, Any]:
        return {"reason": self.reason, "platforms": list(self.platforms), "answered": list(self.answered),
                "failed": [dict(one) for one in self.failed], "first_timeout_s": self.first_timeout_s,
                "note": self.note()}


@dataclass(frozen=True)
class WideAnswer:
    data: Any
    split: SplitReport | None = None


def _scope(body: Any) -> dict[str, Any] | None:
    scope = body.get("scope") if isinstance(body, dict) else None
    return scope if isinstance(scope, dict) else None


def is_wide(body: Any) -> bool:
    """A scope over a whole kind: no exact objects and no platform list."""
    scope = _scope(body)
    if scope is None or scope.get("item_ids") is not None:
        return False
    return scope.get("platforms") in (None, "all", [])


def _names(values: Iterable[Any]) -> list[str]:
    out: list[str] = []
    for value in values:
        name = str(value or "").strip()
        if name and name not in out:
            out.append(name)
    return out


def split_platforms(body: Any, platforms: Sequence[str] | None = None) -> list[str]:
    """Platforms to ask one by one: the scope's own list if given (a split never widens the ask), else the caller's known platforms."""
    scope = _scope(body) or {}
    asked = scope.get("platforms")
    if isinstance(asked, list) and asked:
        return _names(asked)
    return _names(platforms or [])


def _split_reason(exc: NgError) -> str | None:
    if exc.kind == "timeout":
        return "timeout"
    if exc.status in SPLIT_STATUSES:
        return f"status {exc.status}"
    return None


def _can_split(body: Any) -> bool:
    scope = _scope(body)
    if scope is None or scope.get("item_ids") is not None or body.get("set_aggregate"):
        return False
    return not (body.get("ordering") and body.get("windows"))


def _number(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def _ranked(entries: list[Any], value_of, *, reverse: bool) -> list[Any]:
    """Entries with a number first, in order (stable), then those without one, as they came."""
    numbered = [one for one in entries if _number(value_of(one))]
    others = [one for one in entries if not _number(value_of(one))]
    numbered.sort(key=value_of, reverse=reverse)
    return numbered + others


def rerank(items: list[dict[str, Any]], ordering: dict[str, Any]) -> list[dict[str, Any]]:
    """Merged rows in request order, limited; with `by`, ranks whole objects by that metric's row (keeping all their rows), else ranks rows by value directly."""
    reverse = str(ordering.get("direction") or "desc").lower() != "asc"
    limit = ordering.get("limit") if _number(ordering.get("limit")) and ordering.get("limit") > 0 else None
    by = ordering.get("by")
    if not by:
        ranked = _ranked(items, lambda row: row.get("value"), reverse=reverse)
        return ranked[: int(limit)] if limit else ranked
    groups: dict[str, list[dict[str, Any]]] = {}
    for row in items:
        groups.setdefault(str(row.get("item_id")), []).append(row)

    def by_value(item_id: str) -> Any:
        for row in groups[item_id]:
            if by in (row.get("contributed_key"), row.get("metric")):
                return row.get("value")
        return None

    order = _ranked(list(groups), by_value, reverse=reverse)
    if limit:
        order = order[: int(limit)]
    return [row for item_id in order for row in groups[item_id]]


def _aggregate_shaped(data: Any) -> bool:
    return isinstance(data, dict) and isinstance(data.get("items"), list)


def merge_aggregate(body: dict[str, Any], parts: list[dict[str, Any]]) -> dict[str, Any]:
    """One aggregate answer out of per-platform answers: rows and coverage together, the total summed, the ranking
    redone."""
    items = [row for part in parts for row in part.get("items") or [] if isinstance(row, dict)]
    ordering = body.get("ordering")
    if isinstance(ordering, dict) and ordering:
        items = rerank(items, ordering)
    metas = [part.get("metadata") if isinstance(part.get("metadata"), dict) else {} for part in parts]
    meta = dict(metas[0])
    meta["coverage"] = [row for one in metas for row in (one.get("coverage") or []) if isinstance(row, dict)]
    totals = [one.get("total") for one in metas]
    if all(_number(total) for total in totals):
        meta["total"] = sum(totals)
    else:
        meta.pop("total", None)
    meta["returned"] = len(items)
    merged = {**parts[0], "metadata": meta, "items": items}
    if any("set" in part for part in parts):
        merged["set"] = None
    return merged


def post_wide_or_split(ng: NgClient, path: str, body: dict[str, Any], *, platforms: Sequence[str] | None = None,
                       wide_timeout_s: float | None = None, workers: int = MAX_PARALLEL_CALLS) -> WideAnswer:
    """POSTs body to path, trying the wide scope first and splitting by platform if that fails in a way a split can
    fix. `platforms` should list what carries the scope's kind - without them, a timed-out wide call just stays a timeout."""
    first_timeout = None
    if is_wide(body):
        first_timeout = float(wide_timeout_s or getattr(ng, "wide_timeout_s", None) or DEFAULT_WIDE_TIMEOUT_S)
    try:
        return WideAnswer(ng.post(path, body, timeout_s=first_timeout))
    except NgError as exc:
        wide_error = exc
    reason = _split_reason(wide_error)
    names = split_platforms(body, platforms)
    if reason is None or not _can_split(body) or len(names) < 2:
        raise wide_error
    scope = _scope(body) or {}

    def one_platform(platform: str) -> tuple[str, Any, NgError | None]:
        try:
            return platform, ng.post(path, {**body, "scope": {**scope, "platforms": [platform]}}), None
        except NgError as exc:
            return platform, None, exc

    with ThreadPoolExecutor(max_workers=max(1, min(int(workers), MAX_PARALLEL_CALLS, len(names)))) as pool:
        answers = list(pool.map(one_platform, names))
    answered = [(platform, data) for platform, data, error in answers if error is None]
    if not answered or not all(_aggregate_shaped(data) for _, data in answered):
        raise wide_error
    failed = [{"platform": platform, "status": error.status, "kind": error.kind}
              for platform, _, error in answers if error is not None]
    report = SplitReport(reason=reason, platforms=names, answered=[platform for platform, _ in answered],
                         failed=failed, first_timeout_s=first_timeout)
    return WideAnswer(merge_aggregate(body, [data for _, data in answered]), report)


__all__ = ["SPLIT_STATUSES", "SplitReport", "WideAnswer", "is_wide", "merge_aggregate", "post_wide_or_split",
           "rerank", "split_platforms"]
