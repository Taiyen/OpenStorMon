"""A small stand-in world for whole-turn tests with a scripted model: stand-in tools over the store, the objects and
values they read, NG's definitions of their platforms, and the model config a turn runs with. tests/conftest.py
serves it as the fixtures world, kit, agent_catalog, runtime, ng_definitions and turn, so any test folder can run
one turn. No provider and no network is ever called; every name, id and number is a placeholder."""

from __future__ import annotations

from typing import Any

from ..core.context import ModelConfig
from ..core.envelope import RefsOut, ToolAnswer
from ..core.errors import Refusal
from ..core.model import Grain
from ..core.period import parse_period, window_of
from ..core.refs import (Column, Freshness, MeasureOrigin, MeasureRef, ObjectRef, Origin, Parent, Recipe, Result,
                         Subject, pending_data)
from ..tools.registry import Registry
from .fake_ng import FakeNg
from .static_catalog import StaticCatalog

MODEL_KEY = "sk-placeholder-model-key-000000"

#: What the stand-in search finds: name -> the objects wearing it.
OBJECTS: dict[str, list[dict[str, Any]]] = {
    "app01": [{"item_id": "vm-app01", "name": "app01", "platform": "vmware", "kind": "vm", "parent": "cluster-a"}],
    "app02": [{"item_id": "vm-app02", "name": "app02", "platform": "vmware", "kind": "vm", "parent": "cluster-a"}],
    "db01": [{"item_id": "vm-db01-a", "name": "db01", "platform": "vmware", "kind": "vm", "parent": "cluster-a"},
             {"item_id": "vm-db01-b", "name": "db01", "platform": "hyperv", "kind": "vm", "parent": "host-b"}],
    "web01": [{"item_id": "vm-web01", "name": "web01", "platform": "vmware", "kind": "vm", "parent": "cluster-a"}],
}
#: What the stand-in read_metrics reads: item -> value (None: no sample in the window).
VALUES: dict[str, float | None] = {"vm-app01": 25.0, "vm-app02": 40.5, "vm-db01-a": 12.0, "vm-db01-b": 61.25,
                                   "vm-web01": None}
#: What the stand-in read_series reads: item -> the sample values, one per hour from the start of the window.
SAMPLES: dict[str, list[float | None]] = {"vm-app01": [10.0, 97.5, 20.0]}
HOUR_MS = 3_600_000

#: NG's definitions of the world's platforms, read once per kind a turn's rows name, for their labels.
DEFINITIONS = {"classes": [{"class": "virtualization", "label": "Server", "active": True}],
               "hw_types": [{"hw_type": "vmware", "label": "VMware"}, {"hw_type": "hyperv", "label": "Hyper-V"}],
               "subsystems": [{"subsystem": "vm", "label": "VM"}]}


