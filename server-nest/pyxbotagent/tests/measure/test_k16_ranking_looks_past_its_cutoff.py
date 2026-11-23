"""K16: a ranking asks NG for a few rows past its cut, keeps only the rows asked for (rows, refs, the set and what
it left out), and keeps the rows past the cut that have exactly the value of its last place, so the answer can say
that place is shared. No tie keeps nothing. Every name here is made up."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, tool_ctx
from pyxbotagent.tools import measure  # noqa: F401 - registers the tools
from pyxbotagent.tools.companions import TIE_LOOK
from pyxbotagent.tools.measure import AGGREGATE_PATH
from pyxbotagent.tools.registry import REGISTRY

HOUR_MS = 3_600_000
LAST_HOUR = {"kind": "rolling", "rolling": "lastHour"}

POE = dict(platform="fortiswitch", kind="physical", key="poe_power_watt", label="PoE Power", unit="watt",
           shortcut="W")
CPU = dict(platform="vmware", kind="vm", key="cpu_percent", label="CPU", unit="percent", shortcut="%")


def _metric(store, ctx, case: dict[str, Any]) -> str:
    ref = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric",
                     grain=Grain(platform=case["platform"], kind=case["kind"]), key=case["key"], unit=case["unit"],
                     label=case["label"], direction="higher_is_worse", source="ng-metadata",
                     origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    store.put_measure_ref(ctx, ref)
    return ref.ref


def _rows(case: dict[str, Any], values: list[tuple[str, str, float]]) -> list[dict[str, Any]]:
    return [{"item_id": f"{parent}-{name}-{index}", "label": name, "hw_type": case["platform"],
             "subsystem": case["kind"], "parent": parent, "contributed_key": case["key"], "unit": case["unit"],
             "unit_shortcut": case["shortcut"], "value": value}
            for index, (name, parent, value) in enumerate(values)]


def _ranked(store, ctx, fake_ng, clock, case: dict[str, Any], limit: int, values: list[tuple[str, str, float]],
            count: int):
    metric = _metric(store, ctx, case)
    start = SAMPLE_NOW_MS - HOUR_MS
    body = {"values": "avg", "metric": [case["key"]], "scope": {"kind": case["kind"], "platforms": [case["platform"]]},
            "start": start, "end": SAMPLE_NOW_MS, "ordering": {"direction": "desc", "limit": limit + TIE_LOOK}}
    items = _rows(case, values)
    fake_ng.add("POST", AGGREGATE_PATH, body=body, response={
        "metadata": {"total": count, "returned": len(items), "interval": 1, "metric": [case["key"]],
                     "coverage": [{"platform": case["platform"], "key": case["key"], "items_count": count}],
                     "windows": [{"label": "custom", "start": start // 1000, "end": SAMPLE_NOW_MS // 1000}]},
        "items": items})
    outcome = REGISTRY.call("read_metrics", tool_ctx(call=ctx, sentence=None, catalog=StaticCatalog(), clock=clock),
                            store, fake_ng, {"subject": {"scope": {"kind": case["kind"], "platform": case["platform"]}},
                                             "measure_ref": metric, "period": LAST_HOUR,
                                             "ordering": {"direction": "desc", "limit": limit}})
    schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
    assert outcome.ok, outcome.to_json()
    return metric, outcome.answer


def _composed(store, ctx, clock, answer, metric: str) -> dict[str, Any]:
    env = ComposeEnv(ctx=ctx, store=store, ng=None, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={answer.refs_out.result_ref})
    draft = {"kind": "ranking", "subject": {"object_refs": [], "selection_ref": answer.refs_out.selection_ref},
             "result_refs": [answer.refs_out.result_ref], "measure_ref": metric}
    message = build_message(compose_answer([draft], env), thread_id=ctx.thread_id, turn_seq=1, created_at=clock(),
                            trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message"), schemas.errors(message, "message")
    return message


def test_a_top_three_of_ports_keeps_three_and_says_the_fourth_shares_the_third_place(store, ctx, fake_ng, clock):
    values = [("port2", "Switch01", 6.1), ("port2", "Switch01", 6.1), ("port1", "Switch01", 6.0),
              ("port1", "Switch01", 6.0), ("port3", "Switch01", 0.0), ("port4", "Switch01", 0.0),
              ("port5", "Switch01", 0.0), ("port6", "Switch01", 0.0)]
    metric, answer = _ranked(store, ctx, fake_ng, clock, POE, 3, values, count=56)

    assert len(answer.rows) == 3 and len(answer.refs_out.object_refs) == 3
    assert answer.narrowed.asked == 56 and answer.narrowed.outside == 53
    selection = store.get_selection(ctx, answer.refs_out.selection_ref)
    assert len(selection.item_ids) == 3
    data = store.read_result_data(ctx, answer.refs_out.result_ref)
    assert len(data["rows"]) == 3
    assert data["ties_beyond"]["count"] == 1 and data["ties_beyond"]["position"] == 3
    assert data["ties_beyond"]["names"] == [{"name": "port1", "parent": "Switch01"}]
    assert answer.summary["ties_beyond"]["count"] == 1

    message = _composed(store, ctx, clock, answer, metric)
    [claim] = message["claims"]
    assert claim["ties"]["count"] == 1 and claim["ties"]["at_least"] is False and len(claim["top"]) == 3
    notes = [badge["text"] for badge in message["blocks"][0]["badges"] if badge["kind"] == "note"]
    assert [one for one in notes if one.startswith("Place 3 is shared: 1 more ")
            and one.endswith("has the same 6 W (port1 on Switch01).")]
    assert not schemas.errors(claim, "claim#/$defs/Claim")


def test_every_row_looked_at_past_the_cut_tying_is_said_as_at_least(store, ctx, fake_ng, clock):
    values = [("vm-a", "esx-1", 90.0), ("vm-b", "esx-1", 40.0)] + [(f"vm-{n}", "esx-2", 40.0) for n in range(5)]
    metric, answer = _ranked(store, ctx, fake_ng, clock, CPU, 2, values, count=30)

    data = store.read_result_data(ctx, answer.refs_out.result_ref)
    assert data["ties_beyond"]["count"] == TIE_LOOK and data["ties_beyond"]["at_least"] is True
    message = _composed(store, ctx, clock, answer, metric)
    [claim] = message["claims"]
    assert claim["ties"]["at_least"] is True
    notes = [badge["text"] for badge in message["blocks"][0]["badges"] if badge["kind"] == "note"]
    assert [one for one in notes if one.startswith(f"Place 2 is shared: at least {TIE_LOOK} more ")]


@pytest.mark.parametrize("case", [POE, CPU])
def test_counterexample_no_row_past_the_cut_with_the_same_value_keeps_no_tie(store, ctx, fake_ng, clock, case):
    values = [("a", "p", 9.0), ("b", "p", 7.0), ("c", "p", 6.9), ("d", "p", 6.0)]
    metric, answer = _ranked(store, ctx, fake_ng, clock, case, 2, values, count=4)

    assert len(answer.rows) == 2 and "ties_beyond" not in answer.summary
    assert "ties_beyond" not in store.read_result_data(ctx, answer.refs_out.result_ref)
    message = _composed(store, ctx, clock, answer, metric)
    assert "ties" not in message["claims"][0]
    assert not [badge for badge in message["blocks"][0]["badges"] if "is shared" in badge["text"]]


def test_counterexample_a_draft_showing_fewer_rows_than_were_read_says_no_tie_of_the_cut_it_does_not_show(
        store, ctx, fake_ng, clock):
    values = [("port2", "Switch01", 6.1), ("port1", "Switch01", 6.0), ("port1", "Switch02", 6.0),
              ("port3", "Switch01", 0.0)]
    metric, answer = _ranked(store, ctx, fake_ng, clock, POE, 2, values, count=56)
    assert store.read_result_data(ctx, answer.refs_out.result_ref)["ties_beyond"]["count"] == 1

    env = ComposeEnv(ctx=ctx, store=store, ng=None, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={answer.refs_out.result_ref})
    draft = {"kind": "ranking", "subject": {"object_refs": [], "selection_ref": answer.refs_out.selection_ref},
             "result_refs": [answer.refs_out.result_ref], "measure_ref": metric, "top_n": 1}
    message = build_message(compose_answer([draft], env), thread_id=ctx.thread_id, turn_seq=1, created_at=clock(),
                            trace=[], usage=None, turn_ms=0)
    [claim] = message["claims"]
    assert len(claim["top"]) == 1 and "ties" not in claim


def test_a_ranking_whose_every_place_and_the_rows_past_the_cut_tie_is_said_as_no_ranking(store, ctx, fake_ng, clock):
    # 4 Oct: every VM had 0 snapshots and ten of them were shown as "the top 10"
    values = [(f"vm-{n}", "esx-1", 0.0) for n in range(3 + TIE_LOOK)]
    metric, answer = _ranked(store, ctx, fake_ng, clock, CPU, 3, values, count=182)

    message = _composed(store, ctx, clock, answer, metric)
    [claim] = message["claims"]
    assert claim["ties"]["at_least"] is True
    text = claim["text"].casefold()
    # the window read stays said (review of 5 Oct)
    assert text.startswith("no vm ranks above another by cpu, in the last hour, ending now ("), claim["text"]
    assert "): at least " in text
    assert "of the 182 vms have the same 0 %, so there is no top 3." in text
    assert not schemas.errors(claim, "claim#/$defs/Claim")
    # the title never says a top either (live 11 Oct: "Top 5 of 12 ESXis by Memory" over "there is no top 5")
    titles = [block.get("title") for block in message["blocks"] if block.get("title")]
    assert titles and all(not title.startswith("Top ") and "none ranks above another" in title for title in titles), \
        titles


def test_counterexample_a_top_place_above_a_shared_last_place_stays_a_ranking(store, ctx, fake_ng, clock):
    values = [("vm-a", "esx-1", 90.0), ("vm-b", "esx-1", 40.0)] + [(f"vm-{n}", "esx-2", 40.0) for n in range(5)]
    metric, answer = _ranked(store, ctx, fake_ng, clock, CPU, 2, values, count=30)
    [claim] = _composed(store, ctx, clock, answer, metric)["claims"]
    assert "no top" not in claim["text"] and claim["top"][0]["label"].startswith("vm-a")


def test_a_cut_of_a_set_read_over_two_platforms_is_never_titled_by_the_platform_its_shown_rows_share(
        store, ctx, fake_ng, clock):
    # 4 Oct: "Top 10 of 182 VMware VMs" over 100 VMware and 82 Nutanix VMs
    metric = _metric(store, ctx, CPU)
    start = SAMPLE_NOW_MS - HOUR_MS
    items = _rows(CPU, [(f"vm-{n}", "esx-1", 90.0 - n) for n in range(3 + TIE_LOOK)])
    body = {"values": "avg", "metric": ["cpu_percent"], "scope": {"kind": "vm", "platforms": ["vmware", "nutanix"]},
            "start": start, "end": SAMPLE_NOW_MS, "ordering": {"direction": "desc", "limit": 3 + TIE_LOOK}}
    fake_ng.add("POST", AGGREGATE_PATH, body=body, response={
        "metadata": {"total": 182, "returned": len(items), "interval": 1, "metric": ["cpu_percent"],
                     "coverage": [{"platform": "vmware", "key": "cpu_percent", "items_count": 100},
                                  {"platform": "nutanix", "key": "cpu_percent", "items_count": 82}],
                     "windows": [{"label": "custom", "start": start // 1000, "end": SAMPLE_NOW_MS // 1000}]},
        "items": items})
    outcome = REGISTRY.call("read_metrics", tool_ctx(call=ctx, sentence=None, catalog=StaticCatalog(), clock=clock),
                            store, fake_ng, {"subject": {"scope": {"kind": "vm", "platforms": ["vmware", "nutanix"]}},
                                             "measure_ref": metric, "period": LAST_HOUR,
                                             "ordering": {"direction": "desc", "limit": 3}})
    assert outcome.ok, outcome.to_json()
    message = _composed(store, ctx, clock, outcome.answer, metric)
    titles = [block.get("title") for block in message["blocks"] if block.get("title")]
    assert titles and all("vmware" not in title.casefold() for title in titles), titles
    # the three shown share host esx-1, the 182 do not
    assert titles == ["Top 3 of 182 objects by CPU"], titles


def test_a_whole_set_shown_whose_every_place_holds_one_value_is_said_as_no_ranking(store, ctx, fake_ng, clock):
    # 5 Oct: "Top 8 Devices by health problems begun", every one of the 8 with 0 changes
    values = [(f"vm-{n}", "esx-1", 0.0) for n in range(3)]
    metric, answer = _ranked(store, ctx, fake_ng, clock, CPU, 5, values, count=3)

    [claim] = _composed(store, ctx, clock, answer, metric)["claims"]
    text = claim["text"].casefold()
    assert text.startswith("no vm ranks above another by cpu, in the last hour, ending now ("), claim["text"]
    assert text.endswith("): all 3 vms have the same 0 %.") and "ties" not in claim


def test_counterexample_values_that_only_round_alike_stay_a_ranking(store, ctx, fake_ng, clock):
    # review of 5 Oct: 12.04 % and 11.96 % both read "12 %", yet one ranks above the other
    metric, answer = _ranked(store, ctx, fake_ng, clock, CPU, 5, [("vm-a", "esx-1", 12.04), ("vm-b", "esx-1", 11.96)],
                             count=2)
    [claim] = _composed(store, ctx, clock, answer, metric)["claims"]
    assert "ranks above another" not in claim["text"] and claim["top"][0]["label"].startswith("vm-a"), claim["text"]


def test_counterexample_a_cut_without_rows_past_it_or_one_place_stays_a_ranking(store, ctx, fake_ng, clock):
    # NG holds more than it showed and told nothing of the rest: the places shown may still lead
    metric, answer = _ranked(store, ctx, fake_ng, clock, CPU, 2, [("vm-a", "esx-1", 5.0), ("vm-b", "esx-1", 5.0)],
                             count=30)
    [claim] = _composed(store, ctx, clock, answer, metric)["claims"]
    assert "ranks above another" not in claim["text"]
    metric, answer = _ranked(store, ctx, fake_ng, clock, CPU, 5, [("vm-c", "esx-1", 5.0)], count=1)
    [claim] = _composed(store, ctx, clock, answer, metric)["claims"]
    assert "ranks above another" not in claim["text"]
