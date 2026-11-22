"""A platform whose name is within another's is held back only by a kind the one around it records too."""

from __future__ import annotations

from .conftest import Platform

VMWARE = Platform("vmware", "VMware", "virtualization", [("vcenter", "vCenter"), ("cluster", "Cluster")],
                  {"vcenter": 5})
# NG lists VMware Tanzu everywhere; it records a Cluster like VMware does, but no vCenter
TANZU = Platform("tanzu", "VMware Tanzu", "virtualization", [("cluster", "Cluster"), ("node", "Node")], {})
TANZU_SEEN = Platform("tanzu", "VMware Tanzu", "virtualization", [("cluster", "Cluster"), ("node", "Node")],
                      {"cluster": 3})
ONE_3PAR = Platform("3par", "3PAR", "storage", [("device", "Device")], {"device": 1})
# the busiest kind of VMware here is the one Tanzu records too, and NG lists it first
VMWARE_BY_CLUSTER = Platform("vmware", "VMware", "virtualization", [("cluster", "Cluster"), ("vcenter", "vCenter")],
                             {"cluster": 7, "vcenter": 2})


def test_a_name_within_another_keeps_its_busiest_first_place_by_a_kind_the_other_does_not_record(estate):
    estate.record(VMWARE, TANZU, ONE_3PAR, collecting=set())
    assert estate.starters()[0] == ("list", "list all VMware vCenters")
    assert estate.about_examples()["list"] == "list all VMware vCenters"


def test_the_busiest_kind_both_record_gives_way_to_the_next_kind(estate):
    estate.record(VMWARE_BY_CLUSTER, TANZU, ONE_3PAR, collecting=set())
    offered = estate.starters() + list(estate.about_examples().items())
    assert ("list", "list all VMware vCenters") in offered
    assert not [label for _key, label in offered if "Clusters" in label], offered


def test_one_platform_is_asked_about_by_a_kind_the_other_does_not_record(estate):
    estate.record(VMWARE_BY_CLUSTER, TANZU, ONE_3PAR, collecting=set())
    examples = estate.about_examples({"platform": "vmware"})
    assert examples["list"] == "list all VMware vCenters"
    assert not [one for one in examples.values() if "Clusters" in one], examples


def test_counterexample_the_kind_both_record_stays_held_back_on_either_side(estate):
    estate.record(VMWARE, TANZU_SEEN, ONE_3PAR, collecting=set())
    offered = estate.starters() + list(estate.about_examples().items())
    assert offered[0] == ("list", "list all VMware vCenters")
    assert not [label for _key, label in offered if "Clusters" in label or "Tanzu" in label], offered
