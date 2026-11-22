"""Block shapes must only be built in compose/display.py, never hand-written elsewhere, or a schema change would miss a spot."""

from __future__ import annotations

import ast
from pathlib import Path

import pyxbotagent.compose as compose

COMPOSE_DIR = Path(compose.__file__).resolve().parent
CONSTRUCTORS = "display.py"
# key sets identifying a RefLabel/node, MeasureLabel or Column dict literal
SHAPE_KEYS = [frozenset({"label", "platform"}), frozenset({"label", "link", "item_id"}),
              frozenset({"ref", "label", "unit"}), frozenset({"key", "label", "kind"})]


def hand_written_shapes(source: str) -> list[tuple[int, list[str]]]:
    found = []
    for node in ast.walk(ast.parse(source)):
        if isinstance(node, ast.Dict):
            keys = {key.value for key in node.keys if isinstance(key, ast.Constant) and isinstance(key.value, str)}
            if any(shape <= keys for shape in SHAPE_KEYS):
                found.append((node.lineno, sorted(keys)))
    return found


def test_no_module_of_the_composer_writes_a_shape_by_hand():
    modules = sorted(path for path in COMPOSE_DIR.glob("*.py") if path.name != CONSTRUCTORS)
    assert modules
    leaks = {path.name: hand_written_shapes(path.read_text(encoding="utf-8")) for path in modules}
    assert {name: found for name, found in leaks.items() if found} == {}


def test_the_check_finds_a_shape_written_by_hand():
    written = ('config = {"subject": {"ref": None, "label": "x", "item_id": None, "platform": None, "kind": None, '
               '"link": None}}\ncolumns = [{"key": "a", "label": "A", "unit": None, "kind": "text"}]\n')
    assert sorted(line for line, _keys in hand_written_shapes(written)) == [1, 2]
    # a dict merely resembling a shape's keys is not flagged
    assert hand_written_shapes('page = {"whose": "object", "label": "x", "link": "/a"}\n') == []
    assert (COMPOSE_DIR / CONSTRUCTORS).exists()
