"""Asked words that no single measure has all of, but that the measures sharing one asked word cover together, are
offered as those measures and the offer is no absence (4 Oct: 'capacity free used total' over Veeam repositories,
each word in one of Free, Used and Total, answered as NG keeping no capacity). Words with nothing in common still
stand in for nothing (the pinned 'memory usage' counterexample)."""

from __future__ import annotations

from pyxbotagent.core import schemas
from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, tool_ctx
from pyxbotagent.tools.identity import _spread_over_one_word
from pyxbotagent.tools.registry import call_tool

BASE = "architecture/class/backup/hw_type/veeam"
CAPACITY = [{"metric": "capacity_free", "label": "Free", "unit": "bytes"},
            {"metric": "capacity_used", "label": "Used", "unit": "bytes"},
            {"metric": "capacity_total", "label": "Total", "unit": "bytes"},
            {"metric": "jobs_count", "label": "Jobs", "unit": "count"}]


def test_the_measures_sharing_capacity_cover_every_word_together():
    rows = [{"key": one["metric"]} for one in CAPACITY]
    covers = [frozenset({"capacity", "free"}), frozenset({"capacity", "used"}), frozenset({"capacity", "total"}),
              frozenset()]
    spread = _spread_over_one_word(rows, covers, ["capacity", "free", "used", "total"])
    assert [one["key"] for one in spread] == ["capacity_free", "capacity_used", "capacity_total"]


def test_counterexample_words_with_nothing_in_common_make_no_spread():
    rows = [{"key": "active_memory"}, {"key": "cpu_usage"}]
    assert _spread_over_one_word(rows, [frozenset({"memory"}), frozenset({"usage"})], ["memory", "usage"]) == []


def test_capabilities_offers_them_and_says_no_absence(ctx, store, fake_ng, clock):
    fake_ng.add("GET", "architecture/classes", response=[{"class": "backup", "label": "Backup", "active": True}])
    fake_ng.add("GET", "architecture/class/backup/hw_types", response=[{"hw_type": "veeam", "label": "Veeam B&R"}])
    fake_ng.add("GET", f"{BASE}/subsystems", response=[{"subsystem": "repo", "label": "Backup Repository Info"}])
    fake_ng.add("GET", f"{BASE}/subsystem/repo/metrics", response=CAPACITY)
    fake_ng.add("GET", f"{BASE}/subsystem/repo/properties", params={"typed": "true"}, response=[])
    ref = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id="r-1", class_="backup", platform="veeam", kind="repo",
                    name="REPO-01", verified_by="search", verified_at=SAMPLE_NOW_MS, status="determined",
                    candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase="REPO-01", from_ref=None,
                                                      matched_words=None))
    store.put_object_ref(ctx, ref)
    outcome = call_tool("capabilities", tool_ctx(call=ctx, catalog=StaticCatalog(), clock=clock,
                                                 sentence="capacity of REPO-01: free, used and total?"),
                        store, fake_ng, {"object_ref": ref.ref, "query": "capacity free used total"})
    schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
    assert outcome.ok, outcome.to_json()
    answer = outcome.answer
    assert [one["label"] for one in answer.extras["measures"]][:3] == ["Free", "Used", "Total"] or {
        one["label"] for one in answer.extras["measures"]} == {"Free", "Used", "Total"}
    assert answer.empty is None
