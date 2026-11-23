"""The stored values replay what the .40 lab keeps (item_properties, 4 Oct 2026); names and ids are the lab's."""

from __future__ import annotations

import json
from copy import deepcopy
from typing import Any

import pytest

from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS, FakeNg, StaticCatalog, tool_ctx
from pyxbotagent.testing.fake_ng import request_key
from pyxbotagent.tools import identity, measure, state  # noqa: F401 - registers the tools
from pyxbotagent.tools.registry import call_tool

DB2SIZE = {
    "db2_prod_001": [{"Name": "SYSCATSPACE", "Used": 4638564680, "Free": 1803886264, "Total": 6442450944, "Used %": 72},
                     {"Name": "USERSPACE1", "Used": 156551557939, "Free": 36721970381, "Total": 193273528320,
                      "Used %": 81},
                     {"Name": "IBMDB2SAMPLEREL", "Used": 29764123361, "Free": 15333033247, "Total": 45097156608,
                      "Used %": 66},
                     {"Name": "IBMDB2SAMPLEXML", "Used": 6957847020, "Free": 5927054868, "Total": 12884901888,
                      "Used %": 54},
                     {"Name": "TEMPSPACE1", "Used": 4638564680, "Free": 21131239096, "Total": 25769803776,
                      "Used %": 18},
                     {"Name": "SYSTOOLSPACE", "Used": 665719931, "Free": 1481763717, "Total": 2147483648,
                      "Used %": 31}],
    "db2_stg_001": [{"Name": "SYSCATSPACE", "Used": 2619930051, "Free": 1675037245, "Total": 4294967296, "Used %": 61},
                    {"Name": "USERSPACE1", "Used": 37366215475, "Free": 27058293965, "Total": 64424509440,
                     "Used %": 58},
                    {"Name": "TEMPSPACE1", "Used": 1030792151, "Free": 7559142441, "Total": 8589934592, "Used %": 12},
                    {"Name": "SYSTOOLSPACE", "Used": 257698038, "Free": 816043786, "Total": 1073741824, "Used %": 24}],
    "db2_dev_001": [{"Name": "SYSCATSPACE", "Used": 1546188227, "Free": 1675037245, "Total": 3221225472, "Used %": 48},
                    {"Name": "USERSPACE1", "Used": 5025111736, "Free": 7859790152, "Total": 12884901888, "Used %": 39},
                    {"Name": "TEMPSPACE1", "Used": 343597384, "Free": 3951369912, "Total": 4294967296, "Used %": 8},
                    {"Name": "SYSTOOLSPACE", "Used": 204010947, "Free": 869730877, "Total": 1073741824,
                     "Used %": 19}],
}
DB2_MEMBERS = [{"ID": 0, "HOME_HOST": "db2prod01", "CUR_HOST": "db2prod01", "STATE": "STARTED", "ALERT": "NO"},
               {"ID": 1, "HOME_HOST": "db2prod02", "CUR_HOST": "db2prod02", "STATE": "STARTED", "ALERT": "NO"}]
FLGRPS = [{"File Group Name": "PRIMARY", "DB File Name": "reporting", "File Size": 170080704922,
           "File Path": "C:\\SQLData\\reporting.mdf"},
          {"File Group Name": "PRIMARY", "DB File Name": "reporting_2", "File Size": 23192823398,
           "File Path": "C:\\SQLData\\reporting_2.ndf"},
          {"File Group Name": "LOG", "DB File Name": "reporting_log", "File Size": 38654705664,
           "File Path": "C:\\SQLLogs\\reporting_log.ldf"}]
ZONES_B = [{"fabric_name": "", "member_role": "peer", "zone_name": "zone_fabric_b_1", "zone_type": "peer",
            "zoneset_name": "cfg_fabric_b", "aliasname": "esx_2", "wwn": "2100000E1E725B23"},
           {"wwn": "2100000E1EBA80FA", "aliasname": "esx_9", "zone_type": "peer", "zoneset_name": "cfg_fabric_b",
            "member_role": "peer", "zone_name": "zone_fabric_b_1", "fabric_name": ""},
           {"fabric_name": "", "member_role": "principal", "zone_name": "zone_fabric_b_1", "zone_type": "peer",
            "zoneset_name": "cfg_fabric_b", "aliasname": "storage_7", "wwn": "500A0981C6E269CE"},
           {"fabric_name": "", "member_role": "peer", "zone_name": "zone_fabric_b_2", "zone_type": "peer",
            "zoneset_name": "cfg_fabric_b", "aliasname": "esx_5", "wwn": "2100000E1E8F64C4"},
           {"wwn": "500A0981F8EF3585", "aliasname": "storage_8", "zone_type": "peer", "zoneset_name": "cfg_fabric_b",
            "member_role": "principal", "zone_name": "zone_fabric_b_2", "fabric_name": ""}]
