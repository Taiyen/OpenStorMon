"""NG's capacity door of the forecast tests: pools and datastores by scope or ids; every name is a placeholder."""

from __future__ import annotations

from typing import Any

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.core import schemas

CLASSES = [{"class": "virtualization", "label": "Server", "active": True},
           {"class": "storage", "label": "Storage", "active": True}]
PLATFORMS = {"virtualization": [{"hw_type": "vmware", "label": "VMware"}],
             "storage": [{"hw_type": "oceanstor", "label": "OceanStor"}, {"hw_type": "rubrik", "label": "Rubrik"},
                         {"hw_type": "compellent", "label": "Compellent"}]}
KINDS = {"vmware": [{"subsystem": "datastore", "label": "Datastore"}, {"subsystem": "vm", "label": "VM"}],
         "oceanstor": [{"subsystem": "pool", "label": "Pool"}],
         "rubrik": [{"subsystem": "pool", "label": "Pool"}],
         "compellent": [{"subsystem": "pool", "label": "Pool"}]}
CLASS_OF = {row["hw_type"]: class_ for class_, rows in PLATFORMS.items() for row in rows}
BASE = {"format": "json", "include_analyzer_state": True}


def record_estate(ng) -> None:
    ng.add("GET", "architecture/classes", response=CLASSES)
    for class_, rows in PLATFORMS.items():
        ng.add("GET", f"architecture/class/{class_}/hw_types", response=rows)
    for platform, rows in KINDS.items():
        ng.add("GET", f"architecture/class/{CLASS_OF[platform]}/hw_type/{platform}/subsystems", response=rows)


def row(item_id: str, name: str, parent: str, to90: Any, to100: Any, *, values: dict[str, Any] | None = None,
        reason: str | None = None) -> dict[str, Any]:
    """One item of NG's capacity door: its capacity values and the days NG's analyzer gave for each level."""
    data = dict({"capacity_used": 70, "capacity_total": 100} if values is None else values)
    data.update({"days_to_90%": to90, "days_to_100%": to100})
    if reason is not None:
        data["days_reason"] = reason
    return {"item_id": item_id, "label": name, "parent": parent, "data": data}


def answer(*items: dict[str, Any], active: bool = True) -> dict[str, Any]:
    return {"analyzer_active": active, "items": list(items)}


def by_scope(platform: str | None, kind: str, class_: str | None = None) -> dict[str, Any]:
    """The body capacity_forecast sends for a whole kind of one platform or of a class."""
    subject = {"subsystem": kind, **({"hw_type": platform} if platform else {})}
    if class_:
        subject["class"] = class_
    return {**BASE, "subject": subject, "subsystem": kind}


def by_ids(platform: str, kind: str, *ids: str) -> dict[str, Any]:
    return {**BASE, "uuids": list(ids), "subject": {"hw_type": platform, "subsystem": kind}, "subsystem": kind}


def absence_then_count(turn, sentence: str, read: dict[str, Any]) -> list[dict[str, Any]]:
    """The drafts gpt-4.1 sent over the forecast read of the nodes turn: an absence, then a count."""
    asked = [{"form": "priority", "about": [], "quantity": "capacity"}]
    message, _ = turn(sentence, [
        tool_calls(("capacity_forecast", read)),
        tool_calls(("compose_answer", {"claims": [{"kind": "absence", "result_refs": ["r_1"]}], "asked": asked,
                                       "language": "en"})),
        tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": ["r_1"]}], "asked": asked,
                                       "language": "en"}))])
    assert not schemas.errors(message, "message")
    return message["claims"]
