"""read_result/read_selection must tell what all stored rows say together, not just the page shown."""

from __future__ import annotations

from pyxbotagent.core.refs import Column
from pyxbotagent.tools import state
from pyxbotagent.tools.sets import values_over_rows

EVENT_COLUMNS = [
    Column(key="name", label="Name", kind="text"),
    Column(key="level", label="Level", kind="status"),
    Column(key="limit", label="Limit", kind="number"),
    Column(key="triggered_at", label="Triggered", kind="time"),
    Column(key="group", label="Alert group", kind="text"),
]


def _events(object_ref: str, count: int) -> list[dict]:
    return [{"item_id": "id-dev", "object_ref": object_ref, "name": "array-01", "event_id": f"ev-{n}",
             "level": "critical" if n % 6 == 0 else "warning", "metric": "io_rate", "limit": 1,
             "overlimit": 1.5 + n, "triggered_at": 1_000 + n, "group": "Group A", "group_id": "gid-a"}
            for n in range(count)]


def test_what_the_rows_pointed_at_say_is_told_over_all_of_them_not_one_page(call, allow, make_set, make_object):
    device = make_object("id-dev", "array-01", platform="nimble", kind="device")
    _sel, events = make_set(["id-dev"], rows=_events(device.ref, 30), tool="alert_events", columns=EVENT_COLUMNS)
    allow(["id-dev"])
    answer = call("read_result", {"result_ref": events.ref, "paging": {"page_size": 5}}).answer
    assert len(answer.rows) == 5 and answer.page.rows_in_selection == 30
    together = answer.summary["values_over_all_rows"]
    assert together["rows"] == 30 and together["complete"] is True
    assert together["same_in_every_row"] == {"object_ref": device.ref, "name": "array-01", "metric": "io_rate",
                                             "limit": 1, "group": "Group A"}
    assert together["few_values"] == {"level": [{"value": "warning", "rows": 25}, {"value": "critical", "rows": 5}]}
    told = set(together["same_in_every_row"]) | set(together["few_values"])
    assert not told & {"item_id", "event_id", "group_id", "triggered_at", "overlimit"}


def test_the_group_behind_alert_events_read_by_the_state_tool_is_told_from_their_rows(call, allow, make_object,
                                                                                      fake_ng):
    device = make_object("id-dev", "array-01", platform="nimble", kind="device")
    events = [{"alerting_history_id": f"ev-{n}", "triggered": f"2026-09-24T0{n % 8}:{n:02d}:00.000Z",
               "level": "critical" if n % 5 == 0 else "warning",
               "metric": {"key": "io_rate", "label": "IO rate", "unit": "IOPS"}, "limit": 1, "targets": [],
               "alerting_group": {"alerting_group_id": "gid-a", "label": "Group A", "alert_type": "performance"},
               "items": [{"item_id": "id-dev", "label": "array-01", "hw_type": "nimble", "subsystem": "device",
                          "overlimit": str(2 + n), "triggered": None}], "items_count": 1, "items_dropped": 0}
              for n in range(25)]
    fake_ng.add("GET", "alerting/events", params={"from": "2026-09-23T22:00:00.000Z", "to": "2026-09-24T08:00:00.000Z",
                                                  "item_ref": "id-dev", "page": 1, "limit": state.ALERT_PAGE},
                response={"count": 25, "events": events})
    read = call("alert_events", {"subject": {"object_ref": device.ref}, "period": {"kind": "calendar",
                                                                                   "calendar": "today"}})
    assert read.ok, read.to_json()
    allow(["id-dev"])
    answer = call("read_result", {"result_ref": read.answer.refs_out.result_ref, "paging": {"page_size": 5}}).answer
    together = answer.summary["values_over_all_rows"]
    assert together["rows"] == 25 and len(answer.rows) == 5
    assert "Group A" in together["same_in_every_row"].values()
    assert [one["rows"] for one in together["few_values"]["level"]] == [20, 5]


def test_a_part_of_the_set_says_so_and_rows_without_a_value_are_counted_apart(call, allow, make_set):
    rows = [{"item_id": f"id-{n}", "label": f"vm-{n}", "parent": "esx01" if n < 4 else None,
             "config": {"cpu": n}, "hw_type": "vmware"} for n in range(6)]
    sel, _result = make_set([row["item_id"] for row in rows], rows=rows, complete=False, note="only part was read")
    allow([row["item_id"] for row in rows])
    together = call("read_selection", {"selection_ref": sel.ref}).answer.summary["values_over_all_rows"]
    assert together["complete"] is False and "part of the set" in together["note"]
    assert together["same_in_every_row"] == {"hw_type": "vmware"}
    assert together["few_values"] == {"parent": [{"value": "esx01", "rows": 4}, {"value": None, "rows": 2}]}
    assert "config" not in together["few_values"]  # a nested value is not a value to count


def test_one_row_is_its_own_page_and_true_is_not_the_number_one():
    assert values_over_rows([{"name": "only"}]) is None
    together = values_over_rows([{"on": True, "cores": 1}, {"on": 1, "cores": 1}])
    assert together["same_in_every_row"] == {"cores": 1}
    assert together["few_values"] == {"on": [{"value": True, "rows": 1}, {"value": 1, "rows": 1}]}
