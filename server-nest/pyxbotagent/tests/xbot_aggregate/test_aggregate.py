"""M1 through the real registry and runner over a synthetic public NG inventory."""

from copy import deepcopy
from dataclasses import FrozenInstanceError
import json

import pytest

from tools.offline_pilot import World, item
from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.runner import run_turn
from pyxbotagent.catalog import load_catalog
from pyxbotagent.core.runtime import Runtime
from pyxbotagent.testing import MemoryStore, ask_request, credentials, tool_ctx, turn_world
from pyxbotagent.tools.aggregate import AggregateTask, matches_ask
from pyxbotagent.tools.registry import call_tool


SCOPE = {"class": "virtualization", "platform": "vmware", "kind": "esxi"}
DEFINITIONS = [
    {"property_name": "hw_numCpuCores", "label": "Cores", "type": "number", "unit": None},
    {"property_name": "hw_numCpuThreads", "label": "Threads", "type": "number", "unit": None},
    {"property_name": "memory_bytes", "label": "Memory total", "type": "number", "unit": "bytes"},
    {"property_name": "cpu_frequency", "label": "CPU frequency", "type": "number", "unit": "hertz"},
    {"property_name": "power_state", "label": "Power state", "type": "text", "unit": None},
]


#: The key NG keeps an ESXi host's memory under (labelled Memory total), which the catalogue reads as total memory.
ESXI_MEMORY = "host_memorySize_gb"


class AggregateWorld(World):
    def __init__(self, *, missing=(), states=("poweredOn", "poweredOff", "poweredOn"), definitions=None, kind="esxi",
                 memory_key="memory_bytes"):
        super().__init__()
        self.definitions = deepcopy(DEFINITIONS if definitions is None else definitions)
        for row in self.definitions:
            if row["property_name"] == "memory_bytes":
                row["property_name"] = memory_key
        self.items = [item(f"host-{n}", "vmware", kind, attrs={
            "hw_numCpuCores": 40 if n not in missing else None, "hw_numCpuThreads": 80,
            memory_key: 256 * 1024 ** 3, "cpu_frequency": 3_000_000_000, "power_state": state})
            for n, state in enumerate(states)]
        for row in self.items:
            row["label"] = "same-name"
        self.metadata()
        self.add("GET", f"exporter/v1/props/vmware/{kind}", response=self.definitions)

    def _generated(self, method, path, payload):
        if method == "POST" and path == "exporter/configuration" and "subject" in payload:
            scope = payload["subject"]
            ids = [row["item_id"] for row in self.items if all(row.get(key) == value for key, value in scope.items())]
            result = super()._generated(method, path, {"uuids": ids, "typed": True,
                                                      "properties": payload.get("properties", [])})
        else:
            result = super()._generated(method, path, payload)
        if method == "POST" and path == "exporter/configuration" and result is not None:
            definitions = {row["property_name"]: row for row in self.definitions}
            for row in result:
                for key, cell in row["configuration"].items():
                    definition = definitions.get(key, {})
                    cell.update({key: definition.get(key) for key in ("type", "unit", "label")})
        return result


@pytest.fixture
def agent_catalog():
    return load_catalog(None)


def args(operation="sum", quantity="CPU cores", **more):
    result = {"scope": SCOPE, "operation": operation, "language": "en",
              "asked": [{"form": "total" if operation == "sum" else "count", "about": []}]}
    if operation == "sum":
        result["quantity"] = quantity
        result["asked"][0]["quantity"] = quantity
    result.update(more)
    return result


def call(world, ctx, store, clock, catalog, task):
    return call_tool("aggregate_objects", tool_ctx(call=ctx, clock=clock, catalog=catalog), store, world, task)


def chat(runtime, world, sentence, steps):
    runtime.ng_factory = lambda _ctx, _credentials: world
    model = ScriptedAdapter(steps, language="en")
    message = run_turn(ask_request(sentence, credentials=credentials(model=turn_world.model_config())), runtime,
                       adapter_factory=lambda _choice: model, environ={})
    return message, model


@pytest.mark.parametrize("operation,quantity,expected", [
    ("count", None, 3), ("sum", "CPU cores", 120), ("sum", "CPU threads", 240),
    ("sum", "memory total", 3 * 256 * 1024 ** 3),
])
def test_whole_task_finishes_in_one_model_call(runtime, operation, quantity, expected):
    task = args(operation, quantity)
    sentence = ("How many VMware ESXi hosts?" if operation == "count"
                else f"What is the total {quantity} of VMware ESXi hosts?")
    message, model = chat(runtime, AggregateWorld(memory_key=ESXI_MEMORY), sentence,
                          [tool_calls(("aggregate_objects", task))])
    assert len(model.requests) == 1, message
    claims = [one for one in message["claims"] if one["verification"]["passed"]]
    assert len(claims) == 1, message
    assert (claims[0]["count"] if operation == "count" else claims[0]["value"]["number"]) == expected
    if operation == "count":
        assert claims[0]["counted"] == "objects"
        assert "esxi" in claims[0]["text"].lower() and "rows" not in claims[0]["text"]
    assert not any(block["type"] == "table" for block in message["blocks"])


def test_task_is_immutable_and_detached_from_call_arguments():
    raw = args(conditions=[{"key": "power_state", "op": "in", "value": ["running"]}])
    task = AggregateTask.of(raw)
    raw["conditions"][0]["value"].append("off")
    assert task.conditions[0]["value"] == ["running"]
    with pytest.raises(FrozenInstanceError):
        task.operation = "count"


@pytest.mark.parametrize("quantity", ["CPU cores", "GPU cores", "CPU"])
def test_no_partial_or_ambiguous_binding_before_values(ctx, store, clock, agent_catalog, quantity):
    defs = [DEFINITIONS[3]] if quantity != "CPU" else DEFINITIONS
    world = AggregateWorld(definitions=defs)
    outcome = call(world, ctx, store, clock, agent_catalog, args(quantity=quantity))
    assert outcome.refusal_code == "unknown_measure", outcome.to_json()
    assert not any(method == "POST" for method, _path, _body in world.requests)


