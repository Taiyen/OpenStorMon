"""Builds the strict-mode JSON Schema variant of the turn-ending tool, for providers that hold a model's tool
arguments to its schema while it writes them. Strict mode supports only a subset of JSON Schema, so this drops what
it can't carry (LEFT_OUT), makes every key required (optional ones get null added instead), and closes objects with
additionalProperties false - always accepting a superset of the original schema, which the loop still validates
against separately."""

from __future__ import annotations

import functools
import json
from typing import Any

#: The turn-ending tool, and its stand-in used by the connection check.
STRICT_TOOLS = frozenset({"compose_answer", "give_answer"})
STRICT_PROTOCOL = "openai-chat-completions"
#: Keywords strict mode does not carry; the source keeps them and the loop still checks them.
LEFT_OUT = frozenset({
    "minLength", "maxLength", "pattern", "format", "minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum",
    "multipleOf", "minItems", "maxItems", "uniqueItems", "minProperties", "maxProperties", "patternProperties",
    "unevaluatedProperties", "unevaluatedItems", "contains", "minContains", "maxContains", "propertyNames", "default",
    "examples", "deprecated", "readOnly", "writeOnly", "$comment", "$schema", "$id",
})
#: Keywords strict mode takes as they are.
KEPT = frozenset({"type", "enum", "description", "title"})
#: The JSON type of a value of an enum.
_TYPE_OF = {str: "string", bool: "boolean", int: "integer", float: "number", type(None): "null", list: "array",
            dict: "object"}


def enabled_for(choice: Any) -> bool:
    """True when requests to the model of `choice` send the tool that ends a turn in its strict form."""
    capabilities = choice.profile.get("capabilities") or {}
    return (choice.protocol == STRICT_PROTOCOL and bool(choice.shape.get("strict_tools"))
            and bool(capabilities.get("json_schema_output")))


def admits_null(schema: Any) -> bool:
    """True when `schema` accepts null (a schema that says nothing of the type accepts anything)."""
    if schema is True or schema == {}:
        return True
    if not isinstance(schema, dict):
        return False
    kind = schema.get("type")
    if kind == "null" or (isinstance(kind, list) and "null" in kind):
        return True
    if "enum" in schema:
        return None in schema["enum"]
    if "const" in schema:
        return schema["const"] is None
    branches = [one for key in ("anyOf", "oneOf") for one in schema.get(key) or []]
    if branches:
        return any(admits_null(one) for one in branches)
    return kind is None and "allOf" not in schema and "not" not in schema


def optional_without_null(schema: Any, path: str = "") -> list[str]:
    """Where a key that may be left out does not accept null: the places the strict form has to add null to."""
    found: list[str] = []
    if not isinstance(schema, dict):
        return found
    required = set(schema.get("required") or [])
    for name, inner in (schema.get("properties") or {}).items():
        where = f"{path}/{name}" if path else name
        if name not in required and not admits_null(inner):
            found.append(where)
        found += optional_without_null(inner, where)
    if isinstance(schema.get("items"), dict):
        found += optional_without_null(schema["items"], f"{path}/items" if path else "items")
    for key in ("anyOf", "oneOf", "allOf"):
        for position, inner in enumerate(schema.get(key) or []):
            found += optional_without_null(inner, f"{path}/{key}/{position}" if path else f"{key}/{position}")
    return found


def _nullable(schema: dict[str, Any]) -> dict[str, Any]:
    """`schema` that also accepts null: null added to a plain type, or the schema made one branch beside null."""
    kind = schema.get("type")
    if kind is not None and "enum" not in schema and "anyOf" not in schema:
        return {**schema, "type": (kind if isinstance(kind, list) else [kind]) + ["null"]}
    return {"anyOf": [schema, {"type": "null"}]}


def _enum_type(values: list[Any]) -> str | list[str] | None:
    kinds = list(dict.fromkeys(_TYPE_OF.get(type(one)) for one in values))
    if not kinds or None in kinds:
        return None
    return kinds[0] if len(kinds) == 1 else kinds


