"""Two people's conversations in one service: what one types never takes away a page NG gave in the other's."""

from __future__ import annotations

from typing import Any

from starlette.testclient import TestClient

from pyxbotagent.compose import links
from pyxbotagent.core.config import Config
from pyxbotagent.core.context import request_digest
from pyxbotagent.core.ids import new_uuid
from pyxbotagent.core.refs import Column, Freshness, Recipe, Result, Subject, pending_data
from pyxbotagent.core.runtime import Runtime
from pyxbotagent.core.threads import MessageRecord, StoredResult, TurnCommit
from pyxbotagent.service import create_app, placeholder_run_turn
from pyxbotagent.testing import MemoryStore, StaticCatalog, chat_context, tool_ctx
from pyxbotagent.tools import identity  # noqa: F401 - registers the tools
from pyxbotagent.tools.identity import display_fields
from pyxbotagent.tools.registry import REGISTRY

TOKEN = "service-token-for-suggest"
KEY = "0123456789abcdef0123456789abcdef"
ANNA = {"user_id": 7, "thread_id": "5f0c2a4e-8d7b-4c1e-9a3f-2b6d8e1f0a7c"}
BORIS = {"user_id": 8, "thread_id": "9a1d3b5f-7c2e-4f6a-8b0d-1e3c5a7b9d2f"}
#: Anna's objects: namespaces NG lists in her conversation with their pages.
NAMESPACES = {"k8s-ns-app-prod-c1": "app-prod", "k8s-ns-app-staging-c1": "app-staging"}
#: Boris's objects: VMs NG lists in his conversation with their pages.
VMS = {"vm-3101": "web-01", "vm-3102": "web-02"}
GRAIN = {**{item_id: ("container", "kubernetes", "namespace") for item_id in NAMESPACES},
         **{item_id: ("virtualization", "vmware", "vm") for item_id in VMS}}
LABELS = {"container": ("Container", "Kubernetes", "Namespace"), "virtualization": ("Server", "VMware", "VM")}
PAGES = {item_id: f"/{class_}/{platform}/{kind}?item_id={item_id}"
         for item_id, (class_, platform, kind) in GRAIN.items()}
NAMES = {**NAMESPACES, **VMS}


def _stored(item_ids: list[str], *, with_pages: bool) -> list[dict[str, Any]]:
    """Rows as a table keeps them in the store, with the link each was shown with."""
    return [{"ref": None, "item_id": item_id, "name": NAMES[item_id], "class": GRAIN[item_id][0],
             "platform": GRAIN[item_id][1], "kind": GRAIN[item_id][2],
             **dict(zip(("class_label", "platform_label", "kind_label"), LABELS[GRAIN[item_id][0]])),
             "ui_path": PAGES[item_id] if with_pages else None} for item_id in item_ids]


def _answered(store: MemoryStore, clock, who: dict[str, Any], rows: list[dict[str, Any]]):
    """This person's own thread, whose last answer drew a table of `rows`."""
    ctx = chat_context(now_ms=clock(), **who)
    store.open_thread(ctx)
    start = store.begin_turn(ctx, turn_token=f"t-{who['user_id']}", request_sha256=request_digest("by cpu", None))
    ref, now = store.allocate_ref(ctx, "r"), clock()
    result = Result(ref=ref, tool="read_metrics", recipe=Recipe(tool="read_metrics", args={}), subject=Subject(),
                    shape="rows", columns=[Column(key="name", label="Name", kind="text")], row_count=len(rows),
                    complete=True, freshness=Freshness(read_at=now), data=pending_data(now), created_at=now)
    block = {"id": "b_1", "type": "table", "state": "ready", "title": "By CPU",
             "config": {"data_ref": {"ref": ref, "total": len(rows)}, "rows_inline": rows}}
    user = MessageRecord(message_id=new_uuid(), thread_id=ctx.thread_id, seq=start.seq, role="user", text="by cpu",
                         created_at=now)
    assistant = MessageRecord(message_id=new_uuid(), thread_id=ctx.thread_id, seq=start.seq, role="assistant",
                              message={"blocks": [block], "claims": [], "trace": []}, created_at=now)
    assert store.commit_turn(ctx.with_turn(start.seq), TurnCommit(
        seq=start.seq, last_seq_at_start=start.last_seq_at_start, user_message=user, assistant_message=assistant,
        results=[StoredResult(result=result, data={"rows": rows})]))
    return ctx


def _service(store: MemoryStore, clock) -> TestClient:
    runtime = Runtime(config=Config(service_token=TOKEN), clock=clock, store=store,
                      ng_factory=lambda _ctx, _creds: None, catalog=StaticCatalog())
    return TestClient(create_app(runtime=runtime, runner=placeholder_run_turn))


