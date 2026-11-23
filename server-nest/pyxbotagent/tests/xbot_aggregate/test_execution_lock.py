"""An unsuccessful executor keeps the request, while equivalent readers may still answer it."""

from copy import deepcopy

import pytest

from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent import runner
from pyxbotagent.agent.loop import LoopLimits, run_loop
from pyxbotagent.catalog import load_catalog
from pyxbotagent.compose.asked import Gap
from pyxbotagent.core.errors import NgError
from pyxbotagent.tools.registry import call_tool
from pyxbotagent.testing import tool_ctx
from pyxbotagent.testing.fake_ng import request_key
from pyxbotagent.tools.aggregate import AggregateTask
from pyxbotagent.tools.registry import REGISTRY
from tests.xbot_aggregate.test_aggregate import AggregateWorld, SCOPE, args, chat


class FirstConfigurationReadFails(AggregateWorld):
    def __init__(self, **kwargs):
        super().__init__(**kwargs)
        self.failed = False

    def _play(self, method, path, payload):
        if method == "POST" and path == "exporter/configuration" and not self.failed:
            self.failed = True
            raise NgError(500, path, "status", "temporary read failure")
        return super()._play(method, path, payload)


@pytest.fixture
def agent_catalog():
    return load_catalog()


@pytest.fixture
def loops(monkeypatch):
    found = []
    original = runner.run_loop

    def recorded(**kwargs):
        result = original(**kwargs)
        found.append((deepcopy(kwargs.get("task_constraints")), result))
        return result

    monkeypatch.setattr(runner, "run_loop", recorded)
    return found


def compose(kind, ref, asked):
    return tool_calls(("compose_answer", {"claims": [{"kind": kind, "result_refs": [ref]}],
                                          "asked": asked, "language": "en"}))


@pytest.mark.parametrize("operation", ["count", "sum"])
def test_refusal_allows_an_equivalent_reader_without_an_execution_plan(runtime, loops, operation):
    task = args(operation)
    world = FirstConfigurationReadFails()
    alternative = (("list_objects", {"scope": SCOPE, "count_only": True}) if operation == "count" else
                   ("read_properties", {"subject": {"scope": SCOPE}, "properties": ["hw_numCpuCores"],
                                        "set_aggregate": "sum"}))
    kind = "count" if operation == "count" else "value"
    message, model = chat(runtime, world, "How many VMware ESXi hosts?" if operation == "count" else
                          "Total CPU cores of VMware ESXi hosts?", [
        tool_calls(("aggregate_objects", task)), tool_calls(alternative), compose(kind, "r_2", task["asked"]),
    ])
    assert len(model.requests) == 3, message
    claim = next(one for one in message["claims"] if one["kind"] == kind)
    assert claim["verification"]["passed"], message
    assert (claim["count"] if operation == "count" else claim["value"]["number"]) == (3 if operation == "count" else 120)
    assert not loops[0][1].task_plans
    assert AggregateTask.of(loops[0][1].task_constraints[0]) == AggregateTask.of(task)


@pytest.mark.parametrize("operation", ["count", "sum"])
def test_alternative_reader_keeps_the_filter_missing_from_the_restatement(runtime, loops, operation):
    scope = {**SCOPE, "kind": "vm"}
    conditions = [{"key": "power_state", "op": "eq", "value": "running"}]
    task = args(operation, scope=scope, conditions=conditions)
    steps = [tool_calls(("aggregate_objects", task)),
             tool_calls(("list_objects", {"scope": scope})),
             tool_calls(("narrow_selection", {"selection_ref": "s_2", "conditions": conditions}))]
    if operation == "sum":
        steps.append(tool_calls(("read_properties", {"subject": {"selection_ref": "s_3"},
                                 "properties": ["hw_numCpuCores"], "set_aggregate": "sum"})))
    kind, ref = ("count", "r_3") if operation == "count" else ("value", "r_4")
    message, model = chat(runtime, FirstConfigurationReadFails(kind="vm"),
                          "Count running VMware VMs" if operation == "count" else
                          "Total CPU cores of running VMware VMs", steps + [compose(kind, ref, task["asked"]), tool_calls()])
    assert len(model.requests) == len(steps) + 1, message
    claim = next(one for one in message["claims"] if one["kind"] == kind)
    assert claim["verification"]["passed"]
    assert (claim["count"] if operation == "count" else claim["value"]["number"]) == (2 if operation == "count" else 80)
    assert not loops[0][1].task_plans
    assert loops[0][1].task_constraints[0]["conditions"] == conditions


