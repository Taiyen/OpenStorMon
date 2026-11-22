"""A configuration value is computed, filtered, ordered and said in the unit NG's typed value carries."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.compose import ComposeEnv, compose_answer
from pyxbotagent.testing import StaticCatalog

from .conftest import LAST_WEEK, Estate, call_with, last_answer

TIB = 2 ** 40
GIB = 2 ** 30
LIBRARIES = {"class": "backup", "platform": "commvault", "kind": "library"}
LIBRARY_MEMBERS = [("lib-1", "MagLib-Prod-MA01", "SIM - commvault"), ("lib-2", "TapeLib-IBMTS4500", "SIM - commvault")]
LABELS = {"total_capacity": "Total Capacity", "total_free_space": "Total Free Space"}


def _bytes(raw: str, number: float) -> dict[str, Any]:
    """NG's typed value of a printed quantity under a dictionary entry without a unit: bytes, from the print."""
    return {"value": number, "raw": raw, "unit": "bytes", "type": "number"}


#: The libraries as item_properties holds them; NG types '3360 TiB raw' as text, since it is no quantity.
AS_NG_TYPES = {
    "total_capacity": {"lib-1": _bytes("80 TiB", 80 * TIB),
                       "lib-2": {"value": "3360 TiB raw", "raw": "3360 TiB raw", "unit": None, "type": "string"}},
    "total_free_space": {"lib-1": _bytes("23.2 TiB", 23.2 * TIB), "lib-2": _bytes("176 TiB", 176 * TIB)},
}


def _libraries(ng, typed: dict[str, dict[str, dict[str, Any]]] = AS_NG_TYPES) -> Estate:
    estate = Estate(ng, class_="backup", platform="commvault", kind="library", members=LIBRARY_MEMBERS,
                    properties={key: (LABELS[key], None, None, {}) for key in typed},
                    labels=("Backup", "Commvault", "Library"))
    for key, values in typed.items():
        ng.add("POST", "exporter/configuration", body={"uuids": estate.ids, "typed": True, "properties": [key]},
               response=[{**estate.item(member), "configuration": {key: {**values[member[0]], "label": LABELS[key]}}}
                         for member in reversed(LIBRARY_MEMBERS)])
    return estate


def _library_args(run, extra: dict[str, Any]) -> dict[str, Any]:
    selection = run("list_objects", {"scope": LIBRARIES}).refs_out.selection_ref
    refs = {one.key: one.ref for one in run("capabilities", {"scope": LIBRARIES}).refs_out.measure_refs}
    return {"selection_ref": selection, "columns": [[refs["total_capacity"]], [refs["total_free_space"]]],
            "period": LAST_WEEK, "values": "avg", **extra}


def _composed(ctx, store, ng, clock, result: str, kind: str):
    env = ComposeEnv(ctx=ctx, store=store, ng=ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={result})
    return compose_answer([{"kind": kind, "result_refs": [result]}], env)


def test_used_space_is_computed_and_said_in_the_unit_ng_takes_from_the_print(fake_ng, run):
    _libraries(fake_ng)
    answer = run("read_table", _library_args(run, {"derived": [{"op": "difference", "a": "column_1",
                                                                "b": "column_2"}]}))
    cells = {row["name"]: row for row in answer.rows}
    used = cells["MagLib-Prod-MA01"]["derived_1"]
    assert used["value"] == pytest.approx(80 * TIB - 23.2 * TIB)
    assert used["unit"] == "B" and used["text"] == "56.8 TiB"
    assert cells["TapeLib-IBMTS4500"]["derived_1"] is None
    assert cells["TapeLib-IBMTS4500"]["derived_1_status"] == "operand_not_number"
    assert answer.summary["computed"]["derived_1"]["unit"] == "B"


