from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer, measure_name, merge_views
from pyxbotagent.core import schemas
from pyxbotagent.core.model import Grain
from pyxbotagent.core.period import window_of
from pyxbotagent.core.refs import (Freshness, MeasureOrigin, MeasureRef, ObjectRef, Origin, Parent, Recipe, Result, Subject,
                             pending_data)
from pyxbotagent.testing import StaticCatalog

TODAY = {"kind": "calendar", "calendar": "today"}


def measure(key: str | None, label: str | None, *, family: str | None = None) -> MeasureRef:
    return MeasureRef(ref="m_1", measure_kind="metric", grain=Grain(platform="vmware", kind="vm"), key=key,
                      family=family, unit="%", label=label, source="ng-metadata",
                      origin=MeasureOrigin(turn_seq=1, how="capabilities"))


@pytest.mark.parametrize(("key", "label", "family", "said"), [
    ("cpu_usage_proc", "Usage", None, "CPU usage"),
    ("cpu_percent", "CPU %", None, "CPU %"),
    ("mem_used", "Memory used", None, "Memory used"),
    ("disk_read_bytes", "Read", None, "Disk read"),
    ("cpu_util", "CPU", None, "CPU"),
    ("iops", "IOPS", None, "IOPS"),
    (None, None, "cpu_utilization", "CPU utilization"),
])
def test_a_measure_name_carries_the_family_its_key_says(key, label, family, said):
    assert measure_name(measure(key, label, family=family)) == said


@pytest.mark.parametrize(("key", "label", "family", "said"), [
    ("cpu_ready", "CPU ready", "generic", "CPU ready"),
    ("power_usage", "Power usage", "generic", "Power usage"),
    ("disk_read_bytes", "Read", "throughput", "Disk read"),
    ("cpu_utilization_percent", "Usage", "cpu_utilization", "CPU usage"),
    ("iops", "IOPS", "iops", "IOPS"),
    ("cpu_usage", None, "cpu_frequency", "CPU usage"),
])
def test_a_keyed_measure_is_named_by_its_key_whatever_family_ng_puts_it_in(key, label, family, said):
    # a family only says where a metric belongs, never how it's called - unless there's no key at all
    assert measure_name(measure(key, label, family=family)) == said


def test_a_peak_measure_keeps_the_statistic_ngs_fuller_name_says():
    # Nutanix hosts: cpu_utilization_percent_max is labelled 'CPU', only its long label says it is the peak
    peak = measure("cpu_utilization_percent_max", "CPU").model_copy(update={"long_label": "CPU % (Peak)"})
    assert measure_name(peak) == "CPU % (Peak)"
    plain = measure("cpu_util", "CPU").model_copy(update={"long_label": "CPU %"})
    assert measure_name(plain) == "CPU"


class Refs:
    def __init__(self, store, ctx, clock) -> None:
        self.store, self.ctx, self.clock = store, ctx, clock

    def obj(self, name: str, item_id: str, *, kind: str = "vm", parent: str | None = None,
            status: str = "candidate", found: int = 4, how: str = "named") -> ObjectRef:
        made = ObjectRef(ref=self.store.allocate_ref(self.ctx, "o"), item_id=item_id, platform="vmware", kind=kind,
                         name=name, parent=Parent(item_id=f"p-{parent}", name=parent) if parent else None,
                         verified_by="search", verified_at=self.clock(), status=status, candidates_found=found,
                         origin=Origin(turn_seq=1, how=how, phrase=name))
        self.store.put_object_ref(self.ctx, made)
        return made

    def env(self) -> ComposeEnv:
        return ComposeEnv(ctx=self.ctx, store=self.store, ng=None, clock=self.clock, turn_seq=1,
                          catalog=StaticCatalog(), fresh_results={one.ref for one in self.store.list_results(self.ctx)})

    def compose(self, *drafts: dict[str, Any]) -> dict[str, Any]:
        composed = compose_answer(list(drafts), self.env())
        message = build_message(composed, thread_id=self.ctx.thread_id, turn_seq=1, created_at=self.clock(),
                                trace=[], usage=None, turn_ms=0)
        assert not schemas.errors(message, "message")
        return message


