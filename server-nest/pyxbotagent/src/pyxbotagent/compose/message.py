"""Assembles the assistant's Message from composed claims: groups claims into blocks by kind/merge key, adds
"partial" badges for named-but-unanswered objects, and runs everything through the plain-text gate."""

from __future__ import annotations

import calendar
import re
from datetime import datetime
from typing import Any, Iterable, Mapping
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from ..core.ids import block_id, new_uuid
from ..core.model import MESSAGE_CONTRACT
from ..core.product import product_words
from ..core.threads import Usage
from .asked import partial_badges  # noqa: F401  (said here before the ask was checked)
from .base import Composed, Part, window_label
from .display import block_tone, claim_tone, column, kind_nouns, named_cell
from .pages import with_name_links
from .pairs import pair_title
from .plain import plain_message, plain_parts
from .sentences import (NAMES_SAID, TimesSaid, listed_names, moment, nothing_sentence, search_variants_sentence, span_phrase,
                        step_adjective, times_of, window_phrase)
from .tables import INLINE_ROWS

# merge keys gathered across the whole answer, not just consecutive parts
_GATHERED = ("property",)
_CARD_COLUMNS = [column("property", "Property"), column("value", "Value")]
_CARD_TIME_COLUMN = column("as_of", "As read", kind="time")
# text parts only merge with others of the same tone
_TEXT = ("text",)
# series beyond this are hidden in the chart legend; the sentence notes it
CHART_SERIES_SHOWN = 5
TABLE_ROWS_SHOWN = 5
SERIES_HIDDEN_SAYS = (f"The chart shows the first {CHART_SERIES_SHOWN} series; the rest can be switched on in its "
                      "legend.")


def _merge_key(part: Part) -> tuple[Any, ...] | None:
    """Merge key for grouping; text parts also key on tone, resolved after the claim is finalized."""
    if part.merge == _TEXT:
        return _TEXT + (claim_tone(part.claim),)
    return part.merge


def _paired(group: list[Part]) -> bool:
    """True for a chart holding both sides of an in/out (read/write) pair."""
    return len({part.pair.rank for part in group if part.pair is not None}) > 1


def _pair_of(groups: list[list[Part]], part: Part) -> list[Part] | None:
    """The chart of the other side of the pair this part is one side of, if the answer already has it."""
    side = part.pair
    if side is None:
        return None
    for group in groups:
        if any(one.pair is None or one.pair.shared != side.shared for one in group):
            continue
        other = [one for one in group if one.pair.rank != side.rank]
        # one read per side: a second read of the same side is a chart of its own
        same = [one for one in group if one.pair.rank == side.rank]
        if other and all(one.pair.joins(side) for one in other) and all(one.merge == part.merge for one in same):
            return group
    return None


def _said_before(groups: list[list[Part]], part: Part) -> list[Part] | None:
    """The earlier text block that already says this part's sentence word for word: it is said there, once."""
    if part.block != "text" or part.merge != _TEXT:
        return None
    for group in groups:
        if group[0].block == "text" and _merge_key(group[0]) == _merge_key(part) \
                and any(one.claim["text"] == part.claim["text"] for one in group):
            return group
    return None


def drawn_together(parts: list[Part]) -> list[list[Part]]:
    """The parts of an answer by the block each is drawn in."""
    return _groups(parts)


def _groups(parts: list[Part]) -> list[list[Part]]:
    """Groups consecutive same-key parts into a block; "gathered" keys (object-card rows) group across the whole
    answer instead, capped at INLINE_ROWS per block. The other side of an in/out pair joins its first side's chart
    wherever it stands."""
    groups: list[list[Part]] = []
    gathered: dict[Any, list[Part]] = {}
    for part in parts:
        if part.merge is not None and part.merge[0] in _GATHERED:
            held = gathered.get(part.merge)
            if held is not None and len(held) < INLINE_ROWS:
                held.append(part)
            else:
                gathered[part.merge] = [part]
                groups.append(gathered[part.merge])
            continue
        last = groups[-1][0] if groups else None
        said = _said_before(groups, part)
        # a pair's chart takes only its own sides (_pair_of), never the next object of either read
        if (last is not None and part.merge is not None and _merge_key(last) == _merge_key(part)
                and last.block == part.block and last.merge[0] not in _GATHERED and not _paired(groups[-1])):
            groups[-1].append(part)
        elif said is not None:
            said.append(part)
        elif (paired := _pair_of(groups, part)) is not None:
            paired.append(part)
        else:
            groups.append([part])
    return groups


