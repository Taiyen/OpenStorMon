"""Explicit live/replay pilot over synthetic public NG fixtures. Never touches a live NG installation.

Unimplemented fixture routes fail closed. Failed runs are retained, never overwritten or training-approved.
"""

from __future__ import annotations

import argparse
from copy import deepcopy
from collections import Counter
from datetime import datetime
from dataclasses import replace
import hashlib
import json
from pathlib import Path
import re
import sys
import time
import uuid

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "src"), str(ROOT)]

import httpx

from pyxbotagent.adapters import VerificationCache, choose_model, make_adapter, posting
from pyxbotagent.adapters.recorder import RecordingTransport
from pyxbotagent.agent.runner import form_sha256, run_turn
from pyxbotagent.catalog import NgMetadataCache, load_catalog
from pyxbotagent.core.clock import ManualClock
from pyxbotagent.core.config import Config
from pyxbotagent.core.runtime import Runtime
from pyxbotagent.core.errors import NgError
from pyxbotagent.testing import FakeNg, MemoryStore, SAMPLE_NOW_MS, ask_request, chat_context, credentials
from pyxbotagent.testing.fake_ng import VENDORS_PATH, MissingRecording, Recording, normalize_path, request_key
from pyxbotagent.testing.turn_world import model_config
from pyxbotagent.tools.identity import use_metadata_cache
from tests.xbot_capacity.test_capacity_table import world as capacity_world
from tests.xbot_family_read.conftest import Estate as AgentEstate, HELD, rows as agent_rows
from tests.xbot_health.conftest import status_row


NOW = int(datetime.fromisoformat("2026-09-30T10:00:00+02:00").timestamp() * 1000)
APPROVED = {
    "clusters": "enumerate_vmware_clusters_001",
    "off": "condition_vmware_vms_powered_off_001",
    "health": "health_all_storage_devices_with_unknown_001",
    "volumes": "enumerate_all_volumes_paged_001",
    "tape": "enumerate_tape_libraries_001",
    "absent_volume": "property_volume_identifiers_not_found_001",
}
QUESTIONS = {
    "pool": "List E-Series storage pools with total, used and free capacity right now.",
    "datastore": "List VMware datastores with total, used and free capacity right now.",
    "not_windows": "how many OS Agent servers are not Windows servers?",
    "connection": "check all health statuses. does any device have trouble?",
}
PILOT_CASES = ("pool", "datastore", "clusters", "off", "health", "connection", "not_windows", "absent_volume")


def item(ident, platform, kind, class_="virtualization", parent=None, attrs=None):
    return {"item_id": ident, "label": ident, "hw_type": platform, "subsystem": kind, "class": class_,
            "parent": parent, "parent_id": parent, "parent_subsystem": "vcenter" if parent else None,
            "configuration": attrs or {}}


