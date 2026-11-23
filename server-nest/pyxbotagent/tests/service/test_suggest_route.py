"""POST /v1/suggest: objects offered while typing, from the last answer, the thread, then a live NG search - never a write."""

from __future__ import annotations

import time
from typing import Any

import pytest
from starlette.testclient import TestClient

from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.core import schemas
from pyxbotagent.core.config import Config
from pyxbotagent.core.context import request_digest
from pyxbotagent.core.ids import new_uuid
from pyxbotagent.core.refs import Column, Freshness, ObjectRef, Origin, Parent, Recipe, Result, Subject, pending_data
from pyxbotagent.core.runtime import Runtime
from pyxbotagent.core.threads import MessageRecord, StoredResult, TurnCommit
from pyxbotagent.service import create_app, placeholder_run_turn
from pyxbotagent.testing import MemoryStore, StaticCatalog, chat_context
from pyxbotagent.tools import identity
from pyxbotagent.testing.ng_rows import search_parents

TOKEN = "service-token-for-suggest"
AUTH = {"Authorization": f"Bearer {TOKEN}"}
KEY = "0123456789abcdef0123456789abcdef"
DRAFT = "7f3c2a10-5b1e-4c9a-9d2e-1a2b3c4d5e6f"
SEARCH = "architecture/search"
OTHER_THREAD = "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d"


def stored_row(item_id: str, name: str, parent: str | None, parent_id: str | None = None, *,
               platform: str = "kubernetes", kind: str = "namespace") -> dict[str, Any]:
    """A row as a listing keeps it in the store: keys, NG's labels beside them and the path of the page."""
    row = {"ref": None, "item_id": item_id, "name": name, "class": "container", "platform": platform, "kind": kind,
           "parent": parent, "class_label": "Container", "platform_label": "Kubernetes", "kind_label": "Namespace",
           "ui_path": f"/container/{platform}/{kind}?item_id={item_id}"}
    if parent and parent_id:
        row["parent_cell"] = {"text": parent, "item_id": parent_id}
    return row


def ng_row(item_id: str, name: str, *, platform: str = "vmware", kind: str = "esxi", parent: str | None = "DC-1",
           parent_id: str | None = "dc-1") -> dict[str, Any]:
    """A row as NG's search answers it (fillParents and the display labels included)."""
    return {"item_id": item_id, "label": name, "hw_type": platform, "subsystem": kind, "class": "virtualization",
            **search_parents(parent, parent_id, kind="datacenter"),
            "hw_type_label": "VMware", "subsystem_label": {"esxi": "ESXi", "vm": "VM"}.get(kind),
            "class_label": "Server",
            "ui_path": f"/virtualization/{platform}/{kind}?item_id={item_id}"}


NAMESPACES = [stored_row("k8s-ns-app-prod-c1", "app-prod", "SIM - kubernetes", "k8s-cl-c1"),
              stored_row("k8s-ns-app-staging-c1", "app-staging", "SIM - kubernetes", "k8s-cl-c1"),
              stored_row("k8s-ns-db-main-c1", "db-main", "SIM - kubernetes", "k8s-cl-c1"),
              stored_row("k8s-ns-app-prod-c2", "app-prod", "SIM - kubernetes DR", "k8s-cl-c2")]


