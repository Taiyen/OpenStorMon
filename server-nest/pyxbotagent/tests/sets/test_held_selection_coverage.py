"""A table answers for its actual complete members and the properties it visibly read."""

import pytest

from pyxbotagent.compose import ComposeEnv, compose_answer, coverage_gaps
from pyxbotagent.compose.evidence import evidence_parts
from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import Column, MeasureOrigin, MeasureRef
from pyxbotagent.testing import StaticCatalog


IDS = ["one", "two", "three"]


def env_for(ctx, store, clock, asked, *results):
    return ComposeEnv(ctx=ctx, store=store, ng=None, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                      asked=asked, fresh_results={one.ref for one in results})


def table(make_set, store, ctx, *, complete=True):
    source, _ = make_set(IDS)
    measures = []
    for key, label in [("core_slots", "CPU cores"), ("memory_bytes", "Memory")]:
        measure = MeasureRef(ref=store.allocate_ref(ctx, "p"), measure_kind="property", key=key, label=label,
                             grain=Grain(platform="nebula", kind="worker"), source="ng-metadata",
                             origin=MeasureOrigin(turn_seq=1, how="capabilities"))
        store.put_measure_ref(ctx, measure)
        measures.append(measure)
    selection, result = make_set(IDS, tool="read_table", complete=complete,
        args={"selection_ref": source.ref, "columns": [[one.ref] for one in measures]},
        rows=[{"item_id": one, "name": one, "platform": "nebula", "kind": "worker", "cores": 8,
               "memory": 4096} for one in IDS],
        columns=[Column(key="name", label="Name", kind="text"),
                 Column(key="cores", label="CPU cores", kind="number"),
                 Column(key="memory", label="Memory", kind="number")],
        summary={"count": 3, "row_kind": "object", "task_complete": True, "sources": [
            {"column": key, "measure_ref": measure.ref} for key, measure in zip(("cores", "memory"), measures)]})
    return selection, result


def test_complete_table_gives_the_held_selections_own_contents(make_set, store, ctx, clock):
    selection, result = table(make_set, store, ctx)
    env = env_for(ctx, store, clock, [{"form": "contents", "about": [selection.ref],
                                     "quantity": "workers with CPU cores and memory"}], result)
    composed = compose_answer([{"kind": "count", "result_refs": [result.ref]}], env)
    assert not composed.failed
    assert coverage_gaps(composed, env) == []


@pytest.mark.parametrize("damage", ["incomplete", "wrong_population", "hidden_column", "unread_column", "missing_column",
                                    "missing_row", "auxiliary", "auxiliary_properties"])
def test_contents_cannot_use_incomplete_other_or_missing_columns(make_set, store, ctx, clock, damage):
    selection, result = table(make_set, store, ctx, complete=damage != "incomplete")
    asked = selection
    if damage == "wrong_population":
        asked, _ = make_set(["different"])
    if damage == "unread_column":
        result.summary["task_complete"] = False
        result = store.put_result(ctx, result, store.read_result_data(ctx, result.ref))
    if damage == "missing_column":
        result.columns = [one for one in result.columns if one.key != "memory"]
        result.summary["sources"] = result.summary["sources"][:1]
        store.put_result(ctx, result, store.read_result_data(ctx, result.ref))
    if damage == "missing_row":
        data = store.read_result_data(ctx, result.ref)
        data["rows"] = data["rows"][:-1]
        store.put_result(ctx, result, data)
    refs = [result.ref]
    if damage in ("auxiliary", "auxiliary_properties"):
        _, other = make_set(["different"])
        if damage == "auxiliary_properties":
            _, result = make_set(IDS, tool="read_properties")
            refs = [result.ref]
        refs.insert(0, other.ref)
    env = env_for(ctx, store, clock, [{"form": "contents", "about": [asked.ref],
                                     "quantity": "CPU cores and memory"}], result)
    env.fresh_results.update(refs)
    composed = compose_answer([{"kind": "count", "result_refs": refs}], env)
    if damage == "hidden_column":
        composed.parts[0].config["columns"] = [one for one in composed.parts[0].config["columns"]
                                                if one["key"] != "memory"]
    assert coverage_gaps(composed, env)


def narrowed(call, make_set, fake_ng):
    source, _ = make_set(IDS, tool="read_properties", rows=[
        {"item_id": one, "name": one, "platform": "nebula", "kind": "worker",
         "properties": {"recovery_mode": {"value": "SIMPLE" if one != "three" else "FULL"}}} for one in IDS])
    fake_ng.add("POST", "exporter/configuration",
        body={"uuids": IDS, "typed": True, "properties": ["recovery_mode"]},
        response=[{"item_id": one, "label": one, "hw_type": "nebula", "subsystem": "worker",
                   "configuration": {"recovery_mode": {"value": "SIMPLE" if one != "three" else "FULL",
                                                         "label": "Recovery mode", "type": "string"}}}
                  for one in IDS])
    answer = call("narrow_selection", {"selection_ref": source.ref, "conditions": [
        {"key": "recovery_mode", "op": "eq", "value": "SIMPLE"}]})
    assert answer.ok, answer.to_json()
    return answer.answer.refs_out


