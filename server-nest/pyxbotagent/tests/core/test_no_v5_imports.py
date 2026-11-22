"""The agent stands alone: no source file of the agent imports the older chats (v5 / xbot5, xbot_ref, api, intent_cleanroom),
neither by an import statement nor by a module name handed to importlib."""

from __future__ import annotations

import ast
from pathlib import Path

XBOT = Path(__file__).resolve().parents[2]
FORBIDDEN = {"v5", "xbot5", "xbot_ref", "api", "intent_cleanroom"}


def _sources() -> list[Path]:
    return sorted(path for path in XBOT.rglob("*.py") if "__pycache__" not in path.parts)


def _imported(tree: ast.AST) -> list[tuple[int, str]]:
    found: list[tuple[int, str]] = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            found += [(node.lineno, alias.name) for alias in node.names]
        elif isinstance(node, ast.ImportFrom) and node.level == 0 and node.module:
            found.append((node.lineno, node.module))
        elif isinstance(node, ast.Call):
            name = node.func.attr if isinstance(node.func, ast.Attribute) else getattr(node.func, "id", "")
            if name in ("import_module", "__import__") and node.args and isinstance(node.args[0], ast.Constant) \
                    and isinstance(node.args[0].value, str):
                found.append((node.lineno, node.args[0].value))
    return found


def test_the_sources_are_found():
    names = {path.name for path in _sources()}
    assert {"run_service.py", "registry.py", "envelope.py", "test_no_v5_imports.py"} <= names


def test_no_agent_source_imports_the_older_chats():
    offences = []
    for path in _sources():
        tree = ast.parse(path.read_text(encoding="utf-8"), filename=str(path))
        for line, module in _imported(tree):
            if module.split(".")[0] in FORBIDDEN:
                offences.append(f"{path.relative_to(XBOT)}:{line} imports {module}")
    assert not offences, "The agent must not import the older chats:\n" + "\n".join(offences)
