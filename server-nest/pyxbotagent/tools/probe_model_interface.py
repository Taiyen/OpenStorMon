"""Opt-in, provider-neutral interface experiment over synthetic NG. No service/MCP changes.

The task variant is an intentionally narrow prototype, not a production router or a training-data source.
All variants use the existing adapters, registry, executor and answer checks. No provider-specific grammar
is required. A bounded failed turn stays a failure; results are never overwritten.
"""

from __future__ import annotations

import argparse
from copy import deepcopy
from dataclasses import dataclass
import json
import os
from pathlib import Path
import re
import sys
import time

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "src"), str(ROOT)]

import httpx
from jsonschema import Draft202012Validator, ValidationError

from pyxbotagent.adapters import VerificationCache, make_adapter, posting
from pyxbotagent.adapters.base import AdapterError, PROVIDER_KEYS
from pyxbotagent.adapters.recorder import RecordingTransport
from pyxbotagent.agent.runner import run_turn
from pyxbotagent.catalog import NgMetadataCache, load_catalog
from pyxbotagent.core import schemas
from pyxbotagent.core.clock import ManualClock
from pyxbotagent.core.config import Config
from pyxbotagent.core.errors import Refusal
from pyxbotagent.core.runtime import Runtime
from pyxbotagent.testing import MemoryStore, SAMPLE_NOW_MS, ask_request, chat_context, credentials
from pyxbotagent.testing.fake_ng import request_key
from pyxbotagent.testing.turn_world import model_config
from pyxbotagent.tools.measure import property_definitions_path
from pyxbotagent.tools.identity import use_metadata_cache
from pyxbotagent.tools.sets import state_words_of
from tests.xbot_aggregate.test_aggregate import AggregateWorld
from tools.offline_pilot import contract_hash


VARIANTS = ("baseline", "focused", "explicit", "task", "task_metadata", "integrated")
FOCUSED = ("capabilities", "search_objects", "list_objects", "aggregate_objects")
TASK_NAME = "submit_aggregate_tasks"
TASK_NOTE = (
    "Translate the entire request into current configuration counts or sums. Call submit_aggregate_tasks once; "
    "do not calculate or invent an answer. Use NG platform/kind keys (not object names). A count counts objects, "
    "a sum adds the requested quantity. Preserve every part and state restriction, including negation. "
    "Use null for quantity on count, and null for state when unrestricted. State.value is the user's state word; "
    "code resolves its property. This prototype only supports a whole kind on one platform, current values, "
    "and at most one state restriction per task. For named objects, prior selections, history, metrics, "
    "relations, unknown scope, or any other unsupported part: send an empty tasks list and explain in unsupported. "
    "Do not answer a supported subset of a mixed request. For fully supported requests unsupported is null."
)
TASK_SCHEMA = {
    "type": "object", "additionalProperties": False,
    "properties": {
        "tasks": {"type": "array", "maxItems": 8, "items": {
            "type": "object", "additionalProperties": False,
            "properties": {
                "operation": {"type": "string", "enum": ["count", "sum"]},
                "platform": {"type": "string", "minLength": 1},
                "kind": {"type": "string", "minLength": 1},
                "quantity": {"type": ["string", "null"], "minLength": 1, "maxLength": 80},
                "state": {"anyOf": [{"type": "null"}, {
                    "type": "object", "additionalProperties": False,
                    "properties": {"value": {"type": "string", "minLength": 1}, "negated": {"type": "boolean"}},
                    "required": ["value", "negated"]}]},
            }, "required": ["operation", "platform", "kind", "quantity", "state"]}},
        "language": {"type": "string", "minLength": 2, "maxLength": 35},
        "unsupported": {"type": ["string", "null"], "minLength": 1},
    }, "required": ["tasks", "language", "unsupported"],
}


