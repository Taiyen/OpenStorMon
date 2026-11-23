"""A table sends evidence and time columns only when they tell something, so its exports hold just the values."""

from tests.measure.test_table import START, record_table, run, table_args  # noqa: F401  (run is a fixture)


def declared(store, ctx, answer):
    return [one.key for one in store.get_result(ctx, answer.refs_out.result_ref).columns]


def test_averages_measured_for_every_row_send_no_evidence_and_no_empty_time(fake_ng, run, ctx, store):
    start, end = START - 86_400_000, START
    args = table_args(run, record_table(fake_ng, values="avg", start=start, end=end))
    answer = run("read_table", {**args, "values": "avg", "period": {"kind": "explicit", "start": start, "end": end}})
    keys = declared(store, ctx, answer)
    assert "column_1" in keys and "column_2" in keys
    assert not [key for key in keys if key.endswith(("_evidence", "_time"))]
    # the rows still know why, for the composer
    assert all(row["column_1_evidence"] == "Measured in the requested period" for row in answer.rows)


def test_a_latest_value_keeps_its_sample_time_and_configuration_sends_none(fake_ng, run, ctx, store):
    answer = run("read_table", table_args(run, record_table(fake_ng)))
    keys = declared(store, ctx, answer)
    assert "column_1_time" in keys and "column_2_time" not in keys
    assert not [key for key in keys if key.endswith("_evidence")]


def test_a_column_ng_could_not_read_keeps_its_evidence(fake_ng, run, ctx, store):
    answer = run("read_table", table_args(run, record_table(fake_ng, errors={"total": 503})))
    keys = declared(store, ctx, answer)
    assert "column_1_evidence" in keys and "column_2_evidence" not in keys
    assert all(row["column_1_evidence"] == "NG could not read this column" for row in answer.rows)
