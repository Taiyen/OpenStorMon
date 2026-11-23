"""Step 6: memory, throughput, IOPS, latency, network traffic, link utilization, alerts, tape state, licence and backup
target join the catalogue and are read as the earlier concepts are: their units, the keys not to read, the honest
gaps and the checks of an answer. The names and numbers replay what the .40 lab holds."""

from __future__ import annotations

import importlib.util
import json
from pathlib import Path
from typing import Any

import pytest

from pyxbotagent.catalog import DEFAULT_DIR
from pyxbotagent.compose import ComposeEnv, compose_answer
from pyxbotagent.compose.asked import coverage_gaps
from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef, ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS, tool_ctx
from pyxbotagent.tools.catalog_reads import concept_entries, fix_metric_rows, fix_property_cells, refusal_for
from pyxbotagent.tools.measure import AGGREGATE_PATH, property_definitions_path

TOOLS = Path(__file__).resolve().parents[2] / "tools"
HOUR_MS = 3_600_000
NEW = ("memory_total", "memory_used", "memory_free", "throughput", "iops", "latency", "network_traffic",
       "link_utilization", "alerts", "tape_state", "license", "backup_target")
#: The platforms these tests read, by class: platform -> (label, kinds).
ARCHITECTURE = {"storage": {"3par": ("3PAR", ["volume", "device"]), "truenas": ("TrueNAS", ["drive"])},
                "virtualization": {"vmware": ("VMware", ["datastore", "vm"])},
                "server": {"linux": ("Linux", ["zfs_pool", "server"]), "power": ("IBM Power", ["server"])},
                "serversp": {"hpeilo": ("HPE iLO", ["chassis"])},
                "lan": {"fortiswitch": ("FortiSwitch", ["physical", "device"])}}
CLASS_OF = {platform: class_ for class_, rows in ARCHITECTURE.items() for platform in rows}


def _tool(name: str) -> Any:
    spec = importlib.util.spec_from_file_location(f"xbot_{name}", TOOLS / f"{name}.py")
    module = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(module)
    return module


def _architecture(bench) -> None:
    bench.ng.add("GET", "architecture/classes", response=[{"class": one, "label": one.title(), "active": True}
                                                           for one in ARCHITECTURE])
    for class_, rows in ARCHITECTURE.items():
        bench.ng.add("GET", f"architecture/class/{class_}/hw_types",
                     response=[{"hw_type": key, "label": label} for key, (label, _kinds) in rows.items()])
        for key, (_label, kinds) in rows.items():
            bench.ng.add("GET", f"architecture/class/{class_}/hw_type/{key}/subsystems",
                         response=[{"subsystem": kind, "label": kind.title()} for kind in kinds])


def _definitions(bench, platform: str, kind: str, metrics: list[dict[str, Any]],
                 properties: list[dict[str, Any]] | None = None) -> None:
    path = f"architecture/class/{CLASS_OF[platform]}/hw_type/{platform}/subsystem/{kind}"
    bench.ng.add("GET", f"{path}/metrics", response=metrics)
    bench.ng.add("GET", f"{path}/properties", params={"typed": "true"}, response=properties or [])


def _obj(bench, name: str, platform: str, kind: str) -> ObjectRef:
    made = ObjectRef(ref=bench.store.allocate_ref(bench.ctx, "o"), item_id=f"{platform}-{name}",
                     class_=CLASS_OF[platform], platform=platform, kind=kind, name=name, verified_by="search",
                     verified_at=SAMPLE_NOW_MS, status="determined", candidates_found=1,
                     origin=Origin(turn_seq=1, how="named", phrase=name))
    bench.store.put_object_ref(bench.ctx, made)
    return made


