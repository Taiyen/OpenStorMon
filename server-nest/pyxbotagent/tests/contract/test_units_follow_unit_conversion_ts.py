"""The chat's one unit table is NG's (UnitConversion.ts FAMILY, UNIT_PREFIX, outputUnitOf, conversionFor); the only
spellings it reads otherwise are the ones core.units names: µs/μs/us, min, h, d, "Mbps", "KB", an all-lowercase
byte spelling NG does not know, and whole English words. It reads NG's tables from the sources and runs NG's lookup and
conversion as ported here, so a change of NG's tables is caught and a change of NG's logic is not."""

from __future__ import annotations

import re
from fractions import Fraction
from pathlib import Path

import pytest

from pyxbotagent.core.units import (CHAT_UNITS, UNIT_FAMILIES, UNIT_PREFIXES, conversion_for, output_unit_of,
                                    units_in)

NEXTGEN = Path(__file__).resolve().parents[4]
CONVERSION_TS = NEXTGEN / "server-nest" / "src" / "service" / "metrics" / "UnitConversion.ts"
UNIT_UTIL_TS = NEXTGEN / "common" / "util" / "UnitUtil.ts"
PREFIX_TS = NEXTGEN / "common" / "constants" / "pageResponse.constants.ts"
UNITS_TS = NEXTGEN / "common" / "constants" / "subsystemMetricsResponse.constants.ts"
SOURCES = (CONVERSION_TS, UNIT_UTIL_TS, PREFIX_TS, UNITS_TS)
#: NG's rules the table copies as code: a prefix counts in 1024 for bytes only, and for a binary prefix always.
NG_RULES = {UNIT_UTIL_TS: "return unit === UNIT.bytes;",
            CONVERSION_TS: "binaryPrefix(output.prefix) ? 1024 : undefined"}
_FACTOR = re.compile(r"[\d_.e\s*/()+-]+")


def _object(text: str, head: str) -> dict[str, str]:
    start = text.index(head)
    body = text[text.index("{", start) + 1:text.index("} as const", start)]
    out = {}
    for line in body.splitlines():
        name, colon, value = line.strip().rstrip(",").partition(":")
        if colon:
            name = name.strip()
            out[name[len("[UNIT."):-1] if name.startswith("[UNIT.") else name] = value.strip().strip("'\"")
    return out


def _families(text: str, keys: dict[str, str]) -> dict[str, tuple[str, Fraction]]:
    body = text[text.index("const FAMILY"):]
    body = body[:body.index("};")]
    out = {}
    for name, family, factor in re.findall(r"\[UNIT\.(\w+)\]:\s*\{\s*family:\s*'(\w+)',\s*factor:\s*([^}]+?)\s*\}",
                                           body):
        assert _FACTOR.fullmatch(factor), factor
        exact = re.sub(r"\d[\d_]*(?:\.\d+)?(?:e\d+)?", lambda one: f"F('{one.group(0).replace('_', '')}')", factor)
        out[keys[name]] = (family, Fraction(eval(exact, {"__builtins__": {}, "F": Fraction})))
    return out


