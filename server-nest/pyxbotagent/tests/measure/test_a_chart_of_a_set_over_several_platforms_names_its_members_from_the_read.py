"""Night recheck 11 Oct (GPT-4.1): "Which VMs had CPU above 47% yesterday?" held 140 VMs of nine platforms, and
"Show me their CPU % charts." was refused as members not known by name. The series door reads the measure's one key
by ids: members nobody named are named from the rows the set was read with, and members on a platform whose NG
metrics hold no such key, or cannot be read, are said, never drawn as having no data (review: a cache-only look-up
went blind after a minute, so NG's metadata is read through the shared cache)."""

from __future__ import annotations

import json

import pytest

from pyxbotagent.core.parts import SET_NOTE
from pyxbotagent.core.refs import (Freshness, GrainCount, ObjectRef, Order, Origin, Recipe, Result, Selection,
                                   SelectionOrigin, Subject, pending_data)
from pyxbotagent.testing import SAMPLE_NOW_MS
from pyxbotagent.tools import measure
from pyxbotagent.tools.measure import MAX_SERIES_OBJECTS

from .test_series_over_a_small_scope import SERIES, TODAY_MS, YESTERDAY_MS, _call, _metric

YESTERDAY = {"kind": "calendar", "calendar": "yesterday"}
#: NG's metrics of each platform's vm as cached; a platform left out is not known here.
RECORDED = {"proxmox": ["cpu_percent", "mem_percent"], "azure": ["cpu_util"], "nutanix": ["cpu_percent"]}


@pytest.fixture
def metrics_known(monkeypatch):
    def known(_tctx, _ng, platform, kind, *, class_=None):
        keys = RECORDED.get(platform)
        return None if keys is None or kind != "vm" else [{"key": key} for key in keys]
    monkeypatch.setattr(measure, "_grain_metrics", known)


def _held(store, ctx, platforms: list[str], *, ranked: bool = True, rows: bool = True, refs: bool = False):
    """A set of VMs on the platforms given in its order, with the rows of the read it was made by."""
    ids = [f"vm-{n}" for n in range(len(platforms))]
    result_ref = None
    if rows:
        made = Result(ref=store.allocate_ref(ctx, "r"), tool="read_metrics", recipe=Recipe(tool="read_metrics", args={}),
                      subject=Subject(), shape="rows", columns=[], row_count=len(ids), summary={}, window=None,
                      complete=True, freshness=Freshness(read_at=SAMPLE_NOW_MS), data=pending_data(SAMPLE_NOW_MS),
                      created_at=SAMPLE_NOW_MS)
        store.put_result(ctx, made, {"rows": [{"item_id": one, "object_ref": None, "name": f"{platform}-{one}",
                                               "platform": platform, "kind": "vm", "value": 50.0}
                                              for one, platform in zip(ids, platforms)]})
        result_ref = made.ref
    if refs:
        for one, platform in zip(ids, platforms):
            store.put_object_ref(ctx, ObjectRef(
                ref=store.allocate_ref(ctx, "o"), item_id=one, platform=platform, kind="vm", name=f"{platform}-{one}",
                verified_by="listing", verified_at=SAMPLE_NOW_MS, status="determined", candidates_found=1,
                origin=Origin(turn_seq=1, how="listed", phrase=None, from_ref=None, matched_words=None)))
    counts = {platform: platforms.count(platform) for platform in dict.fromkeys(platforms)}
    selection = Selection(ref=store.allocate_ref(ctx, "s"), recipe=Recipe(tool="read_metrics", args={}), item_ids=ids,
                          grains=[GrainCount(platform=one, kind="vm", count=count) for one, count in counts.items()],
                          order=(Order(by="m_1", direction="desc", label="highest peak CPU % first") if ranked
                                 else Order(label="in the order NG listed them")),
                          complete=True, total_count=len(ids), origin=SelectionOrigin(turn_seq=1, operation="tool"),
                          result_ref=result_ref, created_at=SAMPLE_NOW_MS)
    store.put_selection(ctx, selection)
    return selection.ref, ids


