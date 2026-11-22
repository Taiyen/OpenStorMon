from __future__ import annotations

import json
from typing import Any

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.core.parts import CELLS_NOT_VERIFIED
from pyxbotagent.core.refs import Column, Subject
from pyxbotagent.testing import StaticCatalog

PAGE = {"whose": "object", "label": "Topology of SIM - vmware",
        "link": "/virtualization/vmware/vcenter-topology?item_id=vc-1"}
UNSURE = "XorMon did not confirm 5 cells of this map as objects you may see; they are shown without a link."


def _map(world, obj, *, rows: int = 1, said_beside: str | None = None):
    data = [{"chain": n, "level_1": {"text": obj.name, "item_id": obj.item_id}, "level_2": {"text": f"DR-{n}"}}
            for n in range(1, rows + 1)]
    summary: dict[str, Any] = {"type": "vmware-vm-topology", "label": "VM - Storage", "chains": rows, "count": rows,
                               "pages": [PAGE]}
    if said_beside:
        summary[CELLS_NOT_VERIFIED] = said_beside
    return world.result("topology", data, shape="relations", args={"type": "vmware-vm-topology"},
                        columns=[Column(key="level_1", label="vCenter", kind="text"),
                                 Column(key="level_2", label="Datacenter", kind="text")],
                        subject=Subject(object_refs=[obj.ref]), summary=summary, rows=rows)


def _compose(world, drafts: list[dict[str, Any]], answered: list[tuple[str, dict[str, Any]]] = ()) -> dict[str, Any]:
    env = ComposeEnv(ctx=world.ctx, store=world.store, ng=world.ng, clock=world.clock, turn_seq=2,
                     catalog=StaticCatalog(), fresh_results=set(world.fresh), answered=list(answered))
    message = build_message(compose_answer(drafts, env), thread_id=world.ctx.thread_id, turn_seq=2,
                            created_at=world.clock(), trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message"), schemas.errors(message, "message")
    return message


def test_the_page_of_a_map_is_its_name_linked_with_no_value_and_nothing_to_save(world):
    vcenter = world.obj("SIM - vmware", "vc-1", kind="vcenter")
    result = _map(world, vcenter)
    message = _compose(world, [{"kind": "existence", "result_refs": [result.ref], "entity_kind": "page"}])
    [block] = [one for one in message["blocks"] if one["type"] == "value"]
    config = block["config"]
    assert config["subject"]["label"] == PAGE["label"] and config["subject"]["link"] == PAGE["link"]
    assert config["value"] is None and config["page_link"] is True
    assert "open in XorMon" not in json.dumps(message)


def test_counterexample_a_value_card_keeps_its_value_and_says_nothing_of_a_page_link(world):
    cpu = world.metric()
    app = world.obj("app01", "vm-1")
    metrics = world.result("read_metrics", {"rows": [{"item_id": app.item_id, "object_ref": app.ref, "name": "app01",
                                                      "platform": "vmware", "kind": "vm", "value": 25.0}]},
                           window=world.window(), values_mode="avg", rows=1,
                           subject=Subject(object_refs=[app.ref], measure_refs=[cpu.ref]))
    message = world.compose({"kind": "value", "subject": {"object_refs": [app.ref], "selection_ref": None},
                             "result_refs": [metrics.ref], "measure_ref": cpu.ref, "row": {"object_ref": app.ref}})
    [block] = message["blocks"]
    assert block["config"]["value"]["number"] == 25.0 and "page_link" not in block["config"]


def _metrics(world, objects, *, complete: bool = False):
    cpu = world.metric()
    rows = [{"item_id": one.item_id, "object_ref": one.ref, "name": one.name, "platform": "vmware", "kind": "vm",
             "value": 10.0 + index} for index, one in enumerate(objects)]
    result = world.result("read_metrics", {"rows": rows}, window=world.window(), values_mode="avg", rows=len(rows),
                          complete=complete, subject=Subject(object_refs=[one.ref for one in objects],
                                                             measure_refs=[cpu.ref]))
    return cpu, result


def _value(obj, cpu, result) -> dict[str, Any]:
    return {"kind": "value", "subject": {"object_refs": [obj.ref], "selection_ref": None},
            "result_refs": [result.ref], "measure_ref": cpu.ref, "row": {"object_ref": obj.ref}}


def test_what_a_read_says_of_itself_is_said_once_per_answer(world):
    app, db = world.obj("app01", "vm-1"), world.obj("db01", "vm-2")
    cpu, result = _metrics(world, [app, db])
    message = world.compose(_value(app, cpu, result), _value(db, cpu, result))
    said = [[badge["text"] for badge in block["badges"]] for block in message["blocks"]]
    assert said == [["the answer does not cover the whole set"], []]


def test_counterexample_two_reads_that_say_the_same_words_each_say_them(world):
    app, db = world.obj("app01", "vm-1"), world.obj("db01", "vm-2")
    cpu, first = _metrics(world, [app])
    _cpu, second = _metrics(world, [db])
    message = world.compose(_value(app, cpu, first), _value(db, _cpu, second))
    said = [[badge["text"] for badge in block["badges"]] for block in message["blocks"]]
    assert said == [["the answer does not cover the whole set"], ["the answer does not cover the whole set"]]


def test_a_later_page_of_a_map_does_not_say_its_note_again_and_the_first_page_does(world):
    vcenter = world.obj("SIM - vmware", "vc-1", kind="vcenter")
    result = _map(world, vcenter, rows=25, said_beside=UNSURE)
    first = _compose(world, [{"kind": "count", "result_refs": [result.ref]}])
    assert [badge["text"] for block in first["blocks"] for badge in block["badges"]].count(UNSURE) == 1
    later = _compose(world, [{"kind": "count", "result_refs": [result.ref]}],
                     [("read_result", {"page_read": {"result_ref": result.ref, "offset": 20, "size": 20}})])
    [table] = [block for block in later["blocks"] if block["type"] == "table"]
    assert table["config"]["offset"] == 20
    assert UNSURE not in json.dumps(later["blocks"])
    assert [block["config"].get("page_link") for block in first["blocks"] if block["type"] == "value"] == [True]
    assert not [block for block in later["blocks"] if block["type"] == "value"]
