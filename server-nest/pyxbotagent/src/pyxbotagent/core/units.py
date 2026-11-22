"""The border between NG's unit keys (code branches on these) and the printable short forms people read;
printable_unit is the only place that converts between them, so a key never reaches a person."""

from __future__ import annotations

import math
import re
from dataclasses import dataclass
from decimal import Decimal
from fractions import Fraction
from typing import Any, Iterable, Mapping

#: NG's unit keys and their short forms, copied from NG's own table (subsystemMetricsResponse.constants.ts). An
#: empty short form means "just a number".
NG_UNIT_SHORTCUTS: Mapping[str, str] = {
    "bytes": "B", "bytes_per_second": "B/s", "bit": "b", "bits_per_second": "b/s", "io_per_second": "IOPS",
    "IOPS": "IOPS", "cpu_core": "CPU core", "cpu": "CPU", "vcpu": "vCPU", "hertz": "Hz", "cpu_rperf": "CPU rPerf",
    "cpu_cpw": "CPU CPW", "percent": "%", "millisecond": "ms", "second": "s", "quantity": "",
    "timestamp": "timestamp", "crc_errors_per_second": "errors/s", "errors_per_second": "errors/s",
    "packets": "packets", "packets_per_second": "packets/s", "status_in_running_or_not_running": "housekeep status",
    "count": "count", "frames": "frames", "frames_per_second": "frames/s", "files_per_second": "files/s",
    "bb_credits": "BBCredits", "crc_errors": "CRC errors", "total_errors": "Total errors",
    "link_fail": "link failures", "loss_sync": "synchronization loss", "pcs_errors": "PCS errors",
    "enc_out": "encoding errors", "disc_c3": "disc C3 frames", "sfp_power": "dBm", "sfp_power_out": "dBm",
    "sfp_power_in": "dBm", "phase": "phase", "net_per_second": "net", "compression_factor": "compression factor",
    "slices_per_second": "slices/s", "sources_per_second": "sources/s", "multiples": "multiples", "rows": "rows/s",
    "sessions": "sessions", "blocks": "blocks/s", "temperature": "°C", "voltage": "V", "unit_per_second": "units/s",
    "ratio": "ratio", "OPS": "operations/s", "watt": "W", "transactions_per_sec": "transactions/s", "days": "Day",
    "pages_per_second": "pages/s", "blocks_per_second": "blocks/s", "hits_per_second": "hits/s",
    "misses_per_second": "misses/s", "decibel_milliwatts": "dBm", "jobs": "count", "keys": "keys",
    "requests_per_second": "req/s", "megabytes_per_hour": "MB/h", "terabytes_per_hour": "TB/h", "rpm": "RPM",
    "connections": "connections", "connections_per_second": "conn/s",
}
#: NG's unit keys that have no short form in NG's table; they are printed as NG wrote them.
NG_UNIT_KEYS_WITHOUT_SHORTCUT = frozenset({"gibibytes", "tebibytes", "megabytes_per_second"})
#: Every unit key NG knows.
NG_UNIT_KEYS = frozenset(NG_UNIT_SHORTCUTS) | NG_UNIT_KEYS_WITHOUT_SHORTCUT


def _text(value: Any) -> str:
    return " ".join(str(value).split()) if isinstance(value, str) else ""


#: Significant digits kept when quoting a number NG gave.
QUOTED_DIGITS = 6


def plain_number(number: float | int, digits: int = QUOTED_DIGITS) -> str:
    """Formats a number for a sentence: up to `digits` significant digits, always written out in full, never in
    exponent form."""
    if float(number).is_integer() and abs(number) < 1e15:
        return str(int(number))
    rounded = float(f"{number:.{digits}g}")
    text = format(Decimal(repr(rounded)), "f")
    if "." in text:
        text = text.rstrip("0").rstrip(".")
    return "0" if text in ("-0", "") else text


