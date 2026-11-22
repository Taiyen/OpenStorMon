"""The whole name the person wrote, not the shorter words the model searched, decides which object is meant; a
parent's name only counts as a narrowing word when it is not itself one of the matches."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.core import schemas
from pyxbotagent.testing import StaticCatalog, tool_ctx
from pyxbotagent.tools.registry import call_tool

VC = "SIM - vmware"


def _sim(estate) -> list[dict[str, Any]]:
    """NG's answer to a search for 'SIM': the vCenter, a datacenter under it, and a VM whose name also has 'SIM'."""
    rows = [estate.found("vc-1", VC, "vmware", "vcenter"),
            estate.found("dc-1", "DC-Simulator", "vmware", "datacenter", parent=VC, parent_id="vc-1"),
            estate.found("vm-1", "SIM-app", "vmware", "vm", parent="esx-01", parent_id="esx-1")]
    estate.search("SIM", *rows)
    return rows


def _by_name(outcome) -> dict[str, dict[str, Any]]:
    return {one["name"]: one for one in outcome.answer.extras["candidates"]}


# the same question asked four different ways
@pytest.mark.parametrize("sentence", [
    "Show topology of SIM - vmware.",
    "What does the topology of SIM - vmware look like?",
    "topology of sim - VMware please",
    "SIM - vmware: how is it connected?",
])
def test_the_object_whose_whole_name_the_sentence_says_is_the_one_found(run, estate, store, ctx, sentence):
    _sim(estate)
    outcome = run("search_objects", {"query": "SIM"}, sentence=sentence)
    found = _by_name(outcome)
    # the datacenter under it and the VM only contain the searched words: they are not candidates for that name
    assert list(found) == [VC]
    assert found[VC]["status"] == "determined"
    ref = store.get_object_ref(ctx, found[VC]["ref"])
    assert (ref.item_id, ref.candidates_found) == ("vc-1", 1)
    assert (ref.origin.phrase, ref.origin.matched_words) == (VC, [VC])
    assert outcome.answer.summary["candidates_found"] == 1
    assert outcome.answer.summary["names_written"] == [VC]
    assert any("Search a name the way the user wrote it, whole." in note for note in outcome.answer.notes)


def test_the_short_words_alone_leave_every_match_a_candidate(run, estate, store, ctx):
    _sim(estate)
    outcome = run("search_objects", {"query": "SIM"}, sentence="Show topology of SIM.")
    assert [(one["name"], one["status"]) for one in outcome.answer.extras["candidates"]] == [
        (VC, "candidate"), ("DC-Simulator", "candidate"), ("SIM-app", "candidate")]
    assert outcome.answer.summary["candidates_found"] == 3
    assert "names_written" not in outcome.answer.summary


def test_a_shortened_name_that_some_object_wears_exactly_still_yields_to_the_name_written(run, estate, store, ctx):
    # an object named exactly as the model searched exists, but the person wrote the longer name
    estate.search("app01", estate.found("id-1", "app01", "vmware", "vm"),
                  estate.found("id-2", "app01-prod", "vmware", "vm"))
    outcome = run("search_objects", {"query": "app01"}, sentence="What is the CPU of app01-prod?")
    assert [(one["name"], one["status"]) for one in outcome.answer.extras["candidates"]] == [
        ("app01-prod", "determined")]
    assert outcome.answer.summary["matched"] == "the whole name the user's sentence says"


def test_the_searched_words_said_as_a_name_of_their_own_stay_the_name(run, estate):
    # the person names two objects; the model searched one of them as written, so that one is meant
    rows = [estate.found("id-s", "SIM", "vmware", "cluster"), estate.found("vc-1", VC, "vmware", "vcenter")]
    estate.search("SIM", *rows)
    outcome = run("search_objects", {"query": "SIM"}, sentence=f"Compare SIM and {VC}.")
    assert [(one["name"], one["status"]) for one in outcome.answer.extras["candidates"]] == [("SIM", "determined")]
    assert outcome.answer.summary["matched"] == "exact name"


def test_each_whole_name_the_sentence_says_is_counted_on_its_own(run, estate, store, ctx):
    _sim(estate)
    outcome = run("search_objects", {"query": "SIM"}, sentence=f"Compare SIM-app with {VC}.")
    found = _by_name(outcome)
    assert {name: one["status"] for name, one in found.items()} == {VC: "determined", "SIM-app": "determined"}
    assert {store.get_object_ref(ctx, one["ref"]).candidates_found for one in found.values()} == {1}
    assert outcome.answer.summary["names_written"] == [VC, "SIM-app"]  # in the order NG's search answered


def test_narrowing_words_choose_only_among_objects_wearing_the_name_written(run, estate, store, ctx):
    # two objects wear the name the person wrote; a third, on the named platform, only contains the searched words
    rows = [estate.found("id-a", "app-01", "vmware", "vm", parent="esx-01", parent_id="h-1"),
            estate.found("id-b", "app-01", "hyperv", "vm", parent="hv-01", parent_id="h-2"),
            estate.found("id-c", "app-02", "hyperv", "vm", parent="hv-01", parent_id="h-2")]
    estate.search("app", *rows)
    outcome = run("search_objects", {"query": "app"}, sentence="CPU of app-01 on Hyper-V?")
    statuses = [(one["platform"], one["name"], one["status"]) for one in outcome.answer.extras["candidates"]]
    assert statuses == [("vmware", "app-01", "candidate"), ("hyperv", "app-01", "determined")]
    determined = store.get_object_ref(ctx, outcome.answer.extras["candidates"][1]["ref"])
    assert (determined.candidates_found, determined.origin.matched_words) == (2, ["app-01", "hyper-v"])


