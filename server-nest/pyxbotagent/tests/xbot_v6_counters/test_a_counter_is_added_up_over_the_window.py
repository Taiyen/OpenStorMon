"""values sum: how many over a window is added up in code from the rows NG keeps, when NG's metadata says the metric
adds up over time (rollup sum); a metric NG averages is refused with why, before anything is read; one NG says
nothing of is refused, never added up as a sum of samples."""

from __future__ import annotations

from datetime import datetime, timezone

from pyxbotagent.core.parts import SET_NOTE
from pyxbotagent.tools.measure import SERIES_PATH

TODAY = {"kind": "calendar", "calendar": "today"}


def rows(*values: float | None, start: str = "2026-09-23T22:00:00Z", minutes: int = 5) -> dict[str, float | None]:
    first = datetime.fromisoformat(start.replace("Z", "+00:00")).timestamp()
    return {datetime.fromtimestamp(first + index * minutes * 60, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z"):
            value for index, value in enumerate(values)}


def series(fake_ng, item_id: str, name: str, points: dict) -> None:
    fake_ng.add("POST", SERIES_PATH, body={"uuids": [item_id], "metric": ["ips_hits"], "start": 1790200800,
                                           "end": 1790236800, "overrideInterval": 5, "format": "json"},
                response={"metadata": {}, "items": [{"item_id": item_id, "label": name, "timeseries": points}]})


def test_how_many_today_adds_up_the_rows_of_a_counter_ng_adds_up(estate, fake_ng, put_object, put_metric, run,
                                                                  stored):
    fw = put_object("fw-1", "edge-fw", "fwall", "inspection")
    hits = put_metric("ips_hits", "IPS hits", "fwall", "inspection")
    series(fake_ng, "fw-1", "edge-fw", rows(*([3.0] * 100 + [None] + [2.0] * 19)))
    outcome = run("read_metrics", {"subject": {"object_ref": fw}, "measure_ref": hits, "period": TODAY,
                                   "values": "sum"}, sentence="how many ips hits today")
    assert outcome.ok, outcome.refusal
    answer = outcome.answer
    [row] = answer.rows
    assert row["value"] == 338.0 and row["object_ref"] == fw
    assert "119 of 120 rows of 5 minutes" in row["rows"]
    result, data = stored(answer.refs_out.result_ref)
    assert result.values_mode == "sum" and data["rows"][0]["value"] == 338.0
    assert "adds up" in answer.summary["total"]["said"] and SET_NOTE not in answer.summary


def test_a_level_ng_averages_is_refused_with_why_before_any_read(estate, fake_ng, put_object, put_metric, run):
    server = put_object("bk-1", "bk-main", "vbackup", "device")
    failed = put_metric("jobs_failed", "Failed jobs", "vbackup", "device")
    outcome = run("read_metrics", {"subject": {"object_ref": server}, "measure_ref": failed,
                                   "period": {"kind": "rolling", "rolling": "lastMonth"}, "values": "sum"},
                  sentence="how many backup jobs failed in the last 30 days?")
    assert not outcome.ok and outcome.refusal.code == "unsupported"
    assert "averages its samples" in outcome.refusal.message
    assert outcome.refusal.detail["why"] == "not_added_over_time"
    assert estate.asked(SERIES_PATH) == []


def test_a_metric_ng_says_nothing_of_is_not_added_up(estate, fake_ng, put_object, put_metric, run):
    # summing a level's samples would invent a total, so a metric NG states no rollup of is refused, unread
    fw = put_object("fw-1", "edge-fw", "fwall", "inspection")
    virus = put_metric("virus_hits", "Virus hits", "fwall", "inspection")
    outcome = run("read_metrics", {"subject": {"object_ref": fw}, "measure_ref": virus, "period": TODAY,
                                   "values": "sum"}, sentence="how many virus hits today")
    assert outcome.refusal is not None and outcome.refusal.code == "unsupported", outcome
    assert outcome.refusal.detail["why"] == "not_added_over_time"
    assert not any(call.path == SERIES_PATH for call in outcome.ng_calls)