def printable_unit(unit: Any = None, *, shortcut: Any = None) -> str | None:
    """The unit as a person reads it: NG's own shortcut, else the short form of its key, else the unit text as
    given; None when there's nothing to print."""
    said = _text(shortcut)
    if said:
        return said
    text = _text(unit)
    if not text:
        return None
    if text in NG_UNIT_SHORTCUTS:
        return NG_UNIT_SHORTCUTS[text] or None
    return text


def unit_key_of(unit: Any = None) -> str | None:
    """NG's key of a unit, when `unit` is one of NG's keys; None for already-printed text or no unit."""
    text = _text(unit)
    return text if text in NG_UNIT_KEYS else None


def measure_unit(unit: Any = None, *, shortcut: Any = None, key: Any = None) -> tuple[str | None, str | None]:
    """(printed unit, unit key) of one value, via printable_unit and unit_key_of."""
    return printable_unit(unit, shortcut=shortcut), unit_key_of(key) or unit_key_of(unit)


#: Step size and unit names per NG unit key; bytes step by 1024, everything else (bits, rates) by 1000, matching
#: NG's own display (common/util/UnitUtil.ts). Mirrored in the chat window's AMOUNT_LADDERS (format.ts).
BYTE_LADDER: Mapping[str, tuple[int, tuple[str, ...]]] = {
    "bytes": (1024, ("B", "KiB", "MiB", "GiB", "TiB", "PiB")),
    "bytes_per_second": (1000, ("B/s", "kB/s", "MB/s", "GB/s", "TB/s", "PB/s")),
    "bit": (1000, ("b", "kb", "Mb", "Gb", "Tb", "Pb")),
    "bits_per_second": (1000, ("b/s", "kb/s", "Mb/s", "Gb/s", "Tb/s", "Pb/s")),
}


#: NG's unit prefixes in NG's order, a decimal one before its binary twin (pageResponse.constants.ts UNIT_PREFIX).
UNIT_PREFIXES: Mapping[str, str] = {
    "kilo": "k", "kibi": "Ki", "mega": "M", "mebi": "Mi", "giga": "G", "gibi": "Gi", "tera": "T", "tebi": "Ti",
    "peta": "P", "pebi": "Pi", "exa": "E", "exbi": "Ei", "zetta": "Z", "zebi": "Zi", "yotta": "Y", "yobi": "Yi",
}
#: NG's conversion table (service/metrics/UnitConversion.ts FAMILY): unit key -> family and how many of the
#: family's base unit one is (data = byte, data_rate = bit/s, frequency = Hz, percent = %, power = W, time = s).
UNIT_FAMILIES: Mapping[str, tuple[str, Fraction]] = {
    "bytes": ("data", Fraction(1)), "bit": ("data", Fraction(1, 8)), "gibibytes": ("data", Fraction(1024 ** 3)),
    "tebibytes": ("data", Fraction(1024 ** 4)), "bits_per_second": ("data_rate", Fraction(1)),
    "bytes_per_second": ("data_rate", Fraction(8)), "megabytes_per_second": ("data_rate", Fraction(8 * 10 ** 6)),
    "megabytes_per_hour": ("data_rate", Fraction(8 * 10 ** 6, 3600)),
    "terabytes_per_hour": ("data_rate", Fraction(8 * 10 ** 12, 3600)), "hertz": ("frequency", Fraction(1)),
    "percent": ("percent", Fraction(1)), "watt": ("power", Fraction(1)), "second": ("time", Fraction(1)),
    "millisecond": ("time", Fraction(1, 1000)), "days": ("time", Fraction(86_400)),
}
#: The chat's only spellings beyond NG's table: spelling -> (unit key, how many of it one is). NG has no micro
#: prefix, leaves minutes and hours out on purpose and writes days "Day".
CHAT_UNITS: Mapping[str, tuple[str, Fraction]] = {
    "µs": ("millisecond", Fraction(1, 1000)), "μs": ("millisecond", Fraction(1, 1000)),
    "us": ("millisecond", Fraction(1, 1000)), "min": ("second", Fraction(60)), "h": ("second", Fraction(3600)),
    "d": ("days", Fraction(1)),
}
#: All-lowercase byte spellings NG does not know (mb, gb/s, kib), read as bytes; NG reads "kb" and "kb/s" as bits.
_LOWER_BYTES = re.compile(r"([kmgtpezy]i?)b(/s)?")
#: "Mbps", "kbps": bits per second, whatever the case of the prefix letter; "MBps", "GBps": bytes per second.
_PER_SECOND = re.compile(r"([kKmMgGtTpPeEzZyY]i?)?(b|B)ps")
#: "KB" and "KB/s": kilobytes, as "kB".
_KILO_BYTES = re.compile(r"K(B|B/s)")
#: "GB per second": the rate of the unit before it.
_PER_SECOND_WORDS = re.compile(r"(\S+)\s+per\s+second", re.IGNORECASE)


