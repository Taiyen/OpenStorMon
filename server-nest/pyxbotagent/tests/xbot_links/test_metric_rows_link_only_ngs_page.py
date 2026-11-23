"""The lab's 'top 5 OS Agent Servers by CPU usage this week', replayed with the lab's call, ids and values."""

from __future__ import annotations

import logging
from datetime import datetime
from typing import Any
from zoneinfo import ZoneInfo

import pytest

from pyxbotagent.compose import links
from pyxbotagent.compose.tables import page_of
from pyxbotagent.core import schemas
from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef
from pyxbotagent.testing import SAMPLE_NOW_MS
from pyxbotagent.tools import identity, measure, sets  # noqa: F401 - registers the tools
from pyxbotagent.tools.companions import TIE_LOOK
from pyxbotagent.tools.registry import REGISTRY

AGGREGATE = "exporter/timeseries/aggregate"
AGENTS = [("power_6244D65B-186A-4D03-91DD-B9B5771A5A01", "p10-aix73-npiv", 24.315315315315317),
          ("power_766ec147-ad75-e2dc-e08b-42b69848542c", "app-lpar-20", 23.383783783783784),
          ("power_9a037e9e-f318-e715-65fe-2c750cbb6fa6", "test-lpar-10", 23.379459459459458),
          ("power_2D7F5119-F31F-407F-988E-2FC0EBF1CE16", "p10-aix73", 23.24936936936937),
          ("power_51f683bd-985d-119c-9b59-73639193716f", "sap-lpar-03", 22.925765765765767)]
#: The call the model made on the lab, as the trace logged it; m_1 stands for the ref the test makes.
LAB_CALL = {"subject": {"scope": {"kind": "server", "platform": "linux"}}, "measure_ref": "m_1",
            "period": {"kind": "calendar", "calendar": "this_week"}, "ordering": {"direction": "desc", "limit": 5}}
#: 'This week' as the tool reads it at the samples' now: from Monday midnight in Prague.
MONDAY_MS = int(datetime(2026, 9, 21, tzinfo=ZoneInfo("Europe/Prague")).timestamp() * 1000)
AGGREGATE_BODY = {"values": "avg", "metric": ["cpu_util"], "scope": {"kind": "server", "platforms": ["linux"]},
                  "start": MONDAY_MS, "end": SAMPLE_NOW_MS, "ordering": {"direction": "desc", "limit": 5 + TIE_LOOK}}
#: The same call once a listing has read the kinds of linux: the ranking then names the class the kind is in.
IN_CLASS_BODY = {**AGGREGATE_BODY, "scope": {**AGGREGATE_BODY["scope"], "class": "virtualization"}}


def _lpar_page(item_id: str) -> str:
    return f"/virtualization/power/vm?item_id={item_id.split('_', 1)[1]}"