def test_missing_property_values_are_reported(runtime):
    message, model = chat(runtime, AggregateWorld(missing=(1,)), "Total CPU cores of VMware ESXi hosts?",
                          [tool_calls(("aggregate_objects", args()))])
    claim = next(one for one in message["claims"] if one["kind"] == "value")
    assert len(model.requests) == 1
    assert claim["value"]["number"] == 80
    assert "2 that have a value" in claim["text"] and "1 has no value" in claim["text"]


def test_public_schema_refuses_invalid_task_before_reads(ctx, store, clock, agent_catalog):
    world = AggregateWorld()
    task = args("count")
    task["quantity"] = "CPU cores"
    outcome = call(world, ctx, store, clock, agent_catalog, task)
    assert outcome.refusal_code == "malformed_request"
    assert not world.requests


@pytest.mark.parametrize("operation,expected", [("count", 2), ("sum", 80)])
def test_state_filter_runs_in_code_before_count_or_sum(runtime, operation, expected):
    task = args(operation, scope={**SCOPE, "kind": "vm"},
                conditions=[{"key": "power_state", "op": "eq", "value": "running"}])
    task["asked"][0]["in_state"] = "running"
    message, model = chat(runtime, AggregateWorld(kind="vm"), "Count running VMware VMs" if operation == "count"
                          else "Total CPU cores of running VMware VMs", [tool_calls(("aggregate_objects", task))])
    assert len(model.requests) == 1, message
    claim = next(one for one in message["claims"] if one["kind"] == ("count" if operation == "count" else "value"))
    assert (claim["count"] if operation == "count" else claim["value"]["number"]) == expected
    assert claim["verification"]["passed"]


def test_unknown_state_does_not_become_powered_off(ctx, store, clock, agent_catalog):
    world = AggregateWorld(kind="vm", states=("poweredOff", "unknown", None))
    task = args("count", scope={**SCOPE, "kind": "vm"},
                conditions=[{"key": "power_state", "op": "eq", "value": "powered off"}])
    answer = call(world, ctx, store, clock, agent_catalog, task).answer
    assert answer is not None
    assert answer.summary["count"] == 1 and not answer.summary["task_complete"]
    selection = store.get_selection(ctx, answer.refs_out.selection_ref)
    assert selection.item_ids == ["host-0"] and not selection.complete


@pytest.mark.parametrize("operation,expected", [("count", 1), ("sum", 40)])
def test_exact_selection_is_not_expanded_to_its_old_scope(ctx, store, clock, agent_catalog, operation, expected):
    world = AggregateWorld()
    first = call(world, ctx, store, clock, agent_catalog, args("count")).answer
    selected = store.get_selection(ctx, first.refs_out.selection_ref)
    selected.item_ids = ["host-1"]
    selected.total_count = 3
    selected.complete = False
    store.put_selection(ctx, selected)
    world.requests.clear()
    task = args(operation, selection_ref=selected.ref)
    del task["scope"]
    answer = call(world, ctx, store, clock, agent_catalog, task).answer
    assert answer is not None
    assert (answer.summary["count"] if operation == "count" else answer.summary["set"]["value"]) == expected
    assert not answer.summary["task_complete"]
    assert not any(path == "architecture/items" for _, path, _ in world.requests)
    assert all(body["uuids"] == ["host-1"] for method, path, body in world.requests
               if method == "POST" and path == "exporter/configuration")


def test_authorization_failure_does_not_publish_a_count(ctx, store, clock, agent_catalog):
    world = AggregateWorld()
    world.add("POST", "exporter/configuration",
              body={"uuids": ["host-0", "host-1", "host-2"], "typed": True, "properties": []},
              error={"status": 403})
    outcome = call(world, ctx, store, clock, agent_catalog, args("count"))
    assert outcome.refusal_code == "no_access", outcome.to_json()
    assert "same-name" not in str(outcome.to_json())


def test_multiple_aggregates_finish_together(runtime):
    first, second = args("count"), args()
    asked = first["asked"] + second["asked"]
    first["asked"] = second["asked"] = asked
    message, model = chat(runtime, AggregateWorld(), "How many VMware ESXi hosts and how many CPU cores in total?",
                          [tool_calls(("aggregate_objects", first), ("aggregate_objects", second))])
    assert len(model.requests) == 1, message
    assert any(one.get("count") == 3 for one in message["claims"])
    assert any(one.get("value", {}).get("number") == 120 for one in message["claims"])


def test_a_nonaggregate_request_part_prevents_early_finish(runtime):
    task = args("count")
    task["asked"].append({"form": "course", "about": [], "quantity": "CPU"})
    message, model = chat(runtime, AggregateWorld(), "Count VMware ESXi hosts and graph CPU.", [
        tool_calls(("aggregate_objects", task)),
        tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": ["r_2"]}],
                   "language": "en", "asked": [{"form": "count", "about": []}]})),
        tool_calls(),
    ])
    assert len(model.requests) >= 2
    assert any("course" in step["summary"] for step in message["trace"] if step["kind"] == "check")


def test_scalar_count_keeps_unknown_filter_coverage_in_chat(runtime):
    task = args("count", scope={**SCOPE, "kind": "vm"},
                conditions=[{"key": "power_state", "op": "eq", "value": "powered off"}])
    task["asked"][0]["in_state"] = "powered off"
    message, model = chat(runtime, AggregateWorld(kind="vm", states=("poweredOff", "unknown", None)),
                          "How many powered off VMware VMs?", [tool_calls(("aggregate_objects", task))])
    assert len(model.requests) == 1, message
    count = next(one for one in message["claims"] if one["kind"] == "count")
    assert count["count"] == 1 and not count["complete"], message
    assert "at least" in count["text"].lower()


def test_restated_quantity_cannot_be_replaced_before_reads(ctx, store, clock, agent_catalog):
    world = AggregateWorld()
    task = args()
    task["quantity"] = "CPU frequency"
    outcome = call(world, ctx, store, clock, agent_catalog, task)
    assert outcome.refusal_code == "malformed_request"
    assert not world.requests


