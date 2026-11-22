"""A small made-up NG estate for the tests of the example questions the chat offers."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

import pytest

from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.core import schemas
from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, tool_ctx
from pyxbotagent.tools import about as about_tool
from pyxbotagent.tools import identity
from pyxbotagent.tools import starters as starters_tool
from pyxbotagent.tools.identity import reading
from pyxbotagent.tools.registry import REGISTRY, Registry, load_tool_modules

CLASS_LABELS = {"virtualization": "Server", "unix": "Unix", "storage": "Storage", "lan": "LAN", "san": "SAN",
                "backup": "Backup", "tape": "Tape"}


@dataclass
class Platform:
    key: str
    label: str
    class_: str
    kinds: list[tuple[str, str]]
    devices: dict[str, int]
    #: kind -> the label of the metric NG marks as the kind's usual one
    usual: dict[str, str] = field(default_factory=dict)

    def metrics(self, kind: str) -> list[dict[str, Any]]:
        rows = [{"metric": "alpha_rate", "label": "Alpha Rate", "unit": "count"}]
        if kind in self.usual:
            label = self.usual[kind]
            rows.append({"metric": "_".join(label.lower().split()), "label": label, "unit": "percent",
                         "grain_default": True})
        return rows


# NG labels linux "OS Agent" and a Solaris kind "OS Agent" too
OS_AGENT = Platform("linux", "OS Agent", "virtualization", [("fs", "FS"), ("server", "Server")], {"server": 36},
                    {"server": "CPU Busy"})
SOLARIS = Platform("solaris", "Solaris", "virtualization",
                   [("cdom", "CDOM"), ("ldom", "LDOM"), ("osagent", "OS Agent")], {"cdom": 2})
IBM_I = Platform("as400", "OS Agent (IBM i)", "virtualization", [("server", "Server")], {"server": 6},
                 {"server": "Jobs Active"})
# IBM i shares the Server kind with OS Agent, whose name is within its own, but records ASP, which OS Agent does not
IBM_I_ASP = Platform("as400", "OS Agent (IBM i)", "virtualization", [("server", "Server"), ("asp", "ASP")],
                     {"server": 6, "asp": 2})
THREEPAR = Platform("3par", "3PAR", "storage", [("device", "Device"), ("host", "Host")], {"host": 6, "device": 1})
LAN_CISCO = Platform("lancisco", "LAN Cisco", "lan", [("device", "Device")], {"device": 5})
POWER = Platform("power", "IBM Power Systems", "virtualization", [("server", "Server")], {"server": 3},
                 {"server": "CPU Busy"})
LAB = (OS_AGENT, SOLARIS, IBM_I, THREEPAR, LAN_CISCO, POWER)


class Estate:
    """NG of one test, recorded from the platforms given."""

    def __init__(self, ng, ctx, clock, store) -> None:
        self.ng, self.ctx, self.clock, self.store = ng, ctx, clock, store
        self.platforms: list[Platform] = []

    def record(self, *platforms: Platform, collecting: set[str] | None = None,
               unreadable: frozenset[str] = frozenset()) -> "Estate":
        """Records these platforms; `collecting` are those the status page shows collecting, None when it fails."""
        self.platforms = list(platforms)
        ng = self.ng
        classes = sorted({one.class_ for one in platforms})
        ng.add("GET", "architecture/classes",
               response=[{"class": one, "label": CLASS_LABELS[one], "active": True} for one in classes])
        items: list[dict[str, Any]] = []
        for class_ in classes:
            ng.add("GET", f"architecture/class/{class_}/hw_types",
                   response=[{"hw_type": one.key, "label": one.label} for one in platforms if one.class_ == class_])
        for one in platforms:
            base = f"architecture/class/{one.class_}/hw_type/{one.key}"
            if one.key in unreadable:
                ng.add("GET", f"{base}/subsystems", error={"status": 500, "body": "failed"})
            else:
                ng.add("GET", f"{base}/subsystems", response=[{"subsystem": kind, "label": label}
                                                              for kind, label in one.kinds])
            for kind in dict.fromkeys([*(kind for kind, _label in one.kinds), *one.devices]):
                ng.add("GET", f"{base}/subsystem/{kind}/metrics", response=one.metrics(kind))
                ng.add("GET", f"{base}/subsystem/{kind}/properties", params={"typed": "true"}, response=[])
            for kind, count in one.devices.items():
                items += [{"item_id": f"{one.key}-{kind}-{number}", "label": f"{one.key}-{kind}-{number}",
                           "hw_type": one.key, "subsystem": kind, "class": one.class_, "parent": None}
                          for number in range(count)]
        def listed(subject: dict[str, Any], kept: list[dict[str, Any]]) -> None:
            ng.add("POST", "architecture/items", body={"subject": {"devices": True, **subject}, "page": 1,
                                                       "limit": 1000},
                   response={"count": len(kept), "page": 1, "limit": 1000, "items": kept})

        listed({}, items)
        for class_ in classes:
            listed({"class": class_}, [one for one in items if one["class"] == class_])
        for one in platforms:
            listed({"hw_type": one.key}, [row for row in items if row["hw_type"] == one.key])
        if collecting is None:
            ng.add("GET", "global_status", error={"status": 500, "body": "failed"})
        else:
            ng.add("GET", "global_status", response=[
                {"item_id": f"{one.key}-status", "label": f"{one.key}-status", "hw_type": one.key, "status": "ok",
                 "data_status": "ok" if one.key in collecting else "unknown"} for one in platforms])
        return self

    def tctx(self):
        return tool_ctx(call=self.ctx, catalog=StaticCatalog(), clock=self.clock)

    def starters(self) -> list[tuple[str, str]]:
        answer = starters_tool.starters(self.tctx(), reading(self.ng), None, about_tool.registered_tools())
        assert not schemas.errors(answer, "starters#/$defs/Starters")
        return [(one["key"], one["label"]) for one in answer["examples"]]

    def about(self, args: dict[str, Any] | None = None) -> dict[str, Any]:
        registry = Registry()
        about_tool.register(registry)
        outcome = registry.call("about", self.tctx(), self.store, self.ng, dict(args or {}))
        schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
        assert outcome.ok, outcome.refusal
        return outcome.answer.extras

    def about_examples(self, args: dict[str, Any] | None = None) -> dict[str, str]:
        return {one["key"]: one["example"] for one in self.about(args)["capabilities"] if one["example"]}

    def hold(self, platform: str, kind: str, name: str) -> None:
        self.store.put_object_ref(self.ctx, ObjectRef(
            ref=self.store.allocate_ref(self.ctx, "o"), item_id=f"{platform}-{kind}-0", platform=platform, kind=kind,
            name=name, verified_by="search", verified_at=SAMPLE_NOW_MS, status="determined", candidates_found=1,
            origin=Origin(turn_seq=1, how="named", phrase=name)))

    def rows(self, platform: str, kind: str, names: list[str]) -> list[dict[str, Any]]:
        class_ = next(one.class_ for one in self.platforms if one.key == platform)
        return [{"item_id": f"{platform}-{kind}-{number}", "label": name, "hw_type": platform, "subsystem": kind,
                 "class": class_, "parent": None} for number, name in enumerate(names)]

    def list_objects(self, scope: dict[str, Any], subject: dict[str, Any] | None = None,
                     rows: list[dict[str, Any]] = ()):
        """One list_objects call as the model made it, with NG's answer to its listing; the rows become held objects."""
        if subject is not None:
            self.ng.add("POST", "architecture/items", body={"subject": subject, "page": 1, "limit": 1000},
                        response={"count": len(rows), "page": 1, "limit": 1000, "items": list(rows)})
        return REGISTRY.call("list_objects", self.tctx(), self.store, self.ng, {"scope": scope})

    def platform_of(self, question: str) -> str:
        """The platform a question names: the one whose label it says, the longest label when several fit."""
        said = [one for one in self.platforms if f" {one.label} " in f" {question} "]
        assert said, question
        return max(said, key=lambda one: len(one.label)).key


@pytest.fixture(scope="session", autouse=True)
def service_tools() -> list[str]:
    return load_tool_modules()


@pytest.fixture(autouse=True)
def metadata_cache(clock):
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    yield cache
    identity.use_metadata_cache(None)


@pytest.fixture
def estate(fake_ng, ctx, clock, store) -> Estate:
    return Estate(fake_ng, ctx, clock, store)
