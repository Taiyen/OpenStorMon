"""K7: a true answer that does not give what was asked is sent back once. The model restates the ask as a closed
list of forms (compose_answer's asked); code checks the verified claims against each form, against the objects
the person named this turn and against the classes and platforms the sentence names (NG's vocabulary, never a
pattern). A gap that stays is said in plain words. Every name here is made up."""

from __future__ import annotations

import json
from typing import Any

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.compose import COVER_MESSAGE, ComposeEnv, build_message, compose_answer, coverage_gaps
from pyxbotagent.compose.asked import asked_of
from pyxbotagent.core import schemas
from pyxbotagent.core.model import Grain
from pyxbotagent.core.parts import EmptyMeaning, Narrowed
from pyxbotagent.core.period import window_of
from pyxbotagent.core.refs import (Column, Freshness, MeasureOrigin, MeasureRef, ObjectRef, Origin, Recipe, Result,
                                   Subject, pending_data)
from pyxbotagent.testing import StaticCatalog

HOUR_MS = 3_600_000
TODAY = {"kind": "calendar", "calendar": "today"}


class Answers:
    """Stored results of one turn and the check of the answers composed over them."""

    def __init__(self, store, ctx, clock, fake_ng) -> None:
        self.store, self.ctx, self.clock, self.ng = store, ctx, clock, fake_ng
        self.fresh: set[str] = set()

    def obj(self, name: str, item_id: str, *, platform: str = "vmware", kind: str = "vm",
            how: str = "named") -> ObjectRef:
        made = ObjectRef(ref=self.store.allocate_ref(self.ctx, "o"), item_id=item_id, platform=platform, kind=kind,
                         name=name, verified_by="search", verified_at=self.clock(), status="determined",
                         candidates_found=1,
                         origin=Origin(turn_seq=1, how=how, phrase=name if how == "named" else None))
        self.store.put_object_ref(self.ctx, made)
        return made

    def metric(self, platform: str = "vmware", kind: str = "vm") -> MeasureRef:
        made = MeasureRef(ref=self.store.allocate_ref(self.ctx, "m"), measure_kind="metric",
                          grain=Grain(platform=platform, kind=kind), key="cpu_util", unit="%", label="CPU",
                          source="ng-metadata", origin=MeasureOrigin(turn_seq=1, how="capabilities"))
        self.store.put_measure_ref(self.ctx, made)
        return made

    def result(self, tool: str, data: Any, *, args: dict[str, Any] | None = None, shape: str = "rows",
               window: Any = None, subject: Subject | None = None, rows: int = 0, columns: list[Column] | None = None,
               empty: EmptyMeaning | None = None, narrowed: Narrowed | None = None,
               summary: dict[str, Any] | None = None) -> Result:
        now = self.clock()
        result = Result(ref=self.store.allocate_ref(self.ctx, "r"), tool=tool,
                        recipe=Recipe(tool=tool, args=dict(args or {}), window=window), subject=subject or Subject(),
                        shape=shape, columns=list(columns or []), row_count=rows, summary=dict(summary or {}),
                        window=window, values_mode="avg" if tool == "read_metrics" else None, empty=empty,
                        narrowed=narrowed, complete=True, freshness=Freshness(read_at=now), data=pending_data(now),
                        created_at=now)
        kept = self.store.put_result(self.ctx, result, data)
        self.fresh.add(kept.ref)
        return kept

    def value(self, obj: ObjectRef, measure: MeasureRef, number: float) -> Result:
        window = window_of(TODAY, timezone=self.ctx.timezone, now_ms=self.clock())
        row = {"item_id": obj.item_id, "object_ref": obj.ref, "name": obj.name, "platform": obj.platform,
               "kind": obj.kind, "unit": "%", "value": number, "text": f"{number:g} %"}
        return self.result("read_metrics", {"rows": [row], "set": None, "windows": [window.to_json()]},
                           args={"measure_ref": measure.ref, "period": TODAY}, window=window,
                           subject=Subject(object_refs=[obj.ref], measure_refs=[measure.ref]), rows=1)

    def series(self, obj: ObjectRef, measure: MeasureRef) -> Result:
        window = window_of(TODAY, timezone=self.ctx.timezone, now_ms=self.clock())
        points = [[window.from_ + hour * HOUR_MS, value] for hour, value in enumerate([10.0, 30.0, 20.0])]
        return self.result("read_series", {"series": [{"item_id": obj.item_id, "object_ref": obj.ref,
                                                       "name": obj.name, "unit": "%", "points": points}]},
                           shape="series", window=window, args={"measure_ref": measure.ref, "period": TODAY},
                           subject=Subject(object_refs=[obj.ref], measure_refs=[measure.ref]), rows=1)

    def health(self, obj: ObjectRef, state: str, **extra: Any) -> Result:
        row = {"item_id": obj.item_id, "object_ref": obj.ref, "name": obj.name, "platform": obj.platform,
               "kind": obj.kind, "state": state, "as_of": self.clock() - 60_000, "reason": None, **extra}
        return self.result("health", {"rows": [row]}, subject=Subject(object_refs=[obj.ref]), rows=1)

    def reports(self, names: list[str], *, op: str = "list", **args: Any) -> Result:
        rows = [{"report_id": f"r-{name}", "name": name, "status": "enabled", "schedule": None,
                 "items": [{"type": "top", "platform": "vmware", "kind": "vm", "metrics": ["CPU"]}]}
                for name in names]
        return self.result("reports", {"rows": rows}, args={"op": op, **args}, rows=len(rows),
                           columns=[Column(key="report_id", label="Id", kind="id"),
                                    Column(key="name", label="Report", kind="text"),
                                    Column(key="status", label="Status", kind="status"),
                                    Column(key="items", label="Contents", kind="json", show="export")])

    def groups(self, rows: list[tuple[str, str | None]], **args: Any) -> Result:
        held = [{"custom_group_id": f"g-{name}", "name": name, "class": "virtualization", "platform": platform,
                 "kind": "vm"} for name, platform in rows]
        return self.result("custom_groups", {"rows": held}, args={"op": "list", **args}, rows=len(held),
                           columns=[Column(key="name", label="Name", kind="text"),
                                    Column(key="platform", label="Platform", kind="text")])

    def env(self, asked: Any = None, named: list[Any] | None = None) -> ComposeEnv:
        return ComposeEnv(ctx=self.ctx, store=self.store, ng=self.ng, clock=self.clock, turn_seq=1,
                          catalog=StaticCatalog(), fresh_results=set(self.fresh), asked=asked, named=named or [])

    def gaps(self, asked: Any, *drafts: dict[str, Any], named: list[Any] | None = None):
        env = self.env(asked, named)
        composed = compose_answer(list(drafts), env)
        message = build_message(composed, thread_id=self.ctx.thread_id, turn_seq=1, created_at=self.clock(),
                                trace=[], usage=None, turn_ms=0)
        assert not schemas.errors(message, "message")
        return composed, coverage_gaps(composed, env)


@pytest.fixture
def answers(store, ctx, clock, fake_ng) -> Answers:
    return Answers(store, ctx, clock, fake_ng)


def ask(form: str, *about: str) -> list[dict[str, Any]]:
    return [{"form": form, "about": list(about)}]


