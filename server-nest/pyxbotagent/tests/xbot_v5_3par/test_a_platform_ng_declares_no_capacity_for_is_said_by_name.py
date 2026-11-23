"""A platform NG declares no total, used or free for is said once by name; the other platforms keep their values."""

from __future__ import annotations

import pytest

from pyxbotagent.compose.base import ComposeEnv
from pyxbotagent.compose.claims import compose_answer
from pyxbotagent.testing import StaticCatalog, tool_ctx
from pyxbotagent.tools.registry import call_tool
from tests.xbot_capacity.test_capacity_table import world

from .conftest import (COLUMNS, LAB_3PAR_METRICS, LAB_3PAR_POOLS, POOLS, lab, mixed, role_values, says_why,
                       sentences, values, with_roles)

POOLS_ASKED = "Give me a list of all storage pools with capacity (total, used, free)"
STORAGE_POOLS = {"scope": {"class": "storage", "kind": "pool"}}
AGGREGATE = "exporter/timeseries/aggregate"


def _marked(key: str) -> list[dict]:
    """The lab's 3PAR metrics with one of them marked by NG as its capacity family's usual metric."""
    return [{**row, "family_default": row["metric"] == key or row["family_default"]} for row in LAB_3PAR_METRICS]


def _composed_badges(answer, ctx, store, ng, clock) -> list[str]:
    env = ComposeEnv(ctx=ctx, store=store, ng=ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={answer.refs_out.result_ref})
    composed = compose_answer([{"kind": "count", "result_refs": [answer.refs_out.result_ref]}], env)
    assert not composed.failed
    return [badge["text"] for part in composed.parts for badge in part.badges]


def test_a_mixed_table_keeps_the_values_of_the_others_and_names_3par_once(estate, run, ctx, store, fake_ng, clock):
    mixed(estate)
    answer = run("read_capacity_table", {**STORAGE_POOLS, **COLUMNS}, sentence=POOLS_ASKED)
    by_name = {row["name"]: row for row in answer.rows}
    assert by_name["FC_r6"]["total"] is None and by_name["FC_r6"]["total_status"] == "role_unavailable"
    assert {name: row["total"]["value"] for name, row in by_name.items() if row["platform"] != "3par"} == {
        one[1]: one[4] for one in POOLS if one[2] != "3par"}
    assert answer.summary["columns"]["total"]["with_value"] == 4
    said = _composed_badges(answer, ctx, store, fake_ng, clock)
    assert says_why(said, "3PAR") == ["NG declares no metric of 3PAR Pools as their total, used or free capacity;"]
    # what NG does record for them is said beside it, so the empty cells never read as nothing recorded
    assert "NG lists Allocated, Used Total, Used and Free for them but marks none of them as such." in sentences(said)
    assert not [one for one in sentences(said) if "declares no" in one and "3PAR" not in one]


def test_a_platform_whose_roles_ng_declares_gets_no_such_sentence(fake_ng, run):
    answer = run("read_capacity_table", world(fake_ng))
    assert answer.summary["task_complete"]
    assert "declares no" not in answer.summary["set_note"]


def test_only_the_columns_ng_declares_none_for_are_named(estate, run):
    # the older 3PAR stand-in keeps free as NG's role, total and used not
    metrics = {**{platform: with_roles(platform) for platform in ("eseries", "unity")},
               "3par": with_roles("3par")}
    estate.architecture(metrics=metrics).pools()
    role_values(estate)
    values(estate, "3par", "capacity_free", [POOLS[0]], [2048])
    answer = run("read_capacity_table", {**STORAGE_POOLS, **COLUMNS}, sentence=POOLS_ASKED)
    assert answer.rows[0]["free"]["value"] == 2048
    assert says_why([answer.summary["set_note"]], "3PAR") == [
        "NG declares no metric of 3PAR Pools as their total or used capacity;"], answer.summary["set_note"]


