"""Starters: suggested opening questions for the chat window (POST /v1/starters), built only from what NG confirms
the caller can see. Writes nothing to any thread or context."""

from __future__ import annotations

import time
from typing import Any, Callable, Iterable
from urllib.parse import quote

from ..compose.links import caller_of, serving
from ..core.ask import STARTERS_CONTRACT, StartersRequest
from ..core.errors import NgError, Refusal
from ..core.model import Grain
from ..core.protocols import NgClient, ToolCtx
from ..store.access import NotConfirmed, ask_access
from .about import _areas, examples_for, installation_examples, metric_label, plural, sayable
from .identity import (RELATIONS_PATH, NgMetadata, display_fields, grain_measures, hit_of, labels_source, read_devices,
                       reading)

__all__ = ["MAX_PAGE_EXAMPLES", "PAGE_KINDS", "PAGE_NOT_READ", "PAGE_NOT_VISIBLE", "STARTERS_BUDGET_S",
           "STARTERS_REF", "page_examples", "starters", "starters_for"]

PAGE_KINDS = ("trend", "value", "alerts", "configuration", "relations")
MAX_PAGE_EXAMPLES = 4
#: Total time budget for the answer, NG calls included; the window falls back to its own examples if exceeded.
STARTERS_BUDGET_S = 20.0
PAGE_NOT_VISIBLE = "page_not_visible"
PAGE_NOT_READ = "page_not_read"
STARTERS_REF = "starters#/$defs/Starters"


def _rows(data: Any) -> list[dict[str, Any]]:
    if isinstance(data, dict) and "data" in data:
        data = data["data"]
    if isinstance(data, dict):
        data = data.get("items")
    return [row for row in data if isinstance(row, dict)] if isinstance(data, list) else []


def _kind_label(meta: NgMetadata | None, platform: str, kind: str) -> str | None:
    if meta is None or platform not in meta.platforms:
        return None
    try:
        return next((row["label"] for row in meta.kinds_of(platform) if row["kind"] == kind and row["label"]), None)
    except (NgError, Refusal):
        return None


def _has_properties(tctx: ToolCtx, ng: NgClient, meta: NgMetadata | None, platform: str, kind: str) -> bool:
    """True when NG defines configuration properties for the kind (a question about them has an answer)."""
    class_ = meta.class_of(platform) if meta is not None else None
    if not class_:
        return False
    try:
        rows, _version = grain_measures(tctx, ng, Grain(class_=class_, platform=platform, kind=kind), "property")
    except (NgError, Refusal, ValueError):
        return False
    return bool(rows)


def _has_parent(ng: NgClient, item_id: str) -> bool:
    """True when NG names a parent visible to the caller's key; a failed read counts as no parent."""
    try:
        data = ng.get(f"{RELATIONS_PATH}/{quote(item_id, safe='')}", {"direction": "parents"})
    except (NgError, Refusal):
        return False
    return any(str(row.get("item_id") or "").strip() for row in _rows(data))


def page_examples(tctx: ToolCtx, ng: NgClient, meta: NgMetadata | None, registered: Iterable[str], *, name: str,
                  platform: str, kind: str, has_parent: Callable[[], bool]) -> list[dict[str, str]]:
    """The page's questions NG has words for, in PAGE_KINDS order, capped at MAX_PAGE_EXAMPLES."""
    held = list(registered)
    kind_label = _kind_label(meta, platform, kind)
    fields: dict[str, str | None] = {
        "name": name if sayable(name) else None,
        "metric": metric_label(tctx, meta, platform, kind) if meta is not None else None,
        "platform": meta.name_of(platform) if meta is not None and platform in meta.platforms else None,
        "kinds": plural(kind_label) if kind_label and sayable(kind_label) else None,
    }
    made = examples_for(held, fields)
    offered = []
    for key in PAGE_KINDS:
        if key not in made or len(offered) >= MAX_PAGE_EXAMPLES:
            continue
        if key == "configuration" and not _has_properties(tctx, ng, meta, platform, kind):
            continue
        if key == "relations" and not has_parent():
            continue
        offered.append({"key": key, "label": made[key]})
    return offered[:MAX_PAGE_EXAMPLES]