def test_a_threshold_in_tib_is_set_against_the_bytes_ng_gives(fake_ng, run, ctx, store, clock):
    _libraries(fake_ng)
    answer = run("read_table", _library_args(run, {"filter": [{"column": "column_2", "op": "lt", "value": 50,
                                                               "unit": "TiB"}]}))
    assert [row["name"] for row in answer.rows] == ["MagLib-Prod-MA01"]
    assert answer.summary["filter"] == "Total Free Space below 50 TiB"
    assert answer.summary["judged"] == {"set_size": 2, "passed": 1, "not_passed": 1, "undecided": 0}
    composed = _composed(ctx, store, fake_ng, clock, answer.refs_out.result_ref, "count")
    assert not composed.failed, composed.failed
    assert "1 of the 2" in composed.parts[0].claim["text"] and "below 50 TiB" in composed.parts[0].claim["text"]


def test_a_small_bare_threshold_on_bytes_is_refused_with_the_unit_to_give(fake_ng, refused, run):
    # 5 Oct 2026, 289 run: 'pools above 80 %' sent as {value: 0.8} on Used in bytes let all 46 pools pass ('at least
    # 0.8 B'); nobody means 50 or 0.8 bytes, so the unit is asked for instead of judging every row as passing
    _libraries(fake_ng)
    outcome = refused("read_table", _library_args(run, {"filter": [{"column": "column_2", "op": "lt", "value": 50}]}))
    said = str(outcome.to_json())
    assert "has no unit" in said and "TiB" in said and "percent_of" in said


def test_a_computed_used_space_is_filtered_in_tib_against_the_bytes_ng_gives(fake_ng, run):
    _libraries(fake_ng)
    answer = run("read_table", _library_args(run, {
        "derived": [{"op": "difference", "a": "column_1", "b": "column_2"}],
        "filter": [{"column": "derived_1", "op": "gt", "value": 50, "unit": "TiB"}]}))
    assert [row["name"] for row in answer.rows] == ["MagLib-Prod-MA01"]
    assert answer.summary["judged"] == {"set_size": 2, "passed": 1, "not_passed": 0, "undecided": 1}
    assert answer.summary["filter"].endswith("above 50 TiB")


def test_a_number_given_in_tib_is_computed_against_the_bytes_ng_gives(fake_ng, run):
    _libraries(fake_ng)
    answer = run("read_table", _library_args(run, {"derived": [{"op": "difference", "a": "column_2", "b": 20,
                                                                "unit": "TiB"}]}))
    cells = {row["name"]: row["derived_1"] for row in answer.rows}
    assert cells["MagLib-Prod-MA01"]["text"] == "3.2 TiB" and cells["TapeLib-IBMTS4500"]["text"] == "156 TiB"
    assert answer.summary["computed"]["derived_1"]["label"].endswith("minus 20 TiB")


# a bare 50 on bytes is refused for its unit (test_a_small_bare_threshold_on_bytes_is_refused_with_the_unit_to_give)
@pytest.mark.parametrize("unit, said, kind", [("TiB", "1 of the 2", "count")])
def test_the_libraries_with_little_free_space_are_judged_in_the_unit_the_threshold_names(fake_ng, turn, unit, said,
                                                                                        kind):
    _libraries(fake_ng)
    held: dict[str, Any] = {}

    def capabilities(request: dict[str, Any]) -> Any:
        held["selection"] = last_answer(request)["refs_out"]["selection_ref"]
        return tool_calls(("capabilities", {"scope": LIBRARIES, "kind_of": "properties", "query": "free space"}))

    def table(request: dict[str, Any]) -> Any:
        refs = {one["key"]: one["ref"] for one in last_answer(request)["refs_out"]["measure_refs"]}
        condition = {"column": "column_1", "op": "lt", "value": 50, **({"unit": unit} if unit else {})}
        return tool_calls(("read_table", {"selection_ref": held["selection"], "columns": [[refs["total_free_space"]]],
                                          "period": {"kind": "latest"}, "values": "last", "filter": [condition]}))

    def compose(request: dict[str, Any]) -> Any:
        answer = last_answer(request)
        assert (answer.get("refs_out") or {}).get("result_ref"), answer
        return tool_calls(("compose_answer", {
            "claims": [{"kind": "count", "result_refs": [answer["refs_out"]["result_ref"]]}],
            "asked": [{"form": "which", "about": [answer["refs_out"]["selection_ref"]]}], "language": "en"}))

    message, _model = turn("libraries with less than 50 TiB free",
                           [tool_calls(("list_objects", {"scope": LIBRARIES})), capabilities, table, compose])
    claim = message["claims"][0]
    assert claim["kind"] == kind and claim["verification"]["passed"], message["claims"]
    assert claim["text"].startswith(said) and f"below 50 {unit or 'B'}" in claim["text"], claim["text"]