class _World:
    def __init__(self, clock, ng) -> None:
        self.clock = clock
        self.store = MemoryStore(clock=clock)
        self.ng = ng
        self.ctx = chat_context(now_ms=clock())
        runtime = Runtime(config=Config(service_token=TOKEN), clock=clock, store=self.store,
                          ng_factory=lambda ctx, creds: self.ng, catalog=StaticCatalog())
        self.client = TestClient(create_app(runtime=runtime, runner=placeholder_run_turn))

    # -- a conversation as turns leave it

    def answered_with(self, rows: list[dict[str, Any]], *, read_at: int | None = None) -> "_World":
        """One committed turn whose answer drew a table of `rows` (stored as result r_1)."""
        store, ctx = self.store, self.ctx
        store.open_thread(ctx)
        start = store.begin_turn(ctx, turn_token="t-1", request_sha256=request_digest("list namespaces", None))
        turn_ctx = ctx.with_turn(start.seq)
        ref = store.allocate_ref(ctx, "r")
        now = self.clock()
        result = Result(ref=ref, tool="list_objects", recipe=Recipe(tool="list_objects", args={}),
                        subject=Subject(), shape="rows", columns=[Column(key="name", label="Name", kind="text")],
                        row_count=len(rows), complete=True, freshness=Freshness(read_at=read_at or now),
                        data=pending_data(now), created_at=now)
        block = {"id": "b_1", "type": "table", "state": "ready", "title": "Namespaces",
                 "config": {"data_ref": {"ref": ref, "total": len(rows)}, "rows_inline": rows[:20]}}
        user = MessageRecord(message_id=new_uuid(), thread_id=ctx.thread_id, seq=start.seq, role="user",
                             text="list namespaces", created_at=now)
        assistant = MessageRecord(message_id=new_uuid(), thread_id=ctx.thread_id, seq=start.seq, role="assistant",
                                  message={"blocks": [block], "claims": [], "trace": []}, created_at=now)
        assert store.commit_turn(turn_ctx, TurnCommit(seq=start.seq, last_seq_at_start=start.last_seq_at_start,
                                                      user_message=user, assistant_message=assistant,
                                                      results=[StoredResult(result=result, data={"rows": rows})]))
        return self

    def holds(self, name: str, item_id: str, *, how: str = "page", parent: str | None = None) -> str:
        ref = self.store.allocate_ref(self.ctx, "o")
        self.store.put_object_ref(self.ctx, ObjectRef(
            ref=ref, item_id=item_id, class_="virtualization", platform="vmware", kind="vm", name=name,
            parent=Parent(item_id=f"p-{parent}", name=parent) if parent else None, verified_by="page",
            verified_at=1, status="determined", candidates_found=1, kind_label="VM",
            origin=Origin(turn_seq=1, how=how, phrase=name if how == "named" else None)))
        return ref

    def ng_finds(self, fragment: str, rows: list[dict[str, Any]], *, op: str = "prefix", echo: bool = True,
                 total: int | None = None, error: dict[str, Any] | None = None, **filters: str) -> "_World":
        params = {"search": fragment, "name_op": op, "limit": 20, **filters}
        if error is not None:
            self.ng.add("GET", SEARCH, params=params, error=error)
            return self
        metadata: dict[str, Any] = {"total": len(rows) if total is None else total}
        if echo:
            metadata["name_filter"] = {"version": 1, "op": op, "value": fragment}
        self.ng.add("GET", SEARCH, params=params, response={"items": rows, "metadata": metadata})
        return self

    # -- the request

    def suggest(self, fragment: str, *, op: str = "prefix", scope: str = "last_answer", mode: str = "auto",
                selected: dict[str, Any] | None = None, platform: str | None = None, kind: str | None = None,
                class_: str | None = None, ctx=None, headers: dict[str, str] | None = AUTH):
        body = {"schema_version": "agent.suggest/1", "context": (ctx or self.ctx).to_json(),
                "credentials": {"ng_api_key": KEY, "ng_base_url": None, "model": None},
                "suggest": {"draft_id": DRAFT, "request_id": 14, "fragment": fragment,
                            "range": {"start": 9, "end": 9 + len(fragment)}, "mode": mode, "name_op": op,
                            "filter": {"scope": scope, "platform": platform, "kind": kind, "class": class_},
                            "selected": selected}}
        return self.client.post("/v1/suggest", json=body, headers=headers or {})


@pytest.fixture
def world(clock, fake_ng):
    identity.use_metadata_cache(NgMetadataCache(clock=clock))
    yield _World(clock, fake_ng)
    identity.use_metadata_cache(None)


def ok(response) -> dict[str, Any]:
    assert response.status_code == 200, response.text
    answer = response.json()
    assert not schemas.errors(answer, "suggest#/$defs/SuggestResponse"), schemas.errors(answer,
                                                                                      "suggest#/$defs/SuggestResponse")
    assert KEY not in response.text
    return answer


def labels(answer: dict[str, Any]) -> list[tuple[str, str]]:
    return [(one["label"], one["target"]["item_id"]) for one in answer["suggestions"]]


def ng_searches(world: _World) -> list[dict[str, Any]]:
    return [payload for _method, path, payload in world.ng.requests if path == SEARCH]


