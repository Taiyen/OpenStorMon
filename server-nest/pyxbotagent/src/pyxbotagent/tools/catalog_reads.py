"""What the catalogue of concepts tells the tools about NG's keys: the unit a value is really in, a key not to read,
a value NG cannot hold and what NG does not collect. Code applies it, never the model; a fix only an unverified
binding carries is never applied."""

from __future__ import annotations

import json
import logging
import math
import re
from typing import Any, Iterable

from ..catalog.catalog import parts_of
from ..core.errors import NgError, Refusal
from ..core.units import printable_unit, unit_factor
from ..core.words import same_word, words_of

LOG = logging.getLogger("pyxbotagent.tools.catalog")

NO_VALID_VALUE = "XorMon holds no valid value"
_INVALID_TEXTS = frozenset({"infinity", "+infinity", "-infinity", "inf", "+inf", "-inf", "nan"})
#: A fixed unit -> NG's unit key and the factor to it, from the one unit table (core.units); "ops/s" is NG's OPS.
_FIX_UNITS: dict[str, tuple[str, float]] = {
    **{word: unit_factor(word) for word in (
        "B", "KiB", "MiB", "GiB", "TiB", "PiB", "KB", "MB", "GB", "TB", "s", "ms", "d", "%", "W", "RPM", "count", "Hz",
        "MHz", "GHz", "µs", "B/s", "KiB/s", "MiB/s", "MB/s", "b/s", "Mb/s", "Gb/s", "IOPS", "pages/s")},
    "ops/s": ("OPS", 1)}
#: (revision tag, platform, kind, measure_kind, key) already logged as not held by NG.
_LOGGED: set[tuple[str, str, str, str, str]] = set()


def invalid_value(value: Any) -> bool:
    """±Infinity or NaN, as a number or as the text NG stored."""
    if isinstance(value, float):
        return not math.isfinite(value)
    return isinstance(value, str) and value.strip().casefold() in _INVALID_TEXTS


def bindings(tctx: Any, platform: Any, kind: Any, key: Any, measure_kind: str) -> list[Any]:
    """The catalogue's proven bindings of one key; none from a catalogue without concepts."""
    read = getattr(getattr(tctx, "catalog", None), "bindings_of", None)
    if read is None or not (isinstance(platform, str) and isinstance(kind, str) and isinstance(key, str)):
        return []
    return [one for one in read(platform, kind, key, measure_kind) if one.proven]


def not_used(tctx: Any, platform: Any, kind: Any, key: Any, measure_kind: str) -> Any:
    return next((one for one in bindings(tctx, platform, kind, key, measure_kind) if one.do_not_use), None)


def _declared(tctx: Any, ng: Any, platform: str, kind: str, measure_kind: str) -> set[str] | None:
    from .identity import _CachedOnly, metadata_in_cache, ng_metadata

    try:
        meta = ng_metadata(tctx, ng, include_listed=False) if ng is not None else metadata_in_cache(tctx)
        if meta is None:
            return None
        if measure_kind == "metric":
            return {str(row.get("metric")) for row in meta.view.metrics(platform, kind) if row.get("metric")}
        return {str(row.get("property_name") or row.get("key")) for row in meta.view.properties(platform, kind)
                if row.get("property_name") or row.get("key")}
    except (NgError, Refusal, _CachedOnly.NotCached):
        return None


def held_by_ng(tctx: Any, ng: Any, platform: str, kind: str, measure_kind: str, key: str) -> bool:
    """True when NG's definitions declare a key the catalogue names, checked once per definitions revision; a key
    NG does not declare is not used and logged once. Unknown (definitions not readable) counts as held."""
    from .identity import metadata_in_cache, ng_metadata

    try:
        meta = ng_metadata(tctx, ng, include_listed=False) if ng is not None else metadata_in_cache(tctx)
    except (NgError, Refusal):
        meta = None
    definitions = getattr(getattr(getattr(meta, "view", None), "entry", None), "definitions", None)
    slot = (platform, kind, measure_kind, key)
    checked = getattr(definitions, "catalog_checked", None)
    if checked is not None and slot in checked:
        return checked[slot]
    declared = _declared(tctx, ng, platform, kind, measure_kind)
    if declared is None:
        return True
    held = key in declared
    if checked is not None:
        checked[slot] = held
    tag = str(getattr(getattr(meta.view, "entry", None), "tag", "") or meta.view.version)
    if not held and (tag, *slot) not in _LOGGED:
        _LOGGED.add((tag, *slot))
        LOG.warning("catalog binding %s/%s %s %s is not declared by NG; not used", platform, kind, measure_kind, key)
    return held