def test_free_space_is_ordered_by_the_bytes_ng_gives(fake_ng, run):
    _libraries(fake_ng)
    answer = run("read_table", _library_args(run, {"order_by": {"column": "column_2", "direction": "desc",
                                                                "limit": 2}}))
    assert [row["name"] for row in answer.rows] == ["TapeLib-IBMTS4500", "MagLib-Prod-MA01"]
    assert answer.summary["order"] == "highest Total Free Space first"


MIXED = {"total_capacity": {"lib-1": _bytes("80 TiB", 80 * TIB),
                            "lib-2": {"value": 512, "raw": "512", "unit": None, "type": "number"}},
         "total_free_space": AS_NG_TYPES["total_free_space"]}
OTHER_QUANTITY = {"total_capacity": {"lib-1": _bytes("80 TiB", 80 * TIB),
                                     "lib-2": {"value": 2.4e9, "raw": "2.4 GHz", "unit": "hertz", "type": "number"}},
                  "total_free_space": AS_NG_TYPES["total_free_space"]}


@pytest.mark.parametrize("typed", [MIXED, OTHER_QUANTITY])
@pytest.mark.parametrize("extra", [
    {"derived": [{"op": "difference", "a": "column_1", "b": "column_2"}]},
    {"derived": [{"op": "ratio", "a": "column_2", "b": "column_1"}]},
    {"filter": [{"column": "column_1", "op": "gt", "value": 50, "unit": "TiB"}]},
    {"filter": [{"column": "column_1", "op": "gt", "value": 50}]},
    {"order_by": {"column": "column_1", "direction": "desc", "limit": 2}},
])
def test_a_column_whose_values_ng_gives_in_different_units_is_refused_with_that_reason(fake_ng, run, refused,
                                                                                      typed, extra):
    _libraries(fake_ng, typed)
    outcome = refused("read_table", _library_args(run, extra))
    assert outcome.refusal_code == "malformed_request"
    assert "carry different units" in outcome.refusal.message and "Total Capacity" in outcome.refusal.message
    assert "does not convert" not in outcome.refusal.message
    assert "B" in outcome.refusal.detail["units"]


def test_a_column_of_different_units_is_still_read_plainly(fake_ng, run):
    _libraries(fake_ng, MIXED)
    answer = run("read_table", _library_args(run, {}))
    assert {row["name"]: row["column_1"]["value"] for row in answer.rows} == {"MagLib-Prod-MA01": 80 * TIB,
                                                                              "TapeLib-IBMTS4500": 512}


PLAIN = {"total_capacity": {"lib-1": {"value": 24, "raw": "24", "unit": None, "type": "number"},
                            "lib-2": {"value": 48, "raw": "48", "unit": None, "type": "number"}},
         "total_free_space": AS_NG_TYPES["total_free_space"]}


def test_a_threshold_with_a_unit_on_plain_numbers_is_refused_after_the_read_with_a_true_reason(fake_ng, run, refused):
    _libraries(fake_ng, PLAIN)
    outcome = refused("read_table", _library_args(run, {"filter": [{"column": "column_1", "op": "gt", "value": 30,
                                                                    "unit": "TiB"}]}))
    assert "does not convert to plain numbers" in outcome.refusal.message
    answer = run("read_table", _library_args(run, {"filter": [{"column": "column_1", "op": "gt", "value": 30}]}))
    assert [row["name"] for row in answer.rows] == ["TapeLib-IBMTS4500"]


