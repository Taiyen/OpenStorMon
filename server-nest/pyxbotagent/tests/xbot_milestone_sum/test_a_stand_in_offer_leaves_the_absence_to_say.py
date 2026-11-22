"""Measures standing in for a word none of them has come with the absence, and an absence drafted over them passes."""

from __future__ import annotations

import json
from typing import Any

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.testing.shown import shown
from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.catalog.metadata import grain_path, version_path
from pyxbotagent.compose import coverage_gaps
from pyxbotagent.compose.asked import asked_of
from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.tools import identity

from .conftest import ESXI, SCOPE

#: A VMware VM's metrics as NG's metric door lists them.
VM_METRICS = [{"metric": "memory_used", "label": "Memory used", "unit": "bytes", "shortcut": "B"},
              {"metric": "cpu_utilization", "label": "CPU utilization", "unit": "percent", "shortcut": "%",
               "grain_default": True},
              {"metric": "disk_read", "label": "Disk read", "unit": "bytes_per_second", "shortcut": "B/s"}]
#: Two columns NG stores and withholds for a VM: one says every word of 'cpu readiness', one only 'readiness'.
WITHHELD = [{"metric": "memory_readiness", "reason": "Not collected.", "label": "Memory readiness"},
            {"metric": "cpu_readiness_ms", "reason": "Not collected from vCenter.", "label": "CPU readiness",
             "said": "vCenter does not send it."}]


def _vm(bench, fake_ng, clock, withheld: list[dict[str, Any]]) -> str:
    identity.use_metadata_cache(NgMetadataCache(clock=clock, revision_every_s=60))
    fake_ng.add("GET", version_path(), response={"definitions_revision": "r1"})
    fake_ng.add("GET", grain_path("virtualization", "vmware", "vm", "metrics"), response=VM_METRICS)
    fake_ng.add("GET", grain_path("virtualization", "vmware", "vm", "metrics/withheld"), response=withheld)
    fake_ng.add("GET", grain_path("virtualization", "vmware", "vm", "charts"), error={"status": 404})
    ref = bench.store.allocate_ref(bench.ctx, "o")
    bench.store.put_object_ref(bench.ctx, ObjectRef(ref=ref, item_id="vm-1", class_="virtualization",
                                                    platform="vmware", kind="vm", name="db01", verified_by="search",
                                                    verified_at=1, status="determined", candidates_found=1,
                                                    origin=Origin(turn_seq=1, how="named", phrase="db01")))
    return ref


@pytest.fixture
def vm(bench, fake_ng, clock):
    yield _vm(bench, fake_ng, clock, [])
    identity.use_metadata_cache(None)


@pytest.fixture
def withholding_vm(bench, fake_ng, clock):
    yield _vm(bench, fake_ng, clock, WITHHELD)
    identity.use_metadata_cache(None)


# 'disk latency' of a VMware VM or host is a catalogue gap (NG keeps latency per datastore), so 'disk queue' stands in
@pytest.mark.parametrize("query, standing, missing", [("cpu steal", "CPU utilization", "steal"),
                                                      ("disk queue", "Disk read", "queue"),
                                                      ("memory swap", "Memory used", "swap")])
@pytest.mark.parametrize("form", ["value", "total"])
def test_a_word_no_metric_of_the_vm_has_is_said_as_absence_beside_the_measure_standing_in(bench, vm, query, standing,
                                                                                         missing, form):
    answer = bench.run("capabilities", {"object_ref": vm, "kind_of": "metrics", "query": query},
                       sentence=f"What is the {query} of db01?").answer
    statement = f"NG's metadata offers no metric matching {query!r} for VMware VM. This offer did not check stored values."
    assert [one["label"] for one in answer.extras["measures"]] == [standing]
    assert answer.summary["no_measure_has"] == [missing] and answer.empty.statement == statement
    asked = [{"form": form, "about": [vm], "quantity": query}]
    assert asked_of(asked) == asked
    composed, env, message = bench.compose({"kind": "absence", "result_refs": [answer.refs_out.result_ref],
                                            "subject": {"object_refs": [vm]}}, asked=asked)
    [claim] = message["claims"]
    assert claim['kind'] == 'absence' and claim['verification']['passed'] and (claim['text'] == shown(statement))
    assert coverage_gaps(composed, env) == []


@pytest.mark.parametrize("query, offered, left_out", [("cpu ready", {"Cores", "Usage", "CPU total"}, "Memory total"),
                                                      ("disk queue", {"Read", "Write"}, "Usage")])
