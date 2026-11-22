"""A set is narrowed by a column of the rows it was already read with, in code, never by the model copying rows."""

from __future__ import annotations

from pyxbotagent.compose.base import names_internal
from pyxbotagent.core.period import Window
from pyxbotagent.core.refs import Column
from pyxbotagent.testing import SAMPLE_NOW_MS

IDS = ["vm-1", "vm-2", "vm-3", "vm-4", "vm-5"]
WEEK_MS = 7 * 24 * 3600 * 1000
WINDOW = Window(kind="rolling", label="the last 7 days, ending now", **{"from": SAMPLE_NOW_MS - WEEK_MS},
                to=SAMPLE_NOW_MS, timezone="UTC")
READING = "the last 7 days, ending now, against the 7 days before the last 7 days"
CHANGES = {"vm-1": (40.0, 50.0), "vm-2": (30.0, 20.0), "vm-3": (10.0, 12.5), "vm-4": (5.0, 5.0), "vm-5": None}
COLUMNS = [Column(key="name", label="Name", kind="text"),
           Column(key="value", label="CPU usage, the last 7 days", unit="%", kind="number"),
           Column(key="compare_value", label="CPU usage, the 7 days before", unit="%", kind="number"),
           Column(key="change", label="CPU usage, change from the earlier period to the later", unit="%",
                  kind="number")]


def _row(item_id):
    pair = CHANGES[item_id]
    row = {"item_id": item_id, "object_ref": None, "name": f"app{item_id[3:]}", "platform": "proxmox", "kind": "vm"}
    if pair is None:  # no value in either week
        return {**row, "value": None, "compare_value": None, "change": None, "direction": None}
    later, earlier = pair
    change = later - earlier
    return {**row, "value": later, "compare_value": earlier, "change": change,
            "direction": "down" if change < 0 else "up" if change > 0 else "same"}


def _compared(make_set):
    return make_set(IDS, rows=[_row(one) for one in IDS], tool="read_metrics", window=WINDOW, columns=COLUMNS,
                    args={"subject": {"scope": {"kind": "vm", "platform": "proxmox"}}, "measure_ref": "m_1",
                          "period": {"kind": "rolling", "rolling": "lastWeek"}, "compare_period": {"kind": "previous"}},
                    summary={"reading": READING, "compare": "change is the later value minus the earlier one",
                             "row_kind": "measurement", "rows_are": "objects, each with its average CPU usage",
                             "column_values": {"direction": ["down", "up", "same"]}})


def _config(item_id, kind="vm"):
    return {"item_id": item_id, "label": f"app{item_id[3:]}", "hw_type": "proxmox", "subsystem": kind,
            "parent": "pve001", "configuration": {}}


def _identity(fake_ng, ids=IDS, kinds=None):
    kinds = kinds or ["vm"] * len(ids)
    fake_ng.add("POST", "exporter/configuration", body={"uuids": ids, "typed": True, "properties": []},
                response=[_config(one, kind) for one, kind in zip(ids, kinds)])


def test_went_down_is_narrowed_by_code_and_keeps_what_it_passed_on(call, make_set, fake_ng, store, ctx):
    sel, carried = _compared(make_set)
    _identity(fake_ng)
    outcome = call("narrow_selection", {"selection_ref": sel.ref, "conditions": [
        {"axis": "column", "key": "direction", "op": "eq", "value": "down"}]})
    assert outcome.ok, outcome.to_json()
    answer = outcome.answer
    made = store.get_selection(ctx, answer.refs_out.selection_ref)
    assert made.item_ids == ["vm-1", "vm-3"]
    assert answer.extras["undecided"] == 1 and answer.narrowed.outside == 2 and made.complete is False
    rows = {row["name"]: row for row in answer.rows}
    assert rows["app1"]["value"] == 40.0 and rows["app1"]["compare_value"] == 50.0 and rows["app1"]["change"] == -10.0
    assert rows["app3"]["direction"] == "down"
    result = store.get_result(ctx, answer.refs_out.result_ref)
    labels = {one.key: (one.label, one.unit) for one in result.columns}
    assert labels["change"] == ("CPU usage, change from the earlier period to the later", "%")
    assert result.window is not None and result.window.label == WINDOW.label
    assert answer.summary["columns_from"]["reading"] == READING
    assert answer.summary["derived"] == {"operation": "narrow", "from_result": carried.ref}
    assert answer.narrowed.by == "direction is down"


def test_a_change_below_zero_is_the_same_narrowing(call, make_set, fake_ng, store, ctx):
    sel, _ = _compared(make_set)
    _identity(fake_ng)
    answer = call("narrow_selection", {"selection_ref": sel.ref, "conditions": [
        {"axis": "column", "key": "change", "op": "lt", "value": 0}]}).answer
    assert store.get_selection(ctx, answer.refs_out.selection_ref).item_ids == ["vm-1", "vm-3"]
    assert answer.narrowed.by == "CPU usage, change from the earlier period to the later below 0"