@pytest.mark.parametrize("wrong", ["quantity", "subject", "filter"])
def test_alternative_reader_cannot_change_the_original_request(runtime, wrong):
    scope = {**SCOPE, "kind": "vm"}
    conditions = [{"key": "power_state", "op": "eq", "value": "running"}]
    task = args(scope=scope, conditions=conditions if wrong == "filter" else [])
    world = FirstConfigurationReadFails(kind="vm")
    subject = {"scope": scope} if wrong != "subject" else {"object_ref": "o_1"}
    prop = "hw_numCpuThreads" if wrong == "quantity" else "hw_numCpuCores"
    message, model = chat(runtime, world, "Total CPU cores of VMware VMs?", [
        tool_calls(("aggregate_objects", task)),
        tool_calls(("read_properties", {"subject": subject, "properties": [prop], "set_aggregate": "sum"})),
        compose("value", "r_2", task["asked"]), tool_calls(),
    ])
    assert len(model.requests) == 4, message
    assert not any(one["kind"] == "value" for one in message["claims"]), message
    assert any("original conditions" in step["summary"] for step in message["trace"]), message


def test_failed_constraints_survive_the_runners_second_loop(runtime, loops, monkeypatch):
    original = runner.coverage_gaps
    checks = []

    def gap_once(composed, env):
        checks.append(True)
        return [Gap("count", "Recheck the filtered count.", "The count needs a recheck.")] if len(checks) == 1 else original(composed, env)

    monkeypatch.setattr(runner, "coverage_gaps", gap_once)
    scope = {**SCOPE, "kind": "vm"}
    conditions = [{"key": "state", "op": "eq", "value": "running"}]
    task = args("count", scope=scope, conditions=conditions)
    message, model = chat(runtime, AggregateWorld(kind="vm"), "Count running VMware VMs", [
        tool_calls(("aggregate_objects", task)),
        tool_calls(("compose_answer", {"claims": [{"kind": "unavailable", "result_refs": [],
                    "unavailable_reason": "unknown_measure"}], "language": "en"})),
        tool_calls(("list_objects", {"scope": scope, "count_only": True})),
        compose("count", "r_2", task["asked"]), tool_calls(),
    ])
    assert len(model.requests) == 5, message
    assert len(loops) == 2
    assert loops[1][0] == loops[0][1].task_constraints == {0: AggregateTask.of(task).to_json()}
    assert not loops[0][1].task_plans and not loops[1][1].task_plans
    assert not any(one["kind"] == "count" for one in message["claims"]), message
    assert any("original conditions" in step["summary"] for step in message["trace"]), message


@pytest.mark.parametrize("result_kind", ["zero", "false", "unknown", "partial", "refusal", "mismatched_task"])
def test_only_a_numeric_aggregate_result_commits_the_plan(store, ctx, clock, monkeypatch, result_kind):
    world = FirstConfigurationReadFails() if result_kind == "refusal" else AggregateWorld(
        missing=(0, 1, 2) if result_kind == "unknown" else (1,) if result_kind == "partial" else ())
    if result_kind == "zero":
        for item in world.items:
            item["configuration"]["hw_numCpuCores"] = 0
    if result_kind in {"false", "mismatched_task"}:
        original = REGISTRY.call

        def with_boolean(name, tctx, store, ng, arguments):
            outcome = original(name, tctx, store, ng, arguments)
            if outcome.ok and name == "aggregate_objects":
                result = store.get_result(tctx.call, outcome.answer.refs_out.result_ref)
                if result_kind == "false":
                    outcome.answer.summary["set"]["value"] = False
                    result.summary["set"]["value"] = False
                else:
                    result.summary["task"]["quantity"] = "CPU threads"
                store.put_result(tctx.call, result, store.read_result_data(tctx.call, result.ref))
            return outcome

        monkeypatch.setattr(REGISTRY, "call", with_boolean)
    task = args()
    result = run_loop(adapter=ScriptedAdapter([tool_calls(("aggregate_objects", task))]), profile_id="test",
                      messages=[], tools=[{"name": "aggregate_objects"}], registry=REGISTRY,
                      tctx=tool_ctx(call=ctx, clock=clock, catalog=load_catalog()), store=store, ng=world,
                      limits=LoopLimits(max_model_calls=1), checkpoint=lambda: None, remaining_s=lambda: 120,
                      clock=clock, turn_seq=1, thread_id=ctx.thread_id)
    assert AggregateTask.of(result.task_constraints[0]) == AggregateTask.of(task)
    assert bool(result.task_plans) == (result_kind in {"zero", "partial"})
    assert result.programmatic == (result_kind in {"zero", "partial"})
    if result_kind in {"zero", "partial"}:
        assert result.task_plans == {0: AggregateTask.of(task).to_json()}


