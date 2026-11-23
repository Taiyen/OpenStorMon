"""F3 runs through the public schema; no model chooses keys or joins the three reads."""

import pytest

from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.runner import run_turn
from pyxbotagent.compose.claims import compose_answer
from pyxbotagent.compose.base import ComposeEnv
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, ask_request, credentials, tool_ctx, turn_world
from pyxbotagent.tools import capacity  # noqa: F401 - register the shared tool
from pyxbotagent.tools.registry import call_tool

from .conftest import METRICS, POOLS, POOLS_SCOPE

ROLES = ["total", "used", "free"]
START = SAMPLE_NOW_MS - 3_600_000
PATH = "exporter/timeseries/aggregate"


def world(ng, *, kind="pool", size=2, unavailable=(), errors=None, missing=(), wrong=None, roles=True,
          unconfirmed=(), ambiguous=(), wrong_window=None, values="last", start=START, end=SAMPLE_NOW_MS,
          platform=None, class_=None):
    class_, platform = (class_, platform) if platform else (
        ("virtualization", "vmware") if kind == "datastore" else ("storage", "eseries"))
    scope = {"class": class_, "platform": platform, "kind": kind}
    keys = dict(zip(ROLES, ["disk_capacity", "disk_used", "free_space"] if kind == "datastore"
                    else ["capacity_total", "capacity_used", "capacity_free"]))
    ng.add("GET", "architecture/classes", response=[{"class": class_, "label": class_, "active": True}])
    ng.add("GET", f"architecture/class/{class_}/hw_types", response=[{"hw_type": platform, "label": platform}])
    base = f"architecture/class/{class_}/hw_type/{platform}"
    ng.add("GET", f"{base}/subsystems", response=[{"subsystem": kind, "label": kind.title()}])
    definitions = [{"metric": key, "label": role.title(), "unit": "bytes", "shortcut": "B",
                    "unit_state": "needs_evidence" if role in unconfirmed else "stated",
                    **({"capacity_roles": [role]} if roles else {})}
                   for role, key in keys.items() if role not in unavailable]
    # This label is deliberately not a role declaration.
    definitions.append({"metric": "allocated", "label": "Total", "unit": "bytes", "unit_state": "stated"})
    definitions.extend({"metric": f"other_{role}", "capacity_roles": [role], "unit": "bytes", "unit_state": "stated"}
                       for role in ambiguous)
    ng.add("GET", f"{base}/subsystem/{kind}/metrics", response=definitions)
    items = [{"item_id": f"id-{n}", "label": "same-name", "class": class_, "hw_type": platform,
              "subsystem": kind} for n in range(size)]
    ng.add("POST", "architecture/items", body={"subject": {"class": class_, "hw_type": platform,
           "subsystem": kind}, "page": 1, "limit": 1000},
           response={"count": size, "items": items, "page": 1, "limit": 1000})
    for pos, (role, key) in enumerate(keys.items()):
        if role in unavailable or not roles or not size:
            continue
        body = {"values": values, "metric": [key], "scope": {"kind": kind, "platforms": [platform],
                "item_ids": [item["item_id"] for item in items]}, "start": start, "end": end}
        rows = [{**item, "value": (n + 1) * 1024 * (3 - pos), "contributed_key": key,
                 "unit": "bytes", "unit_shortcut": "B"} for n, item in enumerate(items)
                if (role, n) not in missing]
        if wrong == role:
            rows[0]["item_id"] = "outside-the-inventory"
        rows.reverse()  # Joining by position or name would overwrite/mismatch values.
        metadata = {"total": len(rows), "windows": [{"start": start // 1000, "end": end // 1000
                                                     + (3600 if wrong_window == role else 0)}]}
        ng.add("POST", PATH, body=body, response={"items": rows, "metadata": metadata},
               error={"status": errors[role], "body": "unavailable"} if role in (errors or {}) else None)
        if values != "last" or role in (errors or {}) or wrong == role or wrong_window == role or not rows or len(rows) > 50:
            continue
        ng.add("POST", PATH, body={"uuids": [row["item_id"] for row in rows], "metric": [key], "values": "last",
               "start": START, "end": SAMPLE_NOW_MS}, response={"items": [
                   {**row, "metric": f"{key} [B]", "timeseries": {"2026-09-24T07:55:00Z": row["value"]}}
                   for row in rows]})
    return {"scope": scope, "columns": ROLES, "values": "last", "period": {"kind": "latest"}}


