"""A refused model property hypothesis may be inspected, but discovery is not the filtered answer."""
from copy import deepcopy
import json
import pytest
from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.ngclient.errors import NgHttpError
from tests.xbot_aggregate.test_aggregate import AggregateWorld, SCOPE, args, chat
from tests.xbot_aggregate.test_execution_lock import loops

SCOPE = {**SCOPE, "kind": "worker"}
BAD = {"key": "state", "op": "eq", "value": "standby"}
GOOD = {**BAD, "key": "deployment_band"}
LIST = {"scope": SCOPE, "conditions": [BAD], "count_only": True}
DISCOVERY = {"scope": SCOPE, "count_only": False}

class DiscoveryWorld(AggregateWorld):
    def __init__(self, status=400, *, independent=False):
        super().__init__(kind="worker")
        self.status = status
        self.definitions = [{"property_name": "deployment_band", "label": "Deployment band", "type": "text"},
                            {"property_name": "serial", "label": "Serial", "type": "text"}]
        for index, row in enumerate(self.items):
            row["configuration"] = {"deployment_band": "busy" if index == 1 else "standby", "serial": str(index)}
        if independent:
            from tools.offline_pilot import item
            self.items.append(item("independent", "vmware", "service"))
        self._queues.clear()
        self.metadata()
        self.add("GET", "exporter/v1/props/vmware/worker", response=self.definitions)
        for row in self.items:
            self.add("GET", "global_status", params={"item_id": row["item_id"]}, response=[])

    def _play(self, method, path, payload):
        if (method == "POST" and path == "architecture/items" and isinstance(payload, dict)
                and any(one.get("key") == "state" for one in payload.get("conditions") or [])):
            self.requests.append((method, path, deepcopy(payload)))
            raise NgHttpError(self.status, path, body="Unknown property", data={
                "property": "state", "available": ["deployment_band", "serial"], "available_total": 2})
        return super()._play(method, path, payload)


def correction(*, conditions=None):
    task = args("count", conditions=conditions or [GOOD])
    task.pop("scope")
    task["selection_ref"] = "s_1"
    task["asked"] = [{"form": "count", "about": ["s_1"], "quantity": "standby worker", "evidence": "property"}]
    return task


def compose(ref, *, kind="count", asked=None):
    return tool_calls(("compose_answer", {"claims": [{"kind": kind, "result_refs": [ref]}],
                                          **({"asked": asked} if asked else {}), "language": "en"}))


def limit(reason="ng_error"):
    return tool_calls(("compose_answer", {"claims": [{"kind": "unavailable", "result_refs": [],
                         "unavailable_reason": reason}], "language": "en"}))


def read_props(subject=None):
    return tool_calls(("read_properties", {"subject": subject or {"selection_ref": "s_1"}}))


def test_real_failed_filter_discovers_properties_then_executes_the_corrected_count(runtime, loops):
    task = correction()
    def take_hint(request):
        detail = json.loads(request["messages"][-1]["content"])["error"]["detail"]
        assert detail["property_discovery"]["arguments"] == DISCOVERY
        return tool_calls(("list_objects", detail["property_discovery"]["arguments"]))
    message, _ = chat(runtime, DiscoveryWorld(), "How many standby workers?", [
        tool_calls(("list_objects", LIST)), take_hint, read_props(),
        tool_calls(("aggregate_objects", task)), compose("r_4", asked=task["asked"]),
    ])
    assert any(one["kind"] == "count" and one["count"] == 2 and one["verification"]["passed"]
               for one in message["claims"]), message
    assert loops[0][1].task_plans[0]["conditions"] == [GOOD]


@pytest.mark.parametrize("source", ["list", "properties", "aggregate"])
def test_discovery_population_is_never_the_unfiltered_answer(runtime, source):
    steps = [tool_calls(("list_objects", LIST)), tool_calls(("list_objects", DISCOVERY))]
    ref = "r_1"
    if source == "properties":
        steps += [read_props()]
        ref = "r_2"
    if source == "aggregate":
        task = correction()
        task["conditions"] = []
        task["asked"] = [{"form": "count", "about": ["s_1"]}]
        steps += [tool_calls(("aggregate_objects", task))]
        ref = "r_2"
    message, _ = chat(runtime, DiscoveryWorld(), "How many standby workers?", steps + [compose(ref), limit()])
    assert not any(one["kind"] == "count" for one in message["claims"]), message
    assert any("property discovery" in step["summary"].lower() for step in message["trace"]), message


