"""The peak question over a day ('any VMs with CPU% > 90% over the last 24 hours') asks NG once for each object's
peak; when NG does not answer in time the answer says so and never that no object crossed the line, and the same
question is not asked again in another form within the turn."""

from __future__ import annotations

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.testing import SAMPLE_NOW_MS, turn_world
from pyxbotagent.tools import measure
from pyxbotagent.tools.registry import Registry

SENTENCE = "Are there any VMs with CPU% > 90% over the last 24 hours?"
LAST_DAY = {"kind": "rolling", "rolling": "lastDay"}
TIMEOUT = {"status": None, "kind": "timeout"}
DAY_MS = 24 * 3_600_000


def _peak_body(kit_m, platform, key):
    start, end = kit_m.window(LAST_DAY)
    return {"values": "max", "metric": [key], "scope": {"kind": "vm", "platforms": [platform]}, "start": start,
            "end": end, "metricFilter": {"metric": key, "operator": "gt", "value": 90, "statistic": "max"}}


@pytest.mark.parametrize("platform, key", [("vmware", "cpu_utilization_percent"),
                                           ("nutanix", "cpu_utilization_percent")])
def test_a_timeout_is_a_timeout_and_the_question_is_not_asked_again_in_another_form(kit_m, platform, key):
    measure_ref = kit_m.metric(platform, "vm", key, "CPU Usage %")
    kit_m.aggregate(_peak_body(kit_m, platform, key), [], platform=platform, key=key, count=0, error=TIMEOUT)
    args = {"subject": {"scope": {"platform": platform, "kind": "vm"}}, "measure_ref": measure_ref,
            "period": LAST_DAY, "filter": {"op": "gt", "value": 90}}

    tctx = kit_m.tctx(SENTENCE)  # one turn
    outcome = kit_m.read(SENTENCE, args, tctx=tctx)

    assert outcome.refusal_code == "timeout"
    # the average in its place would be another question, and NG is not asked it in this turn either
    again = kit_m.read(SENTENCE, {**args, "values": "avg"}, tctx=tctx)
    assert not again.ok and again.refusal.detail.get("final_for_this_turn") is True
    assert len(kit_m.ng.requests) == 1


@pytest.fixture
def world():
    """The stand-in world with the real read_metrics, so the read asks the recorded NG."""
    one = turn_world.World()
    one.registry = Registry()
    one.registry.tool("read_metrics")(measure.read_metrics)
    return one


def test_a_turn_whose_read_timed_out_says_it_could_not_be_read_never_none(turn, store, ctx, fake_ng, kit):
    cpu = kit.seed_cpu(store, ctx)
    fake_ng.add("POST", "exporter/timeseries/aggregate", error=TIMEOUT, body={
        "values": "max", "metric": ["cpu_util"], "scope": {"kind": "vm", "platforms": ["vmware"]},
        "start": SAMPLE_NOW_MS - DAY_MS, "end": SAMPLE_NOW_MS,
        "metricFilter": {"metric": "cpu_util", "operator": "gt", "value": 90, "statistic": "max"}})
    read = ("read_metrics", {"subject": {"scope": {"platform": "vmware", "kind": "vm"}}, "measure_ref": cpu,
                             "period": LAST_DAY, "filter": {"op": "gt", "value": 90}})
    none_passed = {"kind": "none_passed", "subject": {"object_refs": [], "selection_ref": None},
                   "result_refs": ["r_1"]}
    unavailable = {"kind": "unavailable", "result_refs": [], "unavailable_reason": "timeout"}

    message, _model = turn(SENTENCE, [tool_calls(read), tool_calls(("compose_answer", {"claims": [none_passed]})),
                                      tool_calls(("compose_answer", {"claims": [unavailable]}))])

    sent = [body for _method, path, body in fake_ng.requests if path == "exporter/timeseries/aggregate"]
    assert sent and sent[0]["metricFilter"] == {"metric": "cpu_util", "operator": "gt", "value": 90,
                                                "statistic": "max"}
    # the draft of "none passed" over a read that never came back is not said; the timeout is
    [claim] = message["claims"]
    assert (claim["kind"], claim["reason_code"], claim["tool"]) == ("unavailable", "timeout", "read_metrics")
    assert claim["verification"]["passed"]
