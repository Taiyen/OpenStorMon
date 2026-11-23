"""One object's two quantities computed against each other ('read to write ratio of vol_db_25') are one value: code
computes it from the object's own row, and the answer says it with what it was computed of. A missing input or a
zero divisor gives no value, never 0; a table with several computed columns needs the column named."""

from __future__ import annotations

import json

from typing import Any

import pytest

from pyxbotagent.compose import ComposeEnv, compose_answer
from pyxbotagent.testing import StaticCatalog

from .conftest import LAST_WEEK, Estate

#: Average read and write IOPS of three PowerFlex volumes over a week, as NG holds them.
VOLUMES = [("v-25", "vol_db_25", "SIM - powerflex", 155.0, 59.0),
           ("v-26", "vol_db_26", "SIM - powerflex", 80.0, 0.0),
           ("v-27", "vol_db_27", "SIM - powerflex", 12.0, None)]
SCOPE = {"platform": "powerflex", "kind": "volume"}
RATIO = [{"op": "ratio", "a": "column_1", "b": "column_2"}]


def _estate(ng) -> Estate:
    return Estate(ng, class_="storage", platform="powerflex", kind="volume", members=[one[:3] for one in VOLUMES],
                  metrics={"read_io": ("IO Read", "quantity", {one[0]: one[3] for one in VOLUMES}),
                           "write_io": ("IO Write", "quantity", {one[0]: one[4] for one in VOLUMES})},
                  labels=("Storage", "PowerFlex", "Volume"))


def _env(ctx, store, ng, clock, *refs: str) -> ComposeEnv:
    return ComposeEnv(ctx=ctx, store=store, ng=ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                      fresh_results=set(refs))


def _held(run, estate: Estate) -> dict[str, Any]:
    """The two measures and an object ref for each volume, as a ranking by reads hands them out."""
    read = run("capabilities", {"scope": SCOPE, "query": "read"}).refs_out.measure_refs[0].ref
    write = run("capabilities", {"scope": SCOPE, "query": "write"}).refs_out.measure_refs[0].ref
    estate.ranked("read_io", direction="desc", limit=3)
    ranked = run("read_metrics", {"subject": {"scope": SCOPE}, "measure_ref": read, "period": LAST_WEEK,
                                  "ordering": {"direction": "desc", "limit": 3}})
    refs = {row["name"]: row["object_ref"] for row in ranked.rows}
    return {"read": read, "write": write, "refs": refs, "selection": ranked.refs_out.selection_ref}


def _table(run, estate: Estate, held: dict[str, Any], names: list[str], derived: list[dict[str, Any]]) -> str:
    ids = [one[0] for one in VOLUMES if one[1] in names]
    estate.access(ids)
    estate.table(ids)
    answer = run("read_table", {"object_refs": [held["refs"][name] for name in names],
                                "columns": [[held["read"]], [held["write"]]], "period": LAST_WEEK, "values": "avg",
                                "derived": derived})
    return answer.refs_out.result_ref


def test_one_volumes_read_to_write_ratio_is_one_value_with_both_inputs(fake_ng, run, ctx, store, clock):
    estate = _estate(fake_ng)
    held = _held(run, estate)
    result = _table(run, estate, held, ["vol_db_25"], RATIO)
    composed = compose_answer([{"kind": "value", "result_refs": [result],
                                "row": {"object_ref": held["refs"]["vol_db_25"]}}],
                              _env(ctx, store, fake_ng, clock, result))
    assert not composed.failed, composed.failed
    claim = composed.parts[0].claim
    assert claim["kind"] == "value" and claim["value"]["number"] == pytest.approx(155 / 59)
    assert claim["value"]["text"] == "2.63 : 1"
    assert "ratio of avg IO Read to avg IO Write of vol_db_25".lower() in claim["text"].lower()
    assert "Computed by code from avg IO Read 155 and avg IO Write 59." in claim["text"]
    assert any(check.startswith("R-DERIVED") for check in claim["verification"]["checks"])


def test_the_object_is_read_from_a_one_row_table_when_the_draft_names_none(fake_ng, run, ctx, store, clock):
    estate = _estate(fake_ng)
    held = _held(run, estate)
    result = _table(run, estate, held, ["vol_db_25"], RATIO)
    composed = compose_answer([{"kind": "value", "result_refs": [result]}], _env(ctx, store, fake_ng, clock, result))
    assert not composed.failed, composed.failed
    assert composed.parts[0].claim["value"]["text"] == "2.63 : 1"


