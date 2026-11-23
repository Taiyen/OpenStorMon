"""The identity and scope tools: search_objects, list_objects, capabilities, platforms and devices."""

from __future__ import annotations

from pyxbotagent.catalog import DAY_MS
from pyxbotagent.core.refs import Origin
from pyxbotagent.tools.identity import UNKNOWN_WORD_SAYS

APP01 = "What is the CPU of app01?"


def _app01_twice(estate):
    return estate.search("app01",
                         estate.found("id-a", "app01", "vmware", "vm", parent="esx01", parent_id="id-h1"),
                         estate.found("id-b", "APP01", "hyperv", "vm", parent="hv01", parent_id="id-h2"))


def _veeam_jobs(estate, count: int, platform: str = "veeam"):
    rows = [{"item_id": f"id-{platform}-{n}", "label": f"job-{n:02d}", "hw_type": platform, "subsystem": "job",
             "parent": "vbr01"} for n in range(1, count + 1)]
    estate.ng.add("POST", "architecture/items",
                  body={"subject": {"subsystem": "job", "hw_type": platform}, "page": 1, "limit": 1000},
                  response={"count": count, "page": 1, "limit": 1000, "items": rows})
    return rows


def _sibling_jobs(estate, count: int) -> None:
    """NG's count of the jobs on veeambr, the family sibling a veeam listing leaves out."""
    estate.ng.add("POST", "architecture/items", body={"subject": {"subsystem": "job", "hw_type": "veeambr"},
                                                      "count": True}, response={"count": count})


def test_one_unfiltered_match_is_determined_without_reading_metadata(run, estate, store, ctx):
    estate.search("db01", estate.found("id-1", "db01", "vmware", "vm"))
    outcome = run("search_objects", {"query": "db01"}, sentence="How busy is db01?")
    [candidate] = outcome.answer.extras["candidates"]
    assert candidate["status"] == "determined"
    ref = store.get_object_ref(ctx, candidate["ref"])
    assert (ref.item_id, ref.candidates_found, ref.origin.how, ref.origin.phrase) == ("id-1", 1, "named", "db01")
    # the status comes from the search alone; NG's list of classes is read after it, for the labels of what was kept
    assert estate.paths() == ["architecture/search", "architecture/classes"]


def test_the_scope_narrows_the_listing_never_the_status(run, estate, store, ctx):
    _app01_twice(estate.architecture())
    outcome = run("search_objects", {"query": "app01", "scope": {"platform": "vmware", "kind": "vm"}}, sentence=APP01)
    [candidate] = outcome.answer.extras["candidates"]
    assert (candidate["platform"], candidate["status"]) == ("vmware", "candidate")
    assert store.get_object_ref(ctx, candidate["ref"]).candidates_found == 2
    assert outcome.answer.narrowed.to_json() == {"by": "scope", "asked": 2, "outside": 1}


def test_a_word_the_user_wrote_singles_out_one_same_named_candidate(run, estate, store, ctx):
    _app01_twice(estate)
    plain = run("search_objects", {"query": "app01"}, sentence=APP01)
    candidates = plain.answer.extras["candidates"]
    assert [one["status"] for one in candidates] == ["candidate", "candidate"]
    assert plain.answer.extras["same_name_groups"] == [{"name": "app01", "refs": [one["ref"] for one in candidates]}]

    said = run("search_objects", {"query": "app01"}, sentence="What is the CPU of app01 on Hyper-V?")
    statuses = {one["platform"]: (one["ref"], one["status"]) for one in said.answer.extras["candidates"]}
    assert statuses == {"vmware": (candidates[0]["ref"], "candidate"), "hyperv": (candidates[1]["ref"], "determined")}
    assert store.get_object_ref(ctx, candidates[1]["ref"]).origin.matched_words == ["hyper-v"]