def test_same_answer_as_existing_path_without_the_compose_call(runtime):
    modern, fast = chat(runtime, AggregateWorld(), "Total CPU cores of VMware ESXi hosts?",
                        [tool_calls(("aggregate_objects", args()))])
    # A separate thread avoids reusing the first answer or its references.
    legacy_runtime = Runtime(config=runtime.config, clock=runtime.clock, store=MemoryStore(clock=runtime.clock),
                             catalog=runtime.catalog)
    legacy, old = chat(legacy_runtime, AggregateWorld(), "Total CPU cores of VMware ESXi hosts?", [
        tool_calls(("read_properties", {"subject": {"scope": SCOPE}, "properties": ["hw_numCpuCores"],
                                       "set_aggregate": "sum"})),
        tool_calls(("compose_answer", {"claims": [{"kind": "value", "result_refs": ["r_1"]}],
                                       "asked": args()["asked"], "language": "en"})),
    ])
    a = next(one for one in modern["claims"] if one["kind"] == "value")
    b = next(one for one in legacy["claims"] if one["kind"] == "value")
    assert a["value"] == b["value"] and a["text"] == b["text"]
    assert (len(fast.requests), len(old.requests)) == (1, 2)


def test_all_missing_values_are_not_zero(ctx, store, clock, agent_catalog):
    world = AggregateWorld(missing=(0, 1, 2))
    outcome = call(world, ctx, store, clock, agent_catalog, args())
    assert outcome.ok, outcome.to_json()
    total = outcome.answer.summary["set"]
    assert total["value"] is None and total["without_value"] == 3
    assert not outcome.answer.summary["task_complete"]


@pytest.mark.parametrize("operation", ["count", "sum"])
def test_empty_filter_does_not_claim_an_unread_sum(ctx, store, clock, agent_catalog, operation):
    world = AggregateWorld(kind="vm", states=("poweredOn", "poweredOn", "poweredOn"))
    task = args(operation, scope={**SCOPE, "kind": "vm"},
                conditions=[{"key": "power_state", "op": "eq", "value": "powered off"}])
    outcome = call(world, ctx, store, clock, agent_catalog, task)
    assert outcome.ok, outcome.to_json()
    assert outcome.answer.empty is not None
    assert outcome.answer.summary["task_complete"] == (operation == "count")
    assert "set" not in outcome.answer.summary


def test_explicit_not_is_applied_by_code(ctx, store, clock, agent_catalog):
    world = AggregateWorld()
    outcome = call(world, ctx, store, clock, agent_catalog, args("count", conditions=[
        {"axis": "column", "key": "platform", "op": "neq", "value": "vmware"}]))
    assert outcome.ok, outcome.to_json()
    assert outcome.answer.summary["count"] == 0 and outcome.answer.summary["task_complete"]


def test_denied_held_selection_is_refused_before_metadata(ctx, store, clock, agent_catalog):
    answer = call(AggregateWorld(), ctx, store, clock, agent_catalog, args("count")).answer
    denied = AggregateWorld()
    denied.add("POST", "exporter/configuration",
               body={"uuids": ["host-0", "host-1", "host-2"], "typed": True, "properties": []},
               error={"status": 403})
    task = args(selection_ref=answer.refs_out.selection_ref)
    del task["scope"]
    outcome = call(denied, ctx, store, clock, agent_catalog, task)
    assert outcome.refusal_code == "no_access"
    assert all(path == "exporter/configuration" for _, path, _ in denied.requests)


def test_extra_configuration_object_is_not_added(ctx, store, clock, agent_catalog):
    world = AggregateWorld()
    extra = deepcopy(world.items[0])
    extra["item_id"] = "outside"
    extra["configuration"] = {"hw_numCpuCores": {"value": 900, "type": "number", "unit": None}}
    rows = world._generated("POST", "exporter/configuration", {
        "uuids": ["host-0", "host-1", "host-2"], "typed": True, "properties": ["hw_numCpuCores"]})
    world.add("POST", "exporter/configuration",
              body={"uuids": ["host-0", "host-1", "host-2"], "typed": True, "properties": ["hw_numCpuCores"]},
              response=[*rows, extra])
    outcome = call(world, ctx, store, clock, agent_catalog, args())
    assert outcome.refusal_code == "ng_error", outcome.to_json()


def test_mixed_tool_batch_is_not_ended_early(runtime):
    task = args("count")
    message, model = chat(runtime, AggregateWorld(), "How many VMware ESXi hosts?", [
        tool_calls(("aggregate_objects", task), ("platforms", {})),
        tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": ["r_2"]}],
                   "language": "en", "asked": task["asked"]})),
    ])
    assert len(model.requests) == 2, message
    assert any(step["tool"] == "platforms" and step["ok"] for step in message["trace"])


@pytest.mark.parametrize("denied", [False, True])
def test_reload_keeps_partial_membership_and_checks_revoked_access(ctx, store, clock, agent_catalog, denied):
    world = AggregateWorld()
    first = call(world, ctx, store, clock, agent_catalog, args("count")).answer
    selected = store.get_selection(ctx, first.refs_out.selection_ref)
    selected.item_ids, selected.total_count, selected.complete = ["host-1"], 3, False
    store.put_selection(ctx, selected)
    task = args(selection_ref=selected.ref)
    del task["scope"]
    total = call(world, ctx, store, clock, agent_catalog, task).answer
    world = AggregateWorld()
    if denied:
        world.add("POST", "exporter/configuration", body={"uuids": ["host-1"], "typed": True, "properties": []},
                  error={"status": 403})
    tctx = tool_ctx(call=ctx, clock=clock, catalog=agent_catalog)
    outcome = call_tool("reload_result", tctx, store, world, {"result_ref": total.refs_out.result_ref})
    if denied:
        assert outcome.refusal_code == "no_access", outcome.to_json()
    else:
        assert outcome.ok, outcome.to_json()
        assert outcome.answer.summary["set"]["value"] == 40
        assert not outcome.answer.summary["task_complete"]
        # Exact semantics must survive more than one reload.
        again = call_tool("reload_result", tctx, store, world, {"result_ref": outcome.answer.refs_out.result_ref})
        assert again.answer.summary["set"]["value"] == 40
        assert not again.answer.summary["task_complete"]
    assert not any(path == "architecture/items" for _, path, _ in world.requests)


