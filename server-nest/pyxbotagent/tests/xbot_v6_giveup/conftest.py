"""A made-up NG of three platforms the .40 forum turns asked about (a tape library's drives, cloud API gateways,
the storage nodes of an object store), with the real about, capabilities, list_objects and read_properties tools,
the real catalog, and whole turns with a scripted model over them."""

from __future__ import annotations

import copy
import json
from typing import Any, Callable

import pytest

from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.runner import run_turn
from pyxbotagent.catalog import NgMetadataCache, load_catalog
from pyxbotagent.testing import FakeNg, ask_request, credentials, turn_world
from pyxbotagent.testing.fake_ng import request_key
from pyxbotagent.tools import about as about_tool
from pyxbotagent.tools import identity, measure
from pyxbotagent.tools.registry import Registry

#: The step the card gives for a draft sent back, word for word.
STEP = ("read capabilities (or list_objects) for the kind or platform the question names; answer from it or say which "
        "measure NG does not record for it")
CLASSES = {"tape": "Tape", "cloud": "Cloud", "storage": "Storage"}
#: platform: (class, NG's label, {kind: label})
PLATFORMS = {"quantumscalar": ("tape", "Quantum Scalar Tape Library", {"device": "Library", "drive": "Drive"}),
             "aws": ("cloud", "Amazon Web Services", {"device": "Account", "api": "API Gateway"}),
             "scalityring": ("storage", "Scality RING", {"device": "Ring", "node": "Storage Node"})}
METRICS = {("quantumscalar", "drive"): [{"metric": "mounts", "label": "Mounts", "unit": "count"}],
           ("aws", "api"): [{"metric": "5XXError", "label": "5XX Errors", "unit": "count"},
                            {"metric": "Latency", "label": "Latency", "unit": "millisecond"},
                            {"metric": "Count", "label": "Requests", "unit": "count"}],
           ("scalityring", "node"): [{"metric": "repaired", "label": "Repaired", "unit": "count"}]}
PROPERTIES = {("quantumscalar", "drive"): [{"property_name": "cleaningStatusText", "label": "Cleaning status",
                                            "type": "text", "unit": None}]}


def row(ident: str, platform: str, kind: str, **configuration: Any) -> dict[str, Any]:
    return {"item_id": ident, "label": ident, "hw_type": platform, "subsystem": kind,
            "class": PLATFORMS[platform][0], "parent": None, "configuration": configuration}


ITEMS = [row("Scalar i6000", "quantumscalar", "device"),
         row("Drive 1", "quantumscalar", "drive", cleaningStatusText="Cleaning not needed"),
         row("Drive 2", "quantumscalar", "drive", cleaningStatusText="Cleaning recommended (periodic)"),
         row("aws-account", "aws", "device"), row("public-api", "aws", "api"), row("internal-api", "aws", "api"),
         row("ring-01", "scalityring", "device"),
         *[row(f"store-01-DATA-n{number}", "scalityring", "node") for number in (1, 2, 3)]]


