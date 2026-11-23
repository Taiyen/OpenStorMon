"""A rows read that cannot be done names what would do: the stored properties that hold records, or their keys."""

from __future__ import annotations

DB2 = {"scope": {"platform": "db2", "kind": "dbfolder"}}


def refused(bench, rows, **more):
    outcome = bench.call({"subject": DB2, "rows": rows, **more})
    assert not outcome.ok
    return outcome.to_json()["error"]


def test_a_property_that_holds_no_records_is_refused_with_the_ones_that_do(bench):
    error = refused(bench, {"property": "tablespaces"})
    assert error["code"] == "unknown_measure"
    assert error["detail"]["offers"]["db2size"] == ["Name", "Used", "Free", "Total", "Used %"]
    assert "db2member" in error["detail"]["offers"] and "status" not in error["detail"]["offers"]
    assert "db2size (Name, Used, Free, Total, Used %)" in error["detail"]["next_step"]


def test_a_plain_value_is_no_list_of_records(bench):
    assert refused(bench, {"property": "status"})["code"] == "unknown_measure"


def test_a_key_the_records_do_not_hold_is_refused_with_the_keys_they_do(bench):
    error = refused(bench, {"property": "db2size", "where": "Usage > 80"})
    assert error["code"] == "unknown_measure" and error["detail"]["keys"] == ["Name", "Used", "Free", "Total",
                                                                              "Used %"]


def test_an_order_without_its_direction_and_a_bound_that_is_no_number_are_told_how_to_write_them(bench):
    order = refused(bench, {"property": "db2size", "order_by": "Used %"})
    assert order["code"] == "malformed_request" and "'key desc'" in order["detail"]["next_step"]
    bound = refused(bench, {"property": "db2size", "where": "Used % > high"})
    assert bound["code"] == "malformed_request" and "plain number" in bound["detail"]["next_step"]


def test_rows_beside_other_properties_is_sent_back_without_them(bench):
    error = refused(bench, {"property": "db2size"}, properties=["status"])
    assert error["code"] == "malformed_request"
    assert error["detail"]["retry_with"] == {"subject": DB2, "rows": {"property": "db2size"}}
