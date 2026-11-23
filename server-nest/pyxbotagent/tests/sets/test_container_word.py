"""A word matching a container's whole name means that container, not a name-part match on the members."""

from __future__ import annotations

import re

import pytest

from pyxbotagent.testing import tool_ctx
from pyxbotagent.tools.registry import REGISTRY

REF = re.compile(r"\b[osrmp]_\d+\b")
IDS = ["id-1", "id-2", "id-3"]


def _config(item_id):
    return {"item_id": item_id, "label": f"lnx-app-{item_id[-1]}", "hw_type": "vmware", "subsystem": "vm",
            "parent": "esx-a", "configuration": {}}


def _row(item_id, label, kind, platform="vmware"):
    return {"item_id": item_id, "label": label, "hw_type": platform, "subsystem": kind}


def _children(fake_ng, item_id, rows):
    fake_ng.add("GET", f"architecture/relations/{item_id}", params={"direction": "children"},
                response={"item": {"item_id": item_id}, "direction": "children", "items_dropped": 0, "items": rows})


def _estate(fake_ng, word, found):
    fake_ng.add("POST", "exporter/configuration", body={"uuids": IDS, "typed": True, "properties": []},
                response=[_config(one) for one in IDS])
    fake_ng.add("GET", "architecture/search", params={"search": word, "limit": 1000}, response=found)


def _narrow(store, fake_ng, ctx, catalog, clock, args, sentence=None):
    tctx = tool_ctx(call=ctx, sentence=sentence, catalog=catalog, clock=clock)
    return REGISTRY.call("narrow_selection", tctx, store, fake_ng, args)


def test_a_container_said_as_a_name_part_is_refused_with_the_container_offered(make_set, fake_ng, store, ctx,
                                                                                catalog, clock):
    sel, _ = make_set(IDS)
    _estate(fake_ng, "DR", [_row("cl-dr", "DR", "cluster"), _row("id-9", "lnx-dr-9", "vm")])
    _children(fake_ng, "cl-dr", [_row("esx-6", "esxi-06", "host"), _row("id-2", "lnx-app-2", "vm")])
    selections_before = len(store.list_selections(ctx))

    outcome = _narrow(store, fake_ng, ctx, catalog, clock, {"selection_ref": sel.ref, "name_contains": "DR"},
                      sentence="Only the ones on cluster DR.")
    assert outcome.refusal_code == "malformed_request", outcome.to_json()
    offered = outcome.refusal.detail["container"]
    assert offered["kind"] == "cluster" and offered["name"] == "DR" and offered["members_under"] == 1
    assert f"container_ref {offered['ref']}" in outcome.refusal.message
    held = store.get_object_ref(ctx, offered["ref"])
    assert held.item_id == "cl-dr" and held.status == "determined"
    assert len(store.list_selections(ctx)) == selections_before

    fake_ng.add("POST", "exporter/configuration", body={"uuids": IDS, "typed": True, "properties": []},
                response=[_config(one) for one in IDS])
    _children(fake_ng, "cl-dr", [_row("esx-6", "esxi-06", "host"), _row("id-2", "lnx-app-2", "vm")])
    answer = _narrow(store, fake_ng, ctx, catalog, clock, {"selection_ref": sel.ref,
                                                           "container_ref": offered["ref"]}).answer
    assert store.get_selection(ctx, answer.refs_out.selection_ref).item_ids == ["id-2"]
    assert answer.narrowed.by == "directly under cluster DR" and not REF.search(answer.narrowed.by)


def test_several_containers_wearing_the_word_are_asked_between_unless_the_sentence_names_one(
        make_set, fake_ng, store, ctx, catalog, clock):
    sel, _ = make_set(IDS)
    found = [_row("cl-n", "north", "cluster"), _row("ds-n", "North", "datastore")]
    for _attempt in range(2):
        _estate(fake_ng, "north", found)
        _children(fake_ng, "cl-n", [_row("id-1", "lnx-app-1", "vm")])
        _children(fake_ng, "ds-n", [_row("id-1", "lnx-app-1", "vm"), _row("id-3", "lnx-app-3", "vm")])

    asked = _narrow(store, fake_ng, ctx, catalog, clock, {"selection_ref": sel.ref, "name_contains": "north"},
                    sentence="Only the north ones.")
    assert asked.refusal_code == "ambiguous_subject", asked.to_json()
    candidates = asked.refusal.detail["candidates"]
    assert [(one["kind"], one["members_under"]) for one in candidates] == [("cluster", 1), ("datastore", 2)]
    assert {store.get_object_ref(ctx, one["ref"]).status for one in candidates} == {"candidate"}

    named = _narrow(store, fake_ng, ctx, catalog, clock, {"selection_ref": sel.ref, "name_contains": "north"},
                    sentence="Only the ones on cluster north.")
    assert named.refusal_code == "malformed_request", named.to_json()
    assert named.refusal.detail["container"]["kind"] == "cluster"
    assert store.get_object_ref(ctx, named.refusal.detail["container"]["ref"]).status == "determined"


