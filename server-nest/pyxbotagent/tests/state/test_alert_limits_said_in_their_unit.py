"""An alert row names its metric by XorMon's long label (its own object's) and gives its limit and value as plain
numbers on a prefix of the metric's unit, the prefixed unit in the row's Unit cell, as XorMon's own Active Items
says them ("1.16 GHz"): the numbers sort and export as numbers, the rows of one unit share a prefix, a row too small
for it keeps its own, and no amount is said as 0 or as its limit when it is not."""

from __future__ import annotations

import re
from typing import Any

import pytest

from pyxbotagent.compose.tables import page_of
from pyxbotagent.core.model import Grain
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, tool_ctx
from pyxbotagent.tools import identity, state

FIRST_PAGE = {"page": 1, "limit": state.ALERT_PAGE}
VM_METRICS = [{"metric": "cpu_usage", "label": "Usage", "long_label": "CPU usage in Hz", "unit": "hertz",
               "shortcut": "Hz"},
              {"metric": "cpu_util", "label": "CPU utilization", "unit": "percent", "shortcut": "%"},
              {"metric": "mem_active", "label": "Active", "long_label": "Active memory", "unit": "bytes",
               "shortcut": "B"},
              {"metric": "net_odd", "label": "Odd", "unit": "hertz", "shortcut": "Hz", "unit_state": "needs_evidence"}]
ESXI_METRICS = [{"metric": "cpu_usage_peak", "label": "Usage (Peak)", "long_label": "CPU usage in Hz (Peak)",
                 "unit": "hertz", "shortcut": "Hz"}]


def _definitions(fake_ng, ctx, clock, *, warm: bool = True, failing: str | None = None) -> None:
    """XorMon's metric definitions of the VM and ESXi kinds; `warm` reads them first as an earlier question would."""
    fake_ng.add("GET", "architecture/classes", response=[{"class": "virtualization", "label": "Virtualization",
                                                          "active": True}])
    fake_ng.add("GET", "architecture/class/virtualization/hw_types", response=[{"hw_type": "vmware",
                                                                                 "label": "VMware"}])
    base = "architecture/class/virtualization/hw_type/vmware"
    fake_ng.add("GET", f"{base}/subsystems", response=[{"subsystem": "vm", "label": "VM"},
                                                      {"subsystem": "esxi", "label": "ESXi"}])
    for kind, rows in (("vm", VM_METRICS), ("esxi", ESXI_METRICS)):
        if failing == "error":
            fake_ng.add("GET", f"{base}/subsystem/{kind}/metrics", error={"status": 500, "kind": "http"})
        elif not failing:
            fake_ng.add("GET", f"{base}/subsystem/{kind}/metrics", response=rows)
    tctx = tool_ctx(call=ctx, catalog=StaticCatalog(), clock=clock)
    for kind in ("vm", "esxi") if warm else ():
        identity.grain_measures(tctx, fake_ng, Grain(class_="virtualization", platform="vmware", kind=kind), "metric")


def _rule(rule_id: str, key: str, label: str, unit: str, limit: float, value: Any, kind: str = "vm") -> dict:
    return {"alerting_id": rule_id, "state": "active", "level": "warning",
            "metric": {"key": key, "label": label, "unit": unit}, "limit": limit,
            "triggered": "2026-09-24T07:50:00.000Z", "alerting_group": {"alerting_group_id": "g-1", "label": "CPU"},
            "items": [{"item_id": f"i-{rule_id}", "label": f"{kind}-{rule_id}", "hw_type": "vmware", "subsystem": kind,
                       "overlimit": value, "triggered": "2026-09-24T07:50:00.000Z"}]}


def _table(run, fake_ng, store, ctx, *rules: dict) -> tuple[list[dict[str, Any]], dict[str, dict[str, Any]]]:
    fake_ng.add("GET", "alerting/active", params=FIRST_PAGE, response={
        "as_of": "2026-09-24T07:59:30.000Z", "state": "active", "count": len(rules), "page": 1,
        "limit": state.ALERT_PAGE, "events": list(rules)})
    ref = run("alerts_active", {}, sentence="show active alerts").answer.refs_out.result_ref
    page = page_of(store.get_result(ctx, ref), store.read_result_data(ctx, ref), access_checked_at=SAMPLE_NOW_MS)
    keys = [one["key"] for one in page["columns"]]
    by_name = {row[keys.index("name")]["text"] if isinstance(row[keys.index("name")], dict)
               else row[keys.index("name")]: dict(zip(keys, row)) for row in page["rows"]}
    return page["columns"], by_name