def test_a_zero_count_commits_its_successful_plan(runtime, loops):
    task = args("count", scope={**SCOPE, "kind": "vm"}, conditions=[
        {"key": "power_state", "op": "eq", "value": "running"}])
    message, model = chat(runtime, AggregateWorld(kind="vm", states=("poweredOff",) * 3),
                          "Count running VMware VMs", [tool_calls(("aggregate_objects", task)), tool_calls()])
    assert len(model.requests) == 1, message
    assert loops[0][1].task_plans == {0: AggregateTask.of(task).to_json()}
    assert any(one["kind"] == "none_passed" and one["set_size"] == 3 and one["verification"]["passed"]
               for one in message["claims"]), message


def test_a_successful_aggregate_keeps_another_requested_part(runtime, loops):
    task = args()
    task["asked"].append({"form": "count", "about": []})
    message, model = chat(runtime, AggregateWorld(), "Total CPU cores and count of VMware ESXi hosts?", [
        tool_calls(("aggregate_objects", task)),
        tool_calls(("list_objects", {"scope": SCOPE, "count_only": True})),
        tool_calls(("compose_answer", {"claims": [{"kind": "value", "result_refs": ["r_2"]},
                  {"kind": "count", "result_refs": ["r_3"]}], "language": "en"})),
    ])
    assert len(model.requests) == 3, message
    assert any(one.get("value", {}).get("number") == 120 for one in message["claims"])
    assert any(one.get("count") == 3 for one in message["claims"])
    assert loops[0][1].task_plans == {0: AggregateTask.of(task).to_json()}


def test_an_ambiguous_quantity_cannot_be_resolved_by_silently_picking_one_property(runtime):
    task = args(quantity="CPU")
    message, model = chat(runtime, AggregateWorld(), "Total CPU of VMware ESXi hosts?", [
        tool_calls(("aggregate_objects", task)),
        tool_calls(("read_properties", {"subject": {"scope": SCOPE}, "properties": ["hw_numCpuCores"],
                                        "set_aggregate": "sum"})),
        compose("value", "r_1", task["asked"]), tool_calls(),
    ])
    assert len(model.requests) == 4, message
    assert not any(one["kind"] == "value" for one in message["claims"]), message


def test_ng_literal_filter_does_not_replace_the_aggregate_state_filter(runtime):
    scope = {**SCOPE, "kind": "vm"}
    conditions = [{"key": "power_state", "op": "eq", "value": "running"}]
    task = args("count", scope=scope, conditions=conditions)
    world = FirstConfigurationReadFails(kind="vm", states=("running", "poweredOn", "poweredOff"))
    world.add("POST", "architecture/items", body={
        "subject": {"class": "virtualization", "hw_type": "vmware", "subsystem": "vm"},
        "conditions": conditions, "count": True}, response={"count": 1})
    message, model = chat(runtime, world, "Count running VMware VMs", [
        tool_calls(("aggregate_objects", task)),
        tool_calls(("list_objects", {"scope": scope, "conditions": conditions, "count_only": True})),
        compose("count", "r_2", task["asked"]), tool_calls(),
    ])
    assert len(model.requests) == 4, message
    assert not any(one["kind"] == "count" for one in message["claims"]), message
    assert any("original conditions" in step["summary"] for step in message["trace"]), message


class NamedPartitionWorld(AggregateWorld):
    """The public labels differ from both canonical platform and kind keys."""

    def __init__(self, *, ambiguous=False):
        super().__init__(kind="guest")
        self._queues.clear()  # replace the generated VMware fixture, do not queue a later metadata change
        for row in self.items:
            row["hw_type"] = "orbit"
        self.metadata()
        base = "architecture/class/virtualization"
        self._queues.pop(request_key("GET", base + "/hw_types", None))
        self._queues.pop(request_key("GET", base + "/hw_type/orbit/subsystems", None))
        self.add("GET", base + "/hw_types", response=[{"hw_type": "orbit", "label": "Orbit Suite"}])
        kinds = [{"subsystem": "guest", "label": "Partition"}]
        if ambiguous:
            kinds.append({"subsystem": "partition_backup", "label": "Partition"})
        self.add("GET", base + "/hw_type/orbit/subsystems", response=kinds)


