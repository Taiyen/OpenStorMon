"""What a person reads is readable: a print that hides a value (0 kW for 6.1 W) gives way to the recorded number, a
count is said whole, a flat line names no peak, a measure goes by NG's own name, a time of another year says its year
and an answer's times say their zone once, and measures NG draws on one chart of its page are one chart."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any

import pytest

from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.compose import measure_name
from pyxbotagent.compose.display import column
from pyxbotagent.compose.names import asked_otherwise
from pyxbotagent.compose.sentences import moment, spoken, spoken_pair, times_of, window_bounds
from pyxbotagent.compose.tables import page_of
from pyxbotagent.core import schemas
from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import Column, MeasureOrigin, MeasureRef, PageChart, Subject
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, tool_ctx
from pyxbotagent.tools import identity
from pyxbotagent.tools.identity import measure_offer
from pyxbotagent.tools.registry import REGISTRY, load_tool_modules

HOUR_MS = 3_600_000
PRAGUE = "Europe/Prague"
ZONE_NOTE = "Times are in Europe/Prague, the time zone set in your user profile."
#: 2024-01-01 00:00 UTC, an event time NG keeps in seconds.
NEW_YEAR_2024_S = 1_704_067_200


def _ms(*when: int) -> int:
    return int(datetime(*when, tzinfo=timezone.utc).timestamp() * 1000)


def _measure(world, key: str, label: str | None, *, unit: str | None = "percent", shortcut: str | None = "%",
             platform: str = "vmware", kind: str = "vm", long_label: str | None = None, phrase: str | None = None,
             chart: PageChart | None = None, precision: int | None = None) -> MeasureRef:
    made = MeasureRef(ref=world.store.allocate_ref(world.ctx, "m"), measure_kind="metric",
                      grain=Grain(platform=platform, kind=kind), key=key, unit=unit, shortcut=shortcut, label=label,
                      long_label=long_label, precision=precision, source="ng-metadata",
                      origin=MeasureOrigin(turn_seq=1, how="capabilities", phrase=phrase, page_chart=chart))
    world.store.put_measure_ref(world.ctx, made)
    return made


def _hourly(world, objects: list, measure: MeasureRef, values: list[float], *, unit: str | None):
    """A course of hourly averages ending at the window's end, one series per object."""
    window = world.window()
    series = [{"item_id": one.item_id, "object_ref": one.ref, "unit": unit,
               "points": [[window.to - (len(values) - index) * HOUR_MS, value] for index, value in
                          enumerate(values)]} for one in objects]
    return world.result("read_series", {"series": series}, shape="series", window=window,
                        summary={"bucket_minutes": 60},
                        subject=Subject(object_refs=[one.ref for one in objects], measure_refs=[measure.ref]))


def _course(objects: list, measure: MeasureRef, result) -> dict[str, Any]:
    return {"kind": "value", "subject": {"object_refs": [one.ref for one in objects], "selection_ref": None},
            "result_refs": [result.ref], "measure_ref": measure.ref, "row": {}}


def _notes(message: dict[str, Any]) -> list[str]:
    return [badge["text"] for block in message["blocks"] for badge in block["badges"] if badge["kind"] == "note"]


@pytest.fixture
def cold_cache(clock):
    """A cache of NG's metadata of this test's own, so what a tool reads here never reaches another test."""
    identity.use_metadata_cache(NgMetadataCache(clock=clock))
    yield
    identity.use_metadata_cache(None)


# ----------------------------------------------------------------------------- a print that hides the value

class _Ng:
    """An NG double answering every read with one recorded answer."""

    def __init__(self, answer):
        self.answer = answer

    def get(self, path, params=None, *, timeout_s=None):
        if path == "architecture/classes":
            return []
        raise AssertionError(f"no GET expected: {path}")

    def post(self, path, body=None, *, timeout_s=None):
        return self.answer

    def take_calls(self):
        return []


#: (platform, kind, key, label, recorded values in W, NG's print of each)
PRINTS = [("fortiswitch", "physical", "poe_power", "PoE Power", [6.1, 5.9, 4.2],
           [{"value": 0, "unit": "kW"}] * 3, ["6.1 W", "5.9 W", "4.2 W"]),
          ("vmware", "esxi", "power", "Power", [450.0, 300.0, 120.0],
           [{"value": 0.45, "unit": "kW"}, {"value": 0.3, "unit": "kW"}, {"value": 0.12, "unit": "kW"}],
           ["450 W", "300 W", "120 W"])]