def instead_of(tctx: Any, ng: Any, binding: Any) -> dict[str, str] | None:
    """The usable key a refused binding names, when NG declares it."""
    named = (binding.do_not_use or {}).get("instead")
    if not named or not held_by_ng(tctx, ng, binding.platform, binding.kind, named["measure_kind"], named["key"]):
        return None
    return dict(named)


def refusal_for(tctx: Any, ng: Any, binding: Any, label: str | None) -> Refusal:
    """The refusal of a reader asked for a key the catalogue marks not to use."""
    named = instead_of(tctx, ng, binding)
    said = (f"{label or binding.key} ({binding.key}) of {binding.platform} {binding.kind} is not used: "
            f"{binding.do_not_use['reason']}.")
    step = (f"Read the {named['measure_kind']} {named['key']} of the same objects instead (capabilities offers it)."
            if named else "Answer that NG holds no usable value for it, with this reason.")
    return Refusal("unknown_measure", said, for_person=True, next_step=step,
                   detail={"not_used": binding.key, "reason": binding.do_not_use["reason"],
                           **({"instead": named} if named else {})})


def fixed(value: Any, fix: dict[str, Any] | None) -> tuple[float | int | None, str | None]:
    """(value in NG's unit key, that key) of a number read under a unit fix; (None, None) when it does not apply."""
    target = _FIX_UNITS.get(str((fix or {}).get("unit") or ""))
    if target is None:
        return None, None
    number = value
    if isinstance(value, str):
        try:
            number = float(value.strip())
        except ValueError:
            return None, None
    if isinstance(number, bool) or not isinstance(number, (int, float)) or not math.isfinite(number):
        return None, None
    key, factor = target
    out = number * factor * float((fix or {}).get("scale") or 1)
    return (int(out) if float(out).is_integer() and abs(out) < 1e15 else out), key


def _applies(binding: Any, ng_unit: Any) -> bool:
    """A unit fix holds while NG still gives the unit the pilot saw; a scaled fix only where NG gives no unit, or for
    a stored value whose factor the collector's code proves (a scaled metric would stay unscaled in series)."""
    fix = binding.unit_fix or {}
    target = _FIX_UNITS.get(str(fix.get("unit") or ""))
    now = printable_unit(ng_unit)
    if target is None or now != printable_unit(binding.ng_unit):
        return False
    if target[1] != 1 or fix.get("scale"):
        return now is None or (bool(fix.get("proven")) and binding.measure_kind == "property")
    return now != printable_unit(target[0])


def not_used_text(binding: Any) -> str:
    return f"not used here: {binding.do_not_use['reason']}"


def fix_said(binding: Any, ng_unit: Any) -> str:
    """One note line on a value read in its catalogue unit."""
    fix = binding.unit_fix or {}
    was = printable_unit(ng_unit) or "no unit"
    how = (f"as the collector stores it ({fix['proven']})" if fix.get("proven")
           else f"as the catalogue proves it ({binding.evidence.replace('_', ' ')})")
    said = f"{binding.key} of {binding.platform} {binding.kind} is read in {fix['unit']}, {how}; NG gives {was}"
    if fix.get("not"):
        said += f"; it is not {fix['not']}"
    return said + "."


