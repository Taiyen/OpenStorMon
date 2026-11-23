"""The signed catalogue of concepts read by the tools; the names and numbers replay what the .40 lab holds."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.catalog import NgMetadataCache, load_catalog
from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef, ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, tool_ctx
from pyxbotagent.tools import concepts, identity, measure  # noqa: F401 - registers the tools
from pyxbotagent.tools.registry import call_tool

CLASSES = [{"class": "storage", "label": "Storage", "active": True},
           {"class": "virtualization", "label": "Virtualization", "active": True},
           {"class": "database", "label": "Database", "active": True},
           {"class": "backup", "label": "Backup", "active": True},
           {"class": "cloud", "label": "Cloud", "active": True},
           {"class": "server", "label": "Server", "active": True},
           {"class": "lan", "label": "LAN", "active": True},
           {"class": "san", "label": "SAN", "active": True},
           {"class": "container", "label": "Container", "active": True},
           {"class": "tape", "label": "Tape", "active": True}]
PLATFORMS = {"storage": [{"hw_type": "3par", "label": "3PAR"}, {"hw_type": "oceanstor", "label": "OceanStor"},
                         {"hw_type": "ds8k", "label": "DS8000"}, {"hw_type": "vmax", "label": "VMAX"}],
             "virtualization": [{"hw_type": "vmware", "label": "VMware"}],
             "database": [{"hw_type": "postgres", "label": "PostgreSQL"}],
             "backup": [{"hw_type": "veeam", "label": "Veeam"}, {"hw_type": "veeambr", "label": "Veeam B&R"},
                        {"hw_type": "netbackup", "label": "NetBackup"}],
             "cloud": [{"hw_type": "aws", "label": "Amazon Web Services"}],
             "server": [{"hw_type": "power", "label": "IBM Power"}],
             "lan": [{"hw_type": "fortiswitch", "label": "FortiSwitch"}],
             "san": [{"hw_type": "sanbrcd", "label": "SAN Brocade"}],
             "tape": [{"hw_type": "quantumscalar", "label": "Quantum Scalar"}],
             "container": [{"hw_type": "kubernetes", "label": "Kubernetes"}]}
KINDS = {"3par": [{"subsystem": "volume", "label": "Volume"}, {"subsystem": "device", "label": "Device"},
                  {"subsystem": "snapshot", "label": "Snapshot"}],
         "oceanstor": [{"subsystem": "device", "label": "Device"}, {"subsystem": "pool", "label": "Pool"}],
         "ds8k": [{"subsystem": "pool", "label": "Pool"}],
         "vmax": [{"subsystem": "pool", "label": "SRP"}, {"subsystem": "fedirector", "label": "FE Director"}],
         "kubernetes": [{"subsystem": "pod", "label": "Pod"}],
         "quantumscalar": [{"subsystem": "fcport", "label": "FC Port"}],
         "vmware": [{"subsystem": "vm", "label": "VM"}, {"subsystem": "datastore", "label": "Datastore"}],
         "postgres": [{"subsystem": "dbfolders", "label": "Instance"}],
         "veeam": [{"subsystem": "device", "label": "Device"}],
         "veeambr": [{"subsystem": "vmbackup", "label": "VM Backup"}],
         "netbackup": [{"subsystem": "tape", "label": "Tape"}],
         "aws": [{"subsystem": "rds", "label": "RDS"}],
         "power": [{"subsystem": "server", "label": "Server"}],
         "fortiswitch": [{"subsystem": "device", "label": "Device"}, {"subsystem": "physical", "label": "Port"}],
         "sanbrcd": [{"subsystem": "sanport", "label": "SAN Port"}]}
CLASS_OF = {row["hw_type"]: class_ for class_, rows in PLATFORMS.items() for row in rows}


@pytest.fixture(scope="session")
def signed_catalog():
    return load_catalog(None)


@pytest.fixture(autouse=True)
def metadata_cache(clock) -> NgMetadataCache:
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    yield cache
    identity.use_metadata_cache(None)


def grain_path(platform: str, kind: str, what: str) -> str:
    return f"architecture/class/{CLASS_OF[platform]}/hw_type/{platform}/subsystem/{kind}/{what}"


class Bench:
    """NG's listings, held refs and schema-checked tool calls, read with the signed catalogue or without it."""

    def __init__(self, store, ctx, clock, fake_ng, catalog) -> None:
        self.store, self.ctx, self.clock, self.ng, self.catalog = store, ctx, clock, fake_ng, catalog

    def architecture(self) -> "Bench":
        self.ng.add("GET", "architecture/classes", response=CLASSES)
        for class_, rows in PLATFORMS.items():
            self.ng.add("GET", f"architecture/class/{class_}/hw_types", response=rows)
        for platform, rows in KINDS.items():
            self.ng.add("GET", f"architecture/class/{CLASS_OF[platform]}/hw_type/{platform}/subsystems",
                        response=rows)
        return self

    def definitions(self, platform: str, kind: str, *, metrics: list[dict[str, Any]] | None = None,
                    properties: list[dict[str, Any]] | None = None) -> "Bench":
        self.ng.add("GET", grain_path(platform, kind, "metrics"), response=metrics or [])
        self.ng.add("GET", grain_path(platform, kind, "properties"), params={"typed": "true"},
                    response=properties or [])
        return self

    def metric(self, platform: str, kind: str, key: str, label: str, unit: str | None, *,
               family: str | None = None, precision: int | None = None) -> str:
        ref = MeasureRef(ref=self.store.allocate_ref(self.ctx, "m"), measure_kind="metric",
                         grain=Grain(class_=CLASS_OF.get(platform), platform=platform, kind=kind), key=key,
                         unit=unit, label=label, family=family, direction="unknown", source="ng-metadata",
                         precision=precision, origin=MeasureOrigin(turn_seq=1, how="capabilities"))
        self.store.put_measure_ref(self.ctx, ref)
        return ref.ref

    def obj(self, name: str, item_id: str, *, platform: str, kind: str) -> ObjectRef:
        made = ObjectRef(ref=self.store.allocate_ref(self.ctx, "o"), item_id=item_id, class_=CLASS_OF.get(platform),
                         platform=platform, kind=kind, name=name, verified_by="search", verified_at=SAMPLE_NOW_MS,
                         status="determined", candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase=name))
        self.store.put_object_ref(self.ctx, made)
        return made

    def call(self, name: str, args: dict[str, Any], *, sentence: str | None = None, catalog: Any = None):
        outcome = call_tool(name, tool_ctx(call=self.ctx, sentence=sentence, catalog=catalog or self.catalog,
                                           clock=self.clock), self.store, self.ng, args)
        schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
        return outcome

    def run(self, name: str, args: dict[str, Any], *, sentence: str | None = None, catalog: Any = None):
        outcome = self.call(name, args, sentence=sentence, catalog=catalog)
        assert outcome.ok, outcome.to_json()
        return outcome.answer

    def compose(self, *drafts: dict[str, Any], fresh: set[str], asked: list[dict[str, Any]] | None = None
                ) -> dict[str, Any]:
        env = ComposeEnv(ctx=self.ctx, store=self.store, ng=self.ng, clock=self.clock, turn_seq=1,
                         catalog=self.catalog, fresh_results=set(fresh), asked=list(asked or []), named=[])
        message = build_message(compose_answer(list(drafts), env), thread_id=self.ctx.thread_id, turn_seq=1,
                                created_at=self.clock(), trace=[], usage=None, turn_ms=0)
        assert not schemas.errors(message, "message"), schemas.errors(message, "message")
        return message

    def stored(self, answer) -> dict[str, Any]:
        return self.store.read_result_data(self.ctx, answer.refs_out.result_ref)


@pytest.fixture
def bench(store, ctx, clock, fake_ng, signed_catalog) -> Bench:
    return Bench(store, ctx, clock, fake_ng, signed_catalog)


@pytest.fixture
def without_concepts() -> StaticCatalog:
    """The catalogue as it was before concepts: what each test shows going wrong."""
    return StaticCatalog()