def _series_read(fake_ng, ids: list[str]) -> None:
    """The series door answers exactly these ids, in this order (its recording takes no other body)."""
    fake_ng.add("POST", "exporter/configuration", body={"uuids": ids, "typed": True, "properties": []},
                response=[{"item_id": one, "label": one, "hw_type": "vmware", "subsystem": "vm", "configuration": {}}
                          for one in ids])
    fake_ng.add("POST", SERIES, body={"uuids": ids, "metric": ["cpu_percent"], "start": YESTERDAY_MS // 1000,
                                      "end": TODAY_MS // 1000, "overrideInterval": 5, "format": "json"}, response={
        "metadata": {"total": len(ids), "interval": 5, "start": YESTERDAY_MS // 1000, "end": TODAY_MS // 1000},
        "items": [{"item_id": one, "label": one, "unit": "percent",
                   "timeseries": {"2026-09-22T23:00:00.000Z": 1.0}} for one in ids]})


def _chart(store, ctx, fake_ng, tctx, held: str):
    metric = _metric(store, ctx, "virtualization", "vmware", "vm", "cpu_percent")
    return _call(tctx, store, fake_ng, {"subject": {"selection_ref": held}, "measure_ref": metric,
                                        "period": YESTERDAY})


def test_a_ranked_set_of_four_platforms_draws_the_first_fifty_that_record_the_key(store, ctx, fake_ng, tctx,
                                                                                   metrics_known):
    platforms = (["vmware", "proxmox", "vmware", "azure"] * 35)[:140]
    held, ids = _held(store, ctx, platforms)
    drawn = [one for one, platform in zip(ids, platforms) if platform != "azure"]
    _series_read(fake_ng, drawn[:MAX_SERIES_OBJECTS])
    outcome = _chart(store, ctx, fake_ng, tctx, held)
    assert outcome.answer is not None, outcome.to_json()
    assert len(outcome.answer.extras["series"]) == MAX_SERIES_OBJECTS
    said = outcome.answer.summary[SET_NOTE]
    assert ("This chart reads the vmware metric cpu_percent: 35 of the 140 objects (on azure) do not record it, so "
            "they are not drawn.") in said
    assert "the first 50 of the 105 (highest peak CPU % first) are drawn, and the other 55 are not" in said
    assert any("with that platform's own measure" in note for note in outcome.answer.notes)


def test_members_nobody_named_are_named_from_the_rows_the_set_was_read_with(store, ctx, fake_ng, tctx, metrics_known):
    # the 140-VM case itself: no member had a ref, and every platform records the key
    platforms = (["vmware", "proxmox", "nutanix"] * 20)[:60]
    held, ids = _held(store, ctx, platforms)
    _series_read(fake_ng, ids[:MAX_SERIES_OBJECTS])
    outcome = _chart(store, ctx, fake_ng, tctx, held)
    assert outcome.answer is not None, outcome.to_json()
    named = {one.item_id: one for one in store.list_object_refs(ctx)}
    assert named["vm-1"].name == "proxmox-vm-1" and named["vm-1"].platform == "proxmox"
    assert "do not record" not in outcome.answer.summary[SET_NOTE]


@pytest.mark.parametrize("unknown", ["hyperv", "empty"])
def test_members_on_a_platform_whose_metrics_cannot_be_read_are_said_never_drawn_without_data(
        store, ctx, fake_ng, tctx, metrics_known, unknown):
    # hyperv's metrics are not known; "empty" is a platform whose class NG does not give, so no metric is listed
    RECORDED["empty"] = []
    try:
        platforms = ["vmware", unknown] * 10
        held, ids = _held(store, ctx, platforms, ranked=False)
        _series_read(fake_ng, ids[0::2])
        outcome = _chart(store, ctx, fake_ng, tctx, held)
    finally:
        RECORDED.pop("empty")
    assert outcome.answer is not None, outcome.to_json()
    assert len(outcome.answer.extras["series"]) == 10
    said = outcome.answer.summary[SET_NOTE]
    assert said.startswith("This chart reads the vmware metric cpu_percent: ")
    assert f"10 of the 20 objects (on {unknown}) are not drawn: whether they record it could not be read" in said, said


def test_only_the_members_read_get_refs(store, ctx, fake_ng, tctx, metrics_known):
    platforms = (["vmware", "azure"] * 40)[:80]
    held, ids = _held(store, ctx, platforms)
    drawn = [one for one, platform in zip(ids, platforms) if platform == "vmware"]
    _series_read(fake_ng, drawn)
    outcome = _chart(store, ctx, fake_ng, tctx, held)
    assert outcome.answer is not None, outcome.to_json()
    named = {one.item_id for one in store.list_object_refs(ctx)}
    assert set(drawn) <= named and not named & {one for one in ids if one not in drawn}


def test_members_held_by_refs_are_set_apart_by_their_platforms_metrics(store, ctx, fake_ng, tctx, metrics_known):
    platforms = ["azure", "vmware"] * 10
    held, ids = _held(store, ctx, platforms, rows=False, refs=True)
    _series_read(fake_ng, ids[1::2])
    outcome = _chart(store, ctx, fake_ng, tctx, held)
    assert outcome.answer is not None, outcome.to_json()
    assert len(outcome.answer.extras["series"]) == 10
    assert "10 of the 20 objects (on azure)" in outcome.answer.summary[SET_NOTE]


def test_counterexample_a_set_none_of_which_records_the_key_is_told_to_take_their_measure(store, ctx, fake_ng, tctx,
                                                                                        monkeypatch):
    monkeypatch.setattr(measure, "_grain_metrics",
                        lambda _tctx, _ng, platform, kind, *, class_=None: [{"key": "cpu_util"}])
    held, _ids = _held(store, ctx, ["azure", "proxmox"] * 5)
    outcome = _chart(store, ctx, fake_ng, tctx, held)
    assert outcome.refusal is not None and outcome.refusal_code == "unknown_measure", outcome.to_json()
    assert "each platform of the set with that platform's own measure" in json.dumps(outcome.to_json())
    assert not any(path == SERIES for _method, path, _body in fake_ng.requests)


def test_counterexample_members_whose_platform_nothing_holds_are_never_guessed(store, ctx, fake_ng, tctx):
    held, _ids = _held(store, ctx, ["vmware", "proxmox"] * 5, rows=False)
    outcome = _chart(store, ctx, fake_ng, tctx, held)
    assert outcome.refusal is not None and "spans several platforms" in outcome.refusal.message


@pytest.mark.parametrize("kind", ["count", "ranking", "property"])
def test_another_draft_over_the_charts_read_is_told_to_draft_a_value_over_its_set(store, ctx, fake_ng, tctx, clock,
                                                                                  metrics_known, kind):
    # live 11 Oct: GPT-4.1 drafted count, then absence, over the charts it had read; the person read "could not"
    from pyxbotagent.compose import ComposeEnv, compose_answer
    from pyxbotagent.testing import StaticCatalog

    platforms = (["vmware", "proxmox"] * 15)[:30]
    held, ids = _held(store, ctx, platforms)
    _series_read(fake_ng, ids)
    ref = _chart(store, ctx, fake_ng, tctx, held).answer.refs_out.result_ref
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={ref})
    wrong = compose_answer([{"kind": kind, "result_refs": [ref]}], env)
    failed = " ".join(str(part.claim["verification"]["failed"]) for part in wrong.parts)
    assert wrong.failed and "drawn as its chart by a value draft" in failed, failed
    right = compose_answer([{"kind": "value", "result_refs": [ref], "subject": {"selection_ref": held}}], env)
    assert not right.failed and right.parts[0].block == "timeseries"