def test_a_word_that_is_no_value_of_the_column_is_refused_with_the_values_it_can_hold(call, make_set, fake_ng):
    sel, _ = _compared(make_set)
    _identity(fake_ng)
    outcome = call("narrow_selection", {"selection_ref": sel.ref, "conditions": [
        {"axis": "column", "key": "direction", "op": "eq", "value": "decrease"}]})
    assert outcome.refusal_code == "unknown_scope_value"
    assert outcome.refusal.message == ("Direction is never 'decrease'; its values are down, up, same. The members "
                                       "have down (2), up (1), same (1).")
    assert outcome.refusal.detail["vocabulary"] == ["down", "up", "same"]
    assert not names_internal(outcome.refusal.message)


def test_a_column_the_rows_do_not_have_is_refused_with_the_columns_they_have(call, make_set, fake_ng, store, ctx):
    sel, carried = _compared(make_set)
    _identity(fake_ng)
    before = len(store.list_selections(ctx))
    outcome = call("narrow_selection", {"selection_ref": sel.ref, "conditions": [
        {"axis": "column", "key": "trend", "op": "eq", "value": "down"}]})
    assert outcome.refusal_code == "malformed_request"
    assert "change" in outcome.refusal.detail["columns"] and "direction" in outcome.refusal.detail["columns"]
    assert outcome.refusal.detail["result_ref"] == carried.ref
    assert len(store.list_selections(ctx)) == before


def test_a_kind_narrows_a_mixed_set_by_the_kind_ng_gives(call, make_set, fake_ng, store, ctx):
    ids = ["i-1", "i-2", "i-3"]
    sel, _ = make_set(ids)
    _identity(fake_ng, ids, ["lpar", "vm", "vm"])
    answer = call("narrow_selection", {"selection_ref": sel.ref, "conditions": [
        {"axis": "column", "key": "kind", "op": "eq", "value": "vm"}]}).answer
    assert store.get_selection(ctx, answer.refs_out.selection_ref).item_ids == ["i-2", "i-3"]


def _kinds(fake_ng):
    fake_ng.add("GET", "architecture/classes", response=[{"class": "virtualization", "label": "Virtualization",
                                                          "active": True}])
    fake_ng.add("GET", "architecture/class/virtualization/hw_types", response=[{"hw_type": "proxmox",
                                                                                "label": "Proxmox"}])
    fake_ng.add("GET", "architecture/class/virtualization/hw_type/proxmox/subsystems",
                response=[{"subsystem": "vm", "label": "VMs"}, {"subsystem": "lpar", "label": "LPARs"},
                          {"subsystem": "node", "label": "Nodes"}])


def test_a_kind_ng_does_not_give_is_refused_with_the_kinds_it_does(call, make_set, fake_ng):
    ids = ["i-1", "i-2", "i-3"]
    sel, _ = make_set(ids)
    _identity(fake_ng, ids, ["lpar", "vm", "vm"])
    _kinds(fake_ng)
    outcome = call("narrow_selection", {"selection_ref": sel.ref, "conditions": [
        {"axis": "column", "key": "kind", "op": "eq", "value": "virtual machine"}]})
    assert outcome.refusal_code == "unknown_scope_value"
    assert outcome.refusal.detail["values_recorded"] == [{"value": "vm", "members": 2},
                                                         {"value": "lpar", "members": 1}]
    assert set(outcome.refusal.detail["vocabulary"]) == {"vm", "lpar", "node"}


def test_a_kind_ng_gives_that_no_member_is_is_none_passed_with_the_kinds_they_are(call, make_set, fake_ng):
    ids = ["i-1", "i-2", "i-3"]
    sel, _ = make_set(ids)
    _identity(fake_ng, ids, ["lpar", "vm", "vm"])
    _kinds(fake_ng)
    answer = call("narrow_selection", {"selection_ref": sel.ref, "conditions": [
        {"axis": "column", "key": "kind", "op": "eq", "value": "node"}]}).answer
    assert answer.extras["kept"] == 0 and answer.narrowed.outside == answer.narrowed.asked == 3
    assert answer.summary["values_not_carried"] == "No member has kind 'node'; the values they have are vm (2), lpar (1)."


def test_a_name_no_member_wears_is_a_plain_verdict(call, make_set, fake_ng):
    ids = ["i-1", "i-2"]
    sel, _ = make_set(ids)
    _identity(fake_ng, ids)
    outcome = call("narrow_selection", {"selection_ref": sel.ref, "conditions": [
        {"axis": "column", "key": "name", "op": "eq", "value": "db07"}]})
    assert outcome.ok, outcome.to_json()
    assert outcome.answer.extras["kept"] == 0 and outcome.answer.narrowed.outside == 2


def test_a_value_read_anew_is_still_not_a_narrowing_axis(call, make_set):
    sel, _ = make_set(IDS)
    outcome = call("narrow_selection", {"selection_ref": sel.ref, "conditions": [
        {"axis": "metric", "key": "cpu", "op": "gt", "value": 80}]})
    assert outcome.refusal_code == "unsupported"
    assert "filter of read_metrics" in outcome.refusal.detail["next_step"]
