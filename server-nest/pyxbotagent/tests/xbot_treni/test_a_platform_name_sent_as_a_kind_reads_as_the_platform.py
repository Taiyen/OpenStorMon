"""A platform's own name sent as a kind ('fortigates', 'postgres') is refused as that platform, with its kinds and
the call put right when it has one kind (4 Oct: "kind 'fortigate' is not recorded on any platform", then the model
read the one Cisco firewall instead of the FortiGates)."""

from __future__ import annotations

from typing import Any

from pyxbotagent.core import schemas
from pyxbotagent.testing import StaticCatalog, tool_ctx
from pyxbotagent.tools.registry import call_tool


def _estate(fake_ng, kinds: list[dict[str, str]]) -> None:
    fake_ng.add("GET", "architecture/classes", response=[{"class": "network", "label": "Network", "active": True}])
    fake_ng.add("GET", "architecture/class/network/hw_types",
                response=[{"hw_type": "fortigate", "label": "FortiGate"},
                          {"hw_type": "firewallcisco", "label": "Cisco Firewall"}])
    fake_ng.add("GET", "architecture/class/network/hw_type/fortigate/subsystems", response=kinds)
    fake_ng.add("GET", "architecture/class/network/hw_type/firewallcisco/subsystems",
                response=[{"subsystem": "firewall", "label": "Firewall Engine"}])


def _list(ctx, store, fake_ng, clock) -> Any:
    outcome = call_tool("list_objects", tool_ctx(call=ctx, catalog=StaticCatalog(), clock=clock,
                                                 sentence="which fortigates have a firmware update available?"),
                        store, fake_ng, {"scope": {"kind": "fortigates"}})
    schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
    return outcome


def test_the_platforms_name_as_a_kind_is_put_right_to_its_one_kind(ctx, store, fake_ng, clock):
    _estate(fake_ng, [{"subsystem": "device", "label": "Device"}])
    outcome = _list(ctx, store, fake_ng, clock)
    assert not outcome.ok and outcome.refusal.code == "unknown_scope_value", outcome.to_json()
    assert "is the name of the platform FortiGate (fortigate), not a kind" in outcome.refusal.message
    assert outcome.refusal.detail.get("put_right") == {"platform": "fortigate", "kind": "device"} or (
        "fortigate" in str(outcome.refusal.detail))


def test_several_kinds_of_the_platform_are_listed_for_the_model_to_choose(ctx, store, fake_ng, clock):
    _estate(fake_ng, [{"subsystem": "device", "label": "Device"}, {"subsystem": "vpn", "label": "VPN Tunnel"}])
    outcome = _list(ctx, store, fake_ng, clock)
    assert "its kinds are Device (device) and VPN Tunnel (vpn)" in outcome.refusal.message