def test_counterexample_a_read_looking_for_events_is_never_told_to_draw_a_chart(store, ctx, fake_ng, tctx, clock,
                                                                               metrics_known):
    # review 11 Oct: "did any pass 80?" is answered by the events found or that none was, never by a chart
    from pyxbotagent.compose import ComposeEnv, compose_answer
    from pyxbotagent.testing import StaticCatalog

    held, ids = _held(store, ctx, ["vmware", "proxmox"] * 3)
    _series_read(fake_ng, ids)
    metric = _metric(store, ctx, "virtualization", "vmware", "vm", "cpu_percent")
    outcome = _call(tctx, store, fake_ng, {"subject": {"selection_ref": held}, "measure_ref": metric,
                                           "period": YESTERDAY,
                                           "detect": {"kind": "threshold_cross", "op": "ge", "value": 80}})
    ref = outcome.answer.refs_out.result_ref
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={ref})
    composed = compose_answer([{"kind": "none_passed", "result_refs": [ref]}], env)
    failed = " ".join(str(part.claim["verification"]["failed"]) for part in composed.parts)
    assert composed.failed and "R-SOURCE" in failed and "drawn as its chart" not in failed, failed


#: NG's CPU metrics of each platform's vm as on .40: Azure keeps the family under its own key.
CPU = {"azure": "cpu_util", "proxmox": "cpu_utilization_percent", "nutanix": "cpu_utilization_percent",
       "vmware": "cpu_utilization_percent"}


