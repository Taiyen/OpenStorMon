"""Whether NG collects an object, read from NG's data status door: the connection that collects it, NG's connection
and data state with NG's reason, the outages NG recorded and the last data that came. A read that finds nothing
or no data asks it by itself, so the answer can say why; an NG without that door (or any NG error) says nothing,
and the answer stays as it was."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Iterable

from ..core.errors import NgError
from ..core.protocols import NgClient

__all__ = ["DATA_STATUS_PATH", "Collection", "Outage", "SITUATIONS", "read_collection", "facts_for_items",
           "MAX_ASKED", "LOOK_BACK_DAYS"]

DATA_STATUS_PATH = "data_status"
#: The most objects one read asks about by name; NG's door takes 50.
MAX_ASKED = 50
#: How far back the newest sample of a measure is looked for, when its object is collected normally.
LOOK_BACK_DAYS = 31
#: A side read never holds up the answer for long.
TIMEOUT_S = 10.0
_FAILED_RUNS = ("error", "unauthorized")
#: What NG's facts say of one object, from the worst down.
SITUATIONS = ("not_collected", "switched_off", "connection_lost", "data_failing", "ignored", "collecting", "unknown")


@dataclass(frozen=True)
class Outage:
    """One stretch NG could not connect, or could not collect data; ended None is still open."""

    type: str
    started: int | None
    ended: int | None
    reason: str | None

    def to_json(self) -> dict[str, Any]:
        return {"type": self.type, "started": self.started, "ended": self.ended, "reason": self.reason}


@dataclass(frozen=True)
class Collection:
    """NG's facts on one connection and the asked objects it collects (none: an estate read)."""

    item_ids: tuple[str, ...]
    devices: tuple[str, ...]
    connection: str | None
    platform: str | None
    platform_label: str | None
    enabled: bool
    connection_state: str | None
    data_state: str | None
    situation: str
    since: int | None
    since_at_least: bool
    why: str | None
    as_of: int | None
    last_good_at: int | None
    outages: tuple[Outage, ...] = field(default_factory=tuple)
    outages_total: int = 0
    #: With no connection: the object, or its device, whose own connection and data rows NG keeps (OS agents).
    recorded_for: str | None = None
    #: The last data came after the window read began (SIM - cohesity, 5 Oct: listed as switched off while its data
    #: came every minute): the connection's state alone does not say why that window holds nothing.
    came_since_start: bool = False

    @property
    def problem(self) -> bool:
        return self.situation in ("connection_lost", "data_failing") or (self.situation != "ignored"
                                                                          and bool(self.outages))

    def to_json(self) -> dict[str, Any]:
        return {"item_ids": list(self.item_ids), "devices": list(self.devices), "connection": self.connection,
                "platform": self.platform, "platform_label": self.platform_label, "enabled": self.enabled,
                "connection_state": self.connection_state, "data_state": self.data_state,
                "situation": self.situation, "since": self.since, "since_at_least": self.since_at_least,
                "why": self.why, "as_of": self.as_of, "last_good_at": self.last_good_at,
                "outages": [one.to_json() for one in self.outages], "outages_total": self.outages_total,
                "recorded_for": self.recorded_for, "came_since_start": self.came_since_start}


def _text(value: Any) -> str:
    return "" if value is None else " ".join(str(value).split())


def _ms(value: Any) -> int | None:
    return int(value) if isinstance(value, (int, float)) and not isinstance(value, bool) and value > 0 else None


def _rows(data: Any) -> list[dict[str, Any]] | None:
    if isinstance(data, dict) and "data" in data:
        data = data["data"]
    def valid(row: Any) -> bool:
        if not isinstance(row, dict) or not isinstance(row.get("asked_item_ids"), list):
            return False
        if any(not isinstance(one, str) or not one for one in row["asked_item_ids"]):
            return False
        if "connection" not in row or not isinstance(row.get("state"), dict):
            return False
        connection, own = row["connection"], row.get("recorded_for")
        if connection is not None and (not isinstance(connection, dict) or not connection.get("hostcfg_id")):
            return False
        if own is not None and (not isinstance(own, dict) or not own.get("item_id")):
            return False
        if not connection and not own and not row["asked_item_ids"]:
            return False
        if connection is None and own is None:
            return True  # NG explicitly says these asked objects have no collector or own record.
        state = row["state"]
        return all(key in state and (state[key] is None or isinstance(state[key], dict)
                   and isinstance(state[key].get("status"), str) and state[key]["status"].strip())
                   for key in ("connection", "data"))

    return data if isinstance(data, list) and all(valid(row) for row in data) else None


def _state(row: dict[str, Any], kind: str) -> dict[str, Any]:
    state = row.get("state") if isinstance(row.get("state"), dict) else {}
    held = state.get(kind)
    return held if isinstance(held, dict) else {}


