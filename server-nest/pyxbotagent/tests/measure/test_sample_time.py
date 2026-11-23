"""A "right now" value is always said with the time its sample was actually taken, since NG loads samples late."""

from __future__ import annotations

from datetime import datetime, timezone

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.core.model import Grain
from pyxbotagent.core.period import LATEST_WINDOW_MS
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef, ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, tool_ctx
from pyxbotagent.tools import measure  # noqa: F401 - registers the tools
from pyxbotagent.tools.companions import TIE_LOOK
from pyxbotagent.tools.measure import AGGREGATE_PATH
from pyxbotagent.tools.registry import REGISTRY

NOW_S = SAMPLE_NOW_MS // 1000
START_MS = SAMPLE_NOW_MS - LATEST_WINDOW_MS
LATEST = {"kind": "latest"}


def put_object(store, ctx, item_id, name):
    ref = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=item_id, class_="virtualization", platform="vmware",
                    kind="vm", name=name, verified_by="search", verified_at=SAMPLE_NOW_MS, status="determined",
                    candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase=name, from_ref=None,
                                                      matched_words=None))
    store.put_object_ref(ctx, ref)
    return ref.ref


def put_measure(store, ctx):
    ref = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric", grain=Grain(platform="vmware", kind="vm"),
                     key="cpu_percent", unit="%", label="CPU", direction="higher_is_worse", source="ng-metadata",
                     origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    store.put_measure_ref(ctx, ref)
    return ref.ref


def row(item_id, name, value, **extra):
    """A row of the scope door: the newest value, and no time."""
    return {"item_id": item_id, "label": name, "hw_type": "vmware", "subsystem": "vm", "parent": "cluster-a",
            "contributed_key": "cpu_percent", "unit": "percent", "unit_shortcut": "%", "value": value, **extra}