@dataclass(frozen=True)
class OutputUnit:
    """A unit asked for (UnitConversion.ts OutputUnit): the spelling as written, NG's unit key, its prefix and NG's
    spelling; `scale` is how many of the key one is (µs, min, h), `assumed` marks a lowercase spelling NG does not
    know, read as `taken` ("megabytes", "GHz")."""

    word: str
    unit: str
    prefix: str | None
    shortcut: str
    scale: Fraction = Fraction(1)
    assumed: bool = False
    taken: str | None = None


@dataclass(frozen=True)
class Conversion:
    """A value in NG's unit times `factor` reads in `shortcut` (UnitConversion.ts UnitConversion)."""

    unit: str
    shortcut: str
    factor: Fraction


def _by_shortcut() -> dict[str, str]:
    out: dict[str, str] = {}
    for key, short in NG_UNIT_SHORTCUTS.items():
        if short and short not in out:
            out[short] = key
    return out


_BY_SHORTCUT = _by_shortcut()
#: Longest first, so "Mi" is read before "M".
_PREFIXES = sorted(UNIT_PREFIXES.values(), key=len, reverse=True)


def _core_key(core: str) -> str:
    return core.casefold() if len(core) > 1 else core


def _by_core() -> dict[str, str]:
    """PropertyCoerce.ts CORE_TO_UNIT: keys and short forms, case-blind except one-letter cores (b, B)."""
    out = {_core_key(key): key for key in NG_UNIT_KEYS}
    for key, short in NG_UNIT_SHORTCUTS.items():
        if short:
            out.setdefault(_core_key(short), key)
    return out


_BY_CORE = _by_core()


def ng_spelling(unit_key: str, prefix: str | None = None) -> str:
    """NG's spelling of a unit with a prefix (PropertyCoerce.ts unitString)."""
    short = NG_UNIT_SHORTCUTS.get(unit_key)
    return f"{prefix or ''}{unit_key if short is None else short}"


def _ng_output_unit(text: str) -> OutputUnit | None:
    """UnitConversion.ts outputUnitOf: exact short form, then prefix + short form, then PropertyCoerce's token."""
    exact = _BY_SHORTCUT.get(text)
    if exact:
        return OutputUnit(text, exact, None, ng_spelling(exact))
    for prefix in _PREFIXES:
        if text.startswith(prefix) and len(text) > len(prefix) and (rest := _BY_SHORTCUT.get(text[len(prefix):])):
            return OutputUnit(text, rest, prefix, ng_spelling(rest, prefix))
    known = _BY_CORE.get(_core_key(text))
    if known:
        return OutputUnit(text, known, None, ng_spelling(known))
    for prefix in _PREFIXES:
        rest = _BY_CORE.get(_core_key(text[len(prefix):])) if text.startswith(prefix) else None
        if rest and len(text) > len(prefix):
            return OutputUnit(text, rest, prefix, ng_spelling(rest, prefix))
    return None


def _prefix_of(letters: str | None) -> str | None:
    return letters if not letters or letters == "k" else letters[0].upper() + letters[1:]


def _caseless() -> dict[str, list[tuple[str, str | None]]]:
    """Every prefixed spelling of a unit NG converts, by its lowercase letters."""
    out: dict[str, list[tuple[str, str | None]]] = {}
    for key in UNIT_FAMILIES:
        for prefix in (None, *UNIT_PREFIXES.values()):
            out.setdefault(ng_spelling(key, prefix).casefold(), []).append((key, prefix))
    return out


