"""A small NG that keeps vendor events in an event table and as event objects, defined as NG defines them."""

from __future__ import annotations

import copy
import json
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any

import pytest

from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.core.errors import NgError
from pyxbotagent.core.refs import ObjectRef, Origin, Parent
from pyxbotagent.core.threads import NgCall
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, tool_ctx
from pyxbotagent.testing.fake_ng import normalize_path
from pyxbotagent.tools import identity
from pyxbotagent.tools.registry import call_tool, load_tool_modules
from tests.conftest import TestNg
from pyxbotagent.testing.ng_rows import root_parent

CLASSES = [{"class": "virtualization", "label": "Virtualization", "active": True},
           {"class": "container", "label": "Container", "active": True},
           {"class": "tape", "label": "Tape", "active": True},
           {"class": "backup", "label": "Backup", "active": True}]
PLATFORMS = {"virtualization": [{"hw_type": "nutanix", "label": "Nutanix"}, {"hw_type": "vmware", "label": "VMware"}],
             "container": [{"hw_type": "openshift", "label": "Red Hat OpenShift"}],
             "tape": [{"hw_type": "ibmts4500", "label": "IBM TS4500"},
                      {"hw_type": "quantumscalar", "label": "Quantum Scalar"}],
             "backup": [{"hw_type": "commvault", "label": "Commvault"}]}
KINDS = {"nutanix": [{"subsystem": "cluster", "label": "Cluster"}, {"subsystem": "vm", "label": "VM"}],
         "vmware": [{"subsystem": "vcenter", "label": "vCenter"}, {"subsystem": "vm", "label": "VM"}],
         "openshift": [{"subsystem": "cluster", "label": "Cluster"}, {"subsystem": "pod", "label": "Pod"}],
         "ibmts4500": [{"subsystem": "device", "label": "Device"}, {"subsystem": "library", "label": "Library"},
                       {"subsystem": "event", "label": "Events"}, {"subsystem": "drive", "label": "Drive"}],
         "quantumscalar": [{"subsystem": "device", "label": "Device"}, {"subsystem": "event", "label": "RAS Event"}],
         "commvault": [{"subsystem": "device", "label": "Device"}, {"subsystem": "alert", "label": "Alert"},
                       {"subsystem": "event", "label": "Event"}, {"subsystem": "client", "label": "Client"}]}
CLASS_OF = {row["hw_type"]: class_ for class_, rows in PLATFORMS.items() for row in rows}
#: The event tables NG declares, by kind, as its class definitions do.
TABLES = {("nutanix", "cluster"): [{"label": "Events", "type": "nutanix_event", "columns": ["Severity", "Message"]}],
          ("openshift", "cluster"): [{"label": "Events", "type": "ocp_event",
                                      "columns": ["Reason", "Message", "Type", "Involved Object"]}]}
#: NG's typed property dictionary of the kinds whose objects are events, as its class definitions type them.
PROPERTIES = {
    ("ibmts4500", "event"): [("timestamp", "Time", "timestamp"), ("eventId", "Event ID", None),
                             ("errorCode", "Error Code", None), ("description", "Description", None),
                             ("severity", "Severity", None), ("relatedComponent", "Component", None)],
    ("quantumscalar", "event"): [("ticketId", "Ticket ID", None), ("severity", "Severity", None),
                                 ("severityText", "Severity Description", None), ("opened", "Opened", None),
                                 ("lastUpdate", "Last Update", None)],
    ("commvault", "alert"): [("alert_id", "Alert ID", None), ("severity", "Severity", None),
                             ("info", "Alert Message", None), ("detected_time", "Detected Time", "timestamp"),
                             ("client_name", "Client Name", None), ("read_status", "Read Status", None)],
    ("commvault", "event"): [("event_id", "Event ID", None), ("severity", "Severity", None),
                             ("event_code", "Event Code", None), ("description", "Description", None),
                             ("time_source", "Event Time", "timestamp"), ("client_name", "Client Name", None),
                             ("timestamp", "Timestamp", "timestamp")],
    ("commvault", "client"): [("client_name", "Client Name", None)],
}
CLUSTER = "NTNX-57A7B317-NUTANIX-1"
LIBRARY = "SIM - ibmts4500"
SCALAR = "SIM - quantumscalar"
COMMCELL = "Simulator Commvault Complete - 57a7b317-commvault-1"
CLIENT = "fsprod02.corp.local"
#: Each object by id: its name, platform, kind and root parent id.
OBJECTS: dict[str, tuple[str, str, str, str | None]] = {
    "ntnx-1": (CLUSTER, "nutanix", "cluster", None),
    "ocp-1": ("SIM - openshift", "openshift", "cluster", None),
    "vc-1": ("SIM - vmware", "vmware", "vcenter", None),
    "vm-1": ("vm01", "vmware", "vm", "vc-1"),
    "lib-1": (LIBRARY, "ibmts4500", "device", None),
    "lib-2": (SCALAR, "quantumscalar", "device", None),
    "cv-1": (COMMCELL, "commvault", "device", None),
    "cl-1": (CLIENT, "commvault", "client", "cv-1"),
    "tsl-1": ("SIM - ibmts4500 library", "ibmts4500", "library", "lib-1"),
}