@pytest.mark.parametrize("declaration", ["omitted", "null", "changed"])
def test_retry_cannot_change_quantity_by_dropping_the_declaration(runtime, declaration):
    replacement = args(quantity="CPU frequency")
    if declaration == "omitted":
        replacement.pop("asked")
    elif declaration == "null":
        replacement["asked"] = None
    world = AggregateWorld(definitions=[DEFINITIONS[3]])
    message, model = chat(runtime, world, "Total CPU cores of VMware ESXi hosts?", [
        tool_calls(("aggregate_objects", args())),
        tool_calls(("aggregate_objects", replacement)),
        tool_calls(),
    ])
    assert len(model.requests) == 3
    assert not any(one.get("kind") == "value" for one in message["claims"])
    assert not any(method == "POST" for method, _, _ in world.requests)
    assert any(step.get("refusal_code") == "malformed_request" for step in message["trace"])


def test_two_counts_cannot_discharge_a_different_kind(runtime):
    task = args("count")
    task["asked"] = [{"form": "count", "about": [], "quantity": kind} for kind in ("esxi", "vm")]
    message, model = chat(runtime, AggregateWorld(), "Count ESXi hosts and VMs.", [
        tool_calls(("aggregate_objects", task)), tool_calls(),
    ])
    assert len(model.requests) == 2
    assert not any("All declared aggregate tasks" in step["summary"] for step in message["trace"])


def test_filtered_sum_covers_the_declared_original_selection(runtime):
    scope = {**SCOPE, "kind": "vm"}
    task = args(selection_ref="s_1", conditions=[{"key": "power_state", "op": "eq", "value": "running"}])
    task.pop("scope")
    task["asked"][0].update(about=["s_1"], in_state="running")
    message, model = chat(runtime, AggregateWorld(kind="vm"), "Total CPU cores of running VMware VMs?", [
        tool_calls(("list_objects", {"scope": scope})), tool_calls(("aggregate_objects", task)),
    ])
    assert len(model.requests) == 2, message
    claim = next(one for one in message["claims"] if one["kind"] == "value")
    assert claim["value"]["number"] == 80 and claim["verification"]["passed"]
    assert not any("part(s) of the question not given" in step["summary"] for step in message["trace"])


def test_programmatic_repair_has_feedback_and_keeps_the_request(runtime, monkeypatch):
    from pyxbotagent.agent import runner
    from pyxbotagent.compose.asked import Gap
    original = runner.coverage_gaps
    checks = []

    def gap_once(composed, env):
        checks.append(True)
        return [Gap("total", "Recheck the sum.", "The sum needs a recheck.")] if len(checks) == 1 else original(composed, env)

    monkeypatch.setattr(runner, "coverage_gaps", gap_once)
    changed = args(quantity="CPU frequency")
    changed.pop("asked")
    message, model = chat(runtime, AggregateWorld(), "Total CPU cores of VMware ESXi hosts?", [
        tool_calls(("aggregate_objects", args())), tool_calls(("aggregate_objects", changed)), tool_calls(),
    ])
    assert len(model.requests) == 3, message
    assert any("programmatic answer did not cover" in str(one) for one in model.requests[1]["messages"])
    assert any(step.get("refusal_code") == "malformed_request" for step in message["trace"])
    assert next(one for one in message["claims"] if one["kind"] == "value")["value"]["number"] == 120


def test_declaring_an_unexecuted_count_does_not_make_it_evidence(runtime):
    task = args("count", selection_ref="s_2")
    task.pop("scope")
    task["asked"] = [{"form": "count", "about": [ref]} for ref in ("s_2", "s_3")]
    message, model = chat(runtime, AggregateWorld(kind="vm"),
                          "How many VMware VMs are running and how many are powered off?", [
        tool_calls(("list_objects", {"scope": {**SCOPE, "kind": "vm"}})),
        tool_calls(("narrow_selection", {"selection_ref": "s_1", "conditions": [
            {"key": "power_state", "op": "eq", "value": "running"}]})),
        tool_calls(("narrow_selection", {"selection_ref": "s_1", "conditions": [
            {"key": "power_state", "op": "eq", "value": "powered off"}]})),
        tool_calls(("aggregate_objects", task)),
        tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": ["r_4"]}],
                                       "asked": task["asked"], "language": "en"})),
        tool_calls(),
    ])
    assert len(model.requests) == 6, message
    assert any("part(s) of the question not given" in step["summary"] for step in message["trace"])


@pytest.mark.parametrize("invalid_about", [False, True])
def test_failed_filtered_task_cannot_be_replaced_with_an_unfiltered_count(runtime, invalid_about):
    task = args("count", scope={**SCOPE, "kind": "vm"}, conditions=[
        {"key": "state", "op": "eq", "value": "running"}])
    if invalid_about:
        task["asked"][0]["about"] = ["vm"]
    message, model = chat(runtime, AggregateWorld(kind="vm"), "How many VMware VMs are running?", [
        tool_calls(("aggregate_objects", task)),
        tool_calls(("list_objects", {"scope": {**SCOPE, "kind": "vm"}})),
        tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": ["r_1"]}],
                                       "language": "en", "asked": args("count")["asked"]})),
        tool_calls(),
    ])
    assert len(model.requests) == 4, message
    assert not any(one["kind"] == "count" for one in message["claims"]), message
    assert any("original conditions" in step["summary"] for step in message["trace"])
    if invalid_about:
        # a word in about is no ref: the filtered count is admitted and run with its condition
        assert not any("do not match its signature" in step["summary"] for step in message["trace"]), message
        assert any(step.get("refusal_code") == "unknown_measure" and "'state'" in step["summary"]
                   for step in message["trace"]), message