_CASELESS = _caseless()


def output_unit_of(word: Any) -> OutputUnit | None:
    """The unit a spelling asks for, read as NG reads it (case tells B from b), then the chat's own spellings
    (CHAT_UNITS, "Mbps", "MBps", "KB", "GB per second", an all-lowercase spelling NG does not know that reads as
    bytes or as one unit only) and a whole English word as its abbreviation; None for anything else."""
    text = _text(word)
    if not text:
        return None
    found = _ng_output_unit(text)
    if found is not None:
        return found
    if text in CHAT_UNITS:
        key, scale = CHAT_UNITS[text]
        return OutputUnit(text, key, None, text, scale)
    if match := _PER_SECOND.fullmatch(text):
        prefix = _prefix_of(match.group(1).lower() if match.group(1) else None)
        if match.group(2) == "b":
            return OutputUnit(text, "bits_per_second", prefix, ng_spelling("bits_per_second", prefix))
        words = next((word for word, short in UNIT_PREFIXES.items() if short == prefix), "")
        return OutputUnit(text, "bytes_per_second", prefix, ng_spelling("bytes_per_second", prefix), assumed=True,
                          taken=f"{words}bytes per second")
    if match := _KILO_BYTES.fullmatch(text):
        key = _BY_SHORTCUT[match.group(1)]
        return OutputUnit(text, key, "k", ng_spelling(key, "k"))
    if match := _LOWER_BYTES.fullmatch(text):
        key = "bytes_per_second" if match.group(2) else "bytes"
        prefix = _prefix_of(match.group(1))
        words = f"{next(word for word, short in UNIT_PREFIXES.items() if short == prefix)}bytes"
        return OutputUnit(text, key, prefix, ng_spelling(key, prefix), assumed=True,
                          taken=words + (" per second" if match.group(2) else ""))
    if match := _WORD_UNITS.fullmatch(text):
        return output_unit_of(_word_spelling(match))
    if (match := _PER_SECOND_WORDS.fullmatch(text)) and "/" not in match.group(1):
        return output_unit_of(match.group(1) + "/s")
    alike = _CASELESS.get(text) if text == text.lower() else None
    if alike and alike[0][1] == "M" and alike[0][0] != "hertz":
        alike = None  # "mw" is milliwatts to a person, and NG has no milli
    if alike is not None and len(alike) == 1:
        key, prefix = alike[0]
        return OutputUnit(text, key, prefix, ng_spelling(key, prefix), assumed=True, taken=ng_spelling(key, prefix))
    return None


def _magnitude(output: OutputUnit) -> Fraction:
    """How many of NG's unit the spelling is: a prefix steps by 1024 for bytes and any binary prefix, else by 1000."""
    if output.prefix is None:
        return output.scale
    base = 1024 if output.prefix.endswith("i") or output.unit == "bytes" else 1000
    power = list(UNIT_PREFIXES.values()).index(output.prefix) // 2 + 1
    return Fraction(base) ** power * output.scale


def same_measure(left: Any, right: Any) -> bool:
    """One key, or two keys NG prints with one short form ("IOPS")."""
    if left == right:
        return True
    first, second = NG_UNIT_SHORTCUTS.get(str(left)), NG_UNIT_SHORTCUTS.get(str(right))
    return bool(first) and first == second


def key_of_unit(unit: Any) -> str | None:
    """NG's key of a unit given as a key or as its printed short form ("%", "B"); None for a prefixed print."""
    found = output_unit_of(unit) if unit_key_of(unit) is None else None
    return unit_key_of(unit) or (found.unit if found is not None and found.prefix is None and found.scale == 1
                                 else None)


def family_of(unit_key: Any) -> str | None:
    found = UNIT_FAMILIES.get(str(unit_key or ""))
    return found[0] if found else None