POOLS = {"class": "storage", "platform": "eseries", "kind": "pool"}
POOL_IDS = ("pool-a", "pool-b", "pool-c", "pool-d", "pool-e")


def _pools(ng, size: dict[str, Any], used: dict[str, Any] | None = None, *, size_type: str = "number",
           size_unit: str | None = "bytes", seen: dict[str, Any] | None = None) -> Estate:
    estate = Estate(ng, class_="storage", platform="eseries", kind="pool",
                    members=[(item, item.replace("-", "_"), "SIM - eseries") for item in POOL_IDS],
                    metrics={"used_pct": ("Used %", "percent", used or {})},
                    properties={"size": ("Size", size_unit, size_type, size),
                                "last_seen": ("Last Seen", "timestamp", "timestamp", seen or {}),
                                "state": ("State", None, "string", {"pool-a": "normal", "pool-b": "stale",
                                                                    "pool-c": "Degraded"})},
                    labels=("Storage", "E-Series", "Pool"))
    estate.table()
    return estate


def _pool_args(run, keys: tuple[str, ...], extra: dict[str, Any]) -> dict[str, Any]:
    selection = run("list_objects", {"scope": POOLS}).refs_out.selection_ref
    refs = {one.key: one.ref for one in run("capabilities", {"scope": POOLS}).refs_out.measure_refs}
    return {"selection_ref": selection, "columns": [[refs[key]] for key in keys], "period": LAST_WEEK,
            "values": "avg", **extra}


NOT_READ = {"pool-a": 100 * GIB, "pool-b": "N/A", "pool-c": 300 * GIB, "pool-d": 50 * GIB, "pool-e": 200 * GIB}


def test_a_value_ng_types_as_a_number_but_holds_none_is_without_a_value_for_a_filter(fake_ng, run):
    _pools(fake_ng, NOT_READ)
    answer = run("read_table", _pool_args(run, ("size",), {"filter": [{"column": "column_1", "op": "gt",
                                                                        "value": 80, "unit": "GiB"}]}))
    assert sorted(row["name"] for row in answer.rows) == ["pool_a", "pool_c", "pool_e"]
    assert answer.summary["judged"] == {"set_size": 5, "passed": 3, "not_passed": 1, "undecided": 1}
    assert "Size: 1 of 5 values NG types as numbers or times hold none ('N/A')" in answer.notes[0]


def test_a_value_ng_types_as_a_number_but_holds_none_is_ordered_last_and_counted(fake_ng, run, ctx, store, clock):
    _pools(fake_ng, NOT_READ)
    answer = run("read_table", _pool_args(run, ("size",), {"order_by": {"column": "column_1", "direction": "desc",
                                                                         "limit": 5}}))
    assert [row["name"] for row in answer.rows] == ["pool_c", "pool_e", "pool_a", "pool_d", "pool_b"]
    assert answer.summary["ordered_by"]["kind"] == "number" and answer.summary["ordered_by"]["without_value"] == 1
    assert answer.summary["order"] == "highest Size first"
    composed = _composed(ctx, store, fake_ng, clock, answer.refs_out.result_ref, "ranking")
    assert not composed.failed, composed.failed
    assert "1 of the 5 had no value for Size, so it is not ranked." in composed.parts[0].claim["text"]
    assert "pool_b" not in [one["label"] for one in composed.parts[0].claim["top"]]


def test_a_time_ng_could_not_read_is_ordered_last_and_the_rest_by_instant(fake_ng, run):
    seen = {"pool-a": "2026-09-20T10:00:00.000Z", "pool-b": "never", "pool-c": "2026-09-28T10:00:00.000Z"}
    _pools(fake_ng, NOT_READ, seen=seen)
    answer = run("read_table", _pool_args(run, ("last_seen",), {"order_by": {"column": "column_1",
                                                                              "direction": "desc", "limit": 3}}))
    assert [row["name"] for row in answer.rows] == ["pool_c", "pool_a", "pool_b"]
    assert answer.summary["order"] == "latest Last Seen first"
    assert "'never'" in answer.notes[0]