@pytest.fixture
def refs(store, ctx, clock) -> Refs:
    return Refs(store, ctx, clock)


def _same_name_vms(refs: Refs) -> list[ObjectRef]:
    # two VMs sharing one name, each listed both as a VM and as its host's ESXi VM: four rows, two objects
    return [refs.obj("win-app-036", "esx6_vm_vm-7001", kind="esxi_vm", parent="esxi-06.dr.lab.local", found=2),
            refs.obj("win-app-036", "esx3_vm_vm-3001", kind="esxi_vm", parent="esxi-03.production.lab.local",
                     found=2),
            refs.obj("win-app-036", "vm-7001", parent="DB-Tier", found=2),
            refs.obj("win-app-036", "vm-3001", parent="DB-Tier", found=2)]


def test_one_vm_seen_as_a_vm_and_as_an_esxi_vm_is_one_object(refs):
    rows = _same_name_vms(refs)
    merged = merge_views(rows)
    assert [(one.kept.ref, [view.ref for view in one.views]) for one in merged] == [
        (rows[2].ref, [rows[0].ref]), (rows[3].ref, [rows[1].ref])]


def test_a_question_offers_each_object_once_and_no_two_labels_read_alike(refs):
    rows = _same_name_vms(refs)
    message = refs.compose({"kind": "question", "result_refs": [], "question": {
        "text": "", "why": "ambiguous_object", "allow_free_text": True,
        "options": [{"object_ref": one.ref} for one in rows]}})
    claim = message["claims"][0]
    assert [one["object_ref"] for one in claim["options"]] == [rows[2].ref, rows[3].ref]
    assert [one["label"] for one in claim["options"]] == [
        "win-app-036 · vmware · under DB-Tier · on esxi-06.dr.lab.local",
        "win-app-036 · vmware · under DB-Tier · on esxi-03.production.lab.local"]
    assert any("is a view of" in check for check in claim["verification"]["checks"])
    # every row the words found is covered by the question, so none is marked found-but-not-answered
    assert set(claim["subject"]["object_refs"]) == {rows[2].ref, rows[3].ref}


def test_labels_that_still_read_alike_are_told_apart_by_the_end_of_the_id(refs):
    first = refs.obj("db01", "vm-1000-aaaa11", parent="cluster-a", found=2)
    second = refs.obj("db01", "vm-1000-bbbb22", parent="cluster-a", found=2)
    message = refs.compose({"kind": "value", "subject": {"object_refs": [first.ref], "selection_ref": None},
                            "result_refs": ["r_9"], "measure_ref": "m_9", "row": {"object_ref": first.ref}})
    labels = [one["label"] for one in message["claims"][0]["options"]]
    assert labels == ["db01 · vmware · under cluster-a · id …aaaa11",
                      "db01 · vmware · under cluster-a · id …bbbb22"]
    assert second.ref in [one["object_ref"] for one in message["claims"][0]["options"]]


def _cpu_result(refs: Refs, obj: ObjectRef) -> tuple[str, str]:
    ctx, store = refs.ctx, refs.store
    cpu = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric", grain=Grain(platform="vmware", kind="vm"),
                     key="cpu_usage_proc", unit="%", label="Usage", source="ng-metadata",
                     origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    store.put_measure_ref(ctx, cpu)
    window = window_of(TODAY, timezone=ctx.timezone, now_ms=refs.clock())
    ref = store.allocate_ref(ctx, "r")
    now = refs.clock()
    store.put_result(ctx, Result(ref=ref, tool="read_metrics", recipe=Recipe(tool="read_metrics", args={}),
                                 subject=Subject(object_refs=[obj.ref], measure_refs=[cpu.ref]), shape="rows",
                                 row_count=1, window=window, values_mode="avg", complete=True,
                                 freshness=Freshness(read_at=now), data=pending_data(now), created_at=now),
                     {"rows": [{"item_id": obj.item_id, "object_ref": obj.ref, "name": obj.name, "unit": "%",
                                "value": 0.8, "text": "0.8 %"}]})
    return cpu.ref, ref


