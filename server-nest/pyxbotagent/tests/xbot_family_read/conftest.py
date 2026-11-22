"""A stand-in of the .40 OS Agent estate: NG's OS Agent list door holds 55 objects of five kinds."""

from __future__ import annotations

import json
from typing import Any

import pytest

from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.runner import default_registry, run_turn
from pyxbotagent.catalog import NgMetadataCache, load_catalog
from pyxbotagent.core import schemas
from pyxbotagent.core.config import Config
from pyxbotagent.core.runtime import Runtime
from pyxbotagent.testing import ask_request, credentials, tool_ctx, turn_world
from pyxbotagent.testing.fake_ng import normalize_path
from pyxbotagent.tools import identity
from pyxbotagent.tools.registry import call_tool
from pyxbotagent.testing.ng_rows import root_parent

CLASSES = [{"class": "virtualization", "label": "Server", "active": True}]
PLATFORMS = [{"hw_type": "linux", "label": "OS Agent"}, {"hw_type": "as400", "label": "OS Agent (IBM i)"},
             {"hw_type": "solaris", "label": "Solaris"}, {"hw_type": "windows", "label": "Windows / Hyper-V"},
             {"hw_type": "power", "label": "IBM Power Systems"}]
KINDS = {
    "linux": [{"subsystem": "server", "label": "Server"}, {"subsystem": "job", "label": "Job"}],
    "as400": [{"subsystem": "server", "label": "Server"}, {"subsystem": "job", "label": "JOB"}],
    "solaris": [{"subsystem": "cdom", "label": "CDOM"}, {"subsystem": "ldom", "label": "LDOM"},
                {"subsystem": "osagent", "label": "OS Agent"}],
    "windows": [{"subsystem": "server", "label": "Server"}, {"subsystem": "vm", "label": "VM"}],
    "power": [{"subsystem": "server", "label": "Server"}, {"subsystem": "lpar", "label": "LPAR"}],
}
LABEL_OF = {row["hw_type"]: row["label"] for row in PLATFORMS}
KIND_LABEL = {(platform, row["subsystem"]): row["label"] for platform, rows in KINDS.items() for row in rows}


def cpu(metric: str, label: str, *, default: bool, family: str = "cpu_utilization") -> dict[str, Any]:
    return {"metric": metric, "label": label, "unit": "percent", "shortcut": "%", "family": family,
            "grain_default": default}


#: NG's CPU definitions of the list's kinds, keys as on .40; IBM i servers record no CPU.
METRICS = {
    ("linux", "server"): [cpu("cpu_util", "Usage", default=True)],
    ("as400", "server"): [{"metric": "active_jobs_in_system", "label": "JOBS active", "unit": "count",
                           "shortcut": "count", "family": "count", "grain_default": True}],
    ("windows", "server"): [cpu("cpu_usage_perc", "Usage", default=True)],
    ("solaris", "osagent"): [cpu("cpu_user", "User", default=False),
                             cpu("load_avrg_perc", "Load Average %", default=True, family="utilization")],
    ("solaris", "cdom"): [cpu("cpu_utilization", "Usage", default=True)],
}
ITEMS = "architecture/items"
AGENT_LIST = "architecture/os_agents"
#: The .40 counts: the five kinds NG's OS Agent page lists hold 55 objects.
HELD = {("linux", "server"): 36, ("as400", "server"): 6, ("windows", "server"): 3, ("solaris", "osagent"): 8,
        ("solaris", "cdom"): 2, ("solaris", "ldom"): 4, ("power", "server"): 2, ("linux", "job"): 3,
        ("as400", "job"): 2}
LISTED = [("linux", "server"), ("as400", "server"), ("solaris", "osagent"), ("windows", "server"), ("solaris", "cdom")]
EVERY_AGENT = 55


def row(platform: str, kind: str, number: int) -> dict[str, Any]:
    return {"item_id": f"{platform}-{kind}-{number}", "label": f"{platform}-{kind}-{number:02d}", "hw_type": platform,
            "class": "virtualization", "subsystem": kind, **root_parent()}


def rows(platform: str, kind: str) -> list[dict[str, Any]]:
    return [row(platform, kind, number) for number in range(1, HELD.get((platform, kind), 0) + 1)]


