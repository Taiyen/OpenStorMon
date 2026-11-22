"""stale-1 and compare-1: an answer says one thing once. A failure said word for word by several drafts is one
sentence wherever the drafts stand in the answer, and a note about one read is said once however many parts rest on
that read. Every name and number is made up."""

from __future__ import annotations

import pytest

from pyxbotagent.compose.base import Composed, Part
from pyxbotagent.compose.claims import once_per_read
from pyxbotagent.core.refs import Column, Subject

OBJECTS = [("sy", "syn-1", "synology"), ("arr-7", "par-7", "3par")]


def _configuration(bench, obj, asked: list[str], returned: dict):
    columns = [Column(key="name", label="Name", kind="text")] + [
        Column(key=f"properties.{name}", label=name, kind="text") for name in asked]
    rows = [{"item_id": obj.item_id, "object_ref": obj.ref, "name": obj.name, "platform": obj.platform,
             "kind": obj.kind, "properties": returned}]
    return bench.result("read_properties", {"rows": rows, "read_at": bench.clock()}, columns=columns,
                        args={"subject": {"object_ref": obj.ref}, "properties": asked},
                        subject=Subject(object_refs=[obj.ref]), summary={"properties": asked}, rows=1)


@pytest.mark.parametrize("name, item_id, platform", OBJECTS)
def test_one_failure_said_by_drafts_on_both_sides_of_an_answer_is_said_once(bench, name, item_id, platform):
    obj = bench.obj(name, item_id, platform=platform)
    asked = ["model", "version", "ip_address", "serial", "temperature"]
    result = _configuration(bench, obj, asked, {"ip_address": {"value": "10.0.0.47", "label": "IP address"}})

    def draft(prop):
        return {"kind": "property", "result_refs": [result.ref], "property": prop,
                "subject": {"object_refs": [obj.ref], "selection_ref": None}}

    message, _ = bench.compose(*[draft(prop) for prop in asked])
    said = [block["config"].get("markdown") for block in message["blocks"] if block["type"] == "text"]
    failed = [text for text in said if text and "could not answer" in text]
    assert len(failed) == 1, said
    # every failed draft keeps its own claim, for the log; the answer says their sentence once
    assert len([one for one in message["claims"] if not one["verification"]["passed"]]) == 4
    assert [one["kind"] for one in message["claims"] if one["verification"]["passed"]] == ["property"]


def _part(ref: str, *notes: str, objects: tuple[str, ...] = (), block: str = "value",
          merge: tuple | None = None) -> Part:
    claim = {"kind": "value", "text": "x", "source": {"result_refs": [ref]}, "verification": {"passed": True},
             "subject": {"object_refs": list(objects), "selection_ref": None}}
    return Part(claim=claim, block=block, badges=[{"kind": "note", "text": one} for one in notes], merge=merge)


@pytest.mark.parametrize("note", ["FgT1 and FgT1x have data for only 69 of the 168 hourly samples.",
                                  "port 6 and port 2 have exactly the same value at every sample."])
def test_a_note_about_one_read_is_said_once_however_many_parts_rest_on_it(bench, note):
    card, first, second, other = _part("r_1", note), _part("r_1", note, "own"), _part("r_1", note), _part("r_2", note)
    composed = Composed(parts=[card, first, second, other])
    once_per_read(bench.env(), composed)
    assert [[badge["text"] for badge in part.badges] for part in composed.parts] == [[note], ["own"], [], [note]]


@pytest.mark.parametrize("card_first", [True, False])
def test_a_note_on_a_card_and_on_a_chart_of_the_same_objects_is_said_once(bench, card_first):
    note = "FgT1 and FgT1x have data for only 69 of the 168 hourly samples."
    chart = ("timeseries", "r_1", "cpu")
    card = _part("r_1", note, objects=("o_1", "o_2"), block="comparison")
    lines = [_part("r_1", note, objects=("o_1",), block="timeseries", merge=chart),
             _part("r_1", objects=("o_2",), block="timeseries", merge=chart)]
    composed = Composed(parts=[card, *lines] if card_first else [*lines, card])
    once_per_read(bench.env(), composed)
    assert sum(note in [badge["text"] for badge in part.badges] for part in composed.parts) == 1


def _health(bench, objects):
    """One health read of several devices whose rows give no time of the state."""
    rows = [{"item_id": obj.item_id, "object_ref": obj.ref, "name": obj.name, "platform": obj.platform,
             "kind": obj.kind, "state": "ok"} for obj in objects]
    return bench.result("health", {"rows": rows}, args={"subject": {"object_refs": [obj.ref for obj in objects]}},
                        subject=Subject(object_refs=[obj.ref for obj in objects]), rows=len(rows))


@pytest.mark.parametrize("platform", ["3par", "unity"])
def test_counterexample_a_note_about_one_value_stays_with_each_value(bench, platform):
    first, second = bench.obj("arr-1", f"{platform}-1", platform=platform), bench.obj("arr-2", f"{platform}-2",
                                                                                      platform=platform)
    read = _health(bench, [first, second])

    def state(obj):
        return {"kind": "state", "result_refs": [read.ref], "subject": {"object_refs": [obj.ref],
                                                                       "selection_ref": None}}

    message, composed = bench.compose(state(first), state(second))
    assert [part.claim["kind"] for part in composed.parts] == ["state", "state"]
    for part in composed.parts:
        assert "the time of this state was not given" in [badge["text"] for badge in part.badges]
