"""'How busy is the host X?' (7. 10., ng-all-tech gave only a CPU chart): with no resource named, the catalogue's
host load gives the measures XorMon keeps for that kind of host, read together in one table; the answer check lets
that table through and sends CPU alone back. A named resource stays that resource; 'busiest' stays a CPU ranking."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.agent import prompt
from pyxbotagent.catalog import load_catalog
from pyxbotagent.compose import ComposeEnv, compose_answer
from pyxbotagent.compose.asked import coverage_gaps
from pyxbotagent.compose.concept_check import concept_of, sentence_mentions

from .conftest import LAST_WEEK, Estate

NOT_SHOWN = "The requested metric samples are not shown in this answer."
#: NG's keys of an OS agent's server (Virtualization.ts linux server), each with its label.
LINUX = {"cpu_util": ("CPU", "percent"), "load_avrg": ("Load Average", "count"), "mem_util": ("Memory %", "percent"),
         "pgs1": ("Page In", "bytes_per_second"), "pgs2": ("Page Out", "bytes_per_second"),
         "read_iops": ("IO Read", "IOPS"), "write_iops": ("IO Write", "IOPS"),
         "read_latency": ("Latency Read", "millisecond"), "write_latency": ("Latency Write", "millisecond"),
         "received_bytes": ("LAN In", "bytes_per_second"), "send_bytes": ("LAN Out", "bytes_per_second"),
         "cpu_idle": ("Idle", "percent"), "mem_fs_cache": ("FS Cache", "bytes")}
ESXI = {"cpu_utilization_percent": ("CPU", "percent"), "memory_active": ("Memory Active", "bytes"),
        "disk_read": ("Disk Read", "bytes_per_second"), "disk_write": ("Disk Write", "bytes_per_second"),
        "network_received": ("Network Received", "bytes_per_second"),
        "network_transmitted": ("Network Transmitted", "bytes_per_second"), "cpu_ready": ("CPU Ready", "percent")}
WINDOWS = {"cpu_usage_perc": ("CPU", "percent"), "memory_percent": ("Memory %", "percent"),
           "pages_input_persec": ("In", "bytes_per_second"), "disk_tranfers_persec": ("Paging 2", "percent"),
           "disk_reads_persec": ("Disk Reads", "IOPS"), "disk_writes_persec": ("Disk Writes", "IOPS"),
           "bytes_received_persec": ("Received", "bytes_per_second"), "bytes_sent_persec": ("Sent", "bytes_per_second")}
#: An HMC LPAR (power vm): the catalogue keeps no host-load set for it, only its CPU and memory.
LPAR = {"cpu_utilization_percent": ("CPU", "percent"), "utilizedMem": ("Utilized Memory", "bytes"),
        "entitledProcUnitsPercent": ("Entitled %", "percent")}
HOSTS = {"linux": ("linux", "server", LINUX, [("ng-1", "ng-all-tech", "linux"), ("pg-1", "Paging01", "linux"),
                                              ("sw-1", "swap", "linux")],
                   ("Virtualization", "OS Agent", "Server")),
         "esxi": ("vmware", "esxi", ESXI, [("esx-1", "esx01", "cluster")], ("Virtualization", "VMware", "ESXi")),
         "windows": ("windows", "server", WINDOWS, [("win-1", "win01", "domain")],
                     ("Virtualization", "Windows / Hyper-V", "Server")),
         "lpar": ("power", "vm", LPAR, [("lp-1", "aix01", "p10")], ("Virtualization", "IBM Power", "LPAR"))}


@pytest.fixture
def catalog():
    return load_catalog(None)


@pytest.fixture
def host(fake_ng, run, ctx, store, clock, catalog):
    """host(name) -> read(sentence, quantity, labels=None) -> (keys of host load, its notes, gaps said, all passed):
    one table over the hosts of a kind, of the host-load keys the catalogue gives there or of the labels named."""
    def make(name: str):
        platform, kind, keys, members, labels = HOSTS[name]
        Estate(fake_ng, class_="virtualization", platform=platform, kind=kind, members=members,
               metrics={key: (label, unit, {one[0]: 5.0 + at for one in members})
                        for at, (key, (label, unit)) in enumerate(keys.items())}, labels=labels).table()
        scope = {"platform": platform, "kind": kind}
        listed = run("list_objects", {"scope": scope}).refs_out.selection_ref
        offer = run("capabilities", {"scope": scope, "kind_of": "metrics", "query": "host load"})
        entry = next((one for one in offer.extras.get("concepts", []) if one["concept"] == "host_load"), {"keys": []})
        refs = {one["key"]: one["ref"] for one in entry["keys"]}
        labelled = {one.label: one.ref for one in run("capabilities", {"scope": scope, "kind_of": "metrics"}
                                                      ).refs_out.measure_refs}

        def read(sentence: str, quantity: str, labels: list[str] | None = None
                 ) -> tuple[list[str], list[str], list[str], bool]:
            columns = [[labelled[label]] for label in labels] if labels else [[ref] for ref in refs.values()]
            table = run("read_table", {"selection_ref": listed, "columns": columns, "period": LAST_WEEK,
                                       "values": "avg"}).refs_out.result_ref
            env = ComposeEnv(ctx=ctx, store=store, ng=None, clock=clock, turn_seq=1, catalog=catalog,
                             fresh_results={table}, sentence=sentence,
                             asked=[{"form": "value", "about": [listed], "evidence": "metric", "quantity": quantity}])
            composed = compose_answer([{"kind": "count", "result_refs": [table]}], env)
            return (list(refs), offer.notes, [gap.said for gap in coverage_gaps(composed, env)],
                    all(part.claim["verification"]["passed"] for part in composed.parts))
        return read
    return make


def test_how_busy_a_linux_host_is_reads_every_load_measure_and_never_cpu_alone(host):
    read = host("linux")
    sentence, quantity = "How busy is the host ng-all-tech?", "how busy ng-all-tech is"
    offered, notes, said, passed = read(sentence, quantity)
    # CPU, load average, memory, paging, disk IOPS and LAN in and out: one column each, eight at most
    assert offered == ["cpu_util", "load_avrg", "mem_util", "pgs1", "read_iops", "write_iops", "received_bytes",
                       "send_bytes"], offered
    # the offer says to read them together, and never that no measure has the words
    assert [one.split(":")[0] for one in notes] == [
        "extras.concepts reads host load as XorMon's measures of it here, one per role, not as one measure"], notes
    assert (said, passed) == ([], True)
    for alone in (["CPU"], ["CPU", "Memory %", "IO Read", "LAN In"]):
        assert NOT_SHOWN in read(sentence, quantity, alone)[2], alone
    # a named resource is that resource: the CPU alone answers it, however the sentence names it
    for named in ("How busy is the CPU of ng-all-tech?", "How busy is ng-all-tech's CPU?", "How busy is CPU on "
                  "ng-all-tech?"):
        assert read(named, "CPU utilization of ng-all-tech", ["CPU"])[2:] == ([], True), named


def test_how_busy_other_kinds_of_host_are_reads_the_measures_each_kind_has(host):
    offered, _notes, said, passed = (esxi := host("esxi"))("How busy is esx01?", "how busy esx01 is")
    assert (offered, said, passed) == (["cpu_utilization_percent", "memory_active", "disk_read", "disk_write",
                                        "network_received", "network_transmitted"], [], True)
    assert NOT_SHOWN in esxi("How busy is esx01?", "how busy esx01 is", ["CPU", "Memory Active"])[2]


def test_windows_disk_load_is_its_reads_and_writes(host):
    # Windows disk load is its reads and writes per second, never NG's 'Paging 2'
    offered, _notes, said, passed = host("windows")("How busy is the server win01?", "how busy win01 is")
    assert (offered, said, passed) == (["cpu_usage_perc", "memory_percent", "pages_input_persec",
                                        "disk_reads_persec", "disk_writes_persec", "bytes_received_persec",
                                        "bytes_sent_persec"], [], True)


def test_a_kind_without_a_host_load_set_answers_with_the_parts_it_has(host):
    read = host("lpar")
    offered, notes, said, passed = read("How busy is the LPAR aix01?", "how busy aix01 is", ["CPU", "Utilized Memory"])
    # no keys of its own: the offer says to read the CPU and memory the kind has and to say what the answer rests on
    assert (offered, any(one.startswith("The catalogue keeps no host load set for this kind") for one in notes)) == (
        [], True), notes
    assert (said, passed, NOT_SHOWN in read("How busy is the LPAR aix01?", "how busy aix01 is", ["CPU"])[2]) == (
        [], True, True)


def test_concepts_said_of_a_linux_host_are_shown_by_their_own_measures(host):
    linux = host("linux")
    week = "over the last 7 days"
    # the busy share, not idle; memory in use, not file-system cache; a server called Paging01 asks no paging
    assert (NOT_SHOWN in linux(f"Show the CPU utilization of the servers {week}.", f"average CPU utilization {week}",
                               ["Idle"])[2],
            linux(f"Show the CPU utilization of the servers {week}.", f"average CPU utilization {week}", ["CPU"])[2],
            NOT_SHOWN in linux(f"Show the memory usage of the servers {week}.", f"average memory usage {week}",
                               ["FS Cache"])[2],
            linux(f"How much memory is in use on the servers {week}?", f"average memory in use {week}",
                  ["Memory %"])[2],
            linux(f"Show the CPU utilization of Paging01 {week}.", f"average CPU utilization of Paging01 {week}",
                  ["CPU"])[2]) == (True, [], True, [], [])


def test_a_concept_said_in_a_bare_word_or_beside_a_name_stays_asked(host):
    linux, week = host("linux"), "over the last 7 days"
    # 'and memory' is no concept phrase, but the restatement names memory usage: it is asked as well
    cpu_memory = (f"Show CPU utilization and memory of the servers {week}.",
                  f"average CPU utilization and memory usage {week}")
    # a server called swap does not hide the swap activity asked of it
    swap = (f"Show CPU utilization and swap activity of swap {week}.",
            f"average CPU utilization and swap activity {week}")
    # host load named beside one of its parts is still asked whole
    both = (f"How busy is the host ng-all-tech and its CPU {week}?", f"how busy ng-all-tech is {week}")
    assert (NOT_SHOWN in linux(*cpu_memory, ["CPU"])[2], linux(*cpu_memory, ["CPU", "Memory %"])[2],
            NOT_SHOWN in linux(*swap, ["CPU"])[2], linux(*swap, ["CPU", "Page In", "Page Out"])[2],
            NOT_SHOWN in linux(*both, ["CPU"])[2], linux(*both)[2]) == (True, [], True, [], True, [])


def test_concepts_said_of_an_esxi_host_are_shown_by_their_own_measures(host):
    esxi, week = host("esxi"), "over the last 7 days"
    # a concept the catalogue keeps no key of on the kind stays asked when another one decides
    assert (NOT_SHOWN in esxi(f"Show CPU utilization and latency of the ESXi hosts {week}.",
                              f"average CPU utilization and latency {week}", ["CPU"])[2],
            NOT_SHOWN in esxi(f"Show CPU utilization of the ESXi hosts {week}.", f"average CPU utilization {week}",
                              ["CPU Ready"])[2],
            esxi(f"Show CPU utilization of the ESXi hosts {week}.", f"average CPU utilization {week}",
                 ["CPU"])[2],
            esxi(f"How much memory is in use on the ESXi hosts {week}?", f"average memory in use {week}",
                 ["Memory Active"])[2],
            # how busy in terms of one part is that part
            esxi(f"How busy is esx01 in terms of LAN {week}?", f"LAN traffic of esx01 {week}",
                 ["Network Received", "Network Transmitted"])[2]) == (True, True, [], [], [])


def test_the_declared_quantity_names_its_concept_past_host_load_and_statistic_words(catalog):
    said = ["load average of the server", "average CPU load", "CPU load (average, last 7 days)",
            "average memory utilization of the server", "memory utilization of the server", "host load"]
    assert [concept_of(catalog, one) for one in said] == ["load_average", "cpu_utilization", "cpu_utilization",
                                                         "memory_used", "memory_used", None]


def test_the_busiest_host_stays_a_ranking_by_cpu_and_says_so(catalog):
    # no resource named and no host load asked: the ranking keeps its one measure
    assert [one.concepts for one in sentence_mentions(catalog, "Which host is the busiest?")] == []
    assert [sorted(one.concepts) for one in sentence_mentions(catalog, "How busy is the CPU of ng-all-tech?")] == [
        ["cpu_utilization"]]
    assert [sorted(one.concepts) for one in sentence_mentions(catalog, "How loaded is the server db01?")] == [
        ["host_load"]]
    text = " ".join(prompt.instructions([]).split())
    assert ("'Busiest' or 'most loaded' is a ranking (read_metrics with ordering); of hosts with no measure named it "
            "ranks by CPU utilization, said as by CPU") in text
    assert ("is host load: read its measures (capabilities query 'host load', one per role) together in one "
            "read_table") in text
    assert "never CPU alone" in text
