"""A container word the search found on one object is settled only when NG's exact read of the name agrees: when that
read names another object wearing the name, the container offered stays a candidate, so nothing is narrowed under it
before the person says which one is meant."""

from __future__ import annotations

from pyxbotagent.testing import tool_ctx
from pyxbotagent.tools.registry import REGISTRY

IDS = ["id-1", "id-2", "id-3"]


def _row(item_id, label, kind):
    return {"item_id": item_id, "label": label, "hw_type": "vmware", "subsystem": kind}


def _estate(fake_ng):
    fake_ng.add("POST", "exporter/configuration", body={"uuids": IDS, "typed": True, "properties": []},
                response=[{"item_id": one, "label": f"lnx-app-{one[-1]}", "hw_type": "vmware", "subsystem": "vm",
                           "parent": "esx-a", "configuration": {}} for one in IDS])
    fake_ng.add("GET", "architecture/search", params={"search": "DR", "limit": 1000},
                response=[_row("cl-dr", "DR", "cluster"), _row("id-9", "lnx-dr-9", "vm")])
    fake_ng.add("GET", "architecture/relations/cl-dr", params={"direction": "children"},
                response={"item": {"item_id": "cl-dr"}, "direction": "children", "items_dropped": 0,
                          "items": [_row("id-2", "lnx-app-2", "vm")]})


def test_a_container_word_another_object_wears_by_ngs_exact_read_stays_a_candidate(make_set, fake_ng, store, ctx,
                                                                                    catalog, clock):
    sel, _ = make_set(IDS)
    _estate(fake_ng)
    fake_ng.add("POST", "architecture/items", body={"subject": {"names": ["DR"]}, "page": 1, "limit": 50},
                response={"count": 1, "items": [_row("cl-dr-2", "DR", "cluster")]})
    outcome = REGISTRY.call("narrow_selection", tool_ctx(call=ctx, sentence="Only the ones on cluster DR.",
                                                         catalog=catalog, clock=clock), store, fake_ng,
                            {"selection_ref": sel.ref, "name_contains": "DR"})
    assert outcome.refusal_code == "malformed_request", outcome.to_json()
    held = store.get_object_ref(ctx, outcome.refusal.detail["container"]["ref"])
    assert (held.item_id, held.status, held.candidates_found) == ("cl-dr", "candidate", 2)