def test_the_name_as_written_beats_longer_names(run, estate):
    estate.search("app02", estate.found("id-2", "app02", "vmware", "vm"),
                  estate.found("id-3", "app02-test", "vmware", "vm"))
    outcome = run("search_objects", {"query": "app02"})
    [candidate] = outcome.answer.extras["candidates"]
    assert (candidate["name"], candidate["status"]) == ("app02", "determined")
    assert any("longer name" in note for note in outcome.answer.notes)


def test_nothing_found_says_what_that_does_not_mean(run, estate):
    estate.search("ghost").near("ghost")
    outcome = run("search_objects", {"query": "ghost"})
    assert outcome.answer.extras == {"candidates": [], "same_name_groups": []}
    assert outcome.answer.empty.does_not_mean == ["the object does not exist"]


def test_measures_ride_along_only_when_asked(run, estate):
    estate.architecture().search("db01", estate.found("id-1", "db01", "vmware", "vm"))
    bare = run("search_objects", {"query": "db01"})
    assert "measures" not in bare.answer.extras["candidates"][0]
    rich = run("search_objects", {"query": "db01", "include_capabilities": True})
    measures = rich.answer.extras["candidates"][0]["measures"]
    assert [one["label"] for one in measures] == ["Memory used", "CPU utilization", "Disk read"]  # the default first
    assert [one.ref for one in rich.answer.refs_out.measure_refs] == [one["ref"] for one in measures]


def test_a_confirmed_ref_is_never_lowered_by_a_new_search(run, estate, store, ctx):
    _app01_twice(estate)
    first = run("search_objects", {"query": "app01"}, sentence=APP01)
    picked = first.answer.extras["candidates"][0]["ref"]
    held = store.get_object_ref(ctx, picked)
    store.put_object_ref(ctx, held.model_copy(update={"status": "confirmed",
                                                      "origin": Origin(turn_seq=1, how="picked")}))
    again = run("search_objects", {"query": "app01"}, sentence=APP01)
    assert [(one["ref"], one["status"]) for one in again.answer.extras["candidates"]] == [
        (picked, "confirmed"), (first.answer.extras["candidates"][1]["ref"], "candidate")]


def test_a_listing_keeps_the_whole_set_and_answers_one_page(run, estate, store, ctx):
    rows = _veeam_jobs(estate.architecture(), 25)
    _sibling_jobs(estate, 4)
    answer = run("list_objects", {"scope": {"platform": "veeam", "kind": "job"}}).answer
    assert (answer.page.rows_in_page, answer.page.rows_in_selection, answer.page.next_offset) == (20, 25, 20)
    assert not answer.page.whole_selection_in_this_answer
    selection = store.get_selection(ctx, answer.refs_out.selection_ref)
    assert selection.item_ids == [row["item_id"] for row in rows]
    assert (selection.complete, selection.total_count, selection.result_ref) == (True, 25, answer.refs_out.result_ref)
    assert len(store.read_result_data(ctx, answer.refs_out.result_ref)) == 25
    assert answer.extras == {"count": 25, "count_only": False}
    assert [one.platform for one in answer.also_platforms] == ["veeambr"]
    first = store.get_object_ref(ctx, answer.rows[0]["ref"])
    assert (first.status, first.origin.how, first.class_) == ("determined", "listed", "backup")


def test_an_unknown_platform_word_is_refused_with_catalog_suggestions(run, estate):
    estate.architecture()
    outcome = run("list_objects", {"scope": {"platform": "vsphere", "kind": "vm"}})
    assert outcome.refusal_code == "unknown_scope_value"
    assert UNKNOWN_WORD_SAYS in outcome.refusal.message
    assert [one["platform"] for one in outcome.refusal.detail["platforms_like"]] == ["vmware"]
    assert "architecture/items" not in estate.paths("POST")


def test_a_kind_the_platform_does_not_record_is_refused_before_listing(run, estate):
    estate.architecture()
    outcome = run("list_objects", {"scope": {"platform": "veeam", "kind": "vm"}})
    assert outcome.refusal_code == "unknown_scope_value"
    assert outcome.refusal.detail["platform_kinds"] == ["job"]
    assert outcome.refusal.detail["kind_platforms"] == ["hyperv", "vmware"]