def _form(node: Any, path: str, loose: list[str]) -> Any:
    if not isinstance(node, dict):
        return node
    here = path or "(root)"
    out: dict[str, Any] = {}
    for key, value in node.items():
        if key == "properties" and isinstance(value, dict):
            out[key] = {name: _form(inner, f"{path}/{name}" if path else name, loose)
                        for name, inner in value.items()}
        elif key == "items" and isinstance(value, dict):
            out[key] = _form(value, f"{path}/items" if path else "items", loose)
        elif key in ("anyOf", "oneOf") and isinstance(value, list):
            if key == "oneOf":
                loose.append(f"{here}: oneOf is sent as anyOf")
            out.setdefault("anyOf", []).extend(
                _form(inner, f"{path}/{key}/{position}" if path else f"{key}/{position}", loose)
                for position, inner in enumerate(value))
        elif key == "const":
            out["enum"] = [value]
        elif key in KEPT or key == "required":
            out[key] = json.loads(json.dumps(value))
        elif key in LEFT_OUT or key == "additionalProperties":
            continue
        else:
            loose.append(f"{here}: {key} is left out")
    if "enum" in out and "type" not in out:
        kind = _enum_type(out["enum"])
        if kind is not None:
            out["type"] = kind
    if out.get("type") == "object" or "properties" in out:
        properties = out.setdefault("properties", {})
        optional = [name for name in properties if name not in set(node.get("required") or [])]
        for name in optional:
            if not admits_null(properties[name]):
                properties[name] = _nullable(properties[name])
        out["required"] = list(properties)
        if node.get("additionalProperties") is not False:
            loose.append(f"{here}: keys beyond its properties are refused")
        out["additionalProperties"] = False
    return out


@functools.lru_cache(maxsize=32)
def _made(text: str) -> tuple[str, tuple[str, ...]]:
    loose: list[str] = []
    made = _form(json.loads(text), "", loose)
    return json.dumps(made, ensure_ascii=False), tuple(loose)


def variant(schema: dict[str, Any]) -> dict[str, Any]:
    """The strict form of a tool's parameters; cached, so each caller gets its own copy."""
    text, _ = _made(json.dumps(schema, ensure_ascii=False))
    return json.loads(text)


def looseness(schema: dict[str, Any]) -> list[str]:
    """Where the strict form of `schema` differs from it beyond what LEFT_OUT already accounts for."""
    _, loose = _made(json.dumps(schema, ensure_ascii=False))
    return list(loose)


def size(schema: Any) -> dict[str, int]:
    """How large a schema is, in the terms providers limit (properties, nesting depth, enum values, name chars)."""
    totals = {"properties_total": 0, "enum_values_total": 0, "names_and_enum_chars": 0}

    def walk(node: Any) -> int:
        if not isinstance(node, dict):
            return 0
        properties = node.get("properties") or {}
        totals["properties_total"] += len(properties)
        totals["names_and_enum_chars"] += sum(len(name) for name in properties)
        values = node.get("enum") or []
        totals["enum_values_total"] += len(values)
        totals["names_and_enum_chars"] += sum(len(str(one)) for one in values)
        inner = list(properties.values()) + ([node["items"]] if isinstance(node.get("items"), dict) else [])
        inner += [one for key in ("anyOf", "oneOf", "allOf") for one in node.get(key) or []]
        deepest = max((walk(one) for one in inner), default=0)
        is_object = node.get("type") == "object" or "properties" in node
        return deepest + (1 if is_object else 0)

    depth = walk(schema)
    return {"properties_total": totals["properties_total"], "depth": depth,
            "enum_values_total": totals["enum_values_total"], "names_and_enum_chars": totals["names_and_enum_chars"]}


__all__ = ["LEFT_OUT", "STRICT_TOOLS", "admits_null", "enabled_for", "looseness", "optional_without_null", "size",
           "variant"]
