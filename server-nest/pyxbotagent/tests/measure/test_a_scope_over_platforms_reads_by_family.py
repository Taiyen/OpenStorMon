"""A measure read over several platforms goes by its family (never a single platform's key) when the family alone
identifies it on each kind - NG says which key stood for the family per platform. One platform, a family that would
read as a different measure, a keyless family, objects by id, and a series all still fall back to reading by key."""

from __future__ import annotations

from datetime import datetime
from typing import Any
from zoneinfo import ZoneInfo

import pytest

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.compose.base import coverage_words
from pyxbotagent.compose.display import names_from
from pyxbotagent.core import schemas
from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef, ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, tool_ctx
from pyxbotagent.tools import identity
from pyxbotagent.tools import measure  # noqa: F401 - registers the tools
from pyxbotagent.tools.companions import TIE_LOOK
from pyxbotagent.tools.registry import REGISTRY

PRAGUE = ZoneInfo("Europe/Prague")
NOW_S = SAMPLE_NOW_MS // 1000
TODAY_MS = int(datetime(2026, 9, 24, tzinfo=PRAGUE).timestamp() * 1000)
TODAY = {"kind": "calendar", "calendar": "today"}
TOP_10 = {"direction": "desc", "limit": 10}
# NG is asked a few rows past the cut, to see a tie at its last place
LOOKED_10 = {**TOP_10, "limit": 10 + TIE_LOOK}
AGGREGATE = "exporter/timeseries/aggregate"
SENTENCE = "Show me top 10 virtual machines by CPU usage today."
VMWARE_AND_HYPERV = {"kind": "vm", "platforms": ["vmware", "windows"]}
VMWARE_AND_POWER = {"kind": "vm", "platforms": ["vmware", "power"]}

CLASSES = [{"class": "virtualization", "label": "Virtualization", "active": True}]
PLATFORMS = [{"hw_type": "vmware", "label": "VMware"}, {"hw_type": "windows", "label": "Hyper-V"},
             {"hw_type": "power", "label": "IBM Power"}]
KINDS = {"vmware": [{"subsystem": "vm", "label": "VM"}, {"subsystem": "esxi", "label": "ESXi"}],
         "windows": [{"subsystem": "vm", "label": "VM"}],
         "power": [{"subsystem": "vm", "label": "LPAR"}]}
#: cpu usage is the kind's usual measure; co-stop shares its family; memory used is alone in its family.
VMWARE_VM_METRICS = [
    {"metric": "cpu_utilization_percent", "label": "Usage", "shortcut": "%", "unit": "percent",
     "family": "cpu_utilization", "grain_default": True},
    {"metric": "cpu_costop_percent", "label": "Co-stop", "shortcut": "%", "unit": "percent",
     "family": "cpu_utilization", "grain_default": False},
    {"metric": "memory_used", "label": "Memory used", "shortcut": "B", "unit": "bytes", "family": "memory",
     "grain_default": False},
]
VMWARE_VM_METRICS_PATH = "architecture/class/virtualization/hw_type/vmware/subsystem/vm/metrics"
#: Hyper-V records memory under two keys of its own and CPU usage under its own key too.
HYPERV_VM_METRICS = [
    {"metric": "cpu_usage_perc", "label": "CPU usage", "shortcut": "%", "unit": "percent",
     "family": "cpu_utilization", "grain_default": True},
    {"metric": "memory_usage_perc", "label": "Memory usage", "shortcut": "%", "unit": "percent", "family": "memory",
     "grain_default": False},
    {"metric": "memory_total", "label": "Memory total", "shortcut": "B", "unit": "bytes", "family": "memory",
     "grain_default": False},
]
HYPERV_VM_METRICS_PATH = "architecture/class/virtualization/hw_type/windows/subsystem/vm/metrics"
#: Both VMware memory measures are in the family, but neither is the kind's usual one.
VMWARE_VM_MEMORY = [
    {"metric": "memory_usage_percent", "label": "Memory usage", "shortcut": "%", "unit": "percent",
     "family": "memory", "grain_default": False},
    {"metric": "memory_active", "label": "Memory active", "shortcut": "B", "unit": "bytes", "family": "memory",
     "grain_default": False},
]


#: Power records CPU usage under the family too.
POWER_VM_METRICS = [{"metric": "cpu_utilization_percent", "label": "CPU", "shortcut": "%", "unit": "percent",
                     "family": "cpu_utilization", "grain_default": True}]


