"""A filter or order column given as its number or as its measure ref is read as the one column it can mean; a
number that two columns could answer to, or none, is refused with the call's columns before any read."""

from __future__ import annotations

from tests.xbot_v3_table.conftest import LAST_WEEK
from tests.xbot_v3_table.test_rows_are_ordered_over_the_whole_selection import VMS, _read, _vms

MEMORY = {"vm-00": 9, "vm-01": 100, "vm-02": 16}


def _two_columns(run) -> tuple[str, dict[str, str]]:
    selection = run("list_objects", {"scope": VMS}).refs_out.selection_ref
    refs = {one.key: one.ref for one in run("capabilities", {"scope": VMS}).refs_out.measure_refs}
    return selection, refs


def test_an_order_by_the_only_column_given_as_1_is_that_column(fake_ng, run):
    # virt-other-2593 (turn c01bfea8): order_by {column: 1} over one property column was refused
    _vms(fake_ng, 3, memory=MEMORY).table()
    answer = _read(run, {"order_by": {"column": 1, "direction": "desc", "limit": 100}}, ("maxmem",))
    assert [row["name"] for row in answer.rows] == ["vm01", "vm02", "vm00"]
    assert answer.summary["ordered_by"]["column"] == "column_1"
    assert "order_by.column 1 is read as column_1" in answer.notes


def test_a_filter_by_the_number_and_an_order_by_the_measure_ref_of_a_column_name_it(fake_ng, run):
    _vms(fake_ng, 3, memory=MEMORY).table()
    selection, refs = _two_columns(run)
    answer = run("read_table", {"selection_ref": selection, "columns": [[refs["cpu_load"]], [refs["maxmem"]]],
                                "period": LAST_WEEK, "values": "avg",
                                "filter": [{"column": 2, "op": "gt", "value": 10, "unit": "B"}],
                                "order_by": {"column": refs["maxmem"], "direction": "asc", "limit": 5}})
    assert [row["name"] for row in answer.rows] == ["vm02", "vm01"]
    assert answer.summary["filters_applied"][0]["key"] == "column_2"
    assert answer.summary["ordered_by"]["column"] == "column_2"


def test_a_number_that_could_name_two_columns_or_none_is_refused_with_the_columns_before_any_read(fake_ng, run,
                                                                                                    refused):
    _vms(fake_ng, 3, memory=MEMORY).table()
    selection, refs = _two_columns(run)
    asked = len(fake_ng.requests)
    one = {"selection_ref": selection, "columns": [[refs["maxmem"]]], "period": LAST_WEEK, "values": "avg"}
    two = {**one, "columns": [[refs["cpu_load"]], [refs["maxmem"]]]}
    share = [{"op": "percent_of", "a": "column_1", "b": 512}]
    # q20-1 (turn 35213d58): order_by {column: 1} beside one computed column may mean either
    for args, told, keys in (
            ({**one, "derived": share, "order_by": {"column": 1, "direction": "asc", "limit": 9}},
             "order_by.column is 1, which names column_1 or derived_1 of this call", ["column_1", "derived_1"]),
            ({**two, "order_by": {"column": 1, "direction": "asc", "limit": 9}},
             "order_by.column is 1, which names column_1 or column_2 of this call", ["column_1", "column_2"]),
            ({**two, "filter": [{"column": 7, "op": "gt", "value": 1}]},
             "filter[1].column is 7, which names no column of this call", ["column_1", "column_2"])):
        refusal = refused("read_table", args).refusal
        assert refusal.code == "malformed_request" and told in refusal.message, refusal.message
        assert refusal.detail["columns"] == keys
    # counterexamples: true is no number, and an operand stays a column key or a number
    for args in ({**one, "order_by": {"column": True, "direction": "asc", "limit": 9}},
                 {**two, "derived": [{"op": "ratio", "a": 1, "b": "column_2"}]}):
        assert refused("read_table", args).refusal.code == "malformed_request"
    assert len(fake_ng.requests) == asked
