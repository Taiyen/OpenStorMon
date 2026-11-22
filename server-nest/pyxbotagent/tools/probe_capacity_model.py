"""Opt-in live model probe over synthetic NG, without changing the running service or model.

This diagnostic is not the final multi-scenario GO gate. All calls, including failures, are retained.
"""

from __future__ import annotations

import argparse
from copy import deepcopy
import json
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "src"), str(ROOT)]

import httpx

from pyxbotagent.adapters import VerificationCache, make_adapter, posting
from pyxbotagent.adapters.recorder import RecordingTransport
from pyxbotagent.agent.runner import run_turn
from pyxbotagent.catalog import load_catalog
from pyxbotagent.core.clock import ManualClock
from pyxbotagent.core.config import Config
from pyxbotagent.core.runtime import Runtime
from pyxbotagent.testing import FakeNg, MemoryStore, SAMPLE_NOW_MS, ask_request, chat_context, credentials
from pyxbotagent.testing.turn_world import model_config
from tests.xbot_capacity.test_capacity_table import world


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--endpoint", required=True)
    parser.add_argument("--model", default="qwen3.5:9b-ctx64k")
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--kind", choices=["pool", "datastore"], default="pool")
    parser.add_argument("--profile", choices=["full", "compact-v1"], default="full")
    args = parser.parse_args()
    if args.output.exists():
        parser.error("output exists; keep earlier runs and choose another directory")
    args.output.mkdir(parents=True, mode=0o700)
    clock = ManualClock(SAMPLE_NOW_MS)
    store = MemoryStore(clock=clock)
    store.open_thread(chat_context())
    ng = FakeNg()
    fixture_args = world(ng, kind=args.kind)
    # This synthetic estate has one platform. Equivalent public scopes address the same inventory.
    inventory = next(one for queue in ng._queues.values() for one in queue
                     if one.path == "architecture/items")
    for subject in ({"hw_type": fixture_args["scope"]["platform"], "subsystem": args.kind},
                    {"subsystem": args.kind},
                    {"class": fixture_args["scope"]["class"], "subsystem": args.kind}):
        for count_only in (False, True):
            ng.add("POST", "architecture/items",
                   body={"subject": subject, **({"count": True} if count_only else {"page": 1, "limit": 1000})},
                   response={"count": 2} if count_only else deepcopy(inventory.response))
    ng.add("GET", "architecture/metadata/version", response={"definitions_revision": "synthetic-capacity-v1"})
    runtime = Runtime(config=Config(prompt_profile=args.profile), clock=clock, store=store, catalog=load_catalog(),
                      ng_factory=lambda ctx, creds: ng)
    transport = RecordingTransport(httpx.HTTPTransport())
    cache = VerificationCache()
    model = model_config(provider="ollama", endpoint=args.endpoint, model=args.model, api_key=None)
    question = ("List E-Series storage pools with total, used and free capacity right now." if args.kind == "pool"
                else "List VMware datastores with total, used and free capacity right now.")
    started = time.monotonic()
    output = {}
    try:
        output["message"] = run_turn(ask_request(question, credentials=credentials(model=model)), runtime,
            adapter_factory=lambda choice: make_adapter(choice, transport=transport, cache=cache), environ={})
    except Exception as exc:
        output["error_type"] = type(exc).__name__
        output["error"] = str(exc)
    finally:
        output["latency_ms"] = int((time.monotonic() - started) * 1000)
        transport.write(args.output / "model.json", meta={"question": question, "world": "synthetic-capacity-v2",
                                                        "profile": args.profile})
        (args.output / "result.json").write_text(json.dumps(output, ensure_ascii=False, indent=2) + "\n")
        (args.output / "ng-requests.json").write_text(json.dumps(ng.requests, indent=2) + "\n")
        posting.reset_clients()
    print(json.dumps({"output": str(args.output), "latency_ms": output["latency_ms"],
                      "error_type": output.get("error_type"),
                      "answer_error": output.get("message", {}).get("error"),
                      "claims": output.get("message", {}).get("claims", [])}))
    return int("error_type" in output or bool(output.get("message", {}).get("error")))


if __name__ == "__main__":
    raise SystemExit(main())