def aggregate_answer(items, *, count=None):
    return {"metadata": {"total": len(items), "returned": len(items), "interval": 1, "metric": ["cpu_percent"],
                         "coverage": [{"platform": "vmware", "key": "cpu_percent",
                                       "items_count": len(items) if count is None else count}],
                         "windows": [{"label": "custom", "start": START_MS // 1000, "end": NOW_S}]},
            "items": items}


def call(name, tctx, store, fake_ng, args):
    outcome = REGISTRY.call(name, tctx, store, fake_ng, args)
    schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
    return outcome


def stored(store, ctx, ref):
    result = store.get_result(ctx, ref)
    schemas.validate(result.to_json(), "result#/$defs/Result")
    return result, store.read_result_data(ctx, ref)


def at_utc(hour: int, minute: int) -> int:
    return int(datetime(2026, 9, 24, hour, minute, tzinfo=timezone.utc).timestamp() * 1000)


def id_door_answer(*items: tuple[str, str, dict[str, float]]) -> dict:
    """What the aggregate door answers for a body by object ids: each newest sample under the time it was taken."""
    return {"metadata": {"total": len(items), "interval": 1, "start": START_MS // 1000, "end": NOW_S},
            "items": [{"item_id": item_id, "label": name, "parent": "cluster-a", "metric": "cpu_percent [%]",
                       "unit": "percent", "unit_shortcut": "%", "timeseries": samples}
                      for item_id, name, samples in items]}


def time_body(*item_ids: str) -> dict:
    return {"uuids": list(item_ids), "metric": ["cpu_percent"], "values": "last", "start": START_MS,
            "end": SAMPLE_NOW_MS}


def test_a_value_right_now_is_said_with_the_time_its_newest_sample_was_taken(store, ctx, fake_ng, catalog, clock):
    obj = put_object(store, ctx, "vm-1", "app01")
    metric = put_measure(store, ctx)
    fake_ng.add("POST", AGGREGATE_PATH, body={
        "values": "last", "metric": ["cpu_percent"], "scope": {"kind": "vm", "platforms": ["vmware"],
                                                               "item_ids": ["vm-1"]},
        "start": START_MS, "end": SAMPLE_NOW_MS}, response=aggregate_answer(
        [row("vm-1", "app01", 15.6, display={"value": 15.6, "unit": "%"})]))
    fake_ng.add("POST", AGGREGATE_PATH, body=time_body("vm-1"),
                response=id_door_answer(("vm-1", "app01", {"2026-09-24T07:55:00.000Z": 15.6})))
    tctx = tool_ctx(call=ctx, sentence="What is the CPU of app01 right now?", catalog=catalog, clock=clock)

    outcome = call("read_metrics", tctx, store, fake_ng, {"subject": {"object_ref": obj}, "measure_ref": metric,
                                                          "period": LATEST})

    answer = outcome.answer
    sample = at_utc(7, 55)
    assert outcome.ok and not fake_ng.unplayed()
    assert answer.rows[0]["time"] == sample
    result, data = stored(store, ctx, answer.refs_out.result_ref)
    assert data["rows"][0]["time"] == sample and result.freshness.latest_sample_at == sample
    assert [one.key for one in result.columns if one.kind == "time"] == ["time"]

    # the sentence the user reads says how old the value is, and nothing marks the time as missing
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={result.ref})
    message = build_message(compose_answer([{"kind": "value",
                                             "subject": {"object_refs": [obj], "selection_ref": None},
                                             "result_refs": [result.ref], "measure_ref": metric,
                                             "row": {"object_ref": obj}}], env),
                            thread_id=ctx.thread_id, turn_seq=1, created_at=clock(), trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message")
    claim = message["claims"][0]
    assert claim["at"] == sample
    assert claim["text"].endswith("latest 15.6 % as of Sep 24 09:55.")
    notes = [badge["text"] for block in message["blocks"] for badge in block.get("badges") or []
             if badge["kind"] == "note"]
    assert notes == ["Times are in Europe/Prague, the time zone set in your user profile."]  # the zone of 'as of', said once


def test_a_ranking_right_now_times_each_row_and_a_sample_that_moved_between_reads_keeps_no_time(
        store, ctx, fake_ng, tctx):
    metric = put_measure(store, ctx)
    fake_ng.add("POST", AGGREGATE_PATH, body={
        "values": "last", "metric": ["cpu_percent"], "scope": {"kind": "vm", "platforms": ["vmware"]},
        "start": START_MS, "end": SAMPLE_NOW_MS, "ordering": {"direction": "desc", "limit": 2 + TIE_LOOK}},
        response=aggregate_answer([row("vm-4", "db04", 91.0), row("vm-2", "app02", 77.0)], count=5))
    # app02's newest sample changed between the two reads: 77 was not taken at 08:00
    fake_ng.add("POST", AGGREGATE_PATH, body=time_body("vm-4", "vm-2"), response=id_door_answer(
        ("vm-4", "db04", {"2026-09-24T07:55:00.000Z": 91.0}), ("vm-2", "app02", {"2026-09-24T08:00:00.000Z": 80.0})))

    outcome = call("read_metrics", tctx, store, fake_ng, {
        "subject": {"scope": {"kind": "vm", "platform": "vmware"}}, "measure_ref": metric, "period": LATEST,
        "ordering": {"direction": "desc", "limit": 2}})

    answer = outcome.answer
    assert not fake_ng.unplayed()
    assert [(one["name"], one["value"], one["time"]) for one in answer.rows] == [("db04", 91.0, at_utc(7, 55)),
                                                                                  ("app02", 77.0, None)]
    assert "1 of 2 values have no time" in answer.summary["sample_time"]
    result, _data = stored(store, ctx, answer.refs_out.result_ref)
    assert result.freshness.latest_sample_at == at_utc(7, 55)


def test_a_time_read_ng_does_not_answer_leaves_the_values_untimed_and_says_so(store, ctx, fake_ng, tctx):
    obj = put_object(store, ctx, "vm-1", "app01")
    metric = put_measure(store, ctx)
    fake_ng.add("POST", AGGREGATE_PATH, body={
        "values": "last", "metric": ["cpu_percent"], "scope": {"kind": "vm", "platforms": ["vmware"],
                                                               "item_ids": ["vm-1"]},
        "start": START_MS, "end": SAMPLE_NOW_MS}, response=aggregate_answer(
        [row("vm-1", "app01", 15.6)]))
    fake_ng.add("POST", AGGREGATE_PATH, body=time_body("vm-1"), error={"status": 500, "body": "Internal error"})

    outcome = call("read_metrics", tctx, store, fake_ng, {"subject": {"object_ref": obj}, "measure_ref": metric,
                                                          "period": LATEST})

    answer = outcome.answer
    assert outcome.ok and answer.rows[0]["value"] == 15.6 and answer.rows[0]["time"] is None
    assert any("did not answer when the newest samples were taken" in note for note in answer.notes)
    result, _data = stored(store, ctx, answer.refs_out.result_ref)
    assert result.freshness.latest_sample_at is None
