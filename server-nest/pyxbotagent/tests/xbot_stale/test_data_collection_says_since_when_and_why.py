"""A data collection state says why and since when no data has come, never "no reason" or "time not given"."""

from __future__ import annotations

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.testing.shown import shown
from pyxbotagent.compose.sentences import moment
from pyxbotagent.core import schemas
from pyxbotagent.core.envelope import MeasureRefOut, RefsOut, ToolAnswer
from pyxbotagent.tools import data_status, measure
from pyxbotagent.tools.registry import Registry

JARGON = ("NG gives no reason for it", "gives no reason for switching", "time not given",
          "the time of this state was not given")


def _states(bench, refs: list[str]) -> dict:
    _outcome, message = bench.ask("data_status", {"object_refs": refs}, "Is NG collecting them?",
                                  lambda ref: [{"kind": "state", "result_refs": [ref], "row": {"object_ref": one}}
                                               for one in refs])
    assert all(claim["verification"]["passed"] for claim in message["claims"]), message["claims"]
    return message


@pytest.mark.parametrize("platform,kind,names,connection", [
    ("proxmox", "node", ["pve001", "pve002", "pve003"], "SIM - proxmox"),
    ("vmware", "vm", ["app01", "app02"], "vcenter-lab"),
])
def test_a_switched_off_connection_says_since_when_no_data_came(bench, made, ctx, platform, kind, names,
                                                                 connection):
    ids = [f"{platform}-{index}" for index, _name in enumerate(names)]
    refs = [bench.obj(item_id, name, platform, kind) for item_id, name in zip(ids, names)]
    last = made.NOW - 62 * made.DAY
    row = made.connection_row(ids, connection, platform=platform, enabled=False, link=None, data=None,
                              last_success=last)
    bench.status.update({item_id: row for item_id in ids})

    message = _states(bench, refs)

    for name, claim in zip(names, message["claims"]):
        assert claim["text"] == (f"{name} data collection: switched off - no data has come from its connection "
                                 f"{connection} since {moment(last, ctx.timezone)} (as of "
                                 f"{moment(made.NOW, ctx.timezone)}).")
    assert not any(words in made.said(message) for words in JARGON), made.said(message)


def test_a_failing_collection_without_a_since_says_ngs_reason_and_the_last_data(bench, made, ctx):
    ref = bench.obj("sy-1", "sy", "synology", "device")
    last = made.NOW - 5 * made.DAY
    bench.status["sy-1"] = made.connection_row(["sy-1"], "sy", platform="synology",
                                               data=("error", "no available stats: error"), last_success=last)

    message = _states(bench, [ref])

    [claim] = message["claims"]
    assert claim["text"].startswith(f"sy data collection: error - no available stats: error; no data has come since "
                                    f"{moment(last, ctx.timezone)} (as of ")


def _every_run_failing(made, *, last_success: int | None, kept_since: int) -> dict:
    return made.connection_row(
        ["sy-1"], "sy", platform="synology", data=("error", "no available stats: error"), last_success=last_success,
        runs={"kept": 3, "kept_since": kept_since, "last_at": made.NOW - made.HOUR, "last_status": "error",
              "last_success_at": None, "failed_since_success": 3})


def test_every_run_failing_since_after_the_last_data_says_the_last_data_too(bench, made, ctx):
    ref = bench.obj("sy-1", "sy", "synology", "device")
    last, kept_since = made.NOW - 10 * made.DAY, made.NOW - 6 * made.DAY
    bench.status["sy-1"] = _every_run_failing(made, last_success=last, kept_since=kept_since)

    message = _states(bench, [ref])

    [claim] = message["claims"]
    assert claim["text"].startswith(
        f"sy data collection: error - no available stats: error; no data has come since {moment(last, ctx.timezone)} "
        f"and every data collection has failed, since at least {moment(kept_since, ctx.timezone)} (as of "), \
        claim["text"]


