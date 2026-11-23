"""Which measures a word covers: matched via the catalog's word-to-family table against the family NG puts on each
measure row, e.g. "RAM" narrows the offer to the measures NG calls memory."""

from __future__ import annotations

from typing import Any

from pyxbotagent.catalog import NgMetadataCache, load_catalog
from pyxbotagent.testing import StaticCatalog, tool_ctx
from pyxbotagent.tools import identity
from pyxbotagent.tools.identity import NgMetadata, WordReading, read_as_vocabulary

HOST_METRICS = "architecture/class/virtualization/hw_type/vmware/subsystem/host/metrics"
CPU_FAMILIES = ("cpu_capacity", "cpu_consumption", "cpu_frequency", "cpu_utilization")


WORDS = StaticCatalog(measure_words={"ram": ("memory",), "memory": ("memory",), "latency": ("latency",),
                                     "response time": ("latency",), "cpu": CPU_FAMILIES, "processor": CPU_FAMILIES},
                      kind_words={"hosts": [("vmware", "host")]})

#: An ESXi-like host: memory under eight keys none of which is spelled 'ram', and the CPU measures.
MEMORY = [{"metric": key, "label": label, "shortcut": "B", "unit": "bytes", "family": "memory", "grain_default": False}
          for key, label in (("memory_active", "Active"), ("memory_baloon", "Balloon"),
                             ("memory_compress", "Compressed"), ("memory_decompress", "Decompressed"),
                             ("memory_granted", "Granted"), ("memory_host_size", "Host size"),
                             ("memory_swapin", "Swap in"), ("memory_swapout", "Swap out"))]
CPU = [
    {"metric": "cpu_utilization_percent", "label": "CPU usage", "shortcut": "%", "unit": "percent",
     "family": "cpu_utilization", "grain_default": True},
    {"metric": "cpu_utilization_cores", "label": "CPU usage", "shortcut": "CPU core", "unit": "cpu_core",
     "family": "cpu_consumption", "grain_default": False},
    {"metric": "cpu_ready", "label": "CPU ready", "shortcut": "%", "unit": "percent", "family": "generic",
     "grain_default": False},
]
#: A measure of a cpu family whose key, label and shortcut do not spell 'cpu'.
TOTAL_HZ = {"metric": "host_hz", "label": "Total", "shortcut": "Hz", "unit": "hertz", "family": "cpu_frequency",
            "grain_default": False}
LATENCY = [
    {"metric": "resp_t", "label": "Response time", "shortcut": "ms", "unit": "millisecond", "family": "latency"},
    {"metric": "io_rate", "label": "IO rate", "shortcut": "IOPS", "unit": "iops", "family": "iops"},
]