class Ng:
    """NG's outputUnitOf and conversionFor, run on the tables read from NG's sources."""

    # mirrors UnitConversion.ts outputUnitOf/conversionFor, PropertyCoerce.ts parseUnitToken and UnitUtil.getMagnitude

    def __init__(self, keys: dict[str, str], shortcuts: dict[str, str], prefixes: dict[str, str],
                 families: dict[str, tuple[str, Fraction]]) -> None:
        self.shortcuts = {keys[name]: short for name, short in shortcuts.items() if keys[name]}
        self.keys = {key for key in keys.values() if key}
        self.prefixes = list(prefixes.values())
        self.families = families
        self.by_shortcut: dict[str, str] = {}
        for key, short in self.shortcuts.items():
            self.by_shortcut.setdefault(short, key) if short else None
        core = lambda one: one.lower() if len(one) > 1 else one  # noqa: E731
        self.core = core
        self.by_core = {core(key): key for key in self.keys}
        for key, short in self.shortcuts.items():
            if short:
                self.by_core.setdefault(core(short), key)

    def output_unit(self, text: str) -> tuple[str, str | None] | None:
        if text in self.by_shortcut:
            return self.by_shortcut[text], None
        longest = sorted(self.prefixes, key=len, reverse=True)
        for prefix in longest:
            if text.startswith(prefix) and len(text) > len(prefix) and text[len(prefix):] in self.by_shortcut:
                return self.by_shortcut[text[len(prefix):]], prefix
        if self.core(text) in self.by_core:
            return self.by_core[self.core(text)], None
        for prefix in longest:
            if text.startswith(prefix):
                rest = text[len(prefix):]
                if not rest:
                    return None
                if self.core(rest) in self.by_core:
                    return self.by_core[self.core(rest)], prefix
        return None

    def factor(self, base: str, unit: str, prefix: str | None) -> Fraction | None:
        multiplier = 1024 if prefix and prefix.endswith("i") or unit == "bytes" else 1000
        magnitude = Fraction(multiplier) ** (self.prefixes.index(prefix) // 2 + 1) if prefix else Fraction(1)
        same = base == unit or (self.shortcuts.get(base) and self.shortcuts.get(base) == self.shortcuts.get(unit))
        if same:
            return 1 / magnitude
        source, target = self.families.get(base), self.families.get(unit)
        if source is None or target is None or source[0] != target[0]:
            return None
        return source[1] / target[1] / magnitude


_WORDS = re.compile(r"(?:" + "|".join(UNIT_PREFIXES) + r")?(?:bytes?|bits?|hertz|watts?)(?:\s+per\s+second)?"
                    r"|(?:milli|micro)?seconds?|minutes?|hours?|days?|percent", re.IGNORECASE)


def _chat_only(spelling: str, ng: "Ng") -> bool:
    """The spellings core.units reads where NG reads none: its own units, Mbps/MBps, KB, a lowercase byte spelling,
    a lowercase spelling of exactly one unit NG converts (ghz), and whole English words."""
    alike = [prefix + ng.shortcuts.get(key, key) for key in ng.families for prefix in ["", *ng.prefixes]
             if (prefix + ng.shortcuts.get(key, key)).casefold() == spelling]
    return (spelling in CHAT_UNITS or spelling in ("KB", "KB/s")
            or re.fullmatch(r"(?:[kKmMgGtTpPeEzZyY]i?)?[bB]ps", spelling) is not None
            or re.fullmatch(r"[kmgtpezy]i?b(/s)?", spelling) is not None or _WORDS.fullmatch(spelling) is not None
            or (spelling == spelling.lower() and len(alike) == 1))


def differences(conversion_ts: str, prefix_ts: str, units_ts: str) -> list[str]:
    """Every way the chat's table reads a unit otherwise than NG's sources, the chat's own spellings aside."""
    keys, shortcuts = _object(units_ts, "export const UNIT ="), _object(units_ts, "export const SHORTCUT =")
    prefixes = _object(prefix_ts, "export const UNIT_PREFIX =")
    ng = Ng(keys, shortcuts, prefixes, _families(conversion_ts, keys))
    found = []
    if dict(UNIT_PREFIXES) != prefixes:
        found.append(f"prefixes: {dict(UNIT_PREFIXES)} != {prefixes}")
    if dict(UNIT_FAMILIES) != ng.families:
        found.append(f"families: {sorted(set(UNIT_FAMILIES.items()) ^ set(ng.families.items()))}")
    cores = set(ng.shortcuts.values()) | ng.keys | {"bps", "Bps", "B", "b", "B/s", "b/s", "iB", "ib"}
    spellings = {prefix + core for core in cores for prefix in ["", *ng.prefixes, "K", "m", "g", "t", "p", "e", "ki"]}
    spellings |= {one.lower() for one in spellings} | {one.upper() for one in spellings} | set(CHAT_UNITS)
    bases = sorted(ng.keys)
    for spelling in sorted(one for one in spellings if one.strip()):
        theirs, ours = ng.output_unit(spelling), output_unit_of(spelling)
        if theirs is None:
            if ours is not None and not _chat_only(spelling, ng):
                found.append(f"{spelling!r}: NG knows no such unit, the chat reads {ours.unit} {ours.prefix}")
            continue
        if ours is None or (ours.unit, ours.prefix) != theirs:
            found.append(f"{spelling!r}: NG reads {theirs}, the chat {ours and (ours.unit, ours.prefix)}")
            continue
        for base in bases:
            mine = conversion_for(base, ours)
            if (mine.factor if mine else None) != ng.factor(base, *theirs):
                found.append(f"{base} -> {spelling!r}: NG {ng.factor(base, *theirs)}, the chat {mine and mine.factor}")
    return found


@pytest.mark.skipif(not all(one.exists() for one in SOURCES), reason="NG's source is not beside this service")
def test_the_table_reads_every_unit_and_prefix_as_ng_does():
    assert differences(CONVERSION_TS.read_text(encoding="utf-8"), PREFIX_TS.read_text(encoding="utf-8"),
                       UNITS_TS.read_text(encoding="utf-8")) == []
    for source, rule in NG_RULES.items():
        assert rule in source.read_text(encoding="utf-8"), source


@pytest.mark.skipif(not all(one.exists() for one in SOURCES), reason="NG's source is not beside this service")
def test_counterexample_a_changed_factor_or_prefix_in_ngs_source_turns_the_check_red():
    text, prefixes, units = (one.read_text(encoding="utf-8") for one in (CONVERSION_TS, PREFIX_TS, UNITS_TS))
    changed = text.replace("[UNIT.bit]: { family: 'data', factor: 1 / 8 }", "[UNIT.bit]: { family: 'data', factor: 1 }")
    assert changed != text and differences(changed, prefixes, units)
    renamed = prefixes.replace("kilo: 'k'", "kilo: 'K'")
    assert renamed != prefixes and differences(text, renamed, units)


@pytest.mark.parametrize("spelling, unit, prefix, assumed", [
    ("µs", "millisecond", None, False), ("μs", "millisecond", None, False), ("us", "millisecond", None, False),
    ("min", "second", None, False), ("h", "second", None, False), ("d", "days", None, False),
    ("Mbps", "bits_per_second", "M", False), ("kbps", "bits_per_second", "k", False),
    ("Gbps", "bits_per_second", "G", False), ("KB", "bytes", "k", False), ("mb", "bytes", "M", True),
    ("gb", "bytes", "G", True), ("tb", "bytes", "T", True), ("pb", "bytes", "P", True), ("eb", "bytes", "E", True),
    ("mb/s", "bytes_per_second", "M", True), ("gb/s", "bytes_per_second", "G", True),
    ("kb", "bit", "k", False), ("kb/s", "bits_per_second", "k", False), ("MB", "bytes", "M", False),
    ("ghz", "hertz", "G", True), ("mhz", "hertz", "M", True), ("kw", "watt", "k", True),
    ("GBps", "bytes_per_second", "G", True), ("MBps", "bytes_per_second", "M", True),
    ("GB per second", "bytes_per_second", "G", False), ("megabits per second", "bits_per_second", "M", False),
])
def test_the_chats_own_spellings_read_as_core_units_says(spelling, unit, prefix, assumed):
    found = output_unit_of(spelling)
    assert (found.unit, found.prefix, found.assumed) == (unit, prefix, assumed)


@pytest.mark.parametrize("word, spelling", [
    ("petabytes", "PB"), ("mebibytes", "MiB"), ("kilobits", "kb"), ("gigahertz", "GHz"), ("kilowatts", "kW"),
    ("milliseconds", "ms"), ("microseconds", "µs"), ("minutes", "min"), ("hours", "h"), ("days", "d"),
    ("megabits per second", "Mb/s"), ("percent", "%"), ("yobibytes", "YiB"), ("exabytes", "EB"),
])
def test_a_whole_word_reads_as_its_abbreviation(word, spelling):
    assert [one for one, _unit in units_in(f"show it in {word}")] == [spelling]
    said, short = output_unit_of(word), output_unit_of(spelling)
    assert (said.unit, said.prefix, said.scale) == (short.unit, short.prefix, short.scale)
