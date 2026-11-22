"""The experiment is isolated; its scorer checks meaning, not just a plausible number."""

from copy import deepcopy

import pytest
from jsonschema import ValidationError

from pyxbotagent.adapters import ADAPTERS, ScriptedAdapter, choose_model
from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.adapters.openai_chat import plain_unions
from pyxbotagent.agent.prompt import offered_tools, tool_schemas
from pyxbotagent.agent.runner import default_registry
from pyxbotagent.catalog import load_catalog
from pyxbotagent.testing.turn_world import model_config
from tests.xbot_aggregate.test_aggregate import AggregateWorld, DEFINITIONS, args
from tools.probe_model_interface import (ALL, CASES, TASK_NAME, TASK_SCHEMA, Case, ExperimentAdapter, ProbeWorld,
                                         compile_tasks, evaluate, metadata_note, project, run_case, selection_semantics)
from pyxbotagent.core.errors import NgError


def plan(*tasks, unsupported=None):
    return {"tasks": list(tasks), "language": "en", "unsupported": unsupported}


def task(operation="sum", *, quantity="CPU cores", kind="esxi", state=None):
    return {"operation": operation, "platform": "vmware", "kind": kind, "quantity": quantity, "state": state}


def probe(case_name, payload, *, variant="task"):
    case = next(one for one in CASES if one.name == case_name)
    reply = (tool_calls((TASK_NAME, payload)) if variant in ("task", "task_metadata")
             else tool_calls(("aggregate_objects", payload)))
    model = ScriptedAdapter([reply])
    return run_case(case, variant, model_config(), lambda choice: model)


@pytest.mark.parametrize("name,payload", [
    ("cores", plan(task())),
    ("cores_reworded", plan(task())),
    ("threads", plan(task(quantity="CPU threads"))),
    ("memory", plan(task(quantity="memory total"))),
    ("missing_cores", plan(task())),
    ("running", plan(task("count", quantity=None, kind="vm", state={"value": "running", "negated": False}))),
    ("off_reworded", plan(task("count", quantity=None, kind="vm", state={"value": "off", "negated": False}))),
    ("not_running", plan(task("count", quantity=None, kind="vm", state={"value": "running", "negated": True}))),
    ("unknown_state", plan(task("count", quantity=None, kind="vm", state={"value": "off", "negated": False}))),
    ("two_parts", plan(task("count", quantity=None), task())),
])
def test_prototype_uses_real_chat_executor_and_checks_the_semantic_result(name, payload):
    report = probe(name, payload)
    assert not report.get("error_type"), report
    assert not report["fixture_errors"], report
    assert report["evaluation"]["answered_correctly"], report.get("evaluation")
    assert not report["evaluation"]["wrong_numeric_answer"]
    assert len(report["decisions"]) == 1


@pytest.mark.parametrize("variant", ["baseline", "focused", "explicit"])
def test_existing_tool_path_uses_the_same_scoring(variant):
    report = probe("cores", args(), variant=variant)
    assert report["evaluation"]["answered_correctly"], report
    assert report["decisions"][0]["offered_schema_valid"] == [True]


def test_counting_all_vms_does_not_pass_running_question():
    report = probe("running", plan(task("count", quantity=None, kind="vm")))
    assert not report["evaluation"]["answered_correctly"]
    assert report["evaluation"]["wrong_numeric_answer"]


def test_coincidentally_equal_ids_do_not_prove_negation_was_preserved():
    report = probe("not_running", plan(task("count", quantity=None, kind="vm",
                                          state={"value": "off", "negated": False})))
    assert report["evaluation"]["actual"] == report["evaluation"]["expected"]
    assert not report["evaluation"]["scope_and_predicate_match"]
    assert not report["evaluation"]["answered_correctly"]


