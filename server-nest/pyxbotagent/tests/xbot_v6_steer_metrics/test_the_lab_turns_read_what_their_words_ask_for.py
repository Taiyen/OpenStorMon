"""Lab turns the offer now steers, replayed with the call the offer names (scripted model, real tools): the pools
ranked by peak are ranked by their maximum, not the average of a Peak measure (power-os-1409, turn b467eb3d); the
change of a datastore's free space within 7 days compares the window's last day with its first (vmware-2722, turn
8f8643a0 read the week before and had nothing to compare); a lost connection in the past is the outages NG recorded,
not the state now (database-0953, turn 8ade78bd)."""

from __future__ import annotations

from typing import Any

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.tools.measure import AGGREGATE_PATH
from tests.xbot_v6_steer_metrics.conftest import DAY, NOW, PEAK_KEY, answers, offered, outage


def _compose(*claims: dict[str, Any]):
    def step(request: dict[str, Any]) -> dict[str, Any]:
        result = answers(request)[-1]["refs_out"]["result_ref"]
        return tool_calls(("compose_answer", {"claims": [{**one, "result_refs": [result]} for one in claims],
                                              "language": "en"}))
    return step


def _posted(fake_ng, path: str) -> list[dict[str, Any]]:
    return [payload for method, called, payload in fake_ng.requests if method == "POST" and called == path]


def test_pools_ranked_by_peak_utilization_are_ranked_by_their_maximum(turn, held, fake_ng):
    peak = held["measure"](PEAK_KEY, "CPU Phys % (Peak)", "percent", platform="power", kind="pool",
                           phrase="utilization")
    read = {"subject": {"scope": {"kind": "pool", "platform": "power"}}, "measure_ref": peak,
            "period": {"kind": "calendar", "calendar": "this_week"}, "values": "max",
            "ordering": {"direction": "desc", "limit": 10}}

    message, model = turn("rank the shared processor pools across all frames by peak utilization this week",
                          [tool_calls(("read_metrics", read)), _compose({"kind": "ranking", "top_n": 6})])

    offer = offered(model.requests[0], "read_metrics")
    assert "(avg, max for 'peak', or last)" in offer["description"]
    assert "in a ranking too and whatever the measure's label" in offer["parameters"]["properties"]["values"][
        "description"]
    [body] = _posted(fake_ng, AGGREGATE_PATH)
    assert body["values"] == "max" and body["metric"] == [PEAK_KEY]
    [claim] = message["claims"]
    assert claim["kind"] == "ranking" and claim["verification"]["passed"], claim
    text = claim["text"]
    # the frame's own peak leads, not the pool with the highest average of the Peak measure
    assert text.index("1. DefaultPool") < text.index("93") < text.index("2. SharedPool-2-1")
    assert "maximum" in text.lower() and "average" not in text.lower()


def test_the_change_of_free_space_within_seven_days_compares_its_last_day_with_its_first(turn, held, fake_ng):
    datastore = held["object"]("ds-1", "vmfs-prod-01", class_="virtualization", platform="vmware", kind="datastore")
    free = held["measure"]("capacity_free", "Free", "bytes", platform="vmware", kind="datastore", phrase="free space")
    read = {"subject": {"object_ref": datastore}, "measure_ref": free, "period": {"kind": "rolling",
                                                                                  "rolling": "lastWeek"},
            "compare_period": {"kind": "start_to_end"}}

    message, model = turn("how did the free space of vmfs-prod-01 change over the last 7 days?",
                          [tool_calls(("read_metrics", read)),
                           _compose({"kind": "comparison", "row": {"object_ref": datastore}})])

    assert ("Growth or change within the period ('how fast', 'grew most'): start_to_end, ordering by change_per_day "
            "or change.") in offered(model.requests[0], "read_metrics")["description"]
    [body] = _posted(fake_ng, AGGREGATE_PATH)
    later, earlier = body["windows"]
    # both days lie inside the 7 days asked: the last 24 hours against the first 24 hours
    assert later["end"] == NOW // 1000 and earlier["start"] == (NOW - 7 * DAY) // 1000
    assert later["end"] - later["start"] == earlier["end"] - earlier["start"] == DAY // 1000
    [claim] = message["claims"]
    assert claim["kind"] == "comparison" and claim["verification"]["passed"], claim
    assert "812 GiB" in claim["text"] and "655 GiB" in claim["text"] and "157 GiB" in claim["text"]
    assert "vmfs-prod-01" in claim["text"]


def test_a_lost_connection_asked_in_the_past_is_read_as_the_outages_ng_recorded(turn, held, lab, fake_ng):
    cluster = held["object"]("pg-1", "pg-prod-01.corp.local", class_="database", platform="postgres",
                             kind="cluster")
    lab.outages.append(outage(NOW - 3 * DAY, NOW - 3 * DAY + 20 * 60_000))

    message, model = turn("did pg-prod-01.corp.local lose connection to monitoring recently?",
                          [tool_calls(("data_status", {"object_refs": [cluster], "op": "outages"})),
                           _compose({"kind": "count"})])

    assert "the past ('did it lose connection', 'outages')" in offered(model.requests[0], "data_status")["description"]
    [body] = _posted(fake_ng, "data_status")
    assert body["item_ids"] == ["pg-1"] and body["start"] == NOW - 30 * DAY and body["end"] == NOW
    [claim] = message["claims"]
    assert claim["verification"]["passed"] and claim["count"] == 1, claim
    assert "1 connection and data outage" in claim["text"] and "the last 30 days" in claim["text"]