def test_a_word_no_measure_of_the_kind_has_is_said_as_absence_over_the_asked_hosts(bench, estate, query, offered,
                                                                                  left_out):
    estate.esxi()
    sentence = f"What is the {query} of the ESXi hosts?"
    answer = bench.run("capabilities", {"scope": ESXI, "query": query}, sentence=sentence).answer
    labels = {one["label"] for one in answer.extras["measures"]}
    statement = f"NG's metadata offers no metric or property matching {query!r} for ESXi on VMware. This offer did not check stored values."
    assert offered <= labels and left_out not in labels and answer.empty.statement == statement
    # the hosts the person asked about, as a set a read of the kind holds
    hosts = bench.run("read_properties", {"subject": SCOPE, "properties": ["hw_numCpuCores"]},
                      sentence=sentence).answer.refs_out.selection_ref
    for about in ([], [hosts]):
        asked = [{"form": "value", "about": about, "quantity": query}]
        assert asked_of(asked) == asked
        composed, env, message = bench.compose({"kind": "absence", "result_refs": [answer.refs_out.result_ref]},
                                               asked=asked)
        [claim] = message["claims"]
        assert claim['verification']['passed'] and claim['text'] == shown(statement)
        assert coverage_gaps(composed, env) == []


def _last(request: dict[str, Any]) -> dict[str, Any]:
    return json.loads(request["messages"][-1]["content"])


def test_the_whole_cpu_ready_turn_ends_in_the_absence(ask, estate):
    # the absence drafted over the stand-in offer ends the turn, and the read of a stand-in measure is never made
    estate.esxi()
    asked = [{"form": "value", "about": [], "quantity": "CPU ready"}]
    steps = [
        tool_calls(("capabilities", {"scope": ESXI, "kind_of": "metrics", "query": "cpu ready"})),
        lambda request: tool_calls(("compose_answer", {"claims": [{"kind": "absence", "result_refs": [
            _last(request)["refs_out"]["result_ref"]]}], "asked": asked, "language": "en"})),
        tool_calls(("read_metrics", {"subject": SCOPE, "measure_ref": "m_1", "period": {"kind": "latest"}})),
    ]
    message, model = ask("What is the CPU ready of the ESXi hosts?", steps)
    assert len(model.requests) == 2
    [claim] = message["claims"]
    assert claim["kind"] == "absence" and claim["verification"]["passed"]
    assert claim["text"] == "XorMon's metadata offers no metric matching 'cpu ready' for ESXi on VMware. This offer did not check stored values."
    assert not [badge for block in message.get("blocks", []) for badge in block.get("badges", [])
                if badge.get("kind") != "assumed"]


def test_counterexample_an_absence_over_the_cores_stand_in_is_sent_back_for_the_cpu_cores(bench, estate):
    estate.esxi()
    answer = bench.run("capabilities", {"scope": ESXI, "query": "number of cores"},
                       sentence="What is the total number of cores of the ESXi hosts?").answer
    assert "Cores" in [one["label"] for one in answer.extras["measures"]] and answer.empty is not None
    composed, env, _message = bench.compose({"kind": "absence", "result_refs": [answer.refs_out.result_ref]},
                                            asked=[{"form": "total", "about": [], "quantity": "CPU cores"}])
    [gap] = coverage_gaps(composed, env)
    assert gap.told.startswith("the drafts say NG records no such measure for the objects asked about, and NG says "
                               "'CPU cores' as Cores (read_properties properties [hw_numCpuCores])")
    assert gap.said == "NG records CPU cores as Cores, and it is not shown here."


def test_the_withheld_column_with_every_asked_word_answers_before_one_with_the_missing_word(bench, withholding_vm):
    answer = bench.run("capabilities", {"object_ref": withholding_vm, "kind_of": "metrics", "query": "cpu readiness"},
                       sentence="What is the CPU readiness of db01?").answer
    assert [one["metric"] for one in answer.summary["withheld"]] == ["cpu_readiness_ms"]
    assert answer.empty.statement.startswith("XorMon stores CPU readiness for VMware VM")
    # with no column saying 'cpu', the one with the word no measure has still answers
    answer = bench.run("capabilities", {"object_ref": withholding_vm, "kind_of": "metrics", "query": "disk readiness"},
                       sentence="What is the disk readiness of db01?").answer
    assert answer.summary["no_measure_has"] == ["readiness"]
    assert [one["metric"] for one in answer.summary["withheld"]] == ["memory_readiness", "cpu_readiness_ms"]
