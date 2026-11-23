"""A cell marked link_only (e.g. a ranking's Parent) is never checked as one of the result's own objects."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.compose.tables import page_of
from pyxbotagent.testing.shown import shown
from pyxbotagent.core import schemas
from pyxbotagent.core.config import Config
from pyxbotagent.core.errors import NgError
from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef
from pyxbotagent.core.runtime import Runtime
from pyxbotagent.service import serve_data_page
from pyxbotagent.store.access import (CONFIGURATION_PATH, FORBIDDEN_SENTENCE, check_result_access, item_ids_in,
                                read_checked)
from pyxbotagent.testing import SAMPLE_NOW_MS, FakeNg, data_request
from pyxbotagent.tools import measure  # noqa: F401 - registers the tools
from pyxbotagent.tools import sets  # noqa: F401 - registers the tools
from pyxbotagent.tools.companions import TIE_LOOK
from pyxbotagent.tools.identity import display_fields, forget_ng_metadata, hit_of
from pyxbotagent.tools.registry import REGISTRY
from pyxbotagent.testing.ng_rows import root_parent

NOW_S = SAMPLE_NOW_MS // 1000
HOUR_MS = 3_600_000
VCENTER_PAGE = "/virtualization/vmware/vcenter-totals?item_id=vc-1"
LINK = {"text": "SIM - vmware", "item_id": "vc-1", "link": VCENTER_PAGE, "link_only": True}


@pytest.fixture(autouse=True)
def _no_metadata_between_tests():
    """NG's classes are cached for the process: each test reads its own and leaves none behind."""
    forget_ng_metadata()
    yield
    forget_ng_metadata()


class _CallersRights(FakeNg):
    """A fake access door: 403 if any asked id is hidden, 200 otherwise."""

    def __init__(self, hidden: set[str]) -> None:
        super().__init__()
        self.hidden = set(hidden)
        self.asked: list[list[str]] = []

    def post(self, path: str, body: Any = None, *, timeout_s: float | None = None) -> Any:
        assert path == CONFIGURATION_PATH, path
        ids = list(body["uuids"])
        self.asked.append(ids)
        if self.hidden & set(ids):
            raise NgError(403, path, "status", "Item not visible")
        return []


def _value_row(item_id: str, name: str, value: float, parent: dict[str, Any]) -> dict[str, Any]:
    return {"item_id": item_id, "label": name, "hw_type": "vmware", "subsystem": "esxi", **parent,
            "contributed_key": "cpu_percent", "unit": "percent", "unit_shortcut": "%", "value": value,
            "metric_label": "CPU", "display": {"value": value, "unit": "%"}}


def _parent(name: str | None, item_id: str | None = None, kind: str | None = None,
            platform: str | None = None) -> dict[str, Any]:
    return root_parent(name, item_id, kind=kind, platform=platform)


