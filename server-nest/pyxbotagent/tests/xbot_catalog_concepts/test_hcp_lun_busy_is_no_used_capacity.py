"""'Utilization' of volumes is used capacity: HCP's LUN utilization (busy %) is what the catalogue says it is not, so
the word never offers it and a used-capacity read over several platforms never takes it as HCP's member."""

from __future__ import annotations

from contextlib import suppress
from datetime import datetime
from typing import Any
from zoneinfo import ZoneInfo

import pytest

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef
from pyxbotagent.testing import SAMPLE_NOW_MS
from pyxbotagent.testing.fake_ng import MissingRecording
from pyxbotagent.tools.measure import AGGREGATE_PATH

CLASSES = [{"class": "storage", "label": "Storage", "active": True}]
THREEPAR = [{"metric": "capacity_used_percent", "label": "Capacity Used %", "shortcut": "%", "unit": "percent",
             "family": "utilization", "grain_default": True},
            {"metric": "capacity_used", "label": "Capacity Used", "unit": "bytes", "family": "capacity"}]
HCP = [{"metric": "lun_utilization", "label": "Utilization", "shortcut": "LUN Util", "unit": "percent",
        "family": "utilization", "grain_default": True},
       {"metric": "capacity_used", "label": "Capacity Used", "unit": "bytes", "family": "capacity"}]
TODAY = {"kind": "calendar", "calendar": "today"}
TODAY_MS = int(datetime(2026, 9, 24, tzinfo=ZoneInfo("Europe/Prague")).timestamp() * 1000)


#: A platform the catalogue binds nothing of: a read by its measure still never takes HCP's busy % as its member.
CEPH = [{"metric": "used_pct", "label": "Used %", "shortcut": "%", "unit": "percent", "family": "utilization",
         "grain_default": True}]


def _storage(bench, grains: tuple = (("3par", THREEPAR), ("hcp", HCP))) -> None:
    ng = bench.ng
    ng.add("GET", "architecture/classes", response=CLASSES)
    ng.add("GET", "architecture/class/storage/hw_types",
           response=[{"hw_type": platform, "label": platform.upper()} for platform, _metrics in grains])
    for platform, metrics in grains:
        path = f"architecture/class/storage/hw_type/{platform}/subsystem/volume"
        ng.add("GET", f"architecture/class/storage/hw_type/{platform}/subsystems",
               response=[{"subsystem": "volume", "label": "Volume"}])
        ng.add("GET", f"{path}/metrics", response=metrics)
        ng.add("GET", f"{path}/properties", params={"typed": "true"}, response=[])


def test_utilization_of_volumes_never_offers_hcp_lun_busy(bench):
    _storage(bench)
    answer = bench.run("capabilities", {"scope": {"kind": "volume"}, "query": "utilization"},
                       sentence="top utilized volumes")
    usual = answer.summary.get("usual_measure")
    held = bench.store.get_measure_ref(bench.ctx, usual) if usual else None
    assert held is None or held.key != "lun_utilization", answer.summary
    assert answer.summary.get("concepts") == ["capacity_used"]


def test_volume_utilization_is_read_without_its_kind_word(bench):
    _storage(bench)
    answer = bench.run("capabilities", {"scope": {"kind": "volume"}, "query": "volume utilization"})
    offered = {(one["label"], tuple(one["platforms"])) for one in answer.extras["measures"]}
    assert not any(label == "Utilization" for label, _platforms in offered), offered


def test_a_concepts_own_key_named_in_its_not_this_elsewhere_is_still_offered(bench):
    # cpu_busy is CPU utilization on a VMAX FE director, not on the drive and port kinds its not_this names
    ng = bench.ng
    ng.add("GET", "architecture/classes", response=CLASSES)
    ng.add("GET", "architecture/class/storage/hw_types", response=[{"hw_type": "vmax", "label": "VMAX"}])
    ng.add("GET", "architecture/class/storage/hw_type/vmax/subsystems",
           response=[{"subsystem": "fedirector", "label": "FE Director"}])
    path = "architecture/class/storage/hw_type/vmax/subsystem/fedirector"
    ng.add("GET", f"{path}/metrics", response=[
        {"metric": "cpu_busy", "label": "CPU Busy", "shortcut": "%", "unit": "percent", "family": "cpu"},
        {"metric": "read_io", "label": "Read IO", "unit": "iops", "family": "io"}])
    ng.add("GET", f"{path}/properties", params={"typed": "true"}, response=[])
    answer = bench.run("capabilities", {"scope": {"platform": "vmax", "kind": "fedirector"},
                                        "query": "cpu utilization"})
    assert [one["label"] for one in answer.extras["measures"]] == ["CPU Busy"]


def test_the_whole_offer_keeps_hcp_lun_busy_apart_from_used_capacity_percent(bench):
    _storage(bench)
    answer = bench.run("capabilities", {"scope": {"kind": "volume"}})
    platforms = {(one["label"], tuple(one["platforms"])) for one in answer.extras["measures"]}
    assert ("Capacity Used %", ("3par",)) in platforms and ("Utilization", ("hcp",)) in platforms, platforms