def test_with_nothing_ng_marks_usual_the_read_is_refused_with_only_the_sentence(estate, fake_ng, ctx, store, clock):
    # 11 Oct: a table of names with three empty columns answered nothing; the reason is the answer
    lab(estate)
    outcome = call_tool("read_capacity_table", tool_ctx(call=ctx, clock=clock), store, fake_ng,
                        {"scope": {"kind": "pool", "platform": "3par"}, **COLUMNS})
    assert not outcome.ok and outcome.refusal_code == "unknown_measure"
    assert outcome.refusal.message == ("NG declares no metric of 3PAR Pools as their total, used or free capacity; NG "
                                       "lists Allocated, Used Total, Used and Free for them but marks none of them "
                                       "as such.")
    assert not [path for _method, path, _body in fake_ng.requests if path == AGGREGATE]


@pytest.mark.parametrize("scope", ["3par", "mixed"])
def test_the_capacity_metric_ng_marks_usual_is_shown_under_its_label_beside_the_empty_roles(
        estate, run, ctx, store, fake_ng, clock, scope):
    marked = _marked("capacity_allocated")
    if scope == "3par":
        lab(estate, marked)
        pools, args = LAB_3PAR_POOLS, {"scope": {"kind": "pool", "platform": "3par"}, **COLUMNS}
    else:
        mixed(estate, marked)
        pools, args = [POOLS[0]], {**STORAGE_POOLS, **COLUMNS}
    values(estate, "3par", "capacity_allocated", pools, [(n + 4) * 2 ** 40 for n in range(len(pools))])
    answer = run("read_capacity_table", args, sentence=POOLS_ASKED)
    rows = {row["name"]: row for row in answer.rows}
    assert [rows[one[1]]["capacity_allocated"]["value"] for one in pools] == [
        (n + 4) * 2 ** 40 for n in range(len(pools))]
    assert all(rows[one[1]][role] is None and rows[one[1]][f"{role}_status"] == "role_unavailable"
               for one in pools for role in ("total", "used", "free"))
    assert all(row["capacity_allocated"] is None and row["capacity_allocated_status"] is None
               for row in answer.rows if row["platform"] != "3par")
    result = store.get_result(ctx, answer.refs_out.result_ref)
    [column] = [one for one in result.columns if one.key == "capacity_allocated"]
    assert (column.label, column.unit, column.unit_key) == ("Allocated", "B", "bytes")
    assert ("NG declares no metric of 3PAR Pools as their total, used or free capacity; its own capacity metric is shown instead: "
            "Allocated; NG lists Used Total, Used and Free for them but marks none of them as such.") in answer.summary["set_note"]
    assert says_why([answer.summary["set_note"]], "3PAR") == [
        "NG declares no metric of 3PAR Pools as their total, used or free capacity;"]
    read = [body for _method, path, body in fake_ng.requests if path == AGGREGATE and "scope" in body]
    assert [body["metric"] for body in read if body["scope"]["platforms"] == ["3par"]] == [["capacity_allocated"]]
    assert _composed_badges(answer, ctx, store, fake_ng, clock)


def test_a_usual_metric_of_another_family_or_without_a_stated_unit_is_not_shown(estate, fake_ng, ctx, store, clock):
    unstated = [{**row, "unit_state": "needs_evidence"} if row["metric"] == "capacity_allocated" else row
                for row in _marked("capacity_allocated")]
    lab(estate, unstated)
    outcome = call_tool("read_capacity_table", tool_ctx(call=ctx, clock=clock), store, fake_ng,
                        {"scope": {"kind": "pool", "platform": "3par"}, **COLUMNS})
    assert not outcome.ok and outcome.refusal_code == "unknown_measure"
    assert "shown instead" not in outcome.refusal.message


def test_the_sentence_names_ng_s_labels_not_its_keys(estate, run):
    renamed = [{**row, "label": "Allokiert"} if row["metric"] == "capacity_allocated" else row
               for row in _marked("capacity_allocated")]
    lab(estate, renamed)
    values(estate, "3par", "capacity_allocated", LAB_3PAR_POOLS, [2 ** 40] * 5)
    answer = run("read_capacity_table", {"scope": {"kind": "pool", "platform": "3par"}, **COLUMNS})
    assert answer.summary["set_note"].endswith("its own capacity metric is shown instead: Allokiert; NG lists Used "
                                               "Total, Used and Free for them but marks none of them as such.")