@pytest.mark.parametrize("kind", ["pool", "datastore"])
def test_one_table_keeps_duplicate_names_sources_and_each_samples_time(fake_ng, run, ctx, store, clock, kind):
    args = world(fake_ng, kind=kind)
    answer = run("read_capacity_table", args)
    assert len(answer.rows) == 2
    assert [row["total"]["value"] for row in answer.rows] == [3072, 6144]
    assert [row["used"]["value"] for row in answer.rows] == [2048, 4096]
    assert [row["free"]["value"] for row in answer.rows] == [1024, 2048]
    assert all(row["total_time"] for row in answer.rows)
    assert answer.summary["task_complete"]
    assert all(column == {"asked": 2, "with_value": 2, "with_time": 2}
               for column in answer.summary["columns"].values())
    result = store.get_result(ctx, answer.refs_out.result_ref)
    assert [column.key for column in result.columns if column.kind == "number"] == ROLES
    assert all(source["unit"] == "bytes" and source["metadata_version"] for source in answer.summary["sources"])
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={result.ref})
    composed = compose_answer([{"kind": "count", "result_refs": [result.ref]}], env)
    assert not composed.failed
    assert len([part for part in composed.parts if part.block == "table"]) == 1


def test_missing_role_and_value_are_not_zero_or_a_configuration_fallback(fake_ng, run):
    answer = run("read_capacity_table", world(fake_ng, unavailable=["total"], missing=[("used", 1)]))
    assert not answer.summary["task_complete"]
    assert answer.summary["columns"]["total"]["with_value"] == 0
    assert answer.rows[1]["used"] is None and answer.rows[0]["total"] is None
    assert answer.rows[0]["total_status"] == "role_unavailable"
    assert "Incomplete capacity data" in " ".join(answer.notes)


def test_old_metadata_is_not_guessed_from_labels_or_metric_keys(fake_ng, ctx, store, clock):
    # no role and no usual capacity metric: nothing is read by a label or a key, the reason is said by name
    outcome = call_tool("read_capacity_table", tool_ctx(call=ctx, clock=clock), store, fake_ng,
                        world(fake_ng, roles=False))
    assert not outcome.ok and outcome.refusal_code == "unknown_measure"
    assert outcome.refusal.message == "NG declares no metric of eseries Pools as their total, used or free capacity."
    assert not [path for _method, path, _body in fake_ng.requests if path.startswith("exporter/")]


def test_a_failed_column_does_not_discard_other_columns(fake_ng, run):
    answer = run("read_capacity_table", world(fake_ng, errors={"used": 503}))
    assert answer.rows[0]["used_status"] == "read_failed"
    assert answer.rows[0]["total"] is not None and answer.rows[0]["free"] is not None
    assert not answer.summary["task_complete"]


def test_a_row_outside_the_bound_inventory_is_not_joined(fake_ng, run):
    answer = run("read_capacity_table", world(fake_ng, wrong="total"))
    assert all(row["total"] is None and row["total_status"] == "invalid_response" for row in answer.rows)


def test_authorization_failure_does_not_return_cached_names(fake_ng, ctx, store, clock):
    args = world(fake_ng, errors={"total": 403})
    outcome = call_tool("read_capacity_table", tool_ctx(call=ctx, clock=clock), store, fake_ng, args)
    assert not outcome.ok and outcome.refusal_code == "no_access"
    assert "same-name" not in str(outcome.to_json())


def test_paging_does_not_reduce_the_joined_set(fake_ng, run, ctx, store):
    answer = run("read_capacity_table", world(fake_ng, size=25))
    assert len(answer.rows) == 20
    result = store.get_result(ctx, answer.refs_out.result_ref)
    assert result.row_count == 25
    rows = store.read_result_data(ctx, result.ref)["rows"]
    assert len(rows) == 25 and rows[-1]["total"]["value"] == 25 * 3072