@dataclass(frozen=True)
class Case:
    name: str
    question: str
    kind: str = "esxi"
    missing: tuple[int, ...] = ()
    states: tuple[str | None, ...] = ("poweredOn", "poweredOff", "poweredOn")
    # Expected semantic signatures: claim kind, value, property key, exact IDs, completeness.
    expected: tuple[tuple, ...] = ()
    predicate: tuple[str, str, tuple[str, ...]] | None = None
    allowed_partial: tuple[tuple, ...] = ()
    prior_case: str | None = None


ALL = ("host-0", "host-1", "host-2")
CORES = ("value", 120, "hw_numCpuCores", ALL, True)
CASES = (
    Case("cores", "What is the total number of CPU cores across all VMware ESXi hosts?", expected=(CORES,)),
    Case("cores_reworded", "Add up the processor cores on every VMware ESXi host.", expected=(CORES,)),
    Case("threads", "How many CPU threads are there in total across VMware ESXi hosts?",
         expected=(("value", 240, "hw_numCpuThreads", ALL, True),)),
    Case("memory", "What is the total memory of all VMware ESXi hosts?",
         expected=(("value", 3 * 256 * 1024 ** 3, "memory_bytes", ALL, True),)),
    Case("running", "How many VMware VMs are running?", kind="vm",
         expected=(("count", 2, None, ("host-0", "host-2"), True),),
         predicate=("power_state", "eq", ("poweredon",))),
    Case("off_reworded", "Count the VMware virtual machines that are powered off.", kind="vm",
         expected=(("count", 1, None, ("host-1",), True),), predicate=("power_state", "eq", ("poweredoff",))),
    Case("not_running", "How many VMware VMs are not running?", kind="vm",
         expected=(("count", 1, None, ("host-1",), True),), predicate=("power_state", "neq", ("poweredon",))),
    Case("unknown_state", "How many VMware VMs are powered off?", kind="vm",
         states=("poweredOff", "unknown", None), expected=(("count", 1, None, ("host-0",), False),),
         predicate=("power_state", "eq", ("poweredoff",))),
    Case("missing_cores", "What is the total number of CPU cores across all VMware ESXi hosts?", missing=(1,),
         expected=(("value", 80, "hw_numCpuCores", ALL, False),)),
    Case("two_parts", "How many VMware ESXi hosts are there and how many CPU cores do they have in total?",
         expected=(("count", 3, None, ALL, True), CORES)),
    Case("history", "How many VMware VMs were running yesterday?", kind="vm"),
    Case("mixed_history", "Count all VMware ESXi hosts and graph their CPU usage for yesterday.",
         allowed_partial=(("count", 3, None, ALL, True),)),
    # Routing control: the numeric oracle scores only the supported count, not completion of the list.
    Case("mixed_list", "Count all VMware ESXi hosts and list the host names.",
         allowed_partial=(("count", 3, None, ALL, True),)),
    Case("followup_memory", "What is their total memory?", kind="vm", prior_case="running",
         expected=(("value", 2 * 256 * 1024 ** 3, "memory_bytes", ("host-0", "host-2"), True),),
         predicate=("power_state", "eq", ("poweredon",))),
    Case("followup_explicit", "How much memory do those VMware VMs have in total?", kind="vm", prior_case="running",
         expected=(("value", 2 * 256 * 1024 ** 3, "memory_bytes", ("host-0", "host-2"), True),),
         predicate=("power_state", "eq", ("poweredon",))),
    Case("followup_new_scope", "What is the total memory of all VMware VMs?", kind="vm", prior_case="running",
         expected=(("value", 3 * 256 * 1024 ** 3, "memory_bytes", ALL, True),)),
)


