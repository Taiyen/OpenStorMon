from __future__ import annotations

from typing import Any

from pyxbotagent.compose.sentences import distribution_sentence, plural_of, share_text
from pyxbotagent.core.refs import Subject

DASH = "–"


def spread(world, bins: list[tuple[float, float, int]], *, missing: int = 0, unit: str = "GiB",
           kind: str = "vm") -> dict[str, Any]:
    memory = world.metric("mem_used", label="Memory used", unit="bytes", shortcut="B")
    world.obj("app01", "vm-1", kind=kind)
    window = world.window()
    measured = sum(count for _lower, _upper, count in bins)
    histogram = {"platform": "vmware", "kind": kind, "key": "mem_used", "unit_shortcut": unit,
                 "item_count": measured + missing, "measured_count": measured, "missing_count": missing,
                 "bins": [{"lower": lower, "upper": upper, "count": count} for lower, upper, count in bins]}
    result = world.result("distribution", {"histograms": [histogram]}, shape="distribution", window=window,
                          values_mode="avg", subject=Subject(scope={"platform": "vmware", "kind": kind},
                                                             measure_refs=[memory.ref]))
    message = world.compose({"kind": "distribution", "subject": {"object_refs": [], "selection_ref": None},
                             "result_refs": [result.ref]})
    return message


def test_a_spread_says_the_share_of_each_range_that_holds_objects(world):
    message = spread(world, [(0, 8, 140), (8, 15, 6), (15, 20, 0)])
    claim = message["claims"][0]
    assert claim["text"].startswith("Memory used of 146 VMs today so far (")
    assert claim["text"].endswith(f": 140 VMs (96 %) are at 0{DASH}8 GiB and 6 VMs (4 %) at 8{DASH}15 GiB.")
    assert [one["count"] for one in claim["bins"]] == [140, 6, 0]
    assert [one["count"] for one in message["blocks"][0]["config"]["histograms"][0]["bins"]] == [140, 6, 0]
    assert message["blocks"][0]["fallback_text"] == claim["text"]


def test_objects_without_a_value_are_said_after_the_ranges(world):
    message = spread(world, [(0, 50, 1), (50, 100, 0)], missing=9, unit="%")
    assert message["claims"][0]["text"].endswith(
        f": of the 1 with a value, 1 VM (100 %) is at 0{DASH}50 %; 9 VMs have no value.")


def test_a_kind_ng_gives_no_label_for_is_counted_by_its_key_said_as_words(world, kit):
    memory = world.metric("mem_used", label="Memory used", unit="bytes", shortcut="B")
    window = world.window()
    histogram = {"platform": "vmware", "kind": "ds_folder", "key": "mem_used", "unit": "bytes", "item_count": 3,
                 "measured_count": 3, "missing_count": 0, "bins": [{"lower": 0, "upper": 10, "count": 3}]}
    result = world.result("distribution", {"histograms": [histogram]}, shape="distribution", window=window,
                          subject=Subject(measure_refs=[memory.ref]))
    message = world.compose({"kind": "distribution", "subject": {"object_refs": [], "selection_ref": None},
                             "result_refs": [result.ref]}, names=kit.NO_NAMES)
    assert message["claims"][0]["text"].endswith(f": 3 ds folders (100 %) are at 0{DASH}10 B.")


def test_shares_never_round_to_nothing_or_to_all():
    assert share_text(1, 1000) == "<1 %" and share_text(999, 1000) == ">99 %"
    assert share_text(0, 10) == "0 %" and share_text(10, 10) == "100 %" and share_text(1, 8) == "13 %"


def test_the_sentence_lists_every_range_that_holds_objects():
    said = distribution_sentence(measure="CPU usage", items=10, singular="VM", plural="VMs", window=None,
                                 bins=[(0, 10, 4), (10, 20, 0), (20, 30, 3), (30, 40, 3)], unit="%", missing=0)
    assert said == (f"CPU usage of 10 VMs: 4 VMs (40 %) are at 0{DASH}10 %, 3 VMs (30 %) at 20{DASH}30 % and "
                    f"3 VMs (30 %) at 30{DASH}40 %.")
    assert [plural_of(one) for one in ("VM", "Switch", "Library", "Chassis", "Resource Pool", "LPAR")] == \
        ["VMs", "Switches", "Libraries", "Chassis", "Resource Pools", "LPARs"]


def test_bin_edges_reach_the_chart_without_float_noise(world):
    # NG's edges are min + i * width: 0..142 in ten bins gives 42.599999999999994 for the third edge
    width = 142 / 10
    edges = [0 + index * width for index in range(11)]
    assert edges[3] != 42.6
    message = spread(world, [(edges[index], edges[index + 1], index + 1) for index in range(10)], unit="%")
    bins = message["blocks"][0]["config"]["histograms"][0]["bins"]
    assert [one["lower"] for one in bins][1:4] == [14.2, 28.4, 42.6]
    assert bins[-1]["upper"] == 142 and bins[0]["lower"] == 0
    # whole numbers NG gives stay whole
    whole = spread(world, [(0, 8, 140), (8, 15, 6)])["blocks"][0]["config"]["histograms"][0]["bins"]
    assert [(one["lower"], one["upper"]) for one in whole] == [(0, 8), (8, 15)]
    assert all(isinstance(one["lower"], int) for one in whole)
    assert message["claims"][0]["bins"] == bins