def conversion_for(unit_key: Any, output: OutputUnit) -> Conversion | None:
    """How a value kept in NG's `unit_key` reads in `output` (UnitConversion.ts conversionFor); None across
    families, where the caller refuses."""
    if not unit_key:
        return None
    magnitude = _magnitude(output)
    if same_measure(unit_key, output.unit):
        return Conversion(output.unit, output.shortcut, 1 / magnitude)
    source, target = UNIT_FAMILIES.get(str(unit_key)), UNIT_FAMILIES.get(output.unit)
    if source is None or target is None or source[0] != target[0]:
        return None
    return Conversion(output.unit, output.shortcut, source[1] / target[1] / magnitude)


def conversion_from(unit: Any, output: OutputUnit) -> Conversion | None:
    """conversion_for a value whose unit is NG's key or a printed unit ("GiB", "MHz")."""
    key = unit_key_of(unit)
    if key is not None:
        return conversion_for(key, output)
    printed = output_unit_of(unit)
    if printed is None:
        return None
    found = conversion_for(printed.unit, output)
    return None if found is None else Conversion(found.unit, found.shortcut, found.factor * _magnitude(printed))


def convert(value: Any, conversion: Conversion) -> float | None:
    """A value in the asked unit, never rounded (UnitConversion.ts convertValue); None for no number."""
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
        return None
    return float(Fraction(value) * conversion.factor)


def in_ng_unit(value: Any, conversion: Conversion) -> float | None:
    """A value given in the asked unit, back in NG's unit; None for no number."""
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
        return None
    return float(Fraction(value) / conversion.factor)


def unit_factor(word: str) -> tuple[str, float]:
    """(NG's unit key, how many of it one `word` is) for a spelling output_unit_of knows."""
    found = output_unit_of(word)
    if found is None:
        raise KeyError(word)
    return found.unit, float(_magnitude(found))


def prefix_ladder(unit_key: str) -> tuple[int, tuple[str, ...]]:
    """The step and prefixes an amount of the unit is put on: bytes by 1024 on binary prefixes, else by 1000."""
    binary = unit_key == "bytes"
    prefixes = tuple(one for at, one in enumerate(UNIT_PREFIXES.values()) if at % 2 == int(binary))
    return (1024 if binary else 1000), ("",) + prefixes


#: NG's unit keys an amount is shown on prefixes of (2400000000 Hz as 2.4 GHz, bytes by 1024 as GiB).
STEPPED_UNITS = ("hertz", "watt", "bit", "bits_per_second", "bytes_per_second", "bytes")


def amount_prefix(numbers: Iterable[float | int], unit: Any) -> tuple[int, str] | None:
    """The divisor and the prefixed unit that fit the largest of the amounts (2400000000 Hz -> 10^9, "GHz"; bytes
    by 1024); None when the unit is not one XorMon prints."""
    key, printed = key_of_unit(unit), printable_unit(unit)
    if not printed or (key is None and output_unit_of(unit) is None):
        return None
    sizes = [abs(one) for one in numbers]
    if key not in STEPPED_UNITS or not sizes:
        return 1, printed
    step, prefixes = prefix_ladder(key)
    index = 0
    while index + 1 < len(prefixes) and max(sizes) >= step ** (index + 1):
        index += 1
    return step ** index, prefixes[index] + printed


#: The most decimals an amount is said with.
MOST_PLACES = 9


def places_apart(numbers: list[float | int], least: int = 2) -> int:
    """The fewest decimals, from `least`, that say no non-zero amount as 0 and keep different amounts apart (a value
    beside its limit), as spoken_pair does."""
    for places in range(least, MOST_PLACES + 1):
        said = [round(one, places) for one in numbers]
        if (all(one != 0 for one, number in zip(said, numbers) if number != 0)
                and len(set(said)) == len(set(numbers))):
            return places
    return MOST_PLACES


def amounts_said(numbers: list[float | int], unit: Any) -> list[str] | None:
    """Amounts said together (a value and its limit): on the one prefix that fits the largest, with the decimals
    that keep them apart and above 0, trailing zeros left out ("1.004 GHz", "1 GHz"); None when the unit is not one
    XorMon prints."""
    fitted = amount_prefix(numbers, unit)
    if fitted is None:
        return None
    divisor, printed = fitted
    scaled = [one / divisor for one in numbers]
    places = places_apart(scaled)
    texts = [f"{one:.{places}f}".rstrip("0").rstrip(".") for one in scaled]
    return [f"{'0' if text == '-0' else text} {printed}" for text in texts]


