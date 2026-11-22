"""Storage pools listed, narrowed by a configuration property and composed over FakeNg; names and values made up."""

from __future__ import annotations

from typing import Any, Iterable

import pytest

from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.compose.display import names_from
from pyxbotagent.core import schemas
from pyxbotagent.core.ids import is_ref
from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef
from pyxbotagent.testing import StaticCatalog, tool_ctx
from pyxbotagent.tools import identity, sets  # noqa: F401 - registers the tools
from pyxbotagent.tools.registry import call_tool
from pyxbotagent.testing.ng_rows import root_parent

ITEMS = "architecture/items"
POOLS = {"class": "storage", "kind": "pool"}
USED = "capacity_used_percent"
PLATFORMS = [("vspg", "HDS VSP-G"), ("datadomain", "Data Domain"), ("nimble", "Nimble"), ("3par", "3PAR")]
#: NG's metric of the key on the kinds that record it; NG's property dictionary has no entry for it.
USED_METRIC = {"metric": USED, "label": "Capacity Used", "shortcut": "%", "unit": "percent", "family": "utilization"}
#: Pools as NG lists them, each with the property's value or None when NG keeps none.
POOL_ROWS = [("vspg-0", "DP_Pool_00", "vspg", "VSP-G900-PROD01", "75.45"),
             ("vspg-1", "DP_Pool_01", "vspg", "VSP-G900-PROD01", "74.24"),
             ("vspg-2", "DP_Pool_02", "vspg", "VSP-G900-PROD01", "51.64"),
             ("dd-0", "pool0", "datadomain", "dd01", "55.32"),
             ("nimble-0", "array_total", "nimble", "nimble01", "61.41"),
             ("3par-0", "CPG_00", "3par", "3par01", None),
             ("3par-1", "CPG_01", "3par", "3par01", None)]
#: Fields that only code reads, never a text a person sees.
DATA_FIELDS = frozenset({"item_id", "link", "ref", "key", "data_ref", "unit_key", "timezone", "id", "question_id",
                         "platform", "kind", "status", "rows_inline", "from", "to", "status_palette", "citations",
                         "show", "palette"})


@pytest.fixture(autouse=True)
def metadata_cache(clock) -> NgMetadataCache:
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    yield cache
    identity.use_metadata_cache(None)


