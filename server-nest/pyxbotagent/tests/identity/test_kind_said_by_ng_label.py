"""An object's kind is said by NG's own label of it (via kind_words), never by its key; a kind with no label falls
back to its key."""

from __future__ import annotations

from pyxbotagent.compose.names import Merged, kind_words, kind_words_of, label_parts
from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS


def _ref(kind: str, label: str | None) -> ObjectRef:
    return ObjectRef(ref="o_1", item_id="pve-1_node_vm_101", platform="proxmox", kind=kind, name="vm11-1",
                     verified_by="search", verified_at=SAMPLE_NOW_MS, status="candidate", candidates_found=2,
                     origin=Origin(turn_seq=1, how="named", phrase="vm11-1"), kind_label=label)


def test_an_option_names_the_kind_as_ng_labels_it():
    obj = _ref("node_vm", "VM")
    assert kind_words(obj) == "VM"
    base, _extras = label_parts(Merged(kept=obj))
    assert base == "vm11-1 · VM · proxmox" and "node_vm" not in base
    # a scope's kind is said by the label a held ref of that kind carries
    assert kind_words_of("proxmox", "node_vm", [obj]) == "VM"


def test_counterpart_a_kind_without_a_label_is_its_key_said_as_words():
    obj = _ref("node_vm", None)
    assert kind_words(obj) == "node vm"
    assert kind_words_of("proxmox", "node_vm", [obj]) == "node vm"
    assert "kind_label" not in obj.to_json()


def test_a_ref_made_where_metadata_was_read_carries_ngs_label(run, estate, store, ctx):
    estate.architecture()
    estate.search("app01", estate.found("id-a", "app01", "vmware", "vm", parent="esx01", parent_id="id-h1"))
    outcome = run("search_objects", {"query": "app01", "scope": {"platform": "vmware", "kind": "vm"}},
                  sentence="What is the CPU of app01?")
    [candidate] = outcome.answer.extras["candidates"]
    held = store.get_object_ref(ctx, candidate["ref"])
    # the label NG's metadata of this made-up installation gives the kind
    assert held.kind_label == "VMs" and kind_words(held) == "VMs"
