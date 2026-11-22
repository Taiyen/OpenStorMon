"""Only admitted property-qualified counts lock the original task for execution."""
from copy import deepcopy
import pytest
from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.tools.aggregate import AggregateTask, matches_ask
from tests.xbot_aggregate.test_aggregate import AggregateWorld, SCOPE, args, chat
from tests.xbot_aggregate.test_execution_lock import loops

WORKERS = {**SCOPE, "kind": "worker"}
FILTER = [{"key": "power_state", "op": "eq", "value": "standby"}]

def task_for(quantity="standby workers", *, selection=False):
    task = args("count", scope=WORKERS, conditions=deepcopy(FILTER))
    task["asked"] = [{"form": "count", "about": [], "quantity": quantity, "evidence": "property"}]
    if selection:
        task.pop("scope")
        task["selection_ref"] = "s_1"
        task["asked"][0]["about"] = ["s_1"]
    return task

@pytest.mark.parametrize("quantity", ["standby workers", "workers with power state standby", "workers"])
def test_complete_literal_property_count_quantity_is_admitted(quantity):
    task = task_for(quantity)
    assert matches_ask(task["asked"][0], task, kind_labels={("vmware", "worker"): "Workers"})

@pytest.mark.parametrize("quantity", ["not standby workers", "offline workers", "standby hosts",
                                      "workers with power standby", "stand workers", "standby workers CPU"])
def test_unexplained_or_partial_quantity_is_not_admitted(quantity):
    task = task_for(quantity)
    assert not matches_ask(task["asked"][0], task, kind_labels={("vmware", "worker"): "Workers"})

@pytest.mark.parametrize("change", ["no_filter", "metric_axis", "comparison"])
def test_property_modifier_needs_its_actual_equality_predicate(change):
    task = task_for()
    if change == "no_filter":
        task.pop("conditions")
    elif change == "metric_axis":
        task["conditions"][0]["axis"] = "metric"
    else:
        task["conditions"][0]["op"] = "ne"
    assert not matches_ask(task["asked"][0], task, kind_labels={("vmware", "worker"): "Workers"})

@pytest.mark.parametrize("selection", [False, True])
@pytest.mark.parametrize("value,expected", [("standby", 2), ("unassigned", 0)])
def test_real_runner_executes_and_displays_property_predicate(runtime, loops, selection, value, expected):
    task = task_for(f"{value} workers", selection=selection)
    task["conditions"][0]["value"] = value
    world = AggregateWorld(kind="worker", states=("standby", "offline", "standby"))
    steps = [tool_calls(("list_objects", {"scope": WORKERS}))] if selection else [tool_calls(("platforms", {}))]
    steps.append(tool_calls(("aggregate_objects", task)))
    message, model = chat(runtime, world, f"How many {value} workers do we have?", steps)
    assert len(model.requests) == len(steps), message
    claims = [one for one in message["claims"] if one["kind"] in ("count", "none_passed")]
    assert len(claims) == 1 and claims[0]["verification"]["passed"], message
    if expected:
        assert claims[0]["count"] == expected
    else:
        assert claims[0]["kind"] == "none_passed"
    assert value in claims[0]["text"].lower(), message
    assert "power" in claims[0]["text"].lower(), message
    assert loops[0][1].task_plans[0] == AggregateTask.of(task).to_json()

def test_schema_valid_rejected_attempt_does_not_commit_an_execution_obligation(runtime, loops):
    task = task_for("unrelated hosts")
    message, _model = chat(runtime, AggregateWorld(kind="worker"), "Count standby workers", [
        tool_calls(("aggregate_objects", task)), tool_calls(),
    ])
    assert any("does not match" in step["summary"] for step in message["trace"]), message
    assert loops[0][1].task_asked is None
    assert loops[0][1].task_constraints == {}
    assert loops[0][1].task_plans == {}

def test_rejected_attempt_can_be_repaired_then_only_the_executed_predicate_answers(runtime, loops):
    rejected = task_for("unknown workers", selection=True)
    accepted = task_for(selection=True)
    world = AggregateWorld(kind="worker", states=("standby", "offline", "standby"))
    message, _model = chat(runtime, world, "How many standby workers?", [
        tool_calls(("list_objects", {"scope": WORKERS})),
        tool_calls(("aggregate_objects", rejected)),
        tool_calls(("aggregate_objects", accepted)),
        tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": ["r_3"]}],
                                      "asked": accepted["asked"], "language": "en"})),
    ])
    claims = [one for one in message["claims"] if one["kind"] == "count"]
    assert len(claims) == 1 and claims[0]["count"] == 2, message
    assert loops[0][1].task_constraints == {0: AggregateTask.of(accepted).to_json()}
    assert loops[0][1].task_plans == {0: AggregateTask.of(accepted).to_json()}


def unit_world():
    from tools.offline_pilot import item
    world = AggregateWorld(kind="unit", states=("standby", "offline", "standby"))
    world.items.append(item("shelf", "rack_vendor", "shelf", class_="unit"))
    world._queues.clear()
    world.metadata()
    return world


def test_count_keeps_the_primary_listings_explained_kind_through_its_subset(runtime):
    task = task_for("standby units", selection=True)
    task["asked"][0]["about"] = ["s_2"]
    task["selection_ref"] = "s_2"
    scope = {**WORKERS, "kind": "unit"}
    message, _model = chat(runtime, unit_world(), "How many standby units do we have?", [
        tool_calls(("list_objects", {"scope": scope})),
        tool_calls(("narrow_selection", {"selection_ref": "s_1", "conditions": FILTER})),
        tool_calls(("aggregate_objects", task)),
    ])
    assert any(one["kind"] == "count" and one["count"] == 2 and one["verification"]["passed"]
               for one in message["claims"]), message
    badges = [badge for block in message["blocks"] for badge in block.get("badges", [])]
    assert any(one["kind"] == "note" and "kind only" in one["text"] for one in badges), message
    assert not any(one["kind"] == "partial" for one in badges), message


