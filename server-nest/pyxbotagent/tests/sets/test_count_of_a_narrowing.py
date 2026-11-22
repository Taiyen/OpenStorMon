"""A narrowing that could not compare every member is still counted over the ones it did compare, not refused."""

from __future__ import annotations

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.core.refs import Column
from pyxbotagent.testing import StaticCatalog

IDS = ["vm-1", "vm-2", "vm-3", "vm-4", "vm-5"]
CHANGES = {"vm-1": -10.0, "vm-2": 10.0, "vm-3": -2.5, "vm-4": 0.0, "vm-5": None}


def _row(item_id):
    change = CHANGES[item_id]
    direction = None if change is None else "down" if change < 0 else "up" if change > 0 else "same"
    return {"item_id": item_id, "name": f"app{item_id[3:]}", "platform": "proxmox", "kind": "vm",
            "value": None if change is None else 20.0 + change, "compare_value": None if change is None else 20.0,
            "change": change, "direction": direction}


def _narrowed(call, make_set, fake_ng, *, value="down", whole=True):
    sel, _ = make_set(IDS, rows=[_row(one) for one in IDS], tool="read_metrics", complete=whole,
                      note=None if whole else "NG answered 5 of 15",
                      columns=[Column(key="change", label="CPU usage, change", unit="%", kind="number")],
                      summary={"row_kind": "measurement", "rows_are": "objects with their CPU usage"})
    fake_ng.add("POST", "exporter/configuration", body={"uuids": IDS, "typed": True, "properties": []},
                response=[{"item_id": one, "label": f"app{one[3:]}", "hw_type": "proxmox", "subsystem": "vm",
                           "parent": "pve001", "configuration": {}} for one in IDS])
    outcome = call("narrow_selection", {"selection_ref": sel.ref, "conditions": [
        {"axis": "column", "key": "direction", "op": "eq", "value": value}]})
    assert outcome.ok, outcome.to_json()
    return outcome.answer


def _compose(store, ctx, clock, answer):
    env = ComposeEnv(ctx=ctx, store=store, ng=None, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={answer.refs_out.result_ref})
    composed = compose_answer([{"kind": "count", "result_refs": [answer.refs_out.result_ref],
                                "subject": {"selection_ref": answer.refs_out.selection_ref}}], env)
    message = build_message(composed, thread_id=ctx.thread_id, turn_seq=1, created_at=clock(), trace=[], usage=None,
                            turn_ms=0)
    assert not schemas.errors(message, "message")
    return message


def test_the_ones_that_passed_are_counted_of_those_compared(call, make_set, fake_ng, store, ctx, clock):
    answer = _narrowed(call, make_set, fake_ng)
    message = _compose(store, ctx, clock, answer)
    [claim] = message["claims"]
    assert claim["kind"] == "count" and claim["verification"]["passed"], claim
    assert claim["count"] == 2 and claim["complete"] is False
    assert claim["text"].startswith('2 objects that passed matching "direction is down" (of the 4 that could be '
                                    "compared; 1 could not be compared)")
    table = message["blocks"][0]
    assert table["type"] == "table" and table["config"]["total_rows"] == 2


def test_none_passed_of_those_compared_is_said_with_the_rest(call, make_set, fake_ng, store, ctx, clock):
    sel, _ = make_set(IDS, rows=[_row(one) for one in IDS], tool="read_metrics",
                      columns=[Column(key="change", label="CPU usage, change", unit="%", kind="number")],
                      summary={"row_kind": "measurement", "rows_are": "objects with their CPU usage"})
    fake_ng.add("POST", "exporter/configuration", body={"uuids": IDS, "typed": True, "properties": []},
                response=[{"item_id": one, "label": f"app{one[3:]}", "hw_type": "proxmox", "subsystem": "vm",
                           "parent": "pve001", "configuration": {}} for one in IDS])
    empty = call("narrow_selection", {"selection_ref": sel.ref, "conditions": [
        {"axis": "column", "key": "change", "op": "lt", "value": -50}]}).answer
    assert empty.extras["kept"] == 0 and empty.extras["undecided"] == 1 and empty.narrowed.outside == 4
    message = _compose(store, ctx, clock, empty)
    [claim] = message["claims"]
    assert claim["verification"]["passed"], claim
    assert claim["count"] == 0
    assert claim["text"] == ('Of the 4 objects of the list that could be compared, none matched "CPU usage, change '
                             'below -50"; 1 object had no value that could be compared, so they are neither kept nor '
                             'counted as failing.')
    assert [block["type"] for block in message["blocks"]] == ["text"]  # nothing of the set is shown


def test_a_whole_narrowing_is_counted_as_before(call, make_set, fake_ng, store, ctx, clock):
    sel, _ = make_set(IDS[:4], rows=[_row(one) for one in IDS[:4]], tool="read_metrics",
                      summary={"row_kind": "measurement", "rows_are": "objects with their CPU usage"})
    fake_ng.add("POST", "exporter/configuration", body={"uuids": IDS[:4], "typed": True, "properties": []},
                response=[{"item_id": one, "label": f"app{one[3:]}", "hw_type": "proxmox", "subsystem": "vm",
                           "parent": "pve001", "configuration": {}} for one in IDS[:4]])
    answer = call("narrow_selection", {"selection_ref": sel.ref, "conditions": [
        {"axis": "column", "key": "direction", "op": "eq", "value": "down"}]}).answer
    [claim] = _compose(store, ctx, clock, answer)["claims"]
    assert claim["verification"]["passed"] and claim["count"] == 2 and claim["complete"] is True
    assert "could be compared" not in claim["text"]


def test_a_narrowing_of_a_set_that_was_not_whole_is_not_counted(call, make_set, fake_ng, store, ctx, clock):
    answer = _narrowed(call, make_set, fake_ng, whole=False)
    [claim] = _compose(store, ctx, clock, answer)["claims"]
    assert not (claim["kind"] == "count" and claim["verification"]["passed"])