def forms(gaps) -> list[str]:
    return [gap.form for gap in gaps]


# ----------------------------------------------------------------------------- one form at a time

def test_contents_is_given_by_a_read_of_the_thing_whole_never_by_its_row_in_a_listing(answers):
    listed = answers.reports(["tertete", "weekly"])
    _composed, gaps = answers.gaps(ask("contents"), {"kind": "existence", "result_refs": [listed.ref],
                                                  "row": {"position": 0}})
    assert forms(gaps) == ["contents"]
    assert gaps[0].said == "The contents asked for are not shown here." and "op detail" in gaps[0].told
    whole = answers.reports(["tertete"], op="detail")
    _composed, gaps = answers.gaps(ask("contents"), {"kind": "existence", "result_refs": [whole.ref],
                                                  "row": {"position": 0}})
    assert gaps == []


def test_contents_of_a_group_is_its_members(answers):
    members = answers.result("custom_groups", {"rows": [{"item_id": "vm-1", "object_ref": None, "name": "db01",
                                                       "platform": "vmware", "kind": "vm"}]},
                           args={"op": "members", "group": "Prod DB"}, rows=1,
                           columns=[Column(key="name", label="Name", kind="text")])
    _composed, gaps = answers.gaps(ask("contents"), {"kind": "count", "result_refs": [members.ref]})
    assert gaps == []


@pytest.mark.parametrize("platform", ["vmware", "hyperv"])
def test_compare_needs_every_side_and_an_absence_is_no_side(answers, platform):
    first, second = answers.obj("app01", "vm-1", platform=platform), answers.obj("app02", "vm-2", platform=platform)
    cpu = answers.metric(platform)
    one = answers.value(first, cpu, 25.0)
    draft = {"kind": "value", "result_refs": [one.ref], "row": {"object_ref": first.ref}}
    _composed, gaps = answers.gaps(ask("compare", first.ref, second.ref), draft)
    assert forms(gaps) == ["compare"]
    assert gaps[0].said == "app02 has no value here, so the comparison is not complete."
    assert f"{second.ref} (app02)" in gaps[0].told
    other = answers.value(second, cpu, 40.0)
    _composed, gaps = answers.gaps(ask("compare", first.ref, second.ref), draft,
                                 {"kind": "value", "result_refs": [other.ref], "row": {"object_ref": second.ref}})
    assert gaps == []


def test_compare_without_refs_takes_the_objects_named_this_turn(answers):
    first, second = answers.obj("db01", "vm-1"), answers.obj("db02", "vm-2")
    one = answers.value(first, answers.metric(), 12.0)
    _composed, gaps = answers.gaps(ask("compare"), {"kind": "value", "result_refs": [one.ref],
                                                  "row": {"object_ref": first.ref}})
    # the side left out is said once, by the comparison: the named-object line would say the same
    assert forms(gaps) == ["compare"] and "db02" in gaps[0].said and second.ref in gaps[0].told


def test_yes_no_is_decided_by_a_narrowed_read_not_by_a_count_of_everything(answers):
    everything = answers.reports(["tertete", "weekly", "daily"])
    _composed, gaps = answers.gaps(ask("yes_no"), {"kind": "count", "result_refs": [everything.ref]})
    assert forms(gaps) == ["yes_no"]
    scheduled = answers.reports(["weekly"], schedule="weekly")
    _composed, gaps = answers.gaps(ask("yes_no"), {"kind": "count", "result_refs": [scheduled.ref]})
    assert gaps == []


def test_yes_no_is_decided_by_a_listing_of_the_scope_asked_about(answers):
    scoped = answers.result("list_objects", [{"item_id": "vm-1", "name": "app01", "platform": "hyperv", "kind": "vm"}],
                            args={"scope": {"platform": "hyperv", "kind": "vm"}}, rows=1,
                            subject=Subject(scope={"platform": "hyperv", "kind": "vm"}),
                            columns=[Column(key="name", label="Name", kind="text")])
    _composed, gaps = answers.gaps(ask("yes_no"), {"kind": "count", "result_refs": [scoped.ref]})
    assert gaps == []


def test_yes_no_puts_the_deciding_part_first(answers):
    app = answers.obj("app01", "vm-1")
    everything = answers.reports(["tertete", "weekly"])
    ok = answers.health(app, "ok")
    composed, gaps = answers.gaps(ask("yes_no", app.ref), {"kind": "count", "result_refs": [everything.ref]},
                                {"kind": "state", "result_refs": [ok.ref], "row": {"object_ref": app.ref}})
    assert gaps == [] and [part.claim["kind"] for part in composed.parts] == ["state", "count"]


def test_forecast_is_given_by_days_or_by_the_fill_now(answers):
    pool = answers.obj("array_total", "p-1", platform="3par", kind="pool")
    row = {"item_id": "p-1", "object_ref": pool.ref, "name": "array_total", "platform": "3par", "kind": "pool",
           "capacity": None, "days_to_90": None, "days_to_100": None, "days_reason": "analyzer_inactive",
           "has_forecast": False, "is_prediction": True, "horizon": None, "computed_at": None}
    empty = answers.result("capacity_forecast", {"rows": [row]}, subject=Subject(object_refs=[pool.ref]), rows=1)
    draft = {"kind": "forecast", "result_refs": [empty.ref], "row": {"object_ref": pool.ref}}
    _composed, gaps = answers.gaps(ask("forecast", pool.ref), draft)
    assert forms(gaps) == ["forecast"]
    assert gaps[0].said == "Neither a forecast nor the current fill of array_total was read."
    held = answers.result("capacity_forecast", {"rows": [{**row, "capacity": {"capacity_used": 83}}]},
                        subject=Subject(object_refs=[pool.ref]), rows=1)
    _composed, gaps = answers.gaps(ask("forecast", pool.ref), {**draft, "result_refs": [held.ref]})
    assert gaps == []


def test_course_is_a_chart_and_a_single_value_is_not(answers):
    app = answers.obj("app01", "vm-1")
    cpu = answers.metric()
    one = answers.value(app, cpu, 25.0)
    _composed, gaps = answers.gaps(ask("course", app.ref), {"kind": "value", "result_refs": [one.ref],
                                                          "row": {"object_ref": app.ref}})
    assert forms(gaps) == ["course"] and gaps[0].said == "No chart could be drawn for this."
    chart = answers.series(app, cpu)
    _composed, gaps = answers.gaps(ask("course", app.ref), {"kind": "value", "result_refs": [chart.ref],
                                                          "row": {"object_ref": app.ref}})
    assert gaps == []


def test_state_is_a_state_of_the_object_asked(answers):
    first, second = answers.obj("gw-1", "fgt-1", platform="fortigate", kind="device"), answers.obj("gw-2", "fgt-2")
    listed = answers.groups([("Prod", "vmware")])
    _composed, gaps = answers.gaps(ask("state", first.ref), {"kind": "count", "result_refs": [listed.ref]})
    assert "state" in forms(gaps) and any(gap.said == "The state of gw-1 was not read." for gap in gaps)
    one = answers.health(first, "error")
    other = answers.health(second, "ok")
    _composed, gaps = answers.gaps(ask("state", first.ref), {"kind": "state", "result_refs": [one.ref],
                                                           "row": {"object_ref": first.ref}},
                                 {"kind": "state", "result_refs": [other.ref], "row": {"object_ref": second.ref}})
    assert gaps == []