def _value(obj: ObjectRef, measure_ref: str, result_ref: str) -> dict[str, Any]:
    return {"kind": "value", "subject": {"object_refs": [obj.ref], "selection_ref": None},
            "result_refs": [result_ref], "measure_ref": measure_ref, "row": {"object_ref": obj.ref}}


def test_a_chosen_object_is_not_said_as_one_of_several(refs, store, ctx):
    rows = _same_name_vms(refs)
    picked = rows[2].model_copy(update={"status": "confirmed",
                                        "origin": Origin(turn_seq=2, how="picked", phrase="win-app-036")})
    store.put_object_ref(ctx, picked)
    measure_ref, result_ref = _cpu_result(refs, picked)
    claim = refs.compose(_value(picked, measure_ref, result_ref))["claims"][0]
    # the other VM of that name is held too, so the chosen one is said where it runs: its view names the host
    assert claim["text"].startswith("CPU usage of win-app-036 on esxi-06.dr.lab.local today so far (")
    assert "(one of" not in claim["text"] and claim["subject"]["subject_count_found"] == 2


def test_an_object_singled_out_among_several_is_said_by_its_place_not_as_one_of_them(refs, store, ctx):
    rows = _same_name_vms(refs)
    named = rows[3].model_copy(update={"status": "determined"})
    store.put_object_ref(ctx, named)
    measure_ref, result_ref = _cpu_result(refs, named)
    claim = refs.compose(_value(named, measure_ref, result_ref))["claims"][0]
    # four rows, two objects: the words singled this one out, so the answer says where it is, not a count
    assert "win-app-036 on esxi-03.production.lab.local today" in claim["text"]
    assert "(one of" not in claim["text"] and claim["subject"]["subject_count_found"] == 2


def test_a_typed_answer_may_name_an_option_by_what_its_label_adds(refs, store, ctx, clock):
    from pyxbotagent.compose import resolve_answer
    from pyxbotagent.testing import ask_request
    rows = _same_name_vms(refs)
    env = refs.env()
    composed = compose_answer([{"kind": "question", "result_refs": [], "question": {
        "text": "", "why": "ambiguous_object", "allow_free_text": True,
        "options": [{"object_ref": one.ref} for one in rows]}}], env)
    for question in composed.questions:
        store.put_question(ctx, question)
    resolution = resolve_answer(store=store, durable=store, ctx=ctx, turn_seq=2,
                                request=ask_request("the one in DR", context=ctx), catalog=StaticCatalog(),
                                now_ms=clock())
    assert resolution.confirmed == [rows[2].ref]
    confirmed = store.get_object_ref(ctx, rows[2].ref)
    assert confirmed.status == "confirmed" and confirmed.origin.matched_words == ["dr"]


def test_two_measures_of_one_name_are_told_apart_by_their_grain(refs, store, ctx):
    made = []
    for platform in ("vmware", "nutanix"):
        one = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric",
                         grain=Grain(platform=platform, kind="vm"), key="cpu_usage_proc", unit="%", label="Usage",
                         source="ng-metadata", origin=MeasureOrigin(turn_seq=1, how="capabilities"))
        store.put_measure_ref(ctx, one)
        made.append(one)
    message = refs.compose({"kind": "question", "result_refs": [], "question": {
        "text": "", "why": "missing_measure", "allow_free_text": False,
        "options": [{"value": one.ref} for one in made]}})
    labels = [one["label"] for one in message["claims"][0]["options"]]
    assert labels == ["CPU usage (%) · vmware vm", "CPU usage (%) · nutanix vm"]