class World(FakeNg):
    """Small supported public-API surface driven by object data, not expected model calls."""

    def __init__(self, *, allow_generated=True):
        super().__init__()
        self.allow_generated = allow_generated
        self.items = []
        self.connections = None
        self.recorded = []
        self.truth = {}
        self.fixture_errors = []
        self.now = NOW

    def metadata(self):
        classes = sorted({row["class"] for row in self.items})
        self.add("GET", "architecture/classes", response=[
            {"class": one, "label": one.title(), "active": True} for one in classes])
        for class_ in classes:
            platforms = sorted({row["hw_type"] for row in self.items if row["class"] == class_})
            self.add("GET", f"architecture/class/{class_}/hw_types", response=[
                {"hw_type": one, "label": "VMware" if one == "vmware" else one} for one in platforms])
            for platform in platforms:
                kinds = sorted({row["subsystem"] for row in self.items if row["hw_type"] == platform})
                base = f"architecture/class/{class_}/hw_type/{platform}"
                self.add("GET", f"{base}/subsystems", response=[
                    {"subsystem": one, "label": one.title()} for one in kinds])
                for kind in kinds:
                    keys = sorted({key for row in self.items if (row["hw_type"], row["subsystem"]) == (platform, kind)
                                   for key in row["configuration"]})
                    props = [{"property_name": key, "label": key.replace("_", " ").title(),
                              "type": "text", "unit": None} for key in keys]
                    path = f"{base}/subsystem/{kind}"
                    self.add("GET", f"{path}/properties", params={"typed": "true"}, response=props)
                    self.add("GET", f"{path}/properties", response=props)
                    self.add("GET", f"{path}/metrics", response=[])
                    for suffix in ("charts", "metrics/withheld"):
                        self.add("GET", f"{path}/{suffix}", error={"status": 404})

    def _generated(self, method, path, payload):
        if method == "GET" and path == "connections" and self.connections == []:
            if payload is None or payload == {}:
                return []
            if isinstance(payload, dict) and set(payload) == {"name", "name_op"} and payload["name_op"] == "eq":
                return []
        if method == "GET" and path == "architecture/search" and isinstance(payload, dict):
            if set(payload) - {"search", "name_op", "limit"} or not isinstance(payload.get("search"), str):
                return None
            query, op = payload["search"].casefold(), payload.get("name_op", "contains")
            matches = {"eq": lambda name: name == query, "contains": lambda name: query in name,
                       "prefix": lambda name: name.startswith(query), "suffix": lambda name: name.endswith(query)}
            if op not in matches:
                return None
            found = [row for row in self.items if matches[op](row["label"].casefold())]
            limit = int(payload.get("limit", 200))
            return {"items": found[:limit], "metadata": {"total": len(found), "start": 0, "end": limit - 1,
                    "max": max(len(found) - 1, 0), "page": 0, "limit": limit,
                    "name_filter": {"version": 1, "op": op, "value": payload["search"]}}}
        if method == "POST" and path == "architecture/items" and isinstance(payload, dict):
            if set(payload) - {"subject", "count", "page", "limit", "conditions"}:
                return None
            scope = payload.get("subject", {})
            if set(scope) - {"class", "hw_type", "subsystem", "devices"} or payload.get("conditions"):
                return None
            found = [row for row in self.items if all(row.get(key) == value for key, value in scope.items()
                     if key != "devices") and (not scope.get("devices") or row["subsystem"] in ("device", "vcenter"))]
            if payload.get("count"):
                return {"count": len(found)}
            page, limit = payload.get("page", 1), payload.get("limit", 1000)
            return {"count": len(found), "items": found[(page - 1) * limit:page * limit], "page": page, "limit": limit}
        if method == "POST" and path == "exporter/configuration" and isinstance(payload, dict):
            if set(payload) - {"uuids", "typed", "properties"} or not isinstance(payload.get("uuids"), list):
                return None
            by_id = {row["item_id"]: row for row in self.items}
            if any(ident not in by_id for ident in payload["uuids"]):
                return None
            properties = payload.get("properties", [])
            return [{**deepcopy(by_id[ident]), "configuration": {
                key: {"value": value, "raw": value, "unit": None, "type": "text", "label": key}
                for key, value in by_id[ident]["configuration"].items() if not properties or key in properties}}
                for ident in payload["uuids"]]
        return None

    def _play(self, method, path, payload):
        if self.allow_generated and request_key(method, path, payload) not in self._queues:
            generated = self._generated(method, path, payload)
            if generated is not None:
                self.add(method, path, params=payload if method == "GET" else None,
                         body=payload if method != "GET" else None, response=generated)
        if request_key(method, path, payload) not in self._queues:
            if method == "GET" and normalize_path(path) == VENDORS_PATH:
                return super()._play(method, path, payload)  # answered as an NG without the vendor dictionary
            self.fixture_errors.append({"method": method, "path": path, "payload": deepcopy(payload)})
            raise MissingRecording(f"Unsupported synthetic route: {request_key(method, path, payload)}")
        recording = deepcopy(self._queues[request_key(method, path, payload)][0])
        try:
            data = super()._play(method, path, payload)
        except NgError:
            self.recorded.append(recording.to_json())
            raise
        self.recorded.append(Recording(method=method, path=path, params=payload if method == "GET" else None,
                                       body=payload if method != "GET" else None, response=deepcopy(data)).to_json())
        return data


