"""A property that counts another kind of its platform ('Port Count' of a switch, whose ports NG monitors as Port
objects) is two readings of one word. read_properties says the other one beside the value wherever the value is
read - named or read whole - and when the person's word names the objects too, neither reading is chosen for
them. A property named after one thing, or read on the counted kind itself, says nothing of the kind."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.core import schemas
from pyxbotagent.core.parts import SET_NOTE
from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, tool_ctx
from pyxbotagent.tools import measure  # noqa: F401  (registers the tools)
from pyxbotagent.tools.identity import WordReading, kinds_counted
from pyxbotagent.tools.registry import REGISTRY

CONFIGURATION = "exporter/configuration"
CLASSES = [{"class": "lan", "label": "LAN", "active": True}]
PLATFORMS = [{"hw_type": "fortiswitch", "label": "FortiSwitch"}, {"hw_type": "lancisco", "label": "Cisco"}]
KINDS = {"fortiswitch": [{"subsystem": "device", "label": "FortiSwitch"}, {"subsystem": "physical", "label": "Port"}],
         "lancisco": [{"subsystem": "device", "label": "Device"}, {"subsystem": "physical", "label": "LAN Port"},
                      {"subsystem": "portchannel", "label": "Port channel"}]}
DEVICE_PROPS = [{"property_name": "os_version", "label": "OS Version"},
                {"property_name": "port_count", "label": "Port Count"}]
PORT_PROPS = [{"property_name": "port_name", "label": "Port"},
              {"property_name": "isl_peer_device", "label": "ISL peer device"}]
CISCO_PROPS = [{"property_name": "total_ports", "label": "Total ports"},
               {"property_name": "os_version", "label": "OS Version"}]


def _architecture(ng) -> None:
    ng.add("GET", "architecture/classes", response=CLASSES)
    ng.add("GET", "architecture/class/lan/hw_types", response=PLATFORMS)
    for platform, rows in KINDS.items():
        ng.add("GET", f"architecture/class/lan/hw_type/{platform}/subsystems", response=rows)
        # a card looks for a capacity NG measures of the kind: none here
        for one in rows:
            ng.add("GET", f"architecture/class/lan/hw_type/{platform}/subsystem/{one['subsystem']}/metrics",
                   response=[])
    ng.add("GET", "exporter/v1/props/fortiswitch/device", response=DEVICE_PROPS)
    ng.add("GET", "exporter/v1/props/fortiswitch/physical", response=PORT_PROPS)
    ng.add("GET", "exporter/v1/props/lancisco/device", response=CISCO_PROPS)


def _cell(value: Any, label: str) -> dict[str, Any]:
    kind = "number" if isinstance(value, int) else "string"
    return {"raw": str(value), "value": value, "unit": None, "type": kind, "label": label}


def _configured(ng, item_id: str, name: str, platform: str, kind: str, cells: dict[str, Any],
                labels: dict[str, str]) -> None:
    ng.add("POST", CONFIGURATION, body={"uuids": [item_id], "typed": True, "properties": list(cells)},
           response=[{"item_id": item_id, "label": name, "hw_type": platform, "subsystem": kind, "parent": None,
                      "configuration": {key: _cell(value, labels[key]) for key, value in cells.items()}}])
    # every property of one object is its card: NG's health row is read beside it (none kept here)
    ng.add("GET", "global_status", params={"item_id": item_id}, response=[])


def _object(store, ctx, item_id: str, name: str, platform: str, kind: str) -> str:
    ref = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=item_id, class_="lan", platform=platform, kind=kind,
                    name=name, verified_by="search", verified_at=SAMPLE_NOW_MS, status="determined",
                    candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase=name, from_ref=None,
                                                      matched_words=None))
    store.put_object_ref(ctx, ref)
    return ref.ref


@pytest.fixture
def run(ctx, store, fake_ng, clock):
    _architecture(fake_ng)

    def call(args: dict[str, Any], sentence: str | None = None):
        outcome = REGISTRY.call("read_properties", tool_ctx(call=ctx, sentence=sentence, catalog=StaticCatalog(),
                                                            clock=clock), store, fake_ng, args)
        schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
        assert outcome.ok, outcome.refusal
        return outcome.answer

    return call


@pytest.fixture
def switch(store, ctx, fake_ng) -> str:
    _configured(fake_ng, "sw-1", "Switch01", "fortiswitch", "device", {"os_version": "7.4", "port_count": 28},
                {"os_version": "OS Version", "port_count": "Port Count"})
    return _object(store, ctx, "sw-1", "Switch01", "fortiswitch", "device")


def _stored_summary(store, ctx, answer) -> dict[str, Any]:
    return store.get_result(ctx, answer.refs_out.result_ref).summary


def test_every_property_read_says_the_objects_a_count_stands_beside(run, switch, store, ctx):
    answer = run({"subject": {"object_ref": switch}})
    assert answer.summary["counted_kinds"] == [{"platform": "fortiswitch", "kind": "device",
                                                "properties": ["port_count"],
                                                "counts": [{"kind": "physical", "label": "Port"}]}]
    said = " ".join(answer.notes)
    assert "Port Count is a value the FortiSwitch reports about itself, not the Port objects NG monitors" in said
    assert f"(scope kind physical, platform fortiswitch, container_ref {switch} for those under it)" in said
    assert "count_only counts them" in said
    # no word of the person named the ports: nothing is said to the person for them
    assert SET_NOTE not in _stored_summary(store, ctx, answer) and "also_reads_as" not in answer.summary


@pytest.mark.parametrize("sentence", ["how many ports i have under Switch01", "show all ports under Switch01"])
def test_a_word_that_names_the_count_and_the_objects_is_not_read_as_one_of_them(run, switch, store, ctx, sentence):
    answer = run({"subject": {"object_ref": switch}}, sentence=sentence)
    said = " ".join(answer.notes)
    assert ("'ports' names both the configuration property Port Count and the kind of object physical on "
            "fortiswitch") in said
    assert "Which one the person means is not chosen for them" in said
    assert f"container_ref {switch}" in said
    assert answer.summary["also_reads_as"] == [{"read_as": "kind", "word": "ports", "label": "Port", "class": "lan",
                                                "platforms": ["fortiswitch"], "kind": "physical"}]
    # the person reads it beside the value, whatever the answer drafts
    assert _stored_summary(store, ctx, answer)[SET_NOTE] == (
        "The word 'ports' names both the property Port Count of the FortiSwitch and the Port objects NG monitors; "
        "the value shown is the property.")


def test_a_count_asked_by_its_own_name_is_the_property(run, store, ctx, fake_ng):
    _configured(fake_ng, "sw-1", "Switch01", "fortiswitch", "device", {"port_count": 28},
                {"port_count": "Port Count"})
    switch = _object(store, ctx, "sw-1", "Switch01", "fortiswitch", "device")
    answer = run({"subject": {"object_ref": switch}, "properties": ["Port Count"]},
                 sentence="what is the port count of Switch01")
    assert answer.summary["counted_kinds"][0]["counts"] == [{"kind": "physical", "label": "Port"}]
    assert "word" not in answer.summary["counted_kinds"][0]
    assert SET_NOTE not in _stored_summary(store, ctx, answer)
    assert "not chosen for them" not in " ".join(answer.notes)


def test_a_property_that_counts_nothing_says_nothing_of_other_kinds(run, store, ctx, fake_ng):
    _configured(fake_ng, "sw-1", "Switch01", "fortiswitch", "device", {"os_version": "7.4"},
                {"os_version": "OS Version"})
    switch = _object(store, ctx, "sw-1", "Switch01", "fortiswitch", "device")
    answer = run({"subject": {"object_ref": switch}, "properties": ["OS Version"]},
                 sentence="how many ports i have under Switch01")
    assert "counted_kinds" not in answer.summary and "also_reads_as" not in answer.summary
    assert not any("Port" in note for note in answer.notes)


def test_a_port_read_itself_says_nothing_of_the_switch(run, store, ctx, fake_ng):
    _configured(fake_ng, "p-1", "port1", "fortiswitch", "physical", {"port_name": "port1", "isl_peer_device": "x"},
                {"port_name": "Port", "isl_peer_device": "ISL peer device"})
    port = _object(store, ctx, "p-1", "port1", "fortiswitch", "physical")
    answer = run({"subject": {"object_ref": port}}, sentence="show the ports of Switch01")
    assert "counted_kinds" not in answer.summary
    assert SET_NOTE not in _stored_summary(store, ctx, answer)


def test_a_count_of_a_longer_kind_label_is_met_by_its_last_word(run, store, ctx, fake_ng):
    _configured(fake_ng, "c-1", "core01", "lancisco", "device", {"total_ports": 48, "os_version": "17"},
                {"total_ports": "Total ports", "os_version": "OS Version"})
    device = _object(store, ctx, "c-1", "core01", "lancisco", "device")
    answer = run({"subject": {"object_ref": device}}, sentence="how many ports does core01 have")
    # 'Port channel' ends in another word: it is not what the ports count
    assert answer.summary["counted_kinds"][0]["counts"] == [{"kind": "physical", "label": "LAN Port"}]
    assert answer.summary["counted_kinds"][0]["word"] == "ports"
    assert _stored_summary(store, ctx, answer)[SET_NOTE].startswith(
        "The word 'ports' names both the property Total ports of the Device and the LAN Port objects")


def test_a_whole_kind_read_says_it_too_with_no_one_object_to_list_under(run, fake_ng):
    rows = [{"item_id": item_id, "label": name, "hw_type": "fortiswitch", "subsystem": "device", "parent": None,
             "configuration": {"port_count": _cell(count, "Port Count")}}
            for item_id, name, count in (("sw-1", "Switch01", 28), ("sw-2", "Switch02", 52))]
    fake_ng.add("POST", CONFIGURATION, body={"subject": {"subsystem": "device", "hw_type": "fortiswitch"},
                                             "typed": True, "properties": ["port_count"]}, response=rows)
    answer = run({"subject": {"scope": {"kind": "device", "platform": "fortiswitch"}}, "properties": ["port_count"]},
                 sentence="how many ports do the switches have")
    assert answer.summary["counted_kinds"][0]["word"] == "ports"
    said = " ".join(answer.notes)
    assert "(scope kind physical, platform fortiswitch) lists them" in said and "container_ref" not in said


def test_without_ngs_kinds_the_values_are_still_the_answer(ctx, store, fake_ng, clock):
    fake_ng.add("GET", "architecture/classes", error={"status": 503, "kind": "status"})
    fake_ng.add("GET", "exporter/v1/props/fortiswitch/device", response=DEVICE_PROPS)
    _configured(fake_ng, "sw-1", "Switch01", "fortiswitch", "device", {"os_version": "7.4", "port_count": 28},
                {"os_version": "OS Version", "port_count": "Port Count"})
    switch = _object(store, ctx, "sw-1", "Switch01", "fortiswitch", "device")
    outcome = REGISTRY.call("read_properties", tool_ctx(call=ctx, sentence="how many ports i have under Switch01",
                                                        catalog=StaticCatalog(), clock=clock),
                            store, fake_ng, {"subject": {"object_ref": switch}})
    assert outcome.ok, outcome.refusal
    assert outcome.answer.rows[0]["properties"]["port_count"] == "28"
    assert "counted_kinds" not in outcome.answer.summary


class _Kinds:
    """Just enough metadata for kinds_counted: the kinds of each platform."""

    def __init__(self, kinds: dict[str, list[tuple[str, str]]]) -> None:
        self._kinds = kinds

    def kinds_of(self, platform: str) -> list[dict[str, str]]:
        return [{"kind": kind, "label": label} for kind, label in self._kinds.get(platform, [])]

    def class_of(self, platform: str) -> str | None:
        return "test"


META = _Kinds({"vmware": [("vm", "VM"), ("host", "Host"), ("cluster", "Cluster"), ("vcenter", "vCenter")],
               "tape": [("device", "Device"), ("drive", "Drive")],
               "fortigate": [("device", "Device"), ("managedap", "FortiAP"), ("radio", "Radio"),
                             ("portchannel", "Port Channel")]})


def _counted(platform: str, kind: str, key: str, label: str) -> list[str]:
    return [str(one.kind) for one in kinds_counted(META, platform, kind, key, label)]  # type: ignore[arg-type]


@pytest.mark.parametrize(("platform", "kind", "key", "label", "counts"), [
    ("vmware", "vcenter", "clusters", "Clusters", ["cluster"]),       # the kind in the plural
    ("vmware", "cluster", "num_hosts", "Number of hosts", ["host"]),  # a count word before it
    ("tape", "device", "driveCount", "Total Drives", ["drive"]),
    ("fortigate", "managedap", "radio_count", "Radios", ["radio"]),
    ("vmware", "vm", "host", "Host", []),                              # one thing, named: its parent, no count
    ("vmware", "vm", "cluster", "Cluster", []),
    ("fortigate", "managedap", "channel_list", "Channels", []),       # not the Port Channel objects
    ("vmware", "host", "vm_count", "VM Count", ["vm"]),
    ("vmware", "vm", "vm_count", "VM Count", []),                      # its own kind is not another one
])
def test_which_kinds_a_property_counts(platform, kind, key, label, counts):
    assert _counted(platform, kind, key, label) == counts


def test_a_counted_kind_is_a_kind_reading_of_its_platform():
    found = kinds_counted(META, "tape", "device", "driveCount", "Total Drives")  # type: ignore[arg-type]
    assert found == [WordReading("kind", "Total Drives", "Drive", class_="test", platforms=("tape",), kind="drive")]
