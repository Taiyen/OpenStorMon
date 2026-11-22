"""read_series over a scope: a small set (a kind under a container, at most MAX_SERIES_OBJECTS) is counted, listed
once and read by its members' ids, and members nobody named get refs. A larger set is refused with its count, and a
scope on another platform than the measure's is refused as a measure of that platform."""

from __future__ import annotations

import json
from datetime import datetime
from zoneinfo import ZoneInfo

import pytest

from pyxbotagent.compose import ComposeEnv, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef, ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog
from pyxbotagent.tools import measure  # noqa: F401 - registers the tools
from pyxbotagent.tools.measure import MAX_SERIES_OBJECTS
from pyxbotagent.tools.registry import REGISTRY
from pyxbotagent.testing.ng_rows import root_parent

PRAGUE = ZoneInfo("Europe/Prague")
TODAY_MS = int(datetime(2026, 9, 24, tzinfo=PRAGUE).timestamp() * 1000)
YESTERDAY_MS = int(datetime(2026, 9, 23, tzinfo=PRAGUE).timestamp() * 1000)
ITEMS = "architecture/items"
SERIES = "exporter/timeseries"
#: (class, platform, the container's kind, the members' kind, the metric)
CASES = [("network", "fortigate", "device", "physical", "data_in"),
         ("virtualization", "vmware", "cluster", "vm", "cpu_percent")]


def _container(store, ctx, class_: str, platform: str, kind: str) -> str:
    ref = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id="box-1", class_=class_, platform=platform, kind=kind,
                    name="Box1", verified_by="search", verified_at=SAMPLE_NOW_MS, status="determined",
                    candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase="Box1", from_ref=None,
                                                      matched_words=None))
    store.put_object_ref(ctx, ref)
    return ref.ref


def _metric(store, ctx, class_: str, platform: str, kind: str, key: str) -> str:
    ref = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric",
                     grain=Grain(class_=class_, platform=platform, kind=kind), key=key, unit="bits_per_second",
                     label=key, direction="higher_is_worse", source="ng-metadata",
                     origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    store.put_measure_ref(ctx, ref)
    return ref.ref


def _members(fake_ng, platform: str, kind: str, count: int) -> list[str]:
    subject = {"subsystem": kind, "hw_type": platform, "container": {"item_id": "box-1"}}
    fake_ng.add("POST", ITEMS, body={"subject": subject, "count": True}, response={"count": count, "items": []})
    ids = [f"id-{n}" for n in range(count)]
    fake_ng.add("POST", ITEMS, body={"subject": subject, "page": 1, "limit": 1000},
                response={"count": count, "page": 1, "limit": 1000,
                          "items": [{"item_id": one, "label": f"port{n}", "hw_type": platform, "subsystem": kind,
                                     **root_parent("Box1", "box-1")} for n, one in enumerate(ids)]})
    return ids


def _call(tctx, store, fake_ng, args):
    outcome = REGISTRY.call("read_series", tctx, store, fake_ng, args)
    schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
    return outcome


def _args(metric: str, scope: dict) -> dict:
    return {"subject": {"scope": scope}, "measure_ref": metric,
            "period": {"kind": "calendar", "calendar": "yesterday"}}


