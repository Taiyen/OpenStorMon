"""Opt-in full-chat count/follow-up regression probe. Synthetic NG, real model, no deployment."""

from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import sys
import time

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "src"), str(ROOT)]

import httpx

from pyxbotagent.adapters import VerificationCache, make_adapter, posting
from pyxbotagent.adapters.base import PROVIDER_KEYS
from pyxbotagent.adapters.recorder import RecordingTransport
from pyxbotagent.agent.runner import run_turn
from pyxbotagent.catalog import NgMetadataCache, load_catalog
from pyxbotagent.core.clock import ManualClock
from pyxbotagent.core.config import Config
from pyxbotagent.core.runtime import Runtime
from pyxbotagent.testing import MemoryStore, SAMPLE_NOW_MS, ask_request, chat_context, credentials
from pyxbotagent.testing.turn_world import model_config
from pyxbotagent.tools.identity import use_metadata_cache
from tools.offline_pilot import World, item
from tools.probe_model_interface import contract_hash


def scenario(name):
    ng = World()
    if name == "storage_count":
        ng.items = [item(f"storage-{n}", "eseries", "pool", "storage") for n in range(49)]
        ng.items += [item(f"server-{n}", "xenserver", "pool") for n in range(21)]
        turns = [("How many storage pools are there?", "count", {f"storage-{n}" for n in range(49)})]
    else:
        ng.items = [item(f"pool-{n}", "eseries", "pool", "storage") for n in range(4)]
        ng.items += [item(f"node-{n}", "proxmox", "node") for n in range(3)]
        turns = [("Give me a list of all E-series pools", "list", {f"pool-{n}" for n in range(4)}),
                 ("How many Proxmox nodes are there?", "count", {f"node-{n}" for n in range(3)}),
                 ("list them", "list", {f"node-{n}" for n in range(3)})]
    ng.metadata()
    ng.connections = []
    return ng, turns


def evaluate(message, store, ctx, form, expected, ng):
    claims = [one for one in message.get("claims", []) if one.get("kind") == "count"]
    counts = [one.get("count") for one in claims]
    ids, proven = set(), bool(claims)
    by_id = {row["item_id"]: row for row in ng.items}
    for claim in claims:
        proven &= bool(claim.get("verification", {}).get("passed"))
        selected = claim.get("subject", {}).get("selection_ref")
        if selected:
            ids.update(store.get_selection(ctx, selected).item_ids)
        else:
            for ref in claim.get("source", {}).get("result_refs", []):
                result = store.get_result(ctx, ref)
                scope = result.recipe.args.get("scope", {})
                if result.tool != "list_objects" or not result.summary.get("count_only") or not scope:
                    proven = False
                    continue
                mapping = {"class": "class", "platform": "hw_type", "kind": "subsystem"}
                if set(scope) - set(mapping):
                    proven = False
                    continue
                ids.update(ident for ident, row in by_id.items()
                           if all(row.get(mapping[key]) == value for key, value in scope.items()))
    shown = set()
    for block in message.get("blocks", []):
        if block.get("type") != "table":
            continue
        table = block["config"]
        keys = [column["key"] for column in table["columns"]]
        if "name" in keys:
            shown.update(row[keys.index("name")].get("text") for row in table["rows_inline"])
    expected_names = {by_id[ident]["label"] for ident in expected}
    wrong = bool(claims) and (not proven or counts != [len(expected)] or ids != expected)
    wrong |= bool(shown - expected_names)
    fulfilled = (not wrong and counts == [len(expected)] and ids == expected
                 and all(one.get("complete") for one in claims)
                 and (form != "list" or shown == expected_names) and message.get("state") == "ready")
    return {"fulfilled": fulfilled, "wrong_answer": wrong, "counts": counts,
            "ids": sorted(ids), "shown": sorted(shown), "expected_ids": sorted(expected)}


def run_scenario(name, config, factory):
    ng, turns = scenario(name)
    clock = ManualClock(SAMPLE_NOW_MS)
    store, ctx = MemoryStore(clock=clock), chat_context()
    store.open_thread(ctx)
    runtime = Runtime(config=Config(query_route="standard", prompt_profile="full"), clock=clock,
                      store=store, catalog=load_catalog(), ng_factory=lambda *_: ng)
    report = {"scenario": name, "turns": [], "synthetic": True, "training_approved": False}
    use_metadata_cache(NgMetadataCache(clock=clock))
    try:
        for index, (question, form, expected) in enumerate(turns):
            started = time.monotonic()
            answer = run_turn(ask_request(question, turn_token=f"regression-{index}",
                                         credentials=credentials(model=config)),
                              runtime, adapter_factory=factory, environ={})
            report["turns"].append({"question": question, "message": answer,
                "latency_ms": int((time.monotonic() - started) * 1000),
                "evaluation": evaluate(answer, store, ctx, form, expected, ng)})
    except Exception as exc:
        report["error_type"] = type(exc).__name__
    finally:
        use_metadata_cache(None)
    report["fixture_errors"] = ng.fixture_errors
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--provider", required=True, choices=PROVIDER_KEYS)
    parser.add_argument("--model", required=True)
    parser.add_argument("--endpoint", required=True)
    parser.add_argument("--api-key-env", required=True)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--repeats", type=int, default=2)
    args = parser.parse_args()
    key = os.environ.get(args.api_key_env)
    if not key or args.repeats < 1:
        parser.error("A key environment variable and positive repeat count are required.")
    args.output.mkdir(parents=True, exist_ok=False, mode=0o700)
    version, cache = contract_hash(), VerificationCache()
    config = model_config(provider=args.provider, model=args.model, endpoint=args.endpoint, api_key=key)
    for repeat in range(args.repeats):
        for name in ("storage_count", "list_count_list"):
            if contract_hash() != version:
                raise RuntimeError("Source changed during the probe.")
            target = args.output / f"{repeat + 1:02d}-{name}"
            target.mkdir(mode=0o700)
            transport = RecordingTransport(httpx.HTTPTransport(), secrets=[key])
            try:
                report = run_scenario(name, config, lambda choice: make_adapter(choice, transport=transport, cache=cache))
                report.update(contract_sha256=version, final_contract_sha256=contract_hash(), model=args.model)
                transport.write(target / "model.json", meta={"scenario": name})
                (target / "result.json").write_text(json.dumps(report, indent=2) + "\n")
                print(json.dumps({"repeat": repeat + 1, "scenario": name, "error_type": report.get("error_type"),
                                  "evaluations": [one["evaluation"] for one in report["turns"]]}), flush=True)
            finally:
                posting.reset_clients()
                transport.close()


if __name__ == "__main__":
    main()