@pytest.mark.parametrize("fault", ["no_property_read", "wrong_subject", "explicit_key", "changed_value"])
def test_recovery_needs_same_population_property_proof_and_original_predicate(runtime, fault):
    task = correction()
    steps = [tool_calls(("list_objects", LIST)), tool_calls(("list_objects", DISCOVERY))]
    if fault != "no_property_read":
        steps += [read_props({"scope": SCOPE} if fault == "wrong_subject" else None)]
    if fault == "changed_value":
        task["conditions"] = [{**GOOD, "value": "busy"}]
        task["asked"][0]["quantity"] = "busy worker"
    steps += [tool_calls(("aggregate_objects", task))]
    ref = "r_3" if fault == "no_property_read" else "r_4"
    question = "How many workers have state standby?" if fault == "explicit_key" else "How many standby workers?"
    message, _ = chat(runtime, DiscoveryWorld(), question, steps + [compose(ref, asked=task["asked"]), limit(), tool_calls()])
    assert not any(one["kind"] == "count" for one in message["claims"]), message
    assert any("property discovery" in step["summary"].lower() for step in message["trace"]), message


@pytest.mark.parametrize("status", [401, 403])
def test_access_refusal_never_permits_discovery(runtime, status):
    world = DiscoveryWorld(status)
    message, _ = chat(runtime, world, "How many standby workers?", [
        tool_calls(("list_objects", LIST)), tool_calls(("list_objects", DISCOVERY)), limit("no_access"),
    ])
    posts = [body for method, path, body in world.requests if method == "POST" and path == "architecture/items"]
    assert len(posts) == 1, posts
    assert any("not run again" in step["summary"] for step in message["trace"]), message



def test_discovery_call_is_exact_once_and_keeps_every_other_predicate(monkeypatch):
    from types import SimpleNamespace
    from tests.agent.test_q14_refused_reads import _property_refused_turn, _blocked
    from pyxbotagent.agent.loop import _consume_property_discovery, call_key
    other = {"key": "serial", "op": "eq", "value": "0"}
    turn, before, outcome, _ = _property_refused_turn(monkeypatch, key="state", kind="worker",
        replacement="deployment_band", definitions=[{"property_name": "deployment_band", "label": "Deployment band"}],
        conditions=[BAD, other])
    fixed = outcome.refusal.detail["property_discovery"]["arguments"]
    assert fixed == {**before, "count_only": False, "conditions": [other]}
    assert not _blocked(turn, fixed)
    for wrong in [
        {**fixed, "count_only": True}, {**fixed, "conditions": []},
        {**fixed, "scope": {"kind": "worker"}},
        {**fixed, "conditions": [{**other, "value": "1"}]},
        {**fixed, "conditions": [{**other, "op": "ne"}]},
        {**fixed, "conditions": [{**other, "unit": "GiB"}]},
    ]:
        assert _blocked(turn, wrong), wrong
    turn.tctx, turn.turn_seq = SimpleNamespace(sentence="How many standby workers?"), 1
    assert _consume_property_discovery(turn, "list_objects", call_key("list_objects", fixed))
    assert _blocked(turn, fixed)


def test_discovery_guard_survives_the_composers_second_loop(runtime, loops, monkeypatch):
    from pyxbotagent.agent import runner
    from pyxbotagent.compose.asked import Gap
    seen = 0
    def first_gap(*_args, **_kwargs):
        nonlocal seen
        seen += 1
        return [Gap("count", "Try the answer again.", "The filtered count was not read.")] if seen == 1 else []
    monkeypatch.setattr(runner, "coverage_gaps", first_gap)
    message, _ = chat(runtime, DiscoveryWorld(), "How many standby workers?", [
        tool_calls(("list_objects", LIST)), tool_calls(("list_objects", DISCOVERY)), read_props(), limit(),
        compose("r_2"), limit(),
    ])
    assert len(loops) == 2
    assert not any(one["kind"] == "count" for one in message["claims"]), message
    assert any("property discovery" in step["summary"].lower() for step in message["trace"]), message