def fix_metric_rows(tctx: Any, rows: list[dict[str, Any]], measure: Any, *, compare: bool = False) -> list[str]:
    """Metric rows read right, in place: a key not to use has no value, a value in another unit than NG says is
    said in its own. Answers the notes."""
    from .measure import spoken_number

    notes: list[str] = []
    for row in rows:
        platform = row.get("platform") or measure.grain.platform
        kind = row.get("kind") or measure.grain.kind
        key = row.get("key") or measure.key
        found = bindings(tctx, platform, kind, key, "metric")
        refused = next((one for one in found if one.do_not_use), None)
        if refused is not None:
            for name in ("value", "compare_value"):
                if name in row:
                    row[name] = None
            row["text"] = not_used_text(refused)
            if compare:
                row["compare_text"] = row["text"]
            row["not_used"] = refused.do_not_use["reason"]
            notes.append(f"{key} of {platform} {kind} is not used: {refused.do_not_use['reason']}.")
            continue
        fix = next((one for one in found if one.unit_fix), None)
        if fix is None or not _applies(fix, row.get("unit")):
            continue
        value, unit_key = fixed(row.get("value"), fix.unit_fix)
        if unit_key is None and row.get("value") is not None:
            continue
        unit_key = unit_key or _FIX_UNITS[fix.unit_fix["unit"]][0]
        was = row.get("unit")
        said = fix.unit_fix.get("said")
        row["unit_fixed"] = {"ng": was, "read_as": said or printable_unit(unit_key) or fix.unit_fix["unit"]}
        # a count the catalogue names ('transaction IDs') is said with that word
        row["unit"] = said or printable_unit(unit_key) or None
        if row.get("value") is not None:
            row["value"] = value
            row["text"] = (f"{spoken_number(value, None, None)} {said}" if said
                           else spoken_number(value, row["unit"], None, unit_key=unit_key))
        if compare:
            other, _key = fixed(row.get("compare_value"), fix.unit_fix)
            row["compare_value"] = other
            row["compare_text"] = spoken_number(other, row["unit"], None, unit_key=unit_key)
        notes.append(fix_said(fix, was))
    return list(dict.fromkeys(notes))


def _fixed_cell(fix: Any, cell: dict[str, Any]) -> dict[str, Any] | None:
    """A configuration cell in its catalogue unit; None when the fix does not hold for it."""
    from .measure import spoken_number

    if not _applies(fix, cell.get("unit")):
        return None
    held = cell.get("value") if cell.get("value") is not None else cell.get("raw")
    value, unit_key = fixed(held, fix.unit_fix)
    if unit_key is None:
        return None
    fresh = {key: one for key, one in cell.items() if key not in ("unit_unknown", "stepped", "display")}
    return {**fresh, "value": value, "raw": str(value), "unit": unit_key,
            "text": spoken_number(value, printable_unit(unit_key), None, unit_key=unit_key),
            "unit_fixed": {"ng": cell.get("unit"), "read_as": printable_unit(unit_key) or fix.unit_fix["unit"]}}


def _cleared(cell: dict[str, Any], text: str, **marks: Any) -> dict[str, Any]:
    """A cell whose number is never said again: value, raw and display cleared, the reason in its text."""
    return {**{key: one for key, one in cell.items() if key not in ("display", "stepped", "unit_unknown")},
            "value": None, "raw": None, "text": text, **marks}


def fix_property_cells(tctx: Any, rows: list[dict[str, Any]]) -> list[str]:
    """Property cells read right, in place (as fix_metric_rows, for configuration values)."""
    notes: list[str] = []
    for row in rows:
        platform, kind = row.get("platform"), row.get("kind")
        for name, cell in list(row.get("properties", {}).items()):
            if not isinstance(cell, dict):
                continue
            found = bindings(tctx, platform, kind, name, "property")
            refused = next((one for one in found if one.do_not_use), None)
            if refused is not None:
                row["properties"][name] = _cleared(cell, not_used_text(refused),
                                                   not_used=refused.do_not_use["reason"])
                notes.append(f"{name} of {platform} {kind} is not used: {refused.do_not_use['reason']}.")
                continue
            fix = next((one for one in found if one.unit_fix), None)
            made = _fixed_cell(fix, cell) if fix is not None and not cell.get("invalid") else None
            if made is not None:
                row["properties"][name] = made
                notes.append(fix_said(fix, cell.get("unit")))
    return list(dict.fromkeys(notes))


