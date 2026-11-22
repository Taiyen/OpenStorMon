"""The lab's kinds that NG labels by another word than their key, as NG answers them: an XClarity system, a FortiSwitch,
an IBM Power server, and IBM Z's LPAR kind that holds no object while Power's vm, labelled LPAR, holds them. Names,
kinds and labels as on the lab, every id made up."""

from __future__ import annotations

import json
from typing import Any, Callable

import pytest

from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.runner import run_turn
from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.core import schemas
from pyxbotagent.core.envelope import RefsOut, ToolAnswer
from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.testing import StaticCatalog, ask_request, credentials, tool_ctx, turn_world
from pyxbotagent.tools import identity, state
from pyxbotagent.tools import relations as relations_tools
from pyxbotagent.tools.registry import Registry, call_tool
from tools.offline_pilot import World, item

CLASSES = {"virtualization": "Server", "lan": "LAN", "serversp": "Server SP", "san": "SAN", "storage": "Storage"}
#: platform -> (NG's name, its class, its kinds as (key, NG's label)), as the lab lists them
PLATFORMS: dict[str, tuple[str, str, list[tuple[str, str]]]] = {
    "power": ("IBM Power Systems", "virtualization", [("server", "Server"), ("vm", "LPAR"), ("server_vm", "VM")]),
    "mainframe": ("IBM Z Mainframe", "virtualization", [("cec", "CEC"), ("lpar", "LPAR")]),
    "vmware": ("VMware", "virtualization", [("esxi", "ESXi"), ("vm", "VM")]),
    "lxclarity": ("Lenovo XClarity", "serversp", [("system", "System"), ("fan", "Fan"), ("memory", "Memory")]),
    "fortiswitch": ("FortiSwitch", "lan", [("device", "FortiSwitch"), ("physical", "Port")]),
    "fortigate": ("FortiGate", "lan", [("device", "Device"), ("physical", "Interface")]),
    "brocade": ("Brocade", "san", [("switch", "Switch"), ("port", "Port")]),
    # a stand-in array whose two kinds NG labels by one word
    "arrayx": ("Array X", "storage", [("device", "Device"), ("ethport", "Port"), ("fcport", "Port")]),
}
CN, FSW, P10, ARRAY = "CN9906B7", "FSW-DC1-01", "p10-srv-01", "SIM - arrayx"
DOWN = {"direction": "children"}


def _children() -> dict[str, list[dict[str, Any]]]:
    """Each parent's children as NG relates them (the lab's counts)."""
    out = {"cn-1": [*[item(f"cn-mem-{n}", "lxclarity", "memory", "serversp") for n in range(8)],
                    *[item(f"cn-cpu-{n}", "lxclarity", "processor", "serversp") for n in range(2)],
                    item("cn-sto-1", "lxclarity", "storage", "serversp")],
           "fsw-1": [item(f"fsw-port{n}", "fortiswitch", "physical", "lan") for n in range(1, 29)],
           "p10-1": [*[item(f"p10-lpar-{n:02}", "power", "vm") for n in range(12)],
                     *[item(f"p10-vios-{n:02}", "power", "server_vm") for n in range(10)]],
           "ax-1": [item("ax-eth-1", "arrayx", "ethport", "storage"), item("ax-fc-1", "arrayx", "fcport", "storage")]}
    return out


#: The held objects: id -> (name, platform, kind).
HELD = {"cn-1": (CN, "lxclarity", "system"), "fsw-1": (FSW, "fortiswitch", "device"), "p10-1": (P10, "power", "server"),
        "ax-1": (ARRAY, "arrayx", "device")}


class LabWorld(World):
    """NG of the lab for these kinds: its labels, the objects below each held one, and the platforms' objects (Power's
    32 LPARs under kind vm, none under IBM Z's lpar), counted and listed by NG's items door."""

    def __init__(self) -> None:
        super().__init__()
        self.children = _children()
        self.items = [row for rows in self.children.values() for row in rows]
        self.items += [item(f"lpar-{n:02}", "power", "vm") for n in range(12, 32)]
        self.items += [item(f"vm-{n}", "vmware", "vm") for n in range(3)]
        self.items += [item(f"port-{n}", "brocade", "port", "san") for n in range(4)]
        self.add("GET", "architecture/classes",
                 response=[{"class": key, "label": label, "active": True} for key, label in CLASSES.items()])
        for class_ in CLASSES:
            self.add("GET", f"architecture/class/{class_}/hw_types",
                     response=[{"hw_type": platform, "label": name} for platform, (name, owner, _kinds)
                               in PLATFORMS.items() if owner == class_])
        for platform, (_name, class_, kinds) in PLATFORMS.items():
            self.add("GET", f"architecture/class/{class_}/hw_type/{platform}/subsystems",
                     response=[{"subsystem": key, "label": label} for key, label in kinds])

    def related(self, item_id: str, kind: str | None = None) -> "LabWorld":
        """NG's children of one object, of one kind when asked (empty for a kind it has none of)."""
        rows = [{**row, "depth": 1, "is_root": False} for row in self.children.get(item_id, [])
                if kind is None or row["subsystem"] == kind]
        self.add("GET", f"architecture/relations/{item_id}", params={**DOWN, "kind": kind} if kind else DOWN,
                 response={"item": {"item_id": item_id}, "direction": "children", "items": rows,
                           "items_dropped": 0})
        return self

    def status(self, *rows: tuple[str, str]) -> "LabWorld":
        """NG's status page: (item id, status) of the listed objects, every other one unlisted."""
        by_id = {row["item_id"]: row for row in self.items}
        self.add("GET", "global_status", response=[
            {"item_id": item_id, "label": item_id, "hw_type": by_id[item_id]["hw_type"],
             "subsystem": by_id[item_id]["subsystem"], "status": status, "connection_status": "ok",
             "data_status": "ok", "ignored": False, "note": None, "updatedAt": None} for item_id, status in rows])
        return self

    def counted(self) -> list[dict[str, Any]]:
        """The subjects NG was asked to count, in order."""
        return [body["subject"] for method, path, body in self.requests
                if method == "POST" and path == "architecture/items" and body.get("count")]

    def asked(self, path: str) -> list[Any]:
        return [payload for _method, asked, payload in self.requests if asked == path]


