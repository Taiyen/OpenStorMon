"""Typing a name over an answer stored without links leaves every page NG gave for those objects as NG gave it."""

from __future__ import annotations

from typing import Any

import pytest
from starlette.testclient import TestClient

from pyxbotagent.compose import links
from pyxbotagent.core.config import Config
from pyxbotagent.core.context import request_digest
from pyxbotagent.core.ids import new_uuid
from pyxbotagent.core.refs import Column, Freshness, Recipe, Result, Subject, pending_data
from pyxbotagent.core.runtime import Runtime
from pyxbotagent.core.threads import MessageRecord, StoredResult, TurnCommit
from pyxbotagent.service import create_app, placeholder_run_turn
from pyxbotagent.testing import MemoryStore, StaticCatalog, chat_context
from pyxbotagent.tools import identity  # noqa: F401 - registers the tools
from pyxbotagent.tools.identity import display_fields
from pyxbotagent.tools.registry import REGISTRY

TOKEN = "service-token-for-suggest"
KEY = "0123456789abcdef0123456789abcdef"
NAMESPACES = [("k8s-ns-app-prod-c1", "app-prod", "SIM - kubernetes"),
              ("k8s-ns-app-staging-c1", "app-staging", "SIM - kubernetes"),
              ("k8s-ns-db-main-c1", "db-main", "SIM - kubernetes"),
              ("k8s-ns-app-prod-c2", "app-prod", "SIM - kubernetes DR")]
PAGES = {item_id: f"/container/kubernetes/namespace?item_id={item_id}" for item_id, _, _ in NAMESPACES}
#: The namespaces the fragment "ap" matches; db-main is not among them.
TYPED_OVER = ["k8s-ns-app-prod-c1", "k8s-ns-app-prod-c2", "k8s-ns-app-staging-c1"]


def _stored(item_id: str, name: str, parent: str, page: str | None) -> dict[str, Any]:
    """A row as a table keeps it in the store, with the link it was shown with."""
    return {"ref": None, "item_id": item_id, "name": name, "class": "container", "platform": "kubernetes",
            "kind": "namespace", "parent": parent, "class_label": "Container", "platform_label": "Kubernetes",
            "kind_label": "Namespace", "ui_path": page}


def _answered_with(clock, rows: list[dict[str, Any]]) -> tuple[TestClient, Any]:
    """A thread whose last answer drew a table of `rows`, and the service the person's typing reaches."""
    store, ctx = MemoryStore(clock=clock), chat_context(now_ms=clock())
    store.open_thread(ctx)
    start = store.begin_turn(ctx, turn_token="t-1", request_sha256=request_digest("namespaces by cpu", None))
    ref, now = store.allocate_ref(ctx, "r"), clock()
    result = Result(ref=ref, tool="read_metrics", recipe=Recipe(tool="read_metrics", args={}), subject=Subject(),
                    shape="rows", columns=[Column(key="name", label="Name", kind="text")], row_count=len(rows),
                    complete=True, freshness=Freshness(read_at=now), data=pending_data(now), created_at=now)
    block = {"id": "b_1", "type": "table", "state": "ready", "title": "Namespaces",
             "config": {"data_ref": {"ref": ref, "total": len(rows)}, "rows_inline": rows}}
    user = MessageRecord(message_id=new_uuid(), thread_id=ctx.thread_id, seq=start.seq, role="user",
                         text="namespaces by cpu", created_at=now)
    assistant = MessageRecord(message_id=new_uuid(), thread_id=ctx.thread_id, seq=start.seq, role="assistant",
                              message={"blocks": [block], "claims": [], "trace": []}, created_at=now)
    assert store.commit_turn(ctx.with_turn(start.seq), TurnCommit(
        seq=start.seq, last_seq_at_start=start.last_seq_at_start, user_message=user, assistant_message=assistant,
        results=[StoredResult(result=result, data={"rows": rows})]))
    runtime = Runtime(config=Config(service_token=TOKEN), clock=clock, store=store,
                      ng_factory=lambda _ctx, _creds: None, catalog=StaticCatalog())
    return TestClient(create_app(runtime=runtime, runner=placeholder_run_turn)), ctx