@pytest.mark.parametrize("case,last_success", [
    ("NG keeps no time of the last data", None),
    ("the last data came after the oldest failed run NG kept", -2),
])
def test_counterexample_every_run_failing_keeps_ngs_since_alone(bench, made, ctx, case, last_success):
    ref = bench.obj("sy-1", "sy", "synology", "device")
    kept_since = made.NOW - 6 * made.DAY
    last = None if last_success is None else made.NOW + last_success * made.DAY
    bench.status["sy-1"] = _every_run_failing(made, last_success=last, kept_since=kept_since)

    message = _states(bench, [ref])

    [claim] = message["claims"]
    assert claim["text"].startswith(f"sy data collection: error - no available stats: error, since at least "
                                    f"{moment(kept_since, ctx.timezone)} (as of "), claim["text"]


def test_counterexample_a_problem_ng_says_since_when_keeps_that_since_and_adds_no_last_data(bench, made, ctx):
    ref = bench.obj("fw-1", "FgT1", "fortigate", "device")
    opened = made.NOW - 3 * made.HOUR
    bench.status["fw-1"] = made.connection_row(["fw-1"], "fortigate-dc1", platform="fortigate",
                                               link=("error", "Timeout"), last_success=made.NOW - 4 * made.HOUR,
                                               events=[made.outage("connection", opened, None, "Timeout")])

    message = _states(bench, [ref])

    [claim] = message["claims"]
    assert claim["text"].startswith(f"FgT1 data collection: error - Timeout, since {moment(opened, ctx.timezone)}")
    assert "no data has come" not in claim["text"]


@pytest.mark.parametrize("ignored,expected", [
    (False, "db01 data collection: ok (as of"),
    (True, "db01 data collection: ignored - lab array, rebuilt weekly"),
])
def test_counterexample_a_collected_or_ignored_object_says_no_last_data(bench, made, ignored, expected):
    ref = bench.obj("db-1", "db01", "oracledb", "instance")
    bench.status["db-1"] = made.connection_row(["db-1"], "oracle-prod", platform="oracledb",
                                               last_success=made.NOW - 10 * 60_000, ignored=ignored,
                                               ignore_reason="lab array, rebuilt weekly" if ignored else None)

    message = _states(bench, [ref])

    [claim] = message["claims"]
    assert claim["text"].startswith(expected) and "no data has come" not in claim["text"]


def test_counterexample_a_state_word_no_situation_fits_is_never_said_as_no_state(bench, made):
    ref = bench.obj("sw-1", "sw-core-01", "lancisco", "switch")
    bench.status["sw-1"] = made.connection_row(["sw-1"], "lan-core", platform="lancisco", data=("warning", None),
                                               last_success=made.NOW - 2 * made.DAY)

    message = _states(bench, [ref])

    [claim] = message["claims"]
    assert claim["text"].startswith("sw-core-01 data collection: warning")
    assert "gives no connection or data state" not in claim["text"] and "no data has come" not in claim["text"]