def agent_rows(grains=LISTED) -> list[dict[str, Any]]:
    """NG's OS Agent list as its public door answers it."""
    out = []
    for platform, kind in grains:
        for one in rows(platform, kind):
            out.append({**one, "class_label": "Server", "hw_type_label": LABEL_OF[platform],
                        "subsystem_label": KIND_LABEL[(platform, kind)], "agent_type": None,
                        "agent_version": "xormon-agent 4.7.2", "last_data": None, "ip_address": None,
                        "mapped_to": None})
    return sorted(out, key=lambda one: one["label"])


class Estate:
    def __init__(self, fake_ng) -> None:
        self.ng = fake_ng

    def architecture(self) -> "Estate":
        ng = self.ng
        ng.add("GET", "architecture/metadata/version", response={"definitions_revision": "rev-40"})
        ng.add("GET", "architecture/classes", response=CLASSES)
        ng.add("GET", "architecture/class/virtualization/hw_types", response=PLATFORMS)
        for platform, listed in KINDS.items():
            ng.add("GET", f"architecture/class/virtualization/hw_type/{platform}/subsystems", response=listed)
        for (platform, kind), defined in METRICS.items():
            grain = f"architecture/class/virtualization/hw_type/{platform}/subsystem/{kind}"
            ng.add("GET", f"{grain}/metrics", response=defined)
            ng.add("GET", f"{grain}/properties", params={"typed": "true"}, response=[])
            for what in ("charts", "metrics/withheld"):
                ng.add("GET", f"{grain}/{what}", error={"status": 404, "kind": "status", "body": "not here"})
        return self

    def agent_list(self, grains=LISTED) -> "Estate":
        listed = agent_rows(grains)
        self.ng.add("GET", AGENT_LIST, response={"statusCode": 200, "data": {"count": len(listed), "items": listed}})
        return self

    def no_agent_list(self) -> "Estate":
        self.ng.add("GET", AGENT_LIST, error={"status": 404, "kind": "status",
                                              "body": "Cannot GET /api/public/v1/architecture/os_agents"})
        return self

    def items(self, platform: str, kind: str, *, class_: str | None = None) -> "Estate":
        """NG's listing and count of one platform's kind."""
        subject: dict[str, Any] = {"subsystem": kind, "hw_type": platform}
        if class_:
            subject["class"] = class_
        held = rows(platform, kind)
        self.ng.add("POST", ITEMS, body={"subject": subject, "page": 1, "limit": 1000},
                    response={"count": len(held), "page": 1, "limit": 1000, "items": held})
        self.ng.add("POST", ITEMS, body={"subject": subject, "count": True}, response={"count": len(held)})
        return self

    def devices(self, platform: str, kind: str) -> "Estate":
        """NG's devices of one platform, which are the objects of one of its kinds."""
        held = rows(platform, kind)
        self.ng.add("POST", ITEMS, body={"subject": {"devices": True, "hw_type": platform}, "page": 1, "limit": 1000},
                    response={"count": len(held), "page": 1, "limit": 1000, "items": held})
        return self

    def every_kind(self) -> "Estate":
        for platform, kind in HELD:
            self.items(platform, kind)
        return self

    def search(self, query: str) -> "Estate":
        answer = {"metadata": {"start": 0, "end": 199, "max": 0, "page": 0}, "items": []}
        self.ng.add("GET", "architecture/search", params={"search": query, "limit": identity.SEARCH_READ},
                    response=answer)
        return self

    def items_read(self, *, counts: bool = False) -> list[tuple[str, str]]:
        """The platform and kind of every listing NG was asked for (or of every count), in order."""
        return [(payload["subject"].get("hw_type"), payload["subject"].get("subsystem"))
                for method, path, payload in self.ng.requests
                if method == "POST" and path == ITEMS and isinstance(payload, dict)
                and isinstance(payload.get("subject"), dict) and bool(payload.get("count")) == counts]


@pytest.fixture(autouse=True)
def metadata_cache(clock) -> NgMetadataCache:
    """The service's cache: it asks NG for its definitions revision, as the running chat does."""
    cache = NgMetadataCache(clock=clock, revision_every_s=60)
    identity.use_metadata_cache(cache)
    yield cache
    identity.use_metadata_cache(None)


@pytest.fixture(scope="session")
def real_catalog():
    return load_catalog(None)


@pytest.fixture
def estate(fake_ng) -> Estate:
    return Estate(fake_ng).architecture()