def _architecture(fake_ng, metrics: list[dict[str, Any]] = VMWARE_VM_METRICS, *, held_by=None,
                  hyperv: list[dict[str, Any]] | None = None) -> None:
    # held_by pre-reads the metadata into that context, as a chat would have by the time it reads a measure
    fake_ng.add("GET", "architecture/classes", response=CLASSES)
    fake_ng.add("GET", "architecture/class/virtualization/hw_types", response=PLATFORMS)
    for platform, rows in KINDS.items():
        fake_ng.add("GET", f"architecture/class/virtualization/hw_type/{platform}/subsystems", response=rows)
    fake_ng.add("GET", VMWARE_VM_METRICS_PATH, response=metrics)
    # NG answers every platform's metrics: a family is read only when what it reads on each is known
    fake_ng.add("GET", HYPERV_VM_METRICS_PATH, response=HYPERV_VM_METRICS if hyperv is None else hyperv)
    fake_ng.add("GET", "architecture/class/virtualization/hw_type/power/subsystem/vm/metrics",
                response=POWER_VM_METRICS)
    if held_by is not None:
        identity.ng_metadata(tool_ctx(call=held_by, catalog=StaticCatalog()), fake_ng)


def _measure(store, ctx, key: str = "cpu_utilization_percent", *, family: str | None = "cpu_utilization",
             unit: str = "percent", label: str = "Usage", shortcut: str = "%") -> MeasureRef:
    made = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric",
                      grain=Grain(class_="virtualization", platform="vmware", kind="vm"), key=key, family=family,
                      unit=unit, label=label, shortcut=shortcut, direction="higher_is_worse", source="ng-metadata",
                      origin=MeasureOrigin(turn_seq=1, how="capabilities", phrase="cpu usage"))
    store.put_measure_ref(ctx, made)
    return made


def _object(store, ctx, item_id: str, name: str, platform: str) -> str:
    ref = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=item_id, class_="virtualization", platform=platform,
                    kind="vm", name=name, verified_by="search", verified_at=SAMPLE_NOW_MS, status="determined",
                    candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase=name))
    store.put_object_ref(ctx, ref)
    return ref.ref


def _row(item_id: str, name: str, platform: str, key: str, value: float) -> dict[str, Any]:
    return {"item_id": item_id, "label": name, "hw_type": platform, "subsystem": "vm", "parent": None,
            "contributed_key": key, "unit": "percent", "unit_shortcut": "%", "value": value}


