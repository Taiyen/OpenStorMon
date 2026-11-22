"""capabilities takes a scope as well as one object: a whole kind with no object named gets real measure refs, one
per measure over every platform it covers, and that ref reads the whole scope."""

from __future__ import annotations

from datetime import datetime
from typing import Any
from zoneinfo import ZoneInfo

from pyxbotagent.core import schemas
from pyxbotagent.core.bounds import json_bytes
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, tool_ctx
from pyxbotagent.tools import identity
from pyxbotagent.tools import measure  # noqa: F401 - registers the tools
from pyxbotagent.tools.companions import TIE_LOOK
from pyxbotagent.tools.registry import call_tool
from pyxbotagent.testing.ng_rows import search_parents

PRAGUE = ZoneInfo("Europe/Prague")
TODAY_MS = int(datetime(2026, 9, 24, tzinfo=PRAGUE).timestamp() * 1000)
TODAY = {"kind": "calendar", "calendar": "today"}
AGGREGATE = "exporter/timeseries/aggregate"
SENTENCE = "show the busiest 5 hosts by CPU today"

CLASSES = [{"class": "virtualization", "label": "Virtualization", "active": True},
           {"class": "storage", "label": "Storage", "active": True}]
PLATFORMS = {"virtualization": [{"hw_type": "nutanix", "label": "Nutanix"}, {"hw_type": "vmware", "label": "VMware"}],
             "storage": [{"hw_type": "ds8k", "label": "IBM DS8k"}]}
KINDS = {"nutanix": [{"subsystem": "host", "label": "Host"}, {"subsystem": "vm", "label": "VM"}],
         "vmware": [{"subsystem": "host", "label": "Host"}, {"subsystem": "vm", "label": "VM"}],
         "ds8k": [{"subsystem": "host", "label": "Host"}, {"subsystem": "volume", "label": "Volume"}]}
CLASS_OF = {row["hw_type"]: class_ for class_, rows in PLATFORMS.items() for row in rows}
#: Each hypervisor keys CPU % (its usual measure) its own way; the storage array's hosts record no CPU.
HOST_METRICS = {
    "nutanix": [
        {"metric": "cpu_usage_percent", "label": "Usage", "shortcut": "%", "unit": "percent",
         "family": "cpu_utilization", "grain_default": True},
        {"metric": "cpu_used_cores", "label": "CPU used", "shortcut": "CPU core", "unit": "cpu_core",
         "family": "cpu_consumption", "grain_default": False},
        {"metric": "memory_usage_percent", "label": "Memory usage", "shortcut": "%", "unit": "percent",
         "family": "memory", "grain_default": False}],
    "vmware": [
        {"metric": "cpu_utilization_percent", "label": "Usage", "shortcut": "%", "unit": "percent",
         "family": "cpu_utilization", "grain_default": True},
        {"metric": "cpu_usage", "label": "Usage", "shortcut": "Hz", "unit": "hertz", "family": "cpu_frequency",
         "grain_default": False},
        {"metric": "memory_active", "label": "Active memory", "shortcut": "B", "unit": "bytes", "family": "memory",
         "grain_default": False}],
    "ds8k": [
        {"metric": "read_io", "label": "Read IO", "shortcut": "IOPS", "unit": "iops", "family": "io",
         "grain_default": False},
        {"metric": "write_io", "label": "Write IO", "shortcut": "IOPS", "unit": "iops", "family": "io",
         "grain_default": False}],
}


def _architecture(fake_ng, metrics: dict[str, list[dict[str, Any]]] = HOST_METRICS) -> None:
    fake_ng.add("GET", "architecture/classes", response=CLASSES)
    for class_, rows in PLATFORMS.items():
        fake_ng.add("GET", f"architecture/class/{class_}/hw_types", response=rows)
    for platform, rows in KINDS.items():
        fake_ng.add("GET", f"architecture/class/{CLASS_OF[platform]}/hw_type/{platform}/subsystems", response=rows)
    for platform, rows in metrics.items():
        fake_ng.add("GET", f"architecture/class/{CLASS_OF[platform]}/hw_type/{platform}/subsystem/host/metrics",
                    response=rows)


def _call(store, ctx, clock, fake_ng, tool: str, args: dict[str, Any], sentence: str = SENTENCE):
    tctx = tool_ctx(call=ctx, sentence=sentence, catalog=StaticCatalog(), clock=clock)
    outcome = call_tool(tool, tctx, store, fake_ng, args)
    schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
    return outcome


def _offer(store, ctx, clock, fake_ng, scope: dict[str, Any], query: str | None = "cpu"):
    args = {"scope": scope, "kind_of": "metrics", **({"query": query} if query else {})}
    return _call(store, ctx, clock, fake_ng, "capabilities", args)


def _meta(ctx, clock, fake_ng) -> identity.NgMetadata:
    return identity.ng_metadata(tool_ctx(call=ctx, catalog=StaticCatalog(), clock=clock), fake_ng)