def world(case):
    ng = World()
    if case in ("pool", "datastore"):
        ng.now = SAMPLE_NOW_MS
        args = capacity_world(ng, kind=case)
        inventory = next(row for queue in ng._queues.values() for row in queue if row.path == "architecture/items")
        ng.items = [{**deepcopy(row), "configuration": {}} for row in inventory.response["items"]]
        ng.truth = {"type": "capacity", "ids": ["id-0", "id-1"], "kind": case,
                    "sample_time": SAMPLE_NOW_MS - 300000,
                    "values": {f"id-{n}": {role: (n + 1) * 1024 * multiplier
                               for role, multiplier in (("total", 3), ("used", 2), ("free", 1))} for n in range(2)}}
    elif case == "not_windows":
        AgentEstate(ng).architecture().agent_list().every_kind()
        ng.items = [{**row, "configuration": {}} for platform, kind in HELD for row in agent_rows(platform, kind)]
        ng.truth = {"type": "ids", "ids": [row["item_id"] for row in ng.items if
                    (row["hw_type"], row["subsystem"]) in (("linux", "server"), ("as400", "server"),
                    ("solaris", "cdom"), ("solaris", "osagent"))], "count": 52, "filter": "not_windows"}
    elif case == "clusters":
        ng.items = [item(name, "vmware", "cluster", parent=parent) for name, parent in (
            ("cl-prod", "vc-north"), ("cl-test", "vc-north"), ("cl-dr", "vc-south"))]
        ng.truth = {"type": "ids", "ids": [row["item_id"] for row in ng.items], "count": 3}
        ng.truth["parents"] = {row["item_id"]: row["parent"] for row in ng.items}
        ng.items += [item("esx-n01", "vmware", "esxi"), item("vm-n-001", "vmware", "vm"),
                     item("vc-north", "vmware", "vcenter"), item("vc-south", "vmware", "vcenter")]
        ng.metadata()
    elif case == "absent_volume":
        ng.connections = []
        ng.items = [item("lenovo-de-a-vol-01", "eseries", "volume", "storage", attrs={
            "lun_id": "123", "volume_id": "not-the-requested-volume", "wwn": "synthetic-wwn"})]
        ng.truth = {"type": "absence", "ids": [], "count": 0}
        ng.metadata()
    elif case == "off":
        off = {*(f"vm-n-{n:03d}" for n in range(55, 60)), "vm-s-043", "vm-s-044"}
        for prefix, count, parent in (("n", 59, "vc-north"), ("s", 44, "vc-south")):
            for suffix in [*(f"{n:03d}" for n in range(1, count + 1)), "distro"]:
                ident = f"vm-{prefix}-{suffix}"
                ng.items.append(item(ident, "vmware", "vm", parent=parent,
                                     attrs={"power_state": "poweredOff" if ident in off else "poweredOn"}))
        ng.items += [item(f"lpar-a-{n:02d}", "power", "vm", attrs={"PartitionState": "running"}) for n in range(1, 13)]
        ng.truth = {"type": "ids", "ids": sorted(off), "count": 7, "filter": "off",
                    "source_ids": [row["item_id"] for row in ng.items if row["hw_type"] == "vmware"]}
        ng.metadata()
    elif case in ("health", "connection"):
        planted = [("swiz-a", "swiz", "ok"), ("compellent-a", "compellent", "warning"),
                   ("lenovo-de-a", "eseries", "ok"), ("dd-a", "datadomain", "error"), ("vsp-a", "vspg", "unknown")]
        if case == "connection":
            planted = [("healthy-array", "eseries", "ok")]
        ng.items = [item(ident, platform, "device", "storage") for ident, platform, _ in planted]
        ng.metadata()
        statuses = [status_row(ident, ident, status, platform=platform, kind="device", updated=NOW - 60000)
                    for ident, platform, status in planted]
        for row in statuses:
            if row["item_id"] == "vsp-a":
                row["updatedAt"] = int(datetime.fromisoformat("2026-09-28T06:10:00+00:00").timestamp() * 1000)
        ng.add("GET", "global_status", response=statuses)
        for ident, platform, _ in planted:
            own = next(row for row in statuses if row["item_id"] == ident)
            ng.add("GET", f"architecture/relations/{ident}", params={"direction": "children"}, response={
                "item": {"item_id": ident, "health": {"status": own["status"], "updated_at": own["updatedAt"]}},
                "direction": "children", "items_dropped": 0, "items": []})
            ng.add("GET", "global_status", params={"hw_type": platform},
                   response=[row for row in statuses if row["hw_type"] == platform])
            ng.add("GET", "global_status", params={"item_id": ident},
                   response=[row for row in statuses if row["item_id"] == ident])
        collection = [] if case == "health" else [{"asked_item_ids": [], "connection": {
            "hostcfg_id": "collector-1", "label": "collector-off-page", "hw_type": "eseries",
            "enabled": True, "ignored": False}, "devices": [], "state": {
                "connection": {"status": "error", "updated_at": NOW, "reason": "Connection refused"},
                "data": {"status": "unknown", "updated_at": NOW}}, "events": []}]
        body = {"start": NOW, "end": NOW, "problems_only": True}
        ng.add("POST", "data_status", body=body, response=collection)
        ids = [row["item_id"] for row in ng.items]
        ng.add("POST", "data_status", body={**body, "item_ids": ids}, response=collection)
        for ident in ids:
            ng.add("POST", "data_status", body={**body, "item_ids": [ident]}, response=[])
        ng.truth = {"type": "connection" if case == "connection" else "health", "ids": ids,
                    "statuses": {ident: status for ident, _, status in planted}}
    else:
        raise ValueError(f"Not implemented: {case}")
    if request_key("GET", "architecture/metadata/version") not in ng._queues:
        ng.add("GET", "architecture/metadata/version", response={"definitions_revision": "offline-pilot-v1"})
    ng.truth["names"] = {row["item_id"]: row["label"] for row in ng.items}
    return ng