class World:
    """Stand-in tools over the store, recording what each call received beside its arguments."""

    def __init__(self) -> None:
        self.registry = Registry()
        self.sentences: list[tuple[str, str | None]] = []
        self.refuse_metrics: Refusal | None = None
        # set to make the stand-in read_metrics report a window note and a newest-sample time alongside its value
        self.window_note: str | None = None
        self.latest_sample_at: int | None = None
        self._register()

    def _register(self) -> None:
        world = self

        @self.registry.tool("search_objects")
        def search_objects(tctx, store, ng, args):
            world.sentences.append(("search_objects", tctx.sentence))
            hits = OBJECTS.get(args["query"], [])
            summaries = []
            for hit in hits:
                ref = store.allocate_ref(tctx.call, "o")
                obj = ObjectRef(ref=ref, item_id=hit["item_id"], platform=hit["platform"], kind=hit["kind"],
                                name=hit["name"], parent=Parent(item_id=f"p-{hit['parent']}", name=hit["parent"]),
                                verified_by="search", verified_at=tctx.now_ms(),
                                status="determined" if len(hits) == 1 else "candidate", candidates_found=len(hits),
                                origin=Origin(turn_seq=tctx.call.turn_seq, how="named", phrase=args["query"]))
                store.put_object_ref(tctx.call, obj)
                summaries.append(obj.summary())
            groups = [{"name": args["query"], "refs": [one.ref for one in summaries]}] if len(summaries) > 1 else []
            return ToolAnswer(tool="search_objects", refs_out=RefsOut(object_refs=summaries),
                              summary={"candidates_found": len(hits)},
                              extras={"candidates": [one.to_json() for one in summaries], "same_name_groups": groups})

        @self.registry.tool("read_metrics")
        def read_metrics(tctx, store, ng, args):
            world.sentences.append(("read_metrics", tctx.sentence))
            if world.refuse_metrics is not None:
                raise world.refuse_metrics
            obj = store.get_object_ref(tctx.call, args["subject"]["object_ref"])
            measure = store.get_measure_ref(tctx.call, args["measure_ref"])
            window = window_of(args["period"], timezone=tctx.call.timezone, now_ms=tctx.now_ms(),
                               note=world.window_note)
            value = VALUES.get(obj.item_id)
            row = {"item_id": obj.item_id, "object_ref": obj.ref, "name": obj.name, "platform": obj.platform,
                   "kind": obj.kind, "parent": obj.parent.name if obj.parent else None, "key": measure.key,
                   "unit": "%", "value": value, "text": "no value" if value is None else f"{value:g} %"}
            ref = store.allocate_ref(tctx.call, "r")
            result = Result(ref=ref, tool="read_metrics",
                            recipe=Recipe(tool="read_metrics", args=args, window=window,
                                          period_asked=parse_period(args["period"])),
                            subject=Subject(object_refs=[obj.ref], measure_refs=[measure.ref]), shape="rows",
                            columns=[Column(key="value", label="CPU", unit="%", kind="number")], row_count=1,
                            window=window, values_mode=args.get("values", "avg"), complete=True,
                            freshness=Freshness(read_at=tctx.now_ms(), latest_sample_at=world.latest_sample_at),
                            data=pending_data(tctx.now_ms()), created_at=tctx.now_ms())
            store.put_result(tctx.call, result, {"rows": [row], "set": None, "windows": [window.to_json()]})
            page_row = {key: val for key, val in row.items() if key != "item_id"}
            return ToolAnswer(tool="read_metrics", refs_out=RefsOut(result_ref=ref), window=window, rows=[page_row],
                              extras={"windows": [window.to_json()], "set_value": None, "unit": "%"})

        @self.registry.tool("read_series")
        def read_series(tctx, store, ng, args):
            obj = store.get_object_ref(tctx.call, args["subject"]["object_ref"])
            measure = store.get_measure_ref(tctx.call, args["measure_ref"])
            window = window_of(args["period"], timezone=tctx.call.timezone, now_ms=tctx.now_ms())
            points = [[window.from_ + (hour + 1) * HOUR_MS, value]
                      for hour, value in enumerate(SAMPLES.get(obj.item_id, []))]
            ref = store.allocate_ref(tctx.call, "r")
            result = Result(ref=ref, tool="read_series",
                            recipe=Recipe(tool="read_series", args=args, window=window,
                                          period_asked=parse_period(args["period"])),
                            subject=Subject(object_refs=[obj.ref], measure_refs=[measure.ref]), shape="series",
                            row_count=1, window=window, complete=True,
                            freshness=Freshness(read_at=tctx.now_ms(),
                                                latest_sample_at=points[-1][0] if points else None),
                            data=pending_data(tctx.now_ms()), created_at=tctx.now_ms())
            store.put_result(tctx.call, result, {"series": [{"item_id": obj.item_id, "object_ref": obj.ref,
                                                             "name": obj.name, "unit": "%", "points": points}]})
            summary = {"object_ref": obj.ref, "points": len(points), "peak": None, "min": None, "avg": None,
                       "last": None}
            return ToolAnswer(tool="read_series", refs_out=RefsOut(result_ref=ref), window=window,
                              summary={"series": 1, "points": len(points)}, extras={"series": [summary]})


def looks_up(world: World) -> None:
    """Adds a stand-in capabilities to the world: the held measures whose label has every word of the query, kept
    under that word as NG's offer keeps what its word covered."""

    @world.registry.tool("capabilities")
    def capabilities(tctx, store, ng, args):
        word = str(args.get("query") or "").strip()
        found = []
        for one in store.list_measure_refs(tctx.call):
            if word and all(part in (one.label or "").casefold().split() for part in word.casefold().split()):
                one.origin = one.origin.model_copy(update={"offered_under": word[:200]})
                store.put_measure_ref(tctx.call, one)
                found.append({"ref": one.ref, "label": one.label or one.ref, "unit": one.unit,
                              "measure_kind": one.measure_kind, "family": one.family})
        return ToolAnswer(tool="capabilities", extras={"measures": found})


def seed_cpu(store, ctx) -> str:
    """A CPU metric ref the thread already holds (as if capabilities had offered it in an earlier turn)."""
    ref = store.allocate_ref(ctx, "m")
    store.put_measure_ref(ctx, MeasureRef(ref=ref, measure_kind="metric", grain=Grain(platform="vmware", kind="vm"),
                                          key="cpu_util", unit="%", label="CPU", source="ng-metadata",
                                          origin=MeasureOrigin(turn_seq=1, how="capabilities")))
    return ref


def model_config(**overrides: Any) -> ModelConfig:
    fields: dict[str, Any] = {"provider": "openai", "model": "gpt-4.1-2025-04-14",
                              "endpoint": "https://llm.invalid/v1/chat/completions", "api_key": MODEL_KEY,
                              "project_id": None, "enabled": True, "source": "ng-settings"}
    fields.update(overrides)
    return ModelConfig(**fields)


def record_definitions(ng: FakeNg) -> None:
    """NG's definitions of the world's class, platforms and kind, as the public API answers them."""
    ng.add("GET", "architecture/classes", response=DEFINITIONS["classes"])
    ng.add("GET", "architecture/class/virtualization/hw_types", response=DEFINITIONS["hw_types"])
    for platform in ("vmware", "hyperv"):
        ng.add("GET", f"architecture/class/virtualization/hw_type/{platform}/subsystems",
               response=DEFINITIONS["subsystems"])


def agent_catalog() -> StaticCatalog:
    return StaticCatalog(platform_words={"hyper-v": ["hyperv"], "hyperv": ["hyperv"], "vmware": ["vmware"]},
                         families={"vmware": ["vmware"], "hyperv": ["hyperv"]})


__all__ = ["DEFINITIONS", "HOUR_MS", "MODEL_KEY", "OBJECTS", "SAMPLES", "VALUES", "World", "agent_catalog",
           "model_config", "record_definitions", "seed_cpu"]
