"""The lab's health turns call by call: the device XorMon shows red by its lost connection is named, not as health error."""

from __future__ import annotations

import json

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.core import schemas
from pyxbotagent.tools import identity, state

# hyperv and vmware are the platforms the shared stand-in world defines
PLATFORMS = ["vmware", "hyperv"]
DEVICES_READ = {"subject": {"devices": True}, "page": 1, "limit": 1000}
#: Error is the health state alone: the device XorMon lost the connection to is unknown, never in error.
APPLIANCE_SAID = ("XorMon shows no device with health error among the 1 it can tell of the 3 objects on XorMon's Health "
                  "status page, so health error cannot be ruled out: 1 is unknown to XorMon: appliance-1 (cloud1: Error: "
                  "license expired; TCP connection to 10.0.0.9:443 failed).")


def _lab(fake_ng, lab, platform):
    names = ["appliance-1", "server-1", "array-1", "agent-1"]
    fake_ng.add("POST", "architecture/items", body=DEVICES_READ,
                response={"count": 4, "items": [lab.device(f"{platform}-{number}", name, platform=platform)
                                                 for number, name in enumerate(names)]})
    s = lab.status
    # the last device has no row on NG's status page
    rows = [s(f"{platform}-0", "appliance-1", "unknown", platform=platform, connection="error", data="unknown",
              note="cloud1: Error: license expired\nTCP connection to 10.0.0.9:443 failed"),
            s(f"{platform}-1", "server-1", "ok", platform=platform),
            s(f"{platform}-2", "array-1", "unknown", platform=platform, connection="unknown", data="unknown",
              ignored=True, note="Device is disabled", updated=None)]
    fake_ng.add("GET", "global_status", response=rows)
    fake_ng.add("GET", "global_status", params={"hw_type": platform}, response=rows)


def _said(message):
    claims = " ".join(claim["text"] for claim in message["claims"])
    badges = " ".join(badge["text"] for block in message["blocks"] for badge in block["badges"])
    return claims, badges


def _told(model, call: int):
    """What the model was told of its tool call number `call`."""
    return json.loads(model.requests[call]["messages"][-1]["content"])


def _register(world):
    world.registry.tool("devices")(identity.devices)
    world.registry.tool("health")(state.health)


@pytest.mark.parametrize("platform", PLATFORMS)
def test_the_first_call_of_the_critical_health_turn_is_answered_over_every_device(turn, world, fake_ng, lab,
                                                                                 platform):
    _register(world)
    _lab(fake_ng, lab, platform)
    message, model = turn("Give me list of devices with critical health status", [
        tool_calls(("health", {"subject": {}, "severity": "critical"})),
        tool_calls(("compose_answer", {"claims": [{"kind": "absence", "result_refs": ["r_1"]}], "language": "en"}))])
    assert not schemas.errors(message, "message")
    told = _told(model, 1)
    assert "error" not in told and told["tool"] == "health" and told["refs_out"]["result_ref"] == "r_1"
    claims, badges = _said(message)
    print(claims, "|", badges)  # shown when a test fails
    assert "Critical health is XorMon's health state error." in badges
    # the device NG lost the connection to is named as unknown, never as a health error or as none
    assert claims.startswith(APPLIANCE_SAID)
    assert "appliance-1 has health error" not in claims and "No " not in claims
    # the status page is read once, for the whole estate, not device by device
    assert [path for method, path, _ in fake_ng.requests if path.startswith("global_status")] == ["global_status"]


@pytest.mark.parametrize("platform", PLATFORMS)
def test_an_empty_scope_is_the_estate_and_the_device_listing_read_after_it_answers_the_same(turn, world, fake_ng,
                                                                                            lab, platform):
    _register(world)
    _lab(fake_ng, lab, platform)
    message, model = turn("Give me list of devices with critical health status", [
        tool_calls(("health", {"subject": {"scope": {}}, "severity": "critical"})),
        tool_calls(("devices", {})),
        tool_calls(("health", {"subject": {"selection_ref": "s_1"}, "severity": "critical"})),
        tool_calls(("compose_answer", {"claims": [{"kind": "absence", "result_refs": ["r_1"]},
                                                  {"kind": "absence", "result_refs": ["r_3"]}], "language": "en"}))])
    assert not schemas.errors(message, "message")
    assert "error" not in _told(model, 1)
    claims = [claim["text"] for claim in message["claims"]]
    texts = [block["config"]["markdown"] for block in message["blocks"] if block["type"] == "text"]
    print(texts, claims)  # shown when a test fails
    # both reads are of the same page: one verdict over one table, each draft a claim in that block
    assert [block["type"] for block in message["blocks"]] == ["text", "table"] and len(claims) == 2
    assert texts[0].startswith(APPLIANCE_SAID) and sum(one.count(APPLIANCE_SAID) for one in texts) == 1
    assert texts[0].count("XorMon watches 2 of the 3 objects") == 1 and "shows no row for 1 of the objects asked" in texts[0]
    assert not any("appliance-1 has health error" in one or "No " in one for one in texts + claims)


@pytest.mark.parametrize("platform", PLATFORMS)
def test_an_overview_of_every_device_names_the_device_ng_shows_in_error(turn, world, fake_ng, lab, platform):
    _register(world)
    _lab(fake_ng, lab, platform)
    message, model = turn("check all health statuses. does any device have trouble?", [
        tool_calls(("health", {"subject": {}})),
        tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": ["r_1"]}],
                                       "asked": [{"form": "yes_no", "about": []}], "language": "en"}))])
    assert not schemas.errors(message, "message")
    assert "error" not in _told(model, 1)
    claims, badges = _said(message)
    print(claims, "|", badges)  # shown when a test fails
    assert claims.startswith("Yes, 1 device has trouble: appliance-1 (Server, connection error).")
    # the count keeps NG's health states, so the device stays unknown and nothing is counted as a health error
    assert "(1 unknown, 1 ok, 1 ignored)" in claims and "in error" not in claims