def _collection_of(row: dict[str, Any], start: int | None = None, end: int | None = None) -> Collection:
    connection = row.get("connection") if isinstance(row.get("connection"), dict) else None
    devices = tuple(_text(one.get("label")) for one in row.get("devices") or []
                    if isinstance(one, dict) and _text(one.get("label")))
    asked = tuple(_text(one) for one in row.get("asked_item_ids") or [] if _text(one))
    own = row.get("recorded_for") if isinstance(row.get("recorded_for"), dict) else None
    # no connection and no row of its own: NG does not watch the object at all
    if connection is None and own is None:
        return Collection(item_ids=asked, devices=devices, connection=None, platform=None, platform_label=None,
                          enabled=False, connection_state=None, data_state=None, situation="not_collected",
                          since=None, since_at_least=False, why=None, as_of=None, last_good_at=None)
    link, data = _state(row, "connection"), _state(row, "data")
    link_word, data_word = _text(link.get("status")).lower() or None, _text(data.get("status")).lower() or None
    outages = tuple(Outage(type=_text(one.get("type")).lower(), started=_ms(one.get("started_at")),
                           ended=_ms(one.get("ended_at")), reason=_text(one.get("reason")) or None)
                    for one in row.get("events") or [] if isinstance(one, dict) and _text(one.get("type")))
    runs = row.get("runs") if isinstance(row.get("runs"), dict) else {}
    last_good = _ms(row.get("last_success_at")) or _ms(runs.get("last_success_at"))
    conn = connection or {}
    enabled = conn.get("enabled") is not False

    def open_of(kind: str) -> Outage | None:
        return next((one for one in sorted(outages, key=lambda one: one.started or 0)
                     if one.type == kind and one.ended is None), None)

    situation, since, at_least, why, as_of = "unknown", None, False, None, None
    # every run NG kept failed: the data has not come since at least the first of them
    runs_failing = (_text(runs.get("last_status")).lower() in _FAILED_RUNS and not _ms(runs.get("last_success_at"))
                    and isinstance(runs.get("failed_since_success"), int) and runs["failed_since_success"] > 0)
    if not enabled:
        situation = "switched_off"
    elif conn.get("ignored") is True:
        # the admin set NG to ignore it: NG's status page shows it as ignored, never as a problem
        situation, why = "ignored", _text(conn.get("ignore_reason")) or None
    elif link_word == "error" or open_of("connection") is not None:
        opened = open_of("connection")
        situation, why, as_of = "connection_lost", _text(link.get("reason")) or None, _ms(link.get("updated_at"))
        since = opened.started if opened is not None else None
        why = why or (opened.reason if opened is not None else None)
    elif data_word == "error" or open_of("data") is not None or runs_failing:
        opened = open_of("data")
        situation, why, as_of = "data_failing", _text(data.get("reason")) or None, _ms(data.get("updated_at"))
        since = opened.started if opened is not None else None
        why = why or (opened.reason if opened is not None else None)
        if since is None and runs_failing:
            since, at_least = _ms(runs.get("kept_since")), True
    elif data_word == "ok" or (data_word is None and link_word == "ok"):
        situation, as_of = "collecting", _ms(data.get("updated_at")) or _ms(link.get("updated_at"))
    total = row.get("events_total")
    return Collection(item_ids=asked, devices=devices, connection=_text(conn.get("label")) or None,
                      platform=_text(conn.get("hw_type")) or None,
                      platform_label=_text(conn.get("hw_type_label")) or None, enabled=enabled,
                      connection_state=link_word, data_state=data_word, situation=situation, since=since,
                      since_at_least=at_least, why=why, as_of=as_of, last_good_at=last_good, outages=outages,
                      outages_total=total if isinstance(total, int) and total >= len(outages) else len(outages),
                      recorded_for=_text((own or {}).get("label")) or None,
                      came_since_start=(last_good is not None and start is not None and end is not None
                                        and start < end and last_good >= start))


def read_collection(ng: NgClient | None, item_ids: Iterable[str] | None = None, *, start: int | None = None,
                    end: int | None = None, problems_only: bool = False,
                    quiet: bool = True) -> list[Collection] | None:
    """NG's facts for the asked objects (or every connection the caller may see when none are asked); None when NG
    has no such door or does not answer, which leaves the answer as it was. `quiet` False raises NG's error."""
    if ng is None:
        return None
    ids = list(dict.fromkeys(str(one) for one in item_ids or () if one))[:MAX_ASKED]
    body: dict[str, Any] = {}
    if ids:
        body["item_ids"] = ids
    if start is not None:
        body["start"] = int(start)
    if end is not None:
        body["end"] = int(end)
    if problems_only:
        body["problems_only"] = True
    try:
        data = ng.post(DATA_STATUS_PATH, body, timeout_s=TIMEOUT_S) if quiet else ng.post(DATA_STATUS_PATH, body)
    except NgError:
        if not quiet:
            raise
        return None
    rows = _rows(data)
    if rows is None:
        if not quiet:
            raise NgError(None, DATA_STATUS_PATH, "incomplete",
                          "The collection status response is not a list of records.")
        return None
    return [_collection_of(row, start, end) for row in rows]


def facts_for_items(found: list[Collection], names: dict[str, str]) -> list[dict[str, Any]]:
    """One fact per asked object that NG answered for, named as the thread knows it."""
    out = []
    for one in found:
        for item_id in one.item_ids:
            if item_id in names:
                out.append({"item_id": item_id, "name": names[item_id], **one.to_json()})
    return out
