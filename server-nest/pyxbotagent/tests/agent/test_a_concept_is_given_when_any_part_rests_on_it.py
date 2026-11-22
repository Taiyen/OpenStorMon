"""Live 11 Oct: total, used and free of the VMware datastores were three parts over ds_capacity, ds_used and
ds_freeSpace, and the answer still said "The used capacity is not given here": the check judged each item by every
part, the total too. A part on a key of another declared item's concept answers that item; any other part on a key
outside the item's concept is still its gap."""

from __future__ import annotations

from types import SimpleNamespace

import pytest

from pyxbotagent.catalog import load_catalog
from pyxbotagent.compose.concept_check import concept_gaps
from pyxbotagent.core.model import Grain

DATASTORE = Grain(class_="virtualization", platform="vmware", kind="datastore")
POOL = Grain(class_="storage", platform="eseries", kind="pool")
KEYS = {"p_1": ("ds_capacity", DATASTORE), "p_2": ("ds_used", DATASTORE), "p_3": ("ds_freeSpace", DATASTORE),
        "m_4": ("capacity_total", POOL)}
TOTAL, USED, FREE = (f"{one} capacity of VMware datastores" for one in ("total", "used", "free"))


class Store:
    def get_measure_ref(self, _ctx, ref):
        key, grain = KEYS[ref]
        return SimpleNamespace(key=key, grain=grain)

    def list_selections(self, _ctx):
        return []


def _part(ref: str):
    claim = {"kind": "value", "measure_ref": ref, "verification": {"passed": True}, "subject": {},
             "source": {"result_refs": []}}
    return SimpleNamespace(claim=claim, limits=None)


def _env(*quantities):
    return SimpleNamespace(catalog=CATALOG, store=Store(), ctx=None, fresh_results=set(),
                           asked=[{"form": "total", "about": [], "quantity": one} for one in quantities])


CATALOG = load_catalog(None)


@pytest.mark.parametrize("quantity", [TOTAL, USED, FREE])
def test_each_of_total_used_and_free_is_given_by_its_own_part(quantity):
    gaps = concept_gaps(_env(TOTAL, USED, FREE), {"form": "total", "about": [], "quantity": quantity},
                        [_part(ref) for ref in ("p_1", "p_2", "p_3")])
    assert gaps == []


@pytest.mark.parametrize("asked,quantity,refs,right", [
    # no other item asks the total: the total beside the used values is still no used capacity
    ((USED,), USED, ["p_2", "p_1"], "disk_used"),
    # a pool total answers no used capacity of the datastores and pools asked
    (("used capacity of the VMware datastores and E-series pools",),
     "used capacity of the VMware datastores and E-series pools", ["p_2", "m_4"], "capacity_used"),
    # the item no part rests on is not given, whatever the other parts answer
    ((TOTAL, USED), USED, ["p_1"], "disk_used"),
    ((TOTAL, USED, FREE), FREE, ["p_1", "p_2"], "free_space"),
    # the pools got only their total: their used capacity is not given, though the datastores' is
    (("total capacity of the VMware datastores and E-series pools",
      "used capacity of the VMware datastores and E-series pools"),
     "used capacity of the VMware datastores and E-series pools", ["p_1", "p_2", "m_4"], "capacity_used"),
])
def test_an_item_no_part_answers_or_a_part_no_item_asks_is_a_gap(asked, quantity, refs, right):
    [(told, said)] = concept_gaps(_env(*asked), {"form": "total", "about": [], "quantity": quantity},
                                  [_part(ref) for ref in refs])
    assert f"read {right} of the same objects" in told and said.endswith("is not given here."), told