@pytest.mark.parametrize("damage", ["union", "incomplete", "outside_member", "missing_note"])
def test_count_does_not_borrow_an_unproved_original_scope_explanation(ctx, store, clock, damage):
    from pyxbotagent.catalog import load_catalog
    from pyxbotagent.core.parts import SET_NOTE
    from pyxbotagent.testing import tool_ctx
    from pyxbotagent.tools.registry import call_tool
    world = unit_world()
    tctx = tool_ctx(call=ctx, clock=clock, catalog=load_catalog(), sentence="How many standby units?")
    scope = {**WORKERS, "kind": "unit"}
    listed = call_tool("list_objects", tctx, store, world, {"scope": scope})
    assert listed.ok and listed.answer.summary.get("also_reads_as"), listed.to_json()
    narrowed = call_tool("narrow_selection", tctx, store, world,
                         {"selection_ref": listed.answer.refs_out.selection_ref, "conditions": FILTER})
    assert narrowed.ok, narrowed.to_json()
    original = store.get_selection(ctx, listed.answer.refs_out.selection_ref)
    selected = store.get_selection(ctx, narrowed.answer.refs_out.selection_ref)
    source = store.get_result(ctx, original.result_ref)
    if damage == "union":
        selected.recipe.tool = "combine_selections"
        selected.recipe.args = {"op": "union", "a": original.ref, "b": original.ref}
        store.put_selection(ctx, selected)
    elif damage == "incomplete":
        original.complete = False
        store.put_selection(ctx, original)
    elif damage == "outside_member":
        original.item_ids = original.item_ids[1:]
        original.total_count = len(original.item_ids)
        store.put_selection(ctx, original)
    else:
        source.summary.pop(SET_NOTE)
        store.put_result(ctx, source, store.read_result_data(ctx, source.ref))
    task = {"operation": "count", "selection_ref": selected.ref, "language": "en"}
    counted = call_tool("aggregate_objects", tctx, store, world, task)
    assert counted.ok, counted.to_json()
    assert "also_reads_as" not in counted.answer.summary
    assert SET_NOTE not in counted.answer.summary


def test_held_declaration_does_not_gain_an_unrelated_obligation_when_asked_is_omitted(runtime, loops):
    task = task_for(selection=True)
    unrelated = args("sum", quantity="CPU threads", scope=WORKERS)
    unrelated.pop("asked")
    message, _model = chat(runtime, AggregateWorld(kind="worker", states=("standby", "offline", "standby")),
                          "How many standby workers?", [
        tool_calls(("list_objects", {"scope": WORKERS})),
        # A second call in this batch leaves final composition to the model.
        tool_calls(("aggregate_objects", task), ("platforms", {})),
        tool_calls(("aggregate_objects", unrelated)),
        tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": ["r_3"]}],
                                      "asked": task["asked"], "language": "en"})),
    ])
    assert any(one["kind"] == "count" and one["count"] == 2 for one in message["claims"]), message
    assert loops[0][1].task_constraints == {0: AggregateTask.of(task).to_json()}
    assert loops[0][1].task_plans == {0: AggregateTask.of(task).to_json()}


@pytest.mark.parametrize("value,written,expected", [
    (-1, "1", False), (-1, "-1", True), (1, "-1", False), (1, "+1", False),
    ("+1", "1", False), ("+1", "+1", True), ("-1.25", "1.25", False),
    ("-1.25", "-1.25", True), (1.25, "1-25", False), (1.25, "1.25", True),
    ("v1.2", "v1-2", False), ("v1.2", "v1.2", True), (1, "−1", False),
])
def test_property_value_keeps_its_literal_sign_and_punctuation(value, written, expected):
    task = task_for(f"workers with retries {written}")
    task["conditions"] = [{"key": "retries", "op": "eq", "value": value}]
    assert matches_ask(task["asked"][0], task, kind_labels={("vmware", "worker"): "Workers"}) is expected


def test_value_in_the_kind_label_cannot_prove_a_different_literal_in_the_modifier():
    task = task_for("v1.2 workers with release v1-2")
    task["conditions"] = [{"key": "release", "op": "eq", "value": "v1.2"}]
    assert not matches_ask(task["asked"][0], task, kind_labels={("vmware", "worker"): "v1.2 Workers"})


@pytest.mark.parametrize("quantity,expected", [
    ("workers with status scratch with pool standby", False),
    ("workers with status scratch", False),
    ("standby workers", True),
])
def test_quantity_cannot_exchange_keys_and_values_between_conditions(quantity, expected):
    task = task_for(quantity)
    task["conditions"] = [{"key": "status", "op": "eq", "value": "standby"},
                          {"key": "pool", "op": "eq", "value": "scratch"}]
    assert matches_ask(task["asked"][0], task, kind_labels={("vmware", "worker"): "Workers"}) is expected


@pytest.mark.parametrize("value,state,expected", [(-1, "1", False), (1, "-1", False),
                                               (-1, "-1", True), (1, "1", True)])
def test_explicit_state_keeps_the_sign_even_for_a_kind_only_quantity(value, state, expected):
    task = task_for("workers")
    task["asked"][0]["in_state"] = state
    task["conditions"] = [{"key": "retries", "op": "eq", "value": value}]
    assert matches_ask(task["asked"][0], task, kind_labels={("vmware", "worker"): "Workers"}) is expected
