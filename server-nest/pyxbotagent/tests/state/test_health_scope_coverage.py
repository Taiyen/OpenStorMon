"""Read health scopes retain their own unknown coverage beside device and collection verdicts."""

import pytest

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.testing import StaticCatalog


@pytest.fixture
def scope_lab(fake_ng, clock):
    fake_ng.add("GET", "architecture/classes", response=[{"class": "server", "label": "Server", "active": True}])
    fake_ng.add("GET", "architecture/class/server/hw_types",
                response=[{"hw_type": "example", "label": "Example Platform"}])
    fake_ng.add("GET", "architecture/class/server/hw_type/example/subsystems", response=[
        {"subsystem": key, "label": label, "health_status_supported": True}
        for key, label in (("device", "Appliance"), ("cluster", "Cluster"), ("host", "Host"),
                           ("datastore", "Datastore"))])

    def record(*kinds, problem=False, ignored=False):
        fake_ng.add("GET", "global_status", response=[
            {"item_id": kind + "-1", "label": kind + "-one", "hw_type": "example", "subsystem": kind,
             "class": "Server", "status": "ok", "ignored": ignored,
             "ignore_reason": "Device is disabled" if ignored else None,
             "connection_status": "ok", "data_status": "ok",
             "updatedAt": clock()} for kind in kinds])
        fake_ng.add("POST", "data_status", body={"start": clock(), "end": clock(), "problems_only": True},
                    response=[{"asked_item_ids": [], "connection": {"hostcfg_id": "connection-1",
                               "label": "example-collector", "hw_type": "example", "enabled": True},
                               "devices": [], "state": {"connection": {"status": "error", "updated_at": clock(),
                               "reason": "Unreachable"}, "data": None}, "events": []}] if problem else [])
    return record


def read_scope(run, kind, *, severity=None):
    outcome = run("health", {"subject": {"scope": {"platform": "example", "kind": kind}},
                              **({"severity": severity} if severity else {})})
    assert outcome.ok, outcome.refusal
    return outcome.answer


def message(ctx, store, fake_ng, clock, *answers):
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={one.ref for one in store.list_results(ctx)})
    composed = compose_answer([{"kind": "count", "result_refs": [answer.refs_out.result_ref]}
                               for answer in answers], env)
    result = build_message(composed, thread_id=ctx.thread_id, turn_seq=1, created_at=clock(), trace=[],
                           usage=None, turn_ms=0)
    assert not schemas.errors(result, "message")
    return result


@pytest.mark.parametrize("problem,ignored", [(False, False), (True, False), (True, True)])
def test_each_requested_kind_without_a_page_row_is_named_after_merging(
        run, scope_lab, ctx, store, fake_ng, clock, problem, ignored):
    scope_lab("device", problem=problem, ignored=ignored)
    answers = [read_scope(run, kind) for kind in ("device", "cluster", "host", "datastore")]
    result = message(ctx, store, fake_ng, clock, *answers)
    first = result["claims"][0]
    for label in ("Cluster", "Host", "Datastore"):
        assert "Example Platform " + label in first["text"]
    assert "health remains undetermined" in first["text"]
    assert "absent or healthy" in first["text"]
    assert not first["complete"]
    assert "No device has trouble" not in first["text"]
    if ignored:
        assert "Device is disabled" in first["text"]
        assert "1 ignored" in first["text"]
    assert not any(path == "architecture/items" for _method, path, _body in fake_ng.requests)
    assert not any(path.startswith("architecture/relations/") for _method, path, _body in fake_ng.requests)


def test_single_empty_kind_keeps_its_identity_beside_a_collection_problem(
        run, scope_lab, ctx, store, fake_ng, clock):
    scope_lab("device", problem=True)
    answer = read_scope(run, "host")
    claim = message(ctx, store, fake_ng, clock, answer)["claims"][0]
    assert "Example Platform Host" in claim["text"]
    assert "health remains undetermined" in claim["text"]
    assert "example-collector" in claim["text"]
    assert not claim["complete"]


def test_filtered_out_healthy_rows_are_assessed_and_are_not_an_empty_kind(
        run, scope_lab, ctx, store, fake_ng, clock):
    scope_lab("host")
    answer = read_scope(run, "host", severity="error")
    claim = message(ctx, store, fake_ng, clock, answer)["claims"][0]
    assert claim["complete"]
    assert "undetermined" not in claim["text"]
    assert "No device has health error" in claim["text"]


def test_a_kind_with_actual_rows_is_assessed_independently_of_its_parent_kind(
        run, scope_lab, ctx, store, fake_ng, clock):
    scope_lab("device", "host")
    answer = read_scope(run, "host")
    claim = message(ctx, store, fake_ng, clock, answer)["claims"][0]
    assert claim["complete"]
    assert "host-one" in claim["text"]
    assert "device-one" not in claim["text"]
    assert "undetermined" not in claim["text"]


@pytest.mark.parametrize("known_row", [False, True])
def test_unassessed_members_of_a_held_selection_keep_their_names(
        run, ctx, store, fake_ng, clock, put_object, known_row):
    from pyxbotagent.core.refs import GrainCount, Order, Recipe, Selection, SelectionOrigin

    for item_id, name in (("host-1", "host-alpha"), ("host-2", "host-beta")):
        put_object(item_id, name, kind="host")
    selection = Selection(ref=store.allocate_ref(ctx, "s"), recipe=Recipe(tool="list_objects", args={}),
                          item_ids=["host-1", "host-2"], grains=[GrainCount(platform="vmware", kind="host", count=2)],
                          order=Order(label="as listed"), complete=True, total_count=2,
                          origin=SelectionOrigin(turn_seq=1, operation="tool"), created_at=clock())
    store.put_selection(ctx, selection)
    fake_ng.add("GET", "global_status", response=[
        {"item_id": "host-1", "label": "host-alpha", "hw_type": "vmware", "subsystem": "host", "status": "ok",
         "connection_status": "ok", "data_status": "ok", "updatedAt": clock()}] if known_row else [])
    fake_ng.add("POST", "data_status", body={"start": clock(), "end": clock(), "problems_only": True,
                                             "item_ids": ["host-1", "host-2"]}, response=[])
    answer = run("health", {"subject": {"selection_ref": selection.ref}}).answer
    claim = message(ctx, store, fake_ng, clock, answer)["claims"][0]
    assert "host-beta" in claim["text"]
    assert "host-alpha" in claim["text"]
    assert "no health state" in claim["text"]
    assert not claim["complete"]


def test_all_requested_kinds_with_actual_rows_can_give_a_complete_verdict(
        run, scope_lab, ctx, store, fake_ng, clock):
    kinds = ("device", "cluster", "host", "datastore")
    scope_lab(*kinds)
    answers = [read_scope(run, kind) for kind in kinds]
    claim = message(ctx, store, fake_ng, clock, *answers)["claims"][0]
    assert claim["complete"]
    assert "undetermined" not in claim["text"]
    for kind in kinds:
        assert kind + "-one" in claim["text"]