def test_the_screenshot_rows_say_xormons_long_label_and_ghz_beside_a_percent_row(run, fake_ng, store, ctx, clock):
    _definitions(fake_ng, ctx, clock)
    columns, rows = _table(run, fake_ng, store, ctx,
                           _rule("1", "cpu_usage", "Usage", "hertz", 1_000_000_000, "1161466670.9"),
                           _rule("2", "cpu_usage_peak", "Usage (Peak)", "hertz", 2e9, 2.5e9, kind="esxi"),
                           _rule("3", "cpu_util", "CPU utilization", "percent", 90, "33.75"))

    vm, esxi, percent = rows["vm-1"], rows["esxi-2"], rows["vm-3"]
    assert vm["metric_name"] == "CPU usage in Hz" and esxi["metric_name"] == "CPU usage in Hz (Peak)"
    assert (vm["limit"], vm["overlimit"], vm["amount_unit"]) == (1, 1.1614666709, "GHz")
    assert (percent["limit"], percent["overlimit"], percent["amount_unit"]) == (90, 33.75, "%")
    # a metric XorMon gives no long label keeps its own
    assert percent["metric_name"] == "CPU utilization"
    assert all(one.get("unit_key") is None for one in columns if one["key"] in ("limit", "overlimit"))


def test_bytes_are_said_in_their_steps_and_no_column_keeps_a_key_the_window_would_step_again(run, fake_ng, store, ctx,
                                                                                              clock):
    _definitions(fake_ng, ctx, clock)
    columns, rows = _table(run, fake_ng, store, ctx,
                           _rule("4", "mem_active", "Active", "bytes", 2 * 1024 ** 3, 3 * 1024 ** 3))

    assert rows["vm-4"]["metric_name"] == "Active memory"
    assert (rows["vm-4"]["limit"], rows["vm-4"]["overlimit"], rows["vm-4"]["amount_unit"]) == (2, 3, "GiB")
    assert not [one for one in columns if one.get("unit_key") == "bytes"]


def test_a_unit_xormon_has_not_confirmed_leaves_the_numbers_bare(run, fake_ng, store, ctx, clock):
    _definitions(fake_ng, ctx, clock)
    _columns, rows = _table(run, fake_ng, store, ctx, _rule("5", "net_odd", "Odd", "hertz", 1e9, 1.5e9))

    assert (rows["vm-5"]["limit"], rows["vm-5"]["overlimit"], rows["vm-5"]["amount_unit"]) == (1e9, 1.5e9, None)


def test_on_a_cold_cache_the_definitions_are_read_once_per_kind_and_the_long_label_shows(run, fake_ng, store, ctx,
                                                                                       clock):
    _definitions(fake_ng, ctx, clock, warm=False)
    _columns, rows = _table(run, fake_ng, store, ctx,
                            _rule("6", "cpu_usage", "Usage", "hertz", 1_000_000_000, "1161466670.9"))

    assert rows["vm-6"]["metric_name"] == "CPU usage in Hz"
    assert [path for _method, path, _body in fake_ng.requests if path.endswith("/metrics")] == [
        "architecture/class/virtualization/hw_type/vmware/subsystem/vm/metrics"]


@pytest.mark.parametrize("failing", ["error", "unanswered"])
def test_a_definitions_read_that_fails_keeps_the_short_label_and_the_answer(run, fake_ng, store, ctx, clock, failing):
    _definitions(fake_ng, ctx, clock, warm=False, failing=failing)
    _columns, rows = _table(run, fake_ng, store, ctx,
                            _rule("7", "cpu_usage", "Usage", "hertz", 1_000_000_000, "1161466670.9"))

    assert rows["vm-7"]["metric_name"] == "Usage" and rows["vm-7"]["amount_unit"] == "GHz"


