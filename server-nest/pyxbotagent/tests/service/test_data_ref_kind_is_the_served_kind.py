"""A block's data_ref promises a page kind (points/rows/nodes) that /v1/data must actually serve."""

from __future__ import annotations

from typing import Any

from starlette.testclient import TestClient

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.compose.tables import page_kind
from pyxbotagent.core import schemas
from pyxbotagent.core.clock import ManualClock
from pyxbotagent.core.config import Config
from pyxbotagent.core.model import Grain
from pyxbotagent.core.period import window_of
from pyxbotagent.core.refs import (Freshness, MeasureOrigin, MeasureRef, ObjectRef, Origin, Recipe, Result, Subject,
                             pending_data)
from pyxbotagent.core.runtime import Runtime
from pyxbotagent.service import create_app, placeholder_run_turn
from pyxbotagent.store import CONFIGURATION_PATH
from pyxbotagent.testing import SAMPLE_NOW_MS, FakeNg, MemoryStore, StaticCatalog, chat_context, data_request

TOKEN = "service-token-for-tests"
AUTH = {"Authorization": f"Bearer {TOKEN}"}
DAY_MS = 86_400_000
WEEK = {"kind": "calendar", "calendar": "this_week", "step": {"every": "day", "values": "max"}}


class _Setup:
    def __init__(self) -> None:
        self.clock = ManualClock(SAMPLE_NOW_MS)
        self.store = MemoryStore(clock=self.clock)
        self.ctx = chat_context()
        self.store.open_thread(self.ctx)
        self.ng = FakeNg()
        runtime = Runtime(config=Config(service_token=TOKEN), clock=self.clock, store=self.store,
                          ng_factory=lambda _c, _k: self.ng)
        self.client = TestClient(create_app(runtime=runtime, runner=placeholder_run_turn))

    def obj(self, name: str, item_id: str) -> ObjectRef:
        made = ObjectRef(ref=self.store.allocate_ref(self.ctx, "o"), item_id=item_id, platform="vmware", kind="vm",
                         name=name, verified_by="search", verified_at=self.clock(), status="determined",
                         candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase=name))
        self.store.put_object_ref(self.ctx, made)
        return made

    def result(self, tool: str, data: Any, *, shape: str, subject: Subject, window: Any = None,
               summary: dict[str, Any] | None = None, values_mode: str | None = None,
               args: dict[str, Any] | None = None) -> Result:
        ref = self.store.allocate_ref(self.ctx, "r")
        now = self.clock()
        return self.store.put_result(self.ctx, Result(
            ref=ref, tool=tool, recipe=Recipe(tool=tool, args=dict(args or {}), window=window), subject=subject,
            shape=shape, columns=[], row_count=1, summary=dict(summary or {}), window=window,
            values_mode=values_mode, complete=True, freshness=Freshness(read_at=now), data=pending_data(now),
            created_at=now), data)

    def compose(self, fresh: set[str], *drafts: dict[str, Any]) -> dict[str, Any]:
        env = ComposeEnv(ctx=self.ctx, store=self.store, ng=self.ng, clock=self.clock, turn_seq=1,
                         catalog=StaticCatalog(), fresh_results=fresh)
        message = build_message(compose_answer(list(drafts), env), thread_id=self.ctx.thread_id, turn_seq=1,
                                created_at=self.clock(), trace=[], usage=None, turn_ms=0)
        assert not schemas.errors(message, "message")
        return message

    def page(self, data_ref: dict[str, Any], ids: list[str]) -> dict[str, Any]:
        self.ng.add("POST", CONFIGURATION_PATH, body={"uuids": ids, "typed": True, "properties": []}, response=[])
        body = data_request(data_ref["ref"], now_ms=self.clock(), offset=0, limit=100,
                            series_index=data_ref["series_index"]).to_json()
        response = self.client.post("/v1/data", json=body, headers=AUTH)
        assert response.status_code == 200, response.text
        return response.json()


def test_a_table_of_the_steps_of_a_series_points_at_the_points_it_was_read_from():
    setup = _Setup()
    array = setup.obj("NIMBLE-AF40-PROD01", "nimble-1")
    iops = MeasureRef(ref=setup.store.allocate_ref(setup.ctx, "m"), measure_kind="metric",
                      grain=Grain(platform="vmware", kind="vm"), key="iops", unit="IOPS", label="IOPS",
                      source="ng-metadata", origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    setup.store.put_measure_ref(setup.ctx, iops)
    window = window_of(WEEK, timezone=setup.ctx.timezone, now_ms=setup.clock(), steps=True)
    steps = [{"from": window.from_ + day * DAY_MS, "to": window.from_ + (day + 1) * DAY_MS, "label": f"Day {day + 1}",
              "partial": day == 2, "value": 80.0 + day, "text": f"{80 + day} IOPS",
              "at": window.from_ + day * DAY_MS + 36_000_000, "samples": 288} for day in range(3)]
    points = [[cell["at"], cell["value"]] for cell in steps] + [[window.from_ + 5 * 60_000, 12.0]]
    result = setup.result("read_series", {"series": [{"item_id": array.item_id, "object_ref": array.ref,
                                                      "name": array.name, "unit": "IOPS", "points": points,
                                                      "steps": steps}]},
                          shape="series", window=window, values_mode="max",
                          subject=Subject(object_refs=[array.ref], measure_refs=[iops.ref]),
                          summary={"step": {"every": "day", "values": "max", "steps": 3}, "bucket_minutes": 1440},
                          args={"period": WEEK, "measure_ref": iops.ref})
    message = setup.compose({result.ref}, {"kind": "value", "result_refs": [result.ref],
                                           "subject": {"object_refs": [array.ref], "selection_ref": None}})
    [block] = message["blocks"]
    assert block["type"] == "table" and block["config"]["total_rows"] == 3
    ref = block["config"]["data_ref"]
    assert (ref["kind"], ref["total"], ref["series_index"]) == ("points", 4, 0)
    page = setup.page(ref, [array.item_id])
    assert (page["kind"], page["total"]) == (ref["kind"], ref["total"])


def test_counterexample_a_table_over_a_listing_is_rows_and_served_as_rows():
    setup = _Setup()
    rows = [{"ref": None, "item_id": f"vm-{n}", "name": f"app0{n}", "class": "virtualization", "platform": "vmware",
             "kind": "vm"} for n in range(1, 4)]
    result = setup.result("list_objects", {"rows": rows}, shape="rows",
                          subject=Subject(scope={"platform": "vmware", "kind": "vm"}))
    assert page_kind(result) == "rows"
    message = setup.compose({result.ref}, {"kind": "count", "result_refs": [result.ref]})
    ref = next(block for block in message["blocks"] if block["type"] == "table")["config"]["data_ref"]
    assert ref["kind"] == "rows"
    assert setup.page(ref, [row["item_id"] for row in rows])["kind"] == "rows"


def test_every_shape_names_the_kind_its_pages_have():
    setup = _Setup()
    subject = Subject(scope={"platform": "vmware"})
    kinds = {shape: page_kind(setup.result("read_metrics", {"rows": []}, shape=shape, subject=subject))
             for shape in ("rows", "series", "distribution", "relations")}
    assert kinds == {"rows": "rows", "series": "points", "distribution": "items", "relations": "nodes"}