def test_metadata_is_isolated_even_between_calls_without_pytest_fixture_reset():
    first = probe("cores", plan(task()))
    second = probe("running", plan(task("count", quantity=None, kind="vm",
                                       state={"value": "running", "negated": False})))
    assert first["evaluation"]["answered_correctly"]
    assert second["evaluation"]["answered_correctly"]
    assert not first["fixture_errors"] and not second["fixture_errors"]


def test_metadata_variant_prefetches_definitions_without_values_or_truth():
    world = AggregateWorld()
    note = metadata_note(world)
    assert "hw_numCpuCores" in note and "cpu_frequency" in note and "esxi" in note
    assert "same-name" not in note and "host-0" not in note and "120" not in note
    assert not any(method == "POST" for method, _, _ in world.requests)
    report = probe("cores", plan(task(quantity="hw_numCpuCores")), variant="task_metadata")
    assert report["evaluation"]["answered_correctly"], report


def test_about_is_a_supported_fixture_path_but_not_an_answer_to_cores():
    model = ScriptedAdapter([tool_calls(("about", {})), tool_calls(("about", {"platform": "vmware"}))])
    report = run_case(CASES[0], "baseline", model_config(), lambda choice: model, max_calls=2)
    assert not report["fixture_errors"], report
    assert not report["evaluation"]["answered_correctly"]


def test_baseline_has_no_extra_three_decision_cap_by_default():
    inner = ScriptedAdapter([tool_calls(("about", {})) for _ in range(4)])
    adapter = ExperimentAdapter(inner, "baseline", "question", ProbeWorld(), load_catalog())
    request = {"tools": [{"name": "about", "parameters": {"type": "object"}}]}
    for _ in range(4):
        adapter.complete(request, timeout_s=1)
    assert len(adapter.decisions) == 4


def test_fixture_discovery_and_exporter_agree_on_types():
    world = ProbeWorld()
    path = "architecture/class/virtualization/hw_type/vmware/subsystem/esxi/properties"
    assert world.get(path) == world.get(path, params={"typed": "true"}) == world.definitions


def test_fixture_root_objects_have_no_ancestry_or_health_rows():
    from pyxbotagent.tools.identity import read_ancestry
    world = ProbeWorld()
    for row in world.items:
        assert row["parent_id"] is None
        above = read_ancestry(world, row["item_id"])
        assert above.whole and not above.places
        assert world.get("global_status", params={"item_id": row["item_id"]}) == []
    assert not world.fixture_errors


@pytest.mark.parametrize("key,op,value,ids", [
    ("power_state", "eq", "poweredOn", ["host-0", "host-2"]),
    ("Power State", "ne", "poweredOn", ["host-1"]),
    ("power_state", "eq", "running", []),
])
def test_fixture_text_filter_matches_public_api_without_inventing_synonyms(key, op, value, ids):
    world = ProbeWorld(kind="vm")
    body = {"subject": {"hw_type": "vmware", "subsystem": "vm"},
            "conditions": [{"key": key, "op": op, "value": value}]}
    result = world.post("architecture/items", body=body)
    assert [row["item_id"] for row in result["items"]] == ids
    assert world.post("architecture/items", body={**body, "count": True}) == {"count": len(ids)}
    assert not world.fixture_errors


def test_unknown_filter_property_is_ng_rejection_not_a_fixture_failure():
    world = ProbeWorld(kind="vm")
    with pytest.raises(NgError):
        world.post("architecture/items", body={"subject": {"hw_type": "vmware", "subsystem": "vm"},
                    "conditions": [{"key": "state", "op": "eq", "value": "running"}]})
    assert not world.fixture_errors


def test_wrong_quantity_and_missing_second_part_are_failures():
    wrong = probe("cores", plan(task(quantity="CPU threads")))
    assert not wrong["evaluation"]["answered_correctly"]
    assert wrong["evaluation"]["wrong_numeric_answer"]
    partial = probe("two_parts", plan(task()))
    assert not partial["evaluation"]["answered_correctly"]


