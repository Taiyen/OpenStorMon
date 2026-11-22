from copy import deepcopy
import json

import pytest

from pyxbotagent.agent.runner import default_registry
from tools.export_offline_dataset import comparable, targets, check_case_identity, require_replay_success
from tools.offline_pilot import PILOT_CASES


def test_three_runs_must_match_and_each_pass_the_gate():
    case = {"case": "one", "question": "Q", "scenario_group": "G", "split": "test",
            "evaluation": {"fulfilled": True, "falsehoods": []}}
    run = {"contract_sha256": "abc", "final_contract_sha256": "abc", "cases": [{**case, "case": name} for name in PILOT_CASES]}
    runs = [{**deepcopy(run), "run_id": str(n)} for n in range(3)]
    comparable(runs, "abc")
    for changed in ({**run, "contract_sha256": "old"}, {**run, "final_contract_sha256": "changed"},
                    {**run, "cases": [{**case, "evaluation": {"fulfilled": False, "falsehoods": []}}]},
                    {**run, "cases": [{**case, "evaluation": {"fulfilled": True, "falsehoods": ["wrong count"]}}]}):
        with pytest.raises(ValueError):
            comparable([runs[0], runs[1], {**changed, "run_id": "2"}], "abc")
    with pytest.raises(ValueError):
        comparable([run, run], "abc")
    with pytest.raises(ValueError, match="distinct"):
        comparable([runs[0], runs[0], runs[0]], "abc")


def recording(args, *, error=False, used=True):
    request = {"messages": [], "tools": [{"function": {"name": name}} for name in [*default_registry().names(), "compose_answer"]]}
    call = {"id": "call-1", "type": "function", "function": {"name": "health", "arguments": json.dumps(args)}}
    response = {"tool": "health", "refs_out": {"result_ref": "r_1"}}
    if error:
        response["error"] = {"code": "no_access"}
    return {"calls": [{"request": request, "response": {"choices": [{"message": {
        "role": "assistant", "content": None, "tool_calls": [call]}}]}}, {"request": {"messages": [
        {"role": "tool", "tool_call_id": "call-1", "content": json.dumps(response)}]}}]}, {
            "claims": [{"source": {"result_refs": ["r_1" if used else "r_2"]}}]}


def test_export_uses_only_valid_successful_calls_in_the_final_evidence():
    rows, rejected = targets(*recording({}))
    assert len(rows) == 1 and not rejected
    for args, options in (({"view": "invented"}, {}), ({}, {"error": True}), ({}, {"used": False})):
        rows, rejected = targets(*recording(args, **options))
        assert not rows and rejected


def test_connection_probe_cannot_become_a_training_target():
    data, message = recording({})
    data["calls"][0]["request"]["tools"] = [{"function": {"name": "find_host"}}]
    assert targets(data, message) == ([], [])


def test_repeated_tool_call_id_is_not_a_proof_of_execution():
    data, message = recording({})
    data["calls"].insert(0, deepcopy(data["calls"][0]))
    assert targets(data, message)[0] == []


def test_multiple_finish_calls_cannot_be_exported_as_one_executed_target():
    data, message = recording({})
    calls = data["calls"][0]["response"]["choices"][0]["message"]["tool_calls"]
    calls[0]["function"] = {"name": "compose_answer", "arguments": json.dumps({
        "claims": [{"kind": "count", "result_refs": ["r_1"]}], "language": "en"})}
    second = deepcopy(calls[0])
    second["id"] = "another"
    calls.append(second)
    message["claims"][0]["verification"] = {"passed": True}
    assert targets(data, message)[0] == []


def test_canonical_validation_group_cannot_be_renamed_into_train():
    ident = "property_volume_identifiers_not_found_001"
    corpus = {ident: {"scenario_group": "canonical", "proposed_split": {"split": "validation"},
                      "turns": [{"user": "Q"}]}}
    case = {"case": "absent_volume", "scenario_id": ident, "scenario_group": "canonical", "split": "validation", "question": "Q"}
    check_case_identity(case, corpus)
    with pytest.raises(ValueError):
        check_case_identity({**case, "scenario_group": "renamed", "split": "train"}, corpus)


def test_failed_replay_cannot_be_overruled_by_the_summary():
    success = {"evaluation": {"fulfilled": True, "failures": [], "falsehoods": []}}
    failure = {"evaluation": {"fulfilled": False, "failures": ["not ready"], "falsehoods": []}}
    require_replay_success(success, success, success)
    with pytest.raises(ValueError):
        require_replay_success(failure, success, failure)