def test_a_whole_kind_named_without_an_object_is_offered_real_refs_one_per_measure(store, ctx, clock, fake_ng):
    _architecture(fake_ng)
    outcome = _offer(store, ctx, clock, fake_ng, {"kind": "host"})
    assert outcome.ok, outcome.to_json()
    answer = outcome.answer
    measures = answer.extras["measures"]
    assert [(one["label"], one["unit"], one["family"], one["platforms"]) for one in measures] == [
        ("Usage", "percent", "cpu_utilization", ["nutanix", "vmware"]),
        ("CPU used", "cpu_core", "cpu_consumption", ["nutanix"]),
        ("Usage", "hertz", "cpu_frequency", ["vmware"])]
    # real refs the store holds, each of a platform that records it
    kept = [store.get_measure_ref(ctx, one["ref"]) for one in measures]
    assert [one.ref for one in kept] == [one.ref for one in answer.refs_out.measure_refs]
    assert [(one.grain.platform, one.grain.kind, one.key) for one in kept] == [
        ("nutanix", "host", "cpu_usage_percent"), ("nutanix", "host", "cpu_used_cores"),
        ("vmware", "host", "cpu_usage")]
    assert all(one.origin.offered_under == "cpu" for one in kept)
    # both hypervisors mark the same measure as their usual one, so the scope does too
    assert measures[0]["usual"] is True and not any("usual" in one for one in measures[1:])
    assert answer.summary["usual_measure"] == measures[0]["ref"]
    assert answer.summary["grains"] == ["ds8k/host", "nutanix/host", "vmware/host"]
    assert answer.summary["not_offered_on"] == ["ds8k"]
    assert [one["platform"] for one in answer.extras["grains"]] == ["ds8k", "nutanix", "vmware"]
    meta = _meta(ctx, clock, fake_ng)
    assert identity.several_classes_said(meta, "host", identity.scope_classes(meta, "host")) in answer.notes
    assert any("IBM DS8k" in note and "'cpu'" in note for note in answer.notes)
    assert answer.empty is None


