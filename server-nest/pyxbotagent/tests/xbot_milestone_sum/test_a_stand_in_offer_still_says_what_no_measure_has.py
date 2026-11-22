"""Measures with part of the words stand in only where none has them all, and the words none has are still said."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.catalog.metadata import grain_path, version_path
from pyxbotagent.core import schemas
from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.testing import StaticCatalog, tool_ctx
from pyxbotagent.tools import identity
from pyxbotagent.tools.registry import call_tool

from .conftest import CLASSES, KINDS, PLATFORMS

#: A VMware VM's metrics as NG's metric door lists them.
VM_METRICS = [{"metric": "memory_used", "label": "Memory used", "unit": "bytes", "shortcut": "B"},
              {"metric": "cpu_utilization", "label": "CPU utilization", "unit": "percent", "shortcut": "%",
               "grain_default": True},
              {"metric": "disk_read", "label": "Disk read", "unit": "bytes_per_second", "shortcut": "B/s"}]
WITHHELD = [{"metric": "vm_readiness_estimate", "reason": "Set from the power state, not measured.",
             "label": "VM readiness", "said": "An estimate set from the VM's state, not a measurement."}]
HOST_CLASSES = [{"class": "virtualization", "label": "Virtualization", "active": True},
                {"class": "storage", "label": "Storage", "active": True}]
HOST_PLATFORMS = {"virtualization": [{"hw_type": "nutanix", "label": "Nutanix"},
                                     {"hw_type": "vmware", "label": "VMware"}],
                  "storage": [{"hw_type": "ds8k", "label": "IBM DS8k"}]}
CLASS_OF = {row["hw_type"]: class_ for class_, rows in HOST_PLATFORMS.items() for row in rows}
#: Nutanix keeps a memory usage metric; VMware says 'memory' and 'usage' only in two different measures.
HOST_METRICS = {
    "nutanix": [{"metric": "cpu_usage_percent", "label": "Usage", "shortcut": "%", "unit": "percent"},
                {"metric": "cpu_used_cores", "label": "CPU used", "shortcut": "CPU core", "unit": "cpu_core"},
                {"metric": "memory_usage_percent", "label": "Memory usage", "shortcut": "%", "unit": "percent"}],
    "vmware": [{"metric": "cpu_utilization_percent", "label": "Usage", "shortcut": "%", "unit": "percent"},
               {"metric": "cpu_usage", "label": "Usage", "shortcut": "Hz", "unit": "hertz"},
               {"metric": "memory_active", "label": "Active memory", "shortcut": "B", "unit": "bytes"}],
    "ds8k": [{"metric": "read_io", "label": "Read IO", "shortcut": "IOPS", "unit": "iops"}]}


@pytest.fixture(autouse=True)
def own_metadata_cache(clock):
    # NG's definitions read here stay in this test, so the process-wide cache other tests read is left alone
    identity.use_metadata_cache(NgMetadataCache(clock=clock))
    yield
    identity.use_metadata_cache(None)


def _call(store, ctx, clock, fake_ng, name: str, args: dict[str, Any], sentence: str):
    outcome = call_tool(name, tool_ctx(call=ctx, sentence=sentence, catalog=StaticCatalog(), clock=clock), store,
                        fake_ng, args)
    schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
    assert outcome.ok, outcome.refusal
    return outcome.answer


@pytest.fixture
def vm_offer(store, ctx, clock, fake_ng):
    """capabilities of one VMware VM, from an NG that names its definitions revision and withholds VM readiness."""
    identity.use_metadata_cache(NgMetadataCache(clock=clock, revision_every_s=60))
    fake_ng.add("GET", "architecture/classes", response=CLASSES)
    fake_ng.add("GET", "architecture/class/virtualization/hw_types", response=PLATFORMS)
    fake_ng.add("GET", "architecture/class/virtualization/hw_type/vmware/subsystems", response=KINDS)
    fake_ng.add("GET", version_path(), response={"definitions_revision": "r1"})
    fake_ng.add("GET", grain_path("virtualization", "vmware", "vm", "metrics"), response=VM_METRICS)
    fake_ng.add("GET", grain_path("virtualization", "vmware", "vm", "metrics/withheld"), response=WITHHELD)
    fake_ng.add("GET", grain_path("virtualization", "vmware", "vm", "charts"), error={"status": 404})
    ref = store.allocate_ref(ctx, "o")
    store.put_object_ref(ctx, ObjectRef(ref=ref, item_id="vm-1", class_="virtualization", platform="vmware",
                                        kind="vm", name="db01", verified_by="search", verified_at=1,
                                        status="determined", candidates_found=1,
                                        origin=Origin(turn_seq=1, how="named", phrase="db01")))

    def offer(query: str):
        return _call(store, ctx, clock, fake_ng, "capabilities",
                     {"object_ref": ref, "kind_of": "metrics", "query": query}, f"What is the {query} of db01?")

    yield offer
    identity.use_metadata_cache(None)


def test_a_word_no_metric_has_is_checked_against_what_ng_withholds(vm_offer):
    answer = vm_offer("cpu readiness")
    assert answer.summary["no_measure_has"] == ["readiness"]
    assert [one["metric"] for one in answer.summary["withheld"]] == ["vm_readiness_estimate"]
    assert answer.empty.statement.startswith("XorMon stores VM readiness for ")
    assert "usual_measure" not in answer.summary


def test_a_word_no_metric_has_and_nothing_withholds_is_said_as_absence(vm_offer):
    answer = vm_offer("cpu steal")
    assert [one["label"] for one in answer.extras["measures"]] == ["CPU utilization"]
    assert answer.summary["no_measure_has"] == ["steal"] and "withheld" not in answer.summary
    assert any("has every word of 'cpu steal': none has 'steal', and each one offered has 'cpu'" in note
               and "otherwise report this metadata offer's absence. This offer did not check stored values." in note
               for note in answer.notes)
    assert answer.empty.statement == "NG's metadata offers no metric matching 'cpu steal' for VMware VM. This offer did not check stored values."
    assert answer.refs_out.result_ref is not None
    # the grain's usual metric is not marked as the answer to a word it does not have
    assert "usual_measure" not in answer.summary and not any(one.get("usual") for one in answer.extras["measures"])


def test_counterexample_the_withheld_word_alone_is_answered_as_before(vm_offer):
    answer = vm_offer("readiness")
    assert answer.empty.statement.startswith("XorMon stores VM readiness for ")
    assert "no_measure_has" not in answer.summary


def _hosts(fake_ng) -> None:
    fake_ng.add("GET", "architecture/classes", response=HOST_CLASSES)
    for class_, rows in HOST_PLATFORMS.items():
        fake_ng.add("GET", f"architecture/class/{class_}/hw_types", response=rows)
    for platform in CLASS_OF:
        fake_ng.add("GET", f"architecture/class/{CLASS_OF[platform]}/hw_type/{platform}/subsystems",
                    response=[{"subsystem": "host", "label": "Host"}])
        fake_ng.add("GET", grain_path(CLASS_OF[platform], platform, "host", "metrics"),
                    response=HOST_METRICS[platform])


def _scope_offer(store, ctx, clock, fake_ng, query: str, scope: dict[str, Any] | None = None):
    _hosts(fake_ng)
    return _call(store, ctx, clock, fake_ng, "capabilities",
                 {"scope": scope or {"kind": "host"}, "kind_of": "metrics", "query": query},
                 f"What is the {query} of the hosts?")


def _offered(answer) -> list[tuple[str, list[str]]]:
    return [(one["label"], one["platforms"]) for one in answer.extras["measures"]]


@pytest.mark.parametrize("query, offered", [("memory usage", [("Memory usage", ["nutanix"])]),
                                            ("cpu used", [("CPU used", ["nutanix"])])])
def test_a_platform_with_part_of_the_words_is_left_out_where_another_has_them_all(store, ctx, clock, fake_ng,
                                                                                   query, offered):
    answer = _scope_offer(store, ctx, clock, fake_ng, query)
    assert _offered(answer) == offered
    assert answer.summary["not_offered_on"] == ["ds8k", "vmware"] and "no_measure_has" not in answer.summary
    assert (f"NG's metadata offers no metric matching {query!r} for Host on IBM DS8k and VMware. "
            "This offer did not check stored values. This offer leaves them out.") in answer.notes
    assert not any("has every word" in note for note in answer.notes)


def test_where_no_platform_has_every_word_those_with_every_word_the_scope_has_stand_in(store, ctx, clock, fake_ng):
    answer = _scope_offer(store, ctx, clock, fake_ng, "cpu steal")
    assert {platform for _label, platforms in _offered(answer) for platform in platforms} == {"nutanix", "vmware"}
    assert answer.summary["not_offered_on"] == ["ds8k"] and answer.summary["no_measure_has"] == ["steal"]
    assert any(note.startswith("No measure offered by NG's metadata for Host on IBM DS8k, Nutanix and VMware has every word of 'cpu steal': "
                               "none has 'steal'") for note in answer.notes)
    assert answer.empty.statement == ("NG's metadata offers no metric matching 'cpu steal' for Host on IBM DS8k, Nutanix and "
                                      "VMware. This offer did not check stored values.")


def test_a_platform_with_fewer_of_the_words_than_the_scope_has_is_left_out(store, ctx, clock, fake_ng):
    # Nutanix says 'cpu' and 'used' in one measure, VMware only 'cpu'
    answer = _scope_offer(store, ctx, clock, fake_ng, "cpu used steal")
    assert _offered(answer) == [("CPU used", ["nutanix"])]
    assert answer.summary["not_offered_on"] == ["ds8k", "vmware"]
    assert answer.summary["no_measure_has"] == ["steal"]


def test_counterexample_words_spread_over_two_measures_stand_in_for_nothing(store, ctx, clock, fake_ng):
    # VMware alone: 'memory' is in Active memory and 'usage' in CPU Usage, and neither is memory usage
    answer = _scope_offer(store, ctx, clock, fake_ng, "memory usage", {"platform": "vmware", "kind": "host"})
    assert answer.empty.statement == "NG's metadata offers no metric matching 'memory usage' for Host on VMware. This offer did not check stored values."
    assert "no_measure_has" not in answer.summary