def test_a_count_of_zero_carries_the_meaning_of_an_empty_listing(run, estate, store, ctx):
    estate.architecture().ng.add("POST", "architecture/items", body={"subject": {"subsystem": "vm"}, "count": True},
                                 response={"count": 0})
    answer = run("list_objects", {"scope": {"kind": "vm"}, "count_only": True}).answer
    assert answer.extras == {"count": 0, "count_only": True}
    assert answer.page.count_only and answer.page.rows_in_page == 0
    assert answer.empty.statement == "No object was returned for this request."
    assert answer.refs_out.selection_ref is None
    assert store.get_result(ctx, answer.refs_out.result_ref).summary == {
        "count": 0, "count_only": True, "row_kind": "object",
        "rows_are": "monitored objects, counted by NG without reading them"}
    assert [one.platform for one in answer.coverage.platforms] == ["hyperv", "vmware"]


def test_objects_listed_by_name_keep_the_status_their_name_earns(run, estate, store, ctx):
    _app01_twice(estate.architecture())
    estate.ng.add("POST", "architecture/items",
                  body={"subject": {"subsystem": "vm", "names": ["app01"], "hw_type": "vmware"}, "page": 1,
                        "limit": 1000},
                  response={"count": 1, "page": 1, "limit": 1000, "items": [
                      {"item_id": "id-a", "label": "app01", "hw_type": "vmware", "subsystem": "vm", "parent": "vc01"}]})
    answer = run("list_objects", {"scope": {"platform": "vmware", "kind": "vm"}, "names": ["app01"]},
                 sentence=APP01).answer
    ref = store.get_object_ref(ctx, answer.rows[0]["ref"])
    assert (ref.status, ref.candidates_found, ref.origin.how) == ("candidate", 2, "named")


def test_a_plain_listing_never_makes_a_name_the_user_wrote_determined(run, estate, store, ctx):
    # two objects are named app01; the model lists VMware VMs although the sentence names no platform
    _app01_twice(estate.architecture())
    estate.ng.add("POST", "architecture/items",
                  body={"subject": {"subsystem": "vm", "hw_type": "vmware"}, "page": 1, "limit": 1000},
                  response={"count": 2, "page": 1, "limit": 1000, "items": [
                      {"item_id": "id-a", "label": "app01", "hw_type": "vmware", "subsystem": "vm", "parent": "vc01"},
                      {"item_id": "id-w", "label": "web01", "hw_type": "vmware", "subsystem": "vm", "parent": "vc01"}]})
    answer = run("list_objects", {"scope": {"platform": "vmware", "kind": "vm"}}, sentence=APP01).answer
    app01, web01 = (store.get_object_ref(ctx, row["ref"]) for row in answer.rows)
    assert (app01.status, app01.candidates_found, app01.origin.how) == ("candidate", 2, "named")
    assert (web01.status, web01.origin.how) == ("determined", "listed")


def test_ng_metadata_comes_from_the_shared_cache_once_a_day(run, estate, clock):
    _veeam_jobs(estate.architecture(), 2)
    _sibling_jobs(estate, 4)
    run("list_objects", {"scope": {"platform": "veeam", "kind": "job"}})
    run("list_objects", {"scope": {"platform": "veeam", "kind": "job"}})
    assert estate.paths().count("architecture/classes") == 1
    assert "architecture/class/database/hw_types" not in estate.paths()  # a class nobody uses
    clock.advance(DAY_MS)
    run("list_objects", {"scope": {"platform": "veeam", "kind": "job"}})
    assert estate.paths().count("architecture/classes") == 2


