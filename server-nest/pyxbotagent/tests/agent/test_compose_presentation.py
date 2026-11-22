from __future__ import annotations

import json
from typing import Any

import pytest

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer, page_of
from pyxbotagent.core import schemas
from pyxbotagent.core.model import Grain
from pyxbotagent.core.period import window_of
from pyxbotagent.core.refs import (Column, Freshness, MeasureOrigin, MeasureRef, ObjectRef, Origin, Recipe, Result,
                             Subject, pending_data)
from pyxbotagent.testing import StaticCatalog

TODAY = {"kind": "calendar", "calendar": "today"}
READ_AT = "as read Sep 24 10:00"


class World:
    def __init__(self, store, ctx, clock, fake_ng) -> None:
        self.store, self.ctx, self.clock, self.ng = store, ctx, clock, fake_ng
        self.fresh: set[str] = set()

    def obj(self, name: str, item_id: str, *, platform: str = "morpheus", kind: str = "host") -> ObjectRef:
        made = ObjectRef(ref=self.store.allocate_ref(self.ctx, "o"), item_id=item_id, platform=platform, kind=kind,
                         name=name, verified_by="search", verified_at=self.clock(), status="determined",
                         candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase=name))
        self.store.put_object_ref(self.ctx, made)
        return made

    def measure(self, key: str, label: str, *, kind: str = "property", unit: str | None = None) -> MeasureRef:
        made = MeasureRef(ref=self.store.allocate_ref(self.ctx, "p" if kind == "property" else "m"),
                          measure_kind=kind, grain=Grain(platform="morpheus", kind="host"), key=key, unit=unit,
                          label=label, source="ng-metadata", origin=MeasureOrigin(turn_seq=1, how="capabilities"))
        self.store.put_measure_ref(self.ctx, made)
        return made

    def result(self, tool: str, data: Any, *, args: dict[str, Any], subject: Subject, columns: list[Column],
               window: Any = None, values_mode: str | None = None) -> Result:
        now = self.clock()
        result = Result(ref=self.store.allocate_ref(self.ctx, "r"), tool=tool,
                        recipe=Recipe(tool=tool, args=args, window=window), subject=subject, shape="rows",
                        columns=columns, row_count=len(data["rows"]), window=window, values_mode=values_mode,
                        complete=True, freshness=Freshness(read_at=now), data=pending_data(now), created_at=now)
        kept = self.store.put_result(self.ctx, result, data)
        self.fresh.add(kept.ref)
        return kept

    def compose(self, *drafts: dict[str, Any]) -> dict[str, Any]:
        env = ComposeEnv(ctx=self.ctx, store=self.store, ng=self.ng, clock=self.clock, turn_seq=1,
                         catalog=StaticCatalog(), fresh_results=set(self.fresh))
        message = build_message(compose_answer(list(drafts), env), thread_id=self.ctx.thread_id, turn_seq=1,
                                created_at=self.clock(), trace=[], usage=None, turn_ms=0)
        assert not schemas.errors(message, "message")
        for claim in message["claims"]:
            assert claim["verification"]["passed"], claim
        return message


@pytest.fixture
def world(store, ctx, clock, fake_ng) -> World:
    return World(store, ctx, clock, fake_ng)


def cell(value: Any, raw: str | None, text: str, *, kind: str = "string", unit: str | None = None) -> dict[str, Any]:
    """A property cell as read_properties keeps it; `text` is what the tool wrote beside it."""
    return {"value": value, "unit": unit, "raw": raw, "type": kind, "label": raw, "text": text}


# key -> (label, the stored cell, how the answer says it)
PROPERTIES = {
    "platform_version": ("Platform Version", cell(24.04, "24.04", "24", kind="number"), "24.04"),
    "serial": ("Serial Number", cell(12345, "0012345", "12345", kind="number"), "0012345"),
    "max_cores": ("Max CPU Cores", cell(4, "4", "4", kind="number"), "4"),
    "vendor": ("Vendor", cell("VMware, Inc.\n", "VMware, Inc.\n", "VMware, Inc.\n"), "VMware, Inc."),
    "max_memory": ("Max memory", cell(16770105344, "16770105344", "16 GiB", kind="number", unit="bytes"), "16 GiB"),
}


def _host_card(world: World, host: ObjectRef) -> tuple[Result, dict[str, MeasureRef]]:
    refs = {key: world.measure(key, label) for key, (label, _cell, _said) in PROPERTIES.items()}
    row = {"item_id": host.item_id, "object_ref": host.ref, "name": host.name, "platform": host.platform,
           "kind": host.kind, "parent": None, "properties": {key: one for key, (_l, one, _s) in PROPERTIES.items()}}
    columns = [Column(key="name", label="Object", kind="text")] + [
        Column(key=f"properties.{key}", label=key, kind="text") for key in PROPERTIES]
    args = {"subject": {"object_ref": host.ref}, "property_refs": [one.ref for one in refs.values()]}
    result = world.result("read_properties", {"rows": [row], "read_at": world.clock()}, args=args,
                          subject=Subject(object_refs=[host.ref]), columns=columns)
    return result, refs