@pytest.mark.parametrize("platform, kind, key, label, values, prints, said", PRINTS)
def test_a_ranking_says_the_recorded_watts_where_ngs_print_hides_them(world, catalog, clock, cold_cache, platform,
                                                                      kind, key, label, values, prints, said):
    load_tool_modules()
    ports = [world.obj(f"port{n}", f"{kind}-{n}", platform=platform, kind=kind, class_="lan") for n in range(3)]
    power = _measure(world, key, label, unit="watt", shortcut="W", platform=platform, kind=kind)
    start = SAMPLE_NOW_MS - HOUR_MS
    ng = _Ng({"metadata": {"coverage": [{"platform": platform, "key": key, "items_count": 3}],
                           "windows": [{"start": start // 1000, "end": SAMPLE_NOW_MS // 1000}]},
              "items": [{"item_id": one.item_id, "label": one.name, "hw_type": platform, "subsystem": kind,
                         "contributed_key": key, "unit": "watt", "unit_shortcut": "W", "value": value,
                         "display": shown} for one, value, shown in zip(ports, values, prints)]})
    tctx = tool_ctx(call=world.ctx, sentence="which 3 ports draw the most power", catalog=catalog, clock=clock)
    outcome = REGISTRY.call("read_metrics", tctx, world.store, ng,
                            {"subject": {"object_refs": [one.ref for one in ports]}, "measure_ref": power.ref,
                             "period": {"kind": "rolling", "rolling": "lastHour"},
                             "ordering": {"direction": "desc", "limit": 3}})
    assert outcome.ok, outcome.to_json()
    assert [row["text"] for row in outcome.answer.rows] == said
    world.fresh.add(outcome.answer.refs_out.result_ref)
    message = world.compose({"kind": "ranking", "result_refs": [outcome.answer.refs_out.result_ref], "top_n": 3})
    [claim] = message["claims"]
    assert claim["verification"]["passed"] and all(one in claim["text"] for one in said)
    assert "kW" not in json.dumps(message)


# ----------------------------------------------------------------------------- counts

def test_a_count_ng_declares_whole_is_said_whole():
    assert spoken(1.05, "count", precision=0) == "about 1"
    assert spoken(3.67, "count", precision=0) == "about 4"
    assert spoken(0.3, "count", precision=0) == "under 1"
    assert spoken(3, "count", precision=0) == "3"
    assert spoken(17.1, None, unit_key="jobs", precision=0) == "about 17"
    assert spoken(2.5, "count", exact=True, precision=0) == "2.5"   # a range's edge or a change keeps its digits


def test_counterexample_a_count_ng_keeps_decimals_of_keeps_its_digits():
    assert spoken(0.45, "count", precision=2) == "0.45"          # load average
    assert spoken(1.37, "count", precision=1) == "1.37"
    assert spoken(0.45, "count") == "0.45"                       # no precision stated
    assert spoken(43.58, None, unit_key="quantity") == "43.6"    # a rate per second NG keeps as a quantity


def test_counterexample_a_unit_that_is_no_count_keeps_its_decimals():
    assert spoken(1.05, "ms") == "1.05 ms"
    assert spoken(0.1, "IOPS") == "0.1 IOPS"
    assert spoken(3.67, "%") == "3.67 %"


def test_two_counts_that_read_alike_are_still_told_apart():
    first, second = spoken_pair(43.58, 43.61, "count")
    assert first != second


def test_a_column_of_counts_prints_no_unit():
    assert column("average", "Average", kind="number", unit="count", unit_key="jobs")["unit"] is None
    assert column("average", "Average", kind="number", unit=None, unit_key="quantity")["unit"] is None
    assert column("average", "Average", kind="number", unit="ms", unit_key="millisecond")["unit"] == "ms"


@pytest.mark.parametrize("platform, kind, key", [("veeambr", "job", "jobs_fail"), ("commvault", "client", "jobs_fail")])
def test_a_course_of_counts_says_them_whole_and_its_table_prints_no_unit(world, platform, kind, key):
    jobs = [world.obj(name, f"{kind}-{name}", platform=platform, kind=kind, class_="backup")
            for name in ("backup-a", "backup-b")]
    failed = _measure(world, key, "Failed", unit="jobs", shortcut="count", platform=platform, kind=kind, precision=0)
    result = _hourly(world, jobs, failed, [1.0, 3.67, 0.5, 1.0], unit="count")
    message = world.compose(_course(jobs, failed, result))
    assert all("about" in claim["text"] and "count" not in claim["text"] for claim in message["claims"])
    [table] = [block for block in message["blocks"] if block["type"] == "table"]
    assert [one["unit"] for one in table["config"]["columns"] if one["kind"] == "number"] == [None, None]


@pytest.mark.parametrize("platform, kind, precision", [("linux", "host", 2), ("oraclevm", "server", 1)])
def test_counterexample_a_course_of_load_keeps_its_decimals(world, platform, kind, precision):
    host = world.obj("app01", f"{kind}-1", platform=platform, kind=kind, class_="os")
    load = _measure(world, "load", "Load Average", unit="count", shortcut="count", platform=platform, kind=kind,
                    precision=precision)
    [claim] = world.compose(_course([host], load, _hourly(world, [host], load, [0.1, 0.45, 0.9], unit="count")))[
        "claims"]
    assert "average 0.48" in claim["text"] and "average 0.9 in the hour" in claim["text"]
    assert not any(word in claim["text"] for word in ("under 1", "about", "stayed at", "count"))


#: (platform, kind, key, label, unit, NG's precision, recorded values, NG's print of each, said)
COUNT_ROWS = [("linux", "host", "load", "Load Average", "count", 2, [1.37, 0.45, 0.12],
               [{"value": 1.37, "unit": "count"}, {"value": 0.45, "unit": "count"}, {"value": 0.12, "unit": "count"}],
               ["1.37", "0.45", "0.12"]),
              ("oraclevm", "server", "load", "Load Average", "count", 1, [1.37, 0.45, 0.12],
               [{"value": 1.4, "unit": "count"}, {"value": 0.5, "unit": "count"}, {"value": 0.1, "unit": "count"}],
               ["1.4", "0.5", "0.1"]),
              ("sqlserver", "database", "Transactionssec", "Transactions/sec", "quantity", None, [12.84, 3.3, 0.45],
               [None, None, None], ["12.8", "3.3", "0.45"]),
              # whole: NG's print is kept, and a value it prints as 0 is said as under 1
              ("veeambr", "job", "jobs_fail", "Failed", "jobs", 0, [2.6, 1.0, 0.3],
               [{"value": 3, "unit": "count"}, {"value": 1, "unit": "count"}, {"value": 0, "unit": "count"}],
               ["3", "1", "under 1"])]


@pytest.mark.parametrize("platform, kind, key, label, unit, precision, values, prints, said", COUNT_ROWS)
def test_a_ranking_of_a_count_says_ngs_print_and_whole_only_what_ng_declares_whole(
        world, catalog, clock, cold_cache, platform, kind, key, label, unit, precision, values, prints, said):
    load_tool_modules()
    hosts = [world.obj(f"app{n}", f"{kind}-{n}", platform=platform, kind=kind, class_="os") for n in range(3)]
    measure = _measure(world, key, label, unit=unit, shortcut="count" if unit != "quantity" else None,
                       platform=platform, kind=kind, precision=precision)
    ng = _Ng({"metadata": {"coverage": [{"platform": platform, "key": key, "items_count": 3}],
                           "windows": [{"start": (SAMPLE_NOW_MS - HOUR_MS) // 1000, "end": SAMPLE_NOW_MS // 1000}]},
              "items": [{"item_id": one.item_id, "label": one.name, "hw_type": platform, "subsystem": kind,
                         "contributed_key": key, "unit": unit, "value": value,
                         **({"unit_shortcut": "count", "display": shown} if shown else {})}
                        for one, value, shown in zip(hosts, values, prints)]})
    tctx = tool_ctx(call=world.ctx, sentence="which 3 are the highest", catalog=catalog, clock=clock)
    outcome = REGISTRY.call("read_metrics", tctx, world.store, ng,
                            {"subject": {"object_refs": [one.ref for one in hosts]}, "measure_ref": measure.ref,
                             "period": {"kind": "rolling", "rolling": "lastHour"},
                             "ordering": {"direction": "desc", "limit": 3}})
    assert outcome.ok, outcome.to_json()
    assert [row["text"] for row in outcome.answer.rows] == said
    world.fresh.add(outcome.answer.refs_out.result_ref)
    message = world.compose({"kind": "ranking", "result_refs": [outcome.answer.refs_out.result_ref], "top_n": 3})
    [claim] = message["claims"]
    assert claim["verification"]["passed"] and all(one in claim["text"] for one in said)
    assert "about" not in claim["text"] and " count" not in claim["text"]
    if precision != 0:
        assert "under 1" not in claim["text"]


# ----------------------------------------------------------------------------- flat lines

@pytest.mark.parametrize("values, unit, key, label, said", [
    ([3.0, 3.0, 3.0, 3.0], "count", "drives_with_cartridge", "Used Drives", "stayed at 3."),
    ([99.97, 99.998, 99.99, 99.98], "%", "availability", "Availability", "stayed at 100 %."),
])
def test_a_flat_line_is_said_as_staying_at_its_value(world, values, unit, key, label, said):
    library = world.obj("qasar", "lib-1", platform="tape", kind="library", class_="backup")
    measure = _measure(world, key, label, unit="count" if unit == "count" else "percent", shortcut=unit,
                       platform="tape", kind="library")
    result = _hourly(world, [library], measure, values, unit=unit)
    [claim] = world.compose(_course([library], measure, result))["claims"]
    assert f"Europe/Prague): {said}" in claim["text"] and "highest" not in claim["text"]
    # the claim keeps its numbers for the table and the checks
    assert claim["peak"]["value"]["number"] == max(values)


def test_counterexample_a_line_that_moves_keeps_its_average_and_highest(world):
    host = world.obj("esxi-04", "esx-4", kind="esxi")
    cpu = _measure(world, "cpu_usage_proc", "Usage", kind="esxi")
    result = _hourly(world, [host], cpu, [20.0, 61.0, 21.0], unit="%")
    [claim] = world.compose(_course([host], cpu, result))["claims"]
    assert "average 34 %, highest hourly average 61 % in the hour from" in claim["text"]
    assert "stayed at" not in claim["text"]


def test_counterexample_a_whole_count_that_moves_below_one_is_not_flat(world):
    job = world.obj("backup-a", "job-a", platform="veeambr", kind="job", class_="backup")
    failed = _measure(world, "jobs_fail", "Failed", unit="jobs", shortcut="count", platform="veeambr", kind="job",
                      precision=0)
    result = _hourly(world, [job], failed, [0.3, 0.5, 0.4], unit="count")
    [claim] = world.compose(_course([job], failed, result))["claims"]
    assert "under 1" in claim["text"] and "stayed at" not in claim["text"]


# ----------------------------------------------------------------------------- measure names

def _named(key: str, label: str | None, long_label: str | None = None, phrase: str | None = None) -> MeasureRef:
    return MeasureRef(ref="m_1", measure_kind="metric", grain=Grain(platform="storwize", kind="volume"), key=key,
                      unit="ms", label=label, long_label=long_label, source="ng-metadata",
                      origin=MeasureOrigin(turn_seq=1, how="capabilities", phrase=phrase))


@pytest.mark.parametrize("key, label, long_label, said", [
    ("cpu_utilization_percent", "Usage", "CPU %", "CPU %"),          # NG's fuller name
    ("resp_t", "Latency", "SD-WAN Latency", "SD-WAN Latency"),
    ("avail_m_bytes", "Free", "Memory Free", "Memory Free"),
])
def test_a_label_saying_none_of_its_keys_words_is_named_by_ngs_fuller_name(key, label, long_label, said):
    assert measure_name(_named(key, label, long_label)) == said


@pytest.mark.parametrize("key, label, said", [
    ("library_count", "Libraries", "Libraries"),                     # a plural says its word
    ("bb_credits", "BBCredits", "BBCredits"),                        # words written together say them apart
    ("l2hit_percent", "L2 Hit", "L2 Hit"),
])
def test_a_label_saying_its_keys_words_another_way_needs_none_in_front(key, label, said):
    assert measure_name(_named(key, label)) == said


@pytest.mark.parametrize("key, label, long_label, said", [
    ("cpu_usage_proc", "Usage", None, "CPU usage"),
    ("disk_read_bytes", "Read", None, "Disk read"),
    ("jobs_fail", "Failed", "Status failed", "Jobs failed"),         # the label says a later key word
    ("drives_with_cartridge", "Used Drives", "Drives With Cartridge", "Used Drives"),
    ("has_sdwan", "SD-WAN", None, "Has SD-WAN"),                    # 'SD-WAN' says 'sdwan'
    # a label saying none of the key's words, without a fuller name, keeps the key's first word
    ("cpu_utilization_percent", "Usage", None, "CPU usage"),
    ("rx_bytes", "In", None, "Rx in"),
    ("resp_t", "Latency", None, "Resp latency"),
    ("capacity_percent", "Used", None, "Capacity used"),
])
def test_counterexample_a_label_that_needs_its_key_word_keeps_it(key, label, long_label, said):
    assert measure_name(_named(key, label, long_label)) == said


#: (platform, kind, keys of measures NG labels alike, their label, the unit's short form, names said)
SAME_LABEL = [("azure", "storage_account",
               ["account_availibility", "blob_availibility", "file_availibility", "queue_availibility",
                "table_availibility"], "Availability %", "%",
               ["Account availability %", "Blob availability %", "File availability %", "Queue availability %",
                "Table availability %"]),
              ("spectrum", "node", ["resp_t_r", "nsd_resp_t_r"], "Latency Read", "ms",
               ["Resp latency Read", "Nsd latency Read"])]


@pytest.mark.parametrize("platform, kind, keys, label, unit, names", SAME_LABEL)
def test_measures_of_one_kind_that_share_a_label_are_named_and_offered_apart(world, platform, kind, keys, label,
                                                                                unit, names):
    measures = [_measure(world, key, label, unit="percent" if unit == "%" else "millisecond", shortcut=unit,
                         platform=platform, kind=kind) for key in keys]
    assert [measure_name(one) for one in measures] == names
    message = world.compose({"kind": "question", "result_refs": [],
                             "question": {"text": "", "why": "missing_measure", "allow_free_text": False,
                                          "options": [{"value": one.ref} for one in measures]}})
    [block] = message["blocks"]
    assert [option["label"] for option in block["config"]["options"]] == [f"{name} ({unit})" for name in names]


def test_a_fuller_name_is_kept_by_the_ref_and_its_schema():
    kept = _named("cpu_utilization_percent", "Usage", "CPU %").to_json()
    assert kept["long_label"] == "CPU %" and not schemas.errors(kept, "measure-ref")
    plain = _named("resp_t", "Latency").to_json()
    assert "long_label" not in plain and not schemas.errors(plain, "measure-ref")


METRICS_PATH = "architecture/class/virtualization/hw_type/vmware/subsystem/vm/metrics"


@pytest.fixture
def metadata(cold_cache, fake_ng):
    fake_ng.add("GET", "architecture/classes", response=[{"class": "virtualization", "label": "Virtualization",
                                                          "active": True}])
    fake_ng.add("GET", "architecture/class/virtualization/hw_types", response=[{"hw_type": "vmware",
                                                                               "label": "VMware"}])
    fake_ng.add("GET", "architecture/class/virtualization/hw_type/vmware/subsystems",
                response=[{"subsystem": "vm", "label": "VM"}])
    fake_ng.add("GET", METRICS_PATH, response=[
        {"metric": "cpu_utilization_percent", "label": "Usage", "long_label": "CPU %", "unit": "percent"},
        {"metric": "resp_t", "label": "Latency", "unit": "millisecond"}])
    return fake_ng


def test_an_offer_keeps_ngs_fuller_name_on_new_and_held_refs(store, ctx, clock, metadata):
    grain = Grain(class_="virtualization", platform="vmware", kind="vm")
    held = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric", grain=grain,
                      key="cpu_utilization_percent", unit="percent", label="Usage", source="ng-metadata",
                      origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    store.put_measure_ref(ctx, held)  # kept before refs carried NG's fuller name
    tctx = tool_ctx(call=ctx, sentence=None, catalog=StaticCatalog(), clock=clock)
    offer = measure_offer(tctx, store, metadata, grain, kinds=("metric",))
    named = {one.key: (one.long_label, measure_name(one)) for one in offer.refs}
    assert named == {"cpu_utilization_percent": ("CPU %", "CPU %"), "resp_t": (None, "Resp latency")}
    assert store.get_measure_ref(ctx, held.ref).long_label == "CPU %"


@pytest.mark.parametrize("key, label, long_label, phrase, name", [
    ("drives_with_cartridge", "Used Drives", "Drives With Cartridge", "Drives With Cartridge", "Used Drives"),
    ("disk_quota", "Capacity", None, "disk quota", "Disk capacity"),
])
def test_a_measure_asked_by_its_keys_words_says_ngs_name_for_them(world, key, label, long_label, phrase, name):
    library = world.obj("ts3500", "lib-2", platform="tape", kind="library", class_="backup")
    measure = _measure(world, key, label, unit="count", shortcut="count", platform="tape", kind="library",
                       long_label=long_label, phrase=phrase)
    result = _hourly(world, [library], measure, [3.0, 4.0, 2.0], unit="count")
    message = world.compose(_course([library], measure, result), _course([library], measure, result))
    assert [one for one in _notes(message) if "XorMon's name" in one] == [
        f"{name} is XorMon's name for {phrase}."]


@pytest.mark.parametrize("phrase", ["used drives", "tape drives", "mechaniky s kazetou"])
def test_counterexample_words_that_are_not_the_keys_are_never_quoted_back(phrase):
    measure = _named("drives_with_cartridge", "Used Drives", "Drives With Cartridge", phrase)
    assert asked_otherwise(measure) is None


# ----------------------------------------------------------------------------- year and zone

def test_a_time_of_another_year_says_its_year():
    with times_of(SAMPLE_NOW_MS):
        assert moment(_ms(2024, 1, 1), PRAGUE) == "Jan 1, 2024 01:00"
        assert moment(_ms(2026, 9, 24, 8), PRAGUE) == "Sep 24 10:00"
    new_year = _ms(2027, 1, 1, 9)
    with times_of(new_year):
        said = window_bounds({"from": _ms(2026, 12, 31, 19), "to": new_year, "timezone": PRAGUE})
        assert said == "Dec 31, 2026 20:00 - Jan 1 10:00, Europe/Prague"


@pytest.mark.parametrize("key, label, stored", [("event_time", "Event Time", NEW_YEAR_2024_S),
                                                ("created", "Created", NEW_YEAR_2024_S * 1000)])
def test_a_card_says_the_year_of_an_old_time(world, key, label, stored):
    event = world.obj("backup-failed", "evt-1", platform="commvault", kind="event", class_="backup")
    prop = world.metric(key=key, label=label, unit=None, kind="property")
    cell = {"value": stored, "unit": "timestamp", "raw": str(stored), "type": "timestamp", "label": label,
            "text": str(stored)}
    result = world.result("read_properties", {"rows": [{"item_id": event.item_id, "object_ref": event.ref,
                                                        "name": event.name, "properties": {key: cell}}],
                                              "read_at": world.clock()},
                          args={"property_refs": [prop.ref]}, subject=Subject(object_refs=[event.ref]), rows=1)
    message = world.compose({"kind": "property", "subject": {"object_refs": [event.ref], "selection_ref": None},
                             "result_refs": [result.ref], "row": {"object_ref": event.ref}, "property": key})
    assert f"{label}: Jan 1, 2024 01:00 (as read Sep 24 10:00)." in message["claims"][0]["text"]


@pytest.mark.parametrize("names", [["Weekly capacity"], ["Weekly capacity", "Daily health"]])
def test_times_outside_a_window_say_their_zone_once(world, names):
    rows = [{"name": name, "schedule": "weekly", "last_run_at": _ms(2026, 2, 13, 12, 35)} for name in names]
    result = world.result("reports", {"rows": rows}, args={"op": "list"}, rows=len(rows),
                          columns=[Column(key="name", label="Report", kind="text"),
                                   Column(key="last_run_at", label="Last run", kind="time")])
    message = world.compose(*[{"kind": "existence", "result_refs": [result.ref], "entity_kind": "report",
                               "row": {"position": index}} for index in range(len(rows))])
    assert "Feb 13 13:35" in message["claims"][0]["text"]
    assert _notes(message).count(ZONE_NOTE) == 1


def test_counterexample_a_window_that_says_its_zone_needs_no_note(world):
    host = world.obj("esxi-04", "esx-4", kind="esxi")
    cpu = _measure(world, "cpu_usage_proc", "Usage", kind="esxi")
    message = world.compose(_course([host], cpu, _hourly(world, [host], cpu, [20.0, 61.0, 21.0], unit="%")))
    assert PRAGUE in message["claims"][0]["text"] and ZONE_NOTE not in _notes(message)


def test_a_page_of_a_table_says_the_year_of_an_old_time(world):
    rows = [{"name": "Nightly", "last_run_at": _ms(2024, 1, 1)}, {"name": "Weekly", "last_run_at": SAMPLE_NOW_MS}]
    result = world.result("reports", {"rows": rows}, args={"op": "list"}, rows=2,
                          columns=[Column(key="name", label="Report", kind="text"),
                                   Column(key="last_run_at", label="Last run", kind="time")])
    page = page_of(result, {"rows": rows}, timezone=PRAGUE, access_checked_at=SAMPLE_NOW_MS)
    assert [row[1]["text"] for row in page["rows"]] == ["Jan 1, 2024 01:00", "Sep 24 10:00"]


# ----------------------------------------------------------------------------- one chart of NG's page

JOB_STATUS = PageChart(title="Job Status", children=False, total=None)


@pytest.mark.parametrize("platform, kind", [("veeambr", "job"), ("commvault", "client")])
def test_measures_ng_draws_on_one_chart_are_one_chart(world, platform, kind):
    job = world.obj("VeeamBR150", f"{platform}-150", platform=platform, kind=kind, class_="backup")
    success, failed = (_measure(world, key, label, unit="jobs", shortcut="count", platform=platform, kind=kind,
                                chart=JOB_STATUS) for key, label in (("jobs_success", "Success"),
                                                                     ("jobs_fail", "Failed")))
    _measure(world, "jobs_warning", "Warning", unit="jobs", shortcut="count", platform=platform, kind=kind,
             chart=JOB_STATUS)
    message = world.compose(_course([job], success, _hourly(world, [job], success, [17.0, 21.5, 12.0], unit="count")),
                            _course([job], failed, _hourly(world, [job], failed, [1.0, 3.67, 0.0], unit="count")))
    [chart] = [block for block in message["blocks"] if block["type"] == "timeseries"]
    assert chart["title"] == "Jobs success and failed"
    assert [one["label"] for one in chart["config"]["series"]] == ["Jobs success", "Jobs failed"]
    [above] = [block for block in message["blocks"] if block["type"] == "text"]
    assert above["config"]["markdown"].startswith("Jobs success of VeeamBR150")
    assert "Jobs failed of VeeamBR150" in above["config"]["markdown"]


def test_counterexample_measures_on_no_one_chart_stay_two_charts(world):
    job = world.obj("VeeamBR150", "veeambr-150", platform="veeambr", kind="job", class_="backup")
    success = _measure(world, "jobs_success", "Success", unit="jobs", shortcut="count", platform="veeambr", kind="job",
                       chart=JOB_STATUS)
    failed = _measure(world, "jobs_fail", "Failed", unit="jobs", shortcut="count", platform="veeambr", kind="job")
    message = world.compose(_course([job], success, _hourly(world, [job], success, [17.0, 21.5], unit="count")),
                            _course([job], failed, _hourly(world, [job], failed, [1.0, 3.0], unit="count")))
    assert len([block for block in message["blocks"] if block["type"] == "timeseries"]) == 2


def test_counterexample_one_chart_in_two_units_stays_two_charts(world):
    job = world.obj("VeeamBR150", "veeambr-150", platform="veeambr", kind="job", class_="backup")
    success = _measure(world, "jobs_success", "Success", unit="jobs", shortcut="count", platform="veeambr", kind="job",
                       chart=JOB_STATUS)
    moved = _measure(world, "jobs_transferred", "Transferred", unit="bytes", shortcut="B", platform="veeambr",
                     kind="job", chart=JOB_STATUS)
    message = world.compose(_course([job], success, _hourly(world, [job], success, [17.0, 21.5], unit="count")),
                            _course([job], moved, _hourly(world, [job], moved, [1e9, 3e9], unit="B")))
    assert len([block for block in message["blocks"] if block["type"] == "timeseries"]) == 2

