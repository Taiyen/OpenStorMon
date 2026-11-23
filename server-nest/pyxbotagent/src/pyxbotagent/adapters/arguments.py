"""Reads a stringified JSON object as the object itself, where a smaller model wrote one as text but the schema
asks for an object and nothing else."""

from __future__ import annotations

import copy
import json
from dataclasses import dataclass
from typing import Any

#: The JSON types a schema's "type" names.
_JSON_TYPES = {dict: "object", list: "array", str: "string", bool: "boolean", type(None): "null"}


@dataclass(frozen=True)
class ReadAsObject:
    """One string that was read as the object it holds: where it sat, as sent, and as read."""

    path: str
    sent: str
    read: dict[str, Any]


def _type_of(value: Any) -> str:
    if isinstance(value, bool) or value is None:
        return _JSON_TYPES[type(value)]
    if isinstance(value, (int, float)):
        return "number"
    return _JSON_TYPES.get(type(value), "unknown")


def accepted_types(schema: Any) -> frozenset[str] | None:
    """The JSON types a schema accepts, or None when it does not say (it then accepts anything)."""
    if not isinstance(schema, dict):
        return None
    if "type" in schema:
        named = schema["type"]
        return frozenset([named] if isinstance(named, str) else named)
    if "const" in schema:
        return frozenset([_type_of(schema["const"])])
    if "enum" in schema:
        return frozenset(_type_of(one) for one in schema["enum"])
    union = [one for key in ("anyOf", "oneOf") for one in schema.get(key) or []]
    if not union:
        return None
    found: set[str] = set()
    for one in union:
        types = accepted_types(one)
        if types is None:
            return None
        found |= types
    return frozenset(found)


def expects_object(schema: Any) -> bool:
    """True when the place asks for an object and nothing else a string could be: an object, or an object or null."""
    types = accepted_types(schema)
    return types is not None and "object" in types and types <= {"object", "null"}


def _alternatives(schema: Any) -> list[dict[str, Any]]:
    """The schema and every alternative it lists, flattened."""
    if not isinstance(schema, dict):
        return []
    union = [one for key in ("anyOf", "oneOf") for one in schema.get(key) or []]
    return [schema] + [inner for one in union for inner in _alternatives(one)]


def _property_schema(schema: Any, key: str) -> dict[str, Any] | None:
    """What the schema says of the field `key` of an object: the field's schema in every alternative that names it
    (all of them together, so the place asks for an object only when every one of them does)."""
    found = [one["properties"][key] for one in _alternatives(schema)
             if isinstance(one.get("properties"), dict) and key in one["properties"]]
    if not found:
        return None
    return found[0] if len(found) == 1 else {"anyOf": found}


def _items_schema(schema: Any) -> dict[str, Any] | None:
    found = [one["items"] for one in _alternatives(schema) if isinstance(one.get("items"), dict)]
    if not found:
        return None
    return found[0] if len(found) == 1 else {"anyOf": found}


def _object_in(text: str) -> dict[str, Any] | None:
    try:
        held = json.loads(text)
    except ValueError:
        return None
    return held if isinstance(held, dict) else None


def _walk(value: Any, schema: Any, path: str, read: list[ReadAsObject]) -> Any:
    if isinstance(value, str) and expects_object(schema):
        held = _object_in(value)
        if held is None:
            return value
        read.append(ReadAsObject(path=path or "(arguments)", sent=value, read=copy.deepcopy(held)))
        value = held
    if isinstance(value, dict):
        for key in list(value):
            inner = _property_schema(schema, key)
            if inner is not None:
                value[key] = _walk(value[key], inner, f"{path}.{key}" if path else key, read)
    elif isinstance(value, list):
        inner = _items_schema(schema)
        if inner is not None:
            for index, one in enumerate(value):
                value[index] = _walk(one, inner, f"{path}[{index}]", read)
    return value


def objects_from_json_text(arguments: dict[str, Any], schema: dict[str, Any]
                           ) -> tuple[dict[str, Any], list[ReadAsObject]]:
    """The arguments with stringified objects read as objects, and what was read; input is never mutated."""
    read: list[ReadAsObject] = []
    out = _walk(copy.deepcopy(arguments), schema, "", read)
    return (out, read) if read else (arguments, [])


__all__ = ["ReadAsObject", "accepted_types", "expects_object", "objects_from_json_text"]
