"""An empty name lookup remains part of the request, even if later reads succeed elsewhere."""

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.tools import identity

import pytest


def compose(*claims):
    return tool_calls(("compose_answer", {"claims": list(claims), "language": "en"}))


def passed(message, kind):
    return [one for one in message["claims"] if one["kind"] == kind and one["verification"]["passed"]]


def test_a_count_of_other_objects_never_replaces_a_missing_host(ask, estate, tools):
    tools.tool("list_objects")(identity.list_objects)
    estate.near("vmehost4")
    estate.ng.add("POST", "architecture/items",
                  body={"subject": {"hw_type": "vmware", "subsystem": "vm"}, "count": True},
                  response={"count": 3})
    message, _ = ask("How many VMs are running on host vmehost4?", [
        tool_calls(("search_objects", {"query": "vmehost4"})),
        tool_calls(("list_objects", {"scope": {"platform": "vmware", "kind": "vm"}, "count_only": True})),
        compose({"kind": "count", "result_refs": ["r_2"]}),
    ])
    assert not passed(message, "count")
    assert passed(message, "absence")
    assert "vmehost4" in passed(message, "absence")[0]["text"]


def test_unrelated_hosts_are_not_offered_as_a_choice_for_the_missing_name(ask, estate):
    estate.near("vmehost4")
    estate.search("esx", estate.row("h-1", "esx01.lab.local", "vmware", "esxi"),
                  estate.row("h-2", "esx02.lab.local", "vmware", "esxi"))
    message, _ = ask("How many VMs are running on host vmehost4?", [
        tool_calls(("search_objects", {"query": "vmehost4"})),
        tool_calls(("search_objects", {"query": "esx"})),
        compose({"kind": "question", "result_refs": ["r_2"], "question": {
            "text": "Which host?", "why": "ambiguous_object", "allow_free_text": True,
            "options": [{"object_ref": "o_1"}, {"object_ref": "o_2"}]}}),
    ])
    assert not passed(message, "question")
    assert passed(message, "absence")


def test_a_found_second_name_is_answered_beside_the_missing_first(ask, estate):
    estate.near("vmehost4")
    estate.search("app01", estate.row("vm-1", "app01", "vmware", "vm"))
    message, _ = ask("Do vmehost4 and app01 exist?", [
        tool_calls(("search_objects", {"query": "vmehost4"})),
        tool_calls(("search_objects", {"query": "app01"})),
        compose({"kind": "existence", "result_refs": ["r_2"], "row": {"position": 0}}),
    ])
    assert passed(message, "existence")
    assert passed(message, "absence")
    assert message["claims"][0]["kind"] == "absence"


def test_a_model_invented_search_name_does_not_bind_the_question(ask, estate):
    estate.near("vmehost4")
    estate.search("app01", estate.row("vm-1", "app01", "vmware", "vm"))
    message, _ = ask("Does app01 exist?", [
        tool_calls(("search_objects", {"query": "vmehost4"})),
        tool_calls(("search_objects", {"query": "app01"})),
        compose({"kind": "existence", "result_refs": ["r_2"], "row": {"position": 0}}),
    ])
    assert passed(message, "existence")
    assert not passed(message, "absence")


def test_a_near_name_remains_a_question_not_an_automatic_substitution(ask, estate):
    estate.near("vmehost04", estate.row("h-1", "vmehost4", "vmware", "esxi"))
    message, _ = ask("Does vmehost04 exist?", [
        tool_calls(("search_objects", {"query": "vmehost04"})),
        compose({"kind": "absence", "result_refs": ["r_1"]}),
    ])
    assert passed(message, "absence") and passed(message, "question")
    assert "vmehost4" in str(passed(message, "question")[0])


def test_a_tag_of_the_same_name_cannot_replace_an_explicitly_named_host(ask, estate, store, ctx):
    estate.near("vmehost4")
    estate.ng.add("GET", "tags", response=[{"tag_id": "t-1", "label": "vmehost4"}])
    estate.ng.add("GET", "tags/t-1/items", response={"items": [
        estate.row("vm-1", "app01", "vmware", "vm"), estate.row("vm-2", "app02", "vmware", "vm")]})
    message, _ = ask("How many VMs are running on ESXi vmehost4?", [
        tool_calls(("search_objects", {"query": "vmehost4"})),
        tool_calls(("tags", {"op": "items", "tag": "vmehost4"})),
        compose({"kind": "count", "result_refs": ["r_2"]}),
    ])
    assert store.get_result(ctx, "r_1").summary["name_is_object"] is True
    assert passed(message, "absence") and not passed(message, "count")


def test_review_independent_count(ask, estate, tools):
    tools.tool("list_objects")(identity.list_objects)
    estate.near("missing01")
    estate.ng.add("POST", "architecture/items",
                  body={"subject": {"hw_type": "vmware", "subsystem": "datastore"}, "count": True},
                  response={"count": 3})
    message, _ = ask("Does missing01 exist, and how many datastores are there?", [
        tool_calls(("search_objects", {"query": "missing01"})),
        tool_calls(("list_objects", {"scope": {"platform": "vmware", "kind": "datastore"}, "count_only": True})),
        compose({"kind": "count", "result_refs": ["r_2"]}),
    ])
    counts = passed(message, "count")
    assert counts, "The independent datastore count was requested and must not disappear."
    assert counts[0]["count"] == 3
    assert passed(message, "absence")