def test_priority_puts_the_worst_state_first(answers):
    good, bad, worse = (answers.obj("vm-a", "a"), answers.obj("vm-b", "b", platform="hyperv"),
                        answers.obj("vm-c", "c", platform="nutanix"))
    drafts = [{"kind": "state", "result_refs": [answers.health(obj, state).ref], "row": {"object_ref": obj.ref}}
              for obj, state in ((good, "ok"), (bad, "warning"), (worse, "error"))]
    composed, gaps = answers.gaps(ask("priority"), *drafts)
    assert gaps == []
    assert [part.claim["state"] for part in composed.parts] == ["error", "warning", "ok"]


def test_counterexample_a_priority_answered_by_a_value_alone_is_told_to_read_health(answers):
    # recheck 11 Oct: only a ranking the model drafted answers a priority it declared (F14); a value does not
    app = answers.obj("app01", "vm-1")
    one = answers.value(app, answers.metric(), 25.0)
    _composed, gaps = answers.gaps(ask("priority"), {"kind": "value", "result_refs": [one.ref],
                                                     "row": {"object_ref": app.ref}})
    assert forms(gaps) == ["priority"] and "read health and alerts_active" in gaps[0].told


def test_a_priority_answered_by_the_card_of_a_top_one_read_is_covered(answers):
    # "Which server is the busiest by CPU?" drafted as the card of a top-one read: that ranking's first, no round
    from pyxbotagent.compose.asked import gap_badges
    from pyxbotagent.core.refs import Column

    app = answers.obj("srv-1", "item-1")
    one = answers.value(app, answers.metric(), 97.0)
    data = answers.store.read_result_data(answers.ctx, one.ref)
    one.recipe.args["ordering"] = {"by": "value", "direction": "desc", "limit": 1}
    one.columns = [Column(key="name", label="Object", kind="text"),
                   Column(key="value", label="CPU", kind="number", unit="%")]
    answers.store.put_result(answers.ctx, one, data)
    _composed, gaps = answers.gaps([{"form": "priority", "about": [], "quantity": "CPU", "evidence": "metric"}],
                                   {"kind": "value", "result_refs": [one.ref], "row": {"object_ref": app.ref}})
    assert gaps == [] and not gap_badges(gaps)


def test_counterexample_a_top_one_card_of_a_read_ranked_by_its_change_is_still_nudged(answers):
    # review 11 Oct: the card shows the value, the read ranked the change: not the ranking's first by what it shows
    from pyxbotagent.compose import coverage_gaps
    from pyxbotagent.core.refs import Column

    app = answers.obj("srv-1", "item-1")
    one = answers.value(app, answers.metric(), 97.0)
    data = answers.store.read_result_data(answers.ctx, one.ref)
    one.recipe.args["ordering"] = {"by": "change", "direction": "desc", "limit": 1}
    one.columns = [Column(key="name", label="Object", kind="text"),
                   Column(key="value", label="CPU", kind="number", unit="%")]
    answers.store.put_result(answers.ctx, one, data)
    composed, _gaps = answers.gaps([{"form": "priority", "about": [], "quantity": "CPU", "evidence": "metric"}],
                                   {"kind": "value", "result_refs": [one.ref], "row": {"object_ref": app.ref}})
    env = answers.env([{"form": "priority", "about": [], "quantity": "CPU", "evidence": "metric"}])
    assert forms(coverage_gaps(composed, env)) == ["priority"]


def test_counterexample_a_top_one_card_naming_another_measure_than_its_read_is_still_nudged(answers):
    from pyxbotagent.core.refs import Column

    app = answers.obj("srv-1", "item-1")
    one = answers.value(app, answers.metric(), 97.0)
    data = answers.store.read_result_data(answers.ctx, one.ref)
    one.recipe.args["ordering"] = {"by": "value", "direction": "desc", "limit": 1}
    one.columns = [Column(key="name", label="Object", kind="text"),
                   Column(key="value", label="CPU", kind="number", unit="%")]
    answers.store.put_result(answers.ctx, one, data)
    other = answers.metric("hyperv")
    composed, _gaps = answers.gaps([{"form": "priority", "about": [], "quantity": "CPU", "evidence": "metric"}],
                                   {"kind": "value", "result_refs": [one.ref], "row": {"object_ref": app.ref}})
    from pyxbotagent.compose import coverage_gaps
    env = answers.env([{"form": "priority", "about": [], "quantity": "CPU", "evidence": "metric"}])
    assert coverage_gaps(composed, env) == []  # the same card over its own measure is covered
    composed.parts[0].claim["measure_ref"] = other.ref
    assert forms(coverage_gaps(composed, env)) == ["priority"]


def test_a_part_that_says_why_it_cannot_be_read_covers_the_ask(answers, clock):
    from pyxbotagent.compose import SeenRefusal

    app = answers.obj("app01", "vm-1")
    env = answers.env(ask("course", app.ref))
    env.refusals = [SeenRefusal.of("read_series", "unsupported", "No series is kept for this measure.",
                                   refs=[app.ref])]
    composed = compose_answer([{"kind": "unavailable", "result_refs": [], "unavailable_reason": "unsupported",
                                "subject": {"object_refs": [app.ref]}}], env)
    assert coverage_gaps(composed, env) == []


def test_counterexample_an_answer_that_asks_back_has_no_gap(answers):
    first, second = answers.obj("db01", "vm-1"), answers.obj("db01", "vm-2", platform="hyperv")
    _composed, gaps = answers.gaps(ask("compare", first.ref, second.ref), {
        "kind": "question", "result_refs": [], "question": {
            "text": "", "options": [{"object_ref": first.ref}, {"object_ref": second.ref}], "why": "ambiguous_object",
            "allow_free_text": True}})
    assert gaps == []


def test_what_the_model_states_is_kept_to_the_closed_list():
    assert asked_of([{"form": "compare", "about": ["o_1", "cpu", "s_2", 3]}, {"form": "diagnose", "about": []},
                     "yes_no"]) == [{"form": "compare", "about": ["o_1", "s_2"]}]
    assert asked_of(None) == [] and asked_of("which") == []


def test_a_ref_the_turn_does_not_hold_is_dropped_from_the_ask(answers):
    app = answers.obj("app01", "vm-1")
    assert asked_of([{"form": "state", "about": [app.ref, "o_99", "s_42"]}], answers.env()) == \
        [{"form": "state", "about": [app.ref]}]
    ok = answers.health(app, "ok")
    state = {"kind": "state", "result_refs": [ok.ref], "row": {"object_ref": app.ref}}
    _composed, gaps = answers.gaps(ask("state", "o_99"), state)
    assert gaps == []


def test_a_gap_about_no_held_object_never_says_it(answers):
    listed = answers.groups([("Prod", "vmware")])
    _composed, gaps = answers.gaps(ask("state", "o_99"), {"kind": "count", "result_refs": [listed.ref]})
    assert [gap.said for gap in gaps] == ["The state asked for was not read."]
    assert "o_99" not in gaps[0].told


# ----------------------------------------------------------------------------- classes and platforms named

