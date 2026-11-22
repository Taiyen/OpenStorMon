"""A small NG whose relations, configuration, metrics and maps are answered from the objects a test puts in it."""

from __future__ import annotations

from copy import deepcopy
from typing import Any

from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS
from pyxbotagent.testing.fake_ng import FakeNg, normalize_path, request_key
from pyxbotagent.tools.measure import AGGREGATE_PATH

SHORTCUTS = {"bytes": "B", "percent": "%", "count": "count", "cpu_core": "CPU core"}
CHILDREN = "architecture/relations/"


class RelWorld(FakeNg):
    """Objects, their children, their stored values and the maps of their platform, as NG's public routes give them."""

    def __init__(self, labels: dict[str, str] | None = None, kinds: dict[tuple[str, str], str] | None = None):
        super().__init__()
        self.objects: dict[str, dict[str, Any]] = {}
        self.children: dict[str, list[str]] = {}
        self.values: dict[str, dict[str, Any]] = {}
        self.metrics: dict[str, dict[str, float]] = {}
        self.property_defs: dict[tuple[str, str], list[dict[str, Any]]] = {}
        self.metric_defs: dict[tuple[str, str], list[dict[str, Any]]] = {}
        self.platform_labels = dict(labels or {})
        self.kind_labels = dict(kinds or {})
        self.map_types: dict[tuple[str, str], list[dict[str, str]]] = {}
        self.map_rows: dict[str, list[dict[str, str]]] = {}
        self.failing: set[str] = set()
        self.hidden: dict[str, int] = {}

    def obj(self, item_id: str, name: str, platform: str, kind: str, class_: str, *, parent: str | None = None,
            values: dict[str, Any] | None = None, metrics: dict[str, float] | None = None) -> str:
        self.objects[item_id] = {"item_id": item_id, "label": name, "hw_type": platform, "subsystem": kind,
                                 "class": class_, "parent": parent}
        self.values[item_id] = dict(values or {})
        self.metrics[item_id] = dict(metrics or {})
        return item_id

    def relate(self, parent: str, *children: str) -> "RelWorld":
        self.children.setdefault(parent, []).extend(children)
        return self

    def prop(self, platform: str, kind: str, key: str, label: str, type_: str = "number",
             unit: str | None = None) -> "RelWorld":
        self.property_defs.setdefault((platform, kind), []).append(
            {"property_name": key, "label": label, "type": type_, "unit": unit})
        return self

    def metric(self, platform: str, kind: str, key: str, label: str, unit: str | None) -> "RelWorld":
        self.metric_defs.setdefault((platform, kind), []).append(
            {"metric": key, "label": label, "unit": unit, "unit_state": "stated", "shortcut": SHORTCUTS.get(unit)})
        return self

    def hold(self, store, ctx, item_id: str) -> ObjectRef:
        """An object ref of this thread, as the search makes it."""
        one = self.objects[item_id]
        ref = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=item_id, class_=one["class"],
                        platform=one["hw_type"], kind=one["subsystem"], name=one["label"], verified_by="search",
                        verified_at=SAMPLE_NOW_MS, status="determined", candidates_found=1,
                        origin=Origin(turn_seq=1, how="named", phrase=one["label"]))
        store.put_object_ref(ctx, ref)
        return ref

    def _typed(self, item_id: str, keys: list[str]) -> dict[str, Any]:
        one = self.objects[item_id]
        defined = {row["property_name"]: row for row in self.property_defs.get((one["hw_type"], one["subsystem"]), [])}
        cells = {}
        for key, value in self.values[item_id].items():
            if keys and key not in keys:
                continue
            row = defined.get(key, {})
            cells[key] = {"value": value, "raw": None if value is None else str(value), "unit": row.get("unit"),
                          "type": row.get("type"), "label": row.get("label", key)}
        return {**deepcopy(one), "configuration": cells}

    def _listed(self, item_id: str) -> dict[str, Any]:
        one = self.objects[item_id]
        return {"item_id": item_id, "label": one["label"], "hw_type": one["hw_type"], "subsystem": one["subsystem"],
                "depth": 1, "is_root": False}

    def _made(self, method: str, path: str, payload: Any) -> tuple[str, Any] | None:
        classes = sorted({one["class"] for one in self.objects.values()})
        if method == "GET" and path == "architecture/classes":
            return "ok", [{"class": one, "label": one.title(), "active": True} for one in classes]
        parts = path.split("/")
        if method == "GET" and parts[:2] == ["architecture", "class"]:
            class_ = parts[2]
            if len(parts) == 4 and parts[3] == "hw_types":
                platforms = sorted({one["hw_type"] for one in self.objects.values() if one["class"] == class_})
                return "ok", [{"hw_type": one, "label": self.platform_labels.get(one, one)} for one in platforms]
            if len(parts) == 6 and parts[5] == "subsystems":
                platform = parts[4]
                kinds = sorted({one["subsystem"] for one in self.objects.values() if one["hw_type"] == platform})
                return "ok", [{"subsystem": one, "label": self.kind_labels.get((platform, one), one.title())}
                              for one in kinds]
            if len(parts) >= 8 and parts[5] == "subsystem":
                grain, tail = (parts[4], parts[6]), "/".join(parts[7:])
                if tail == "properties":
                    return "ok", deepcopy(self.property_defs.get(grain, []))
                if tail == "metrics":
                    return "ok", deepcopy(self.metric_defs.get(grain, []))
                return "error", {"status": 404}
        if method == "GET" and parts[:3] == ["exporter", "v1", "props"] and len(parts) == 5:
            return "ok", deepcopy(self.property_defs.get((parts[3], parts[4]), []))
        if method == "POST" and path == "exporter/configuration" and isinstance(payload, dict) and "uuids" in payload:
            if any(one not in self.objects for one in payload["uuids"]):
                return "error", {"status": 404, "body": "No items found"}
            return "ok", [self._typed(one, list(payload.get("properties") or [])) for one in payload["uuids"]]
        if method == "POST" and path == "architecture/items" and isinstance(payload, dict):
            scope = payload.get("subject") or {}
            if set(scope) - {"class", "hw_type", "subsystem"} or payload.get("conditions"):
                return None
            found = [deepcopy(one) for one in self.objects.values()
                     if all(one.get(key) == value for key, value in scope.items())]
            if payload.get("count"):
                return "ok", {"count": len(found)}
            page, limit = payload.get("page", 1), payload.get("limit", 1000)
            return "ok", {"count": len(found), "items": found[(page - 1) * limit:page * limit], "page": page,
                          "limit": limit}
        if method == "GET" and path.startswith(CHILDREN) and isinstance(payload, dict):
            item_id = path[len(CHILDREN):]
            if item_id in self.failing:
                return "error", {"status": 503, "body": "NG failed"}
            if payload.get("direction") != "children":
                return "ok", {"item": {"item_id": item_id}, "direction": payload.get("direction"), "items": [],
                              "items_dropped": 0}
            kind = payload.get("kind")
            rows = [self._listed(one) for one in self.children.get(item_id, [])
                    if kind is None or self.objects[one]["subsystem"] == kind]
            return "ok", {"item": {"item_id": item_id}, "direction": "children", "items": rows,
                          "items_dropped": self.hidden.get(item_id, 0)}
        if method == "POST" and path == AGGREGATE_PATH and isinstance(payload, dict):
            return "ok", self._aggregate(payload)
        if method == "GET" and path == "exporter/topology/types" and isinstance(payload, dict):
            return "ok", deepcopy(self.map_types.get((payload.get("class"), payload.get("hw_type")), []))
        if method == "POST" and path == "exporter/topology" and isinstance(payload, dict):
            rows = deepcopy(self.map_rows.get(payload.get("type"), []))
            wanted = payload.get("row_item_id")
            if wanted:
                rows = [row for row in rows if wanted in row.values()]
            return "ok", rows
        return None

    def _aggregate(self, body: dict[str, Any]) -> dict[str, Any]:
        [key] = body["metric"]
        scope = body["scope"]
        ids = scope.get("item_ids") or [one for one, row in self.objects.items() if row["subsystem"] == scope["kind"]]
        items = []
        for item_id in ids:
            value = self.metrics.get(item_id, {}).get(key)
            if value is None:
                continue
            one = self.objects[item_id]
            unit = next((row["unit"] for row in self.metric_defs.get((one["hw_type"], one["subsystem"]), [])
                         if row["metric"] == key), None)
            items.append({**deepcopy(one), "value": value, "unit": unit, "unit_shortcut": SHORTCUTS.get(unit),
                          "contributed_key": key})
        return {"items": items, "metadata": {"total": len(ids), "returned": len(items), "interval": 1,
                                             "windows": [{"start": body["start"] // 1000,
                                                          "end": body["end"] // 1000}]}}

    def _play(self, method, path, payload):
        key = request_key(method, path, payload)
        if key not in self._queues:
            made = self._made(method.upper(), normalize_path(path), payload)
            if made is not None:
                how, answer = made
                self.add(method, path, params=payload if method.upper() == "GET" else None,
                         body=payload if method.upper() != "GET" else None,
                         response=answer if how == "ok" else None, error=answer if how == "error" else None)
        return super()._play(method, path, payload)

    def reads(self, path: str) -> list[Any]:
        """The payloads of the calls made to one route, in their order."""
        return [payload for _method, clean, payload in self.requests if clean == path]
