"""The lab's stored dates as NG returns them: the 3PAR snapshots of SIM - 3par with start_time printed
"DD.MM.YYYY HH:MM:SS" (no type), Commvault instances with last_backup_time in epoch seconds (typed a number), Veeam
B&R jobs with last_run in ISO 8601 (one never run, at the clock's zero), and a NetBackup job whose start_time NG
types as a time. Ages as on the lab on the turns' day, counted back from the samples' now; every id made up."""

from __future__ import annotations

import json
from copy import deepcopy
from datetime import datetime, timezone
from typing import Any, Callable
from zoneinfo import ZoneInfo

import pytest

from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.runner import default_registry, run_turn
from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.core import schemas
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, ask_request, credentials, tool_ctx, turn_world
from pyxbotagent.tools import identity
from pyxbotagent.tools.registry import call_tool
from tools.offline_pilot import World, item

DAY_MS = 86_400_000
HOUR_MS = 3_600_000
#: The person's time zone of the samples, in which NG's prints without a zone are read.
PRAGUE = ZoneInfo("Europe/Prague")
ARRAY = "SIM - 3par"
#: NG's keys whose dictionary says they are a time: NG answers them typed "timestamp", in ISO 8601.
TIMED = {("netbackup", "job", "start_time")}


def ng_print(ms: int) -> str:
    """A time as the 3PAR collector prints start_time: the local day first, no zone."""
    return datetime.fromtimestamp(ms / 1000, tz=PRAGUE).strftime("%d.%m.%Y %H:%M:%S")