class Lab(FakeNg):
    """NG's metadata recorded once; its object listings and configuration answered from ITEMS."""

    def __init__(self) -> None:
        super().__init__()
        self.add("GET", "architecture/classes",
                 response=[{"class": key, "label": label, "active": True} for key, label in CLASSES.items()])
        for class_ in CLASSES:
            self.add("GET", f"architecture/class/{class_}/hw_types", response=[
                {"hw_type": key, "label": label} for key, (owner, label, _kinds) in PLATFORMS.items()
                if owner == class_])
        for platform, (class_, _label, kinds) in PLATFORMS.items():
            base = f"architecture/class/{class_}/hw_type/{platform}"
            self.add("GET", f"{base}/subsystems",
                     response=[{"subsystem": kind, "label": label} for kind, label in kinds.items()])
            for kind in kinds:
                path = f"{base}/subsystem/{kind}"
                properties = PROPERTIES.get((platform, kind), [])
                self.add("GET", f"{path}/metrics", response=METRICS.get((platform, kind), []))
                self.add("GET", f"{path}/properties", params={"typed": "true"}, response=properties)
                self.add("GET", f"{path}/properties", response=properties)
                self.add("GET", f"exporter/v1/props/{platform}/{kind}", response=properties)
                for suffix in ("charts", "metrics/withheld"):
                    self.add("GET", f"{path}/{suffix}", error={"status": 404})
        self.add("GET", "connections", response=[])
        self.add("GET", "global_status", response=[
            {"item_id": one["item_id"], "label": one["label"], "hw_type": one["hw_type"], "status": "ok",
             "data_status": "ok"} for one in ITEMS if one["subsystem"] == "device"])

    def _answer(self, method: str, path: str, payload: Any) -> Any:
        if method == "POST" and path == "architecture/items" and isinstance(payload, dict):
            subject = payload.get("subject") or {}
            found = [one for one in ITEMS if all(one.get(key) == value for key, value in subject.items()
                                                 if key != "devices")
                     and (not subject.get("devices") or one["subsystem"] == "device")]
            if payload.get("count"):
                return {"count": len(found)}
            page, limit = payload.get("page", 1), payload.get("limit", 1000)
            return {"count": len(found), "page": page, "limit": limit,
                    "items": [{key: value for key, value in one.items() if key != "configuration"}
                              for one in found[(page - 1) * limit:page * limit]]}
        if method == "POST" and path == "exporter/configuration" and isinstance(payload, dict):
            asked = set(payload.get("uuids") or [])
            wanted = payload.get("properties") or []
            return [{**{key: value for key, value in one.items() if key != "configuration"}, "configuration": {
                key: {"value": value, "raw": value, "unit": None, "type": "text", "label": key}
                for key, value in one["configuration"].items() if not wanted or key in wanted}}
                for one in ITEMS if one["item_id"] in asked]
        return None

    def _play(self, method: str, path: str, payload: Any) -> Any:
        if request_key(method, path, payload) not in self._queues:
            answer = self._answer(method, path.strip("/"), payload)
            if answer is not None:
                self.add(method, path, params=payload if method == "GET" else None,
                         body=payload if method != "GET" else None, response=copy.deepcopy(answer))
        return super()._play(method, path, payload)


@pytest.fixture
def fake_ng() -> Lab:
    return Lab()


@pytest.fixture
def agent_catalog():
    """The real catalog, as the chat on .40 reads the person's words with it."""
    return load_catalog(None)


@pytest.fixture
def tools(world) -> Registry:
    world.registry = Registry()
    about_tool.register(world.registry)
    for name, fn in (("capabilities", identity.capabilities), ("list_objects", identity.list_objects),
                     ("read_properties", measure.read_properties)):
        world.registry.tool(name)(fn)
    return world.registry


@pytest.fixture
def ask(runtime, tools, clock) -> Callable[..., tuple[dict[str, Any], ScriptedAdapter]]:
    """One turn with a scripted model over the real tools: ask(message, steps) -> (Message, model); the turns of one
    test are one conversation."""
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    counter = {"n": 0}

    def run(message: str, steps: list[Any]):
        counter["n"] += 1
        adapter = ScriptedAdapter(steps, language="en")
        request = ask_request(message, credentials=credentials(model=turn_world.model_config()),
                              turn_token=f"turn-{counter['n']}")
        answer = run_turn(request, runtime, adapter_factory=lambda choice: adapter, registry=tools, environ={})
        return answer, adapter

    yield run
    identity.use_metadata_cache(None)


def compose(*claims: dict[str, Any]) -> dict[str, Any]:
    return tool_calls(("compose_answer", {"claims": list(claims), "language": "en"}))


def out_of_scope(*refs: str) -> dict[str, Any]:
    """The draft the evidence turns sent: unavailable, unsupported, over the reads named (none in most)."""
    return compose({"kind": "unavailable", "result_refs": list(refs), "unavailable_reason": "unsupported"})


def tool_replies(request: dict[str, Any]) -> list[dict[str, Any]]:
    """Every tool reply the model had read when it made this request, oldest first."""
    return [json.loads(one["content"]) for one in request["messages"] if one.get("role") == "tool"]


def told_back(model: ScriptedAdapter) -> list[str]:
    """What compose_answer answered the model each time it sent drafts back, in order."""
    seen: list[str] = []
    for request in model.requests:
        for reply in tool_replies(request):
            error = reply.get("error") if isinstance(reply, dict) else None
            if isinstance(error, dict) and reply.get("tool") == "compose_answer":
                said = json.dumps(error, ensure_ascii=False)
                if said not in seen:
                    seen.append(said)
    return seen
