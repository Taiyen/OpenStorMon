"""Cells the chat window's tests export must be exactly what this composer makes from the same input, so a shape
change fails here rather than passing two suites that each test their own idea of the cell."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from pyxbotagent.compose import display

FIXTURE = (Path(__file__).resolve().parents[4] / "ui-react" / "src" / "content" / "aiChat" / "test" / "__fixtures__"
           / "composer-cells.json")
MAKERS = {"schedule_cell": display.schedule_cell, "names_cell": display.names_cell,
          "structure_cell": display.structure_cell}


def _cells():
    return json.loads(FIXTURE.read_text(encoding="utf-8"))["cells"]


@pytest.mark.parametrize("name", sorted(_cells()))
def test_every_cell_of_the_window_fixture_is_made_so_by_the_composer(name):
    one = _cells()[name]
    assert MAKERS[one["made_by"]](one["input"]) == one["cell"]


def test_the_words_of_a_schedule_already_say_its_zone():
    schedule = _cells()["schedule"]["cell"]
    assert schedule["timezone"] and schedule["text"].count(schedule["timezone"]) == 1


def test_counterexample_a_changed_cell_is_caught():
    one = _cells()["schedule"]
    changed = dict(one["cell"], text="every day at 14:00")
    assert MAKERS[one["made_by"]](one["input"]) != changed