def test_the_rows_the_last_answer_showed_are_offered_first_and_ng_is_not_asked(world):
    world.answered_with(NAMESPACES)
    started = time.monotonic()
    answer = ok(world.suggest("ap"))
    took = time.monotonic() - started
    assert answer["schema_version"] == "agent.suggest/1" and answer["draft_id"] == DRAFT
    assert answer["request_id"] == 14 and answer["range"] == {"start": 9, "end": 11}
    assert labels(answer) == [("app-prod", "k8s-ns-app-prod-c1"), ("app-prod", "k8s-ns-app-prod-c2"),
                              ("app-staging", "k8s-ns-app-staging-c1")]
    first = answer["suggestions"][0]
    assert first == {
        "type": "object", "label": "app-prod", "insert_text": "app-prod",
        "target": {"item_id": "k8s-ns-app-prod-c1", "platform": "kubernetes", "kind": "namespace",
                   "class": "container"},
        "labels": {"platform_label": "Kubernetes", "kind_label": "Namespace", "class_label": "Container"},
        "parent": {"item_id": "k8s-cl-c1", "name": "SIM - kubernetes", "kind": None},
        "distinguish": ["Namespace", "Kubernetes", "SIM - kubernetes"],
        "ui_path": "/container/kubernetes/namespace?item_id=k8s-ns-app-prod-c1",
        "source": "last_answer", "match": {"field": "name", "op": "prefix", "text": "ap"}, "ref": None}
    assert answer["suggestions"][1]["distinguish"] == ["Namespace", "Kubernetes", "SIM - kubernetes DR"]
    sources = answer["sources"]
    assert sources["last_answer"]["state"] == "ok" and sources["last_answer"]["searched"] == 4
    assert sources["last_answer"]["turn_seq"] == 1
    assert sources["ng"]["state"] == "skipped" and sources["ng"]["reason"] == "scope"
    assert answer["partial"] is False and ng_searches(world) == []
    assert took < 1.5


def test_search_all_of_ng_with_nothing_found_says_empty_with_a_count_of_zero(world):
    world.answered_with(NAMESPACES).ng_finds("zz", [], op="prefix")
    answer = ok(world.suggest("zz", scope="all"))
    assert answer["suggestions"] == []
    ng = answer["sources"]["ng"]
    assert (ng["state"], ng["total"], ng["read"]) == ("empty", 0, 0)
    assert answer["sources"]["last_answer"]["state"] == "empty"


def test_ng_is_asked_when_the_conversation_holds_nothing_of_the_name(world):
    world.answered_with(NAMESPACES).ng_finds("esxi-0", [ng_row("esx-1", "esxi-01"), ng_row("esx-2", "esxi-02")])
    answer = ok(world.suggest("esxi-0"))
    assert [one["source"] for one in answer["suggestions"]] == ["ng", "ng"]
    assert answer["sources"]["last_answer"]["state"] == "empty" and answer["sources"]["ng"]["state"] == "ok"


def test_a_last_answer_read_long_ago_is_stale_and_not_offered(world, clock):
    world.answered_with(NAMESPACES, read_at=clock() - 16 * 60_000).ng_finds("ap", [])
    answer = ok(world.suggest("ap"))
    assert answer["sources"]["last_answer"]["state"] == "stale"
    assert [one["source"] for one in answer["suggestions"]] == []


def test_the_objects_the_conversation_holds_are_offered_with_their_refs(world):
    world.answered_with(NAMESPACES)
    ref = world.holds("app-web", "vm-app-web", how="page", parent="cluster-a")
    world.holds("app-hidden", "vm-app-hidden", how="listed")  # found along the way: never in front of the person
    answer = ok(world.suggest("app-"))
    by_item = {one["target"]["item_id"]: one for one in answer["suggestions"]}
    assert by_item["vm-app-web"]["source"] == "thread" and by_item["vm-app-web"]["ref"] == ref
    assert by_item["vm-app-web"]["distinguish"] == ["VM", "vmware", "cluster-a"]
    assert "vm-app-hidden" not in by_item
    assert [one["source"] for one in answer["suggestions"]] == ["last_answer"] * 3 + ["thread"]


def test_an_object_the_thread_holds_is_offered_once_with_its_ref(world):
    world.answered_with(NAMESPACES)
    ref = world.store.allocate_ref(world.ctx, "o")
    world.store.put_object_ref(world.ctx, ObjectRef(
        ref=ref, item_id="k8s-ns-app-prod-c1", class_="container", platform="kubernetes", kind="namespace",
        name="app-prod", verified_by="listing", verified_at=1, status="determined", candidates_found=1,
        origin=Origin(turn_seq=1, how="named", phrase="app-prod")))
    answer = ok(world.suggest("app-prod"))
    held = [one for one in answer["suggestions"] if one["target"]["item_id"] == "k8s-ns-app-prod-c1"]
    assert len(held) == 1 and held[0]["source"] == "last_answer" and held[0]["ref"] == ref