def _installation_examples(tctx: ToolCtx, ng: NgClient, meta: NgMetadata,
                           registered: list[str]) -> list[tuple[str, str]]:
    """Questions of the whole installation spread over what the caller's key sees."""
    _areas_seen, by_grain = _areas(meta, read_devices(ng))
    return installation_examples(tctx, ng, meta, registered, by_grain)


def starters(tctx: ToolCtx, ng: NgClient, page_item_id: str | None, registered: Iterable[str]) -> dict[str, Any]:
    """The Starters answer for one caller and the item id of the page (None without one)."""
    held = list(registered)
    meta = labels_source(tctx, ng)
    about = None
    offered: list[dict[str, str]] = []
    note = None
    if page_item_id:
        try:
            # the one access check every read goes through: it confirms the caller sees the object and answers its row
            data = ask_access(ng, [page_item_id])
        except NotConfirmed:
            data, note = None, PAGE_NOT_VISIBLE
        except Refusal as exc:
            data, note = None, PAGE_NOT_VISIBLE if exc.code == "unknown_item" else PAGE_NOT_READ
        if data is not None:
            row = next((one for one in _rows(data) if str(one.get("item_id") or "") == page_item_id), None)
            hit = hit_of(row) if row is not None else None
            if hit is None:
                note = PAGE_NOT_READ
            else:
                class_ = hit.class_ or (meta.class_of(hit.platform) if meta is not None else None)
                shown = display_fields(meta, class_=class_, platform=hit.platform, kind=hit.kind,
                                       item_id=hit.item_id, hit=hit)
                about = {"item_id": hit.item_id, "name": hit.name, "class": class_,
                         "class_label": shown["class_label"], "platform": hit.platform,
                         "platform_label": shown["platform_label"], "kind": hit.kind,
                         "kind_label": shown["kind_label"], "ui_path": shown["ui_path"]}
                item_id, parent_named = hit.item_id, bool(hit.parent_id)
                offered = page_examples(tctx, ng, meta, held, name=hit.name, platform=hit.platform, kind=hit.kind,
                                        has_parent=lambda: parent_named or _has_parent(ng, item_id))
    examples: list[dict[str, str]] = []
    if meta is not None:
        try:
            examples = [{"key": key, "label": label} for key, label in _installation_examples(tctx, ng, meta, held)]
        except (NgError, Refusal):
            examples = []  # the window shows its own examples in their place
    answer: dict[str, Any] = {"schema_version": STARTERS_CONTRACT, "about": about, "page_examples": offered,
                              "examples": examples}
    if note is not None:
        answer["note"] = note
    return answer


def starters_for(request: StartersRequest, runtime: Any, registered: Iterable[str], *,
                 budget_s: float = STARTERS_BUDGET_S) -> dict[str, Any]:
    """Builds a request-scoped NG client, runs starters within budget_s, closes the client after. Raises Refusal
    when no client can be made."""
    from ..core.deadline import TimedNg

    ctx = request.context
    client = runtime.ng_factory(ctx, request.credentials)
    started = time.monotonic()
    timed = TimedNg(client, lambda: budget_s - (time.monotonic() - started), reserve_s=0.0)
    catalog = runtime.catalog
    if catalog is None:
        from ..agent.runner import _NoCatalog

        catalog = _NoCatalog()
    tctx = ToolCtx(call=ctx, sentence=None, catalog=catalog, now=runtime.clock)
    page = request.page_context
    try:
        # rows name their parents as the chat reads them
        with serving(timed, caller_of(ctx)) as kept:
            return starters(tctx, reading(kept), page.item_id if page is not None else None, registered)
    finally:
        close = getattr(client, "close", None)
        if callable(close):
            try:
                close()
            except Exception:  # noqa: BLE001 - a client that does not close cleanly changes no answer
                pass
