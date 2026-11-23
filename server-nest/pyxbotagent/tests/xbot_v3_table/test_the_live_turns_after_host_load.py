"""The live turns of 8. 10. (claude-sonnet-5 on .40, after host load went live): what the person's sentence asks
binds the answer whatever the model declared; a query of several words is matched word by word; read_table takes a
set of any size; a call put right later is no reason for a refusal; a capacity table answers a capacity ask; and
'host' is answered by the host kinds a ranking read, said by their kind."""

from __future__ import annotations

import json
from typing import Any

import pytest

from pyxbotagent.agent import prompt
from pyxbotagent.agent.loop import ToolRefusal
from pyxbotagent.agent.runner import default_registry, turn_names, words_put_right
from pyxbotagent.catalog import load_catalog
from pyxbotagent.compose import ComposeEnv, compose_answer
from pyxbotagent.compose.asked import coverage_gaps
from pyxbotagent.compose.base import SeenRefusal
from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.core.scope_ask import ScopeWord
from pyxbotagent.testing import tool_ctx
from pyxbotagent.testing.fake_ng import Recording, request_key
from tests.xbot_capacity.test_capacity_table import world

from .conftest import LAST_WEEK, Estate
from .test_metric_evidence_stands_on_the_concepts_of_the_sentence import (DEVICE, SENTENCE, SIX, catalog,  # noqa: F401
                                                                          volumes)

ESERIES_UNSHOWN = ("The read IOPS, write IOPS, read throughput, write throughput, read latency and write latency "
                   "of the E-series Volumes are not shown in this answer.")
COMPELLENT_UNSHOWN = ("The read IOPS, write IOPS, read throughput, write throughput, read latency and write latency "
                      "of the Dell Compellent Volumes are not shown in this answer.")
REPHRASED = ("Read and write IOPS and latency of the volumes of SIM - eseries and Compellent, average over the last 7 "
             "days, sorted by write latency")


@pytest.fixture
def lenovo(volumes, run, ctx, store, clock, catalog):
    """SIM - eseries picked (o_1), its volumes listed under it, the Compellent volumes by platform, and their union;
    compose(drafts(refs), asked, sentence) -> (gaps said, gaps told, the parts)."""
    device = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=DEVICE, platform="eseries", kind="device",
                       name="SIM - eseries", verified_by="search", verified_at=clock(), status="confirmed",
                       candidates_found=1, origin=Origin(turn_seq=1, how="picked", phrase="SIM - eseries"))
    store.put_object_ref(ctx, device)
    eseries = run("list_objects", {"scope": {"kind": "volume", "container_ref": device.ref}})
    compellent = run("list_objects", {"scope": {"platform": "compellent", "kind": "volume"}})
    union = run("combine_selections", {"op": "union", "a": eseries.refs_out.selection_ref,
                                       "b": compellent.refs_out.selection_ref})
    offered = run("capabilities", {"scope": {"kind": "volume", "platforms": ["eseries", "compellent"]},
                                   "kind_of": "metrics"}).refs_out.measure_refs
    refs = {"eseries": eseries, "compellent": compellent, "union": union}

    def table(over: str, labels: tuple[str, ...]) -> str:
        return run("read_table", {"selection_ref": refs[over].refs_out.selection_ref,
                                  "columns": [[one.ref for one in offered if one.label == label] for label in labels],
                                  "period": LAST_WEEK, "values": "avg"}).refs_out.result_ref

    def compose(drafts: list[dict[str, Any]], asked: list[dict[str, Any]], sentence: str = SENTENCE,
                refusals: list[SeenRefusal] = ()) -> tuple[list[str], list[str], list[Any]]:
        fresh = {one["result_refs"][0] for one in drafts if one.get("result_refs")} | {
            one.refs_out.result_ref for one in refs.values()}
        env = ComposeEnv(ctx=ctx, store=store, ng=None, clock=clock, turn_seq=1, catalog=catalog,
                         fresh_results=fresh, asked=asked, sentence=sentence, refusals=list(refusals),
                         names=turn_names(tool_ctx(call=ctx, catalog=catalog, clock=clock), store, fresh))
        composed = compose_answer(drafts, env)
        gaps = coverage_gaps(composed, env)
        return [gap.said for gap in gaps], [gap.told for gap in gaps], composed.parts

    compose.table = table  # type: ignore[attr-defined]
    compose.refs = refs  # type: ignore[attr-defined]
    return compose


