"""One public operation owns membership, requested columns and their provenance."""

import pytest

from pyxbotagent.compose import ComposeEnv, compose_answer
from pyxbotagent.compose.asked import coverage_gaps
from pyxbotagent.core.errors import NgError
from pyxbotagent.testing import StaticCatalog, tool_ctx
from pyxbotagent.tools import tabular
from pyxbotagent.tools.registry import call_tool
from tests.xbot_capacity.test_capacity_table import START, PATH, SAMPLE_NOW_MS, world, _access


@pytest.fixture
def run(tctx, store, fake_ng):
    def invoke(name, args):
        outcome = call_tool(name, tctx, store, fake_ng, args)
        assert outcome.ok, outcome.to_json()
        return outcome.answer
    return invoke


def record_table(ng, *, size=2, null_property=False, **options):
    args = world(ng, size=size, **options)
    base = "architecture/class/storage/hw_type/eseries/subsystem/pool"
    ng.add("GET", f"{base}/properties", params={"typed": "true"},
           response=[{"property_name": "state", "label": "State"}])
    ids = [f"id-{n}" for n in range(size)]
    _access(ng, ids)
    ng.add("POST", "exporter/configuration", body={"uuids": ids, "typed": True, "properties": ["state"]},
           response=[{"item_id": item, "label": "same-name", "hw_type": "eseries", "subsystem": "pool",
                      "configuration": {"state": {"value": None if null_property else "online", "raw": "online",
                                                   "unit": None, "type": "string", "label": "State"}}}
                     for item in reversed(ids)])
    return args["scope"]


def table_args(run, scope):
    selection = run("list_objects", {"scope": scope}).refs_out.selection_ref
    offered = run("capabilities", {"scope": scope})
    refs = {one.key: one.ref for one in offered.refs_out.measure_refs}
    return {"selection_ref": selection, "columns": [[refs["capacity_total"]], [refs["state"]]],
            "period": {"kind": "latest"}, "values": "last"}


def test_mixed_table_keeps_duplicate_names_exact_ids_and_source_types(fake_ng, run, ctx, store, clock):
    args = table_args(run, record_table(fake_ng))
    answer = run("read_table", args)
    assert [row["column_1"]["value"] for row in answer.rows] == [3072, 6144]
    assert [row["column_2"]["value"] for row in answer.rows] == ["online", "online"]
    assert answer.summary["task_complete"]
    assert answer.refs_out.selection_ref != args["selection_ref"]
    assert all(row["column_2_status"] == "configuration" for row in answer.rows)
    assert "Configuration columns are current" in str(answer.notes)
    assert len([path for _, path, _ in fake_ng.requests if path == "architecture/items"]) == 1
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={answer.refs_out.result_ref})
    composed = compose_answer([{"kind": "count", "result_refs": [answer.refs_out.result_ref]}], env)
    assert not composed.failed
    assert len([part for part in composed.parts if part.block == "table"]) == 1


@pytest.mark.parametrize("size,form,quantity,covered", [(2, "value", "total", True), (2, "value", "state", True),
    (2, "value", "used", False), (2, "total", "total", False), (1, "total", "total", True)])
def test_table_columns_satisfy_only_their_own_value_requests(fake_ng, run, ctx, store, clock, size, form, quantity, covered):
    args = table_args(run, record_table(fake_ng, size=size))
    answer = run("read_table", args)
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={answer.refs_out.result_ref},
                     asked=[{"form": form, "about": [args["selection_ref"]], "quantity": quantity}])
    composed = compose_answer([{"kind": "count", "result_refs": [answer.refs_out.result_ref]}], env)
    assert not composed.failed
    assert (not coverage_gaps(composed, env)) == covered


@pytest.mark.parametrize("options,status", [({"null_property": True}, "no_value"),
    ({"unconfirmed": ["total"]}, "unit_unconfirmed"), ({"wrong": "total"}, "invalid_response"),
    ({"errors": {"total": 503}}, "read_failed"), ({"wrong_window": "total"}, "window_mismatch")])
