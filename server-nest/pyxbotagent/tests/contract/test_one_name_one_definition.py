# guards a real Python gotcha: a duplicate top-level def/class/assignment silently replaces the first one
from __future__ import annotations

import ast
from pathlib import Path

PACKAGE = Path(__file__).resolve().parents[2] / "src" / "pyxbotagent"


def _defined_twice(source: str) -> list[tuple[str, int, int]]:
    """Every top-level name bound by a def or class and bound again later in the same module: (name, first, again)."""
    first: dict[str, int] = {}
    twice: list[tuple[str, int, int]] = []
    for node in ast.parse(source).body:
        names: list[str] = []
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
            names = [node.name]
        elif isinstance(node, (ast.Assign, ast.AnnAssign)):
            targets = node.targets if isinstance(node, ast.Assign) else [node.target]
            # only an assignment over a def or class counts: a constant set twice is another matter
            names = [one.id for one in targets if isinstance(one, ast.Name) and one.id in first]
        for name in names:
            if name in first:
                twice.append((name, first[name], node.lineno))
            elif not isinstance(node, (ast.Assign, ast.AnnAssign)):
                first[name] = node.lineno
    return twice


def test_no_module_of_the_service_defines_one_name_twice():
    found = {}
    for path in sorted(PACKAGE.rglob("*.py")):
        twice = _defined_twice(path.read_text(encoding="utf-8"))
        if twice:
            found[str(path.relative_to(PACKAGE))] = twice
    assert not found, found


def test_counterexample_a_second_def_of_a_name_is_caught():
    source = ("def about(env, result, obj):\n    return True\n\n\n"
              "def about(draft, env, run):\n    return None\n")
    assert _defined_twice(source) == [("about", 1, 5)]


def test_counterexample_an_assignment_over_a_function_is_caught_and_a_constant_set_twice_is_not():
    assert _defined_twice("def pick(rows):\n    return rows\n\npick = None\n") == [("pick", 1, 4)]
    assert _defined_twice("LIMIT = 1\nLIMIT = 2\n") == []