def test_capabilities_offers_refs_narrows_by_word_and_keeps_its_refs(run, estate, store, ctx, metadata_cache):
    estate.architecture().search("db01", estate.found("id-1", "db01", "vmware", "vm"))
    ref = run("search_objects", {"query": "db01"}).answer.extras["candidates"][0]["ref"]
    whole = run("capabilities", {"object_ref": ref}).answer
    offered = {one["label"]: one for one in whole.extras["measures"]}
    assert [(one["label"], one["measure_kind"]) for one in whole.extras["measures"]] == [
        ("Memory used", "metric"), ("CPU utilization", "metric"), ("Disk read", "metric"),
        ("Power state", "property")]
    assert whole.extras["grain"] == {"class": "virtualization", "platform": "vmware", "kind": "vm"}
    [cpu] = run("capabilities", {"object_ref": ref, "kind_of": "metrics", "query": "cpu"}).answer.extras["measures"]
    assert cpu["ref"] == offered["CPU utilization"]["ref"]
    measure = store.get_measure_ref(ctx, cpu["ref"])
    assert (measure.key, measure.source, measure.grain.platform) == ("cpu_util", "ng-metadata", "vmware")
    assert metadata_cache.keys() == [measure.ng_metadata_version]  # the version of the cache it was read from


def test_platforms_lists_the_vocabulary_and_what_an_unknown_word_means(run, estate):
    estate.architecture()
    everything = run("platforms", {}).answer
    rows = everything.extras["platforms"]
    assert [row["platform"] for row in rows] == ["veeam", "veeambr", "hyperv", "vmware"]
    assert rows[0] == {"platform": "veeam", "name": "Veeam", "class": "backup", "kinds": ["job"], "family": "veeam"}
    assert everything.extras["families"] == ["veeam"]
    assert [row["platform"] for row in run("platforms", {"query": "Hyper-V"}).answer.extras["platforms"]] == ["hyperv"]
    unknown = run("platforms", {"query": "mainframe"}).answer
    assert unknown.extras["platforms"] == []
    assert any(UNKNOWN_WORD_SAYS in note for note in unknown.notes)


def test_devices_are_narrowed_by_ng_and_an_empty_answer_says_what_it_means(run, estate):
    # NG narrows its device listing to the class or platform asked; nothing is filtered here
    vbr = {"item_id": "id-vbr", "label": "vbr01", "hw_type": "veeam", "class": "backup", "subsystem": "server"}
    estate.architecture().ng.add("POST", "architecture/items",
                                 body={"subject": {"devices": True, "class": "backup"}, "page": 1, "limit": 1000},
                                 response={"count": 1, "items": [vbr]})
    estate.ng.add("POST", "architecture/items",
                  body={"subject": {"devices": True, "hw_type": "hyperv"}, "page": 1, "limit": 1000},
                  response={"count": 0, "items": []})
    backup = run("devices", {"class": "backup"}).answer
    assert backup.extras == {"count": 1}
    assert [row["name"] for row in backup.rows] == ["vbr01"]
    nothing = run("devices", {"platform": "hyperv"}).answer
    assert nothing.extras == {"count": 0}
    assert nothing.empty.does_not_mean == ["nothing is monitored"]


def test_the_address_operator_is_read_from_the_shape_of_the_value(run, estate, store, ctx):
    # the beginning of an address matches a set of addresses: the set found is read whole and listed
    estate.ng.add("GET", "architecture/search", params={"ip_op": "prefix", "limit": 200, "ip": "10.22.111."},
                  response={"metadata": {"start": 0, "end": 9, "max": 0, "page": 0, "total": 1, "limit": 200},
                            "items": [dict(estate.found("id-1", "db01", "vmware", "vm"), matched_ips=["10.22.111.5"])]})
    answer = run("find_by_address", {"value": "10.22.111."}).answer
    assert answer.extras["operator_used"] == "prefix"
    assert answer.notes[0].startswith("operator not sent; prefix chosen")
    [listed] = answer.refs_out.object_refs
    assert listed.status == "determined" and answer.refs_out.selection_ref is not None
    assert store.get_object_ref(ctx, listed.ref).origin.how == "listed"
