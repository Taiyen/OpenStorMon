"""A FortiGate stores its data traffic twice, in bits and in bytes. NG's own family table (the one its metrics
endpoint marks grain_default and family_default from) names one of them as the family's usual unit, so a word for that
traffic offers one usual measure instead of four equal ones; the grain's own usual measure (CPU) still leads under its
own word, and the unit choice never becomes the grain's usual measure."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest
from pyxbotagent.testing.ng_rows import search_parents

NG_FAMILIES = Path(__file__).resolve().parents[3] / "src" / "service" / "metrics" / "data" / "metric-families.json"
DEVICE_METRICS = "architecture/class/lan/hw_type/fortigate/subsystem/device/metrics"
#: What NG's dictionary says of the keys the assertions name (Lan.ts); the rest get a plain label.
DICTIONARY = {
    "bits_data_in": ("Data in", "b/s", "bits_per_second"),
    "bits_data_out": ("Data out", "b/s", "bits_per_second"),
    "data_in": ("Data in", "B/s", "bytes_per_second"),
    "data_out": ("Data out", "B/s", "bytes_per_second"),
    "cpu_usage": ("CPU Usage", "%", "percent"),
}
#: MetricFamilies.grainDefaults: only these sources make a family default the grain's own
GRAIN_DEFAULT_FROM = ("defaultSuperlativeMetric", "busiestMetric")
DATA = ("bits_data_in", "bits_data_out", "data_in", "data_out")


def _families(grain: str) -> dict[str, Any]:
    if not NG_FAMILIES.is_file():
        pytest.skip("NG's metric family table is not in this checkout")
    return json.loads(NG_FAMILIES.read_text(encoding="utf-8"))["grains"][grain]


def _rows(families: dict[str, Any]) -> list[dict[str, Any]]:
    """The metrics endpoint's rows, marked as MetricFamilies.grainDefaults / familyDefaults mark them."""
    stated = {entry["default"]: entry.get("default_from") for entry in families.values()
              if entry.get("default") in entry["keys"]}
    rows = []
    for family, entry in families.items():
        for key in entry["keys"]:
            label, shortcut, unit = DICTIONARY.get(key, (key.replace("_", " ").capitalize(), "", "count"))
            rows.append({"metric": key, "label": label, "shortcut": shortcut, "unit": unit, "family": family,
                         "grain_default": stated.get(key, "") in GRAIN_DEFAULT_FROM, "family_default": key in stated})
    return rows


def _offer(run, estate, rows: list[dict[str, Any]], query: str):
    found = {"item_id": "fgt-1", "label": "FgT1", "hw_type": "fortigate", "class": "lan", "subsystem": "device",
             **search_parents()}
    ng = estate.ng
    ng.add("GET", "architecture/classes", response=[{"class": "lan", "label": "LAN", "active": True}])
    ng.add("GET", "architecture/class/lan/hw_types", response=[{"hw_type": "fortigate", "label": "FortiGate"}])
    ng.add("GET", "architecture/class/lan/hw_type/fortigate/subsystems",
           response=[{"subsystem": "device", "label": "Device"}])
    ng.add("GET", DEVICE_METRICS, response=rows)
    estate.search("FgT1", found)
    ref = run("search_objects", {"query": "FgT1"}).answer.extras["candidates"][0]["ref"]
    return run("capabilities", {"object_ref": ref, "kind_of": "metrics", "query": query},
               sentence=f"Show {query} of FgT1").answer


def _usual(answer, store, ctx) -> str | None:
    ref = answer.summary.get("usual_measure")
    return store.get_measure_ref(ctx, ref).key if ref else None


def test_traffic_in_bits_and_bytes_offers_the_unit_ng_charts_as_the_usual_one(run, estate, store, ctx):
    answer = _offer(run, estate, _rows(_families("fortigate/device")), "data")
    kept = [store.get_measure_ref(ctx, one["ref"]) for one in answer.extras["measures"]]
    assert sorted(one.key for one in kept) == list(DATA)
    assert _usual(answer, store, ctx) == "bits_data_in"
    assert kept[0].key == "bits_data_in" and answer.extras["measures"][0]["usual"] is True


def test_the_unit_choice_is_not_the_grains_usual_measure():
    rows = _rows(_families("fortigate/device"))
    assert [row["metric"] for row in rows if row["grain_default"]] == ["cpu_usage"]
    assert sorted(row["metric"] for row in rows if row["family_default"]) == ["bits_data_in", "cpu_usage"]


def test_an_ng_without_the_family_mark_is_read_as_before(run, estate, store, ctx):
    older = [{key: value for key, value in row.items() if key != "family_default"}
             | {"grain_default": row["metric"] in ("bits_data_in", "cpu_usage")}
             for row in _rows(_families("fortigate/device"))]
    answer = _offer(run, estate, older, "data")
    assert _usual(answer, store, ctx) == "bits_data_in"


def test_the_grains_other_usual_measure_still_leads_under_its_own_word(run, estate, store, ctx):
    answer = _offer(run, estate, _rows(_families("fortigate/device")), "cpu")
    assert _usual(answer, store, ctx) == "cpu_usage"


def test_counterexample_a_table_without_the_default_offers_four_equal_measures(run, estate, store, ctx):
    families = dict(_families("fortigate/device"))
    families["throughput"] = {"keys": families["throughput"]["keys"], "default": None}
    answer = _offer(run, estate, _rows(families), "data")
    assert len(answer.extras["measures"]) == 4
    assert _usual(answer, store, ctx) is None and not any("usual" in one for one in answer.extras["measures"])