def test_retry_cannot_drop_a_filter_omitted_from_the_restatement(runtime):
    scope = {**SCOPE, "kind": "vm"}
    filtered = args("count", scope=scope, conditions=[{"key": "state", "op": "eq", "value": "running"}])
    message, model = chat(runtime, AggregateWorld(kind="vm"), "Count running VMware VMs", [
        tool_calls(("aggregate_objects", filtered)),
        tool_calls(("aggregate_objects", args("count", scope=scope))),
        tool_calls(),
    ])
    assert len(model.requests) == 3, message
    assert not any(one["kind"] == "count" for one in message["claims"])
    assert any("conditions unchanged" in step["summary"] for step in message["trace"])


@pytest.mark.parametrize("broken", ["about", "quantity", "operation", "omitted"])
def test_an_invalid_plain_count_does_not_lock_out_a_correct_legacy_count(runtime, broken):
    task = args("count")
    if broken == "about":
        task["asked"][0]["about"] = ["vmware esxi"]
    elif broken == "quantity":
        task["asked"][0]["quantity"] = "VMware ESXi servers"
    elif broken == "operation":
        task["operation"] = "counts"
    else:
        task.pop("asked")
    message, model = chat(runtime, AggregateWorld(), "How many VMware ESXi hosts?", [
        tool_calls(("aggregate_objects", task)),
        tool_calls(("list_objects", {"scope": SCOPE, "count_only": True})),
        tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": ["r_1"]}],
                                       "language": "en", "asked": args("count")["asked"]})),
    ])
    # a word in about is no ref, so that plain count runs and answers in its own round
    assert len(model.requests) == (1 if broken == "about" else 3), message
    assert any(one.get("count") == 3 and one["verification"]["passed"] for one in message["claims"]), message


def test_a_semantically_invalid_restatement_can_be_corrected(runtime):
    task = args("count")
    task["asked"][0]["quantity"] = "VMware ESXi hosts"
    message, model = chat(runtime, AggregateWorld(), "How many VMware ESXi hosts?", [
        tool_calls(("aggregate_objects", task)), tool_calls(("aggregate_objects", args("count"))),
        tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": ["r_2"]}],
                                       "language": "en", "asked": args("count")["asked"]})),
    ])
    assert len(model.requests) == 3, message
    assert any(one.get("count") == 3 for one in message["claims"]), message


def test_a_scope_refusal_can_be_corrected_without_losing_the_count(runtime):
    world = World()
    world.items = [item("storage-pool", "eseries", "pool", "storage"),
                   item("server-pool", "xenserver", "pool")]
    world.metadata()
    message, model = chat(runtime, world, "How many storage pools are there?", [
        tool_calls(("aggregate_objects", args("count", scope={"kind": "pool"}))),
        tool_calls(("aggregate_objects", args("count", scope={"class": "storage", "kind": "pool"}))),
        tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": ["r_2"]}],
                                       "language": "en", "asked": args("count")["asked"]})),
        tool_calls(),
    ])
    assert any(one.get("count") == 1 and one["verification"]["passed"] for one in message["claims"]), message
    assert not any(one.get("count") == 2 for one in message["claims"]), message


def test_list_them_after_a_filtered_count_does_not_reuse_its_unfiltered_input(runtime):
    world = AggregateWorld(kind="vm")
    runtime.ng_factory = lambda *_: world
    task = args("count", selection_ref="s_1", conditions=[
        {"key": "power_state", "op": "eq", "value": "running"}])
    task.pop("scope")
    task["asked"][0].update(about=["s_1"], in_state="running")
    def compose(ref):
        return tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": [ref]}], "language": "en"}))
    turns = [
        ("List VMware VMs", [tool_calls(("list_objects", {"scope": {**SCOPE, "kind": "vm"}})), compose("r_1")]),
        ("How many of them are running?", [tool_calls(("aggregate_objects", task))]),
        ("list them", [compose("r_1"), tool_calls(("read_selection", {"selection_ref": "s_2"})), compose("r_2")]),
    ]
    for seq, (sentence, steps) in enumerate(turns):
        model = ScriptedAdapter(steps, language="en")
        message = run_turn(ask_request(sentence, turn_token=f"filtered-{seq}",
                           credentials=credentials(model=turn_world.model_config())), runtime,
                           adapter_factory=lambda _: model, environ={})
    assert len(model.requests) == 3, message
    assert any(one.get("count") == 2 and one["subject"].get("selection_ref") == "s_2"
               for one in message["claims"]), message
    assert any(block["type"] == "table" for block in message["blocks"]), message


@pytest.mark.parametrize("declaration", ["invalid", "omitted"])
def test_fixing_the_declaration_cannot_change_the_executable_task(runtime, declaration):
    scope = {**SCOPE, "kind": "vm"}
    first = args("count", scope=scope, conditions=[{"key": "power_state", "op": "eq", "value": "running"}])
    if declaration == "invalid":
        first["asked"][0]["about"] = ["vm"]
    else:
        first.pop("asked")
    message, model = chat(runtime, AggregateWorld(kind="vm"), "How many VMware VMs are running?", [
        tool_calls(("aggregate_objects", first)),
        tool_calls(("aggregate_objects", args("count", scope=scope))),
        tool_calls(),
    ])
    if declaration == "invalid":
        # a word in about is no ref: the declaration is valid, so the filtered count answers in its own round
        assert len(model.requests) == 1, message
        assert any(one.get("count") == 2 and one["verification"]["passed"] for one in message["claims"]), message
    else:
        assert len(model.requests) == 3, message
        assert not any(one["kind"] == "count" for one in message["claims"])
        assert any("without changing the aggregate" in step["summary"] for step in message["trace"])


def test_all_and_running_are_distinct_count_tasks(runtime):
    first = args("count", scope={**SCOPE, "kind": "vm"})
    second = args("count", scope={**SCOPE, "kind": "vm"}, conditions=[
        {"key": "power_state", "op": "eq", "value": "running"}])
    asked = [{"form": "count", "about": []}, {"form": "count", "about": [], "in_state": "running"}]
    first["asked"] = second["asked"] = asked
    message, model = chat(runtime, AggregateWorld(kind="vm"), "How many VMware VMs in total and how many running?", [
        tool_calls(("aggregate_objects", second), ("aggregate_objects", first)),
    ])
    assert len(model.requests) == 1, message
    assert sorted(one["count"] for one in message["claims"] if one["kind"] == "count") == [2, 3]