def test_two_sets_of_one_size_are_told_apart_by_what_they_are_of(refs, store, ctx, clock):
    from pyxbotagent.core.refs import GrainCount, Order, Selection, SelectionOrigin
    made = []
    for platform, phrase in (("vmware", "the vmware VMs"), ("nutanix", "the nutanix VMs")):
        recipe = Recipe(tool="list_objects", args={"scope": {"platform": platform, "kind": "vm"}})
        one = Selection(ref=store.allocate_ref(ctx, "s"), recipe=recipe, item_ids=["a", "b"],
                        grains=[GrainCount(platform=platform, kind="vm", count=2)],
                        order=Order(label="in the order NG listed them"), complete=True, total_count=2,
                        origin=SelectionOrigin(turn_seq=1, phrase=phrase, operation="tool"), created_at=clock())
        store.put_selection(ctx, one)
        made.append(one)
    message = refs.compose({"kind": "question", "result_refs": [], "question": {
        "text": "", "why": "missing_scope", "allow_free_text": False,
        "options": [{"selection_ref": one.ref} for one in made]}})
    labels = [one["label"] for one in message["claims"][0]["options"]]
    assert labels == ["the set of 2 objects (in the order NG listed them) · vmware vm",
                      "the set of 2 objects (in the order NG listed them) · nutanix vm"]


def _held(ref: str, name: str, *, kind: str = "esxi", parent: str | None = None, platform: str = "vmware"):
    from pyxbotagent.core.refs import ObjectRef, Origin, Parent

    return ObjectRef(ref=ref, item_id=f"id-{ref}", class_="virtualization", platform=platform, kind=kind, name=name,
                     parent=Parent(item_id=f"p-{parent}", name=parent) if parent else None, verified_by="search",
                     verified_at=0, status="determined", candidates_found=1,
                     origin=Origin(turn_seq=1, how="named", phrase=name))


def test_a_name_no_other_object_wears_is_shown_alone():
    from pyxbotagent.compose.names import shown_names

    shown = shown_names([_held("o_1", "esxi-01", parent="SIM"), _held("o_2", "esxi-02", parent="SIM")])
    assert shown == {"o_1": "esxi-01", "o_2": "esxi-02"}


def test_a_repeated_name_is_shown_with_its_parent():
    from pyxbotagent.compose.names import shown_names

    shown = shown_names([_held("o_1", "esxi-03.production.lab.local", parent="SIM - vmware - 3"),
                         _held("o_2", "esxi-03.production.lab.local", parent="SIM - vmware"),
                         _held("o_3", "esxi-01.production.lab.local", parent="SIM - vmware")])
    assert shown == {"o_1": "esxi-03.production.lab.local on SIM - vmware - 3",
                     "o_2": "esxi-03.production.lab.local on SIM - vmware",
                     "o_3": "esxi-01.production.lab.local"}


def test_a_repeated_name_without_a_parent_is_shown_with_its_kind_and_the_reads_own_parent_comes_first():
    from pyxbotagent.compose.names import shown_names

    shown = shown_names([_held("o_1", "app01", kind="vm"), _held("o_2", "app01", kind="esxi_vm")])
    assert shown == {"o_1": "app01 · vm", "o_2": "app01 · esxi vm"}
    # the parent NG named beside the object in the read itself is taken before the one the ref holds
    shown = shown_names([_held("o_1", "esxi-03", parent="DR"), _held("o_2", "esxi-03", parent="DR")],
                        parents={"o_1": "SIM - vmware - 3", "o_2": "SIM - vmware"})
    assert shown == {"o_1": "esxi-03 on SIM - vmware - 3", "o_2": "esxi-03 on SIM - vmware"}


def test_counterexample_one_object_listed_twice_is_one_name():
    from pyxbotagent.compose.names import shown_names

    same = _held("o_1", "esxi-03", parent="DR")
    assert shown_names([same, same]) == {"o_1": "esxi-03"}
