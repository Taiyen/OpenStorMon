"""Context compaction removes duplicate prose, not a schema constraint or a distinct description."""

from copy import deepcopy

from pyxbotagent.agent.prompt import _described_once, _nullable_types
from pyxbotagent.agent.prompt import tool_schemas
from pyxbotagent.core import schemas
from pyxbotagent.agent.runner import default_registry


def without_descriptions(value):
    if isinstance(value, list):
        return [without_descriptions(one) for one in value]
    if isinstance(value, dict):
        return {key: without_descriptions(one) for key, one in value.items() if key != "description"}
    return value


def test_every_validation_keyword_of_every_tool_stays_unchanged():
    for name in schemas.tool_names():
        original = schemas.inline(schemas.tool_input_ref(name))
        before = deepcopy(original)
        compacted = _described_once(original, set())
        assert original == before
        assert without_descriptions(compacted) == without_descriptions(original), name


def test_identical_prose_is_kept_once_and_different_prose_stays():
    original = {"type": "object", "properties": {
        "first": {"type": "integer", "minimum": 0, "description": "An epoch time."},
        "second": {"type": "integer", "maximum": 100, "description": "An epoch time."},
        "third": {"type": "string", "description": "The caller's timezone."},
    }}
    compacted = _described_once(original, set())["properties"]
    assert compacted["first"]["description"] == "An epoch time."
    assert "description" not in compacted["second"]
    assert compacted["third"]["description"] == "The caller's timezone."


def test_a_description_inside_a_literal_value_is_data_not_an_annotation():
    original = {"description": "same", "const": {"description": "same"},
                "enum": [{"description": "same"}], "default": {"description": "same"}}
    assert _described_once(original, set()) == original


def test_each_tool_keeps_its_guidance_independently_of_its_neighbors_and_order():
    registry = default_registry()
    names = schemas.tool_names()
    together = {one["name"]: one for one in tool_schemas(registry, names)}
    reversed_ = {one["name"]: one for one in tool_schemas(registry, list(reversed(names)))}
    for name in names:
        assert together[name] == reversed_[name] == tool_schemas(registry, [name])[0], name


def test_nullable_projection_preserves_validation_and_annotations():
    from jsonschema import Draft202012Validator

    branches = [
        {"type": "string", "pattern": "^o_[0-9]+$", "minLength": 3},
        {"type": "number", "minimum": 1},
        {"type": "array", "items": {"type": "integer"}, "minItems": 1},
        {"type": "object", "properties": {"id": {"type": "integer"}}, "required": ["id"],
         "additionalProperties": False},
        {"type": "string", "enum": ["yes"]}, {"type": "string", "not": {"const": "no"}},
    ]
    examples = [None, True, False, 0, 1, 1.5, "", "o_1", "wrong", "yes", "no", [], [1], ["x"], {},
                {"id": 1}, {"id": "x"}, {"id": 1, "extra": 2}]
    for branch in branches:
        source = {"anyOf": [branch, {"type": "null"}], "description": "Local tool guidance."}
        projected = _nullable_types(source)
        assert projected["description"] == source["description"]
        assert all(Draft202012Validator(source).is_valid(value) == Draft202012Validator(projected).is_valid(value)
                   for value in examples), branch


def test_nullable_projection_never_rewrites_literal_data():
    literal = {"anyOf": [{"type": "string"}, {"type": "null"}]}
    for key in ("enum", "const", "default", "examples"):
        original = {key: [literal] if key in ("enum", "examples") else literal}
        assert _nullable_types(original) == original