def _without_family(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return [{key: value for key, value in row.items() if key not in ("family", "grain_default")} for row in rows]


def _host(estate, store, ctx, clock, metrics: list[dict[str, Any]]) -> str:
    estate.architecture().search("esxi-04", estate.found("id-4", "esxi-04", "vmware", "host"))
    estate.ng.add("GET", HOST_METRICS, response=metrics)
    tctx = tool_ctx(call=ctx, sentence="find esxi-04", catalog=WORDS, clock=clock)
    return identity.search_objects(tctx, store, estate.ng, {"query": "esxi-04"}).extras["candidates"][0]["ref"]


def _offer(estate, store, ctx, clock, ref: str, query: str, sentence: str):
    tctx = tool_ctx(call=ctx, sentence=sentence, catalog=WORDS, clock=clock)
    return identity.capabilities(tctx, store, estate.ng, {"object_ref": ref, "kind_of": "metrics", "query": query})


def test_a_word_the_catalog_names_a_family_for_narrows_the_offer_to_that_family(estate, store, ctx, clock):
    ref = _host(estate, store, ctx, clock, CPU + MEMORY)
    answer = _offer(estate, store, ctx, clock, ref, "RAM", "and RAM?")
    assert [one["label"] for one in answer.extras["measures"]] == [row["label"] for row in MEMORY]
    assert answer.summary["offered"] == 8 and answer.summary["of"] == 8
    assert answer.empty is None
    assert not any("No measure offered by NG's metadata for this grain has the word" in note for note in answer.notes)
    # memory has no usual measure on this kind: nothing is marked, the model asks between them
    assert "usual_measure" not in answer.summary


def test_counterexample_rows_without_a_family_are_offered_as_before(estate, store, ctx, clock):
    ref = _host(estate, store, ctx, clock, _without_family(CPU + MEMORY))
    answer = _offer(estate, store, ctx, clock, ref, "RAM", "and RAM?")
    assert len(answer.extras["measures"]) == len(CPU) + len(MEMORY)
    assert any("No measure offered by NG's metadata for this grain has the word(s) 'RAM'" in note for note in answer.notes)


def test_a_word_names_a_measure_by_its_alias_and_by_the_familys_own_name(estate, store, ctx, clock):
    ref = _host(estate, store, ctx, clock, LATENCY)
    answer = _offer(estate, store, ctx, clock, ref, "latency", "what is the latency of esxi-04")
    assert [one["label"] for one in answer.extras["measures"]] == ["Response time"]


def test_cpu_keeps_every_measure_spelled_cpu_and_the_usual_one_first(estate, store, ctx, clock):
    ref = _host(estate, store, ctx, clock, CPU + MEMORY)
    answer = _offer(estate, store, ctx, clock, ref, "cpu", "What is the CPU of esxi-04 today?")
    measures = answer.extras["measures"]
    assert [(one["label"], one["unit"]) for one in measures] == [
        ("CPU usage", "percent"), ("CPU usage", "cpu_core"), ("CPU ready", "percent")]
    assert answer.summary["usual_measure"] == measures[0]["ref"]


def test_cpu_also_covers_a_measure_of_a_cpu_family_that_does_not_spell_it(estate, store, ctx, clock):
    ref = _host(estate, store, ctx, clock, CPU + [TOTAL_HZ] + MEMORY)
    answer = _offer(estate, store, ctx, clock, ref, "cpu", "What is the CPU of esxi-04 today?")
    assert "Total" in [one["label"] for one in answer.extras["measures"]]
    assert not any(one["label"] in {row["label"] for row in MEMORY} for one in answer.extras["measures"])


def test_a_measure_word_is_read_as_a_measure_and_a_kind_word_as_before(ctx, clock):
    tctx = tool_ctx(call=ctx, sentence="show the busiest 5 hosts by CPU this week", catalog=WORDS, clock=clock)
    [cpu] = read_as_vocabulary(tctx, None, "CPU")
    assert (cpu.as_, cpu.word, cpu.label, set(cpu.families)) == ("measure", "CPU", "CPU", set(CPU_FAMILIES))
    assert cpu.to_json() == {"read_as": "measure", "word": "CPU", "label": "CPU", "families": list(cpu.families)}
    [ram] = read_as_vocabulary(tctx, None, "ram")
    assert (ram.as_, ram.families) == ("measure", ("memory",))
    assert [one.as_ for one in read_as_vocabulary(tctx, None, "hosts")] == ["kind"]
    # a reading of another kind carries no families
    assert "families" not in WordReading("kind", "hosts", "host", kind="host").to_json()
    assert read_as_vocabulary(tctx, None, "esxi-04") == []


def test_the_services_catalog_names_the_cpu_families_and_memory(ctx, clock):
    tctx = tool_ctx(call=ctx, sentence="show the busiest 5 hosts by processor this week", catalog=load_catalog(None),
                    clock=clock)
    [processor] = read_as_vocabulary(tctx, None, "processor")
    assert processor.as_ == "measure" and set(processor.families) == set(CPU_FAMILIES)
    [ram] = read_as_vocabulary(tctx, None, "RAM")
    assert ram.families == ("memory",)


def _cpu_objects(estate) -> None:
    estate.ng.add("GET", "architecture/search", params={"search": "CPU", "limit": identity.SEARCH_READ},
                  response={"metadata": {"start": 0, "end": 199, "max": 0, "page": 0},
                            "items": [estate.found("t-1", "CPU", "vmware", "vm")]})


def test_a_search_for_a_measure_word_lists_the_objects_wearing_it_and_says_the_word_is_a_measure(estate, store,
                                                                                              ctx, clock):
    _cpu_objects(estate)
    tctx = tool_ctx(call=ctx, sentence="find CPU", catalog=WORDS, clock=clock)
    answer = identity.search_objects(tctx, store, estate.ng, {"query": "CPU"})
    assert [one["name"] for one in answer.extras["candidates"]] == ["CPU"]
    assert answer.summary["candidates_found"] == 1 and answer.summary["matched"] == "exact name"
    [said] = answer.summary["read_as"]
    assert said["read_as"] == "measure" and said["word"] == "CPU" and set(said["families"]) == set(CPU_FAMILIES)
    # the objects stay candidates of the name: nothing here says they are not what was asked
    assert not any("not candidates" in note for note in answer.notes)


def test_counterexample_a_search_for_a_name_carries_no_reading(estate, store, ctx, clock):
    estate.architecture().search("esxi-04", estate.found("id-4", "esxi-04", "vmware", "host"))
    tctx = tool_ctx(call=ctx, sentence="find esxi-04", catalog=WORDS, clock=clock)
    answer = identity.search_objects(tctx, store, estate.ng, {"query": "esxi-04"})
    assert "read_as" not in answer.summary


def test_counterexample_without_a_sentence_a_search_is_a_name_search_as_asked(estate, store, ctx, clock):
    _cpu_objects(estate)
    tctx = tool_ctx(call=ctx, sentence=None, catalog=WORDS, clock=clock)
    answer = identity.search_objects(tctx, store, estate.ng, {"query": "CPU"})
    assert "read_as" not in answer.summary and answer.summary["candidates_found"] == 1


def test_a_measure_word_narrows_no_set_and_is_not_a_word_that_named_nothing(ctx, clock, fake_ng):
    fake_ng.add("GET", "architecture/classes", response=[{"class": "virtualization", "label": "Virtualization",
                                                          "active": True}])
    fake_ng.add("GET", "architecture/class/virtualization/hw_types", response=[{"hw_type": "vmware",
                                                                                 "label": "VMware"}])
    fake_ng.add("GET", "architecture/class/virtualization/hw_type/vmware/subsystems",
                response=[{"subsystem": "vm", "label": "VM"}])
    meta = NgMetadata(NgMetadataCache(clock=clock).view(ctx, fake_ng))
    tctx = tool_ctx(call=ctx, sentence="list the cpu hogs whose name starts with SIM", catalog=WORDS, clock=clock)
    hit = identity.Hit(item_id="v-1", name="SIM - vmware", platform="vmware", kind="vm", class_="virtualization")
    narrowing = identity.words_narrowing(tctx, meta, [hit], looked_up="SIM", tool="search_objects")
    assert not narrowing.narrows and narrowing.unmatched == [] and narrowing.said == []
    assert identity.unmatched_sentence(narrowing, "objects") is None
