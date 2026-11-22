"""A small synthetic NG whose configuration door answers typed values by each kind's own definitions."""

from __future__ import annotations

from copy import deepcopy
from typing import Any

from tools.offline_pilot import World, item
from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.agent.runner import run_turn
from pyxbotagent.testing import ask_request, credentials, tool_ctx, turn_world
from pyxbotagent.tools.registry import call_tool

LABELS = {"vmware": "VMware", "ibmts4500": "IBM TS4500", "quantumscalar": "Quantum Scalar", "kubernetes": "Kubernetes"}


class GroupWorld(World):
    """Objects with stored values; definitions are (key, label, type, unit) per (platform, kind)."""

    def __init__(self, objects: list[dict[str, Any]], definitions: dict[tuple[str, str], list[tuple]]):
        super().__init__()
        self.items = objects
        self.definitions = {grain: [{"property_name": key, "label": label, "type": kind, "unit": unit}
                                    for key, label, kind, unit in rows] for grain, rows in definitions.items()}
        self._metadata()

    def _metadata(self) -> None:
        classes = sorted({row["class"] for row in self.items})
        self.add("GET", "architecture/classes", response=[
            {"class": one, "label": one.title(), "active": True} for one in classes])
        for class_ in classes:
            platforms = sorted({row["hw_type"] for row in self.items if row["class"] == class_})
            self.add("GET", f"architecture/class/{class_}/hw_types", response=[
                {"hw_type": one, "label": LABELS.get(one, one)} for one in platforms])
            for platform in platforms:
                kinds = sorted({row["subsystem"] for row in self.items if row["hw_type"] == platform})
                base = f"architecture/class/{class_}/hw_type/{platform}"
                self.add("GET", f"{base}/subsystems", response=[
                    {"subsystem": one, "label": "ESXi" if one == "esxi" else one.title()} for one in kinds])
                for kind in kinds:
                    props = deepcopy(self.definitions.get((platform, kind), []))
                    path = f"{base}/subsystem/{kind}"
                    self.add("GET", f"{path}/properties", params={"typed": "true"}, response=props)
                    self.add("GET", f"{path}/properties", response=props)
                    self.add("GET", f"exporter/v1/props/{platform}/{kind}", response=props)
                    self.add("GET", f"{path}/metrics", response=[])
                    for suffix in ("charts", "metrics/withheld"):
                        self.add("GET", f"{path}/{suffix}", error={"status": 404})

    def _generated(self, method, path, payload):
        if method == "POST" and path == "exporter/configuration" and "subject" in payload:
            ids = [row["item_id"] for row in self.items
                   if all(row.get(key) == value for key, value in payload["subject"].items())]
            payload = {"uuids": ids, "typed": True, **({"properties": payload["properties"]}
                                                       if "properties" in payload else {})}
        result = super()._generated(method, path, payload)
        if method == "POST" and path == "exporter/configuration" and result is not None:
            for row in result:
                defined = {one["property_name"]: one for one in self.definitions.get(
                    (row["hw_type"], row["subsystem"]), [])}
                for key, cell in row["configuration"].items():
                    definition = defined.get(key, {})
                    cell.update({"type": definition.get("type"), "unit": definition.get("unit"),
                                 "label": definition.get("label", key),
                                 "raw": None if cell["value"] is None else str(cell["value"])})
        return result


def objects(platform: str, kind: str, class_: str, values: list[dict[str, Any]], *,
            prefix: str | None = None) -> list[dict[str, Any]]:
    """One object per entry of `values`; a key left out is a property the object does not store."""
    return [item(f"{prefix or kind}-{platform}-{n}", platform, kind, class_, attrs=dict(attrs))
            for n, attrs in enumerate(values, start=1)]


def chat(runtime, world, sentence: str, steps: list) -> tuple[dict[str, Any], ScriptedAdapter]:
    runtime.ng_factory = lambda _ctx, _credentials: world
    model = ScriptedAdapter(steps, language="en")
    message = run_turn(ask_request(sentence, credentials=credentials(model=turn_world.model_config())), runtime,
                       adapter_factory=lambda _choice: model, environ={})
    return message, model


def call(world, ctx, store, clock, catalog, args: dict[str, Any]):
    return call_tool("aggregate_objects", tool_ctx(call=ctx, clock=clock, catalog=catalog), store, world, args)


def table_rows(message: dict[str, Any]) -> list[list[Any]]:
    """The inline rows of the answer's one table, each cell as the person reads it."""
    [table] = [block for block in message["blocks"] if block["type"] == "table"]
    return [[cell.get("text") if isinstance(cell, dict) else cell for cell in row]
            for row in table["config"]["rows_inline"]]