def iso(ms: int) -> str:
    """A time as Veeam B&R's last_run: ISO 8601 in UTC with milliseconds."""
    return datetime.fromtimestamp(ms / 1000, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")


def ago(days: float = 0, hours: float = 0) -> int:
    return int(SAMPLE_NOW_MS - days * DAY_MS - hours * HOUR_MS)


#: The lab's 35 snapshots of SIM - 3par, started 4, 5 and 6 days before the turn (27-29 September on the lab).
LAB_SNAPSHOTS = [ng_print(ago(days=4 + n % 3, hours=3)) for n in range(35)]


def typed(platform: str, kind: str, key: str, raw: Any) -> dict[str, Any]:
    """One stored value as NG's coerceProperty types it with no unit in the dictionary: a key NG types as a time
    becomes ISO 8601, numeric text a number, anything else stays as stored."""
    label = key.replace("_", " ").title()
    if raw is None:
        return {"raw": None, "value": None, "unit": None, "type": "string", "label": label}
    text = str(raw)
    if (platform, kind, key) in TIMED:
        number = float(text) if text.replace(".", "", 1).isdigit() else None
        ms = (number * 1000 if number < 1e11 else number) if number is not None else None
        value = datetime.fromtimestamp(ms / 1000, tz=timezone.utc).isoformat() if ms is not None else text
        return {"raw": text, "value": value, "unit": "timestamp", "type": "timestamp", "label": label}
    if text.replace(".", "", 1).isdigit():
        return {"raw": text, "value": float(text) if "." in text else int(text), "unit": None, "type": "number",
                "label": label}
    number, _space, word = text.partition(" ")
    if number.isdigit() and word == "days":
        # NG reads a number with a unit word as a quantity in that unit (parseQuantity)
        return {"raw": text, "value": int(number), "unit": "days", "type": "number", "label": label}
    return {"raw": text, "value": text, "unit": None, "type": "string", "label": label}


class AgeWorld(World):
    """NG of the lab for these kinds: the items door lists by scope or container, the configuration door types the
    stored values as NG does."""

    def __init__(self, snapshots: list[str] | None = None) -> None:
        super().__init__()
        array = item("3par-1", "3par", "device", "storage")
        self.items = [{**array, "label": ARRAY}]
        for n, started in enumerate(snapshots if snapshots is not None else LAB_SNAPSHOTS, start=1):
            self.items.append(self.child(f"snap-{n:02}", f"vv_snap_{n:02}", "3par", "snapshot", "storage", "3par-1",
                                         {"start_time": started}))
        for n in range(1, 13):
            # the lab's instances were last backed up 31 to 32 days before the turn
            self.items.append({**item(f"cv-inst-{n:02}", "commvault", "instance", "backup", attrs={
                "last_backup_time": str(ago(days=31, hours=n) // 1000), "last_backup_status": "completed"}),
                "label": f"Instance-{n:02}"})
        jobs = {"Daily-VMware-Prod": iso(ago(days=1)), "Daily-VMware-Dev": iso(ago(hours=20)),
                "HyperV-Infra": iso(ago(days=1, hours=2)), "Staging-NewSite": "1970-01-01T00:00:00.000Z",
                "Weekly-Archive": iso(ago(days=9)), "Retired-Job": "N/A"}
        for name, last_run in jobs.items():
            self.items.append({**item(f"vb-{name.lower()}", "veeambr", "vmbackup", "backup", attrs={
                "last_run": last_run}), "label": name})
        self.items.append({**item("nb-job-1", "netbackup", "job", "backup", attrs={
            "start_time": str(ago(days=10) // 1000)}), "label": "nightly-full"})
        self.metadata()

    @staticmethod
    def child(ident: str, name: str, platform: str, kind: str, class_: str, parent: str,
              attrs: dict[str, Any]) -> dict[str, Any]:
        return {**item(ident, platform, kind, class_, parent=parent, attrs=attrs), "label": name,
                "parent_subsystem": "device"}

    def _row(self, row: dict[str, Any], properties: list[str]) -> dict[str, Any]:
        stored = row["configuration"]
        return {**deepcopy({key: value for key, value in row.items() if key != "configuration"}), "configuration": {
            key: typed(row["hw_type"], row["subsystem"], key, raw) for key, raw in stored.items()
            if not properties or key in properties}}

    def _members(self, subject: dict[str, Any]) -> list[dict[str, Any]] | None:
        if set(subject) - {"class", "hw_type", "subsystem", "container", "names"}:
            return None
        container = (subject.get("container") or {}).get("item_id")
        return [row for row in self.items if all(row.get(key) == value for key, value in subject.items()
                                                 if key not in ("container", "names"))
                and (container is None or row.get("parent") == container)
                and ("names" not in subject or row["label"] in subject["names"])]

    def _generated(self, method, path, payload):
        if method == "POST" and path == "architecture/items" and isinstance(payload, dict):
            if set(payload) - {"subject", "count", "page", "limit", "conditions"}:
                return None
            found = self._members(payload.get("subject") or {})
            if found is None or any(one["op"] not in ("eq", "ne") for one in payload.get("conditions") or []):
                return None
            for one in payload.get("conditions") or []:
                # the door's word equality, as NG compares a stored text
                found = [row for row in found if (str(row["configuration"].get(one["key"], "")).casefold()
                                                  == str(one["value"]).casefold()) == (one["op"] == "eq")]
            if payload.get("count"):
                return {"count": len(found)}
            page, limit = payload.get("page", 1), payload.get("limit", 1000)
            return {"count": len(found), "items": [{key: value for key, value in row.items()
                                                   if key != "configuration"}
                                                  for row in found[(page - 1) * limit:page * limit]],
                    "page": page, "limit": limit}
        if method == "POST" and path == "exporter/configuration" and isinstance(payload, dict):
            properties = list(payload.get("properties") or [])
            if isinstance(payload.get("uuids"), list):
                by_id = {row["item_id"]: row for row in self.items}
                if any(ident not in by_id for ident in payload["uuids"]):
                    return None
                return [self._row(by_id[ident], properties) for ident in payload["uuids"]]
            found = self._members(payload.get("subject") or {})
            return None if found is None else [self._row(row, properties) for row in found]
        return super()._generated(method, path, payload)

    def asked(self, path: str) -> list[Any]:
        return [payload for _method, asked, payload in self.requests if asked == path]


@pytest.fixture
def fake_ng() -> AgeWorld:
    return AgeWorld()


@pytest.fixture(autouse=True)
def metadata_cache(clock):
    """NG's metadata of one test, on its clock; the process cache is left alone."""
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    yield cache
    identity.use_metadata_cache(None)


@pytest.fixture
def run(ctx, store, fake_ng, clock):
    """One tool call through the registry, its outcome checked against the envelope."""

    def call(name: str, args: dict[str, Any], *, sentence: str | None = None):
        outcome = call_tool(name, tool_ctx(call=ctx, sentence=sentence, catalog=StaticCatalog(), clock=clock), store,
                            fake_ng, args)
        schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
        return outcome

    return call


@pytest.fixture
def ask(runtime) -> Callable[..., tuple[dict[str, Any], ScriptedAdapter]]:
    """One turn with a scripted model over the real tools, as the chat runs it."""
    counter = {"n": 0}

    def call(message: str, steps: list[Any]):
        counter["n"] += 1
        adapter = ScriptedAdapter(steps, language="en")
        request = ask_request(message, credentials=credentials(model=turn_world.model_config()),
                              turn_token=f"turn-{counter['n']}")
        answer = run_turn(request, runtime, adapter_factory=lambda choice: adapter, registry=default_registry(),
                          environ={})
        assert not schemas.errors(answer, "message"), schemas.errors(answer, "message")
        return answer, adapter

    return call


def replies(adapter: ScriptedAdapter) -> list[dict[str, Any]]:
    """What the tools answered in the turn, oldest first, as the model read it last."""
    return [json.loads(one["content"]) for one in adapter.requests[-1]["messages"] if one.get("role") == "tool"]


def last_reply(request: dict[str, Any]) -> dict[str, Any]:
    """The newest tool answer the scripted model was sent."""
    return json.loads(next(one for one in reversed(request["messages"]) if one.get("role") == "tool")["content"])


def step(name: str, build: Callable[[dict[str, Any]], dict[str, Any]]) -> Callable[[dict[str, Any]], Any]:
    """A scripted step whose arguments are built from the newest tool answer."""
    return lambda request: tool_calls((name, build(last_reply(request))))