def fix_config_rows(tctx: Any, rows: Iterable[dict[str, Any]], keys: Iterable[str]) -> Any:
    """NG's configuration rows a condition judges, read right in place; answers a binding of an asked key not to
    use, if any."""
    refused = None
    keys = list(keys)
    for row in rows:
        platform, kind = row.get("hw_type"), row.get("subsystem")
        cells = row.get("configuration") if isinstance(row.get("configuration"), dict) else {}
        for key in keys:
            cell = cells.get(key)
            if not isinstance(cell, dict):
                continue
            found = bindings(tctx, platform, kind, key, "property")
            banned = next((one for one in found if one.do_not_use), None)
            if banned is not None:
                refused = refused or banned
                continue
            if invalid_value(cell.get("value")) or (cell.get("value") is None and invalid_value(cell.get("raw"))):
                cells[key] = _cleared(cell, NO_VALID_VALUE, invalid=NO_VALID_VALUE)
                continue
            fix = next((one for one in found if one.unit_fix), None)
            made = _fixed_cell(fix, cell) if fix is not None else None
            if made is not None:
                cells[key] = made
    return refused


def fixed_beside(tctx: Any, platform: Any, kind: Any, key: Any, value: Any, ng_unit: Any) -> Any:
    """A value said beside another, read right: None for a key not to use, else (value, unit key or None) where
    its catalogue unit holds, else False (as NG gave it)."""
    found = bindings(tctx, platform, kind, key, "metric")
    if any(one.do_not_use for one in found):
        return None
    fix = next((one for one in found if one.unit_fix), None)
    if fix is None or not _applies(fix, ng_unit):
        return False
    number, unit_key = fixed(value, fix.unit_fix)
    return (number, unit_key) if unit_key is not None else False


def usable_rows(tctx: Any, platform: str, kind: str, rows: Iterable[tuple[str, dict[str, Any], Any]]
                ) -> list[tuple[str, dict[str, Any], Any]]:
    """An offer's (measure kind, row, digest) without the keys the catalogue marks not to use."""
    return [one for one in rows if not_used(tctx, platform, kind, one[1].get("key"), one[0]) is None]


def meant_apart(tctx: Any, words: str | None, platform: str, kind: str) -> list[Any]:
    """The concepts the words name (without the grain's own kind and platform words) that the catalogue binds on this
    grain: their not_this keys there are not what the words mean (HCP LUN busy % for 'utilization' of volumes)."""
    catalog = getattr(tctx, "catalog", None)
    named = getattr(catalog, "concepts_named", None)
    if not words or named is None or getattr(catalog, "concept_bindings", None) is None:
        return []
    bare = " ".join(word for word in words_of(words) if not (same_word(word, kind) or same_word(word, platform)))
    names = dict.fromkeys([*named(words), *(named(bare) if bare and bare != words else [])])
    return [concept for name in names if any(one.kind == kind for one in catalog.concept_bindings(name, platform))
            for concept in [catalog.concept(name)] if concept is not None and concept.not_this]


#: Each concept's not_this lines as (keys named, platforms named), parsed once per catalogue.
_NOT_THIS: dict[tuple[int, str], tuple[Any, list[tuple[frozenset[str], frozenset[str]]]]] = {}


def _not_this_lines(catalog: Any, concept: Any) -> list[tuple[frozenset[str], frozenset[str]]]:
    held = _NOT_THIS.get((id(catalog), concept.concept))
    if held is not None and held[0] is catalog:
        return held[1]
    platforms = getattr(catalog, "platform_keys", lambda: set())()
    lines = []
    for one in concept.not_this:
        said = one["what"].casefold()
        names = frozenset(re.split(r"[^0-9a-z_]+", said))
        lines.append((names, frozenset((names | set(re.split(r"[^0-9a-z]+", said))) & platforms)))
    _NOT_THIS[(id(catalog), concept.concept)] = (catalog, lines)
    return lines