def test_missing_or_unverified_columns_are_kept_not_dropped(fake_ng, run, ctx, store, options, status):
    args = table_args(run, record_table(fake_ng, **options))
    answer = run("read_table", args)
    column = "column_2" if options.get("null_property") else "column_1"
    assert not answer.summary["task_complete"]
    assert all(row[column] is None and row[f"{column}_status"] == status for row in answer.rows)
    result = store.get_result(ctx, answer.refs_out.result_ref)
    assert next(one for one in result.columns if one.key == column).empty_text == "Unavailable"


def test_authorization_failure_aborts_the_whole_table(fake_ng, run, ctx, store, clock):
    args = table_args(run, record_table(fake_ng, errors={"total": 403}))
    outcome = call_tool("read_table", tool_ctx(call=ctx, clock=clock), store, fake_ng, args)
    assert not outcome.ok and outcome.refusal_code == "no_access"
    assert "same-name" not in str(outcome.to_json())


def test_same_measure_twice_is_refused_and_one_kinds_mixed_sources_are_never_one_column(fake_ng, run, ctx, store,
                                                                                         clock):
    args = table_args(run, record_table(fake_ng))
    outcome = call_tool("read_table", tool_ctx(call=ctx, clock=clock), store, fake_ng,
                        {**args, "columns": [args["columns"][0]] * 2})
    assert not outcome.ok and outcome.refusal_code == "malformed_request"
    assert not any(path == PATH for _, path, _ in fake_ng.requests)
    # a metric and a property of one platform and kind sent in one list can only be two columns, one source each
    answer = run("read_table", {**args, "columns": [[one[0] for one in args["columns"]]]})
    assert [row["column_1"]["value"] for row in answer.rows] == [3072, 6144]
    assert [row["column_2"]["value"] for row in answer.rows] == ["online", "online"]
    assert any("read as one column per ref" in note for note in answer.notes)


def test_paging_keeps_every_id_and_partial_inventory_stays_partial(fake_ng, run, ctx, store):
    args = table_args(run, record_table(fake_ng, size=25))
    selection = store.get_selection(ctx, args["selection_ref"])
    selection.complete = False
    store.put_selection(ctx, selection)
    answer = run("read_table", args)
    assert len(answer.rows) == 20 and answer.summary["count"] == 25
    result = store.get_result(ctx, answer.refs_out.result_ref)
    rows = store.read_result_data(ctx, result.ref)["rows"]
    assert len(rows) == 25 and rows[-1]["column_1"]["value"] == 25 * 3072
    assert not result.complete and not answer.summary["task_complete"]
    assert "source selection is incomplete" in str(answer.notes)


def test_historical_metrics_do_not_turn_configuration_into_history(fake_ng, run):
    start, end = START - 86_400_000, START
    args = table_args(run, record_table(fake_ng, values="avg", start=start, end=end))
    answer = run("read_table", {**args, "values": "avg",
                 "period": {"kind": "explicit", "start": start, "end": end}})
    assert answer.summary["task_complete"]
    assert (answer.window.from_, answer.window.to) == (start, end)
    assert all(row["column_1_time"] is None and row["column_2_time"] == SAMPLE_NOW_MS for row in answer.rows)
    assert "not historical" in str(answer.notes)


