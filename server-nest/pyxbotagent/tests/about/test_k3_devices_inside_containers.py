"""The devices NG's own screens list are the devices the chat counts: a tape library under a group, a backup server
under a manager is a device like any other, and NG - not the chat - narrows them to a class or platform. The
connections NG is configured with that brought no object yet are said beside the areas. Every name is made up."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.compose.about import about_fallback, about_markdown
from pyxbotagent.core import schemas
from pyxbotagent.testing import StaticCatalog, tool_ctx
from pyxbotagent.tools import about as about_tool
from pyxbotagent.tools.registry import call_tool

from .conftest import devices_body
from pyxbotagent.testing.ng_rows import root_parent

CLASSES = [
    {"class": "tape", "label": "Tape", "active": True},
    {"class": "backup", "label": "Backup", "active": True},
    {"class": "storage", "label": "Storage", "active": True},
]
PLATFORMS = {
    "tape": [{"hw_type": "ibmts4500", "label": "TS4500 Tape Library"},
             {"hw_type": "quantumscalar", "label": "Quantum Scalar"}],
    "backup": [{"hw_type": "veeambr", "label": "Veeam B&R"}],
    "storage": [{"hw_type": "3par", "label": "3PAR"}],
}
CLASS_OF = {row["hw_type"]: class_ for class_, rows in PLATFORMS.items() for row in rows}


def _device(item_id: str, name: str, platform: str, parent: str | None = None, parent_kind: str | None = None,
            parent_platform: str | None = None) -> dict[str, Any]:
    """A row of NG's device listing; a device under a group or a manager names that parent."""
    return {"item_id": item_id, "label": name, "hw_type": platform, "class": CLASS_OF[platform],
            "subsystem": "device",
            **root_parent(parent, f"id-{parent}" if parent else None, kind=parent_kind, platform=parent_platform)}


TAPES = [_device("t-1", "ts4500-a", "ibmts4500", "tapea", "group", "ibmts4300"),
         _device("t-2", "ts4500-b", "ibmts4500", "Jebat", "group", "ibmts4500"),
         _device("t-3", "scalar-01", "quantumscalar", "tapeBgrop", "group", "quantumscalar")]
VBR = [_device("v-1", "Primary-VBR", "veeambr", "veeamone", "manager", "veeambr"),
       _device("v-2", "Secondary-VBR", "veeambr", "veeamone", "manager", "veeambr")]
ARRAYS = [_device("s-1", "3par-a", "3par")]
DEVICES = TAPES + VBR + ARRAYS


def _connection(name: str, platform: str, label: str, class_label: str, objects: int,
                problems: list[dict[str, Any]] | None = None) -> dict[str, Any]:
    return {"connection_id": f"hc-{name}", "name": name, "platform": platform, "platform_label": label,
            "class": None, "class_label": class_label, "enabled": True, "last_data_at": None, "status": None,
            "open_problems": problems or [], "objects": {"count": objects, "devices": []}}


MORPH = _connection("Morphverze3", "morpheus", "HPE Morpheus VME", "Server", 0,
                    [{"type": "connection", "status": "error", "reason": "TCP connection failed",
                      "since": "2026-09-24T19:46:05Z"}])
TSM = _connection("Tsmko", "ibmtsm", "IBM Spectrum Protect", "Backup", 0)
VBR_LINK = _connection("vbr-link", "veeambr", "Veeam B&R", "Backup", 2)


@pytest.fixture
def tape_estate(fake_ng):
    fake_ng.add("GET", "architecture/classes", response=CLASSES)
    for class_, rows in PLATFORMS.items():
        fake_ng.add("GET", f"architecture/class/{class_}/hw_types", response=rows)
    for platform, class_ in CLASS_OF.items():
        fake_ng.add("GET", f"architecture/class/{class_}/hw_type/{platform}/subsystems",
                    response=[{"subsystem": "device", "label": "Library" if class_ == "tape" else "Device"}])
        fake_ng.add("GET", f"architecture/class/{class_}/hw_type/{platform}/subsystem/device/metrics", response=[])
    fake_ng.add("POST", "architecture/items", body=devices_body(),
                response={"count": len(DEVICES), "page": 1, "limit": 1000, "items": DEVICES})
    for class_ in PLATFORMS:
        rows = [row for row in DEVICES if row["class"] == class_]
        fake_ng.add("POST", "architecture/items", body=devices_body(class_=class_),
                    response={"count": len(rows), "page": 1, "limit": 1000, "items": rows})
    for platform in CLASS_OF:
        rows = [row for row in DEVICES if row["hw_type"] == platform]
        fake_ng.add("POST", "architecture/items", body=devices_body(platform=platform),
                    response={"count": len(rows), "page": 1, "limit": 1000, "items": rows})
    return fake_ng


def _device_bodies(fake_ng) -> list[dict[str, Any]]:
    return [payload["subject"] for method, path, payload in fake_ng.requests
            if method == "POST" and path == "architecture/items" and (payload.get("subject") or {}).get("devices")]


def _devices_tool(ctx, store, fake_ng, clock, args):
    outcome = call_tool("devices", tool_ctx(call=ctx, catalog=StaticCatalog(), clock=clock), store, fake_ng, args)
    schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
    return outcome