def _word(platform: str, label: str):
    from pyxbotagent.compose import ScopeWord
    return ScopeWord(word=label.lower(), as_="platform", label=label, class_=None, platforms=(platform,))


@pytest.mark.parametrize(("platform", "label"), [("vmware", "VMware"), ("hyperv", "Hyper-V")])
def test_a_platform_named_that_no_row_is_for_is_a_gap(answers, platform, label):
    listed = answers.groups([("CG_Cloud", "aws"), ("CG1", "nutanix"), ("CG_LAN", None)])
    _composed, gaps = answers.gaps(None, {"kind": "count", "result_refs": [listed.ref]}, named=[_word(platform, label)])
    assert forms(gaps) == ["scope"] and gaps[0].said == f"None of what is shown here is for {label}."
    ours = answers.groups([("CG_Cloud", "aws"), ("Ours", platform)])
    _composed, gaps = answers.gaps(None, {"kind": "count", "result_refs": [ours.ref]}, named=[_word(platform, label)])
    assert gaps == []


def test_a_filter_by_the_platform_named_covers_it_even_when_nothing_passed(answers):
    narrowed = answers.result("custom_groups", {"rows": []}, args={"op": "list", "platform": "vmware"},
                            empty=EmptyMeaning(statement="No custom group visible to you is for VMware.",
                                               does_not_mean=["no custom groups exist"]),
                            narrowed=Narrowed(by="platform is VMware", asked=3, outside=3),
                            summary={"filters_applied": [{"axis": None, "key": "platform", "op": "eq",
                                                          "value": "vmware", "unit": None, "source": "user"}]},
                            columns=[Column(key="name", label="Name", kind="text")])
    composed, gaps = answers.gaps(None, {"kind": "none_passed", "result_refs": [narrowed.ref]},
                                named=[_word("vmware", "VMware")])
    assert composed.parts[0].claim["kind"] == "none_passed" and gaps == []


def _storage():
    from pyxbotagent.compose import ScopeWord
    return ScopeWord(word="storage", as_="class", label="Storage", class_="storage", platforms=("3par",))


def _parents_of(answers, vm: ObjectRef) -> tuple[Result, list[ObjectRef]]:
    stores = [answers.obj(name, f"ds-{name}", kind="datastore", how="relation_of") for name in ("ds01", "ds02")]
    rows = [{"item_id": one.item_id, "object_ref": one.ref, "name": one.name, "platform": "vmware",
             "class": "virtualization", "kind": "datastore"} for one in stores]
    result = answers.result("relations", {"rows": rows}, shape="relations", rows=2,
                            args={"object_ref": vm.ref, "direction": "parents"},
                            subject=Subject(object_refs=[vm.ref]),
                            columns=[Column(key="name", label="Name", kind="text")])
    return result, stores


@pytest.mark.parametrize("kind", ["relation", "count"])
def test_a_class_word_beside_a_named_object_is_not_checked_on_its_relations(answers, kind):
    vm = answers.obj("vm01", "vm-1")
    parents, stores = _parents_of(answers, vm)
    drafts = ([{"kind": "relation", "subject": {"object_refs": [vm.ref]}, "result_refs": [parents.ref],
                "relation": "parent", "row": {"object_ref": one.ref}} for one in stores] if kind == "relation"
              else [{"kind": "count", "result_refs": [parents.ref]}])
    composed, gaps = answers.gaps(None, *drafts, named=[_storage()])
    assert all(part.claim["verification"]["passed"] for part in composed.parts)
    assert gaps == []


def test_counterexample_the_same_rows_listed_for_no_named_object_are_checked(answers):
    listed = answers.result("list_objects", [{"item_id": "ds-1", "name": "ds01", "platform": "vmware",
                                              "class": "virtualization", "kind": "datastore"}],
                            args={"scope": {"platform": "vmware", "kind": "datastore"}}, rows=1,
                            subject=Subject(scope={"platform": "vmware", "kind": "datastore"}),
                            columns=[Column(key="name", label="Name", kind="text")])
    _composed, gaps = answers.gaps(None, {"kind": "count", "result_refs": [listed.ref]}, named=[_storage()])
    assert forms(gaps) == ["scope"] and gaps[0].said == "None of what is shown here is for Storage."


def test_counterexample_a_platform_word_beside_one_named_object_is_not_checked(answers):
    app = answers.obj("app01", "vm-1", platform="hyperv")
    one = answers.value(app, answers.metric("hyperv"), 25.0)
    _composed, gaps = answers.gaps(None, {"kind": "value", "result_refs": [one.ref], "row": {"object_ref": app.ref}},
                                 named=[_word("vmware", "VMware")])
    assert gaps == []


def test_two_tables_over_two_reads_are_both_kept_even_when_their_words_are_the_same(answers):
    first = answers.groups([("A", "vmware"), ("B", "vmware")])
    second = answers.groups([("A", "vmware"), ("B", "vmware")])
    composed, _gaps = answers.gaps(None, {"kind": "count", "result_refs": [first.ref]},
                                 {"kind": "count", "result_refs": [second.ref]})
    assert [part.claim["source"]["result_refs"] for part in composed.parts] == [[first.ref], [second.ref]]
    assert composed.parts[0].claim["text"] == composed.parts[1].claim["text"]


# ----------------------------------------------------------------------------- the round that puts it right

def compose(*drafts: dict[str, Any], asked: list[dict[str, Any]] | None = None):
    args: dict[str, Any] = {"claims": list(drafts)}
    if asked is not None:
        args["asked"] = asked
    return tool_calls(("compose_answer", args))


def value_draft(obj: str, result: str) -> dict[str, Any]:
    return {"kind": "value", "result_refs": [result], "row": {"object_ref": obj}}


def read(obj: str, measure: str):
    return tool_calls(("read_metrics", {"subject": {"object_ref": obj}, "measure_ref": measure, "period": TODAY}))


def told_at(model, call: int) -> dict[str, Any]:
    return json.loads(model.requests[call - 1]["messages"][-1]["content"])