class Bench:
    """One turn: NG's listing of the pools, its configuration read, the tool calls and the composed answer."""

    def __init__(self, store, ctx, clock, fake_ng) -> None:
        self.store, self.ctx, self.clock, self.ng = store, ctx, clock, fake_ng
        self.fresh: set[str] = set()
        self.ng.add("GET", "architecture/classes", response=[{"class": "storage", "label": "Storage",
                                                               "active": True}])
        self.ng.add("GET", "architecture/class/storage/hw_types",
                    response=[{"hw_type": key, "label": label} for key, label in PLATFORMS])
        for key, _label in PLATFORMS:
            self.ng.add("GET", f"architecture/class/storage/hw_type/{key}/subsystems",
                        response=[{"subsystem": "pool", "label": "Pool"}])

    def tctx(self, sentence: str | None = None):
        return tool_ctx(call=self.ctx, sentence=sentence, catalog=StaticCatalog(), clock=self.clock)

    def capabilities(self, *, metrics: bool = True) -> str:
        """What capabilities leaves behind: NG's metric definitions of the pool kinds in the cache, and the ref."""
        for key, _label in PLATFORMS:
            self.ng.add("GET", f"architecture/class/storage/hw_type/{key}/subsystem/pool/metrics",
                        response=[USED_METRIC] if metrics and key != "3par" else [])
        view = identity.ng_metadata(self.tctx(), self.ng).view
        for key, _label in PLATFORMS:
            view.metrics(key, "pool")
        ref = MeasureRef(ref=self.store.allocate_ref(self.ctx, "m"), measure_kind="metric",
                         grain=Grain(class_="storage", platform="vspg", kind="pool"), key=USED,
                         family="utilization", unit="percent", label="Capacity Used", direction="higher_is_worse",
                         source="ng-metadata", origin=MeasureOrigin(turn_seq=1, how="capabilities"))
        self.store.put_measure_ref(self.ctx, ref)
        return ref.ref

    def list_pools(self, rows: Iterable[tuple] = POOL_ROWS, sentence: str = "Are any storage pools more than 70% "
                                                                            "full?") -> Any:
        items = [{"item_id": item_id, "label": name, "hw_type": platform, "class": "storage", "subsystem": "pool",
                  **root_parent(parent, parent)} for item_id, name, platform, parent, _value in rows]
        self.ng.add("POST", ITEMS, body={"subject": {"class": "storage", "subsystem": "pool"}, "page": 1,
                                         "limit": 1000},
                    response={"count": len(items), "page": 1, "limit": 1000, "items": items})
        return self.run("list_objects", {"scope": POOLS}, sentence=sentence)

    def configuration(self, key: str = USED, rows: Iterable[tuple] = POOL_ROWS, *,
                      typed: dict[str, Any] | None = None) -> None:
        """NG's typed configuration read of the pools; without a dictionary entry NG labels a value by its key."""
        rows = list(rows)
        answer = []
        for item_id, name, platform, parent, value in rows:
            held = {} if value is None else {key: {"raw": value, "value": float(value), "unit": None,
                                                   "type": "number", "label": key, **(typed or {})}}
            answer.append({"item_id": item_id, "label": name, "hw_type": platform, "subsystem": "pool",
                           "parent": parent, "configuration": held})
        self.ng.add("POST", "exporter/configuration", body={"uuids": [one[0] for one in rows], "typed": True,
                                                            "properties": [key]}, response=answer)

    def allow(self, ids: list[str], *, times: int = 1) -> None:
        for _ in range(times):
            self.ng.add("POST", "exporter/configuration", body={"uuids": list(ids), "typed": True, "properties": []},
                        response=[{"item_id": one} for one in ids])

    def run(self, name: str, args: dict[str, Any], *, sentence: str | None = None):
        outcome = call_tool(name, self.tctx(sentence), self.store, self.ng, args)
        schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
        assert outcome.ok, outcome.to_json()
        if outcome.answer.refs_out.result_ref:
            self.fresh.add(outcome.answer.refs_out.result_ref)
        return outcome.answer

    def compose(self, *drafts: dict[str, Any], asked: Any = None) -> dict[str, Any]:
        names = names_from(identity.ng_metadata(self.tctx(), self.ng).view)
        env = ComposeEnv(ctx=self.ctx, store=self.store, ng=self.ng, clock=self.clock, turn_seq=1,
                         catalog=StaticCatalog(), fresh_results=set(self.fresh), names=names, asked=asked)
        message = build_message(compose_answer(list(drafts), env), thread_id=self.ctx.thread_id, turn_seq=1,
                                created_at=self.clock(), trace=[], usage=None, turn_ms=0)
        assert not schemas.errors(message, "message"), schemas.errors(message, "message")
        for claim in message["claims"]:
            print(f"{claim['kind']} {claim['verification']['passed']}: {claim['text']}")  # shown when a test fails
        return message


@pytest.fixture
def bench(store, ctx, clock, fake_ng) -> Bench:
    return Bench(store, ctx, clock, fake_ng)


def _strings(node: Any) -> Iterable[str]:
    if isinstance(node, str):
        yield node
    elif isinstance(node, dict):
        for key, value in node.items():
            if key not in DATA_FIELDS:
                yield from _strings(value)
    elif isinstance(node, list):
        for value in node:
            yield from _strings(value)


def seen_texts(message: dict[str, Any]) -> list[str]:
    """Every text of a message a person reads: sentences, titles, badges, headers, order and option labels."""
    texts = [claim["text"] for claim in message["claims"]]
    for block in message["blocks"]:
        texts += [block.get("title") or "", block.get("fallback_text") or ""]
        texts += [badge.get("text") or "" for badge in block.get("badges") or []]
        texts += list(_strings(block.get("config") or {}))
    if isinstance(message.get("standing"), dict):
        texts.append(message["standing"].get("text") or "")
    return [one for one in texts if one]


def refs_seen(message: dict[str, Any]) -> list[str]:
    words = [word.strip(".,;:()\"'") for text in seen_texts(message) for word in text.split()]
    return [word for word in words if is_ref(word)]


def table_of(message: dict[str, Any]) -> dict[str, Any]:
    [table] = [one for one in message["blocks"] if one["type"] == "table"]
    return table


def column_of(block: dict[str, Any], key: str) -> dict[str, Any]:
    [column] = [one for one in block["config"]["columns"] if one["key"] == key]
    return column