@pytest.mark.parametrize("class_, platform, box, kind, key", CASES)
def test_a_small_scope_is_counted_listed_and_read_by_its_members(store, ctx, fake_ng, tctx, class_, platform, box,
                                                                  kind, key):
    container = _container(store, ctx, class_, platform, box)
    metric = _metric(store, ctx, class_, platform, kind, key)
    ids = _members(fake_ng, platform, kind, 15)
    body = {"uuids": ids, "metric": [key], "start": YESTERDAY_MS // 1000, "end": TODAY_MS // 1000,
            "overrideInterval": 5, "format": "json"}
    fake_ng.add("POST", SERIES, body=body, response={
        "metadata": {"total": 15, "interval": 5, "start": YESTERDAY_MS // 1000, "end": TODAY_MS // 1000},
        "items": [{"item_id": one, "label": f"port{n}", "unit": "bits_per_second",
                   "timeseries": {"2026-09-22T23:00:00.000Z": float(n)}} for n, one in enumerate(ids)]})

    answer = _call(tctx, store, fake_ng, _args(metric, {"kind": kind, "container_ref": container})).answer
    posts = [(path, body) for method, path, body in fake_ng.requests if method == "POST" and path != "data_status"]
    assert [path for path, _body in posts] == [ITEMS, ITEMS, SERIES]
    assert posts[0][1]["count"] is True and posts[2][1]["uuids"] == ids
    # every member gets a ref of its own, named by NG's label, on the measure's platform and kind
    series = answer.extras["series"]
    assert len(series) == 15 and all(one["object_ref"] for one in series)
    first = store.get_object_ref(ctx, series[0]["object_ref"])
    assert (first.name, first.platform, first.kind, first.origin.how) == ("port0", platform, kind, "listed")
    assert store.get_result(ctx, answer.refs_out.result_ref).subject.scope["container_ref"] == container
    # a member's peak is said from the series of the scope like from any held set
    env = ComposeEnv(ctx=ctx, store=store, ng=None, clock=tctx.now_ms, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={answer.refs_out.result_ref})
    [part] = compose_answer([{"kind": "value", "result_refs": [answer.refs_out.result_ref],
                              "row": {"object_ref": series[3]["object_ref"], "pick": "max"}}], env).parts
    assert part.claim["verification"]["passed"], (part.claim["text"], part.claim["verification"])


def test_counterexample_a_scope_over_the_limit_is_refused_with_its_count(store, ctx, fake_ng, tctx):
    container = _container(store, ctx, "network", "fortigate", "device")
    metric = _metric(store, ctx, "network", "fortigate", "physical", "data_in")
    subject = {"subsystem": "physical", "hw_type": "fortigate", "container": {"item_id": "box-1"}}
    fake_ng.add("POST", ITEMS, body={"subject": subject, "count": True},
                response={"count": MAX_SERIES_OBJECTS + 1, "items": []})
    outcome = _call(tctx, store, fake_ng, _args(metric, {"kind": "physical", "container_ref": container}))
    assert outcome.refusal_code == "unsupported"
    assert outcome.refusal.detail["objects"] == MAX_SERIES_OBJECTS + 1
    assert "read_metrics" in outcome.refusal.detail["next_step"]
    assert [path for _method, path, _body in fake_ng.requests] == [ITEMS]


def test_counterexample_a_scope_on_another_platform_is_refused_as_the_measures_own(store, ctx, fake_ng, tctx):
    metric = _metric(store, ctx, "network", "fortigate", "physical", "data_in")
    outcome = _call(tctx, store, fake_ng, _args(metric, {"kind": "physical", "platform": "lancisco"}))
    assert outcome.refusal_code == "unknown_measure"
    assert "measure of fortigate physical" in outcome.refusal.message
    assert fake_ng.requests == []


def _ranked_set(store, ctx, count: int, *, ranked: bool):
    from pyxbotagent.core.refs import GrainCount, Order, Recipe, Selection, SelectionOrigin

    ids = [f"vm-{n}" for n in range(count)]
    made = Selection(ref=store.allocate_ref(ctx, "s"), recipe=Recipe(tool="read_metrics", args={}), item_ids=ids,
                     grains=[GrainCount(platform="vmware", kind="vm", count=count)],
                     order=(Order(by="m_1", direction="desc", label="highest peak CPU % first") if ranked
                            else Order(label="in the order NG listed them")),
                     complete=True, total_count=count, origin=SelectionOrigin(turn_seq=1, operation="tool"),
                     created_at=SAMPLE_NOW_MS)
    store.put_selection(ctx, made)
    return made.ref, ids


def test_a_ranked_set_over_the_limit_draws_its_first_ones_and_says_the_rest(store, ctx, fake_ng, tctx):
    # 10 Oct: "Show me their CPU % charts." after 87 VMs above 47 % ended as "outside what I can answer"
    metric = _metric(store, ctx, "virtualization", "vmware", "vm", "cpu_percent")
    held, ids = _ranked_set(store, ctx, MAX_SERIES_OBJECTS + 37, ranked=True)
    first = ids[:MAX_SERIES_OBJECTS]
    fake_ng.add("POST", "exporter/configuration", body={"uuids": first, "typed": True, "properties": []},
                response=[{"item_id": one, "label": one, "hw_type": "vmware", "subsystem": "vm", "configuration": {}}
                          for one in first])
    body = {"uuids": first, "metric": ["cpu_percent"], "start": YESTERDAY_MS // 1000, "end": TODAY_MS // 1000,
            "overrideInterval": 5, "format": "json"}
    fake_ng.add("POST", SERIES, body=body, response={
        "metadata": {"total": len(first), "interval": 5, "start": YESTERDAY_MS // 1000, "end": TODAY_MS // 1000},
        "items": [{"item_id": one, "label": one, "unit": "percent",
                   "timeseries": {"2026-09-22T23:00:00.000Z": 1.0}} for one in first]})
    outcome = _call(tctx, store, fake_ng, {"subject": {"selection_ref": held}, "measure_ref": metric,
                                           "period": {"kind": "calendar", "calendar": "yesterday"}})
    assert outcome.answer is not None, outcome.to_json()
    assert len(outcome.answer.extras["series"]) == MAX_SERIES_OBJECTS
    said = "the first 50 of the 87 (highest peak CPU % first) are drawn, and the other 37 are not"
    assert any(said in note for note in outcome.answer.notes)
    # the person is told too, beside the chart
    from pyxbotagent.core.parts import SET_NOTE
    assert said in outcome.answer.summary[SET_NOTE]


def test_the_charts_of_their_set_are_drawn_for_the_first_ones_and_say_the_rest(store, ctx, fake_ng, tctx, clock):
    # "Show me their CPU % charts.": the model drafts one value over the set it read the series for
    from pyxbotagent.compose import build_message

    metric = _metric(store, ctx, "virtualization", "vmware", "vm", "cpu_percent")
    held, ids = _ranked_set(store, ctx, MAX_SERIES_OBJECTS + 37, ranked=True)
    first = ids[:MAX_SERIES_OBJECTS]
    fake_ng.add("POST", "exporter/configuration", body={"uuids": first, "typed": True, "properties": []},
                response=[{"item_id": one, "label": one, "hw_type": "vmware", "subsystem": "vm", "configuration": {}}
                          for one in first])
    fake_ng.add("POST", SERIES, body={"uuids": first, "metric": ["cpu_percent"], "start": YESTERDAY_MS // 1000,
                                      "end": TODAY_MS // 1000, "overrideInterval": 5, "format": "json"}, response={
        "metadata": {"total": len(first), "interval": 5, "start": YESTERDAY_MS // 1000, "end": TODAY_MS // 1000},
        "items": [{"item_id": one, "label": one, "unit": "percent",
                   "timeseries": {"2026-09-22T23:00:00.000Z": 1.0}} for one in first]})
    result = _call(tctx, store, fake_ng, {"subject": {"selection_ref": held}, "measure_ref": metric,
                                          "period": {"kind": "calendar", "calendar": "yesterday"}}).answer
    ref = result.refs_out.result_ref
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={ref})
    composed = compose_answer([{"kind": "value", "result_refs": [ref], "subject": {"selection_ref": held}}], env)
    assert not composed.failed
    message = build_message(composed, thread_id=ctx.thread_id, turn_seq=1, created_at=clock(), trace=[], usage=None,
                            turn_ms=0)
    [chart] = [one for one in message["blocks"] if one["type"] == "timeseries"]
    assert len(chart["config"]["series"]) == MAX_SERIES_OBJECTS
    assert any("the other 37 are not" in badge["text"] for badge in chart["badges"])


def test_an_unranked_set_over_the_limit_is_refused_with_what_to_do(store, ctx, fake_ng, tctx):
    metric = _metric(store, ctx, "virtualization", "vmware", "vm", "cpu_percent")
    held, _ids = _ranked_set(store, ctx, MAX_SERIES_OBJECTS + 1, ranked=False)
    outcome = _call(tctx, store, fake_ng, {"subject": {"selection_ref": held}, "measure_ref": metric,
                                           "period": {"kind": "calendar", "calendar": "yesterday"}})
    assert outcome.refusal is not None and "first 50 are drawn" in json.dumps(outcome.to_json())