def test_a_number_ng_keeps_as_text_still_makes_the_column_text(fake_ng, run, refused):
    _pools(fake_ng, {"pool-a": "100", "pool-b": "N/A"}, size_type="string", size_unit=None)
    outcome = refused("read_table", _pool_args(run, ("size",), {"filter": [{"column": "column_1", "op": "gt",
                                                                            "value": 80}]}))
    assert outcome.refusal.detail["compared_as"] == "text"


@pytest.mark.parametrize("direction, end", [("asc", "A to Z"), ("desc", "Z to A")])
def test_an_order_over_text_is_said_as_a_text_order_and_never_as_an_end(fake_ng, run, ctx, store, clock,
                                                                      direction, end):
    _pools(fake_ng, NOT_READ)
    answer = run("read_table", _pool_args(run, ("state",), {"order_by": {"column": "column_1",
                                                                          "direction": direction, "limit": 2}}))
    composed = _composed(ctx, store, fake_ng, clock, answer.refs_out.result_ref, "ranking")
    assert not composed.failed, composed.failed
    part = composed.parts[0]
    said = " ".join([part.claim["text"], part.title or ""] + [str(one.get("text")) for one in part.badges])
    assert f"State in text order, {end}" in part.claim["text"]
    assert not any(word in said.casefold() for word in ("highest", "lowest", "latest", "earliest"))
    assert "2 of the 5 had no value for State, so they are not ranked." in part.claim["text"]


def test_a_number_with_its_unit_kept_as_text_is_ranked_and_said_highest_first(fake_ng, run, ctx, store, clock):
    # 9 Oct: OS agents' uptime "278 Day" ranked right but was said "Uptime in text order, Z to A"
    _pools(fake_ng, {"pool-a": "278 Day", "pool-b": "96 Day", "pool-c": "1024 Day", "pool-d": "5 Day",
                     "pool-e": "244 Day"}, size_type="string", size_unit=None)
    answer = run("read_table", _pool_args(run, ("size",), {"order_by": {"column": "column_1", "direction": "desc",
                                                                         "limit": 3}}))
    assert [row["column_1"]["text"] if isinstance(row["column_1"], dict) else row["column_1"]
            for row in answer.rows] == ["1024 Day", "278 Day", "244 Day"]
    assert answer.summary["order"] == "highest Size first"
    assert answer.narrowed.by == "ranking: the 3 highest Size first"


@pytest.mark.parametrize("values", [("512MB", "1GB", "16MB", "8MB", "4MB"), ("2.5", "2.10", "2.9", "1", "3")])
def test_numbers_in_several_units_or_with_decimals_kept_as_text_stay_a_text_order(fake_ng, run, values):
    _pools(fake_ng, dict(zip(POOL_IDS, values)), size_type="string", size_unit=None)
    answer = run("read_table", _pool_args(run, ("size",), {"order_by": {"column": "column_1", "direction": "desc",
                                                                         "limit": 3}}))
    assert answer.summary["order"] == "Size in text order, Z to A"


def test_a_ranking_over_a_table_whose_rows_all_hold_a_value_says_no_missing_rows(fake_ng, run, ctx, store, clock):
    _pools(fake_ng, {item: (n + 1) * GIB for n, item in enumerate(POOL_IDS)})
    answer = run("read_table", _pool_args(run, ("size",), {"order_by": {"column": "column_1", "direction": "desc",
                                                                         "limit": 2}}))
    composed = _composed(ctx, store, fake_ng, clock, answer.refs_out.result_ref, "ranking")
    assert not composed.failed, composed.failed
    assert "had no value" not in composed.parts[0].claim["text"]