def _used_read(bench, items: list[dict[str, Any]]):
    _storage(bench)
    bench.run("capabilities", {"scope": {"kind": "volume"}})
    used = MeasureRef(ref=bench.store.allocate_ref(bench.ctx, "m"), measure_kind="metric",
                      grain=Grain(class_="storage", platform="3par", kind="volume"), key="capacity_used_percent",
                      family="utilization", unit="percent", label="Capacity Used %", shortcut="%",
                      direction="higher_is_worse", source="ng-metadata",
                      origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    bench.store.put_measure_ref(bench.ctx, used)
    by_key = {"values": "avg", "metric": ["capacity_used_percent"], "scope": {"kind": "volume"}, "start": TODAY_MS,
              "end": SAMPLE_NOW_MS, "ordering": {"direction": "desc", "limit": 15}}
    bench.ng.add("POST", AGGREGATE_PATH, body=by_key, response={"metadata": {
        "total": len(items), "returned": len(items), "interval": 1, "coverage": [
            {"platform": "3par", "key": "capacity_used_percent", "items_count": len(items)}],
        "windows": [{"label": "custom", "start": TODAY_MS // 1000, "end": SAMPLE_NOW_MS // 1000}]}, "items": items})
    outcome = bench.call("read_metrics", {"subject": {"scope": {"kind": "volume"}}, "measure_ref": used.ref,
                                          "period": TODAY, "ordering": {"direction": "desc", "limit": 10}},
                         sentence="top utilized volumes")
    return used, outcome


def test_used_capacity_over_volumes_is_not_read_as_hcp_lun_busy(bench):
    _used_read(bench, [])

    posted: list[dict[str, Any]] = [body for method, path, body in bench.ng.requests
                                    if method == "POST" and path == AGGREGATE_PATH]
    assert posted and all("metric_family" not in body for body in posted), posted
    assert all("lun_utilization" not in (body.get("metric") or []) for body in posted), posted


def test_hcp_lun_busy_is_left_out_whichever_platform_comes_first(bench):
    grains = (("ceph", CEPH), ("hcp", HCP), ("3par", THREEPAR))
    _storage(bench, grains)
    offer = bench.run("capabilities", {"scope": {"kind": "volume"}})
    folded = {one["label"]: one["platforms"] for one in offer.extras["measures"]}
    assert folded["Capacity Used %"] == ["3par", "ceph"] and folded["Utilization"] == ["hcp"], folded
    used = MeasureRef(ref=bench.store.allocate_ref(bench.ctx, "m"), measure_kind="metric",
                      grain=Grain(class_="storage", platform="ceph", kind="volume"), key="used_pct",
                      family="utilization", unit="percent", label="Used %", shortcut="%",
                      direction="higher_is_worse", source="ng-metadata",
                      origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    bench.store.put_measure_ref(bench.ctx, used)
    with suppress(MissingRecording):
        bench.call("read_metrics", {"subject": {"scope": {"kind": "volume"}}, "measure_ref": used.ref,
                                    "period": TODAY, "ordering": {"direction": "desc", "limit": 10}})
    posted = [body for method, path, body in bench.ng.requests if method == "POST" and path == AGGREGATE_PATH]
    assert posted and all("metric_family" not in body and "lun_utilization" not in body["metric"]
                          for body in posted), posted


def _message(bench, used, outcome, sentence: str) -> dict:
    answer = outcome.answer
    env = ComposeEnv(ctx=bench.ctx, store=bench.store, ng=bench.ng, clock=bench.clock, turn_seq=1,
                     catalog=bench.catalog, fresh_results={answer.refs_out.result_ref}, named=[], sentence=sentence)
    draft = {"kind": "ranking", "subject": {"object_refs": [], "selection_ref": answer.refs_out.selection_ref},
             "result_refs": [answer.refs_out.result_ref], "measure_ref": used.ref}
    return build_message(compose_answer([draft], env), thread_id=bench.ctx.thread_id, turn_seq=1,
                         created_at=bench.clock(), trace=[], usage=None, turn_ms=0)


@pytest.mark.parametrize("sentence", ["top utilized volumes", "top volumes by capacity used",
                                      "CPU utilization of host esx1 and the top 10 volumes", "nejvytíženější svazky"])
def test_used_capacity_answering_utilized_says_the_measure_read_and_never_guesses_from_words(bench, sentence):
    # recheck 11 Oct: no note picked by the sentence's words; the answer names the measure it read
    rows = [{"item_id": f"v{n}", "label": f"vol{n}", "hw_type": "3par", "subsystem": "volume", "parent": None,
             "contributed_key": "capacity_used_percent", "unit": "percent", "unit_shortcut": "%", "value": value}
            for n, value in enumerate((91.0, 64.0))]
    used, outcome = _used_read(bench, rows)
    assert outcome.ok, outcome.to_json()

    message = _message(bench, used, outcome, sentence)
    [claim] = message["claims"]
    assert claim["verification"]["passed"] and "Capacity Used %" in claim["text"], claim["text"]
    assert not any("Utilized" in badge["text"] for block in message["blocks"] for badge in block["badges"])
