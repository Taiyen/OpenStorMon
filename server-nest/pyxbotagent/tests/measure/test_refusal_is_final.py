"""An NG failure on a read stands for the rest of the turn: retrying the same objects in another form is refused."""

from __future__ import annotations

from datetime import datetime
from zoneinfo import ZoneInfo

import pytest

from pyxbotagent.core import schemas
from pyxbotagent.core.errors import NgError
from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef, ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS, tool_ctx
from pyxbotagent.tools import measure  # noqa: F401 - registers the tools
from pyxbotagent.tools.companions import TIE_LOOK
from pyxbotagent.tools.identity import FINAL_FOR_TURN_SAYS
from pyxbotagent.tools.registry import REGISTRY

AGGREGATE = "exporter/timeseries/aggregate"
SERIES = "exporter/timeseries"
CONFIGURATION = "exporter/configuration"
DAY_MS = 24 * 3_600_000
TODAY_MS = int(datetime(2026, 9, 24, tzinfo=ZoneInfo("Europe/Prague")).timestamp() * 1000)
LAST_DAY = {"kind": "rolling", "rolling": "lastDay"}
TODAY = {"kind": "calendar", "calendar": "today"}
YESTERDAY = {"kind": "calendar", "calendar": "yesterday"}
CLOSED = {"kind": "connection", "body": "RemoteProtocolError"}
GATEWAY = {"status": 502, "body": "Bad Gateway"}
VM_SCOPE = {"scope": {"kind": "vm", "platform": "vmware"}}
TOP_5 = {"direction": "desc", "limit": 5}
THEIR_IDS = ["vm-1", "vm-2", "vm-3"]


def put_object(store, ctx, item_id, name):
    ref = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=item_id, class_="virtualization", platform="vmware",
                    kind="vm", name=name, verified_by="search", verified_at=SAMPLE_NOW_MS, status="determined",
                    candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase=name, from_ref=None,
                                                      matched_words=None))
    store.put_object_ref(ctx, ref)
    return ref.ref


