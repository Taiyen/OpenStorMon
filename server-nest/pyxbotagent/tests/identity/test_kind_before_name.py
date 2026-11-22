"""A kind the person wrote right before a name (e.g. "cluster Production") says which objects wearing that name are
candidates at all; objects of another kind sharing the name are left out, never joined into one scope."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.core import schemas
from pyxbotagent.testing import StaticCatalog, tool_ctx
from pyxbotagent.tools import identity
from pyxbotagent.tools.registry import call_tool
from pyxbotagent.testing.ng_rows import search_parents

CLASS_OF = {"vmware": "virtualization", "compellent": "storage", "nimble": "storage", "power": "virtualization"}
CATALOG = StaticCatalog(kind_words={"datastores": [("vmware", "datastore")]})


def _row(item_id: str, name: str, platform: str, kind: str, *, parent: str | None = None,
         parent_id: str | None = None, parent_kind: str | None = None) -> dict[str, Any]:
    return {"item_id": item_id, "label": name, "hw_type": platform, "class": CLASS_OF[platform], "subsystem": kind,
            **search_parents(parent, parent_id, kind=parent_kind)}


def _search(fake_ng, query: str, *rows: dict[str, Any]) -> None:
    fake_ng.add("GET", "architecture/search", params={"search": query, "limit": identity.SEARCH_READ},
                response={"metadata": {"start": 0, "end": 199, "max": max(len(rows) - 1, 0), "page": 0},
                          "items": list(rows)})


def _cluster(number: int) -> dict[str, Any]:
    return _row(f"vc{number}_cluster_domain-c101", "Production", "vmware", "cluster", parent="DC-Simulator",
                parent_id=f"vc{number}_datacenter-1", parent_kind="datacenter")


FOLDERS = [_row("cml-1_vf_7", "Production", "compellent", "volume_folder", parent="SIM - compellent",
                parent_id="cml-1", parent_kind="device"),
           _row("cml-2_vf_7", "Production", "compellent", "volume_folder", parent="SIM - compellent - 2",
                parent_id="cml-2", parent_kind="device"),
           _row("nmb-1_vf_3", "Production", "nimble", "volume_folder", parent="NIMBLE-AF40-PROD01",
                parent_id="nmb-1", parent_kind="device")]
# a name that only contains the word: never a candidate for the name as written
LONGER = _row("vc1_esxi_host-1", "esxi-01.production.lab.local", "vmware", "esxi", parent="DC-Simulator",
              parent_id="vc1_datacenter-1", parent_kind="datacenter")


@pytest.fixture
def run(ctx, store, fake_ng, clock):
    def call(name: str, args: dict[str, Any], *, sentence: str | None = None):
        outcome = call_tool(name, tool_ctx(call=ctx, sentence=sentence, catalog=CATALOG, clock=clock), store,
                            fake_ng, args)
        schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
        return outcome

    return call


def _statuses(answer) -> list[tuple[str, str]]:
    return [(one["kind"], one["status"]) for one in answer.extras["candidates"]]


# the same question asked four different ways
@pytest.mark.parametrize("sentence", [
    "Show datastores in cluster Production with less than 10 percent free space.",
    "Show datastores on cluster Production with less than 10 percent free space.",
    "Show datastores in cluster Production with less than 10 percent free sapce.",
    "Which datastores in cluster Production have less than 10 percent free space?",
])
def test_the_kind_written_before_the_name_leaves_only_objects_of_that_kind(run, fake_ng, store, ctx, sentence):
    _search(fake_ng, "Production", _cluster(1), *FOLDERS, _cluster(2), _cluster(3), LONGER)
    answer = run("search_objects", {"query": "Production"}, sentence=sentence).answer
    # three clusters of one name in three vCenters: still a choice, never one scope over all of them
    assert _statuses(answer) == [("cluster", "candidate")] * 3
    assert answer.summary["candidates_found"] == 3
    refs = [one["ref"] for one in answer.extras["candidates"]]
    assert {store.get_object_ref(ctx, ref).candidates_found for ref in refs} == {3}
    assert answer.extras["same_name_groups"] == [{"name": "Production", "refs": refs}]
    assert answer.summary["kind_said"] == [{"name": "Production", "word": "cluster", "candidates": 3, "left_out": 3,
                                           "left_out_kinds": {"compellent volume_folder": 2,
                                                              "nimble volume_folder": 1}}]
    # the folders get no ref: nothing can offer them as an option for this sentence
    assert {one.kind for one in store.list_object_refs(ctx)} == {"cluster"}
    assert any(note.startswith("The person wrote 'cluster' right before 'Production'") for note in answer.notes)
    # the longer name is counted as a longer name, not as a left-out kind
    assert any(note.startswith("1 more objects have 'Production' inside a longer name") for note in answer.notes)
    # the words were read from the search, then what is above each cluster, in case the sentence placed one; the
    # list of classes is read after it, for the labels of the kept
    placed = [f"architecture/relations/vc{number}_cluster_domain-c101" for number in (1, 2, 3)]
    assert [path for _m, path, _p in fake_ng.requests] == ["architecture/search", *placed, "architecture/classes"]


def test_the_only_cluster_of_the_name_is_the_one_meant_without_a_question(run, fake_ng, store, ctx):
    _search(fake_ng, "Production", _cluster(1), *FOLDERS)
    answer = run("search_objects", {"query": "Production"},
                 sentence="Show datastores in cluster Production with less than 10 percent free space.").answer
    [candidate] = answer.extras["candidates"]
    assert (candidate["kind"], candidate["status"]) == ("cluster", "determined")
    ref = store.get_object_ref(ctx, candidate["ref"])
    assert (ref.candidates_found, ref.origin.phrase) == (1, "Production")


def test_a_kind_word_after_the_name_narrows_nothing(run, fake_ng):
    # 'Production datastores' are the datastores in Production, not datastores named Production
    _search(fake_ng, "Production", _cluster(1), *FOLDERS)
    answer = run("search_objects", {"query": "Production"},
                 sentence="Show the Production datastores with less than 10 percent free space.").answer
    assert sorted(kind for kind, _status in _statuses(answer)) == ["cluster"] + ["volume_folder"] * 3
    assert {status for _kind, status in _statuses(answer)} == {"candidate"}
    assert "kind_said" not in answer.summary


def test_a_kind_word_naming_none_of_the_matches_narrows_nothing(run, fake_ng):
    # the person may call an object loosely; a kind none of them is never empties the choice
    _search(fake_ng, "Production", _cluster(1), *FOLDERS)
    answer = run("search_objects", {"query": "Production"}, sentence="Show the VMs in host Production.").answer
    assert len(answer.extras["candidates"]) == 4
    assert "kind_said" not in answer.summary


def test_a_kind_word_elsewhere_in_the_sentence_narrows_nothing_by_itself(run, fake_ng):
    _search(fake_ng, "Production", _cluster(1), _cluster(2), *FOLDERS)
    answer = run("search_objects", {"query": "Production"},
                 sentence="Which cluster holds the datastores of Production?").answer
    assert "kind_said" not in answer.summary
    assert len(answer.extras["candidates"]) == 5


def test_an_object_and_its_second_view_stay_together_when_a_kind_narrows(run, fake_ng, store, ctx):
    # the ESXi VM row carries the VM's own id: it is the VM, so the VM kind keeps it too
    vm = _row("vm-6006", "app-006", "vmware", "vm", parent="DB-Tier", parent_id="rp-3", parent_kind="respool")
    view = _row("esx6_vm_vm-6006", "app-006", "vmware", "esxi_vm", parent="esxi-06", parent_id="esx6",
                parent_kind="esxi")
    lpar = _row("lp-1", "app-006", "power", "lpar", parent="p10", parent_id="p10-1", parent_kind="server")
    _search(fake_ng, "app-006", view, vm, lpar)
    answer = run("search_objects", {"query": "app-006"}, sentence="CPU of the VM app-006 over the last day?").answer
    assert sorted(_statuses(answer)) == [("esxi_vm", "determined"), ("vm", "determined")]
    assert answer.summary["candidates_found"] == 1
    assert answer.summary["kind_said"][0]["left_out_kinds"] == {"power lpar": 1}


def _metadata(fake_ng) -> None:
    fake_ng.add("GET", "architecture/classes",
                response=[{"class": "virtualization", "label": "Server", "active": True},
                          {"class": "storage", "label": "Storage", "active": True}])
    fake_ng.add("GET", "architecture/class/virtualization/hw_types",
                response=[{"hw_type": "vmware", "label": "VMware"}])
    fake_ng.add("GET", "architecture/class/storage/hw_types",
                response=[{"hw_type": "compellent", "label": "Compellent"}, {"hw_type": "nimble", "label": "Nimble"}])
    fake_ng.add("GET", "architecture/class/virtualization/hw_type/vmware/subsystems",
                response=[{"subsystem": "cluster", "label": "Cluster"},
                          {"subsystem": "datastore", "label": "Datastore"}])


def test_a_candidate_is_never_the_container_a_listing_is_read_under(run, fake_ng, store, ctx):
    _metadata(fake_ng)
    _search(fake_ng, "Production", _cluster(1), *FOLDERS, _cluster(2), _cluster(3))
    sentence = "Show datastores in cluster Production with less than 10 percent free space."
    clusters = [one["ref"] for one in run("search_objects", {"query": "Production"},
                                          sentence=sentence).answer.extras["candidates"]]
    outcome = run("list_objects", {"scope": {"platform": "vmware", "kind": "datastore", "container_ref": clusters[0]}},
                  sentence=sentence)
    assert outcome.refusal_code == "ambiguous_subject"
    # the question to ask offers the three clusters, never the folders the kind left out
    assert outcome.refusal.detail["object_refs"] == clusters
    assert "which one is meant has not been chosen yet" in outcome.refusal.message
    assert not any(path == "architecture/items" for _m, path, _p in fake_ng.requests)


def test_the_only_cluster_of_the_name_is_read_under_at_once(run, fake_ng):
    _metadata(fake_ng)
    _search(fake_ng, "Production", _cluster(1), *FOLDERS)
    sentence = "Show datastores in cluster Production with less than 10 percent free space."
    [cluster] = run("search_objects", {"query": "Production"}, sentence=sentence).answer.extras["candidates"]
    fake_ng.add("POST", "architecture/items",
                body={"subject": {"subsystem": "datastore", "container": {"item_id": "vc1_cluster_domain-c101"},
                                  "hw_type": "vmware"}, "page": 1, "limit": identity.ITEMS_PAGE},
                response={"count": 1, "items": [_row("ds-1", "ds-prod-01", "vmware", "datastore", parent="Production",
                                                     parent_id="vc1_cluster_domain-c101", parent_kind="cluster")]})
    answer = run("list_objects", {"scope": {"platform": "vmware", "kind": "datastore",
                                            "container_ref": cluster["ref"]}}, sentence=sentence).answer
    assert answer.summary["count"] == 1


def test_candidates_an_earlier_search_left_behind_are_not_offered_again(fake_ng, store, clock):
    from pyxbotagent.testing import chat_context

    _metadata(fake_ng)
    _search(fake_ng, "Production", _cluster(1), *FOLDERS, _cluster(2))

    def call(turn: int, name: str, args: dict[str, Any], sentence: str):
        tctx = tool_ctx(call=chat_context(turn_seq=turn), sentence=sentence, catalog=CATALOG, clock=clock)
        return call_tool(name, tctx, store, fake_ng, args)

    # the first sentence says no kind: all five are candidates of that turn
    first = call(1, "search_objects", {"query": "Production"}, "How much free space does Production have?").answer
    assert len(first.extras["candidates"]) == 5
    # the next one says cluster: the two clusters are found again, the folders stay behind as candidates of turn 1
    sentence = "Show datastores in cluster Production with less than 10 percent free space."
    clusters = [one["ref"] for one in call(2, "search_objects", {"query": "Production"},
                                           sentence).answer.extras["candidates"]]
    assert len(clusters) == 2
    refused = call(2, "list_objects", {"scope": {"platform": "vmware", "kind": "datastore",
                                                 "container_ref": clusters[1]}}, sentence)
    assert refused.refusal.code == "ambiguous_subject"
    assert refused.refusal.detail["object_refs"] == [clusters[1], clusters[0]]
