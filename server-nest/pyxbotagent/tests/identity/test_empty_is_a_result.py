"""An answer that says nothing is still stored as a result, with the same statement it says to the person, word
for word, naming things in words rather than by ref."""

from __future__ import annotations

import re

import pytest

from pyxbotagent.core import schemas

REF = re.compile(r"\b[osrmp]_\d+\b")


def backs_absence(store, ctx, answer):
    # checks the stored result an empty answer names: same statement, whole read, no ref inside it
    assert answer.empty is not None
    ref = answer.refs_out.result_ref
    assert ref is not None, f"{answer.tool} says nothing but names no result to rest on"
    result = store.get_result(ctx, ref)
    schemas.validate(result.to_json(), "result")
    assert result.empty == answer.empty and result.complete
    assert not REF.search(answer.empty.statement), answer.empty.statement
    return result


def _db01(run, estate):
    estate.architecture().search("db01", estate.found("id-1", "db01", "vmware", "vm"))
    return run("search_objects", {"query": "db01"}).answer.extras["candidates"][0]["ref"]


def test_a_word_no_measure_of_the_grain_has_is_an_absence_about_that_word(run, estate, store, ctx):
    ref = _db01(run, estate)
    answer = run("capabilities", {"object_ref": ref, "query": "latency"}).answer
    result = backs_absence(store, ctx, answer)
    assert answer.empty.statement == "NG's metadata offers no metric or property matching 'latency' for VMware VMs. This offer did not check stored values."
    assert "zero" in answer.empty.does_not_mean
    assert result.subject.object_refs == [ref]  # the absence is about the object it was asked for
    # the whole offer still stands beside it, so a measure under another name can be picked
    assert len(answer.extras["measures"]) == 4


def test_a_grain_without_measures_of_the_asked_kind_says_so_as_a_result(run, estate, store, ctx):
    estate.architecture().search("hv-app", estate.found("id-9", "hv-app", "hyperv", "vm"))
    estate.ng.add("GET", "architecture/class/virtualization/hw_type/hyperv/subsystem/vm/properties",
                  params={"typed": "true"}, response=[])
    ref = run("search_objects", {"query": "hv-app"}).answer.extras["candidates"][0]["ref"]
    answer = run("capabilities", {"object_ref": ref, "kind_of": "properties"}).answer
    backs_absence(store, ctx, answer)
    assert answer.empty.statement == "NG's metadata offers no properties for Hyper-V VMs. This offer did not check stored values."
    assert answer.extras["measures"] == []


def test_an_offer_that_found_measures_is_no_absence(run, estate, store, ctx):
    ref = _db01(run, estate)
    answer = run("capabilities", {"object_ref": ref, "kind_of": "metrics", "query": "cpu"}).answer
    assert answer.empty is None and answer.refs_out.result_ref is None
    assert [one["label"] for one in answer.extras["measures"]] == ["CPU utilization"]


def test_a_name_found_nowhere_is_a_result_with_the_search_statement(run, estate, store, ctx):
    estate.search("ghost").near("ghost")
    answer = run("search_objects", {"query": "ghost"}).answer
    result = backs_absence(store, ctx, answer)
    assert answer.empty.statement == "No object with this name was found in this installation."
    assert result.subject.object_refs == [] and answer.extras["candidates"] == []


def test_an_address_found_nowhere_is_a_result_with_its_statement(run, estate, store, ctx):
    estate.ng.add("GET", "architecture/search", params={"ip_op": "eq", "limit": 10, "ip": "10.1.2.3"},
                  response={"metadata": {"start": 0, "end": 9, "max": 0, "page": 0, "total": 0, "limit": 10},
                            "items": []})
    answer = run("find_by_address", {"value": "10.1.2.3"}).answer
    backs_absence(store, ctx, answer)
    assert answer.empty.does_not_mean == ["the address is unused"]


def test_an_empty_listing_and_an_empty_count_back_the_same_statement(run, estate, store, ctx):
    estate.architecture().ng.add("POST", "architecture/items",
                                 body={"subject": {"devices": True, "hw_type": "hyperv"}, "page": 1, "limit": 1000},
                                 response={"count": 0, "items": []})
    backs_absence(store, ctx, run("devices", {"platform": "hyperv"}).answer)


