"""Builders for the set tools' tests: stored selections, results and object refs, plus a call through the registry."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.core.refs import (Column, Freshness, ObjectRef, Order, Origin, Recipe, Result, Selection, SelectionOrigin,
                             Subject, pending_data)
from pyxbotagent.testing import SAMPLE_NOW_MS

import pyxbotagent.tools.sets  # noqa: F401 - registers the tools
from pyxbotagent.tools.registry import REGISTRY


@pytest.fixture
def call(tctx, store, fake_ng):
    """Call a tool the way the service does; answers the outcome (answer or refusal)."""

    def run(name: str, args: dict[str, Any]):
        return REGISTRY.call(name, tctx, store, fake_ng, args)

    return run


@pytest.fixture
def allow(fake_ng):
    """Record the access check for these ids: NG lets them through (or refuses with `status`)."""

    def record(ids: list[str], *, status: int | None = None) -> None:
        body = {"uuids": list(ids), "typed": True, "properties": []}
        if status is None:
            fake_ng.add("POST", "exporter/configuration", body=body, response=[{"item_id": one} for one in ids])
        else:
            fake_ng.add("POST", "exporter/configuration", body=body,
                        error={"status": status, "kind": "status", "body": "Item not visible"})

    return record


@pytest.fixture
def make_set(store, ctx):
    """A selection with the result that carried its rows, as a listing or a measuring tool keeps them."""

    def build(item_ids: list[str], *, rows: list[Any] | None = None, complete: bool = True, note: str | None = None,
              tool: str = "list_objects", args: dict[str, Any] | None = None, window=None, period=None,
              shape: str = "rows", columns: list[Column] | None = None, order: Order | None = None,
              data: Any = None, summary: dict[str, Any] | None = None) -> tuple[Selection, Result]:
        result_ref = store.allocate_ref(ctx, "r")
        selection_ref = store.allocate_ref(ctx, "s")
        recipe = Recipe(tool=tool, args=args or {"scope": {"kind": "vm"}}, window=window, period_asked=period)
        stored = rows if rows is not None else [{"item_id": one, "label": f"vm {one}", "hw_type": "vmware",
                                                 "subsystem": "vm"} for one in item_ids]
        result = store.put_result(ctx, Result(
            ref=result_ref, tool=tool, recipe=recipe, subject=Subject(selection_ref=selection_ref), shape=shape,
            columns=columns or [], row_count=len(stored), summary=dict(summary or {}), window=window,
            complete=complete,
            freshness=Freshness(read_at=SAMPLE_NOW_MS), data=pending_data(SAMPLE_NOW_MS), created_at=SAMPLE_NOW_MS),
            data if data is not None else {"rows": stored})
        selection = Selection(ref=selection_ref, recipe=recipe, item_ids=item_ids,
                              order=order or Order(by="name", direction="asc", label="by name"), complete=complete,
                              total_count=len(item_ids) if complete else len(item_ids) + 10, note=note,
                              origin=SelectionOrigin(turn_seq=1, operation="tool"), result_ref=result_ref,
                              created_at=SAMPLE_NOW_MS)
        store.put_selection(ctx, selection)
        return selection, result

    return build


@pytest.fixture
def make_object(store, ctx):
    def build(item_id: str, name: str, *, platform: str = "vmware", kind: str = "vm") -> ObjectRef:
        ref = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=item_id, platform=platform, kind=kind, name=name,
                        verified_by="search", verified_at=SAMPLE_NOW_MS, status="determined", candidates_found=1,
                        origin=Origin(turn_seq=1, how="named", phrase=name))
        store.put_object_ref(ctx, ref)
        return ref

    return build