def test_a_whole_name_read_in_part_stays_a_candidate(run, estate):
    # NG counts more matches than one search reads: an unread one could wear the same whole name
    rows = [estate.found("vc-1", VC, "vmware", "vcenter"),
            estate.found("dc-1", "DC-Simulator", "vmware", "datacenter", parent=VC, parent_id="vc-1")]
    estate.ng.add("GET", "architecture/search", params={"search": "SIM", "limit": 200},
                  response={"metadata": {"start": 0, "end": 199, "max": 240, "page": 0}, "items": rows})
    # the exact read of the name answers that another object, one the search did not read, wears it too
    estate.ng.add("POST", "architecture/items", body={"subject": {"names": [VC]}, "page": 1, "limit": 50},
                  error={"status": 409, "body": "several items"})
    outcome = run("search_objects", {"query": "SIM"}, sentence=f"Show topology of {VC}.")
    assert [(one["name"], one["status"]) for one in outcome.answer.extras["candidates"]] == [(VC, "candidate")]
    assert any("more objects may wear the name exactly" in note for note in outcome.answer.notes)


def test_a_listing_by_a_shortened_name_never_makes_that_name_determined(run, estate, store, ctx):
    # the model lists clusters named 'SIM' while the person wrote 'SIM - vmware'
    estate.architecture().search("SIM", estate.found("cl-1", "SIM", "vmware", "cluster"),
                                 estate.found("vc-1", VC, "vmware", "vcenter"))
    estate.ng.add("POST", "architecture/items",
                  body={"subject": {"subsystem": "cluster", "names": ["SIM"], "hw_type": "vmware"}, "page": 1,
                        "limit": 1000},
                  response={"count": 1, "page": 1, "limit": 1000, "items": [
                      {"item_id": "cl-1", "label": "SIM", "hw_type": "vmware", "subsystem": "cluster"}]})
    answer = run("list_objects", {"scope": {"platform": "vmware", "kind": "cluster"}, "names": ["SIM"]},
                 sentence=f"How busy is {VC}?").answer
    listed = store.get_object_ref(ctx, answer.rows[0]["ref"])
    assert (listed.name, listed.status) == ("SIM", "candidate")
    assert any(note.startswith(f"The user's sentence names {VC!r}, not 'SIM'") for note in answer.notes)


def test_a_parent_name_that_is_a_match_names_that_match_not_its_child(run, estate, store, ctx):
    # an address shared by a host and a VM under it: the sentence names the host, which is also the VM's parent
    estate.ng.add("GET", "architecture/search", params={"ip_op": "eq", "limit": 10, "ip": "10.0.0.9"},
                  response={"metadata": {"start": 0, "end": 9, "max": 1, "page": 0, "total": 2, "limit": 10},
                            "items": [estate.found("h-1", "esx-01", "vmware", "host", parent="cl-a", parent_id="c-1"),
                                      estate.found("v-1", "web-01", "vmware", "vm", parent="esx-01",
                                                   parent_id="h-1")]})
    answer = run("find_by_address", {"value": "10.0.0.9"}, sentence="What is 10.0.0.9, is it esx-01?").answer
    assert [(one["name"], one["status"]) for one in answer.extras["candidates"]] == [
        ("esx-01", "determined"), ("web-01", "candidate")]
    host = store.get_object_ref(ctx, answer.extras["candidates"][0]["ref"])
    assert host.origin.matched_words == ["esx-01"]


def test_a_parent_name_still_narrows_when_no_match_wears_it(run, estate, store, ctx):
    # the same two VMs under different hosts: the host's name is a narrowing word, as before
    rows = [estate.found("v-1", "db-01", "vmware", "vm", parent="esx-01", parent_id="h-1"),
            estate.found("v-2", "db-01", "vmware", "vm", parent="esx-02", parent_id="h-2")]
    estate.search("db-01", *rows)
    outcome = run("search_objects", {"query": "db-01"}, sentence="Memory of db-01 on esx-02?")
    assert [one["status"] for one in outcome.answer.extras["candidates"]] == ["candidate", "determined"]


def test_a_family_key_names_its_own_platform_never_its_siblings(run, estate):
    estate.architecture()
    answer = run("platforms", {"query": "veeam"}).answer
    # the catalog puts Veeam and Veeam B&R in one family by their display names; the word names Veeam only
    assert [row["platform"] for row in answer.extras["platforms"]] == ["veeam"]
    assert answer.summary["matched_by"] == {"veeam": "platform"}
    assert answer.extras["platforms"][0]["family"] == "veeam"  # the relation stays visible on the row


def test_an_unknown_word_that_is_a_family_key_suggests_no_sibling(estate, fake_ng, ctx, store, clock):
    estate.architecture()
    # a family whose key is a platform this installation does not have: its sibling is no suggestion for the word
    catalog = StaticCatalog(families={"linux": ["hyperv", "linux"]})
    fake_ng.add("POST", "architecture/items", body={"subject": {"hw_type": "linux"}, "count": True},
                error={"status": 400, "kind": "status", "body": "subject.hw_type 'linux' is unknown"})
    outcome = call_tool("list_objects", tool_ctx(call=ctx, catalog=catalog, clock=clock), store, fake_ng,
                        {"scope": {"platform": "linux", "kind": "vm"}})
    schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
    assert outcome.refusal_code == "unknown_scope_value"
    assert outcome.refusal.detail["platforms_like"] == []