def test_a_bare_list_of_the_volumes_never_stands_for_the_measures_the_sentence_asks(lenovo):
    # b1d8c185: after the put-right round, a count over the union of the listings and an ask that names no measure
    union = lenovo.refs["union"].refs_out.result_ref
    said, told, _parts = lenovo([{"kind": "count", "result_refs": [union]}], [
        {"form": "which", "about": [], "quantity": "storage volumes from SIM - eseries and Compellent"}])
    assert {ESERIES_UNSHOWN, COMPELLENT_UNSHOWN} <= set(said), said
    assert any("read_table over the set of those objects" in one and "read_io" in one for one in told), told
    # the table of the six measures over the union answers it
    full = lenovo.table("union", SIX)
    assert lenovo([{"kind": "count", "result_refs": [full]}], [
        {"form": "which", "about": [], "quantity": "storage volumes from SIM - eseries and Compellent"}])[0] == []


def test_a_table_over_one_platform_beside_a_bare_list_of_the_other_leaves_the_other_asked(lenovo):
    # 3a6929c5: the E-series table with the four measures, the 56 Compellent volumes only counted
    eseries = lenovo.table("eseries", ("IO Read", "IO Write", "Latency Read", "Latency Write"))
    drafts = [{"kind": "count", "result_refs": [lenovo.refs["compellent"].refs_out.result_ref]},
              {"kind": "count", "result_refs": [eseries],
               "subject": {"selection_ref": lenovo.refs["eseries"].refs_out.selection_ref}}]
    asked = [{"form": "contents", "about": [lenovo.refs["eseries"].refs_out.selection_ref], "evidence": "metric",
              "quantity": "read and write IOPS and latency"}]
    said = lenovo(drafts, asked, sentence=REPHRASED)[0]
    assert [one for one in said if "not shown" in one] == [
        "The read IOPS, write IOPS, latency and write latency of the Dell Compellent Volumes are not shown in this "
        "answer."], said


def test_a_query_of_several_words_offers_the_measures_of_each_word(lenovo, run):
    # 3a6929c5: 'iops latency' named no single measure and the model gave up; each word names measures of its own
    offer = run("capabilities", {"scope": {"kind": "volume", "platforms": ["eseries", "compellent"]},
                                 "query": "iops latency"})
    labels = {one.label for one in offer.refs_out.measure_refs}
    assert {"IO Read", "IO Write", "Latency Read", "Latency Write"} <= labels and (
        "offers no metric or property matching" not in json.dumps(offer.to_json())), (labels, offer.notes)


def test_read_table_says_it_takes_a_set_of_any_size():
    # d02696a7: '72 volumes exceeds the 50-object limit for a read_table call'
    registry = default_registry()
    offered = {one["name"]: one for one in prompt.tool_schemas(registry, prompt.offered_tools(registry))}
    assert offered["read_table"]["parameters"]["properties"]["selection_ref"]["description"] == (
        "A set of any size: the table pages its rows. The 50-object limit is read_series' and a chart's, never this "
        "table's.")