def _metric(bench, platform: str, kind: str, key: str, label: str, unit: str | None) -> str:
    ref = MeasureRef(ref=bench.store.allocate_ref(bench.ctx, "m"), measure_kind="metric",
                     grain=Grain(class_=CLASS_OF[platform], platform=platform, kind=kind), key=key, unit=unit,
                     label=label, direction="unknown", source="ng-metadata",
                     origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    bench.store.put_measure_ref(bench.ctx, ref)
    return ref.ref


def _read(bench, obj: ObjectRef, key: str, unit: str, value: float):
    """One object's average of one metric over the last hour, as read_metrics answers it."""
    measure = _metric(bench, obj.platform, obj.kind, key, key, unit)
    start = SAMPLE_NOW_MS - HOUR_MS
    bench.ng.add("POST", AGGREGATE_PATH, body={
        "values": "avg", "metric": [key], "scope": {"kind": obj.kind, "platforms": [obj.platform],
                                                     "item_ids": [obj.item_id]},
        "start": start, "end": SAMPLE_NOW_MS}, response={
        "metadata": {"total": 1, "returned": 1, "metric": [key],
                     "coverage": [{"platform": obj.platform, "key": key, "items_count": 1}],
                     "windows": [{"label": "custom", "start": start // 1000, "end": SAMPLE_NOW_MS // 1000}]},
        "items": [{"item_id": obj.item_id, "label": obj.name, "hw_type": obj.platform, "subsystem": obj.kind,
                   "contributed_key": key, "unit": unit, "value": value}]})
    outcome = bench.call("read_metrics", {"subject": {"object_ref": obj.ref}, "measure_ref": measure,
                                          "period": {"kind": "rolling", "rolling": "lastHour"}, "values": "avg"})
    return measure, outcome


def _told(bench, platform: str, kind: str, reads: list[tuple[str, str, float]], quantity: str, *,
          name: str = "obj-1") -> str:
    """What the answer check tells the model when one draft per (key, unit, value) of one object answers the
    declared quantity."""
    obj = _obj(bench, name, platform, kind)
    drafts, fresh = [], set()
    for key, unit, value in reads:
        measure, outcome = _read(bench, obj, key, unit, value)
        fresh.add(outcome.answer.refs_out.result_ref)
        drafts.append({"kind": "value", "result_refs": [outcome.answer.refs_out.result_ref], "measure_ref": measure,
                       "subject": {"object_refs": [obj.ref], "selection_ref": None}, "row": {"object_ref": obj.ref}})
    env = ComposeEnv(ctx=bench.ctx, store=bench.store, ng=bench.ng, clock=bench.clock, turn_seq=1,
                     catalog=bench.catalog, fresh_results=fresh, named=[],
                     asked=[{"form": "value", "about": [obj.ref], "quantity": quantity}])
    composed = compose_answer(drafts, env)
    return " ".join(gap.told for gap in coverage_gaps(composed, env))


def _rows(tctx, platform: str, kind: str, key: str, unit: str, value: float) -> tuple[dict[str, Any], list[str]]:
    """One metric row read through the catalogue, and its notes."""
    measure = MeasureRef(ref="m_1", measure_kind="metric", grain=Grain(class_=None, platform=platform, kind=kind),
                         key=key, unit=unit, label=key, direction="unknown", source="ng-metadata",
                         origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    rows = [{"value": value, "unit": unit, "text": f"{value} {unit}"}]
    return rows[0], fix_metric_rows(tctx, rows, measure)


def _cell(tctx, platform: str, kind: str, key: str, value: Any, unit: str | None = None) -> dict[str, Any]:
    """One stored value read through the catalogue."""
    rows = [{"platform": platform, "kind": kind, "properties": {
        key: {"value": value, "raw": str(value), "unit": unit, "type": "number", "label": key}}}]
    fix_property_cells(tctx, rows)
    return rows[0]["properties"][key]


def test_the_new_concepts_are_signed_with_how_their_values_add_up(signed_catalog):
    assert _tool("build_catalog").check(DEFAULT_DIR) == []
    assert all(signed_catalog.concept(name) for name in NEW)
    latency = signed_catalog.concept("latency").aggregation
    assert latency["across_objects"] == "avg" and set(latency["never_sum_roles"]) >= {"total", "read", "write"}
    assert {"role": "read", "concept": "iops", "by_role": "read"} in latency["weighted_by"]
    link = signed_catalog.concept("link_utilization")
    assert set(link.aggregation["never_sum_roles"]) <= set(link.roles) and "speed" in link.roles
    assert signed_catalog.concept("memory_free").aggregation["derived_from"][0]["concept"] == "memory_used"
    # NG's own alerting covers every platform: a device without its own alert list is no gap of alerts
    assert not [one for one in signed_catalog.gaps_of("3par") if one.concept == "alerts"]
    # a port's bytes are throughput or network traffic: neither does "not apply" where the other holds them
    assert not signed_catalog.gaps_of("sanbrcd", None, "throughput")
    assert not signed_catalog.gaps_of("3par", None, "network_traffic")
    assert signed_catalog.concepts_named("read latency") == ["latency"]
    # words that name an object, or what another concept or platform holds too, name none
    assert not [one for one in ("backup repository", "bandwidth", "request rate", "drive offline", "subscription")
                if signed_catalog.concepts_named(one)]


def test_the_importer_reads_rates_and_times_and_keeps_guesses_prose():
    importer = _tool("import_catalog_concepts")
    assert importer.machine_unit_fix({"unit_fix": {"unit": "s (seconds)", "factor_to_ms": 1000}}) == {"unit": "s"}
    assert importer.machine_unit_fix({"unit_fix": {"unit": "b/s"}}) == {"unit": "b/s"}
    assert importer.machine_unit_fix({"unit_fix": {"unit": "B/s"}}) == {"unit": "B/s"}
    assert importer.machine_unit_fix({"unit_fix": {"unit": "Mb/s (integer megabits per second, not b/s)"}}) == {
        "unit": "Mb/s"}
    assert importer.machine_unit_fix({"unit_fix": "MiB (NG unit empty)"}) == {"unit": "MiB"}
    assert importer.machine_unit_fix({"unit_fix": "NG declares no unit; values are bytes (sample 8.00 GiB)"}) == {
        "unit": "B"}
    for prose in ({"unit": "TiB per hour (binary tebibytes per report hour)"}, {"unit": "MiB (probable)"},
                  {"unit": "count (slots)"}, "NG declares no unit; bytes assumed from sibling keys"):
        assert importer.machine_unit_fix({"unit_fix": prose}) is None
    # a SELECT's values counted on .40 are evidence, a list with no values is not
    assert importer.evidence_of({"verified_40": {"sql_ref": "V1", "values": [["kWarning", 2]]}}) == "verified_40"
    assert importer.evidence_of({"verified_40": {"sql_ref": "V1", "values": []}}) == "unverified"


def test_the_importer_keeps_no_formula_look_alike_or_assumed_direction_as_a_key(tmp_path):
    importer = _tool("import_catalog_concepts")
    one = {"class": "lan", "platform": "fortiswitch", "kind": "physical", "ng_unit": "B/s",
           "verified_40": {"sql": "select 1", "rows_24h": 288, "objects_40": 1}}
    (tmp_path / "linky").mkdir()
    (tmp_path / "linky" / "network_traffic.json").write_text(json.dumps({
        "concept": "network_traffic", "meaning_en": "data rate of a port", "admin_words_en": ["network traffic"],
        "bindings": [
            {**one, "source": "metric", "key": "data_in", "role": "in", "variant": "port", "dup": "bits_data_in"},
            {**one, "source": "metric", "key": "bits_data_in", "role": "in", "variant": "port",
             "preferred_pair_member": True},
            {**one, "source": "derived", "key": "data_in + data_out", "role": "total", "variant": "port"},
            {**one, "source": "metric", "key": "write", "role": "in", "kind": "ethport",
             "direction_basis": "assumed: NG name is I/O oriented"},
            {**one, "source": "events_table", "key": "kube_event", "role": "total", "kind": "cluster"},
            {**one, "source": "metric", "key": "ips_events_total", "role": "in", "match": "lookalike"}],
        "platforms_without": []}), encoding="utf-8")
    (tmp_path / "linky" / "link_utilization.json").write_text(json.dumps({
        "concept": "link_utilization", "meaning_en": "share of the link speed", "admin_words_en": [],
        "bindings": [{**one, "source": "metric", "key": "utilization_in", "role": "in", "ng_unit": "%"}],
        "platforms_without": [{"platform": "3par", "verdict": "gap", "why": "no ports"}]}), encoding="utf-8")
    concepts, bindings, _gaps = importer.build(tmp_path)
    keys = [(one["key"], one["role"], one["evidence"], one.get("not_offered")) for one in bindings
            if one["concept"] == "network_traffic"]
    assert keys[0][0] == "bits_data_in"  # the preferred of a pair is offered first
    formula = "it is worked out from other keys, not a key NG holds"
    assert ("data_in + data_out", "total", "verified_40", formula) in keys
    assert ("write", "in", "unverified", None) in keys
    assert not {"kube_event", "ips_events_total"} & {one[0] for one in keys}
    [link] = [one for one in concepts if one["concept"] == "link_utilization"]
    assert [one["role"] for one in link["roles"]] == ["in_percent"]


def test_a_latency_ng_keeps_in_seconds_and_disk_transfers_ng_calls_percent_are_read_right(ctx, clock, signed_catalog):
    tctx = tool_ctx(call=ctx, catalog=signed_catalog, clock=clock)
    scality = MeasureRef(ref="m_1", measure_kind="metric", grain=Grain(class_="storage", platform="scalityring",
                                                                       kind="node"), key="resp_t", unit="millisecond",
                         label="Latency", direction="unknown", source="ng-metadata",
                         origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    rows = [{"value": 0.00196, "unit": "millisecond", "text": "0.00196 ms"}]
    notes = fix_metric_rows(tctx, rows, scality)
    assert rows[0]["unit"] == "s" and rows[0]["text"].endswith(" s") and "read in s" in notes[0]
    windows = scality.model_copy(update={"grain": Grain(class_="server", platform="windows", kind="server"),
                                         "key": "disk_tranfers_persec", "unit": "percent"})
    rows = [{"value": 412.0, "unit": "percent", "text": "412 %"}]
    fix_metric_rows(tctx, rows, windows)
    assert rows[0]["unit"] == "IOPS" and "%" not in rows[0]["text"]
    cells = [{"platform": "vmware", "kind": "fibrechannel", "properties": {
        "speed": {"value": 16, "raw": "16", "unit": None, "type": "number", "label": "Speed"}}}]
    fix_property_cells(tctx, cells)
    assert cells[0]["properties"]["speed"]["value"] == 16e9 and "Gb/s" in cells[0]["properties"]["speed"]["text"]


def test_power_frame_memory_ng_keeps_in_mib_is_said_in_gib(bench):
    _architecture(bench)
    obj = _obj(bench, "Server-9080-HEX", "power", "server")
    bench.ng.add("GET", property_definitions_path("power", "server"), response=[])
    _definitions(bench, "power", "server", [])
    bench.ng.add("GET", "global_status", params={"item_id": obj.item_id}, response=[])
    bench.ng.add("POST", "exporter/configuration", body={"uuids": [obj.item_id], "typed": True}, response=[{
        "item_id": obj.item_id, "label": obj.name, "hw_type": "power", "subsystem": "server", "configuration": {
            "CurrentAssignedMemoryToPartitions": {"value": 53504, "raw": "53504", "unit": None, "type": "number",
                                                  "label": "Assigned memory"}}}])
    answer = bench.run("read_properties", {"subject": {"object_ref": obj.ref}})
    ref = answer.refs_out.result_ref
    message = bench.compose({"kind": "property", "result_refs": [ref], "property": "CurrentAssignedMemoryToPartitions"},
                            fresh={ref})
    said = " ".join(one["text"] for one in message["claims"])
    assert "52.2 GiB" in said and "53504" not in said


def test_vmware_datastore_rates_are_read_as_the_collector_writes_them(bench):
    # read/write are bytes per second and read_avg/write_avg operations (vmw2rrd.pl:3694-3702), as NG defines them
    _architecture(bench)
    _definitions(bench, "vmware", "datastore", [
        {"metric": "read", "label": "Read", "long_label": "Data Read", "unit": "bytes_per_second"},
        {"metric": "read_avg", "label": "Read", "long_label": "IO Read", "unit": "IOPS"}])
    obj = _obj(bench, "vmfs-prod-01", "vmware", "datastore")
    for query, key in (("throughput", "read"), ("IOPS", "read_avg")):
        [entry] = bench.run("capabilities", {"object_ref": obj.ref, "query": query}).extras["concepts"]
        assert {one["key"] for one in entry["keys"] if one["role"] == "read"} == {key}, entry
    _measure, outcome = _read(bench, _obj(bench, "vmfs-prod-02", "vmware", "datastore"), "read", "bytes_per_second",
                              32e6)
    assert outcome.ok and "not used" not in json.dumps(outcome.to_json())


def test_a_truenas_total_latency_that_adds_read_and_write_is_not_offered(bench):
    _architecture(bench)
    _definitions(bench, "truenas", "drive", [{"metric": one, "label": one, "unit": "millisecond"}
                                             for one in ("resp_t", "resp_t_r", "resp_t_w")])
    bench.ng.add("POST", "architecture/items", body={"subject": {"subsystem": "drive", "hw_type": "truenas"},
                                                     "page": 1, "limit": 1}, response={"count": 0, "items": []})
    answer = bench.run("find_concepts", {"words": ["latency"], "platform": "truenas"})
    [entry] = answer.extras["concepts"]
    assert {one["key"] for one in entry["keys"]} == {"resp_t_r", "resp_t_w"}
    assert "resp_t" not in {one["key"] for one in answer.extras["candidates"] if one.get("type") == "metric"}
    # the refusal names the key to read instead
    [summed] = bench.catalog.bindings_of("truenas", "drive", "resp_t")
    refusal = refusal_for(tool_ctx(call=bench.ctx, catalog=bench.catalog, clock=bench.clock), None, summed, "Latency")
    assert refusal.detail["instead"] == {"measure_kind": "metric", "key": "resp_t_r"}


def test_storage_and_bus_keys_with_a_memory_name_never_answer_memory(bench):
    _architecture(bench)
    told = _told(bench, "linux", "zfs_pool", [("memory_allocated", "bytes", 3.2e13)], "used memory")
    assert "memory_allocated of linux zfs_pool" in told and "not read as used memory" in told
    told = _told(bench, "hpeilo", "chassis", [("mem", "percent", 12.0)], "used memory", name="chassis1")
    assert "mem of hpeilo chassis" in told


IN, OUT = ("bits_data_in", "bits_per_second", 8e8), ("bits_data_out", "bits_per_second", 4e8)


@pytest.mark.parametrize("platform, kind, reads, quantity, right", [
    ("3par", "volume", [("resp_t_w", "millisecond", 0.41)], "read latency", "resp_t_r"),
    ("fortiswitch", "physical", [OUT], "network traffic in", "bits_data_in"),
    ("fortiswitch", "physical", [OUT], "inbound traffic", "bits_data_in"),
    ("fortiswitch", "physical", [("utilization_out", "percent", 30.0)], "port utilization in", "utilization_in"),
    ("fortiswitch", "physical", [IN, OUT], "traffic in and out", None),
    ("fortiswitch", "physical", [IN, OUT], "network traffic out", None),
    # a total answers neither direction alone: both keys are named at once
    ("vmware", "vm", [("network_usage", "bytes_per_second", 9e5)], "traffic in and out",
     "network_received and network_transmitted"),
    # 'in' before a unit names no direction
    ("fortiswitch", "physical", [OUT], "network traffic in Mb/s", None)])
def test_a_direction_asked_is_answered_by_a_key_of_it_in_some_part(bench, platform, kind, reads, quantity, right):
    _architecture(bench)
    told = _told(bench, platform, kind, reads, quantity)
    if right:
        assert f"read {right} of the same objects" in told, told
    else:
        assert "catalogue does not read" not in told, told


@pytest.mark.parametrize("quantity", ["network data rate", "received bytes per second", "NIC transfer rate in MB/s"])
def test_a_network_rate_is_never_sent_back_to_disk_throughput(bench, quantity):
    _architecture(bench)
    told = _told(bench, "vmware", "vm", [("network_received", "bytes_per_second", 9e5)], quantity)
    assert "catalogue does not read" not in told, told


def test_a_link_utilization_percent_is_answered_by_a_percent_never_by_traffic(bench):
    _architecture(bench)
    told = _told(bench, "fortiswitch", "physical", [("bits_data_in", "bits_per_second", 8e8)],
                 "port utilization percent")
    assert "read utilization_in of the same objects" in told


def test_alerts_send_the_model_to_ngs_alerting_never_to_a_gap(bench):
    _architecture(bench)
    for kind in ("volume", "device"):
        _definitions(bench, "3par", kind, [])
        bench.ng.add("POST", "architecture/items", body={"subject": {"subsystem": kind, "hw_type": "3par"},
                                                         "page": 1, "limit": 1}, response={"count": 0, "items": []})
    answer = bench.run("find_concepts", {"words": ["alerts"], "platform": "3par"})
    assert "not_collected" not in answer.summary
    [entry] = answer.extras["concepts"]
    assert entry["concept"] == "alerts" and "alerts_active" in entry["meaning"]
    assert len(json.dumps(entry, ensure_ascii=False)) <= 1500


@pytest.mark.parametrize("platform, kind, key, unit, value", [
    ("aws", "ec2", "NetworkIn", "bytes_per_second", 1.8e6),  # aws-service.ts divides by the period
    ("windows", "fixed_disk", "AvgDisksecPerRead", "millisecond", 2.5),  # hyp2rrd.pl:4615 stores ms
    ("proxmox", "vm", "mem_util_host", "percent", 49.0),  # mem/maxmem x 100
    ("solaris", "osagent", "mem_percent", "percent", 52.9),  # used without the client cache / size x 100
    ("sanbrcdrestapi", "sanport", "utilization_in", "percent", 40.0),
    ("linux", "san", "iops_read", "frames", 1200.0),  # frames per second, as NG says
    ("power", "server", "totalMem", "bytes", 68719476736)])
def test_a_value_the_lab_made_look_wrong_is_read_as_the_collector_stores_it(ctx, clock, signed_catalog, platform, kind,
                                                                           key, unit, value):
    row, notes = _rows(tool_ctx(call=ctx, catalog=signed_catalog, clock=clock), platform, kind, key, unit, value)
    assert (row["value"], row["unit"], notes) == (value, unit, []) and "not_used" not in row, row


def test_the_memory_of_the_real_power_hmc_is_offered_and_read_in_bytes(ctx, clock, signed_catalog):
    tctx = tool_ctx(call=ctx, catalog=signed_catalog, clock=clock)
    for word, key in (("total memory", "totalMem"), ("free memory", "availableMem")):
        [entry], _refs = concept_entries(tctx, None, None, [word], [("power", "server")])
        assert key in {one["key"] for one in entry["keys"]}, entry
    hypervisor = _cell(tctx, "power", "server", "MemoryUsedByHypervisor", 9663676416)
    assert hypervisor["text"] == "9 GiB", hypervisor


@pytest.mark.parametrize("platform, kind, key, value, unit, said", [
    ("firewallcisco", "physical", "speed", 10000, "bits_per_second", "10 Gb/s"),  # Mb/s, FirewallCisco.pm:1256
    ("fortiswitch", "physical", "speed_mbps", 10000, None, "10 Gb/s"),
    ("nimble", "fcport", "speed_gbs", 16, None, "16 Gb/s"),
    ("quantumscalar", "fcport", "speed_actual", 8, None, "8 Gb/s"),
    ("unity", "ethport", "speed", 25000000000, None, "25 Gb/s")])
def test_a_link_speed_is_read_in_its_unit(ctx, clock, signed_catalog, platform, kind, key, value, unit, said):
    cell = _cell(tool_ctx(call=ctx, catalog=signed_catalog, clock=clock), platform, kind, key, value, unit)
    assert cell["text"] == said, cell


def test_disk_latency_of_a_vmware_vm_is_said_as_not_collected(bench):
    # NG keeps latency per datastore, never per VM or host
    _architecture(bench)
    _definitions(bench, "vmware", "vm", [{"metric": "disk_read", "label": "Disk read", "unit": "bytes_per_second"}])
    obj = _obj(bench, "db01", "vmware", "vm")
    ref = bench.run("capabilities", {"object_ref": obj.ref, "query": "disk latency"}).refs_out.result_ref
    message = bench.compose({"kind": "unavailable", "unavailable_reason": "not_collected", "result_refs": [ref],
                             "subject": {"object_refs": [obj.ref]}}, fresh={ref})
    [claim] = message["claims"]
    assert claim["verification"]["passed"] and claim["text"].startswith("XorMon does not collect latency for VMware")


def test_a_verdict_from_simulator_values_refuses_nothing_and_a_unit_ng_states_needs_code(tmp_path):
    importer = _tool("import_catalog_concepts")
    seen = {"sql": "select 1", "items_with_values": 8, "plausible": False, "plausibility": "0/8 items match"}
    (tmp_path / "vykon").mkdir()
    (tmp_path / "vykon" / "latency.json").write_text(json.dumps({
        "concept": "latency", "meaning_en": "time of one operation", "admin_words_en": [], "platforms_without": [],
        "bindings": [
            {"platform": "linux", "kind": "server", "source": "metric", "key": "lat", "role": "total", "ng_unit": "ms",
             "verified_40": seen},
            {"platform": "linux", "kind": "disk", "source": "metric", "key": "lat_s", "role": "total", "ng_unit": "ms",
             "verified_40": {**seen, "plausible": True}, "unit_fix": {"unit": "s", "evidence": "lab avg 0.003"}},
            {"platform": "linux", "kind": "lun", "source": "metric", "key": "lat_s", "role": "total", "ng_unit": "ms",
             "verified_40": {**seen, "plausible": True},
             "unit_fix": {"unit": "s", "evidence": "the collector copies seconds (Lun.pm:310)"}}]}),
        encoding="utf-8")
    _concepts, bindings, _gaps = importer.build(tmp_path)
    found = {(one["kind"], one["key"]): one for one in bindings}
    assert found[("server", "lat")]["evidence"] == "unverified" and "do_not_use" not in found[("server", "lat")]
    assert "unit_fix" not in found[("disk", "lat_s")] and found[("lun", "lat_s")]["unit_fix"] == {"unit": "s"}
