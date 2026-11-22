"""A read of the records one property stores is said as their table, even over one object."""
def table_rows(message):
    return [row for block in message["blocks"] if block["type"] == "table" for row in block["config"]["rows_inline"]]


def test_one_databases_files_are_its_table_and_never_one_file_as_its_value(bench):
    reporting = bench.obj("mssql_prod_001_db_reporting")
    answer = bench.run({"subject": {"object_ref": reporting.ref}, "rows": {"property": "flgrps"}})
    message = bench.compose({"kind": "property", "result_refs": [answer.refs_out.result_ref],
                             "subject": {"object_refs": [reporting.ref]}, "property": "File Size"})
    claim = message["claims"][0]
    assert claim["verification"]["passed"], claim
    # the files as rows; their names are said in words for now (reporting_log as Reporting log)
    assert [row[5].lower().replace(" ", "_") for row in table_rows(message)] == ["reporting", "reporting_2", "reporting_log"]
    title = next(block["title"] for block in message["blocks"] if block["type"] == "table")
    assert title.startswith("Records of"), title


def test_the_tablespace_above_80_on_one_database_is_its_table(bench):
    answer = bench.run({"subject": {"scope": {"platform": "db2", "kind": "dbfolder"}},
                        "rows": {"property": "db2size", "where": "Used % > 80"}})
    message = bench.compose({"kind": "property", "result_refs": [answer.refs_out.result_ref]})
    claim = message["claims"][0]
    assert claim["verification"]["passed"], claim
    assert [(row[0]["text"], row[4], row[-1]) for row in table_rows(message)] == [("DB2-PROD-01", "USERSPACE1", "81")]
