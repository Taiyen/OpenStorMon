"""Values that only look like a clock, such as a MAC, a WWN or an address with its port, are no time on screen."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.compose.base import Composed, Part
from pyxbotagent.compose.collection import problems_beside
from pyxbotagent.compose.display import NO_NAMES
from pyxbotagent.compose.sentences import TimesSaid, moment, times_of
from pyxbotagent.core import schemas
from pyxbotagent.core.refs import Column, Freshness, ObjectRef, Origin, Recipe, Result, Subject, pending_data
from pyxbotagent.testing import SAMPLE_NOW_MS, SAMPLE_THREAD_ID, StaticCatalog, chat_context

UTC_NOTE = "Times are in UTC, the time zone set in your user profile."
HOUR_MS = 3_600_000
LOOK_LIKE_CLOCKS = {"wwn": ("WWN", ["50:01:43:80:12:34:56:78", "50:01:43:80:12:34:56:7a"]),
                    "mac": ("MAC address", ["00:50:56:9a:10:21", "00:50:56:9a:10:22"]),
                    "port": ("Port", ["1:10:1", "1:10:2"]),
                    "ipv6": ("Address", ["fe80::250:56ff:fe9a:1021", "2001:db8::10:21"])}


@pytest.fixture
def ctx():
    return chat_context(timezone="Etc/UTC")


class _NoNg:
    """Composing never asks NG anything."""

    def get(self, path: str, params: Any = None, *, timeout_s: float | None = None) -> Any:
        raise AssertionError(f"the composer asked NG: GET {path}")

    def post(self, path: str, body: Any = None, *, timeout_s: float | None = None) -> Any:
        raise AssertionError(f"the composer asked NG: POST {path}")

    def take_calls(self) -> list[Any]:
        return []


def _notes(message: dict[str, Any]) -> list[str]:
    return [badge["text"] for block in message["blocks"] for badge in block["badges"]
            if badge["kind"] == "note" and "time zone" in badge["text"]]


def _devices(store, ctx, clock) -> list[ObjectRef]:
    made = []
    for number, name in enumerate(("array-01", "array-02"), start=1):
        one = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=f"id-{number}", class_="storage", platform="3par",
                        kind="device", name=name, verified_by="search", verified_at=clock(), status="determined",
                        candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase=name))
        store.put_object_ref(ctx, one)
        made.append(one)
    return made


def _read(store, ctx, clock, devices: list[ObjectRef], values: dict[str, list[Any]]) -> Result:
    """read_properties over the devices, its columns as the tool stores them: every property a text column."""
    now = clock()
    rows = [{"item_id": one.item_id, "object_ref": one.ref, "name": one.name,
             "properties": {key: said[index] for key, said in values.items()}} for index, one in enumerate(devices)]
    columns = [Column(key="name", label="Object", kind="text"),
               *[Column(key=f"properties.{key}", label=said[0]["label"], kind="text") for key, said in values.items()]]
    result = Result(ref=store.allocate_ref(ctx, "r"), tool="read_properties",
                    recipe=Recipe(tool="read_properties", args={"properties": list(values)}), subject=Subject(),
                    shape="rows", columns=columns, row_count=len(rows), summary={}, window=None, values_mode=None,
                    empty=None, narrowed=None, complete=True, freshness=Freshness(read_at=now),
                    data=pending_data(now), created_at=now)
    return store.put_result(ctx, result, {"rows": rows, "read_at": now})


def _compose(store, ctx, clock, read: Result, key: str) -> dict[str, Any]:
    env = ComposeEnv(ctx=ctx, store=store, ng=_NoNg(), clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={read.ref}, names=NO_NAMES)
    composed = compose_answer([{"kind": "property", "result_refs": [read.ref], "property": key}], env)
    message = build_message(composed, thread_id=ctx.thread_id, turn_seq=1, created_at=clock(), trace=[],
                            usage=None, turn_ms=0)
    assert not schemas.errors(message, "message")
    return message


@pytest.mark.parametrize("key", list(LOOK_LIKE_CLOCKS))
def test_a_table_of_values_with_colons_shows_no_time_and_gets_no_zone_note(store, ctx, clock, key):
    label, values = LOOK_LIKE_CLOCKS[key]
    read = _read(store, ctx, clock, _devices(store, ctx, clock),
                 {key: [{"value": one, "raw": one, "text": one, "label": label} for one in values]})
    message = _compose(store, ctx, clock, read, key)
    table = message["blocks"][0]
    assert table["type"] == "table" and "(as read Sep 24 08:00)" in table["fallback_text"]
    assert values[0] in str(table["config"]["rows_inline"])
    assert _notes(message) == []


def test_counterexample_a_property_ng_types_as_a_time_is_shown_as_one_and_says_the_zone(store, ctx, clock):
    booted = [SAMPLE_NOW_MS - 30 * 24 * HOUR_MS, SAMPLE_NOW_MS - 2 * HOUR_MS]
    read = _read(store, ctx, clock, _devices(store, ctx, clock),
                 {"last_boot": [{"value": one, "raw": str(one), "type": "timestamp", "label": "Last boot"}
                                for one in booted]})
    message = _compose(store, ctx, clock, read, "last_boot")
    table = message["blocks"][0]
    assert table["type"] == "table" and "Sep 24 06:00" in str(table["config"]["rows_inline"])
    assert _notes(message) == [UTC_NOTE]


def _claim(text: str) -> dict[str, Any]:
    return {"id": "c_1", "kind": "value", "text": text, "verification": {"passed": True}}


def _value(subject: str, text: str) -> dict[str, Any]:
    times = TimesSaid(now_ms=SAMPLE_NOW_MS)
    with times_of(times):
        moment(SAMPLE_NOW_MS, "Etc/UTC")
    config = {"subject": {"label": subject}, "measure": {"label": "Port"}, "window": None,
              "value": {"number": None, "unit": None, "text": text}, "at": None}
    part = Part(claim=_claim(f"{subject} Port: {text}."), block="value", config=config, title="Port")
    return build_message(Composed(parts=[part], times=times), thread_id=SAMPLE_THREAD_ID, turn_seq=1,
                         created_at=SAMPLE_NOW_MS, trace=[], usage=None, turn_ms=0)


def test_a_value_and_its_subject_that_look_like_clocks_are_no_time():
    assert _notes(_value("switch 12:30", "1:10:1")) == []


def test_counterexample_a_value_said_as_a_moment_is_a_time():
    assert _notes(_value("switch-01", f"up since {moment(SAMPLE_NOW_MS - HOUR_MS, 'Etc/UTC')}")) == [UTC_NOTE]


def _beside_health(reason: str, since: int | None) -> dict[str, Any]:
    times = TimesSaid(now_ms=SAMPLE_NOW_MS)
    with times_of(times):
        moment(SAMPLE_NOW_MS, "Etc/UTC")
        problem = problems_beside([{"name": "backup-01", "situation": "connection_lost", "since": since,
                                    "why": reason}], "Etc/UTC", lead="Beside the health status, ")
    config = {"subject": {"label": "backup-01"}, "measure": {"label": "Health"}, "window": None,
              "value": {"number": None, "unit": None, "text": "error"}, "at": None}
    part = Part(claim=_claim("backup-01 is in error."), block="value", config=config, title="Health",
                badges=[{"kind": "note", "text": problem}])
    return build_message(Composed(parts=[part], times=times), thread_id=SAMPLE_THREAD_ID, turn_seq=1,
                         created_at=SAMPLE_NOW_MS, trace=[], usage=None, turn_ms=0)


ADDRESS_REASONS = ["TCP connection to 10.22.111.89:80 failed: connect EHOSTUNREACH 10.22.111.89:80",
                   "ssh 10.0.0.5:22 refused"]


@pytest.mark.parametrize("reason", ADDRESS_REASONS)
def test_an_address_with_its_port_quoted_from_ng_is_no_time(reason):
    message = _beside_health(reason, None)
    assert reason in message["blocks"][0]["badges"][0]["text"]
    assert _notes(message) == []


@pytest.mark.parametrize("reason", ADDRESS_REASONS)
def test_counterexample_the_same_problem_said_with_its_start_says_the_zone(reason):
    message = _beside_health(reason, SAMPLE_NOW_MS - HOUR_MS)
    assert "since Sep 24 07:00" in message["blocks"][0]["badges"][0]["text"]
    assert _notes(message) == [UTC_NOTE]
