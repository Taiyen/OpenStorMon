"""Cards as the model declares them, claim parts as the composer makes them, and results stored as the tools store
them - only the fields the check of an answer against its card reads by structure (kind, the read, its arguments,
summary, window and rows), so each check can be shown failing and passing on one change."""

from __future__ import annotations

from typing import Any, Iterable

from pyxbotagent.compose import ComposeEnv, Part
from pyxbotagent.compose.declared import Declared, Drafted
from pyxbotagent.core.parts import Narrowed
from pyxbotagent.core.period import parse_period, window_of
from pyxbotagent.core.refs import (Freshness, Order, Recipe, Result, Selection, SelectionOrigin, Subject,
                                   pending_data)
from pyxbotagent.testing import SAMPLE_NOW_MS

TODAY = {"kind": "calendar", "calendar": "today"}
LAST_WEEK = {"kind": "rolling", "rolling": "lastWeek"}
LATEST = {"kind": "latest"}


def card(form: str = "value", *, measures: Iterable[tuple[str, str]] = (), names: Iterable[str] = (),
         kind_words: str | None = None, window: str | None = None, compare_window: str | None = None,
         order: dict[str, Any] | None = None, filters: Iterable[dict[str, Any]] = (),
         derived: dict[str, Any] | None = None, group_by: str | None = None,
         unclear: Iterable[tuple[str, str]] = (), statistic: str | None = None) -> dict[str, Any]:
    """A whole card in the format of karta-zadani.txt, unclear items naming the item they leave open."""
    return {"form": form,
            "subject": {"kind_words": kind_words, "platform_words": None, "class_words": None, "names": list(names),
                        "relation": None, "previous": False},
            "measures": [{"id": ident, "words": words} for ident, words in measures], "statistic": statistic,
            "window": {"words": window, "hours": None, "days": None},
            "compare_window": {"words": compare_window} if compare_window else None, "derived": derived,
            "filter": list(filters), "group_by": group_by, "order": order,
            "unclear": [{"item": item, "words": words} for item, words in unclear], "outside": None}


def order(by: str = "a", direction: str = "desc", limit: int | None = 5) -> dict[str, Any]:
    return {"by": by, "direction": direction, "limit": limit}


class Reads:
    """Results and sets stored in the thread as a tool stores them, each one fresh in this turn."""

    def __init__(self, store, ctx, clock) -> None:
        self.store, self.ctx, self.clock = store, ctx, clock
        self.fresh: set[str] = set()

    def result(self, tool: str, *, args: dict[str, Any] | None = None, summary: dict[str, Any] | None = None,
               rows: int = 2, period: dict[str, Any] | None = TODAY, selection_ref: str | None = None,
               measure_refs: Iterable[str] = (), narrowed: str | None = None) -> str:
        now = self.clock()
        window = window_of(period, timezone="UTC", now_ms=now) if period is not None else None
        args = dict(args or {})
        if period is not None:
            args.setdefault("period", period)
        ref = self.store.allocate_ref(self.ctx, "r")
        result = Result(ref=ref, tool=tool, recipe=Recipe(tool=tool, args=args, window=window,
                                                          period_asked=parse_period(period) if period else None),
                        subject=Subject(selection_ref=selection_ref, measure_refs=list(measure_refs)),
                        shape="rows", row_count=rows, summary=dict(summary or {}), window=window, complete=True,
                        narrowed=Narrowed(by=narrowed, asked=rows + 3, outside=3) if narrowed else None,
                        freshness=Freshness(read_at=now), data=pending_data(now), created_at=now)
        data = [{"item_id": f"item-{at}", "name": f"object-{at}", "value": float(at)} for at in range(rows)]
        self.store.put_result(self.ctx, result, {"rows": data})
        self.fresh.add(ref)
        return ref

    def selection(self, tool: str, *, args: dict[str, Any] | None = None, derived_from: Iterable[str] = ()) -> str:
        ref = self.store.allocate_ref(self.ctx, "s")
        self.store.put_selection(self.ctx, Selection(
            ref=ref, recipe=Recipe(tool=tool, args=dict(args or {})), item_ids=["item-0", "item-1"],
            order=Order(label="in the order NG returned them"), complete=True, total_count=2,
            origin=SelectionOrigin(turn_seq=1, operation="narrow" if tool == "narrow_selection" else "tool",
                                   derived_from=list(derived_from)), created_at=self.clock()))
        return ref

    def env(self, the_card: dict[str, Any] | None, *drafted: Drafted, programmatic: bool = False) -> ComposeEnv:
        declared = (Declared(card=the_card, drafted=tuple(drafted), programmatic=programmatic)
                    if the_card is not None else None)
        return ComposeEnv(ctx=self.ctx, store=self.store, ng=None, clock=self.clock, turn_seq=1,
                          fresh_results=set(self.fresh), declared=declared)


def part(kind: str, *refs: str, block: str = "table", window: dict[str, Any] | None = None,
         **fields: Any) -> Part:
    """A verified claim of a kind over results, as the composer hands it on."""
    claim = {"kind": kind, "subject": fields.pop("subject", {"object_refs": [], "selection_ref": None}),
             "source": {"result_refs": list(refs)}, "window": window,
             "verification": {"rule": "R-TEST", "checks": [], "failed": [], "passed": True}, **fields}
    return Part(claim=claim, block=block)


def ranking(*refs: str, direction: str = "desc", rows: int = 5) -> Part:
    top = [{"position": at + 1, "object_ref": None, "label": f"object-{at}", "value": {"number": float(at)}}
           for at in range(rows)]
    return part("ranking", *refs, order={"by": "value", "direction": direction, "label": "highest first"}, top=top)


def drafted(kind: str, *refs: str, covers: Iterable[str] = ()) -> Drafted:
    return Drafted(kind=kind, result_refs=tuple(refs), covers=frozenset(covers))


def window(period: dict[str, Any]) -> dict[str, Any]:
    return window_of(period, timezone="UTC", now_ms=SAMPLE_NOW_MS).to_json()


__all__ = ["LAST_WEEK", "LATEST", "TODAY", "Reads", "card", "drafted", "order", "part", "ranking", "window"]