def test_a_refusal_put_right_by_a_later_call_is_no_reason_and_what_was_read_is_said(lenovo, store, ctx, clock):
    # d02696a7 / b66766f6: the scope word refused first, the same tool answered later; the answer then gave up
    trace = [{"kind": "tool", "tool": "search_objects", "ok": False, "refusal_code": "unknown_scope_value"},
             {"kind": "tool", "tool": "search_objects", "ok": True, "refs_out": []}]
    refused = ToolRefusal("search_objects", "unknown_scope_value", "kind 'storage' is not recorded on any platform "
                          "of class 'storage' in this installation.")
    # a refusal naming an object is never put right by another call's answer
    about = ToolRefusal("read_metrics", "unknown_scope_value", "kind 'x' is not recorded", refs=("o_9",))
    assert (words_put_right(trace, [refused]), words_put_right(trace + [
        {"kind": "tool", "tool": "read_metrics", "ok": False, "refusal_code": "unknown_scope_value"},
        {"kind": "tool", "tool": "read_metrics", "ok": True}], [refused, about])) == ([True], [True, False])
    seen = SeenRefusal.of(refused.tool, refused.code, refused.message, words_put_right=True)
    _said, _told, parts = lenovo([{"kind": "unavailable", "result_refs": [], "unavailable_reason": "other",
                                   "note": "Placeholder - will be replaced"}], [], refusals=[seen])
    text = parts[0].claim["text"]
    assert "not recorded" not in text and "I listed 2 E-series Volumes on SIM - eseries and 2 Dell Compellent " \
                                          "Volumes, but did not read their read IOPS, write IOPS, read throughput, " \
                                          "write throughput, read latency and write latency." in text, text


def test_a_capacity_table_answers_a_capacity_ask(fake_ng, run, ctx, store, clock, catalog):
    # ca5aadcb: the pools' total, used and free, the model declaring configuration properties
    table = run("read_capacity_table", world(fake_ng)).refs_out.result_ref
    env = ComposeEnv(ctx=ctx, store=store, ng=None, clock=clock, turn_seq=1, catalog=catalog, fresh_results={table},
                     sentence="Capacity of all storage pools in TB",
                     asked=[{"form": "contents", "about": [], "evidence": "property",
                             "quantity": "storage pool capacity (total, used, free) in TB"}])
    composed = compose_answer([{"kind": "count", "result_refs": [table]}], env)
    said = [gap.said for gap in coverage_gaps(composed, env)]
    assert "The requested configuration properties are not shown in this answer." not in said, said
    # d7dccc2a: the same table, the model declaring metrics
    env.asked = [{"form": "contents", "about": [], "evidence": "metric",
                  "quantity": "storage pool capacity (total, used, free) in TB"}]
    said = [gap.said for gap in coverage_gaps(compose_answer([{"kind": "count", "result_refs": [table]}], env), env)]
    assert "The contents asked for are not shown here." not in said, said
    # live 11 Oct: the same table, the model declaring no evidence - no "contents not shown" over the whole table
    from pyxbotagent.core.scope_ask import ScopeWord

    def kind(word: str, key: str) -> ScopeWord:
        return ScopeWord(word=word, as_="kind", label=key.title(), class_="storage", platforms=("eseries",), kind=key)

    env.named = [kind("pools", "pool")]
    env.asked = [{"form": "contents", "about": [], "evidence": None,
                  "quantity": "storage pools with capacity (total, used, free)"}]
    said = [gap.said for gap in coverage_gaps(compose_answer([{"kind": "count", "result_refs": [table]}], env), env)]
    assert "The contents asked for are not shown here." not in said, said
    # counterexample: the volumes in each pool are no contents the pools' own table shows, nor is any evidence
    env.named = [kind("volumes", "volume"), kind("pool", "pool")]
    for evidence in (None, "inventory"):
        env.asked = [{"form": "contents", "about": [], "evidence": evidence,
                      "quantity": "the volumes in each storage pool"}]
        said = [gap.said for gap in coverage_gaps(compose_answer([{"kind": "count", "result_refs": [table]}], env),
                                                  env)]
        assert "The contents asked for are not shown here." in said, (evidence, said)
    env.named = []
    # a capacity table answers no other property asked
    env.asked = [{"form": "contents", "about": [], "evidence": "property", "quantity": "firmware of the pools"}]
    assert "The requested configuration properties are not shown in this answer." in [
        gap.said for gap in coverage_gaps(compose_answer([{"kind": "count", "result_refs": [table]}], env), env)]