def test_devices_under_a_group_or_a_manager_are_counted_in_their_area(tape_estate, run):
    tape_estate.add("GET", "connections", response=[MORPH, TSM, VBR_LINK])
    extras = run({}).answer.extras
    areas = {area["class"]: area for area in extras["areas"]}
    assert set(areas) == {"tape", "backup", "storage"}
    assert areas["tape"]["class_label"] == "Tape" and areas["tape"]["devices"] == 3
    assert [(one["label"], one["devices"]) for one in areas["tape"]["platforms"]] == [
        ("TS4500 Tape Library", 2), ("Quantum Scalar", 1)]
    assert [(one["label"], one["devices"]) for one in areas["backup"]["platforms"]] == [("Veeam B&R", 2)]
    assert extras["devices_seen"] == 6
    # one read of NG's device listing, not narrowed here
    assert _device_bodies(tape_estate) == [{"devices": True}]
    text = about_markdown(extras)
    assert "- **Tape** — TS4500 Tape Library (2), Quantum Scalar (1)" in text
    assert "- **Backup** — Veeam B&R (2)" in text


def test_the_devices_of_a_class_or_a_platform_are_narrowed_by_ng(tape_estate, ctx, store, clock):
    tapes = _devices_tool(ctx, store, tape_estate, clock, {"class": "tape"}).answer
    assert sorted(row["name"] for row in tapes.rows) == ["scalar-01", "ts4500-a", "ts4500-b"]
    assert tapes.extras == {"count": 3}
    servers = _devices_tool(ctx, store, tape_estate, clock, {"platform": "veeambr"}).answer
    assert sorted(row["name"] for row in servers.rows) == ["Primary-VBR", "Secondary-VBR"]
    # the class and the platform went to NG; the whole listing was never read to be filtered here
    assert _device_bodies(tape_estate) == [{"devices": True, "class": "tape"},
                                           {"devices": True, "hw_type": "veeambr"}]


def test_a_class_view_is_narrowed_by_ng_and_names_its_connections_without_objects(tape_estate, run):
    tape_estate.add("GET", "connections", params={"class": "backup"}, response=[TSM, VBR_LINK])
    extras = run({"class": "backup"}).answer.extras
    assert [(one["label"], one["devices"]) for area in extras["areas"] for one in area["platforms"]] == [
        ("Veeam B&R", 2)]
    assert _device_bodies(tape_estate) == [{"devices": True, "class": "backup"}]
    assert extras["connections_without_objects"] == [
        {"name": "Tsmko", "platform_label": "IBM Spectrum Protect", "class_label": "Backup"}]
    assert "Also configured, but no objects from it yet: Tsmko (IBM Spectrum Protect)." in about_markdown(extras)


def test_a_platform_view_reads_its_own_devices_and_connections(tape_estate, run):
    tape_estate.add("GET", "connections", params={"hw_type": "ibmts4500"}, response=[])
    extras = run({"platform": "ibmts4500"}).answer.extras
    assert extras["devices_seen"] == 2 and extras["connections_without_objects"] == []
    assert _device_bodies(tape_estate) == [{"devices": True, "hw_type": "ibmts4500"}]
    assert "Also configured" not in about_markdown(extras)


def test_connections_without_objects_are_said_only_when_there_are_some(tape_estate, run):
    tape_estate.add("GET", "connections", response=[MORPH, TSM, VBR_LINK])
    extras = run({}).answer.extras
    assert [one["name"] for one in extras["connections_without_objects"]] == ["Morphverze3", "Tsmko"]
    line = ("Also configured, but no objects from them yet: Morphverze3 (HPE Morpheus VME), "
            "Tsmko (IBM Spectrum Protect).")
    assert line in about_markdown(extras) and line in about_fallback(extras)
    assert "Also configured" not in about_markdown({**extras, "connections_without_objects": []})


def test_the_about_answer_says_the_line_word_for_word(tape_estate, run, store, ctx, clock):
    tape_estate.add("GET", "connections", response=[MORPH, TSM, VBR_LINK])
    ref = run({}).answer.refs_out.result_ref
    env = ComposeEnv(ctx=ctx, store=store, ng=tape_estate, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={ref})
    message = build_message(compose_answer([{"kind": "about", "result_refs": [ref]}], env), thread_id=ctx.thread_id,
                            turn_seq=1, created_at=clock(), trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message"), schemas.errors(message, "message")
    assert message["claims"][0]["verification"]["passed"]
    assert ("Also configured, but no objects from them yet: Morphverze3 (HPE Morpheus VME), Tsmko (IBM Spectrum "
            "Protect).") in message["blocks"][0]["config"]["markdown"]


def test_an_ng_without_the_connections_door_leaves_the_line_out(tape_estate, run):
    # the shared fake answers an unrecorded connections read as an NG without that door
    outcome = run({})
    assert outcome.ok, outcome.refusal
    assert outcome.answer.extras["connections_without_objects"] == []


def test_a_failed_connections_read_is_said_to_the_model_not_hidden(tape_estate, run):
    tape_estate.add("GET", "connections", error={"status": 500, "kind": "status", "body": "boom"})
    outcome = run({})
    assert outcome.ok, outcome.refusal
    assert outcome.answer.extras["connections_without_objects"] == []
    assert any("no objects yet; that line is left out" in note for note in outcome.answer.notes)


def test_the_counts_are_said_as_devices_and_the_signature_is_the_signed_one():
    assert "root" not in about_tool.AREAS_COUNT and "root" not in about_tool.ABOUT_SAYS
    assert schemas.tool_signatures()["about"]["properties"]["output_extras"]["required"] == \
        about_tool.SIGNATURE["properties"]["output_extras"]["required"]