def test_invalid_columns_are_rejected_before_ng_reads(fake_ng, ctx, store, clock):
    args = {"scope": {"kind": "pool"}, "period": {"kind": "latest"}, "values": "last", "columns": ["GHz"]}
    outcome = call_tool("read_capacity_table", tool_ctx(call=ctx, clock=clock), store, fake_ng, args)
    assert not outcome.ok and outcome.refusal_code == "malformed_request"
    assert outcome.ng_calls == []


def test_an_empty_inventory_does_not_read_values(fake_ng, run):
    answer = run("read_capacity_table", world(fake_ng, size=0))
    assert answer.empty is not None and answer.summary["task_complete"]
    assert not answer.rows
    assert not any(path == PATH for _method, path, _body in fake_ng.requests)


def test_values_without_confirmed_times_are_not_complete_current_data(fake_ng, run):
    answer = run("read_capacity_table", world(fake_ng, size=51))
    assert answer.summary["columns"]["total"]["with_value"] == 51
    assert answer.summary["columns"]["total"]["with_time"] == 0
    assert not answer.summary["task_complete"]
    assert answer.rows[0]["total_status"] == "sample_time_unknown"


@pytest.mark.parametrize("option, status", [("unconfirmed", "unit_unconfirmed"), ("ambiguous", "role_ambiguous")])
def test_an_unconfirmed_column_is_not_read_as_a_certain_capacity(fake_ng, run, option, status):
    answer = run("read_capacity_table", world(fake_ng, **{option: ["total"]}))
    assert all(row["total"] is None and row["total_status"] == status for row in answer.rows)
    assert not answer.summary["task_complete"]


def test_a_different_reported_period_is_not_joined(fake_ng, run):
    answer = run("read_capacity_table", world(fake_ng, wrong_window="used"))
    assert answer.rows[0]["used"] is None and answer.rows[0]["used_status"] == "window_mismatch"
    assert answer.rows[0]["total"] is not None


def test_one_scope_joins_platforms_with_different_coverage_after_binding_all_columns(estate, run):
    metrics = {platform: [{**row, "unit_state": "stated",
                           "capacity_roles": [role for role in ROLES if row["metric"] == f"capacity_{role}"]}
                          for row in definitions] for platform, definitions in METRICS.items()}
    estate.architecture(metrics=metrics).pools()
    for platform in metrics:
        members = [one for one in POOLS if one[2] == platform]
        for role in ROLES:
            key = f"capacity_{role}"
            if not any(role in row["capacity_roles"] for row in metrics[platform]):
                continue
            rows = [{"item_id": one[0], "label": one[1], "hw_type": platform, "subsystem": "pool",
                     "unit": "bytes", "unit_shortcut": "B", "value": (index + 1) * 1024,
                     "contributed_key": key} for index, one in enumerate(members)]
            rows.reverse()
            estate.ng.add("POST", PATH, body={"values": "last", "metric": [key], "scope": {
                "kind": "pool", "platforms": [platform], "item_ids": [one[0] for one in members]},
                "start": START, "end": SAMPLE_NOW_MS}, response={"items": rows})
            estate.ng.add("POST", PATH, body={"uuids": [row["item_id"] for row in rows], "metric": [key],
                "values": "last", "start": START, "end": SAMPLE_NOW_MS}, response={"items": [
                    {**row, "metric": f"{key} [B]", "timeseries": {"2026-09-24T07:55:00Z": row["value"]}}
                    for row in rows]})
    answer = run("read_capacity_table", {"scope": POOLS_SCOPE, "columns": ROLES,
                 "period": {"kind": "latest"}, "values": "last"})
    assert len(answer.rows) == 5
    assert answer.summary["columns"]["total"]["with_value"] == 4
    assert answer.summary["columns"]["free"]["with_value"] == 5
    assert answer.rows[0]["platform"] == "3par" and answer.rows[0]["total"] is None
    assert answer.rows[1]["total"]["value"] == 1024 and answer.rows[2]["total"]["value"] == 2048
    calls = estate.ng.requests
    assert max(i for i, (_, path, _) in enumerate(calls) if path.endswith("/metrics")) < min(
        i for i, (_, path, _) in enumerate(calls) if path == PATH)


