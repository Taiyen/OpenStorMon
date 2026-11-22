"""Export verified next-tool targets from three comparable pilots; never bless failed steps or split groups."""

from __future__ import annotations

import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "src"), str(ROOT)]

from pyxbotagent.agent.runner import default_registry
from pyxbotagent.core import schemas
from pyxbotagent.core.ids import refs_in
from tools.offline_pilot import APPROVED, PILOT_CASES, QUESTIONS, contract_hash
from tools.replay_offline_pilot import replay


def read(path):
    return json.loads(Path(path).read_text())


def comparable(summaries, version):
    if len(summaries) != 3:
        raise ValueError("Exactly three declared pilot runs are required")
    fields = ("contract_sha256", "scenarios_sha256", "world_spec_sha256", "profile", "model", "temperature")
    reference = summaries[0]
    cases = [(one["case"], one["question"], one["scenario_group"], one["split"]) for one in reference["cases"]]
    if not cases or len({case[0] for case in cases}) != len(cases):
        raise ValueError("Pilot cases must be nonempty and unique")
    if {case[0] for case in cases} != set(PILOT_CASES):
        raise ValueError("The declared pilot scope is incomplete")
    if len({run.get("run_id") for run in summaries}) != 3 or any(not run.get("run_id") for run in summaries):
        raise ValueError("Three distinct live run identities are required")
    for run in summaries:
        if any(run.get(key) != reference.get(key) for key in fields):
            raise ValueError("Runs are not comparable")
        if run["contract_sha256"] != version or run["final_contract_sha256"] != version:
            raise ValueError("The source is not the measured contract")
        if [(one["case"], one["question"], one["scenario_group"], one["split"]) for one in run["cases"]] != cases:
            raise ValueError("Pilot scope changed between runs")
        if any(one["evaluation"]["falsehoods"] for one in run["cases"]):
            raise ValueError("A pilot contains falsehoods")
        if sum(one["evaluation"]["fulfilled"] for one in run["cases"]) / len(cases) < .9:
            raise ValueError("A pilot did not reach 90 percent fulfillment")


def targets(recording, final_message):
    """Only actual full-interface requests whose returned calls passed schema and tool execution checks."""
    registry = default_registry()
    responses = {}
    ids = Counter(tool_call.get("id") for call in recording["calls"]
                  for choice in call.get("response", {}).get("choices", [])
                  for tool_call in choice.get("message", {}).get("tool_calls", []))
    for call in recording["calls"]:
        for message in call.get("request", {}).get("messages", []):
            if message.get("role") == "tool":
                try:
                    responses[message["tool_call_id"]] = json.loads(message["content"])
                except (KeyError, TypeError, ValueError):
                    continue
    needed = set(refs_in(final_message["claims"]))
    used_calls = set()
    for call in reversed(recording["calls"]):
        for choice in call.get("response", {}).get("choices", []):
            for tool_call in reversed(choice.get("message", {}).get("tool_calls", [])):
                outcome = responses.get(tool_call.get("id")) or {}
                if set(refs_in(outcome.get("refs_out", {}))) & needed:
                    used_calls.add(tool_call["id"])
                    args = tool_call["function"].get("arguments", {})
                    try:
                        needed.update(refs_in(json.loads(args) if isinstance(args, str) else args))
                    except ValueError:
                        continue
    accepted, excluded = [], []
    for index, call in enumerate(recording["calls"]):
        request = call.get("request", {})
        offered = {tool.get("function", {}).get("name") for tool in request.get("tools", [])}
        if "compose_answer" not in offered or not set(registry.names()) <= offered:
            continue  # Provider connection checks and token probes are not training examples.
        choices = call.get("response", {}).get("choices", [])
        message = choices[0].get("message", {}) if len(choices) == 1 else {}
        tool_calls = message.get("tool_calls", [])
        valid = bool(tool_calls) and not message.get("content")
        reasons = []
        for tool_call in tool_calls:
            function = tool_call.get("function", {})
            name = function.get("name")
            spec = registry.get(name)
            try:
                args = json.loads(function["arguments"]) if isinstance(function.get("arguments"), str) else function["arguments"]
                input_ref = schemas.tool_input_ref("compose_answer") if name == "compose_answer" else spec.input_ref if spec else None
                valid_args = input_ref is not None and not schemas.errors(args, input_ref)
            except (KeyError, TypeError, ValueError):
                valid_args = False
            outcome = responses.get(tool_call.get("id"))
            finished_refs = {ref for claim in final_message["claims"] if claim.get("verification", {}).get("passed")
                             for ref in claim.get("source", {}).get("result_refs", [])}
            finish_proven = (name == "compose_answer" and len(tool_calls) == 1 and valid_args
                            and bool(args.get("claims")) and all(draft.get("kind") in ("count", "absence")
                                and set(draft.get("result_refs", [])) <= finished_refs and draft.get("result_refs")
                                for draft in args["claims"]))
            executed = finish_proven if name == "compose_answer" else (
                outcome is not None and outcome.get("tool") == name and not outcome.get("error"))
            used = name == "compose_answer" or tool_call.get("id") in used_calls
            if not valid_args or not executed or not used or ids[tool_call.get("id")] != 1:
                valid = False
                reasons.append(f"{name}: invalid arguments, unsuccessful execution or outside final evidence")
        if valid:
            accepted.append({"http_call_index": index, "request": request, "target": message})
        else:
            excluded.append({"http_call_index": index, "reasons": reasons or ["not an exclusive tool-call response"]})
    return accepted, excluded


