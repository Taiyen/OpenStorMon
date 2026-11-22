from __future__ import annotations

import re

import pytest

from pyxbotagent.compose.sentences import moment
from pyxbotagent.core import schemas
from pyxbotagent.core.refs import Subject
from pyxbotagent.tools.measure import MAX_SERIES_OBJECTS

FIVE_MINUTES_MS = 300_000
HOUR_MS = 3_600_000
DAY_MS = 24 * HOUR_MS


def _course(world, values: list[float], *, step_ms: int = FIVE_MINUTES_MS, summary: dict | None = None):
    cpu = world.metric()
    host = world.obj("esxi-04", "esx-4", kind="esxi")
    window = world.window()
    points = [[window.from_ + index * step_ms, value] for index, value in enumerate(values)]
    result = world.result("read_series", {"series": [{"item_id": host.item_id, "object_ref": host.ref, "unit": "%",
                                                      "points": points}]},
                          shape="series", window=window, summary=summary or {"bucket_minutes": 5},
                          subject=Subject(object_refs=[host.ref], measure_refs=[cpu.ref]))
    return host, cpu, window, result


def _draft(host, cpu, result, **row) -> dict:
    return {"kind": "value", "subject": {"object_refs": [host.ref], "selection_ref": None},
            "result_refs": [result.ref], "measure_ref": cpu.ref, "row": {"object_ref": host.ref, **row}}


def test_a_course_without_a_statistic_says_its_average_and_peak_above_the_chart(world):
    host, cpu, window, result = _course(world, [20.0, 61.0, 21.0])
    message = world.compose(_draft(host, cpu, result))
    assert [block["type"] for block in message["blocks"]] == ["text", "timeseries"]
    [claim] = message["claims"]
    above, chart = message["blocks"]
    assert above["claim_ids"] == chart["claim_ids"] == [claim["id"]]
    peak_at = window.from_ + FIVE_MINUTES_MS
    assert f"average 34 %, peak 61 % at {moment(peak_at, window.timezone)}." in claim["text"]
    assert above["config"]["markdown"] == claim["text"] and "of esxi-04 today so far (" in claim["text"]
    assert claim["value"]["number"] == 34.0 and claim["values_mode"] == "avg" and claim["at"] is None
    assert claim["source"]["derived"] == {"operation": "mean", "from_result": result.ref}
    assert claim["peak"] == {"value": {"number": 61.0, "unit": "%", "text": "61 %"}, "at": peak_at, "of_step": None}
    assert not schemas.errors(claim, "claim#/$defs/Claim"), schemas.errors(claim, "claim#/$defs/Claim")
    assert chart["config"]["stats"]["avg"]["number"] == 34.0 and chart["config"]["stats"]["peak"]["at"] == peak_at


def test_counterexample_the_latest_sample_asked_for_is_said_alone(world):
    host, cpu, _window, result = _course(world, [20.0, 61.0, 21.0])
    message = world.compose(_draft(host, cpu, result, pick="last"))
    assert [block["type"] for block in message["blocks"]] == ["timeseries"]
    [claim] = message["claims"]
    assert "latest 21 %" in claim["text"] and "peak" not in claim and "average" not in claim["text"]


def test_counterexample_a_peak_asked_for_is_said_alone(world):
    host, cpu, _window, result = _course(world, [20.0, 61.0, 21.0])
    message = world.compose(_draft(host, cpu, result, pick="max"))
    assert [block["type"] for block in message["blocks"]] == ["timeseries"]
    assert "maximum 61 %" in message["claims"][0]["text"]


def test_daily_averages_are_said_as_the_highest_daily_average_never_a_peak(world):
    host, cpu, window, result = _course(world, [30.0, 41.0, 35.0], step_ms=DAY_MS, summary={"bucket_minutes": 1440})
    message = world.compose(_draft(host, cpu, result))
    [claim] = message["claims"]
    day = moment(window.from_ + DAY_MS, window.timezone).rsplit(" ", 1)[0]
    assert f"highest daily average 41 % on {day}." in claim["text"] and " peak " not in claim["text"]
    assert claim["peak"]["of_step"] == "day"
    assert not schemas.errors(claim, "claim#/$defs/Claim")


