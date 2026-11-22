"""F13: CPU ready is a measure of its own, never folded into CPU utilization: a sentence about VMware CPU ready time
offers NG's ready metric and asks for no CPU utilization columns ("What was the CPU ready time of my VMware VMs?")."""

from __future__ import annotations

SENTENCE = "What was the CPU ready time of my VMware VMs?"
VM_METRICS = [
    {"metric": "cpu_utilization_percent", "label": "CPU", "shortcut": "%", "unit": "percent", "family": "cpu"},
    {"metric": "vm_cpu_ready", "label": "CPU Ready", "shortcut": "%", "unit": "percent", "family": "cpu_ready"},
]


def test_the_catalogue_keeps_cpu_ready_apart_from_cpu_utilization(signed_catalog):
    assert signed_catalog.concepts_named("cpu ready") == []
    for kind, key in (("vm", "vm_cpu_ready"), ("vm", "cpu_ready"), ("esxi", "cpu_ready")):
        assert not [one for one in signed_catalog.bindings_of("vmware", kind, key) if one.concept == "cpu_utilization"]
    assert "ready_percent" not in signed_catalog.concept("cpu_utilization").roles


def test_cpu_ready_of_vmware_vms_offers_the_ready_metric_and_no_cpu_utilization_reading(bench):
    bench.architecture().definitions("vmware", "vm", metrics=VM_METRICS)
    answer = bench.run("capabilities", {"scope": {"platform": "vmware", "kind": "vm"}, "query": "cpu ready"},
                       sentence=SENTENCE)
    assert [one["label"] for one in answer.extras["measures"]] == ["CPU Ready"]
    assert "concepts" not in answer.extras