@pytest.fixture
def fake_ng() -> LabWorld:
    return LabWorld()


@pytest.fixture(autouse=True)
def metadata_cache(clock):
    """NG's metadata of one test, on its clock; the process cache is left alone."""
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    yield cache
    identity.use_metadata_cache(None)


@pytest.fixture
def hold(store, ctx, clock) -> Callable[[str], ObjectRef]:
    """An object ref of this thread, as the search makes it."""

    def put(item_id: str) -> ObjectRef:
        name, platform, kind = HELD[item_id]
        ref = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=item_id, class_=PLATFORMS[platform][1],
                        platform=platform, kind=kind, name=name, verified_by="search", verified_at=clock(),
                        status="determined", candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase=name))
        store.put_object_ref(ctx, ref)
        return ref

    return put


@pytest.fixture
def run(ctx, store, fake_ng, clock):
    """One tool call through the registry, its outcome checked against the envelope."""

    def call(name: str, args: dict[str, Any], *, sentence: str | None = None):
        outcome = call_tool(name, tool_ctx(call=ctx, sentence=sentence, catalog=StaticCatalog(), clock=clock), store,
                            fake_ng, args)
        schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
        return outcome

    return call


@pytest.fixture
def tools(world) -> Registry:
    """The real relations, health and list_objects, and a search that finds each held object by its name, once."""
    registry = Registry()

    @registry.tool("search_objects")
    def search_objects(tctx, store, ng, args):
        found = [item_id for item_id, one in HELD.items() if one[0] == args["query"]]
        summaries = []
        for item_id in found:
            name, platform, kind = HELD[item_id]
            obj = ObjectRef(ref=store.allocate_ref(tctx.call, "o"), item_id=item_id, class_=PLATFORMS[platform][1],
                            platform=platform, kind=kind, name=name, verified_by="search", verified_at=tctx.now_ms(),
                            status="determined", candidates_found=1,
                            origin=Origin(turn_seq=tctx.call.turn_seq, how="named", phrase=args["query"]))
            store.put_object_ref(tctx.call, obj)
            summaries.append(obj.summary())
        return ToolAnswer(tool="search_objects", refs_out=RefsOut(object_refs=summaries),
                          summary={"candidates_found": len(found)},
                          extras={"candidates": [one.to_json() for one in summaries], "same_name_groups": []})

    registry.tool("relations")(relations_tools.relations)
    registry.tool("health")(state.health)
    registry.tool("list_objects")(identity.list_objects)
    world.registry = registry
    return registry


@pytest.fixture
def ask(runtime, tools) -> Callable[..., tuple[dict[str, Any], ScriptedAdapter]]:
    """One turn with a scripted model over the real tools, as the chat runs it."""
    counter = {"n": 0}

    def call(message: str, steps: list[Any]):
        counter["n"] += 1
        adapter = ScriptedAdapter(steps, language="en")
        request = ask_request(message, credentials=credentials(model=turn_world.model_config()),
                              turn_token=f"turn-{counter['n']}")
        answer = run_turn(request, runtime, adapter_factory=lambda choice: adapter, registry=tools, environ={})
        assert not schemas.errors(answer, "message"), schemas.errors(answer, "message")
        return answer, adapter

    return call


def replies(adapter: ScriptedAdapter) -> list[dict[str, Any]]:
    """What the tools answered in the turn, oldest first, as the model read it last."""
    return [json.loads(one["content"]) for one in adapter.requests[-1]["messages"] if one.get("role") == "tool"]


def last_result(request: dict[str, Any]) -> str:
    """The newest result ref the tools gave in the conversation the model reads."""
    refs = [json.loads(one["content"]).get("refs_out", {}).get("result_ref") for one in request["messages"]
            if one.get("role") == "tool"]
    return [one for one in refs if one][-1]


class Model:
    """A scripted model: a refused call is sent again as its refusal puts it right, else the next planned step."""

    def __init__(self, *plan: Any) -> None:
        self.plan = list(plan)
        self.sent: list[tuple[str, dict[str, Any]]] = []

    def __call__(self, request: dict[str, Any]) -> dict[str, Any]:
        last = request["messages"][-1]
        answer = json.loads(last["content"]) if last.get("role") == "tool" else {}
        retry = ((answer.get("error") or {}).get("detail") or {}).get("retry_with")
        if retry is not None and self.sent:
            return self.send(self.sent[-1][0], retry)
        if not self.plan:
            return tool_calls()
        step = self.plan.pop(0)
        made = step(request) if callable(step) else step
        return self.send(*made) if isinstance(made, tuple) else made

    def send(self, name: str, args: dict[str, Any]) -> dict[str, Any]:
        self.sent.append((name, args))
        return tool_calls((name, args))

    def steps(self) -> list[Any]:
        return [self] * 12