def test_a_comparison_missing_a_side_is_sent_back_once_and_the_fuller_answer_is_kept(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    asked = [{"form": "compare", "about": ["o_1", "o_2"]}]
    message, model = turn("Compare the CPU of app01 and app02 today", [
        tool_calls(("search_objects", {"query": "app01"})),
        tool_calls(("search_objects", {"query": "app02"})),
        read("o_1", measure),
        compose(value_draft("o_1", "r_1"), asked=asked),
        read("o_2", measure),
        compose(value_draft("o_1", "r_1"), value_draft("o_2", "r_2"), asked=asked),
    ])
    told = told_at(model, 5)["error"]
    assert told["message"].startswith(COVER_MESSAGE) and "o_2 (app02)" in told["message"]
    assert [claim["subject"]["object_refs"] for claim in message["claims"]] == [["o_1"], ["o_2"]]
    assert any(step["summary"].startswith("answer check: 1 part(s)") for step in message["trace"])
    assert not any(badge["kind"] == "partial" for block in message["blocks"] for badge in block["badges"])


def test_drafts_sent_again_that_give_no_more_leave_the_first_answer_with_the_gap_said_plainly(turn, store, ctx,
                                                                                               kit):
    measure = kit.seed_cpu(store, ctx)
    asked = [{"form": "course", "about": ["o_1"]}]
    message, model = turn("How did the CPU of app02 go today?", [
        tool_calls(("search_objects", {"query": "app02"})),
        read("o_1", measure),
        compose(value_draft("o_1", "r_1"), asked=asked),
        compose(value_draft("o_1", "r_1"), asked=asked),
    ])
    assert len(model.requests) == 4
    assert any("give no more of the question; the first answer stands" in step["summary"]
               for step in message["trace"])
    badges = message["blocks"][0]["badges"]
    assert {"kind": "partial", "text": "No chart could be drawn for this."} in badges


def test_a_chart_read_in_the_second_round_answers_the_course(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    asked = [{"form": "course", "about": ["o_1"]}]
    message, _model = turn("How did the CPU of app01 go today?", [
        tool_calls(("search_objects", {"query": "app01"})),
        read("o_1", measure),
        compose(value_draft("o_1", "r_1"), asked=asked),
        tool_calls(("read_series", {"subject": {"object_ref": "o_1"}, "measure_ref": measure, "period": TODAY})),
        compose(value_draft("o_1", "r_2"), asked=asked),
    ])
    assert [block["type"] for block in message["blocks"]][-1] == "timeseries"
    assert not any(badge["kind"] == "partial" for block in message["blocks"] for badge in block["badges"])


def test_counterexample_an_answer_that_gives_the_ask_costs_no_second_round(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    message, model = turn("What is the CPU of app01 today?", [
        tool_calls(("search_objects", {"query": "app01"})),
        read("o_1", measure),
        compose(value_draft("o_1", "r_1"), asked=[{"form": "other", "about": ["o_1"]}]),
    ])
    assert len(model.requests) == 3
    assert not any(step["summary"].startswith("answer check") for step in message["trace"])


def test_repair_cannot_drop_the_original_course_requirement(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    message, model = turn("How did the CPU of app01 go today?", [
        tool_calls(("search_objects", {"query": "app01"})),
        read("o_1", measure),
        compose(value_draft("o_1", "r_1"), asked=ask("course", "o_1")),
        compose(value_draft("o_1", "r_1"), asked=ask("other", "o_1")),
    ])
    assert len(model.requests) == 4
    assert {"kind": "partial", "text": "No chart could be drawn for this."} in message["blocks"][0]["badges"]


def test_repair_cannot_erase_a_missing_side_of_the_comparison(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    message, _model = turn("Compare the CPU of app01 and app02 today", [
        tool_calls(("search_objects", {"query": "app01"})),
        tool_calls(("search_objects", {"query": "app02"})),
        read("o_1", measure),
        compose(value_draft("o_1", "r_1"), asked=ask("compare", "o_1", "o_2")),
        compose(value_draft("o_1", "r_1"), asked=ask("other", "o_1")),
    ])
    assert any("comparison is not complete" in badge["text"]
               for block in message["blocks"] for badge in block["badges"])


def test_a_repair_with_more_failed_drafts_does_not_replace_the_first_answer(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    message, _model = turn("What is the CPU of app01 today?", [
        tool_calls(("search_objects", {"query": "app01"})),
        read("o_1", measure),
        compose(value_draft("o_1", "r_1"), value_draft("o_1", "r_90")),
        compose(value_draft("o_1", "r_91"), value_draft("o_1", "r_92")),
    ])
    assert any(claim["kind"] == "value" and claim["verification"]["passed"] for claim in message["claims"])
    assert not any(ref in {"r_91", "r_92"} for claim in message["claims"]
                   for ref in claim["source"]["result_refs"])


def test_failed_draft_and_missing_coverage_do_not_send_two_repair_routes(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    message, model = turn("How did the CPU of app01 go today?", [
        tool_calls(("search_objects", {"query": "app01"})),
        read("o_1", measure),
        compose(value_draft("o_1", "r_90"), asked=ask("course", "o_1")),
        compose(value_draft("o_1", "r_1"), asked=ask("course", "o_1")),
    ])
    feedback = told_at(model, 4)["error"]["message"]
    assert "draft failed" in feedback
    assert "no chart is drawn" not in feedback
    assert any(claim["kind"] == "value" and claim["verification"]["passed"] for claim in message["claims"])
    assert any(badge["text"] == "No chart could be drawn for this."
               for block in message["blocks"] for badge in block["badges"])


GROUP_ROWS = [
    {"custom_group_id": "g-1", "label": "CG_Cloud", "class": "cloud", "hw_type": "aws", "subsystem": "api"},
    {"custom_group_id": "g-2", "label": "CG1", "class": "virtualization", "hw_type": "hyperv", "subsystem": "vm"},
    {"custom_group_id": "g-3", "label": "CG_LAN", "class": "lan", "hw_type": None, "subsystem": "device"},
]


@pytest.fixture
def groups_tool(world, fake_ng):
    from pyxbotagent.tools import relations

    world.registry.tool("custom_groups")(relations.custom_groups)
    fake_ng.add("GET", "custom_groups", response=GROUP_ROWS)
    return fake_ng


def test_a_listing_that_drops_the_platform_the_person_named_is_sent_back_and_answered_for_it(turn, groups_tool):
    message, model = turn("List custom groups for VMware.", [
        tool_calls(("custom_groups", {"op": "list"})),
        compose({"kind": "count", "result_refs": ["r_1"]}),
        tool_calls(("custom_groups", {"op": "list", "platform": "vmware"})),
        compose({"kind": "none_passed", "result_refs": ["r_2"]}),
    ])
    told = told_at(model, 3)["error"]
    assert told["message"].startswith(COVER_MESSAGE) and "VMware" in told["message"]
    [claim] = message["claims"]
    assert claim["kind"] == "none_passed" and claim["verification"]["passed"]
    assert "None of the 3 custom groups matched" in claim["text"]
    assert "The 3 custom groups visible to you are for " in json.dumps(message["blocks"])


def test_counterexample_a_listing_that_holds_the_platform_named_is_not_sent_back(turn, groups_tool):
    message, model = turn("List custom groups for Hyper-V.", [
        tool_calls(("custom_groups", {"op": "list"})),
        compose({"kind": "count", "result_refs": ["r_1"]}),
    ])
    assert len(model.requests) == 2 and message["claims"][0]["kind"] == "count"


def test_words_the_cache_cannot_read_now_never_stop_the_answer(turn, groups_tool):
    message, _model = turn("List custom groups for VMware VMs and Nutanix hosts.", [
        tool_calls(("custom_groups", {"op": "list"})),
        compose({"kind": "count", "result_refs": ["r_1"]}),
        compose({"kind": "count", "result_refs": ["r_1"]}),
    ])
    assert message["state"] == "ready" and message["claims"][0]["kind"] == "count"


def test_review_compact_repair(answers):
    from copy import deepcopy

    from pyxbotagent.agent.runner import better

    app1, app2 = answers.obj("app01", "vm-1"), answers.obj("app02", "vm-2")
    cpu = answers.metric()
    one = answers.value(app1, cpu, 25.0)
    two = answers.value(app2, cpu, 40.5)
    data = deepcopy(answers.store.read_result_data(answers.ctx, one.ref))
    data["rows"] += deepcopy(answers.store.read_result_data(answers.ctx, two.ref)["rows"])
    # A comparison with row_b reads both objects from one result.
    joint = answers.result("read_metrics", data, args=one.recipe.args, window=one.window,
                           subject=Subject(object_refs=[app1.ref, app2.ref], measure_refs=[cpu.ref]), rows=2)
    requested = ask("compare", app1.ref, app2.ref)
    first, gaps = answers.gaps(
        requested, value_draft(app1.ref, joint.ref), value_draft(app2.ref, joint.ref),
        {"kind": "comparison", "result_refs": ["r_90"],
         "row": {"object_ref": app1.ref}, "row_b": {"object_ref": app2.ref}})
    second, left = answers.gaps(
        requested, {"kind": "comparison", "result_refs": [joint.ref],
                    "row": {"object_ref": app1.ref}, "row_b": {"object_ref": app2.ref}})
    assert first.verified == 2 and first.failed == 1 and not gaps
    assert second.verified == 1 and second.failed == 0 and not left
    assert second.parts[0].claim["kind"] == "comparison"
    assert better(second, left, first, gaps), \
        "A valid complete comparison must replace the failed draft and its two separate values."


def test_review_repair_swaps_subject(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    requested = ask("compare", "o_1", "o_2")
    message, _ = turn("Compare the CPU of app01 and app02 today", [
        tool_calls(("search_objects", {"query": "app01"})),
        tool_calls(("search_objects", {"query": "app02"})),
        read("o_1", measure), read("o_2", measure),
        compose(value_draft("o_1", "r_1"), value_draft("o_2", "r_90"), asked=requested),
        compose(value_draft("o_2", "r_2"), asked=requested),
    ])
    assert any(claim["kind"] == "value" and claim["verification"]["passed"]
               and "o_1" in claim["subject"]["object_refs"] for claim in message["claims"]), \
        "The repair must not discard app01's already verified CPU value."


@pytest.mark.parametrize("keep_both_periods", [False, True], ids=["drops-yesterday", "complete-comparison"])
def test_review_second_pass_repair_keeps_each_verified_period(answers, keep_both_periods):
    from copy import deepcopy

    from pyxbotagent.agent.runner import better

    app = answers.obj("app01", "vm-1")
    cpu = answers.metric()
    today = answers.value(app, cpu, 25.0)
    period = {"kind": "calendar", "calendar": "yesterday"}
    window = window_of(period, timezone=answers.ctx.timezone, now_ms=answers.clock())
    data = deepcopy(answers.store.read_result_data(answers.ctx, today.ref))
    data["windows"] = [window.to_json()]
    data["rows"][0].update(value=10.0, text="10 %")
    yesterday = answers.result(
        "read_metrics", data, args={"measure_ref": cpu.ref, "period": period}, window=window,
        subject=Subject(object_refs=[app.ref], measure_refs=[cpu.ref]), rows=1)
    requested = ask("other", app.ref)
    first, gaps = answers.gaps(requested, value_draft(app.ref, today.ref),
                               value_draft(app.ref, yesterday.ref), value_draft(app.ref, "r_90"))
    repair = ({"kind": "comparison", "result_refs": [today.ref, yesterday.ref], "row": {"object_ref": app.ref}}
              if keep_both_periods else value_draft(app.ref, today.ref))
    second, left = answers.gaps(requested, repair)
    assert first.verified == 2 and first.failed == 1 and not gaps
    assert second.verified == 1 and second.failed == 0 and not left
    assert {part.claim["value"]["number"] for part in first.parts
            if part.claim["verification"]["passed"]} == {10.0, 25.0}
    assert better(second, left, first, gaps, env=answers.env(requested)) is keep_both_periods, \
        "A repair must retain both periods; one verified comparison can contain both values."


def test_review_second_pass_same_scope_does_not_mean_same_filtered_set(answers):
    from pyxbotagent.agent.runner import better

    scope = {"platform": "vmware", "kind": "vm"}
    results = []
    for state, count in (("running", 3), ("powered off", 7)):
        results.append(answers.result(
            "list_objects", {"count": count, "count_only": True}, shape="value",
            args={"scope": scope, "count_only": True,
                  "conditions": [{"key": "power_state", "op": "eq", "value": state}]},
            subject=Subject(scope=scope), summary={"count": count, "count_only": True, "entity_kind": "object"}))
    requested = ask("other")
    first, gaps = answers.gaps(requested, {"kind": "count", "result_refs": [results[0].ref]},
                               {"kind": "count", "result_refs": ["r_90"]})
    second, left = answers.gaps(requested, {"kind": "count", "result_refs": [results[1].ref]})
    assert first.verified == second.verified == 1 and first.failed == 1 and second.failed == 0
    assert not gaps and not left
    assert first.parts[0].claim["count"] == 3 and second.parts[0].claim["count"] == 7
    assert not better(second, left, first, gaps, env=answers.env(requested)), \
        "Matching platform/kind cannot replace a verified count of a differently filtered set."


# Subject words must be resolved from the evidence this answer actually uses.
def _scope_word(word, kind=None, *, platform="aws", label=None):
    from pyxbotagent.core.scope_ask import ScopeWord
    return ScopeWord(word=word, as_="kind" if kind else "platform", label=label or word,
                     class_=None, platforms=(platform,), kind=kind)


def _subject_message(answers, sentence, named, *drafts):
    env = answers.env(named=named)
    env.sentence = sentence
    composed = compose_answer(list(drafts), env)
    message = build_message(composed, thread_id=answers.ctx.thread_id, turn_seq=1, created_at=answers.clock(),
                            trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message")
    return message


def _ranked_metric(answers, *, key="FreeableMemory", label="Free", kind="rds"):
    obj = answers.obj("sample-db", "read-object", platform="aws", kind=kind, how="relation_of")
    metric = answers.metric("aws", kind).model_copy(update={"key": key, "label": label})
    answers.store.put_measure_ref(answers.ctx, metric)
    result = answers.value(obj, metric, 25.0)
    data = answers.store.read_result_data(answers.ctx, result.ref)
    result.recipe.args["ordering"] = {"direction": "asc", "limit": 1}
    result.columns = [Column(key="name", label="Object", kind="text"),
                      Column(key="value", label=label, kind="number", unit="%")]
    answers.store.put_result(answers.ctx, result, data)
    return result, metric


@pytest.mark.parametrize("key,label,phrase", [("FreeableMemory", "Free", "freeable memory"),
    ("buffer_free", "Available buffer", "available buffer"),
    ("queue_wait", "Pending queue", "pending queue")])
def test_a_read_measure_phrase_does_not_turn_its_last_word_into_an_object_kind(answers, key, label, phrase):
    result, metric = _ranked_metric(answers, key=key, label=label)
    word = phrase.split()[-1]
    message = _subject_message(answers, f"Which rds has the least {phrase}?", [_scope_word(word, word)],
                               {"kind": "ranking", "result_refs": [result.ref], "top_n": 1})
    [claim] = message["claims"]
    assert claim["kind"] == "ranking" and claim["verification"]["passed"], claim
    assert claim["source"]["result_refs"] == [result.ref] and claim["measure_ref"] == metric.ref


@pytest.mark.parametrize("sentence,words", [
    ("List memory; which rds has the least freeable memory?", ("memory",)),
    ("Which rds has the least freeable memory, and list memory?", ("memory",)),
    ("List datastores by freeable memory.", ("datastore", "memory")),
    ("Which memory is available?", ("memory",)),
])
def test_measure_metadata_cannot_erase_a_separately_requested_kind(answers, sentence, words):
    result, _metric = _ranked_metric(answers)
    message = _subject_message(answers, sentence, [_scope_word(word, word) for word in words],
                               {"kind": "ranking", "result_refs": [result.ref], "top_n": 1})
    [claim] = message["claims"]
    assert claim["kind"] == "unavailable" and claim["verification"]["rule"] == "R-SUBJECT", claim


def test_an_offered_but_unread_measure_cannot_explain_the_requested_kind(answers):
    result, _metric = _ranked_metric(answers, key="cpu_usage", label="CPU usage")
    offered = answers.metric("aws", "rds").model_copy(update={"key": "FreeableMemory", "label": "Free"})
    answers.store.put_measure_ref(answers.ctx, offered)
    message = _subject_message(answers, "Which rds has the least freeable memory?", [_scope_word("memory", "memory")],
                               {"kind": "ranking", "result_refs": [result.ref], "top_n": 1})
    assert message["claims"][0]["verification"]["rule"] == "R-SUBJECT"


def _platform_after_missing_lookup(answers, query, *, explicit=False, platform="morpheus", label="HPE Morpheus VME"):
    missing = answers.result("search_objects", {"rows": []}, args={"query": query, "name_op": "eq"},
                             empty=EmptyMeaning(statement="No object with this name was found in this installation.",
                                                does_not_mean=["the object does not exist"]),
                             summary={"name_is_object": True} if explicit else {})
    obj = answers.obj("actual-appliance", "appliance-1", platform=platform, kind="device", how="relation_of")
    state = answers.health(obj, "warning")
    scope = {"platform": platform, "kind": "device"}
    inventory = answers.result("list_objects", {"rows": [{"item_id": obj.item_id, "object_ref": obj.ref,
                                "name": obj.name, "platform": platform, "kind": "device"}]},
                               args={"scope": scope}, subject=Subject(scope=scope), rows=1)
    word = _scope_word(platform, platform=platform, label=label)
    drafts = ({"kind": "state", "result_refs": [state.ref], "row": {"object_ref": obj.ref}},
              {"kind": "count", "result_refs": [inventory.ref]})
    return missing, state, inventory, word, drafts


@pytest.mark.parametrize("platform,label,query", [("morpheus", "HPE Morpheus VME", "Morpheus VME"),
    ("nebula", "Acme Nebula Grid", "Nebula Grid")])
def test_a_platform_label_lookup_miss_does_not_replace_verified_inventory_or_health(answers, platform, label, query):
    missing, state, inventory, word, drafts = _platform_after_missing_lookup(
        answers, query, platform=platform, label=label)
    message = _subject_message(answers, f"Is the {query} estate healthy?", [word], *drafts)
    assert {claim["kind"] for claim in message["claims"]} == {"state", "count"}, message["claims"]
    assert all(claim["verification"]["passed"] for claim in message["claims"])
    assert {ref for claim in message["claims"] for ref in claim["source"]["result_refs"]} == {
        state.ref, inventory.ref}


@pytest.mark.parametrize("query,sentence,explicit", [
    ("Morpheus VME", "Is appliance Morpheus VME healthy?", True),
    ("Morpheus", "Is appliance Morpheus healthy?", True),
    ("Morpheus", "Is the object named Morpheus healthy?", False),
    ("Morpheus VME", "Is the object named Morpheus VME healthy?", False),
    ("Morpheus VME", "Is the device called Morpheus VME healthy?", False),
    ("Morpheus VME", 'Is "Morpheus VME" healthy?', False),
    ("Morpheus VME", 'Is “Morpheus    VME” healthy?', False),
    ("Morpheus VME-old", "Is Morpheus VME-old healthy?", False),
    ("Morpheus VME2", "Is Morpheus VME2 healthy?", False),
])
def test_a_platform_word_inside_an_explicit_or_similar_missing_name_is_not_a_substitute(answers, query, sentence,
                                                                                       explicit):
    missing, _state, _inventory, word, drafts = _platform_after_missing_lookup(answers, query, explicit=explicit)
    message = _subject_message(answers, sentence, [word], *drafts)
    assert not any(claim["kind"] in {"state", "count"} for claim in message["claims"])
    assert any(claim["kind"] == "absence" and missing.ref in claim["source"]["result_refs"]
               for claim in message["claims"])


def test_a_platform_mention_does_not_erase_a_separate_missing_object(answers):
    _missing, _state, _inventory, word, drafts = _platform_after_missing_lookup(answers, "Morpheus VME")
    missing = answers.result("search_objects", {"rows": []}, args={"query": "missing01", "name_op": "eq"},
                             empty=EmptyMeaning(statement="No object with this name was found in this installation.",
                                                does_not_mean=["the object does not exist"]))
    sentence = "Is Morpheus VME healthy, and does missing01 exist?"
    message = _subject_message(answers, sentence, [word], *drafts)
    assert any(claim["kind"] == "absence" and missing.ref in claim["source"]["result_refs"]
               for claim in message["claims"])



def test_a_platform_label_requires_a_verified_read_of_that_platform(answers):
    missing, _state, _inventory, _word, drafts = _platform_after_missing_lookup(
        answers, "Morpheus VME", platform="vmware")
    word = _scope_word("morpheus", platform="morpheus", label="HPE Morpheus VME")
    message = _subject_message(answers, "Is Morpheus VME healthy?", [word], *drafts)
    assert not any(claim["kind"] in {"state", "count"} for claim in message["claims"])
    assert any(claim["kind"] == "absence" and missing.ref in claim["source"]["result_refs"]
               for claim in message["claims"])


def test_a_failed_draft_is_not_evidence_that_resolves_a_platform_label(answers):
    missing, state, _inventory, word, _drafts = _platform_after_missing_lookup(answers, "Morpheus VME")
    message = _subject_message(answers, "Is Morpheus VME healthy?", [word],
                               {"kind": "state", "result_refs": [state.ref], "row": {"object_ref": "o_999"}})
    assert not any(claim["kind"] == "state" for claim in message["claims"])
    assert any(claim["kind"] == "absence" and missing.ref in claim["source"]["result_refs"]
               for claim in message["claims"])


# Empty metadata is not a read of the stored property values.
def _empty_property_metadata(answers, obj, **summary):
    return answers.result("capabilities", {"rows": []},
        args={"object_ref": obj.ref, "kind_of": "properties", "query": "firmware"},
        subject=Subject(object_refs=[obj.ref]),
        summary={"offered": 0, "stored_properties_unchecked": True, **summary},
        empty=EmptyMeaning(statement="Metadata offers no properties; stored values were not read.",
                           does_not_mean=["no stored values"]))


def test_metadata_absence_does_not_answer_a_stored_property_value(answers):
    obj = answers.obj("box-green", "box-green")
    offer = _empty_property_metadata(answers, obj)
    _composed, gaps = answers.gaps([{"form": "value", "about": [obj.ref], "quantity": "firmware"}],
                                  {"kind": "absence", "result_refs": [offer.ref]})
    assert len(gaps) == 1
    assert "read_properties" in gaps[0].told and "omitting" in gaps[0].told
    assert "stored" in gaps[0].said.lower()


def test_health_cannot_cover_the_unread_property_beside_metadata_absence(answers):
    obj = answers.obj("box-green", "box-green")
    offer = _empty_property_metadata(answers, obj)
    health = answers.health(obj, "ok")
    _composed, gaps = answers.gaps([{"form": "value", "about": [obj.ref], "quantity": "firmware"}],
                                  {"kind": "absence", "result_refs": [offer.ref]},
                                  {"kind": "state", "result_refs": [health.ref]})
    assert len(gaps) == 1 and "read_properties" in gaps[0].told


@pytest.mark.parametrize("different_object,filtered", [(False, False), (True, False), (False, True)])
def test_only_a_matching_property_read_resolves_the_metadata_gap(answers, different_object, filtered):
    obj = answers.obj("box-green", "box-green")
    read_obj = answers.obj("box-blue", "box-blue") if different_object else obj
    offer = _empty_property_metadata(answers, obj)
    read = answers.result("read_properties", {"rows": []},
        args={"object_refs": [read_obj.ref], **({"properties": ["serial"]} if filtered else {})},
        subject=Subject(object_refs=[read_obj.ref]),
        empty=EmptyMeaning(statement="No stored properties returned.", does_not_mean=["no object"]))
    _composed, gaps = answers.gaps([{"form": "value", "about": [obj.ref], "quantity": "firmware"}],
                                  {"kind": "absence", "result_refs": [offer.ref]},
                                  {"kind": "absence", "result_refs": [read.ref]})
    assert bool(gaps) is (different_object or filtered)


@pytest.mark.parametrize("summary", [{"stored_properties_unchecked": False},
                                     {"candidate_of": {"name": "box", "candidates": []}},
                                     {"withheld": [{"metric": "firmware", "reason": "unsupported"}]}])
def test_metadata_property_repair_is_not_for_candidates_or_withheld_metrics(answers, summary):
    obj = answers.obj("box-green", "box-green")
    offer = _empty_property_metadata(answers, obj, **summary)
    _composed, gaps = answers.gaps([{"form": "value", "about": [obj.ref], "quantity": "firmware"}],
                                  {"kind": "absence", "result_refs": [offer.ref]})
    assert gaps == []


def test_metadata_offer_for_another_quantity_does_not_request_unrelated_property_reads(answers):
    obj = answers.obj("box-green", "box-green")
    offer = _empty_property_metadata(answers, obj)
    _composed, gaps = answers.gaps([{"form": "value", "about": [obj.ref], "quantity": "serial"}],
                                  {"kind": "absence", "result_refs": [offer.ref]})
    assert gaps == []



def test_metadata_of_a_sibling_object_does_not_request_reading_it_for_the_named_object(answers):
    wanted = answers.obj("box-green", "box-green")
    sibling = answers.obj("box-blue", "box-blue")
    offer = _empty_property_metadata(answers, sibling)
    read = answers.result("read_properties", {"rows": []}, args={"object_refs": [wanted.ref]},
        subject=Subject(object_refs=[wanted.ref]),
        empty=EmptyMeaning(statement="No stored properties returned.", does_not_mean=["no object"]))
    _composed, gaps = answers.gaps([{"form": "value", "about": [wanted.ref], "quantity": "firmware"}],
                                  {"kind": "absence", "result_refs": [offer.ref]},
                                  {"kind": "absence", "result_refs": [read.ref]})
    assert gaps == []



def test_omitting_the_metadata_absence_does_not_hide_the_unread_value(answers):
    obj = answers.obj("box-green", "box-green")
    _empty_property_metadata(answers, obj)
    health = answers.health(obj, "ok")
    _composed, gaps = answers.gaps([{"form": "value", "about": [obj.ref], "quantity": "firmware"}],
                                  {"kind": "state", "result_refs": [health.ref]})
    assert len(gaps) == 1 and "read_properties" in gaps[0].told


def _power():
    from pyxbotagent.compose import ScopeWord
    return ScopeWord(word="power", as_="platform", label="IBM Power", class_=None, platforms=("power",))


@pytest.mark.parametrize("summary,args", [({"group_by": {"key": "power_state", "label": "Power state"}}, {}),
                                          ({}, {"conditions": [{"key": "os", "op": "eq", "value": "IBM Power"}]})])
def test_f20_a_scope_word_inside_a_label_of_what_the_answer_read_is_that_label(answers, summary, args):
    # F20/F26 (factory rounds, 11 Oct): "VMware VMs in each power state" was refused as not about IBM Power
    listed = answers.result("custom_groups", {"rows": [{"custom_group_id": "g-1", "name": "CG1", "class":
                            "virtualization", "platform": "vmware", "kind": "vm"}]},
                            args={"op": "list", **args}, rows=1, summary=summary,
                            columns=[Column(key="name", label="Name", kind="text"),
                                     Column(key="platform", label="Platform", kind="text")])
    _composed, gaps = answers.gaps(None, {"kind": "count", "result_refs": [listed.ref]}, named=[_power()])
    assert gaps == []


def test_f20_counterexample_a_read_with_no_such_label_still_misses_the_platform_named(answers):
    listed = answers.groups([("CG1", "vmware")])
    _composed, gaps = answers.gaps(None, {"kind": "count", "result_refs": [listed.ref]}, named=[_power()])
    assert forms(gaps) == ["scope"] and gaps[0].said == "None of what is shown here is for IBM Power."


def test_a_count_of_the_devices_read_is_the_inventory_asked(answers):
    # live 11 Oct: "Give me a list of virtualization class devices" showed all 61 devices beside "the requested
    # object inventory is not shown in this answer"
    rows = [{"item_id": f"d-{n}", "name": f"dev-{n}", "class": "virtualization", "platform": "vmware",
             "kind": "vcenter"} for n in range(3)]
    listed = answers.result("devices", {"rows": rows}, args={"class": "virtualization"}, rows=3,
                            summary={"count": 3, "row_kind": "device"},
                            columns=[Column(key="name", label="Name", kind="text")])
    _composed, gaps = answers.gaps([{"form": "count", "about": [], "quantity": "virtualization devices",
                                     "evidence": "inventory"}], {"kind": "count", "result_refs": [listed.ref]})
    assert "evidence" not in forms(gaps), gaps


def test_the_column_a_table_is_ordered_by_is_the_kind_of_measure_it_ranks(answers):
    from types import SimpleNamespace

    from pyxbotagent.compose.evidence import _ordered_by_kind

    uptime = answers.metric("linux", "server").model_copy(update={"key": "uptime", "label": "Uptime",
                                                                  "measure_kind": "property"})
    answers.store.put_measure_ref(answers.ctx, uptime)
    read = SimpleNamespace(recipe=SimpleNamespace(args={"columns": [[uptime.ref]],
                                                        "order_by": {"column": "column_1", "direction": "desc"}}))
    assert _ordered_by_kind(answers.env(), read) == {"property"}
    read.recipe.args["order_by"]["column"] = "derived_2"
    assert _ordered_by_kind(answers.env(), read) == set()
