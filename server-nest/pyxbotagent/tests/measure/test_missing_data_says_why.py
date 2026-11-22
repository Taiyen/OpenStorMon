"""A read that finds no data for a named object says why, from XorMon's own data status: a failing collection (since at
least the first failed run XorMon kept), a lost connection, no connection at all, or an object collected normally whose
measure simply has no sample (looked for up to a month back). An XorMon without that door leaves the answer as it was."""

from __future__ import annotations

from typing import Any, Callable

import pytest

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef, ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, tool_ctx
from pyxbotagent.testing.fake_ng import normalize_path
from pyxbotagent.tools import measure  # noqa: F401 - registers the tools
from pyxbotagent.tools.registry import REGISTRY

NOW = SAMPLE_NOW_MS  # Sep 24 10:00 in Prague
HOUR = 3_600_000
DAY = 24 * HOUR
LAST_DAY = {"kind": "rolling", "rolling": "lastDay"}


def put_object(store, ctx, item_id: str, name: str, platform: str, kind: str) -> str:
    ref = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=item_id, platform=platform, kind=kind, name=name,
                    verified_by="search", verified_at=NOW, status="determined", candidates_found=1,
                    origin=Origin(turn_seq=1, how="named", phrase=name))
    store.put_object_ref(ctx, ref)
    return ref.ref


def put_metric(store, ctx, platform: str, kind: str, key: str, label: str, unit: str) -> str:
    ref = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric", grain=Grain(platform=platform, kind=kind),
                     key=key, unit=unit, label=label, source="ng-metadata",
                     origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    store.put_measure_ref(ctx, ref)
    return ref.ref


def status_row(item_id: str, label: str, *, platform: str = "synology", enabled: bool = True,
               connection: tuple[str, str | None] = ("ok", None), data: tuple[str, str | None] = ("ok", None),
               last_success: int | None = None, runs: dict | None = None, events: list | None = None,
               collected: bool = True, device: str | None = None,
               recorded_for: str | None = None) -> dict[str, Any]:
    if not collected:
        # no connection; NG may still keep rows of its own under the object or its device (an OS agent)
        return {"asked_item_ids": [item_id], "connection": None, "devices": [{"item_id": item_id, "label": label}],
                "recorded_for": {"item_id": f"own-{recorded_for}", "label": recorded_for} if recorded_for else None,
                "state": {"connection": None, "data": None}, "last_success_at": None, "runs": None,
                "events": events or [], "events_total": len(events or [])}
    return {"asked_item_ids": [item_id],
            "connection": {"hostcfg_id": f"hc-{label}", "label": label, "hw_type": platform,
                           "hw_type_label": platform.title(), "enabled": enabled},
            "devices": [{"item_id": item_id, "label": device or label}],
            "state": {"connection": {"status": connection[0], "updated_at": NOW - HOUR, "reason": connection[1]},
                      "data": {"status": data[0], "updated_at": NOW - HOUR, "reason": data[1]}},
            "last_success_at": last_success, "runs": runs, "events": events or [],
            "events_total": len(events or [])}


def serve(fake_ng, answer: Callable[[str, str, Any], Any]) -> list[tuple[str, str, Any]]:
    """Answers some doors from code; every other request plays as recorded. Answers the requests served."""
    played, served = fake_ng._play, []

    def play(method, path, payload):
        said = answer(method, normalize_path(path), payload)
        if said is None:
            return played(method, path, payload)
        served.append((method, normalize_path(path), payload))
        return said

    fake_ng._play = play
    return served