ESXI = {"cpu_utilization_percent": ("CPU %", "percent"), "memory_active": ("Memory Active", "bytes")}
ESX = [("esx-1", "esxi-01", "cluster"), ("esx-2", "esxi-02", "cluster"), ("esx-3", "esxi-03", "cluster")]


def test_the_busiest_host_ranked_among_esxi_hosts_by_cpu_stands_and_says_what_was_not_ranked(
        fake_ng, run, ctx, store, clock, catalog):
    # af3c54c4: 'Which host is the busiest?' ranked the ESXi hosts by CPU, and R-SUBJECT refused it
    estate = Estate(fake_ng, class_="virtualization", platform="vmware", kind="esxi", members=ESX,
                    metrics={key: (label, unit, {one[0]: 10.0 * (at + 1) for at, one in enumerate(ESX)})
                             for key, (label, unit) in ESXI.items()}, labels=("Virtualization", "VMware", "ESXi"))
    Estate(fake_ng, class_="virtualization", platform="nutanix", kind="host", members=[("nx-1", "nx01", "cl")],
           metrics={"cpu_utilization_percent": ("CPU %", "percent", {"nx-1": 5.0})},
           labels=("Virtualization", "Nutanix", "Host"))
    path = "architecture/class/virtualization/hw_types"
    fake_ng._queues[request_key("GET", path)] = [Recording(method="GET", path=path, response=[
        {"hw_type": "vmware", "label": "VMware"}, {"hw_type": "nutanix", "label": "Nutanix"}])]
    scope = {"platform": "vmware", "kind": "esxi"}
    run("capabilities", {"scope": {"platform": "nutanix", "kind": "host"}, "query": "cpu"})
    cpu = next(one.ref for one in run("capabilities", {"scope": scope, "query": "cpu"}).refs_out.measure_refs
               if one.label == "CPU %")
    estate.ranked("cpu_utilization_percent", direction="desc", limit=1)
    ranked = run("read_metrics", {"subject": {"scope": scope}, "measure_ref": cpu, "period": LAST_WEEK,
                                  "ordering": {"direction": "desc", "limit": 1}})
    host = ScopeWord(word="host", as_="kind", label="Host", class_="virtualization", platforms=("nutanix",),
                     kind="host")
    fresh = {ranked.refs_out.result_ref}
    env = ComposeEnv(ctx=ctx, store=store, ng=None, clock=clock, turn_seq=1, catalog=catalog, fresh_results=fresh,
                     sentence="Which host is the busiest?", named=[host],
                     names=turn_names(tool_ctx(call=ctx, catalog=catalog, clock=clock), store, fresh))
    claim = compose_answer([{"kind": "ranking", "result_refs": [ranked.refs_out.result_ref], "top_n": 1}],
                           env).parts[0].claim
    assert (claim["verification"]["passed"], "ESXi" in claim["text"], "CPU" in claim["text"],
            "Only ESXis were ranked; other host kinds, among them Nutanix Hosts, were not." in claim["text"]
            ) == (True, True, True, True), (
        claim["text"], claim["verification"])


def _gaps(ctx, store, clock, catalog, fresh, sentence, asked, drafts, named=()) -> list[str]:
    env = ComposeEnv(ctx=ctx, store=store, ng=None, clock=clock, turn_seq=1, catalog=catalog,
                     fresh_results=set(fresh), asked=asked, sentence=sentence, named=list(named),
                     names=turn_names(tool_ctx(call=ctx, catalog=catalog, clock=clock), store, set(fresh)))
    return [gap.said for gap in coverage_gaps(compose_answer(drafts, env), env)]


