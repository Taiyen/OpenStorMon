from __future__ import annotations

from typing import Any

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.core.refs import Column, Freshness, ObjectRef, Origin, Recipe, Result, Subject, pending_data
from pyxbotagent.testing import StaticCatalog

OBJECT_PAGE = {"whose": "object", "label": "Topology of SIM - vmware",
               "link": "/virtualization/vmware/vcenter-topology?item_id=vc-1"}
PLATFORM_PAGE = {"whose": "platform", "label": "Topology of vmware", "link": "/virtualization/vmware/topology"}


def _object(store, ctx, clock, name: str, item_id: str, kind: str) -> ObjectRef:
    obj = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=item_id, class_="virtualization", platform="vmware",
                    kind=kind, name=name, verified_by="search", verified_at=clock(), status="determined",
                    candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase=name))
    store.put_object_ref(ctx, obj)
    return obj


def _map(store, ctx, clock, obj: ObjectRef, pages: list[dict[str, str]]) -> Result:
    ref = store.allocate_ref(ctx, "r")
    now = clock()
    rows = [{"chain": 1, "level_1": {"text": obj.name, "item_id": obj.item_id}, "level_2": {"text": "DR"}}]
    return store.put_result(ctx, Result(
        ref=ref, tool="topology", recipe=Recipe(tool="topology", args={"type": "vmware-vm-topology"}),
        subject=Subject(object_refs=[obj.ref]), shape="relations",
        columns=[Column(key="level_1", label="vCenter", kind="text"), Column(key="level_2", label="Datacenter",
                                                                              kind="text")],
        row_count=1, summary={"type": "vmware-vm-topology", "label": "VM - Storage", "chains": 1, "count": 1,
                              "pages": pages},
        complete=True, freshness=Freshness(read_at=now), data=pending_data(now), created_at=now), rows)


def _types(store, ctx, clock, pages: list[dict[str, str]]) -> Result:
    ref = store.allocate_ref(ctx, "r")
    now = clock()
    return store.put_result(ctx, Result(
        ref=ref, tool="list_topology_types",
        recipe=Recipe(tool="list_topology_types", args={"class": "virtualization"}),
        subject=Subject(scope={"class": "virtualization", "platform": "vmware"}), shape="rows",
        columns=[Column(key="type", label="Type", kind="id"), Column(key="label", label="Label", kind="text")],
        row_count=1, summary={"class": "virtualization", "platform": "vmware", "count": 1, "pages": pages},
        complete=True, freshness=Freshness(read_at=now), data=pending_data(now), created_at=now),
        [{"type": "vmware-vm-topology", "label": "VM - Storage"}])


