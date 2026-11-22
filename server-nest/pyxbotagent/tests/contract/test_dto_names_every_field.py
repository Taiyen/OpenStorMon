from __future__ import annotations

from pathlib import Path

from pyxbotagent.core import schemas

DTO = Path(__file__).resolve().parents[4] / "common" / "pyxbot-agent.dto.ts"
# (schema, the shape in it, the DTO interface that mirrors it)
MIRRORED = [
    ("message", "MeasureLabel", "XbotMeasureLabel"),
    ("message", "ValueConfig", "XbotValueConfig"),
    ("message", "TextConfig", "XbotTextConfig"),
    ("result", "Column", "XbotColumn"),
    ("data-ref", "NamedItem", "XbotNamedItem"),
]


def _definition(schema: str, name: str) -> dict:
    return schemas.documents()[schemas.full_ref(schema)]["$defs"][name]


def interface_fields(text: str, name: str) -> list[str]:
    """The field names of `export interface <name> ... {` at its own level, read by walking the braces."""
    marker = f"export interface {name}"
    at = text.index(marker)
    start = text.index("{", at)
    depth, fields, line = 0, [], ""
    for char in text[start:]:
        if char == "{":
            depth += 1
        elif char == "}":
            depth -= 1
            if depth == 0:
                break
        if depth == 1 and char not in "{}":
            if char in ";\n":
                head = line.strip()
                colon = head.find(":")
                if colon > 0 and not head.startswith(("*", "/")):
                    fields.append(head[:colon].rstrip("?").strip())
                line = ""
            else:
                line += char
    return fields


def union_words(text: str, name: str) -> list[str]:
    """The quoted words of `export type <name> = "a" | "b" ...;`."""
    marker = f"export type {name} ="
    at = text.index(marker) + len(marker)
    body = text[at:text.index(";", at)]
    words, inside, word = [], False, ""
    for char in body:
        if char == '"':
            if inside:
                words.append(word)
                word = ""
            inside = not inside
        elif inside:
            word += char
    return words


def test_every_field_of_the_mirrored_shapes_is_in_the_dto():
    text = DTO.read_text(encoding="utf-8")
    missing = {}
    for schema, shape, interface in MIRRORED:
        wanted = set(_definition(schema, shape)["properties"])
        found = set(interface_fields(text, interface))
        if wanted - found:
            missing[interface] = sorted(wanted - found)
    [cell] = [one for one in _definition("data-ref", "Cell")["anyOf"] if one.get("type") == "object"]
    lacking = set(cell["properties"]) - set(interface_fields(text, "XbotCellObject"))
    if lacking:
        missing["XbotCellObject"] = sorted(lacking)
    assert missing == {}


def test_every_word_of_the_closed_lists_is_in_the_dto():
    text = DTO.read_text(encoding="utf-8")
    kinds = _definition("claim", "ClaimKind")["enum"]
    assert set(kinds) <= set(union_words(text, "XbotClaimKind"))
    assert set(_definition("result", "Column")["properties"]["kind"]["enum"]) <= set(union_words(text, "XbotColumnKind"))
    assert set(_definition("result", "Column")["properties"]["show"]["enum"]) <= set(union_words(text, "XbotColumnShow"))
    palettes = _definition("result", "Column")["properties"]["palette"]["enum"]
    assert set(palettes) <= set(union_words(text, "XbotStatusPalette"))
    derived = _definition("claim", "Source")["properties"]["derived"]["anyOf"][0]["properties"]["operation"]["enum"]
    assert all(f'"{word}"' in text for word in derived)


def test_counterexample_an_interface_without_a_field_is_found():
    written = ("export interface XbotThing {\n  /** a note: with a colon */\n  kept: string;\n  also?: number | null;\n"
               "  nested: { inner: string };\n}\n")
    assert interface_fields(written, "XbotThing") == ["kept", "also", "nested"]
    assert "gone" not in interface_fields(written, "XbotThing")
    assert union_words('export type XbotSome = "a" | "b";\n', "XbotSome") == ["a", "b"]
