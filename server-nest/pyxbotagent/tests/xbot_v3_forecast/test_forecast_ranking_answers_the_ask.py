"""A ranking of NG's capacity forecast answers what fills first and each one's forecast, and the prompt says so."""

from __future__ import annotations

import json

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.compose.asked import SAID, SAID_UNNAMED
from pyxbotagent.core import schemas
from tests.xbot_v3_forecast.forecastworld import answer, by_scope
from tests.xbot_v3_forecast.test_forecast_ranking import POOLS_OF_THE_CLASS

CLASS_POOLS = {"subject": {"scope": {"class": "storage", "kind": "pool"}}}


def ranking_turn(turn, fake_ng, form: str, *rows) -> dict:
    fake_ng.add("POST", "exporter/capacity", body=by_scope(None, "pool", "storage"), response=answer(*rows))
    drafts = {"claims": [{"kind": "ranking", "result_refs": ["r_1"]}],
              "asked": [{"form": form, "about": [], "quantity": "days until full"}], "language": "en"}
    message, _ = turn("rank the pools by days until full, soonest first", [
        tool_calls(("capacity_forecast", CLASS_POOLS)), tool_calls(("compose_answer", drafts)),
        tool_calls(("compose_answer", drafts))])
    assert not schemas.errors(message, "message")
    return message


def test_a_forecast_ranking_answers_what_needs_attention_first(turn, world, fake_ng):
    message = ranking_turn(turn, fake_ng, "priority", *POOLS_OF_THE_CLASS)
    [claim] = message["claims"]
    assert claim["kind"] == "ranking" and claim["verification"]["passed"], claim["text"]
    assert SAID["priority"] not in json.dumps(message)


def test_a_forecast_ranking_answers_a_forecast_asked_of_the_whole_kind(turn, world, fake_ng):
    message = ranking_turn(turn, fake_ng, "forecast", *POOLS_OF_THE_CLASS)
    assert message["claims"][0]["verification"]["passed"]
    assert SAID_UNNAMED["forecast"] not in json.dumps(message)


def test_counterexample_a_forecast_ranking_never_answers_a_state_asked(turn, world, fake_ng):
    message = ranking_turn(turn, fake_ng, "state", *POOLS_OF_THE_CLASS)
    assert message["claims"][0]["verification"]["passed"]
    assert SAID_UNNAMED["state"] in json.dumps(message)


def test_the_prompt_names_the_forecast_among_the_reads_a_ranking_rests_on():
    from pyxbotagent.agent.prompt import INSTRUCTIONS

    rule = next(line for line in INSTRUCTIONS.splitlines() if line.startswith("8. "))
    recipe = next(line for line in INSTRUCTIONS.splitlines() if line.startswith("- ranking: "))
    assert "capacity_forecast" in rule and "capacity_forecast" in recipe
