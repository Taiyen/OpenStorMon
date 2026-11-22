"""Two FortiSwitches share the name Switch01. However the model reaches one of them - a row of an earlier device
listing, or a search that read one while NG's exact read of the name knows two - a sentence naming Switch01 is not
answered about one of them as the one meant: nothing is read about it, and the turn asks which Switch01, offering
both."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.runner import default_registry, run_turn
from pyxbotagent.core import schemas
from pyxbotagent.testing import StaticCatalog, ask_request, credentials
from pyxbotagent.tools import identity
from pyxbotagent.testing.ng_rows import search_parents

NAME = "Switch01"
SWITCHES = {"sw-a": ("fgt-a", "FGT-Branch"), "sw-b": ("fgt-b", "FGT-HQ")}
PORTS = "how many ports i have under Switch01"


def _switch(item_id: str) -> dict[str, Any]:
    return {"item_id": item_id, "label": NAME, "hw_type": "fortiswitch", "class": "lan", "subsystem": "device"}


def _estate(ng) -> None:
    ng.add("GET", "architecture/classes", response=[{"class": "lan", "label": "LAN", "active": True}])
    ng.add("GET", "architecture/class/lan/hw_types", response=[{"hw_type": "fortiswitch", "label": "FortiSwitch"},
                                                                {"hw_type": "fortigate", "label": "FortiGate"}])
    ng.add("GET", "architecture/class/lan/hw_type/fortiswitch/subsystems",
           response=[{"subsystem": "device", "label": "FortiSwitch"}])
    ng.add("GET", "architecture/class/lan/hw_type/fortigate/subsystems",
           response=[{"subsystem": "device", "label": "FortiGate"}])
    ng.add("GET", "exporter/v1/props/fortiswitch/device",
           response=[{"property_name": "port_count", "label": "Port Count"}])
    for item_id, (parent_id, parent) in SWITCHES.items():
        ng.add("GET", f"architecture/relations/{item_id}", params={"direction": "ancestry", "depth": 3},
               response={"item": _switch(item_id), "direction": "parents",
                         "items": [{"item_id": parent_id, "label": parent, "hw_type": "fortigate",
                                    "subsystem": "device", "depth": 1, "is_root": True}]})
        cell = {"raw": "28", "value": 28, "unit": None, "type": "number", "label": "Port Count"}
        ng.add("POST", "exporter/configuration",
               body={"uuids": [item_id], "typed": True, "properties": ["port_count"]},
               response=[{"item_id": item_id, "label": NAME, "hw_type": "fortiswitch", "subsystem": "device",
                          "parent": parent, "configuration": {"port_count": cell}}])


def _search(ng, *item_ids: str) -> None:
    rows = [{**_switch(one), **search_parents(SWITCHES[one][1], SWITCHES[one][0], kind="device", platform="fortigate")}
            for one in item_ids]
    ng.add("GET", "architecture/search", params={"search": NAME, "limit": identity.SEARCH_READ},
           response={"metadata": {"start": 0, "end": 199, "max": max(len(rows) - 1, 0), "page": 0}, "items": rows})


def _compose(*drafts: dict[str, Any]) -> dict[str, Any]:
    return tool_calls(("compose_answer", {"claims": list(drafts)}))


def _port_count(ref: str, result: str) -> dict[str, Any]:
    return {"kind": "property", "subject": {"object_refs": [ref], "selection_ref": None}, "result_refs": [result],
            "row": {"object_ref": ref}, "property": "port_count"}


def _read_ports(ref: str) -> dict[str, Any]:
    return tool_calls(("read_properties", {"subject": {"object_ref": ref}, "properties": ["Port Count"]}))


def _which(ref: str) -> dict[str, Any]:
    return {"kind": "question", "result_refs": [], "question": {
        "text": "", "why": "ambiguous_object", "allow_free_text": True, "options": [{"object_ref": ref}]}}


def _configuration_read(fake_ng) -> bool:
    return any(path == "exporter/configuration" for _method, path, _payload in fake_ng.requests)


@pytest.fixture
def turn(clock, store, fake_ng):
    """One turn of the service with its real tools, NG recorded, and a scripted model."""
    from pyxbotagent.core.config import Config
    from pyxbotagent.core.context import ModelConfig
    from pyxbotagent.core.runtime import Runtime

    _estate(fake_ng)
    runtime = Runtime(config=Config(), clock=clock, store=store, catalog=StaticCatalog(),
                      ng_factory=lambda ctx, creds: fake_ng)
    model = ModelConfig(provider="openai", model="gpt-4.1-2025-04-14",
                        endpoint="https://llm.invalid/v1/chat/completions", api_key="sk-placeholder-000000",
                        project_id=None, enabled=True, source="ng-settings")
    counter = {"n": 0}

    def run(message: str, steps: list[Any]) -> dict[str, Any]:
        counter["n"] += 1
        request = ask_request(message, credentials=credentials(model=model), turn_token=f"turn-{counter['n']}")
        answer = run_turn(request, runtime, adapter_factory=lambda choice: ScriptedAdapter(steps),
                          registry=default_registry(), environ={})
        assert not schemas.errors(answer, "message"), schemas.errors(answer, "message")
        return answer

    return run


def _asked_which(message: dict[str, Any], store, ctx) -> list[str]:
    [claim] = message["claims"]
    assert claim["kind"] == "question" and claim["why"] == "ambiguous_object", claim
    return sorted(store.get_object_ref(ctx, option["object_ref"]).item_id for option in claim["options"])


def test_a_row_of_a_device_listing_named_later_by_a_shared_name_is_asked_about(turn, fake_ng, store, ctx):
    fake_ng.add("POST", "architecture/items", body={"subject": {"devices": True}, "page": 1, "limit": 1000},
                response={"count": 3, "items": [_switch("sw-a"), _switch("sw-b"),
                                                {"item_id": "fgt-b", "label": "FGT-HQ", "hw_type": "fortigate",
                                                 "class": "lan", "subsystem": "device"}]})
    turn("list all devices", [tool_calls(("devices", {})), _compose({"kind": "count", "result_refs": ["r_1"]})])
    assert store.get_object_ref(ctx, "o_1").status == "determined"
    _search(fake_ng, "sw-a", "sw-b")
    # the model reads the row it holds; the read is refused and the model asks which one
    message = turn(PORTS, [_read_ports("o_1"), _compose(_which("o_1"))])
    assert _asked_which(message, store, ctx) == ["sw-a", "sw-b"]
    assert not _configuration_read(fake_ng)


def test_a_search_that_read_one_while_ngs_exact_read_knows_two_is_asked_about(turn, fake_ng, store, ctx):
    _search(fake_ng, "sw-a")
    fake_ng.add("POST", "architecture/items", body={"subject": {"names": [NAME]}, "page": 1, "limit": 50},
                response={"count": 1, "items": [{**_switch("sw-b"), "parent": "FGT-HQ"}]})
    message = turn(PORTS, [tool_calls(("search_objects", {"query": NAME})), _read_ports("o_1"),
                           _compose(_which("o_1"))])
    assert _asked_which(message, store, ctx) == ["sw-a", "sw-b"]
    assert not _configuration_read(fake_ng)


def test_counterpart_a_name_worn_once_is_answered(turn, fake_ng, store, ctx):
    _search(fake_ng, "sw-a")
    fake_ng.add("POST", "architecture/items", body={"subject": {"names": [NAME]}, "page": 1, "limit": 50},
                response={"count": 1, "items": [{**_switch("sw-a"), "parent": "FGT-Branch"}]})
    message = turn(PORTS, [tool_calls(("search_objects", {"query": NAME})), _read_ports("o_1"),
                           _compose(_port_count("o_1", "r_2"))])
    [claim] = message["claims"]
    assert claim["kind"] == "property" and claim["value"] == 28
