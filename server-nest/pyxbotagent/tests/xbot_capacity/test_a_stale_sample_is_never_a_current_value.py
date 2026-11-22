"""A newest sample long before the period's end (an array unreachable for two days) is shown marked stale, the
table says it is incomplete, and it never passes as a current value."""

from __future__ import annotations

from datetime import datetime, timezone

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.core.period import parse_period, window_of
from pyxbotagent.testing import SAMPLE_NOW_MS
from pyxbotagent.tools.measure import AGGREGATE_PATH
from pyxbotagent.testing.ng_rows import root_parent
from tests.xbot_v5_3par.conftest import cells, tables, visible, whole_turn, with_roles

from .conftest import ITEMS, LISTED, POOLS as ALL_POOLS

ROLES = ["total", "used", "free"]
POOLS = [one for one in ALL_POOLS if one[2] != "3par"]
WEEK = {"kind": "rolling", "rolling": "lastWeek"}
WINDOW = window_of(parse_period(WEEK), timezone="UTC", now_ms=SAMPLE_NOW_MS)
DAY_MS = 86_400_000
#: The pools of the array that answers no more: their newest samples are two days old.
UNREACHABLE = ("p-unity-1", "p-unity-2")
ASKED = "Show the last total, used and free capacity of all storage pools in the past week"
STORAGE_POOLS = {"scope": {"class": "storage", "kind": "pool"}, "columns": ROLES, "period": WEEK, "values": "last"}


def iso(at: int) -> str:
    return datetime.fromtimestamp(at / 1000, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def week_values(estate, platform: str, key: str, pools: list[tuple], amounts: list[float], at: dict[str, int]):
    """NG's newest sample in the week of one metric for one platform's pools, and when each was taken."""
    rows = [{"item_id": one[0], "label": one[1], "hw_type": platform, "subsystem": "pool", "unit": "bytes",
             "unit_shortcut": "B", "value": amount, "contributed_key": key} for one, amount in zip(pools, amounts)]
    window = {"start": WINDOW.from_, "end": WINDOW.to}
    estate.ng.add("POST", AGGREGATE_PATH, body={"values": "last", "metric": [key], "scope": {
        "kind": "pool", "platforms": [platform], "item_ids": [one[0] for one in pools]}, **window},
        response={"items": rows, "metadata": {"windows": [{"start": WINDOW.from_ // 1000, "end": WINDOW.to // 1000}]}})
    estate.ng.add("POST", AGGREGATE_PATH, body={"uuids": [one[0] for one in pools], "metric": [key],
                                                "values": "last", **window},
                  response={"items": [{**row, "metric": f"{key} [B]", "timeseries": {iso(at[row["item_id"]]): row["value"]}}
                                      for row in rows]})


def estate_with_an_unreachable_array(estate, *, stale_by: int = 2 * DAY_MS):
    """E-Series pools sampled five minutes ago; the Unity array's pools last sampled `stale_by` ago."""
    estate.architecture(metrics={"3par": [], "eseries": with_roles("eseries"), "unity": with_roles("unity")})
    rows = [{"item_id": item_id, "label": name, "hw_type": platform, "class": "storage", "subsystem": "pool",
             **root_parent(device)} for item_id, name, platform, device, _t, _u in POOLS]
    estate.ng.add("POST", ITEMS, body={"subject": LISTED, "page": 1, "limit": 1000},
                  response={"count": len(rows), "page": 1, "limit": 1000, "items": rows})
    at = {one[0]: SAMPLE_NOW_MS - (stale_by if one[0] in UNREACHABLE else 300_000) for one in POOLS}
    for platform in ("eseries", "unity"):
        pools = [one for one in POOLS if one[2] == platform]
        for role in ROLES:
            week_values(estate, platform, f"capacity_{role}", pools,
                        [(one[4] if role == "total" else one[5] if role == "used" else one[4] - one[5])
                         for one in pools], at)
    return estate


def test_the_rows_of_the_unreachable_array_are_marked_stale_and_the_table_is_incomplete(estate, run):
    estate_with_an_unreachable_array(estate)
    answer = run("read_capacity_table", STORAGE_POOLS)
    names = {one[0]: one[1] for one in POOLS}
    rows = {row["name"]: row for row in answer.rows}
    for item_id in UNREACHABLE:
        row = rows[names[item_id]]
        assert row["sample_state"] == "stale"
        assert all(row[f"{role}_status"] == "stale" and row[role] is not None for role in ROLES)
    assert all("sample_state" not in row for name, row in rows.items() if name not in {names[one] for one in UNREACHABLE})
    assert answer.summary["task_complete"] is False
    note = answer.summary["set_note"]
    assert note.startswith("Incomplete capacity data")
    assert "Stale: pool_nlsas_01's newest sample is from " in note and "; pool_ssd_01's newest sample is from " in note
    assert ", 2 days before the end of the period, so those values are not current and marked stale." in note
    assert "no sample" not in note


def test_a_whole_turn_shows_the_stale_rows_marked_and_says_why(estate, runtime):
    estate_with_an_unreachable_array(estate)
    message, _ = whole_turn(runtime, ASKED, [
        tool_calls(("read_capacity_table", STORAGE_POOLS)),
        tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": ["r_2"]}], "language": "en"}))])
    [table] = tables(message)
    marks = dict(zip(cells(table, "name"), cells(table, "sample_state")))
    assert {name for name, mark in marks.items() if mark == "stale"} == {"pool_nlsas_01", "pool_ssd_01"}
    said = " ".join(visible(message))
    assert "Stale: pool_nlsas_01's newest sample is from" in said and "not current" in said
    assert "Incomplete capacity data" in said


def test_counterexample_samples_inside_the_bound_stay_current(estate, run):
    # just under two hours behind the others: a collector fetching hourly is never marked
    estate_with_an_unreachable_array(estate, stale_by=2 * 3_600_000 - 60_000)
    answer = run("read_capacity_table", STORAGE_POOLS)
    assert all("sample_state" not in row for row in answer.rows)
    assert "Stale" not in answer.summary["set_note"]
    assert answer.summary["task_complete"] is True
    assert all(row[f"{role}_status"] == "measured" for row in answer.rows for role in ROLES)