def test_objects_of_one_name_under_one_parent_are_told_apart_by_the_end_of_their_ids(world):
    twins = [stored_row("k8s-ns-app-prod-4a004000", "app-prod", "SIM - kubernetes", "k8s-cl-c1"),
             stored_row("k8s-ns-app-prod-4b115111", "app-prod", "SIM - kubernetes", "k8s-cl-c1"),
             stored_row("k8s-ns-app-prodx-9", "app-prodx", "SIM - kubernetes", "k8s-cl-c1")]
    world.answered_with(twins)
    answer = ok(world.suggest("app-prod"))
    shown = {one["target"]["item_id"]: one["distinguish"] for one in answer["suggestions"]}
    assert shown["k8s-ns-app-prod-4a004000"] == ["Namespace", "Kubernetes", "SIM - kubernetes", "4a004000"]
    assert shown["k8s-ns-app-prod-4b115111"] == ["Namespace", "Kubernetes", "SIM - kubernetes", "4b115111"]
    assert shown["k8s-ns-app-prodx-9"] == ["Namespace", "Kubernetes", "SIM - kubernetes"]


def test_an_equal_name_from_ng_comes_before_a_weaker_match_of_the_last_answer(world):
    world.answered_with([stored_row("k8s-ns-web-app-1", "web-app-1", "SIM - kubernetes", "k8s-cl-c1"),
                         stored_row("k8s-ns-web-app", "web-app", "SIM - kubernetes", "k8s-cl-c1")])
    world.ng_finds("app", [ng_row("vm-app", "app", kind="vm")], op="contains")
    answer = ok(world.suggest("app", op="contains", scope="all"))
    assert labels(answer) == [("app", "vm-app"), ("web-app", "k8s-ns-web-app"), ("web-app-1", "k8s-ns-web-app-1")]
    assert [one["match"]["op"] for one in answer["suggestions"]] == ["eq", "suffix", "contains"]


def test_siblings_of_the_selected_object_come_first_within_a_source(world):
    world.ng_finds("app", [ng_row("vm-app-a", "app-a", kind="vm"), ng_row("esx-app-b", "app-b", kind="esxi")])
    selected = {"item_id": "esx-9", "platform": "vmware", "kind": "esxi"}
    answer = ok(world.suggest("app", scope="all", selected=selected))
    assert [one["label"] for one in answer["suggestions"]] == ["app-b", "app-a"]
    answer = ok(world.suggest("app", scope="all"))
    assert [one["label"] for one in answer["suggestions"]] == ["app-a", "app-b"]


def test_at_most_eight_are_offered_and_the_answer_says_it_is_partial(world):
    rows = [stored_row(f"k8s-ns-app-{n}", f"app-{n}", "SIM - kubernetes", "k8s-cl-c1") for n in range(10)]
    world.answered_with(rows)
    answer = ok(world.suggest("app"))
    assert len(answer["suggestions"]) == 8 and answer["partial"] is True


def test_an_ng_that_does_not_echo_the_operation_matched_contains_and_says_so(world):
    world.ng_finds("esxi-0", [ng_row("esx-9", "lab-esxi-01"), ng_row("esx-1", "esxi-01")], echo=False)
    answer = ok(world.suggest("esxi-0", scope="all"))
    assert answer["sources"]["ng"]["name_filter"] == {"asked": "prefix", "applied": "contains", "confirmed": False}
    assert [(one["label"], one["match"]["op"]) for one in answer["suggestions"]] == [("esxi-01", "prefix"),
                                                                                    ("lab-esxi-01", "contains")]


def test_counterexample_an_ng_that_echoes_the_operation_is_taken_at_its_word(world):
    world.ng_finds("esxi-0", [ng_row("esx-1", "esxi-01")])
    answer = ok(world.suggest("esxi-0", scope="all"))
    assert answer["sources"]["ng"]["name_filter"] == {"asked": "prefix", "applied": "prefix", "confirmed": True}
    first = answer["suggestions"][0]
    assert first["labels"] == {"platform_label": "VMware", "kind_label": "ESXi", "class_label": "Server"}
    assert first["parent"] == {"item_id": "dc-1", "name": "DC-1", "kind": "datacenter"}
    assert first["ui_path"] == "/virtualization/vmware/esxi?item_id=esx-1" and first["ref"] is None