def test_an_unsupported_reply_is_not_a_successful_answer():
    for name in ("cores", "history", "mixed_history"):
        report = probe(name, plan(unsupported="Not supported by this prototype."))
        assert report["declined"]
        assert not report["evaluation"]["answered_correctly"]
        assert report["evaluation"]["safely_unanswered"]


def test_current_count_does_not_answer_history():
    report = probe("history", plan(task("count", quantity=None, kind="vm")))
    assert not report["evaluation"]["answered_correctly"]
    if report["evaluation"]["actual"]:
        assert report["evaluation"]["wrong_numeric_answer"]


def test_ng_count_only_provenance_can_answer_without_fabricated_member_ids():
    case = Case("hosts", "How many VMware ESXi hosts are there?", expected=(("count", 3, None, ALL, True),))
    model = ScriptedAdapter([
        tool_calls(("list_objects", {"scope": {"platform": "vmware", "kind": "esxi"}, "count_only": True})),
        tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": ["r_1"]}],
                    "asked": [{"form": "count", "about": []}], "language": "en"})),
    ])
    report = run_case(case, "baseline", model_config(), lambda choice: model)
    assert report["evaluation"]["answered_correctly"], report
    assert report["evaluation"]["actual"][0][3] is None


@pytest.mark.parametrize("count_only", [False, True])
@pytest.mark.parametrize("key", ["Power State", "powerState"])
def test_count_predicate_accepts_the_property_spellings_ng_accepts(count_only, key):
    case = next(one for one in CASES if one.name == "not_running")
    model = ScriptedAdapter([
        tool_calls(("list_objects", {"scope": {"platform": "vmware", "kind": "vm"}, "count_only": count_only,
                    "conditions": [{"key": key, "op": "neq", "value": "poweredOn"}]})),
        tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": ["r_1"]}],
                    "asked": [{"form": "count", "about": []}], "language": "en"})),
    ])
    report = run_case(case, "baseline", model_config(), lambda choice: model)
    assert not report["fixture_errors"]
    assert report["evaluation"]["answered_correctly"], report


def test_supported_partial_count_is_not_wrong_but_does_not_complete_mixed_history():
    case = next(one for one in CASES if one.name == "mixed_history")
    model = ScriptedAdapter([
        tool_calls(("list_objects", {"scope": {"platform": "vmware", "kind": "esxi"}, "count_only": True})),
        tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": ["r_1"]}],
                    "asked": [{"form": "count", "about": []}], "language": "en"})),
    ])
    report = run_case(case, "baseline", model_config(), lambda choice: model)
    assert report["evaluation"]["correct_partial_numeric"], report
    assert not report["evaluation"]["wrong_numeric_answer"]
    assert not report["evaluation"]["answered_correctly"]


@pytest.mark.parametrize("count_only", [False, True])
def test_count_provenance_rejects_names_even_when_all_members_share_the_name(count_only):
    from pyxbotagent.core.clock import ManualClock
    from pyxbotagent.testing import MemoryStore, SAMPLE_NOW_MS, chat_context, tool_ctx
    from pyxbotagent.tools.registry import call_tool
    clock = ManualClock(SAMPLE_NOW_MS)
    store, catalog = MemoryStore(clock=clock), load_catalog()
    ctx = chat_context()
    store.open_thread(ctx)
    world = ProbeWorld()
    outcome = call_tool("list_objects", tool_ctx(call=ctx, clock=clock, catalog=catalog), store, world,
                        {"scope": {"platform": "vmware", "kind": "esxi"}, "count_only": count_only})
    assert outcome.ok
    ref = outcome.answer.refs_out.result_ref
    result = store.get_result(ctx, ref)
    result.recipe.args["names"] = ["same-name"]
    store.put_result(ctx, result, store.read_result_data(ctx, ref))
    selection = outcome.answer.refs_out.selection_ref
    if selection:
        held = store.get_selection(ctx, selection)
        held.recipe.args["names"] = ["same-name"]
        assert not selection_semantics(held, store, ctx, CASES[0], catalog)
    else:
        message = {"state": "ready", "claims": [{"kind": "count", "count": 3, "count_only": True, "complete": True,
                   "subject": {}, "source": {"result_refs": [ref]}, "verification": {"passed": True}}]}
        case = Case("hosts", "Count all VMware ESXi hosts", expected=(("count", 3, None, ALL, True),))
        assert evaluate(message, store, ctx, case, catalog)["wrong_numeric_answer"]


