"""A made-up estate for counted reads: firewalls whose IPS counter NG adds up, backup servers whose failed-job
level NG averages, and NG's alert history over both. Every name here is made up."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.catalog.metadata import grain_path
from pyxbotagent.core import schemas
from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef, ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, tool_ctx
from pyxbotagent.tools import identity, measure, state  # noqa: F401 - registers the tools
from pyxbotagent.tools.registry import call_tool

CLASSES = [{"class": "network", "label": "LAN", "active": True},
           {"class": "backup", "label": "Backup", "active": True}]
PLATFORMS = {"network": [{"hw_type": "fwall", "label": "Firewall X"}],
             "backup": [{"hw_type": "vbackup", "label": "Backup Y"}]}
KINDS = {"fwall": [{"subsystem": "inspection", "label": "Inspection"}],
         "vbackup": [{"subsystem": "device", "label": "Backup Server"}]}
CLASS_OF = {row["hw_type"]: class_ for class_, rows in PLATFORMS.items() for row in rows}
#: NG's metric rows, each with how NG rolls it up into coarser rows (no rollup = an NG that does not say).
METRICS = {
    ("fwall", "inspection"): [{"metric": "ips_hits", "label": "IPS hits", "unit": "count", "rollup": "sum"},
                              {"metric": "virus_hits", "label": "Virus hits", "unit": "count"}],
    ("vbackup", "device"): [{"metric": "jobs_failed", "label": "Failed jobs", "unit": "count", "rollup": "avg"}],
}


class Estate:
    def __init__(self, ng) -> None:
        self.ng = ng
        ng.add("GET", "architecture/classes", response=CLASSES)
        for class_, rows in PLATFORMS.items():
            ng.add("GET", f"architecture/class/{class_}/hw_types", response=rows)
        for platform, rows in KINDS.items():
            ng.add("GET", f"architecture/class/{CLASS_OF[platform]}/hw_type/{platform}/subsystems", response=rows)
        for (platform, kind), rows in METRICS.items():
            ng.add("GET", grain_path(CLASS_OF[platform], platform, kind, "metrics"), response=rows)

    def asked(self, path: str) -> list[Any]:
        return [payload for _method, asked, payload in self.ng.requests if asked == path]


@pytest.fixture(autouse=True)
def metadata_cache(clock):
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    yield cache
    identity.use_metadata_cache(None)


@pytest.fixture
def estate(fake_ng) -> Estate:
    return Estate(fake_ng)


@pytest.fixture
def put_object(store, ctx):
    def put(item_id: str, name: str, platform: str, kind: str) -> str:
        ref = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=item_id, class_=CLASS_OF[platform],
                        platform=platform, kind=kind, name=name, verified_by="search", verified_at=SAMPLE_NOW_MS,
                        status="determined", candidates_found=1,
                        origin=Origin(turn_seq=1, how="named", phrase=name, from_ref=None, matched_words=None))
        store.put_object_ref(ctx, ref)
        return ref.ref

    return put


@pytest.fixture
def put_metric(store, ctx):
    def put(key: str, label: str, platform: str, kind: str) -> str:
        ref = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric",
                         grain=Grain(class_=CLASS_OF[platform], platform=platform, kind=kind), key=key, unit="count",
                         label=label, source="ng-metadata",
                         origin=MeasureOrigin(turn_seq=1, how="capabilities"))
        store.put_measure_ref(ctx, ref)
        return ref.ref

    return put


@pytest.fixture
def run(ctx, store, fake_ng, clock):
    def call(name: str, args: dict[str, Any], *, sentence: str | None = None):
        outcome = call_tool(name, tool_ctx(call=ctx, sentence=sentence, catalog=StaticCatalog(), clock=clock), store,
                            fake_ng, args)
        schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
        return outcome

    return call


@pytest.fixture
def stored(store, ctx):
    def read(ref: str):
        result = store.get_result(ctx, ref)
        schemas.validate(result.to_json(), "result#/$defs/Result")
        return result, store.read_result_data(ctx, ref)

    return read
