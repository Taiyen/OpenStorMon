"""Parents as NG writes them in its rows (search: `parents`, other rows: `root_parent`), for hand-written answers."""

from __future__ import annotations

from typing import Any, Mapping

#: A parent written without its page: the row says nothing of it, unlike a null (NG has no page for the parent).
NO_PAGE_SAID: Any = object()


def parent_object(name: str | None = None, item_id: str | None = None, kind: str | None = None,
                  platform: str | None = None, *, ui_path: Any = NO_PAGE_SAID) -> dict[str, Any] | None:
    """One parent as NG writes it in a row; None when it has neither a name nor an id."""
    if name is None and item_id is None:
        return None
    parent: dict[str, Any] = {"item_id": item_id, "label": name, "hw_type": platform, "subsystem": kind}
    if ui_path is not NO_PAGE_SAID:
        parent["ui_path"] = ui_path
    return parent


def root_parent(name: str | None = None, item_id: str | None = None, kind: str | None = None,
                platform: str | None = None, *, ui_path: Any = NO_PAGE_SAID) -> dict[str, Any]:
    """{"root_parent": ...} as an items, aggregate or configuration row of NG names its root parent."""
    return {"root_parent": parent_object(name, item_id, kind, platform, ui_path=ui_path)}


def search_parents(name: str | None = None, item_id: str | None = None, kind: str | None = None,
                   platform: str | None = None, *, ui_path: Any = NO_PAGE_SAID) -> dict[str, Any]:
    """{"parents": [...]} as a search row of NG lists the one parent a test names; [] when it names none."""
    one = parent_object(name, item_id, kind, platform, ui_path=ui_path)
    return {"parents": [one] if one is not None else []}


def as_search_row(row: Mapping[str, Any]) -> dict[str, Any]:
    """The same object as NG's search lists it: the parent its row names in root_parent, among its parents instead."""
    out = {key: value for key, value in row.items() if key != "root_parent"}
    parent = row.get("root_parent")
    out["parents"] = [dict(parent)] if isinstance(parent, Mapping) else []
    return out


__all__ = ["NO_PAGE_SAID", "as_search_row", "parent_object", "root_parent", "search_parents"]