def _stored_ranking(store, ctx, fake_ng, tctx) -> str:
    # three hosts: one parent named with an id (a link), one named only, one with no parent
    fake_ng.add("GET", "architecture/classes", response=[{"class": "virtualization", "label": "Server",
                                                          "active": True}])
    fake_ng.add("GET", "architecture/class/virtualization/hw_types", response=[{"hw_type": "vmware",
                                                                                "label": "VMware"}])
    metric = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric",
                        grain=Grain(platform="vmware", kind="esxi"), key="cpu_percent", unit="%", label="CPU",
                        direction="higher_is_worse", source="ng-metadata",
                        origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    store.put_measure_ref(ctx, metric)
    # NG listed the vCenter earlier, with its page
    display_fields(None, class_="virtualization", platform="vmware", kind="vcenter", item_id="vc-1",
                   hit=hit_of({"item_id": "vc-1", "label": "SIM - vmware", "hw_type": "vmware",
                               "subsystem": "vcenter", "ui_path": VCENTER_PAGE}))
    items = [_value_row("h-1", "esxi-01", 71.0, _parent("SIM - vmware", "vc-1", "vcenter", "vmware")),
             _value_row("h-2", "esxi-02", 64.0, _parent("SIM - vmware - 3")),
             _value_row("h-3", "esxi-03", 52.0, _parent(None))]
    start = SAMPLE_NOW_MS - HOUR_MS
    body = {"values": "avg", "metric": ["cpu_percent"], "scope": {"kind": "esxi", "platforms": ["vmware"]},
            "start": start, "end": SAMPLE_NOW_MS, "ordering": {"direction": "desc", "limit": 5 + TIE_LOOK}}
    fake_ng.add("POST", "exporter/timeseries/aggregate", body=body, response={
        "metadata": {"total": 3, "returned": 3, "interval": 1, "metric": ["cpu_percent"],
                     "coverage": [{"platform": "vmware", "key": "cpu_percent", "items_count": 3}],
                     "windows": [{"label": "custom", "start": start // 1000, "end": NOW_S}]},
        "items": items})
    outcome = REGISTRY.call("read_metrics", tctx, store, fake_ng, {
        "subject": {"scope": {"kind": "esxi", "platform": "vmware"}}, "measure_ref": metric.ref,
        "period": {"kind": "rolling", "rolling": "lastHour"}, "ordering": {"direction": "desc", "limit": 5}})
    assert outcome.ok, outcome.refusal
    return outcome.answer.refs_out.result_ref


def _runtime(store, clock, ng: FakeNg) -> Runtime:
    return Runtime(config=Config(service_token="service-token-for-tests"), clock=clock, store=store,
                   ng_factory=lambda _ctx, _creds: ng)


def _parent_column(page: dict[str, Any]) -> int:
    return [column["key"] for column in page["columns"]].index("parent")


def test_a_ranking_whose_parent_the_caller_may_not_see_is_read_page_by_page(store, ctx, fake_ng, tctx, clock):
    ref = _stored_ranking(store, ctx, fake_ng, tctx)
    rights = _CallersRights(hidden={"vc-1"})
    runtime = _runtime(store, clock, rights)

    pages = []
    for offset in range(3):
        status, page = serve_data_page(data_request(ref, now_ms=clock(), offset=offset, limit=1), runtime)
        assert status == 200, page
        schemas.validate(page, "data-ref#/$defs/DataPage")
        pages.append(page)
    assert rights.asked and all("vc-1" not in asked for asked in rights.asked)
    assert all({"h-1", "h-2", "h-3"} <= set(asked) for asked in rights.asked)
    first = pages[0]["rows"][0][_parent_column(pages[0])]
    assert first == LINK
    assert pages[1]["rows"][0][_parent_column(pages[1])] == "SIM - vmware - 3"

    read = read_checked(store, ctx, rights, ref, now_ms=clock())
    assert read.outcome == "data_present" and "vc-1" not in read.item_ids
    outcome = REGISTRY.call("read_result", tctx, store, rights, {"result_ref": ref})
    assert outcome.ok, outcome.refusal


def test_a_row_whose_own_object_the_caller_may_not_see_still_refuses_the_result(store, ctx, fake_ng, tctx, clock):
    ref = _stored_ranking(store, ctx, fake_ng, tctx)
    rights = _CallersRights(hidden={"h-2"})

    status, page = serve_data_page(data_request(ref, now_ms=clock(), offset=0, limit=1), _runtime(store, clock, rights))
    assert status == 403 and page['error'] == {'code': 'forbidden', 'message': shown(FORBIDDEN_SENTENCE)}
    assert check_result_access(store, ctx, rights, ref, now_ms=clock()).outcome == "forbidden"
    outcome = REGISTRY.call("read_result", tctx, store, rights, {"result_ref": ref})
    assert not outcome.ok and outcome.refusal_code == "no_access"


def test_the_link_cell_keeps_the_parents_id_and_page(store, ctx, fake_ng, tctx):
    ref = _stored_ranking(store, ctx, fake_ng, tctx)
    rows = store.read_result_data(ctx, ref)["rows"]
    assert rows[0]["parent_cell"] == LINK
    assert [("parent_cell" in row) for row in rows] == [True, False, False]
    page = page_of(store.get_result(ctx, ref), store.read_result_data(ctx, ref), access_checked_at=0)
    assert page["rows"][0][_parent_column(page)] == LINK
    assert item_ids_in(store.read_result_data(ctx, ref)) == ["h-1", "h-2", "h-3"]


def test_which_ids_are_links_is_read_from_the_cells_shape_never_from_its_key():
    data = {"rows": [
        {"item_id": "a-1", "owner_cell": {"text": "P", "item_id": "p-1", "link_only": True}},  # any key can carry it
        {"item_id": "a-2", "parent_cell": {"text": "Q", "item_id": "q-1"}},  # parent key, but no mark: not a link
        {"item_id": "a-3", "branch_cell": [{"text": "B", "item_id": "b-1", "link_only": True}],
         "cells": [{"text": "db01", "item_id": "c-1"}]},  # a list of links works too
        {"item_id": "a-4", "other": {"text": "R", "item_id": "r-1", "link_only": "yes"}},  # only True marks it
    ]}
    assert item_ids_in(data) == ["a-1", "a-2", "q-1", "a-3", "c-1", "a-4", "r-1"]
