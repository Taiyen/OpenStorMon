"""Builds the display shapes (labels, links, units, cells) the composer uses, so no shape is written by hand
elsewhere. Labels come only from DisplayNames (built once, before composing - never a live lookup) or a stored row;
a missing label is left null, never invented, and the client falls back to the key."""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Any, Iterable, Mapping, Protocol, Sequence

from ..catalog.metadata import family_default_of
from ..core.context import CallContext
from ..core.datapage import LINK_ONLY
from ..core.protocols import RefStore
from ..core.refs import MeasureRef, ObjectRef
from ..core.units import is_count, printable_unit, unit_key_of
from .links import in_app_path, row_ui_path, ui_path_of
from .names import measure_name
from .schedule import schedule_words
from .sentences import join_platform_kind, key_words, plural_of

@dataclass(frozen=True)
class DisplayNames:
    """Read once before composing; never extended while composing."""

    classes: Mapping[str, str] = field(default_factory=dict)
    platforms: Mapping[str, str] = field(default_factory=dict)
    #: (platform, kind) -> NG's label of the kind.
    kinds: Mapping[tuple[str, str], str] = field(default_factory=dict)
    #: platform -> the class NG lists it under.
    platform_classes: Mapping[str, str] = field(default_factory=dict)
    #: item id -> the path of its page as NG gave it (ui_path of an NG row).
    paths: Mapping[str, str] = field(default_factory=dict)
    #: (platform, kind, family) -> (key, unit) of the family's usual metric there, as NG marks it (family_default).
    usual: Mapping[tuple[str, str, str], tuple[str, str | None]] = field(default_factory=dict)

    def class_label(self, key: Any) -> str | None:
        return self.classes.get(key) if isinstance(key, str) else None

    def platform_label(self, key: Any) -> str | None:
        return self.platforms.get(key) if isinstance(key, str) else None

    def kind_label(self, platform: Any, kind: Any) -> str | None:
        if not (isinstance(platform, str) and isinstance(kind, str)):
            return None
        return self.kinds.get((platform, kind))

    def class_of(self, platform: str) -> str | None:
        return self.platform_classes.get(platform)

    def path_of(self, item_id: Any) -> str | None:
        return self.paths.get(item_id) if isinstance(item_id, str) else None

    def usual_of(self, platform: Any, kind: Any, family: Any) -> tuple[str, str | None] | None:
        """The (key, unit) NG marks as the family's usual metric on this kind; None when NG marks none."""
        return self.usual.get((platform, kind, family)) if all(isinstance(one, str) for one in
                                                                (platform, kind, family)) else None


NO_NAMES = DisplayNames()


class Metadata(Protocol):
    """What names_from reads of NG's metadata (catalog.metadata.MetadataView has it)."""

    def classes(self) -> list[dict[str, Any]]: ...

    def platforms(self) -> list[dict[str, Any]]: ...

    def kind_label(self, platform: str, kind: str) -> str | None: ...