def family_words(unit: Any) -> str:
    """The family of a unit as unitRefusal names it; the unit itself outside the table."""
    return (family_of(key_of_unit(unit)) or str(unit or "no unit")).replace("_", " ")


def unit_refusal(label: str | None, unit: Any, output: OutputUnit) -> str:
    """Why a value is not converted into another family (UnitConversion.ts unitRefusal), in XorMon's words."""
    named = label or "this measure"
    if not unit:
        return f"XorMon keeps {named} without a unit; {output.word} is {family_words(output.unit)}."
    return (f"XorMon records {named} in {printable_unit(unit) or unit} ({family_words(unit)}); "
            f"{output.word} is {family_words(output.unit)}.")


_WORD_BASES: Mapping[str, str] = {"byte": "B", "bit": "b", "hertz": "Hz", "watt": "W"}
_TIME_WORDS: Mapping[str, str] = {"second": "s", "millisecond": "ms", "microsecond": "µs", "minute": "min",
                                  "hour": "h", "day": "d"}
#: Whole English unit words; the answer writes each as its abbreviation.
_WORD_UNITS = re.compile(
    r"(?<![\w-])(?:(?P<prefix>" + "|".join(UNIT_PREFIXES) + r")?(?P<base>bytes?|bits?|hertz|watts?)"
    r"(?P<rate>\s+per\s+second)?|(?P<time>(?:milli|micro)?seconds?|minutes?|hours?|days?)|(?P<percent>percent))"
    r"(?![\w-])", re.IGNORECASE)
#: Abbreviations in a sentence, never part of a longer word or name ("vol-2TB", "10Gb").
_UNIT_TOKENS = re.compile(r"(?<![\w/µμ%.-])(%|[A-Za-zµμ]+(?:/[A-Za-z]+)?)(?![\w/µμ-])")
#: What asks for a plain-word unit right before it ("in h", "convert to us", "as B", "in units of min").
_ASKS_BEFORE = re.compile(r"(?:\b(?:in|into|to|as)|\bin\s+units\s+of)\s*$", re.IGNORECASE)
_NUMBER_BEFORE = re.compile(r"\d\s*$")
_PER_SECOND_AFTER = re.compile(r"\s+per\s+second\b", re.IGNORECASE)


def _word_spelling(match: re.Match[str]) -> str:
    if match.group("percent"):
        return "%"
    if match.group("time"):
        return _TIME_WORDS[match.group("time").casefold().removesuffix("s")]
    base = _WORD_BASES[match.group("base").casefold().removesuffix("s")]
    prefix = UNIT_PREFIXES[match.group("prefix").casefold()] if match.group("prefix") else ""
    return prefix + base + ("/s" if match.group("rate") else "")


def _asked_at(text: str, at: int, spelling: str, found: OutputUnit) -> bool:
    """A unit after a number is a quantity ("2 TB", "the last 24 hours"); a plain word, a letter or a unit of time
    ("us", "min", "B", "hours") asks only right after in, into, to or as."""
    before = text[:at]
    if _NUMBER_BEFORE.search(before):
        return False
    plain = len(spelling) == 1 or spelling in ("%", "us", "Day") or family_of(found.unit) == "time"
    return not plain or bool(_ASKS_BEFORE.search(before))


def units_in(sentence: Any) -> list[tuple[str, OutputUnit]]:
    """Every unit a sentence asks for, by abbreviation or whole English word, in order, with the spelling an answer
    writes for it: an abbreviation as written, a word as its abbreviation ("petabytes" -> PB)."""
    text = _text(sentence)
    out: list[tuple[int, str, OutputUnit]] = []
    for match in _WORD_UNITS.finditer(text):
        spelling = _word_spelling(match)
        found = output_unit_of(spelling)
        if found is not None and _asked_at(text, match.start(), spelling, found):
            out.append((match.start(), spelling, found))
    rest = _WORD_UNITS.sub(lambda match: " " * len(match.group(0)), text)
    for match in _UNIT_TOKENS.finditer(rest):
        spelling = match.group(1)
        if _PER_SECOND_AFTER.match(text, match.end()) and "/" not in spelling and output_unit_of(spelling + "/s"):
            spelling += "/s"
        found = output_unit_of(spelling)
        if found is not None and _asked_at(text, match.start(1), spelling, found):
            out.append((match.start(1), spelling, found))
    return [(spelling, found) for _at, spelling, found in sorted(out, key=lambda one: one[0])]


