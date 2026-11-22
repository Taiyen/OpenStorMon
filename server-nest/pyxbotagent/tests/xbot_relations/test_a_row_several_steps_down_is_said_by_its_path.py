"""A relation claim over a row found several steps down is said as its path; a row one step down stays a child."""

from __future__ import annotations

import pytest

VMS_BELOW = {"direction": "children", "kind": "vm", "depth": 4}
THE_PATH = "stor-a → vol-1 → ds-1 → vm-1 (VM)."


def _claim(compose, ref: str, relation: str | None) -> dict:
    draft = {"kind": "relation", "result_refs": [ref], "row": {"position": 0}}
    if relation:
        draft["relation"] = relation
    [claim] = compose(draft, fresh=[ref])
    return claim


@pytest.fixture
def walk(run, estate):
    stor = estate.storage_with_datastores()
    answer = run("relations", {"object_ref": stor.ref, **VMS_BELOW}).answer
    assert answer.rows[0]["name"] == "vm-1" and answer.rows[0]["through"] == "vol-1 (volume) → ds-1 (datastore)"
    return answer


@pytest.fixture
def walked(walk) -> str:
    return walk.refs_out.result_ref


@pytest.fixture
def one_step(run, estate) -> str:
    row = estate.row
    ds = estate.hold("d-1", "ds-1", "virtx", "datastore")
    estate.below("d-1", row("m-1", "vm-1", "virtx", "vm"), kind="vm")
    return run("relations", {"object_ref": ds.ref, "direction": "children", "kind": "vm"}).answer.refs_out.result_ref


def test_the_walk_tells_the_assistant_a_relation_per_row_is_its_path(walk):
    assert any("a relation per row is said as its path" in note for note in walk.notes), walk.notes
    assert not any("never a relation per row" in note for note in walk.notes), walk.notes


@pytest.mark.parametrize("relation", [None, "topology_path"])
def test_a_row_the_walk_reached_three_steps_down_is_said_by_its_path(compose, walked, relation):
    claim = _claim(compose, walked, relation)

    assert claim["verification"]["passed"], claim
    assert claim["relation"] == "topology_path" and claim["text"] == THE_PATH, claim
    assert [hop["label"] for hop in claim["hops"]] == ["vol-1", "ds-1"]


@pytest.mark.parametrize("relation", ["child", "contains"])
def test_a_row_the_walk_reached_three_steps_down_is_never_a_child(compose, walked, relation):
    claim = _claim(compose, walked, relation)

    assert not claim["verification"]["passed"], claim
    failed = claim["verification"]["failed"]
    assert any("R-ROW-FOR-TARGET" in str(one) and "vm-1 lies 3 steps below stor-a, not among its children" in str(one)
               for one in failed), failed


@pytest.mark.parametrize("relation, said", [(None, "vm-1 (VM) is a child of ds-1."),
                                            ("child", "vm-1 (VM) is a child of ds-1."),
                                            ("contains", "ds-1 contains vm-1 (VM).")])
def test_counterexample_a_row_one_step_down_is_a_child(compose, one_step, relation, said):
    claim = _claim(compose, one_step, relation)

    assert claim["verification"]["passed"] and claim["text"] == said, claim


def test_counterexample_a_row_one_step_down_is_reached_by_no_path(compose, one_step):
    claim = _claim(compose, one_step, "topology_path")

    assert not claim["verification"]["passed"], claim
    assert any("R-ROW-FOR-TARGET" in str(one) and "reached by no path" in str(one)
               for one in claim["verification"]["failed"]), claim