def ruled_out(tctx: Any, concepts: Iterable[Any], platform: str, key: Any, kind: str | None = None) -> bool:
    """A not_this line of one of the concepts names the key on this platform (or everywhere), and that concept does
    not bind the key there itself."""
    catalog = getattr(tctx, "catalog", None)
    key, here = str(key).casefold(), platform.casefold()
    for concept in concepts:
        if not any(key in names and (not named or here in named) for names, named in _not_this_lines(catalog, concept)):
            continue
        if not any(one.key.casefold() == key and (kind is None or one.kind == kind)
                   for one in catalog.concept_bindings(concept.concept, platform)):
            return True
    return False


def bound_concepts(tctx: Any, kind: str, pairs: Iterable[tuple[str, str]]) -> list[Any]:
    """The concepts the catalogue binds to any of these (platform, key) of one kind."""
    catalog = getattr(tctx, "catalog", None)
    if getattr(catalog, "bindings_of", None) is None:
        return []
    names = dict.fromkeys(one.concept for platform, key in pairs for one in catalog.bindings_of(platform, kind, key))
    return [concept for name in names for concept in [catalog.concept(name)] if concept is not None]


def apart_from(tctx: Any, kind: str, held: list[tuple[str, str]], new: tuple[str, str]) -> bool:
    """A concept the catalogue binds to any of the held (platform, key) or the new one names another of them as not
    it there: never one measure of those platforms."""
    concepts = bound_concepts(tctx, kind, [*held, new])
    return bool(concepts) and any(ruled_out(tctx, concepts, platform, key, kind) for platform, key in [*held, new])


def concept_apart(tctx: Any, kind: str, one: tuple[str, str], other: tuple[str, str]) -> bool:
    """A concept the catalogue binds to either key names the other as not it there."""
    return apart_from(tctx, kind, [one], other)


def honest_gaps(tctx: Any, platform: str, kind: str | None, words: Iterable[str], *,
                where: str) -> list[dict[str, str]]:
    """What the catalogue says NG does not collect (or what does not apply) on a platform or kind, for the concepts
    the model's own words name; [] when the catalogue knows a usable key of it there. `says` is for the person,
    `reason` (the pilot's evidence) only for the model."""
    catalog = getattr(tctx, "catalog", None)
    named, gaps_of = getattr(catalog, "concepts_named", None), getattr(catalog, "gaps_of", None)
    if named is None or gaps_of is None:
        return []
    out: list[dict[str, str]] = []
    seen: set[str] = set()
    for word in (one for one in words if one):
        for concept in named(word):
            if concept in seen or (kind and any(one.concept == concept for one in catalog.bindings_of(platform, kind))):
                continue
            gap = next((one for one in gaps_of(platform, kind, concept) if kind is not None or one.kind is None), None)
            if gap is None:
                continue
            seen.add(concept)
            name = catalog.concept(concept).name
            says = (f"NG does not collect {name} for {where}." if gap.verdict == "not_collected"
                    else f"{name[:1].upper()}{name[1:]} does not apply to {where}.")
            out.append({"platform": platform, "kind": kind, "phrase": word, "concept": concept, "name": name,
                        "verdict": gap.verdict, "reason": gap.reason, "says": says})
    return out