def test_the_ref_a_scope_was_offered_reads_the_whole_scope_by_its_family(store, ctx, clock, fake_ng):
    _architecture(fake_ng)
    usual = _offer(store, ctx, clock, fake_ng, {"kind": "host"}).answer.summary["usual_measure"]
    ordering = {"direction": "desc", "limit": 5}
    body = {"values": "avg", "metric_family": "cpu_utilization", "unit": "percent", "scope": {"kind": "host"},
            "start": TODAY_MS, "end": SAMPLE_NOW_MS, "ordering": {**ordering, "limit": 5 + TIE_LOOK}}
    fake_ng.add("POST", AGGREGATE, body=body, response={
        "metadata": {"total": 0, "returned": 0, "interval": 1, "metric_family": "cpu_utilization", "unit": "percent",
                     "coverage": [{"platform": "nutanix", "key": "cpu_usage_percent", "items_count": 0},
                                  {"platform": "vmware", "key": "cpu_utilization_percent", "items_count": 0}],
                     "windows": [{"label": "custom", "start": TODAY_MS // 1000, "end": SAMPLE_NOW_MS // 1000}]},
        "items": []})
    outcome = _call(store, ctx, clock, fake_ng, "read_metrics", {
        "subject": {"scope": {"kind": "host"}}, "measure_ref": usual, "period": TODAY, "ordering": ordering})
    assert outcome.ok, outcome.to_json()
    assert [payload for method, path, payload in fake_ng.requests if method == "POST"] == [body]


def test_a_named_platform_offers_only_its_own_measures(store, ctx, clock, fake_ng):
    _architecture(fake_ng)
    answer = _offer(store, ctx, clock, fake_ng, {"kind": "host", "platform": "vmware"}).answer
    assert [(one["unit"], one["platforms"]) for one in answer.extras["measures"]] == [
        ("percent", ["vmware"]), ("hertz", ["vmware"])]
    assert answer.summary["grains"] == ["vmware/host"] and "not_offered_on" not in answer.summary
    assert not any("under 2 classes" in note for note in answer.notes)


def test_a_key_that_is_not_what_its_family_reads_is_offered_apart_on_each_platform(store, ctx, clock, fake_ng):
    # on vmware two metrics share the family and neither is marked usual: the family would read another measure there
    tied = {**HOST_METRICS, "vmware": [
        {"metric": "cpu_utilization_percent", "label": "Usage", "shortcut": "%", "unit": "percent",
         "family": "cpu_utilization", "grain_default": False},
        {"metric": "cpu_ready_percent", "label": "Ready", "shortcut": "%", "unit": "percent",
         "family": "cpu_utilization", "grain_default": False}]}
    _architecture(fake_ng, tied)
    answer = _offer(store, ctx, clock, fake_ng, {"kind": "host", "class": "virtualization"}).answer
    assert [(one["label"], one["unit"], one["platforms"]) for one in answer.extras["measures"]] == [
        ("Usage", "percent", ["nutanix"]), ("CPU used", "cpu_core", ["nutanix"]),
        ("Usage", "percent", ["vmware"]), ("Ready", "percent", ["vmware"])]
    # one platform marks its usual measure and the other none: the scope marks nothing
    assert "usual_measure" not in answer.summary
    assert not any("usual" in one for one in answer.extras["measures"])


def test_counterexample_a_word_no_platform_of_the_scope_records_is_said_as_the_answer(store, ctx, clock, fake_ng):
    _architecture(fake_ng)
    answer = _offer(store, ctx, clock, fake_ng, {"kind": "host"}, query="temperature").answer
    assert answer.empty is not None
    assert answer.empty.statement.startswith("NG's metadata offers no metric matching 'temperature' for Host")
    assert answer.refs_out.result_ref is not None
    # the whole offer stands, so NG's own word can still be found in it
    assert {one["family"] for one in answer.extras["measures"]} == {
        "cpu_utilization", "cpu_consumption", "cpu_frequency", "memory", "io"}
    assert "usual_measure" not in answer.summary and "not_offered_on" not in answer.summary


def test_counterexample_a_scope_offer_stays_within_one_answer(store, ctx, clock, fake_ng):
    many = {platform: [{"metric": f"cpu_{platform}_{index}", "label": f"CPU {index} " + "x" * 60,
                        "shortcut": "%", "unit": "percent", "family": f"cpu_{platform}_{index}",
                        "grain_default": False} for index in range(60)]
            for platform in HOST_METRICS}
    _architecture(fake_ng, many)
    answer = _offer(store, ctx, clock, fake_ng, {"kind": "host"}).answer
    measures = answer.extras["measures"]
    assert 0 < len(measures) < 180 and answer.summary["of"] == 180
    assert json_bytes(measures) <= identity.OFFER_BUDGET_BYTES
    assert any("to stay within one answer" in note for note in answer.notes)
    # no ref is made for a measure the answer does not hand out
    assert len(store.list_measure_refs(ctx)) == len(measures)


def test_counterexample_an_object_and_a_scope_together_or_neither_are_refused(store, ctx, clock, fake_ng):
    _architecture(fake_ng)
    neither = _call(store, ctx, clock, fake_ng, "capabilities", {"kind_of": "metrics", "query": "cpu"})
    assert not neither.ok and neither.refusal.code == "malformed_request"
    both = _call(store, ctx, clock, fake_ng, "capabilities",
                 {"object_ref": "o_1", "scope": {"kind": "host"}, "kind_of": "metrics"})
    assert not both.ok and both.refusal.code == "malformed_request"
    # null stands for left out, as models send it
    nulls = _call(store, ctx, clock, fake_ng, "capabilities",
                  {"object_ref": None, "scope": {"kind": "host"}, "kind_of": "metrics", "query": "cpu"})
    assert nulls.ok, nulls.to_json()


def _search(store, ctx, clock, fake_ng, query: str, *rows: dict[str, Any]):
    fake_ng.add("GET", "architecture/search", params={"search": query, "limit": identity.SEARCH_READ},
                response={"metadata": {"start": 0, "end": 199, "max": max(len(rows) - 1, 0), "page": 0},
                          "items": list(rows)})
    catalog = StaticCatalog(measure_words={"cpu": ("cpu_utilization", "cpu_consumption")})
    tctx = tool_ctx(call=ctx, sentence=SENTENCE, catalog=catalog, clock=clock)
    return identity.search_objects(tctx, store, fake_ng, {"query": query})


def test_a_measure_word_searched_as_a_name_points_to_where_its_ref_comes_from(store, ctx, clock, fake_ng):
    answer = _search(store, ctx, clock, fake_ng, "CPU")
    assert answer.summary["read_as"][0]["read_as"] == "measure"
    assert any("'CPU' names a measure" in note and "whole kind with scope" in note for note in answer.notes)


def test_counterexample_a_measure_word_an_object_wears_is_found_as_its_name_alone(store, ctx, clock, fake_ng):
    worn = {"item_id": "t-1", "label": "CPU", "hw_type": "vmware", "class": "virtualization", "subsystem": "vm",
            **search_parents()}
    answer = _search(store, ctx, clock, fake_ng, "CPU", worn)
    assert [one["name"] for one in answer.extras["candidates"]] == ["CPU"]
    assert not any("names a measure" in note for note in answer.notes)


def test_counterexample_two_measures_of_one_platform_are_never_folded_into_one(store, ctx, clock, fake_ng):
    # NG marks two measures of one family as usual: each still stands on its own
    twice = {**HOST_METRICS, "vmware": [
        {"metric": "cpu_utilization_percent", "label": "Usage", "shortcut": "%", "unit": "percent",
         "family": "cpu_utilization", "grain_default": True},
        {"metric": "cpu_ready_percent", "label": "Ready", "shortcut": "%", "unit": "percent",
         "family": "cpu_utilization", "grain_default": True}]}
    _architecture(fake_ng, twice)
    answer = _offer(store, ctx, clock, fake_ng, {"kind": "host", "platform": "vmware"}).answer
    assert [one["label"] for one in answer.extras["measures"]] == ["Usage", "Ready"]