def _door_answer(body: dict[str, Any]) -> dict[str, Any]:
    items = [{"item_id": item_id, "label": name, "hw_type": "linux", "subsystem": "server", "parent": None,
              "contributed_key": "cpu_util", "unit": "percent", "unit_shortcut": "%", "value": value,
              "metric_label": "Usage", "display": {"value": value, "unit": "%"}} for item_id, name, value in AGENTS]
    return {"metadata": {"total": 36, "returned": len(items), "interval": 3600, "metric": ["cpu_util"],
                         "coverage": [{"platform": "linux", "key": "cpu_util", "items_count": 36}],
                         "windows": [{"label": "this_week", "start": body["start"] // 1000,
                                      "end": body["end"] // 1000}]},
            "items": items}


def _labs_names(fake_ng) -> None:
    fake_ng.add("GET", "architecture/classes", response=[{"class": "virtualization", "label": "Server",
                                                          "active": True}])
    fake_ng.add("GET", "architecture/class/virtualization/hw_types", response=[{"hw_type": "linux",
                                                                                "label": "OS Agent"}])


def _listed(store, fake_ng, tctx, rows: list[dict[str, Any]]) -> None:
    _labs_names(fake_ng)
    fake_ng.add("GET", "architecture/class/virtualization/hw_type/linux/subsystems",
                response=[{"subsystem": "server", "label": "Server"}])
    fake_ng.add("POST", "architecture/items", body={"subject": {"hw_type": "linux"}, "count": True},
                response={"count": 36})
    fake_ng.add("POST", "architecture/items", body={"subject": {"subsystem": "server", "hw_type": "linux"}, "page": 1,
                                                    "limit": 1000},
                response={"count": len(rows), "page": 1, "limit": 1000, "items": rows})
    listing = REGISTRY.call("list_objects", tctx, store, fake_ng, {"scope": {"platform": "linux", "kind": "server"}})
    assert listing.ok, listing.refusal


def _ranked(store, ctx, fake_ng, tctx, body: dict[str, Any] = AGGREGATE_BODY):
    metric = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric",
                        grain=Grain(platform="linux", kind="server"), key="cpu_util", unit="%", label="Usage",
                        direction="higher_is_worse", source="ng-metadata",
                        origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    store.put_measure_ref(ctx, metric)
    _labs_names(fake_ng)
    fake_ng.add("POST", AGGREGATE, body=body, response=_door_answer(body))
    outcome = REGISTRY.call("read_metrics", tctx, store, fake_ng, {**LAB_CALL, "measure_ref": metric.ref})
    schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
    assert outcome.ok, outcome.refusal
    ref = outcome.answer.refs_out.result_ref
    return store.get_result(ctx, ref), store.read_result_data(ctx, ref)


def _name_cells(result, data) -> list[Any]:
    page = page_of(result, data, access_checked_at=0)
    at = [column["key"] for column in page["columns"]].index("name")
    return [row[at] for row in page["rows"]]


def _links(cells: list[Any]) -> list[str | None]:
    return [cell.get("link") if isinstance(cell, dict) else None for cell in cells]


@pytest.fixture
def said(caplog):
    caplog.set_level(logging.INFO, logger="pyxbotagent.tools")
    return lambda: [record.getMessage() for record in caplog.records if " link: " in record.getMessage()]


def test_the_ranked_agents_get_no_link_made_from_their_platform_and_kind(store, ctx, fake_ng, tctx, said):
    result, data = _ranked(store, ctx, fake_ng, tctx)
    assert [row["name"] for row in data["rows"]] == [name for _, name, _ in AGENTS]
    assert [row.get("ui_path") for row in data["rows"]] == [None] * len(AGENTS)
    cells = _name_cells(result, data)
    assert _links(cells) == [None] * len(AGENTS)
    # the person still reads every name, and the log says why none is a link
    assert [cell["text"] if isinstance(cell, dict) else cell for cell in cells] == [name for _, name, _ in AGENTS]
    assert said() == [f"tool read_metrics link: 5 {links.NO_PAGE}"]


def test_counterexample_agents_ng_gave_a_page_for_link_that_page(store, ctx, fake_ng, tctx, said):
    # NG listed two of the agents before, each with the page its UI opens: the LPAR the agent maps to
    listed = [{"item_id": item_id, "label": name, "hw_type": "linux", "subsystem": "server", "class": "virtualization",
               "ui_path": _lpar_page(item_id)} for item_id, name, _ in AGENTS[:2]]
    _listed(store, fake_ng, tctx, listed)
    result, data = _ranked(store, ctx, fake_ng, tctx, IN_CLASS_BODY)
    given = [_lpar_page(AGENTS[0][0]), _lpar_page(AGENTS[1][0]), None, None, None]
    assert [row.get("ui_path") for row in data["rows"]] == given
    assert _links(_name_cells(result, data)) == given
    assert said() == [f"tool list_objects link: 2 {links.FROM_NG}",
                      f"tool read_metrics link: 2 {links.FROM_EARLIER}, 3 {links.NO_PAGE}"]


def _listed_as_devices(store, fake_ng, tctx, rows: list[dict[str, Any]]) -> None:
    _labs_names(fake_ng)
    fake_ng.add("POST", "architecture/items",
                body={"subject": {"devices": True, "class": "virtualization"}, "page": 1, "limit": 1000},
                response={"count": len(rows), "page": 1, "limit": 1000, "items": rows})
    listing = REGISTRY.call("devices", tctx, store, fake_ng, {"class": "virtualization"})
    assert listing.ok, listing.refusal


def _agents_listed(fake_ng) -> None:
    """NG's list of OS agents on the lab: each ranked agent mapped to its LPAR."""
    fake_ng.add("GET", links.OS_AGENTS_PATH, response={"count": len(AGENTS), "items": [
        {"item_id": item_id, "label": name, "hw_type": "linux", "subsystem": "server", "class": "virtualization",
         "ui_path": f"/virtualization/linux/server?item_id={item_id}", "agent_type": "IBM Power",
         "mapped_to": {"item_id": item_id.split("_", 1)[1], "label": name, "class": "virtualization",
                       "hw_type": "power", "subsystem": "vm", "ui_path": _lpar_page(item_id)}}
        for item_id, name, _ in AGENTS]})


def test_the_lpar_page_ngs_list_shows_a_listed_agent_on_comes_back_on_its_ranking(store, ctx, fake_ng, tctx, said):
    # the lab's device listing gives each mapped agent its own page, which NG's UI answers with 404; NG's list of OS
    # agents names the LPAR page XorMon shows each on (mapped_to), and that page is the link
    own = [f"/virtualization/linux/server?item_id={item_id}" for item_id, _, _ in AGENTS]
    lpars = [_lpar_page(item_id) for item_id, _, _ in AGENTS]
    _agents_listed(fake_ng)
    _listed_as_devices(store, fake_ng, tctx, [
        {"item_id": item_id, "label": name, "hw_type": "linux", "subsystem": "server", "class": "virtualization",
         "ui_path": page} for (item_id, name, _), page in zip(AGENTS, own)])
    result, data = _ranked(store, ctx, fake_ng, tctx, IN_CLASS_BODY)
    assert [row.get("ui_path") for row in data["rows"]] == lpars
    assert _links(_name_cells(result, data)) == lpars
    assert said() == [f"tool devices link: 5 {links.FROM_NG}", f"tool read_metrics link: 5 {links.FROM_EARLIER}"]