def test_tool_proved_scope_corrections_preserve_the_counted_label(runtime, loops):
    first = args("count", scope={"platform": "orbit-suite", "kind": "partition"})
    first["asked"][0]["quantity"] = "partition"
    second = deepcopy(first)
    second["scope"]["platform"] = "orbit"
    third = deepcopy(second)
    third["scope"]["kind"] = "guest"
    message, model = chat(runtime, NamedPartitionWorld(), "How many Orbit Suite partitions are there?", [
        tool_calls(("aggregate_objects", first)),
        tool_calls(("aggregate_objects", second)),
        tool_calls(("aggregate_objects", third)),
        compose("count", "r_2", first["asked"]), tool_calls(),
    ])
    assert any(one.get("count") == 3 and one["verification"]["passed"] for one in message["claims"]), [step["summary"] for step in message["trace"]]
    assert sum(step.get("refusal_code") == "unknown_scope_value" for step in message["trace"]) == 2
    assert len(model.requests) == 4, message
    assert loops[0][1].task_asked == first["asked"]
    assert loops[0][1].task_plans[0] == AggregateTask.of(third).to_json()


@pytest.mark.parametrize("ambiguous,quantity", [(True, "partition"), (False, "unrelated host")])
def test_count_label_cannot_resolve_an_ambiguous_or_different_kind(runtime, ambiguous, quantity):
    task = args("count", scope={"platform": "orbit", "kind": "guest"})
    task["asked"][0]["quantity"] = quantity
    message, _ = chat(runtime, NamedPartitionWorld(ambiguous=ambiguous),
                       "How many Orbit Suite partitions are there?", [
        tool_calls(("platforms", {})),
        tool_calls(("aggregate_objects", task)), tool_calls(),
    ])
    assert not any(one["kind"] == "count" for one in message["claims"]), message
    assert any("does not match" in step["summary"] for step in message["trace"]), message


@pytest.mark.parametrize("ambiguous,quantity,expected", [
    (False, "partitions", 3), (True, "partition", None), (False, "unrelated host", None),
])
def test_public_count_checks_the_whole_ng_label_before_reading_values(ctx, store, clock, agent_catalog,
                                                                     ambiguous, quantity, expected):
    world = NamedPartitionWorld(ambiguous=ambiguous)
    task = args("count", scope={"platform": "orbit", "kind": "guest"})
    task["asked"][0]["quantity"] = quantity
    outcome = call_tool("aggregate_objects", tool_ctx(call=ctx, clock=clock, catalog=agent_catalog),
                        store, world, task)
    if expected is None:
        assert outcome.refusal_code == "malformed_request", outcome.to_json()
        assert not any(method == "POST" and path == "exporter/configuration"
                       for method, path, _body in world.requests)
    else:
        assert outcome.ok and outcome.answer.summary["count"] == expected, outcome.to_json()


@pytest.mark.parametrize("subject_kind", ["scope", "selection"])
@pytest.mark.parametrize("wrong", ["form", "about", "state"])
def test_count_rejects_structural_mismatches_before_any_read(ctx, store, clock, agent_catalog,
                                                           subject_kind, wrong):
    world = AggregateWorld()
    tctx = tool_ctx(call=ctx, clock=clock, catalog=agent_catalog)
    task = args("count")
    if subject_kind == "selection":
        listed = call_tool("list_objects", tctx, store, world, {"scope": SCOPE})
        assert listed.ok
        task.pop("scope")
        task["selection_ref"] = listed.answer.refs_out.selection_ref
    task["asked"] = [{"form": "count", "about": []}]
    task["asked"][0].update({"form": "total"} if wrong == "form" else
                             {"about": ["s_999"]} if wrong == "about" else {"in_state": "running"})
    world.requests.clear()
    outcome = call_tool("aggregate_objects", tctx, store, world, task)
    assert outcome.refusal_code == ("unknown_ref" if wrong == "about" else "malformed_request"), outcome.to_json()
    assert wrong != "about" or "s_999" in outcome.refusal.message
    assert world.requests == []