ZONES_A = [{"wwn": "10000000C96F736E", "aliasname": "esx_3", "zone_type": "peer", "zoneset_name": "cfg_fabric_a",
            "member_role": "peer", "zone_name": "zone_fabric_a_1", "fabric_name": ""},
           {"member_role": "principal", "zone_name": "zone_fabric_a_1", "fabric_name": "", "aliasname": "storage_2",
            "wwn": "500A09816B1A65D9", "zone_type": "peer", "zoneset_name": "cfg_fabric_a"}]
FANS = {"a35df28f73b6d62a876bc0d3878aba9b": ("Fan 1", "0", "4736"), "5724873e02fa2f84e5c8b6f0eb44408d": ("Fan 2", "1", "6493"),
        "a4e00ede4acfa600acf9d2130bf308f2": ("Fan 3", "2", "6957"), "f65b2ccdf8ba5046ef5c72b590fbaf84": ("Fan 4", "3", "5468"),
        "d02d50f70d752ce14ffd61a1dec9f611": ("Fan 5", "4", "6121"), "3336f037feafe6b28701323aaa6e97e0": ("Fan 6", "5", "5070")}
FAN_COLUMNS = ["MemberId", "Name", "FanName", "PhysicalContext", "Reading", "ReadingUnits", "SensorNumber",
               "HotPluggable", "Replaceable", "Manufacturer"]
SNAPSHOTS = {
    "50000036-117a-2252-32be-8d67b8004396": ("win-app-055", {
        "2": {"name": "post-patch-test", "description": "After patching, validation checkpoint",
              "createTime": "2026-09-12T06:56:00.821Z", "id": "2", "quiesced": "1", "replaySupported": "0", "size": ""},
        "1": {"name": "pre-patching", "description": "Before monthly patch deployment", "replaySupported": "0",
              "size": 70824010710, "createTime": "2026-09-08T06:56:00.821Z", "id": "1", "quiesced": "0"}}),
    "5000000e-1062-209a-30b6-14b48a0040ee": ("lnx-app-015", {
        "1": {"replaySupported": "0", "createTime": "2026-09-22T09:17:00.795Z",
              "description": "Before monthly patch deployment", "size": 55082955571, "name": "pre-patching", "id": "1",
              "quiesced": "0"}}),
    "5000002a-1126-21ce-3222-8d67b80042ca": ("lnx-app-043", {
        "1": {"createTime": "2026-09-08T06:56:00.821Z", "id": "1", "quiesced": "0", "size": 50358491545,
              "replaySupported": "0", "description": "Before monthly patch deployment", "name": "pre-patching"}}),
    "50000020-10e0-2160-31a0-14b48a004220": ("lnx-app-033", {
        "1": {"id": "1", "quiesced": "0", "replaySupported": "0", "name": "pre-patching", "size": 48479443353,
              "description": "Before monthly patch deployment", "createTime": "2026-09-22T09:17:00.795Z"}}),
    "50000001-1007-200b-300d-14b48a004011": ("lnx-app-002", {}),
}

CLASSES = {"database": ("Database", {"db2": ("IBM Db2", ["dbfolder", "bufferpool", "member"]),
                                     "sqlserver": ("Microsoft SQL Server", ["db"])}),
           "virtualization": ("Server", {"vmware": ("VMware", ["vm"])}),
           "san": ("SAN", {"sanbrcdrestapi": ("SAN Brocade REST API", ["device"])}),
           "server": ("Hardware", {"lxclarity": ("Lenovo XClarity", ["system", "fan"])})}
#: NG's dictionary of a kind: the JSON lists above are stored only, never defined (as on .40).
DEFINED = {("db2", "dbfolder"): {"status": "Status", "service_level": "Service level"},
           ("sqlserver", "db"): {"status": "Status"}, ("vmware", "vm"): {"power_state": "Power state"},
           ("sanbrcdrestapi", "device"): {}, ("lxclarity", "system"): {"model": "Model", "serialnumber": "Serial Number"},
           ("lxclarity", "fan"): {}}


