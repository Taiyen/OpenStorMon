"""An empty offer of NG's metadata read for one platform's kind is about every object of that kind: an absence drafted
about those objects says the offer's statement (storage-file-object-2121, 5 Oct: "no metric matching 'protection
overhead' for Pool on Isilon", drafted about the two Isilon pools, was turned into "I read the data of the Isilon
Pools, but not for f600_15tb-ssd_256gb"). Every name is made up."""

from __future__ import annotations

from pyxbotagent.core.parts import EmptyMeaning
from pyxbotagent.core.refs import Subject

STATEMENT = ("NG's metadata offers no metric or property matching 'protection overhead' for Isilon Pools. This offer "
             "did not check stored values.")


def _offer(world, scope: dict) -> str:
    result = world.result("capabilities", {"measures": []}, subject=Subject(scope=scope),
                          empty=EmptyMeaning(statement=STATEMENT, does_not_mean=["zero"]))
    return result.ref


def test_an_absence_about_objects_of_the_kind_an_empty_offer_was_read_for_says_the_offer(world):
    pools = [world.obj(name, f"is-{n}", platform="isilon", kind="pool", class_="storage")
             for n, name in enumerate(("f600_15tb-ssd_256gb", "a300_30tb_256gb"))]
    ref = _offer(world, {"platform": "isilon", "kind": "pool"})
    message = world.compose({"kind": "absence", "result_refs": [ref],
                             "subject": {"object_refs": [one.ref for one in pools]}})
    [claim] = message["claims"]
    assert claim["kind"] == "absence" and claim["verification"]["passed"], claim
    assert "protection overhead" in claim["text"] and "not for" not in claim["text"], claim["text"]


def test_counterexample_an_object_of_another_kind_is_not_covered(world):
    vm = world.obj("app01", "vm-1")
    ref = _offer(world, {"platform": "isilon", "kind": "pool"})
    message = world.compose({"kind": "absence", "result_refs": [ref], "subject": {"object_refs": [vm.ref]}})
    assert not any(claim["verification"]["passed"] and claim["kind"] == "absence" for claim in message["claims"])
