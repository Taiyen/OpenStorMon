"""A statistic left unnamed for a window is never a silent default: small sets are refused, larger ones assume average."""

from __future__ import annotations

from datetime import datetime
from typing import Any
from zoneinfo import ZoneInfo

import pytest

from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.core.model import Grain
from pyxbotagent.core.parts import STATISTIC_ASSUMED
from pyxbotagent.core.period import statistics_in
from pyxbotagent.core.refs import (GrainCount, MeasureOrigin, MeasureRef, ObjectRef, Order, Origin, Recipe, Selection,
                             SelectionOrigin)
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, tool_ctx
from pyxbotagent.tools import identity, measure  # noqa: F401 - registers the tools
from pyxbotagent.tools.companions import TIE_LOOK
from pyxbotagent.tools.registry import REGISTRY

PRAGUE = ZoneInfo("Europe/Prague")
NOW_S = SAMPLE_NOW_MS // 1000
TODAY_MS = int(datetime(2026, 9, 24, tzinfo=PRAGUE).timestamp() * 1000)
TODAY = {"kind": "calendar", "calendar": "today"}
AGGREGATE = "exporter/timeseries/aggregate"
ASSUMED = "average — no statistic was read from the question"


@pytest.fixture(autouse=True)
def metadata_cache(clock):
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    yield cache
    identity.use_metadata_cache(None)


def _object(store, ctx, item_id: str, name: str) -> str:
    ref = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=item_id, class_="virtualization", platform="vmware",
                    kind="vm", name=name, verified_by="search", verified_at=SAMPLE_NOW_MS, status="determined",
                    candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase=name))
    store.put_object_ref(ctx, ref)
    return ref.ref


def _cpu(store, ctx) -> str:
    ref = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric", grain=Grain(platform="vmware", kind="vm"),
                     key="cpu_percent", unit="percent", label="CPU", direction="higher_is_worse", source="ng-metadata",
                     origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    store.put_measure_ref(ctx, ref)
    return ref.ref


def _selection(store, ctx, clock, item_ids: list[str]) -> str:
    ref = store.allocate_ref(ctx, "s")
    store.put_selection(ctx, Selection(
        ref=ref, recipe=Recipe(tool="list_objects", args={}), item_ids=item_ids,
        grains=[GrainCount(platform="vmware", kind="vm", count=len(item_ids))],
        order=Order(label="in the order NG listed them"), filters=[], complete=True, total_count=len(item_ids),
        origin=SelectionOrigin(turn_seq=1, operation="tool"), result_ref=None, created_at=clock()))
    return ref


def _architecture(fake_ng) -> None:
    fake_ng.add("GET", "architecture/classes", response=[{"class": "virtualization", "label": "Virtualization",
                                                           "active": True}])
    fake_ng.add("GET", "architecture/class/virtualization/hw_types", response=[{"hw_type": "vmware",
                                                                                 "label": "VMware"}])
    fake_ng.add("GET", "architecture/class/virtualization/hw_type/vmware/subsystems",
                response=[{"subsystem": "vm", "label": "VM"}])


