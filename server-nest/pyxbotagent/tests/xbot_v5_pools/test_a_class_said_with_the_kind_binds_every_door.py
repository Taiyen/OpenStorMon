"""A kind sent alone is put right to the class the person said it with, in every reading door, whatever the sentence."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.core.errors import RETRY_WITH, Refusal
from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef
from pyxbotagent.tools import measure

from .conftest import POOLS, classes_of

LIST = "Give me a list of all storage pools with capacity (total, used, free)"
TOP5 = "Show me the top 5 storage pools by total capacity"
HAVE = "How many storage pools do we have?"
BARE = "How many storage pools are there?"
SAID = [LIST, TOP5, HAVE, BARE, "list the storage pools", "Which storage pools are over 80% full? Show the top 5."]
LATEST = {"kind": "latest"}
PUT_RIGHT_SAYS = "The kind also exists outside the class named in the question."
#: Sentences that do not bind the pools to one class: no sentence, no class word, globals, exclusions, compounds.
UNBOUND = [None, "How many pools are there?", "Show me the top 5 pools by total capacity",
           "List storage volumes; how many pools are there across all classes?",
           "Count pools across all classes, including storage.", "Count all pools except storage pools.",
           "Show storage. How many pools are there in total?",
           "How many storage pools are there, and how many pools in total?"]
PLATFORM_SAID = ["List the NetApp storage pools", "Give me a list of Nutanix storage pools with capacity"]


def _capacity(store, ctx) -> str:
    held = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric",
                      grain=Grain(class_="storage", platform="netapp", kind="pool"), key="capacity_total",
                      unit="bytes", label="Total", shortcut="B", source="ng-metadata",
                      origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    store.put_measure_ref(ctx, held)
    return held.ref


def _setting(store, ctx) -> str:
    held = MeasureRef(ref=store.allocate_ref(ctx, "p"), measure_kind="property",
                      grain=Grain(class_="storage", platform="netapp", kind="pool"), key="raid_type",
                      label="RAID type", source="ng-metadata", origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    store.put_measure_ref(ctx, held)
    return held.ref


def _put_right(outcome) -> dict[str, Any]:
    assert outcome.refusal_code == "unknown_scope_value", outcome.to_json()
    assert outcome.refusal.message == PUT_RIGHT_SAYS
    return outcome.refusal.detail[RETRY_WITH]


@pytest.mark.parametrize("sentence", SAID)
def test_a_listing_of_the_kind_alone_is_put_right_to_the_class_said_and_holds_only_it(run, meta, pools, sentence):
    retry = _put_right(run("list_objects", {"scope": {"kind": "pool"}}, sentence=sentence))
    assert retry == {"scope": POOLS}
    assert not pools.posted()
    listed = run("list_objects", retry, sentence=sentence)
    assert listed.answer.summary["by_platform"] == {"eseries": 1, "netapp": 1}
    assert classes_of(listed.answer.rows) == {"storage"}


def test_the_listing_of_the_live_trace_is_put_right_with_count_only_kept(run, meta, pools):
    retry = _put_right(run("list_objects", {"scope": {"kind": "pool"}, "count_only": False}, sentence=TOP5))
    assert retry == {"scope": POOLS, "count_only": False}


@pytest.mark.parametrize("sentence", [HAVE, LIST])
def test_a_count_of_the_kind_alone_counts_only_the_class_said(run, meta, pools, sentence):
    args = {"scope": {"kind": "pool"}, "operation": "count", "language": "en", "asked": [{"form": "count",
                                                                                           "about": []}]}
    retry = _put_right(run("aggregate_objects", args, sentence=sentence))
    assert retry["scope"] == POOLS
    counted = run("aggregate_objects", retry, sentence=sentence)
    assert counted.answer.summary["count"] == 2, counted.to_json()


def test_the_capacity_table_of_the_kind_alone_is_put_right_before_anything_is_read(run, meta, pools):
    args = {"scope": {"kind": "pool"}, "columns": ["total"], "period": LATEST, "values": "last"}
    retry = _put_right(run("read_capacity_table", args, sentence=TOP5))
    assert retry == {**args, "scope": POOLS}
    assert not pools.posted()


@pytest.mark.parametrize("tool, extra", [
    ("read_metrics", {"period": LATEST, "ordering": {"direction": "desc", "limit": 5}}),
    ("read_metrics", {"period": LATEST, "ordering": {"direction": "asc", "limit": 1}}),
    ("distribution", {"period": LATEST}),
    ("read_series", {"period": LATEST}),
])
def test_the_measurement_door_puts_the_kind_alone_right_to_the_class_said(run, meta, pools, store, ctx, tool,
                                                                          extra):
    args = {"subject": {"scope": {"kind": "pool"}}, "measure_ref": _capacity(store, ctx), **extra}
    retry = _put_right(run(tool, args, sentence=TOP5))
    assert retry == {**args, "subject": {"scope": POOLS}}
    assert not pools.posted()


@pytest.mark.parametrize("tool, args", [
    ("read_properties", lambda store, ctx: {"property_refs": [_setting(store, ctx)]}),
    ("capacity_forecast", lambda store, ctx: {"within_days": 30}),
], ids=["read_properties", "capacity_forecast"])
def test_the_other_reading_doors_put_the_kind_alone_right_to_the_class_said(run, meta, pools, store, ctx, tool, args):
    args = args(store, ctx)
    retry = _put_right(run(tool, {"subject": {"scope": {"kind": "pool"}}, **args}, sentence=LIST))
    assert retry == {"subject": {"scope": POOLS}, **args}
    assert not pools.posted()


@pytest.mark.parametrize("sentence", UNBOUND)
def test_counterexample_a_sentence_that_does_not_bind_the_kind_to_one_class_reads_every_class(run, meta, pools,
                                                                                              at, store, sentence):
    listed = run("list_objects", {"scope": {"kind": "pool"}}, sentence=sentence)
    assert listed.ok, listed.to_json()
    assert listed.answer.summary["by_platform"] == {"eseries": 1, "netapp": 1, "xenserver": 1}
    scope = measure._scope_of(at(sentence), store, {"kind": "pool"})
    assert (scope.kind, scope.class_, scope.platforms) == ("pool", None, ())


@pytest.mark.parametrize("scope, platforms", [(POOLS, ()), ({"kind": "pool", "platform": "netapp"}, ("netapp",)),
                                              ({"kind": "pool", "platforms": ["eseries", "xenserver"]},
                                               ("eseries", "xenserver"))])
def test_counterexample_a_scope_that_names_a_class_or_platform_stays_as_sent(at, meta, store, scope, platforms):
    held = measure._scope_of(at(TOP5), store, scope)
    assert (held.kind, held.platforms) == ("pool", platforms)


def test_counterexample_the_measurement_door_without_a_sentence_reads_every_class(at, meta, store):
    assert measure._scope_of(at(None), store, {"kind": "pool"}).class_ is None


@pytest.mark.parametrize("sentence", PLATFORM_SAID)
def test_counterexample_a_platform_said_beside_the_class_word_is_not_bound_by_the_class(run, meta, pools, at, store,
                                                                                       sentence):
    outcome = run("list_objects", {"scope": {"kind": "pool"}}, sentence=sentence)
    assert not (outcome.refusal is not None and outcome.refusal.message == PUT_RIGHT_SAYS), outcome.to_json()
    try:
        measure._scope_of(at(sentence), store, {"kind": "pool"})
    except Refusal as exc:
        assert exc.message != PUT_RIGHT_SAYS
