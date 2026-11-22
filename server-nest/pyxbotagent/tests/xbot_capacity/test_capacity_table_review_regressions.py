"""Independent capacity review regressions, using only in-memory NG recordings."""

import pytest

from pyxbotagent.compose.base import ComposeEnv
from pyxbotagent.compose.claims import compose_answer
from pyxbotagent.testing import StaticCatalog, tool_ctx
from pyxbotagent.tools.measure import AGGREGATE_PATH, DISTRIBUTION_PATH
from pyxbotagent.tools.registry import call_tool

from tests.measure import test_sample_time as samples

from .test_capacity_table import _access, world
from pyxbotagent.testing.ng_rows import root_parent


def _free_recording(ng, selector):
    return next(rec for queue in ng._queues.values() for rec in queue
                if isinstance(rec.body, dict) and selector in rec.body
                and rec.body.get("metric") == ["capacity_free"])


def test_timestamp_403_refuses_names_and_values(fake_ng, ctx, store, clock):
    args = world(fake_ng)
    args["columns"] = ["free"]
    _free_recording(fake_ng, "uuids").error = {"status": 403, "body": "denied"}
    outcome = call_tool("read_capacity_table", tool_ctx(call=ctx, clock=clock),
                        store, fake_ng, args)
    assert not outcome.ok and outcome.refusal_code == "no_access"
    assert "same-name" not in str(outcome.to_json())


@pytest.mark.parametrize("tool", ["read_metrics", "distribution"])
@pytest.mark.parametrize("status", [401, 402, 403])
def test_shared_timestamp_access_failure_refuses_other_measurement_tools(
        fake_ng, ctx, store, clock, tool, status):
    obj = samples.put_object(store, ctx, "vm-1", "app01")
    metric = samples.put_measure(store, ctx)
    path = AGGREGATE_PATH if tool == "read_metrics" else DISTRIBUTION_PATH
    fake_ng.add("POST", path, body={
        "values": "last", "metric": ["cpu_percent"],
        "scope": {"kind": "vm", "platforms": ["vmware"], "item_ids": ["vm-1"]},
        "start": samples.START_MS, "end": samples.SAMPLE_NOW_MS,
    }, response=samples.aggregate_answer([samples.row("vm-1", "app01", 15.6)]))
    fake_ng.add("POST", AGGREGATE_PATH, body=samples.time_body("vm-1"),
                error={"status": status, "body": "denied"})
    outcome = call_tool(tool, tool_ctx(call=ctx, clock=clock), store, fake_ng, {
        "subject": {"object_ref": obj}, "measure_ref": metric, "period": samples.LATEST,
    })
    assert not outcome.ok and outcome.refusal_code == "no_access"
    assert "app01" not in str(outcome.to_json())
    assert any(call.status == status for call in outcome.ng_calls)


def test_no_metric_is_not_reported_as_no_sample(fake_ng, run, ctx, store):
    args = world(fake_ng)
    args["columns"] = ["free"]
    data = _free_recording(fake_ng, "scope").response
    data["items"] = []
    data["metadata"].update(total=0, returned=0, coverage=[{
        "platform": "eseries", "key": None, "reason": "no_metric",
        "keys": ["capacity_free"], "available": ["capacity_total", "capacity_used"],
        "items_count": 2,
    }])
    answer = run("read_capacity_table", args)
    assert not answer.summary["task_complete"]
    assert all(row["free"] is None for row in answer.rows)
    assert all(row["free_status"] != "no_value" for row in answer.rows)
    assert answer.summary["sources"][0]["problem"]
    rows = store.read_result_data(ctx, answer.refs_out.result_ref)["rows"]
    assert all(row["free_evidence"] != "No sample in the requested period" for row in rows)


def test_partial_selection_composes_an_explicitly_partial_table(fake_ng, run, ctx, store, clock):
    args = world(fake_ng)
    listed = run("list_objects", {"scope": args["scope"]})
    selection = store.get_selection(ctx, listed.refs_out.selection_ref)
    selection.complete = False
    selection.note = "One member had no value for the preceding filter."
    store.put_selection(ctx, selection)
    _access(fake_ng, selection.item_ids)
    args.pop("scope")
    args["selection_ref"] = selection.ref
    answer = run("read_capacity_table", args)
    result = store.get_result(ctx, answer.refs_out.result_ref)
    assert not result.complete and not answer.summary["task_complete"]
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1,
                     catalog=StaticCatalog(), fresh_results={result.ref})
    composed = compose_answer([{"kind": "count", "result_refs": [result.ref]}], env)
    tables = [part for part in composed.parts if part.block == "table"]
    assert not composed.failed and len(tables) == 1
    assert tables[0].claim["complete"] is False
    assert tables[0].config["total_rows"] == 2
    assert "Incomplete capacity data" in str(tables[0].badges)


@pytest.mark.parametrize("parent_has_id", [True, False], ids=["parent-id", "parent-name-only"])
def test_selection_keeps_duplicate_names_distinguished_by_parent_and_ref(
        fake_ng, run, ctx, store, parent_has_id):
    args = world(fake_ng)
    inventory = next(rec for queue in fake_ng._queues.values() for rec in queue
                     if rec.path == "architecture/items")
    for index, row in enumerate(inventory.response["items"]):
        # the root parent NG names inside the row: by name alone, or by its id and kind too
        row.update(root_parent(f"array-{index}", f"array-id-{index}" if parent_has_id else None,
                               kind="device" if parent_has_id else None))
    listed = run("list_objects", {"scope": args["scope"]})
    expected = [(row["ref"], row["name"], row["parent"]) for row in listed.rows]
    assert [parent for _, _, parent in expected] == ["array-0", "array-1"]
    assert len({ref for ref, _, _ in expected}) == 2
    selection = store.get_selection(ctx, listed.refs_out.selection_ref)
    _access(fake_ng, selection.item_ids)
    args.pop("scope")
    args["selection_ref"] = selection.ref
    answer = run("read_capacity_table", args)
    assert [(row.get("ref"), row["name"], row.get("parent")) for row in answer.rows] == expected
    rows = store.read_result_data(ctx, answer.refs_out.result_ref)["rows"]
    assert [(row.get("ref"), row["name"], row.get("parent")) for row in rows] == expected
    assert [row["total"]["value"] for row in rows] == [3072, 6144]