def test_a_malformed_draft_beside_a_valid_one_does_not_crash(runtime):
    task = args("count")
    message, model = chat(runtime, AggregateWorld(), "How many VMware ESXi hosts?", [
        tool_calls(("aggregate_objects", task), ("platforms", {})),
        tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": ["r_2"]}, None],
                                       "language": "en", "asked": task["asked"]})),
        tool_calls(),
    ])
    assert any(one["kind"] == "count" and one["count"] == 3 for one in message["claims"]), message
    assert not message.get("error"), message


def test_an_unused_sum_ref_cannot_authorize_an_unfiltered_count(runtime):
    scope = {**SCOPE, "kind": "vm"}
    first = args("count", scope=scope, conditions=[{"key": "state", "op": "eq", "value": "running"}])
    second = args(scope=scope)
    asked = [{"form": "count", "about": [], "in_state": "running"}, *second["asked"]]
    first["asked"] = second["asked"] = asked
    message, model = chat(runtime, AggregateWorld(kind="vm"), "Count running VMware VMs and total CPU cores of all VMs", [
        tool_calls(("aggregate_objects", first)),
        tool_calls(("aggregate_objects", second)),
        tool_calls(("list_objects", {"scope": scope})),
        tool_calls(("compose_answer", {"claims": [
            {"kind": "count", "result_refs": ["r_4", "r_3"]},
            {"kind": "value", "result_refs": ["r_3"]},
            {"kind": "unavailable", "result_refs": [], "unavailable_reason": "unsupported"}],
            "language": "en", "asked": asked})),
        tool_calls(),
    ])
    assert len(model.requests) == 5, message
    assert not any(one["kind"] == "count" for one in message["claims"]), message
    assert any("original conditions" in step["summary"] for step in message["trace"])


class FilterRepairWorld(AggregateWorld):
    """A non-VMware metadata spelling, unrelated to state aliases or object names."""

    def __init__(self, *, ambiguous=False, published_old_key=False):
        World.__init__(self)
        self.definitions = [
            {"property_name": "reserved_bytes", "label": "Reserved bytes", "type": "number", "unit": "bytes"},
            {"property_name": "access_mode", "label": "Access mode", "type": "text", "unit": None},
        ]
        if ambiguous:
            self.definitions.append({"property_name": "replication_mode", "label": "Replication mode", "type": "text"})
        if published_old_key:
            self.definitions.append({"property_name": "mode", "label": "Mode", "type": "text"})
        self.items = [item(f"volume-{n}", "eseries", "volume", "storage", attrs={
            "reserved_bytes": (n + 1) * 100, "access_mode": mode})
            for n, mode in enumerate(("cold", "hot", "cold"))]
        self.metadata()
        self.add("GET", "exporter/v1/props/eseries/volume", response=self.definitions)
        from pyxbotagent.testing.fake_ng import request_key
        path = "architecture/class/storage/hw_type/eseries/subsystem/volume/properties"
        self._queues.pop(request_key("GET", path, {"typed": "true"}))
        self.add("GET", path, params={"typed": "true"}, response=self.definitions)


def filter_repair_task(operation="sum", *, key="mode"):
    return args(operation, "reserved bytes", scope={"class": "storage", "platform": "eseries", "kind": "volume"},
                conditions=[{"key": key, "op": "eq", "value": "cold"}])


def compose_latest_aggregate(operation):
    def reply(request):
        replies = [json.loads(message["content"]) for message in request["messages"] if message["role"] == "tool"]
        found = [reply for reply in replies if reply.get("summary", {}).get("task", {}).get("operation") == operation]
        return tool_calls(("compose_answer", {
            "claims": [{"kind": "count" if operation == "count" else "value", "result_refs": [found[-1]["refs_out"]["result_ref"]]}]
                      if found else [{"kind": "unavailable", "result_refs": [], "unavailable_reason": "unknown_measure"}],
            "language": "en", "asked": filter_repair_task(operation)["asked"]}))
    return reply


@pytest.mark.parametrize("operation,expected", [("count", 2), ("sum", 400)])
def test_tool_refused_filter_key_can_be_repaired_from_unique_metadata(runtime, operation, expected):
    world = FilterRepairWorld()
    message, model = chat(runtime, world, "For E-Series volumes in cold mode, give the "
                          + ("count." if operation == "count" else "total reserved bytes."), [
        tool_calls(("aggregate_objects", filter_repair_task(operation))),
        tool_calls(("aggregate_objects", filter_repair_task(operation, key="access_mode"))),
        compose_latest_aggregate(operation),
        tool_calls(),
    ])
    assert not world.fixture_errors
    claims = [one for one in message["claims"] if one["kind"] == ("count" if operation == "count" else "value")]
    assert len(claims) == 1, "\n".join(step["summary"] for step in message["trace"]) + repr(message["claims"])
    assert claims[0]["verification"]["passed"]
    assert (claims[0]["count"] if operation == "count" else claims[0]["value"]["number"]) == expected
    assert any(step.get("refusal_code") == "unknown_measure" for step in message["trace"])
    assert not any("conditions unchanged" in step["summary"] for step in message["trace"])


@pytest.mark.parametrize("change", ["value", "op", "unit", "axis", "drop_filter", "extra_filter",
                                     "platform", "selection", "quantity", "operation"])
