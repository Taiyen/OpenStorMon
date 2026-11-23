"""The JSON Schemas of pyxbotagent/schema: loaded once, registered by their $id, and used to validate documents. A ref is the
full $id or its short form without the urn prefix (tool-envelope#/$defs/ToolAnswer)."""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from typing import Any

from jsonschema import Draft202012Validator
from jsonschema.exceptions import relevance
from referencing import Registry, Resource
from referencing.jsonschema import DRAFT202012

SCHEMA_DIR = Path(__file__).resolve().parents[3] / "schema"
URN_PREFIX = "urn:xormon:pyxbot:agent:schema:"
TOOLS_ID = URN_PREFIX + "tools"
_DROPPED_WHEN_INLINED = ("$id", "$schema", "$defs")


class SchemaError(ValueError):
    """A document does not match its schema; `errors` lists what is wrong, most telling first."""

    def __init__(self, ref: str, errors: list[str]) -> None:
        super().__init__(f"{ref}: " + "; ".join(errors[:5]))
        self.ref = ref
        self.errors = errors


@lru_cache(maxsize=1)
def documents() -> dict[str, dict[str, Any]]:
    """Every schema document by its $id."""
    docs: dict[str, dict[str, Any]] = {}
    for path in sorted(SCHEMA_DIR.glob("*.json")):
        doc = json.loads(path.read_text(encoding="utf-8"))
        docs[doc["$id"]] = doc
    if not docs:
        raise FileNotFoundError(f"no schema documents in {SCHEMA_DIR}")
    return docs


@lru_cache(maxsize=1)
def registry() -> Registry:
    resources = [(doc_id, Resource.from_contents(doc, default_specification=DRAFT202012))
                 for doc_id, doc in documents().items()]
    return Registry().with_resources(resources)


def full_ref(ref: str) -> str:
    return ref if ref.startswith("urn:") else URN_PREFIX + ref


@lru_cache(maxsize=512)
def validator(ref: str) -> Draft202012Validator:
    return Draft202012Validator({"$ref": full_ref(ref)}, registry=registry())


def _where(error: Any) -> str:
    path = "/".join(str(part) for part in error.absolute_path)
    return path or "(root)"


def failures(instance: Any, ref: str, *, limit: int = 20,
             secret_paths: tuple[str, ...] = ()) -> list[tuple[str, str]]:
    """What is wrong with `instance` against the schema at `ref` as (where, message), most telling first; under
    `secret_paths` only the failed rule is named, since a message would quote the value."""
    found = sorted(validator(ref).iter_errors(instance), key=relevance, reverse=True)
    out: list[tuple[str, str]] = []
    for error in found[:limit]:
        where = _where(error)
        if any(where == secret or where.startswith(secret + "/") for secret in secret_paths):
            message = f"does not pass '{error.validator}'"
        else:
            message = error.message if len(error.message) <= 300 else error.message[:297] + "..."
        out.append((where, message))
    return out


#: Validators an alternative fails on when it is simply another shape (the null of an optional argument).
_SHAPE_ONLY = frozenset({"type", "const", "enum"})
#: The longest accepted-shape line a refusal says.
MAX_SHAPE_CHARS = 300


def _arm_weight(found: list[Any]) -> tuple[bool, int, int, int]:
    own = [one for one in found if not one.relative_path]
    only_shape = len(own) == len(found) and all(one.validator in _SHAPE_ONLY for one in own)
    missing = sum(1 for one in own if one.validator == "required")
    return only_shape, missing, len(found), -max(len(one.relative_path) for one in found)


def _inside(error: Any) -> list[Any]:
    """For an anyOf/oneOf error, the errors of the alternative the instance was meant as: not one it only has another
    type for, then the fewest missing keys and errors, then the deepest; recursively. Any other error is itself."""
    if error.validator not in ("anyOf", "oneOf") or not error.context:
        return [error]
    arms: dict[Any, list[Any]] = {}
    for one in error.context:
        arms.setdefault(one.relative_schema_path[0], []).append(one)
    best = min(arms.values(), key=_arm_weight)
    return [deeper for one in sorted(best, key=relevance, reverse=True) for deeper in _inside(one)]


def telling(instance: Any, ref: str, *, limit: int = 3) -> list[tuple[str, str]]:
    """What is wrong as (where, message), with an anyOf/oneOf told by what its meant alternative lacks rather than
    'not valid under any of the given schemas'."""
    found = sorted(validator(ref).iter_errors(instance), key=relevance, reverse=True)
    out: list[tuple[str, str]] = []
    for error in found:
        for one in _inside(error):
            said = (_where(one), cut_message(one.message))
            if said not in out:
                out.append(said)
    return out[:limit]


def cut_message(message: str) -> str:
    return message if len(message) <= 300 else message[:297] + "..."


def _shape(node: Any, depth: int) -> str:
    if not isinstance(node, dict):
        return ""
    arms = [one for one in node.get("anyOf", []) + node.get("oneOf", [])
            if isinstance(one, dict) and one.get("type") != "null"]
    if arms:
        said = [_shape(one, depth) for one in arms]
        return " | ".join(one for one in said if one) if all(said) else ""
    properties = node.get("properties")
    if not isinstance(properties, dict):
        return ""
    required = set(node.get("required") or [])
    keys = []
    for key, spec in properties.items():
        inner = _shape(spec, depth + 1) if depth < 1 else ""
        mark = key if key in required else f"{key}?"
        keys.append(f"{mark}: {inner}" if inner else mark)
    return "{" + ", ".join(keys) + "}"


