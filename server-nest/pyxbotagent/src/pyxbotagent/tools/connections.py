"""The connections NG is configured with (its access to a device, an array or a manager), read as plain facts from
NG's connections door: name, platform, whether it is switched on, when data last came, the problems NG holds open
on it and how many objects it brought. Never its configuration. An NG without that door answers none."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from typing import Any

from ..compose.sentences import listed_names, moment
from ..core.envelope import EmptyMeaning
from ..core.errors import NgError
from ..core.protocols import NgClient

__all__ = ["CONNECTIONS_PATH", "Connection", "Problem", "read_connections", "named_but_no_object"]

CONNECTIONS_PATH = "connections"


@dataclass(frozen=True)
class Problem:
    """One problem NG holds open on a connection."""

    type: str
    status: str
    reason: str | None
    since_ms: int | None


@dataclass(frozen=True)
class Connection:
    connection_id: str
    name: str
    platform: str
    platform_label: str | None
    class_: str | None
    class_label: str | None
    enabled: bool
    last_data_ms: int | None
    #: NG's data and connection state ({"data": "ok", ...}); None when NG recorded none.
    status: dict[str, str] | None
    problems: tuple[Problem, ...]
    #: How many of its objects the caller may see, and the names of up to 20 of its devices.
    objects: int
    devices: tuple[str, ...]


def _text(value: Any) -> str:
    return "" if value is None else " ".join(str(value).split())


def _ms(value: Any) -> int | None:
    text = _text(value)
    if not text:
        return None
    try:
        return int(datetime.fromisoformat(text.replace("Z", "+00:00")).timestamp() * 1000)
    except ValueError:
        return None


def _rows(data: Any) -> list[dict[str, Any]]:
    if isinstance(data, dict) and "statusCode" in data and "data" in data:
        data = data["data"]
    return [row for row in data if isinstance(row, dict)] if isinstance(data, list) else []


def _connection_of(row: dict[str, Any]) -> Connection | None:
    name, platform = _text(row.get("name")), _text(row.get("platform"))
    if not name or not platform:
        return None
    status = row.get("status")
    objects = row.get("objects") if isinstance(row.get("objects"), dict) else {}
    count = objects.get("count")
    problems = tuple(
        Problem(type=_text(one.get("type")), status=_text(one.get("status")), reason=_text(one.get("reason")) or None,
                since_ms=_ms(one.get("since")))
        for one in row.get("open_problems") or [] if isinstance(one, dict) and _text(one.get("type")))
    return Connection(
        connection_id=_text(row.get("connection_id")), name=name, platform=platform,
        platform_label=_text(row.get("platform_label")) or None, class_=_text(row.get("class")) or None,
        class_label=_text(row.get("class_label")) or None, enabled=row.get("enabled") is not False,
        last_data_ms=_ms(row.get("last_data_at")),
        status={key: _text(value) for key, value in status.items() if _text(value)} if isinstance(status, dict)
        else None,
        problems=tuple(sorted(problems, key=lambda one: one.since_ms if one.since_ms is not None else 0)),
        objects=count if isinstance(count, int) and not isinstance(count, bool) and count >= 0 else 0,
        devices=tuple(_text(one.get("label")) for one in objects.get("devices") or []
                      if isinstance(one, dict) and _text(one.get("label"))))


def read_connections(ng: NgClient, name: str | None = None, class_: str | None = None,
                     platform: str | None = None) -> list[Connection]:
    """The connections the caller may see: one by its whole name (case aside), or those of a class or platform."""
    params: dict[str, Any] = {}
    if name:
        params.update({"name": name, "name_op": "eq"})
    if class_:
        params["class"] = class_
    if platform:
        params["hw_type"] = platform
    try:
        data = ng.get(CONNECTIONS_PATH, params or None)
    except NgError as exc:
        # an NG without the door knows no connection this way
        if exc.status == 404:
            return []
        raise
    return [one for one in (_connection_of(row) for row in _rows(data)) if one is not None]


#: How many of a connection's device names a sentence gives.
DEVICES_SAID = 3


def _when(ms: int, timezone: str) -> str:
    return f"{moment(ms, timezone)} ({timezone})"


def _problem_said(found: Connection, timezone: str) -> str | None:
    if not found.problems:
        return None
    first = found.problems[0]
    what = f"{first.type} {first.status if first.status in ('error', 'warning') else 'problem'}"
    said = f"NG has recorded {'an' if what[:1] in 'aeiou' else 'a'} {what} on it"
    if first.since_ms is not None:
        said += f" since {_when(first.since_ms, timezone)}"
    more = len(found.problems) - 1
    return said + (f", and {more} more open {'problem' if more == 1 else 'problems'}" if more else "")


def _one_said(found: Connection, timezone: str) -> str:
    platform = found.platform_label or found.platform
    said = f"{found.name} is a configured {platform} connection"
    if not found.enabled:
        said += ", switched off in NG,"
    if found.objects:
        one = found.objects == 1
        owned = "object has its own name" if one else "objects have their own names"
        said = said.rstrip(",") + f"; its {found.objects} monitored {owned}"
        if found.devices:
            said += f" (such as {listed_names(list(found.devices[:DEVICES_SAID]))})"
    else:
        said += " with no monitored objects"
    problem = _problem_said(found, timezone)
    if problem:
        return f"{said}; {problem}."
    if found.last_data_ms is not None:
        return f"{said}; NG last received data through it on {_when(found.last_data_ms, timezone)}."
    return f"{said}."


def named_but_no_object(name: str, found: list[Connection], timezone: str) -> EmptyMeaning:
    """What a name no object wears means when configured connections wear it: what each of them is, in NG's facts."""
    said = [f"No monitored object is named {name}."]
    if len(found) > 1:
        said.append(f"{len(found)} configured connections have this name.")
    said += [_one_said(one, timezone) for one in found]
    reason = next((one.problems[0].reason for one in found if one.problems and one.problems[0].reason), None)
    return EmptyMeaning(statement=" ".join(said), does_not_mean=["nothing with this name is configured in NG"],
                        reason=reason, source="backend" if reason else "tool")