def test_review_second_pass_repair_keeps_each_verified_scope(ask, estate, tools):
    tools.tool("list_objects")(identity.list_objects)
    for kind, count in (("vm", 3), ("datastore", 16)):
        estate.ng.add("POST", "architecture/items",
                      body={"subject": {"hw_type": "vmware", "subsystem": kind}, "count": True},
                      response={"count": count})
    message, model = ask("How many VMs and datastores are there?", [
        tool_calls(("list_objects", {"scope": {"platform": "vmware", "kind": "vm"}, "count_only": True})),
        tool_calls(("list_objects", {"scope": {"platform": "vmware", "kind": "datastore"}, "count_only": True})),
        compose({"kind": "count", "result_refs": ["r_1"]}, {"kind": "count", "result_refs": ["r_90"]}),
        compose({"kind": "count", "result_refs": ["r_2"]}),
    ])
    assert len(model.requests) == 4
    assert any(claim["count"] == 3 and "r_1" in claim["source"]["result_refs"]
               for claim in passed(message, "count")), \
        "The verified VM count cannot be replaced by the datastore count."


@pytest.mark.parametrize("sentence,want_count", [
    ("How many VMs are running on host missing01?", False),
    ("Does host missing01 exist, and how many VMs are running on it?", False),
    ("Find host missing01; show its VMs.", False),
    ("Does host missing01 exist, and how many VMs are running on that host?", False),
    ("Find host missing01; how many VMs run there?", False),
    ("Find host missing01; show VMs on this host.", False),
    ("Does host missing01 exist? How many VMs run on it?", False),
    ("Does host missing01 exist, and how many VMs are there in total?", True),
    ("Find host missing01; show all VMs in the installation.", True),
    ("How many VMs run on host missing01; how many VMs are there in total?", True),
], ids=["same-clause", "on-it", "its-vms", "that-host", "there", "this-host", "question-mark",
        "independent-total", "explicit-installation", "same-kind-independent-total"])
def test_review_second_pass_missing_host_binding(ask, estate, tools, sentence, want_count):
    tools.tool("list_objects")(identity.list_objects)
    estate.near("missing01")
    estate.ng.add("POST", "architecture/items",
                  body={"subject": {"hw_type": "vmware", "subsystem": "vm"}, "count": True},
                  response={"count": 3})
    message, _ = ask(sentence, [
        tool_calls(("search_objects", {"query": "missing01"})),
        tool_calls(("list_objects", {"scope": {"platform": "vmware", "kind": "vm"}, "count_only": True})),
        compose({"kind": "count", "result_refs": ["r_2"]}),
    ])
    counts = passed(message, "count")
    assert bool(counts) == want_count, [(claim["kind"], claim["text"]) for claim in message["claims"]]
    if want_count:
        assert counts[0]["count"] == 3
    assert passed(message, "absence")


@pytest.mark.parametrize("sentence,queries,wanted", [
    ("Does s2d03-vol3 exist?", ("s2d03-vol3", "s2d03", "vol3"), (0,)),
    ("Does s2d03-vol3 exist?", ("vol3", "s2d03", "s2d03-vol3"), (2,)),
    ("Does S2D03-VOL3 exist?", ("s2d03-vol3", "s2d03", "vol3"), (0,)),
    ("Do s2d03-vol3 and s2d03 exist?", ("s2d03-vol3", "s2d03", "vol3"), (0, 1)),
    ("Do vol3 and s2d03-vol3 exist?", ("s2d03-vol3", "s2d03", "vol3"), (0, 2)),
    ("Do s2d03-vol3, s2d03 and vol3 exist?", ("s2d03-vol3", "s2d03", "vol3"), (0, 1, 2)),
    ("Do s2d03-vol3 and s2d03-vol4 exist?",
     ("s2d03-vol3", "s2d03-vol4", "s2d03", "vol3", "vol4"), (0, 1)),
    ("Does Archive Pool exist?", ("Archive Pool", "Archive", "Pool"), (0,)),
    ("Do Archive Pool and Pool exist?", ("Archive Pool", "Archive", "Pool"), (0, 2)),
], ids=["whole-name", "fragments-first", "case-insensitive", "independent-prefix", "independent-suffix",
        "all-independent", "shared-prefix", "spaced-name", "independent-spaced-part"])
@pytest.mark.parametrize("draft_fragments", [False, True], ids=["automatic-absence", "model-drafted-absence"])
def test_name_fragments_are_not_additional_missing_subjects(ask, estate, sentence, queries, wanted,
                                                          draft_fragments):
    for query in queries:
        estate.near(query)
        for token in query.split():
            estate.ng.add("GET", "architecture/search",
                          params={"search": token, "name_op": "contains", "limit": identity.SEARCH_READ},
                          response={"items": [], "metadata": {
                              "total": 0, "limit": identity.SEARCH_READ,
                              "name_filter": {"version": 1, "op": "contains", "value": token}}})
    drafts = range(len(queries)) if draft_fragments else wanted[:1]
    message, _ = ask(sentence, [
        *(tool_calls(("search_objects", {"query": query})) for query in queries),
        compose(*({"kind": "absence", "result_refs": [f"r_{index + 1}"]} for index in drafts)),
    ])
    absences = passed(message, "absence")
    assert len(absences) == len(wanted), [one["text"] for one in absences]
    assert {ref for one in absences for ref in one["source"]["result_refs"]} == {
        f"r_{index + 1}" for index in wanted}


def test_empty_fragments_of_a_found_name_do_not_create_missing_subjects(ask, estate):
    estate.search("s2d03-vol3", estate.row("vol-1", "s2d03-vol3", "eseries", "volume"))
    estate.near("s2d03")
    estate.near("vol3")
    message, _ = ask("Does s2d03-vol3 exist?", [
        tool_calls(("search_objects", {"query": "s2d03-vol3"})),
        tool_calls(("search_objects", {"query": "s2d03"})),
        tool_calls(("search_objects", {"query": "vol3"})),
        compose({"kind": "existence", "result_refs": ["r_1"], "row": {"position": 0}}),
    ])
    assert passed(message, "existence")
    assert not passed(message, "absence")