def _typed(thread: tuple[TestClient, Any], fragment: str) -> dict[str, Any]:
    client, ctx = thread
    body = {"schema_version": "agent.suggest/1", "context": ctx.to_json(),
            "credentials": {"ng_api_key": KEY, "ng_base_url": None, "model": None},
            "suggest": {"draft_id": "7f3c2a10-5b1e-4c9a-9d2e-1a2b3c4d5e6f", "request_id": 1, "fragment": fragment,
                        "range": {"start": 0, "end": len(fragment)}, "mode": "auto", "name_op": "prefix",
                        "filter": {"scope": "last_answer", "platform": None, "kind": None, "class": None},
                        "selected": None}}
    response = client.post("/v1/suggest", json=body, headers={"Authorization": f"Bearer {TOKEN}"})
    assert response.status_code == 200, response.text
    return response.json()


def _listed_by_ng(store, fake_ng, tctx) -> None:
    """Another conversation lists the namespaces; NG gives each its page."""
    fake_ng.add("GET", "architecture/classes", response=[{"class": "container", "label": "Container",
                                                          "active": True}])
    fake_ng.add("GET", "architecture/class/container/hw_types", response=[{"hw_type": "kubernetes",
                                                                           "label": "Kubernetes"}])
    fake_ng.add("GET", "architecture/class/container/hw_type/kubernetes/subsystems",
                response=[{"subsystem": "namespace", "label": "Namespace"}])
    rows = [{"item_id": item_id, "label": name, "hw_type": "kubernetes", "subsystem": "namespace",
             "class": "container", "parent": parent, "ui_path": PAGES[item_id]} for item_id, name, parent in NAMESPACES]
    fake_ng.add("POST", "architecture/items",
                body={"subject": {"subsystem": "namespace", "hw_type": "kubernetes"}, "page": 1, "limit": 1000},
                response={"count": len(rows), "page": 1, "limit": 1000, "items": rows})
    listing = REGISTRY.call("list_objects", tctx, store, fake_ng,
                            {"scope": {"platform": "kubernetes", "kind": "namespace"}})
    assert listing.ok, listing.refusal


def _later_row_links() -> dict[str, str | None]:
    """The link each namespace gets on a later row NG sends without a page, as a metric row is written."""
    return {item_id: display_fields(None, class_="container", platform="kubernetes", kind="namespace",
                                    item_id=item_id)["ui_path"] for item_id, _, _ in NAMESPACES}


def test_typing_over_an_answer_stored_without_links_leaves_the_pages_ng_gave(clock, store, fake_ng, tctx):
    thread = _answered_with(clock, [_stored(item_id, name, parent, None) for item_id, name, parent in NAMESPACES])
    _listed_by_ng(store, fake_ng, tctx)
    answer = _typed(thread, "ap")
    assert sorted(one["target"]["item_id"] for one in answer["suggestions"]) == TYPED_OVER
    assert {item_id: links.path_given(item_id) for item_id in PAGES} == PAGES
    assert _later_row_links() == PAGES


def test_counterexample_an_offered_row_keeps_the_link_its_table_showed(clock, store, fake_ng, tctx):
    # the suggestion shows what the stored row showed; NG's page is not put on a row stored without one
    thread = _answered_with(clock, [_stored(item_id, name, parent, None) for item_id, name, parent in NAMESPACES])
    _listed_by_ng(store, fake_ng, tctx)
    answer = _typed(thread, "ap")
    assert [one["ui_path"] for one in answer["suggestions"]] == [None] * len(TYPED_OVER)


@pytest.mark.parametrize("listed_first", [True, False])
def test_counterexample_an_answer_stored_with_ngs_pages_offers_them_and_later_rows_keep_them(
        clock, store, fake_ng, tctx, listed_first):
    thread = _answered_with(clock, [_stored(item_id, name, parent, PAGES[item_id])
                                    for item_id, name, parent in NAMESPACES])
    if listed_first:
        _listed_by_ng(store, fake_ng, tctx)
    answer = _typed(thread, "ap")
    assert [one["ui_path"] for one in answer["suggestions"]] == [PAGES[item_id] for item_id in TYPED_OVER]
    if not listed_first:
        _listed_by_ng(store, fake_ng, tctx)
    assert _later_row_links() == PAGES