@pytest.fixture
def cpu_family(monkeypatch):
    units = {"proxmox": "percent", "nutanix": "percent", "vmware": "percent", "azure": "percent"}

    def known(_tctx, _ng, platform, kind, *, class_=None):
        if platform not in CPU or kind != "vm":
            return None
        return [{"key": CPU[platform], "label": "CPU %", "unit": units[platform], "family": "cpu_utilization",
                 "family_default": True},
                {"key": "mem_percent", "label": "Memory %", "unit": "percent", "family": "memory_utilization",
                 "family_default": True}]
    monkeypatch.setattr(measure, "_grain_metrics", known)
    return units


def _cpu(store, ctx, platform: str, key: str, family: str = "cpu_utilization") -> str:
    from pyxbotagent.core.model import Grain
    from pyxbotagent.core.refs import MeasureOrigin, MeasureRef
    ref = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric",
                     grain=Grain(class_="virtualization", platform=platform, kind="vm"), key=key, unit="percent",
                     label="CPU %", family=family, direction="higher_is_worse", source="ng-metadata",
                     origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    store.put_measure_ref(ctx, ref)
    return ref.ref


def _series_of(fake_ng, ids: list[str], key: str) -> None:
    fake_ng.add("POST", "exporter/configuration", body={"uuids": ids, "typed": True, "properties": []},
                response=[{"item_id": one, "label": one, "hw_type": "proxmox", "subsystem": "vm", "configuration": {}}
                          for one in ids])
    fake_ng.add("POST", SERIES, body={"uuids": ids, "metric": [key], "start": YESTERDAY_MS // 1000,
                                      "end": TODAY_MS // 1000, "overrideInterval": 5, "format": "json"}, response={
        "metadata": {"total": len(ids), "interval": 5, "start": YESTERDAY_MS // 1000, "end": TODAY_MS // 1000},
        "items": [{"item_id": one, "label": one, "unit": "percent",
                   "timeseries": {"2026-09-22T23:00:00.000Z": 1.0}} for one in ids]})


@pytest.mark.parametrize("held_ref", [True, False])
def test_a_set_keeping_the_measure_under_its_own_key_is_told_which_measure_draws_it(store, ctx, fake_ng, tctx,
                                                                                   cpu_family, held_ref):
    # live 11 Oct: "Show me their CPU % charts." over 119 VMs got Azure's CPU % (m_1); none of them is on Azure
    azure = _cpu(store, ctx, "azure", "cpu_util")
    other = _cpu(store, ctx, "proxmox", "cpu_utilization_percent") if held_ref else None
    held, _ids = _held(store, ctx, ["proxmox", "nutanix"] * 5)
    outcome = _call(tctx, store, fake_ng, {"subject": {"selection_ref": held}, "measure_ref": azure,
                                           "period": YESTERDAY})
    assert outcome.refusal is not None and outcome.refusal_code == "unknown_measure", outcome.to_json()
    told = outcome.refusal.model_dump()
    [offer] = told["detail"]["same_measure"]
    assert offer["key"] == "cpu_utilization_percent" and offer["objects"] == 10
    assert offer["platforms"] == ["proxmox", "nutanix"] and offer["measure_ref"] == other
    if held_ref:
        assert f"with measure_ref {other} draws them" in json.dumps(told)
    else:
        assert "take the cpu_utilization_percent measure of proxmox from capabilities" in json.dumps(told)


def test_the_measure_it_is_told_draws_every_member_keeping_that_key(store, ctx, fake_ng, tctx, cpu_family):
    other = _cpu(store, ctx, "proxmox", "cpu_utilization_percent")
    held, ids = _held(store, ctx, ["proxmox", "nutanix", "vmware"] * 4)
    _series_of(fake_ng, ids, "cpu_utilization_percent")
    outcome = _call(tctx, store, fake_ng, {"subject": {"selection_ref": held}, "measure_ref": other,
                                           "period": YESTERDAY})
    assert outcome.answer is not None and len(outcome.answer.extras["series"]) == 12, outcome.to_json()


def test_members_set_apart_beside_a_chart_are_told_which_measure_draws_them(store, ctx, fake_ng, tctx, cpu_family):
    azure = _cpu(store, ctx, "azure", "cpu_util")
    other = _cpu(store, ctx, "proxmox", "cpu_utilization_percent")
    platforms = ["azure", "proxmox"] * 5
    held, ids = _held(store, ctx, platforms)
    _series_of(fake_ng, ids[0::2], "cpu_util")
    outcome = _call(tctx, store, fake_ng, {"subject": {"selection_ref": held}, "measure_ref": azure,
                                           "period": YESTERDAY})
    assert outcome.answer is not None, outcome.to_json()
    notes = " ".join(outcome.answer.notes)
    assert f"Of those, 5 of them keep this measure as cpu_utilization_percent (on proxmox)" in notes, notes
    assert f"measure_ref {other} draws them" in notes


def test_counterexample_a_metric_of_the_family_in_another_unit_is_never_offered_as_the_same(store, ctx, fake_ng, tctx,
                                                                                         cpu_family):
    cpu_family["proxmox"] = cpu_family["nutanix"] = "cpu_core"
    azure = _cpu(store, ctx, "azure", "cpu_util")
    held, _ids = _held(store, ctx, ["proxmox", "nutanix"] * 5)
    outcome = _call(tctx, store, fake_ng, {"subject": {"selection_ref": held}, "measure_ref": azure,
                                           "period": YESTERDAY})
    assert outcome.refusal is not None and "same_measure" not in outcome.refusal.model_dump()["detail"]
    assert "each platform of the set with that platform's own measure" in json.dumps(outcome.to_json())


@pytest.fixture
def ready_on_nutanix(monkeypatch):
    """Review 11 Oct: Nutanix keeps CPU % as cpu_percent and records cpu_utilization_percent as its CPU ready."""
    cpu = {"key": "cpu_utilization_percent", "label": "CPU %", "unit": "percent", "family": "cpu_utilization",
           "family_default": True}
    by_platform = {
        "azure": [{**cpu, "key": "cpu_util"}],
        "proxmox": [cpu],
        "nutanix": [{**cpu, "key": "cpu_percent"},
                    {"key": "cpu_utilization_percent", "label": "CPU ready %", "unit": "percent",
                     "family": "cpu_ready", "family_default": True}]}
    monkeypatch.setattr(measure, "_grain_metrics",
                        lambda _tctx, _ng, platform, kind, *, class_=None: by_platform.get(platform))


def test_a_key_another_platform_holds_with_another_meaning_is_never_offered(store, ctx, fake_ng, tctx,
                                                                            ready_on_nutanix):
    azure = _cpu(store, ctx, "azure", "cpu_util")
    _cpu(store, ctx, "proxmox", "cpu_utilization_percent")
    nutanix = _cpu(store, ctx, "nutanix", "cpu_percent")
    held, _ids = _held(store, ctx, ["proxmox", "nutanix"] * 5)
    outcome = _call(tctx, store, fake_ng, {"subject": {"selection_ref": held}, "measure_ref": azure,
                                           "period": YESTERDAY})
    told = outcome.refusal.model_dump()
    # following cpu_utilization_percent would draw Nutanix's CPU ready as CPU %: only cpu_percent is offered
    assert [(one["key"], one["measure_ref"]) for one in told["detail"]["same_measure"]] == [("cpu_percent", nutanix)]
    assert "each other platform of the set with that platform's own measure" in json.dumps(told)


def test_a_platform_holding_the_key_with_another_meaning_is_never_drawn_by_it(store, ctx, fake_ng, tctx,
                                                                             ready_on_nutanix):
    proxmox = _cpu(store, ctx, "proxmox", "cpu_utilization_percent")
    nutanix = _cpu(store, ctx, "nutanix", "cpu_percent")
    held, ids = _held(store, ctx, ["proxmox", "nutanix"] * 5)
    _series_of(fake_ng, ids[0::2], "cpu_utilization_percent")
    outcome = _call(tctx, store, fake_ng, {"subject": {"selection_ref": held}, "measure_ref": proxmox,
                                           "period": YESTERDAY})
    assert outcome.answer is not None and len(outcome.answer.extras["series"]) == 5, outcome.to_json()
    assert ("5 of the 10 objects (on nutanix) record a metric by that name with another unit or meaning, so they are "
            "not drawn") in outcome.answer.summary[SET_NOTE]
    assert f"measure_ref {nutanix} draws them" in " ".join(outcome.answer.notes)


def _family_world(monkeypatch, by_platform):
    monkeypatch.setattr(measure, "_grain_metrics",
                        lambda _tctx, _ng, platform, kind, *, class_=None: by_platform.get(platform))


def test_a_platform_holding_the_key_beside_another_usual_metric_of_the_family_is_drawn(store, ctx, fake_ng, tctx,
                                                                                       monkeypatch):
    # review 11 Oct (round two): Isilon's usual CPU metric is cpu_busy, yet it records cpu_system as 3PAR does
    system = {"key": "cpu_system", "label": "CPU system %", "unit": "percent", "family": "cpu"}
    _family_world(monkeypatch, {"3par": [{**system, "family_default": True}],
                                "isilon": [{**system, "family_default": False},
                                           {"key": "cpu_busy", "label": "CPU busy %", "unit": "percent",
                                            "family": "cpu", "family_default": True}]})
    measure_ref = _cpu(store, ctx, "3par", "cpu_system", family="cpu")
    held, ids = _held(store, ctx, ["3par", "isilon"] * 5)
    _series_of(fake_ng, ids, "cpu_system")
    outcome = _call(tctx, store, fake_ng, {"subject": {"selection_ref": held}, "measure_ref": measure_ref,
                                           "period": YESTERDAY})
    assert outcome.answer is not None and len(outcome.answer.extras["series"]) == 10, outcome.to_json()
    assert SET_NOTE not in outcome.answer.summary


def test_a_platform_holding_the_key_in_another_unit_is_never_drawn_under_this_one(store, ctx, fake_ng, tctx,
                                                                                 monkeypatch):
    cpu = {"key": "cpu_utilization_percent", "label": "CPU %", "unit": "percent", "family": "cpu_utilization",
           "family_default": True}
    _family_world(monkeypatch, {"proxmox": [cpu], "nutanix": [{**cpu, "unit": "cpu_core"}]})
    measure_ref = _cpu(store, ctx, "proxmox", "cpu_utilization_percent")
    held, ids = _held(store, ctx, ["proxmox", "nutanix"] * 5)
    _series_of(fake_ng, ids[0::2], "cpu_utilization_percent")
    outcome = _call(tctx, store, fake_ng, {"subject": {"selection_ref": held}, "measure_ref": measure_ref,
                                           "period": YESTERDAY})
    assert outcome.answer is not None and len(outcome.answer.extras["series"]) == 5, outcome.to_json()
    assert "(on nutanix) record a metric by that name with another unit or meaning" in outcome.answer.summary[SET_NOTE]


def test_the_measures_own_platform_without_members_never_blocks_an_offer(store, ctx, fake_ng, tctx, monkeypatch):
    cpu = {"key": "cpu_percent", "label": "CPU %", "unit": "percent", "family": "cpu_utilization",
           "family_default": True}
    _family_world(monkeypatch, {
        "azure": [{**cpu, "key": "cpu_util"}, {"key": "cpu_percent", "label": "CPU ready %", "unit": "percent",
                                               "family": "cpu_ready", "family_default": True}],
        "proxmox": [cpu], "nutanix": [cpu]})
    azure = _cpu(store, ctx, "azure", "cpu_util")
    proxmox = _cpu(store, ctx, "proxmox", "cpu_percent")
    held, _ids = _held(store, ctx, ["proxmox", "nutanix"] * 5)
    outcome = _call(tctx, store, fake_ng, {"subject": {"selection_ref": held}, "measure_ref": azure,
                                           "period": YESTERDAY})
    [offer] = outcome.refusal.model_dump()["detail"]["same_measure"]
    assert offer["key"] == "cpu_percent" and offer["measure_ref"] == proxmox and offer["objects"] == 10
