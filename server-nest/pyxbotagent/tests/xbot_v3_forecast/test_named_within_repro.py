"""A named pool read with within_days that its forecast lies beyond: said by NG's days, never as a read holding nothing."""

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.core import schemas
from pyxbotagent.tools import identity
from tests.xbot_v3_forecast.forecastworld import answer, by_ids, row
from tests.xbot_v3_forecast.test_forecast_ranking import search_answer
from pyxbotagent.testing.ng_rows import search_parents


def test_a_named_pool_beyond_the_days_asked_is_said_by_its_forecast(turn, world, fake_ng):
    # 'will pool-1 be full within 30 days?': the name settled, the read with within_days, then a forecast draft
    hit = {"item_id": "p-1", "label": "pool-1", "hw_type": "oceanstor", "subsystem": "pool", "class": "storage",
           **search_parents("OceanStor01", "os-a")}
    fake_ng.add("GET", "architecture/search", params={"search": "pool-1", "limit": identity.SEARCH_READ},
                response=search_answer(hit))
    fake_ng.add("POST", "exporter/capacity", body=by_ids("oceanstor", "pool", "p-1"),
                response=answer(row("p-1", "pool-1", "OceanStor01", 40, 60)))
    drafts = {"claims": [{"kind": "forecast", "result_refs": ["r_2"], "subject": {"object_refs": ["o_1"]}}],
              "asked": [{"form": "forecast", "about": ["o_1"]}], "language": "en"}
    message, _ = turn("will pool-1 be full within 30 days?", [
        tool_calls(("search_objects", {"query": "pool-1"})),
        tool_calls(("capacity_forecast", {"subject": {"object_ref": "o_1"}, "within_days": 30})),
        tool_calls(("compose_answer", drafts)), tool_calls(("compose_answer", drafts))])
    assert not schemas.errors(message, "message")
    text = " ".join(claim["text"] for claim in message["claims"])
    assert "holds nothing for pool-1" not in text, text
    assert all(claim["verification"]["passed"] for claim in message["claims"]), text


def test_two_named_pools_one_beyond_the_days_asked_are_both_said(turn, world, fake_ng):
    hits = [{"item_id": f"p-{n}", "label": f"pool-{n}", "hw_type": "oceanstor", "subsystem": "pool",
             "class": "storage", **search_parents("OceanStor01", "os-a")} for n in (1, 2)]
    for hit in hits:
        fake_ng.add("GET", "architecture/search", params={"search": hit["label"], "limit": identity.SEARCH_READ},
                    response=search_answer(hit))
    fake_ng.add("POST", "exporter/capacity", body=by_ids("oceanstor", "pool", "p-1", "p-2"),
                response=answer(row("p-1", "pool-1", "OceanStor01", 10, 20), row("p-2", "pool-2", "OceanStor01", 40, 60)))
    drafts = {"claims": [{"kind": "absence", "result_refs": ["r_3"], "subject": {"object_refs": ["o_1", "o_2"]}}],
              "asked": [{"form": "forecast", "about": ["o_1", "o_2"]}], "language": "en"}
    message, _ = turn("will pool-1 or pool-2 be full within 30 days?", [
        tool_calls(("search_objects", {"query": "pool-1"}), ("search_objects", {"query": "pool-2"})),
        tool_calls(("capacity_forecast", {"subject": {"object_refs": ["o_1", "o_2"]}, "within_days": 30})),
        tool_calls(("compose_answer", drafts)), tool_calls(("compose_answer", drafts))])
    assert not schemas.errors(message, "message")
    text = " ".join(claim["text"] for claim in message["claims"])
    assert "holds nothing for pool-2" not in text, text