def test_the_refusal_names_the_read_that_answers_the_task_and_the_draft_it_takes(runtime, loops):
    # virt-other-2597 (5 Oct): a set total read with read_properties was drafted as property and count and refused
    # five times with no word of what would pass
    task = args("sum")
    world = FirstConfigurationReadFails()
    message, model = chat(runtime, world, "Total CPU cores of VMware ESXi hosts?", [
        tool_calls(("aggregate_objects", task)),
        tool_calls(("read_properties", {"subject": {"scope": SCOPE}, "properties": ["hw_numCpuCores"],
                                        "set_aggregate": "sum"})),
        compose("property", "r_2", task["asked"]), compose("value", "r_2", task["asked"])])
    told = [one["content"] for one in model.requests[3]["messages"] if one.get("role") == "tool"][-1]
    assert "r_2 answers it: draft one value claim over r_2." in told, told
    claim = next(one for one in message["claims"] if one["kind"] == "value")
    assert claim["verification"]["passed"] and claim["value"]["number"] == 120, message


def test_the_hint_names_one_read_plainly_and_otherwise_only_with_the_property_it_would_take(monkeypatch):
    # review of 5 Oct: with no property found for the words, any property total over the same objects passes, so a
    # memory total must never be pointed at for 'disk capacity'
    from types import SimpleNamespace

    from pyxbotagent.agent import loop
    from pyxbotagent.tools import aggregate

    results = {"r_2": SimpleNamespace(summary={"set": {"property": "memory_size"}}),
               "r_3": SimpleNamespace(summary={"set": {"property": "disk_capacity"}})}
    monkeypatch.setattr(loop, "_held_result", lambda store, tctx, ref: results.get(ref))
    monkeypatch.setattr(aggregate, "result_answers_task", lambda *a, **k: True)
    size = SimpleNamespace(ref="m_7", measure_kind="metric", key="size",
                           grain=SimpleNamespace(platform="ecs", kind="bucket"))
    turn = SimpleNamespace(store=SimpleNamespace(list_measure_refs=lambda _ctx: [size]),
                           tctx=SimpleNamespace(call=None))

    def hint(refs, task):
        out = SimpleNamespace(task_constraints={0: task}, task_plans={}, refs_made=refs)
        return loop._answering_hint(turn, out, set())

    closed, opened = {"operation": "sum"}, {"operation": "sum", "quantity_open": True}
    assert hint(["r_2"], closed) == " r_2 answers it: draft one value claim over r_2."
    assert hint(["r_2"], opened) == (" r_2 (the value of memory_size) answers it only if that property is the quantity "
                                     "asked: draft one value claim over the one that is, or explain the limitation.")
    assert hint(["r_2", "r_3"], closed).startswith(" r_2 (the value of memory_size), r_3 (the value of disk_capacity) "
                                                   "each answer it only if")
    assert hint(["o_1"], closed) == ""
    # live 11 Oct (ECS buckets): nothing read answers a held sum of the key of a metric the conversation holds
    bucket = {"operation": "sum", "quantity": "size", "scope": {"platform": "ecs", "kind": "bucket"}}
    assert hint(["o_1"], bucket) == (" size is a metric of these objects (m_7), not a property: read_metrics over "
                                     "the same subject with measure_ref m_7, values last and set_aggregate sum "
                                     "answers it; draft one value claim over that read.")
    assert hint(["o_1"], {**bucket, "quantity": "used capacity"}) == ""
    assert hint(["o_1"], {**bucket, "scope": {"platform": "ecs", "kind": "namespace"}}) == ""


@pytest.mark.parametrize("quantity,values,answers", [("size", "last", True), ("size", None, True),
                                                     ("used capacity", "last", False), ("size", "max", False)])
def test_a_metric_sum_answers_a_held_sum_only_of_its_own_key_and_newest_samples(monkeypatch, quantity, values,
                                                                                 answers):
    # live 11 Oct (ECS buckets): Size is a metric of a bucket, never a property, so only a read_metrics set sum of
    # that very key over the same objects can answer the sum the model sent for it
    from types import SimpleNamespace

    from pyxbotagent.tools import aggregate

    monkeypatch.setattr(aggregate, "_same_population", lambda *a, **k: True)
    scope = {"platform": "ecs", "kind": "bucket"}
    result = SimpleNamespace(recipe=SimpleNamespace(tool="read_metrics", args={"subject": {"scope": scope}}),
                             summary={"set": {"mode": "sum", "value": 42}, "measure": {"key": "size"},
                                      "values": values})
    task = {"operation": "sum", "quantity": quantity, "scope": scope, "conditions": []}
    assert aggregate.result_answers_task(None, None, result, task, kind="value") is answers