def test_filter_key_repair_never_authorizes_other_task_changes(runtime, change):
    task = filter_repair_task()
    changed = filter_repair_task(key="access_mode")
    if change == "value":
        changed["conditions"][0]["value"] = "hot"
    elif change == "op":
        changed["conditions"][0]["op"] = "neq"
    elif change == "unit":
        changed["conditions"][0]["unit"] = "bytes"
    elif change == "axis":
        changed["conditions"][0]["axis"] = "column"
    elif change == "drop_filter":
        changed.pop("conditions")
    elif change == "extra_filter":
        changed["conditions"].append({"key": "reserved_bytes", "op": "gt", "value": 150})
    elif change == "platform":
        changed["scope"]["platform"] = "netapp"
    elif change == "selection":
        changed.pop("scope")
        changed["selection_ref"] = "s_1"
    elif change == "quantity":
        changed["quantity"] = "used bytes"
    else:
        changed["operation"] = "count"
        changed.pop("quantity")
    world = FilterRepairWorld()
    message, _ = chat(runtime, world, "Total reserved bytes for E-Series volumes in cold mode", [
        tool_calls(("aggregate_objects", task)), tool_calls(("aggregate_objects", changed)), tool_calls(),
    ])
    assert not world.fixture_errors
    assert not any(one["kind"] in ("count", "value") for one in message["claims"])
    aggregate_steps = [step for step in message["trace"] if step.get("tool") == "aggregate_objects"]
    assert [step.get("refusal_code") for step in aggregate_steps] == ["unknown_measure", "malformed_request"]
    assert not any(method == "POST" and body.get("properties") == ["access_mode"]
                   for method, path, body in world.requests if path == "exporter/configuration")


@pytest.mark.parametrize("metadata", ["ambiguous", "published_old_key", "missing", "denied", "unrelated"])
def test_filter_key_repair_requires_unambiguous_metadata_and_invalid_old_key(runtime, metadata):
    from pyxbotagent.testing.fake_ng import request_key
    world = FilterRepairWorld(ambiguous=metadata == "ambiguous", published_old_key=metadata == "published_old_key")
    task = filter_repair_task()
    if metadata == "unrelated":
        task["conditions"][0]["key"] = "flavour"
    elif metadata in ("missing", "denied"):
        path = "architecture/class/storage/hw_type/eseries/subsystem/volume/properties"
        world._queues.pop(request_key("GET", path, {"typed": "true"}))
        world.add("GET", path, params={"typed": "true"},
                  **({"response": []} if metadata == "missing" else {"error": {"status": 403}}))
    message, model = chat(runtime, world, "Total reserved bytes for E-Series volumes in cold mode", [
        tool_calls(("aggregate_objects", task)),
        tool_calls(("aggregate_objects", filter_repair_task(key="access_mode"))), tool_calls(),
    ])
    assert not world.fixture_errors
    first_reply = next(json.loads(one["content"]) for one in model.requests[1]["messages"] if one["role"] == "tool")
    assert "aggregate_filter" not in first_reply["error"]["detail"]
    assert not any(one["kind"] in ("count", "value") for one in message["claims"])
    assert any("conditions unchanged" in step["summary"] for step in message["trace"])


def test_tool_filter_repair_cannot_replace_an_already_executed_task(runtime):
    from pyxbotagent.testing.fake_ng import request_key
    world = FilterRepairWorld()
    for row in world.items:
        row["configuration"]["mode"] = row["configuration"]["access_mode"]
    task = filter_repair_task()

    def unavailable_on_second_read(_request):
        for row in world.items:
            row["configuration"].pop("mode")
        world._queues.pop(request_key("POST", "exporter/configuration", {
            "uuids": [row["item_id"] for row in world.items], "typed": True, "properties": ["mode"]}))
        return tool_calls(("aggregate_objects", task))

    message, model = chat(runtime, world, "Total reserved bytes for E-Series volumes in cold mode", [
        tool_calls(("aggregate_objects", task), ("platforms", {})),
        unavailable_on_second_read,
        tool_calls(("aggregate_objects", filter_repair_task(key="access_mode"))),
        compose_latest_aggregate("sum"), tool_calls(),
    ])
    assert not world.fixture_errors
    replies = [json.loads(one["content"]) for one in model.requests[2]["messages"] if one["role"] == "tool"]
    assert any("aggregate_filter" in reply.get("error", {}).get("detail", {}) for reply in replies)
    steps = [step for step in message["trace"] if step.get("tool") == "aggregate_objects"]
    assert [step.get("refusal_code") for step in steps] == [None, "unknown_measure", "malformed_request"]
    assert any(one.get("value", {}).get("number") == 400 for one in message["claims"])


def test_filter_key_repair_preserves_other_conditions_and_quantity_proof(ctx, store, clock, agent_catalog):
    task = filter_repair_task()
    task["conditions"].append({"key": "reserved_bytes", "op": "gt", "value": 150, "unit": "bytes"})
    outcome = call(FilterRepairWorld(), ctx, store, clock, agent_catalog, task)
    detail = outcome.refusal.detail
    expected = deepcopy(task)
    expected["conditions"][0]["key"] = "access_mode"
    assert detail["retry_with"] == expected
    assert detail["aggregate_quantity"]["property"] == "reserved_bytes"
    assert detail["aggregate_filter"] == {"task": AggregateTask.of(task).to_json(),
                                           "corrected": AggregateTask.of(expected).to_json()}


@pytest.mark.parametrize("operation,evidence", [("count", "inventory"), ("sum", "property")])
def test_aggregate_matches_only_its_declared_evidence(operation, evidence):
    task = filter_repair_task(operation)
    asked = task["asked"][0]
    assert matches_ask(asked, task)
    assert matches_ask({**asked, "evidence": evidence}, task)
    allowed = {evidence, "property"} if operation == "count" else {evidence}
    for family in allowed:
        assert matches_ask({**asked, "evidence": family}, task)
    for other in {"inventory", "metric", "property", "health", "rule_events", "logs"} - allowed:
        assert not matches_ask({**asked, "evidence": other}, task)


