"""A measure read over one platform of a family keeps the sibling it left out with its stored result, and a ranking
resting on it names the sibling; a read over the whole family names none."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.compose.display import DisplayNames
from pyxbotagent.core import schemas
from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef, ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, tool_ctx
from pyxbotagent.tools import identity, measure  # noqa: F401 - registers the tools
from pyxbotagent.tools.companions import TIE_LOOK
from pyxbotagent.tools.measure import AGGREGATE_PATH
from pyxbotagent.tools.registry import REGISTRY

START = SAMPLE_NOW_MS - 3_600_000
LAST_HOUR = {"kind": "rolling", "rolling": "lastHour"}
TOP_2 = {"direction": "desc", "limit": 2}
# NG is asked a few rows past the cut, to see a tie at its last place
LOOKED_2 = {**TOP_2, "limit": 2 + TIE_LOOK}
FAMILY = StaticCatalog(families={"vmware": ["vmware", "vmwarex"]})
NAMES = DisplayNames(platforms={"vmware": "VMware", "vmwarex": "VMware X"}, kinds={("vmware", "vm"): "VM"})


@pytest.fixture(autouse=True)
def metadata_cache(clock):
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    yield cache
    identity.use_metadata_cache(None)


def _estate(fake_ng) -> None:
    fake_ng.add("GET", "architecture/classes", response=[{"class": "virtualization", "label": "Virtualization",
                                                           "active": True}])
    fake_ng.add("GET", "architecture/class/virtualization/hw_types", response=[
        {"hw_type": "vmware", "label": "VMware"}, {"hw_type": "vmwarex", "label": "VMware X"}])
    for platform in ("vmware", "vmwarex"):
        fake_ng.add("GET", f"architecture/class/virtualization/hw_type/{platform}/subsystems",
                    response=[{"subsystem": "vm", "label": "VM"}])


def _counted(fake_ng, count: int, container: str | None = None) -> None:
    """NG's count of the sibling's VMs, which decides whether an answer names the sibling."""
    subject: dict[str, Any] = {"hw_type": "vmwarex", "subsystem": "vm"}
    if container:
        subject["container"] = {"item_id": container}
    fake_ng.add("POST", "architecture/items", body={"subject": subject, "count": True}, response={"count": count})


def _metric(store, ctx) -> str:
    ref = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric", grain=Grain(platform="vmware", kind="vm"),
                     key="cpu_percent", unit="%", label="CPU", direction="higher_is_worse", source="ng-metadata",
                     origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    store.put_measure_ref(ctx, ref)
    return ref.ref


def _ranked(fake_ng, platforms: list[str], **scope: Any) -> None:
    items = [{"item_id": f"vm-{n}", "label": f"vm-{n}", "hw_type": platforms[n % len(platforms)], "subsystem": "vm",
              "parent": "esx-a", "contributed_key": "cpu_percent", "unit_shortcut": "%", "value": value}
             for n, value in enumerate((90.0, 70.0))]
    fake_ng.add("POST", AGGREGATE_PATH, body={"values": "avg", "metric": ["cpu_percent"],
                                              "scope": {**scope, "kind": "vm", "platforms": platforms},
                                              "start": START, "end": SAMPLE_NOW_MS, "ordering": LOOKED_2},
                response={"metadata": {"total": 2, "returned": 2,
                                       "coverage": [{"platform": one, "key": "cpu_percent", "items_count": 1}
                                                    for one in platforms],
                                       "windows": [{"label": "custom", "start": START // 1000,
                                                    "end": SAMPLE_NOW_MS // 1000}]},
                          "items": items})


def _ranking(ctx, store, fake_ng, clock, scope: dict[str, Any] | None, *, selection_ref: str | None = None):
    subject = {"scope": scope} if scope is not None else {"selection_ref": selection_ref}
    outcome = REGISTRY.call("read_metrics", tool_ctx(call=ctx, catalog=FAMILY, clock=clock), store, fake_ng,
                            {"subject": subject, "measure_ref": _metric(store, ctx), "period": LAST_HOUR,
                             "ordering": TOP_2})
    assert outcome.ok, outcome.to_json()
    ref = outcome.answer.refs_out.result_ref
    result = store.get_result(ctx, ref)
    schemas.validate(result.to_json(), "result#/$defs/Result")
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=FAMILY, fresh_results={ref},
                     names=NAMES)
    message = build_message(compose_answer([{"kind": "ranking", "result_refs": [ref]}], env),
                            thread_id=ctx.thread_id, turn_seq=1, created_at=clock(), trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message")
    assert all(claim["verification"]["passed"] for claim in message["claims"]), message["claims"]
    notes = [badge["text"] for block in message["blocks"] for badge in block["badges"]]
    return result, notes


def test_a_ranking_over_one_platform_of_a_family_names_the_sibling_it_did_not_read(ctx, store, fake_ng, clock):
    _estate(fake_ng)
    _counted(fake_ng, 4)
    _ranked(fake_ng, ["vmware"])
    result, notes = _ranking(ctx, store, fake_ng, clock, {"kind": "vm", "platform": "vmware"})
    assert [one.platform for one in result.also_platforms] == ["vmwarex"]
    assert "VMs on VMware X (another platform of the same family) are not in this answer." in notes


def test_counterpart_a_ranking_over_the_whole_family_names_no_sibling(ctx, store, fake_ng, clock):
    _estate(fake_ng)
    _ranked(fake_ng, ["vmware", "vmwarex"])
    result, notes = _ranking(ctx, store, fake_ng, clock, {"kind": "vm", "platforms": ["vmware", "vmwarex"]})
    assert result.also_platforms == []
    assert not any("of the same family" in note for note in notes)


def test_a_ranking_over_a_listed_set_of_one_platform_keeps_the_sibling(ctx, store, fake_ng, clock):
    _estate(fake_ng)
    fake_ng.add("POST", "architecture/items", body={"subject": {"subsystem": "vm", "hw_type": "vmware"}, "page": 1,
                                                    "limit": 1000},
                response={"count": 2, "page": 1, "limit": 1000,
                          "items": [{"item_id": f"vm-{n}", "label": f"vm-{n}", "hw_type": "vmware", "subsystem": "vm",
                                     "parent": "esx-a"} for n in range(2)]})
    _counted(fake_ng, 4)
    listed = REGISTRY.call("list_objects", tool_ctx(call=ctx, catalog=FAMILY, clock=clock), store, fake_ng,
                           {"scope": {"platform": "vmware", "kind": "vm"}})
    assert listed.ok, listed.to_json()
    _ranked(fake_ng, ["vmware"], **{"class": "virtualization"})  # a listed set is read with its class
    result, notes = _ranking(ctx, store, fake_ng, clock, None, selection_ref=listed.answer.refs_out.selection_ref)
    assert [one.platform for one in result.also_platforms] == ["vmwarex"]
    assert "VMs on VMware X (another platform of the same family) are not in this answer." in notes


def test_counterexample_a_sibling_with_no_vm_is_not_named_beside_the_ranking(ctx, store, fake_ng, clock):
    _estate(fake_ng)
    _counted(fake_ng, 0)
    _ranked(fake_ng, ["vmware"])
    result, notes = _ranking(ctx, store, fake_ng, clock, {"kind": "vm", "platform": "vmware"})
    assert result.also_platforms == []
    assert not any("of the same family" in note for note in notes)


@pytest.mark.parametrize("under, named", [(0, []), (3, ["vmwarex"])])
def test_a_ranking_under_one_host_names_the_sibling_only_when_it_holds_vms_there(ctx, store, fake_ng, clock, under,
                                                                                 named):
    _estate(fake_ng)
    host = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id="esx-a", class_="virtualization", platform="vmware",
                     kind="esxi", name="esx-a", verified_by="search", verified_at=SAMPLE_NOW_MS, status="determined",
                     candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase="esx-a"))
    store.put_object_ref(ctx, host)
    _counted(fake_ng, under, container="esx-a")
    _ranked(fake_ng, ["vmware"], container={"item_id": "esx-a"})
    result, notes = _ranking(ctx, store, fake_ng, clock, {"kind": "vm", "platform": "vmware",
                                                         "container_ref": host.ref})
    assert [one.platform for one in result.also_platforms] == named
    assert sum("of the same family" in note for note in notes) == len(named)