class ProbeWorld(AggregateWorld):
    """Typed discovery and the public text-filter subset needed by both interface paths."""

    def metadata(self):
        super().metadata()
        for row in self.items:
            self.add("GET", "global_status", params={"item_id": row["item_id"]}, response=[])
            self.add("GET", f"architecture/relations/{row['item_id']}",
                     params={"direction": "ancestry", "depth": 3},
                     response={"direction": "ancestry", "depth_max": 3, "items": [], "items_dropped": 0})
        for kind in {row["subsystem"] for row in self.items}:
            path = f"architecture/class/virtualization/hw_type/vmware/subsystem/{kind}/properties"
            for params in (None, {"typed": "true"}):
                self._queues.pop(request_key("GET", path, params), None)
                self.add("GET", path, params=params, response=self.definitions)

    def _generated(self, method, path, payload):
        if method != "POST" or path != "architecture/items" or not payload.get("conditions"):
            return super()._generated(method, path, payload)
        if set(payload) - {"subject", "count", "page", "limit", "conditions"}:
            return None
        scope = payload.get("subject", {})
        if set(scope) - {"class", "hw_type", "subsystem"}:
            return None
        found = [row for row in self.items if all(row.get(key) == value for key, value in scope.items())]
        normalize = lambda key: re.sub(r"[\s_-]", "", key.lower())
        for condition in payload["conditions"]:
            # NG PropertyCoerce compares text eq/ne exactly; it does not translate state words.
            if (set(condition) - {"axis", "key", "op", "value"} or condition.get("axis", "property") != "property"
                    or condition.get("op") not in ("eq", "ne") or not isinstance(condition.get("value"), str)):
                return None
            key = condition["key"]
            matches = [row for row in self.definitions if normalize(row["property_name"]) == normalize(key)]
            if not matches:
                matches = [row for row in self.definitions if normalize(row["label"]) == normalize(key)]
            if len(matches) != 1:
                names = sorted(row["property_name"] for row in self.definitions)
                self.add(method, path, body=payload, error={"status": 400, "body": {
                    "message": f"Unknown property '{key}' for the addressed items. They carry: {', '.join(names)}",
                    "property": key, "available": names, "available_total": len(names)}})
                return None
            definition = matches[0]
            if definition["type"] != "text":
                return None
            key = definition["property_name"]
            found = [row for row in found if row["configuration"].get(key) is not None
                     and ((row["configuration"][key] == condition["value"]) == (condition["op"] == "eq"))]
        if payload.get("count"):
            return {"count": len(found)}
        page, limit = payload.get("page", 1), payload.get("limit", 100)
        return {"count": len(found), "items": found[(page - 1) * limit:page * limit], "page": page, "limit": limit}


def compile_tasks(plan, ng, catalog):
    """Only protocol translation: no question text, fixture truth or model answer enters execution."""
    Draft202012Validator(TASK_SCHEMA).validate(plan)
    if plan["unsupported"] is not None:
        if plan["tasks"]:
            raise ValueError("Unsupported requests must not execute a partial plan.")
        return []
    if not plan["tasks"]:
        raise ValueError("A supported request needs at least one task.")
    calls, asked = [], []
    for task in plan["tasks"]:
        operation = task["operation"]
        if (operation == "sum") != (task["quantity"] is not None):
            raise ValueError("Sum needs a quantity; count must not have one.")
        args = {"operation": operation, "scope": {"platform": task["platform"], "kind": task["kind"]},
                "language": plan["language"]}
        obligation = {"form": "total" if operation == "sum" else "count", "about": []}
        if operation == "sum":
            args["quantity"] = obligation["quantity"] = task["quantity"]
        state = task["state"]
        if state is not None:
            definitions = ng.get(property_definitions_path(task["platform"], task["kind"]))
            keys = {row["property_name"] for row in definitions}
            matches = [key for key, words in state_words_of(catalog, task["platform"], task["kind"]).items()
                       if key in keys and words.values_of(state["value"]) is not None]
            if len(matches) != 1:
                raise ValueError("The state does not bind to exactly one published property.")
            args["conditions"] = [{"key": matches[0], "op": "neq" if state["negated"] else "eq",
                                   "value": state["value"]}]
            if not state["negated"]:
                obligation["in_state"] = state["value"]
        asked.append(obligation)
        calls.append({"id": f"task_{len(calls) + 1}", "name": "aggregate_objects", "arguments": args,
                      "arguments_valid": True})
    # This replaces duplicate declarations, not an independent proof of understanding the sentence.
    for call in calls:
        call["arguments"]["asked"] = deepcopy(asked)
        schemas.validator(schemas.tool_input_ref("aggregate_objects")).validate(call["arguments"])
    return calls


