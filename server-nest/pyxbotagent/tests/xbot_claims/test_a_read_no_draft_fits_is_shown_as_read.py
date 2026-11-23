"""When nothing passes and drafts failed over a read only for how they were written, the read is shown as read."""

from __future__ import annotations

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.core import schemas
from pyxbotagent.core.refs import Subject
from pyxbotagent.tools import identity, relations, sets, state
from pyxbotagent.testing.ng_rows import search_parents

SENTENCE = "Which storage pools will run out of space first?"
FORECAST = {"subject": {"scope": {"class": "storage", "kind": "pool"}}}
POOLS = [("cp-1", "array_total", "Compellent01", 12, 30), ("rb-1", "POOL", "Rubrik01", 0, 3),
         ("cp-2", "array_total", "Compellent02", "365+", "365+")]


def _pools(world, fake_ng, pools=POOLS) -> None:
    world.registry.tool("capacity_forecast")(state.capacity_forecast)
    items = [{"item_id": item_id, "label": name, "parent": parent,
              "data": {"days_to_90%": to90, "days_to_100%": to100, "capacity_used_percent": 90.0}}
             for item_id, name, parent, to90, to100 in pools]
    fake_ng.add("POST", "exporter/capacity", body={"format": "json", "include_analyzer_state": True,
                                                   "subject": {"class": "storage", "subsystem": "pool"},
                                                   "subsystem": "pool"},
                response={"analyzer_active": True, "items": items})


def _texts(message) -> str:
    return " ".join(block["fallback_text"] for block in message["blocks"])


def test_forecast_rows_no_draft_fits_are_shown_as_read(turn, world, fake_ng):
    _pools(world, fake_ng)
    drafts = {"claims": [{"kind": "forecast", "result_refs": ["r_1"], "row": {"position": 0}},
                         {"kind": "forecast", "result_refs": ["r_1"], "row": {"position": 2}}],
              "asked": [{"form": "priority", "about": []}]}
    message, adapter = turn(SENTENCE, [tool_calls(("capacity_forecast", FORECAST)),
                                       tool_calls(("compose_answer", drafts)), tool_calls(("compose_answer", drafts))])
    assert not schemas.errors(message, "message")
    # the model was sent back once, and the answer that stays is the read, not a refusal of it
    assert len(adapter.requests) == 3
    # each draft keeps its failed check; both are said with the one table of the read
    assert [(claim["kind"], claim["verification"]["passed"]) for claim in message["claims"]] == \
        [("unavailable", False), ("unavailable", False)]
    [table] = [block for block in message["blocks"] if block["type"] == "table"]
    names = [row[0]["text"] if isinstance(row[0], dict) else row[0] for row in table["config"]["rows_inline"]]
    assert names == ["POOL", "array_total", "array_total"]
    said = _texts(message)
    assert "could not tell which" not in said and "You can ask me to show" not in said
    assert "This is what I read." in said
    assert any("prediction" in badge["text"] for block in message["blocks"] for badge in block["badges"])


def test_a_read_no_draft_fits_is_not_shown_beside_an_answer(turn, world, fake_ng, made):
    world.registry.tool("tags")(relations.tags)
    fake_ng.add("GET", "tags", response=[{"tag_id": "t-1", "label": "gold", "category": None}])
    fake_ng.add("GET", "tags/t-1/items", response={"tag_id": "t-1", "label": "gold", "category": None,
                                                   "items": [made.host("h-1", "host-1", "c1"),
                                                             made.host("h-2", "host-2", "c1")]})
    drafts = {"claims": [{"kind": "count", "result_refs": ["r_1"]},
                         {"kind": "forecast", "result_refs": ["r_1"], "row": {"position": 0}}]}
    message, _ = turn("which hosts are tagged gold, and when do they fill up?", [
        tool_calls(("tags", {"op": "items", "tag": "gold"})), tool_calls(("compose_answer", drafts)),
        tool_calls(("compose_answer", drafts))])
    [count] = [claim for claim in message["claims"] if claim["kind"] == "count"]
    [failed] = [claim for claim in message["claims"] if not claim["verification"]["passed"]]
    assert count["verification"]["passed"] and "This is what I read." not in failed["text"]
    assert [block["type"] for block in message["blocks"]].count("table") == 1


def test_an_empty_read_is_never_drawn_as_a_table(turn, world, fake_ng):
    _pools(world, fake_ng, pools=[])
    drafts = {"claims": [{"kind": "forecast", "result_refs": ["r_1"], "row": {"position": 0}}]}
    message, _ = turn(SENTENCE, [tool_calls(("capacity_forecast", FORECAST)),
                                 tool_calls(("compose_answer", drafts)), tool_calls(("compose_answer", drafts))])
    assert not any(block["type"] == "table" for block in message["blocks"])


def _pool(item_id: str, name: str) -> dict:
    return {"item_id": item_id, "label": name, "hw_type": "compellent", "subsystem": "pool", "class": "storage",
            **search_parents("Compellent01", "p-Compellent01")}