def put_measure(store, ctx, key="cpu_percent", label="CPU", unit="%", kind="metric"):
    ref = MeasureRef(ref=store.allocate_ref(ctx, "m" if kind == "metric" else "p"), measure_kind=kind,
                     grain=Grain(platform="vmware", kind="vm"), key=key, unit=unit, label=label,
                     direction="higher_is_worse", source="ng-metadata",
                     origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    store.put_measure_ref(ctx, ref)
    return ref.ref


def scope_of(ids):
    return {"kind": "vm", "platforms": ["vmware"], "item_ids": ids}


def body(key, scope, *, start=SAMPLE_NOW_MS - DAY_MS, **more):
    return {"values": "avg", "metric": [key], "scope": scope, "start": start, "end": SAMPLE_NOW_MS, **more}


def answered(items, key="cpu_percent", *, start=SAMPLE_NOW_MS - DAY_MS):
    return {"metadata": {"total": len(items), "returned": len(items), "interval": 1, "metric": [key],
                         "coverage": [{"platform": "vmware", "key": key, "items_count": len(items)}],
                         "windows": [{"label": "custom", "start": start // 1000, "end": SAMPLE_NOW_MS // 1000}]},
            "items": [{"item_id": item_id, "label": name, "hw_type": "vmware", "subsystem": "vm", "parent": "esxi-04",
                       "contributed_key": key, "unit": "percent", "unit_shortcut": "%", "value": value}
                      for item_id, name, value in items]}


def call(tctx, store, ng, name, args):
    outcome = REGISTRY.call(name, tctx, store, ng, args)
    schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
    return outcome


class FailingNg:
    """An NG that fails every read with 502, whatever its body, and keeps what it was asked."""

    def __init__(self):
        self.sent = []

    def post(self, path, body=None, *, timeout_s=None):
        self.sent.append(path)
        raise NgError(502, path, "status", "Bad Gateway")

    def get(self, path, params=None, *, timeout_s=None):
        return self.post(path)

    def take_calls(self):
        return []


@pytest.fixture
def their_vms(store, ctx):
    return [put_object(store, ctx, item_id, f"lnx-app-0{n}") for n, item_id in enumerate(THEIR_IDS, 1)]


@pytest.mark.parametrize("substitute", [TODAY, YESTERDAY, {"kind": "calendar", "calendar": "this_week"},
                                        {"kind": "latest"}], ids=["today", "yesterday", "this-week", "latest"])
def test_after_ng_failed_on_the_asked_window_no_other_window_is_read_for_the_same_objects(
        store, ctx, fake_ng, catalog, clock, their_vms, substitute):
    cpu = put_measure(store, ctx)
    # a sentence naming no period: only the failed read itself keeps another window out
    tctx = tool_ctx(call=ctx, sentence="What's their average CPU?", catalog=catalog, clock=clock)
    fake_ng.add("POST", AGGREGATE, body=body("cpu_percent", scope_of(THEIR_IDS)), error=CLOSED)
    subject = {"object_refs": their_vms}

    first = call(tctx, store, fake_ng, "read_metrics", {"subject": subject, "measure_ref": cpu, "period": LAST_DAY})
    later = call(tctx, store, fake_ng, "read_metrics", {"subject": subject, "measure_ref": cpu, "period": substitute})

    # marked final for the model; the sentence shown to the person stays NG's own
    assert first.refusal_code == "ng_error" and first.refusal.detail["final_for_this_turn"] is True
    assert first.refusal.detail["what_it_means"] == FINAL_FOR_TURN_SAYS
    # refused before NG is asked; only 2 requests total (the read plus its one retry)
    assert len(fake_ng.requests) == 2
    assert later.refusal_code == "ng_error" and later.refusal.message == first.refusal.message
    assert "period" in later.refusal.detail["changed"]
    assert later.refusal.detail["failed_in_this_turn"]["period"] == "the last 24 hours, ending now"
    assert later.refusal.detail["not_asked"].startswith("NG was not asked")
    assert later.refusal.detail["final_for_this_turn"] is True


def test_after_ng_failed_on_a_ranking_the_set_is_not_read_without_it_nor_ranked_by_another_measure(
        store, ctx, fake_ng, tctx, their_vms):
    cpu = put_measure(store, ctx)
    memory = put_measure(store, ctx, key="mem_percent", label="Memory")
    fake_ng.add("POST", AGGREGATE, body=body("cpu_percent", {"kind": "vm", "platforms": ["vmware"]},
                                               ordering={**TOP_5, "limit": 5 + TIE_LOOK}),
                error=GATEWAY)
    ranking = {"subject": VM_SCOPE, "measure_ref": cpu, "period": LAST_DAY, "ordering": TOP_5}

    first = call(tctx, store, fake_ng, "read_metrics", ranking)
    dropped = call(tctx, store, fake_ng, "read_metrics", {"subject": VM_SCOPE, "measure_ref": cpu,
                                                          "period": YESTERDAY})
    reranked = call(tctx, store, fake_ng, "read_metrics", {**ranking, "measure_ref": memory})
    # the top five of a few VMs is not the top five of all of them
    narrower = call(tctx, store, fake_ng, "read_metrics", {**ranking, "subject": {"object_refs": their_vms}})
    again = call(tctx, store, fake_ng, "read_metrics", ranking)

    assert first.refusal_code == "ng_error" and len(fake_ng.requests) == 1
    assert dropped.refusal_code == "ng_error" and dropped.refusal.detail["changed"] == ["period", "ordering"]
    assert dropped.refusal.detail["failed_in_this_turn"]["ordering"] == "ranking: the 5 highest avg CPU first"
    assert dropped.refusal.detail["this_read"]["ordering"] == "no ranking"
    assert reranked.refusal_code == "ng_error" and reranked.refusal.detail["changed"] == ["ordering"]
    assert reranked.refusal.detail["this_read"]["ordering"] == "ranking: the 5 highest avg Memory first"
    assert narrower.refusal_code == "ng_error" and narrower.refusal.detail["changed"] == ["objects"]
    assert narrower.refusal.detail["failed_in_this_turn"]["objects"] == "every vm on vmware"
    assert narrower.refusal.detail["this_read"]["objects"] == "3 named objects"
    # the very same read is not sent a third time either
    assert again.refusal_code == "ng_error" and again.refusal.detail["changed"] == []
    assert again.refusal.detail["not_asked"].endswith("asks it again.")


def test_a_distribution_ng_failed_on_is_not_read_in_another_window_by_either_tool(store, ctx, catalog, clock):
    cpu = put_measure(store, ctx)
    ng = FailingNg()
    tctx = tool_ctx(call=ctx, sentence="Show CPU utilization distribution across all VMware VMs.", catalog=catalog,
                    clock=clock)

    first = call(tctx, store, ng, "distribution", {"subject": VM_SCOPE, "measure_ref": cpu, "period": TODAY})
    later = [call(tctx, store, ng, name, {"subject": VM_SCOPE, "measure_ref": cpu, "period": period})
             for name, period in (("distribution", YESTERDAY),
                                  ("read_metrics", {"kind": "calendar", "calendar": "this_week"}))]

    assert first.refusal_code == "ng_error" and ng.sent == ["exporter/timeseries/distribution"]
    assert [one.refusal_code for one in later] == ["ng_error", "ng_error"]
    assert all(one.refusal.detail["changed"] == ["period"] for one in later)


def test_another_measure_of_the_same_word_fewer_or_other_objects_and_the_series_door_are_still_asked(
        store, ctx, fake_ng, tctx, their_vms):
    cpu_percent = put_measure(store, ctx)
    cpu_hertz = put_measure(store, ctx, key="cpu_hz", unit="Hz")
    other = put_object(store, ctx, "vm-9", "lnx-app-09")
    fake_ng.add("POST", AGGREGATE, body=body("cpu_percent", scope_of(THEIR_IDS)), error=GATEWAY)
    fake_ng.add("POST", AGGREGATE, body=body("cpu_hz", scope_of(THEIR_IDS)),
                response=answered([("vm-1", "lnx-app-01", 1200.0)], key="cpu_hz"))
    fake_ng.add("POST", AGGREGATE, body=body("cpu_percent", scope_of(["vm-1"])),
                response=answered([("vm-1", "lnx-app-01", 21.0)]))
    fake_ng.add("POST", AGGREGATE, body=body("cpu_percent", scope_of(["vm-9"]), start=TODAY_MS),
                response=answered([("vm-9", "lnx-app-09", 12.0)], start=TODAY_MS))
    fake_ng.add("POST", SERIES, body={"uuids": THEIR_IDS, "metric": ["cpu_percent"],
                                      "start": (SAMPLE_NOW_MS - DAY_MS) // 1000, "end": SAMPLE_NOW_MS // 1000,
                                      "overrideInterval": 5, "format": "json"}, response={"items": []})
    subject = {"object_refs": their_vms}

    failed = call(tctx, store, fake_ng, "read_metrics", {"subject": subject, "measure_ref": cpu_percent,
                                                         "period": LAST_DAY})
    hertz = call(tctx, store, fake_ng, "read_metrics", {"subject": subject, "measure_ref": cpu_hertz,
                                                        "period": LAST_DAY})
    fewer = call(tctx, store, fake_ng, "read_metrics", {"subject": {"object_ref": their_vms[0]},
                                                        "measure_ref": cpu_percent, "period": LAST_DAY})
    elsewhere = call(tctx, store, fake_ng, "read_metrics", {"subject": {"object_ref": other},
                                                            "measure_ref": cpu_percent, "period": TODAY})
    series = call(tctx, store, fake_ng, "read_series", {"subject": subject, "measure_ref": cpu_percent,
                                                        "period": LAST_DAY})

    assert failed.refusal_code == "ng_error"
    assert hertz.ok and fewer.ok and elsewhere.ok and series.ok
    assert not fake_ng.unplayed()


def test_a_refusal_made_before_ng_was_asked_fixes_nothing(store, ctx, fake_ng, catalog, clock, their_vms):
    cpu = put_measure(store, ctx)
    tctx = tool_ctx(call=ctx, sentence="What was their average CPU today?", catalog=catalog, clock=clock)
    fake_ng.add("POST", AGGREGATE, body=body("cpu_percent", scope_of(THEIR_IDS), start=TODAY_MS),
                response=answered([("vm-1", "lnx-app-01", 20.0)], start=TODAY_MS))
    # the average named is said with the others of its window; NG failing on those samples fails nothing
    fake_ng.add("POST", "exporter/timeseries", body={"uuids": ["vm-1"], "metric": ["cpu_percent"],
                                                     "start": TODAY_MS // 1000, "end": SAMPLE_NOW_MS // 1000,
                                                     "overrideInterval": 5, "format": "json"}, error=GATEWAY)
    subject = {"object_refs": their_vms}

    mismatch = call(tctx, store, fake_ng, "read_metrics", {"subject": subject, "measure_ref": cpu, "period": LAST_DAY})
    corrected = call(tctx, store, fake_ng, "read_metrics", {"subject": subject, "measure_ref": cpu, "period": TODAY})

    assert mismatch.refusal_code == "period_mismatch" and corrected.ok


def test_the_next_turn_asks_ng_again(store, ctx, fake_ng, catalog, clock, their_vms):
    cpu = put_measure(store, ctx)
    fake_ng.add("POST", AGGREGATE, body=body("cpu_percent", scope_of(THEIR_IDS)), error=GATEWAY)
    args = {"subject": {"object_refs": their_vms}, "measure_ref": cpu, "period": LAST_DAY}

    call(tool_ctx(call=ctx, sentence="What's their average CPU over the last 24 hours?", catalog=catalog, clock=clock), store,
         fake_ng, "read_metrics", args)
    again = call(tool_ctx(call=ctx, sentence="Try their average CPU again.", catalog=catalog, clock=clock), store,
                 fake_ng, "read_metrics", args)

    assert again.refusal_code == "ng_error" and "not_asked" not in again.refusal.detail
    assert len(fake_ng.requests) == 2


def test_ng_failing_marks_the_refusal_final_and_a_refusal_about_the_objects_is_not_marked(
        store, ctx, fake_ng, tctx, their_vms):
    cpu = put_measure(store, ctx)
    os_name = put_measure(store, ctx, key="os", label="OS", unit=None, kind="property")
    fake_ng.add("POST", CONFIGURATION, body={"uuids": ["vm-1"], "typed": True, "properties": ["os"]}, error=GATEWAY)
    fake_ng.add("POST", AGGREGATE, body=body("cpu_percent", scope_of(["vm-2"])),
                error={"status": 403, "body": "Item not visible"})

    properties = call(tctx, store, fake_ng, "read_properties", {"subject": {"object_ref": their_vms[0]},
                                                                "property_refs": [os_name]})
    no_access = call(tctx, store, fake_ng, "read_metrics", {"subject": {"object_ref": their_vms[1]},
                                                            "measure_ref": cpu, "period": LAST_DAY})

    assert properties.refusal_code == "ng_error"
    assert properties.refusal.message == "The public API answered 502 on exporter/configuration. Bad Gateway"
    assert properties.refusal.detail["final_for_this_turn"] is True
    assert no_access.refusal_code == "no_access" and "final_for_this_turn" not in no_access.refusal.detail