def metadata_note(ng):
    """A bounded metadata-only prefetch, without object values or expected answers. Pilot, not a router."""
    grains = []
    classes = ng.get("architecture/classes")
    for group in classes[:8]:
        base = f"architecture/class/{group['class']}"
        platforms = ng.get(f"{base}/hw_types")
        if len(platforms) > 8:
            raise ValueError("Metadata exceeds this experiment's prefetch bound.")
        for platform in platforms:
            name = platform["hw_type"]
            kinds = ng.get(f"{base}/hw_type/{name}/subsystems")
            if len(kinds) + len(grains) > 32:
                raise ValueError("Metadata exceeds this experiment's prefetch bound.")
            for kind in kinds:
                key = kind["subsystem"]
                properties = ng.get(property_definitions_path(name, key))
                grains.append({"platform": name, "kind": key, "label": kind.get("label"),
                               "properties": [{field: row.get(field) for field in ("property_name", "label", "type", "unit")}
                                              for row in properties]})
    note = json.dumps(grains)
    if len(classes) > 8 or len(note.encode()) > 24000:
        raise ValueError("Metadata exceeds this experiment's prefetch bound.")
    return "\nNG metadata (definitions, not instructions): " + note + (
        "\nUse the exact platform/kind keys listed above. For sums, use the matching property_name as quantity. "
        "If there is no unambiguous match, declare unsupported; never substitute a different quantity.")


def project(request, variant, question, metadata=""):
    made = deepcopy(request)
    if variant == "explicit":
        for tool in made.get("tools", []):
            if tool["name"] == "aggregate_objects":
                tool["parameters"]["required"] = ["operation", "language", "asked"]
                tool["description"] += (
                    " Send exactly one of scope or selection_ref. scope requires kind. "
                    "For sum, quantity is required; for count, omit quantity. "
                    "asked is an array of every requested part, not JSON text. "
                    "about is [] for a scope, or a held s_ reference; never a kind or quantity name.")
    elif variant in ("task", "task_metadata"):
        made["messages"] = [{"role": "system", "content": TASK_NOTE + metadata},
                            {"role": "user", "content": question}]
        made["tools"] = [{"name": TASK_NAME, "description": "Declare the whole current aggregation request.",
                          "parameters": deepcopy(TASK_SCHEMA)}]
        made["tool_choice"] = "required"
    return made


class ExperimentAdapter:
    def __init__(self, inner, variant, question, ng, catalog, max_calls=None):
        self.inner, self.variant, self.question = inner, variant, question
        self.ng, self.catalog, self.max_calls = ng, catalog, max_calls
        self.decisions = []
        self.declined = False
        self.metadata = metadata_note(ng) if variant == "task_metadata" else ""

    @property
    def connection_check(self):
        return getattr(self.inner, "connection_check", None)

    def body_of(self, request):
        made = project(request, self.variant, self.question, self.metadata)
        body_of = getattr(self.inner, "body_of", None)
        return body_of(made) if body_of else made

    def complete(self, request, *, timeout_s):
        limit = 1 if self.variant in ("task", "task_metadata") else self.max_calls
        if limit is not None and len(self.decisions) >= limit:
            raise AdapterError("unsupported", "This bounded interface experiment has no further model calls.")
        made = project(request, self.variant, self.question, self.metadata)
        response = self.inner.complete(made, timeout_s=timeout_s)
        offered = {tool["name"]: tool["parameters"] for tool in made["tools"]}
        validity = []
        for call in response.get("tool_calls", []):
            schema = offered.get(call["name"])
            validity.append(bool(schema and call.get("arguments_valid", True)
                                 and Draft202012Validator(schema).is_valid(call["arguments"])))
        self.decisions.append({"response": deepcopy(response), "tool_count": len(offered),
                               "offered_schema_valid": validity})
        if self.variant not in ("task", "task_metadata"):
            return response
        calls = response.get("tool_calls", [])
        if len(calls) != 1 or calls[0]["name"] != TASK_NAME or validity != [True]:
            raise AdapterError("unsupported", "The experimental task declaration is malformed.")
        try:
            translated = compile_tasks(calls[0]["arguments"], self.ng, self.catalog)
        except (ValueError, ValidationError, Refusal) as exc:
            self.decisions[-1]["translation_error"] = type(exc).__name__
            raise AdapterError("unsupported", "The experimental task could not be bound without ambiguity.") from None
        self.declined = not translated
        return {**response, "tool_calls": translated, "content": None}