def test_the_traced_turn_of_switched_off_nodes_says_for_each_its_connection_and_since_when(
        turn, world, bench, made, ctx):
    search = world.registry.get("search_objects").fn
    world.registry = Registry()
    world.registry.tool("search_objects")(search)
    metric = bench.metric("vmware", "vm", "mem", "Memory", "%")

    @world.registry.tool("capabilities")
    def capabilities(tctx, store, ng, args):
        offered = [MeasureRefOut(ref=metric, label="Memory", unit="%", key="mem", measure_kind="metric")]
        return ToolAnswer(tool="capabilities", refs_out=RefsOut(measure_refs=offered),
                          summary={"object": args["object_ref"], "grain": "vmware/vm", "offered": 1, "of": 1},
                          extras={"measures": [{"ref": metric, "label": "Memory", "unit": "%", "measure_kind": "metric",
                                                "family": None}], "grain": {"platform": "vmware", "kind": "vm"}})

    world.registry.tool("read_metrics")(measure.read_metrics)
    world.registry.tool("read_series")(measure.read_series)
    world.registry.tool("data_status")(data_status.data_status)
    ids = ["vm-app01", "vm-app02", "vm-web01"]
    last = made.NOW - 67 * made.DAY
    row = made.connection_row(ids, "SIM - vcenter", platform="vmware", enabled=False, link=None, data=None,
                              last_success=last)
    bench.status.update({one: row for one in ids})
    refs = ["o_1", "o_2", "o_3"]
    asked = [{"form": "compare", "about": refs}]
    yesterday = {"kind": "calendar", "calendar": "yesterday"}
    question = {"kind": "question", "result_refs": [], "question": {
        "text": "Do you want to compare the average, the peak, or the lowest memory of app01, app02 and web01?",
        "options": [{"value": "avg"}, {"value": "max"}, {"value": "min"}], "why": "missing_measure",
        "allow_free_text": False}}
    drafts = [{"kind": "absence", "result_refs": ["r_1"], "subject": {"object_refs": refs}},
              *[{"kind": "state", "result_refs": ["r_2"], "row": {"object_ref": one}} for one in refs]]

    message, _ = turn("Compare memory of app01, app02 and web01 yesterday", [
        *[tool_calls(("search_objects", {"query": name})) for name in ("app01", "app02", "web01")],
        *[tool_calls(("capabilities", {"object_ref": one, "query": "memory"})) for one in refs],
        tool_calls(("read_metrics", {"subject": {"object_refs": refs}, "measure_ref": metric, "period": yesterday})),
        tool_calls(("compose_answer", {"claims": [question], "asked": asked, "language": "en"})),
        tool_calls(("read_series", {"subject": {"object_refs": refs}, "measure_ref": metric, "period": yesterday})),
        tool_calls(("data_status", {"object_refs": refs})),
        tool_calls(("compose_answer", {"claims": drafts, "asked": asked, "language": "en"}))])

    assert not schemas.errors(message, "message")
    assert [claim["kind"] for claim in message["claims"]] == ["absence", "state", "state", "state"], message["claims"]
    assert all(claim["verification"]["passed"] for claim in message["claims"])
    since = moment(last, ctx.timezone)
    pieces = [block["fallback_text"] or "" for block in message["blocks"]] + [
        badge["text"] for block in message["blocks"] for badge in block["badges"]]
    for name in ("app01", "app02", "web01"):
        assert any(name in text and "SIM - vcenter" in text and since in text for text in pieces), (name, pieces)
    assert not any(words in made.said(message) for words in JARGON), made.said(message)


def _nothing_collected(asked: list[str]) -> dict:
    return {"asked_item_ids": asked, "connection": None, "recorded_for": None, "devices": [], "state": {},
            "last_success_at": None, "runs": None, "events": [], "events_total": 0}


OFF, IGNORED, FAILING, LOST, NONE = "switched off", "ignored", "data failing", "connection lost", "no connection"


@pytest.mark.parametrize("state,own,collected,reason,expected", [
    (OFF, False, True, None, "switched off - no data has come from its connection esx-lab since {last}"),
    (OFF, True, True, None, "switched off - no data has come since {last}"),
    (OFF, False, False, None, "switched off - NG holds no time of the last data from its connection esx-lab"),
    (OFF, True, False, None, "switched off - NG holds no time of the last data"),
    (IGNORED, False, True, None, "ignored - NG gives no reason for ignoring it"),
    (NONE, False, False, None, "no connection - NG has no record of collecting it"),
    (FAILING, True, True, None, "error - no data has come since {last}"),
    (FAILING, False, True, "Stats failed!", "error - Stats failed! No data has come from its connection esx-lab "
                                            "since {last}"),
    (LOST, False, True, None, "error - NG cannot connect to its connection esx-lab; no data has come since {last}"),
    (LOST, True, True, None, "error - NG cannot connect to it; no data has come since {last}"),
    (LOST, False, False, None, "error - NG cannot connect to its connection esx-lab; NG holds no time of the last "
                               "data"),
    (LOST, False, True, "Connection failed!", "error - Connection failed! No data has come from its connection "
                                              "esx-lab since {last}"),
])
def test_a_state_says_only_what_its_state_word_leaves_unsaid(bench, made, ctx, state, own, collected, reason,
                                                             expected):
    name = "esx-lab" if own else "esx07"
    ref = bench.obj("esx-7", name, "vmware", "host")
    last = made.NOW - 9 * made.DAY if collected else None
    if state == NONE:
        row = _nothing_collected(["esx-7"])
    else:
        row = made.connection_row(["esx-7"], "esx-lab", platform="vmware", enabled=state != OFF,
                                  ignored=state == IGNORED, last_success=last,
                                  link=("error", reason) if state == LOST else ("ok", None),
                                  data=("error", reason) if state == FAILING else ("ok", None))
    bench.status["esx-7"] = row

    message = _states(bench, [ref])

    [claim] = message["claims"]
    said = expected.format(last=moment(last, ctx.timezone) if last else "")
    assert claim['text'].startswith(shown(f'{name} data collection: {said} (as of ')), claim['text']
    # only a lost connection needs its situation said: NG's state word for it is a bare error
    told = [data_status.SITUATION_WORDS["connection_lost"]] if state == LOST and not reason else []
    assert [shown(words) for words in data_status.SITUATION_WORDS.values() if shown(words) in claim['text']] == shown(told), claim['text']
    assert not any(words in made.said(message) for words in JARGON), made.said(message)


