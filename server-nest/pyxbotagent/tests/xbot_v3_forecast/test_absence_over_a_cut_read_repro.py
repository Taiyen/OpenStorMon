"""An absence drafted over a forecast read cut by within_days: the rows the cut judged are said, or nothing passes."""

from __future__ import annotations

from pyxbotagent.core import schemas
from tests.xbot_v3_forecast.forecastworld import absence_then_count, answer, by_scope, row

OCEANSTOR_POOLS = {"subject": {"scope": {"kind": "pool", "platform": "oceanstor"}}}
#: Three pools with a forecast beyond 30 days, three NG gives no forecast for.
MIXED = [row("p-1", "pool-1", "OceanStor01", 40, 60), row("p-2", "pool-2", "OceanStor01", "365+", "365+"),
         row("p-3", "pool-3", "OceanStor01", 0, "365+"),
         *(row(f"p-{n}", f"pool-{n}", "OceanStor01", None, None, reason="analyzer_empty") for n in (4, 5, 6))]
WITH_A_FORECAST = ("pool-1", "pool-2", "pool-3")


def _whole_read_said(claims) -> None:
    print([(one["kind"], one["verification"]["passed"], one["text"]) for one in claims])  # shown when it fails
    passed = " ".join(one["text"] for one in claims if one["verification"]["passed"])
    assert (not passed or "with a forecast" in passed
            or all(name in passed for name in WITH_A_FORECAST)), [one["text"] for one in claims]


def test_an_absence_over_pools_none_due_within_the_days_never_says_only_those_without_a_forecast(turn, world,
                                                                                                fake_ng):
    fake_ng.add("POST", "exporter/capacity", body=by_scope("oceanstor", "pool"), response=answer(*MIXED))
    signature = schemas.tool_signatures()["capacity_forecast"]
    takes_days = "within_days" in str(signature)
    read = {**OCEANSTOR_POOLS, "within_days": 30} if takes_days else OCEANSTOR_POOLS
    _whole_read_said(absence_then_count(turn, "which oceanstor pools are going to be full within 30 days?", read))