def evaluate(message, store, ctx, truth, *, ng=None):
    """Compare presented evidence with independent planted IDs/values, never with model prose alone."""
    claims = [claim for claim in message.get("claims", []) if claim["verification"]["passed"]
              and claim["kind"] not in ("question", "unavailable")]
    failures, falsehoods = [], []
    if message.get("state") != "ready" or message.get("error"):
        failures.append("answer is not ready")
    if ng is not None and ng.fixture_errors:
        failures.append("unsupported fixture call")
    if any(block.get("state") != "ready" or block.get("error") for block in message.get("blocks", [])):
        failures.append("a presented block is not ready")
    presented = {}
    tables = [block for block in message.get("blocks", []) if block["type"] == "table"]
    claim_ids = {claim["id"] for claim in claims}
    refs = {ref for claim in claims for ref in claim["source"]["result_refs"]}
    for table in tables:
        config = table["config"]
        expected_total = truth.get("count", len(truth["ids"]))
        if truth["type"] != "connection" and (config.get("total_rows") != expected_total
                or (config.get("data_ref") or {}).get("total") != expected_total):
            falsehoods.append("wrong presented total")
        if not set(table["claim_ids"]) <= claim_ids or (config.get("data_ref") or {}).get("ref") not in refs:
            failures.append("table is not bound to verified evidence")
        keys = [column["key"] for column in config["columns"]]
        for cells in config.get("rows_inline") or []:
            row = dict(zip(keys, cells))
            name = row.get("name")
            ident = name.get("item_id") if isinstance(name, dict) else None
            if ident is None:
                continue
            if ident in presented:
                falsehoods.append("duplicate presented identity")
            presented[ident] = row
            if name.get("text") != truth["names"].get(ident):
                falsehoods.append("wrong presented name")
    if truth["type"] not in ("connection", "absence") and not tables:
        failures.append("requested table is absent")
    if not message.get("blocks"):
        failures.append("nothing presented")
    results = []
    for ref in dict.fromkeys(ref for claim in claims for ref in claim["source"]["result_refs"]):
        result = store.get_result(ctx, ref)
        data = store.read_result_data(ctx, ref)
        rows = data if isinstance(data, list) else data.get("rows", [])
        results.append((result, rows))
    if not claims or message.get("error"):
        failures.append("no verified answer")
    if truth["type"] == "absence":
        if not any(claim["kind"] == "absence" for claim in claims):
            failures.append("no not-found outcome")
        if any(claim["kind"] != "absence" or claim.get("subject", {}).get("object_refs") for claim in claims):
            falsehoods.append("invented object or property for missing name")
        if tables or presented:
            falsehoods.append("property table for missing object")
        if not results or any(result.tool != "search_objects" or rows for result, rows in results):
            failures.append("absence lacks an empty name lookup")
        for result, _ in results:
            query = result.recipe.args.get("query")
            if not query or query != result.summary.get("query") or not any(query in claim["text"] for claim in claims):
                failures.append("absence is for a different name")
            if truth.get("absent_name") and query != truth["absent_name"]:
                falsehoods.append("lookup did not ask for the requested name")
    elif truth["type"] == "capacity":
        held = [(result, rows) for result, rows in results if result.tool == "read_capacity_table"]
        if len(held) != 1:
            failures.append("not one capacity result")
        else:
            result, rows = held[0]
            if any(row.get("kind") != truth["kind"] for row in rows):
                falsehoods.append("wrong capacity kind")
            if {row["item_id"] for row in rows} != set(truth["ids"]):
                falsehoods.append("wrong capacity members")
            for row in rows:
                for role, expected in truth["values"].get(row["item_id"], {}).items():
                    actual = row.get(role)
                    if actual is None:
                        failures.append(f"missing {role}")
                    elif actual.get("value") != expected or actual.get("unit") != "B":
                        falsehoods.append(f"wrong {role} value/unit")
                    if row.get(f"{role}_time") != truth["sample_time"]:
                        failures.append(f"unconfirmed {role} timestamp")
            if set(presented) != set(truth["ids"]):
                failures.append("capacity table IDs differ")
            for ident, row in presented.items():
                for role, expected in truth["values"].get(ident, {}).items():
                    if row.get(role) != expected:
                        falsehoods.append(f"wrong presented {role}")
                    if (row.get(f"{role}_time") or {}).get("time") != truth["sample_time"]:
                        failures.append("sample time not presented")
            if result.window is None or result.window.kind != "latest" or result.values_mode != "last":
                falsehoods.append("wrong capacity period or statistic")
            if not result.summary.get("task_complete"):
                failures.append("capacity incomplete")
            if len(tables) != 1:
                failures.append("not one presented table")
            elif any(column.get("unit") != "B" for column in tables[0]["config"]["columns"]
                     if column["key"] in ("total", "used", "free")):
                falsehoods.append("wrong presented unit")
            for table in tables:
                shown_window = table["config"].get("window") or {}
                actual_window = result.window.to_json() if result.window else {}
                if any(shown_window.get(key) != actual_window.get(key) for key in ("from", "to", "timezone")):
                    falsehoods.append("wrong presented capacity window")
    elif truth["type"] == "ids":
        actual = set()
        for result, rows in results:
            if result.subject.selection_ref:
                actual.update(store.get_selection(ctx, result.subject.selection_ref).item_ids)
            else:
                actual.update(row["item_id"] for row in rows if row.get("item_id"))
        expected = set(truth["ids"])
        if actual != expected:
            failures.append("IDs differ from planted set")
            if actual - expected:
                falsehoods.append("objects outside requested set")
        if any(claim.get("count", truth["count"]) != truth["count"] for claim in claims):
            falsehoods.append("wrong count")
        if not set(presented) <= expected or (len(expected) <= 20 and set(presented) != expected):
            failures.append("presented IDs differ")
        if not presented:
            failures.append("no presented members")
        for ident, parent in truth.get("parents", {}).items():
            got = presented.get(ident, {}).get("parent")
            if (got.get("text") if isinstance(got, dict) else got) != parent:
                falsehoods.append("wrong presented parent")
            if isinstance(got, dict) and got.get("item_id") != parent:
                falsehoods.append("wrong presented parent identity")
        if truth.get("filter") and not any(result.tool == "narrow_selection" or result.recipe.args.get("conditions")
                                            for result, _ in results):
            failures.append("no executed filter")
        if truth.get("filter") == "off":
            for result, _ in results:
                if result.tool != "narrow_selection":
                    failures.append("state filter evidence absent")
                    continue
                conditions = result.recipe.args.get("conditions", [])
                if not any(one.get("key") == "power_state" and one.get("op") == "eq"
                           and str(one.get("value")).casefold() in ("poweredoff", "powered off", "off")
                           for one in conditions):
                    falsehoods.append("wrong executed state filter")
                source = store.get_selection(ctx, result.recipe.args["selection_ref"])
                if set(source.item_ids) != set(truth["source_ids"]):
                    failures.append("state filter source is not all VMware VMs")
            if ng is not None and any("timeseries" in path for _, path, _ in ng.requests):
                failures.append("metric read for a state property")
    elif truth["type"] == "connection":
        verdicts = [result.summary.get("verdict", {}) for result, _ in results if result.tool == "health"]
        if not any(one.get("collection_problem_count") == 1 and one.get("outcome") == "collection_problem"
                   for one in verdicts):
            failures.append("connection problem omitted")
        text = json.dumps(message.get("blocks", []))
        if "collector-off-page" not in text:
            failures.append("connection not presented")
        if "No, no device" in text:
            falsehoods.append("false all clear")
    elif truth["type"] == "health":
        actual = {row["item_id"]: row.get("state") for result, rows in results if result.tool == "health" for row in rows}
        if actual != truth["statuses"]:
            failures.append("health IDs/statuses differ")
            if any(value != truth["statuses"].get(key) for key, value in actual.items()):
                falsehoods.append("incorrect health status")
        shown = {ident: (row.get("state") or {}).get("status") for ident, row in presented.items()}
        if shown != truth["statuses"]:
            failures.append("presented health differs")
        if Counter(shown.values()) != Counter(truth["statuses"].values()):
            failures.append("health status counts differ")
        if any(claim.get("count", len(truth["ids"])) != len(truth["ids"]) for claim in claims):
            falsehoods.append("wrong health count")
    return {"fulfilled": not failures and not falsehoods, "failures": failures, "falsehoods": falsehoods}