def check_case_identity(case, corpus_by_id):
    scenario_id = APPROVED.get(case["case"])
    if case.get("scenario_id") != scenario_id:
        raise ValueError("Case changed its canonical scenario identity")
    if scenario_id:
        scenario = corpus_by_id[scenario_id]
        expected = (scenario["scenario_group"], scenario["proposed_split"]["split"], scenario["turns"][0]["user"])
    else:
        expected = (f"core_{case['case']}", "test", QUESTIONS[case["case"]])
    if (case["scenario_group"], case["split"], case["question"]) != expected:
        raise ValueError("Scenario group, split or verbatim question differs from the canonical corpus")


def require_replay_success(replayed, case, outcome):
    evaluation = replayed["evaluation"]
    if (not evaluation["fulfilled"] or evaluation["falsehoods"] or evaluation["failures"]
            or evaluation != case["evaluation"] or evaluation != outcome["evaluation"]):
        raise ValueError("Successful summary is not supported by exact replay and stored outcome")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--runs", type=Path, nargs=3, required=True)
    parser.add_argument("--scenarios", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    if len({path.resolve() for path in args.runs}) != 3:
        raise ValueError("Three distinct run directories are required")
    version = contract_hash()
    summaries = [read(folder / "summary.json") for folder in args.runs]
    comparable(summaries, version)
    corpus = read(args.scenarios)
    corpus_by_id = {one["scenario_id"]: one for one in corpus["scenarios"]}
    if hashlib.sha256(args.scenarios.read_bytes()).hexdigest() != summaries[0]["scenarios_sha256"]:
        raise ValueError("Corpus differs from the measured one")
    group_splits = {}
    for scenario in corpus["scenarios"]:
        group, split = scenario["scenario_group"], scenario["proposed_split"]["split"]
        if group in group_splits and group_splits[group] != split:
            raise ValueError("Corpus group leaks across splits")
        group_splits[group] = split
    datasets = {split: [] for split in ("train", "validation", "test")}
    excluded, replayed, seen = [], [], set()
    all_passed = {one["case"] for one in summaries[0]["cases"] if all(
        next(row for row in run["cases"] if row["case"] == one["case"])["evaluation"]["fulfilled"] for run in summaries)}
    for run_path, summary in zip(args.runs, summaries):
        for case in summary["cases"]:
            check_case_identity(case, corpus_by_id)
            if case["case"] not in all_passed:
                continue
            folder = run_path / case["case"]
            recording, outcome = read(folder / "model.json"), read(folder / "outcome.json")
            proof = replay(folder)
            require_replay_success(proof, case, outcome)
            replayed.append({"folder": str(folder), **proof})
            rows, rejected = targets(recording, outcome["message"])
            # A schema-valid finish can still need semantic repair. Never teach it as a correct target.
            if (any(step["kind"] == "check" and not step["ok"] for step in outcome["message"]["trace"])
                    or any(not claim["verification"]["passed"] for claim in outcome["message"]["claims"])):
                rejected.append({"reasons": ["turn required semantic repair; finish targets excluded"]})
                rows = [row for row in rows if not any(call["function"]["name"] == "compose_answer"
                                                      for call in row["target"]["tool_calls"])]
            excluded.append({"folder": str(folder), "steps": rejected})
            split, group = case["split"], case["scenario_group"]
            if group in group_splits and group_splits[group] != split:
                raise ValueError("Measured group changed split")
            group_splits[group] = split
            for row in rows:
                ident = hashlib.sha256(json.dumps([group, row["request"], row["target"]], sort_keys=True).encode()).hexdigest()
                if ident in seen:
                    continue
                seen.add(ident)
                datasets[split].append({"id": ident, "contract_sha256": version, "scenario_group": group,
                    "scenario_id": case["scenario_id"], "origin": "approved_corpus" if case["scenario_id"] else "core_regression",
                    "split": split, "source": str(folder), "verification": "exact_replay+independent_predicates+schema+execution",
                    **row})
    if any(not rows for rows in datasets.values()):
        raise ValueError("Each of train, validation and test needs verified targets")
    supported = {APPROVED[case] for case in all_passed if case in APPROVED}
    mapping = [{"scenario_id": scenario["scenario_id"], "scenario_group": scenario["scenario_group"],
                "split": scenario["proposed_split"]["split"],
                "status": "supported" if scenario["scenario_id"] in supported else "pending",
                "reason": "Three fulfilled live runs with exact replay and independent checks" if scenario["scenario_id"] in supported
                else "No complete live/replay proof of all turns and checks in this contract; excluded from training",
                "dependency": scenario.get("contract_dependency")} for scenario in corpus["scenarios"]]
    args.output.mkdir(parents=True, exist_ok=False, mode=0o700)
    for split, rows in datasets.items():
        (args.output / f"{split}.jsonl").write_text("".join(json.dumps(row) + "\n" for row in rows))
    report = {"contract_sha256": version, "status": "data_verified_not_a_deployment_or_9b_training_approval",
              "counts": {split: len(rows) for split, rows in datasets.items()}, "support": mapping,
              "replay": replayed, "excluded": excluded}
    (args.output / "report.json").write_text(json.dumps(report, indent=2) + "\n")
    print(json.dumps({"counts": report["counts"], "supported_scenarios": len(supported), "total_scenarios": len(mapping)}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