def _unique(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for item in items:
        if item not in out:
            out.append(item)
    return out


def _said_once(sentences: list[str]) -> list[str]:
    """A block's sentences, each said once."""
    return list(dict.fromkeys(sentence for sentence in sentences if sentence))


#: What two empty reads' sentences may differ in and still be said as one, listing theirs with "or".
_JOINED = ("measure",)


def _nothing_texts(group: list[Part], texts: list[str]) -> list[str]:
    """Combine only equivalent read contexts, preserving each verified claim's own text."""
    # the texts already passed the gate, which says the product as XorMon
    held = [part.nothing if isinstance(part.nothing, dict)
            and product_words(str(part.nothing.get("said") or "")) == product_words(text) else None
            for part, text in zip(group, texts)]
    out: list[str | None] = list(texts)
    for at, one in enumerate(held):
        if one is None or not one.get("search") or out[at] is None:
            continue
        same = [index for index in range(at + 1, len(held)) if held[index] is not None
                and out[index] is not None and held[index].get("search")
                and one["context"] == held[index]["context"]
                and _alike(one["search"], held[index]["search"], "match")]
        if not same:
            continue
        matches = [held[index]["search"]["match"] for index in [at, *same]]
        if len(set(matches)) < 2:
            continue
        out[at] = search_variants_sentence(**{key: value for key, value in one["search"].items() if key != "match"},
                                           matches=matches)
        for index in same:
            out[index] = None
    for at, one in enumerate(held):
        if out[at] is None:
            continue
        for index in range(at + 1, len(held)):
            other = held[index]
            if (out[index] == out[at] and ((one is None and other is None)
                    or (one is not None and other is not None and one["context"] == other["context"]))):
                out[index] = None
    for field in _JOINED:
        for at, one in enumerate(held):
            if one is None or not one.get("kwargs") or out[at] is None:
                continue
            same = [other for other in range(at + 1, len(held)) if held[other] is not None and held[other].get("kwargs")
                    and out[other] is not None and one["context"] == held[other]["context"]
                    and _alike(one["kwargs"], held[other]["kwargs"], field)]
            if not same:
                continue
            values = list(dict.fromkeys(str(held[index]["kwargs"][field]) for index in [at, *same]
                                        if held[index]["kwargs"].get(field)))
            kwargs = {**one["kwargs"], field: listed_names(values, "or")}
            joined = nothing_sentence(kwargs.pop("key"), **kwargs) if len(values) > 1 else None
            if joined is None:
                continue
            out[at] = joined
            held[at] = {**one, "kwargs": {**kwargs, "key": one["kwargs"]["key"]}}
            for index in same:
                out[index], held[index] = None, None
    return [one for one in out if one is not None]


def _alike(one: dict[str, Any], other: dict[str, Any], field: str) -> bool:
    return all(one.get(key) == other.get(key) for key in set(one) | set(other) if key != field)


def _window_key(window: Any) -> tuple[Any, ...] | None:
    if not isinstance(window, dict):
        return None
    return window.get("label"), window.get("from"), window.get("to"), window.get("timezone")


def _sentence(part: Part, said: set[tuple[Any, ...]]) -> str:
    """The part's sentence as the answer says it: without its window once an earlier sentence said that window, whole
    otherwise (the claim keeps its whole sentence either way)."""
    window = part.claim.get("window")
    key = _window_key(window)
    text = part.claim["text"]
    if key is None:
        return _laid_out(part, text)
    if key in said and part.short:
        return part.short
    if window_phrase(window) in text or span_phrase(window) in text:
        said.add(key)
    return text


def _laid_out(part: Part, text: str) -> str:
    """A verdict in paragraphs and a list of devices, with whatever was said after it as paragraphs of its own; the
    sentence as it is once anything rewrote the verdict itself."""
    if part.layout is None:
        return text
    whole = part.layout.sentence()
    if not text.startswith(whole):
        return text
    after = text[len(whole):].strip()
    return part.layout.markdown() + (f"\n\n{after}" if after else "")


def _text_config(group: list[Part], said: set[tuple[Any, ...]] | None = None) -> dict[str, Any]:
    """Text block config: deduped sentences, their citations, and images (omitted if none)."""
    said = set() if said is None else said
    markdown = []
    citations: list[dict[str, Any]] = []
    images: list[str] = []
    captions: dict[str, str] = {}
    plain: list[Part] = []
    for part in group:
        if part.config and "markdown" in part.config:
            markdown.append(part.config["markdown"])
            citations += part.config.get("citations") or []
            images += [one for one in part.config.get("images") or [] if one not in images]
            captions.update({image: caption for image, caption in zip(part.config.get("images") or [],
                                                                      part.config.get("image_captions") or [])
                             if caption})
        else:
            plain.append(part)
    sentences = _nothing_texts(plain, [_sentence(part, said) for part in plain])
    config: dict[str, Any] = {"markdown": "\n\n".join(_said_once(markdown) + sentences),
                              "citations": _unique(citations)}
    if images:
        config["images"] = images[:8]
        if any(captions.get(image) for image in config["images"]):
            config["image_captions"] = [captions.get(image, "") for image in config["images"]]
    return config


def _relations_config(group: list[Part]) -> dict[str, Any]:
    config = dict(group[0].config or {})
    nodes: dict[str, dict[str, Any]] = {}
    edges: list[dict[str, Any]] = []
    for part in group:
        for node in (part.config or {}).get("nodes") or []:
            held = nodes.get(node["id"])
            if held is None:
                nodes[node["id"]] = dict(node)
            else:
                held["asked"] = held["asked"] or node["asked"]
        edges += (part.config or {}).get("edges") or []
    config["nodes"] = list(nodes.values())[:200]
    config["edges"] = _unique(edges)
    return config


def _distribution_config(group: list[Part]) -> dict[str, Any]:
    config = dict(group[0].config or {})
    config["histograms"] = _unique([one for part in group for one in (part.config or {}).get("histograms") or []])
    return config


def _objects(group: list[Part]) -> set[str]:
    return {one["subject"]["ref"] for part in group for one in (part.config or {}).get("series") or []}


def _series_label(one: dict[str, Any], group: list[Part]) -> str:
    """A pair's sides are told apart by their measure; over several objects, by the object and its measure."""
    if not _paired(group):
        return one["label"]
    if len(_objects(group)) > 1:
        return f"{one['label']} {one['measure']['label']}"
    return one["measure"]["label"]


def _chart_series(group: list[Part]) -> list[dict[str, Any]]:
    """The series of a chart's parts, in the order of the parts, each object's measure once; the sides of a pair
    are told apart by their measure, not their one object."""
    series: list[dict[str, Any]] = []
    seen: set[Any] = set()
    for part in group:
        for one in (part.config or {}).get("series") or []:
            key = (one["subject"]["ref"], (one.get("measure") or {}).get("ref"))
            if key not in seen:
                seen.add(key)
                series.append({**one, "label": _series_label(one, group)} if _paired(group) else one)
    return series


def _chart_title(group: list[Part]) -> str | None:
    """NG's own title when the parts show every key of one chart on NG's page, else the pair's title, else the
    measure's."""
    shown = [part.page_chart for part in group]
    first = shown[0]
    if first is not None and all(one is not None and one.title == first.title for one in shown) \
            and {one.key for one in shown} == first.keys:
        return first.title
    if _paired(group):
        return pair_title([part.title or "" for part in group])
    return group[0].title


def _series_switched_off(group: list[Part]) -> int:
    """Series hidden in the legend: only for a multi-object course (its sentence/table account for them); other
    charts always draw everything."""
    if not _courses(group):
        return 0
    return max(0, len(_chart_series(group)) - CHART_SERIES_SHOWN)


def _timeseries_config(group: list[Part]) -> dict[str, Any]:
    config = dict(group[0].config or {})
    series = _chart_series(group)
    drawn = len(series) - _series_switched_off(group)
    config["series"] = [one if index < drawn else {**one, "hidden": True} for index, one in enumerate(series)]
    if len(series) > 1:
        config["stats"] = None  # the stats of one series say nothing of the others
    return config


def _card(group: list[Part]) -> tuple[dict[str, Any], str]:
    """Object property card: one row per property, read time in the title (or its own column if times differ);
    rows come from the claims, not paged stored data."""
    cards = [part.card or {} for part in group]
    times = list(dict.fromkeys(card.get("as_of") for card in cards))
    columns = [dict(one) for one in _CARD_COLUMNS]
    rows: list[list[Any]] = []
    for card in cards:
        row: list[Any] = [card.get("property"), card.get("value")]
        if len(times) > 1:
            row.append({"text": card.get("as_read"), "time": card.get("as_of")} if card.get("as_of") else None)
        rows.append(row)
    if len(times) > 1:
        columns.append(dict(_CARD_TIME_COLUMN))
    title = f"{cards[0].get('subject')}"
    if len(times) == 1 and cards[0].get("as_read"):
        title += f" (as read {cards[0]['as_read']})"
    config = {"columns": columns, "rows_inline": rows, "data_ref": cards[0].get("data_ref"), "total_rows": len(rows),
              "order": None, "status_palette": None, "collapsed": False, "window": None}
    return config, title


def _block(group: list[Part], said: set[tuple[Any, ...]] | None = None) -> dict[str, Any]:
    first = group[0]
    kind = first.block
    config = first.config
    title = first.title
    if first.merge is not None and first.merge[0] == "property" and len(group) >= 2:
        kind = "table"
        config, title = _card(group)
    elif first.merge is not None and first.merge[0] == "existence":
        if len(group) >= 2:
            # the listing's own words when it was read whole ("8 Dell Compellent Hosts on compellent01")
            kind, title = "table", first.title or f"{len(group)} listed"
        else:
            kind, config, title = "text", _text_config(group, said), None
    elif kind == "text":
        config = _text_config(group, said)
    elif kind == "relations":
        config = _relations_config(group)
    elif kind == "distribution":
        config = _distribution_config(group)
    elif kind == "timeseries":
        config = _timeseries_config(group)
        title = _chart_title(group)
    texts = [(part.fallback or part.claim["text"]).replace("\n\n", " ") for part in group]
    fallback = " ".join(_said_once(_nothing_texts(group, texts) if kind == "text" else texts))
    return {"id": "", "type": kind, "state": "ready", "title": title, "fallback_text": fallback,
            "claim_ids": [part.claim["id"] for part in group],
            "badges": _unique([badge for part in group for badge in part.badges]), "error": None,
            "tone": block_tone(kind, [part.claim for part in group]), "config": config}


def _courses(group: list[Part]) -> list[Part]:
    """Parts forming a multi-object course (2+), shown as one group above the chart; empty otherwise. A pair drawn
    over several objects is such a course too; a pair of one object is not."""
    said = [part for part in group if part.said_above and part.block == "timeseries"]
    if len(said) < 2 or (_paired(group) and len(_objects(said)) < 2):
        return []
    return said


def _subject_of(part: Part) -> dict[str, Any]:
    series = (part.config or {}).get("series") or [{}]
    return series[0]


def _courses_sentence(said: list[Part], switched_off: int, windows: set[tuple[Any, ...]] | None = None) -> str:
    """e.g. "CPU usage of app01, app02 and web01 today so far (...)." - measure, the objects (how many of what kind
    when there are more than a sentence names) and the window once, noting hidden series."""
    window = said[0].claim.get("window")
    if windows is not None and _window_key(window) is not None:
        windows.add(_window_key(window))
    # a pair's chart holds each object twice, once per side
    subjects = [_subject_of(part).get("subject") or {} for part in said]
    names = [one for one in dict.fromkeys(str(subject.get("label") or "") for subject in subjects) if one]
    if len(names) > NAMES_SAID:
        # too many to name: how many of what kind, the table beside names each
        kinds = {(subject.get("kind"), subject.get("kind_label")) for subject in subjects}
        key, label = next(iter(kinds)) if len(kinds) == 1 else (None, None)
        count = len(_objects(said)) if _paired(said) else len(said)
        subject = f"{count} {kind_nouns(label, key)[1] if key else 'objects'}"
    else:
        subject = listed_names(names)
    head = f"{_chart_title(said) or ''} of {subject}" if subject else (_chart_title(said) or "")
    sentence = f"{' '.join(one for one in (head.strip(), window_phrase(window)) if one)}."
    return f"{sentence} {SERIES_HIDDEN_SAYS}" if switched_off else sentence


def _window_shown(part: Part, window: dict[str, Any] | None) -> dict[str, Any] | None:
    """The window as the part's own block shows it (its "assumed" mark may already be said above), else the claim's."""
    shown = (part.config or {}).get("window")
    return dict(shown) if isinstance(shown, dict) else window_label(window) if window else None


def _shown_with_of(part: Part) -> dict[str, Any]:
    """The other lines of NG's chart a course's claim says, by label."""
    return {one["label"]: one["value"]["number"] for one in part.claim.get("beside") or []
            if one.get("what") == "shown_with" and one.get("label")}


def _shown_with_every(said: list[Part]) -> list[str]:
    """Lines of NG's chart every course of a table says: each becomes a column."""
    held = [_shown_with_of(part) for part in said]
    return [label for label in held[0] if all(label in one for one in held[1:])] if held else []


def _courses_table(group: list[Part]) -> dict[str, Any] | None:
    """Table of a multi-object course: one row per object with average/highest-point (its newest sample for right
    now), built from the claims themselves (never paged - the block holds every row the chart draws). None for any
    other group."""
    said = _courses(group)
    if not said:
        return None
    first = said[0].claim
    window = first.get("window") or {}
    zone = window.get("timezone")
    measure = _subject_of(said[0]).get("measure") or {}
    unit = (first.get("value") or {}).get("unit")
    unit_key = measure.get("unit_key")
    # a course read for right now is said as each object's newest sample and when it was taken
    newest = first.get("values_mode") == "last"
    if newest:
        columns = [column("subject", "Object", kind="link"),
                   column("latest", "Latest", kind="number", unit=unit, unit_key=unit_key),
                   column("when", "As of", kind="time")]
    else:
        of_step = (first.get("peak") or {}).get("of_step")
        highest = f"Highest {step_adjective(of_step)} average" if of_step else "Peak"
        columns = [column("subject", "Object", kind="link"),
                   column("average", "Average", kind="number", unit=unit, unit_key=unit_key),
                   column("highest", highest, kind="number", unit=unit, unit_key=unit_key),
                   column("when", "When", kind="time")]
    shown = _shown_with_every(said)
    columns += [column(f"shown_{index}", label, kind="number", unit=unit, unit_key=unit_key)
                for index, label in enumerate(shown)]
    rows: list[list[Any]] = []
    for part in said:
        series = _subject_of(part)
        subject = series.get("subject") or {}
        peak = part.claim.get("peak") or {}
        at = part.claim.get("at") if newest else peak.get("at")
        numbers = [(part.claim.get("value") or {}).get("number")]
        if not newest:
            numbers.append((peak.get("value") or {}).get("number"))
        label = _series_label(series, group) if series.get("label") else subject.get("label")
        lines = _shown_with_of(part)
        rows.append([named_cell(label or "", item_id=subject.get("item_id"),
                                link=subject.get("link")),
                     *numbers, {"text": moment(at, zone), "time": at} if isinstance(at, int) else None,
                     *[lines[one] for one in shown]])
    reference = _subject_of(said[0]).get("data_ref")
    config = {"columns": columns, "rows_inline": rows,
              "data_ref": {**reference, "series_index": None} if isinstance(reference, dict) else reference,
              "total_rows": len(rows), "order": None, "status_palette": None, "collapsed": False,
              "window": _window_shown(said[0], window), "shown_first": TABLE_ROWS_SHOWN}
    claims = [part.claim for part in said]
    return {"id": "", "type": "table", "state": "ready", "title": None,
            "fallback_text": " ".join(_said_once([claim["text"] for claim in claims])),
            "claim_ids": [claim["id"] for claim in claims], "badges": [], "error": None,
            "tone": block_tone("table", claims), "config": config}


def _said_above(group: list[Part], windows: set[tuple[Any, ...]] | None = None) -> dict[str, Any] | None:
    """Text block shown above a chart (same claims as the chart); a multi-object course gets one summary sentence,
    with per-object numbers in the table beside it. A pair's chart has no numbers of its own: both sides' sentences
    stand above it."""
    windows = set() if windows is None else windows
    said = [part for part in group if part.said_above or _paired(group)]
    if not said:
        return None
    if _courses(group):
        sentence = _courses_sentence(said, _series_switched_off(group), windows)
        return {"id": "", "type": "text", "state": "ready", "title": None, "fallback_text": sentence,
                "claim_ids": [part.claim["id"] for part in said], "badges": [], "error": None,
                "tone": block_tone("text", [part.claim for part in said]),
                "config": {"markdown": sentence, "citations": []}}
    sentences = _said_once([_sentence(part, windows) for part in said])
    fallback = _said_once([part.claim["text"] for part in said])
    return {"id": "", "type": "text", "state": "ready", "title": None, "fallback_text": " ".join(fallback),
            "claim_ids": [part.claim["id"] for part in said], "badges": [], "error": None,
            "tone": block_tone("text", [part.claim for part in said]),
            "config": {"markdown": "\n\n".join(sentences), "citations": []}}


def blocks_of(composed: Composed) -> list[dict[str, Any]]:
    blocks: list[dict[str, Any]] = []
    # the windows the answer's sentences said so far, in the order the blocks are shown
    windows: set[tuple[Any, ...]] = set()
    for group in _groups(composed.parts):
        if _paired(group):
            # each object's sides together, the first side first
            order = list(dict.fromkeys(ref for part in group for ref in part.covers))
            group.sort(key=lambda part: (order.index(part.covers[0]) if part.covers else 0,
                                         part.pair.rank if part.pair.by_side else 0))
        above = _said_above(group, windows)
        if above is not None:
            blocks.append(above)
        table = _courses_table(group)
        if table is not None:
            blocks.append(table)
        blocks.append(_block(group, windows))
    for number, block in enumerate(blocks, start=1):
        block["id"] = block_id(number)
    return blocks


FOLLOW_UP = "Follow-up questions will be about {what}, unless you say otherwise"


def _period_words(label: str) -> str:
    # read after a noun, as the answer's own sentences say a period
    return f"in {label}" if label[:4].casefold() == "the " else label


def _subjects_of(part: Part) -> list[str]:
    """The objects a claim is about, each by its whole name; a comparison names each of its sides."""
    sides = (part.config or {}).get("sides") if part.block == "comparison" else None
    subjects = [side["subject"] for side in (sides if isinstance(sides, list) else [])
                if isinstance(side, dict) and isinstance(side.get("subject"), dict)]
    return [str(one["label"]) for one in subjects if one.get("label")] or [part.carries[0] if part.carries else ""]


def standing_of(composed: Composed) -> dict[str, Any] | None:
    """What a follow-up question will be about, from what the claims used; none without such a claim."""
    carrying = [part for part in composed.parts if part.carries is not None]
    carried = [part.carries for part in carrying if part.carries is not None]
    if not carried:
        return None

    def unique(values: list[str]) -> list[str]:
        return list(dict.fromkeys(value.strip() for value in values if value and value.strip()))

    subjects = unique([name for part in carrying for name in _subjects_of(part)])
    measures = unique([one[1] for one in carried])
    windows = unique([one[2] for one in carried])
    refs = unique([ref for one in carried for ref in one[3]])
    what = " of ".join(one for one in (listed_names(measures), listed_names(subjects)) if one)
    period = " and ".join(_period_words(one) for one in windows)
    return {"text": FOLLOW_UP.format(what=" ".join(one for one in (what, period) if one)), "refs": refs}


def zone_words(zone: str) -> str:
    """A zone as a person reads it: a place by its name, a zone of no place by its offset from UTC."""
    if "/" in zone and not zone.startswith("Etc/"):
        return zone
    try:
        held = ZoneInfo(zone)
    except (ValueError, ZoneInfoNotFoundError):
        return zone
    offsets = {datetime(2001, month, 1, tzinfo=held).utcoffset() for month in (1, 7)}
    if len(offsets) != 1:
        return zone
    minutes = int(offsets.pop().total_seconds()) // 60
    hours, rest = divmod(abs(minutes), 60)
    return f"UTC{'+' if minutes > 0 else '-'}{hours:02d}:{rest:02d}" if minutes else "UTC"


#: Keys of a block's config that hold data for code; everything else there is shown as it stands.
_NOT_SHOWN = frozenset({"timezone", "item_id", "link", "ref", "key", "data_ref", "unit_key"})
#: Blocks that show their sentence beside what they draw; every other block shows it only when it cannot be drawn.
_SENTENCE_SHOWN = frozenset({"distribution"})
# our own words say a time by its clock; one amid colons or after a dot, like a MAC or an address's port, is no time
_CLOCK = re.compile(r"(?<![\w:.])\d{1,2}:\d{2}(?![\w:])")
# NG's data shows a time only as moment() writes it, so a value that merely looks like a clock is not one
_MOMENT = re.compile(rf"\b(?:{'|'.join(calendar.month_abbr[1:])}) \d{{1,2}}(?:, \d{{4}})? \d{{2}}:\d{{2}}(?![\w:])")


def _strings(value: Any) -> Iterable[str]:
    if isinstance(value, str):
        yield value
    elif isinstance(value, dict):
        for key, one in value.items():
            if key not in _NOT_SHOWN:
                yield from _strings(one)
    elif isinstance(value, list):
        for one in value:
            yield from _strings(one)


def _config_of(block: dict[str, Any]) -> dict[str, Any]:
    return block["config"] if isinstance(block.get("config"), dict) else {}


def _written(block: dict[str, Any]) -> list[str]:
    """The words the composer itself wrote on the block, as against the NG data it shows."""
    texts = [block.get("title"), *[badge.get("text") for badge in block.get("badges") or []],
             _config_of(block).get("markdown") if block.get("type") == "text" else None,
             block.get("fallback_text") if block.get("type") in _SENTENCE_SHOWN else None]
    return [one for one in texts if isinstance(one, str)]


def _shown_texts(blocks: list[dict[str, Any]]) -> list[str]:
    """The texts the person sees of the drawn blocks."""
    return [text for block in blocks for text in (*_written(block), *_strings(_config_of(block)))]


def _is_ms(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def _draws_times(block: dict[str, Any]) -> bool:
    """Whether the block shows a time from its data, told only by what the composer typed as a time."""
    config = _config_of(block)
    window = config.get("window") if isinstance(config.get("window"), dict) else {}
    if block.get("type") == "timeseries" or _is_ms(config.get("at")):
        return True
    if block.get("type") in _SENTENCE_SHOWN and _is_ms(window.get("from")) and _is_ms(window.get("to")):
        return True
    timed = {index for index, one in enumerate(config.get("columns") or [])
             if isinstance(one, dict) and one.get("kind") == "time"}
    if any((isinstance(cell, dict) and _is_ms(cell.get("time"))) or (index in timed and cell not in (None, ""))
           for row in config.get("rows_inline") or [] if isinstance(row, list) for index, cell in enumerate(row)):
        return True
    return any(_MOMENT.search(text) for text in _strings(config))


def _zone_note(times: TimesSaid, blocks: list[dict[str, Any]]) -> dict[str, str] | None:
    """The zone of the times the person sees, said once, when they see a time and nothing they see names its zone."""
    windows = [block["config"].get("window") for block in blocks if isinstance(block.get("config"), dict)]
    zone = times.zone or next((one["timezone"] for one in windows if isinstance(one, dict) and one.get("timezone")),
                              None)
    if not zone:
        return None
    said = zone_words(zone)
    # the zone is named only as a whole word, not as letters inside a longer name or an offset like UTC+02:00
    words = "|".join(re.escape(one) for one in sorted({zone, said}, key=len, reverse=True))
    named = re.compile(rf"(?<![\w/+.:-])(?:{words})(?![\w/+-]|[.:]\w)")
    if any(named.search(text) for text in _shown_texts(blocks)):
        return None
    if not any(_draws_times(block) or any(_CLOCK.search(text) for text in _written(block)) for block in blocks):
        return None
    return {"kind": "note", "text": f"Times are in {said}, the time zone set in your user profile."}


def build_message(composed: Composed, *, thread_id: str, turn_seq: int, created_at: int,
                  trace: list[dict[str, Any]], usage: Usage | None, turn_ms: int | None,
                  extra_badges: list[dict[str, str]] | None = None, message_id: str | None = None,
                  known: Iterable[str] = (), keys: Mapping[str, str] | None = None) -> dict[str, Any]:
    """Builds the turn's ready Message; every person-facing text passes the plain-words gate before returning. The
    names its sentences and questions say are linked to their object's page beside the words (compose.pages)."""
    known = list(known) + list(composed.known)
    with times_of(composed.times or TimesSaid(now_ms=created_at)) as times:
        plain_parts(composed.parts, known)
        blocks = blocks_of(composed)
    extra = list(extra_badges or [])
    note = _zone_note(times, blocks)
    if note is not None:
        extra.append(note)
    if blocks and extra:
        blocks[0]["badges"] = blocks[0]["badges"] + [one for one in extra if one not in blocks[0]["badges"]]
    message = plain_message(_message(composed, blocks, thread_id=thread_id, turn_seq=turn_seq, created_at=created_at,
                                     trace=trace, usage=usage, turn_ms=turn_ms, message_id=message_id), known, keys)
    return with_name_links(message, composed, known)


def _message(composed: Composed, blocks: list[dict[str, Any]], *, thread_id: str, turn_seq: int, created_at: int,
             trace: list[dict[str, Any]], usage: Usage | None, turn_ms: int | None,
             message_id: str | None) -> dict[str, Any]:
    return {
        "schema_version": MESSAGE_CONTRACT,
        "id": message_id or new_uuid(),
        "thread_id": thread_id,
        "turn_seq": turn_seq,
        "role": "assistant",
        "state": "ready",
        "handler": "agent",
        "created_at": created_at,
        "blocks": blocks,
        "claims": [part.claim for part in composed.parts],
        "trace": list(trace),
        "usage": usage.to_json() if usage is not None else None,
        "standing": standing_of(composed),
        "error": None,
        "turn_ms": turn_ms,
    }
