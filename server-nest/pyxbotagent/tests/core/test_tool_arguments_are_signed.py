"""Every argument a tool function reads must be declared in its tools.json signature, checked by reading the
function's own source, so a new undeclared argument fails here instead of in a live turn."""

from __future__ import annotations

import ast
import importlib
import inspect
import textwrap

from pyxbotagent.core import schemas
from pyxbotagent.tools.registry import REGISTRY, load_tool_modules


def _keys_read(fn) -> set[str]:
    tree = ast.parse(textwrap.dedent(inspect.getsource(fn)))
    keys: set[str] = set()
    for node in ast.walk(tree):
        if (isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute) and node.func.attr == "get"
                and isinstance(node.func.value, ast.Name) and node.func.value.id == "args"
                and node.args and isinstance(node.args[0], ast.Constant)):
            keys.add(node.args[0].value)
        if (isinstance(node, ast.Subscript) and isinstance(node.value, ast.Name) and node.value.id == "args"
                and isinstance(node.slice, ast.Constant)):
            keys.add(node.slice.value)
    return keys


def _declared(name: str) -> set[str]:
    return set(schemas.inline(schemas.tool_input_ref(name)).get("properties", {}))


def test_every_argument_a_tool_reads_is_in_its_signature():
    load_tool_modules()
    unsigned = {}
    for name in REGISTRY.names():
        spec = REGISTRY.get(name)
        fn = inspect.unwrap(spec.fn)
        missing = _keys_read(fn) - _declared(name)
        if missing:
            unsigned[name] = sorted(missing)
    assert unsigned == {}


def test_counterexample_a_function_reading_an_undeclared_argument_is_caught():
    def a_tool(tctx, store, ng, args):  # pragma: no cover - only read, never called
        return args.get("query"), args["name_op"], args.get("never_signed")

    assert _keys_read(a_tool) - _declared("search_objects") == {"never_signed"}


def _named_with_a_value(text: str) -> set[str]:
    # picks up snake_case names given a value like "name_op: prefix"
    found: set[str] = set()
    for piece in text.split(": ")[:-1]:
        word = piece.split()[-1] if piece.split() else ""
        word = word.strip("('\"[{")
        if "_" in word and word.replace("_", "").isalpha() and word == word.lower():
            found.add(word)
    return found


def _every_property(schema) -> set[str]:
    found: set[str] = set()
    if isinstance(schema, dict):
        for key, value in schema.items():
            if key == "properties" and isinstance(value, dict):
                found |= set(value)
            found |= _every_property(value)
    elif isinstance(schema, list):
        for value in schema:
            found |= _every_property(value)
    return found


def test_every_argument_the_instructions_tell_the_model_to_send_is_signed():
    from pyxbotagent.agent import prompt
    from pyxbotagent.compose import COMPOSED_KINDS
    load_tool_modules()
    text = prompt.INSTRUCTIONS + " " + " ".join(prompt.tool_description(name) for name in REGISTRY.names())
    signed: set[str] = set()
    for name in schemas.tool_names():
        signed |= _every_property(schemas.inline(schemas.tool_input_ref(name)))
    assert _named_with_a_value(text) - signed - set(COMPOSED_KINDS) == set()


def test_counterexample_an_argument_the_instructions_name_but_no_signature_has_is_caught():
    assert _named_with_a_value("search it with never_signed: prefix, and name_op: eq") == {"never_signed", "name_op"}