def test_hourly_averages_over_thirty_days_are_said_as_the_highest_hourly_average_never_a_peak(world):
    # each point is already an hour's average, so its highest is an hourly average, not a peak sample
    host, cpu, window, result = _course(world, [30.0, 53.0, 35.0], step_ms=HOUR_MS, summary={"bucket_minutes": 60})
    message = world.compose(_draft(host, cpu, result))
    [claim] = message["claims"]
    hour = moment(window.from_ + HOUR_MS, window.timezone)
    assert f"highest hourly average 53 % in the hour from {hour}." in claim["text"]
    assert "peak" not in claim["text"] and "maximum" not in claim["text"]
    assert claim["peak"]["of_step"] == "hour" and message["blocks"][-1]["config"]["stats"] is None
    assert not schemas.errors(claim, "claim#/$defs/Claim")
    asked = world.compose(_draft(host, cpu, result, pick="max"))
    assert "highest hourly average 53 %" in asked["claims"][0]["text"]
    assert "maximum" not in asked["claims"][0]["text"]


# mean 84 083 031 528 B (78.3 GiB), peak 125 285 646 336 B
MEMORY_SAMPLES = [43674814054.0, 125285646336.0, 83288634194.0]


def _memory_course(world):
    memory = world.metric("mem_active", label="Memory active", unit="bytes", shortcut="B", kind="esxi")
    host = world.obj("esxi-04", "esx-4", kind="esxi")
    window = world.window()
    points = [[window.from_ + index * FIVE_MINUTES_MS, value] for index, value in enumerate(MEMORY_SAMPLES)]
    result = world.result("read_series", {"series": [{"item_id": host.item_id, "object_ref": host.ref, "unit": "B",
                                                      "points": points}]},
                          shape="series", window=window, summary={"bucket_minutes": 5},
                          subject=Subject(object_refs=[host.ref], measure_refs=[memory.ref]))
    return host, memory, window, result


def test_a_course_in_bytes_is_said_in_gib_and_its_numbers_stay_raw(world):
    host, memory, window, result = _memory_course(world)
    message = world.compose(_draft(host, memory, result))
    assert [block["type"] for block in message["blocks"]] == ["text", "timeseries"]
    [claim] = message["claims"]
    peak_at = window.from_ + FIVE_MINUTES_MS
    assert f"average 78.3 GiB, peak 117 GiB at {moment(peak_at, window.timezone)}." in claim["text"]
    # the text is stepped to GiB for reading; the stored numbers stay in NG's own unit (bytes)
    assert claim["value"] == {"number": 84083031528.0, "unit": "B", "text": "78.3 GiB"}
    assert claim["peak"]["value"] == {"number": 125285646336.0, "unit": "B", "text": "117 GiB"}
    chart = message["blocks"][-1]["config"]
    assert chart["stats"]["peak"]["value"]["text"] == "117 GiB" and chart["stats"]["avg"]["text"] == "78.3 GiB"
    assert chart["stats"]["peak"]["value"]["number"] == 125285646336.0
    assert chart["series"][0]["measure"]["unit_key"] == "bytes" and chart["series"][0]["measure"]["unit"] == "B"
    assert [point[1] for point in chart["series"][0]["points_inline"]] == MEMORY_SAMPLES


# a WAN link's traffic in NG's own bits per second: mean 81 692 423.67 b/s, peak 141 539 762 b/s
WAN_SAMPLES = [55537509.0, 141539762.0, 48000000.0]


def test_a_course_in_bits_per_second_is_said_in_mbps_in_the_sentence_and_the_chart_footer(world):
    wan = world.metric("bits_data_in", label="WAN Data in", unit="bits_per_second", shortcut="b/s",
                       platform="fortigate", kind="physical")
    link = world.obj("wan1", "fgt-1", kind="physical")
    window = world.window()
    points = [[window.from_ + index * FIVE_MINUTES_MS, value] for index, value in enumerate(WAN_SAMPLES)]
    result = world.result("read_series", {"series": [{"item_id": link.item_id, "object_ref": link.ref, "unit": "b/s",
                                                      "points": points}]},
                          shape="series", window=window, summary={"bucket_minutes": 5},
                          subject=Subject(object_refs=[link.ref], measure_refs=[wan.ref]))
    message = world.compose(_draft(link, wan, result))
    [claim] = message["claims"]
    peak_at = window.from_ + FIVE_MINUTES_MS
    assert f"average 81.7 Mb/s, peak 142 Mb/s at {moment(peak_at, window.timezone)}." in claim["text"]
    assert claim["value"] == {"number": pytest.approx(81692423.67), "unit": "b/s", "text": "81.7 Mb/s"}
    stats = message["blocks"][-1]["config"]["stats"]
    footer = [stats["peak"]["value"]["text"], stats["min"]["value"]["text"], stats["avg"]["text"], stats["last"]["text"]]
    assert footer == ["142 Mb/s", "48 Mb/s", "81.7 Mb/s", "48 Mb/s"]
    assert message["blocks"][-1]["config"]["series"][0]["measure"]["unit_key"] == "bits_per_second"
    # the stored numbers stay NG's raw bits; no raw count of bits is ever said
    assert stats["peak"]["value"]["number"] == 141539762.0
    assert not any(re.search(r"\d{4,} b/s", said) for said in [claim["text"], *footer])