def test_a_word_worn_by_an_object_that_holds_nothing_of_the_set_stays_a_name_part(make_set, fake_ng, store, ctx,
                                                                                  catalog, clock):
    sel, _ = make_set(IDS)
    _estate(fake_ng, "app-2", [_row("host-l", "app-2", "host", platform="linux")])
    _children(fake_ng, "host-l", [_row("fs-1", "/", "filesystem", platform="linux")])
    outcome = _narrow(store, fake_ng, ctx, catalog, clock, {"selection_ref": sel.ref, "name_contains": "app-2"})
    assert outcome.ok, outcome.to_json()
    assert store.get_selection(ctx, outcome.answer.refs_out.selection_ref).item_ids == ["id-2"]


SIM_DR = "SIM - DR"


def _sim_estate(fake_ng, *, longer: str, longer_kind: str, longer_children: list[dict]) -> None:
    _estate(fake_ng, "SIM", [_row("cl-sim", "SIM", "cluster"), _row("obj-long", longer, longer_kind),
                             _row("id-9", "lnx-sim-9", "vm")])
    _children(fake_ng, "cl-sim", [_row("id-1", "lnx-app-1", "vm")])
    _children(fake_ng, "obj-long", longer_children)


@pytest.mark.parametrize("sentence", [
    "Only the ones in SIM - DR.",
    "only the ones in sim - dr",
    "Which of them are in SIM - DR?",
    "Keep just the ones in SIM - DR.",
])
def test_a_container_name_the_model_shortened_offers_the_container_the_user_named(sentence, make_set, fake_ng,
                                                                                  store, ctx, catalog, clock):
    sel, _ = make_set(IDS)
    _sim_estate(fake_ng, longer=SIM_DR, longer_kind="cluster",
                longer_children=[_row("id-2", "lnx-app-2", "vm"), _row("id-3", "lnx-app-3", "vm")])

    outcome = _narrow(store, fake_ng, ctx, catalog, clock, {"selection_ref": sel.ref, "name_contains": "SIM"},
                      sentence=sentence)

    assert outcome.refusal_code == "malformed_request", outcome.to_json()
    offered = outcome.refusal.detail["container"]
    assert (offered["name"], offered["kind"], offered["members_under"]) == (SIM_DR, "cluster", 2)
    held = store.get_object_ref(ctx, offered["ref"])
    assert held.item_id == "obj-long" and held.status == "determined"
    assert SIM_DR in held.origin.matched_words
    assert outcome.refusal.detail["names_written"] == [SIM_DR]
    assert f"The user's sentence names {SIM_DR!r}" in outcome.refusal.message
    assert not [one for one in store.list_object_refs(ctx) if one.item_id == "cl-sim"]
    assert "architecture/relations/cl-sim" not in [path for _m, path, _p in fake_ng.requests]


def test_a_shortened_name_that_is_no_container_narrows_by_the_part_sent_and_says_so(make_set, fake_ng, store, ctx,
                                                                                   catalog, clock):
    sel, _ = make_set(IDS)
    _sim_estate(fake_ng, longer="SIM - vmware", longer_kind="vcenter",
                longer_children=[_row("dc-1", "DC-Simulator", "datacenter")])

    outcome = _narrow(store, fake_ng, ctx, catalog, clock, {"selection_ref": sel.ref, "name_contains": "SIM"},
                      sentence="Only the ones in SIM - vmware.")

    assert outcome.ok, outcome.to_json()
    answer = outcome.answer
    assert answer.extras["kept"] == 0 and answer.empty is not None
    said = [note for note in answer.notes if "The user's sentence names 'SIM - vmware'" in note]
    assert len(said) == 1 and "was not taken for a container" in said[0]
    assert not [one for one in store.list_object_refs(ctx) if one.item_id == "cl-sim"]


def test_the_word_as_the_user_wrote_it_still_names_its_container(make_set, fake_ng, store, ctx, catalog, clock):
    sel, _ = make_set(IDS)
    _sim_estate(fake_ng, longer=SIM_DR, longer_kind="cluster", longer_children=[_row("id-2", "lnx-app-2", "vm")])
    outcome = _narrow(store, fake_ng, ctx, catalog, clock, {"selection_ref": sel.ref, "name_contains": "SIM"},
                      sentence="Only the ones in SIM.")
    assert outcome.refusal_code == "malformed_request", outcome.to_json()
    offered = outcome.refusal.detail["container"]
    assert (offered["name"], offered["members_under"]) == ("SIM", 1)
    assert "names_written" not in outcome.refusal.detail
    assert "The user's sentence names" not in outcome.refusal.message