@pytest.mark.parametrize("by_family", [False, True])
def test_platform_specific_keys_share_one_column_without_a_python_key_catalog(fake_ng, run, by_family):
    scope = {"class": "virtualization", "kind": "vm"}
    definitions = [("vmware", "memory_bytes"), ("proxmox", "maxmem")]
    fake_ng.add("GET", "architecture/classes", response=[{"class": "virtualization", "active": True}])
    fake_ng.add("GET", "architecture/class/virtualization/hw_types",
                response=[{"hw_type": platform, "label": platform} for platform, _ in definitions])
    items = [{"item_id": platform, "label": "same-name", "hw_type": platform, "subsystem": "vm",
              "class": "virtualization", "configuration": {}} for platform, _ in definitions]
    fake_ng.add("POST", "architecture/items", body={"subject": {"class": "virtualization", "subsystem": "vm"},
                "page": 1, "limit": 1000}, response={"items": items, "count": 2, "page": 1, "limit": 1000})
    fake_ng.add("POST", "exporter/configuration", body={"uuids": [row["item_id"] for row in items],
                "typed": True, "properties": []}, response=items)
    for index, (platform, key) in enumerate(definitions):
        base = f"architecture/class/virtualization/hw_type/{platform}"
        fake_ng.add("GET", f"{base}/subsystems", response=[{"subsystem": "vm", "label": "VM"}])
        fake_ng.add("GET", f"{base}/subsystem/vm/metrics", response=[{"metric": key, "label": "Memory",
                    "unit": "bytes", "unit_state": "stated", "shortcut": "B",
                    **({"family": "memory_used", "family_default": True} if by_family else {})}])
        fake_ng.add("GET", f"{base}/subsystem/vm/properties", params={"typed": "true"},
                    response=[{"property_name": "os", "label": "OS"}])
        fake_ng.add("POST", PATH, body={"values": "avg", "metric": [key], "scope": {"kind": "vm",
                    "platforms": [platform], "item_ids": [platform]}, "start": START, "end": SAMPLE_NOW_MS},
                    response={"items": [{**items[index], "value": 1024 * (index + 1), "unit": "bytes",
                                         "unit_shortcut": "B", "contributed_key": key}]})
        fake_ng.add("POST", "exporter/configuration", body={"uuids": [platform], "typed": True, "properties": ["os"]},
                    response=[{**items[index], "configuration": {"os": {"value": "Linux", "type": "string",
                                                                       "raw": "Linux", "unit": None}}}])
    selection = run("list_objects", {"scope": scope}).refs_out.selection_ref
    offered = run("capabilities", {"scope": scope}).refs_out.measure_refs
    answer = run("read_table", {"selection_ref": selection,
                 "columns": [[one.ref for one in offered if one.key != "os"],
                             [one.ref for one in offered if one.key == "os"]],
                 "values": "avg", "period": {"kind": "explicit", "start": START, "end": SAMPLE_NOW_MS}})
    assert answer.summary["task_complete"]
    assert {row["platform"]: row["column_1"]["value"] for row in answer.rows} == {"vmware": 1024, "proxmox": 2048}
    assert all(row["column_2"]["value"] == "Linux" for row in answer.rows)


@pytest.mark.parametrize("case", ["unique", "explicit", "ambiguous", "unit", "kind", "source_acl", "target_acl"])
def test_spread_boundaries(case, monkeypatch, run, tctx, store, fake_ng):
    args = table_args(run, record_table(fake_ng, size=1))
    source = store.get_measure_ref(tctx.call, args["columns"][0][0])
    selected = store.get_selection(tctx.call, args["selection_ref"]).model_copy(deep=True)
    target = selected.grains[0].model_copy(update={
        "platform": "target", "kind": "other" if case == "kind" else source.grain.kind})
    selected.grains.append(target)
    explicit = source.model_copy(update={
        "ref": store.allocate_ref(tctx.call, "m"), "key": "chosen",
        "grain": source.grain.model_copy(update={"platform": "target"})})
    measures = [source, explicit] if case == "explicit" else [source]

    def metadata(_ctx, _ng, grain, _kind):
        own = grain.platform == source.grain.platform
        if case == ("source_acl" if own else "target_acl"):
            raise NgError(403, "metadata", "status", "denied")
        keys = [source.key] if own else ["auto", "other"] if case == "ambiguous" else ["auto"]
        unit = "percent" if case == "unit" and not own else source.unit
        return ([{"key": key, "family": "memory_used", "family_default": True, "unit": unit}
                 for key in keys], "probe")

    monkeypatch.setattr(tabular, "grain_measures", metadata)
    if case.endswith("_acl"):
        with pytest.raises(NgError) as caught:
            tabular._spread(tctx, store, fake_ng, measures, selected)
        assert caught.value.refusal().code == "no_access"
        return
    found = tabular._spread(tctx, store, fake_ng, measures, selected)
    expected = [(source.grain.platform, source.key)]
    if case in ("unique", "explicit"):
        expected.append(("target", "auto" if case == "unique" else "chosen"))
    assert [(one.grain.platform, one.key) for one in found] == expected