def _typed(client: TestClient, ctx, fragment: str) -> dict[str, str | None]:
    body = {"schema_version": "agent.suggest/1", "context": ctx.to_json(),
            "credentials": {"ng_api_key": KEY, "ng_base_url": None, "model": None},
            "suggest": {"draft_id": "7f3c2a10-5b1e-4c9a-9d2e-1a2b3c4d5e6f", "request_id": 1, "fragment": fragment,
                        "range": {"start": 0, "end": len(fragment)}, "mode": "auto", "name_op": "prefix",
                        "filter": {"scope": "last_answer", "platform": None, "kind": None, "class": None},
                        "selected": None}}
    response = client.post("/v1/suggest", json=body, headers={"Authorization": f"Bearer {TOKEN}"})
    assert response.status_code == 200, response.text
    return {one["target"]["item_id"]: one["ui_path"] for one in response.json()["suggestions"]}


def _names_known(fake_ng) -> None:
    fake_ng.add("GET", "architecture/classes", response=[
        {"class": "container", "label": "Container", "active": True},
        {"class": "virtualization", "label": "Server", "active": True}])
    fake_ng.add("GET", "architecture/class/container/hw_types", response=[{"hw_type": "kubernetes",
                                                                           "label": "Kubernetes"}])
    fake_ng.add("GET", "architecture/class/virtualization/hw_types", response=[{"hw_type": "vmware",
                                                                                "label": "VMware"}])
    fake_ng.add("GET", "architecture/class/container/hw_type/kubernetes/subsystems",
                response=[{"subsystem": "namespace", "label": "Namespace"}])
    fake_ng.add("GET", "architecture/class/virtualization/hw_type/vmware/subsystems",
                response=[{"subsystem": "vm", "label": "VM"}])


def _listed_by_ng(store: MemoryStore, fake_ng, clock, ctx, item_ids: dict[str, str]) -> None:
    """NG lists these objects in this person's conversation and gives each its page."""
    class_, platform, kind = GRAIN[next(iter(item_ids))]
    rows = [{"item_id": item_id, "label": name, "hw_type": platform, "subsystem": kind, "class": class_,
             "ui_path": PAGES[item_id]} for item_id, name in item_ids.items()]
    fake_ng.add("POST", "architecture/items",
                body={"subject": {"subsystem": kind, "hw_type": platform}, "page": 1, "limit": 1000},
                response={"count": len(rows), "page": 1, "limit": 1000, "items": rows})
    listing = REGISTRY.call("list_objects", tool_ctx(call=ctx, catalog=StaticCatalog(), clock=clock), store, fake_ng,
                            {"scope": {"platform": platform, "kind": kind}})
    assert listing.ok, listing.refusal


def _later_row_links() -> dict[str, str | None]:
    """The link each object gets on a later row NG sends without a page, as a metric row is written."""
    return {item_id: display_fields(None, class_=class_, platform=platform, kind=kind, item_id=item_id)["ui_path"]
            for item_id, (class_, platform, kind) in GRAIN.items()}


def test_each_person_typing_over_the_others_objects_stored_without_links_leaves_both_peoples_pages(clock, fake_ng):
    store = MemoryStore(clock=clock)
    anna = _answered(store, clock, ANNA, _stored(list(VMS), with_pages=False))
    boris = _answered(store, clock, BORIS, _stored(list(NAMESPACES), with_pages=False))
    _names_known(fake_ng)
    _listed_by_ng(store, fake_ng, clock, anna, NAMESPACES)
    _listed_by_ng(store, fake_ng, clock, boris, VMS)
    client = _service(store, clock)
    assert _typed(client, anna, "we") == dict.fromkeys(VMS)
    assert _typed(client, boris, "ap") == dict.fromkeys(NAMESPACES)
    assert {item_id: links.path_given(item_id) for item_id in PAGES} == PAGES
    assert _later_row_links() == PAGES


def test_counterexample_typing_never_makes_a_page_ng_did_not_give(clock, fake_ng):
    store = MemoryStore(clock=clock)
    anna = _answered(store, clock, ANNA, _stored(list(VMS), with_pages=False))
    boris = _answered(store, clock, BORIS, _stored(list(NAMESPACES), with_pages=True))
    client = _service(store, clock)
    assert _typed(client, anna, "we") == dict.fromkeys(VMS)
    assert _typed(client, boris, "ap") == {item_id: PAGES[item_id] for item_id in NAMESPACES}
    assert {item_id: links.path_given(item_id) for item_id in VMS} == dict.fromkeys(VMS)
