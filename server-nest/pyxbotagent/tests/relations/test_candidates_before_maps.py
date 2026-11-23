"""Relations/maps of an ambiguous candidate aren't read before the person picks one; the turn binding enforces this."""

from __future__ import annotations

from pyxbotagent.agent.loop import TurnBinding
from pyxbotagent.core.errors import Refusal
from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS


def _hold(store, ctx, name: str, *, status: str = "determined", kind: str = "vm") -> ObjectRef:
    ref = store.allocate_ref(ctx, "o")
    obj = ObjectRef(ref=ref, item_id=f"id-{ref}", class_="virtualization", platform="vmware", kind=kind, name=name,
                    verified_by="search", verified_at=SAMPLE_NOW_MS, status=status,
                    candidates_found=2 if status == "candidate" else 1,
                    origin=Origin(turn_seq=1, how="named", phrase=name))
    store.put_object_ref(ctx, obj)
    return obj


def _refused(binding: TurnBinding, name: str, args: dict, store, tctx) -> Refusal | None:
    try:
        binding.check(name, args, store=store, tctx=tctx, made_now=set())
    except Refusal as exc:
        return exc
    return None


def test_relations_and_maps_of_a_candidate_are_not_read_before_the_pick(store, ctx, tctx):
    one, two, three = (_hold(store, ctx, "vm11-1", status="candidate").ref for _ in range(3))
    binding = TurnBinding("Where does vm11-1 live?", None, turn_seq=1)
    for name, args in (("relations", {"object_ref": one, "direction": "parents"}),
                       ("topology", {"type": "vmware-vm-topology", "subject": {"object_ref": two}}),
                       ("topology", {"type": "vmware-vm-topology", "subject": {"object_refs": [one, three]}})):
        refused = _refused(binding, name, args, store, tctx)
        assert refused is not None and refused.code == "ambiguous_subject", (name, args)
        assert "o_" not in refused.message and "question" in refused.detail["next_step"]


def test_counterpart_an_object_the_words_found_alone_is_read_at_once(store, ctx, tctx):
    alone = _hold(store, ctx, "lnx-app-006").ref
    binding = TurnBinding("Where does lnx-app-006 live?", None, turn_seq=1)
    assert _refused(binding, "relations", {"object_ref": alone, "direction": "ancestry"}, store, tctx) is None
    assert _refused(binding, "topology", {"type": "vmware-vm-topology", "subject": {"object_ref": alone}},
                    store, tctx) is None
