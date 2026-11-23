"""'What is monitored here?' names only the platforms with devices the key sees."""

from __future__ import annotations

from pyxbotagent.compose.about import about_fallback, about_markdown

from .conftest import LAN_CISCO, POWER, THREEPAR, Platform

EMPTY = Platform("nutanix", "Nutanix", "virtualization", [("vm", "VM")], {})


def test_only_platforms_with_devices_are_said_as_monitored(estate, fake_ng):
    estate.record(THREEPAR, LAN_CISCO, POWER, EMPTY, collecting=set())
    fake_ng.add("GET", "connections", response={"statusCode": 200, "data": [
        {"connection_id": "c-1", "name": "ntx-lab", "platform": "nutanix", "platform_label": "Nutanix",
         "class": "virtualization", "class_label": "Server", "objects": {"count": 0, "devices": []}}]})
    extras = estate.about()
    monitored = {one["platform"] for area in extras["areas"] for one in area["platforms"]}
    assert monitored == {"3par", "lancisco", "power"}
    said = about_markdown(extras)
    lead, _sep, rest = said.partition("You can ask me to:")
    assert "Nutanix (" not in lead and "Nutanix" not in rest
    assert all(estate.platform_of(one) != "nutanix" for one in extras["examples"])
    assert "Also configured, but no objects from it yet: ntx-lab (Nutanix)." in said
    assert "Nutanix (" not in about_fallback(extras)
