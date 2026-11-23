"""find_concepts: NG's whole catalogue searched with the words the model chose. The model knows that a "dedup box" is
a Data Domain and that "SC" is a Compellent; code only matches its words with NG's own labels and keys - platforms,
kinds of objects with how many NG lists, metrics and properties (handed out as m_/p_ refs, as capabilities hands
them out), and keys a few objects of the best kinds store without NG declaring them (with the fields of the records
they hold). Nothing here decides by the person's sentence: every candidate comes from NG. It never refuses; when
no label or key matches, it answers the classes and platforms to choose from."""

from __future__ import annotations

import json
import re
import time
import unicodedata
from concurrent.futures import ThreadPoolExecutor
from typing import Any, Iterable

from ..core.envelope import RefsOut, ToolAnswer
from ..core.errors import NgError, Refusal
from ..core.model import Grain
from ..core.protocols import NgClient, RefStore, ToolCtx
from .catalog_reads import CONCEPTS_NO_PLATFORM, concept_entries, concepts_note, honest_gaps, not_used
from .identity import (_held_measures, _keep_measure, _measure_out, grain_measures, ng_metadata, reads_ng,
                       vendor_words_said)
from .registry import tool

#: How many of each kind of candidate one answer lists.
MAX_KINDS = 12
MAX_MEASURES = 30
MAX_STORED = 15
#: The kinds whose objects NG is asked to count, and whose stored keys are sampled.
COUNTED_KINDS = 8
STORED_KINDS = 3
STORED_SAMPLE = 3
#: How long one call may spend reading the definitions NG's cache does not hold yet (all of them, hottest first);
#: what is left is read by the next call, and NG's cache keeps them for the day.
LOAD_SECONDS = 8.0
WORKERS = 12
#: The words of one call, at the most.
MAX_PHRASES = 8


def fold(text: Any) -> str:
    said = unicodedata.normalize("NFKD", str(text or ""))
    said = "".join(one for one in said if not unicodedata.combining(one))
    said = re.sub(r"([a-z])([A-Z])", r"\1 \2", said)
    return said.casefold()


def tokens(text: Any) -> list[str]:
    return [one for one in re.split(r"[^0-9a-z%]+", fold(text).replace("_", " ")) if one]


def score(query: list[list[str]], text: str) -> float:
    """How well the model's words match a candidate's words: every matched word counts, a whole phrase more; a phrase
    written apart that NG writes as one word ('data domain', 'datadomain') counts whole."""
    have = tokens(text)
    if not have:
        return 0.0
    joined, squashed_have = " ".join(have), "".join(have)
    total = 0.0
    for phrase in query:
        if not phrase:
            continue
        hits = 0.0
        for word in phrase:
            if word in have:
                hits += 1.0
            elif len(word) >= 3 and any(one.startswith(word) or (len(one) >= 4 and word.startswith(one))
                                        for one in have):
                hits += 0.6
        squashed = "".join(phrase)
        if len(phrase) > 1 and len(squashed) >= 5 and squashed in squashed_have:
            hits = max(hits, float(len(phrase)))
            total += 0.5
        if hits:
            total += hits / len(phrase) * (1.0 + 0.2 * (len(phrase) - 1))
            if len(phrase) > 1 and " ".join(phrase) in joined:
                total += 0.5
    return total


#: How a platform a vendor or model word names ranks among the platforms the words match.
VENDOR_SCORE = 2.0


def phrases(raw: Any) -> list[list[str]]:
    values = raw if isinstance(raw, list) else re.split(r"\s*[,;]\s*", str(raw or ""))
    return [tokens(one) for one in values[:MAX_PHRASES] if tokens(one)]


def _cached(view: Any, platform: str, kind: str) -> bool:
    grain = f"{platform}/{kind}"
    try:
        with view.entry.lock:
            return grain in view.entry.metrics and grain in view.entry.properties
    except AttributeError:
        return False


