"""A word the person said that no object wears whole is read against NG's own words for its platforms, classes and
kinds before it is looked up as a name ('the compellent' is the platform, not three objects that contain the word).
A name some object wears whole reads nothing more."""

from __future__ import annotations

from typing import Any


def _row(item_id: str, label: str, platform: str, kind: str, class_: str) -> dict[str, Any]:
    return {"item_id": item_id, "label": label, "hw_type": platform, "class": class_, "subsystem": kind}


COMPELLENTS = [_row("cmp-1", "compellent01", "compellent", "device", "storage"),
               _row("cmp-2", "compellent02-sp", "compellent", "device", "storage"),
               _row("p-2", "2 [compellent_02]", "brocade", "port", "san")]
HYPERV_NODES = [_row("hv-1", "hyperv-node1", "hyperv", "host", "virtualization"),
                _row("hv-2", "hyperv-node2", "hyperv", "host", "virtualization")]


def _storage(estate) -> None:
    """NG's classes: the storage class holds the platform NG calls compellent (the catalog has no such word)."""
    ng = estate.ng
    ng.add("GET", "architecture/classes", response=[{"class": "storage", "label": "Storage", "active": True}])
    ng.add("GET", "architecture/class/storage/hw_types", response=[{"hw_type": "compellent",
                                                                    "label": "Dell Compellent"}])


def test_ngs_platform_word_said_alone_is_the_platform_not_the_names_holding_it(run, estate, store, ctx):
    _storage(estate)
    estate.search("compellent", *COMPELLENTS)
    answer = run("search_objects", {"query": "compellent"},
                 sentence="Can you check the compellent and the SAN switch?").answer
    assert answer.extras["candidates"] == [] and answer.refs_out.object_refs == []
    assert [(one["read_as"], one.get("platforms")) for one in answer.summary["read_as"]] == [
        ("platform", ["compellent"])]
    assert store.list_object_refs(ctx) == []


def test_another_platform_key_of_ng_reads_the_same_way(run, estate, store, ctx):
    estate.architecture().search("hyperv", *HYPERV_NODES)
    answer = run("search_objects", {"query": "hyperv"}, sentence="Is the hyperv healthy?").answer
    assert answer.extras["candidates"] == []
    assert [(one["read_as"], one.get("platforms")) for one in answer.summary["read_as"]] == [("platform", ["hyperv"])]


def test_a_name_an_object_wears_whole_stays_that_name(run, estate):
    _storage(estate)
    estate.search("compellent", _row("cmp-0", "Compellent", "compellent", "device", "storage"), *COMPELLENTS)
    answer = run("search_objects", {"query": "compellent"}, sentence="What is compellent?").answer
    [found] = answer.extras["candidates"]
    assert (found["name"], found["status"]) == ("Compellent", "determined")
    assert "read_as" not in answer.summary


def test_a_word_ng_does_not_know_stays_a_name_search(run, estate):
    _storage(estate)
    estate.search("node", *HYPERV_NODES)
    answer = run("search_objects", {"query": "node"}, sentence="Which node is slow?").answer
    assert [one["name"] for one in answer.extras["candidates"]] == ["hyperv-node1", "hyperv-node2"]
    assert all(one["status"] == "candidate" for one in answer.extras["candidates"])
