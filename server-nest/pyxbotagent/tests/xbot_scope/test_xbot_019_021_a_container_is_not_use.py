"""XBOT-019 and XBOT-021: 'VMs using capacity from storage X', 'datastores using storage X'. What lies under a
container is containment, not use: a listing under a container of another class that finds nothing is refused with
the way to read the use (relations), never an empty answer; a refusal of a scope under a container keeps the
container. The loop's check of dropped words (dropped_words) holds the container and the platform the person said.
Every name is a placeholder."""

from __future__ import annotations

import pytest

from pyxbotagent.core.scope_ask import ScopeAsk, ScopeWord, dropped_words, outside_ask

USING = 'Show me all VMs using capacity from storage "SIM - eseries".'


def _storage(run, estate, name: str = "SIM - eseries", platform: str = "eseries", kind: str = "pool") -> str:
    estate.search(name, estate.row("st-1", name, platform, kind))
    return run("search_objects", {"query": name}, sentence=USING).answer.refs_out.object_refs[0].ref


@pytest.mark.parametrize("class_, kind", [("virtualization", "vm"), ("container", "node")])
def test_nothing_under_a_container_of_another_class_is_refused_with_the_way_to_read_use(run, meta, estate, class_,
                                                                                       kind):
    ref = _storage(run, estate)
    estate.items({"subsystem": kind, "class": class_, "container": {"item_id": "st-1"}})
    outcome = run("list_objects", {"scope": {"class": class_, "kind": kind, "container_ref": ref}}, sentence=USING)
    assert outcome.refusal_code == "unsupported"
    assert f"relations from {ref}" in outcome.refusal.detail["next_step"]
    assert "cannot show which of them use it" in outcome.refusal.message
    # counted alone, the same
    estate.ng.add("POST", "architecture/items",
                  body={"subject": {"subsystem": kind, "class": class_, "container": {"item_id": "st-1"}},
                        "count": True}, response={"count": 0})
    counted = run("list_objects", {"scope": {"class": class_, "kind": kind, "container_ref": ref}, "count_only": True},
                  sentence=USING)
    assert counted.refusal_code == "unsupported"


def test_nothing_under_a_container_of_the_same_class_is_an_empty_answer(run, meta, estate):
    estate.search("cl-a", estate.row("c-1", "cl-a", "vmware", "cluster"))
    ref = run("search_objects", {"query": "cl-a"}, sentence="VMs in cluster cl-a").answer.refs_out.object_refs[0].ref
    estate.items({"subsystem": "vm", "hw_type": "vmware", "container": {"item_id": "c-1"}})
    estate.count({"subsystem": "vm", "hw_type": "vmware", "class": "virtualization"}, 5)
    outcome = run("list_objects", {"scope": {"platform": "vmware", "kind": "vm", "container_ref": ref}},
                  sentence="VMs in cluster cl-a")
    assert outcome.answer is not None and outcome.answer.summary["count"] == 0


@pytest.mark.parametrize("scope", [
    {"class": "storage", "platform": "eseries", "kind": "datastore"},
    {"class": "storage", "kind": "datastore"},
])
def test_a_refusal_under_a_container_keeps_it_and_names_the_relations(run, meta, estate, scope):
    ref = _storage(run, estate)
    outcome = run("list_objects", {"scope": {**scope, "container_ref": ref}},
                  sentence='Show me datastores using storage "SIM - eseries"')
    assert outcome.refusal_code == "unknown_scope_value"
    assert outcome.refusal.detail["container_ref"] == ref
    assert f"relations from {ref}" in outcome.refusal.detail["next_step"]


def _word(word: str, as_: str, **fields) -> ScopeWord:
    return ScopeWord(word=word, as_=as_, label=word, class_=fields.get("class_"),
                     platforms=fields.get("platforms", ()), kind=fields.get("kind"))


KUBERNETES = ScopeAsk(words=(_word("kubernetes", "platform", class_="container", platforms=("kubernetes",)),
                             _word("clusters", "kind", platforms=("kubernetes", "vmware"), kind="cluster")))
STORAGE = ScopeAsk(words=(_word("storage", "class", class_="storage", platforms=("eseries", "netapp")),
                          _word("datastores", "kind", platforms=("vmware",), kind="datastore")), anchors=("o_1",))


def test_the_words_said_that_a_call_dropped_after_a_refusal_are_named():
    # XBOT-026: the put-right scope carried the platform; the next call left it out
    assert dropped_words({"kind": "k8s_cluster"}, {"kind": "cluster"}, KUBERNETES,
                         put_right={"platform": "kubernetes", "kind": "cluster"}) == {"platform": "kubernetes"}
    assert dropped_words({"kind": "k8s_cluster"}, {"platform": "kubernetes", "kind": "cluster"}, KUBERNETES,
                         put_right={"platform": "kubernetes", "kind": "cluster"}) == {}
    # XBOT-021: the container the person named is dropped, the class may change with the platform
    refused = {"class": "storage", "platform": "eseries", "kind": "datastore", "container_ref": "o_1"}
    assert dropped_words(refused, {"platform": "vmware", "kind": "datastore"}, STORAGE,
                         class_of={"vmware": "virtualization"}) == {"container_ref": "o_1"}
    assert dropped_words(refused, {"platform": "vmware", "kind": "datastore", "container_ref": "o_1"}, STORAGE,
                         class_of={"vmware": "virtualization"}) == {}
    # a word the model added on its own may go
    assert dropped_words({"platform": "vmware", "kind": "cluster"}, {"kind": "cluster"}, KUBERNETES) == {}
    assert dropped_words({"class": "storage", "kind": "pool"}, {"kind": "pool"}, STORAGE) == {"class": "storage"}


def test_rows_outside_what_was_said_are_named():
    grains = [("container", "kubernetes", "cluster"), ("virtualization", "vmware", "cluster"),
              ("virtualization", "nutanix", "cluster")]
    assert outside_ask(grains, KUBERNETES) == grains[1:]
    assert outside_ask(grains[:1], KUBERNETES) == []
    pools = ScopeAsk(words=(_word("storage", "class", class_="storage"), _word("pools", "kind", kind="pool")))
    assert outside_ask([("storage", "eseries", "pool"), ("virtualization", "nutanix", "storage_pool")], pools) == [
        ("virtualization", "nutanix", "storage_pool")]
    assert outside_ask(grains, ScopeAsk()) == []


def test_a_kind_of_the_same_key_on_the_containers_platform_is_never_offered_as_its_own(run, meta, estate):
    # review of 5 Oct: XenServer pools under an E-Series pool; E-Series labels its kind pool Pool too, and offering it
    # would read "NG does not keep objects of kind 'pool' ... Pool objects are of kind 'pool'"
    ref = _storage(run, estate)
    estate.items({"subsystem": "pool", "hw_type": "xenserver", "container": {"item_id": "st-1"}})
    outcome = run("list_objects", {"scope": {"platform": "xenserver", "kind": "pool", "container_ref": ref}},
                  sentence="pools in SIM - eseries")
    assert outcome.refusal_code == "unsupported", outcome.to_json()
    assert "kind 'pool' (Pool)" in outcome.refusal.message
    assert "NG labels Pool the objects of kind" not in outcome.refusal.message, outcome.refusal.message
