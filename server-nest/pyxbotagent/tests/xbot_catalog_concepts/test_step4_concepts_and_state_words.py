"""Step 4: the catalogue's reading of the model's words stands beside NG's offer (meaning, the key of each role on the
asked platform, what is not it), and the state words of ports, drives and job results come from the catalogue."""

from __future__ import annotations

import json

from pyxbotagent.core.refs import GrainCount, Order, Recipe, Selection, SelectionOrigin
from pyxbotagent.tools.catalog_reads import MAX_CONCEPTS
from pyxbotagent.tools.sets import state_words_of

PORTS = 192
OFFLINE = 35


def _three_par(bench):
    bench.architecture()
    bench.definitions("3par", "device", metrics=[
        {"metric": "capacity_used", "label": "Used", "unit": "bytes"},
        {"metric": "capacity_used_percent", "label": "Used", "unit": "percent"},
        {"metric": "capacity_total", "label": "Total", "unit": "bytes"}])
    bench.definitions("3par", "volume")
    bench.definitions("3par", "snapshot")
    for kind in ("volume", "device", "snapshot"):
        bench.ng.add("POST", "architecture/items", body={"subject": {"subsystem": kind, "hw_type": "3par"},
                                                          "page": 1, "limit": 1}, response={"count": 0, "items": []})


def test_find_concepts_reads_used_capacity_of_3par_as_its_keys_by_role(bench):
    _three_par(bench)
    answer = bench.run("find_concepts", {"words": ["used capacity"], "platform": "3par"})
    [entry] = answer.extras["concepts"]
    assert entry["concept"] == "capacity_used" and set(entry["roles"]) >= {"used", "used_percent"}
    device = {one["role"]: one for one in entry["keys"] if one["kind"] == "device"}
    assert device["used"]["key"] == "capacity_used" and device["used_percent"]["key"] == "capacity_used_percent"
    assert device["used"]["ref"] in {one.ref for one in answer.refs_out.measure_refs}
    assert any(one.startswith("spare_capacity_used on 3par/drive") for one in entry["not_this"])


def test_capabilities_gives_the_key_of_each_role_of_its_own_grain(bench):
    _three_par(bench)
    obj = bench.obj("SIM - 3par", "3par-1", platform="3par", kind="device")
    answer = bench.run("capabilities", {"object_ref": obj.ref, "query": "used capacity"})
    [entry] = answer.extras["concepts"]
    assert {(one["role"], one["key"]) for one in entry["keys"]} == {("used", "capacity_used"),
                                                                    ("used_percent", "capacity_used_percent")}


def test_the_concepts_an_answer_carries_stay_small(bench):
    _three_par(bench)
    answer = bench.run("find_concepts", {"words": ["used capacity", "free capacity", "total capacity", "uptime",
                                                   "provisioned"], "platform": "3par"})
    entries = answer.extras["concepts"]
    assert 0 < len(entries) <= MAX_CONCEPTS
    assert all(len(json.dumps(one, ensure_ascii=False)) <= 1500 for one in entries)


def _ports(bench) -> Selection:
    bench.architecture()
    ids = [f"port-{n:03d}" for n in range(PORTS)]
    made = Selection(ref=bench.store.allocate_ref(bench.ctx, "s"), recipe=Recipe(tool="list_objects", args={}),
                     item_ids=ids, grains=[GrainCount(platform="sanbrcd", kind="sanport", count=PORTS)],
                     order=Order(label="as listed"), complete=True, total_count=PORTS,
                     origin=SelectionOrigin(turn_seq=1, operation="tool"), created_at=bench.clock())
    bench.store.put_selection(bench.ctx, made)
    bench.ng.add("POST", "exporter/configuration", body={"uuids": ids, "typed": True,
                                                         "properties": ["operational_status"]}, response=[
        {"item_id": one, "label": f"port{n}", "hw_type": "sanbrcd", "subsystem": "sanport",
         "configuration": {"operational_status": {"value": "offline" if n < OFFLINE else "online",
                                                  "raw": "offline" if n < OFFLINE else "online", "unit": None,
                                                  "type": "string", "label": "Operational status"}}}
        for n, one in enumerate(ids)])
    return made


