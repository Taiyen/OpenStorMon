"""The optional planner enters the real runner, including fallback, history and exact membership."""

from copy import deepcopy
import json
from uuid import uuid4

import pytest

from pyxbotagent.adapters import ADAPTERS, ScriptedAdapter, choose_model
from pyxbotagent.adapters.scripted import text, tool_calls
from pyxbotagent.agent.aggregate_plan import PLAN_SCHEMA, PLAN_TOOL, AggregatePlanner, Target
from pyxbotagent.agent.runner import run_turn
from pyxbotagent.catalog import load_catalog
from pyxbotagent.core.bounds import sha256_of
from pyxbotagent.core.clock import ManualClock
from pyxbotagent.core.config import Config, ConfigError, load_config
from pyxbotagent.core.runtime import Runtime
from pyxbotagent.testing import MemoryStore, SAMPLE_NOW_MS, ask_request, chat_context, credentials
from pyxbotagent.testing.fake_ng import request_key
from pyxbotagent.testing.turn_world import model_config
from tests.xbot_aggregate.test_aggregate import DEFINITIONS, args
from tools.probe_model_interface import CASES, ProbeWorld, evaluate, run_case


def plan(operation="sum", quantity="hw_numCpuCores", *, state=None, language="en", target="t1", **more):
    return {"tasks": [{"operation": operation, "quantity": quantity, "target": target, "state": state}],
            "time": "current", "language": language, "unsupported": None, **more}


def environment(case_name="cores", *, enabled=True):
    case = next(case for case in CASES if case.name == case_name)
    clock = ManualClock(SAMPLE_NOW_MS)
    store, catalog = MemoryStore(clock=clock), load_catalog()
    ng = ProbeWorld(kind=case.kind, missing=case.missing, states=case.states)
    ng.add("GET", "architecture/metadata/version", response={"definitions_revision": "aggregate-route-test"})
    ng.connections = []
    ng.add("GET", "connections", params={"hw_type": "vmware"}, response=[])
    runtime = Runtime(config=Config(query_route="aggregate-v1" if enabled else "standard"), clock=clock,
                      store=store, catalog=catalog, ng_factory=lambda _ctx, _creds: ng)
    return case, runtime, ng


def chat(runtime, question, *steps):
    model = ScriptedAdapter(steps)
    message = run_turn(ask_request(question, turn_token=str(uuid4()), credentials=credentials(model=model_config())), runtime,
                       adapter_factory=lambda choice: model, environ={})
    return message, model


def test_route_is_opt_in():
    assert load_config({}).query_route == "standard"
    assert load_config({"PYXBOT_AGENT_QUERY_ROUTE": "aggregate-v1"}).query_route == "aggregate-v1"
    with pytest.raises(ConfigError):
        load_config({"PYXBOT_AGENT_QUERY_ROUTE": "unknown"})
    case, runtime, ng = environment(enabled=False)
    message, model = chat(runtime, case.question, tool_calls(("aggregate_objects", args())))
    assert len(model.requests[0]["tools"]) == 41
    assert not any(tool["name"] == PLAN_TOOL for tool in model.requests[0]["tools"])
    assert evaluate(message, runtime.store, chat_context(), case, runtime.catalog)["answered_correctly"]


@pytest.mark.parametrize("name,payload", [
    ("cores", plan()), ("cores_reworded", plan()),
    ("threads", plan(quantity="hw_numCpuThreads")), ("memory", plan(quantity="memory_bytes")),
    ("missing_cores", plan()),
    ("running", plan("count", None, state={"value": "running", "negated": False})),
    ("off_reworded", plan("count", None, state={"value": "off", "negated": False})),
    ("not_running", plan("count", None, state={"value": "running", "negated": True})),
    ("unknown_state", plan("count", None, state={"value": "off", "negated": False})),
    ("two_parts", plan(tasks=[plan("count", None)["tasks"][0], plan()["tasks"][0]])),
])
def test_integrated_route_uses_same_executor_and_verifier(name, payload):
    case, runtime, ng = environment(name)
    message, model = chat(runtime, case.question, tool_calls((PLAN_TOOL, payload)))
    assert not ng.fixture_errors
    assert evaluate(message, runtime.store, chat_context(), case, runtime.catalog)["answered_correctly"], message
    assert len(model.requests) == message["usage"]["model_calls"] == 1
    assert [tool["name"] for tool in model.requests[0]["tools"]] == [PLAN_TOOL]
    recorded = runtime.store.list_model_calls(chat_context())
    assert recorded[0].request_sha256 == sha256_of(model.requests[0])
    assert "same-name" not in json.dumps(model.requests[0])
    assert "host-0" not in json.dumps(model.requests[0])


