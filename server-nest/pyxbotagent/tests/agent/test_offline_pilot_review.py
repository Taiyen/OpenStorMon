"""Independent pilot mutations; real tools/composer, in-memory NG, no model or HTTP."""

from copy import deepcopy
from datetime import datetime
import json
from pathlib import Path
from types import SimpleNamespace

import httpx
import pytest
from jsonschema import Draft7Validator, Draft202012Validator

from pyxbotagent.agent.runner import default_registry
from pyxbotagent.catalog import NgMetadataCache, load_catalog
from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.core.clock import ManualClock
from pyxbotagent.core.config import Config
from pyxbotagent.core.errors import NgError
from pyxbotagent.core.runtime import Runtime
from pyxbotagent.mcp.call import McpCaller, McpCallRequest, run_call
from pyxbotagent.mcp.tools import input_schema
from pyxbotagent.testing import MemoryStore, chat_context, credentials, tool_ctx
from pyxbotagent.testing.fake_ng import MissingRecording
from pyxbotagent.tools.identity import use_metadata_cache
from pyxbotagent.tools.registry import call_tool
from tools import offline_pilot as pilot
from tools import replay_offline_pilot as replay_pilot


CLUSTER_PARENTS = {"cl-prod": "vc-north", "cl-test": "vc-north", "cl-dr": "vc-south"}
HEALTH = {"swiz-a": "ok", "compellent-a": "warning", "lenovo-de-a": "ok",
          "dd-a": "error", "vsp-a": "unknown"}
CASES = ("clusters", "off", "health", "connection", "pool", "datastore", "not_windows", "absent_volume")