def test_brocade_ports_down_are_the_ones_ng_records_offline(bench):
    selection = _ports(bench)
    answer = bench.run("narrow_selection", {"selection_ref": selection.ref, "conditions": [
        {"key": "operational_status", "op": "eq", "value": "down"}]})
    assert (answer.summary["kept"], answer.summary["dropped"]) == (OFFLINE, PORTS - OFFLINE)


def test_the_catalogue_reads_offline_brocade_ports_by_their_operational_status(signed_catalog):
    held = state_words_of(signed_catalog, "sanbrcd", "sanport")
    assert set(held) == {"operational_status"}
    assert held["operational_status"].values_of("offline") == frozenset({"offline"})
    assert held["operational_status"].values_of("down") == frozenset({"offline"})
    restapi = state_words_of(signed_catalog, "sanbrcdrestapi", "sanport")["operational_status"]
    assert restapi.values_of("down") == frozenset({"offline"}) and restapi.written["offline"] == "Offline"


def test_ports_kept_to_working_state_offline_are_sent_back_to_their_operational_status(bench):
    from pyxbotagent.compose import ComposeEnv, compose_answer
    from pyxbotagent.compose.asked import coverage_gaps

    selection = _ports(bench)
    bench.ng._queues.clear()
    _ports_states(bench, selection)
    answer = bench.run("narrow_selection", {"selection_ref": selection.ref, "conditions": [
        {"key": "working_state", "op": "eq", "value": "offline"}]})
    ref = answer.refs_out.result_ref
    env = ComposeEnv(ctx=bench.ctx, store=bench.store, ng=bench.ng, clock=bench.clock, turn_seq=1,
                     catalog=bench.catalog, fresh_results={ref}, named=[],
                     asked=[{"form": "which", "about": [selection.ref], "in_state": "offline"}])
    composed = compose_answer([{"kind": "none_passed", "result_refs": [ref],
                                "subject": {"selection_ref": answer.refs_out.selection_ref}}], env)
    told = " ".join(gap.told for gap in coverage_gaps(composed, env) if gap.form == "in_state")
    assert "'operational_status'" in told and "'offline'" in told


def _ports_states(bench, selection: Selection) -> None:
    bench.architecture()
    bench.store.put_selection(bench.ctx, selection)
    bench.ng.add("POST", "exporter/configuration", body={"uuids": selection.item_ids, "typed": True,
                                                         "properties": ["working_state"]}, response=[
        {"item_id": one, "label": f"port{n}", "hw_type": "sanbrcd", "subsystem": "sanport",
         "configuration": {"working_state": {"value": "unused" if n >= 167 else "used",
                                             "raw": "unused" if n >= 167 else "used", "unit": None,
                                             "type": "string", "label": "State"}}}
        for n, one in enumerate(selection.item_ids)])


def test_oceanstor_free_capacity_offers_ngs_metric_never_an_unresolved_stored_field(bench):
    bench.architecture()
    bench.definitions("oceanstor", "pool", metrics=[{"metric": "capacity_free", "label": "Free", "unit": "bytes"}])
    pool = bench.obj("StoragePool001", "pool-1", platform="oceanstor", kind="pool")
    [entry] = bench.run("capabilities", {"object_ref": pool.ref, "query": "free capacity"}).extras["concepts"]
    assert [(one["key"], one["measure_kind"]) for one in entry["keys"]] == [("capacity_free", "metric")]
    assert entry["keys"][0]["ref"].startswith("m_")


def test_brocade_port_state_leads_with_operational_status_and_says_what_working_state_is(bench):
    bench.architecture()
    bench.definitions("sanbrcd", "sanport", properties=[
        {"property_name": "working_state", "label": "State"},
        {"property_name": "operational_status", "label": "Operational status"}])
    port = bench.obj("port7", "port-7", platform="sanbrcd", kind="sanport")
    [entry] = bench.run("capabilities", {"object_ref": port.ref, "query": "port state"}).extras["concepts"]
    assert entry["keys"][0]["key"] == "operational_status" and all(entry["roles"].values())
    assert any("working_state" in one for one in entry.get("not_this", []))


