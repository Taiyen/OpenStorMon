"""Only an executed complete primary aggregate proves a property-qualified count."""
from copy import deepcopy
import pytest
from pyxbotagent.compose.evidence import evidence_parts
from pyxbotagent.core.refs import Subject
from pyxbotagent.tools.aggregate import AggregateTask
from tests.agent.test_asked_evidence import evidence_world, _part

SCOPE = {"platform": "scality", "kind": "worker"}
ASK = {"form": "count", "about": [], "quantity": "standby worker", "evidence": "property"}

def made(world):
    args = {"operation": "count", "scope": SCOPE,
            "conditions": [{"key": "status_code", "op": "eq", "value": "standby"}]}
    return world.result("aggregate_objects", args=args, subject=Subject(scope=SCOPE),
                        summary={"task": AggregateTask.of(args).to_json(), "count": 2, "task_complete": True})

def test_executed_property_count_is_property_evidence(evidence_world):
    part = _part(made(evidence_world))
    assert evidence_parts(evidence_world.env, ASK, [part]) == [part]

@pytest.mark.parametrize("failure", ["no_execution", "incomplete", "task_incomplete", "no_number",
                                     "different_task", "different_quantity", "auxiliary_only"])
def test_recipe_or_auxiliary_predicate_does_not_prove_property_count(evidence_world, failure):
    result = made(evidence_world)
    ask = deepcopy(ASK)
    if failure == "no_execution":
        result.summary.pop("task")
    elif failure == "incomplete":
        result.complete = False
    elif failure == "task_incomplete":
        result.summary["task_complete"] = False
    elif failure == "no_number":
        result.summary["count"] = None
    elif failure == "different_task":
        result.summary["task"]["conditions"][0]["value"] = "offline"
    elif failure == "different_quantity":
        ask["quantity"] = "offline worker"
    evidence_world.env.store.put_result(evidence_world.env.ctx, result, {"rows": []})
    part = (_part(evidence_world.result("list_objects"), result) if failure == "auxiliary_only" else _part(result))
    assert evidence_parts(evidence_world.env, ask, [part]) == []