def _aggregate(fake_ng, item_ids: list[str], scope: dict[str, Any]) -> None:
    items = [{"item_id": one, "label": one, "hw_type": "vmware", "subsystem": "vm", "contributed_key": "cpu_percent",
              "unit": "percent", "unit_shortcut": "%", "value": 40.0} for one in item_ids]
    fake_ng.add("POST", AGGREGATE, body={"values": "avg", "metric": ["cpu_percent"], "scope": scope,
                                         "start": TODAY_MS, "end": SAMPLE_NOW_MS},
                response={"metadata": {"total": len(items), "returned": len(items), "interval": 1,
                                       "metric": ["cpu_percent"],
                                       "coverage": [{"platform": "vmware", "key": "cpu_percent",
                                                     "items_count": len(items)}],
                                       "windows": [{"label": "custom", "start": TODAY_MS // 1000, "end": NOW_S}]},
                          "items": items})


def _call(name: str, sentence: str | None, store, ctx, fake_ng, catalog, clock, args: dict[str, Any]):
    outcome = REGISTRY.call(name, tool_ctx(call=ctx, sentence=sentence, catalog=catalog, clock=clock), store,
                            fake_ng, args)
    schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
    return outcome


def _badges(store, ctx, clock, fake_ng, result_ref: str, measure_ref: str) -> list[dict[str, str]]:
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={result_ref})
    draft = {"kind": "count", "subject": {"object_refs": [], "selection_ref": None}, "result_refs": [result_ref]}
    message = build_message(compose_answer([draft], env), thread_id=ctx.thread_id, turn_seq=1, created_at=clock(),
                            trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message")
    return [badge for block in message["blocks"] for badge in block["badges"]]


def test_a_value_with_the_statistic_named_is_one_number_without_a_note(store, ctx, fake_ng, catalog, clock):
    obj = _object(store, ctx, "vm-1", "app01")
    _aggregate(fake_ng, ["vm-1"], {"kind": "vm", "platforms": ["vmware"], "item_ids": ["vm-1"]})
    # the statistic named is said with the others of its window, read from the samples (none here)
    fake_ng.add("POST", "exporter/timeseries", body={"uuids": ["vm-1"], "metric": ["cpu_percent"],
                                                     "start": TODAY_MS // 1000, "end": NOW_S, "overrideInterval": 5,
                                                     "format": "json"}, response={"items": []})
    outcome = _call("read_metrics", "What is the average CPU of app01 today?", store, ctx, fake_ng, catalog, clock,
                    {"subject": {"object_ref": obj}, "measure_ref": _cpu(store, ctx), "period": TODAY})
    assert outcome.ok and outcome.answer.summary["values"] == "avg"
    assert STATISTIC_ASSUMED not in outcome.answer.summary


def test_counterexample_the_same_question_without_the_statistic_never_takes_one_silently(store, ctx, fake_ng, catalog,
                                                                                          clock):
    # read as sent, the average that stood in is said beside the answer, never as the statistic asked
    obj = _object(store, ctx, "vm-1", "app01")
    cpu = _cpu(store, ctx)
    _aggregate(fake_ng, ["vm-1"], {"kind": "vm", "platforms": ["vmware"], "item_ids": ["vm-1"]})
    outcome = _call("read_metrics", "What is the CPU of app01 today?", store, ctx, fake_ng, catalog, clock,
                    {"subject": {"object_ref": obj}, "measure_ref": cpu, "period": TODAY})
    assert outcome.ok, outcome.to_json()
    assert outcome.answer.summary[STATISTIC_ASSUMED] == ASSUMED
    assert outcome.answer.summary["read_as_sent_why"] == ["course_asked"]
    assert {"kind": "assumed", "text": ASSUMED} in _badges(store, ctx, clock, fake_ng,
                                                           outcome.answer.refs_out.result_ref, cpu)


def test_a_held_set_of_five_without_a_statistic_is_read_as_named_objects_are(store, ctx, fake_ng, catalog, clock):
    ids = [f"vm-{n}" for n in range(5)]
    for one in ids:
        _object(store, ctx, one, one)
    _aggregate(fake_ng, ids, {"kind": "vm", "platforms": ["vmware"], "item_ids": ids})
    outcome = _call("read_metrics", "Show their CPU today.", store, ctx, fake_ng, catalog, clock,
                    {"subject": {"selection_ref": _selection(store, ctx, clock, ids)},
                     "measure_ref": _cpu(store, ctx), "period": TODAY})
    assert outcome.ok, outcome.to_json()
    assert outcome.answer.summary[STATISTIC_ASSUMED] == ASSUMED
    assert outcome.answer.summary["read_as_sent_why"] == ["course_asked"]


def test_a_held_set_of_fifty_one_without_a_statistic_is_read_and_the_average_is_said_as_assumed(
        store, ctx, fake_ng, catalog, clock):
    # more objects than one chart draws (and than one call may name one by one): the read is made, never silently
    ids = [f"vm-{n:02d}" for n in range(51)]
    for one in ids:
        _object(store, ctx, one, one)
    cpu = _cpu(store, ctx)
    _aggregate(fake_ng, ids, {"kind": "vm", "platforms": ["vmware"], "item_ids": ids})
    outcome = _call("read_metrics", "Show the CPU of these VMs today.", store, ctx, fake_ng, catalog, clock,
                    {"subject": {"selection_ref": _selection(store, ctx, clock, ids)}, "measure_ref": cpu,
                     "period": TODAY})
    assert outcome.ok, outcome.to_json()
    assert outcome.answer.summary["values"] == "avg"
    assert outcome.answer.summary[STATISTIC_ASSUMED] == ASSUMED
    assert {"kind": "assumed", "text": ASSUMED} in _badges(store, ctx, clock, fake_ng,
                                                           outcome.answer.refs_out.result_ref, cpu)


def test_a_whole_kind_without_a_statistic_is_read_and_the_average_is_said_as_assumed(store, ctx, fake_ng, catalog,
                                                                                      clock):
    _architecture(fake_ng)
    ids = ["vm-1", "vm-2"]
    _aggregate(fake_ng, ids, {"kind": "vm", "platforms": ["vmware"]})
    outcome = _call("read_metrics", "CPU of VMware VMs today", store, ctx, fake_ng, catalog, clock,
                    {"subject": {"scope": {"platform": "vmware", "kind": "vm"}}, "measure_ref": _cpu(store, ctx),
                     "period": TODAY})
    assert outcome.ok, outcome.to_json()
    assert outcome.answer.summary[STATISTIC_ASSUMED] == ASSUMED


def test_without_the_persons_sentence_a_read_that_names_no_statistic_says_the_average_stood_in(
        store, ctx, fake_ng, catalog, clock):
    obj = _object(store, ctx, "vm-1", "app01")
    cpu = _cpu(store, ctx)
    _aggregate(fake_ng, ["vm-1"], {"kind": "vm", "platforms": ["vmware"], "item_ids": ["vm-1"]})
    unsaid = _call("read_metrics", None, store, ctx, fake_ng, catalog, clock,
                   {"subject": {"object_ref": obj}, "measure_ref": cpu, "period": TODAY})
    assert unsaid.ok and unsaid.answer.summary[STATISTIC_ASSUMED] == ASSUMED
    # counterexample: a caller that names the statistic itself gets no note
    _aggregate(fake_ng, ["vm-1"], {"kind": "vm", "platforms": ["vmware"], "item_ids": ["vm-1"]})
    named = _call("read_metrics", None, store, ctx, fake_ng, catalog, clock,
                  {"subject": {"object_ref": obj}, "measure_ref": cpu, "period": TODAY, "values": "avg"})
    assert named.ok and STATISTIC_ASSUMED not in named.answer.summary


def test_a_ranking_keeps_its_order_words_and_carries_no_such_note(store, ctx, fake_ng, catalog, clock):
    first, second = _object(store, ctx, "vm-1", "app01"), _object(store, ctx, "vm-2", "app02")
    body_scope = {"kind": "vm", "platforms": ["vmware"], "item_ids": ["vm-1", "vm-2"]}
    items = [{"item_id": one, "label": one, "hw_type": "vmware", "subsystem": "vm", "contributed_key": "cpu_percent",
              "unit": "percent", "unit_shortcut": "%", "value": 40.0} for one in ("vm-1", "vm-2")]
    fake_ng.add("POST", AGGREGATE, body={"values": "avg", "metric": ["cpu_percent"], "scope": body_scope,
                                         "start": TODAY_MS, "end": SAMPLE_NOW_MS,
                                         "ordering": {"direction": "desc", "limit": 2 + TIE_LOOK}},
                response={"metadata": {"total": 2, "returned": 2, "interval": 1, "metric": ["cpu_percent"],
                                       "coverage": [{"platform": "vmware", "key": "cpu_percent", "items_count": 2}],
                                       "windows": [{"label": "custom", "start": TODAY_MS // 1000, "end": NOW_S}]},
                          "items": items})
    outcome = _call("read_metrics", "Which of app01 and app02 had the highest CPU today?", store, ctx, fake_ng,
                    catalog, clock, {"subject": {"object_refs": [first, second]}, "measure_ref": _cpu(store, ctx),
                                     "period": TODAY, "ordering": {"direction": "desc", "limit": 2}})
    assert outcome.ok and STATISTIC_ASSUMED not in outcome.answer.summary


@pytest.mark.parametrize("sentence, said", [
    ("What was the avreage CPU of app01 today?", ["avg"]),
    ("What was the averge CPU of app01 today?", ["avg"]),
    ("maximun CPU of app01 today", ["max"]),
    ("the paek of app01 today", ["max"]),
    ("the average CPU of app01 today", ["avg"]),
])
def test_a_statistic_word_with_one_slip_of_the_hand_is_read(sentence, said):
    assert statistics_in(sentence) == said


@pytest.mark.parametrize("sentence", [
    "Which VMs show memory leaks this week?",
    "the slowest disks today",
    "CPU of app01 today",
    "the peek of app01 today",
])
def test_counterexample_a_word_that_is_another_word_names_no_statistic(sentence):
    assert statistics_in(sentence) == []
