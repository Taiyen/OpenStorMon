"""A name no object wears is still an empty answer, and the names close to it (a slip or two of the hand) come with
it as candidates to ask about: never decided, never read in place of the name asked."""

from __future__ import annotations

from typing import Any

from pyxbotagent.tools import identity
from pyxbotagent.testing.ng_rows import search_parents


def _row(item_id: str, label: str, platform: str, kind: str, *, parent: str | None = None,
         parent_id: str | None = None) -> dict[str, Any]:
    return {"item_id": item_id, "label": label, "hw_type": platform, "class": "storage", "subsystem": kind,
            **search_parents(parent, parent_id, kind="device" if parent_id else None)}


COMPELLENT01 = _row("cmp-1", "compellent01", "compellent", "device")
COMPELLENT_PORT = _row("cmp-2-p2", "2 [compellent_02]", "brocade", "port", parent="brocade01", parent_id="brc-1")
COMPELLENT03X = _row("cmp-3x", "compellent03x", "compellent", "device")
SWITCHES = [_row("sw-a", "Switch01", "fortiswitch", "switch", parent="FgT1", parent_id="fgt-1"),
            _row("sw-b", "Switch01", "fortiswitch", "switch", parent="FgT1x", parent_id="fgt-1x"),
            _row("sw-c", "Switch01-mgmt", "fortiswitch", "switch", parent="FgT1", parent_id="fgt-1")]
FORTIGATES = [_row("fgt-1", "FgT1", "fortigate", "device"), _row("fgt-1x", "FgT1x", "fortigate", "device")]


def _asked(estate) -> list[dict[str, Any]]:
    return [payload for method, path, payload in estate.ng.requests
            if method == "GET" and path == "architecture/search"]


def _near(answer) -> list[tuple[str, str | None]]:
    return [(one["name"], one["parent"]) for one in answer.summary.get("near_names", [])]


def test_a_misspelt_name_is_empty_and_offers_the_name_close_to_it(run, estate, store, ctx):
    estate.search("compelent01").near("compelent01", COMPELLENT01, COMPELLENT_PORT)
    answer = run("search_objects", {"query": "compelent01"}, sentence="What is compelent01?").answer
    # nothing wears the name: that stays the answer, and the stored result says the same
    assert answer.empty is not None and answer.extras["candidates"] == []
    result = store.get_result(ctx, answer.refs_out.result_ref)
    assert result.empty == answer.empty and result.row_count == 0
    assert result.summary["near_names"] == answer.summary["near_names"]
    assert _near(answer) == [("compellent01", None)]
    [offered] = answer.refs_out.object_refs
    held = store.get_object_ref(ctx, offered.ref)
    # the one close name is a candidate: never decided, even alone
    assert offered.status == held.status == "candidate"
    assert held.origin.how == "near_name" and held.origin.phrase == "compelent01"
    assert any("never read or answer about them as 'compelent01'" in note for note in answer.notes)


def test_every_object_wearing_the_close_name_is_offered_with_its_parent(run, estate, store, ctx):
    estate.search("Switch02").near("Switch02", *SWITCHES)
    answer = run("search_objects", {"query": "Switch02"}, sentence="Jaký je stav Switch02?").answer
    assert answer.empty is not None
    # both switches one slip away, each told apart by where it sits; the longer name is not close
    assert _near(answer) == [("Switch01", "FgT1"), ("Switch01", "FgT1x")]
    assert all(one.status == "candidate" for one in answer.refs_out.object_refs)


def test_a_short_name_takes_names_one_slip_away_only(run, estate):
    estate.search("FgT2").near("FgT2", *FORTIGATES)
    answer = run("search_objects", {"query": "FgT2"}, sentence="What is the CPU usage of FgT2?").answer
    assert _near(answer) == [("FgT1", None)]


def test_only_the_closest_names_are_offered(run, estate):
    estate.search("compellent02").near("compellent02", COMPELLENT01, COMPELLENT_PORT, COMPELLENT03X)
    answer = run("search_objects", {"query": "compellent02"}, sentence="What is compellent02?").answer
    # one slip away each; the name two slips away is left out
    assert sorted(name for name, _parent in _near(answer)) == ["2 [compellent_02]", "compellent01"]