def item(item_id: str, label: str, platform: str, kind: str, class_: str, parent: str | None, **stored: Any
         ) -> dict[str, Any]:
    return {"item_id": item_id, "label": label, "hw_type": platform, "subsystem": kind, "class": class_,
            "parent": parent, "stored": {key: value if isinstance(value, str) else json.dumps(value)
                                         for key, value in stored.items()}}


def lab_items() -> list[dict[str, Any]]:
    out = [item(ident, label, "db2", "dbfolder", "database", None, db2size=DB2SIZE[ident], status="ACTIVE",
                db2member=DB2_MEMBERS, database_name=name)
           for ident, label, name in (("db2_prod_001", "DB2-PROD-01", "SAMPLE"), ("db2_stg_001", "DB2-STG-01", "STAGE"),
                                      ("db2_dev_001", "SIM - db2", "DEV"))]
    out.append(item("mssql_prod_001_db_reporting", "reporting", "sqlserver", "db", "database", "SQL-PROD-01",
                    flgrps=FLGRPS, status="ONLINE"))
    out += [item(ident, label, "vmware", "vm", "virtualization", "SIM - vmware", snapshot_list=held,
                 power_state="poweredOn") for ident, (label, held) in SNAPSHOTS.items()]
    out.append(item("57eeeea7-d8bb-4de8-b40c-1d0319435a22", "SIM - sanbrcdrestapi - 2", "sanbrcdrestapi", "device", "san",
                    None, zones=ZONES_B))
    out.append(item("9ffe8345-9c10-451f-80db-a5a2bc1ae005", "SIM - sanbrcdrestapi", "sanbrcdrestapi", "device", "san",
                    None, zones=ZONES_A))
    out += [item(ident, name, "lxclarity", "fan", "server", "SIM - lxclarity", health_status_data={
        "State": "Enabled", "Health": "OK", "nghs": "ok"}, hwinv={"Fan": {"data": [{
            "MemberId": member, "Name": name, "FanName": name, "PhysicalContext": "Backplane", "Reading": rpm,
            "ReadingUnits": "RPM", "SensorNumber": str(20 + int(member)), "HotPluggable": "true", "Replaceable": "true",
            "Manufacturer": "Lenovo"}], "columns": FAN_COLUMNS}}) for ident, (name, member, rpm) in FANS.items()]
    out.append(item("ea82ba6df5e20530de4eddacf49d22ea", "CN9906B7", "lxclarity", "system", "server", "SIM - lxclarity",
                    model="ThinkSystem SR630 V2", serialnumber="CN9906B7", hwinv={
                        "Processors": {"data": [{"Manufacturer": "AMD", "Name": "CPU1", "MaxThreads": "48"},
                                                {"Manufacturer": "AMD", "Name": "CPU2", "MaxThreads": "48"}],
                                       "columns": ["Manufacturer", "Name", "MaxThreads"]},
                        "Memory": {"data": [{"Type": "DDR4", "CapacityMiB": "32768", "Name": "DIMM 1"}],
                                   "columns": ["Type", "CapacityMiB", "Name"]}}))
    return out


def typed(key: str, raw: str, label: str | None) -> dict[str, Any]:
    """A stored value as NG's coerceProperty types it: JSON text has no definition, so it is a string of raw text."""
    number = raw.isdigit()
    return {"raw": raw, "value": int(raw) if number else raw, "unit": None, "type": "number" if number else "string",
            "label": label or key}


