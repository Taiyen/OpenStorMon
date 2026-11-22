"""A word that names a kind (e.g. "virtual machines") names that kind on every platform that has it, never just the
one platform whose own label happens to spell it that way."""

from __future__ import annotations

CLASSES = [{"class": "virtualization", "label": "Virtualization", "active": True},
           {"class": "cloud", "label": "Cloud", "active": True}]
PLATFORMS = {"virtualization": [{"hw_type": "vmware", "label": "VMware"}, {"hw_type": "hyperv", "label": "Hyper-V"}],
             "cloud": [{"hw_type": "skytap", "label": "KCU (Skytap)"}]}
KINDS = {"vmware": [{"subsystem": "vm", "label": "VM"}, {"subsystem": "esxi", "label": "ESXi"}],
         "hyperv": [{"subsystem": "vm", "label": "VM"}],
         "skytap": [{"subsystem": "vm", "label": "Virtual Machine"}, {"subsystem": "environment",
                                                                        "label": "Environment"}]}
CLASS_OF = {"vmware": "virtualization", "hyperv": "virtualization", "skytap": "cloud"}


def _architecture(ng):
    ng.add("GET", "architecture/classes", response=CLASSES)
    for class_, rows in PLATFORMS.items():
        ng.add("GET", f"architecture/class/{class_}/hw_types", response=rows)
    for platform, rows in KINDS.items():
        ng.add("GET", f"architecture/class/{CLASS_OF[platform]}/hw_type/{platform}/subsystems", response=rows)


def test_a_kind_label_names_the_kind_on_every_platform_that_has_it(run, estate):
    _architecture(estate.ng)
    answer = run("platforms", {"query": "virtual machine"}, sentence="Show me top 10 virtual machines by CPU").answer
    assert answer.summary["matched_by"] == {"hyperv": "kind", "skytap": "kind", "vmware": "kind"}
    assert answer.summary["kinds_named"] == ["vm"]
    assert any("it is a kind, never one platform" in note for note in answer.notes)


def test_counterexample_a_platform_word_is_that_platform_alone(run, estate):
    _architecture(estate.ng)
    answer = run("platforms", {"query": "VMware"}).answer
    assert answer.summary["matched_by"] == {"vmware": "platform"} and "kinds_named" not in answer.summary


def test_counterexample_a_kind_only_one_platform_has_is_that_platforms_kind(run, estate):
    _architecture(estate.ng)
    answer = run("platforms", {"query": "environment"}).answer
    assert answer.summary["matched_by"] == {"skytap": "kind"} and answer.summary["kinds_named"] == ["environment"]