def _in_base(output: OutputUnit) -> tuple[str, Fraction] | None:
    family = UNIT_FAMILIES.get(output.unit)
    return None if family is None else (family[0], family[1] * _magnitude(output))


def same_unit(one: OutputUnit, other: OutputUnit) -> bool:
    """Two spellings that convert alike (MB and MiB, Mbps and Mb/s)."""
    if same_measure(one.unit, other.unit):
        return _magnitude(one) == _magnitude(other)
    left = _in_base(one)
    return left is not None and left == _in_base(other)


def same_family(one: OutputUnit, other: OutputUnit) -> bool:
    left = _in_base(one)
    return same_measure(one.unit, other.unit) or (left is not None and left[0] == (_in_base(other) or ("",))[0])


def unit_said_in(sentence: Any, output: OutputUnit) -> str | None:
    """The spelling the sentence names `output` by (one that converts alike counts: "MB" for MiB), else None; "Mb"
    never stands for "MB"."""
    return next((spelling for spelling, found in units_in(sentence) if same_unit(found, output)), None)


def drawn_as_said(unit: Any, stepped: Any = False) -> bool:
    """The chat window steps byte and bit amounts itself; any other unit reads right only if the words kept it."""
    return unit_key_of(unit) in BYTE_LADDER or not stepped


#: NG's unit keys that tell one quantity in different units (one converts to the other), with the unit said in
#: words; a unit not listed is never taken for another one's variant.
UNIT_VARIANTS: Mapping[str, tuple[str, str]] = {
    "bits_per_second": ("data rate", "bits per second"), "bytes_per_second": ("data rate", "bytes per second"),
    "megabytes_per_second": ("data rate", "megabytes per second"),
    "megabytes_per_hour": ("data rate", "megabytes per hour"),
    "terabytes_per_hour": ("data rate", "terabytes per hour"),
    "bit": ("data amount", "bits"), "bytes": ("data amount", "bytes"), "gibibytes": ("data amount", "gibibytes"),
    "tebibytes": ("data amount", "tebibytes"),
}


def quantity_of(unit: Any) -> str | None:
    """What an NG unit key measures when another unit can tell the same (data rate, data amount), else None."""
    return UNIT_VARIANTS[unit][0] if isinstance(unit, str) and unit in UNIT_VARIANTS else None


def unit_in_words(unit: Any) -> str | None:
    """An NG unit key as a person says it ('bytes per second'); None for a unit not in UNIT_VARIANTS."""
    return UNIT_VARIANTS[unit][1] if isinstance(unit, str) and unit in UNIT_VARIANTS else None


#: Printed units that only say "a count".
COUNT_UNITS = frozenset({"count", "counts", "#"})
#: NG's unit keys whose short form says only "count" or nothing (count, jobs, quantity); NG also keeps decimal
#: values in them (a load average, a rate per second).
COUNT_KEYS = frozenset(key for key, short in NG_UNIT_SHORTCUTS.items() if short in ("count", ""))


def is_count(unit: Any = None, unit_key: Any = None) -> bool:
    """True when a value's unit only says 'a count', by its unit key or its printed unit; it may still be decimal."""
    if unit_key_of(unit_key) in COUNT_KEYS:
        return True
    text = _text(unit).casefold()
    return text in COUNT_UNITS or text in COUNT_KEYS