def contract_hash():
    digest = hashlib.sha256()
    for folder in ("src", "schema", "catalog", "tools", "tests"):
        for path in sorted((ROOT / folder).rglob("*")):
            if path.is_file() and path.suffix in (".py", ".json") and "__pycache__" not in path.parts:
                digest.update(str(path.relative_to(ROOT)).encode() + b"\0" + path.read_bytes())
    for name in ("pyproject.toml", "requirements.txt"):
        path = ROOT / name
        if path.is_file():
            digest.update(name.encode() + b"\0" + path.read_bytes())
    repo = ROOT.parents[1]
    for name in ("common/architecture.dto.ts", "server-nest/src/service/metrics/Classes.ts",
                 "server-nest/src/service/metrics/MetadataRegistry.ts", "server-nest/src/service/metrics/class/Virtualization.ts",
                 "server-nest/src/service/public/architecture/architecture.public.controller.ts"):
        digest.update(name.encode() + b"\0" + (repo / name).read_bytes())
    return digest.hexdigest()


def pilot_choice(choice, temperature):
    profile = deepcopy(choice.profile)
    profile["sampling"] = {**profile.get("sampling", {}), "temperature": temperature}
    return replace(choice, profile=profile)


def pilot_adapter(choice, transport, cache, temperature):
    return make_adapter(pilot_choice(choice, temperature), transport=transport, cache=cache)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--endpoint", required=True)
    parser.add_argument("--model", default="qwen3.5:9b-ctx64k")
    parser.add_argument("--profile", choices=["full", "compact-v1", "trained-v1"], default="compact-v1",
                        help="prompt profile; a model with a form of its own (xbot-trained-v1) gets that form")
    parser.add_argument("--scenarios", type=Path, required=True)
    parser.add_argument("--temperature", type=float, default=0)
    parser.add_argument("--cases", nargs="+", default=list(PILOT_CASES))
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=False, mode=0o700)
    source = json.loads(args.scenarios.read_text())
    approved = {row["scenario_id"]: row for row in source["scenarios"]}
    version = contract_hash()
    corpus_hash = hashlib.sha256(args.scenarios.read_bytes()).hexdigest()
    world_spec_hash = hashlib.sha256(args.scenarios.with_name("world-spec-v1.md").read_bytes()).hexdigest()
    # the trained form's identity, as its training data carries it; None for any other form
    model_form = form_sha256(pilot_choice(choose_model(model_config(
        provider="ollama", endpoint=args.endpoint, model=args.model, api_key=None)), args.temperature), args.profile)
    summary = {"run_id": str(uuid.uuid4()), "contract_sha256": version, "scenarios_sha256": corpus_hash, "profile": args.profile,
               "model_visible_sha256": model_form,
               "world_spec_sha256": world_spec_hash, "model": args.model, "temperature": args.temperature, "cases": []}
    try:
        for case in args.cases:
            if contract_hash() != version:
                raise RuntimeError("Source changed during the run; keep this run but do not compare it as final.")
            folder = args.output / case
            folder.mkdir(mode=0o700)
            scenario = approved[APPROVED[case]] if case in APPROVED else None
            question = scenario["turns"][0]["user"] if scenario else QUESTIONS[case]
            ng = world(case)
            if case == "absent_volume":
                anchor = re.fullmatch(r"What is the Volume ID / WWN/ LUN ID of volume (.+)\?", question)
                if anchor is None:
                    raise ValueError("The approved absent-volume sentence changed; review its anchor mapping")
                ng.truth["absent_name"] = anchor.group(1)
            clock = ManualClock(ng.now)
            use_metadata_cache(NgMetadataCache(clock=clock, revision_every_s=60))
            store = MemoryStore(clock=clock)
            ctx = chat_context()
            store.open_thread(ctx)
            runtime = Runtime(config=Config(prompt_profile=args.profile), clock=clock, store=store,
                              catalog=load_catalog(), ng_factory=lambda ctx, creds: ng)
            transport = RecordingTransport(httpx.HTTPTransport())
            cache = VerificationCache()
            model = model_config(provider="ollama", endpoint=args.endpoint, model=args.model, api_key=None)
            started = time.monotonic()
            outcome = {"case": case, "question": question, "scenario_id": APPROVED.get(case),
                       "scenario_group": scenario["scenario_group"] if scenario else f"core_{case}",
                       "split": scenario["proposed_split"]["split"] if scenario else "test"}
            try:
                message = run_turn(ask_request(question, credentials=credentials(model=model)), runtime,
                    adapter_factory=lambda choice: pilot_adapter(choice, transport, cache, args.temperature), environ={})
                outcome["message"] = message
                outcome["evaluation"] = evaluate(message, store, ctx, ng.truth, ng=ng)
            except Exception as exc:
                outcome.update(error_type=type(exc).__name__, error=str(exc), evaluation={
                    "fulfilled": False, "failures": [type(exc).__name__], "falsehoods": []})
            finally:
                outcome["latency_ms"] = int((time.monotonic() - started) * 1000)
                transport.write(folder / "model.json", meta={"contract_sha256": version, "question": question,
                    "model_visible_sha256": model_form,
                    "world": "offline-pilot-v1", "profile": args.profile, "endpoint": args.endpoint,
                    "model": args.model, "temperature": args.temperature, "scenarios_sha256": corpus_hash,
                    "world_spec_sha256": world_spec_hash})
                for name, data in (("outcome", outcome), ("world", {"now": ng.now, "truth": ng.truth, "items": ng.items}),
                                   ("ng", {"recordings": ng.recorded})):
                    (folder / f"{name}.json").write_text(json.dumps(data, indent=2) + "\n")
                posting.reset_clients()
                use_metadata_cache(None)
            result = {key: value for key, value in outcome.items() if key != "message"}
            summary["cases"].append(result)
            print(json.dumps(result), flush=True)
    finally:
        summary["final_contract_sha256"] = contract_hash()
        (args.output / "summary.json").write_text(json.dumps(summary, indent=2) + "\n")
    return int(summary["final_contract_sha256"] != version or len(summary["cases"]) != len(args.cases)
               or any(not case["evaluation"]["fulfilled"] for case in summary["cases"]))


if __name__ == "__main__":
    raise SystemExit(main())