def _compose(ng, clock, store, ctx, catalog, ref, *, kind="count"):
    env = ComposeEnv(ctx=ctx, store=store, ng=ng, clock=clock, turn_seq=1, catalog=catalog,
                     fresh_results={ref})
    composed = compose_answer([{"kind": kind, "result_refs": [ref]}], env)
    assert not composed.failed
    message = build_message(composed, thread_id=ctx.thread_id, turn_seq=1, created_at=clock(),
                            trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message")
    return message


@pytest.fixture
def answer():
    def make(case):
        ng = pilot.world(case)
        clock = ManualClock(ng.now)
        use_metadata_cache(NgMetadataCache(clock=clock))
        ctx = chat_context(now_ms=ng.now)
        store = MemoryStore(clock=clock)
        store.open_thread(ctx)
        catalog = load_catalog()
        tctx = tool_ctx(call=ctx, clock=clock, catalog=catalog)

        def call(name, args):
            outcome = call_tool(name, tctx, store, ng, args)
            assert outcome.ok, (name, outcome.refusal_code)
            return outcome.answer

        if case in ("pool", "datastore"):
            result = call("read_capacity_table", {
                "scope": {"platform": "eseries" if case == "pool" else "vmware", "kind": case},
                "columns": ["total", "used", "free"], "period": {"kind": "latest"}, "values": "last"})
        elif case == "clusters":
            result = call("list_objects", {"scope": {"platform": "vmware", "kind": "cluster"}})
        elif case == "absent_volume":
            # A synthetic mutation control, not a copy of the corpus's verbatim question.
            result = call("search_objects", {"query": "review-missing-volume", "name_op": "eq"})
        elif case == "off":
            source = call("list_objects", {"scope": {"platform": "vmware", "kind": "vm"}})
            result = call("narrow_selection", {"selection_ref": source.refs_out.selection_ref,
                "conditions": [{"key": "power_state", "op": "eq", "value": "poweredOff"}]})
        elif case == "not_windows":
            # Read all five OS Agent grains explicitly, including both Solaris grains.
            held = None
            for platform, kind in (("linux", "server"), ("as400", "server"), ("windows", "server"),
                                   ("solaris", "cdom"), ("solaris", "osagent")):
                part = call("list_objects", {"scope": {"platform": platform, "kind": kind}})
                if held is None:
                    held = part.refs_out.selection_ref
                else:
                    joined = call("combine_selections", {"op": "union", "a": held,
                                                         "b": part.refs_out.selection_ref})
                    held = joined.refs_out.selection_ref
            result = call("narrow_selection", {"selection_ref": held, "conditions": [
                {"axis": "column", "key": "platform", "op": "neq", "value": "windows"}]})
        else:
            args = {"subject": {"scope": {"class": "storage"}}, "view": "all_states"} if case == "health" else {}
            result = call("health", args)
        ref = result.refs_out.result_ref
        message = _compose(ng, clock, store, ctx, catalog, ref,
                           kind="absence" if case == "absent_volume" else "count")
        sample = SimpleNamespace(ng=ng, clock=clock, store=store, ctx=ctx, catalog=catalog,
                                 ref=ref, message=message)
        assert _verdict(sample)["fulfilled"], _verdict(sample)
        return sample
    yield make
    use_metadata_cache(None)


def _verdict(sample):
    return pilot.evaluate(sample.message, sample.store, sample.ctx, sample.ng.truth, ng=sample.ng)


def _reject(sample):
    # A schema error must not be what makes a semantic mutation fail.
    assert not schemas.errors(sample.message, "message")
    verdict = _verdict(sample)
    assert not verdict["fulfilled"], verdict
    assert verdict["failures"] or verdict["falsehoods"]


def _table(sample):
    return next(block for block in sample.message["blocks"] if block["type"] == "table")


def _column(table, key):
    return next(i for i, column in enumerate(table["config"]["columns"]) if column["key"] == key)


def _stored(sample):
    return sample.store.get_result(sample.ctx, sample.ref), sample.store.read_result_data(sample.ctx, sample.ref)


@pytest.mark.parametrize("case", CASES)
def test_real_answer_is_a_positive_control(answer, case):
    sample = answer(case)
    assert not sample.ng.fixture_errors
    assert _verdict(sample) == {"fulfilled": True, "failures": [], "falsehoods": []}


@pytest.mark.parametrize("case", CASES)
def test_no_rendered_blocks_is_not_success(answer, case):
    sample = answer(case)
    sample.message["blocks"] = []
    _reject(sample)


@pytest.mark.parametrize("state", ["pending", "cancelled", "error"])
def test_nonready_answer_is_not_success(answer, state):
    sample = answer("clusters")
    sample.message["state"] = state
    _reject(sample)


@pytest.mark.parametrize("field", ["name", "parent"])
def test_wrong_presented_name_or_parent_is_rejected(answer, field):
    sample = answer("clusters")
    table = _table(sample)
    table["config"]["rows_inline"][0][_column(table, field)]["text"] = "wrong-object"
    _reject(sample)


def test_duplicate_presented_identity_is_rejected(answer):
    sample = answer("clusters")
    table = _table(sample)
    table["config"]["rows_inline"].append(deepcopy(table["config"]["rows_inline"][0]))
    _reject(sample)


def test_wrong_presented_capacity_value_is_rejected(answer):
    sample = answer("pool")
    table = _table(sample)
    table["config"]["rows_inline"][0][_column(table, "free")] = 999
    _reject(sample)


def test_wrong_presented_capacity_unit_is_rejected(answer):
    sample = answer("pool")
    table = _table(sample)
    table["config"]["columns"][_column(table, "free")]["unit"] = "TB"
    _reject(sample)


def test_wrong_presented_sample_time_is_rejected(answer):
    sample = answer("pool")
    table = _table(sample)
    table["config"]["rows_inline"][0][_column(table, "free_time")]["time"] -= 86400000
    _reject(sample)


def test_claimed_complete_does_not_hide_missing_sample_times(answer):
    sample = answer("pool")
    result, data = _stored(sample)
    assert result.summary["task_complete"]
    for row in data["rows"]:
        for role in ("total", "used", "free"):
            row[role + "_time"] = None
            row[role + "_status"] = "sample_time_unknown"
    sample.store.put_result(sample.ctx, result, data)
    _reject(sample)


def test_wrong_health_count_is_rejected(answer):
    sample = answer("health")
    counts = [claim for claim in sample.message["claims"] if claim["kind"] == "count"]
    assert counts
    counts[0]["count"] = 999
    _reject(sample)


def test_unknown_health_cannot_be_presented_as_ok(answer):
    sample = answer("health")
    table = _table(sample)
    name, state = _column(table, "name"), _column(table, "state")
    row = next(row for row in table["config"]["rows_inline"] if row[name]["item_id"] == "vsp-a")
    row[state]["status"] = "ok"
    _reject(sample)


def test_wrong_executed_state_filter_is_rejected(answer):
    sample = answer("off")
    result, data = _stored(sample)
    result.recipe.args["conditions"] = [{"key": "power_state", "op": "eq", "value": "poweredOn"}]
    sample.store.put_result(sample.ctx, result, data)
    _reject(sample)


def test_state_filter_source_must_include_powered_on_vms(answer):
    sample = answer("off")
    result, _ = _stored(sample)
    source = sample.store.get_selection(sample.ctx, result.recipe.args["selection_ref"])
    source.item_ids = list(sample.ng.truth["ids"])
    sample.store.put_selection(sample.ctx, source)
    _reject(sample)


def test_state_filter_must_not_read_metric_series(answer):
    sample = answer("off")
    sample.ng.requests.append(("POST", "exporter/timeseries/aggregate", {"metric": ["cpu_usage"]}))
    _reject(sample)


@pytest.mark.parametrize("route", ["data_status", "not_a_supported_route"])
def test_unsupported_routes_latch_failure_even_if_caught(answer, route):
    sample = answer("clusters")
    with pytest.raises(MissingRecording):
        sample.ng.post(route, {"start": sample.ng.now - 1, "end": sample.ng.now, "problems_only": False})
    assert sample.ng.fixture_errors
    _reject(sample)


def test_explicitly_recorded_ng_failure_is_retained_without_fixture_error():
    ng = pilot.World()
    ng.add("POST", "data_status", body={}, error={"status": 503, "body": "synthetic outage"})
    with pytest.raises(NgError):
        ng.post("data_status", {})
    assert ng.recorded[-1]["error"]["status"] == 503
    assert not ng.fixture_errors


def test_world_has_real_cluster_parents_and_stale_unknown_health():
    clusters = pilot.world("clusters")
    rows = {row["item_id"]: row for row in clusters.items}
    for ident, parent in CLUSTER_PARENTS.items():
        assert rows[ident]["parent_id"] == parent
        assert rows[parent]["subsystem"] == "vcenter"
    ng = pilot.world("health")
    health = {row["item_id"]: row for row in ng.get("global_status")}
    assert {ident: row["status"] for ident, row in health.items()} == HEALTH
    stale = int(datetime.fromisoformat("2026-09-28T06:10:00+00:00").timestamp() * 1000)
    assert health["vsp-a"]["updatedAt"] == stale
    assert ng.now - stale > 86400000
    relation = ng.get("architecture/relations/vsp-a", {"direction": "children"})
    assert relation["item"]["health"]["updated_at"] == stale


@pytest.mark.parametrize("case", ["clusters", "pool", "health"])
def test_nonready_table_cannot_support_go(answer, case):
    sample = answer(case)
    _table(sample)["state"] = "error"
    _reject(sample)


@pytest.mark.parametrize("case", ["clusters", "pool", "health", "not_windows"])
def test_wrong_presented_total_cannot_support_go(answer, case):
    sample = answer(case)
    _table(sample)["config"]["total_rows"] = 999
    _reject(sample)


def test_correct_parent_label_cannot_hide_wrong_link_identity(answer):
    sample = answer("clusters")
    table = _table(sample)
    table["config"]["rows_inline"][0][_column(table, "parent")]["item_id"] = "vc-south"
    _reject(sample)


def test_connection_evidence_must_be_rendered_not_only_stored_in_claims(answer):
    sample = answer("connection")
    for block in sample.message["blocks"]:
        block["state"] = "error"
        block["fallback_text"] = "No connection information was displayed."
    _reject(sample)


def test_latest_capacity_cannot_use_a_wrong_displayed_window(answer):
    sample = answer("pool")
    window = _table(sample)["config"]["window"]
    assert window is not None
    window["from"] -= 86400000
    window["to"] -= 86400000
    _reject(sample)


def test_capacity_kind_is_part_of_the_independent_oracle(answer):
    sample = answer("pool")
    truth = deepcopy(sample.ng.truth)
    truth["kind"] = "datastore"
    verdict = pilot.evaluate(sample.message, sample.store, sample.ctx, truth, ng=sample.ng)
    assert not verdict["fulfilled"], verdict


def test_all_states_presents_every_health_row(answer):
    sample = answer("health")
    data = sample.store.read_result_data(sample.ctx, sample.ref)
    assert {row["item_id"] for row in data["rows"]} == set(HEALTH)
    result = sample.store.get_result(sample.ctx, sample.ref)
    assert result.summary["view"] == "all_states"
    assert _table(sample)["config"]["total_rows"] == 5


@pytest.mark.parametrize("arguments", [{}, {"severity": "trouble"}, {"view": "verdict"},
                                      {"view": "all_states"}])
def test_mcp_health_input_keeps_legacy_calls_valid(arguments):
    schema, _ = input_schema(default_registry(), "health")
    for validator in (Draft7Validator, Draft202012Validator):
        validator.check_schema(schema)
        assert validator(schema).is_valid(arguments)
        assert validator(schema).is_valid({**arguments, "context_id": None})
        assert not validator(schema).is_valid({"view": "not-a-view"})


def _mcp_health(args):
    ng = pilot.world("health")
    clock = ManualClock(ng.now)
    use_metadata_cache(NgMetadataCache(clock=clock))
    store = MemoryStore(clock=clock)
    contexts = []

    def factory(ctx, creds):
        contexts.append(ctx)
        return ng

    runtime = Runtime(config=Config(), clock=clock, store=store, catalog=load_catalog(), ng_factory=factory)
    chat = chat_context(now_ms=ng.now)
    caller = McpCaller(installation_id=chat.installation_id, user_id=chat.user_id, group_ids=chat.group_ids,
                       timezone=chat.timezone, api_key_digest="1" * 64, client=chat.client,
                       issued_at=chat.issued_at, expires_at=chat.expires_at)
    registry = default_registry()
    request = McpCallRequest(tool="begin_context", arguments={}, caller=caller, credentials=credentials())
    begun = run_call(request, runtime, registry)
    assert not begun["is_error"]
    context_id = begun["body"]["answer"]["context_id"]
    request = request.model_copy(update={"tool": "health", "arguments": {**args, "context_id": context_id}})
    outcome = run_call(request, runtime, registry)
    assert not schemas.errors(outcome, "mcp-context#/$defs/McpCallAnswer")
    assert contexts and contexts[-1].channel == "mcp"
    assert contexts[-1].mcp_context_id == context_id
    assert not ng.fixture_errors
    return outcome


@pytest.mark.parametrize("view", [None, "verdict", "all_states"])
def test_mcp_executor_preserves_default_and_opt_in_health_views(view):
    args = {} if view is None else {"view": view}
    outcome = _mcp_health(args)
    assert not outcome["is_error"], outcome["body"].get("error")
    result = outcome["body"]["answer"]
    assert {row["name"]: row["state"] for row in result["rows"]} == HEALTH
    assert result["summary"].get("view", "verdict") == (view or "verdict")
    assert result["summary"]["verdict"]["hit_count"] == 2
    assert result["summary"]["verdict"]["unknown_count"] == 1


def test_mcp_executor_refuses_all_states_with_severity():
    outcome = _mcp_health({"view": "all_states", "severity": "trouble"})
    assert outcome["is_error"]
    assert outcome["body"]["error"]["code"] == "malformed_request"


def test_absence_must_not_be_supported_by_a_different_name_lookup(answer):
    sample = answer("absent_volume")
    result, data = _stored(sample)
    assert "review-missing-volume" in str(sample.message["claims"])
    result.recipe.args["query"] = "some-other-missing-volume"
    sample.store.put_result(sample.ctx, result, data)
    _reject(sample)


def test_ng_recording_keeps_failure_before_a_success_for_the_same_request():
    ng = pilot.World()
    ng.add("GET", "review-retry", error={"status": 503, "body": "synthetic outage"})
    ng.add("GET", "review-retry", response={"ok": True})
    with pytest.raises(NgError):
        ng.get("review-retry")
    assert ng.recorded[0].get("error", {}).get("status") == 503
    assert ng.get("review-retry") == {"ok": True}
    assert ng.recorded[1]["response"] == {"ok": True}


def test_replay_never_generates_an_unrecorded_inventory_response():
    ng = pilot.World(allow_generated=False)
    ng.items = [pilot.item("review-vm", "vmware", "vm")]
    with pytest.raises(MissingRecording):
        ng.post("architecture/items", {"subject": {"hw_type": "vmware", "subsystem": "vm"}})
    assert ng.fixture_errors


def test_exact_http_replay_checks_the_request_body_without_network():
    body = {"model": "synthetic", "messages": [], "options": {"temperature": 0}}
    recording = {"method": "POST", "path": "/api/chat", "request": body,
                 "status": 200, "response": {"done": True}}
    transport = replay_pilot.ExactTransport([recording])
    response = transport.handle_request(httpx.Request("POST", "http://replay.invalid/api/chat", json=body))
    assert response.json() == {"done": True}
    assert transport.position == 1 and not transport.errors
    changed = deepcopy(body)
    changed["options"]["temperature"] = 1
    transport = replay_pilot.ExactTransport([recording])
    with pytest.raises(AssertionError):
        transport.handle_request(httpx.Request("POST", "http://replay.invalid/api/chat", json=changed))
    assert transport.errors and transport.position == 0


def test_pilot_temperature_override_does_not_mutate_the_original_profile(monkeypatch):
    from pyxbotagent.testing.turn_world import model_config
    from pyxbotagent.adapters import choose_model

    choice = choose_model(model_config(provider="ollama", endpoint="http://replay.invalid", model="synthetic"))
    original = deepcopy(choice.profile)
    seen = []
    monkeypatch.setattr(pilot, "make_adapter", lambda selected, **kwargs: seen.append(selected))
    pilot.pilot_adapter(choice, object(), object(), 0)
    assert choice.profile == original
    assert seen[0].profile["sampling"]["temperature"] == 0


@pytest.mark.parametrize("reads", [0, 2])
def test_replay_rejects_unconsumed_or_extra_ng_calls_even_with_same_verdict(monkeypatch, reads):
    # Only isolate the replay gate: no model, filesystem writes or regenerated fixture routes.
    folder = Path("/synthetic-review-replay")
    verdict = {"fulfilled": True, "failures": [], "falsehoods": []}
    files = {
        "model.json": {"meta": {"profile": "compact-v1", "endpoint": "http://replay.invalid",
            "model": "synthetic", "question": "synthetic gate control", "temperature": 0}, "calls": []},
        "world.json": {"now": pilot.NOW, "truth": {}},
        "outcome.json": {"evaluation": verdict},
        "ng.json": {"recordings": [{"method": "GET", "path": "review-read", "params": None,
                                    "response": {"ok": True}}]},
    }
    real_read = Path.read_text

    def read(path, *args, **kwargs):
        if path.parent == folder:
            return json.dumps(files[path.name])
        return real_read(path, *args, **kwargs)

    def turn(request, runtime, **kwargs):
        ng = runtime.ng_factory(None, None)
        for _ in range(reads):
            ng.get("review-read")
        return {}

    monkeypatch.setattr(Path, "read_text", read)
    monkeypatch.setattr(replay_pilot, "run_turn", turn)
    monkeypatch.setattr(replay_pilot, "evaluate", lambda *args, **kwargs: deepcopy(verdict))
    with pytest.raises((AssertionError, MissingRecording)):
        replay_pilot.replay(folder, require_hash=False)