def test_narrowed_table_keeps_its_read_configuration_evidence(call, make_set, fake_ng, store, ctx, clock):
    refs = narrowed(call, make_set, fake_ng)
    result = store.get_result(ctx, refs.result_ref)
    env = env_for(ctx, store, clock, [{"form": "which", "about": [refs.selection_ref],
                   "quantity": "workers in SIMPLE recovery", "evidence": "property"}], result)
    composed = compose_answer([{"kind": "count", "result_refs": [result.ref]}], env)
    assert not composed.failed
    assert "recovery_mode" in {one["key"] for one in composed.parts[0].config["columns"]}
    assert composed.parts[0].claim["count"] == 2
    assert store.get_selection(ctx, refs.selection_ref).item_ids == ["one", "two"]
    assert coverage_gaps(composed, env) == []


@pytest.mark.parametrize("damage", ["incomplete", "wrong_population", "hidden_column", "wrong_quantity",
                                    "column_axis", "count_only", "auxiliary", "missing_value", "no_property_condition"])
def test_derived_property_evidence_requires_its_own_visible_property_read(
        call, make_set, fake_ng, store, ctx, clock, damage):
    refs = narrowed(call, make_set, fake_ng)
    result = store.get_result(ctx, refs.result_ref)
    asked = refs.selection_ref
    quantity = "recovery"
    if damage == "incomplete":
        result.complete = False
    elif damage == "column_axis":
        result.recipe.args["conditions"][0]["axis"] = "column"
    elif damage == "wrong_quantity":
        quantity = "compatibility"
    elif damage == "wrong_population":
        other, _ = make_set(["different"])
        asked = other.ref
    if damage == "no_property_condition":
        result.recipe.args = {"selection_ref": refs.selection_ref, "name_contains": "one"}
    if damage == "missing_value":
        data = store.read_result_data(ctx, result.ref)
        data["rows"][0]["recovery_mode"] = None
        store.put_result(ctx, result, data)
    if damage in ("incomplete", "column_axis", "no_property_condition"):
        store.put_result(ctx, result, store.read_result_data(ctx, result.ref))
    env = env_for(ctx, store, clock, [{"form": "which", "about": [asked],
                                     "quantity": quantity, "evidence": "property"}], result)
    result_refs = [result.ref]
    if damage == "auxiliary":
        _, other = make_set(["different"])
        result_refs.insert(0, other.ref)
    env.fresh_results.update(result_refs)
    composed = compose_answer([{"kind": "count", "result_refs": result_refs}], env)
    if damage == "hidden_column":
        composed.parts[0].config["columns"] = [{"key": "name"}]
    elif damage == "count_only":
        composed.parts[0].block = "value"
    assert coverage_gaps(composed, env)
    if damage != "wrong_population":
        assert evidence_parts(env, env.asked[0], composed.parts) == []


@pytest.mark.parametrize("property_key,wanted", [("recovery_mode", "SIMPLE"), ("service_tier", "premium")])
def test_property_count_failure_gives_a_filter_repair_without_accepting_the_count(
        make_set, store, ctx, clock, property_key, wanted):
    from pyxbotagent.compose.review import fixable_failures

    selection, result = make_set(IDS, tool="read_properties", rows=[
        {"item_id": one, "name": one, "properties": {property_key: {"value": wanted}}} for one in IDS])
    env = env_for(ctx, store, clock, [{"form": "which", "about": [selection.ref],
                                     "quantity": property_key, "evidence": "property"}], result)
    composed = compose_answer([{"kind": "count", "result_refs": [result.ref], "property": property_key}], env)
    assert composed.failed
    hint = " ".join(fixable_failures(composed))
    assert "R-SOURCE" in hint
    assert "narrow_selection" in hint
    assert "conditions" in hint and "property key" in hint and "requested value" in hint
    assert "new result" in hint and "none_passed" in hint
    assert "unfiltered" in hint and "property draft" in hint
    assert wanted not in hint  # the repair does not invent or copy a predicate value


def test_unrelated_source_failure_does_not_suggest_property_filtering(make_set, store, ctx, clock):
    from pyxbotagent.compose.review import fixable_failures

    _, result = make_set(IDS, tool="read_series")
    env = env_for(ctx, store, clock, [], result)
    composed = compose_answer([{"kind": "count", "result_refs": [result.ref]}], env)
    assert composed.failed
    assert "narrow_selection" not in " ".join(fixable_failures(composed))


def test_filtered_property_evidence_keeps_the_original_population_in_asked(call, make_set, fake_ng, store, ctx, clock):
    refs = narrowed(call, make_set, fake_ng)
    result = store.get_result(ctx, refs.result_ref)
    original = result.recipe.args["selection_ref"]
    env = env_for(ctx, store, clock, [{"form": "which", "about": [original],
                   "quantity": "workers in SIMPLE recovery", "evidence": "property"}], result)
    composed = compose_answer([{"kind": "count", "result_refs": [result.ref]}], env)
    assert not composed.failed
    assert coverage_gaps(composed, env) == []