def percent_pair(tctx: Any, measure: Any) -> tuple[str, str] | None:
    """(part, whole) keys of the same variant the catalogue works a percent of a set out from (aggregation
    never_sum_roles, percent_from), on the measure's grain; None when it gives no such pair there."""
    catalog = getattr(tctx, "catalog", None)
    for one in bindings(tctx, measure.grain.platform, measure.grain.kind, measure.key, "metric"):
        concept = catalog.concept(one.concept) if catalog is not None else None
        if concept is None or one.role not in (concept.aggregation.get("never_sum_roles") or []):
            continue
        rule = next((pair for pair in concept.aggregation.get("percent_from") or [] if pair["role"] == one.role),
                    None)
        if rule is None:
            continue
        here = [other for other in catalog.bindings_of(one.platform, one.kind, measure_kind="metric")
                if other.proven and not other.do_not_use and not other.not_offered and other.variant == one.variant]

        def key_of(role: str) -> str | None:
            held = sorted((other for other in here if other.role == role), key=lambda other: other.concept
                          != one.concept)
            return held[0].key if held else None

        part, whole = key_of(rule["part"]), key_of(rule["whole"])
        if part and whole:
            return part, whole
    return None


def percent_from_sums(ng: Any, pair: tuple[str, str], body: dict[str, Any]) -> float | None:
    """sum(part) / sum(whole) x 100 of the objects and window of `body`; None when NG answers no sums."""
    from .measure import AGGREGATE_PATH, _number

    asked = {key: value for key, value in body.items()
             if key not in ("metric", "metric_family", "unit", "ordering", "metricFilter", "set_aggregate")}
    sums = []
    for key in pair:
        try:
            data = ng.post(AGGREGATE_PATH, {**asked, "metric": [key], "set_aggregate": "sum"})
        except (NgError, Refusal):
            return None
        held = data.get("set") if isinstance(data, dict) else None
        sums.append(_number(held.get("value")) if isinstance(held, dict) else None)
    return sums[0] / sums[1] * 100 if sums[0] is not None and sums[1] else None


#: How much of the catalogue's reading of the model's words one answer carries.
MAX_CONCEPTS = 3
MAX_KEYS = 6
#: The keys of a concept made of others (host load): one table column each.
MAX_PART_KEYS = 8
MAX_NOT_THIS = 3
MAX_PLATFORMS = 3
MEANING_CHARS = 200
NOT_THIS_CHARS = 160
VARIANT_CHARS = 32
#: The most one concept entry takes in an answer, and one made of other concepts.
ENTRY_BYTES = 1500
PARTS_ENTRY_BYTES = 2000


def _cut(text: Any, most: int) -> str:
    said = " ".join(str(text or "").split())
    return said if len(said) <= most else said[: most - 1].rstrip() + "…"


def concept_entries(tctx: Any, store: Any, ng: Any, words: Iterable[str],
                    grains: Iterable[tuple[str, str | None]]) -> tuple[list[dict[str, Any]], list[Any]]:
    """The catalogue's reading of the model's words beside NG's offer: each concept they name with its meaning and,
    on the asked platforms, the best key of each role (NG's declared metric first, with a ref) and what is not it
    there. Without a platform only the meaning and the role names. Answers the entries and the refs made."""
    catalog = getattr(tctx, "catalog", None)
    named = getattr(catalog, "concepts_named", None)
    if named is None:
        return [], []
    concepts = list(dict.fromkeys(one for word in words if word for one in named(str(word))))[:MAX_CONCEPTS]
    asked = list(dict.fromkeys(grains))[:MAX_PLATFORMS]
    entries: list[dict[str, Any]] = []
    made: list[Any] = []
    for name in concepts:
        concept = catalog.concept(name)
        entry: dict[str, Any] = {"concept": name, "name": concept.name, "meaning": _cut(concept.meaning,
                                                                                      MEANING_CHARS)}
        if not asked:
            entries.append(_fitted({**entry, "roles": list(concept.roles)}))
            continue
        found = [one for platform, kind in asked for one in catalog.concept_bindings(name, platform)
                 if one.proven and not one.do_not_use and not one.not_offered and (kind is None or one.kind == kind)]
        keys, refs = _best_keys(tctx, store, ng, concept, found, several=len(asked) > 1)
        made += refs
        offered = {key["key"] for key in keys}
        kinds = {one.kind for platform, _kind in asked for one in catalog.concept_bindings(name, platform)}
        platforms = {platform for platform, _kind in asked}
        not_this = [_cut(f"{one['what']}: {one['why']}", NOT_THIS_CHARS) for one in concept.not_this
                    if _about_here(one["what"], platforms, offered, kinds, keys)][:MAX_NOT_THIS]
        entries.append(_fitted({**entry, "roles": {role: concept.roles.get(role) or "" for role in
                                                   dict.fromkeys(key["role"] for key in keys)},
                                "keys": keys, **({"not_this": not_this} if not_this else {})},
                               PARTS_ENTRY_BYTES if parts_of(catalog, concept) else ENTRY_BYTES))
    held_refs = {key.get("ref") for one in entries for key in one.get("keys", [])}
    return entries, [one for one in made if one.ref in held_refs]


