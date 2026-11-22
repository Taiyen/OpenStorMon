"""XorMon's capacity door gives 0 days to a level while XorMon's own current values put the object below it (storage-file-
object-2155, 5 Oct: NetApp aggregates 67 % used with 0 days to 90 % and to 100 %; here as pools of the forecast
world). Relayed, it reads as full now: the row keeps no forecast to that level and says why. 0 days to a level the
object already passed stays."""

from __future__ import annotations

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.core import schemas
from pyxbotagent.tools.state import BELOW_LEVEL_NOW
from tests.xbot_v3_forecast.forecastworld import answer, by_scope, row

AGGREGATES = [
    row("na-1", "aggr1_ssd", "OceanStor01", "0", "0",
        values={"capacity_used": 145401430686.25, "capacity_total": 217421365248, "capacity_free": 72019936069.8}),
    row("na-2", "aggr_full", "OceanStor01", "0", "3", values={"capacity_used": 95, "capacity_total": 100}),
    row("na-3", "aggr_ninety", "OceanStor01", "0", "0", values={"capacity_free": 6, "capacity_total": 100}),
    row("na-4", "aggr_growing", "OceanStor01", "40", "90", values={"capacity_used": 50, "capacity_total": 100}),
]


def _ranked(turn, fake_ng, level: int) -> dict:
    fake_ng.add("POST", "exporter/capacity", body=by_scope("oceanstor", "pool"), response=answer(*AGGREGATES))
    drafts = {"claims": [{"kind": "ranking", "result_refs": ["r_1"]}],
              "asked": [{"form": "priority", "about": [], "quantity": f"days until {level} % full"}],
              "language": "en"}
    message, _ = turn("which aggregates fill up first?", [
        tool_calls(("capacity_forecast", {"subject": {"scope": {"platform": "oceanstor", "kind": "pool"}},
                                          "level": level})),
        tool_calls(("compose_answer", drafts)), tool_calls(("compose_answer", drafts))])
    assert not schemas.errors(message, "message")
    [claim] = message["claims"]
    assert claim["kind"] == "ranking" and claim["verification"]["passed"], claim["text"]
    return claim


def test_zero_days_to_a_level_ng_puts_the_object_far_below_is_not_ranked_and_says_why(turn, world, fake_ng):
    claim = _ranked(turn, fake_ng, 100)
    names = [one["label"].split(" ")[0] for one in claim["top"]]
    # aggr_ninety (94 % used) may reach 100 % within NG's first forecast step: its 0 days stand (review of 5 Oct)
    assert names == ["aggr_ninety", "aggr_full", "aggr_growing"], claim["text"]
    assert "XorMon gives 0 days to that level, while XorMon's own current values put it far below that level" in claim[
        "text"], claim["text"]


def test_counterexample_zero_days_to_a_level_already_passed_stays_a_forecast(turn, world, fake_ng):
    claim = _ranked(turn, fake_ng, 90)
    names = [one["label"].split(" ")[0] for one in claim["top"]]
    # aggr_full (95 %) and aggr_ninety (94 % used by its free capacity) are past 90 %: their 0 days stand
    assert names[:2] == ["aggr_full", "aggr_ninety"] and "aggr1_ssd" not in names, claim["text"]
    assert [one["value"]["text"] for one in claim["top"][:2]] == ["0 days", "0 days"]


def test_the_row_keeps_ngs_reason_code_of_its_own():
    assert BELOW_LEVEL_NOW == "below_level_now"


def test_a_forecast_naming_no_object_over_a_within_days_read_is_said_as_its_ranking(turn, world, fake_ng):
    # q21c-2 (5 Oct): "what will be full within 30 days?" - a forecast draft over the whole read went unanswered
    fake_ng.add("POST", "exporter/capacity", body=by_scope("oceanstor", "pool"),
                response=answer(AGGREGATES[0], AGGREGATES[3]))
    drafts = {"claims": [{"kind": "forecast", "result_refs": ["r_1"], "note": "none reach 100 % within 30 days"}],
              "language": "en"}
    message, _ = turn("what will be full within 30 days?", [
        tool_calls(("capacity_forecast", {"subject": {"scope": {"platform": "oceanstor", "kind": "pool"}},
                                          "level": 100, "within_days": 30})),
        tool_calls(("compose_answer", drafts)), tool_calls(("compose_answer", drafts))])
    assert not schemas.errors(message, "message")
    [claim] = message["claims"]
    assert claim["kind"] == "ranking" and claim["verification"]["passed"], claim
    assert "does not reach 100 % within 30 days" in claim["text"], claim["text"]
    assert "XorMon gives 0 days to that level" in claim["text"], claim["text"]


def test_counterexample_a_forecast_of_one_named_object_stays_its_forecast(turn, world, fake_ng):
    fake_ng.add("POST", "exporter/capacity", body=by_scope("oceanstor", "pool"),
                response=answer(AGGREGATES[0], AGGREGATES[3]))
    drafts = {"claims": [{"kind": "forecast", "result_refs": ["r_1"], "subject": {"object_refs": ["o_2"]}}],
              "language": "en"}
    message, _ = turn("when will aggr_growing be full?", [
        tool_calls(("capacity_forecast", {"subject": {"scope": {"platform": "oceanstor", "kind": "pool"}},
                                          "level": 100, "within_days": 30})),
        tool_calls(("compose_answer", drafts)), tool_calls(("compose_answer", drafts))])
    kinds = [claim["kind"] for claim in message["claims"]]
    assert "ranking" not in kinds, message["claims"]
