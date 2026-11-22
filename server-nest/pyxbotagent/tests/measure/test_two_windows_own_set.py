"""A two-window read makes its own set from its rows, and a scope under an unsettled container is refused first."""

from __future__ import annotations

from pyxbotagent.core import schemas
from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef, ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS, tool_ctx
from pyxbotagent.tools import measure, sets  # noqa: F401 - registers the tools
from pyxbotagent.tools.registry import REGISTRY

NOW = SAMPLE_NOW_MS
NOW_S = NOW // 1000
DAY_MS = 86_400_000
AGGREGATE = "exporter/timeseries/aggregate"
LAST_WEEK = {"kind": "rolling", "rolling": "lastWeek"}
SENTENCE = "Compare their CPU of the last week against the week before."


def _object(store, ctx, item_id: str, name: str, *, kind: str = "vm", status: str = "determined",
            phrase: str | None = None) -> str:
    ref = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=item_id, class_="virtualization", platform="proxmox",
                    kind=kind, name=name, verified_by="search", verified_at=NOW, status=status,
                    candidates_found=3 if status == "candidate" else 1,
                    origin=Origin(turn_seq=1, how="named", phrase=phrase or name))
    store.put_object_ref(ctx, ref)
    return ref.ref


def _cpu(store, ctx) -> str:
    ref = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric",
                     grain=Grain(platform="proxmox", kind="vm"), key="cpu_percent", unit="%", label="CPU",
                     direction="higher_is_worse", source="ng-metadata",
                     origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    store.put_measure_ref(ctx, ref)
    return ref.ref


def _vm(item_id, name, first, second):
    return {"item_id": item_id, "label": name, "hw_type": "proxmox", "subsystem": "vm", "parent": "pve001",
            "contributed_key": "cpu_percent", "unit": "percent", "unit_shortcut": "%", "values": [first, second]}


def _answer(items, first, second):
    return {"metadata": {"total": len(items), "returned": len(items), "interval": 60, "metric": ["cpu_percent"],
                         "coverage": [{"platform": "proxmox", "key": "cpu_percent", "items_count": len(items)}],
                         "windows": [{"label": "a", **first}, {"label": "b", **second}]},
            "items": items}


def call(name, tctx, store, fake_ng, args):
    outcome = REGISTRY.call(name, tctx, store, fake_ng, args)
    schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
    return outcome