@pytest.fixture
def real_turn(clock, store, fake_ng, real_catalog, estate):
    """One whole turn over the real tools with a scripted model; it gives the answer and the model."""
    runtime = Runtime(config=Config(), clock=clock, store=store, catalog=real_catalog,
                      ng_factory=lambda ctx, creds: fake_ng)
    counter = {"n": 0}

    def run(message: str, steps: list[Any]):
        counter["n"] += 1
        adapter = ScriptedAdapter(steps, language="en")
        request = ask_request(message, credentials=credentials(model=turn_world.model_config()),
                              turn_token=f"turn-{counter['n']}")
        answer = run_turn(request, runtime, adapter_factory=lambda choice: adapter, registry=default_registry(),
                          environ={})
        return answer, adapter

    return run


@pytest.fixture
def at_tool(ctx, real_catalog, clock):
    """The tool context of one call with the person's sentence."""
    return lambda sentence: tool_ctx(call=ctx, sentence=sentence, catalog=real_catalog, clock=clock)


@pytest.fixture
def run(ctx, store, fake_ng, real_catalog, clock):
    """One tool call with the person's sentence, as a turn makes it."""
    def call(name: str, args: dict[str, Any], *, sentence: str | None = None):
        outcome = call_tool(name, tool_ctx(call=ctx, sentence=sentence, catalog=real_catalog, clock=clock), store,
                            fake_ng, args)
        schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
        return outcome

    return call


def told(request: dict[str, Any]) -> dict[str, Any]:
    return json.loads(request["messages"][-1]["content"])


def tool_answers(model, tool: str) -> list[dict[str, Any]]:
    """What each call of one tool answered in the turn, in order."""
    said = [json.loads(one["content"]) for one in model.requests[-1]["messages"] if one.get("role") == "tool"]
    return [one for one in said if one.get("tool") == tool]


def compose_over_last(kind: str = "count"):
    def step(request: dict[str, Any]) -> dict[str, Any]:
        ref = (told(request).get("refs_out") or {}).get("result_ref")
        assert ref, f"the last call made no result: {json.dumps(told(request))[:600]}"
        return tool_calls(("compose_answer", {"claims": [{"kind": kind, "result_refs": [ref]}],
                                              "asked": [{"form": "which", "about": []}]}))
    return step


def send_again(request: dict[str, Any]) -> dict[str, Any]:
    """The model sends the drafts it sent before, putting nothing right."""
    last = next(one for one in reversed(request["messages"]) if one.get("role") == "assistant"
                and any(call.get("name") == "compose_answer" for call in one.get("tool_calls") or []))
    call = next(one for one in last["tool_calls"] if one.get("name") == "compose_answer")
    arguments = call["arguments"]
    return tool_calls(("compose_answer", json.loads(arguments) if isinstance(arguments, str) else arguments))


def badges(message: dict[str, Any]) -> list[str]:
    return [badge["text"] for block in message["blocks"] for badge in block["badges"]]


def counted(message: dict[str, Any]) -> list[str]:
    return [claim["text"] for claim in message["claims"] if claim["verification"]["passed"]]


@pytest.fixture
def fake_ng(fake_ng):
    """The shared stand-in NG; it answers the aggregate door with a made-up value per object."""
    play = fake_ng._play

    def aggregate(method, path, payload):
        if method == "POST" and normalize_path(path) == "exporter/timeseries/aggregate" and isinstance(payload, dict):
            fake_ng.requests.append((method, normalize_path(path), payload))
            scope = payload.get("scope") or {}
            platforms = [scope["platform"]] if scope.get("platform") else list(scope.get("platforms") or [])
            items = [{**one, "contributed_key": "cpu", "unit": "percent", "unit_shortcut": "%",
                      "value": 90.0 - index} for platform in platforms
                     for index, one in enumerate(rows(platform, scope.get("kind")))]
            return {"metadata": {"total": len(items), "returned": len(items), "interval": 3600,
                                 "coverage": [{"platform": one, "key": "cpu", "items_count": 1} for one in platforms],
                                 "windows": [{"label": "custom", "start": payload["start"] // 1000,
                                              "end": payload["end"] // 1000}]},
                    "items": items}
        return play(method, path, payload)

    fake_ng._play = aggregate
    return fake_ng
