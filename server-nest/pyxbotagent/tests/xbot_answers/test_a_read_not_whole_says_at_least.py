"""XBOT-010, XBOT-024 and contract 3: over a condition that could not decide every object (a platform not measured,
members not judged) what passed is said as 'at least', beside what was not checked; none passing is never said as
none, and a whole read keeps its exact count. Every name, id and number is made up."""

from __future__ import annotations

import pytest

from pyxbotagent.compose.base import cover_of
from pyxbotagent.core.model import Grain
from pyxbotagent.core.parts import JUDGED, Coverage, CoveragePlatform, EmptyMeaning, ItemsDropped, Narrowed
from pyxbotagent.core.period import window_of
from pyxbotagent.core.refs import (Column, GrainCount, MeasureOrigin, MeasureRef, Order, Recipe, Selection,
                                   SelectionOrigin, Subject)

ESTATE = {"object_refs": [], "selection_ref": None}
LATEST = {"kind": "latest"}
# two platforms of one kind: one is measured, the other is not
PAIRS = [("3par", "unity"), ("unity", "3par")]


def _metric(bench, platform: str) -> MeasureRef:
    made = MeasureRef(ref=bench.store.allocate_ref(bench.ctx, "m"), measure_kind="metric",
                      grain=Grain(platform=platform, kind="pool"), key="used_pct", unit="%", label="Capacity used",
                      source="ng-metadata", origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    bench.store.put_measure_ref(bench.ctx, made)
    return made


def _pools(bench, measured: str, skipped: str | None, passed: list[tuple[str, float]]):
    """A filtered read of the pools of two platforms, 'above 70 %' right now; `skipped` was not measured."""
    metric = _metric(bench, measured)
    window = window_of(LATEST, timezone=bench.ctx.timezone, now_ms=bench.clock())
    platforms = [CoveragePlatform(platform=measured, kind="pool", status="covered")]
    if skipped:
        platforms.append(CoveragePlatform(platform=skipped, kind="pool", status="skipped", reason_code="no_metric"))
    rows = [{"item_id": f"{measured}-{name}", "name": name, "platform": measured, "kind": "pool", "key": "used_pct",
             "unit": "%", "value": value, "text": f"{value:g} %"} for name, value in passed]
    empty = None if rows else EmptyMeaning(statement="No pool passed the filter.", does_not_mean=["no pools"])
    return bench.result("read_metrics", {"rows": rows, "set": None, "windows": [window.to_json()]},
                        args={"measure_ref": metric.ref, "period": LATEST, "filter": {"op": "gt", "value": 70},
                              "subject": {"scope": {"kind": "pool"}}},
                        window=window, complete=skipped is None, coverage=Coverage(platforms=platforms),
                        subject=Subject(scope={"kind": "pool"}, measure_refs=[metric.ref]), rows=len(rows),
                        empty=empty, narrowed=Narrowed(by="above 70 %", asked=3, outside=3 - len(rows)))


def _one(message):
    [claim] = message["claims"]
    return claim


@pytest.mark.parametrize("measured, skipped", PAIRS)
def test_what_passed_over_a_platform_not_measured_is_at_least(bench, measured, skipped):
    read = _pools(bench, measured, skipped, [("p1", 80.0)])
    assert cover_of(read) == "partial"
    message, _ = bench.compose({"kind": "count", "result_refs": [read.ref], "subject": ESTATE},
                               asked=[{"form": "yes_no", "about": []}])
    claim = _one(message)
    assert claim["verification"]["passed"] and claim["count"] == 1 and claim["complete"] is False
    assert claim["text"].startswith("At least 1 object with average Capacity used above 70 %")
    assert claim["text"].endswith("; not every object could be checked.")
    table = next(block for block in message["blocks"] if block["type"] == "table")
    assert table["title"].startswith("At least 1 ")
    badges = [badge["text"] for block in message["blocks"] for badge in block["badges"]]
    assert f"Objects on {skipped} were not measured: they do not record this measure." in badges


@pytest.mark.parametrize("draft", ["count", "none_passed", "absence"])
@pytest.mark.parametrize("measured, skipped", PAIRS)
def test_nothing_passed_over_a_platform_not_measured_is_never_none(bench, draft, measured, skipped):
    read = _pools(bench, measured, skipped, [])
    claim = _one(bench.compose({"kind": draft, "result_refs": [read.ref], "subject": ESTATE})[0])
    assert claim["kind"] == "count" and claim["verification"]["passed"]
    assert claim["count"] == 0 and claim["complete"] is False
    assert claim["text"].startswith("None found among the objects checked; not every object could be checked, so ")
    assert claim["text"].endswith("cannot be ruled out.")


@pytest.mark.parametrize("measured", ["3par", "unity"])
def test_counterexample_a_whole_read_keeps_its_exact_count(bench, measured):
    read = _pools(bench, measured, None, [("p1", 80.0), ("p2", 90.0)])
    assert cover_of(read) == "complete"
    claim = _one(bench.compose({"kind": "count", "result_refs": [read.ref], "subject": ESTATE})[0])
    assert claim["count"] == 2 and claim["complete"] is True and not claim["text"].startswith("At least")


def test_a_read_that_measured_no_platform_says_only_why(bench):
    metric = _metric(bench, "3par")
    read = bench.result("read_metrics", {"rows": [], "set": None, "windows": []},
                        args={"measure_ref": metric.ref, "period": LATEST, "filter": {"op": "gt", "value": 70}},
                        complete=False, empty=EmptyMeaning(statement="No pool passed.", does_not_mean=[]),
                        coverage=Coverage(platforms=[CoveragePlatform(platform="3par", status="skipped",
                                                                      reason_code="no_metric")]))
    assert cover_of(read) == "unknown"
    claim = _one(bench.compose({"kind": "none_passed", "result_refs": [read.ref], "subject": ESTATE})[0])
    assert claim["text"].startswith("Whether there are objects with ") and "cannot be said" in claim["text"]


def _listing(bench, passed: list[str], *, not_passed: int, undecided: int, platform: str):
    """list_objects under a condition, with the counts the condition judged (contract 3)."""
    rows = [{"item_id": f"{platform}-{name}", "name": name, "platform": platform, "kind": "vm"} for name in passed]
    judged = {"passed": len(passed), "not_passed": not_passed, "undecided": undecided,
              "set_size": len(passed) + not_passed + undecided}
    empty = None if rows else EmptyMeaning(statement="No VM matched.", does_not_mean=["no VMs"])
    return bench.result("list_objects", {"rows": rows}, rows=len(rows),
                        args={"scope": {"platform": platform, "kind": "vm"},
                              "conditions": [{"axis": "property", "key": "os", "op": "eq", "value": "linux"}]},
                        subject=Subject(scope={"platform": platform, "kind": "vm"}), empty=empty,
                        narrowed=Narrowed(by="OS is linux", asked=judged["set_size"], outside=not_passed),
                        columns=[Column(key="name", label="Name", kind="text")],
                        summary={JUDGED: judged, "count": len(passed)})


@pytest.mark.parametrize("draft", ["count", "none_passed", "absence"])
@pytest.mark.parametrize("platform", ["vmware", "hyperv"])
def test_members_not_judged_keep_a_zero_from_being_said(bench, draft, platform):
    read = _listing(bench, [], not_passed=3, undecided=5, platform=platform)
    claim = _one(bench.compose({"kind": draft, "result_refs": [read.ref], "subject": ESTATE})[0])
    assert claim["kind"] == "count" and claim["count"] == 0 and claim["complete"] is False
    assert claim["text"] == ('None found among the 3 checked; 5 more could not be checked, so objects matching "OS '
                             'is linux" cannot be ruled out.')


@pytest.mark.parametrize("platform", ["vmware", "hyperv"])
def test_members_that_passed_beside_ones_not_judged_are_at_least(bench, platform):
    read = _listing(bench, ["vm-a", "vm-b"], not_passed=3, undecided=5, platform=platform)
    message, _ = bench.compose({"kind": "count", "result_refs": [read.ref], "subject": ESTATE})
    claim = _one(message)
    assert claim["count"] == 2 and claim["complete"] is False
    assert claim["text"].startswith('At least 2 objects matching "OS is linux"')
    assert claim["text"].endswith("; 5 more could not be checked.")
    table = next(block for block in message["blocks"] if block["type"] == "table")
    assert claim["text"].count("matching") == table["title"].count("matching") == 1
    assert 'matching "OS is linux"' in table["title"]


def test_cover_of_reads_the_judged_counts_and_the_sets(bench):
    whole = _listing(bench, ["vm-a"], not_passed=2, undecided=0, platform="vmware")
    assert cover_of(whole) == "complete"
    left = _listing(bench, [], not_passed=0, undecided=4, platform="vmware")
    assert cover_of(left) == "unknown"
    hidden = bench.result("list_objects", {"rows": []}, complete=False,
                          coverage=Coverage(platforms=[CoveragePlatform(platform="vmware", status="covered")],
                                            items_dropped=ItemsDropped(acl=2)))
    assert cover_of(hidden) == "partial"


def _capped(bench, platform: str, *, counted: int, kept: int, judged: dict[str, int] | None = None):
    """list_objects under a condition NG counted whole, cut at the row cap: NG's own total is its count."""
    args = {"scope": {"platform": platform, "kind": "vm"},
            "conditions": [{"axis": "property", "key": "os", "op": "eq", "value": "linux"}]}
    rows = [{"item_id": f"{platform}-{index}", "name": f"vm-{index}", "platform": platform, "kind": "vm"}
            for index in range(kept)]
    summary = {"count": counted, "rows_read": kept, "by_platform": {platform: kept}, "by_kind": {"vm": kept},
               **({JUDGED: judged} if judged else {})}
    read = bench.result("list_objects", {"rows": rows}, rows=kept, args=args, complete=False,
                        subject=Subject(scope=args["scope"]), columns=[Column(key="name", label="Name", kind="text")],
                        summary=summary)
    made = Selection(ref=bench.store.allocate_ref(bench.ctx, "s"), recipe=Recipe(tool="list_objects", args=args),
                     item_ids=[row["item_id"] for row in rows], grains=[GrainCount(platform=platform, kind="vm",
                                                                                     count=kept)],
                     order=Order(label="in the order NG listed them"), complete=False, total_count=counted,
                     origin=SelectionOrigin(turn_seq=1, operation="tool"), result_ref=read.ref,
                     created_at=bench.clock())
    bench.store.put_selection(bench.ctx, made)
    return read, made


@pytest.mark.parametrize("platform", ["vmware", "hyperv"])
def test_counterexample_a_listing_cut_at_its_row_cap_keeps_ngs_own_total(bench, platform):
    read, own = _capped(bench, platform, counted=7, kept=5)
    assert cover_of(read, own) == "complete"
    message, _ = bench.compose({"kind": "count", "result_refs": [read.ref], "subject": ESTATE})
    claim = _one(message)
    assert claim["verification"]["passed"] and claim["count"] == 7
    assert claim["text"].startswith("7 objects") and "At least" not in claim["text"]
    assert "could not be checked" not in claim["text"]
    table = next(block for block in message["blocks"] if block["type"] == "table")
    assert table["title"] == '7 objects, 5 listed matching "os is linux"'
    assert 'matching "os is linux"' in claim["text"]
    assert table["config"]["total_rows"] == 5


@pytest.mark.parametrize("platform", ["vmware", "hyperv"])
def test_a_listing_cut_at_its_row_cap_with_objects_left_undecided_stays_partial(bench, platform):
    read, own = _capped(bench, platform, counted=7, kept=5,
                        judged={"passed": 7, "not_passed": 2, "undecided": 3, "set_size": 12})
    assert cover_of(read, own) == "partial"