@pytest.mark.parametrize("payload", [
    plan(tasks=[], unsupported="A chart was also requested."),
    plan(unsupported="Mixed unsupported request."),
    plan(time="other"), plan(language="cs"), plan(target="s_999"),
    plan(quantity="wrong_property"), plan("count", "CPU cores"),
    plan(tasks=[plan()["tasks"][0], plan(quantity="absent")["tasks"][0]]),
    {"tasks": "[]"},
])
def test_entire_invalid_or_unsupported_plan_falls_back_before_execution(payload):
    case, runtime, ng = environment()
    def fallback(request):
        assert not any(method == "POST" for method, _, _ in ng.requests)
        assert not runtime.store.list_results(chat_context())
        assert len(request["tools"]) == 41
        assert any(message.get("role") == "user" and case.question in message.get("content", "")
                   for message in request["messages"])
        assert not any(PLAN_TOOL in json.dumps(message) for message in request["messages"])
        return tool_calls(("aggregate_objects", args()))
    message, model = chat(runtime, case.question, tool_calls((PLAN_TOOL, payload)), fallback)
    assert evaluate(message, runtime.store, chat_context(), case, runtime.catalog)["answered_correctly"]
    assert len(model.requests) == 2 and message["usage"]["model_calls"] == 2
    assert [one.call_no for one in runtime.store.list_model_calls(chat_context())] == [1, 2]


@pytest.mark.parametrize("question", [
    "How many VMware ESXi hosts were running yesterday?",
    "Count all VMware ESXi hosts and graph CPU usage over the last week.",
    'Count VMware VMs named "running-vm".',
    "How many of those VMware VMs are running?",
])
def test_unsafe_or_unresolved_questions_do_not_enter_small_route(question):
    _, runtime, ng = environment("running")
    _, model = chat(runtime, question, text("Cannot answer."))
    assert len(model.requests[0]["tools"]) == 41
    assert not any(method == "POST" for method, _, _ in ng.requests)


@pytest.mark.parametrize("question", [
    "What is their total memory?", "How much memory do those VMware VMs have in total?",
])
def test_followup_keeps_exact_filtered_members_not_the_whole_kind(question):
    case, runtime, ng = environment("running")
    first, _ = chat(runtime, case.question, tool_calls((PLAN_TOOL, plan("count", None,
                    state={"value": "running", "negated": False}))))
    selected = first["claims"][0]["subject"]["selection_ref"]
    before = len(ng.requests)
    second, model = chat(runtime, question, tool_calls((PLAN_TOOL, plan(quantity="memory_bytes"))))
    assert len(model.requests) == 1
    metadata = json.loads(model.requests[0]["messages"][1]["content"].removeprefix("NG definitions: "))
    assert [t["membership"] for t in metadata] == ["previous_selection"]
    values = [claim for claim in second["claims"] if claim["kind"] == "value"]
    assert len(values) == 1 and values[0]["verification"]["passed"], second
    assert values[0]["value"]["number"] == 2 * 256 * 1024**3
    held = runtime.store.get_selection(chat_context(), values[0]["subject"]["selection_ref"])
    assert held.item_ids == ["host-0", "host-2"]
    assert not any(path == "architecture/items" for _, path, _ in ng.requests[before:])
    source = runtime.store.get_result(chat_context(), values[0]["source"]["result_refs"][0])
    assert source.summary["task"]["selection_ref"] == selected


def test_followup_revoked_access_never_returns_old_or_partial_total():
    case, runtime, ng = environment("running")
    chat(runtime, case.question, tool_calls((PLAN_TOOL, plan("count", None,
         state={"value": "running", "negated": False}))))
    body = {"uuids": ["host-0", "host-2"], "typed": True, "properties": []}
    ng._queues.pop(request_key("POST", "exporter/configuration", body), None)
    ng.add("POST", "exporter/configuration", body=body, error={"status": 403})
    message, model = chat(runtime, "What is their total memory?",
                          tool_calls((PLAN_TOOL, plan(quantity="memory_bytes"))), text("No access."))
    assert not any(claim["kind"] == "value" for claim in message["claims"])
    assert any(step.get("refusal_code") == "no_access" for step in message["trace"])
    assert len(model.requests) == 2


@pytest.mark.parametrize("question", [
    "How many VMware VMs are there and how much memory do they have in total?",
    "Count all VMware VMs and sum their memory.",
    "What is the total memory of the previously selected VMware VMs?",
    "What is the total memory of the same VMware VMs?",
])
def test_ambiguous_pronouns_after_filtered_history_keep_full_context(question):
    case, runtime, ng = environment("running")
    chat(runtime, case.question, tool_calls((PLAN_TOOL, plan("count", None,
         state={"value": "running", "negated": False}))))
    before = len(ng.requests)
    _, model = chat(runtime, question, text("Stop."))
    assert len(model.requests[0]["tools"]) == 41
    assert not any(method == "POST" for method, _, _ in ng.requests[before:])