def _load(view: Any, grains: list[tuple[str, str]], seconds: float = LOAD_SECONDS) -> None:
    """Reads the metric and property definitions of the grains side by side, in their order, until the time is up; a
    grain that fails or is not reached in time is left out of this search."""
    stop = time.monotonic() + seconds

    def one(grain: tuple[str, str]) -> None:
        if time.monotonic() > stop:
            return
        try:
            view.metrics(*grain)
            view.properties(*grain)
        except Exception:  # noqa: BLE001 - one grain NG cannot answer is not searched, the others are
            return

    if grains:
        with ThreadPoolExecutor(max_workers=min(WORKERS, len(grains))) as pool:
            list(pool.map(one, grains))


def _count(ng: NgClient, platform: str, kind: str) -> int | None:
    try:
        data = ng.post("architecture/items", {"subject": {"subsystem": kind, "hw_type": platform}, "page": 1,
                                              "limit": 1})
        return int(data["count"]) if isinstance(data, dict) and data.get("count") is not None else None
    except (NgError, Refusal, ValueError, TypeError, KeyError):
        return None


def _record_fields(value: Any) -> list[str]:
    """The fields of the records a stored value holds (a JSON list or map of records), else none."""
    if not (isinstance(value, str) and value[:1] in "[{" and len(value) > 2):
        return []
    try:
        parsed = json.loads(value)
    except ValueError:
        return []
    sample = parsed if isinstance(parsed, list) else list(parsed.values()) if isinstance(parsed, dict) else []
    fields: list[str] = []
    for one in sample[:3]:
        if isinstance(one, dict):
            fields += [str(key) for key in one if str(key) not in fields]
    return fields


def _stored(ng: NgClient, platform: str, kind: str, declared: set[str]) -> list[dict[str, Any]]:
    """The keys a few objects of a kind store that NG's definitions of the kind do not declare."""
    try:
        listed = ng.post("architecture/items", {"subject": {"subsystem": kind, "hw_type": platform}, "page": 1,
                                                "limit": STORED_SAMPLE})
        ids = [one.get("item_id") for one in (listed.get("items") or []) if isinstance(one, dict) and one.get("item_id")]
        if not ids:
            return []
        items = ng.post("exporter/configuration", {"uuids": ids, "typed": True})
    except (NgError, Refusal, AttributeError):
        return []
    found: dict[str, dict[str, Any]] = {}
    for item in items if isinstance(items, list) else []:
        for key, entry in ((item.get("configuration") or {}).items() if isinstance(item, dict) else []):
            if key in found or key in declared:
                continue
            value = entry.get("value") if isinstance(entry, dict) else entry
            fields = _record_fields(value)
            found[key] = {"type": "stored property", "platform": platform, "kind": kind, "key": key,
                          "label": (entry.get("label") if isinstance(entry, dict) else None) or key,
                          "unit": entry.get("unit") if isinstance(entry, dict) else None,
                          **({"note": "holds records with the fields " + ", ".join(fields[:12])
                                      + "; read them with read_properties rows"} if fields else {})}
    return list(found.values())


def _platforms_in(meta: Any, class_: str | None, platform: str | None) -> list[str]:
    if platform:
        return [platform]
    return [key for key, info in meta.platforms.items() if not class_ or info.class_ == class_]


def candidate_words(meta: Any, row: dict[str, Any]) -> str:
    """What a candidate says, for telling which of the model's words matched nothing: its key, label, kind, note and
    its platform too ('Veeam' that narrowed the search to Veeam's kinds matched NG; 5 Oct, beh10 backup-tape-hw-0053
    told the model it matched nothing once the platform's own row fell past the kinds kept)."""
    platform = row.get("platform")
    return (f"{row.get('key') or ''} {row.get('label') or ''} {row.get('kind') or ''} {row.get('note') or ''} "
            f"{row.get('concept') or ''} {platform or ''} {meta.name_of(platform) if platform else ''}")


def _choices(meta: Any, platforms: Iterable[str], *, listed: bool = True) -> list[dict[str, Any]]:
    """The classes to choose from when no label or key matched, and the platforms when they are few enough to read."""
    rows = [{"type": "class", "key": key, "label": one["label"]} for key, one in meta.classes.items()]
    named = list(platforms)
    if listed and len(named) <= MAX_KINDS * 2:
        rows += [{"type": "platform", "platform": key, "key": key, "label": meta.name_of(key)} for key in named]
    return rows