def _answer(items: list[dict[str, Any]], coverage: list[dict[str, Any]], **said: Any) -> dict[str, Any]:
    return {"metadata": {"total": len(items), "returned": len(items), "interval": 1, **said, "coverage": coverage,
                         "windows": [{"label": "custom", "start": TODAY_MS // 1000, "end": NOW_S}]},
            "items": items}


def _family_body(scope: dict[str, Any], family: str = "cpu_utilization", unit: str = "percent",
                 **extra: Any) -> dict[str, Any]:
    return {"values": "avg", "metric_family": family, "unit": unit, "scope": scope, "start": TODAY_MS,
            "end": SAMPLE_NOW_MS, **extra}


def _key_body(scope: dict[str, Any], key: str = "cpu_utilization_percent", **extra: Any) -> dict[str, Any]:
    return {"values": "avg", "metric": [key], "scope": scope, "start": TODAY_MS, "end": SAMPLE_NOW_MS, **extra}


def _read(store, ctx, clock, fake_ng, args: dict[str, Any], *, sentence: str = SENTENCE, tool: str = "read_metrics"):
    tctx = tool_ctx(call=ctx, sentence=sentence, catalog=StaticCatalog(), clock=clock)
    outcome = REGISTRY.call(tool, tctx, store, fake_ng, args)
    schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
    return outcome


def _names(ctx, clock, fake_ng):
    tctx = tool_ctx(call=ctx, catalog=StaticCatalog(), clock=clock)
    return names_from(identity.ng_metadata(tctx, fake_ng).view)


def _compose(store, ctx, clock, fake_ng, outcome, measure_ref: str) -> dict[str, Any]:
    answer = outcome.answer
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={answer.refs_out.result_ref}, names=_names(ctx, clock, fake_ng))
    draft = {"kind": "ranking", "subject": {"object_refs": [], "selection_ref": answer.refs_out.selection_ref},
             "result_refs": [answer.refs_out.result_ref], "measure_ref": measure_ref}
    message = build_message(compose_answer([draft, dict(draft)], env), thread_id=ctx.thread_id, turn_seq=1,
                            created_at=clock(), trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message"), schemas.errors(message, "message")
    return message


def _family_notes(message: dict[str, Any]) -> list[str]:
    return [badge["text"] for block in message["blocks"] for badge in block["badges"]
            if badge["kind"] == "note" and badge["text"].startswith("Read as ")]


def _posted(fake_ng) -> list[Any]:
    return [payload for method, path, payload in fake_ng.requests if method == "POST" and path == AGGREGATE]


def test_a_scope_over_two_platforms_is_read_by_the_family_and_says_which_key_stood_for_it(store, ctx, clock,
                                                                                            fake_ng):
    _architecture(fake_ng, held_by=ctx)
    usage = _measure(store, ctx)
    scope = {"class": "virtualization", "kind": "vm", "platforms": ["vmware", "windows"]}
    fake_ng.add("POST", AGGREGATE, body=_family_body(scope, ordering=LOOKED_10), response=_answer(
        [_row("vm-1", "db01", "vmware", "cpu_utilization_percent", 91.0),
         _row("hv-1", "sql01", "windows", "cpu_usage_perc", 77.0),
         _row("vm-2", "web01", "vmware", "cpu_utilization_percent", 42.0)],
        [{"platform": "vmware", "key": "cpu_utilization_percent", "items_count": 2},
         {"platform": "windows", "key": "cpu_usage_perc", "items_count": 1}],
        metric_family="cpu_utilization", unit="percent"))

    outcome = _read(store, ctx, clock, fake_ng, {"subject": {"scope": VMWARE_AND_HYPERV},
                                                 "measure_ref": usage.ref, "period": TODAY, "ordering": TOP_10})

    assert outcome.ok, outcome.to_json()
    [body] = _posted(fake_ng)
    assert "metric" not in body and (body["metric_family"], body["unit"]) == ("cpu_utilization", "percent")
    answer = outcome.answer
    assert [(one.platform, one.status, one.key) for one in answer.coverage.platforms] == [
        ("vmware", "covered", "cpu_utilization_percent"), ("windows", "covered", "cpu_usage_perc")]
    assert answer.summary["measure"]["read_as_family"] == {
        "family": "cpu_utilization", "unit": "percent",
        "keys_by_platform": {"vmware": "cpu_utilization_percent", "windows": "cpu_usage_perc"}}
    assert [row["key"] for row in answer.rows] == ["cpu_utilization_percent", "cpu_usage_perc",
                                                   "cpu_utilization_percent"]
    # nothing is said to be missing: both platforms record the measure
    result = store.get_result(ctx, answer.refs_out.result_ref)
    assert coverage_words(result, _names(ctx, clock, fake_ng)) is None

    message = _compose(store, ctx, clock, fake_ng, outcome, usage.ref)
    [note] = _family_notes(message)   # once, however many claims rest on the read
    assert note == "Read as CPU usage (%): cpu_utilization_percent on VMware, cpu_usage_perc on Hyper-V."


def test_a_scope_without_platforms_covers_every_platform_that_records_the_kind(store, ctx, clock, fake_ng):
    # no metadata held yet: the read fetches it itself to know which platforms the scope reaches
    _architecture(fake_ng)
    usage = _measure(store, ctx)
    scope = {"kind": "vm"}
    fake_ng.add("POST", AGGREGATE, body=_family_body(scope, ordering=LOOKED_10), response=_answer(
        [_row("vm-1", "db01", "vmware", "cpu_utilization_percent", 91.0),
         _row("lp-1", "lpar01", "power", "cpu_utilization_percent", 60.0),
         _row("hv-1", "sql01", "windows", "cpu_usage_perc", 77.0)],
        [{"platform": "power", "key": "cpu_utilization_percent", "items_count": 1},
         {"platform": "vmware", "key": "cpu_utilization_percent", "items_count": 1},
         {"platform": "windows", "key": "cpu_usage_perc", "items_count": 1}],
        metric_family="cpu_utilization", unit="percent"))

    outcome = _read(store, ctx, clock, fake_ng, {"subject": {"scope": scope}, "measure_ref": usage.ref,
                                                 "period": TODAY, "ordering": TOP_10})

    assert outcome.ok, outcome.to_json()
    assert "metric" not in _posted(fake_ng)[0]
    [note] = _family_notes(_compose(store, ctx, clock, fake_ng, outcome, usage.ref))
    assert note == ("Read as CPU usage (%): cpu_utilization_percent on IBM Power and VMware, cpu_usage_perc on "
                    "Hyper-V.")


def test_the_only_measure_of_its_family_on_its_kind_is_read_by_the_family(store, ctx, clock, fake_ng):
    _architecture(fake_ng, held_by=ctx)
    used = _measure(store, ctx, "memory_used", family="memory", unit="bytes", label="Memory used", shortcut="B")
    scope = {"class": "virtualization", "kind": "vm", "platforms": ["vmware", "windows"]}
    fake_ng.add("POST", AGGREGATE, body=_family_body(scope, family="memory", unit="bytes"), response=_answer(
        [], [{"platform": "vmware", "key": "memory_used", "items_count": 0},
             {"platform": "windows", "key": "mem_used", "items_count": 0}], metric_family="memory", unit="bytes"))

    outcome = _read(store, ctx, clock, fake_ng, {"subject": {"scope": VMWARE_AND_HYPERV},
                                                 "measure_ref": used.ref, "period": TODAY},
                    sentence="What was the memory used of the VMs today?")

    assert outcome.ok, outcome.to_json()
    assert _posted(fake_ng)[0]["metric_family"] == "memory"


def test_a_filter_of_a_family_read_is_in_the_unit_of_the_family(store, ctx, clock, fake_ng):
    _architecture(fake_ng, held_by=ctx)
    usage = _measure(store, ctx)
    scope = {"class": "virtualization", "kind": "vm", "platforms": ["vmware", "windows"]}
    fake_ng.add("POST", AGGREGATE, body=_family_body(scope, metricFilter={"operator": "gt", "value": 90, "statistic": "avg",
                                                                          "unit": "percent"}),
                response=_answer([], [{"platform": "vmware", "key": "cpu_utilization_percent", "items_count": 2},
                                      {"platform": "windows", "key": "cpu_usage_perc", "items_count": 1}],
                                 metric_family="cpu_utilization", unit="percent"))

    outcome = _read(store, ctx, clock, fake_ng, {"subject": {"scope": VMWARE_AND_HYPERV},
                                                 "measure_ref": usage.ref, "period": TODAY,
                                                 "filter": {"op": "gt", "value": 90}},
                    sentence="Which virtual machines were above 90 % CPU usage on average today?")

    assert outcome.ok, outcome.to_json()
    assert "metric" not in _posted(fake_ng)[0]["metricFilter"]


def test_counterexample_one_platform_is_read_by_the_key_as_before(store, ctx, clock, fake_ng):
    _architecture(fake_ng, held_by=ctx)
    usage = _measure(store, ctx)
    scope = {"class": "virtualization", "kind": "vm", "platforms": ["vmware"]}
    fake_ng.add("POST", AGGREGATE, body=_key_body(scope, ordering=LOOKED_10), response=_answer(
        [_row("vm-1", "db01", "vmware", "cpu_utilization_percent", 91.0)],
        [{"platform": "vmware", "key": "cpu_utilization_percent", "items_count": 1}],
        metric=["cpu_utilization_percent"]))

    outcome = _read(store, ctx, clock, fake_ng, {"subject": {"scope": {"kind": "vm", "platform": "vmware"}},
                                                 "measure_ref": usage.ref, "period": TODAY, "ordering": TOP_10})

    assert outcome.ok, outcome.to_json()
    assert _posted(fake_ng) == [_key_body(scope, ordering=LOOKED_10)]
    assert "read_as_family" not in outcome.answer.summary["measure"]
    assert _family_notes(_compose(store, ctx, clock, fake_ng, outcome, usage.ref)) == []


def test_counterexample_a_measure_without_a_family_is_read_by_its_key_and_coverage_says_where_it_is_not(
        store, ctx, clock, fake_ng):
    _architecture(fake_ng, held_by=ctx)
    usage = _measure(store, ctx, family=None)
    scope = {"class": "virtualization", "kind": "vm", "platforms": ["vmware", "windows"]}
    fake_ng.add("POST", AGGREGATE, body=_key_body(scope), response=_answer(
        [_row("vm-1", "db01", "vmware", "cpu_utilization_percent", 91.0)],
        [{"platform": "vmware", "key": "cpu_utilization_percent", "items_count": 1},
         {"platform": "windows", "key": None, "reason": "no_metric", "keys": ["cpu_utilization_percent"],
          "items_count": 1}],
        metric=["cpu_utilization_percent"]))

    outcome = _read(store, ctx, clock, fake_ng, {"subject": {"scope": VMWARE_AND_HYPERV},
                                                 "measure_ref": usage.ref, "period": TODAY},
                    sentence="What was the CPU usage of the VMs today?")

    assert outcome.ok, outcome.to_json()
    assert _posted(fake_ng)[0]["metric"] == ["cpu_utilization_percent"]
    result = store.get_result(ctx, outcome.answer.refs_out.result_ref)
    assert coverage_words(result, _names(ctx, clock, fake_ng)) == (
        "Objects on Hyper-V were not measured: they do not record this measure.")


def test_counterexample_a_family_ng_would_read_as_another_measure_of_the_kind_is_read_by_the_key(store, ctx, clock,
                                                                                                 fake_ng):
    # co-stop shares its family with CPU usage %, which NG reads as the family's measure on this kind
    _architecture(fake_ng, held_by=ctx)
    costop = _measure(store, ctx, "cpu_costop_percent", label="Co-stop")
    scope = {"class": "virtualization", "kind": "vm", "platforms": ["vmware", "windows"]}
    fake_ng.add("POST", AGGREGATE, body=_key_body(scope, "cpu_costop_percent"), response=_answer(
        [_row("vm-1", "db01", "vmware", "cpu_costop_percent", 1.0)],
        [{"platform": "vmware", "key": "cpu_costop_percent", "items_count": 1},
         {"platform": "windows", "key": None, "reason": "no_metric", "keys": ["cpu_costop_percent"],
          "items_count": 1}],
        metric=["cpu_costop_percent"]))

    outcome = _read(store, ctx, clock, fake_ng, {"subject": {"scope": VMWARE_AND_HYPERV},
                                                 "measure_ref": costop.ref, "period": TODAY},
                    sentence="What was the CPU co-stop of the VMs today?")

    assert outcome.ok, outcome.to_json()
    assert _posted(fake_ng)[0]["metric"] == ["cpu_costop_percent"]
    assert "read_as_family" not in outcome.answer.summary["measure"]
    # says why the family wasn't used, but never claims Hyper-V's other metric answers what was asked
    assert outcome.answer.summary["measure"]["family_not_used"] == {
        "family": "cpu_utilization",
        "why": "NG lists 2 metrics of the family cpu_utilization on vmware vm and cpu_costop_percent is not the one "
               "it reads for the family there, so the family would read another measure; it was read by its key"}
    result = store.get_result(ctx, outcome.answer.refs_out.result_ref)
    assert coverage_words(result, _names(ctx, clock, fake_ng)) == (
        "Objects on Hyper-V were not measured: they record other metrics of this kind but not this one, and those "
        "were not read.")


def test_counterexample_an_older_ng_without_families_on_its_rows_is_read_by_the_key(store, ctx, clock, fake_ng):
    older = [{key: value for key, value in row.items() if key not in ("family", "grain_default")}
             for row in VMWARE_VM_METRICS]
    _architecture(fake_ng, older, held_by=ctx)
    usage = _measure(store, ctx)
    scope = {"class": "virtualization", "kind": "vm", "platforms": ["vmware", "windows"]}
    fake_ng.add("POST", AGGREGATE, body=_key_body(scope), response=_answer(
        [], [{"platform": "vmware", "key": "cpu_utilization_percent", "items_count": 0}],
        metric=["cpu_utilization_percent"]))

    outcome = _read(store, ctx, clock, fake_ng, {"subject": {"scope": VMWARE_AND_HYPERV},
                                                 "measure_ref": usage.ref, "period": TODAY},
                    sentence="What was the CPU usage of the VMs today?")

    assert outcome.ok, outcome.to_json()
    assert _posted(fake_ng)[0]["metric"] == ["cpu_utilization_percent"]


def test_counterexample_objects_of_two_platforms_held_by_their_ids_are_read_by_the_key(store, ctx, clock, fake_ng):
    _architecture(fake_ng, held_by=ctx)
    usage = _measure(store, ctx)
    first, second = _object(store, ctx, "vm-1", "db01", "vmware"), _object(store, ctx, "hv-1", "sql01", "windows")
    scope = {"kind": "vm", "platforms": ["vmware", "windows"], "item_ids": ["vm-1", "hv-1"]}
    fake_ng.add("POST", AGGREGATE, body=_key_body(scope), response=_answer(
        [_row("vm-1", "db01", "vmware", "cpu_utilization_percent", 91.0)],
        [{"platform": "vmware", "key": "cpu_utilization_percent", "items_count": 1},
         {"platform": "windows", "key": None, "reason": "no_metric", "keys": ["cpu_utilization_percent"],
          "items_count": 1}],
        metric=["cpu_utilization_percent"]))
    # the average named: its peak is read beside it from the samples of the valued object
    fake_ng.add("POST", "exporter/timeseries", body={"uuids": ["vm-1"], "metric": ["cpu_utilization_percent"],
                                                     "start": TODAY_MS // 1000, "end": NOW_S, "overrideInterval": 5,
                                                     "format": "json"}, response={"items": []})

    outcome = _read(store, ctx, clock, fake_ng, {"subject": {"object_refs": [first, second]}, "measure_ref": usage.ref,
                                                 "period": TODAY, "values": "avg"},
                    sentence="What was the average CPU usage of db01 and sql01 today?")

    assert outcome.ok, outcome.to_json()
    assert _posted(fake_ng) == [_key_body(scope)]
    # Hyper-V records CPU usage under a key of its own: said as such, never as a platform without the measure
    assert [(one.platform, one.status, one.reason_code) for one in outcome.answer.coverage.platforms] == [
        ("vmware", "covered", None), ("windows", "skipped", "other_key")]


def test_a_platform_without_objects_in_the_set_is_not_said_to_have_read_a_key(store, ctx, clock, fake_ng):
    _architecture(fake_ng)
    usage = _measure(store, ctx)
    fake_ng.add("POST", AGGREGATE, body=_family_body({"kind": "vm"}, ordering=LOOKED_10), response=_answer(
        [_row("vm-1", "db01", "vmware", "cpu_utilization_percent", 91.0),
         _row("hv-1", "sql01", "windows", "cpu_usage_perc", 77.0)],
        [{"platform": "power", "key": "cpu_utilization_percent", "items_count": 0},
         {"platform": "vmware", "key": "cpu_utilization_percent", "items_count": 1},
         {"platform": "windows", "key": "cpu_usage_perc", "items_count": 1}],
        metric_family="cpu_utilization", unit="percent"))

    outcome = _read(store, ctx, clock, fake_ng, {"subject": {"scope": {"kind": "vm"}}, "measure_ref": usage.ref,
                                                 "period": TODAY, "ordering": TOP_10})

    assert outcome.ok, outcome.to_json()
    assert outcome.answer.summary["measure"]["read_as_family"]["keys_by_platform"] == {
        "vmware": "cpu_utilization_percent", "windows": "cpu_usage_perc"}
    [note] = _family_notes(_compose(store, ctx, clock, fake_ng, outcome, usage.ref))
    assert "IBM Power" not in note


def test_counterexample_a_platform_where_ng_chose_no_key_is_said_with_ngs_reason(store, ctx, clock, fake_ng):
    _architecture(fake_ng, held_by=ctx)
    usage = _measure(store, ctx)
    scope = {"class": "virtualization", "kind": "vm", "platforms": ["vmware", "power"]}
    fake_ng.add("POST", AGGREGATE, body=_family_body(scope), response=_answer(
        [_row("vm-1", "db01", "vmware", "cpu_utilization_percent", 91.0)],
        [{"platform": "vmware", "key": "cpu_utilization_percent", "items_count": 1},
         {"platform": "power", "key": None, "reason": "ambiguous",
          "keys": ["cpu_physical_percent", "entitledProcUnitsPercent"], "items_count": 3}],
        metric_family="cpu_utilization", unit="percent"))

    outcome = _read(store, ctx, clock, fake_ng, {"subject": {"scope": VMWARE_AND_POWER},
                                                 "measure_ref": usage.ref, "period": TODAY},
                    sentence="What was the CPU usage of the VMs today?")

    assert outcome.ok, outcome.to_json()
    answer = outcome.answer
    assert [(one.platform, one.status, one.key) for one in answer.coverage.platforms] == [
        ("vmware", "covered", "cpu_utilization_percent"), ("power", "ambiguous", None)]
    assert answer.summary["measure"]["read_as_family"]["keys_by_platform"] == {"vmware": "cpu_utilization_percent"}
    result = store.get_result(ctx, answer.refs_out.result_ref)
    assert coverage_words(result, _names(ctx, clock, fake_ng)) == (
        "Objects on IBM Power were not measured: several of their metrics fit it and none was chosen for them.")
    # one key was read, so there is nothing to tell apart: no note of keys by platform
    assert _family_notes(_compose(store, ctx, clock, fake_ng, outcome, usage.ref)) == []


def test_a_platform_whose_key_is_in_another_unit_was_not_measured_and_is_never_said_covered(store, ctx, clock,
                                                                                               fake_ng):
    # a platform whose key for the family is in another unit is skipped by NG entirely (reason unit, no key)
    _architecture(fake_ng, held_by=ctx)
    usage = _measure(store, ctx)
    scope = {"class": "virtualization", "kind": "vm", "platforms": ["vmware", "power"]}
    fake_ng.add("POST", AGGREGATE, body=_family_body(scope), response=_answer(
        [_row("vm-1", "db01", "vmware", "cpu_utilization_percent", 91.0)],
        [{"platform": "vmware", "key": "cpu_utilization_percent", "items_count": 1},
         {"platform": "power", "key": None, "reason": "unit", "keys": ["cpu_physical_hz"], "items_count": 2}],
        metric_family="cpu_utilization", unit="percent"))

    outcome = _read(store, ctx, clock, fake_ng, {"subject": {"scope": VMWARE_AND_POWER},
                                                 "measure_ref": usage.ref, "period": TODAY},
                    sentence="What was the CPU usage of the VMs today?")

    assert outcome.ok, outcome.to_json()
    answer = outcome.answer
    assert [(one.platform, one.status, one.reason_code) for one in answer.coverage.platforms] == [
        ("vmware", "covered", None), ("power", "skipped", "unit")]
    assert any("Objects on power were not measured" in note for note in answer.notes)
    result = store.get_result(ctx, answer.refs_out.result_ref)
    assert not result.complete
    assert coverage_words(result, _names(ctx, clock, fake_ng)) == (
        "Objects on IBM Power were not measured: their metric of this kind is in another unit and was not read.")


def test_counterexample_a_series_of_a_measure_with_a_family_is_read_by_its_key(store, ctx, clock, fake_ng):
    _architecture(fake_ng, held_by=ctx)
    usage = _measure(store, ctx)
    obj = _object(store, ctx, "vm-1", "db01", "vmware")
    body = {"uuids": ["vm-1"], "metric": ["cpu_utilization_percent"], "start": TODAY_MS // 1000, "end": NOW_S,
            "overrideInterval": 5, "format": "json"}
    fake_ng.add("POST", "exporter/timeseries", body=body, response={
        "metadata": {"total": 1, "interval": 5, "start": TODAY_MS // 1000, "end": NOW_S},
        "items": [{"item_id": "vm-1", "label": "db01", "metric": "cpu_utilization_percent [%]", "unit": "percent",
                   "unit_shortcut": "%", "timeseries": {"2026-09-24T06:00:00.000Z": 30.0}}]})

    outcome = _read(store, ctx, clock, fake_ng, {"subject": {"object_ref": obj}, "measure_ref": usage.ref,
                                                 "period": TODAY},
                    sentence="Show the CPU usage of db01 today.", tool="read_series")

    assert outcome.ok, outcome.to_json()
    # NG's data status is asked beside a thin course; the data doors are the series door alone
    assert [payload for method, path, payload in fake_ng.requests if method == "POST" and path != "data_status"] == [
        body]


@pytest.mark.parametrize("platforms", [["vmware", "windows"], ["vmware"]])
def test_a_distribution_is_read_by_the_key_as_before(store, ctx, clock, fake_ng, platforms):
    """The distribution door is not part of this change: it keeps the key over any scope."""
    _architecture(fake_ng, held_by=ctx)
    usage = _measure(store, ctx)
    scope = {"class": "virtualization", "kind": "vm", "platforms": platforms}
    fake_ng.add("POST", "exporter/timeseries/distribution", body={**_key_body(scope), "bins": 10},
                response={"metadata": {"total": 0, "returned": 0, "interval": 1, "coverage": [],
                                       "windows": [{"label": "custom", "start": TODAY_MS // 1000, "end": NOW_S}]},
                          "histograms": [], "items": []})

    _read(store, ctx, clock, fake_ng, {"subject": {"scope": {"kind": "vm", "platforms": platforms}},
                                       "measure_ref": usage.ref, "period": TODAY, "bins": 10},
          sentence="How is the CPU usage of the VMs spread today?", tool="distribution")

    posted = [payload for method, path, payload in fake_ng.requests if method == "POST"]
    assert posted and posted[0]["metric"] == ["cpu_utilization_percent"] and "metric_family" not in posted[0]


def test_a_platform_that_records_the_family_under_other_keys_is_never_said_not_to_record_it(store, ctx, clock,
                                                                                               fake_ng):
    # an NG that marks neither VMware memory measure as usual: it is read by key, not family
    _architecture(fake_ng, VMWARE_VM_MEMORY, held_by=ctx)
    usage = _measure(store, ctx, "memory_usage_percent", family="memory", label="Memory usage")
    scope = {"class": "virtualization", "kind": "vm", "platforms": ["vmware", "windows"]}
    fake_ng.add("POST", AGGREGATE, body=_key_body(scope, "memory_usage_percent"), response=_answer(
        [_row("vm-1", "db01", "vmware", "memory_usage_percent", 61.0)],
        [{"platform": "vmware", "key": "memory_usage_percent", "items_count": 1},
         {"platform": "windows", "key": None, "reason": "no_metric", "keys": ["memory_usage_percent"],
          "available": ["cpu_usage_perc", "memory_total", "memory_usage_perc"], "items_count": 2}],
        metric=["memory_usage_percent"]))

    outcome = _read(store, ctx, clock, fake_ng, {"subject": {"scope": VMWARE_AND_HYPERV},
                                                 "measure_ref": usage.ref, "period": TODAY},
                    sentence="What was the memory usage of the VMs today?")

    assert outcome.ok, outcome.to_json()
    assert _posted(fake_ng)[0]["metric"] == ["memory_usage_percent"]
    answer = outcome.answer
    assert answer.summary["measure"]["family_not_used"]["family"] == "memory"
    [hyperv] = [one for one in answer.coverage.platforms if one.platform == "windows"]
    assert (hyperv.status, hyperv.reason_code, hyperv.key) == ("skipped", "other_key", None)
    assert "memory_usage_perc" in hyperv.reason and "memory_total" in hyperv.reason
    assert "does not record memory_usage_percent" in hyperv.reason
    result = store.get_result(ctx, answer.refs_out.result_ref)
    assert coverage_words(result, _names(ctx, clock, fake_ng)) == (
        "Objects on Hyper-V were not measured: they record other metrics of this kind but not this one, and those "
        "were not read.")


def test_a_measure_ng_marks_as_its_familys_usual_one_is_read_by_the_family(store, ctx, clock, fake_ng):
    # memory usage is the memory family's usual metric on the kind, though not the kind's usual measure
    marked = [dict(row, family_default=row["metric"] == "memory_usage_percent") for row in VMWARE_VM_MEMORY]
    _architecture(fake_ng, marked, held_by=ctx)
    usage = _measure(store, ctx, "memory_usage_percent", family="memory", label="Memory usage")
    scope = {"class": "virtualization", "kind": "vm", "platforms": ["vmware", "windows"]}
    fake_ng.add("POST", AGGREGATE, body=_family_body(scope, family="memory"), response=_answer(
        [], [{"platform": "vmware", "key": "memory_usage_percent", "items_count": 1},
             {"platform": "windows", "key": "memory_usage_perc", "items_count": 1}],
        metric_family="memory", unit="percent"))

    outcome = _read(store, ctx, clock, fake_ng, {"subject": {"scope": VMWARE_AND_HYPERV},
                                                 "measure_ref": usage.ref, "period": TODAY},
                    sentence="What was the memory usage of the VMs today?")

    assert outcome.ok, outcome.to_json()
    assert _posted(fake_ng)[0]["metric_family"] == "memory"
    assert "family_not_used" not in outcome.answer.summary["measure"]


def test_counterexample_a_platform_without_the_family_is_still_said_not_to_record_the_measure(store, ctx, clock,
                                                                                                fake_ng):
    _architecture(fake_ng, VMWARE_VM_MEMORY, held_by=ctx,
                  hyperv=[row for row in HYPERV_VM_METRICS if row["family"] != "memory"])
    usage = _measure(store, ctx, "memory_usage_percent", family="memory", label="Memory usage")
    scope = {"class": "virtualization", "kind": "vm", "platforms": ["vmware", "windows"]}
    fake_ng.add("POST", AGGREGATE, body=_key_body(scope, "memory_usage_percent"), response=_answer(
        [], [{"platform": "vmware", "key": "memory_usage_percent", "items_count": 1},
             {"platform": "windows", "key": None, "reason": "no_metric", "keys": ["memory_usage_percent"],
              "items_count": 2}],
        metric=["memory_usage_percent"]))

    outcome = _read(store, ctx, clock, fake_ng, {"subject": {"scope": VMWARE_AND_HYPERV},
                                                 "measure_ref": usage.ref, "period": TODAY},
                    sentence="What was the memory usage of the VMs today?")

    assert outcome.ok, outcome.to_json()
    [hyperv] = [one for one in outcome.answer.coverage.platforms if one.platform == "windows"]
    assert hyperv.reason_code == "no_metric"
    result = store.get_result(ctx, outcome.answer.refs_out.result_ref)
    assert coverage_words(result, _names(ctx, clock, fake_ng)) == (
        "Objects on Hyper-V were not measured: they do not record this measure.")


def test_counterexample_a_family_read_says_nothing_of_a_family_not_used(store, ctx, clock, fake_ng):
    _architecture(fake_ng, held_by=ctx)
    usage = _measure(store, ctx)
    scope = {"class": "virtualization", "kind": "vm", "platforms": ["vmware", "windows"]}
    fake_ng.add("POST", AGGREGATE, body=_family_body(scope), response=_answer(
        [], [{"platform": "vmware", "key": "cpu_utilization_percent", "items_count": 1},
             {"platform": "windows", "key": "cpu_usage_perc", "items_count": 1}],
        metric_family="cpu_utilization", unit="percent"))
    outcome = _read(store, ctx, clock, fake_ng, {"subject": {"scope": VMWARE_AND_HYPERV},
                                                 "measure_ref": usage.ref, "period": TODAY})
    assert outcome.ok, outcome.to_json()
    assert "family_not_used" not in outcome.answer.summary["measure"]


def test_the_reason_of_a_unit_row_says_whether_the_platform_was_read():
    from pyxbotagent.tools.measure import _coverage
    coverage, unmeasured = _coverage({"coverage": [
        {"platform": "vmware", "key": "cpu_mhz", "reason": "unit", "message": "MHz cannot be read in %",
         "items_count": 2},
        {"platform": "hyperv", "key": None, "reason": "unit", "keys": ["cpu_ghz"], "items_count": 3}]}, "vm")
    read, not_read = coverage.platforms
    assert read.status == "covered" and read.reason.startswith(
        "the metric could not be read in the asked unit and answers in its own")
    assert not_read.status == "skipped" and not_read.reason == (
        "its metric of this family (keys: cpu_ghz) is in another unit and was not read")
    assert unmeasured == ["hyperv"]