def test_the_parts_of_the_name_are_read_as_literal_contains_searches(run, estate):
    estate.search("CommvaultTestx").near("CommvaultTestx", _row("cv-1", "CommvaultTest", "commvault", "client"))
    answer = run("search_objects", {"query": "CommvaultTestx"}, sentence="How is CommvaultTestx doing?").answer
    assert _near(answer) == [("CommvaultTest", None)]
    parts = [one for one in _asked(estate) if one.get("name_op")]
    assert parts and len(parts) <= 3
    assert all(one["name_op"] == "contains" and one["search"] in "commvaulttestx" for one in parts)


def test_a_name_of_three_letters_reads_nothing_more(run, estate):
    estate.search("db1")
    answer = run("search_objects", {"query": "db1"}, sentence="What is db1?").answer
    assert answer.empty is not None and "near_names" not in answer.summary
    assert [one["search"] for one in _asked(estate)] == ["db1"]


def test_ng_failing_on_the_parts_leaves_the_plain_absence(run, estate):
    estate.search("compelent01")
    for part in identity.near_pieces("compelent01"):
        estate.ng.add("GET", "architecture/search",
                      params={"search": part, "name_op": "contains", "limit": identity.SEARCH_READ},
                      error={"status": 500, "kind": "status", "body": "Internal Server Error"})
    outcome = run("search_objects", {"query": "compelent01"}, sentence="What is compelent01?")
    assert outcome.ok
    assert outcome.answer.empty is not None and outcome.answer.refs_out.object_refs == []
    assert "near_names" not in outcome.answer.summary


def test_one_part_failing_still_offers_what_the_others_found(run, estate):
    estate.search("compelent01")
    first, *rest = identity.near_pieces("compelent01")
    estate.ng.add("GET", "architecture/search",
                  params={"search": first, "name_op": "contains", "limit": identity.SEARCH_READ},
                  error={"status": 500, "kind": "status", "body": "Internal Server Error"})
    for part in rest:
        estate.contains(part, COMPELLENT01)
    answer = run("search_objects", {"query": "compelent01"}, sentence="What is compelent01?").answer
    assert _near(answer) == [("compellent01", None)]
    assert any("more may exist" in note for note in answer.notes)


def test_an_empty_set_of_names_containing_the_words_offers_the_close_names_too(run, estate, store, ctx):
    estate.contains("FgT2")
    estate.near("FgT2", *FORTIGATES)
    answer = run("search_objects", {"query": "FgT2", "name_op": "contains"},
                 sentence="Which firewalls have FgT2 in the name?").answer
    assert answer.empty is not None and answer.extras["candidates"] == []
    assert _near(answer) == [("FgT1", None)]
    [offered] = answer.refs_out.object_refs
    assert store.get_object_ref(ctx, offered.ref).origin.how == "near_name" and offered.status == "candidate"
    assert store.get_result(ctx, answer.refs_out.result_ref).summary["near_names"][0]["name"] == "FgT1"


def test_one_slip_anywhere_in_a_longer_name_leaves_a_part_whole():
    for said, own in (("compelent01", "compellent01"), ("Swich01", "Switch01"), ("sanadrese", "sanadresa"),
                      ("xswitch01", "switch01"), ("switch10", "switch01")):
        assert identity.name_slips(said, own, 1) == 1, (said, own)
        assert any(part in own.casefold() for part in identity.near_pieces(said)), (said, own)
    assert identity.name_slips("FgT2", "FgT1x", 1) is None
    assert identity.name_slips("compellent02", "compellent03x", 2) == 2


def test_nothing_is_listed_under_a_close_name_before_the_person_confirms_it(run, estate):
    estate.architecture().search("Switch02").near("Switch02", *SWITCHES)
    sentence = "Which VMs are on Switch02?"
    first = run("search_objects", {"query": "Switch02"}, sentence=sentence).answer.refs_out.object_refs[0]
    outcome = run("list_objects", {"scope": {"platform": "vmware", "kind": "vm", "container_ref": first.ref}},
                  sentence=sentence)
    assert outcome.refusal_code == "ambiguous_subject"
    assert outcome.refusal.message == ('No object is named "Switch02"; Switch01 has a name close to it, and whether it '
                                       "is the one meant has not been confirmed, so nothing was read under it.")
    assert len(outcome.refusal.detail["object_refs"]) == 2
    assert not any(path == "architecture/items" for _m, path, _p in estate.ng.requests)