def test_a_list_kept_to_the_asked_condition_shows_what_it_was_kept_by(fake_ng, run, ctx, store, clock, catalog):
    # the datastores with less than 10 GB free and the ports that are down are listed by the condition itself
    members = [("ds-1", "ds01", "dc"), ("ds-2", "ds02", "dc"), ("ds-3", "ds03", "dc")]
    Estate(fake_ng, class_="virtualization", platform="vmware", kind="datastore", members=members,
           properties={"ds_freeSpace": ("Free Space", "bytes", "number", {"ds-1": 1e9, "ds-2": 5e11, "ds-3": 2e9})},
           labels=("Virtualization", "VMware", "Datastore")).table()
    listed = run("list_objects", {"scope": {"platform": "vmware", "kind": "datastore"}}).refs_out.selection_ref
    kept = run("narrow_selection", {"selection_ref": listed, "conditions": [
        {"key": "ds_freeSpace", "op": "lt", "value": 10e9}]}).refs_out.result_ref
    assert _gaps(ctx, store, clock, catalog, [kept], "Which datastores have less than 10 GB free space?",
                 [{"form": "which", "about": [listed], "evidence": "property", "quantity": "free space below 10 GB"}],
                 [{"kind": "count", "result_refs": [kept]}]) == []


def test_ports_kept_to_their_state_show_the_state(fake_ng, run, ctx, store, clock, catalog):
    members = [("p-1", "port1", "sc"), ("p-2", "port2", "sc")]
    Estate(fake_ng, class_="storage", platform="compellent", kind="fcport", members=members,
           properties={"status": ("Status", None, "string", {"p-1": "Up", "p-2": "Down"})},
           labels=("Storage", "Dell Compellent", "FC Port")).table()
    listed = run("list_objects", {"scope": {"platform": "compellent", "kind": "fcport"}}).refs_out.selection_ref
    kept = run("narrow_selection", {"selection_ref": listed, "conditions": [
        {"key": "status", "op": "eq", "value": "Down"}]}).refs_out.result_ref
    assert _gaps(ctx, store, clock, catalog, [kept], "Which ports are down on the Compellent?",
                 [{"form": "which", "about": [listed], "evidence": "property",
                   "quantity": "ports whose status is down"}],
                 [{"kind": "count", "result_refs": [kept]}]) == []


def test_a_phrase_the_sentence_reads_as_a_kind_asks_no_measure(fake_ng, run, ctx, store, clock, catalog):
    # 'the shared processor pool DefaultPool' is where the LPARs are, read as the kind pool, not its size
    members = [("l-1", "aix01", "DefaultPool"), ("l-2", "aix02", "DefaultPool")]
    Estate(fake_ng, class_="virtualization", platform="power", kind="vm", members=members,
           metrics={"cpu_utilization_percent": ("CPU %", "percent", {"l-1": 1.0, "l-2": 2.0})},
           labels=("Virtualization", "IBM Power", "LPAR"))
    listed = run("list_objects", {"scope": {"platform": "power", "kind": "vm"}})
    words = [ScopeWord(word="LPARs", as_="kind", label="LPAR", class_="virtualization", platforms=("power",),
                       kind="vm"),
             ScopeWord(word="shared processor pool", as_="kind", label="Shared CPU Pool", class_="virtualization",
                       platforms=("power",), kind="pool")]
    env = ComposeEnv(ctx=ctx, store=store, ng=None, clock=clock, turn_seq=1, catalog=catalog,
                     fresh_results={listed.refs_out.result_ref}, named=words,
                     sentence="Which LPARs are in the shared processor pool DefaultPool?",
                     asked=[{"form": "which", "about": [listed.refs_out.selection_ref], "evidence": "inventory",
                             "quantity": "LPARs in DefaultPool"}])
    composed = compose_answer([{"kind": "count", "result_refs": [listed.refs_out.result_ref]}], env)
    assert ([part.claim["verification"]["passed"] for part in composed.parts],
            [gap.said for gap in coverage_gaps(composed, env)]) == ([True], [])