def test_a_forecast_read_holding_nothing_for_the_pool_asked_says_so(turn, world, fake_ng, made):
    world.registry.tool("search_objects")(identity.search_objects)
    world.registry.tool("capacity_forecast")(state.capacity_forecast)
    pools = [_pool(f"p{number}", f"pool{number}") for number in (1, 2, 3)]
    for one in pools:
        fake_ng.add("GET", "architecture/search", params={"search": one["label"], "limit": made.SEARCH_READ},
                    response=made.search_answer(one))
    fake_ng.add("POST", "exporter/capacity", body={"format": "json", "include_analyzer_state": True,
                                                   "uuids": ["p1", "p2", "p3"],
                                                   "subject": {"hw_type": "compellent", "subsystem": "pool"},
                                                   "subsystem": "pool"},
                response={"analyzer_active": True, "items": [
                    {"item_id": one["item_id"], "label": one["label"], "parent": "Compellent01",
                     "data": {"days_to_90%": 12, "days_to_100%": 30, "capacity_used_percent": 80.0}}
                    for one in pools[:2]]})
    drafts = {"claims": [{"kind": "forecast", "result_refs": ["r_4"],
                          "subject": {"object_refs": ["o_3"], "selection_ref": None}}]}
    message, _ = turn("When will pool1, pool2 and pool3 fill up?", [
        *(tool_calls(("search_objects", {"query": one["label"]})) for one in pools),
        tool_calls(("capacity_forecast", {"subject": {"object_refs": ["o_1", "o_2", "o_3"]}})),
        tool_calls(("compose_answer", drafts)), tool_calls(("compose_answer", drafts))])
    assert not schemas.errors(message, "message")
    [claim] = message["claims"]
    assert claim["kind"] == "unavailable" and "for pool3" in claim["text"], claim["text"]
    assert "it holds nothing for pool3" in claim["text"] and "This is what I read." not in claim["text"]
    assert not any(block["type"] == "table" for block in message["blocks"])


def test_a_state_read_holding_nothing_for_the_vm_asked_says_so(bench):
    vms = [bench.obj(f"vm0{number}", f"vm-{number}") for number in (1, 2, 3)]
    rows = [{"item_id": one.item_id, "object_ref": one.ref, "name": one.name, "platform": "vmware", "kind": "vm",
             "state": "ok"} for one in vms[:2]]
    result = bench.result("health", rows, args={"subject": {"object_refs": [one.ref for one in vms]}},
                          subject=Subject(object_refs=[one.ref for one in vms]))
    message = bench.compose({"kind": "state", "result_refs": [result.ref],
                             "subject": {"object_refs": [vms[2].ref], "selection_ref": None}})
    [claim] = message["claims"]
    assert claim["kind"] == "unavailable" and "it holds nothing for vm03" in claim["text"], claim["text"]
    assert not any(block["type"] == "table" for block in message["blocks"])


def test_the_calls_of_the_pool_forecast_turn_end_in_the_read_shown(turn, world, fake_ng):
    world.registry.tool("pick_from_result")(sets.pick_from_result)
    world.registry.tool("read_result")(sets.read_result)
    pools = [(f"pl-{number}", f"pool{number:02d}", ("Compellent01", "Rubrik01")[number % 2],
              number + 2 if number % 7 else "365+", number + 40 if number % 7 else "365+") for number in range(49)]
    _pools(world, fake_ng, pools)
    ids = [one[0] for one in pools if one[4] != "365+"] + [one[0] for one in pools if one[4] == "365+"]
    fake_ng.add("POST", "exporter/configuration", body={"uuids": ids, "typed": True, "properties": []},
                response=[{"item_id": one} for one in ids])
    asked = [{"form": "priority", "about": ["r_1"]}]
    by_rows = {"claims": [{"kind": "forecast", "result_refs": ["r_1"], "row": {"position": 6}},
                          {"kind": "forecast", "result_refs": ["r_1"], "row": {"position": 17}}], "asked": asked}
    message, adapter = turn(SENTENCE, [
        tool_calls(("capacity_forecast", FORECAST)),
        tool_calls(("compose_answer", {"claims": [{"kind": "forecast", "result_refs": ["r_1"], "note": SENTENCE}],
                                       "asked": asked})),
        tool_calls(("pick_from_result", {"result_ref": "r_1", "rule": "min"})),
        tool_calls(("read_result", {"result_ref": "r_1", "paging": {"offset": 0, "page_size": 20}})),
        tool_calls(("compose_answer", by_rows))])
    assert not schemas.errors(message, "message")
    assert len(adapter.requests) == 5
    [table] = [block for block in message["blocks"] if block["type"] == "table"]
    assert table["config"]["total_rows"] == 49 and len(table["config"]["rows_inline"]) == 20
    said = _texts(message)
    assert "could not tell which" not in said and "This is what I read." in said
    assert any("prediction" in badge["text"] for block in message["blocks"] for badge in block["badges"])
