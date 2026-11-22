"""A shown text names the zone only by the zone's whole word, so a name with those letters inside hides nothing."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.compose.base import Composed, Part
from pyxbotagent.compose.display import NO_NAMES
from pyxbotagent.compose.sentences import TimesSaid, moment, times_of, window_phrase
from pyxbotagent.core import schemas
from pyxbotagent.core.refs import Column, Freshness, ObjectRef, Origin, Recipe, Result, Subject, pending_data
from pyxbotagent.testing import SAMPLE_NOW_MS, SAMPLE_THREAD_ID, StaticCatalog, chat_context

HOUR_MS = 3_600_000
HOUR = {"kind": "rolling", "label": "the last hour, ending now", "from": SAMPLE_NOW_MS - HOUR_MS,
        "to": SAMPLE_NOW_MS, "timezone": "Etc/UTC"}
NAMES_WITH_THE_ZONE_INSIDE = [("Etc/UTC", "DUTCH-DC01"), ("Etc/UTC", "OUTCOME-APP"), ("Etc/UTC", "UTC-DC01"),
                              ("Etc/UTC", "DC01_UTC"), ("Etc/UTC", "edge.UTC.local"), ("Etc/UTC", "gw UTC+02:00"),
                              ("Europe/Prague", "Europe/Prague-edge")]


@pytest.fixture
def ctx():
    return chat_context(timezone="Etc/UTC")


def _note(zone: str) -> str:
    return f"Times are in {zone}, the time zone set in your user profile."


def _notes(message: dict[str, Any]) -> list[str]:
    return [badge["text"] for block in message["blocks"] for badge in block["badges"]
            if badge["kind"] == "note" and "time zone" in badge["text"]]


def _claim(text: str) -> dict[str, Any]:
    return {"id": "c_1", "kind": "value", "text": text, "verification": {"passed": True}}


def _right_now(turn, store, ctx, world, clock, kit, monkeypatch, name: str, zone: str) -> dict[str, Any]:
    """search_objects, read_metrics of the latest value, compose_answer: the calls of the right-now answer on .40."""
    monkeypatch.setitem(kit.OBJECTS, name, [{"item_id": "vm-named", "name": name, "platform": "vmware",
                                             "kind": "vm", "parent": "cluster-a"}])
    monkeypatch.setitem(kit.VALUES, "vm-named", 25.0)
    measure = kit.seed_cpu(store, ctx)
    world.latest_sample_at = clock() - 5 * 60_000
    message, _ = turn(f"What is the CPU usage of {name} right now?", [
        tool_calls(("search_objects", {"query": name})),
        tool_calls(("read_metrics", {"subject": {"object_ref": "o_1"}, "measure_ref": measure,
                                     "period": {"kind": "latest"}, "values": "last"})),
        tool_calls(("compose_answer", {"language": "en", "claims": [
            {"kind": "value", "subject": {"object_refs": ["o_1"], "selection_ref": None}, "result_refs": ["r_1"],
             "measure_ref": measure, "row": {"object_ref": "o_1"}}]}))],
        context=chat_context(now_ms=clock(), timezone=zone))
    assert not schemas.errors(message, "message")
    return message


@pytest.mark.parametrize("zone, name", NAMES_WITH_THE_ZONE_INSIDE)
def test_a_card_for_an_object_whose_name_holds_the_zone_letters_still_says_the_zone(turn, store, ctx, world, clock,
                                                                                   kit, monkeypatch, zone, name):
    message = _right_now(turn, store, ctx, world, clock, kit, monkeypatch, name, zone)
    assert name in message["claims"][0]["text"] and message["blocks"][0]["config"]["at"]
    assert _notes(message) == [_note("UTC" if zone == "Etc/UTC" else zone)]


def test_counterexample_the_same_card_for_a_plain_name_says_the_zone(turn, store, ctx, world, clock, kit,
                                                                     monkeypatch):
    message = _right_now(turn, store, ctx, world, clock, kit, monkeypatch, "esxi-04", "Etc/UTC")
    assert _notes(message) == [_note("UTC")]


class _NoNg:
    """Composing never asks NG anything."""

    def get(self, path: str, params: Any = None, *, timeout_s: float | None = None) -> Any:
        raise AssertionError(f"the composer asked NG: GET {path}")

    def post(self, path: str, body: Any = None, *, timeout_s: float | None = None) -> Any:
        raise AssertionError(f"the composer asked NG: POST {path}")

    def take_calls(self) -> list[Any]:
        return []


def _boot_table(store, ctx, clock, names: tuple[str, ...]) -> dict[str, Any]:
    """read_properties of a timestamp property over two devices, then the property table the composer draws."""
    now = clock()
    devices = []
    for number, name in enumerate(names, start=1):
        one = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=f"id-{number}", class_="storage", platform="3par",
                        kind="device", name=name, verified_by="search", verified_at=now, status="determined",
                        candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase=name))
        store.put_object_ref(ctx, one)
        devices.append(one)
    booted = [SAMPLE_NOW_MS - 30 * 24 * HOUR_MS, SAMPLE_NOW_MS - 2 * HOUR_MS]
    rows = [{"item_id": one.item_id, "object_ref": one.ref, "name": one.name,
             "properties": {"last_boot": {"value": booted[index], "raw": str(booted[index]), "type": "timestamp",
                                          "label": "Last boot"}}} for index, one in enumerate(devices)]
    result = Result(ref=store.allocate_ref(ctx, "r"), tool="read_properties",
                    recipe=Recipe(tool="read_properties", args={"properties": ["last_boot"]}), subject=Subject(),
                    shape="rows", columns=[Column(key="name", label="Object", kind="text"),
                                           Column(key="properties.last_boot", label="Last boot", kind="text")],
                    row_count=len(rows), summary={}, window=None, values_mode=None, empty=None, narrowed=None,
                    complete=True, freshness=Freshness(read_at=now), data=pending_data(now), created_at=now)
    read = store.put_result(ctx, result, {"rows": rows, "read_at": now})
    env = ComposeEnv(ctx=ctx, store=store, ng=_NoNg(), clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={read.ref}, names=NO_NAMES)
    composed = compose_answer([{"kind": "property", "result_refs": [read.ref], "property": "last_boot"}], env)
    message = build_message(composed, thread_id=ctx.thread_id, turn_seq=1, created_at=clock(), trace=[],
                            usage=None, turn_ms=0)
    assert not schemas.errors(message, "message")
    return message


@pytest.mark.parametrize("names", [("DUTCH-DC01", "OUTCOME-APP"), ("array-01", "array-02")])
def test_a_table_of_times_says_the_zone_whatever_its_objects_are_called(store, ctx, clock, names):
    message = _boot_table(store, ctx, clock, names)
    rows = str(message["blocks"][0]["config"]["rows_inline"])
    assert "Sep 24 06:00" in rows and all(name in rows for name in names)
    assert _notes(message) == [_note("UTC")]


def _sentence(text: str) -> dict[str, Any]:
    times = TimesSaid(now_ms=SAMPLE_NOW_MS)
    with times_of(times):
        moment(SAMPLE_NOW_MS, "Etc/UTC")
    part = Part(claim=_claim(text), block="text", config={})
    return build_message(Composed(parts=[part], times=times), thread_id=SAMPLE_THREAD_ID, turn_seq=1,
                         created_at=SAMPLE_NOW_MS, trace=[], usage=None, turn_ms=0)


@pytest.mark.parametrize("said", ["(Sep 24 07:00-08:00, UTC)", "at Sep 24 08:00 UTC.",
                                  "at Sep 24 08:00 UTC, as read", "at Sep 24 08:00 UTC"])
def test_counterexample_a_shown_sentence_that_names_utc_needs_no_note(said):
    message = _sentence(f"CPU % of DUTCH-DC01 peaked {said}")
    assert said in message["blocks"][0]["config"]["markdown"]
    assert _notes(message) == []


def test_counterexample_a_shown_sentence_that_names_the_zone_by_its_full_name_needs_no_note():
    times = TimesSaid(now_ms=SAMPLE_NOW_MS)
    with times_of(times):
        text = f"CPU % of OUTCOME-APP peaked at 97 % {window_phrase(HOUR)}."
    message = build_message(Composed(parts=[Part(claim=_claim(text), block="text", config={})], times=times),
                            thread_id=SAMPLE_THREAD_ID, turn_seq=1, created_at=SAMPLE_NOW_MS, trace=[], usage=None,
                            turn_ms=0)
    assert "Etc/UTC)" in message["blocks"][0]["config"]["markdown"]
    assert _notes(message) == []


def test_a_shown_sentence_with_a_time_and_utc_only_inside_a_name_says_the_zone():
    message = _sentence("CPU % of DUTCH-DC01 peaked at Sep 24 07:00.")
    assert _notes(message) == [_note("UTC")]