def test_a_measure_asked_of_one_kind_is_not_asked_of_another_listed_beside(fake_ng, run, ctx, store, clock, catalog):
    # the VMs of esx01 listed, the CPU utilization of the host shown: the VMs owe no CPU column
    path = "architecture/class/virtualization/hw_type/vmware/subsystems"
    Estate(fake_ng, class_="virtualization", platform="vmware", kind="vm",
           members=[("vm-1", "vm01", "esx01"), ("vm-2", "vm02", "esx01")],
           metrics={"cpu_utilization_percent": ("CPU", "percent", {"vm-1": 1.0, "vm-2": 2.0})},
           labels=("Virtualization", "VMware", "VM"))
    Estate(fake_ng, class_="virtualization", platform="vmware", kind="esxi", members=[("h-1", "esx01", "cl")],
           metrics={"cpu_utilization_percent": ("CPU", "percent", {"h-1": 40.0})},
           labels=("Virtualization", "VMware", "ESXi")).table()
    fake_ng._queues[request_key("GET", path)] = [Recording(method="GET", path=path, response=[
        {"subsystem": "vm", "label": "VM"}, {"subsystem": "esxi", "label": "ESXi"}])]
    vms = run("list_objects", {"scope": {"platform": "vmware", "kind": "vm"}})
    hosts = run("list_objects", {"scope": {"platform": "vmware", "kind": "esxi"}}).refs_out.selection_ref
    cpu = run("capabilities", {"scope": {"platform": "vmware", "kind": "esxi"}, "kind_of": "metrics"}
              ).refs_out.measure_refs[0].ref
    table = run("read_table", {"selection_ref": hosts, "columns": [[cpu]], "period": LAST_WEEK,
                               "values": "avg"}).refs_out.result_ref
    assert _gaps(ctx, store, clock, catalog, [vms.refs_out.result_ref, table],
                 "List the VMs on esx01 and show the CPU utilization of the host over the last week",
                 [{"form": "which", "about": [vms.refs_out.selection_ref], "evidence": "inventory",
                   "quantity": "VMs on esx01"},
                  {"form": "value", "about": [hosts], "evidence": "metric",
                   "quantity": "average CPU utilization of esx01 over the last week"}],
                 [{"kind": "count", "result_refs": [vms.refs_out.result_ref]},
                  {"kind": "count", "result_refs": [table]}]) == []


def test_what_xormon_records_is_answered_without_its_values(lenovo, ctx, store, clock, catalog):
    # 'Does XorMon record latency for Compellent volumes?': the volumes listed, answered from what is recorded
    from types import SimpleNamespace

    from pyxbotagent.compose.evidence import sentence_concepts_unshown

    env = ComposeEnv(ctx=ctx, store=store, ng=None, clock=clock, turn_seq=1, catalog=catalog,
                     fresh_results={lenovo.refs["compellent"].refs_out.result_ref},
                     sentence="Does XorMon record latency for Compellent volumes?")
    said = [[one for _told, one in sentence_concepts_unshown(env, [SimpleNamespace(claim={"kind": kind})])]
            for kind in ("about", "unavailable")]
    assert said == [[], ["The latency of the compellent volumes is not shown in this answer."]], said