@pytest.mark.parametrize("inventory_grew", [False, True])
@pytest.mark.parametrize("prior_read", [False, True])
def test_followup_scope_restatement_pins_the_complete_held_selection(runtime, inventory_grew, prior_read):
    from pyxbotagent.testing import chat_context
    world = FilterRepairWorld()
    first = filter_repair_task("count")
    first.pop("conditions")
    message, _ = chat(runtime, world, "How many E-Series volumes are there?", [
        tool_calls(("aggregate_objects", first)),
    ])
    selected = next(one["subject"]["selection_ref"] for one in message["claims"] if one["kind"] == "count")
    if inventory_grew:
        world.items.append(item("later-volume", "eseries", "volume", "storage",
                                attrs={"reserved_bytes": 1000, "access_mode": "cold"}))
        for key in list(world._queues):
            if key.startswith("POST architecture/items "):
                world._queues.pop(key)
    before = len(world.requests)
    task = filter_repair_task()
    task.pop("conditions")
    task["asked"][0].update(about=[selected], evidence="property")
    steps = ([tool_calls(("read_properties", {"subject": {"selection_ref": selected},
                                              "properties": ["reserved_bytes"]}))] if prior_read else [])
    model = ScriptedAdapter([*steps, tool_calls(("aggregate_objects", task)), tool_calls()], language="en")
    message = run_turn(ask_request("And what are their total reserved bytes?", turn_token="scope-followup-2",
                       credentials=credentials(model=turn_world.model_config())), runtime,
                       adapter_factory=lambda _: model, environ={})
    values = [one for one in message["claims"] if one["kind"] == "value"]
    assert len(values) == 1, "\n".join(step["summary"] for step in message["trace"])
    assert values[0]["verification"]["passed"] and values[0]["value"]["number"] == 600
    assert values[0]["subject"]["selection_ref"] == selected
    result = runtime.store.get_result(chat_context(), values[0]["source"]["result_refs"][0])
    assert result.summary["task"]["selection_ref"] == selected
    assert "scope" not in result.summary["task"]
    assert not any(path == "architecture/items" for _, path, _ in world.requests[before:])
    assert not world.fixture_errors


@pytest.mark.parametrize("broken", ["incomplete", "narrowed", "different_scope", "filtered_recipe", "derived",
                                     "coverage", "incomplete_source", "missing_source", "missing_members", "time"])
def test_scope_to_selection_equivalence_requires_the_full_unchanged_listing(ctx, store, clock, agent_catalog, broken):
    from pyxbotagent.core.parts import Coverage, CoveragePlatform
    from pyxbotagent.core.refs import Recipe
    world = FilterRepairWorld()
    first = filter_repair_task("count")
    first.pop("conditions")
    listed = call(world, ctx, store, clock, agent_catalog, first).answer
    selected = store.get_selection(ctx, listed.refs_out.selection_ref)
    if broken == "narrowed":
        narrowed = call_tool("narrow_selection", tool_ctx(call=ctx, clock=clock, catalog=agent_catalog), store, world,
                            {"selection_ref": selected.ref, "conditions": filter_repair_task(key="access_mode")["conditions"]})
        selected = store.get_selection(ctx, narrowed.answer.refs_out.selection_ref)
    elif broken == "incomplete":
        selected.complete = False
    elif broken == "filtered_recipe":
        selected.recipe.args["conditions"] = filter_repair_task(key="access_mode")["conditions"]
    elif broken == "derived":
        selected.origin.operation = "intersect"
    elif broken == "coverage":
        selected.coverage = Coverage(platforms=[CoveragePlatform(platform="eseries", kind="volume", status="skipped")])
    elif broken == "incomplete_source":
        source = store.get_result(ctx, selected.result_ref)
        source.complete = False
        store.put_result(ctx, source, store.read_result_data(ctx, source.ref))
    elif broken == "missing_source":
        selected.result_ref = None
    elif broken == "missing_members":
        selected.item_ids.pop()
    elif broken == "time":
        selected.recipe = Recipe(tool="list_objects", args=selected.recipe.args, period_asked={"kind": "latest"})
    store.put_selection(ctx, selected)
    task = filter_repair_task()
    task.pop("conditions")
    task["asked"][0].update(about=[selected.ref], evidence="property")
    if broken == "different_scope":
        task["scope"] = {"platform": "netapp", "kind": "volume"}
    world.requests.clear()
    outcome = call(world, ctx, store, clock, agent_catalog, task)
    assert outcome.refusal_code == "malformed_request", outcome.to_json()
    assert not world.requests


def test_direct_scope_restatement_keeps_declared_filter_and_pins_members(ctx, store, clock, agent_catalog):
    world = FilterRepairWorld()
    first = filter_repair_task("count")
    first.pop("conditions")
    listed = call(world, ctx, store, clock, agent_catalog, first).answer
    task = filter_repair_task(key="access_mode")
    task["asked"][0].update(about=[listed.refs_out.selection_ref], evidence="property")
    original = deepcopy(task)
    world.requests.clear()
    outcome = call(world, ctx, store, clock, agent_catalog, task)
    assert outcome.ok, outcome.to_json()
    assert task == original
    assert outcome.answer.summary["set"]["value"] == 400
    assert outcome.answer.summary["task"]["selection_ref"] == listed.refs_out.selection_ref
    assert outcome.answer.summary["task"]["conditions"] == task["conditions"]
    assert not any(path == "architecture/items" for _, path, _ in world.requests)


def test_scope_spelling_cannot_change_an_executed_followup_filter(runtime):
    world = FilterRepairWorld()
    first = filter_repair_task("count")
    first.pop("conditions")
    message, _ = chat(runtime, world, "Count E-Series volumes", [tool_calls(("aggregate_objects", first))])
    selected = next(one["subject"]["selection_ref"] for one in message["claims"] if one["kind"] == "count")
    task = filter_repair_task(key="access_mode")
    task["asked"][0].update(about=[selected], evidence="property")
    changed = deepcopy(task)
    changed["conditions"][0]["value"] = "hot"

    def compose(request):
        draft = compose_latest_aggregate("sum")(request)
        draft["tool_calls"][0]["arguments"]["asked"] = task["asked"]
        return draft

    model = ScriptedAdapter([tool_calls(("aggregate_objects", task), ("aggregate_objects", changed)),
                             compose, tool_calls()], language="en")
    message = run_turn(ask_request("And total reserved bytes of those in cold mode?", turn_token="scope-filter-2",
                       credentials=credentials(model=turn_world.model_config())), runtime,
                       adapter_factory=lambda _: model, environ={})
    aggregates = [step for step in message["trace"] if step.get("tool") == "aggregate_objects"]
    assert [step.get("refusal_code") for step in aggregates] == [None, "malformed_request"]
    assert any(one.get("value", {}).get("number") == 400 for one in message["claims"])
    assert not any(one.get("value", {}).get("number") == 200 for one in message["claims"])