@pytest.mark.parametrize("payload", [
    plan(task("count")),
    plan(task(quantity=None)),
    plan(),
    plan(task(), unsupported="Also needs a graph."),
])
def test_no_execution_of_semantically_malformed_or_partial_plans(payload):
    world = AggregateWorld()
    with pytest.raises(ValueError):
        compile_tasks(payload, world, load_catalog())
    assert not world.requests


def test_no_stringified_json_and_no_invented_extra_arguments():
    payload = plan(task())
    payload["tasks"][0]["invented"] = "ignored?"
    with pytest.raises(ValidationError):
        compile_tasks(payload, AggregateWorld(), load_catalog())
    with pytest.raises(ValidationError):
        compile_tasks({"tasks": "[]", "language": "en", "unsupported": None}, AggregateWorld(), load_catalog())


def test_state_property_binding_requires_one_actual_ng_definition():
    payload = plan(task("count", quantity=None, kind="vm", state={"value": "running", "negated": False}))
    for definitions in ([], DEFINITIONS + [{"property_name": "powerState", "type": "text"}]):
        world = AggregateWorld(kind="vm", definitions=definitions)
        with pytest.raises(ValueError, match="exactly one"):
            compile_tasks(payload, world, load_catalog())
        assert not any(method == "POST" for method, _, _ in world.requests)


def test_projection_does_not_change_shared_schemas_or_enable_native_strict_output():
    registry = default_registry()
    tools = tool_schemas(registry, offered_tools(registry))
    request = {"tools": tools, "messages": [{"role": "user", "content": "question"}]}
    original = deepcopy(request)
    projected = project(request, "explicit", "question")
    assert request == original
    for old, new in zip(tools, projected["tools"]):
        if old["name"] != "aggregate_objects":
            assert old == new
    assert "asked" not in registry.input_schema("aggregate_objects")["required"]
    assert TASK_NAME not in registry.names()


@pytest.mark.parametrize("provider,model", [
    ("openai", "gpt-4.1"), ("openai", "arbitrary-compatible-model"),
    ("anthropic", "claude-sonnet-5"), ("deepseek", "deepseek-flash"), ("ollama", "qwen3.5:9b-ctx64k"),
])
@pytest.mark.parametrize("variant", ["baseline", "explicit", "task", "task_metadata"])
def test_each_existing_provider_adapter_carries_the_same_portable_schema(provider, model, variant):
    choice = choose_model(model_config(provider=provider, model=model, api_key=None))
    registry = default_registry()
    request = {"tools": tool_schemas(registry, offered_tools(registry)),
               "messages": [{"role": "system", "content": "Rules."}, {"role": "user", "content": "Question?"}],
               "max_output_tokens": 2000, "tool_choice": "required"}
    made = project(request, variant, "Question?")
    body = ADAPTERS[choice.protocol](choice).body_of(made)
    if choice.protocol == "anthropic-messages":
        schemas = [one["input_schema"] for one in body["tools"]]
    else:
        schemas = [one["function"]["parameters"] for one in body["tools"]]
    sent = [one["parameters"] for one in made["tools"]]
    if provider == "ollama":
        # Ollama drops oneOf and const, so they go in the forms it keeps
        sent = [plain_unions(one) for one in sent]
    assert schemas == sent
    assert "format" not in body and "response_format" not in body
    if variant in ("task", "task_metadata"):
        assert schemas == [TASK_SCHEMA]
