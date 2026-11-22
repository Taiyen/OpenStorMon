"""Step 5: the answer check reads the catalogue, from the quantity the model declared and the keys the claims rest
on - a key that is not the declared concept is sent back with the right one, a catalogue gap is said as the plain
sentence it is, and a count the catalogue names is said with its word."""

from __future__ import annotations

from pyxbotagent.compose import ComposeEnv, compose_answer
from pyxbotagent.compose.asked import coverage_gaps
from pyxbotagent.core.refs import GrainCount, Order, Recipe, Selection, SelectionOrigin
from pyxbotagent.testing import SAMPLE_NOW_MS
from pyxbotagent.tools.measure import AGGREGATE_PATH

HOUR_MS = 3_600_000


def _gaps(bench, drafts, fresh, asked):
    env = ComposeEnv(ctx=bench.ctx, store=bench.store, ng=bench.ng, clock=bench.clock, turn_seq=1,
                     catalog=bench.catalog, fresh_results=set(fresh), asked=asked, named=[])
    composed = compose_answer(drafts, env)
    return composed, coverage_gaps(composed, env)


def _ports(bench) -> Selection:
    bench.architecture()
    ids = [f"port-{n:03d}" for n in range(192)]
    made = Selection(ref=bench.store.allocate_ref(bench.ctx, "s"), recipe=Recipe(tool="list_objects", args={}),
                     item_ids=ids, grains=[GrainCount(platform="sanbrcd", kind="sanport", count=192)],
                     order=Order(label="as listed"), complete=True, total_count=192,
                     origin=SelectionOrigin(turn_seq=1, operation="tool"), created_at=bench.clock())
    bench.store.put_selection(bench.ctx, made)
    bench.ng.add("POST", "exporter/configuration", body={"uuids": ids, "typed": True,
                                                         "properties": ["working_state"]}, response=[
        {"item_id": one, "label": f"port{n}", "hw_type": "sanbrcd", "subsystem": "sanport",
         "configuration": {"working_state": {"value": "unused" if n >= 167 else "used",
                                             "raw": "unused" if n >= 167 else "used", "unit": None,
                                             "type": "string", "label": "State"}}}
        for n, one in enumerate(ids)])
    return made


def test_offline_ports_counted_by_working_state_are_sent_to_operational_status(bench):
    selection = _ports(bench)
    answer = bench.run("narrow_selection", {"selection_ref": selection.ref, "conditions": [
        {"key": "working_state", "op": "neq", "value": "used"}]})
    ref = answer.refs_out.result_ref
    composed, gaps = _gaps(bench, [{"kind": "count", "result_refs": [ref]}], {ref},
                           [{"form": "count", "about": [selection.ref], "quantity": "offline ports"}])
    told = " ".join(gap.told for gap in gaps)
    assert "read operational_status" in told
    assert any(gap.said == "The port state is not given here." for gap in gaps)