class Lab(FakeNg):
    """The public API over the lab objects: metadata, listings, search and the configuration door."""

    def __init__(self) -> None:
        super().__init__()
        self.items = lab_items()
        self.add("GET", "architecture/classes", response=[{"class": key, "label": label, "active": True}
                                                          for key, (label, _p) in CLASSES.items()])
        for class_, (_label, platforms) in CLASSES.items():
            self.add("GET", f"architecture/class/{class_}/hw_types",
                     response=[{"hw_type": key, "label": label} for key, (label, _k) in platforms.items()])
            for platform, (_name, kinds) in platforms.items():
                base = f"architecture/class/{class_}/hw_type/{platform}"
                self.add("GET", f"{base}/subsystems", response=[{"subsystem": one, "label": one.title()}
                                                                for one in kinds])
                for kind in kinds:
                    defined = [{"property_name": key, "label": label, "type": None, "unit": None}
                               for key, label in DEFINED.get((platform, kind), {}).items()]
                    self.add("GET", f"{base}/subsystem/{kind}/properties", params={"typed": "true"}, response=defined)
                    self.add("GET", f"exporter/v1/props/{platform}/{kind}", response=defined)
                    self.add("GET", f"{base}/subsystem/{kind}/metrics", response=[])

    def answer(self, method: str, path: str, payload: Any) -> Any:
        if method == "POST" and path == "exporter/configuration":
            subject = payload.get("subject") or {}
            found = ([one for one in self.items if one["item_id"] in payload["uuids"]] if "uuids" in payload else
                     [one for one in self.items if one["subsystem"] == subject.get("subsystem")
                      and subject.get("hw_type") in (None, one["hw_type"]) and subject.get("class") in (None, one["class"])])
            wanted = payload.get("properties")
            return [{"item_id": one["item_id"], "label": one["label"], "hw_type": one["hw_type"],
                     "subsystem": one["subsystem"], "parent": one["parent"],
                     "configuration": {key: typed(key, raw, DEFINED.get((one["hw_type"], one["subsystem"]), {}).get(key))
                                       for key, raw in one["stored"].items() if wanted is None or key in wanted}}
                    for one in found]
        if method == "POST" and path == "architecture/items":
            subject = payload.get("subject") or {}
            found = [one for one in self.items if one["subsystem"] == subject.get("subsystem")
                     and subject.get("hw_type") in (None, one["hw_type"]) and subject.get("class") in (None, one["class"])]
            rows = [{key: one[key] for key in ("item_id", "label", "hw_type", "subsystem", "class", "parent")}
                    for one in found]
            return {"count": len(rows)} if payload.get("count") else {"count": len(rows), "items": rows,
                                                                     "page": payload.get("page", 1), "limit": 1000}
        return None

    def _play(self, method, path, payload):
        if request_key(method, path, payload) not in self._queues:
            made = self.answer(method, path, payload)
            if made is not None:
                self.add(method, path, body=payload, response=made)
        return super()._play(method, path, payload)


@pytest.fixture(autouse=True)
def metadata_cache(clock) -> NgMetadataCache:
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    yield cache
    identity.use_metadata_cache(None)


class Bench:
    """Held objects, schema-checked tool calls and the composed answer of one test over the lab."""

    def __init__(self, store, ctx, clock) -> None:
        self.store, self.ctx, self.clock, self.ng = store, ctx, clock, Lab()
        self.fresh: set[str] = set()

    def obj(self, item_id: str) -> ObjectRef:
        row = next(one for one in self.ng.items if one["item_id"] == item_id)
        made = ObjectRef(ref=self.store.allocate_ref(self.ctx, "o"), item_id=item_id, class_=row["class"],
                         platform=row["hw_type"], kind=row["subsystem"], name=row["label"], verified_by="search",
                         verified_at=SAMPLE_NOW_MS, status="determined", candidates_found=1,
                         origin=Origin(turn_seq=1, how="named", phrase=row["label"]))
        self.store.put_object_ref(self.ctx, made)
        return made

    def call(self, args: dict[str, Any], *, sentence: str | None = None):
        outcome = call_tool("read_properties", tool_ctx(call=self.ctx, sentence=sentence, catalog=StaticCatalog(),
                                                        clock=self.clock), self.store, self.ng, args)
        schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
        if outcome.ok and outcome.answer.refs_out.result_ref:
            self.fresh.add(outcome.answer.refs_out.result_ref)
        return outcome

    def run(self, args: dict[str, Any], *, sentence: str | None = None):
        outcome = self.call(args, sentence=sentence)
        assert outcome.ok, outcome.to_json()
        return outcome.answer

    def data(self, answer) -> dict[str, Any]:
        return self.store.read_result_data(self.ctx, answer.refs_out.result_ref)

    def compose(self, *drafts: dict[str, Any]) -> dict[str, Any]:
        env = ComposeEnv(ctx=self.ctx, store=self.store, ng=self.ng, clock=self.clock, turn_seq=1,
                         catalog=StaticCatalog(), fresh_results=set(self.fresh))
        message = build_message(compose_answer(list(drafts), env), thread_id=self.ctx.thread_id, turn_seq=1,
                                created_at=self.clock(), trace=[], usage=None, turn_ms=0)
        assert not schemas.errors(message, "message"), schemas.errors(message, "message")
        for claim in message["claims"]:
            print(f"{claim['kind']} {claim['verification']['passed']}: {claim['text']}")  # shown when a test fails
        return message


@pytest.fixture
def bench(store, ctx, clock) -> Bench:
    return Bench(store, ctx, clock)


def cells(row: dict[str, Any], *keys: str) -> tuple[Any, ...]:
    return tuple(row["properties"][key]["text"] for key in keys)


def deep(value: Any) -> Any:
    return deepcopy(value)
