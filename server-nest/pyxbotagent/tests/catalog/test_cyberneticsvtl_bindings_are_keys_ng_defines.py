"""The catalogue binds the concept words to Cybernetics VTL (cyberneticsvtl), a platform with no device on .40: every
binding names a kind, a metric or a configuration key NG's own definitions declare for it (Tape.ts), in the unit NG
declares, so a concept word reaches the platform without a key NG does not have."""

from __future__ import annotations

import json
import re
from pathlib import Path

SERVER_NEST = Path(__file__).resolve().parents[3]
TAPE = SERVER_NEST / "src" / "service" / "metrics" / "class" / "Tape.ts"
BINDINGS = Path(__file__).resolve().parents[2] / "catalog" / "bindings.json"
PLATFORM = "cyberneticsvtl"
#: NG's metric types (Definitions.ts metricTypes) -> the unit the catalogue writes for them.
UNITS = {"capacity": "B", "percent": "%", "data_rate": "B/s", "load": "count", "iops": "IOPS"}
#: A kind's own metrics or configuration (not the configuration of its overview), plain or through the builder.
_SECTION = re.compile(r"^(?: {10}(metrics|configuration): \{|\s*\.(withMetrics|withConfiguration)\(\{)\s*$")
_KIND = re.compile(r"^ {8}(\w+): (?:\{|SubsystemConfigBuilder)")
_KEY = re.compile(r"^\s*(\w+):\s*\{")


def _platform_lines() -> list[str]:
    lines = TAPE.read_text(encoding="utf-8").splitlines()
    start = next(at for at, line in enumerate(lines) if line == f"    {PLATFORM}: {{")
    end = next(at for at in range(start + 1, len(lines)) if lines[at] == "    },")
    return lines[start:end + 1]


def _defined() -> dict[tuple[str, str], dict[str, str | None]]:
    """(kind, metric|property) -> key -> the unit NG declares, read from the platform's block of Tape.ts."""
    out: dict[tuple[str, str], dict[str, str | None]] = {}
    kind, section, depth, key, text = None, None, 0, None, ""
    for line in _platform_lines():
        found = _KIND.match(line)
        if found and section is None:
            kind = found.group(1)
            continue
        opened = _SECTION.match(line)
        if opened and kind and section is None:
            section = "metric" if "etrics" in (opened.group(1) or opened.group(2)) else "property"
            depth = 1
            continue
        if section is None:
            continue
        if depth == 1:
            match = _KEY.match(line)
            key, text = (match.group(1), "") if match else (None, "")
        text += line
        depth += line.count("{") - line.count("}")
        if depth == 1 and key is not None:
            typed = re.search(r"metricTypes\.(\w+)", text)
            out.setdefault((kind, section), {})[key] = UNITS.get(typed.group(1)) if typed else None
            key = None
        if depth <= 0:
            section = None
    return out


def _bindings() -> list[dict]:
    return [row for row in json.loads(BINDINGS.read_text(encoding="utf-8")) if row["platform"] == PLATFORM]


def test_the_platform_has_bindings_of_the_tape_and_capacity_concepts():
    concepts = {row["concept"] for row in _bindings()}
    assert {"capacity_total", "capacity_used", "capacity_free", "throughput", "tape_state", "license"} <= concepts


def test_every_binding_is_a_key_ng_defines_for_its_kind_in_ngs_unit():
    defined, rows = _defined(), _bindings()
    assert ("device", "metric") in defined and ("data_cartridge", "property") in defined  # the reader found the block
    assert rows
    wrong = []
    for row in rows:
        keys = defined.get((row["kind"], row["measure_kind"]), {})
        if row["key"] not in keys:
            wrong.append(f"{row['kind']}/{row['key']}: no such {row['measure_kind']}")
        elif row["ng_unit"] != keys[row["key"]]:
            wrong.append(f"{row['kind']}/{row['key']}: unit {row['ng_unit']!r}, NG declares {keys[row['key']]!r}")
        elif not row["declared"] or row["evidence"] != "collector":
            wrong.append(f"{row['kind']}/{row['key']}: not a declared key with collector evidence")
    assert not wrong, wrong