def _restores(bench):
    bench.architecture()
    tape = bench.obj("A00012", "tape-12", platform="netbackup", kind="tape")
    measure = bench.metric("netbackup", "tape", "restores", "Restore count (lifetime)", "count", precision=0)
    start = SAMPLE_NOW_MS - HOUR_MS
    bench.ng.add("POST", AGGREGATE_PATH, body={
        "values": "avg", "metric": ["restores"],
        "scope": {"kind": "tape", "platforms": ["netbackup"], "item_ids": ["tape-12"]},
        "start": start, "end": SAMPLE_NOW_MS}, response={
        "metadata": {"total": 1, "returned": 1, "metric": ["restores"],
                     "coverage": [{"platform": "netbackup", "key": "restores", "items_count": 1}],
                     "windows": [{"label": "custom", "start": start // 1000, "end": SAMPLE_NOW_MS // 1000}]},
        "items": [{"item_id": "tape-12", "label": "A00012", "hw_type": "netbackup", "subsystem": "tape",
                   "contributed_key": "restores", "unit": "count", "value": 17}]})
    return tape, measure


def test_netbackup_tape_restores_are_never_restore_points(bench):
    tape, measure = _restores(bench)
    outcome = bench.call("read_metrics", {"subject": {"object_ref": tape.ref}, "measure_ref": measure,
                                          "period": {"kind": "rolling", "rolling": "lastHour"}, "values": "avg"})
    ref = outcome.answer.refs_out.result_ref
    composed, gaps = _gaps(bench, [{"kind": "value", "result_refs": [ref], "measure_ref": measure,
                                    "subject": {"object_refs": [tape.ref], "selection_ref": None},
                                    "row": {"object_ref": tape.ref}}], {ref},
                           [{"form": "value", "about": [tape.ref], "quantity": "restore points"}])
    told = " ".join(gap.told for gap in gaps)
    assert "restores of netbackup tape" in told and "not read as restore points" in told


def test_a_catalogue_gap_is_said_as_its_plain_sentence(bench):
    bench.architecture()
    bench.definitions("3par", "device", metrics=[{"metric": "port_speed", "label": "Port speed", "unit": "bits"}])
    obj = bench.obj("SIM - 3par", "3par-1", platform="3par", kind="device")
    ref = bench.run("capabilities", {"object_ref": obj.ref, "query": "fan speed"}).refs_out.result_ref
    message = bench.compose({"kind": "unavailable", "unavailable_reason": "not_collected", "result_refs": [ref],
                             "subject": {"object_refs": [obj.ref]}}, fresh={ref})
    [claim] = message["claims"]
    assert claim["verification"]["passed"] and claim["text"] == "XorMon does not collect fan speed for 3PAR Device."


def test_the_age_of_the_oldest_transaction_is_said_in_transaction_ids(bench):
    bench.architecture()
    obj = bench.obj("pg-staging-01", "pg-2", platform="postgres", kind="dbfolders")
    measure = bench.metric("postgres", "dbfolders", "frozenxidage", "Frozen XID age", "quantity",
                           family="duration", precision=0)
    start = SAMPLE_NOW_MS - HOUR_MS
    bench.ng.add("POST", AGGREGATE_PATH, body={
        "values": "avg", "metric": ["frozenxidage"],
        "scope": {"kind": "dbfolders", "platforms": ["postgres"], "item_ids": ["pg-2"]},
        "start": start, "end": SAMPLE_NOW_MS}, response={
        "metadata": {"total": 1, "returned": 1, "metric": ["frozenxidage"],
                     "coverage": [{"platform": "postgres", "key": "frozenxidage", "items_count": 1}],
                     "windows": [{"label": "custom", "start": start // 1000, "end": SAMPLE_NOW_MS // 1000}]},
        "items": [{"item_id": "pg-2", "label": "pg-staging-01", "hw_type": "postgres", "subsystem": "dbfolders",
                   "contributed_key": "frozenxidage", "unit": "quantity", "value": 162986125}]})
    outcome = bench.call("read_metrics", {"subject": {"object_ref": obj.ref}, "measure_ref": measure,
                                          "period": {"kind": "rolling", "rolling": "lastHour"}, "values": "avg"})
    ref = outcome.answer.refs_out.result_ref
    message = bench.compose({"kind": "value", "result_refs": [ref], "measure_ref": measure,
                             "subject": {"object_refs": [obj.ref], "selection_ref": None},
                             "row": {"object_ref": obj.ref}}, fresh={ref})
    [claim] = message["claims"]
    assert claim["verification"]["passed"] and "162986125 transaction IDs" in claim["text"]


def _devices_used_percent(bench, asked_mode):
    bench.architecture()
    pools = [bench.obj(f"array{n}", f"dev-{n}", platform="3par", kind="device") for n in (1, 2)]
    measure = bench.metric("3par", "device", "capacity_used_percent", "Used", "percent")
    start = SAMPLE_NOW_MS - HOUR_MS
    scope = {"kind": "device", "platforms": ["3par"], "item_ids": ["dev-1", "dev-2"]}
    # 90 % of 10 TB and 10 % of 90 TB: the average is 50 %, the sums say 18 %
    used, total = {"dev-1": 9e12, "dev-2": 9e12}, {"dev-1": 10e12, "dev-2": 90e12}
    bench.ng.add("POST", AGGREGATE_PATH, body={"values": "avg", "metric": ["capacity_used_percent"],
                                              "scope": scope, "start": start, "end": SAMPLE_NOW_MS,
                                              "set_aggregate": "avg"}, response={
        "metadata": {"total": 2, "returned": 2, "metric": ["capacity_used_percent"],
                     "coverage": [{"platform": "3par", "key": "capacity_used_percent", "items_count": 2}],
                     "windows": [{"label": "custom", "start": start // 1000, "end": SAMPLE_NOW_MS // 1000}]},
        "set": {"value": 50.0, "unit": "percent", "items_count": 2},
        "items": [{"item_id": one, "label": one, "hw_type": "3par", "subsystem": "device", "unit": "percent",
                   "contributed_key": "capacity_used_percent", "value": used[one] / total[one] * 100}
                  for one in ("dev-1", "dev-2")]})
    for key, held in (("capacity_used", used), ("capacity_total", total)):
        bench.ng.add("POST", AGGREGATE_PATH, body={"values": "avg", "metric": [key], "scope": scope, "start": start,
                                                  "end": SAMPLE_NOW_MS, "set_aggregate": "sum"},
                     response={"set": {"value": sum(held.values()), "unit": "bytes"}, "items": []})
    return bench.run("read_metrics", {"subject": {"object_refs": [one.ref for one in pools]}, "measure_ref": measure,
                                      "period": {"kind": "rolling", "rolling": "lastHour"}, "values": "avg",
                                      "set_aggregate": asked_mode})


def test_the_total_used_percent_of_a_set_is_the_share_of_the_sums(bench):
    answer = _devices_used_percent(bench, "sum")
    assert answer.summary["set"]["value"] == 18.0
    assert any("share of the sums" in one for one in answer.notes)
    ref = answer.refs_out.result_ref
    [claim] = bench.compose({"kind": "value", "result_refs": [ref]}, fresh={ref})["claims"]
    assert claim["verification"]["passed"] and "18 %" in claim["text"] and "50 %" not in claim["text"]


def test_an_average_asked_of_a_percent_stays_the_average(bench):
    answer = _devices_used_percent(bench, "avg")
    assert answer.summary["set"]["value"] == 50.0
    calls = [body for _method, path, body in bench.ng.requests if path == AGGREGATE_PATH]
    assert all(body.get("set_aggregate") == "avg" for body in calls)


# ----------------------------------------------------------------- what the catalogue check never sends back

CATALOGUE_SAYS = "which the catalogue does not read as"


def _value_read(bench, platform, kind, key, label, unit, value, item_id="obj-1", name="obj1"):
    bench.architecture()
    obj = bench.obj(name, item_id, platform=platform, kind=kind)
    measure = bench.metric(platform, kind, key, label, unit)
    start = SAMPLE_NOW_MS - HOUR_MS
    bench.ng.add("POST", AGGREGATE_PATH, body={
        "values": "avg", "metric": [key], "scope": {"kind": kind, "platforms": [platform], "item_ids": [item_id]},
        "start": start, "end": SAMPLE_NOW_MS}, response={
        "metadata": {"total": 1, "returned": 1, "metric": [key],
                     "coverage": [{"platform": platform, "key": key, "items_count": 1}],
                     "windows": [{"label": "custom", "start": start // 1000, "end": SAMPLE_NOW_MS // 1000}]},
        "items": [{"item_id": item_id, "label": name, "hw_type": platform, "subsystem": kind,
                   "contributed_key": key, "unit": unit, "value": value}]})
    outcome = bench.call("read_metrics", {"subject": {"object_ref": obj.ref}, "measure_ref": measure,
                                          "period": {"kind": "rolling", "rolling": "lastHour"}, "values": "avg"})
    return obj, measure, outcome.answer.refs_out.result_ref


def _value_gaps(bench, platform, kind, key, label, unit, value, quantity):
    obj, measure, ref = _value_read(bench, platform, kind, key, label, unit, value, item_id=f"{platform}-{key}",
                                    name=f"{platform} {key}")
    composed, gaps = _gaps(bench, [{"kind": "value", "result_refs": [ref], "measure_ref": measure,
                                    "subject": {"object_refs": [obj.ref], "selection_ref": None},
                                    "row": {"object_ref": obj.ref}}], {ref},
                           [{"form": "value", "about": [obj.ref], "quantity": quantity}])
    return composed, " ".join(gap.told for gap in gaps)


def test_the_right_brocade_answer_is_never_sent_back(bench):
    selection = _ports(bench)
    bench.ng.add("POST", "exporter/configuration", body={"uuids": selection.item_ids, "typed": True,
                                                         "properties": ["operational_status"]}, response=[
        {"item_id": one, "label": f"port{n}", "hw_type": "sanbrcd", "subsystem": "sanport",
         "configuration": {"operational_status": {"value": "offline" if n < 35 else "online",
                                                  "raw": "offline" if n < 35 else "online", "unit": None,
                                                  "type": "string", "label": "Operational status"}}}
        for n, one in enumerate(selection.item_ids)])
    answer = bench.run("narrow_selection", {"selection_ref": selection.ref, "conditions": [
        {"key": "operational_status", "op": "eq", "value": "offline"}]})
    assert answer.summary["kept"] == 35
    ref = answer.refs_out.result_ref
    composed, gaps = _gaps(bench, [{"kind": "count", "result_refs": [ref]}], {ref},
                           [{"form": "count", "about": [selection.ref], "quantity": "offline ports"}])
    assert "35" in composed.parts[0].claim["text"] and not any(CATALOGUE_SAYS in gap.told for gap in gaps)


def test_used_free_and_a_percent_per_object_read_from_their_own_keys_are_never_sent_back(bench):
    for platform, kind, key, unit, value, quantity in (
            ("3par", "device", "capacity_used", "bytes", 1.6e13, "used capacity"),
            ("oceanstor", "pool", "capacity_free", "bytes", 1.3e11, "free capacity"),
            ("3par", "device", "capacity_used_percent", "percent", 61.2, "used capacity percent")):
        bench.ng._queues.clear()
        composed, told = _value_gaps(bench, platform, kind, key, key, unit, value, quantity)
        assert composed.parts[0].claim["verification"]["passed"] and CATALOGUE_SAYS not in told, (key, told)


def test_a_veeam_br_last_result_a_gap_and_a_quantity_of_no_concept_are_never_sent_back(bench):
    bench.architecture()
    bench.definitions("veeambr", "vmbackup", properties=[{"property_name": "last_result", "label": "Last Result"}])
    job = bench.obj("Daily-VMware-Prod", "job-1", platform="veeambr", kind="vmbackup")
    bench.ng.add("GET", "exporter/v1/props/veeambr/vmbackup", response=[{"property_name": "last_result",
                                                                         "label": "Last Result"}])
    bench.ng.add("GET", "global_status", params={"item_id": "job-1"}, response=[])
    bench.ng.add("POST", "exporter/configuration", body={"uuids": ["job-1"], "typed": True,
                                                         "properties": ["last_result"]}, response=[
        {"item_id": "job-1", "label": "Daily-VMware-Prod", "hw_type": "veeambr", "subsystem": "vmbackup",
         "configuration": {"last_result": {"value": "Failed", "raw": "Failed", "type": "string",
                                           "label": "Last Result"}}}])
    ref = bench.run("read_properties", {"subject": {"object_ref": job.ref},
                                        "properties": ["last_result"]}).refs_out.result_ref
    composed, gaps = _gaps(bench, [{"kind": "property", "result_refs": [ref], "property": "last_result"}], {ref},
                           [{"form": "value", "about": [job.ref], "quantity": "last backup result"}])
    assert "Failed" in composed.parts[0].claim["text"] and not any(CATALOGUE_SAYS in gap.told for gap in gaps)
    composed, told = _value_gaps(bench, "3par", "device", "capacity_used", "Used", "bytes", 1.6e13, "wobble factor")
    assert CATALOGUE_SAYS not in told


# ----------------------------------------------------------------- role and variant, and the refused reads

def test_logical_or_effective_capacity_answered_with_physical_says_the_logical_is_not_given(bench):
    for platform, quantity, word in (("ds8k", "logical used capacity", "logical"),
                                     ("vmax", "effective used capacity", "effective")):
        bench.ng._queues.clear()
        composed, told = _value_gaps(bench, platform, "pool", "capacity_used", "Used", "bytes", 2.5e11, quantity)
        assert f"NG's {word} value" in told and "is not used here" in told, (platform, told)


def test_free_answered_with_used_and_a_percent_answered_with_bytes_are_sent_to_their_keys(bench):
    composed, told = _value_gaps(bench, "oceanstor", "pool", "capacity_used", "Used", "bytes", 1.3e11,
                                 "free capacity")
    assert "read capacity_free" in told
    bench.ng._queues.clear()
    composed, told = _value_gaps(bench, "3par", "device", "capacity_used", "Used", "bytes", 1.6e13,
                                 "used capacity percent")
    assert "read capacity_used_percent" in told


def test_failed_veeam_br_jobs_refused_by_the_event_reads_are_sent_to_last_result(bench):
    from pyxbotagent.compose.base import SeenRefusal

    bench.architecture()
    jobs = Selection(ref=bench.store.allocate_ref(bench.ctx, "s"), recipe=Recipe(tool="list_objects", args={}),
                     item_ids=["job-1", "job-2"], grains=[GrainCount(platform="veeambr", kind="vmbackup", count=2)],
                     order=Order(label="as listed"), complete=True, total_count=2,
                     origin=SelectionOrigin(turn_seq=1, operation="tool"), created_at=bench.clock())
    bench.store.put_selection(bench.ctx, jobs)
    seen = SeenRefusal(tool="platform_events", code="unsupported", for_person=True, object_refs=(),
                       message="NG declares no event table for the Veeam B&R Job Activity objects, so no event of "
                               "its own was read.")
    env = ComposeEnv(ctx=bench.ctx, store=bench.store, ng=bench.ng, clock=bench.clock, turn_seq=1,
                     catalog=bench.catalog, fresh_results=set(), named=[],
                     asked=[{"form": "which", "about": [jobs.ref], "quantity": "failed backup jobs"}])
    env.refusals.append(seen)
    composed = compose_answer([{"kind": "unavailable", "unavailable_reason": "unsupported", "result_refs": []}], env)
    told = " ".join(gap.told for gap in coverage_gaps(composed, env))
    assert "NG keeps it as last_result of veeambr" in told and "vmbackup" in told


# ----------------------------------------------------------------- the review's false bounces stay away

def test_the_only_right_key_is_never_sent_back_by_a_not_this_of_another_kind(bench):
    for platform, kind, key, unit, value, quantity in (
            ("vmax", "fedirector", "cpu_busy", "percent", 37.5, "cpu utilization"),
            ("kubernetes", "pod", "cpu", "cpu_core", 0.42, "cpu usage"),
            ("fortiswitch", "physical", "power_usage", "watt", 7.5, "poe power")):
        bench.ng._queues.clear()
        bench.architecture()
        item_id = f"{platform}-{kind}-1"
        obj = bench.obj(f"{platform} {kind} 1", item_id, platform=platform, kind=kind)
        measure = bench.metric(platform, kind, key, key, unit)
        start = SAMPLE_NOW_MS - HOUR_MS
        bench.ng.add("POST", AGGREGATE_PATH, body={
            "values": "avg", "metric": [key], "scope": {"kind": kind, "platforms": [platform], "item_ids": [item_id]},
            "start": start, "end": SAMPLE_NOW_MS}, response={
            "metadata": {"total": 1, "returned": 1, "metric": [key],
                         "coverage": [{"platform": platform, "key": key, "items_count": 1}],
                         "windows": [{"label": "custom", "start": start // 1000, "end": SAMPLE_NOW_MS // 1000}]},
            "items": [{"item_id": item_id, "label": obj.name, "hw_type": platform, "subsystem": kind,
                       "contributed_key": key, "unit": unit, "value": value}]})
        ref = bench.call("read_metrics", {"subject": {"object_ref": obj.ref}, "measure_ref": measure,
                                          "period": {"kind": "rolling", "rolling": "lastHour"},
                                          "values": "avg"}).answer.refs_out.result_ref
        _composed, gaps = _gaps(bench, [{"kind": "value", "result_refs": [ref], "measure_ref": measure,
                                         "subject": {"object_refs": [obj.ref], "selection_ref": None},
                                         "row": {"object_ref": obj.ref}}], {ref},
                                [{"form": "value", "about": [obj.ref], "quantity": quantity}])
        assert not any(CATALOGUE_SAYS in gap.told for gap in gaps), (platform, key, [gap.told for gap in gaps])


def _kept_count(bench, platform, kind, key, values, cond, quantity):
    bench.ng._queues.clear()
    bench.architecture()
    ids = [f"{kind}-{n:03d}" for n in range(len(values))]
    made = Selection(ref=bench.store.allocate_ref(bench.ctx, "s"), recipe=Recipe(tool="list_objects", args={}),
                     item_ids=ids, grains=[GrainCount(platform=platform, kind=kind, count=len(ids))],
                     order=Order(label="as listed"), complete=True, total_count=len(ids),
                     origin=SelectionOrigin(turn_seq=1, operation="tool"), created_at=bench.clock())
    bench.store.put_selection(bench.ctx, made)
    bench.ng.add("POST", "exporter/configuration", body={"uuids": ids, "typed": True, "properties": [key]}, response=[
        {"item_id": one, "label": f"{kind}{n}", "hw_type": platform, "subsystem": kind,
         "configuration": {key: {"value": value, "raw": str(value), "unit": None,
                                 "type": "number" if isinstance(value, (int, float)) else "string", "label": key}}}
        for n, (one, value) in enumerate(zip(ids, values))])
    ref = bench.run("narrow_selection", {"selection_ref": made.ref, "conditions": [cond]}).refs_out.result_ref
    _composed, gaps = _gaps(bench, [{"kind": "count", "result_refs": [ref]}], {ref},
                            [{"form": "count", "about": [made.ref], "quantity": quantity}])
    return [gap.told for gap in gaps]


def test_another_state_key_of_the_concept_and_a_worked_out_percent_are_never_sent_back(bench):
    told = _kept_count(bench, "fortiswitch", "physical", "link_status", ["up"] * 5 + ["down"] * 3,
                       {"key": "link_status", "op": "eq", "value": "down"}, "down ports")
    assert not any(CATALOGUE_SAYS in one for one in told), told
    told = _kept_count(bench, "vmware", "datastore", "disk_percent_used", [95, 50, 92, 10],
                       {"key": "disk_percent_used", "op": "gt", "value": 90}, "free capacity percent")
    assert not any(CATALOGUE_SAYS in one or "free_space" in one for one in told), told


def test_a_refused_vm_uptime_gets_no_hint_of_its_hosts_key(bench):
    from pyxbotagent.compose.base import SeenRefusal

    bench.architecture()
    vm = bench.obj("app-vm-01", "vm-1", platform="vmware", kind="vm")
    env = ComposeEnv(ctx=bench.ctx, store=bench.store, ng=bench.ng, clock=bench.clock, turn_seq=1,
                     catalog=bench.catalog, fresh_results=set(), named=[],
                     asked=[{"form": "value", "about": [vm.ref], "quantity": "uptime"}])
    env.refusals.append(SeenRefusal(tool="read_properties", code="unknown_measure", for_person=True,
                                    object_refs=(vm.ref,), message="NG keeps no uptime of this VM."))
    composed = compose_answer([{"kind": "unavailable", "unavailable_reason": "unknown_measure", "result_refs": [],
                                "subject": {"object_refs": [vm.ref]}}], env)
    assert not any("esxi_uptime_days" in gap.told for gap in coverage_gaps(composed, env))


def test_a_not_this_of_another_platform_never_excludes_a_state_key_here(bench):
    told = _kept_count(bench, "quantumscalar", "fcport", "status", ["ok"] * 4 + ["error"] * 2,
                       {"key": "status", "op": "eq", "value": "error"}, "offline ports")
    assert not any(CATALOGUE_SAYS in one for one in told), told


def test_free_capacity_answered_with_the_used_percent_is_sent_to_the_free_bytes(bench):
    _composed, told = _value_gaps(bench, "vmware", "datastore", "disk_percent_used", "Used", "percent", 92.0,
                                  "free capacity")
    assert "read free_space" in told