def test_counterexample_a_course_in_percent_is_said_as_before(world):
    host, cpu, _window, result = _course(world, [20.0, 61.0, 21.0])
    [claim] = world.compose(_draft(host, cpu, result))["claims"]
    assert "average 34 %, peak 61 % at " in claim["text"] and "GiB" not in claim["text"]


# two of these five hosts share one name; only their parent tells them apart
HOSTS = [("esxi-03.production.lab.local", "SIM - vmware - 3"), ("esxi-01.production.lab.local", "SIM - vmware"),
         ("esxi-03.production.lab.local", "SIM - vmware"), ("esxi-02.production.lab.local", "SIM - vmware"),
         ("esxi-04.dr.lab.local", "SIM - vmware")]


def _courses(world, hosts, **row):
    cpu = world.metric(kind="esxi")
    window = world.window()
    objects, series = [], []
    for index, (name, parent) in enumerate(hosts):
        host = world.obj(name, f"esx-{index}", kind="esxi")
        objects.append(host)
        points = [[window.from_ + step * FIVE_MINUTES_MS, float(10 + index + step)] for step in range(3)]
        series.append({"item_id": host.item_id, "object_ref": host.ref, "name": name, "platform": "vmware",
                       "kind": "esxi", "unit": "%", "parent": parent, "points": points})
    result = world.result("read_series", {"series": series}, shape="series", window=window,
                          summary={"bucket_minutes": 5},
                          subject=Subject(object_refs=[one.ref for one in objects], measure_refs=[cpu.ref]))
    drafts = [_draft(host, cpu, result, **row) for host in objects]
    return objects, window, world.compose(*drafts)


def test_a_course_over_five_hosts_is_one_sentence_a_table_and_one_chart(world):
    objects, window, message = _courses(world, HOSTS)
    assert [block["type"] for block in message["blocks"]] == ["text", "table", "timeseries"]
    text, table, chart = message["blocks"]
    claim_ids = [claim["id"] for claim in message["claims"]]
    assert text["claim_ids"] == table["claim_ids"] == chart["claim_ids"] == claim_ids
    said = text["config"]["markdown"]
    # the window is said once, and how many objects the chart holds, by NG's label of their kind
    assert said.count("today so far (") == 1 and said.startswith("CPU usage of 5 ESXis today so far (")
    assert said.endswith(").") and "average" not in said and "first 5" not in said
    config = table["config"]
    assert [column["key"] for column in config["columns"]] == ["subject", "average", "highest", "when"]
    assert config["total_rows"] == 5 and len(config["rows_inline"]) == 5 and config["shown_first"] == 5
    subjects = [row[0] for row in config["rows_inline"]]
    assert [one["item_id"] for one in subjects] == [one.item_id for one in objects]
    assert subjects[0]["text"] == "esxi-03.production.lab.local on SIM - vmware - 3"
    assert subjects[2]["text"] == "esxi-03.production.lab.local on SIM - vmware"
    assert subjects[1]["text"] == "esxi-01.production.lab.local"
    labels = [one["label"] for one in chart["config"]["series"]]
    assert labels == [one["text"] for one in subjects]
    assert not [one for one in chart["config"]["series"] if one.get("hidden")]
    first = message["claims"][0]
    assert config["rows_inline"][0][1] == first["value"]["number"]
    assert config["rows_inline"][0][2] == first["peak"]["value"]["number"]
    assert config["rows_inline"][0][3]["time"] == first["peak"]["at"]