def at(text: str) -> int:
    """An instant of the lab, in UTC."""
    return int(datetime.fromisoformat(text).replace(tzinfo=timezone.utc).timestamp() * 1000)


@dataclass
class Lab:
    """What NG keeps in one test: table events by type, item, time and data, and event objects by id."""

    table: list[tuple[str, str, int, list[str]]] = field(default_factory=list)
    records: dict[str, dict[str, Any]] = field(default_factory=dict)
    hidden: set[str] = field(default_factory=set)
    objects: dict[str, tuple[str, str, str, str | None]] = field(default_factory=lambda: dict(OBJECTS))
    #: NG's relations beside the root parent: parent id -> child ids.
    links: dict[str, list[str]] = field(default_factory=dict)
    #: What NG stores of an object beside its declared properties: id -> property -> raw value, as item_properties.
    stores: dict[str, dict[str, str]] = field(default_factory=dict)

    def stored(self, item_id: str, **properties: Any) -> "Lab":
        """Properties NG keeps for an object without declaring them, each stored as the vendor wrote it."""
        self.stores.setdefault(item_id, {}).update(
            {key: value if isinstance(value, str) else json.dumps(value) for key, value in properties.items()})
        return self

    def nutanix(self, when: str, severity: str, message: str) -> "Lab":
        self.table.append(("nutanix_event", "ntnx-1", at(when), [severity, message]))
        return self

    def openshift(self, when: str, reason: str, message: str, kind: str = "Warning") -> "Lab":
        self.table.append(("ocp_event", "ocp-1", at(when), [reason, message, kind, "pod-app-1"]))
        return self

    def record(self, item_id: str, platform: str, kind: str, parent: str, **configuration: Any) -> "Lab":
        self.objects.setdefault(item_id, (f"{kind} {item_id}", platform, kind, parent))
        self.records[item_id] = configuration
        return self

    def ts4500(self, item_id: str, when: str | None, severity: str, description: str) -> "Lab":
        stamp = None if when is None else str(at(when) // 1000)
        return self.record(item_id, "ibmts4500", "event", "lib-1", timestamp=stamp, eventId=item_id,
                           errorCode="0005", description=description, severity=severity, relatedComponent="Frame 4")

    def commvault_alert(self, item_id: str, when: str, severity: str, info: str, client: str = "CommCell") -> "Lab":
        return self.record(item_id, "commvault", "alert", "cv-1", alert_id=item_id, severity=severity, info=info,
                           detected_time=str(at(when) // 1000), client_name=client, read_status="Unread")

    def commvault_event(self, item_id: str, when: str, severity: int, description: str, client: str) -> "Lab":
        stamp = str(at(when) // 1000)
        return self.record(item_id, "commvault", "event", "cv-1", event_id=int(item_id.split("-")[-1]),
                           severity=severity, event_code="19:1", description=description, time_source=stamp,
                           client_name=client, timestamp=stamp)


def _typed(platform: str, kind: str, key: str, raw: Any) -> dict[str, Any]:
    unit = next((one[2] for one in PROPERTIES.get((platform, kind), []) if one[0] == key), None)
    label = next((one[1] for one in PROPERTIES.get((platform, kind), []) if one[0] == key), key)
    if isinstance(raw, (int, float)) and not isinstance(raw, bool):
        return {"raw": str(raw), "value": raw, "unit": None, "type": "number", "label": label}
    value: Any = raw
    if unit == "timestamp" and raw is not None:
        value = datetime.fromtimestamp(int(raw), tz=timezone.utc).isoformat().replace("+00:00", ".000Z")
    return {"raw": raw, "value": value, "unit": unit, "type": "timestamp" if unit else "string", "label": label}


class EventsNg(TestNg):
    """Answers NG's events door, its typed configuration door and its definitions from a Lab, as NG does."""

    __test__ = False

    def __init__(self, lab: Lab) -> None:
        super().__init__()
        self.lab = lab

    def _play(self, method: str, path: str, payload: Any) -> Any:
        clean = normalize_path(path)
        answer = self._answer(method, clean, payload)
        if answer is NotImplemented:
            return super()._play(method, path, payload)
        self.requests.append((method, clean, copy.deepcopy(payload)))
        if isinstance(answer, NgError):
            self._calls.append(NgCall(method=method, path=clean, status=answer.status, ms=0, bytes=0))
            raise answer
        self._calls.append(NgCall(method=method, path=clean, status=200, ms=0, bytes=0))
        return copy.deepcopy(answer)

    def _answer(self, method: str, clean: str, payload: Any) -> Any:
        parts = clean.split("/")
        if method == "GET" and clean == "architecture/classes":
            return CLASSES
        if method == "GET" and len(parts) == 4 and parts[3] == "hw_types":
            return PLATFORMS.get(parts[2], [])
        if method == "GET" and len(parts) == 6 and parts[5] == "subsystems":
            return KINDS.get(parts[4], [])
        if method == "GET" and len(parts) == 8 and parts[7] == "properties":
            return [{"property_name": key, "label": label, "type": None, "unit": unit, "defaultPrefix": None}
                    for key, label, unit in PROPERTIES.get((parts[4], parts[6]), [])]
        if method == "POST" and clean == "platform_events":
            return self._events(payload)
        if method == "POST" and clean == "exporter/configuration":
            return self._configuration(payload)
        if method == "GET" and len(parts) == 3 and parts[:2] == ["architecture", "relations"]:
            return self._relations(parts[2], payload or {})
        return NotImplemented

    def _relations(self, item_id: str, query: dict[str, Any]) -> Any:
        if item_id in self.lab.hidden or item_id not in self.lab.objects:
            return NgError(403, "architecture/relations", "status", "Item not visible")
        assert query.get("direction") == "children", query
        below = [one for one, held in self.lab.objects.items() if held[3] == item_id] + self.lab.links.get(item_id, [])
        rows = [self._row(one) for one in dict.fromkeys(below) if one not in self.lab.hidden
                and (not query.get("kind") or self.lab.objects[one][2] == query["kind"])
                and (not query.get("hw_type") or self.lab.objects[one][1] == query["hw_type"])]
        return {"item": self._row(item_id), "direction": "children", "items": rows, "items_dropped": 0}

    def _row(self, item_id: str) -> dict[str, Any]:
        name, platform, kind, parent = self.lab.objects[item_id]
        return {"item_id": item_id, "label": name, "class": CLASS_OF[platform], "hw_type": platform, "subsystem": kind}

    def _events(self, body: dict[str, Any]) -> Any:
        if body.get("item_ids"):
            if any(one in self.lab.hidden or one not in self.lab.objects for one in body["item_ids"]):
                return NgError(403, "platform_events", "status", "Item not visible")
            items = list(dict.fromkeys(body["item_ids"]))
        else:
            subject = body.get("subject") or {}
            held = dict.fromkeys(item for _type, item, _at, _data in self.lab.table if item not in self.lab.hidden)
            items = [one for one in held if all(self._row(one).get(key) == value
                                                for key, value in subject.items() if key in ("hw_type", "subsystem"))
                     and (not subject.get("class") or self._row(one)["class"] == subject["class"])]
        sources: dict[str, dict[str, Any]] = {}
        without = []
        for item_id in items:
            _name, platform, kind, _parent = self.lab.objects[item_id]
            tables = TABLES.get((platform, kind), [])
            if not tables:
                without.append(self._row(item_id))
            for table in tables:
                if body.get("type") and table["type"] != body["type"]:
                    continue
                source = sources.setdefault(table["type"], {"table": table, "items": []})
                source["items"].append(item_id)
        start, end, text = body.get("from"), body.get("to"), (body.get("text") or "").casefold()
        out_sources, events = [], []
        for kind_type, source in sources.items():
            columns = source["table"]["columns"]
            match = [(columns.index(one["column"]), set(one["values"])) for one in body.get("match") or []
                     if one["column"] in columns]
            applies = not body.get("match") or bool(match)
            mine = [one for one in self.lab.table if one[0] == kind_type and one[1] in source["items"]]

            def passes(one: tuple[str, str, int, list[str]], *, window: bool = True) -> bool:
                if window and start is not None and not start <= one[2] <= end:
                    return False
                if match and not any(one[3][index] in values for index, values in match):
                    return False
                return not text or any(text in value.casefold() for value in one[3])

            matched = [one for one in mine if passes(one)] if applies else []
            before = [one[2] for one in mine if applies and start is not None and one[2] < start
                      and passes(one, window=False)]
            row = {"type": kind_type, "label": source["table"]["label"], "columns": columns,
                   "kinds": [{key: value for key, value in self._row(source["items"][0]).items()
                              if key in ("class", "hw_type", "subsystem")}],
                   "items": [{**self._row(one), "ui_path": None} for one in source["items"]],
                   "items_total": len(source["items"]),
                   "kept": {"count": len(mine), "first": _iso(min((one[2] for one in mine), default=None)),
                            "last": _iso(max((one[2] for one in mine), default=None))},
                   "matched": len(matched), "match_applies": applies, "last_before": _iso(max(before, default=None))}
            if body.get("facets"):
                row["facets"] = []
                for index, column in enumerate(columns):
                    counts: dict[str, int] = {}
                    for one in mine:
                        counts[one[3][index]] = counts.get(one[3][index], 0) + 1
                    ranked = sorted(counts.items(), key=lambda pair: (-pair[1], pair[0]))
                    row["facets"].append({"column": column, "complete": len(ranked) <= 50,
                                          "values": [{"value": value, "count": count} for value, count in ranked[:50]]})
            out_sources.append(row)
            events += [(one, columns) for one in matched]
        count = len(events)
        answer: dict[str, Any] = {"from": _iso(start), "to": _iso(end), "order": body.get("order") or "newest_first",
                                  "count": count, "page": body.get("page") or 1, "limit": body.get("limit") or 100,
                                  "sources": out_sources, "without_table": without}
        if body.get("count"):
            return answer
        events.sort(key=lambda pair: pair[0][2], reverse=(body.get("order") or "newest_first") == "newest_first")
        page, limit = body.get("page") or 1, body.get("limit") or 100
        answer["events"] = [{"event_id": index, "type": one[0], "item_id": one[1], "label": self.lab.objects[one[1]][0],
                             "hw_type": self.lab.objects[one[1]][1], "subsystem": self.lab.objects[one[1]][2],
                             "time": _iso(one[2]),
                             "data": one[3], "fields": [{"column": column, "value": value}
                                                        for column, value in zip(columns, one[3])]}
                            for index, (one, columns) in enumerate(events[(page - 1) * limit:page * limit])]
        return answer

    def _configuration(self, body: dict[str, Any]) -> Any:
        if body.get("uuids"):
            if any(one in self.lab.hidden or one not in self.lab.objects for one in body["uuids"]):
                return NgError(403, "exporter/configuration", "status", "Item not visible")
            if not body.get("properties"):
                return [self._store(one) for one in body["uuids"]]
            ids = [one for one in body["uuids"] if one in self.lab.records]
        else:
            subject = body["subject"]
            ids = [one for one in self.lab.records
                   if self.lab.objects[one][1:3] == (subject.get("hw_type"), subject.get("subsystem"))
                   and one not in self.lab.hidden]
        wanted = body.get("properties")
        rows = []
        for item_id in ids:
            name, platform, kind, parent = self.lab.objects[item_id]
            config = {key: _typed(platform, kind, key, value) for key, value in self.lab.records[item_id].items()
                      if (not wanted or key in wanted) and value is not None}
            rows.append({"item_id": item_id, "label": name, "hw_type": platform, "subsystem": kind,
                         **root_parent(self.lab.objects[parent][0] if parent else None, parent,
                                       kind=self.lab.objects[parent][2] if parent else None,
                                       platform=self.lab.objects[parent][1] if parent else None),
                         "configuration": config})
        return rows


    def _store(self, item_id: str) -> dict[str, Any]:
        """The whole store of one object, as NG's typed configuration gives it without a property list."""
        name, platform, kind, parent = self.lab.objects[item_id]
        config = {key: _typed(platform, kind, key, value) for key, value in self.lab.records.get(item_id, {}).items()
                  if value is not None}
        config.update({key: {"raw": value, "value": value, "unit": None, "type": "string", "label": key}
                       for key, value in self.lab.stores.get(item_id, {}).items()})
        return {"item_id": item_id, "label": name, "hw_type": platform, "subsystem": kind,
                **root_parent(self.lab.objects[parent][0] if parent else None, parent), "configuration": config}


def _iso(ms: int | None) -> str | None:
    return None if ms is None else datetime.fromtimestamp(ms / 1000, tz=timezone.utc).isoformat().replace(
        "+00:00", ".000Z")


@pytest.fixture
def lab() -> Lab:
    return Lab()


@pytest.fixture
def events_ng(lab) -> EventsNg:
    return EventsNg(lab)


@pytest.fixture
def labelled(clock, ctx, events_ng):
    """NG's labels read once into a metadata cache of this test only."""
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    identity.ng_metadata(tool_ctx(call=ctx, clock=clock), events_ng).all_kinds()
    yield cache
    identity.use_metadata_cache(None)


@pytest.fixture
def hold(store, ctx, lab):
    """An object ref of this thread, as the search makes it."""
    def make(item_id: str) -> str:
        name, platform, kind, parent = lab.objects[item_id]
        ref = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=item_id, class_=CLASS_OF[platform],
                        platform=platform, kind=kind, name=name, verified_by="search", verified_at=SAMPLE_NOW_MS,
                        status="determined", candidates_found=1,
                        parent=Parent(item_id=parent, name=lab.objects[parent][0]) if parent else None,
                        origin=Origin(turn_seq=1, how="named", phrase=name))
        store.put_object_ref(ctx, ref)
        return ref.ref
    return make


@pytest.fixture
def run(ctx, store, events_ng, clock, labelled):
    """A tool as the chat calls it, its outcome checked against the envelope contract."""
    load_tool_modules()

    def call(name: str, args: dict[str, Any], *, sentence: str | None = None):
        outcome = call_tool(name, tool_ctx(call=ctx, sentence=sentence, catalog=StaticCatalog(), clock=clock), store,
                            events_ng, args)
        schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
        return outcome
    return call


@pytest.fixture
def compose(ctx, store, events_ng, clock):
    """The claims composed over fresh results, as a turn ends."""
    def claims(*drafts: dict[str, Any]) -> list[dict[str, Any]]:
        fresh = {ref for draft in drafts for ref in draft.get("result_refs") or []}
        env = ComposeEnv(ctx=ctx, store=store, ng=events_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                         fresh_results=fresh)
        message = build_message(compose_answer(list(drafts), env), thread_id=ctx.thread_id, turn_seq=1,
                                created_at=clock(), trace=[], usage=None, turn_ms=0)
        problems = schemas.errors(message, "message")
        assert not problems, problems
        return message["claims"]
    return claims
