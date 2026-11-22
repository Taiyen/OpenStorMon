"""A small stand-in of the .40 labels where NG gives 'OS Agent' to two platforms and to a Solaris kind."""

from __future__ import annotations

import json
from typing import Any

import pytest

from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.agent.runner import default_registry, run_turn
from pyxbotagent.catalog import NgMetadataCache, load_catalog
from pyxbotagent.core.config import Config
from pyxbotagent.core.runtime import Runtime
from pyxbotagent.testing import ask_request, credentials, turn_world
from pyxbotagent.testing.fake_ng import MissingRecording, normalize_path
from pyxbotagent.tools import identity
from pyxbotagent.testing.ng_rows import as_search_row, root_parent

CLASSES = [{"class": "virtualization", "label": "Server", "active": True}]
PLATFORMS = [{"hw_type": "linux", "label": "OS Agent"}, {"hw_type": "as400", "label": "OS Agent (IBM i)"},
             {"hw_type": "solaris", "label": "Solaris"}, {"hw_type": "vmware", "label": "VMware"},
             {"hw_type": "power", "label": "IBM Power Systems"}]
KINDS = {
    "linux": [{"subsystem": "group", "label": "Linux Group"}, {"subsystem": "server", "label": "Server"},
              {"subsystem": "job", "label": "Job"}, {"subsystem": "fs", "label": "FS"}],
    "as400": [{"subsystem": "server", "label": "Server"}, {"subsystem": "job", "label": "JOB"},
              {"subsystem": "asp", "label": "ASP"}],
    "solaris": [{"subsystem": "cdom", "label": "CDOM"}, {"subsystem": "ldom", "label": "LDOM"},
                {"subsystem": "osagent", "label": "OS Agent"}, {"subsystem": "osagent_zone", "label": "Zone OS Agent"}],
    "vmware": [{"subsystem": "vm", "label": "VM"}, {"subsystem": "esxi", "label": "ESXi"},
               {"subsystem": "cluster", "label": "Cluster"}],
    "power": [{"subsystem": "server", "label": "Server"}, {"subsystem": "lpar", "label": "LPAR"}],
}
#: How many objects each grain holds here, never the .40 counts.
HELD = {("linux", "server"): 4, ("as400", "server"): 2, ("solaris", "osagent"): 3, ("vmware", "cluster"): 2,
        ("power", "server"): 2}
ITEMS = "architecture/items"
SEARCH = "architecture/search"


def row(platform: str, kind: str, number: int) -> dict[str, Any]:
    return {"item_id": f"{platform}-{kind}-{number}", "label": f"{platform}-{kind}-{number:02d}", "hw_type": platform,
            "class": "virtualization", "subsystem": kind, **root_parent()}


def search_answer(*found: dict[str, Any]) -> dict[str, Any]:
    # the search lists the objects with their direct parents, where a listing names the root parent
    return {"metadata": {"start": 0, "end": 199, "max": max(len(found) - 1, 0), "page": 0},
            "items": [as_search_row(row) for row in found]}


class Estate:
    def __init__(self, fake_ng) -> None:
        self.ng = fake_ng
        fake_ng.add("GET", "architecture/classes", response=CLASSES)
        fake_ng.add("GET", "architecture/class/virtualization/hw_types", response=PLATFORMS)
        for platform, listed in KINDS.items():
            fake_ng.add("GET", f"architecture/class/virtualization/hw_type/{platform}/subsystems", response=listed)

    def items(self, platform: str | None, kind: str) -> "Estate":
        """NG's listing and count of one grain, or of a kind on every platform when no platform is given."""
        owners = [platform] if platform else [one for one, own in HELD if own == kind]
        held = [row(one, kind, number) for one in owners for number in range(1, HELD.get((one, kind), 0) + 1)]
        subject = {"subsystem": kind, **({"hw_type": platform} if platform else {})}
        self.ng.add("POST", ITEMS, body={"subject": subject, "page": 1, "limit": 1000},
                    response={"count": len(held), "page": 1, "limit": 1000, "items": held})
        self.ng.add("POST", ITEMS, body={"subject": subject, "count": True}, response={"count": len(held)})
        return self

    def search(self, query: str, *found: dict[str, Any]) -> "Estate":
        self.ng.add("GET", SEARCH, params={"search": query, "limit": identity.SEARCH_READ},
                    response=search_answer(*found))
        return self


@pytest.fixture
def fake_ng(fake_ng):
    """A search the test did not record finds nothing, and every access check is granted as NG does an admin."""
    play = fake_ng._play

    def answer(method, path, payload):
        if method == "POST" and normalize_path(path) == "exporter/configuration" and isinstance(payload, dict):
            fake_ng.requests.append((method, normalize_path(path), payload))
            return [{**row(*one.split("-")[:2], int(one.split("-")[2])), "configuration": {}}
                    for one in payload.get("uuids") or []]
        try:
            return play(method, path, payload)
        except MissingRecording:
            if method == "GET" and normalize_path(path) == SEARCH:
                return search_answer()
            raise

    fake_ng._play = answer
    return fake_ng


@pytest.fixture(autouse=True)
def metadata_cache(clock) -> NgMetadataCache:
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    yield cache
    identity.use_metadata_cache(None)


@pytest.fixture(scope="session")
def real_catalog():
    return load_catalog(None)


@pytest.fixture
def estate(fake_ng) -> Estate:
    return Estate(fake_ng)


@pytest.fixture
def real_turn(clock, store, fake_ng, real_catalog, estate):
    """One whole turn over the real tools with a scripted model: real_turn(message, steps) -> (Message, model)."""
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


def told(request: dict[str, Any]) -> dict[str, Any]:
    """What the model read last before it made this request."""
    return json.loads(request["messages"][-1]["content"])


def put_right_told(model) -> str:
    """What compose_answer told the model each time it was sent drafts."""
    return " ".join(str(one.get("content") or "") for request in model.requests for one in request["messages"]
                    if one.get("role") == "tool" and "compose_answer" in str(one.get("content") or ""))


def said(message: dict[str, Any]) -> str:
    return " ".join(block["fallback_text"] for block in message["blocks"])