def test_discovery_marker_does_not_restrict_a_new_user_turn(runtime):
    from pyxbotagent.adapters import ScriptedAdapter
    from pyxbotagent.agent.runner import run_turn
    from pyxbotagent.testing import ask_request, credentials, turn_world
    world = DiscoveryWorld()
    first, _ = chat(runtime, world, "How many standby workers?", [
        tool_calls(("list_objects", LIST)), tool_calls(("list_objects", DISCOVERY)), limit(),
    ])
    assert first["turn_seq"] == 1
    model = ScriptedAdapter([tool_calls(("list_objects", {"scope": SCOPE, "count_only": True})), compose("r_2")],
                            language="en")
    message = run_turn(ask_request("How many workers in total?", turn_token="discovery-next-turn",
                       credentials=credentials(model=turn_world.model_config())), runtime,
                       adapter_factory=lambda _: model, environ={})
    assert message["turn_seq"] == 2
    assert any(one["kind"] == "count" and one["count"] == 3 for one in message["claims"]), message



def test_a_filtered_count_does_not_unlock_an_unfiltered_draft_beside_it(runtime):
    task = correction()
    message, _ = chat(runtime, DiscoveryWorld(), "How many standby workers?", [
        tool_calls(("list_objects", LIST)), tool_calls(("list_objects", DISCOVERY)), read_props(),
        tool_calls(("aggregate_objects", task)),
        tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": ["r_4"]},
                                                 {"kind": "count", "result_refs": ["r_1"]}],
                   "asked": task["asked"], "language": "en"})),
        compose("r_4", asked=task["asked"]),
    ])
    assert [one["count"] for one in message["claims"] if one["kind"] == "count"] == [2], message
    assert any("property discovery" in step["summary"].lower() for step in message["trace"]), message


def test_unavailable_does_not_unlock_an_unfiltered_discovery_table(runtime):
    message, _ = chat(runtime, DiscoveryWorld(), "How many standby workers?", [
        tool_calls(("list_objects", LIST)), tool_calls(("list_objects", DISCOVERY)),
        tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": ["r_1"]},
                   {"kind": "unavailable", "result_refs": [], "unavailable_reason": "ng_error"}], "language": "en"})),
        limit(),
    ])
    assert not any(one["kind"] == "count" for one in message["claims"]), message
    assert any("property discovery" in step["summary"].lower() for step in message["trace"]), message


def test_independent_count_can_accompany_the_honest_discovery_limitation(runtime):
    message, _ = chat(runtime, DiscoveryWorld(independent=True), "Count standby workers and services", [
        tool_calls(("list_objects", LIST)), tool_calls(("list_objects", DISCOVERY)),
        tool_calls(("list_objects", {"scope": {**SCOPE, "kind": "service"}, "count_only": True})),
        tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": ["r_2"]},
                   {"kind": "unavailable", "result_refs": [], "unavailable_reason": "ng_error"}], "language": "en"})),
    ])
    assert [one["count"] for one in message["claims"] if one["kind"] == "count"] == [1], message
    assert any(one["kind"] == "unavailable" for one in message["claims"]), message


def test_the_discovery_call_without_the_default_count_only_is_the_same_inspection(runtime, loops):
    # live, 4 Oct 2026 (Haiku, target network-1157 "which fortiswitch ports are down right now?"): after NG refused
    # 'state', the listing without that condition was sent without "count_only": false and was not run again
    task = correction()
    plain = {key: value for key, value in DISCOVERY.items() if key != "count_only"}
    message, _ = chat(runtime, DiscoveryWorld(), "How many standby workers?", [
        tool_calls(("list_objects", LIST)), tool_calls(("list_objects", plain)), read_props(),
        tool_calls(("aggregate_objects", task)), compose("r_4", asked=task["asked"]),
    ])
    steps = [step for step in message["trace"] if step.get("tool") == "list_objects"]
    assert [step.get("refusal_code") for step in steps] == ["ng_error", None], steps
    assert any(one["kind"] == "count" and one["count"] == 2 and one["verification"]["passed"]
               for one in message["claims"]), message