def test_find_concepts_without_a_platform_gives_the_meaning_and_role_names_within_the_cap(bench):
    bench.architecture()
    answer = bench.run("find_concepts", {"words": ["job last result", "db space", "cpu utilization"]})
    entries = answer.extras["concepts"]
    assert entries and all("keys" not in one and isinstance(one["roles"], list) for one in entries)
    assert all(len(json.dumps(one, ensure_ascii=False)) <= 1500 for one in entries)
    assert not any("read the key" in one for one in answer.notes)


def test_a_scope_every_platform_lacks_carries_no_concept_entry(bench):
    bench.architecture()
    bench.definitions("3par", "device", metrics=[{"metric": "port_speed", "label": "Port speed", "unit": "bits"}])
    answer = bench.run("capabilities", {"scope": {"platform": "3par", "kind": "device"}, "query": "fan speed"})
    assert answer.summary["not_collected"] and "concepts" not in answer.extras
    assert not any("read the key" in one for one in answer.notes)


def _narrowed(bench, platform, kind, key, values, word):
    bench.architecture()
    ids = [f"{kind}-{n:03d}" for n in range(len(values))]
    made = Selection(ref=bench.store.allocate_ref(bench.ctx, "s"), recipe=Recipe(tool="list_objects", args={}),
                     item_ids=ids, grains=[GrainCount(platform=platform, kind=kind, count=len(ids))],
                     order=Order(label="as listed"), complete=True, total_count=len(ids),
                     origin=SelectionOrigin(turn_seq=1, operation="tool"), created_at=bench.clock())
    bench.store.put_selection(bench.ctx, made)
    bench.ng.add("POST", "exporter/configuration", body={"uuids": ids, "typed": True, "properties": [key]}, response=[
        {"item_id": one, "label": f"{kind}{n}", "hw_type": platform, "subsystem": kind,
         "configuration": {key: {"value": value, "raw": value, "unit": None, "type": "string", "label": "State"}}}
        for n, (one, value) in enumerate(zip(ids, values))])
    summary = bench.run("narrow_selection", {"selection_ref": made.ref, "conditions": [
        {"key": key, "op": "eq", "value": word}]}).summary
    return summary["kept"], summary["dropped"], summary["undecided"]


def test_state_words_only_add_meaning_to_values_ng_writes(bench):
    # a value the catalogue's words do not name is judged as written, as before it had words
    assert _narrowed(bench, "fortiswitch", "physical", "operational_status",
                     ["up"] * 43 + ["down"] * 8 + ["disabled"] * 5, "down") == (8, 48, 0)
    bench.ng._queues.clear()
    assert _narrowed(bench, "commvault", "vmbackup", "status",
                     ["Completed"] * 6 + ["Failed", "Killed", "Running", "Pending"], "failed") == (1, 9, 0)


def test_no_state_word_is_a_search_pattern_of_the_pilot(signed_catalog):
    assert state_words_of(signed_catalog, "hpeilo", "fan") == {}
    held = state_words_of(signed_catalog, "commvault", "vmbackup")["status"]
    assert held.values_of("Interrupted") == frozenset({"interrupted"})


def test_the_result_of_a_veeam_br_job_is_offered_as_its_last_result(bench):
    bench.architecture()
    bench.definitions("veeambr", "vmbackup", properties=[
        {"property_name": "last_result", "label": "Last Result"}, {"property_name": "status", "label": "Status"},
        {"property_name": "last_run", "label": "Last Run"}])
    job = bench.obj("Daily-VMware-Prod", "job-1", platform="veeambr", kind="vmbackup")
    [entry] = bench.run("capabilities", {"object_ref": job.ref, "query": "last backup result"}).extras["concepts"]
    assert entry["keys"][0]["key"] == "last_result"