def said_whole(precision: Any, unit: Any = None, unit_key: Any = None) -> bool:
    """True when NG declares a count whole: a count unit it shows with no decimals (jobs). A count NG shows with
    decimals (load average) or without a declared precision keeps its digits."""
    declared = isinstance(precision, int) and not isinstance(precision, bool)
    return declared and precision == 0 and is_count(unit, unit_key)


def count_words(number: float | int) -> str:
    """A whole count as a person says it (see said_whole): whole as it is, else 'about N' (half up), or 'under 1'
    below one."""
    if float(number).is_integer():
        return str(int(number))
    size = abs(number)
    if size < 1:
        return "under 1"
    whole = int(size + 0.5)
    return f"about {-whole if number < 0 else whole}"


def human_amount(number: float | int, unit_key: Any = None) -> tuple[float | int, str | None]:
    """An amount stepped up to how a person reads it (84 083 031 528 bytes -> 78.3 GiB, 55 537 509 bits/s ->
    55.5 Mb/s); unscaled units come back unchanged with None."""
    ladder = BYTE_LADDER.get(unit_key) if isinstance(unit_key, str) else None
    if ladder is None:
        return number, None
    step, units = ladder
    index = 0
    while index + 1 < len(units) and abs(number) >= step ** (index + 1):
        index += 1
    if index == 0:
        return number, units[0]
    scaled = number / step ** index
    return (int(scaled) if float(scaled).is_integer() else scaled), units[index]


#: The type a stored configuration value carries once it is known to be a yes/no flag (NG's word for it, when NG
#: types one itself).
YES_NO_TYPE = "boolean"
_FLAG_WORDS: Mapping[str, bool] = {"1": True, "0": False, "true": True, "false": False}
_MEANING_WORDS: Mapping[str, bool] = {"yes": True, "no": False, "true": True, "false": False}


def flag_of(value: Any) -> bool | None:
    """The flag a stored value spells (True, 1, "1", "true" / their opposites); None for any other value."""
    if isinstance(value, bool):
        return value
    if isinstance(value, (int, float)):
        return bool(value) if value in (0, 1) else None
    if isinstance(value, str):
        return _FLAG_WORDS.get(value.strip().casefold())
    return None


def declares_yes_no(definition: Mapping[str, Any]) -> bool:
    """True when NG's typed definition of a property makes it a yes/no flag: typed boolean, or closed to the two
    flag values whose meanings, where given, say the same yes and no. A 0/1 NG leaves undeclared stays a number."""
    if definition.get("type") == YES_NO_TYPE:
        return True
    allowed = definition.get("allowed_values")
    if not isinstance(allowed, list) or len(allowed) != 2:
        return False
    flags = set()
    for one in allowed:
        flag = flag_of(one.get("value")) if isinstance(one, dict) else None
        if flag is None:
            return False
        meaning = _text(one.get("meaning")).rstrip(".").casefold()
        # 0/1 meaning something else ("disabled"/"enabled") is not guessed into yes/no
        if meaning and _MEANING_WORDS.get(meaning) is not flag:
            return False
        flags.add(flag)
    return flags == {True, False}


def yes_no(flag: bool) -> str:
    return "yes" if flag else "no"


__all__ = ["BYTE_LADDER", "CHAT_UNITS", "COUNT_KEYS", "COUNT_UNITS", "Conversion", "NG_UNIT_KEYS",
           "NG_UNIT_KEYS_WITHOUT_SHORTCUT", "NG_UNIT_SHORTCUTS", "OutputUnit", "STEPPED_UNITS", "UNIT_FAMILIES",
           "UNIT_PREFIXES", "UNIT_VARIANTS", "YES_NO_TYPE", "amount_prefix", "amounts_said", "conversion_for",
           "conversion_from", "convert", "count_words", "declares_yes_no", "drawn_as_said", "family_of", "flag_of",
           "human_amount", "in_ng_unit", "is_count", "key_of_unit", "measure_unit", "ng_spelling", "output_unit_of",
           "places_apart", "prefix_ladder", "printable_unit", "quantity_of", "said_whole", "same_family",
           "same_measure", "same_unit", "unit_factor", "unit_in_words", "unit_key_of", "unit_refusal",
           "unit_said_in", "units_in", "yes_no"]