@pytest.mark.parametrize("values", ["avg", "max"])
def test_historical_capacity_uses_the_requested_period_and_statistic(fake_ng, run, ctx, store, values):
    start, end = START - 86_400_000, START
    args = world(fake_ng, values=values, start=start, end=end)
    answer = run("read_capacity_table", {**args, "values": values,
                 "period": {"kind": "explicit", "start": start, "end": end}})
    assert answer.summary["task_complete"] and answer.summary["values"] == values
    assert (answer.window.from_, answer.window.to) == (start, end)
    assert all(row["total_time"] is None for row in answer.rows)
    assert store.get_result(ctx, answer.refs_out.result_ref).values_mode == values
    calls = [body for _, path, body in fake_ng.requests if path == PATH]
    assert len(calls) == 3 and all(body["values"] == values and body["start"] == start for body in calls)


@pytest.mark.parametrize("unavailable", [[], ["total"]])
def test_the_chat_turn_draws_one_table_in_two_scripted_model_calls(fake_ng, runtime, unavailable):
    args = world(fake_ng, unavailable=unavailable)
    model = ScriptedAdapter([
        tool_calls(("read_capacity_table", args)),
        tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": ["r_2"]}]})),
    ], language="en")
    request = ask_request("List storage pools with total, used and free capacity.",
                          credentials=credentials(model=turn_world.model_config()))
    message = run_turn(request, runtime, adapter_factory=lambda choice: model, environ={})
    assert len(model.requests) == 2
    assert all(claim["verification"]["passed"] for claim in message["claims"])
    assert len([block for block in message["blocks"] if block["type"] == "table"]) == 1
    if unavailable:
        assert "Incomplete capacity data" in str(message["blocks"])


def _access(ng, ids, *, forbidden=False):
    ng.add("POST", "exporter/configuration", body={"uuids": ids, "typed": True, "properties": []},
           response=[{"item_id": item, "label": "same-name", "hw_type": "eseries", "subsystem": "pool",
                      "class": "storage", "configuration": {}} for item in ids],
           error={"status": 403} if forbidden else None)


def _subset_values(ng, ids):
    for pos, role in enumerate(ROLES):
        key = f"capacity_{role}"
        rows = [{"item_id": item, "label": "same-name", "hw_type": "eseries", "subsystem": "pool",
                 "unit": "bytes", "unit_shortcut": "B", "value": 1024 * (3 - pos), "contributed_key": key}
                for item in ids]
        ng.add("POST", PATH, body={"values": "last", "metric": [key], "scope": {
            "kind": "pool", "platforms": ["eseries"], "item_ids": ids}, "start": START, "end": SAMPLE_NOW_MS},
            response={"items": rows})
        ng.add("POST", PATH, body={"uuids": ids, "metric": [key], "values": "last", "start": START,
                                  "end": SAMPLE_NOW_MS}, response={"items": [
                   {**row, "metric": f"{key} [B]", "timeseries": {"2026-09-24T07:55:00Z": row["value"]}}
                   for row in rows]})