def test_a_row_whose_name_does_not_hold_the_fragment_is_not_offered(world):
    world.ng_finds("a_b", [ng_row("vm-1", "axb", kind="vm"), ng_row("vm-2", "a_b-1", kind="vm")], echo=False,
                   op="contains")
    answer = ok(world.suggest("a_b", op="contains", scope="all"))
    assert labels(answer) == [("a_b-1", "vm-2")]


def test_after_kubernetes_a_vmware_name_is_found_in_ng_with_no_hidden_filter(world):
    world.answered_with(NAMESPACES).ng_finds("esxi-0", [ng_row("esx-1", "esxi-01")])
    answer = ok(world.suggest("esxi-0", scope="all"))
    assert answer["sources"]["last_answer"]["state"] == "empty"
    assert labels(answer) == [("esxi-01", "esx-1")]
    assert ng_searches(world) == [{"search": "esxi-0", "name_op": "prefix", "limit": 20}]


def test_the_persons_filter_goes_to_ng_and_holds_for_every_source(world):
    world.answered_with(NAMESPACES).ng_finds("app", [ng_row("vm-app", "app-x", kind="vm")], hw_type="vmware")
    answer = ok(world.suggest("app", scope="all", platform="vmware"))
    assert labels(answer) == [("app-x", "vm-app")]
    assert ng_searches(world) == [{"search": "app", "name_op": "prefix", "limit": 20, "hw_type": "vmware"}]


def test_ng_counting_more_than_it_answered_makes_the_list_partial(world):
    world.ng_finds("esxi", [ng_row("esx-1", "esxi-01")], total=40)
    answer = ok(world.suggest("esxi", scope="all"))
    assert (answer["sources"]["ng"]["total"], answer["sources"]["ng"]["read"]) == (40, 1)
    assert answer["partial"] is True


def labelled_row(item_id: str, name: str, platform: str, kind: str, class_: str) -> dict[str, Any]:
    return {"item_id": item_id, "label": name, "hw_type": platform, "subsystem": kind, "class": class_,
            "class_label": class_.title(), "hw_type_label": platform.title(), "subsystem_label": kind.title(),
            "ui_path": f"/{class_}/{platform}/{kind}?item_id={item_id}"}


def test_ngs_own_bookkeeping_rows_are_never_offered_from_any_source(world):
    phantom = labelled_row("tsdb-hw-synology", "Synology", "timescaledb", "hw_type", "database")
    real = labelled_row("syn-1", "Synology", "synology", "device", "storage")
    ng_db = labelled_row("selfmonitdb", "Synology tsdb", "timescaledb", "db", "database")
    stored = stored_row("tsdb-sub-synology", "Synology volumes", None, platform="timescaledb", kind="subsystem")
    world.answered_with([stored]).ng_finds("Syn", [phantom, real, ng_db])
    answer = ok(world.suggest("Syn"))
    assert labels(answer) == [("Synology", "syn-1"), ("Synology tsdb", "selfmonitdb")]
    assert answer["sources"]["last_answer"]["state"] == "empty"
    ng = answer["sources"]["ng"]
    assert (ng["read"], ng["total"], answer["partial"]) == (2, 2, False)


@pytest.mark.parametrize("error, state", [({"status": 500, "kind": "status", "body": "boom"}, "error"),
                                          ({"status": None, "kind": "timeout"}, "timeout")])
def test_an_ng_that_fails_still_answers_what_the_rest_gave_as_partial(world, error, state):
    world.answered_with(NAMESPACES).ng_finds("app", [], error=error)
    answer = ok(world.suggest("app", scope="all"))
    assert answer["sources"]["ng"]["state"] == state and answer["partial"] is True
    assert [one["source"] for one in answer["suggestions"]] == ["last_answer"] * 3
    assert "boom" not in str(answer)


def test_a_fragment_of_one_character_is_not_searched(world):
    world.answered_with(NAMESPACES)
    answer = ok(world.suggest("e"))
    assert answer["suggestions"] == [] and answer["partial"] is False
    assert {name: (one["state"], one["reason"]) for name, one in answer["sources"].items()} == {
        "last_answer": ("skipped", "too_short"), "thread": ("skipped", "too_short"), "ng": ("skipped", "too_short")}
    assert world.ng.requests == []


