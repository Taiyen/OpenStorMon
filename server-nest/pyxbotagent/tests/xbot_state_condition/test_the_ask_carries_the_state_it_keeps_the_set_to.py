"""The asked item carries the state the person kept the set to, and a count or list of the set is held to it."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.adapters import strict
from pyxbotagent.agent.prompt import COMPOSE_TOOL, tool_schemas
from pyxbotagent.compose import ComposeEnv, compose_answer
from pyxbotagent.compose.asked import asked_of, coverage_gaps
from pyxbotagent.core import schemas
from pyxbotagent.core.refs import (Filter, Freshness, GrainCount, Order, Recipe, Result, Selection, SelectionOrigin,
                                   Subject, pending_data)
from pyxbotagent.testing import SAMPLE_NOW_MS
from pyxbotagent.tools.registry import Registry


def _asked_item(source: dict[str, Any]) -> dict[str, Any]:
    asked = source["properties"]["asked"]
    return asked["items"]


def test_the_asked_item_takes_a_state_or_null_and_strict_mode_asks_for_it():
    source = tool_schemas(Registry(), [COMPOSE_TOOL])[0]["parameters"]
    assert _asked_item(source)["properties"]["in_state"]["type"] == ["string", "null"]
    assert _asked_item(source)["required"] == ["form", "about"]
    made = _asked_item(strict.variant(source))
    assert made["required"] == ["form", "about", "quantity", "evidence", "in_state"]
    for state in ("running", None):
        draft = {"claims": [{"kind": "count", "result_refs": ["r_1"]}], "language": "en",
                 "asked": [{"form": "count", "about": ["o_1"], "in_state": state}]}
        assert not schemas.errors(draft, schemas.tool_input_ref(COMPOSE_TOOL)), state


@pytest.mark.parametrize("given, kept", [("running", "running"), ("  powered   off ", "powered off"), ("", None),
                                         (None, None), ("--", None)])
def test_the_state_restated_is_kept_in_words_only(given, kept):
    [item] = asked_of([{"form": "count", "about": [], "in_state": given}])
    assert item.get("in_state") == kept


def _env(store, ctx, clock, fake_ng, signed_catalog, fresh: set[str], asked: list[dict[str, Any]]) -> ComposeEnv:
    return ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=signed_catalog,
                      fresh_results=fresh, asked=asked)


def _gaps(store, ctx, clock, fake_ng, signed_catalog, result_ref: str, asked: list[dict[str, Any]]):
    env = _env(store, ctx, clock, fake_ng, signed_catalog, {result_ref}, asked)
    composed = compose_answer([{"kind": "count", "result_refs": [result_ref]}], env)
    assert composed.verified == 1, [part.claim["text"] for part in composed.parts]
    return [gap for gap in coverage_gaps(composed, env) if gap.form == "in_state"]


def test_a_set_narrowed_by_its_platform_is_not_kept_to_the_state(run, vms_of, store, ctx, clock, fake_ng,
                                                                signed_catalog):
    narrowed = run("narrow_selection", {"selection_ref": vms_of("e-2"), "platforms": ["vmware"]}).answer
    [gap] = _gaps(store, ctx, clock, fake_ng, signed_catalog, narrowed.refs_out.result_ref,
                  [{"form": "count", "about": [narrowed.refs_out.selection_ref], "in_state": "running"}])
    assert "narrow s_2 with narrow_selection conditions for " in gap.told
    # one route for the kind, though NG keeps its state under two keys
    assert gap.told.count("{key: ") == 1
    assert "{key: 'power_state', op: 'eq', value: 'running'} (NG writes it as poweredOff, poweredOn)" in gap.told
    assert gap.said == "This counts every one, whatever its state; which of them are running was not read."


@pytest.mark.parametrize("key", ["power_state", "powerState"])
@pytest.mark.parametrize("value", ["running", "poweredOn"])
def test_a_set_narrowed_by_its_state_is_kept_to_it(run, vms_of, store, ctx, clock, fake_ng, signed_catalog, key,
                                                   value):
    narrowed = run("narrow_selection", {"selection_ref": vms_of("e-2"), "conditions": [
        {"key": key, "op": "eq", "value": value}]}).answer
    assert _gaps(store, ctx, clock, fake_ng, signed_catalog, narrowed.refs_out.result_ref,
                 [{"form": "count", "about": [narrowed.refs_out.selection_ref], "in_state": "running"}]) == []


@pytest.mark.parametrize("op,value", [("eq", "off"), ("neq", "running"), ("in", ["running", "off"])])
def test_a_different_state_or_a_union_is_not_a_running_count(run, vms_of, store, ctx, clock, fake_ng,
                                                           signed_catalog, op, value):
    narrowed = run("narrow_selection", {"selection_ref": vms_of("e-2"), "conditions": [
        {"key": "power_state", "op": op, "value": value}]}).answer
    assert _gaps(store, ctx, clock, fake_ng, signed_catalog, narrowed.refs_out.result_ref,
                 [{"form": "count", "about": [narrowed.refs_out.selection_ref], "in_state": "running"}])


@pytest.mark.parametrize("item", [{"form": "yes_no", "about": ["s_1"], "in_state": "running"},
                                  {"form": "count", "about": ["s_1"]}])
def test_a_form_that_is_no_count_or_list_or_an_ask_without_a_state_is_not_held_to_one(
        run, vms_of, store, ctx, clock, fake_ng, signed_catalog, item):
    vms_of("e-2")
    assert _gaps(store, ctx, clock, fake_ng, signed_catalog, "r_1", [item]) == []


def _listed(store, ctx, platform: str, kind: str, filters: list[Filter]) -> str:
    """Two objects of one kind as a listing narrowed by `filters` leaves them; answers its r_ ref."""
    ids = [f"{kind}-1", f"{kind}-2"]
    result_ref, selection_ref = store.allocate_ref(ctx, "r"), store.allocate_ref(ctx, "s")
    recipe = Recipe(tool="list_objects", args={"scope": {"platform": platform, "kind": kind}}, window=None,
                    period_asked=None)
    store.put_result(ctx, Result(ref=result_ref, tool="list_objects", recipe=recipe,
                                 subject=Subject(selection_ref=selection_ref), shape="rows", row_count=2,
                                 complete=True, freshness=Freshness(read_at=SAMPLE_NOW_MS),
                                 data=pending_data(SAMPLE_NOW_MS), created_at=SAMPLE_NOW_MS),
                     {"rows": [{"item_id": one, "label": one, "hw_type": platform, "subsystem": kind}
                               for one in ids]})
    store.put_selection(ctx, Selection(ref=selection_ref, recipe=recipe, item_ids=ids, filters=filters,
                                       grains=[GrainCount(platform=platform, kind=kind, count=2)],
                                       order=Order(by="name", direction="asc", label="by name"), complete=True,
                                       total_count=2, origin=SelectionOrigin(turn_seq=1, operation="tool"),
                                       result_ref=result_ref, created_at=SAMPLE_NOW_MS))
    return result_ref


def _pods(store, ctx, filters: list[Filter]) -> str:
    """Pods, a kind the catalog keeps no state words for."""
    return _listed(store, ctx, "kubernetes", "pod", filters)


def _vms_listed(store, ctx, filters: list[Filter]) -> str:
    return _listed(store, ctx, "vmware", "vm", filters)


@pytest.mark.parametrize("filters", [[], [Filter(key="status", op="eq", value="Running", source="narrow")]])
def test_a_kind_without_state_words_is_not_held_to_a_state(store, ctx, clock, fake_ng, signed_catalog, labelled,
                                                           filters):
    asked = [{"form": "count", "about": [], "in_state": "running"}]
    assert _gaps(store, ctx, clock, fake_ng, signed_catalog, _pods(store, ctx, filters), asked) == []


def test_a_state_the_state_words_do_not_read_is_not_held_to_one(store, ctx, clock, fake_ng, signed_catalog, labelled):
    # 'in error' is NG's health, which no configuration property narrows
    asked = [{"form": "count", "about": [], "in_state": "in error"}]
    assert _gaps(store, ctx, clock, fake_ng, signed_catalog, _vms_listed(store, ctx, []), asked) == []


@pytest.mark.parametrize("key", ["power_state", "powerState"])
@pytest.mark.parametrize("value, kept", [("poweredOn", True), ("running", False)])
def test_a_listing_condition_keeps_a_state_only_by_the_value_ng_writes(store, ctx, clock, fake_ng, signed_catalog,
                                                                       labelled, key, value, kept):
    # a listing sends its word to NG as written, so only NG's own value keeps the set to the state
    result = _vms_listed(store, ctx, [Filter(key=key, op="eq", value=value, source="user")])
    gaps = _gaps(store, ctx, clock, fake_ng, signed_catalog, result,
                 [{"form": "count", "about": [], "in_state": "running"}])
    assert (gaps == []) is kept


@pytest.mark.parametrize("key", ["power_state", "powerState"])
def test_a_table_of_each_ones_state_does_not_answer_the_requested_filtered_count(run, vms_of, estate, store, ctx, clock, fake_ng,
                                                                     signed_catalog, key):
    selection = vms_of("e-2")
    estate.definitions("vmware", "vm")
    read = run("read_properties", {"subject": {"selection_ref": selection}, "properties": [key]})
    assert read.answer is not None, read.to_json()
    fresh = {"r_1", read.answer.refs_out.result_ref}
    env = _env(store, ctx, clock, fake_ng, signed_catalog, fresh, [{"form": "count", "about": [selection],
                                                                    "in_state": "running"}])
    composed = compose_answer([{"kind": "count", "result_refs": ["r_1"]},
                               {"kind": "property", "result_refs": [read.answer.refs_out.result_ref]}], env)
    assert composed.verified == 2, [part.claim["text"] for part in composed.parts]
    assert [gap for gap in coverage_gaps(composed, env) if gap.form == "in_state"]


def test_a_narrowing_of_a_hosts_vms_still_answers_for_the_host(run, vms_of, store, ctx, clock, fake_ng,
                                                               signed_catalog):
    narrowed = run("narrow_selection", {"selection_ref": vms_of("e-2"), "platforms": ["vmware"]}).answer
    env = _env(store, ctx, clock, fake_ng, signed_catalog, {narrowed.refs_out.result_ref},
               [{"form": "which", "about": ["o_1"]}])
    composed = compose_answer([{"kind": "count", "result_refs": [narrowed.refs_out.result_ref]}], env)
    assert composed.verified == 1 and coverage_gaps(composed, env) == []