def _best_keys(tctx: Any, store: Any, ng: Any, concept: Any, found: list[Any], *, several: bool
               ) -> tuple[list[dict[str, Any]], list[Any]]:
    """The keys of each role in the concept's role order: NG's declared metric first, then a declared property, a
    key NG only stores last; a second key only when it is as good as the first."""
    from ..core.model import Grain
    from .identity import _CachedOnly, _held_measures, _keep_measure, grain_measures, metadata_in_cache, ng_metadata

    try:
        meta = ng_metadata(tctx, ng, include_listed=False) if ng is not None else metadata_in_cache(tctx)
    except (NgError, Refusal):
        meta = None  # without NG's definitions the keys carry no refs and rank as stored
    held = _held_measures(tctx, store) if store is not None else {}

    def declared(one: Any) -> tuple[dict[str, Any] | None, str, Any]:
        class_ = meta.class_of(one.platform) if meta is not None else None
        if not class_ or ng is None:
            return None, "", None
        grain = Grain(class_=class_, platform=one.platform, kind=one.kind)
        try:
            rows, digest = grain_measures(tctx, ng, grain, one.measure_kind)
        except (NgError, Refusal, ValueError, _CachedOnly.NotCached):
            return None, "", grain
        return next((row for row in rows if row["key"] == one.key), None), digest, grain

    ranked: dict[str, list[tuple[tuple[int, int], Any, Any]]] = {}
    for at, one in enumerate(found):
        row, digest, grain = declared(one)
        rank = (0 if row is not None else 1, 0 if one.measure_kind == "metric" else 1)
        ranked.setdefault(one.role, []).append((rank, at, (one, row, digest, grain)))
    order = list(concept.roles)
    parts = parts_of(getattr(tctx, "catalog", None), concept)
    keys: list[dict[str, Any]] = []
    refs: list[Any] = []
    for role in sorted(ranked, key=lambda one: order.index(one) if one in order else len(order)):
        group = sorted(ranked[role], key=lambda one: (one[0], one[1]))
        best = [one for one in group if one[0] == group[0][0]][:2]
        for _rank, _at, (one, row, digest, grain) in best:
            key = {**({"platform": one.platform} if several else {}), "kind": one.kind, "key": one.key,
                   "measure_kind": one.measure_kind, "role": role,
                   **({"variant": _cut(one.variant, VARIANT_CHARS)} if one.variant else {})}
            if row is not None and store is not None:
                measure, _new = _keep_measure(tctx, store, grain, one.measure_kind, row, digest, held=held,
                                              phrase=None, how="capabilities", offered_under=None)
                key["ref"] = measure.ref
                refs.append(measure)
            keys.append(key)
            if len(keys) >= (MAX_PART_KEYS if parts else MAX_KEYS):
                return keys, refs
    return keys, refs


def _about_here(what: str, platforms: set[str], offered: set[str], kinds: set[str],
                keys: list[dict[str, Any]]) -> bool:
    """A not_this about the asked platforms or a key offered there, and not about another kind than that key's."""
    said = what.casefold()
    names = set(re.split(r"[^0-9a-z_]+", said))
    words = names | set(re.split(r"[^0-9a-z]+", said))
    named_keys = {key.casefold() for key in offered} & names
    if not (platforms & words or named_keys):
        return False
    own = {key["kind"] for key in keys if key["key"].casefold() in named_keys}
    others = (kinds & words) - own
    return not (named_keys and others and not own & words)