def _compose(store, ctx, clock, fake_ng, fresh: set[str], *drafts: dict[str, Any]) -> dict[str, Any]:
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results=set(fresh))
    message = build_message(compose_answer(list(drafts), env), thread_id=ctx.thread_id, turn_seq=1,
                            created_at=clock(), trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message"), schemas.errors(message, "message")
    return message


def _page(ref: str) -> dict[str, Any]:
    return {"kind": "existence", "result_refs": [ref], "entity_kind": "page"}


def test_a_map_of_one_object_shows_the_page_ng_draws_it_on_after_the_map(store, ctx, clock, fake_ng):
    vcenter = _object(store, ctx, clock, "SIM - vmware", "vc-1", "vcenter")
    result = _map(store, ctx, clock, vcenter, [OBJECT_PAGE, PLATFORM_PAGE])
    message = _compose(store, ctx, clock, fake_ng, {result.ref}, {"kind": "count", "result_refs": [result.ref]})
    table, card = message["blocks"]
    assert table["type"] == "table" and card["type"] == "value"
    assert card["config"]["subject"]["label"] == "Topology of SIM - vmware"
    assert card["config"]["subject"]["link"] == OBJECT_PAGE["link"]
    page = message["claims"][1]
    assert page["kind"] == "existence" and page["entity_kind"] == "page" and page["verification"]["passed"]
    assert page["text"] == "XorMon draws the maps of SIM - vmware on its own page, Topology of SIM - vmware."
    # the link is a cell of the card, never words of a sentence
    assert "/virtualization" not in card["fallback_text"]


def test_open_the_topology_page_is_answered_with_ngs_own_link(store, ctx, clock, fake_ng):
    vcenter = _object(store, ctx, clock, "SIM - vmware", "vc-1", "vcenter")
    result = _map(store, ctx, clock, vcenter, [OBJECT_PAGE, PLATFORM_PAGE])
    message = _compose(store, ctx, clock, fake_ng, {result.ref}, _page(result.ref))
    [claim] = message["claims"]
    assert claim["entity_kind"] == "page" and claim["details"]["link"] == OBJECT_PAGE["link"]
    [block] = message["blocks"]
    assert block["type"] == "value" and block["config"]["subject"]["link"] == OBJECT_PAGE["link"]


def test_an_object_without_a_page_of_its_own_is_shown_its_platforms_page_said_as_such(store, ctx, clock, fake_ng):
    datastore = _object(store, ctx, clock, "ds-01", "ds-1", "datastore")
    result = _map(store, ctx, clock, datastore, [PLATFORM_PAGE])
    [claim] = _compose(store, ctx, clock, fake_ng, {result.ref}, _page(result.ref))["claims"]
    assert claim["text"] == ("XorMon has no topology page of its own for ds-01; the maps of its platform are on the "
                             "page Topology of vmware.")
    assert claim["details"]["link"] == PLATFORM_PAGE["link"]


def test_the_page_of_a_platform_comes_from_its_listing_of_map_types(store, ctx, clock, fake_ng):
    listing = _types(store, ctx, clock, [PLATFORM_PAGE])
    [claim] = _compose(store, ctx, clock, fake_ng, {listing.ref}, _page(listing.ref))["claims"]
    assert claim["details"]["link"] == PLATFORM_PAGE["link"]
    assert claim["text"] == "XorMon draws these maps on the page Topology of vmware."


def test_when_ng_has_no_page_the_answer_says_so_and_shows_no_link(store, ctx, clock, fake_ng):
    host = _object(store, ctx, clock, "esxi-01", "esx-1", "esxi")
    result = _map(store, ctx, clock, host, [])
    message = _compose(store, ctx, clock, fake_ng, {result.ref}, _page(result.ref))
    [claim] = message["claims"]
    assert claim["kind"] == "unavailable" and claim["verification"]["passed"]
    assert claim["text"] == "I could not answer this for esxi-01: XorMon has no topology page for esxi objects of vmware."
    assert "link" not in str(message["blocks"])


def test_a_map_that_names_no_page_adds_nothing_to_its_answer(store, ctx, clock, fake_ng):
    host = _object(store, ctx, clock, "esxi-01", "esx-1", "esxi")
    result = _map(store, ctx, clock, host, [])
    message = _compose(store, ctx, clock, fake_ng, {result.ref}, {"kind": "count", "result_refs": [result.ref]})
    assert [claim["kind"] for claim in message["claims"]] == ["count"]


def test_a_result_that_is_no_map_is_no_page(store, ctx, clock, fake_ng):
    host = _object(store, ctx, clock, "esxi-01", "esx-1", "esxi")
    ref = store.allocate_ref(ctx, "r")
    now = clock()
    store.put_result(ctx, Result(ref=ref, tool="list_objects", recipe=Recipe(tool="list_objects", args={}),
                                 subject=Subject(object_refs=[host.ref]), shape="rows", row_count=1,
                                 summary={"pages": [PLATFORM_PAGE]}, complete=True,
                                 freshness=Freshness(read_at=now), data=pending_data(now), created_at=now),
                     {"rows": [{"item_id": host.item_id, "name": host.name}]})
    [claim] = _compose(store, ctx, clock, fake_ng, {ref}, _page(ref))["claims"]
    assert claim["kind"] == "unavailable" and not claim["verification"]["passed"]
    assert "link" not in str(claim.get("details"))