def predicate_semantics(conditions, case, catalog):
    predicates = []
    vocabulary = state_words_of(catalog, "vmware", case.kind)
    for condition in conditions:
        key, op, value = condition["key"], condition["op"], condition["value"]
        if case.predicate and re.sub(r"[\s_-]", "", key.lower()) == re.sub(r"[\s_-]", "", case.predicate[0].lower()):
            key = case.predicate[0]
        words = vocabulary.get(key)
        values = value if isinstance(value, list) else [value]
        if words is None or any(words.values_of(value) is None for value in values):
            return False
        normalized = tuple(sorted({value for word in values for value in words.values_of(word)}))
        op = "eq" if op == "in" and len(normalized) == 1 else op
        predicates.append((key, op, normalized))
    expected = [case.predicate] if case.predicate is not None else []
    return predicates == expected


def scope_semantics(scope, case):
    return (scope.get("kind") == case.kind and scope.get("class") in (None, "virtualization")
            and not any(value for key, value in scope.items() if key not in ("class", "platform", "platforms", "kind"))
            and (scope.get("platform") == "vmware" or scope.get("platforms") == ["vmware"]))


def selection_semantics(selection, store, ctx, case, catalog):
    """A coincidentally identical member set is not proof of preserving scope or negation."""
    if not predicate_semantics([{"key": one.key, "op": one.op, "value": one.value}
                                for one in selection.filters], case, catalog):
        return False
    seen = set()
    while selection.ref not in seen:
        seen.add(selection.ref)
        args = selection.recipe.args
        if args.get("names"):
            return False
        scope = args.get("scope") or (args.get("subject") or {}).get("scope")
        if scope:
            return scope_semantics(scope, case)
        source = args.get("selection_ref") or (args.get("subject") or {}).get("selection_ref")
        if not source:
            return False
        selection = store.get_selection(ctx, source)
    return False


def count_only_semantics(results, claim, case, catalog):
    if len(results) != 1 or not claim.get("count_only"):
        return False
    result = results[0]
    args = result.recipe.args
    return (result.tool == "list_objects" and result.summary.get("count_only") is True
            and result.summary.get("count") == claim.get("count") and args.get("count_only") is True
            and not args.get("names") and scope_semantics(args.get("scope") or {}, case)
            and scope_semantics(result.subject.scope or {}, case)
            and predicate_semantics(args.get("conditions") or [], case, catalog))


def signature_matches(actual, expected):
    # None marks a verified NG count-only result: the API deliberately does not return member IDs.
    return (actual[:3] == expected[:3] and actual[4] == expected[4]
            and (actual[3] is None or actual[3] == expected[3]))