def test_a_count_over_a_cut_ranking_is_said_as_that_ranking(fake_ng, run, ctx, store, clock):
    _pools(fake_ng, NOT_READ)
    answer = run("read_table", _pool_args(run, ("size",), {"order_by": {"column": "column_1", "direction": "desc",
                                                                         "limit": 2}}))
    composed = _composed(ctx, store, fake_ng, clock, answer.refs_out.result_ref, "count")
    assert not composed.failed, composed.failed
    assert [part.claim["kind"] for part in composed.parts] == ["ranking"]


def test_a_top_n_of_a_property_answers_a_priority_ask_without_a_health_gap(fake_ng, run, ctx, store, clock):
    # 9 Oct: "Top 5 storage pools by total capacity" said "What needs attention first was not read"
    from pyxbotagent.compose.asked import coverage_gaps

    _pools(fake_ng, NOT_READ)
    answer = run("read_table", _pool_args(run, ("size",), {"order_by": {"column": "column_1", "direction": "desc",
                                                                         "limit": 2}}))
    ref = answer.refs_out.result_ref
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={ref}, asked=[{"form": "priority", "about": [], "quantity": "size",
                                                  "evidence": "property"}])
    composed = compose_answer([{"kind": "count", "result_refs": [ref]}], env)
    assert not composed.failed and [gap.form for gap in coverage_gaps(composed, env)] == []


def test_a_count_over_an_order_that_kept_every_row_is_a_count(fake_ng, run, ctx, store, clock):
    _pools(fake_ng, NOT_READ)
    answer = run("read_table", _pool_args(run, ("size",), {"order_by": {"column": "column_1", "direction": "desc",
                                                                         "limit": 5}}))
    composed = _composed(ctx, store, fake_ng, clock, answer.refs_out.result_ref, "count")
    assert not composed.failed, composed.failed


def test_a_dictionary_unit_set_against_another_unit_is_refused_before_any_value_is_read(fake_ng, run, refused):
    _pools(fake_ng, NOT_READ, {"pool-a": 50.0})
    args = _pool_args(run, ("size", "used_pct"), {"derived": [{"op": "difference", "a": "column_1",
                                                               "b": "column_2"}]})
    asked = len(fake_ng.requests)
    outcome = refused("read_table", args)
    assert "takes two values of one unit" in outcome.refusal.message
    assert not any("properties" in (body or {}) and (body or {}).get("properties") == ["size"]
                   for _method, _path, body in fake_ng.requests[asked:])


#: The model's own reading of "top 2 pools with the highest size": a ranking.
RANKING_ASKED = [{"form": "priority", "about": [], "quantity": "size", "evidence": "property"}]


def ranked_by_the_model(held: dict[str, str]) -> Any:
    """The read the refusal names, sent by the model with the direction and the count it read from the person."""
    return call_with("read_table", lambda answer: {
        "selection_ref": held["listed"], "columns": [[held["size"]]], "period": {"kind": "latest"}, "values": "last",
        "order_by": {"column": "column_1", "direction": "desc", "limit": 2}})