def test_a_zero_divisor_or_a_missing_input_gives_no_value_never_zero(fake_ng, run, ctx, store, clock):
    estate = _estate(fake_ng)
    held = _held(run, estate)
    result = _table(run, estate, held, ["vol_db_25", "vol_db_26", "vol_db_27"], RATIO)
    env = _env(ctx, store, fake_ng, clock, result)
    for name, why in (("vol_db_26", "divisor is zero"), ("vol_db_27", "avg IO Write has no value")):
        composed = compose_answer([{"kind": "value", "result_refs": [result],
                                    "row": {"object_ref": held["refs"][name]}}], env)
        assert composed.failed, name
        part = composed.parts[0]
        assert part.claim["verification"]["rule"] == "R-PRESENT"
        assert why in part.claim["text"] and " 0 " not in part.claim["text"], part.claim["text"]


def test_two_computed_columns_that_are_no_chain_need_the_column_named(fake_ng, run, ctx, store, clock):
    estate = _estate(fake_ng)
    held = _held(run, estate)
    both = RATIO + [{"op": "difference", "a": "column_1", "b": "column_2"}]
    result = _table(run, estate, held, ["vol_db_25"], both)
    env = _env(ctx, store, fake_ng, clock, result)
    row = {"object_ref": held["refs"]["vol_db_25"]}
    unnamed = compose_answer([{"kind": "value", "result_refs": [result], "row": row}], env)
    assert unnamed.failed and unnamed.parts[0].claim["verification"]["rule"] == "R-MEASURE"
    named = compose_answer([{"kind": "value", "result_refs": [result], "row": row, "column": "derived_2"}], env)
    assert not named.failed, named.failed
    assert named.parts[0].claim["value"]["number"] == pytest.approx(96.0)
    lacking = compose_answer([{"kind": "value", "result_refs": [result], "row": row, "column": "derived_9"}], env)
    assert lacking.failed and lacking.parts[0].claim["verification"]["rule"] == "R-MEASURE"


def test_a_chain_of_computed_columns_is_said_by_its_last_one(fake_ng, run, ctx, store, clock):
    estate = _estate(fake_ng)
    held = _held(run, estate)
    share = [{"op": "sum", "a": "column_1", "b": "column_2"}, {"op": "percent_of", "a": "column_1", "b": "derived_1"}]
    result = _table(run, estate, held, ["vol_db_25"], share)
    composed = compose_answer([{"kind": "value", "result_refs": [result],
                                "row": {"object_ref": held["refs"]["vol_db_25"]}}],
                              _env(ctx, store, fake_ng, clock, result))
    assert not composed.failed, composed.failed
    claim = composed.parts[0].claim
    assert claim["value"]["number"] == pytest.approx(155 / 214 * 100) and claim["value"]["unit"] == "%"


def test_a_plain_column_of_the_table_is_said_with_its_statistic(fake_ng, run, ctx, store, clock):
    estate = _estate(fake_ng)
    held = _held(run, estate)
    result = _table(run, estate, held, ["vol_db_25"], RATIO)
    composed = compose_answer([{"kind": "value", "result_refs": [result], "column": "column_2",
                                "row": {"object_ref": held["refs"]["vol_db_25"]}}],
                              _env(ctx, store, fake_ng, clock, result))
    assert not composed.failed, composed.failed
    claim = composed.parts[0].claim
    assert claim["value"]["number"] == pytest.approx(59.0)
    assert claim["text"].startswith("Average IO Write of vol_db_25"), claim["text"]


def test_a_value_of_an_object_the_table_does_not_hold_fails(fake_ng, run, ctx, store, clock):
    estate = _estate(fake_ng)
    held = _held(run, estate)
    result = _table(run, estate, held, ["vol_db_25"], RATIO)
    composed = compose_answer([{"kind": "value", "result_refs": [result],
                                "row": {"object_ref": held["refs"]["vol_db_26"]}}],
                              _env(ctx, store, fake_ng, clock, result))
    assert composed.failed and composed.parts[0].claim["verification"]["rule"] == "R-ROW-FOR-TARGET"