def _fitted(entry: dict[str, Any], most: int = ENTRY_BYTES) -> dict[str, Any]:
    """An entry within its bytes: its last not_this, then its last keys, then its last role names go first."""
    def size() -> int:
        return len(json.dumps(entry, ensure_ascii=False))

    while size() > most and entry.get("not_this"):
        entry["not_this"].pop()
    while size() > most and len(entry.get("keys") or []) > 1:
        entry["keys"].pop()
    while size() > most and isinstance(entry.get("roles"), list) and len(entry["roles"]) > 1:
        entry["roles"].pop()
    if not entry.get("not_this"):
        entry.pop("not_this", None)
    return entry


#: Said beside the concept entries an answer carries, with keys and without.
CONCEPTS_NOTE = ("extras.concepts is the catalogue's reading of your words: read the key of the role you need on "
                 "the platform asked (its ref where it has one); what not_this names is not that concept.")
#: Said instead when an entry is a concept made of others (host load), with its keys here and without any.
PARTS_NOTE = ("extras.concepts reads {names} as XorMon's measures of it here, one per role, not as one measure: read "
              "every key it gives together in one read_table and say each; never one of them alone.")
PARTS_UNKEPT_NOTE = ("The catalogue keeps no {names} set for this kind: read the CPU and memory measures it has, and "
                     "its paging, disk and LAN measures where it has them (capabilities without query lists them), "
                     "together in one read_table, and say which measures the answer rests on.")
#: The offer notes that say no measure has the words: a concept made of others answers them with its keys.
NO_MEASURE_NOTES = ("No measure offered by NG's metadata", "No single measure offered by NG's metadata")


def _parts_entries(tctx: Any, entries: list[dict[str, Any]]) -> list[dict[str, Any]]:
    catalog = getattr(tctx, "catalog", None)
    known = getattr(catalog, "concept", None)
    return [one for one in entries if known is not None and parts_of(catalog, known(one["concept"]))]


def parts_keyed(tctx: Any, entries: list[dict[str, Any]]) -> bool:
    """An entry is a concept made of others with keys here: the offer's 'no measure has the words' does not hold."""
    return any(one.get("keys") for one in _parts_entries(tctx, entries))


def concepts_note(tctx: Any, entries: list[dict[str, Any]]) -> str:
    """The note beside the concept entries an answer carries: PARTS_NOTE when one is made of other concepts and has
    keys here, PARTS_UNKEPT_NOTE when it has none."""
    parts = _parts_entries(tctx, entries)
    keyed = [one["name"] for one in parts if one.get("keys")]
    unkept = [one["name"] for one in parts if not one.get("keys")]
    if keyed:
        return PARTS_NOTE.format(names=" and ".join(keyed))
    return PARTS_UNKEPT_NOTE.format(names=" and ".join(unkept)) if unkept else CONCEPTS_NOTE


CONCEPTS_NO_PLATFORM = ("extras.concepts is the catalogue's reading of your words; send the platform to get the key "
                        "of each role there.")
#: Said when a scope had more platforms than the entries give keys for.
CONCEPTS_CUT = ("extras.concepts gives keys for the first {count} platforms of the scope; ask capabilities for one "
                "platform for the keys of the others.")


__all__ = ["CONCEPTS_CUT", "CONCEPTS_NOTE", "CONCEPTS_NO_PLATFORM", "MAX_PLATFORMS", "NO_MEASURE_NOTES",
           "NO_VALID_VALUE", "PARTS_NOTE", "PARTS_UNKEPT_NOTE", "bindings", "concept_entries", "concepts_note",
           "fix_config_rows", "fix_metric_rows", "fix_property_cells", "fixed", "fixed_beside", "held_by_ng",
           "honest_gaps", "instead_of", "invalid_value", "not_used", "not_used_text", "parts_keyed", "refusal_for",
           "usable_rows"]