def test_a_ranking_the_model_made_by_hand_is_sent_to_rank_it_by_code(fake_ng, turn):
    # 9 Oct: the uptime of 36 servers drafted with no row; recheck 11 Oct: the count is the model's to send, never
    # read from the sentence's words
    sizes = {"pool-a": 100 * GIB, "pool-b": 400 * GIB, "pool-c": 300 * GIB, "pool-d": 50 * GIB, "pool-e": 200 * GIB}
    estate = _pools(fake_ng, sizes)
    estate.table()
    fake_ng.add("POST", "exporter/configuration", body={"properties": ["size"], "subject": {
        "class": "storage", "hw_type": "eseries", "subsystem": "pool"}, "typed": True}, response=[
        {**estate.item(member), "configuration": {"size": {"value": sizes[member[0]], "raw": str(sizes[member[0]]),
                                                           "unit": "bytes", "type": "number", "label": "Size"}}}
        for member in estate.members])
    held: dict[str, str] = {}

    def size_ref(answer: dict[str, Any]) -> str:
        held["size"] = next(one["ref"] for one in answer["refs_out"]["measure_refs"] if one["key"] == "size")
        return held["size"]

    def by_hand(answer: dict[str, Any]) -> dict[str, Any]:
        if "read" not in held:
            held["read"] = answer["refs_out"]["result_ref"]
        return {"claims": [{"kind": "property", "result_refs": [held["read"]], "property": held["size"],
                            "row": {"object_ref": None, "pick": None}}], "asked": RANKING_ASKED, "language": "en"}

    def ranked(answer: dict[str, Any]) -> dict[str, Any]:
        return {"claims": [{"kind": "ranking", "result_refs": [answer["refs_out"]["result_ref"]]}],
                "asked": RANKING_ASKED, "language": "en"}

    steps = [
        tool_calls(("list_objects", {"scope": POOLS})),
        call_with("capabilities", lambda answer: (held.update(listed=answer["refs_out"]["selection_ref"]),
                                                  {"scope": POOLS})[1]),
        call_with("read_properties", lambda answer: {"subject": {"selection_ref": held["listed"]},
                                                     "property_refs": [size_ref(answer)]}),
        call_with("compose_answer", by_hand),
        ranked_by_the_model(held),
        call_with("compose_answer", ranked),
    ]
    message, _model = turn("top 2 pools with the highest size", steps)
    [ranking] = [claim for claim in message["claims"] if claim["kind"] == "ranking"]
    assert ranking["verification"]["passed"], message["claims"]
    assert [one["label"] for one in ranking["top"]] == ["pool_b", "pool_c"]


def test_the_ranking_code_reads_keeps_the_answers_other_parts(fake_ng, turn):
    sizes = {"pool-a": 100 * GIB, "pool-b": 400 * GIB, "pool-c": 300 * GIB, "pool-d": 50 * GIB, "pool-e": 200 * GIB}
    estate = _pools(fake_ng, sizes)
    estate.table()
    fake_ng.add("POST", "exporter/configuration", body={"properties": ["size"], "subject": {
        "class": "storage", "hw_type": "eseries", "subsystem": "pool"}, "typed": True}, response=[
        {**estate.item(member), "configuration": {"size": {"value": sizes[member[0]], "raw": str(sizes[member[0]]),
                                                           "unit": "bytes", "type": "number", "label": "Size"}}}
        for member in estate.members])
    held: dict[str, str] = {}

    def drafts(answer: dict[str, Any]) -> dict[str, Any]:
        if "read" not in held:
            held["read"] = answer["refs_out"]["result_ref"]
        claims = [{"kind": "count", "result_refs": [held["listing"]]}]
        if "ranked" in held:
            claims.append({"kind": "ranking", "result_refs": [held["ranked"]]})
        else:
            claims.append({"kind": "property", "result_refs": [held["read"]], "property": held["size"],
                           "row": {"object_ref": None, "pick": None}})
        return {"claims": claims, "asked": RANKING_ASKED, "language": "en"}

    def read(answer: dict[str, Any]) -> dict[str, Any]:
        held["size"] = next(one["ref"] for one in answer["refs_out"]["measure_refs"] if one["key"] == "size")
        return {"subject": {"selection_ref": held["listed"]}, "property_refs": [held["size"]]}

    steps = [
        tool_calls(("list_objects", {"scope": POOLS})),
        call_with("capabilities", lambda answer: (held.update(listed=answer["refs_out"]["selection_ref"],
                                                              listing=answer["refs_out"]["result_ref"]),
                                                  {"scope": POOLS})[1]),
        call_with("read_properties", read),
        call_with("compose_answer", drafts),
        ranked_by_the_model(held),
        call_with("compose_answer", lambda answer: (held.update(ranked=answer["refs_out"]["result_ref"]),
                                                    drafts(answer))[1]),
    ]
    message, _model = turn("top 2 pools with the highest size, and how many pools are there", steps)
    kinds = [(claim["kind"], claim["verification"]["passed"]) for claim in message["claims"]]
    assert ("count", True) in kinds and ("ranking", True) in kinds, kinds