def test_counterexample_one_character_is_enough_for_an_equal_name(world):
    world.ng_finds("e", [ng_row("vm-e", "e", kind="vm")], op="eq")
    answer = ok(world.suggest("e", op="eq", scope="all"))
    assert labels(answer) == [("e", "vm-e")] and answer["suggestions"][0]["match"]["op"] == "eq"


def test_measures_are_not_offered_yet(world):
    response = world.suggest("cpu", mode="measures")
    assert response.status_code == 400
    assert response.json() == {"schema_version": "agent.suggest/1",
                               "error": {"code": "unsupported",
                                         "message": "Suggestions of measures are not offered yet; objects only."}}


def test_without_a_thread_ng_is_searched_and_nothing_is_made(world):
    world.ng_finds("esxi-0", [ng_row("esx-1", "esxi-01")])
    answer = ok(world.suggest("esxi-0"))
    assert answer["sources"]["last_answer"]["state"] == "no_thread"
    assert answer["sources"]["thread"]["state"] == "no_thread"
    assert answer["sources"]["ng"]["state"] == "ok" and labels(answer) == [("esxi-01", "esx-1")]
    assert world.store.get_thread(world.ctx) is None


def test_a_suggestion_writes_nothing_to_the_conversation(world):
    world.answered_with(NAMESPACES).ng_finds("app", [ng_row("vm-app", "app-x", kind="vm")])
    thread = world.store.get_thread(world.ctx)
    before = (world.store.list_object_refs(world.ctx), world.store.list_messages(world.ctx),
              world.store.list_results(world.ctx), world.store.list_model_calls(world.ctx))
    ok(world.suggest("app", scope="all"))
    after = (world.store.list_object_refs(world.ctx), world.store.list_messages(world.ctx),
             world.store.list_results(world.ctx), world.store.list_model_calls(world.ctx))
    assert [len(one) for one in after] == [len(one) for one in before] and after[3] == []
    now = world.store.get_thread(world.ctx)
    assert (now.last_seq, now.next_seq, now.running_seq) == (thread.last_seq, thread.next_seq, thread.running_seq)


def test_another_persons_thread_is_refused(world):
    other = chat_context(now_ms=world.clock(), user_id=8)
    world.store.open_thread(other)
    response = world.suggest("app")
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "ref_not_in_context"
    schemas.validate(response.json(), "suggest#/$defs/SuggestError")


def test_a_request_without_the_service_token_or_outside_its_shape_is_refused(world):
    assert world.suggest("app", headers={"Authorization": "Bearer wrong"}).status_code == 401
    response = world.client.post("/v1/suggest", json={"schema_version": "agent.suggest/1"}, headers=AUTH)
    assert response.status_code == 400 and response.json()["error"]["code"] == "malformed_request"
    assert KEY not in response.text


def test_a_context_that_names_no_thread_is_refused(world):
    mcp = chat_context(now_ms=world.clock(), thread_id=None, mcp_context_id="tc_" + "0" * 32, channel="mcp")
    response = world.suggest("app", ctx=mcp)
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "context_invalid"


class _Clock:
    def __init__(self) -> None:
        self.now = 100.0

    def __call__(self) -> float:
        return self.now


class _Recorder:
    def __init__(self) -> None:
        self.limits: list[float | None] = []

    def get(self, path, params=None, *, timeout_s=None):
        self.limits.append(timeout_s)
        return {"items": [], "metadata": {"total": 0}}

    def take_calls(self):
        return []


def test_ng_gets_what_is_left_of_one_second_and_nothing_once_it_is_spent():
    from pyxbotagent.core.deadline import NgCallNotSent
    from pyxbotagent.tools.suggest import NG_BUDGET_S, _Budget

    clock, inner = _Clock(), _Recorder()
    ng = _Budget(inner, clock() + NG_BUDGET_S, clock)
    ng.get(SEARCH, {"search": "app"})
    clock.now += 0.4
    ng.get(SEARCH, {"search": "app"}, timeout_s=40.0)
    assert inner.limits == [pytest.approx(1.0), pytest.approx(0.6)]
    clock.now += 0.6
    with pytest.raises(NgCallNotSent) as late:
        ng.get(SEARCH, {"search": "app"})
    assert late.value.kind == "timeout" and len(inner.limits) == 2