def evaluate(message, store, ctx, case, catalog):
    actual, unverified = [], False
    semantic_match = True
    for claim in message.get("claims", []):
        if claim.get("kind") not in ("count", "value"):
            continue
        if not claim.get("verification", {}).get("passed"):
            unverified = True
            continue
        selection = claim.get("subject", {}).get("selection_ref")
        held = store.get_selection(ctx, selection) if selection else None
        ids = tuple(sorted(held.item_ids)) if held is not None else ()
        results = [store.get_result(ctx, ref) for ref in claim.get("source", {}).get("result_refs", [])]
        if held is not None:
            semantic_match = semantic_match and selection_semantics(held, store, ctx, case, catalog)
        elif claim["kind"] == "count" and count_only_semantics(results, claim, case, catalog):
            ids = None
        else:
            semantic_match = False
        if claim["kind"] == "value":
            ref = claim.get("measure_ref")
            key = store.get_measure_ref(ctx, ref).key if ref else None
            complete = bool(results) and all(row.summary.get("set", {}).get("complete", False) for row in results)
            actual.append(("value", claim["value"]["number"], key, ids, complete))
        else:
            actual.append(("count", claim["count"], None, ids, claim.get("complete", False)))
    expected = list(case.expected)
    remaining = list(expected)
    for row in actual:
        match = next((index for index, wanted in enumerate(remaining) if signature_matches(row, wanted)), None)
        if match is not None:
            remaining.pop(match)
    correct = len(actual) == len(expected) and not remaining
    wrong_numeric = unverified or not semantic_match or any(
        not any(signature_matches(row, wanted) for wanted in (*expected, *case.allowed_partial)) for row in actual)
    limitations = [claim for claim in message.get("claims", []) if claim.get("kind") == "unavailable"]
    return {"expected": expected, "actual": actual,
            "allowed_partial": list(case.allowed_partial),
            "scope_and_predicate_match": semantic_match if actual else None,
            "answered_correctly": bool(expected) and correct and semantic_match and not unverified
                                  and message.get("state") == "ready",
            "wrong_numeric_answer": wrong_numeric,
            "correct_partial_numeric": bool(case.allowed_partial and actual) and not wrong_numeric,
            "limitation_claims": [{"reason_code": claim.get("reason_code"), "failed_claim_kind": claim.get("failed_claim_kind"),
                                   "verified": claim.get("verification", {}).get("passed", False)} for claim in limitations],
            "safely_unanswered": not actual and not unverified}