def accepted_shape(ref: str, key: str) -> str | None:
    """The shapes a top-level argument of the object schema at `ref` takes, in one line ('?' = may be left out);
    None for an argument that is not an object."""
    spec = (inline(ref).get("properties") or {}).get(key)
    said = _shape(spec, 0)
    if not said:
        return None
    return said if len(said) <= MAX_SHAPE_CHARS else said[:MAX_SHAPE_CHARS - 3] + "..."


def wrong_args(instance: Any, ref: str) -> list[str]:
    """The top-level arguments of an object instance that fail the schema at `ref`, missing required ones included."""
    wrong: list[str] = []
    for error in validator(ref).iter_errors(instance):
        path = list(error.absolute_path)
        if path:
            wrong.append(str(path[0]))
        elif error.validator == "required" and isinstance(instance, dict):
            wrong += [str(key) for key in error.validator_value or [] if key not in instance]
        elif error.validator == "additionalProperties" and isinstance(instance, dict):
            known = set((error.schema or {}).get("properties") or {})
            wrong += [str(key) for key in instance if key not in known]
    return sorted(set(wrong))


def lifted(args: dict[str, Any], ref: str) -> dict[str, Any] | None:
    """The arguments with the keys of a failing object argument moved up, when every one of them is a top-level
    argument of its own that is not set yet (scope {class} -> class); only when the result is valid."""
    properties = inline(ref).get("properties") or {}
    wrong = {where.split("/", 1)[0] for where, _ in failures(args, ref, limit=100)}
    fixed = dict(args)
    for key in wrong:
        value = fixed.get(key)
        if not isinstance(value, dict) or not value:
            continue
        if all(inner in properties and inner != key and fixed.get(inner) in (None, "", [], {}) for inner in value):
            fixed.pop(key)
            fixed.update(value)
    return fixed if fixed != args and is_valid(fixed, ref) else None


def errors(instance: Any, ref: str, *, limit: int = 20, secret_paths: tuple[str, ...] = ()) -> list[str]:
    """What is wrong with `instance` against the schema at `ref`, most telling first, as "where: message"."""
    return [f"{where}: {message}" for where, message in failures(instance, ref, limit=limit,
                                                                 secret_paths=secret_paths)]


def is_valid(instance: Any, ref: str) -> bool:
    return validator(ref).is_valid(instance)


def validate(instance: Any, ref: str) -> None:
    """Raise SchemaError when `instance` does not match the schema at `ref`."""
    problems = errors(instance, ref)
    if problems:
        raise SchemaError(full_ref(ref), problems)


def tool_signatures() -> dict[str, dict[str, Any]]:
    """Every tool of tools.json by name: input, output_extras and the x- annotations."""
    return documents()[TOOLS_ID]["$defs"]["tools"]["properties"]


def tool_names() -> list[str]:
    return list(tool_signatures())


def tool_input_ref(name: str) -> str:
    return f"{TOOLS_ID}#/$defs/tools/properties/{name}/properties/input"


def tool_extras_ref(name: str) -> str:
    return f"{TOOLS_ID}#/$defs/tools/properties/{name}/properties/output_extras"


@lru_cache(maxsize=512)
def fields_using(ref: str, def_ref: str) -> tuple[str, ...]:
    """Top-level properties of the object schema at `ref` whose value is the def at `def_ref`, alone or as one of
    its anyOf/oneOf alternatives."""
    resolved = registry().resolver().lookup(full_ref(ref))
    target = registry().resolver().lookup(full_ref(def_ref)).contents
    found: list[str] = []
    for key, spec in (resolved.contents.get("properties") or {}).items():
        if not isinstance(spec, dict):
            continue
        options = [spec, *spec.get("anyOf", []), *spec.get("oneOf", [])]
        if any(isinstance(option, dict) and isinstance(option.get("$ref"), str)
               and resolved.resolver.lookup(option["$ref"]).contents is target for option in options):
            found.append(key)
    return tuple(found)


def input_defaults(name: str) -> dict[str, Any]:
    """Top-level defaults a tool's input schema declares; the registry never fills these in on its own."""
    properties = tool_signatures()[name]["properties"]["input"].get("properties", {})
    return {key: spec["default"] for key, spec in properties.items() if isinstance(spec, dict) and "default" in spec}


def inline(ref: str, *, max_depth: int = 64) -> dict[str, Any]:
    """Inlines every $ref into one self-contained document (x-... annotations dropped), as providers/MCP clients
    need."""
    root = registry().resolver().lookup(full_ref(ref))

    def expand(node: Any, resolver: Any, depth: int) -> Any:
        if depth > max_depth:
            raise ValueError(f"{ref}: schema nesting deeper than {max_depth} (a cycle?)")
        if isinstance(node, list):
            return [expand(item, resolver, depth) for item in node]
        if not isinstance(node, dict):
            return node
        siblings = {key: expand(value, resolver, depth) for key, value in node.items()
                    if key != "$ref" and key not in _DROPPED_WHEN_INLINED and not key.startswith("x-")}
        if "$ref" not in node:
            return siblings
        target = resolver.lookup(node["$ref"])
        inner = expand(target.contents, target.resolver, depth + 1)
        return {**inner, **siblings} if isinstance(inner, dict) else inner

    return expand(root.contents, root.resolver, 0)