@tool("find_concepts")
@reads_ng
def find_concepts(tctx: ToolCtx, store: RefStore, ng: NgClient, args: dict[str, Any]) -> ToolAnswer:
    meta = ng_metadata(tctx, ng)
    view = meta.view
    class_ = str(args.get("class") or "").strip() or None
    platform = str(args.get("platform") or "").strip() or None
    query = phrases(args.get("words"))
    if class_ and class_ not in meta.classes:
        raise Refusal("malformed_request", f"class {class_!r} is not a class of NG here; its classes: "
                                           f"{', '.join(sorted(meta.classes))}.")
    if platform and platform not in meta.platforms:
        close = sorted(meta.platforms, key=lambda key: -score([tokens(platform)], f"{key} {meta.name_of(key)}"))[:6]
        raise Refusal("malformed_request", f"platform {platform!r} is not a platform of NG here; close ones: "
                      + ", ".join(f"{key} ({meta.name_of(key)})" for key in close) + ".")
    platforms = _platforms_in(meta, class_, platform)
    if not query:
        rows = _choices(meta, platforms)
        return ToolAnswer(tool="find_concepts", summary={"words": [], "candidates": len(rows), "matched": False},
                          extras={"candidates": rows}, notes=["No words were given: the classes and platforms of NG."])
    scored: list[tuple[float, dict[str, Any]]] = []
    platform_score = {key: score(query, f"{key} {meta.name_of(key)}") for key in platforms}
    # a vendor or model of XorMon's dictionary names the platforms its models are monitored as
    vendor_platforms, vendor_notes = vendor_words_said(tctx, meta, args.get("words"))
    platform_score.update({key: VENDOR_SCORE for key in vendor_platforms if key in platform_score})
    for key, value in platform_score.items():
        if value:
            scored.append((value + 0.3, {"type": "platform", "platform": key, "key": key, "label": meta.name_of(key)}))
    kinds_by = view.kinds_by_platform(platforms)
    for key in platforms:
        for kind in kinds_by.get(key, []):
            label = view.kind_label(key, kind) or kind
            value = score(query, f"{kind} {label}")
            if value:
                scored.append((value + 0.5 * platform_score.get(key, 0.0),
                               {"type": "kind", "platform": key, "platform_label": meta.name_of(key), "kind": kind,
                                "key": kind, "label": label}))
    grains = [(key, kind) for key in platforms for kind in kinds_by.get(key, [])]
    hot_kinds = {(row["platform"], row["kind"]) for _value, row in sorted(scored, key=lambda pair: -pair[0])
                 if row["type"] == "kind"}
    hot_platforms = {key for key, value in platform_score.items() if value}
    waiting = [one for one in grains if not _cached(view, *one)]
    order = sorted(waiting, key=lambda grain: (grain not in hot_kinds, grain[0] not in hot_platforms))
    _load(view, order)
    searched = 0
    measured: list[tuple[float, dict[str, Any]]] = []
    for key, kind in grains:
        if not _cached(view, key, kind):
            continue
        searched += 1
        bonus = 0.4 * platform_score.get(key, 0.0) + 0.3 * score(query, f"{kind} {view.kind_label(key, kind) or ''}")
        for row in view.metrics(key, kind):
            name = str(row.get("metric") or "")
            if not name:
                continue
            value = score(query, f"{name} {row.get('long_label') or ''} {row.get('label') or ''} "
                                 f"{row.get('family') or ''}")
            if value and not_used(tctx, key, kind, name, "metric") is None:
                measured.append((value + bonus + (0.1 if row.get("grain_default") is True else 0.0),
                                 {"type": "metric", "platform": key, "kind": kind, "key": name,
                                  "label": row.get("long_label") or row.get("label") or name,
                                  "unit": row.get("shortcut") or row.get("unit")}))
        for row in view.properties(key, kind):
            name = str(row.get("property_name") or row.get("key") or "")
            if not name:
                continue
            value = score(query, f"{name} {row.get('label') or ''}")
            if value and not_used(tctx, key, kind, name, "property") is None:
                measured.append((value + bonus, {"type": "property", "platform": key, "kind": kind, "key": name,
                                                 "label": row.get("label") or name, "unit": row.get("unit")}))
    scored.sort(key=lambda pair: -pair[0])
    measured.sort(key=lambda pair: -pair[0])
    kinds = [row for _value, row in scored][:MAX_KINDS]
    counted = [row for row in kinds if row["type"] == "kind"][:COUNTED_KINDS]
    if counted:
        with ThreadPoolExecutor(max_workers=min(WORKERS, len(counted))) as pool:
            for row, count in zip(counted, pool.map(lambda one: _count(ng, one["platform"], one["kind"]), counted)):
                if count is not None:
                    row["objects"] = count
        # a kind NG lists no object of goes after the ones that hold objects
        kinds.sort(key=lambda row: row.get("objects") == 0)
    # keys the objects of the best kinds store without NG declaring them
    sampled = [row for row in counted if row.get("objects")][:STORED_KINDS]
    # a platform the words name ('DB2'), with no kind of it named: its kinds that hold objects are sampled too, and
    # their keys holding records are offered whatever their names (db2size holds the tablespaces)
    named_platforms = ([platform] if platform else [key for key, value in sorted(
        platform_score.items(), key=lambda pair: -pair[1]) if value][:2])
    whole: list[dict[str, Any]] = []
    if named_platforms and not any(row["type"] == "kind" and row["platform"] in named_platforms for row in kinds):
        for key in named_platforms:
            held_kinds = [{"platform": key, "kind": kind} for kind in kinds_by.get(key, [])][:COUNTED_KINDS]
            with ThreadPoolExecutor(max_workers=max(1, min(WORKERS, len(held_kinds)))) as pool:
                counts = list(pool.map(lambda one: _count(ng, one["platform"], one["kind"]), held_kinds))
            whole += [one for one, count in sorted(zip(held_kinds, counts), key=lambda pair: -(pair[1] or 0))
                      if count][:STORED_KINDS]
    stored: list[tuple[float, dict[str, Any]]] = []
    if sampled or whole:
        def declared(row: dict[str, Any]) -> set[str]:
            return {str(one.get("property_name") or one.get("key") or "")
                    for one in view.properties(row["platform"], row["kind"])}
        jobs = [(row, False) for row in sampled] + [(row, True) for row in whole]
        with ThreadPoolExecutor(max_workers=len(jobs)) as pool:
            found = list(pool.map(lambda job: (_stored(ng, job[0]["platform"], job[0]["kind"], declared(job[0])),
                                               job[1]), jobs))
        seen: set[tuple[str, str, str]] = set()
        for rows, by_platform in found:
            for row in rows:
                if (row["platform"], row["kind"], row["key"]) in seen or not_used(
                        tctx, row["platform"], row["kind"], row["key"], "property") is not None:
                    continue
                seen.add((row["platform"], row["kind"], row["key"]))
                value = score(query, f"{row['key']} {row['label']} {row.get('note') or ''}")
                if value or (by_platform and row.get("note")):
                    stored.append((value or 0.1, row))
        stored.sort(key=lambda pair: -pair[0])
    # what the catalogue says NG does not collect on the platform the model sent, for the concepts its words name
    said = args.get("words")
    raw_words = [str(one) for one in (said if isinstance(said, list) else re.split(r"\s*[,;]\s*", str(said or "")))]
    gaps: list[dict[str, Any]] = []
    if platform:
        # a phrase some measure of the platform has every word of is NG's own: no gap is said for it
        own = [tokens(f"{row['key']} {row.get('label') or ''}") for _value, row in measured + stored
               if row["platform"] == platform]
        left = [one for one in raw_words if not any(tokens(one) and set(tokens(one)) <= set(have) for have in own)]
        gaps = [{"type": "not_collected", **one}
                for one in honest_gaps(tctx, platform, None, left, where=meta.name_of(platform))]
    if gaps:
        # only the look-alikes of a gap's own phrase go; a candidate another phrase names stays
        others = phrases([one for one in raw_words if one not in {gap["phrase"] for gap in gaps}])

        def kept(row: dict[str, Any]) -> bool:
            text = f"{row['key']} {row.get('label') or ''} {row.get('kind') or ''} {row.get('note') or ''}"
            return row["platform"] != platform or (bool(others) and score(others, text) > 0)

        measured = [pair for pair in measured if kept(pair[1])]
        stored = [pair for pair in stored if kept(pair[1])]
    refs, candidates = [], []
    held = _held_measures(tctx, store)
    for _value, row in measured[:MAX_MEASURES]:
        grain = Grain(class_=meta.class_of(row["platform"]), platform=row["platform"], kind=row["kind"])
        measure_kind = "metric" if row["type"] == "metric" else "property"
        try:
            defined, digest = grain_measures(tctx, ng, grain, measure_kind)
        except (NgError, Refusal, ValueError):
            continue
        source = next((one for one in defined if one["key"] == row["key"]), None)
        if source is None:
            continue
        measure, _made = _keep_measure(tctx, store, grain, measure_kind, source, digest, held=held, phrase=None,
                                       how="capabilities", offered_under=None)
        refs.append(measure)
        candidates.append({**row, "ref": measure.ref, "kind_label": view.kind_label(row["platform"], row["kind"])})
    candidates += [row for _value, row in stored[:MAX_STORED]]
    rows = gaps + kinds + candidates
    notes = [" ".join(one["says"] for one in gaps) + " Say this to the person as the answer for those words; answer "
             "them with no other measure of that platform. Why, for you only: "
             + "; ".join(one["reason"] for one in gaps)] if gaps else []
    notes += vendor_notes
    if searched < len(grains):
        notes.append(f"Metrics and properties were searched on {searched} of {len(grains)} platform and kind pairs; "
                     "name the platform to search all of its kinds.")
    if stored:
        notes.append("A stored property NG does not declare is read with read_properties for objects of its kind, "
                     "naming it in properties or leaving properties out.")
    if not rows:
        rows = _choices(meta, platforms)
        notes.append("No label or key of NG matches these words. Send other words: the product or vendor name, NG's "
                     "likely name of the kind or the metric in full words ('data domain', 'storeonce', 'entitled "
                     "capacity'), or name the class or platform; capabilities over one platform and kind lists all it "
                     "keeps. This is no proof that NG does not record it.")
    if any(row["type"] == "kind" and row.get("objects") == 0 for row in rows):
        notes.append("A kind with objects 0 has no object in this installation: nothing of it can be read here.")
    texts = [candidate_words(meta, row) for row in rows]
    unmatched = [" ".join(phrase) for phrase in query if not any(score([phrase], text) for text in texts)]
    if unmatched:
        notes.append(f"No candidate says {', '.join(repr(one) for one in unmatched)}: these words matched nothing of "
                     "NG; the candidates come from the other words only.")
    summary = {"words": [" ".join(one) for one in query], "candidates": len(rows), "matched": bool(kinds or candidates),
               "unmatched_words": unmatched,
               "platforms": sum(1 for row in rows if row["type"] == "platform"),
               "kinds": sum(1 for row in rows if row["type"] == "kind"),
               "measures": len(refs), "stored": sum(1 for row in rows if row["type"] == "stored property")}
    if gaps:
        summary["not_collected"] = [{key: one[key] for key in ("platform", "kind", "phrase", "concept", "name",
                                                               "verdict", "reason", "says")} for one in gaps]
    if class_:
        summary["class"] = class_
    if platform:
        summary["platform"] = platform
    # the catalogue's reading of the words no gap answered, for the platform sent
    entries, made = concept_entries(tctx, store, ng, [one for one in raw_words if one not in
                                                      {gap["phrase"] for gap in gaps}],
                                    [(platform, None)] if platform else [])
    if entries:
        summary["concepts"] = [one["concept"] for one in entries]
        notes.append(concepts_note(tctx, entries) if platform else CONCEPTS_NO_PLATFORM)
        refs += [one for one in made if all(one.ref != held.ref for held in refs)]
    return ToolAnswer(tool="find_concepts", refs_out=RefsOut(measure_refs=[_measure_out(one) for one in refs]),
                      summary=summary, extras={"candidates": rows, **({"concepts": entries} if entries else {})},
                      notes=notes)


__all__ = ["find_concepts", "fold", "phrases", "score", "tokens"]
