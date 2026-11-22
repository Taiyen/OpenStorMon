"""Opt-in M1 probe: a live model over synthetic NG, never a deployed chat or real inventory."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
import sys
import time

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "src"), str(ROOT)]

import httpx

from pyxbotagent.adapters import VerificationCache, posting
from pyxbotagent.adapters.recorder import RecordingTransport
from pyxbotagent.agent.runner import run_turn
from pyxbotagent.catalog import load_catalog
from pyxbotagent.core.clock import ManualClock
from pyxbotagent.core.config import Config
from pyxbotagent.core.runtime import Runtime
from pyxbotagent.testing import MemoryStore, SAMPLE_NOW_MS, ask_request, chat_context, credentials
from pyxbotagent.testing.turn_world import model_config
from tests.xbot_aggregate.test_aggregate import AggregateWorld
from tools.offline_pilot import contract_hash, pilot_adapter


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--endpoint", required=True)
    parser.add_argument("--model", default="qwen3.5:9b-ctx64k")
    parser.add_argument("--profile", choices=["full", "compact-v1"], default="full")
    parser.add_argument("--case", choices=["cores", "running"], required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=False, mode=0o700)
    version = contract_hash()
    clock = ManualClock(SAMPLE_NOW_MS)
    store = MemoryStore(clock=clock)
    store.open_thread(chat_context())
    ng = AggregateWorld(kind="esxi" if args.case == "cores" else "vm")
    runtime = Runtime(config=Config(prompt_profile=args.profile), clock=clock, store=store,
                      catalog=load_catalog(), ng_factory=lambda _ctx, _creds: ng)
    transport = RecordingTransport(httpx.HTTPTransport())
    cache = VerificationCache()
    model = model_config(provider="ollama", endpoint=args.endpoint, model=args.model, api_key=None)
    question = ("What is the total number of CPU cores across all VMware ESXi hosts?" if args.case == "cores"
                else "How many VMware VMs are running?")

    def adapter(choice):
        return pilot_adapter(choice, transport, cache, 0)

    report = {"question": question, "profile": args.profile, "contract_sha256": version,
              "synthetic": True, "training_approved": False, "expected": 120 if args.case == "cores" else 2}
    started = time.monotonic()
    try:
        report["message"] = run_turn(ask_request(question, credentials=credentials(model=model)), runtime,
                                     adapter_factory=adapter, environ={})
    except Exception as exc:
        report.update(error_type=type(exc).__name__, error=str(exc))
    finally:
        report["latency_ms"] = int((time.monotonic() - started) * 1000)
        report["fixture_errors"] = ng.fixture_errors
        report["final_contract_sha256"] = contract_hash()
        transport.write(args.output / "model.json", meta={"question": question, "profile": args.profile,
                                                         "world": "synthetic-aggregate-v1"})
        (args.output / "result.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n")
        (args.output / "ng-requests.json").write_text(json.dumps(ng.requests, indent=2) + "\n")
        posting.reset_clients()
    claims = report.get("message", {}).get("claims", [])
    kind = "value" if args.case == "cores" else "count"
    values = [one.get("value", {}).get("number") if kind == "value" else one.get("count")
              for one in claims if one.get("kind") == kind and one["verification"]["passed"]]
    passed = (values == [report["expected"]] and not ng.fixture_errors and "error_type" not in report
              and version == report["final_contract_sha256"])
    print(json.dumps({"output": str(args.output), "passed": passed, "values": values,
                      "latency_ms": report["latency_ms"], "error_type": report.get("error_type"),
                      "fixture_errors": ng.fixture_errors}))
    return int(not passed)


if __name__ == "__main__":
    raise SystemExit(main())
