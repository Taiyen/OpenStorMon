from __future__ import annotations

from pyxbotagent.compose.display import DisplayNames
from pyxbotagent.compose.names import Merged, container_part, distinct_labels, kind_words, label_parts, platform_words
from pyxbotagent.core.refs import Column, ObjectRef, Origin, Parent
from pyxbotagent.testing import SAMPLE_NOW_MS
from pyxbotagent.tools.state import _objects_of_kinds

NAMES = DisplayNames(platforms={"vmware": "VMware", "morpheus": "Morpheus"},
                     kinds={("vmware", "vm"): "VM", ("vmware", "vcenter"): "vCenter", ("morpheus", "host"): "Host"})


def _obj(name: str, item_id: str, *, platform: str = "vmware", kind: str = "vm", kind_label: str | None = None,
         parent: str | None = "esx-a") -> ObjectRef:
    return ObjectRef(ref="o_1", item_id=item_id, platform=platform, kind=kind, name=name, kind_label=kind_label,
                     parent=Parent(item_id=f"p-{parent}", name=parent) if parent else None, verified_by="search",
                     verified_at=SAMPLE_NOW_MS, status="candidate", candidates_found=2,
                     origin=Origin(turn_seq=1, how="named", phrase=name))


def test_an_option_says_the_kind_and_platform_by_ngs_labels():
    label, _extras = label_parts(Merged(kept=_obj("app01", "vm-1")), NAMES)
    assert label == "app01 · VM · VMware · under esx-a"
    above = Parent(item_id="vc-3", name="SIM - vmware - 3", kind="vcenter")
    assert container_part(above, NAMES, "vmware") == "vCenter SIM - vmware - 3"
    told = distinct_labels([("app01", [], "vm-1"), ("app01", [], "vm-2")],
                           [[Parent(item_id="vc-3", name="SIM - vmware - 3", kind="vcenter")],
                            [Parent(item_id="vc-4", name="SIM - vmware - 4", kind="vcenter")]],
                           names=NAMES, platforms=["vmware", "vmware"])
    assert told == ["app01 · vCenter SIM - vmware - 3", "app01 · vCenter SIM - vmware - 4"]


def test_counterexample_without_a_label_no_key_is_said_unless_it_tells_options_apart():
    label, extras = label_parts(Merged(kept=_obj("app01", "vm-1")), DisplayNames())
    # the kind NG gives no label is kept aside, said only where it is what tells two options apart
    assert label == "app01 · vmware · under esx-a" and extras == ["vm"]
    assert container_part(Parent(item_id="vc-3", name="SIM", kind="vcenter")) == "SIM"
    assert platform_words("vmware", DisplayNames()) == "vmware"
    # a label the ref already carries from NG takes precedence over the turn's names
    assert kind_words(_obj("app01", "vm-1", kind_label="Virtual machine"), NAMES) == "Virtual machine"


def test_a_listed_object_is_said_by_the_labels_the_turn_holds(world):
    listing = world.result("list_objects", {"rows": [{"item_id": "h-7", "name": "hvehost7", "platform": "morpheus",
                                                      "kind": "host"}]},
                           columns=[Column(key="name", label="Name", kind="text")], summary={"count": 1}, rows=1)
    message = world.compose({"kind": "existence", "result_refs": [listing.ref], "row": {"position": 0}},
                            names=NAMES)
    [claim] = message["claims"]
    assert claim["text"].startswith("XorMon lists 'hvehost7' (Host, Morpheus)")
    bare = world.compose({"kind": "existence", "result_refs": [listing.ref], "row": {"position": 0}},
                         names=DisplayNames())
    assert bare["claims"][0]["text"].startswith("XorMon lists 'hvehost7' (host, morpheus)")


class _Meta:
    def platform_label(self, platform):
        return {"vmware": "VMware"}.get(platform)


def test_the_advisors_refusal_says_the_kind_and_platform_by_labels():
    esxi = _obj("esx-01", "h-1", kind="esxi", kind_label="ESXi")
    assert _objects_of_kinds([esxi], _Meta()) == "esx-01 is of kind ESXi (VMware), which it does not cover"
    # without NG's labels the kind's key is said, and no platform key beside it
    assert _objects_of_kinds([_obj("esx-01", "h-1", kind="esxi")]) == \
        "esx-01 is of kind esxi, which it does not cover"


def test_a_kind_labelled_as_its_platform_is_said_once_and_the_parent_is_said_as_under():
    names = DisplayNames(platforms={"fortiswitch": "FortiSwitch", "vmware": "VMware"},
                         kinds={("fortiswitch", "device"): "FortiSwitch", ("vmware", "esxi"): "ESXi"})
    switch = _obj("Switch01", "sw-1", platform="fortiswitch", kind="device", parent="FgT1x")
    assert label_parts(Merged(kept=switch), names)[0] == "Switch01 · FortiSwitch · under FgT1x"
    host = _obj("esx-01", "h-1", kind="esxi", parent="Cluster A")
    assert label_parts(Merged(kept=host), names)[0] == "esx-01 · ESXi · VMware · under Cluster A"
    assert label_parts(Merged(kept=_obj("esx-02", "h-2", kind="esxi", parent=None)), names)[0] == \
        "esx-02 · ESXi · VMware"
