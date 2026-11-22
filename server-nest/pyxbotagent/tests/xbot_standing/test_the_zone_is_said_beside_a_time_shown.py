"""The zone note comes only when the person sees a time, not when a time stands only in a hidden sentence."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.compose.base import Composed, Part
from pyxbotagent.compose.display import NO_NAMES
from pyxbotagent.compose.sentences import TimesSaid, moment, times_of, window_phrase
from pyxbotagent.core import schemas
from pyxbotagent.core.refs import Freshness, ObjectRef, Origin, Recipe, Result, Subject, pending_data
from pyxbotagent.testing import SAMPLE_NOW_MS, SAMPLE_THREAD_ID, StaticCatalog, chat_context

UTC_NOTE = "Times are in UTC, the time zone set in your user profile."
HOUR_MS = 3_600_000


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


def _device(store, ctx, clock, name: str, item_id: str) -> ObjectRef:
    made = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=item_id, class_="storage", platform="3par",
                     kind="device", name=name, verified_by="search", verified_at=clock(), status="determined",
                     candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase=name))
    store.put_object_ref(ctx, made)
    return made


def _properties_read(store, ctx, clock, rows: list[dict[str, Any]], keys: list[str]) -> Result:
    now = clock()
    result = Result(ref=store.allocate_ref(ctx, "r"), tool="read_properties",
                    recipe=Recipe(tool="read_properties", args={"properties": keys}), subject=Subject(),
                    shape="rows", columns=[], row_count=len(rows), summary={}, window=None, values_mode=None,
                    empty=None, narrowed=None, complete=True, freshness=Freshness(read_at=now),
                    data=pending_data(now), created_at=now)
    return store.put_result(ctx, result, {"rows": rows, "read_at": now})


def _compose(store, ctx, clock, fresh: list[str], *drafts: dict[str, Any]) -> dict[str, Any]:
    env = ComposeEnv(ctx=ctx, store=store, ng=_NoNg(), clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results=set(fresh), names=NO_NAMES)
    composed = compose_answer(list(drafts), env)
    message = build_message(composed, thread_id=ctx.thread_id, turn_seq=1, created_at=clock(), trace=[],
                            usage=None, turn_ms=0)
    assert not schemas.errors(message, "message")
    return message


def _capacity(one: ObjectRef, size: int) -> dict[str, Any]:
    cell = {"value": size, "unit": "B", "raw": str(size), "label": "Total capacity"}
    return {"item_id": one.item_id, "object_ref": one.ref, "name": one.name, "properties": {"capacity_total": cell}}


def test_a_capacity_table_that_shows_no_time_carries_no_zone_note(store, ctx, clock):
    arrays = [_device(store, ctx, clock, name, f"id-{number}")
              for number, name in enumerate(("array-01", "array-02"), start=1)]
    read = _properties_read(store, ctx, clock, [_capacity(one, 2 ** 40) for one in arrays], ["capacity_total"])
    message = _compose(store, ctx, clock, [read.ref],
                       {"kind": "property", "result_refs": [read.ref], "property": "capacity_total"})
    table = message["blocks"][0]
    assert table["type"] == "table" and "(as read Sep 24 08:00)" in table["fallback_text"]
    assert "08:00" not in (table["title"] or "")
    assert _notes(message) == []


def test_counterexample_a_card_that_shows_when_it_was_read_says_the_zone(store, ctx, clock):
    array = _device(store, ctx, clock, "array-01", "id-1")
    cells = {key: {"value": 2 ** 40, "unit": "B", "raw": str(2 ** 40), "label": label}
             for key, label in (("capacity_total", "Capacity"), ("capacity_used", "Capacity used"))}
    read = _properties_read(store, ctx, clock, [{"item_id": array.item_id, "object_ref": array.ref,
                                                 "name": array.name, "properties": cells}], list(cells))
    message = _compose(store, ctx, clock, [read.ref], *[
        {"kind": "property", "subject": {"object_refs": [array.ref], "selection_ref": None},
         "result_refs": [read.ref], "row": {"object_ref": array.ref}, "property": key} for key in cells])
    assert "Sep 24 08:00" in message["blocks"][0]["title"]
    assert _notes(message) == [UTC_NOTE]


def test_counterexample_one_property_drawn_with_its_moment_says_the_zone(store, ctx, clock):
    array = _device(store, ctx, clock, "array-01", "id-1")
    read = _properties_read(store, ctx, clock, [{"item_id": array.item_id, "object_ref": array.ref,
                                                 "name": array.name, "properties": {"version": "6.1.2"}}],
                            ["version"])
    message = _compose(store, ctx, clock, [read.ref],
                       {"kind": "property", "subject": {"object_refs": [array.ref], "selection_ref": None},
                        "result_refs": [read.ref], "row": {"object_ref": array.ref}, "property": "version"})
    assert message["blocks"][0]["type"] == "value" and message["blocks"][0]["config"]["at"] == SAMPLE_NOW_MS
    assert _notes(message) == [UTC_NOTE]


def _claim(text: str) -> dict[str, Any]:
    return {"id": "c_1", "kind": "value", "text": text, "verification": {"passed": True}}


def _message(part: Part, times: TimesSaid) -> dict[str, Any]:
    return build_message(Composed(parts=[part], times=times), thread_id=SAMPLE_THREAD_ID, turn_seq=1,
                         created_at=SAMPLE_NOW_MS, trace=[], usage=None, turn_ms=0)


def test_a_sentence_on_screen_that_says_a_time_says_the_zone():
    times = TimesSaid(now_ms=SAMPLE_NOW_MS)
    with times_of(times):
        text = f"Here is what NG shows for host7, read {moment(SAMPLE_NOW_MS, 'Etc/UTC')}."
    part = Part(claim=_claim(text), block="text", config={})
    message = _message(part, times)
    assert "Sep 24 08:00" in message["blocks"][0]["config"]["markdown"]
    assert _notes(message) == [UTC_NOTE]


WINDOW = {"kind": "rolling", "label": "the last 24 hours, ending now", "from": SAMPLE_NOW_MS - 24 * HOUR_MS,
          "to": SAMPLE_NOW_MS, "timezone": "Etc/UTC"}


def _distribution(summary_names_zone: bool) -> tuple[Part, TimesSaid]:
    times = TimesSaid(now_ms=SAMPLE_NOW_MS)
    with times_of(times):
        said = window_phrase(WINDOW) if summary_names_zone else WINDOW["label"]
        moment(SAMPLE_NOW_MS, "Etc/UTC")
    config = {"measure": {"label": "CPU %"}, "window": {**WINDOW, "assumed": False}, "histograms": []}
    return Part(claim=_claim(f"CPU % of 12 VMs {said}: most between 0 and 10 %."), block="distribution",
                config=config), times


def test_counterexample_a_distribution_whose_summary_names_the_zone_needs_no_note():
    message = _message(*_distribution(True))
    assert "Etc/UTC" in message["blocks"][0]["fallback_text"] and _notes(message) == []


def test_a_distribution_that_draws_its_bounds_says_the_zone():
    assert _notes(_message(*_distribution(False))) == [UTC_NOTE]