def test_a_read_of_two_weeks_of_named_objects_makes_the_set_its_rows_were_read_with(store, ctx, fake_ng, catalog,
                                                                                     clock):
    refs = [_object(store, ctx, "vm-1", "crm110"), _object(store, ctx, "vm-2", "db103")]
    cpu = _cpu(store, ctx)
    week = {"start": (NOW - 7 * DAY_MS) // 1000, "end": NOW_S}
    before = {"start": (NOW - 14 * DAY_MS) // 1000, "end": (NOW - 7 * DAY_MS) // 1000}
    fake_ng.add("POST", AGGREGATE, body={"values": "avg", "metric": ["cpu_percent"],
                                         "scope": {"kind": "vm", "platforms": ["proxmox"],
                                                   "item_ids": ["vm-1", "vm-2"]}, "windows": [week, before]},
                response=_answer([_vm("vm-1", "crm110", 20.0, 35.0), _vm("vm-2", "db103", 50.0, 40.0)], week,
                                 before))
    tctx = tool_ctx(call=ctx, sentence=SENTENCE, catalog=catalog, clock=clock)
    outcome = call("read_metrics", tctx, store, fake_ng, {"subject": {"object_refs": refs}, "measure_ref": cpu,
                                                          "period": LAST_WEEK, "compare_period": {"kind": "previous"}})
    assert outcome.ok, outcome.to_json()
    answer = outcome.answer
    made = store.get_selection(ctx, answer.refs_out.selection_ref)
    assert made.result_ref == answer.refs_out.result_ref and made.item_ids == ["vm-1", "vm-2"]
    # the objects stay the subject of the read; the set is the one its rows were read with
    assert store.get_result(ctx, answer.refs_out.result_ref).subject.object_refs == refs

    # "which ones went down": narrowed by the change of the rows the set was read with
    fake_ng.add("POST", "exporter/configuration", body={"uuids": ["vm-1", "vm-2"], "typed": True, "properties": []},
                response=[{"item_id": one, "label": name, "hw_type": "proxmox", "subsystem": "vm",
                           "parent": "pve001", "configuration": {}} for one, name in (("vm-1", "crm110"),
                                                                                      ("vm-2", "db103"))])
    narrowed = call("narrow_selection", tctx, store, fake_ng, {"selection_ref": made.ref, "conditions": [
        {"axis": "column", "key": "direction", "op": "eq", "value": "down"}]})
    assert narrowed.ok, narrowed.to_json()
    assert store.get_selection(ctx, narrowed.answer.refs_out.selection_ref).item_ids == ["vm-1"]


def test_a_read_of_one_window_of_named_objects_makes_no_set(store, ctx, fake_ng, catalog, clock):
    """The counterpart: one window of named objects keeps them in the read's subject, and no set is made."""
    refs = [_object(store, ctx, "vm-1", "crm110")]
    cpu = _cpu(store, ctx)
    fake_ng.add("POST", AGGREGATE, body={"values": "avg", "metric": ["cpu_percent"],
                                         "scope": {"kind": "vm", "platforms": ["proxmox"], "item_ids": ["vm-1"]},
                                         "start": NOW - 7 * DAY_MS, "end": NOW},
                response={"metadata": {"total": 1, "returned": 1, "interval": 60, "coverage": [],
                                       "windows": [{"label": "a", "start": (NOW - 7 * DAY_MS) // 1000,
                                                    "end": NOW_S}]},
                          "items": [{**_vm("vm-1", "crm110", None, None), "value": 20.0}]})
    # the average named is said with the others of its window, read from the samples (none here)
    fake_ng.add("POST", "exporter/timeseries", body={"uuids": ["vm-1"], "metric": ["cpu_percent"],
                                                     "start": (NOW - 7 * DAY_MS) // 1000, "end": NOW_S,
                                                     "overrideInterval": 5, "format": "json"},
                response={"items": []})
    tctx = tool_ctx(call=ctx, sentence="average CPU of crm110 over the last week", catalog=catalog, clock=clock)
    outcome = call("read_metrics", tctx, store, fake_ng, {"subject": {"object_refs": refs}, "measure_ref": cpu,
                                                          "period": LAST_WEEK})
    assert outcome.ok and outcome.answer.refs_out.selection_ref is None


def test_a_read_under_a_container_nobody_settled_is_refused_before_ng_is_asked(store, ctx, fake_ng, catalog, clock):
    clusters = [_object(store, ctx, f"cl-{n}", "Production", kind="cluster", status="candidate",
                        phrase="Production") for n in range(3)]
    cpu = _cpu(store, ctx)
    tctx = tool_ctx(call=ctx, sentence="CPU of VMs in cluster Production today", catalog=catalog, clock=clock)
    outcome = call("read_metrics", tctx, store, fake_ng, {
        "subject": {"scope": {"kind": "vm", "platform": "proxmox", "container_ref": clusters[0]}},
        "measure_ref": cpu, "period": {"kind": "calendar", "calendar": "today"}})
    assert outcome.refusal_code == "ambiguous_subject" and fake_ng.requests == []
    assert outcome.refusal.detail["object_refs"] == clusters


def test_a_read_under_a_settled_container_goes_ahead(store, ctx, fake_ng, catalog, clock):
    """The counterpart: the one cluster the person settled is read under, as NG's container."""
    cluster = _object(store, ctx, "cl-1", "Production", kind="cluster")
    cpu = _cpu(store, ctx)
    body = {"values": "avg", "metric": ["cpu_percent"],
            "scope": {"kind": "vm", "platforms": ["proxmox"], "container": {"item_id": "cl-1"}},
            "start": NOW - DAY_MS, "end": NOW}
    fake_ng.add("POST", AGGREGATE, body=body,
                response={"metadata": {"total": 1, "returned": 1, "interval": 60, "coverage": [],
                                       "windows": [{"label": "a", "start": (NOW - DAY_MS) // 1000, "end": NOW_S}]},
                          "items": [{**_vm("vm-1", "crm110", None, None), "value": 20.0}]})
    tctx = tool_ctx(call=ctx, sentence="CPU of VMs in cluster Production over the last 24 hours", catalog=catalog,
                    clock=clock)
    outcome = call("read_metrics", tctx, store, fake_ng, {
        "subject": {"scope": {"kind": "vm", "platform": "proxmox", "container_ref": cluster}},
        "measure_ref": cpu, "period": {"kind": "rolling", "rolling": "lastDay"}})
    assert outcome.ok, outcome.to_json()