def test_a_table_names_its_set_one_way(fake_ng, run, refused):
    estate = _estate(fake_ng)
    held = _held(run, estate)
    both = refused("read_table", {"object_refs": [held["refs"]["vol_db_25"]], "selection_ref": held["selection"],
                                  "columns": [[held["read"]]], "period": LAST_WEEK, "values": "avg"})
    assert "not both" in both.to_json()["error"]["message"]
    neither = refused("read_table", {"columns": [[held["read"]]], "period": LAST_WEEK, "values": "avg"})
    assert "object_refs" in neither.to_json()["error"]["message"]


def test_the_whole_turn_says_the_ratio_asked(fake_ng, turn):
    from pyxbotagent.adapters.scripted import tool_calls

    from .conftest import call_with

    from pyxbotagent.tools import identity

    estate = _estate(fake_ng)
    estate.ranked("read_io", direction="desc", limit=3)
    estate.access(["v-25"])
    estate.table(["v-25"])
    fake_ng.add("GET", "architecture/search", params={"search": "vol_db_25", "limit": identity.SEARCH_READ},
                response={"metadata": {"start": 0, "end": 199, "max": 0, "page": 0},
                          "items": [estate.item(VOLUMES[0][:3])]})
    refs: dict[str, str] = {}

    def keep(name: str, answer: dict[str, Any]) -> None:
        if name in ("read", "write"):
            refs[name] = answer["refs_out"]["measure_refs"][0]["ref"]
        else:
            refs[name] = next(row["object_ref"] for row in answer["rows"] if row["name"] == "vol_db_25")

    steps = [
        tool_calls(("capabilities", {"scope": SCOPE, "query": "read"})),
        call_with("capabilities", lambda answer: (keep("read", answer), {"scope": SCOPE, "query": "write"})[1]),
        call_with("read_metrics", lambda answer: (keep("write", answer), {
            "subject": {"scope": SCOPE}, "measure_ref": refs["read"], "period": LAST_WEEK,
            "ordering": {"direction": "desc", "limit": 3}})[1]),
        call_with("read_table", lambda answer: (keep("vol", answer), {
            "object_refs": [refs["vol"]], "columns": [[refs["read"]], [refs["write"]]], "period": LAST_WEEK,
            "values": "avg", "derived": RATIO})[1]),
        call_with("compose_answer", lambda answer: {
            "claims": [{"kind": "value", "result_refs": [answer["refs_out"]["result_ref"]],
                        "row": {"object_ref": refs["vol"]}}],
            "asked": [{"form": "value", "about": [refs["vol"]], "quantity": "read to write ratio"}],
            "language": "en"}),
    ]
    message, _model = turn("read to write ratio of vol_db_25 over the last 7 days", steps)
    values = [claim for claim in message["claims"] if claim["kind"] == "value"]
    assert values and values[0]["verification"]["passed"], message["claims"]
    assert values[0]["value"]["text"] == "2.63 : 1"
    texts = " ".join(block.get("fallback_text") or "" for block in message["blocks"])
    assert "2.63 : 1" in texts, texts


# ---- one value computed from two values read apart (a value draft with derived)


def _two_reads(run, estate: Estate, held: dict[str, Any], *, write_period=LAST_WEEK) -> tuple[str, str]:
    estate.measured("read_io")
    estate.measured("write_io")
    read = run("read_metrics", {"subject": {"scope": SCOPE}, "measure_ref": held["read"], "period": LAST_WEEK})
    write = run("read_metrics", {"subject": {"scope": SCOPE}, "measure_ref": held["write"], "period": write_period})
    return read.refs_out.result_ref, write.refs_out.result_ref


def test_a_ratio_of_two_values_read_apart_is_one_value_with_both(fake_ng, run, ctx, store, clock):
    estate = _estate(fake_ng)
    held = _held(run, estate)
    read, write = _two_reads(run, estate, held)
    env = _env(ctx, store, fake_ng, clock, read, write)
    composed = compose_answer([{"kind": "value", "result_refs": [read, write], "derived": "ratio",
                                "row": {"object_ref": held["refs"]["vol_db_25"]}}], env)
    assert not composed.failed, composed.failed
    claim = composed.parts[0].claim
    assert claim["value"]["number"] == pytest.approx(155 / 59) and claim["value"]["text"] == "2.63 : 1"
    assert claim["text"].startswith("Ratio of average IO Read to average IO Write of vol_db_25"), claim["text"]
    assert "Computed by code from average IO Read 155 and average IO Write 59." in claim["text"]
    assert claim["source"]["result_refs"] == [read, write]
    share = compose_answer([{"kind": "value", "result_refs": [read, write], "derived": "percent_of",
                             "row": {"object_ref": held["refs"]["vol_db_25"]}}], env)
    assert share.parts[0].claim["value"]["number"] == pytest.approx(155 / 59 * 100)


