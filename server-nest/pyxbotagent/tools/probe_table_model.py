"""Opt-in full-chat mixed-table probe over synthetic NG; no live NG reads or deployment."""

from __future__ import annotations

import argparse
from copy import deepcopy
from datetime import datetime, timezone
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
from tests.measure.test_table import record_table
from tools.offline_pilot import World
from tools.probe_model_interface import contract_hash


class TableWorld(World):
    def _generated(self, method, path, payload):
        if method == "POST" and path == "data_status" and isinstance(payload, dict):
            if set(payload) <= {"item_ids", "start", "end", "problems_only"} and set(payload.get("item_ids", [])) <= {row["item_id"] for row in self.items}:
                return []
        if method == "GET" and path == "exporter/v1/props/eseries/pool":
            return [{"property_name": "state", "label": "State"}]
        if (method == "GET" and path.startswith("architecture/relations/") and isinstance(payload, dict)
                and payload.get("direction") in ("children", "ancestry") and set(payload) <= {"direction", "depth"}):
            item = next((row for row in self.items if path.endswith("/" + row["item_id"])), None)
            if item is not None:
                return {"item": item, "direction": payload["direction"], "items": [], "items_dropped": 0}
        if method == "GET" and path == "global_status" and set(payload or {}) <= {"item_id", "hw_type"}:
            return []
        if method == "POST" and path == "exporter/configuration" and isinstance(payload, dict) and "subject" in payload:
            scope = payload["subject"]
            if set(payload) <= {"subject", "typed", "properties"} and set(scope) <= {"class", "hw_type", "subsystem"}:
                ids = [row["item_id"] for row in self.items if all(row.get(key) == value for key, value in scope.items())]
                return super()._generated(method, path, {"uuids": ids, "typed": payload.get("typed"),
                                                        "properties": payload.get("properties", [])})
        if method == "POST" and path == "exporter/capacity" and isinstance(payload, dict):
            if (set(payload) <= {"format", "include_analyzer_state", "uuids", "subject", "subsystem"}
                    and set(payload.get("uuids", [])) <= {row["item_id"] for row in self.items}
                    and payload.get("subject") == {"hw_type": "eseries", "subsystem": "pool"}):
                return {"analyzer_active": False, "items": []}
        if method == "POST" and path == "exporter/timeseries/aggregate" and isinstance(payload, dict):
            scope = payload.get("scope", {})
            if set(payload) == {"values", "metric", "scope", "start", "end"} and set(scope) <= {"kind", "class", "platforms", "item_ids"}:
                ids = {row["item_id"] for row in self.items
                       if row["subsystem"] == scope.get("kind")
                       and (not scope.get("class") or row["class"] == scope["class"])
                       and (not scope.get("platforms") or row["hw_type"] in scope["platforms"])
                       and (not scope.get("item_ids") or row["item_id"] in scope["item_ids"])}
                for queue in self._queues.values():
                    for recorded in queue:
                        body = recorded.body
                        if (recorded.path == path and isinstance(body, dict) and "scope" in body
                                and all(body.get(key) == payload[key] for key in ("values", "metric", "start", "end"))):
                            answer = deepcopy(recorded.response)
                            answer["items"] = [row for row in answer["items"] if row["item_id"] in ids]
                            answer["metadata"]["total"] = len(answer["items"])
                            return answer
        if method == "POST" and path == "exporter/timeseries" and isinstance(payload, dict):
            if (set(payload) <= {"uuids", "metric", "start", "end", "overrideInterval", "format"}
                    and set(payload.get("uuids", [])) <= {row["item_id"] for row in self.items}
                    and payload.get("metric") == ["capacity_total"]):
                rows = []
                for item in self.items:
                    if item["item_id"] not in payload["uuids"] or (self.truth.get("missing") and item["item_id"] == "id-1"):
                        continue
                    value = 3072 * (1 + int(item["item_id"].split("-")[-1]))
                    stamp = datetime.fromtimestamp(payload["end"] - 300, timezone.utc).isoformat()
                    rows.append({**item, "metric": "capacity_total [B]", "unit": "bytes", "unit_shortcut": "B",
                                 "timeseries": {stamp: value}})
                return {"items": rows}
        return super()._generated(method, path, payload)


