"""K16: "tell me about X" reads what NG's own summary of X shows beside its configuration, in the same call: its
health row (only the row of X itself) and, for a kind NG measures capacity of, its capacity row. The card puts them
first and its sentence says the health; without a health row nothing is said of health, never "healthy". A card of
chosen properties, or of many objects, reads nothing more. Every name here is made up."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.catalog.metadata import grain_path
from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, tool_ctx
from pyxbotagent.tools import measure  # noqa: F401 - registers the tools
from pyxbotagent.tools.measure import CONFIGURATION_PATH, property_definitions_path
from pyxbotagent.tools.registry import REGISTRY
from pyxbotagent.tools.state import CAPACITY_PATH, HEALTH_PATH

TIB = 1024 ** 4
CLASSES = [{"class": "backup", "label": "Backup", "active": True}, {"class": "storage", "label": "Storage",
                                                                      "active": True}]
PLATFORMS = {"backup": [{"hw_type": "veeambr", "label": "Veeam B&R"}],
             "storage": [{"hw_type": "compellent", "label": "Dell Compellent"}]}
CAPACITY_METRICS = [{"metric": "capacity_total", "label": "Capacity Total", "unit": "bytes", "shortcut": "B"},
                    {"metric": "capacity_used", "label": "Capacity Used", "unit": "bytes", "shortcut": "B"},
                    {"metric": "capacity_free", "label": "Capacity Free", "unit": "bytes", "shortcut": "B"},
                    {"metric": "jobs_running", "label": "Running", "unit": "count", "shortcut": "count"}]
PROPERTIES = [{"property_name": "jobs_total", "label": "Total Jobs"}, {"property_name": "version", "label": "Version"}]
CASES = [("veeambr", "VeeamBR150", "warning", "2 jobs ended with a warning"),
         ("compellent", "compellent01", "ok", None)]


def _installation(ng, *, metrics: list[dict[str, Any]] | None = None) -> None:
    ng.add("GET", "architecture/classes", response=CLASSES)
    for class_, rows in PLATFORMS.items():
        ng.add("GET", f"architecture/class/{class_}/hw_types", response=rows)
        for row in rows:
            ng.add("GET", grain_path(class_, row["hw_type"], "device", "metrics"),
                   response=CAPACITY_METRICS if metrics is None else metrics)
            ng.add("GET", property_definitions_path(row["hw_type"], "device"), response=PROPERTIES)


def _object(store, ctx, item_id: str, name: str, platform: str) -> str:
    ref = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=item_id,
                    class_="backup" if platform == "veeambr" else "storage", platform=platform, kind="device",
                    name=name, verified_by="search", verified_at=SAMPLE_NOW_MS, status="determined",
                    candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase=name))
    store.put_object_ref(ctx, ref)
    return ref.ref


def _configuration(ng, ids_names: list[tuple[str, str]], platform: str, keys: list[str]) -> None:
    ng.add("POST", CONFIGURATION_PATH, body={"uuids": [one for one, _name in ids_names], "typed": True,
                                             "properties": keys},
           response=[{"item_id": one, "label": name, "hw_type": platform, "subsystem": "device", "parent": None,
                      "configuration": {"jobs_total": {"raw": "25", "value": 25, "unit": None, "type": "number",
                                                       "label": "Total Jobs"},
                                        "version": {"raw": "13", "value": "13", "unit": None, "type": "string",
                                                    "label": "Version"}}} for one, name in ids_names])


def _health(ng, item_id: str, rows: list[dict[str, Any]]) -> None:
    ng.add("GET", HEALTH_PATH, params={"item_id": item_id}, response=rows)


def _capacity(ng, platform: str, ids: list[str], data: dict[str, Any]) -> None:
    ng.add("POST", CAPACITY_PATH, body={"format": "json", "include_analyzer_state": True, "uuids": ids,
                                        "subject": {"hw_type": platform, "subsystem": "device"}, "subsystem": "device"},
           response={"analyzer_active": True, "items": [{"item_id": one, "label": one, "data": data} for one in ids]})


def _read(store, ctx, ng, clock, subject: dict[str, Any], **more: Any):
    outcome = REGISTRY.call("read_properties", tool_ctx(call=ctx, sentence="Tell me about it", catalog=StaticCatalog(),
                                                        clock=clock), store, ng, {"subject": subject, **more})
    schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
    assert outcome.ok, outcome.to_json()
    return outcome.answer


def _card(store, ctx, clock, obj: str, result: str) -> dict[str, Any]:
    env = ComposeEnv(ctx=ctx, store=store, ng=None, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={result})
    draft = {"kind": "existence", "entity_kind": "object", "subject": {"object_refs": [obj], "selection_ref": None},
             "result_refs": [result], "row": {"object_ref": obj}}
    message = build_message(compose_answer([draft], env), thread_id=ctx.thread_id, turn_seq=1, created_at=clock(),
                            trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message"), schemas.errors(message, "message")
    return message


ROW = {"capacity_total": 29.0 * TIB, "capacity_used": 18.3 * TIB, "capacity_free": 10.7 * TIB,
       "days_to_90%": 200, "days_to_100%": "365+"}


@pytest.mark.parametrize(("platform", "name", "state", "note"), CASES)
def test_a_card_says_the_health_and_shows_the_capacity_ngs_summary_shows_first(store, ctx, fake_ng, clock,
                                                                                platform, name, state, note):
    _installation(fake_ng)
    obj = _object(store, ctx, "dev-1", name, platform)
    _configuration(fake_ng, [("dev-1", name)], platform, ["jobs_total", "version"])
    _health(fake_ng, "dev-1", [{"item_id": "dev-1", "label": name, "hw_type": platform, "subsystem": "device",
                                "status": state.upper(), "note": note, "updatedAt": "2026-09-24T07:50:00Z"}])
    _capacity(fake_ng, platform, ["dev-1"], ROW)

    answer = _read(store, ctx, fake_ng, clock, {"object_ref": obj})

    assert answer.rows[0]["health"] == state
    assert answer.rows[0]["capacity_row"] == {"Capacity Total": "29 TiB", "Capacity Used": "18.3 TiB",
                                              "Capacity Free": "10.7 TiB"}
    message = _card(store, ctx, clock, obj, answer.refs_out.result_ref)
    [claim] = message["claims"]
    said = f"Its health is {state}" + (f" ({note})." if note else ".")
    assert claim["text"].endswith(said) and claim["details"]["health"] == state
    [table] = [block for block in message["blocks"] if block["type"] == "table"]
    assert [row[0] for row in table["config"]["rows_inline"][:4]] == ["Health", "Capacity Total", "Capacity Used",
                                                                      "Capacity Free"]
    assert table["config"]["rows_inline"][0][1] == state


def test_counterexample_no_health_row_of_the_object_itself_says_nothing_of_health(store, ctx, fake_ng, clock):
    _installation(fake_ng)
    obj = _object(store, ctx, "dev-1", "VeeamBR150", "veeambr")
    _configuration(fake_ng, [("dev-1", "VeeamBR150")], "veeambr", ["jobs_total", "version"])
    # the door answers another device's row: it never stands in for this one
    _health(fake_ng, "dev-1", [{"item_id": "dev-9", "label": "VeeamBR151", "status": "OK"}])
    _capacity(fake_ng, "veeambr", ["dev-1"], ROW)

    answer = _read(store, ctx, fake_ng, clock, {"object_ref": obj})

    assert "health" not in answer.rows[0]
    message = _card(store, ctx, clock, obj, answer.refs_out.result_ref)
    [claim] = message["claims"]
    assert "health" not in claim["text"] and "healthy" not in claim["text"] and "health" not in claim["details"]


def test_counterexample_a_kind_ng_measures_no_capacity_of_reads_no_capacity_row(store, ctx, fake_ng, clock):
    _installation(fake_ng, metrics=[{"metric": "jobs_running", "label": "Running", "unit": "count"}])
    obj = _object(store, ctx, "dev-1", "VeeamBR150", "veeambr")
    _configuration(fake_ng, [("dev-1", "VeeamBR150")], "veeambr", ["jobs_total", "version"])
    _health(fake_ng, "dev-1", [])

    answer = _read(store, ctx, fake_ng, clock, {"object_ref": obj})

    assert not [path for _method, path, _body in fake_ng.requests if path == CAPACITY_PATH]
    assert "capacity_row" not in answer.rows[0]


def test_counterexample_chosen_properties_or_many_objects_read_no_health_nor_capacity(store, ctx, fake_ng, clock):
    _installation(fake_ng)
    obj = _object(store, ctx, "dev-1", "VeeamBR150", "veeambr")
    _configuration(fake_ng, [("dev-1", "VeeamBR150")], "veeambr", ["version"])
    _read(store, ctx, fake_ng, clock, {"object_ref": obj}, properties=["version"])

    many = [(f"dev-{n}", f"VeeamBR{n}") for n in range(2, 6)]
    refs = [_object(store, ctx, one, name, "veeambr") for one, name in many]
    _configuration(fake_ng, many, "veeambr", ["jobs_total", "version"])
    _read(store, ctx, fake_ng, clock, {"object_refs": refs})

    assert not [path for _method, path, _body in fake_ng.requests if path in (HEALTH_PATH, CAPACITY_PATH)]