def test_capacity_of_a_filtered_set_keeps_only_its_ids_and_can_read_the_whole_again(fake_ng, run, ctx, store):
    args = world(fake_ng)
    listed = run("list_objects", {"scope": args["scope"]})
    original = listed.refs_out.selection_ref
    _access(fake_ng, ["id-0", "id-1"])
    narrowed = run("narrow_selection", {"selection_ref": original,
                   "object_refs": [listed.refs_out.object_refs[1].ref]})
    selected = narrowed.refs_out.selection_ref
    _access(fake_ng, ["id-1"])
    _subset_values(fake_ng, ["id-1"])
    request = {key: value for key, value in args.items() if key != "scope"}
    answer = run("read_capacity_table", {**request, "selection_ref": selected})
    data = store.read_result_data(ctx, answer.refs_out.result_ref)["rows"]
    assert [row["item_id"] for row in data] == ["id-1"]
    assert answer.refs_out.selection_ref != selected
    measured = store.get_selection(ctx, answer.refs_out.selection_ref)
    assert measured.item_ids == store.get_selection(ctx, selected).item_ids
    assert measured.result_ref == answer.refs_out.result_ref
    assert answer.narrowed is not None and answer.summary["task_complete"]
    whole = run("read_capacity_table", {**request, "selection_ref": original})
    assert whole.summary["count"] == 2
    assert len([1 for _, path, _ in fake_ng.requests if path == "architecture/items"]) == 1


def test_a_paged_inventory_is_not_reduced_to_the_page_for_capacity(fake_ng, run):
    args = world(fake_ng, size=25)
    listed = run("list_objects", {"scope": args["scope"]})
    assert len(listed.rows) == 20
    _access(fake_ng, [f"id-{n}" for n in range(25)])
    answer = run("read_capacity_table", {key: value for key, value in args.items() if key != "scope"}
                 | {"selection_ref": listed.refs_out.selection_ref})
    assert answer.summary["count"] == 25 and answer.summary["columns"]["total"]["asked"] == 25


def test_capacity_of_a_held_set_rechecks_access_before_reading_or_showing_it(fake_ng, run, ctx, store, clock):
    args = world(fake_ng)
    listed = run("list_objects", {"scope": args["scope"]})
    _access(fake_ng, ["id-0", "id-1"], forbidden=True)
    outcome = call_tool("read_capacity_table", tool_ctx(call=ctx, clock=clock), store, fake_ng,
                       {key: value for key, value in args.items() if key != "scope"}
                       | {"selection_ref": listed.refs_out.selection_ref})
    assert outcome.refusal_code == "no_access" and "same-name" not in str(outcome.to_json())
    assert not any(path == PATH for _, path, _ in fake_ng.requests)


def test_a_partial_set_stays_partial_and_is_never_relisted(fake_ng, run, ctx, store, clock):
    args = world(fake_ng)
    listed = run("list_objects", {"scope": args["scope"]})
    selection = store.get_selection(ctx, listed.refs_out.selection_ref)
    selection.complete = False
    selection.note = "One member had no value for the preceding filter."
    store.put_selection(ctx, selection)
    _access(fake_ng, ["id-0", "id-1"])
    answer = run("read_capacity_table", {key: value for key, value in args.items() if key != "scope"}
                 | {"selection_ref": selection.ref})
    assert not answer.summary["task_complete"]
    assert selection.note in answer.notes
    assert not store.get_result(ctx, answer.refs_out.result_ref).complete
    assert len([1 for _, path, _ in fake_ng.requests if path == "architecture/items"]) == 1
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={answer.refs_out.result_ref})
    composed = compose_answer([{"kind": "count", "result_refs": [answer.refs_out.result_ref]}], env)
    assert not composed.failed
    assert composed.parts[0].block == "table"
    assert not composed.parts[0].claim["complete"]


def test_capacity_columns_can_be_filtered_without_mutating_the_original_set(fake_ng, run, ctx, store):
    answer = run("read_capacity_table", world(fake_ng))
    measured = store.get_selection(ctx, answer.refs_out.selection_ref)
    original = store.get_selection(ctx, measured.origin.derived_from[0])
    before = original.to_json()
    _access(fake_ng, ["id-0", "id-1"])
    filtered = run("narrow_selection", {"selection_ref": measured.ref,
        "conditions": [{"axis": "column", "key": "free", "op": "gt", "value": 1500, "unit": "B"}]})
    selected = store.get_selection(ctx, filtered.refs_out.selection_ref)
    assert selected.item_ids == ["id-1"]
    assert selected.complete
    assert store.get_selection(ctx, original.ref).to_json() == before
    assert measured.item_ids == ["id-0", "id-1"]