def scenario(case):
    ng = TableWorld()
    start, end = SAMPLE_NOW_MS - 86_400_000, SAMPLE_NOW_MS
    options = {"values": "avg", "start": start, "end": end} if case == "historical" else {}
    if case == "missing":
        options["missing"] = [("total", 1)]
    record_table(ng, **options)
    ng.truth["missing"] = case == "missing"
    listing = next(row for queue in ng._queues.values() for row in queue if row.path == "architecture/items")
    ng.items = [{**deepcopy(row), "configuration": {"state": "online"}} for row in listing.response["items"]]
    ng.connections = []
    ng.add("GET", "global_status", response=[])
    ng.add("POST", "data_status", body={"start": SAMPLE_NOW_MS, "end": SAMPLE_NOW_MS, "problems_only": True},
           response=[])
    ng.add("GET", "architecture/metadata/version", response={"definitions_revision": "mixed-table-probe-v1"})
    for suffix in ("charts", "metrics/withheld"):
        ng.add("GET", f"architecture/class/storage/hw_type/eseries/subsystem/pool/{suffix}", error={"status": 404})
    question = ("List all E-Series storage pools in one table with current configuration state and "
                + ("average total capacity over the last 24 hours." if case == "historical"
                   else "latest total capacity."))
    return ng, question


def evaluate(message, store, ctx, case):
    tables = [block["config"] for block in message.get("blocks", []) if block.get("type") == "table"]
    claims = message.get("claims", [])
    results = [store.get_result(ctx, ref) for claim in claims for ref in claim.get("source", {}).get("result_refs", [])]
    used = any(result.tool == "read_table" for result in results)
    tools = list(dict.fromkeys(result.tool for result in results))
    expected = {"id-0": 3072, "id-1": None if case == "missing" else 6144}
    if len(tables) != 1:
        return {"fulfilled": False, "reason": "Expected one mixed table", "tools": tools, "read_table_used": used}
    table = tables[0]
    columns = table["columns"]
    cap = next((index for index, column in enumerate(columns) if "total" in column["label"].lower()
                and column.get("unit_key") == "bytes"), None)
    state = next((index for index, column in enumerate(columns) if "state" in column["label"].lower()), None)
    rows = table.get("rows_inline", [])
    ids = [next((cell["item_id"] for cell in row if isinstance(cell, dict) and cell.get("item_id")), None)
           for row in rows]
    correct = cap is not None and state is not None and len(rows) == 2 and set(ids) == set(expected)
    if correct:
        correct = all(row[cap] == expected[ident]
                      and str(row[state].get("text", "") if isinstance(row[state], dict) else row[state]).lower() == "online"
                      for ident, row in zip(ids, rows))
    metric_results = [result for result in results if result.window is not None]
    period_ok = bool(metric_results) and all(result.values_mode == ("avg" if case == "historical" else "last")
                                            for result in metric_results)
    if case == "historical":
        period_ok &= all((result.window.from_, result.window.to) == (SAMPLE_NOW_MS - 86_400_000, SAMPLE_NOW_MS)
                         for result in metric_results)
    missing_visible = case != "missing" or bool(cap is not None and columns[cap].get("empty_text"))
    return {"fulfilled": bool(correct and period_ok and missing_visible and message.get("state") == "ready"
                              and claims and all(claim.get("verification", {}).get("passed") for claim in claims)),
            "value_check": bool(correct), "period_check": bool(period_ok), "read_table_used": used, "tools": tools}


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
        for case in ("latest", "historical", "missing"):
            if contract_hash() != version:
                raise RuntimeError("Source changed during the probe.")
            output = args.output / f"{repeat + 1:02d}-{case}"
            output.mkdir(mode=0o700)
            ng, question = scenario(case)
            clock, ctx = ManualClock(SAMPLE_NOW_MS), chat_context()
            store = MemoryStore(clock=clock)
            store.open_thread(ctx)
            runtime = Runtime(config=Config(), clock=clock, store=store, catalog=load_catalog(), ng_factory=lambda *_: ng)
            transport = RecordingTransport(httpx.HTTPTransport(), secrets=[key])
            use_metadata_cache(NgMetadataCache(clock=clock))
            report = {"case": case, "question": question, "synthetic": True, "training_approved": False,
                      "contract_sha256": version}
            started = time.monotonic()
            try:
                message = run_turn(ask_request(question, credentials=credentials(model=config)), runtime,
                                  adapter_factory=lambda choice: make_adapter(choice, transport=transport, cache=cache),
                                  environ={})
                report.update(message=message, evaluation=evaluate(message, store, ctx, case))
            except Exception as exc:
                report["error_type"] = type(exc).__name__
            finally:
                report.update(latency_ms=int((time.monotonic() - started) * 1000),
                              fixture_errors=ng.fixture_errors, final_contract_sha256=contract_hash())
                transport.write(output / "model.json", meta={"case": case})
                (output / "result.json").write_text(json.dumps(report, indent=2) + "\n")
                (output / "ng-requests.json").write_text(json.dumps(ng.requests, indent=2) + "\n")
                posting.reset_clients()
                transport.close()
                use_metadata_cache(None)
            print(json.dumps({"case": case, "repeat": repeat + 1, "latency_ms": report["latency_ms"],
                              "evaluation": report.get("evaluation"), "error_type": report.get("error_type"),
                              "fixture_errors": len(ng.fixture_errors)}), flush=True)


if __name__ == "__main__":
    main()