def _number(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def _label(value: Any) -> str | None:
    text = " ".join(value.split()) if isinstance(value, str) else ""
    return text or None


def grains_in(store: RefStore, ctx: CallContext) -> list[tuple[str, str]]:
    """The runner asks NG's metadata for these labels before composing."""
    found: list[tuple[str, str]] = []
    for obj in store.list_object_refs(ctx):
        found.append((obj.platform, obj.kind))
        # what is above an object is named by its kind too ('vCenter vc-north')
        found += [(one.platform or obj.platform, one.kind) for one in [obj.parent, *(obj.containers or [])]
                  if one is not None and one.kind]
    for result in store.list_results(ctx):
        scope = result.subject.scope or {}
        if isinstance(scope.get("platform"), str) and isinstance(scope.get("kind"), str):
            found.append((scope["platform"], scope["kind"]))
        # every platform a read covered: a title of a cut says the kind by a label all of them share (5 Oct: "Top 5
        # of 309 LPARs" over the VMs of every platform)
        found += [(one.platform, one.kind) for one in (result.coverage.platforms if result.coverage else [])
                  if one.kind and one.status == "covered"]
    return list(dict.fromkeys(found))


def usual_measures(metadata: Any, measures: Iterable[MeasureRef]) -> dict[tuple[str, str, str], tuple[str, str | None]]:
    """The usual metric of each family the given measures are in, from NG's metric rows of their kind (the one row
    of the family marked family_default); a kind whose rows can't be read now is left out."""
    read = getattr(metadata, "metrics", None)
    usual: dict[tuple[str, str, str], tuple[str, str | None]] = {}
    if not callable(read):
        return usual
    rows_of: dict[tuple[str, str], list[dict[str, Any]]] = {}
    for measure in measures:
        grain = (measure.grain.platform, measure.grain.kind)
        if measure.measure_kind != "metric" or not measure.family or (*grain, measure.family) in usual:
            continue
        if grain not in rows_of:
            try:
                rows_of[grain] = [row for row in read(*grain) if isinstance(row, dict)]
            except Exception:  # noqa: BLE001 - rows not held now decide nothing; nothing is dropped for them
                rows_of[grain] = []
        family = [row for row in rows_of[grain] if row.get("family") == measure.family]
        key = family_default_of(family)
        if key is not None:
            unit = next((row.get("unit") for row in family if row.get("metric") == key), None)
            usual[(*grain, measure.family)] = (key, unit if isinstance(unit, str) and unit else None)
    return usual


def names_from(metadata: Metadata | None, grains: Iterable[tuple[str, str]] = (),
               rows: Iterable[Mapping[str, Any]] = (), measures: Iterable[MeasureRef] = ()) -> DisplayNames:
    """Runs before composing since reading kind labels may ask NG; a label it can't give now is simply left out."""
    classes: dict[str, str] = {}
    platforms: dict[str, str] = {}
    platform_classes: dict[str, str] = {}
    kinds: dict[tuple[str, str], str] = {}
    if metadata is not None:
        for row in metadata.classes():
            if isinstance(row.get("class"), str) and _label(row.get("label")):
                classes[row["class"]] = _label(row["label"])
        for row in metadata.platforms():
            key = row.get("hw_type")
            if not isinstance(key, str):
                continue
            if _label(row.get("label")):
                platforms[key] = _label(row["label"])
            if isinstance(row.get("class"), str):
                platform_classes[key] = row["class"]
        for platform, kind in grains:
            if platform not in platform_classes:
                continue
            try:
                label = _label(metadata.kind_label(platform, kind))
            except Exception:  # noqa: BLE001 - a label NG cannot give now is left out; the key is said instead
                label = None
            if label:
                kinds[(platform, kind)] = label
    paths: dict[str, str] = {}
    for row in rows:
        path = row_ui_path(dict(row))
        if path and isinstance(row.get("item_id"), str):
            paths[row["item_id"]] = path
    return DisplayNames(classes=classes, platforms=platforms, kinds=kinds, platform_classes=platform_classes,
                        paths=paths, usual=usual_measures(metadata, measures) if metadata is not None else {})


def kind_label_of(names: DisplayNames, platform: Any, kind: Any, held: Sequence[ObjectRef] = ()) -> str | None:
    """Falls back to a held object of the same platform and kind when this turn's names have none."""
    label = names.kind_label(platform, kind)
    if label:
        return label
    for obj in held:
        if obj.kind == kind and (platform is None or obj.platform == platform) and obj.kind_label:
            return obj.kind_label
    return None


def row_label(row: Mapping[str, Any], key: str, names: DisplayNames = NO_NAMES,
              held: Sequence[ObjectRef] = ()) -> str | None:
    """The row's own stored label wins over this turn's names."""
    own = _label(row.get(f"{key}_label"))
    if own:
        return own
    value = row.get(key)
    if key == "platform":
        return names.platform_label(value)
    if key == "class":
        return names.class_label(value)
    if key == "kind":
        return kind_label_of(names, row.get("platform"), value, held)
    return None


def kind_nouns(label: str | None, key: str | None) -> tuple[str, str]:
    """How a sentence counts objects of a kind: NG's label and its plural ("VM", "VMs"); the key said as words when
    NG gives no label ("port mapping", "port mappings"); "object" and "objects" when the kind is not known."""
    if label:
        return label, plural_of(label)
    if key:
        return key_words(key), plural_of(key_words(key))
    return "object", "objects"


def objects_words(names: DisplayNames, scope: Mapping[str, Any], held: Sequence[ObjectRef] = (),
                  under: str | None = None) -> str | None:
    """The objects of a scope as a sentence names them by NG's labels: 'the FortiSwitch Ports under Switch01', 'the
    Commvault objects', 'the LAN objects'; None for a scope that names none of them."""
    platform = scope.get("platform") if isinstance(scope.get("platform"), str) else None
    kind = scope.get("kind") if isinstance(scope.get("kind"), str) else None
    class_ = scope.get("class") if isinstance(scope.get("class"), str) else None
    platform_said = (names.platform_label(platform) or key_words(platform)) if platform else None
    if kind:
        noun = join_platform_kind(platform_said, kind_nouns(kind_label_of(names, platform, kind, held), kind)[1])
    else:
        area = platform_said or ((names.class_label(class_) or key_words(class_)) if class_ else None)
        noun = f"{area} objects" if area else ("objects" if under else None)
    if noun is None:
        return None
    return f"the {noun} under {under}" if under else f"the {noun}"


def object_path(obj: ObjectRef, names: DisplayNames = NO_NAMES) -> str | None:
    """Falls back to compose.links' menu tables until NG sends the path itself."""
    return names.path_of(obj.item_id) or ui_path_of(obj.class_, obj.platform, obj.kind, obj.item_id,
                                                    class_of=names.class_of)


def row_path(row: Mapping[str, Any], names: DisplayNames = NO_NAMES) -> str | None:
    """Falls back to the menu tables when the row gives platform, kind and item id."""
    own = row_ui_path(dict(row))
    if own:
        return own
    platform = _first(row, "platform", "hw_type")
    kind = _first(row, "kind", "subsystem")
    item_id = row.get("item_id")
    class_ = row.get("class") if isinstance(row.get("class"), str) else None
    if not (isinstance(platform, str) and isinstance(kind, str) and isinstance(item_id, str)):
        return None
    return names.path_of(item_id) or ui_path_of(class_, platform, kind, item_id, class_of=names.class_of)


def _first(row: Mapping[str, Any], *keys: str) -> Any:
    for key in keys:
        value = row.get(key)
        if value is not None and value != "":
            return value
    return None


def ref_label(obj: ObjectRef, names: DisplayNames = NO_NAMES) -> dict[str, Any]:
    return {"ref": obj.ref, "label": obj.name, "item_id": obj.item_id,
            "platform": obj.platform, "platform_label": names.platform_label(obj.platform),
            "kind": obj.kind, "kind_label": obj.kind_label or names.kind_label(obj.platform, obj.kind),
            "link": object_path(obj, names)}


def label_only(label: str, *, ref: str | None = None, link: str | None = None) -> dict[str, Any]:
    """RefLabel for something that is not an NG object - a set, a report, an NG page - named by its label alone."""
    return {"ref": ref, "label": label, "item_id": None, "platform": None, "platform_label": None, "kind": None,
            "kind_label": None, "link": link}


def printed_unit(row_unit: Any = None, measure: MeasureRef | None = None) -> str | None:
    """Falls back to the measure's unit when the row gives none."""
    if printable_unit(row_unit) is not None or measure is None:
        return printable_unit(row_unit)
    return printable_unit(measure.unit, shortcut=measure.shortcut)


def unit_key_for(printed: str | None, row_unit: Any = None, measure: MeasureRef | None = None) -> str | None:
    """Only falls back to the measure's unit key when it prints the same as the row's (a row scaled to GiB is not
    in the measure's bytes)."""
    own = unit_key_of(row_unit)
    if own is not None:
        return own
    if measure is not None and printable_unit(measure.unit, shortcut=measure.shortcut) == printed:
        return unit_key_of(measure.unit)
    return None


def measure_label(measure: MeasureRef, unit: Any = None) -> dict[str, Any]:
    """Includes precision only when NG's metric definition gives one; the client rounds by size without it."""
    printed = printed_unit(unit, measure)
    label: dict[str, Any] = {"ref": measure.ref, "label": measure_name(measure), "key": measure.key,
                             "unit": printed, "unit_key": unit_key_for(printed, unit, measure)}
    if measure.precision is not None:
        label["precision"] = measure.precision
    return label


def computed_label(label: str, *, ref: str | None = None, key: str | None = None, unit: str | None = None,
                   unit_key: str | None = None) -> dict[str, Any]:
    """MeasureLabel of a table column or of a value code computed from a table row: NG's key, ref and unit key only
    when the column is one of NG's measures."""
    return {"ref": ref, "label": label, "key": key, "unit": unit, "unit_key": unit_key}


def property_label(ref: str | None, label: str, *, key: str | None, unit: Any = None) -> dict[str, Any]:
    """MeasureLabel of a configuration property read by its key (the ref may be gone)."""
    printed = printable_unit(unit)
    return {"ref": ref, "label": label, "key": key, "unit": printed, "unit_key": unit_key_of(unit)}


#: Ids and raw structures never show as a cell (a name's link already carries the id); exports only.
EXPORT_ONLY_KINDS = ("id", "json")


def column(key: str, label: str, *, kind: str = "text", unit: Any = None, unit_key: Any = None,
           show: str | None = None, palette: str | None = None, empty_text: str | None = None,
           precision: int | None = None) -> dict[str, Any]:
    """An id or raw-structure column is forced to export-only regardless of what the tool said; a count's column
    prints no unit."""
    printed = None if is_count(unit, unit_key) else printable_unit(unit)
    made: dict[str, Any] = {"key": key, "label": label, "unit": printed, "kind": kind,
                            "unit_key": unit_key_of(unit_key) or unit_key_of(unit)}
    shown = "export" if kind in EXPORT_ONLY_KINDS else show
    if shown in ("row", "detail", "export"):
        made["show"] = shown
    if palette in ("health", "advisor", "alerts", "switch"):
        made["palette"] = palette
    if isinstance(empty_text, str) and empty_text.strip():
        made["empty_text"] = " ".join(empty_text.split())[:60]
    if isinstance(precision, int) and not isinstance(precision, bool) and 0 <= precision <= 12:
        made["precision"] = precision
    return made


def column_of(held: Any) -> dict[str, Any]:
    return column(held.key, held.label, kind=held.kind, unit=held.unit, unit_key=held.unit_key or held.unit,
                  show=held.show, palette=held.palette, empty_text=held.empty_text, precision=held.precision)

#: What a cell says in place of a structure NG gave that no cell type says in words: the structure itself goes to
#: the JSON export, never into a cell a person reads.
STRUCTURE_TEXT = "in the JSON export"
#: How many names a list cell says before "+ N more"; a list one longer is said whole.
NAMES_IN_CELL = 2
#: The most named items a list cell carries for its details and exports.
MAX_CELL_ITEMS = 100
#: The words of a switch (a report or a job enabled or not) and how a person reads them.
SWITCH_WORDS = {"enabled": "Enabled", "disabled": "Disabled", "paused": "Paused", "unknown": "Unknown"}


_in_app = in_app_path


def status_cell(word: Any, *, palette: str | None = None) -> dict[str, Any] | None:
    """A switch word is capitalized ("Enabled"); any other palette's word is shown as NG wrote it."""
    text = " ".join(str(word).split()) if word is not None else ""
    if not text:
        return None
    said = SWITCH_WORDS.get(text.casefold(), text) if palette == "switch" else text
    return {"text": said, "status": text}


def structure_cell(value: Any) -> dict[str, Any]:
    """Raw JSON never stands in a cell a person reads; it goes to the export instead."""
    return {"text": STRUCTURE_TEXT, "raw": value}


def schedule_cell(value: Any) -> dict[str, Any] | None:
    """A schedule that can't be put in words says so, never falling back to raw JSON."""
    if value is None:
        return None
    text, zone = schedule_words(value)
    if text is None:
        return {"text": "a schedule this chat cannot put in words", "timezone": zone, "raw": value}
    return {"text": text, "timezone": zone, "raw": value}


def _named_item(value: Any) -> dict[str, Any] | None:
    if isinstance(value, str):
        text = " ".join(value.split())
        return {"text": text} if text else None
    if not isinstance(value, dict):
        return None
    name = next((value[key] for key in ("name", "label", "text") if isinstance(value.get(key), str)
                 and value[key].strip()), None)
    if name is None:
        return None
    item: dict[str, Any] = {"text": " ".join(name.split())}
    link = _in_app(value.get("link")) or _in_app(value.get("ui_path"))
    if link:
        item["link"] = link
    if isinstance(value.get("item_id"), str) and value["item_id"].strip():
        item["item_id"] = value["item_id"]
        if value.get(LINK_ONLY) is True:
            item[LINK_ONLY] = True
    if isinstance(value.get("note"), str) and value["note"].strip():
        item["note"] = " ".join(value["note"].split())[:120]
    return item


def names_cell(value: Any) -> dict[str, Any] | None:
    """E.g. "Test_mail, lukas + 3 more". Falls back to a structure cell when no item in the list has a name."""
    if value is None:
        return None
    listed = value if isinstance(value, list) else [value]
    items = [one for one in (_named_item(raw) for raw in listed) if one is not None]
    if not items:
        return None if not listed else structure_cell(value)
    names = [one["text"] for one in items]
    more = len(names) - NAMES_IN_CELL if len(names) > NAMES_IN_CELL + 1 else 0
    text = ", ".join(names[:len(names) - more]) + (f" + {more} more" if more else "")
    return {"text": text, "items": items[:MAX_CELL_ITEMS], "more": more, "raw": value}


def named_cell(text: str, *, link: Any = None, item_id: Any = None, key: Any = None) -> dict[str, Any]:
    cell: dict[str, Any] = {"text": text}
    if isinstance(item_id, str) and item_id.strip():
        cell["item_id"] = item_id
    if _in_app(link):
        cell["link"] = link
    if isinstance(key, (str, int)) and not isinstance(key, bool) and str(key).strip():
        cell["key"] = str(key)
    return cell


def link_cell(text: str, *, item_id: Any, link: Any = None) -> dict[str, Any]:
    """Marked link_only: the row shows nothing of that object but its name, so the access check skips it."""
    cell = named_cell(text, link=link, item_id=item_id)
    if "item_id" in cell:
        cell[LINK_ONLY] = True
    return cell


def page_card(label: str, link: str) -> dict[str, Any]:
    """No value and nothing to copy or save - the page's name is the link."""
    return {"subject": label_only(label, link=link), "measure": None, "window": None, "value": None, "at": None,
            "delta": None, "status": None, "status_palette": None, "page_link": True}


def relation_node(*, node_id: str, label: str, kind: Any = None, platform: Any = None, item_id: Any = None,
                  link: str | None = None, asked: bool, muted: bool = False, kind_label: str | None = None,
                  names: DisplayNames = NO_NAMES) -> dict[str, Any]:
    kind_key = str(kind) if kind else None
    platform_key = str(platform) if platform else None
    return {"id": node_id, "label": label, "kind": kind_key,
            "kind_label": kind_label or names.kind_label(platform_key, kind_key),
            "platform": platform_key, "platform_label": names.platform_label(platform_key),
            "item_id": str(item_id) if item_id else None, "link": link, "asked": asked, "muted": muted}


def object_node(obj: ObjectRef, *, asked: bool, names: DisplayNames = NO_NAMES) -> dict[str, Any]:
    return relation_node(node_id=obj.ref, label=obj.name, kind=obj.kind, platform=obj.platform, item_id=obj.item_id,
                         link=object_path(obj, names), asked=asked, kind_label=obj.kind_label, names=names)


def _tidy(number: Any) -> Any:
    """A bin edge without the float noise of NG's sums (42.599999999999994 -> 42.6); a whole number stays one."""
    if isinstance(number, int) or not _number(number):
        return number
    return float(f"{number:.12g}")


def histogram_head(raw: Mapping[str, Any], names: DisplayNames = NO_NAMES,
                   held: Sequence[ObjectRef] = ()) -> dict[str, Any]:
    """Only the last bin includes its upper bound."""
    bins = [one for one in raw.get("bins") or [] if isinstance(one, dict)]
    shaped = []
    for index, one in enumerate(bins):
        lower, upper, count = one.get("lower"), one.get("upper"), one.get("count")
        if not (_number(lower) and _number(upper) and _number(count)):
            continue
        inclusive = one.get("upper_inclusive")
        shaped.append({"lower": _tidy(lower), "upper": _tidy(upper),
                       "upper_inclusive": bool(inclusive) if isinstance(inclusive, bool) else index == len(bins) - 1,
                       "count": int(count)})

    def count(name: str) -> int:
        value = raw.get(name)
        return int(value) if _number(value) and value >= 0 else 0

    platform, kind = str(raw.get("platform") or ""), str(raw.get("kind") or "")
    return {"platform": platform, "platform_label": _label(raw.get("platform_label")) or names.platform_label(platform),
            "kind": kind, "kind_label": _label(raw.get("kind_label")) or kind_label_of(names, platform, kind, held),
            "key": str(raw.get("key") or ""), "label": raw.get("label") if isinstance(raw.get("label"), str) else None,
            "unit": printable_unit(raw.get("unit"), shortcut=raw.get("unit_shortcut")),
            "item_count": count("item_count"), "measured_count": count("measured_count"),
            "missing_count": count("missing_count"), "bins": shaped}


TONES = ("cannot_answer", "nothing_found", "question")
#: The kinds of claim that found nothing (a count of 0 as well).
NOTHING_KINDS = ("absence", "none_passed")


def claim_tone(claim: Mapping[str, Any]) -> str | None:
    """From the claim's kind alone."""
    kind = claim.get("kind")
    if kind == "unavailable":
        return "cannot_answer"
    if kind in NOTHING_KINDS or (kind == "count" and claim.get("count") == 0):
        return "nothing_found"
    if kind == "question":
        return "question"
    return None


def block_tone(block_type: str, claims: Iterable[Mapping[str, Any]]) -> str | None:
    """A text block takes the tone its claims share; none when they differ."""
    if block_type == "question":
        return "question"
    if block_type != "text":
        return None
    tones = {claim_tone(claim) for claim in claims}
    return tones.pop() if len(tones) == 1 else None


__all__ = ["DisplayNames", "EXPORT_ONLY_KINDS", "NO_NAMES", "STRUCTURE_TEXT", "TONES", "block_tone", "claim_tone",
           "column", "column_of", "grains_in", "histogram_head", "kind_label_of", "kind_nouns", "label_only",
           "link_cell", "measure_label", "named_cell", "names_cell", "names_from", "object_node", "object_path",
           "objects_words",
           "page_card", "printed_unit", "property_label", "ref_label", "relation_node", "row_label", "row_path",
           "schedule_cell", "status_cell", "structure_cell", "unit_key_for"]