def test_a_zero_or_missing_second_value_gives_no_value(fake_ng, run, ctx, store, clock):
    estate = _estate(fake_ng)
    held = _held(run, estate)
    read, write = _two_reads(run, estate, held)
    env = _env(ctx, store, fake_ng, clock, read, write)
    zero = compose_answer([{"kind": "value", "result_refs": [read, write], "derived": "ratio",
                            "row": {"object_ref": held["refs"]["vol_db_26"]}}], env)
    assert zero.failed and zero.parts[0].claim["verification"]["rule"] == "R-PRESENT"
    assert "is 0, so no ratio exists" in zero.parts[0].claim["text"]
    missing = compose_answer([{"kind": "value", "result_refs": [read, write], "derived": "difference",
                               "row": {"object_ref": held["refs"]["vol_db_27"]}}], env)
    assert missing.failed and missing.parts[0].claim["verification"]["rule"] in ("R-PRESENT", "R-ROW-FOR-TARGET")


def test_two_values_of_different_windows_are_never_computed_together(fake_ng, run, ctx, store, clock):
    estate = _estate(fake_ng)
    held = _held(run, estate)
    day = {"kind": "rolling", "rolling": "lastDay"}
    estate.measured("read_io")
    read = run("read_metrics", {"subject": {"scope": SCOPE}, "measure_ref": held["read"],
                                "period": LAST_WEEK}).refs_out.result_ref
    from pyxbotagent.testing import SAMPLE_NOW_MS
    from pyxbotagent.tools.measure import AGGREGATE_PATH
    items = [{**estate.item(one[:3]), "value": one[4], "unit": "quantity", "contributed_key": "write_io"}
             for one in VOLUMES if one[4] is not None]
    fake_ng.add("POST", AGGREGATE_PATH, body={"values": "avg", "metric": ["write_io"], "scope": {
        "class": "storage", "kind": "volume", "platforms": ["powerflex"]}, "start": SAMPLE_NOW_MS - 86_400_000,
        "end": SAMPLE_NOW_MS}, response={"items": items, "metadata": {
            "total": 3, "returned": len(items), "interval": 1,
            "coverage": [{"platform": "powerflex", "key": "write_io", "items_count": 3}],
            "windows": [{"label": "custom", "start": SAMPLE_NOW_MS // 1000 - 86_400, "end": SAMPLE_NOW_MS // 1000}]}})
    write = run("read_metrics", {"subject": {"scope": SCOPE}, "measure_ref": held["write"],
                                 "period": day}).refs_out.result_ref
    composed = compose_answer([{"kind": "value", "result_refs": [read, write], "derived": "ratio",
                                "row": {"object_ref": held["refs"]["vol_db_25"]}}],
                              _env(ctx, store, fake_ng, clock, read, write))
    assert composed.failed and composed.parts[0].claim["verification"]["rule"] == "R-COMPARABLE"


def test_a_derived_value_takes_two_reads_and_never_a_table(fake_ng, run, ctx, store, clock):
    estate = _estate(fake_ng)
    held = _held(run, estate)
    read, _write = _two_reads(run, estate, held)
    env = _env(ctx, store, fake_ng, clock, read)
    one = compose_answer([{"kind": "value", "result_refs": [read], "derived": "ratio",
                           "row": {"object_ref": held["refs"]["vol_db_25"]}}], env)
    assert one.failed and one.parts[0].claim["verification"]["rule"] == "R-DERIVED"
    table = _table(run, estate, held, ["vol_db_25"], RATIO)
    both = compose_answer([{"kind": "value", "result_refs": [table, read], "derived": "ratio",
                            "row": {"object_ref": held["refs"]["vol_db_25"]}}],
                          _env(ctx, store, fake_ng, clock, read, table))
    assert both.failed and both.parts[0].claim["verification"]["rule"] == "R-DERIVED"


def test_each_objects_peak_added_up_is_refused_as_a_total(fake_ng, run, refused):
    estate = _estate(fake_ng)
    held = _held(run, estate)
    outcome = refused("read_metrics", {"subject": {"scope": SCOPE}, "measure_ref": held["read"],
                                       "period": LAST_WEEK, "values": "max", "set_aggregate": "sum"})
    said = json.dumps(outcome.to_json()["error"])
    assert "no total" in said and "values sum" in said
