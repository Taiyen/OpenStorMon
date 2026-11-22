"""An alert count counts rules, not rows; a numeric column parses NG's text values, a text column keeps them as-is."""

from __future__ import annotations

from typing import Any

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.testing import StaticCatalog
from pyxbotagent.tools import state
from pyxbotagent.tools.state import number_by_column

FIRST_PAGE = {"page": 1, "limit": state.ALERT_PAGE}


def _fired(item_id: str, name: str, value: Any) -> dict[str, Any]:
    return {"item_id": item_id, "label": name, "hw_type": "vmware", "subsystem": "vm", "overlimit": value,
            "triggered": "2026-09-24T07:50:00.000Z"}


def _rule(rule_id: str, *items: dict[str, Any]) -> dict[str, Any]:
    return {"alerting_id": rule_id, "state": "active", "level": "warning",
            "metric": {"key": "io_latency", "label": "IO latency", "unit": "ms"}, "limit": 100,
            "triggered": "2026-09-24T07:50:00.000Z",
            "alerting_group": {"alerting_group_id": "g-1", "label": "Latency"}, "items": list(items)}


def _active(*rules: dict[str, Any]) -> dict[str, Any]:
    return {"as_of": "2026-09-24T07:59:30.000Z", "state": "active", "count": len(rules), "page": 1,
            "limit": state.ALERT_PAGE, "events": list(rules)}


def _compose(ctx, store, clock, *drafts: dict[str, Any]) -> dict[str, Any]:
    env = ComposeEnv(ctx=ctx, store=store, ng=None, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={one.ref for one in store.list_results(ctx)})
    message = build_message(compose_answer(list(drafts), env), thread_id=ctx.thread_id, turn_seq=1,
                            created_at=clock(), trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message")
    return message


def test_one_rule_on_six_objects_is_said_as_one_rule_on_six_objects(run, fake_ng, ctx, store, clock):
    fake_ng.add("GET", "alerting/active", params=FIRST_PAGE, response=_active(
        _rule("a-1", *[_fired(f"i-{n}", f"app0{n}", "150") for n in range(6)])))
    result_ref = run("alerts_active", {}, sentence="show active alerts").answer.refs_out.result_ref
    message = _compose(ctx, store, clock, {"kind": "count", "result_refs": [result_ref]})
    [claim] = message["claims"]
    assert claim["verification"]["passed"] and claim["count"] == 1
    assert claim["text"].startswith("1 active alert rule (on 6 objects")
    block = message["blocks"][0]
    assert block["type"] == "table" and block["title"] == "1 active alert rule on 6 objects"
    assert block["config"]["data_ref"]["total"] == 6


def test_two_rules_on_one_object_each_count_two_rules_on_two_objects(run, fake_ng, ctx, store, clock):
    fake_ng.add("GET", "alerting/active", params=FIRST_PAGE, response=_active(
        _rule("a-1", _fired("i-1", "app01", "150")), _rule("a-2", _fired("i-2", "app02", "120"))))
    result_ref = run("alerts_active", {}, sentence="show active alerts").answer.refs_out.result_ref
    [claim] = _compose(ctx, store, clock, {"kind": "count", "result_refs": [result_ref]})["claims"]
    assert claim["count"] == 2 and claim["text"].startswith("2 active alert rules (on 2 objects")


def test_a_value_ng_sends_as_text_is_a_number_in_its_number_column(run, fake_ng, stored):
    fake_ng.add("GET", "alerting/active", params=FIRST_PAGE, response=_active(
        _rule("a-1", _fired("i-1", "app01", "18683.566666666666"), _fired("i-2", "app02", "not measured"))))
    outcome = run("alerts_active", {}, sentence="show active alerts")
    result, data = stored(outcome.answer.refs_out.result_ref)
    column = next(one for one in result.columns if one.key == "overlimit")
    assert column.kind == "number"
    values = {row["name"]: row["overlimit"] for row in data["rows"]}
    assert values["app01"] == 18683.566666666666
    assert values["app02"] == "not measured"
    page = {row["name"]: row for row in outcome.answer.rows}
    assert page["app01"]["overlimit"] == 18683.566666666666 and "ui_path" not in page["app01"]


def test_a_column_of_text_keeps_an_address_a_version_and_an_id_as_written():
    for value in ("10.22", "24.04", "0012", "1e3"):
        assert number_by_column(value, "text") == value
    assert number_by_column("18683.5", "number") == 18683.5
    assert number_by_column("42", "number") == 42 and isinstance(number_by_column("42", "number"), int)
    assert number_by_column("nan", "number") == "nan"
    assert number_by_column(7, "text") == 7