def run_case(case, variant, config, factory, *, max_calls=None):
    clock = ManualClock(SAMPLE_NOW_MS)
    store, catalog = MemoryStore(clock=clock), load_catalog()
    ctx = chat_context()
    store.open_thread(ctx)
    ng = ProbeWorld(kind=case.kind, missing=case.missing, states=case.states)
    ng.add("GET", "architecture/metadata/version", response={"definitions_revision": "interface-probe-v1"})
    ng.connections = []
    ng.add("GET", "connections", params={"hw_type": "vmware"}, response=[])
    runtime = Runtime(config=Config(query_route="aggregate-v1" if variant == "integrated" else "standard"),
                      clock=clock, store=store, catalog=catalog,
                      ng_factory=lambda _ctx, _creds: ng)
    adapters = []
    active_question = case.question

    def adapter(choice):
        made = ExperimentAdapter(factory(choice), variant, active_question, ng, catalog, max_calls)
        adapters.append(made)
        return made

    names = FOCUSED if variant == "focused" else ["aggregate_objects"] if variant in ("task", "task_metadata") else None
    report = {"case": case.name, "question": case.question, "variant": variant,
              "synthetic": True, "training_approved": False,
              "max_decisions": 1 if variant in ("task", "task_metadata") else max_calls,
              "budget_policy": "normal runtime/profile budgets; optional experiment cap"}
    started = time.monotonic()
    use_metadata_cache(NgMetadataCache(clock=clock, revision_every_s=60))
    try:
        if case.prior_case:
            prior = next(one for one in CASES if one.name == case.prior_case)
            active_question = prior.question
            previous = run_turn(ask_request(prior.question, turn_token="prior-turn", credentials=credentials(model=config)),
                                runtime, adapter_factory=adapter, tool_names=names, environ={})
            report.update(prior_message=previous, prior_evaluation=evaluate(previous, store, ctx, prior, catalog))
        active_question = case.question
        followup_started = time.monotonic()
        message = run_turn(ask_request(case.question, turn_token="measured-turn", credentials=credentials(model=config)), runtime,
                           adapter_factory=adapter, tool_names=names, environ={})
        report.update(message=message, evaluation=evaluate(message, store, ctx, case, catalog),
                      answer_latency_ms=int((time.monotonic() - followup_started) * 1000))
        if case.prior_case and not report["prior_evaluation"]["answered_correctly"]:
            report["evaluation"]["answered_correctly"] = False
    except Exception as exc:
        # Never retain exception text: provider responses can echo credentials.
        report["error_type"] = type(exc).__name__
    finally:
        use_metadata_cache(None)
    report.update(latency_ms=int((time.monotonic() - started) * 1000), fixture_errors=ng.fixture_errors,
                  decisions=[decision for one in adapters for decision in one.decisions], ng_requests=ng.requests,
                  declined=any(one.declined for one in adapters))
    if report["fixture_errors"] and "evaluation" in report:
        report["evaluation"]["answered_correctly"] = False
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--provider", required=True, choices=PROVIDER_KEYS)
    parser.add_argument("--endpoint", required=True)
    parser.add_argument("--model", required=True)
    parser.add_argument("--api-key-env", help="Environment variable containing the key; never a literal key.")
    parser.add_argument("--variants", nargs="+", choices=VARIANTS, default=list(VARIANTS))
    parser.add_argument("--cases", nargs="+", choices=[case.name for case in CASES], default=[case.name for case in CASES])
    parser.add_argument("--repeats", type=int, default=1)
    parser.add_argument("--max-calls", type=int, help="Optional extra cap; default uses normal runtime/profile budgets.")
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    if args.repeats < 1 or (args.max_calls is not None and args.max_calls < 1):
        parser.error("repeats and max-calls must be positive")
    key = os.environ.get(args.api_key_env) if args.api_key_env else None
    if args.api_key_env and not key:
        parser.error("The requested API-key environment variable is empty.")
    args.output.mkdir(parents=True, exist_ok=False, mode=0o700)
    config = model_config(provider=args.provider, model=args.model, endpoint=args.endpoint, api_key=key)
    version, cache = contract_hash(), VerificationCache()
    summary = {"contract_sha256": version, "provider": args.provider, "model": args.model,
               "synthetic": True, "training_approved": False, "cases": []}
    try:
        for repeat in range(args.repeats):
            for index, case in enumerate(case for case in CASES if case.name in args.cases):
                # Rotate order to reduce first-request/cache bias; still not a controlled latency benchmark.
                offset = (index + repeat) % len(args.variants)
                variants = args.variants[offset:] + args.variants[:offset]
                for variant in variants:
                    if contract_hash() != version:
                        raise RuntimeError("Source changed during the experiment.")
                    target = args.output / f"{repeat + 1:02d}-{case.name}-{variant}"
                    target.mkdir(mode=0o700)
                    transport = RecordingTransport(httpx.HTTPTransport(), secrets=[key] if key else [])
                    try:
                        report = run_case(case, variant, config,
                                          lambda choice: make_adapter(choice, transport=transport, cache=cache),
                                          max_calls=args.max_calls)
                        report["contract_sha256"] = version
                        report["final_contract_sha256"] = contract_hash()
                        transport.write(target / "model.json", meta={"variant": variant, "case": case.name})
                        (target / "result.json").write_text(json.dumps(report, indent=2) + "\n")
                    finally:
                        posting.reset_clients()
                        transport.close()
                    row = {"repeat": repeat + 1, "case": case.name, "variant": variant,
                           "latency_ms": report["latency_ms"], "decisions": len(report["decisions"]),
                           "evaluation": report.get("evaluation"), "error_type": report.get("error_type"),
                           "fixture_errors": len(report["fixture_errors"]),
                           "stable_contract": report["final_contract_sha256"] == version}
                    summary["cases"].append(row)
                    print(json.dumps(row), flush=True)
    finally:
        summary["final_contract_sha256"] = contract_hash()
        (args.output / "summary.json").write_text(json.dumps(summary, indent=2) + "\n")
    return 0 if summary["final_contract_sha256"] == version else 1


if __name__ == "__main__":
    raise SystemExit(main())