@pytest.mark.parametrize("values", [[1.2e9, 1.161e9, 9.5e8, 1e10], [5e8, 2.5e9, 1.05e9]])
def test_amounts_of_one_unit_share_a_prefix_and_stay_numbers(run, fake_ng, store, ctx, values):
    columns, rows = _table(run, fake_ng, store, ctx, *[
        _rule(str(10 + at), "cpu_usage", "Usage", "hertz", 1e9, value) for at, value in enumerate(values)])

    assert {row["amount_unit"] for row in rows.values()} == {"GHz"}
    assert sorted(row["overlimit"] for row in rows.values()) == [value / 1e9 for value in sorted(values)]
    assert all(isinstance(row["overlimit"], float) for row in rows.values())


def test_each_object_of_one_rule_is_named_by_its_own_kinds_long_label(run, fake_ng, store, ctx, clock):
    ESXI_METRICS.append({"metric": "cpu_usage", "label": "Usage", "long_label": "Host CPU usage", "unit": "hertz",
                         "shortcut": "Hz"})
    try:
        _definitions(fake_ng, ctx, clock)
        rule = _rule("20", "cpu_usage", "Usage", "hertz", 1e9, 1.2e9)
        rule["items"].append({"item_id": "i-x", "label": "esxi-x", "hw_type": "vmware", "subsystem": "esxi",
                              "overlimit": 1.5e9, "triggered": "2026-09-24T07:50:00.000Z"})
        _columns, rows = _table(run, fake_ng, store, ctx, rule)
    finally:
        ESXI_METRICS.pop()

    assert (rows["vm-20"]["metric_name"], rows["esxi-x"]["metric_name"]) == ("CPU usage in Hz", "Host CPU usage")


def test_a_row_too_small_for_its_units_prefix_keeps_its_own_and_a_value_is_kept_apart_from_its_limit(
        run, fake_ng, store, ctx, clock):
    _definitions(fake_ng, ctx, clock)
    columns, rows = _table(run, fake_ng, store, ctx,
                           _rule("21", "mem_active", "Active", "bytes", 2 * 1024 ** 4, 3 * 1024 ** 4),
                           _rule("22", "mem_active", "Active", "bytes", 1024 ** 2, 1.5 * 1024 ** 2),
                           _rule("23", "cpu_usage", "Usage", "hertz", 1e9, 1.004e9))

    assert (rows["vm-21"]["limit"], rows["vm-21"]["overlimit"], rows["vm-21"]["amount_unit"]) == (2, 3, "TiB")
    assert (rows["vm-22"]["limit"], rows["vm-22"]["overlimit"], rows["vm-22"]["amount_unit"]) == (1, 1.5, "MiB")
    # 1.004 GHz beside a limit of 1 GHz needs three decimals to be read as above it
    assert {one["key"]: one.get("precision") for one in columns if one["key"] in ("limit", "overlimit")} == {
        "limit": 3, "overlimit": 3}


@pytest.mark.parametrize("value, limit, unit, said", [
    (0.0035, 0.002, "second", "value 0.004 s, limit 0.002 s"),
    (1.004e9, 1e9, "hertz", "value 1.004 GHz, limit 1 GHz"),
    ("0.004", 0.001, "percent", "value 0.004 %, limit 0.001 %"),
    (1161466670.9, 1e9, "hertz", "value 1.16 GHz, limit 1 GHz"),
])
def test_a_fired_sentence_says_no_amount_as_0_and_keeps_the_value_apart_from_its_limit(value, limit, unit, said):
    assert said in state._fired_words("Rule", value, limit, None, unit)


def test_a_count_of_events_alone_reads_no_metric_definitions(run, estate, fake_ng):
    from tests.state.test_state import TODAY, TODAY_FROM, TODAY_TO, fired, history_event

    estate.architecture()
    shared = history_event("e-1", "major", "2026-09-24T07:00:00.000Z", fired("i-1", "app01", None),
                           fired("h-1", "hv01", None, platform="hyperv"))
    for platform in ("vmware", "hyperv"):
        fake_ng.add("GET", "alerting/events",
                    params={"from": TODAY_FROM, "to": TODAY_TO, "subsystem": "vm", "hw_type": platform, **FIRST_PAGE},
                    response={"from": TODAY_FROM, "to": TODAY_TO, "count": 1, "events": [shared]})
    answer = run("alert_events", {"period": TODAY, "count_only": True,
                                  "subject": {"scope": {"kind": "vm", "platforms": ["vmware", "hyperv"]}}}).answer

    assert answer.extras["count"] == 1
    assert not [path for _method, path, _body in fake_ng.requests if path.endswith("/metrics")]