@pytest.mark.parametrize("target", ["object", "scope"])
@pytest.mark.parametrize("kind_of", ["metrics", "properties", "both"])
@pytest.mark.parametrize("query", [None, "firmware"])
def test_an_empty_metadata_offer_does_not_deny_stored_values(run, estate, store, ctx, target, kind_of, query):
    estate.architecture().search("hv-green", estate.found("id-green", "hv-green", "hyperv", "vm"))
    base = "architecture/class/virtualization/hw_type/hyperv/subsystem/vm"
    estate.ng.add("GET", f"{base}/properties", params={"typed": "true"}, response=[])
    estate.ng.add("GET", f"{base}/metrics", response=[])
    ref = run("search_objects", {"query": "hv-green"}).answer.extras["candidates"][0]["ref"]
    subject = {"object_ref": ref} if target == "object" else {"scope": {"platform": "hyperv", "kind": "vm"}}
    args = {**subject, "kind_of": kind_of, **({"query": query} if query else {})}
    answer = run("capabilities", args).answer
    result = backs_absence(store, ctx, answer)
    assert "metadata" in answer.empty.statement
    assert "This offer did not check stored values." in answer.empty.statement
    if query:
        assert repr(query) in answer.empty.statement
    assert "no stored values" in answer.empty.does_not_mean
    assert "zero" in answer.empty.does_not_mean
    assert result.recipe.args == args
    assert answer.summary["offered"] == 0 and answer.extras["measures"] == []
    assert bool(answer.summary.get("stored_properties_unchecked")) is (kind_of != "metrics")
    assert result.summary.get("stored_properties_unchecked") == answer.summary.get("stored_properties_unchecked")
    assert not any("NG records no" in note for note in answer.notes)
    if target == "object":
        assert result.subject.object_refs == [ref]
    else:
        assert result.subject.scope == subject["scope"]


@pytest.mark.parametrize("target", ["object", "scope"])
@pytest.mark.parametrize("kind_of", ["metrics", "properties"])
def test_failed_capability_metadata_is_a_failure_without_an_absence(run, estate, target, kind_of):
    estate.architecture().search("hv-green", estate.found("id-green", "hv-green", "hyperv", "vm"))
    base = "architecture/class/virtualization/hw_type/hyperv/subsystem/vm"
    estate.ng.add("GET", f"{base}/metrics", **({"error": {"status": 503}} if kind_of == "metrics"
                                               else {"response": []}))
    estate.ng.add("GET", f"{base}/properties", params={"typed": "true"}, error={"status": 503})
    ref = run("search_objects", {"query": "hv-green"}).answer.extras["candidates"][0]["ref"]
    subject = {"object_ref": ref} if target == "object" else {"scope": {"platform": "hyperv", "kind": "vm"}}
    outcome = run("capabilities", {**subject, "kind_of": kind_of, "query": "firmware"})
    assert not outcome.ok and outcome.answer is None
    assert outcome.refusal.code == "ng_error"
    assert outcome.refusal.detail["final_for_this_turn"] is True



def test_an_unpicked_candidate_with_no_candidate_offer_group_does_not_request_stored_values(run, estate, store, ctx):
    estate.architecture().search("hv-green", estate.found("id-green", "hv-green", "hyperv", "vm"))
    base = "architecture/class/virtualization/hw_type/hyperv/subsystem/vm"
    estate.ng.add("GET", f"{base}/properties", params={"typed": "true"}, response=[])
    ref = run("search_objects", {"query": "hv-green"}).answer.extras["candidates"][0]["ref"]
    obj = store.get_object_ref(ctx, ref).model_copy(update={"status": "candidate", "candidates_found": 2})
    store.put_object_ref(ctx, obj)
    answer = run("capabilities", {"object_ref": ref, "kind_of": "properties"}).answer
    assert answer.empty is not None
    assert not answer.summary.get("candidate_of")  # only one usable offer is held; identity remains unresolved
    assert not answer.summary.get("stored_properties_unchecked")
    assert not store.get_result(ctx, answer.refs_out.result_ref).summary.get("stored_properties_unchecked")



@pytest.mark.parametrize("target", ["object", "scope"])
@pytest.mark.parametrize("query,kind_of,expected", [("firmware", "both", True),
    ("cpu", "both", False), ("firmware", "metrics", False)])
def test_unrelated_metrics_do_not_hide_an_empty_property_dictionary(run, estate, store, ctx, target, query,
                                                                   kind_of, expected):
    estate.architecture().search("hv-green", estate.found("id-green", "hv-green", "hyperv", "vm"))
    base = "architecture/class/virtualization/hw_type/hyperv/subsystem/vm"
    estate.ng.add("GET", f"{base}/properties", params={"typed": "true"}, response=[])
    estate.ng.add("GET", f"{base}/metrics", response=[
        {"metric": "cpu_busy", "label": "CPU busy", "shortcut": "CPU", "unit": "%"}])
    ref = run("search_objects", {"query": "hv-green"}).answer.extras["candidates"][0]["ref"]
    subject = {"object_ref": ref} if target == "object" else {"scope": {"platform": "hyperv", "kind": "vm"}}
    answer = run("capabilities", {**subject, "kind_of": kind_of, "query": query}).answer
    assert answer.summary["metrics"] == 1
    assert answer.summary["properties"] == 0
    assert bool(answer.summary.get("stored_properties_unchecked")) is expected
    if expected:
        assert store.get_result(ctx, answer.refs_out.result_ref).summary["stored_properties_unchecked"]
        assert any("read_properties" in note for note in answer.notes)