def test_the_properties_of_one_object_are_one_card_said_as_ng_stored_them(world, clock):
    host, other = world.obj("host01", "hst-1"), world.obj("host02", "hst-2")
    result, _refs = _host_card(world, host)
    single = {"item_id": other.item_id, "object_ref": other.ref, "name": other.name,
              "properties": {"vendor": cell("Dell Inc.\n", "Dell Inc.\n", "Dell Inc.\n")}}
    vendor_ref = world.measure("vendor", "Vendor")
    lone = world.result("read_properties", {"rows": [single], "read_at": clock()},
                        args={"property_refs": [vendor_ref.ref]}, subject=Subject(object_refs=[other.ref]),
                        columns=[Column(key="properties.vendor", label="vendor", kind="text")])
    drafts = [{"kind": "property", "subject": {"object_refs": [host.ref], "selection_ref": None},
               "result_refs": [result.ref], "row": {"object_ref": host.ref}, "property": key} for key in PROPERTIES]
    other_draft = {"kind": "property", "subject": {"object_refs": [other.ref], "selection_ref": None},
                   "result_refs": [lone.ref], "row": {"object_ref": other.ref}, "property": "vendor"}
    # the other object's claim stands between the host's claims: the host's card still gathers all of them
    message = world.compose(*drafts[:2], other_draft, *drafts[2:])

    said = {claim["property"]: claim for claim in message["claims"] if claim["subject"]["object_refs"] == [host.ref]}
    for key, (label, _cell, words) in PROPERTIES.items():
        assert said[key]["text"] == f"host01 {label}: {words} ({READ_AT}).", said[key]["text"]
    assert said["vendor"]["value"] == "VMware, Inc." and said["platform_version"]["value"] == 24.04

    card, alone = message["blocks"]
    assert card["type"] == "table" and card["title"] == f"host01 ({READ_AT})"
    assert card["config"]["rows_inline"] == [[label, words] for label, _cell, words in PROPERTIES.values()]
    assert card["config"]["total_rows"] == len(PROPERTIES) and card["config"]["data_ref"]["ref"] == result.ref
    assert len(card["claim_ids"]) == len(PROPERTIES)
    # one property alone is a value card; its value has no line break either
    assert alone["type"] == "value" and alone["config"]["value"]["text"] == "Dell Inc."
    assert "\n" not in json.dumps([claim["text"] for claim in message["claims"]] +
                                  [block["fallback_text"] for block in message["blocks"]])

    # the stored result read as a table (a later page) says the values the same way
    page = page_of(result, {"rows": [world.store.read_result_data(world.ctx, result.ref)["rows"][0]]},
                   access_checked_at=clock())
    assert page["rows"][0][1:] == [words for _label, _cell, words in PROPERTIES.values()]


@pytest.mark.parametrize(("reason", "said"), [
    ("analyzer_empty", "the capacity analyzer is running but has computed no forecast for it yet"),
    ("no_total", "XorMon does not know its total capacity, so there is nothing to forecast against"),
    ("engine_paused_7", "XorMon gave no reason in words: engine_paused_7"),
    ("not enough history", "not enough history"),
])
def test_a_reason_ng_gives_as_a_code_is_said_in_words(world, reason, said):
    pool = world.obj("pool1", "pl-1", platform="unity", kind="pool")
    row = {"item_id": pool.item_id, "object_ref": pool.ref, "name": pool.name, "platform": "unity", "kind": "pool",
           "days_to_90": None, "days_to_100": None, "days_reason": reason, "has_forecast": False,
           "is_prediction": True, "computed_at": None}
    result = world.result("capacity_forecast", {"rows": [row], "analyzer_active": True}, args={},
                          subject=Subject(object_refs=[pool.ref]), columns=[])
    message = world.compose({"kind": "forecast", "subject": {"object_refs": [pool.ref], "selection_ref": None},
                             "result_refs": [result.ref], "row": {"object_ref": pool.ref}})
    assert message["claims"][0]["text"] == f"XorMon has no capacity forecast for pool1: {said}."


def test_a_unit_that_only_says_a_count_is_not_said_after_the_number(world, clock):
    job = world.obj("job01", "job-1", platform="veeam", kind="vmbackupjob")
    runs = world.measure("jobs_success", "Jobs success", kind="metric", unit="count")
    window = window_of(TODAY, timezone=world.ctx.timezone, now_ms=clock())
    row = {"item_id": job.item_id, "object_ref": job.ref, "name": job.name, "platform": "veeam",
           "kind": "vmbackupjob", "unit": "count", "value": 1, "text": "1 count"}
    result = world.result("read_metrics", {"rows": [row], "set": None, "windows": [window.to_json()]},
                          args={"subject": {"object_ref": job.ref}, "measure_ref": runs.ref, "period": TODAY},
                          subject=Subject(object_refs=[job.ref], measure_refs=[runs.ref]),
                          columns=[Column(key="value", label="Jobs success", unit="count", kind="number")],
                          window=window, values_mode="avg")
    message = world.compose({"kind": "value", "subject": {"object_refs": [job.ref], "selection_ref": None},
                             "result_refs": [result.ref], "measure_ref": runs.ref, "row": {"object_ref": job.ref}})
    claim = message["claims"][0]
    assert claim["text"].endswith(": average 1.") and claim["value"]["text"] == "1"
