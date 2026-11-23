"""The capacity stand-in with 3PAR pools as NG on the lab serves them, and whole turns over it."""

from __future__ import annotations

import re
from typing import Any

from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.agent.runner import run_turn
from pyxbotagent.testing import SAMPLE_NOW_MS, ask_request, credentials, turn_world
from pyxbotagent.tools import capacity  # noqa: F401 - registers the tool
from pyxbotagent.tools.measure import AGGREGATE_PATH
from tests.xbot_capacity.conftest import (ITEMS, LAB_3PAR_METRICS, LAB_3PAR_POOLS, METRICS, POOLS,  # noqa: F401
                                          Estate, estate, metadata_cache, run)
from pyxbotagent.testing.ng_rows import root_parent

ROLES = ["total", "used", "free"]
LATEST = {"kind": "latest"}
COLUMNS = {"columns": ROLES, "period": LATEST, "values": "last"}
START = SAMPLE_NOW_MS - 3_600_000
SAMPLED = "2026-09-24T07:55:00Z"
CONFIGURATION = "exporter/configuration"
#: How the harness splits what a person reads into sentences.
SENTENCES = re.compile(r"(?<=[.;!?])\s+|\n+")


def with_roles(platform: str) -> list[dict[str, Any]]:
    """NG's metrics of a platform whose total, used and free metrics NG declares as the roles."""
    return [{**row, "unit_state": "stated",
             **({"capacity_roles": [row["metric"].split("_", 1)[1]]} if row["metric"] in (
                 "capacity_total", "capacity_used", "capacity_free") else {})} for row in METRICS[platform]]


def lab(estate: Estate, lab_3par: list[dict[str, Any]] = LAB_3PAR_METRICS, *, pools=LAB_3PAR_POOLS) -> Estate:
    """NG with 3PAR pools as on the lab beside E-Series and Unity pools whose roles NG declares."""
    estate.architecture(metrics={"3par": lab_3par, "eseries": with_roles("eseries"), "unity": with_roles("unity")})
    rows = [{"item_id": item_id, "label": name, "hw_type": platform, "class": "storage", "subsystem": "pool",
             **root_parent(device)} for item_id, name, platform, device, _t, _u in pools]
    for subject in ({"hw_type": "3par", "subsystem": "pool"}, {"class": "storage", "hw_type": "3par",
                                                               "subsystem": "pool"}):
        estate.ng.add("POST", ITEMS, body={"subject": subject, "page": 1, "limit": 1000},
                      response={"count": len(rows), "page": 1, "limit": 1000, "items": rows})
    ids = [row["item_id"] for row in rows]
    estate.ng.add("POST", CONFIGURATION, body={"uuids": ids, "typed": True, "properties": []},
                  response=[{**row, "configuration": {}} for row in rows])
    return estate


def values(estate: Estate, platform: str, key: str, pools: list[tuple], amounts: list[float],
           unit: str = "bytes", shortcut: str = "B") -> None:
    """NG's newest sample of one metric for the pools of one platform, and the times of those samples."""
    rows = [{"item_id": one[0], "label": one[1], "hw_type": platform, "subsystem": "pool", "unit": unit,
             "unit_shortcut": shortcut, "value": amount, "contributed_key": key} for one, amount in zip(pools, amounts)]
    estate.ng.add("POST", AGGREGATE_PATH, body={"values": "last", "metric": [key], "scope": {
        "kind": "pool", "platforms": [platform], "item_ids": [one[0] for one in pools]},
        "start": START, "end": SAMPLE_NOW_MS}, response={"items": rows})
    estate.ng.add("POST", AGGREGATE_PATH, body={"uuids": [one[0] for one in pools], "metric": [key],
                                                "values": "last", "start": START, "end": SAMPLE_NOW_MS},
                  response={"items": [{**row, "metric": f"{key} [{shortcut}]", "timeseries": {SAMPLED: row["value"]}}
                                      for row in rows]})


def role_values(estate: Estate) -> None:
    """Total, used and free of the E-Series and Unity pools of the capacity stand-in."""
    for platform in ("eseries", "unity"):
        pools = [one for one in POOLS if one[2] == platform]
        for role in ROLES:
            values(estate, platform, f"capacity_{role}", pools,
                   [(one[4] if role == "total" else one[5] if role == "used" else one[4] - one[5]) for one in pools])


def mixed(estate: Estate, lab_3par: list[dict[str, Any]] = LAB_3PAR_METRICS) -> Estate:
    """The stand-in's five pools of one class: one on 3PAR as on the lab, two on E-Series, two on Unity."""
    lab(estate, lab_3par).pools()
    role_values(estate)
    return estate


def visible(message: dict[str, Any]) -> list[str]:
    """What a person reads of an answer: titles, badges and text, never the cells or details of a table."""
    out = []
    for block in message["blocks"]:
        out += [block.get("title") or "", *(badge["text"] for badge in block.get("badges") or [])]
        if block["type"] == "text":
            out.append((block.get("config") or {}).get("markdown") or "")
    return [text for text in out if text]


def sentences(texts: list[str]) -> list[str]:
    return [one for text in texts for one in SENTENCES.split(text) if one]


def says_why(texts: list[str], platform: str) -> list[str]:
    """The sentences that name the platform and say NG declares no capacity column for it."""
    return [one for one in sentences(texts) if platform in one and "declares no" in one]


def tables(message: dict[str, Any]) -> list[dict[str, Any]]:
    return [block for block in message["blocks"] if block["type"] == "table"]


def cells(table: dict[str, Any], key: str) -> list[Any]:
    """The cells of one column of a table block, row by row, as the person's page gets them."""
    at = [column["key"] for column in table["config"]["columns"]].index(key)
    return [row[at]["text"] if isinstance(row[at], dict) else row[at] for row in table["config"]["rows_inline"]]


def whole_turn(runtime, sentence: str, steps: list[Any], *, language: str | None = "en"):
    """One turn of the chat with a scripted model; answers the message and the model."""
    model = ScriptedAdapter(steps, language=language)
    request = ask_request(sentence, credentials=credentials(model=turn_world.model_config()))
    return run_turn(request, runtime, adapter_factory=lambda choice: model, environ={}), model
