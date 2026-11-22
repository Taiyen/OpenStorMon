"""An empty read of children of one kind says what lies below is not shown, never what uses it or that none is."""

from __future__ import annotations

import pytest

# the object held, as item id, name, platform and kind, and the kind asked below it
BARE = [pytest.param(("x-1", "esx-a", "virtx", "esx"), "vm", id="vms of a hypervisor"),
        pytest.param(("p-1", "pool-a", "arrayx", "pool"), "volume", id="volumes of a pool")]


@pytest.mark.parametrize("depth", [None, 4])
@pytest.mark.parametrize("held, kind", BARE)
def test_nothing_related_below_says_what_lies_below_never_what_uses_it(run, estate, compose, held, kind, depth):
    item_id, name, platform, _kind = held
    obj = estate.hold(*held)
    estate.below(item_id)
    estate.below(item_id, kind=kind)
    estate.above(item_id, kind=kind)
    estate.maps(platform)
    args = {"object_ref": obj.ref, "direction": "children", "kind": kind, **({"depth": depth} if depth else {})}
    outcome = run("relations", args)

    refusal = outcome.refusal
    assert refusal is not None and refusal.code == "unsupported", outcome.to_json()
    assert refusal.message == (f"NG's relations do not show which objects of kind {kind!r} lie below {name}: NG "
                               "relates nothing below it.")
    assert " use" not in refusal.message
    assert refusal.detail["next_step"].startswith(
        f"Say this as it stands (unavailable, unsupported); never that {name} has no {kind} below it or that no "
        f"{kind} uses it.")
    [claim] = compose({"kind": "unavailable", "result_refs": [], "unavailable_reason": "unsupported"}, fresh=[],
                      refused=(outcome,))
    assert claim["verification"]["passed"], claim
    text = claim["text"].lower()
    assert " use" not in text and f"no {kind}" not in text and "none" not in text, claim["text"]


def test_counterexample_children_of_the_kind_are_said_as_children(run, estate, compose):
    row = estate.row
    host = estate.hold("x-1", "esx-a", "virtx", "esx")
    estate.below("x-1", row("m-1", "vm-1", "virtx", "vm"), kind="vm")
    answer = run("relations", {"object_ref": host.ref, "direction": "children", "kind": "vm"}).answer

    assert [one["name"] for one in answer.rows] == ["vm-1"]
    [claim] = compose({"kind": "relation", "result_refs": [answer.refs_out.result_ref], "row": {"position": 0}},
                      fresh=[answer.refs_out.result_ref])
    assert claim["verification"]["passed"] and claim["text"] == "vm-1 (VM) is a child of esx-a.", claim