def test_a_course_over_twelve_objects_shows_five_series_and_says_the_rest_are_in_the_legend(world):
    hosts = [(f"esxi-{number:02d}.lab.local", "SIM - vmware") for number in range(12)]
    _objects, _window, message = _courses(world, hosts)
    text, table, chart = message["blocks"]
    assert table["config"]["total_rows"] == 12 and len(table["config"]["rows_inline"]) == 12
    assert table["config"]["shown_first"] == 5
    hidden = [bool(one.get("hidden")) for one in chart["config"]["series"]]
    assert hidden == [False] * 5 + [True] * 7
    assert text["config"]["markdown"].startswith("CPU usage of 12 ESXis today so far (")
    assert text["config"]["markdown"].endswith(
        "). The chart shows the first 5 series; the rest can be switched on in its legend.")


@pytest.mark.parametrize("count", [21, 25, MAX_SERIES_OBJECTS])
def test_a_course_over_more_objects_than_a_page_of_rows_has_a_row_for_every_object(world, count):
    # the table's rows are the claims themselves, not a stored page, so it never needs to page
    hosts = [(f"esxi-{number:02d}.lab.local", "SIM - vmware") for number in range(count)]
    objects, _window, message = _courses(world, hosts)
    text, table, chart = message["blocks"]
    config = table["config"]
    assert config["total_rows"] == count and len(config["rows_inline"]) == count and config["shown_first"] == 5
    assert [row[0]["item_id"] for row in config["rows_inline"]] == [one.item_id for one in objects]
    assert [one["subject"]["item_id"] for one in chart["config"]["series"]] == [one.item_id for one in objects]
    assert text["config"]["markdown"].startswith(f"CPU usage of {count} ESXis today so far (")
    assert "). The chart shows the first 5 series" in text["config"]["markdown"]


def test_counterexample_a_table_of_stored_rows_still_holds_one_page_inline(world):
    # without shown_first this is an ordinary paged table, so the page-size bound still applies
    _objects, _window, message = _courses(world, [(f"esxi-{number:02d}.lab.local", "SIM - vmware")
                                                  for number in range(21)])
    table = dict(message["blocks"][1])
    paged = {key: value for key, value in table["config"].items() if key != "shown_first"}
    assert schemas.errors({**message, "blocks": [{**table, "config": paged}]}, "message")
    assert not schemas.errors({**message, "blocks": [{**table, "config": {**paged, "rows_inline":
                                                                          paged["rows_inline"][:20]}}]}, "message")


def test_counterexample_samples_picked_of_a_course_draw_every_series(world):
    # no sentence sits above a chart-only answer to say a series was switched off, so none is
    hosts = [(f"esxi-{number:02d}.lab.local", "SIM - vmware") for number in range(7)]
    _objects, _window, message = _courses(world, hosts, pick="max")
    assert [block["type"] for block in message["blocks"]] == ["timeseries"]
    [chart] = message["blocks"]
    assert len(chart["config"]["series"]) == 7
    assert not [one for one in chart["config"]["series"] if one.get("hidden")]


def test_counterexample_one_object_keeps_its_sentence_and_its_chart_with_stats(world):
    _objects, window, message = _courses(world, HOSTS[:1])
    assert [block["type"] for block in message["blocks"]] == ["text", "timeseries"]
    text, chart = message["blocks"]
    assert "average" in text["config"]["markdown"] and chart["config"]["stats"] is not None
    assert chart["config"]["series"][0]["label"] == "esxi-03.production.lab.local"
    assert "hidden" not in chart["config"]["series"][0] and "shown_first" not in chart["config"]


def test_counterexample_five_values_stay_five_value_cards(world):
    cpu = world.metric(kind="esxi")
    window = world.window()
    hosts = [world.obj(name, f"esx-{index}", kind="esxi", parent=parent) for index, (name, parent) in enumerate(HOSTS)]
    rows = [{"item_id": host.item_id, "object_ref": host.ref, "name": host.name, "platform": "vmware",
             "kind": "esxi", "unit": "%", "value": 40.0 + index} for index, host in enumerate(hosts)]
    read = world.result("read_metrics", {"rows": rows}, window=window, values_mode="avg", rows=len(rows),
                        subject=Subject(object_refs=[host.ref for host in hosts], measure_refs=[cpu.ref]))
    message = world.compose(*[{"kind": "value", "subject": {"object_refs": [host.ref]}, "result_refs": [read.ref],
                               "measure_ref": cpu.ref, "row": {"object_ref": host.ref}} for host in hosts])
    assert [block["type"] for block in message["blocks"]] == ["value"] * 5
