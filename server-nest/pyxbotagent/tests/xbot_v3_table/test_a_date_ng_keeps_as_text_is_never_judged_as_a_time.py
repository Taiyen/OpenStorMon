"""Only values NG types as numbers or times are set against a threshold; a date NG keeps as text never is."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.prompt import tool_description
from pyxbotagent.compose import ComposeEnv, compose_answer
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog
from pyxbotagent.tools import tabular

from .conftest import LAST_WEEK, Estate, last_answer

SNAPS = {"class": "storage", "platform": "3par", "kind": "snapshot"}
SNAP_IDS = ("sn-0", "sn-1", "sn-2")
#: NG's 3PAR snapshot start_time has no unit and no time type, so its typed value is NG's own print.
AS_TEXT = {"sn-0": "21.09.2026 16:55:01", "sn-1": "20.09.2026 16:55:01", "sn-2": "22.09.2026 16:55:01"}
#: Start times whose day numbers order them otherwise than their dates do.
ACROSS_MONTHS = {"sn-0": "29.09.2026 16:55:01", "sn-1": "28.09.2026 16:55:01", "sn-2": "01.10.2026 16:55:01"}
MONTH_AGO_AT = datetime.fromtimestamp(SAMPLE_NOW_MS / 1000 - 30 * 86_400, tz=timezone.utc)
MONTH_AGO = MONTH_AGO_AT.isoformat()
#: The same instant written the way NG prints start_time, as the model sees it after reading the column.
MONTH_AGO_AS_NG_PRINTS = MONTH_AGO_AT.strftime("%d.%m.%Y %H:%M:%S")


def _epoch_s(day: str) -> int:
    return int(datetime.fromisoformat(f"{day}T16:55:01+00:00").timestamp())


AS_TIME = {"sn-0": _epoch_s("2026-09-21"), "sn-1": _epoch_s("2026-09-20"), "sn-2": _epoch_s("2026-08-01")}


def _snapshots(ng, started: dict[str, Any], type_: str = "string") -> Estate:
    estate = Estate(ng, class_="storage", platform="3par", kind="snapshot",
                    members=[(item, f"vv_snap_{n}", "SIM - 3par") for n, item in enumerate(SNAP_IDS)],
                    properties={"start_time": ("Start Time", None, type_, started),
                                "firmware": ("Firmware", None, "string",
                                             {"sn-0": "10.0", "sn-1": "9.2.1", "sn-2": "9.10"}),
                                "state": ("State", None, "string", {"sn-0": "normal", "sn-1": "stale",
                                                                    "sn-2": "normal"})},
                    labels=("Storage", "3PAR", "Snapshot"))
    estate.table()
    return estate


def _args(run, extra: dict[str, Any], key: str = "start_time") -> dict[str, Any]:
    selection = run("list_objects", {"scope": SNAPS}).refs_out.selection_ref
    refs = {one.key: one.ref for one in run("capabilities", {"scope": SNAPS}).refs_out.measure_refs}
    return {"selection_ref": selection, "columns": [[refs[key]]], "period": LAST_WEEK, "values": "avg", **extra}


def _env(ctx, store, ng, clock, result: str) -> ComposeEnv:
    return ComposeEnv(ctx=ctx, store=store, ng=ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                      fresh_results={result})


@pytest.mark.parametrize("started", [AS_TEXT, ACROSS_MONTHS])
@pytest.mark.parametrize("op", ["lt", "le", "gt", "ge", "eq", "ne"])
def test_an_instant_is_never_compared_with_dates_ng_keeps_as_text(fake_ng, run, refused, op, started):
    _snapshots(fake_ng, started)
    outcome = refused("read_table", _args(run, {"filter": [{"column": "column_1", "op": op, "value": MONTH_AGO}]}))
    assert outcome.refusal_code == "malformed_request"
    assert "does not type the values of Start Time" in outcome.refusal.message
    assert outcome.refusal.detail["compared_as"] == "text"


@pytest.mark.parametrize("started, threshold", [(AS_TEXT, MONTH_AGO), (ACROSS_MONTHS, MONTH_AGO),
                                                (AS_TEXT, MONTH_AGO_AS_NG_PRINTS),
                                                (ACROSS_MONTHS, MONTH_AGO_AS_NG_PRINTS)])
def test_the_snapshot_age_question_lists_the_start_times_and_never_counts_recent_ones_as_old(fake_ng, turn, started,
                                                                                            threshold):
    _snapshots(fake_ng, started)
    held: dict[str, Any] = {}

    def table(request: dict[str, Any], *, filtered: bool) -> Any:
        answer = last_answer(request)
        if filtered:
            held["ref"] = answer["refs_out"]["measure_refs"][0]["ref"]
        else:
            held["refusal"] = answer
        extra = {"filter": [{"column": "column_1", "op": "lt", "value": threshold}]} if filtered else {}
        return tool_calls(("read_table", {"selection_ref": held["selection"], "columns": [[held["ref"]]],
                                          "period": {"kind": "latest"}, "values": "last", **extra}))

    def capabilities(request: dict[str, Any]) -> Any:
        held["selection"] = last_answer(request)["refs_out"]["selection_ref"]
        return tool_calls(("capabilities", {"scope": SNAPS, "kind_of": "properties", "query": "start time"}))

    def compose(request: dict[str, Any]) -> Any:
        answer = last_answer(request)
        return tool_calls(("compose_answer", {
            "claims": [{"kind": "count", "result_refs": [answer["refs_out"]["result_ref"]]}],
            "asked": [{"form": "which", "about": [answer["refs_out"]["selection_ref"]]}], "language": "en"}))

    steps = [tool_calls(("list_objects", {"scope": SNAPS})), capabilities,
             lambda request: table(request, filtered=True), lambda request: table(request, filtered=False), compose]
    message, _model = turn("list snapshots older than 30 days on SIM - 3par", steps)
    assert "does not type the values of Start Time" in str(held["refusal"])
    assert [claim["kind"] for claim in message["claims"]] == ["count"], message["claims"]
    claim = message["claims"][0]
    assert claim["verification"]["passed"] and "match" not in claim["text"] and "below" not in claim["text"]


def test_a_start_time_ng_types_as_a_time_is_judged_by_the_instant(fake_ng, run, ctx, store, clock):
    _snapshots(fake_ng, AS_TIME, "timestamp")
    answer = run("read_table", _args(run, {"filter": [{"column": "column_1", "op": "lt", "value": MONTH_AGO}]}))
    assert [row["name"] for row in answer.rows] == ["vv_snap_2"]
    assert answer.summary["judged"]["passed"] == 1 and answer.summary["judged"]["not_passed"] == 2
    composed = compose_answer([{"kind": "count", "result_refs": [answer.refs_out.result_ref]}],
                              _env(ctx, store, fake_ng, clock, answer.refs_out.result_ref))
    assert not composed.failed, composed.failed
    assert "1 of the 3" in composed.parts[0].claim["text"]


def test_a_column_without_any_value_leaves_every_row_undecided_instead_of_refusing(fake_ng, run):
    _snapshots(fake_ng, {})
    answer = run("read_table", _args(run, {"filter": [{"column": "column_1", "op": "lt", "value": MONTH_AGO}]}))
    assert answer.rows == []
    assert answer.summary["judged"]["undecided"] == 3 and answer.summary["judged"]["passed"] == 0


def test_dates_ng_keeps_as_text_are_ordered_and_said_as_text(fake_ng, run, ctx, store, clock):
    _snapshots(fake_ng, AS_TEXT)
    answer = run("read_table", _args(run, {"order_by": {"column": "column_1", "direction": "asc", "limit": 2}}))
    assert [row["name"] for row in answer.rows] == ["vv_snap_1", "vv_snap_0"]
    assert answer.summary["order"] == "Start Time in text order, A to Z"
    assert answer.narrowed.by == "ranking: the first 2 by Start Time in text order, A to Z"
    composed = compose_answer([{"kind": "ranking", "result_refs": [answer.refs_out.result_ref]}],
                              _env(ctx, store, fake_ng, clock, answer.refs_out.result_ref))
    assert not composed.failed, composed.failed
    text = composed.parts[0].claim["text"]
    assert "in text order" in text and "earliest" not in text and "lowest" not in text


@pytest.mark.parametrize("key, value", [("start_time", MONTH_AGO_AS_NG_PRINTS), ("start_time", "01.10.2026"),
                                        ("firmware", "10.0"), ("firmware", 10), ("state", "m")])
@pytest.mark.parametrize("op", ["lt", "le", "gt", "ge"])
def test_an_order_on_text_is_refused_however_the_threshold_is_spelled(fake_ng, run, refused, op, key, value):
    _snapshots(fake_ng, ACROSS_MONTHS)
    outcome = refused("read_table", _args(run, {"filter": [{"column": "column_1", "op": op, "value": value}]}, key))
    assert outcome.refusal_code == "malformed_request"
    assert "does not type the values of" in outcome.refusal.message and "text has no order" in outcome.refusal.message
    assert outcome.refusal.detail["compared_as"] == "text"
    assert "list its values as NG gives them" in outcome.refusal.detail["next_step"]


def test_a_recent_snapshot_is_never_kept_below_a_date_spelled_as_ng_prints_it(fake_ng, run, refused):
    _snapshots(fake_ng, ACROSS_MONTHS)
    outcome = refused("read_table", _args(run, {"filter": [{"column": "column_1", "op": "lt",
                                                            "value": MONTH_AGO_AS_NG_PRINTS}]}))
    assert f"below {MONTH_AGO_AS_NG_PRINTS!r}" in outcome.refusal.message
    assert outcome.answer is None


def test_a_date_ng_keeps_as_text_still_matches_its_own_print_exactly(fake_ng, run):
    _snapshots(fake_ng, ACROSS_MONTHS)
    answer = run("read_table", _args(run, {"filter": [{"column": "column_1", "op": "eq",
                                                       "value": ACROSS_MONTHS["sn-2"]}]}))
    assert [row["name"] for row in answer.rows] == ["vv_snap_2"]
    assert answer.summary["judged"] == {"set_size": 3, "passed": 1, "not_passed": 2, "undecided": 0}


def test_a_version_order_stays_available_through_order_by(fake_ng, run):
    _snapshots(fake_ng, AS_TEXT)
    answer = run("read_table", _args(run, {"order_by": {"column": "column_1", "direction": "asc", "limit": 3}},
                                     "firmware"))
    assert [row["column_1"]["value"] for row in answer.rows] == ["9.2.1", "9.10", "10.0"]


def test_neq_as_narrow_selection_spells_it_is_taken_as_ne(fake_ng, run):
    _snapshots(fake_ng, AS_TEXT)
    answer = run("read_table", _args(run, {"filter": [{"column": "column_1", "op": "neq", "value": "stale"}]},
                                     "state"))
    assert sorted(row["name"] for row in answer.rows) == ["vv_snap_0", "vv_snap_2"]
    assert answer.summary["filters_applied"][0]["op"] == "ne"


def test_every_problem_of_every_option_is_said_in_one_refusal_with_their_whole_shapes(fake_ng, run, refused):
    _snapshots(fake_ng, AS_TEXT)
    args = _args(run, {"derived": [{"op": "divide", "a": "column_1", "b": 2}],
                       "order_by": {"column": "column_1", "direction": "down", "limit": 3}})
    asked = len(fake_ng.requests)
    message = refused("read_table", args).refusal.message
    assert "derived[1].op is 'divide'" in message and "order_by.direction is 'down'" in message
    assert tabular.SHAPES["derived"] in message and tabular.SHAPES["order_by"] in message
    assert len(fake_ng.requests) == asked


def test_the_tool_description_names_each_option_and_its_column_keys():
    said = tool_description("read_table")
    assert all(word in said for word in ("derived", "filter", "order_by", "column_N", "derived_N", "before any cut"))