@pytest.mark.parametrize("name", ["followup_memory", "followup_explicit", "followup_new_scope"])
def test_live_probe_exercises_both_real_turns_and_checks_membership(name):
    case = next(one for one in CASES if one.name == name)
    model = ScriptedAdapter([
        tool_calls((PLAN_TOOL, plan("count", None, state={"value": "running", "negated": False}))),
        tool_calls((PLAN_TOOL, plan(quantity="memory_bytes"))),
    ])
    report = run_case(case, "integrated", model_config(), lambda choice: model)
    assert not report.get("error_type"), report
    assert not report["fixture_errors"]
    assert report["prior_evaluation"]["answered_correctly"]
    assert report["evaluation"]["answered_correctly"], report["evaluation"]
    assert len(report["decisions"]) == 2


@pytest.mark.parametrize("change", ["too_wide", "metadata_denied"])
def test_unusable_metadata_leaves_original_chat_available(change):
    case, runtime, ng = environment()
    path = "architecture/class/virtualization/hw_type/vmware/subsystem/esxi/properties"
    ng._queues.pop(request_key("GET", path, {"typed": True}), None)
    if change == "too_wide":
        ng.add("GET", path, params={"typed": True}, response=DEFINITIONS * 30)
    else:
        ng.add("GET", path, params={"typed": True}, error={"status": 403})
    message, model = chat(runtime, case.question, tool_calls(("aggregate_objects", args())))
    assert len(model.requests[0]["tools"]) == 41
    assert evaluate(message, runtime.store, chat_context(), case, runtime.catalog)["answered_correctly"]


def test_state_word_without_unique_metadata_binding_falls_back():
    case, runtime, ng = environment()
    message, model = chat(runtime, case.question,
        tool_calls((PLAN_TOOL, plan(state={"value": "invented-state", "negated": False}))),
        tool_calls(("aggregate_objects", args())))
    assert len(model.requests) == 2
    assert evaluate(message, runtime.store, chat_context(), case, runtime.catalog)["answered_correctly"]


def test_live_probe_mixed_list_control_measures_real_fallback():
    case = next(one for one in CASES if one.name == "mixed_list")
    model = ScriptedAdapter([
        tool_calls((PLAN_TOOL, plan(tasks=[], unsupported="List requested as well."))),
        tool_calls(("list_objects", {"scope": {"platform": "vmware", "kind": "esxi"}, "count_only": True})),
        tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": ["r_1"]}],
                                      "asked": [{"form": "count", "about": []}], "language": "en"})),
    ])
    report = run_case(case, "integrated", model_config(), lambda choice: model)
    assert not report.get("error_type"), report
    assert not report["fixture_errors"]
    assert [one["tool_count"] for one in report["decisions"]] == [1, 41, 41]
    assert report["evaluation"]["correct_partial_numeric"]
    assert not report["evaluation"]["answered_correctly"]


def test_colliding_obligations_fall_back_before_any_part_is_executed():
    case, runtime, ng = environment("running")
    payload = plan(tasks=[plan(quantity="memory_bytes")["tasks"][0],
                          plan("count", None)["tasks"][0],
                          plan("count", None, state={"value": "running", "negated": True})["tasks"][0]])
    def fallback(request):
        assert len(request["tools"]) == 41
        assert not any(method == "POST" for method, _, _ in ng.requests)
        assert not runtime.store.list_results(chat_context())
        return text("Stop")
    _, model = chat(runtime, "Give total memory, total count and NOT running count of VMware VMs.",
                    tool_calls((PLAN_TOOL, payload)), fallback)
    assert len(model.requests) == 2


def test_preparation_never_discovers_os_agent_inventory():
    _, runtime, ng = environment("running")
    def declaration(request):
        assert [one["name"] for one in request["tools"]] == [PLAN_TOOL]
        assert not any(path == "architecture/os_agents" or method == "POST" for method, path, _ in ng.requests)
        return tool_calls((PLAN_TOOL, plan(tasks=[], unsupported="Several different object families requested.")))
    _, model = chat(runtime, "Count VMware VMs and OS agents.", declaration, text("Stop"))
    assert len(model.requests) == 2


@pytest.mark.parametrize("provider,model_name", [("openai", "gpt-4.1"), ("openai", "custom-local-model"),
    ("anthropic", "claude-sonnet-5"), ("deepseek", "deepseek-flash"), ("ollama", "qwen3.5:9b-ctx64k")])
def test_private_plan_schema_is_provider_neutral_and_not_a_registry_tool(provider, model_name):
    from pyxbotagent.agent.runner import default_registry
    planner = AggregatePlanner("Count hosts", (Target("t1", "vmware", "esxi", tuple(DEFINITIONS)),), load_catalog())
    request = planner.request({"max_output_tokens": 2000})
    choice = choose_model(model_config(provider=provider, model=model_name, api_key=None))
    body = ADAPTERS[choice.protocol](choice).body_of(request)
    schema = body["tools"][0]["input_schema"] if provider == "anthropic" else body["tools"][0]["function"]["parameters"]
    assert schema == request["tools"][0]["parameters"]
    assert "format" not in body and "response_format" not in body
    assert PLAN_TOOL not in default_registry().names()
