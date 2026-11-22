"""A property whose stored value is a list of records is read as rows: listed, filtered, ordered and summed."""

from __future__ import annotations

from tests.xbot_v6_proprows.conftest import cells

DB2 = {"scope": {"platform": "db2", "kind": "dbfolder"}}


def test_a_tablespace_list_kept_in_db2size_is_filtered_by_its_own_key(bench):
    answer = bench.run({"subject": DB2, "rows": {"property": "db2size", "where": "Used % > 80"}},
                       sentence="any db2 tablespace above 80% used?")
    rows = bench.data(answer)["rows"]
    assert [(row["name"], *cells(row, "Name", "Used %")) for row in rows] == [("DB2-PROD-01", "USERSPACE1", "81")]
    assert answer.summary["records"] == {"held": 14, "passed": 1, "returned": 1}
    assert answer.summary["objects"]["read"] == 3 and answer.summary["objects"]["with_records"] == 3
    assert "now" in answer.summary["as_of"] and answer.summary["properties"] == ["Name", "Used", "Free", "Total",
                                                                                 "Used %"]
    # NG states no unit inside a record, so none is given
    assert all(cell["unit"] is None for cell in rows[0]["properties"].values())
    same = bench.run({"subject": DB2, "rows": {"property": "db2size", "where": "used% > 80%"}})
    assert [cells(row, "Name")[0] for row in bench.data(same)["rows"]] == ["USERSPACE1"]


def test_the_biggest_file_of_one_database_is_its_first_row_by_size(bench):
    reporting = bench.obj("mssql_prod_001_db_reporting")
    answer = bench.run({"subject": {"object_ref": reporting.ref},
                        "rows": {"property": "flgrps", "order_by": "File Size desc", "limit": 1}})
    rows = bench.data(answer)["rows"]
    assert [cells(row, "DB File Name", "File Size", "File Path") for row in rows] == [
        ("reporting", "170080704922", "C:\\SQLData\\reporting.mdf")]
    assert rows[0]["object_ref"] == reporting.ref and answer.summary["records"]["held"] == 3
    assert "File Size, highest first" in answer.summary["order"]


def test_every_file_group_is_listed_and_summed(bench):
    reporting = bench.obj("mssql_prod_001_db_reporting")
    answer = bench.run({"subject": {"object_ref": reporting.ref}, "rows": {"property": "flgrps", "sum": "file size"}})
    assert [cells(row, "File Group Name")[0] for row in bench.data(answer)["rows"]] == ["PRIMARY", "PRIMARY", "LOG"]
    assert answer.summary["set"]["value"] == 170080704922 + 23192823398 + 38654705664
    assert answer.summary["set"]["items_count"] == 3 and answer.summary["set"]["unit"] is None


def test_zone_members_of_both_switches_are_rows_of_the_switch_that_keeps_them(bench):
    answer = bench.run({"subject": {"scope": {"platform": "sanbrcdrestapi", "kind": "device"}},
                        "rows": {"property": "zones", "where": {"key": "zoneset_name", "op": "eq",
                                                                "value": "cfg_fabric_b"}}})
    rows = bench.data(answer)["rows"]
    assert {row["name"] for row in rows} == {"SIM - sanbrcdrestapi - 2"}
    assert [cells(row, "zone_name", "aliasname", "wwn") for row in rows][:2] == [
        ("zone_fabric_b_1", "esx_2", "2100000E1E725B23"), ("zone_fabric_b_1", "esx_9", "2100000E1EBA80FA")]
    assert answer.summary["records"] == {"held": 7, "passed": 5, "returned": 5}


def test_fan_readings_kept_in_hwinv_sections_are_rows_with_their_units_as_stored(bench):
    answer = bench.run({"subject": {"scope": {"platform": "lxclarity", "kind": "fan"}},
                        "rows": {"property": "hwinv", "order_by": {"key": "Reading", "direction": "desc"}}})
    rows = bench.data(answer)["rows"]
    assert [(row["name"], *cells(row, "Reading", "ReadingUnits")) for row in rows][:2] == [
        ("Fan 3", "6957", "RPM"), ("Fan 2", "6493", "RPM")]
    assert len(rows) == 6 and "list" not in rows[0]


def test_two_lists_in_one_value_say_which_list_each_row_is_from(bench):
    system = bench.obj("ea82ba6df5e20530de4eddacf49d22ea")
    answer = bench.run({"subject": {"object_ref": system.ref}, "rows": {"property": "hwinv"}})
    rows = bench.data(answer)["rows"]
    assert [row["list"] for row in rows] == ["Processors/data", "Processors/data", "Memory/data"]
    assert answer.summary["lists"] == ["Processors/data", "Memory/data"]


def test_snapshots_kept_by_id_are_ranked_by_size_and_a_size_not_stored_comes_last(bench):
    answer = bench.run({"subject": {"scope": {"platform": "vmware", "kind": "vm"}},
                        "rows": {"property": "snapshot_list", "order_by": "-size"}})
    rows = bench.data(answer)["rows"]
    assert [(row["name"], cells(row, "size")[0]) for row in rows] == [
        ("win-app-055", "70824010710"), ("lnx-app-015", "55082955571"), ("lnx-app-043", "50358491545"),
        ("lnx-app-033", "48479443353"), ("win-app-055", "")]
    assert answer.summary["objects"]["with_an_empty_list"] == 1


def test_a_filter_no_record_meets_says_so_and_not_that_nothing_is_stored(bench):
    answer = bench.run({"subject": DB2, "rows": {"property": "db2size", "where": "Used % >= 90"}})
    assert bench.data(answer)["rows"] == []
    assert answer.empty.statement.startswith("No record of db2size") and "Used % ge 90" in answer.empty.statement
