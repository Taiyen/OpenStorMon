"""An absence drafted over a forecast read with more rows than hold refs: the whole read is said, or none of it."""

from __future__ import annotations

from tests.xbot_v3_forecast.forecastworld import absence_then_count, answer, by_scope, row


def test_one_platforms_pools_beyond_the_refs_made_are_never_left_unsaid(turn, world, fake_ng):
    fake_ng.add("POST", "exporter/capacity", body=by_scope("oceanstor", "pool"), response=answer(
        *(row(f"p-{n}", f"pool-{n}", "OceanStor01", None, None, reason="analyzer_empty") for n in range(30))))
    claims = absence_then_count(turn, "which oceanstor pools fill first?",
                                {"subject": {"scope": {"kind": "pool", "platform": "oceanstor"}}})
    said = {one["subject"]["object_refs"][0] for one in claims if one["kind"] == "forecast"}
    assert not said or len(said) == 30, [one["text"] for one in claims]


def test_counterexample_pools_that_all_hold_refs_are_each_said(turn, world, fake_ng):
    fake_ng.add("POST", "exporter/capacity", body=by_scope("oceanstor", "pool"), response=answer(
        *(row(f"p-{n}", f"pool-{n}", "OceanStor01", None, None, reason="analyzer_empty") for n in range(4))))
    claims = absence_then_count(turn, "which oceanstor pools fill first?",
                                {"subject": {"scope": {"kind": "pool", "platform": "oceanstor"}}})
    assert len(claims) == 4 and all(one["kind"] == "forecast" and one["verification"]["passed"] for one in claims)