def _kept_under(asked: list[str], label: str, *, link=None, data=None, events=()) -> dict:
    """A door row with no connection: NG keeps the object's own rows under it or its device."""
    def state(held):
        return None if held is None else {"status": held[0], "updated_at": None, "reason": held[1]}

    return {"asked_item_ids": asked, "connection": None, "recorded_for": {"item_id": f"id-{label}", "label": label},
            "devices": [{"item_id": f"id-{label}", "label": label}], "state": {"connection": state(link),
                                                                             "data": state(data)},
            "last_success_at": None, "runs": None, "events": list(events), "events_total": len(events)}


@pytest.mark.parametrize("name,kept,link,data,expected", [
    ("fs01", "host01", ("error", None), None,
     "error - NG cannot connect to its device host01; NG holds no time of the last data"),
    ("fs01", "host01", None, ("error", None), "error - NG holds no time of the last data from its device host01"),
    ("win01", "win01", ("error", None), None, "error - NG cannot connect to it; NG holds no time of the last data"),
    ("win01", "win01", None, ("error", None), "error - NG holds no time of the last data"),
])
def test_rows_ng_keeps_under_the_device_name_the_device_not_the_object(bench, made, name, kept, link, data,
                                                                       expected):
    ref = bench.obj("os-1", name, "linux", "filesystem")
    bench.status["os-1"] = _kept_under(["os-1"], kept, link=link, data=data)

    message = _states(bench, [ref])

    [claim] = message["claims"]
    assert claim['text'].startswith(shown(f'{name} data collection: {expected} (as of ')), claim['text']
    assert not any(words in made.said(message) for words in JARGON), made.said(message)


def test_counterexample_an_outage_ng_keeps_under_the_device_keeps_ngs_reason_and_since(bench, made, ctx):
    ref = bench.obj("os-1", "fs01", "linux", "filesystem")
    opened = made.NOW - 3 * made.HOUR
    reason = "No performance data received from OS Agent in the last 3 hours"
    bench.status["os-1"] = _kept_under(["os-1"], "host01", events=[made.outage("data", opened, None, reason)])

    message = _states(bench, [ref])

    [claim] = message["claims"]
    assert f" - {reason}, since {moment(opened, ctx.timezone)} (as of " in claim["text"], claim["text"]
    assert "host01" not in claim["text"], claim["text"]


def test_a_connection_listed_off_whose_data_came_lately_says_when_it_came(bench, made, ctx):
    # SIM - cohesity on the lab (5 Oct): switched off in NG while its data came every minute
    ref = bench.obj("coh-1", "SIM - cohesity", "cohesity", "device")
    last = made.NOW - 2 * 60_000
    bench.status["coh-1"] = made.connection_row(["coh-1"], "SIM - cohesity", platform="cohesity", enabled=False,
                                                link=("ok", None), data=("ok", None), last_success=last)

    message = _states(bench, [ref])

    [claim] = message["claims"]
    # NG's state word stays; the last data is said as when it came, never as "no data has come since"
    assert claim["text"].startswith(f"SIM - cohesity data collection: switched off - the last data came on "
                                    f"{moment(last, ctx.timezone)}"), claim
    assert "no data has come" not in claim["text"]