def doors(*, status: dict[str, dict] | None, newest: dict[str, int | None] | None = None):
    """An empty series and an empty aggregate for every object; XorMon's data status from `status` (None: no door);
    the newest sample a month back from `newest`."""
    def answer(method: str, path: str, payload: Any) -> Any:
        if method != "POST":
            return None
        if path == "exporter/timeseries":
            return {"metadata": {"start": payload["start"], "end": payload["end"]},
                    "items": [{"item_id": one, "label": one, "timeseries": {}} for one in payload["uuids"]]}
        if path == "exporter/timeseries/aggregate" and payload.get("end", 0) - payload.get("start", 0) > DAY:
            items = [{"item_id": one, "label": one, "metric": payload["metric"][0], "contributed_key":
                      payload["metric"][0],
                      "timeseries": {} if not (newest or {}).get(one) else {str(newest[one]): 7.0}}
                     for one in payload["uuids"]]
            return {"metadata": {}, "items": items}
        if path == "exporter/timeseries/aggregate":
            window = [{"label": "custom", "start": payload["start"] // 1000, "end": payload["end"] // 1000}]
            return {"metadata": {"total": 0, "returned": 0, "interval": 1, "metric": payload["metric"],
                                 "coverage": [], "windows": window}, "items": []}
        if path == "data_status" and status is not None:
            return {"statusCode": 200, "data": [status[one] for one in payload.get("item_ids", []) if one in status]}
        return None
    return answer


@pytest.fixture
def ask(store, ctx, clock, fake_ng):
    def run(tool: str, args: dict[str, Any], sentence: str, drafts: Callable[[Any], list[dict[str, Any]]]):
        tctx = tool_ctx(call=ctx, sentence=sentence, catalog=StaticCatalog(), clock=clock)
        outcome = REGISTRY.call(tool, tctx, store, fake_ng, args)
        assert outcome.ok, outcome.refusal
        env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                         fresh_results={outcome.answer.refs_out.result_ref})
        message = build_message(compose_answer(drafts(outcome.answer), env), thread_id=ctx.thread_id, turn_seq=1,
                                created_at=clock(), trace=[], usage=None, turn_ms=0)
        assert not schemas.errors(message, "message"), schemas.errors(message, "message")
        return outcome, message
    return run


def _empty_series(ask, store, ctx, *, item_id, name, platform, kind, key="io", label="IO", unit="IOPS"):
    obj = put_object(store, ctx, item_id, name, platform, kind)
    metric = put_metric(store, ctx, platform, kind, key, label, unit)
    outcome, message = ask("read_series", {"subject": {"object_ref": obj}, "measure_ref": metric, "period": LAST_DAY},
                           f"Show {label} of {name} for the last 24 hours",
                           lambda answer: [{"kind": "absence", "result_refs": [answer.refs_out.result_ref],
                                            "subject": {"object_refs": [obj]}}])
    [claim] = message["claims"]
    assert claim["verification"]["passed"], claim
    return outcome, claim


def test_every_run_failing_says_since_at_least_the_first_kept_and_ngs_reason(ask, store, ctx, fake_ng):
    served = serve(fake_ng, doors(status={"sy-1": status_row(
        "sy-1", "sy", data=("error", "no available stats: error"), last_success=NOW - 4 * DAY,
        runs={"kept": 235, "kept_since": NOW - 3 * DAY, "last_at": NOW - HOUR, "last_status": "error",
              "last_success_at": None, "failed_since_success": 235})}))

    outcome, claim = _empty_series(ask, store, ctx, item_id="sy-1", name="sy", platform="synology", kind="device")

    assert claim["text"].startswith("XorMon has no data of IO for sy in the last 24 hours")
    assert ("Every data collection from sy since at least Sep 21 10:00 has failed. XorMon says: no available stats: "
            "error. The last data came on Sep 20 10:00.") in claim["text"]
    assert claim["reason"] == "no available stats: error"
    assert any(line.startswith("R-COLLECTION") for line in claim["verification"]["checks"])
    # NG was asked about the object and the read's own window, once
    [(_, _, body)] = [one for one in served if one[1] == "data_status"]
    assert body["item_ids"] == ["sy-1"] and body["end"] - body["start"] == DAY
    assert outcome.answer.summary["collection"]["objects"][0]["situation"] == "data_failing"


def test_an_open_data_outage_says_since_when_exactly(ask, store, ctx, fake_ng):
    serve(fake_ng, doors(status={"br-1": status_row(
        "br-1", "brocade01", platform="sanbrcd", data=("error", "SNMP timeout"),
        events=[{"type": "data", "status": "error", "started_at": NOW - 2 * DAY, "ended_at": None,
                 "reason": "SNMP timeout"}])}))

    _outcome, claim = _empty_series(ask, store, ctx, item_id="br-1", name="brocade01", platform="sanbrcd",
                                    kind="device", key="frames", label="Frames", unit="frames/s")

    assert "XorMon has failed to collect data from brocade01 since Sep 22 10:00. XorMon says: SNMP timeout." in claim["text"]
    assert "at least" not in claim["text"]


@pytest.mark.parametrize("item_id,name,platform,kind", [
    ("lib-1", "ts3500SockaTap1xx", "ts3500", "device"),
    ("db-1", "2kts", "oracledb", "instance"),
])
def test_an_object_no_connection_collects_says_so(ask, store, ctx, fake_ng, item_id, name, platform, kind):
    serve(fake_ng, doors(status={item_id: status_row(item_id, name, collected=False)}))

    _outcome, claim = _empty_series(ask, store, ctx, item_id=item_id, name=name, platform=platform, kind=kind)

    assert (f"No XorMon connection collects {name}, and XorMon has recorded no connection or data problem for it."
            in claim["text"])


AGENT_SILENT = [{"type": "data", "status": "error", "started_at": NOW - 2 * DAY, "ended_at": None,
                 "reason": "No performance data received from OS Agent in the last 3 hours"}]


@pytest.mark.parametrize("item_id,name,kind,device,said", [
    ("lnx-1", "linux01", "device", "linux01", "XorMon has failed to collect data from linux01 since Sep 22 10:00."),
    # a part of the server: the outage is the server's, and it is named so
    ("lnx-fs", "/var", "filesystem", "linux01",
     "XorMon has failed to collect data from linux01, the device of /var, since Sep 22 10:00."),
])
def test_an_object_with_no_connection_says_the_data_outage_ng_keeps_under_its_own_device(
        ask, store, ctx, fake_ng, item_id, name, kind, device, said):
    serve(fake_ng, doors(status={item_id: status_row(item_id, name, collected=False, recorded_for=device,
                                                     events=AGENT_SILENT)}))

    _outcome, claim = _empty_series(ask, store, ctx, item_id=item_id, name=name, platform="linux", kind=kind)

    assert f"{said} XorMon says: No performance data received from OS Agent in the last 3 hours." in claim["text"]
    assert "No XorMon connection" not in claim["text"]


def test_counterexample_an_object_ng_watches_without_a_connection_is_never_said_uncollected(ask, store, ctx,
                                                                                               fake_ng):
    # NG recorded an outage of its own long ago: it watches the object, though nothing is open now
    serve(fake_ng, doors(status={"win-1": status_row("win-1", "win01", collected=False, recorded_for="win01")}))

    _outcome, claim = _empty_series(ask, store, ctx, item_id="win-1", name="win01", platform="windows",
                                    kind="device")

    assert "No XorMon connection" not in claim["text"] and "normally" not in claim["text"]


def test_a_lost_connection_names_the_connection_that_collects_the_object(ask, store, ctx, fake_ng):
    serve(fake_ng, doors(status={"vm-1": status_row(
        "vm-1", "vc-prod", platform="vmware", connection=("error", "Connection failed!"), device="vcenter-01",
        events=[{"type": "connection", "status": "error", "started_at": NOW - 5 * HOUR, "ended_at": None,
                 "reason": "Connection failed!"}])}))

    _outcome, claim = _empty_series(ask, store, ctx, item_id="vm-1", name="app01", platform="vmware", kind="vm",
                                    key="cpu", label="CPU", unit="%")

    assert ("XorMon cannot connect to vc-prod, the connection that collects app01, since Sep 24 05:00. XorMon says: "
            "Connection failed!") in claim["text"]


@pytest.mark.parametrize("newest,said", [
    (NOW - 7 * DAY, "XorMon collects VeeamBR150 normally, but its newest sample of Used is from Sep 17 10:00."),
    (None, "XorMon collects VeeamBR150 normally, but holds no sample of Used for it in the 31 days up to Sep 24 10:00."),
])
def test_an_object_collected_normally_says_its_newest_sample_from_a_month_back(ask, store, ctx, fake_ng, newest,
                                                                               said):
    served = serve(fake_ng, doors(status={"vbr-1": status_row("vbr-1", "VeeamBR150", platform="veeam")},
                                  newest={"vbr-1": newest}))

    _outcome, claim = _empty_series(ask, store, ctx, item_id="vbr-1", name="VeeamBR150", platform="veeam",
                                    kind="repository", key="used", label="Used", unit="GB")

    assert said in claim["text"]
    [(_, _, body)] = [one for one in served if one[1] == "exporter/timeseries/aggregate"]
    assert body["values"] == "last" and body["end"] - body["start"] == 31 * DAY


def test_a_connection_that_works_is_never_said_to_collect_the_object_normally(ask, store, ctx, fake_ng):
    # a VM removed from vCenter: vc-prod works, which says nothing of app01 itself
    serve(fake_ng, doors(status={"vm-1": status_row("vm-1", "vc-prod", platform="vmware", device="vcenter-01")},
                         newest={"vm-1": NOW - 7 * DAY}))

    _outcome, claim = _empty_series(ask, store, ctx, item_id="vm-1", name="app01", platform="vmware", kind="vm",
                                    key="cpu", label="CPU", unit="%")

    assert ("XorMon's data collection from vc-prod, the connection that collects app01, works normally, but the newest "
            "sample of CPU for app01 is from Sep 17 10:00.") in claim["text"]
    assert "XorMon collects app01" not in claim["text"]


def test_an_ng_without_the_data_status_door_keeps_todays_sentence_word_for_word(ask, store, ctx, fake_ng):
    serve(fake_ng, doors(status=None))
    _outcome, before = _empty_series(ask, store, ctx, item_id="sy-1", name="sy", platform="synology", kind="device")

    serve(fake_ng, doors(status={"sy-1": status_row("sy-1", "sy", data=("error", "no available stats: error"))}))
    _outcome, after = _empty_series(ask, store, ctx, item_id="sy-1", name="sy", platform="synology", kind="device")

    assert before["text"] == ("XorMon has no data of IO for sy in the last 24 hours, ending now (Sep 23 10:00 - "
                              "Sep 24 10:00, Europe/Prague).")
    assert before["reason"] is None
    assert after["text"].startswith(before["text"] + " ") and after["text"] != before["text"]


def test_right_now_with_a_device_collected_normally_says_more_than_the_last_hour(ask, store, ctx, fake_ng):
    serve(fake_ng, doors(status={"repo-3": status_row("repo-3", "Backup Repository 3", platform="veeam")},
                         newest={"repo-3": NOW - 8 * DAY}))
    obj = put_object(store, ctx, "repo-3", "Backup Repository 3", "veeam", "repository")
    metric = put_metric(store, ctx, "veeam", "repository", "used_percent", "Used", "%")

    _outcome, message = ask("read_metrics", {"subject": {"object_ref": obj}, "measure_ref": metric,
                                             "period": {"kind": "latest"}},
                            "How full is Backup Repository 3?",
                            lambda answer: [{"kind": "absence", "result_refs": [answer.refs_out.result_ref],
                                             "subject": {"object_refs": [obj]}}])

    [claim] = message["claims"]
    assert claim["verification"]["passed"], claim
    assert ("XorMon collects Backup Repository 3 normally, but its newest sample of Used is from Sep 16 10:00."
            in claim["text"])


def test_a_connection_listed_off_whose_data_came_in_the_window_says_the_measures_own_samples(ask, store, ctx,
                                                                                          fake_ng):
    # live 5 Oct: SIM - cohesity is switched off in NG while its data comes every minute; said with its state alone,
    # the model went on to read the collection state and answered only that
    row = status_row("coh-1", "SIM - cohesity", platform="cohesity", enabled=False)
    row["last_success_at"] = NOW - 9 * 60_000
    served = serve(fake_ng, doors(status={"coh-1": row}, newest={"coh-1": None}))

    _outcome, claim = _empty_series(ask, store, ctx, item_id="coh-1", name="SIM - cohesity", platform="cohesity",
                                    kind="device", key="logical", label="Capacity logical Usage", unit="B")

    assert "XorMon lists the connection SIM - cohesity as switched off, and its last data came on " in claim["text"]
    assert ("XorMon holds no sample of Capacity logical Usage for SIM - cohesity in the 31 days up to "
            "Sep 24 10:00.") in claim["text"], claim["text"]
    assert [one for one in served if one[1] == "exporter/timeseries/aggregate"]
    # the model is told that only this measure is empty, not to go read the collection state
    [told] = _outcome.answer.summary["collection"]["objects"]
    assert told["situation"] == "switched_off" and told["note"] == measure.STILL_CAME