def test_capabilities_of_one_kind_says_each_word_and_the_whole_offer(fake_ng, run):
    keys = {"cpu_util": ("CPU", "percent"), "mem_util": ("Memory %", "percent"), "load_avrg": ("Load Average", "count"),
            "read_iops": ("IO Read", "IOPS"), "received_bytes": ("LAN In", "bytes_per_second")}
    Estate(fake_ng, class_="virtualization", platform="linux", kind="server", members=[("ng-1", "ng-all-tech", "lx")],
           metrics={key: (label, unit, {"ng-1": 1.0}) for key, (label, unit) in keys.items()},
           labels=("Virtualization", "OS Agent", "Server"))
    offer = run("capabilities", {"scope": {"platform": "linux", "kind": "server"}, "query": "cpu memory"})
    labels = [one.label for one in offer.refs_out.measure_refs]
    assert ({"CPU", "Memory %"} <= set(labels), offer.summary["of"],
            any(one.startswith("No single measure has every word of 'cpu memory'") for one in offer.notes),
            any(one.startswith(f"This offer lists {len(labels)} of the 5 measures") for one in offer.notes)) == (
        True, 5, True, True), (labels, offer.summary, offer.notes)


def test_a_refusal_about_a_platform_is_put_right_only_by_a_read_of_that_platform(lenovo, store, ctx, clock):
    # 'hyperv has no host' then a Windows listing: the Hyper-V reason stays; a later read of the platform clears it
    listing = {"kind": "tool", "tool": "list_objects", "ok": True,
               "refs_out": [lenovo.refs["compellent"].refs_out.result_ref]}
    trace = [{"kind": "tool", "tool": "list_objects", "ok": False, "refusal_code": "unknown_scope_value"}, listing]
    about = {"hyperv": ToolRefusal("list_objects", "unknown_scope_value", "platform 'hyperv' records no kind 'host'",
                                   detail={"platform": "hyperv", "kind": "host"}),
             "compellent": ToolRefusal("list_objects", "unknown_scope_value", "platform 'compellent' records no kind "
                                       "'disk'", detail={"platform": "compellent", "kind": "disk"})}
    tctx = tool_ctx(call=ctx, clock=clock)
    assert [words_put_right(trace, [one], store, tctx) for one in about.values()] == [[False], [True]]


def test_a_capacity_table_answers_only_capacity(fake_ng, run, ctx, store, clock, catalog):
    table = run("read_capacity_table", world(fake_ng)).refs_out.result_ref
    assert "The requested configuration properties are not shown in this answer." in _gaps(
        ctx, store, clock, catalog, [table], "Capacity and firmware of all storage pools",
        [{"form": "contents", "about": [], "evidence": "property", "quantity": "capacity and firmware of the pools"}],
        [{"kind": "count", "result_refs": [table]}])


def test_a_storage_node_is_no_host_of_the_busiest_question(fake_ng, run, ctx, store, clock, catalog):
    members = [("n-1", "node-a", "cluster"), ("n-2", "node-b", "cluster")]
    estate = Estate(fake_ng, class_="storage", platform="netapp", kind="node", members=members,
                    metrics={"cpu_busy": ("CPU %", "percent", {"n-1": 30.0, "n-2": 60.0})},
                    labels=("Storage", "NetApp", "Node"))
    scope = {"platform": "netapp", "kind": "node"}
    cpu = run("capabilities", {"scope": scope, "query": "cpu"}).refs_out.measure_refs[0].ref
    estate.ranked("cpu_busy", direction="desc", limit=1)
    ranked = run("read_metrics", {"subject": {"scope": scope}, "measure_ref": cpu, "period": LAST_WEEK,
                                  "ordering": {"direction": "desc", "limit": 1}}).refs_out.result_ref
    server = ScopeWord(word="server", as_="kind", label="Server", class_="virtualization", platforms=("linux",),
                       kind="server")
    env = ComposeEnv(ctx=ctx, store=store, ng=None, clock=clock, turn_seq=1, catalog=catalog, fresh_results={ranked},
                     sentence="Which server is the busiest?", named=[server],
                     names=turn_names(tool_ctx(call=ctx, catalog=catalog, clock=clock), store, {ranked}))
    claim = compose_answer([{"kind": "ranking", "result_refs": [ranked], "top_n": 1}], env).parts[0].claim
    assert (claim["verification"]["passed"], claim["verification"]["rule"]) == (False, "R-SUBJECT"), claim
