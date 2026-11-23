"""Turns a model's claim drafts into verified claims: each draft is checked against its stored result by its kind's
rule (measures.py, facts.py, questions.py) and becomes either the claim, a failure naming the check, or a candidate
question. Also adds what an answer says once per result (map page, reading, family) and dedupes repeated claims."""

from __future__ import annotations

import json
import re
from dataclasses import dataclass
from typing import Any, Callable, Iterable

from ..core import schemas
from ..core.errors import REFUSAL_CODES, Refusal
from ..core.ids import is_ref, refs_in
from ..core.parts import MEASURE_CARRIED
from ..core.refs import MeasureRef, ObjectRef, Result
from ..core.scope_ask import ScopeWord, family_reads
from ..core.units import printable_unit
from ..core.words import names_measure, positions, same_word, words_of
from .base import (CALL_WORD_CODES, CONCEPT_LIMIT, QUERY_READS, READ_WORDS, RULE_WORDS, AskInstead, ComposeEnv,
                   Composed, Failed, Part, SeenRefusal, _folded, _parents, checked_read, claim_kinds, ended_part,
                   failed_part, held_object_of, new_claim, offer_words, pages_on, read_covers, read_for, read_words,
                   result_badges, row_for, rows_of, said_in_unit, seen_said, siblings_words, tools_for_kind,
                   unavailable_part, unit_asked_of, what_happened)
from ..docs.text import plain_text
from .asked import (SET_KINDS, _facts, _reads, asked_of, leave_out_carried, leave_out_unneeded_refusals,
                    order_by_ask)
from .facts import (COUNTED, _relation_read, _table_config, about_draft, absence_draft, change_said, class_table,
                    class_title, count_draft, doc_answer_draft, existence_draft, forecast_draft, listed_entity,
                    meaning_badges, merged_verdict, none_passed_draft, page_parts, property_draft, read_order,
                    recommendation_draft, relation_draft, spoken_keys, state_draft, verdict_complete, verdict_of_ref,
                    verdict_owners, verdict_page, verdict_said, verdict_scope)
from .guard import Attempt, attempt
from .collection import collection_beside
from .gaps import gaps_beside
from .measures import (comparison_draft, distribution_draft, on_page, one_unit, page_total_note, ranking_draft,
                       value_draft)
from .message import drawn_together
from .names import asked_otherwise, measure_name, merge_views
from .pages import keep_pages
from .questions import (candidate_group, found_set_of, listed_set_of, question_again, question_draft, question_part,
                        refused_choice)
from .sentences import (ASK_INSTEAD, CHANGE_REQUESTED, MODEL_ENDED, OUT_OF_SCOPE, PREDICTION_SAYS, TimesSaid,
                        counted_noun, end_sentence, listed_names, moment, one_line, plural_of, say_in_unit, times_of,
                        unavailable_sentence, wrong_kind_sentence)
from .subjects import keep_missing_subjects, keep_requested_kind

#: Not a refusal code: no tool refuses a change request, since no tool changes anything.
CHANGE_REQUESTED_REASON = "change_requested"

__all__ = [
    "AskInstead", "COMPOSED_KINDS", "ComposeEnv", "Composed", "Failed", "Part", "SeenRefusal", "candidate_group",
    "compose_answer", "model_ended_answer", "question_again", "tools_for_kind", "unavailable_answer",
    "unavailable_part",
]

#: How each kind of draft is composed.
_COMPOSERS: dict[str, Callable[[dict[str, Any], ComposeEnv, Composed], None]] = {
    "value": value_draft,
    "count": count_draft,
    "ranking": ranking_draft,
    "comparison": comparison_draft,
    "state": state_draft,
    "absence": absence_draft,
    "none_passed": none_passed_draft,
    "forecast": forecast_draft,
    "recommendation": recommendation_draft,
    "property": property_draft,
    "existence": existence_draft,
    "relation": relation_draft,
    "distribution": distribution_draft,
    "question": question_draft,
    "doc_answer": doc_answer_draft,
    "about": about_draft,
}

#: The kinds this composer turns into claims (every kind of claim.json).
COMPOSED_KINDS = tuple(kind for kind in claim_kinds() if kind in _COMPOSERS or kind == "unavailable")
#: The schema one draft is checked against, on its own.
DRAFT_SCHEMA = "claim#/$defs/ClaimDraft"
#: Kinds of drafts about one row of a listing: a failed one is left out when the listing's whole table is shown.
_PER_ROW_KINDS = frozenset({"existence", "relation"})


def compose_answer(drafts: Iterable[dict[str, Any]], env: ComposeEnv) -> Composed:
    """Verify each draft on its own and compose its claim; its times are said against the turn's clock."""
    composed = Composed(times=TimesSaid(now_ms=int(env.clock())))
    with times_of(composed.times):
        try:
            _compose(list(drafts), env, composed)
        finally:
            say_in_unit(None)
    return keep_pages(env, composed)


#: The longest wording hint a draft may carry (claim.json ClaimDraft.note).
NOTE_CHARS = 300
#: A draft kind the read does not give, read as the kind it means where nothing is lost: one property's value over
#: a property read is that property; the state of a measured value is that value. A ranking is never turned into
#: anything (its order would be lost).
NEAR_KINDS = {("value", "read_properties"): "property", ("state", "read_metrics"): "value"}


#: A question draft's own fields, which belong in its question object (claim.json ClaimDraft.question).
QUESTION_FIELDS = ("text", "options", "why", "allow_free_text")


def shaped_as_meant(draft: dict[str, Any]) -> dict[str, Any]:
    """The shape of a draft written almost right, read as meant: a row pick sent beside the row is the row's pick, a
    question's fields sent beside it are its question's, and a wording hint too long is cut to its room. Anything
    else stays as sent."""
    fixed = dict(draft)
    if fixed.get("kind") == "question" and isinstance(fixed.get("question"), (dict, type(None))) and any(
            key in fixed for key in QUESTION_FIELDS):
        # 12 Oct: xbot-trained-v1 sent text, options and why beside the question, and the turn ended unanswered
        question = dict(fixed.get("question") or {})
        for key in QUESTION_FIELDS:
            if key in fixed:
                question.setdefault(key, fixed.pop(key))
        fixed["question"] = question
    if "pick" in fixed and isinstance(fixed.get("row"), (dict, type(None))):
        row = dict(fixed.get("row") or {})
        pick = fixed.pop("pick")
        row.setdefault("pick", pick)
        fixed["row"] = row
    note = fixed.get("note")
    if isinstance(note, str) and len(note) > NOTE_CHARS:
        cut = note[:NOTE_CHARS - 1]
        fixed["note"] = (cut.rsplit(" ", 1)[0] if " " in cut else cut) + "…"
    return fixed


def _drafted_as_meant(draft: dict[str, Any], env: ComposeEnv) -> dict[str, Any]:
    """A draft written almost right, read as meant before its schema is checked: its shape (shaped_as_meant), and a
    kind the read does not give becomes the kind it means where nothing is lost (NEAR_KINDS; one named property
    only). Anything else stays as sent."""
    fixed = shaped_as_meant(draft)
    refs = fixed.get("result_refs") or []
    if isinstance(refs, list) and refs and isinstance(refs[0], str):
        try:
            read = env.store.get_result(env.ctx, refs[0])
        except Refusal:
            read = None
        tool = read.tool if read is not None else None
        # a total of a property over a set is a value of its own (set_aggregate): never turned into the property
        if read is not None and read.recipe is not None and read.recipe.args.get("set_aggregate"):
            tool = None
        near = NEAR_KINDS.get((str(fixed.get("kind")), str(tool)))
        named = is_ref(fixed.get("measure_ref"), "p") or bool(fixed.get("property"))
        if near is not None and tool not in tools_for_kind(str(fixed.get("kind"))) and (
                near != "property" or named):
            fixed["kind"] = near
    return fixed


def _compose(drafts: list[Any], env: ComposeEnv, composed: Composed) -> None:
    drafts = [_drafted_as_meant(one, env) if isinstance(one, dict) else one for one in drafts]
    env.drafts = drafts
    for draft in drafts:
        before, asked = len(composed.parts), unit_asked_of(env, draft)
        if not isinstance(draft, dict):
            composed.parts.append(_misshapen(env, None, ["(root)"]))
            continue
        problems = schemas.errors(draft, DRAFT_SCHEMA)
        kind = draft.get("kind")
        if problems:
            # keep only the field names; the full messages would quote what the model sent
            fields = sorted({line.split(":", 1)[0] for line in problems})
            composed.parts.append(_misshapen(env, kind if kind in claim_kinds() else None, fields,
                                             _result_refs(draft)))
        elif kind == "unavailable":
            if not _answered_by_a_later_read(draft, env, composed):
                composed.parts.append(_unavailable_draft(draft, env, composed))
        elif kind == "question" and (listed_set_of(env, draft) or found_set_of(env, draft)):
            _set_in_place_of_a_choice(draft, env, composed)
        elif (kind not in _NOT_READ_KINDS and (kind in SET_KINDS or not _of_its_objects(draft))
              and (wider := _wider_than_named(draft, env)) is not None):
            composed.parts.append(failed_part(env, draft, wider, []))
        elif kind in _NAME_CLAIMS and (looked_up := _kind_looked_up_as_a_name(draft, env)) is not None:
            composed.parts.append(failed_part(env, draft, _kind_read_beside(env, draft, looked_up), []))
        elif kind in _NAME_THERE_KINDS and (listing := _named_listing_of(draft, env)) is not None:
            _judged_by_name(draft, env, composed, listing)
        elif kind == "existence" and (other := _row_of_another_name(draft, env)) is not None:
            composed.parts.append(failed_part(env, draft, other, []))
        elif kind in _CARRIER_KINDS and (carriers := _carriers_of(draft, env)) is not None:
            _over_every_carrier(draft, env, composed, *carriers)
        elif kind in _PER_ROW_KINDS:
            _per_row(draft, env, composed)
        elif kind in _COMPOSERS:
            _COMPOSERS[kind](draft, env, composed)
        else:
            reason = f"answers of the kind '{kind}' are not composed by this version"
            composed.parts.append(unavailable_part(env, "unsupported", reason, rule="R-KIND",
                                                   failed=[f"R-KIND: {reason}"], failed_kind=kind,
                                                   result_refs=_result_refs(draft)))
        said_in_unit(env, draft, asked, composed.parts[before:], composed.parts[:before])
    say_in_unit(None)
    leave_out_carried(env, composed)
    _topic_answered_beside(env, composed)
    _map_pages(env, composed)
    told = one_unit(env, composed)
    _said_beside(env, composed, told)
    _said_once(composed)
    _shown_as_read(env, composed)
    _page_totals_beside(env, composed)
    order_by_ask(env, composed)
    _verdicts_first(composed)
    _one_verdict(env, composed)
    _verdict_notes_once(composed)
    _siblings_beside(env, composed)
    _vendors_beside(env, composed)
    gaps_beside(env, composed)
    collection_beside(env, composed)
    once_per_read(env, composed)
    assumed_once(composed)
    _beside_what_was_answered(composed)
    keep_requested_kind(env, composed)
    keep_missing_subjects(env, composed,
                          names_scope=lambda ref: _kind_looked_up_as_a_name({"result_refs": [ref]}, env) is not None)
    leave_out_unneeded_refusals(env, composed)
    # last, so a part the checks above failed never takes the line from one that stands
    carried_once(env, composed)
    no_file_made(env, composed)
    composed.known = sorted(env.title_names)


def _verdicts_first(composed: Composed) -> None:
    """A health verdict leads the parts that rest on its read."""
    verdicts = [part for part in composed.parts if part.merge and part.merge[0] == "health_verdict"
                and part.said_above]
    if not verdicts:
        return
    first: dict[str, Part] = {}
    for part in verdicts:
        first.setdefault(part.merge[1], part)
    kept: list[Part] = []
    for part in composed.parts:
        for ref in part.claim["source"]["result_refs"]:
            if ref in first and not any(one is first[ref] for one in kept):
                kept.append(first[ref])
        if not any(one is part for one in kept):
            kept.append(part)
    composed.parts = kept


def _verdict_notes_once(composed: Composed) -> None:
    """A note several verdicts share is said once, after merged reads have gathered theirs."""
    said: set[str] = set()
    for part in composed.parts:
        if part.merge and part.merge[0] == "health_verdict" and part.said_above:
            part.badges = [badge for badge in part.badges if str(badge.get("text")) not in said]
            said |= {str(badge.get("text")) for badge in part.badges}


def _one_verdict(env: ComposeEnv, composed: Composed) -> None:
    """Reads of one condition overlap or split the page, so their verdicts are said once over one table."""
    groups: dict[str, list[tuple[Part, Result, dict[str, Any], list[dict[str, Any]]]]] = {}
    for part in composed.parts:
        held = verdict_of_ref(env, part.merge[1]) if part.merge and part.merge[0] == "health_verdict" \
            and part.said_above else None
        page = verdict_page(env, part.merge[1]) if held is not None else None
        if held is not None and page is not None:
            groups.setdefault(str(held[1].get("condition")), []).append((part, held[0], held[1], page))
    for group in (joined for one in groups.values() for joined in _one_question(one) if len(joined) > 1):
        _said_as_one(env, composed, group)


def _one_question(group: list[tuple[Part, Result, dict[str, Any], list[dict[str, Any]]]]
                  ) -> list[list[tuple[Part, Result, dict[str, Any], list[dict[str, Any]]]]]:
    """Reads that share a row, or each read NG's page, answer one question; a held set apart from them is its own."""
    keys = [spoken_keys(held[2], held[3]) | {held[1].ref} for held in group]
    on_page = [not held[2].get("of_set") for held in group]
    joined: list[list[int]] = []
    for at in range(len(group)):
        meet = [one for one in joined if any(keys[at] & keys[other] or (on_page[at] and on_page[other])
                                             for other in one)]
        joined = [one for one in joined if one not in meet] + [sorted([at, *(index for one in meet for index in one)])]
    return [[group[index] for index in one] for one in sorted(joined)]


def _said_as_one(env: ComposeEnv, composed: Composed,
                 group: list[tuple[Part, Result, dict[str, Any], list[dict[str, Any]]]]) -> None:
    """A row two reads show otherwise is said as the fresher read shows it, and the earlier state as a change."""
    first = group[0][0]
    reads = list({held[1].ref: held for held in group}.values())
    owners, changed = verdict_owners([(held[1], held[2], held[3]) for held in reads])
    owned, fresh = None, None
    if changed:
        fresh = max(reads, key=lambda held: read_order(held[1]))
        covering = [held for held in reads if spoken_keys(held[2], held[3]) >= set(owners)]
        widest = fresh if fresh in covering else next(iter(covering), None)
        top = widest or fresh
        led = [top, *(held for held in reads if held is not top)]
        owned = [{key for key, ref in owners.items() if ref == held[1].ref} for held in led]
    else:
        read = [{str(one.get("key")) for one in held[3]} for held in group]
        every = set().union(*read)
        widest = next((held for held, keys in zip(group, read) if keys >= every), None)
        led = [widest, *(held for held in group if held is not widest)] if widest is not None else group
    whole = bool(widest[1].complete) if widest is not None else all(bool(held[1].complete) for held in group)
    merged = merged_verdict([held[2] for held in led], [held[3] for held in led], covered=widest is not None,
                            owned=owned, complete=whole)
    scopes = [verdict_scope(env, held[1]) for held in group]
    scope = verdict_scope(env, widest[1]) if widest is not None else \
        listed_names([one for one in scopes if one]) if all(scopes) else None
    listed = [held[0] for held in group if (held[0].config or {}).get("columns", [{}])[0].get("key") != "class"]
    if widest is not None and not (changed and widest is not fresh):
        shown = next(held[0] for held in group if held[1].ref == widest[1].ref)
        first.config, first.title = shown.config, shown.title
    elif widest is None and len(listed) == 1 and not changed:
        first.config, first.title = listed[0].config, listed[0].title
    else:
        first.config, first.title = class_table(led[0][1], merged), class_title(merged, scope)
    earlier = {held[1].ref: change_said(env, held[1], changed[held[1].ref], [one[2] for one in reads])
               for held in sorted(reads, key=lambda one: read_order(one[1])) if held[1].ref in changed}
    said = verdict_said(env, merged, scope, complete=whole)
    first.claim["text"] = " ".join([one_line(said.sentence()), *earlier.values()])
    first.layout = said
    first.claim["count"] = merged["hit_count"]
    first.claim["complete"] = verdict_complete(whole, merged)
    first.covers = list(dict.fromkeys(ref for held in group for ref in held[0].covers))
    first.claim["source"]["result_refs"] = list(dict.fromkeys(held[1].ref for held in group))
    badges = [badge for held in group if held[1].ref not in changed for badge in held[0].badges]
    first.badges = _badges_once(badges + [badge for ref in earlier for badge in meaning_badges(
        next(held[1] for held in reads if held[1].ref == ref))])
    rest = [held for held in group if held[0] is not first]
    for held in rest:
        part = held[0]
        part.merge, part.said_above, part.config, part.badges = first.merge, False, None, []
        if held[1].ref in earlier:
            part.claim["text"], part.claim["count"] = earlier[held[1].ref], len(changed[held[1].ref])
    moved = [held[0] for held in rest]
    kept = [part for part in composed.parts if not any(part is one for one in moved)]
    at = next(index for index, part in enumerate(kept) if part is first) + 1
    composed.parts = kept[:at] + moved + kept[at:]
    composed.notes.append(f"{len(group)} health verdicts of one condition were said as one"
                          + (f"; {len(earlier)} earlier read(s) were said as what changed" if earlier else ""))


def _badges_once(badges: list[dict[str, str]]) -> list[dict[str, str]]:
    """Each note of the merged reads is said once, and a note another one says whole is left out."""
    texts = {str(badge.get("text")) for badge in badges}
    out: list[dict[str, str]] = []
    for badge in badges:
        text = str(badge.get("text"))
        if not any(text != other and text in other for other in texts) \
                and not any(text == str(one.get("text")) for one in out):
            out.append(badge)
    return out


def _result_refs(draft: dict[str, Any]) -> list[str]:
    refs = draft.get("result_refs")
    return [one for one in refs if isinstance(one, str)] if isinstance(refs, list) else []


#: Say nothing about the question, only about how the draft was written.
_SHAPE_RULES = frozenset({"R-DRAFT", "R-KIND"})


def _beside_what_was_answered(composed: Composed) -> None:
    """A shape failure over results a verified claim already answers from is dropped, not shown as "could not answer"."""
    answered = [part for part in composed.parts if part.claim["verification"]["passed"]
                and part.claim["kind"] not in ("question", "unavailable")]
    if not answered:
        return
    answered_refs = {ref for part in answered for ref in part.claim["source"]["result_refs"]}
    kept: list[Part] = []
    for part in composed.parts:
        claim = part.claim
        refs = set(claim["source"]["result_refs"])
        if (not claim["verification"]["passed"] and claim["verification"]["rule"] in _SHAPE_RULES
                and refs and refs <= answered_refs):
            composed.notes.append(f"a draft that failed by its shape over results already answered was left out "
                                  f"({'; '.join(claim['verification']['failed'])})")
            continue
        if claim["kind"] == "unavailable" and claim.get("tool") in READ_WORDS and claim.get("reason"):
            read = READ_WORDS[str(claim["tool"])]
            what = read if "{" not in read else "the data"
            reason = str(claim["reason"]).rstrip(".")
            first = reason.split(" ", 1)[0]
            reason = reason[0].lower() + reason[1:] if len(first) > 1 and first[1:].islower() else reason
            claim["text"] = f"{what[:1].upper() + what[1:]} was not answered: {reason}."
        kept.append(part)
    composed.parts = kept


#: How many samples before a window one answer offers by name.
OFFERED_SAMPLES = 5


def _reading(env: ComposeEnv, result: Result) -> str | None:
    """Falls back to the read a narrowing was derived from, e.g. "the last 7 days, against the 7 days before them"."""
    summary = result.summary if isinstance(result.summary, dict) else {}
    if isinstance(summary.get("reading"), str) and summary["reading"]:
        return summary["reading"]
    derived = summary.get("derived") if isinstance(summary.get("derived"), dict) else {}
    source = derived.get("from_result")
    if not isinstance(source, str) or source == result.ref:
        return None
    try:
        held = env.store.get_result(env.ctx, source)
    except Refusal:
        return None
    said = held.summary.get("reading") if isinstance(held.summary, dict) else None
    return said if isinstance(said, str) and said else None


def _offered_before(env: ComposeEnv, result: Result, ref: str) -> list[str]:
    """Offered as context beside the answer, with their own time - never as the window's value or a claim."""
    if ref not in env._access and ref not in env.fresh_results:
        return []
    read = checked_read(env, ref)
    if isinstance(read, Refusal):
        return []
    data = read[1]
    held = data.get("newest_before_window") if isinstance(data, dict) else None
    if not isinstance(held, dict):
        return []
    said = []
    why = str(held.get("said") or "").split(". ", 1)[0].strip()
    if why:
        said.append(why[:1].upper() + why[1:].rstrip(".") + ".")
    samples = [one for one in held.get("samples") or [] if isinstance(one, dict) and one.get("time") is not None]
    for one in samples[:OFFERED_SAMPLES]:
        at = moment(int(one["time"]), env.timezone)
        name = f" of {one['name']}" if one.get("name") else ""
        said.append(f"The newest sample{name}, from {at}, was {one.get('text') or one.get('value')}: before the "
                    "window, not its value.")
    if len(samples) > OFFERED_SAMPLES:
        said.append(f"{len(samples) - OFFERED_SAMPLES} more objects have a newest sample before the window.")
    return said


def _said_beside(env: ComposeEnv, composed: Composed, told: set[tuple[str, str, str, str]] = frozenset()) -> None:
    """Adds per-read context (comparison reading, measure family, samples before a window) once per read; `told`
    are the units one_unit already said the answer's data is also available in."""
    seen_reading: set[str] = set()
    seen_offer: set[str] = set()
    seen_family: set[str] = set()
    for part in composed.parts:
        claim = part.claim
        if claim["kind"] == "question":
            continue
        for ref in claim["source"]["result_refs"]:
            try:
                result = env.store.get_result(env.ctx, ref)
            except Refusal:
                continue
            reading = _reading(env, result) if claim["kind"] != "comparison" else None
            if reading and ref not in seen_reading and claim["verification"]["passed"]:
                seen_reading.add(ref)
                note = {"kind": "note", "text": f"Compared as {reading}."}
                if note not in part.badges:
                    part.badges.append(note)
            family = _family_beside(env, result) if claim["verification"]["passed"] else None
            if family and ref not in seen_family:
                seen_family.add(ref)
                note = {"kind": "note", "text": family}
                if note not in part.badges:
                    part.badges.append(note)
            if result.tool in ("read_metrics", "read_series") and ref not in seen_offer:
                offered = _offered_before(env, result, ref)
                if offered:
                    seen_offer.add(ref)
                    part.badges += [{"kind": "note", "text": text} for text in offered
                                    if {"kind": "note", "text": text} not in part.badges]
    _measures_beside(env, composed, told)


def _family_beside(env: ComposeEnv, result: Result) -> str | None:
    """E.g. "Read as CPU usage (%): cpu_utilization_percent on VMware, cpu_usage_perc on Hyper-V." None if every
    platform read the same key."""
    summary = result.summary if isinstance(result.summary, dict) else {}
    said = summary.get("measure") if isinstance(summary.get("measure"), dict) else {}
    family = said.get("read_as_family") if isinstance(said.get("read_as_family"), dict) else None
    keys = family.get("keys_by_platform") if family is not None else None
    if not isinstance(keys, dict):
        return None
    by_key: dict[str, list[str]] = {}
    for platform, key in keys.items():
        if isinstance(platform, str) and isinstance(key, str) and key:
            by_key.setdefault(key, []).append(env.names.platform_label(platform) or platform)
    if len(by_key) < 2:
        return None
    try:
        name = _with_unit(env.store.get_measure_ref(env.ctx, str(said.get("ref"))))
    except Refusal:
        name = str(said.get("label") or family.get("family"))
    where = ", ".join(f"{key} on {_each_named(platforms)}" for key, platforms in by_key.items())
    return f"Read as {name}: {where}."


def _siblings_beside(env: ComposeEnv, composed: Composed) -> None:
    """R-ALSO-PLATFORMS: the family's platforms no read of this answer covered are named, whatever the drafts say."""
    answered = [part for part in composed.parts if part.claim["verification"]["passed"]
                and part.claim["kind"] not in ("question", "unavailable")]
    held: dict[str, Result] = {}
    for part in answered:
        for ref in part.claim["source"]["result_refs"]:
            if ref in held:
                continue
            try:
                held[ref] = env.store.get_result(env.ctx, ref)
            except Refusal:
                continue
    said: set[str] = set()
    for part in answered:
        checks = part.claim["verification"]["checks"]
        for ref in dict.fromkeys(part.claim["source"]["result_refs"]):
            result = held.get(ref)
            if result is None or not result.also_platforms:
                continue
            _platform, kind = read_for(env.store, env.ctx, result)
            left_out = [one for one in result.also_platforms
                        if not any(read_covers(env.store, env.ctx, other, one.platform, kind, env.names)
                                   for other in held.values() if other.ref != ref)]
            read = [one.platform for one in result.also_platforms if one not in left_out]
            if read:
                checks.append(f"R-ALSO-PLATFORMS: {', '.join(read)} of the same family read by another result of "
                              "this answer")
            text = siblings_words(env, result, left_out)
            if text is None:
                continue
            checks.append(f"R-ALSO-PLATFORMS: {', '.join(one.platform for one in left_out)} of the same family not "
                          f"read by {ref}; said beside the answer")
            if text not in said:
                said.add(text)
                part.badges.append({"kind": "note", "text": text})


def _vendors_beside(env: ComposeEnv, composed: Composed) -> None:
    """R-VENDOR: how a vendor or model word of the sentence was read is said beside the first part about its
    platforms; a vendor or model this installation monitors nowhere is said beside the answer."""
    parts = [part for part in composed.parts if part.claim["kind"] != "question"] or composed.parts
    if not parts:
        return
    # what a claim already says is not said again beside it
    said = {note for note in [*(getattr(one, "note", "") for one in env.named or []), *env.unmonitored]
            if note and any(note in str(part.claim.get("text") or "") for part in composed.parts)}
    answered = [part for part in parts if part.claim["verification"]["passed"] and part.claim["kind"] != "unavailable"]
    for word in env.named or []:
        note = getattr(word, "note", "")
        if not note or note in said:
            continue
        part = next((one for one in answered if set(word.platforms) & _facts(env, one)[0]), None)
        if part is not None:
            said.add(note)
            part.badges.append({"kind": "note", "text": note})
            part.claim["verification"]["checks"].append(
                f"R-VENDOR: {word.word!r} read as {', '.join(word.platforms)}; said beside the answer")
            left = _shared_unread(env, word, answered)
            if left:
                part.badges.append({"kind": "partial", "text": left})
    for note in env.unmonitored:
        if note not in said:
            said.add(note)
            parts[0].badges.append({"kind": "note", "text": note})


def _shared_unread(env: ComposeEnv, word: Any, parts: list[Part]) -> str:
    """The kinds the answer read that a vendor word's shared platforms hold and no part of it read, said with why
    they are not asked for: those platforms hold other vendors' devices too, which XorMon does not tell apart."""
    from .asked import _grains, _scope_named  # the composer's own helpers; asked imports this module

    shared = getattr(word, "shared", ())
    grains = {grain for part in parts for grain in _grains(env, part)} if shared else set()
    read, kinds = {platform for platform, _kind in grains}, {kind for _platform, kind in grains}
    by_kind: dict[str, list[str]] = {}
    for platform, kind, _label in getattr(word, "records", ()):
        if platform in shared and platform not in read and kind in kinds and platform not in by_kind.get(kind, []):
            by_kind.setdefault(kind, []).append(platform)
    if not by_kind:
        return ""
    named = " and ".join(_scope_named(env, {"platforms": platforms, "kind": kind}, word)
                         for kind, platforms in by_kind.items())
    return (f"{named[0].upper()}{named[1:]} are not in this answer: those devices may be of other vendors too, which "
            "XorMon does not tell apart.")


def _with_unit(measure: MeasureRef) -> str:
    """A measure told from the others of its name: 'CPU usage (%)', 'CPU usage (CPU core)', and 'CPU %' once."""
    unit = printable_unit(measure.unit, shortcut=measure.shortcut)
    name = measure_name(measure)
    says_unit = bool(unit) and (any(one.strip("()[]") == unit for one in name.split())
                                or (not unit[-1].isalnum() and name.endswith(unit)))
    return name + (f" ({unit})" if unit and not says_unit else "")


#: Marks that close a word of a sentence but are never part of a measure's name.
_SENTENCE_MARKS = ".,;:!?\"'“”„‚‘’"


def _named_in(sentence: str | None, shown: list[MeasureRef], others: list[MeasureRef]) -> bool:
    """True when the sentence writes a shown measure's name, its spaces aside, and no other's outside it."""
    words = [one.casefold().strip(_SENTENCE_MARKS) for one in (sentence or "").split()]
    spans = [span for one in shown for span in _written_at(words, one)]
    return bool(spans) and all(any(low <= start and end <= high for low, high in spans)
                               for one in others for start, end in _written_at(words, one))


def _written_at(words: list[str], measure: MeasureRef) -> list[tuple[int, int]]:
    """Where a run of the sentence's words writes one of the measure's names, spaces and case aside."""
    names = {"".join(str(one).casefold().split())
             for one in (measure.label, measure.long_label, measure_name(measure)) if one}
    out: list[tuple[int, int]] = []
    for name in names - {""}:
        for start in range(len(words)):
            run = ""
            for end in range(start + 1, len(words) + 1):
                run += words[end - 1]
                if len(run) > len(name) + 2:
                    break
                if same_word(run, name):
                    out.append((start, end))
    return out


def _shows_measure(part: Part, measure: MeasureRef | None) -> bool:
    """True when the part names its measure, draws more than a sentence, or its sentence writes the measure's name."""
    if part.claim.get("measure_ref") or part.block != "text":
        return True
    words = [one.casefold().strip(_SENTENCE_MARKS) for one in str(part.claim["text"]).split()]
    return measure is not None and bool(_written_at(words, measure))


def _each_named(names: list[str]) -> str:
    """Every name, none left out: 'A', 'A and B', 'A, B and C'."""
    return names[0] if len(names) == 1 else f"{', '.join(names[:-1])} and {names[-1]}"


def _measure_ref_of(env: ComposeEnv, claim: dict[str, Any]) -> str | None:
    """The claim's measure, or the one its read measured when the claim names none (a count over a listing)."""
    if claim.get("measure_ref"):
        return str(claim["measure_ref"])
    for ref in claim["source"]["result_refs"]:
        try:
            result = env.store.get_result(env.ctx, ref)
        except Refusal:
            continue
        said = result.summary.get("measure") if isinstance(result.summary, dict) else None
        if result.tool in ("read_metrics", "read_series") and isinstance(said, dict) and is_ref(said.get("ref"), "m"):
            return str(said["ref"])
    return None


def _answered(env: ComposeEnv, composed: Composed) -> list[tuple[Part, str]]:
    """The verified parts that say a measure, each with that measure's ref."""
    out = []
    for part in composed.parts:
        if part.claim["verification"]["passed"] and part.claim["kind"] not in ("question", "unavailable"):
            ref = _measure_ref_of(env, part.claim)
            if ref:
                out.append((part, ref))
    return out


def _measures_beside(env: ComposeEnv, composed: Composed, told: set[tuple[str, str, str, str]] = frozenset()) -> None:
    """If the person's word covered several measures, say which was shown and offer the others once; read from the
    held measures, never guessed from the sentence. A measure in a unit `told` already names is not offered again."""
    parts = _answered(env, composed)
    if not parts:
        return
    held = env.store.list_measure_refs(env.ctx)
    by_ref = {one.ref: one for one in held}
    read = {ref for _part, ref in parts}
    showing = [id(part) for part, ref in parts if _shows_measure(part, by_ref.get(ref))]
    seen = {ref for part, ref in parts if id(part) in showing}
    beside = _keys_beside(parts, by_ref)
    said: set[tuple[Any, ...]] = set()
    for part, ref in parts:
        measure = by_ref.get(ref)
        asked = asked_otherwise(measure) if measure is not None else None
        if asked:
            # the person's words are NG's key; the name shown is NG's label
            note = {"kind": "note", "text": f"{measure_name(measure)} is XorMon's name for {asked}."}
            if ("asked", note["text"]) not in said:
                said.add(("asked", note["text"]))
                part.badges.append(note)
        if measure is not None and measure.origin.page_chart is not None:
            _chart_beside(part, measure, held, read, said, beside)
            continue
        # a ref kept before offers recorded their word carries only the person's phrase, which was that word
        word = (measure.origin.offered_under or measure.origin.phrase) if measure is not None else None
        if measure is None or not word:
            continue
        wanted = words_of(word)
        families = _families_named(env, word)
        grain = (measure.measure_kind, measure.grain.platform, measure.grain.kind)
        covered = [one for one in held if (one.measure_kind, one.grain.platform, one.grain.kind) == grain
                   and names_measure(one.key, one.label, one.shortcut, wanted, family=one.family,
                                     families_named=families)]
        # one measure is one key of its grain, however many refs the conversation holds for it
        named = {one.key or one.family for one in covered if _shown(one, seen, beside)}
        others: list[MeasureRef] = []
        for one in covered:
            if (one.key or one.family) not in named and (*grain[1:], one.family, one.unit) not in told:
                named.add(one.key or one.family)
                others.append(one)
        heard = (tuple(wanted),) + grain
        if measure.ref not in {one.ref for one in covered} or not others or heard in said or id(part) not in showing:
            continue
        shown_ones = [one for one in covered if _shown(one, seen, beside)]
        if _named_in(getattr(env, "sentence", None), shown_ones, others):
            continue  # the person named what is shown; the rest of what the word covers was not asked
        said.add(heard)
        shown = _each_named(list(dict.fromkeys(_with_unit(one) for one in shown_ones)))
        note = {"kind": "note", "text": f"Shown: {shown}. NG also records "
                                        f"{_each_named([_with_unit(one) for one in others])}; ask for one of them "
                                        "by name."}
        if note not in part.badges:
            part.badges.append(note)


def _keys_beside(parts: list[tuple[Part, str]], by_ref: dict[str, MeasureRef]) -> set[tuple[str, str, str]]:
    """NG's keys of the lines said beside the values (a chart's other lines, a capacity row), each with its grain."""
    out: set[tuple[str, str, str]] = set()
    for part, ref in parts:
        measure = by_ref.get(ref)
        if measure is None:
            continue
        out |= {(measure.grain.platform, measure.grain.kind, one["key"]) for one in part.claim.get("beside") or []
                if one.get("what") in ("shown_with", "capacity") and one.get("key")}
    return out


def _shown(measure: MeasureRef, read: set[str], beside: set[tuple[str, str, str]]) -> bool:
    """A measure this answer shows: read by its own ref, or said beside a value by its key."""
    return measure.ref in read or (measure.grain.platform, measure.grain.kind, measure.key) in beside


def _chart_beside(part: Part, measure: MeasureRef, held: list[MeasureRef], read: set[str],
                  said: set[tuple[Any, ...]], beside: set[tuple[str, str, str]]) -> None:
    """A measure offered under a chart of NG's page covers that chart's other measures: the ones not read are said
    once, by NG's title and their names."""
    chart = measure.origin.page_chart
    same = [one for one in held if one.key and one.grain.platform == measure.grain.platform
            and one.grain.kind == measure.grain.kind and one.origin.page_chart is not None
            and one.origin.page_chart.title == chart.title]
    shown = {one.key for one in same if _shown(one, read, beside)}
    missing = list(dict.fromkeys(measure_name(one) for one in same if one.key not in shown))
    heard = ("chart", chart.title, measure.grain.platform, measure.grain.kind)
    if not missing or heard in said:
        return
    said.add(heard)
    note = {"kind": "note", "text": f"XorMon's {chart.title} chart also shows {_each_named(missing)}; "
                                    f"{'it is' if len(missing) == 1 else 'they are'} not in this answer."}
    if note not in part.badges:
        part.badges.append(note)


def _shown_objects(env: ComposeEnv, part: Part) -> list[str]:
    """The objects a part shows: the ones it covers, else the rows of its reads (a table of a listing)."""
    if part.covers:
        return list(part.covers)
    out: list[str] = []
    for ref in part.claim["source"]["result_refs"]:
        read = checked_read(env, ref)
        data = read[1] if isinstance(read, tuple) else None
        rows = (data.get("rows") or data.get("series")) if isinstance(data, dict) else data
        out += [row["object_ref"] for row in rows or [] if isinstance(row, dict) and is_ref(row.get("object_ref"), "o")]
    return list(dict.fromkeys(out))


def _page_totals_beside(env: ComposeEnv, composed: Composed) -> None:
    """A chart NG's page draws over the children as one total is said once beside what this answer shows of it,
    chart or table: which children NG counts when NG says so, and that each one is shown here."""
    by_ref = {one.ref: one for one in env.store.list_measure_refs(env.ctx)}
    charts: dict[tuple[str, str, str], tuple[Any, Any, list[tuple[Part, list[str]]]]] = {}
    for part, ref in _answered(env, composed):
        measure = by_ref.get(ref)
        shown = on_page(env, measure) if measure is not None else None
        if shown is None or not shown.children or shown.total is False:
            continue
        key = (shown.title, measure.grain.platform, measure.grain.kind)
        charts.setdefault(key, (measure, shown, []))[2].append((part, _shown_objects(env, part)))
    for measure, shown, parts in charts.values():
        read = list(dict.fromkeys(one for _part, objects in parts for one in objects))
        said = page_total_note(env, measure, shown, read)
        if said is None:
            continue
        note, about = said
        # on the first part that shows what the note is about, not on another object's chart
        part = next((part for part, objects in parts if set(objects) & set(about)), parts[0][0])
        if note not in part.badges:
            part.badges.append(note)


def _families_named(env: ComposeEnv, word: str) -> tuple[str, ...]:
    """Empty when the catalog keeps no such word table."""
    read = getattr(env.catalog, "families_by_word", None)
    return tuple(read(word)) if callable(read) else ()


def once_per_read(env: ComposeEnv, composed: Composed) -> None:
    """A note about the read itself is said once, on its first part; a note about one value stays with that value.
    The same note word for word over the same read is said once where both parts answer the same objects."""
    said: set[tuple[str, str, str]] = set()
    noted: set[tuple[str, str, str, frozenset[str]]] = set()
    answers = _answers_about(composed.parts)
    for part in composed.parts:
        refs = [ref for ref in part.claim["source"]["result_refs"] if isinstance(ref, str)]
        about = answers[id(part)]
        kept = []
        for badge in part.badges:
            own = {(ref, str(badge.get("kind")), str(badge.get("text"))) for ref in refs}
            origins = own & env.beside_reads
            same = {(*one, about) for one in own} if badge.get("kind") == "note" else set()
            if (origins and origins <= said) or (same and same <= noted):
                continue
            said |= origins
            noted |= same
            kept.append(badge)
        part.badges = kept


def _answers_about(parts: list[Part]) -> dict[int, frozenset[str]]:
    """The objects and sets each part's block answers; parts drawn as one block (a chart's lines) answer together."""
    out: dict[int, frozenset[str]] = {}
    for group in drawn_together(parts):
        held: set[str] = set()
        for part in group:
            subject = part.claim.get("subject") if isinstance(part.claim.get("subject"), dict) else {}
            held.update(one for one in subject.get("object_refs") or [] if isinstance(one, str))
            held.update(part.covers)
            if isinstance(subject.get("selection_ref"), str):
                held.add(subject["selection_ref"])
        out.update((id(part), frozenset(held)) for part in group)
    return out


def _unmark_assumed(config: dict[str, Any] | None) -> None:
    """Takes the "assumed" mark off the windows a block shows; the claim keeps its window as it was."""
    config = config if isinstance(config, dict) else {}
    windows = [config.get("window")] + [side.get("window") for side in config.get("sides") or []
                                        if isinstance(side, dict)]
    for window in windows:
        if isinstance(window, dict) and window.get("assumed"):
            window["assumed"] = False


def _window_notes(claim: dict[str, Any]) -> set[str]:
    sides = [side for side in claim.get("sides") or [] if isinstance(side, dict)]
    windows = [claim.get("window")] + [side.get("window") for side in sides]
    return {str(window["note"]) for window in windows if isinstance(window, dict) and window.get("note")}


def assumed_once(composed: Composed) -> None:
    """What the answer assumed (no period named, so the newest sample was read) is said once for the whole answer,
    on the first part that says it; the parts after it keep neither that note nor their windows' "assumed" mark."""
    said: set[str] = set()
    for part in composed.parts:
        part.badges = [badge for badge in part.badges
                       if not (badge.get("kind") == "assumed" and badge.get("text") in said)]
        notes = _window_notes(part.claim)
        if notes and notes <= said:
            _unmark_assumed(part.config)
        said |= {str(badge.get("text")) for badge in part.badges if badge.get("kind") == "assumed"}


#: What an answer says once when a read of its turn kept the last answer's measure without looking it up.
CARRIED_FROM_PREVIOUS = ("Assumed from your previous question: the same {noun} ({labels}). Name the {noun} if you "
                         "meant {other}.")
#: The same for a measure an older question found: said as a fact, since the sentence may have named it.
CARRIED_FROM_EARLIER = ("Not looked up again for this question: the {noun} {labels}, found for an earlier one. Name "
                        "the {noun} if you meant {other}.")


def carried_once(env: ComposeEnv, composed: Composed) -> None:
    """A part resting on a read of this turn that kept a measure of an earlier question (agent.loop TurnBinding)
    says so once for the whole answer, as an assumed badge on the first such part; each such claim notes how its
    measure came (R-CARRIED)."""
    kept: dict[str, dict[str, Any]] = {}
    made_from: dict[str, list[str]] = {}
    for ref in env.fresh_results:
        try:
            result = env.store.get_result(env.ctx, ref)
        except Refusal:
            continue
        # a pick or a page of a read of this turn rests on that read
        made_from[ref] = [one for one in refs_in(result.recipe.args) if is_ref(one, "r")]
        if isinstance(result.summary, dict) and isinstance(result.summary.get(MEASURE_CARRIED), dict):
            kept[ref] = result.summary[MEASURE_CARRIED]

    def carried_by(ref: str, depth: int = 0) -> list[str]:
        if ref in kept:
            return [ref]
        return [one for inner in made_from.get(ref, []) if depth < 3 for one in carried_by(inner, depth + 1)]

    found: dict[str, list[str]] = {"previous": [], "earlier": []}
    first: Part | None = None
    for part in composed.parts:
        claim = part.claim
        refs = list(dict.fromkeys(one for ref in (claim.get("source") or {}).get("result_refs") or []
                                  for one in carried_by(ref)))
        if not refs or not claim["verification"]["passed"] or claim["kind"] in ("question", "unavailable"):
            continue
        previous = {one for ref in refs for one in kept[ref].get("previous") or []}
        measures = list(dict.fromkeys(one for ref in refs for key in found for one in kept[ref].get(key) or []
                                      if is_ref(one, "m", "p")))
        for one in measures:
            key = "previous" if one in previous else "earlier"
            if one not in found[key]:
                found[key].append(one)
        claim["verification"]["checks"].append(f"R-CARRIED: {', '.join(measures)} came how carried: read for an "
                                               "earlier question, not looked up in this one")
        first = first or part
    labels = []
    for ref in found["previous"] + found["earlier"]:
        try:
            label = measure_name(env.store.get_measure_ref(env.ctx, ref))
        except Refusal:
            continue
        if label and not is_ref(label) and label not in labels:
            labels.append(label)
    if first is None or not labels:
        return
    one = len(labels) == 1
    template = CARRIED_FROM_EARLIER if found["earlier"] else CARRIED_FROM_PREVIOUS
    first.badges.append({"kind": "assumed", "text": template.format(
        noun="measure" if one else "measures", labels=listed_names(labels), other="another" if one else "others")})


#: Formats of a file the person may ask the answer in, as the answer names them.
_FILE_FORMATS = {"csv": "CSV", "xlsx": "Excel", "xls": "Excel", "excel": "Excel", "spreadsheet": "spreadsheet"}
#: A format word asks for a file only beside these ('as CSV', 'a CSV file', 'export to Excel'); alone 'CSV' may be
#: Cluster Shared Volumes and 'csv-node1' a name.
_FILE_BESIDE = frozenset({"file", "files", "export", "exported", "download", "format", "sheet"})
_FILE_INTO = frozenset({"as", "in", "to", "into"})
#: Phrases asking for the answer as a file, an export or a download.
_FILE_PHRASES = tuple(tuple(one.split()) for one in (
    "export to", "export as", "export into", "export it", "export this", "export them", "download it", "download this",
    "download them", "download as", "for download", "downloadable", "save as", "save it", "save this")) + tuple(
    (verb, "the", noun) for verb in ("export", "download", "save")
    for noun in ("table", "list", "data", "results", "rows", "values"))
#: 'to a file' asks for a file only where no noun follows ('a file server', 'a file system' name things).
_INTO_FILE = tuple(tuple(one.split()) for one in ("as a file", "to a file", "into a file", "in a file"))
_AFTER_FILE = frozenset({"", "please", "and", "or", "so", "for", "that", "with", "i", "which"})
#: What an answer says once when a file was asked: none is made, the answer is shown in the chat.
NO_FILE = "I cannot create {what}, so the {shown} is shown here instead."


def _format_asked(words: list[str], at: int) -> bool:
    before = words[at - 1] if at else ""
    lead = words[at - 2] if at > 1 and before in ("a", "an", "the") else before
    return lead in _FILE_INTO or lead in _FILE_BESIDE or (words + [""])[at + 1] in _FILE_BESIDE


def no_file_made(env: ComposeEnv, composed: Composed) -> None:
    """A file the person asks for (a CSV, a spreadsheet, an export) is never made: one sentence says so beside the
    answer shown instead, on its first table."""
    words = words_of(env.sentence)
    formats = [_FILE_FORMATS[word] for at, word in enumerate(words) if word in _FILE_FORMATS
               and (word == "spreadsheet" or _format_asked(words, at))]
    into = any((words + [""])[at + len(phrase)] in _AFTER_FILE
               for phrase in _INTO_FILE for at in positions(words, phrase))
    if not composed.parts or not (formats or into or any(positions(words, phrase) for phrase in _FILE_PHRASES)):
        return
    table = next((part for part in composed.parts if part.block == "table"), None)
    what = f"{'an' if formats[0][0] in 'AEIOU' else 'a'} {formats[0]} file" if formats else "a file"
    (table or composed.parts[0]).badges.append(
        {"kind": "note", "text": NO_FILE.format(what=what, shown="table" if table else "answer")})


def _map_pages(env: ComposeEnv, composed: Composed) -> None:
    """Adds the page NG's menu links for a map, once per map; never makes one up."""
    shown = {ref for part in composed.parts if part.claim.get("entity_kind") == "page"
             for ref in part.claim["source"]["result_refs"]}
    for part in list(composed.parts):
        claim = part.claim
        if not claim["verification"]["passed"] or claim["kind"] in ("question", "unavailable"):
            continue
        for ref in claim["source"]["result_refs"]:
            if ref in shown:
                continue
            try:
                result = env.store.get_result(env.ctx, ref)
            except Refusal:
                continue
            if result.tool != "topology" or pages_on(env, result):
                continue
            shown.add(ref)
            composed.parts += page_parts(env, result)


def _misshapen(env: ComposeEnv, kind: str | None, fields: list[str], result_refs: list[str] | None = None) -> Part:
    return unavailable_part(env, "internal_error", RULE_WORDS["R-DRAFT"], rule="R-DRAFT",
                            failed=[f"R-DRAFT: {', '.join(fields)} not in the shape a claim draft takes"],
                            failed_kind=kind, result_refs=result_refs)


def _said_once(composed: Composed) -> None:
    """Dedupes identical claims, and drops a failed per-row draft whose listing is already shown as a table."""
    tables = {ref for part in composed.parts if part.claim["verification"]["passed"] and part.block == "table"
              and part.claim["kind"] in ("count", "ranking") for ref in part.claim["source"]["result_refs"]}
    listed: dict[str, int] = {}
    for part in composed.parts:
        if part.claim["verification"]["passed"] and part.claim["kind"] == "existence":
            for ref in part.claim["source"]["result_refs"]:
                listed[ref] = listed.get(ref, 0) + 1
    tables |= {ref for ref, count in listed.items() if count >= 2}
    kept: list[Part] = []
    seen: dict[tuple[Any, ...], Part] = {}
    refusals: dict[tuple[str, str], Part] = {}
    for part in composed.parts:
        claim = part.claim
        if claim["verification"]["passed"] and claim["kind"] not in ("question", "unavailable"):
            # same words over another read are another answer; over the same objects without a table, one answer
            objects = claim["subject"]["object_refs"]
            key: tuple[Any, ...] = (
                (claim["kind"], claim["text"], tuple(sorted(objects)), claim["subject"].get("selection_ref"),
                 json.dumps(claim.get("window"), sort_keys=True))
                if objects and part.block != "table" else
                (claim["kind"], claim["text"], tuple(claim["source"]["result_refs"])))
            first = seen.get(key)
            if first is not None:
                # what the one said also rests on and covers stays with it
                first.covers = list(dict.fromkeys(first.covers + part.covers))
                refs = first.claim["source"]["result_refs"]
                first.claim["source"]["result_refs"] = list(dict.fromkeys(refs + claim["source"]["result_refs"]))
                first.badges += [one for one in part.badges if one not in first.badges]
                composed.notes.append(f"a {claim['kind']} claim repeated word for word was said once")
                continue
            seen[key] = part
        elif claim["verification"]["passed"] and claim["kind"] == "unavailable":
            # merges a refusal repeated across the objects it covers
            key = (str(claim.get("reason_code")), claim["text"])
            first = refusals.get(key)
            if first is not None:
                first.covers = list(dict.fromkeys(first.covers + part.covers))
                refs = first.claim["subject"]["object_refs"]
                first.claim["subject"]["object_refs"] = list(dict.fromkeys(refs + claim["subject"]["object_refs"]))
                composed.notes.append("a refusal repeated word for word was said once")
                continue
            refusals[key] = part
        elif (not claim["verification"]["passed"] and claim.get("failed_claim_kind") in _PER_ROW_KINDS
              and claim["source"]["result_refs"] and set(claim["source"]["result_refs"]) <= tables):
            composed.notes.append(f"a failed {claim['failed_claim_kind']} draft over a listing whose whole table is "
                                  f"shown was left out ({'; '.join(claim['verification']['failed'])})")
            continue
        kept.append(part)
    composed.parts = kept


#: Failures of a draft whose kind fits its read, so the read is worth showing as it is.
_WHICH_ROW_RULES = frozenset({"R-SUBJECT", "R-ROW-FOR-TARGET", "R-COMPOSE"})
#: At most this many reads are shown as they were read in place of an answer.
SHOWN_AS_READ = 2
AS_READ = "This is what I read."


def _read_behind(env: ComposeEnv, part: Part) -> tuple[Result, list[dict[str, Any]]] | None:
    """The read with rows a draft failed over only for how it was written; None for any other part."""
    claim = part.claim
    verification = claim["verification"]
    refs = claim["source"]["result_refs"]
    if (claim["kind"] != "unavailable" or verification["passed"] or claim.get("reason_code") != "internal_error"
            or verification["rule"] not in _WHICH_ROW_RULES or claim.get("failed_claim_kind") in (None, "question")
            or not refs or refs[0] not in env.fresh_results):
        return None
    read = checked_read(env, refs[0])
    if isinstance(read, Refusal):
        return None
    result, data = read
    rows = rows_of(data)
    if result.shape not in ("rows", "relations") or not rows:
        return None
    # a read is never shown in place of an object it holds nothing of
    about = {one.item_id for one in _held_objects(env, claim["subject"]["object_refs"] + _drafts_about(env))}
    held = {row.get("item_id") for row in rows}
    subjects = {one.item_id for one in _held_objects(env, result.subject.object_refs)}
    # the objects read for hold the rows only when no row is one of their own
    if not subjects & held:
        held |= subjects
    if not about <= held:
        return None
    return result, rows


def _drafts_about(env: ComposeEnv) -> list[str]:
    out: list[str] = []
    for draft in env.drafts:
        subject = draft.get("subject") if isinstance(draft, dict) else None
        refs = subject.get("object_refs") if isinstance(subject, dict) else None
        out += [ref for ref in refs or [] if isinstance(ref, str)]
    return out


def _shown_as_read(env: ComposeEnv, composed: Composed) -> None:
    """When nothing passed, the read drafts failed over is shown once as read; their checks stay for the retry."""
    if any(part.claim["verification"]["passed"] for part in composed.parts):
        return
    shown: dict[str, list[Part]] = {}
    order: list[Part | str] = []
    for part in composed.parts:
        behind = _read_behind(env, part)
        if behind is None or (behind[0].ref not in shown and len(shown) >= SHOWN_AS_READ):
            order.append(part)
            continue
        result, rows = behind
        if result.ref not in shown:
            shown[result.ref] = []
            order.append(result.ref)
        _as_read(env, part, result, rows)
        shown[result.ref].append(part)
    composed.parts = [one for item in order for one in (shown[item] if isinstance(item, str) else [item])]


def _as_read(env: ComposeEnv, part: Part, result: Result, rows: list[dict[str, Any]]) -> None:
    claim = part.claim
    read = read_words(env, [result.ref]) or "the data"
    said = f"I read {read}, but could not put the answer together from it"
    named = _held_objects(env, claim["subject"]["object_refs"])
    claim["text"] = f"{unavailable_sentence(said, named[0].name if len(named) == 1 else None)} {AS_READ}"
    claim["reason"] = end_sentence(said)
    claim["verification"]["checks"].append(f"R-SHOWN-AS-READ: {result.ref} is shown as it was read, since no "
                                           "draft over it could be put together")
    title = offer_words(env, [result.ref])
    # every draft that failed over this read is said with the one table of it
    part.block, part.said_above, part.merge = "table", True, ("as_read", result.ref)
    part.title = title[:1].upper() + title[1:] if title else None
    part.config = _table_config(env, result, rows, order=None, window=None)
    badges = result_badges(result, None, env=env)
    if isinstance(result.summary, dict) and result.summary.get("is_prediction") is True:
        badges.append({"kind": "note", "text": PREDICTION_SAYS})
    part.badges += [one for one in badges if one not in part.badges]


def unavailable_answer(env: ComposeEnv, code: str, reason: str, *, rule: str = "R-REASON-CODE",
                       failed: list[str] | None = None, tool: str | None = None) -> Composed:
    """A whole answer that is one unavailable claim (no model answer, a configuration that stops the turn)."""
    return keep_pages(env, Composed(parts=[unavailable_part(env, code, reason, rule=rule, failed=failed, tool=tool)]))


def model_ended_answer(env: ComposeEnv, code: str = "internal_error", reason: str = MODEL_ENDED, *,
                       failed: list[str] | None = None) -> Composed:
    """The turn ended without compose_answer (or with drafts that never fit it, or out of time): one unavailable
    claim saying what was read and what to ask instead, never the model's text - or, when a refusal of the turn
    asks which of several things of one name is meant, that question."""
    composed = Composed()
    asked = refused_choice(env, composed)
    if asked is not None and asked.claim["kind"] == "question":
        composed.parts.append(asked)
        composed.notes.append("the turn ended without an answer; the question its refusal asks is asked instead")
        return keep_pages(env, composed)
    return keep_pages(env, Composed(parts=[ended_part(env, code, reason,
                                                      failed=failed or ["R-END: the turn did not end with "
                                                                        "compose_answer"])]))


def _set_in_place_of_a_choice(draft: dict[str, Any], env: ComposeEnv, composed: Composed) -> None:
    """A "which one" over a listed/found set is answered as that set's count and table, not a choice between members."""
    listed = listed_set_of(env, draft)
    ref = listed or found_set_of(env, draft)
    before = len(composed.parts)
    if any(isinstance(other, dict) and other is not draft and ref in (other.get("result_refs") or [])
           and other.get("kind") != "question" for other in env.drafts):
        composed.notes.append(f"a question over the members of the set {ref} lists was left out: another draft of "
                              "this answer already answers from that set")
        return
    count_draft({"kind": "count", "result_refs": [ref]}, env, composed)
    said = (f"R-OPTIONS-FROM-RESULTS: the options were members of the set {ref} lists, none of them a candidate of "
            "the person's words; the set is the answer, not a choice between its members") if listed else (
            f"R-OPTIONS-FROM-RESULTS: the options were the objects {ref} found, each decided by the words and none "
            "asked about by an operation of this turn; they are the answer, not a choice between them")
    for part in composed.parts[before:]:
        part.claim["verification"]["checks"].append(said)


#: Claim kinds that state nothing of the objects a read holds.
_NOT_READ_KINDS = frozenset({"unavailable", "question", "about", "doc_answer"})


def _of_its_objects(draft: dict[str, Any]) -> bool:
    """A draft about the objects it names (its row, the other side, its subject), not about the set read with them."""
    rows = [draft.get(key) if isinstance(draft.get(key), dict) else {} for key in ("row", "row_b", "subject")]
    return bool(rows[0].get("object_ref") or rows[1].get("object_ref") or rows[2].get("object_refs"))


#: What the assistant is told of a draft over a read wider than the object the person named, and what the person
#: reads when it stays.
WIDER_TOLD = ("{ref} was read over every {kind} of {platform}, while the person named {names}: a read of the {kinds} "
              "of {names} keeps to the ones under {it}.")
WIDER_AGAIN = " Read again over {over}{then}"
WIDER_UNION = "{union} (the {kinds} listed under {it}{others})"
WIDER_LISTED = "the {kinds} listed under {it} ({listings}){others}"
WIDER_OTHERS = ", joined by combine_selections op union with {scopes} the sentence names"
WIDER_READ = ", and draft over that read{held}"
WIDER_HELD = " ({result} is that listing)"
WIDER_TABLE = (", as one read_table over that set with columns of {keys} for the period asked and {values}{order}, "
               "and draft {what}over that table")
WIDER_ORDER = ", order_by column_1 ({key}) {direction} with limit {limit}"
WIDER_REFUSED = (" XorMon refused to list {what} ({message}), so they are not read apart: draft unavailable with that "
                 "reason for them")
WIDER_MISSING = "it was read over every {platform} {kind}, not over those of {names}"


def _wider_than_named(draft: dict[str, Any], env: ComposeEnv) -> Failed | None:
    """R-TOPIC: a draft over a read of every object of a kind on a platform, where the person named an object of
    that platform holding objects of the kind, answers of more than was asked."""
    from .asked import wider_than_named  # the asks' checks read the sets as the gaps do
    from .evidence import ranked_order, sentence_keys, sentence_mentions_of, table_values_said

    refs = _result_refs(draft)
    beside = [ref for one in env.drafts if isinstance(one, dict) and one is not draft for ref in _result_refs(one)]
    wider = wider_than_named(env, refs, beside) if refs else None
    if wider is None:
        return None
    kind = env.names.kind_label(wider.platform, wider.kind) or wider.kind
    platform = env.names.platform_label(wider.platform) or wider.platform
    kinds = plural_of(kind)
    listed, refused, listings = [], [], []
    for obj, held in zip(wider.named, wider.under_sets):
        if not held and obj.ref in env.unlisted:
            refused.append((f"the {kinds} of {obj.name}", env.unlisted[obj.ref]))
            continue
        listed.append(obj.name)
        listings.append(held or f"list_objects with scope container_ref {obj.ref} and kind {wider.kind}, or relations "
                                f"children of {obj.ref} with kind {wider.kind}")
    scopes = []
    for (one, other), held in zip(wider.others, wider.others_listed):
        label = f"the {plural_of(env.names.kind_label(one, other) or other)} of {env.names.platform_label(one) or one}"
        if not held and f"{one}/{other}" in env.unlisted:
            refused.append((label, env.unlisted[f"{one}/{other}"]))
            continue
        scopes.append((label, held or f"list_objects with scope platform {one}, kind {other}"))
    it = "it" if len(listed) == 1 else "them"
    if wider.union is not None:
        others = " and ".join(label for label, _held in scopes)
        over = WIDER_UNION.format(union=wider.union, kinds=kinds, it=it, others=f" joined with {others}" if others
                                  else "")
    elif listings:
        over = WIDER_LISTED.format(kinds=kinds, it=it, listings="; ".join(listings), others=WIDER_OTHERS.format(
            scopes=" and ".join(f"{label} ({held})" for label, held in scopes)) if scopes else "")
    else:
        over = " and ".join(f"{label} ({held})" for label, held in scopes)
    mentions = sentence_mentions_of(env) if getattr(env.catalog, "bindings_of", None) else []
    keys = sorted({key for grain in [(wider.platform, wider.kind), *wider.others]
                   for key in sentence_keys(env.catalog, mentions, *grain)}) if mentions else []
    read = checked_read(env, wider.ref) if draft.get("kind") == "ranking" else None
    ranked = ranked_order(read[0]) if read is not None and not isinstance(read, Refusal) else None
    if ranked is not None:
        keys = [ranked[1], *(one for one in keys if one != ranked[1])]
    order = WIDER_ORDER.format(key=ranked[1], direction=ranked[2], limit=ranked[3]) if ranked is not None else ""
    # one set to draft over: its listing is a read a draft rests on
    single = wider.union or (wider.listed_under[0] if len(wider.listed_under) == 1 and not wider.others else None)
    result = _listing_result(env, single)
    then = WIDER_TABLE.format(keys=", ".join(keys), order=order, values=table_values_said(env.sentence),
                              what="the ranking " if ranked is not None else "") if keys else WIDER_READ.format(
        held=WIDER_HELD.format(result=result) if result else "")
    names = listed_names([one.name for one in wider.named])
    told = WIDER_TOLD.format(ref=wider.ref, kind=kind, platform=platform, names=names, kinds=kinds,
                             it="it" if len(wider.named) == 1 else "them")
    if over:
        told += WIDER_AGAIN.format(over=over, then=then)
    for what, message in refused:
        told += WIDER_REFUSED.format(what=what, message=message.rstrip("."))
    return Failed("R-TOPIC", "malformed_request", told,
                  missing=WIDER_MISSING.format(platform=platform, kind=kind, names=listed_names(list(wider.here))))


def _listing_result(env: ComposeEnv, ref: str | None) -> str | None:
    """The read that made a set, when it is of this turn."""
    try:
        held = env.store.get_selection(env.ctx, ref) if ref else None
    except Refusal:
        return None
    return held.result_ref if held is not None and held.result_ref in env.fresh_results else None


#: Claim kinds a look-up by name gives: each says something about the name it looked up.
_NAME_CLAIMS = frozenset({"absence", "count", "existence", "none_passed"})
#: What the person reads when words the sentence says as NG's vocabulary were looked up as a name.
KIND_OF_OBJECT = "those words name a kind of object here, not one object's name"
NOT_A_NAME = f"{KIND_OF_OBJECT}, and objects of that kind were not read"
KIND_NEXT_STEP = "You can ask me to list the objects of that kind."


def _reading_words(word: Any) -> str:
    kind = getattr(word, "kind", None)
    keys = ([kind] if word.as_ == "kind" and kind else [word.class_] if word.as_ == "class" and word.class_
            else list(word.platforms))
    return f"the {word.as_} {word.label}" + (f" ({', '.join(keys[:3])})" if keys else "")


def _kind_looked_up_as_a_name(draft: dict[str, Any], env: ComposeEnv) -> Failed | None:
    """R-TOPIC: a whole-name look-up of words the sentence reads as NG's vocabulary answers nothing asked."""
    refs = _result_refs(draft)
    if not refs or not env.named:
        return None
    try:
        result = env.store.get_result(env.ctx, refs[0])
    except Refusal:
        return None
    # part of a name is matched as the words are written
    if not _looks_up_one_name(result):
        return None
    args = result.recipe.args if isinstance(result.recipe.args, dict) else {}
    query = next((args[key] for key in QUERY_READS.get(result.tool, ()) if isinstance(args.get(key), str)), "")
    looked = words_of(query)
    readings = [one for one in env.named
                if any(same_word(word, said) for word in looked for said in words_of(one.word))]
    said = [word for one in readings for word in words_of(one.word)]
    rest = [word for word in looked if not any(same_word(word, one) for one in said)]
    # a kind said inflected escapes the sentence's reading, while the look-up spells NG's label of it
    labelled = _labelled_kinds(readings, rest)
    if not looked or (rest and not labelled):
        return None
    what = ", ".join(dict.fromkeys([*(_reading_words(one) for one in readings),
                                    *(f"{word.label}'s kind {label} ({kind})" for word, kind, label in labelled)]))
    return Failed("R-TOPIC", "malformed_request",
                  f"{result.ref} looked {query!r} up as the name of an object, but the sentence says those words as "
                  f"{what}: they name a kind of object, not a name. {_reads_instead(readings, labelled)}",
                  missing=NOT_A_NAME, then=KIND_NEXT_STEP)


def _labelled_kinds(readings: list[Any], rest: list[str]) -> list[tuple[Any, str, str]]:
    """The kinds of a platform the sentence names whose NG label is the rest of the words looked up."""
    if not rest:
        return []
    out: list[tuple[Any, str, str]] = []
    for word in readings:
        for _platform, kind, label in getattr(word, "records", ()) if word.as_ == "platform" else ():
            spelled = words_of(label)
            if len(spelled) == len(rest) and all(same_word(one, other) for one, other in zip(rest, spelled)):
                out.append((word, kind, label))
    return list(dict.fromkeys(out))


def _reads_instead(readings: list[Any], labelled: list[tuple[Any, str, str]]) -> str:
    """The put-right of R-TOPIC, naming the reads a named platform and a kind of it stand for."""
    from ..tools.identity import reads_said  # the tools load with the registry, not with the composer
    kinds = [kind for _word, kind, _label in labelled]
    kinds += [one.kind for one in readings if one.as_ == "kind" and one.kind]
    reads: list[dict[str, Any]] = []
    for word in readings:
        if not isinstance(word, ScopeWord) or word.as_ != "platform":
            continue
        for kind in dict.fromkeys(kinds):
            if any(word.records_kind(platform, kind) for platform in word.platforms):
                reads += [one for one in family_reads(word, kind) if one not in reads]
    if len(reads) > 1:
        return (f"Read each of them (list_objects, {'; '.join(f'scope {reads_said(one)}' for one in reads)}), "
                "combine the sets with combine_selections op union, then draft or read the measure over the union; "
                "a read made with count_only has no set to combine")
    scope = f", scope {reads_said(reads[0])}" if reads else ""
    return f"Read the objects of that scope (list_objects{scope}; count_only for how many) and draft over that read"


def _readings_looked_up(env: ComposeEnv, ref: str) -> list[Any]:
    """The readings of the sentence's words that a look-up by name took as a name."""
    try:
        result = env.store.get_result(env.ctx, ref)
    except Refusal:
        return []
    args = result.recipe.args if isinstance(result.recipe.args, dict) else {}
    query = next((args[key] for key in QUERY_READS.get(result.tool, ()) if isinstance(args.get(key), str)), "")
    looked = words_of(query)
    return [one for one in env.named if any(same_word(word, said) for word in looked
                                            for said in words_of(one.word) + words_of(one.label))]


def _reads_of_the_kind(env: ComposeEnv, readings: list[Any], refs: Iterable[str]) -> list[str]:
    """This turn's reads, other than look-ups by name, of a scope the readings name."""
    named = {"platform": {platform for one in readings for platform in one.platforms},
             "kind": {getattr(one, "kind", None) for one in readings if one.as_ == "kind"} - {None},
             "class": {one.class_ for one in readings} - {None}}
    # a name also stands for the kinds of other platforms NG labels the same, each a read of its own
    family = {(platform, read["kind"]) for word in readings if isinstance(word, ScopeWord) and word.as_ == "platform"
              for kind in sorted(named["kind"]) or [None] for read in family_reads(word, kind)
              for platform in [read.get("platform"), *(read.get("platforms") or [])] if platform}
    return [ref for ref in sorted(set(refs) & env.fresh_results) if _reads_the_scope(env, ref, named, family)]


def _reads_the_scope(env: ComposeEnv, ref: str, named: dict[str, set[str]], family: set[tuple[str, str]],
                     seen: frozenset[str] = frozenset()) -> bool:
    if ref in seen:
        return False
    try:
        result = env.store.get_result(env.ctx, ref)
    except Refusal:
        return False
    if result.tool in NAME_LOOKUPS:
        return False
    args = result.recipe.args if isinstance(result.recipe.args, dict) else {}
    scope = args.get("scope")
    if not isinstance(scope, dict):
        # a union of reads of that scope reads it too
        selection, parents = _parents(env.store, env.ctx, result)
        return (selection is not None and selection.origin.operation == "union" and bool(parents)
                and all(_reads_the_scope(env, one.ref, named, family, seen | {ref}) for one in parents))
    asked = {"platform": [scope.get("platform"), *(scope.get("platforms") or [])],
             "kind": [scope.get("kind")], "class": [scope.get("class")]}
    said = [(key, value) for key, values in asked.items() for value in values if isinstance(value, str)]
    grains = [(platform, scope.get("kind")) for key, platform in said if key == "platform"]
    in_family = bool(grains) and all(grain in family for grain in grains)
    return bool(said) and all(value in named[key] or (in_family and key != "class") for key, value in said)


def _kind_read_beside(env: ComposeEnv, draft: dict[str, Any], looked_up: Failed) -> Failed:
    """R-TOPIC points at the read of that kind this turn already made, and never says it was not read."""
    refs = _result_refs(draft)
    read = _reads_of_the_kind(env, _readings_looked_up(env, refs[0]), env.fresh_results) if refs else []
    if not read:
        return looked_up
    then = looked_up.then
    if then == KIND_NEXT_STEP:
        offer = offer_words(env, read[:1])
        then = ASK_INSTEAD.format(what=offer) if offer else None
    return Failed(looked_up.rule, looked_up.code, f"{looked_up.reason}; {read[0]} read that scope in this turn",
                  missing=KIND_OF_OBJECT if looked_up.missing == NOT_A_NAME else looked_up.missing, then=then)


def _topic_answered_beside(env: ComposeEnv, composed: Composed) -> None:
    """An R-TOPIC failure is left out when a claim of the answer passed over this turn's read of that kind."""
    passed = {ref for part in composed.parts if part.claim["verification"]["passed"]
              for ref in part.claim["source"]["result_refs"]}
    kept = []
    for part in composed.parts:
        verification, refs = part.claim["verification"], part.claim["source"]["result_refs"]
        answered = (_reads_of_the_kind(env, _readings_looked_up(env, refs[0]), passed)
                    if not verification["passed"] and verification["rule"] == "R-TOPIC" and refs else [])
        if answered:
            composed.notes.append(f"a {part.claim.get('failed_claim_kind')} draft over {refs[0]}, which looked words "
                                  f"of a kind up as a name, was left out: a claim over {answered[0]}, a read of that "
                                  "kind, answers")
            continue
        kept.append(part)
    composed.parts = kept


def _looks_up_one_name(result: Result) -> bool:
    if result.tool not in NAME_LOOKUPS:
        return False
    args = result.recipe.args if isinstance(result.recipe.args, dict) else {}
    from ..tools.identity import NAME_SET_OPS, SET_OPERATORS  # the tools load with the registry, not with the composer
    return args.get("name_op") not in NAME_SET_OPS and args.get("operator") not in SET_OPERATORS


#: Forms of an ask that a whole listing answers.
SET_FORMS = frozenset({"which", "contents"})
#: Listings whose rows are members of the thing listed: a member named is checked against them, needing no row.
MEMBER_LISTINGS = frozenset({("custom_groups", "members"), ("tags", "items")})


def _per_row(draft: dict[str, Any], env: ComposeEnv, composed: Composed) -> None:
    """A draft about one row that failed only for naming none is answered by the listing it points at."""
    kind = draft["kind"]
    before = len(composed.parts)
    _COMPOSERS[kind](draft, env, composed)
    made = composed.parts[before:]
    if len(made) != 1 or not _names_no_row(draft, made[0].claim) or (listing := _listing_of(draft, env)) is None:
        return
    del composed.parts[before:]
    ref, rows = listing
    if rows > 1:
        _listing_in_place_of_a_row(draft, env, composed, ref)
    else:
        _COMPOSERS[kind]({**draft, "row": {"position": 0}}, env, composed)
    # a listing that cannot answer either leaves the draft's own failure for the model to put right
    if not all(part.claim["verification"]["passed"] for part in composed.parts[before:]):
        composed.parts[before:] = made


def _names_no_row(draft: dict[str, Any], claim: dict[str, Any]) -> bool:
    verification = claim["verification"]
    if verification["passed"] or claim["kind"] != "unavailable":
        return False
    named = (draft.get("subject") or {}).get("object_refs")
    return verification["rule"] == "R-ROW-FOR-TARGET" or (verification["rule"] == "R-SUBJECT" and not named)


def _listing_of(draft: dict[str, Any], env: ComposeEnv) -> tuple[str, int] | None:
    """The listing a draft that names no row stands for, and its row count, when a count of it says what was meant."""
    row = draft.get("row") if isinstance(draft.get("row"), dict) else {}
    refs = _result_refs(draft)
    if (draft.get("entity_kind") == "page" or not refs
            or any(row.get(key) is not None for key in ("position", "object_ref", "pick"))):
        return None
    read = checked_read(env, refs[0])
    if isinstance(read, Refusal):
        return None
    result, data = read
    args = result.recipe.args if isinstance(result.recipe.args, dict) else {}
    rows = rows_of(data)
    if result.tool not in tools_for_kind("count") or args.get("op") == "detail" or not rows:
        return None
    forms = {one["form"] for one in asked_of(env.asked, env)}
    if forms and not forms & SET_FORMS:
        return None
    # objects one name may mean are for the person to choose between, not a set to count
    held = [held_object_of(env, one) for one in rows]
    if _looks_up_one_name(result) or any(one is not None and one.status == "candidate" for one in held):
        return None
    named = (draft.get("subject") or {}).get("object_refs") or []
    if named and (draft.get("kind") == "existence" or (result.tool, args.get("op")) in MEMBER_LISTINGS):
        return None
    # a relation only some rows have means one of those rows
    relation = draft.get("relation")
    if relation and any(_relation_read(result, one) != relation for one in rows):
        return None
    return result.ref, len(rows)


def _listing_in_place_of_a_row(draft: dict[str, Any], env: ComposeEnv, composed: Composed, ref: str) -> None:
    counted = any(isinstance(other, dict) and other is not draft and ref in (other.get("result_refs") or [])
                  and other.get("kind") == "count" for other in env.drafts)
    if counted or any(ref in part.claim["source"]["result_refs"] and part.claim["kind"] == "count"
                      for part in composed.parts):
        composed.notes.append(f"a {draft.get('kind')} draft naming no row of {ref} was left out: a count of this "
                              "answer already shows that listing")
        return
    before = len(composed.parts)
    count_draft({"kind": "count", "result_refs": [ref]}, env, composed)
    for part in composed.parts[before:]:
        part.claim["verification"]["checks"].append(
            f"R-ROW-FOR-TARGET: a {draft.get('kind')} draft named no row of {ref}, which lists several; the listing "
            "is the answer")


#: Drafts about one object of a search: over the search of one address, about one of the objects that carry it.
_CARRIER_KINDS = frozenset({"existence", "value"})
#: How the person settles which of several objects is meant (core.refs OriginHow): a click, a typed answer, the
#: chat composer.
_PICKS = frozenset({"picked", "corrected", "composer_pick"})


def _carriers_of(draft: dict[str, Any], env: ComposeEnv) -> tuple[Result, list[dict[str, Any]]] | None:
    """The search of one address a draft rests on, with its rows: every row is an object that carries the address."""
    refs = _result_refs(draft)
    if not refs or draft.get("entity_kind") == "page":
        return None
    try:
        result = env.store.get_result(env.ctx, refs[0])
    except Refusal:
        return None
    summary = result.summary if isinstance(result.summary, dict) else {}
    if result.tool != "find_by_address" or summary.get("operator") != "eq":
        return None
    read = checked_read(env, result.ref)
    if isinstance(read, Refusal):
        return None
    rows = rows_of(read[1])
    return (read[0], rows) if rows else None


def _owners(env: ComposeEnv, rows: list[dict[str, Any]]) -> list[int]:
    """For each row, the object it is: a VM and the ESXi VM row of it are one object (merge_views), by index."""
    held = [held_object_of(env, row) for row in rows]
    merged = merge_views([one for one in held if one is not None])
    owner = {one.ref: at for at, group in enumerate(merged) for one in (group.kept, *group.views)}
    return [owner[one.ref] if one is not None else len(merged) + at for at, one in enumerate(held)]


def _carrier_named(env: ComposeEnv, draft: Any, rows: list[dict[str, Any]], owners: list[int]) -> int | None:
    """The row of an address search a draft names: by position, by its object's ref (the row keeps it as ref), by
    its one subject, or the only object when it names none; None when it names no row."""
    if not isinstance(draft, dict):
        return None
    row = draft.get("row") if isinstance(draft.get("row"), dict) else {}
    position = row.get("position")
    if isinstance(position, int) and not isinstance(position, bool):
        return position if 0 <= position < len(rows) else None
    subject = draft.get("subject") if isinstance(draft.get("subject"), dict) else {}
    named = [one for one in subject.get("object_refs") or [] if is_ref(one, "o")]
    ref = row.get("object_ref") or (named[0] if len(named) == 1 else None)
    if is_ref(ref, "o"):
        try:
            obj = env.store.get_object_ref(env.ctx, str(ref))
        except Refusal:
            return None
        return next((at for at, one in enumerate(rows)
                     if obj.ref == one.get("ref") or obj.item_id == one.get("item_id")), None)
    said = bool(named) or any(value is not None for value in row.values())
    return 0 if not said and len(set(owners)) == 1 else None


def _picked(env: ComposeEnv, rows: list[dict[str, Any]], owners: list[int], at: int) -> bool:
    """True when the person picked the object of that row after the search listed the others: the pick confirms which
    carrier the question is about."""
    held = [held_object_of(env, row) for row in rows]
    obj = held[at]
    if obj is None or obj.status != "confirmed" or obj.origin.how not in _PICKS:
        return False
    # a pick older than the search that listed the others again answered an earlier question, not this one
    return all(obj.origin.turn_seq >= one.origin.turn_seq for index, one in enumerate(held)
               if one is not None and owners[index] != owners[at] and one.origin.how == "address")


def _over_every_carrier(draft: dict[str, Any], env: ComposeEnv, composed: Composed, result: Result,
                        rows: list[dict[str, Any]]) -> None:
    """R-ROW-FOR-TARGET: every object one address search found carries that address, so an answer from it names each
    of them - one row each, or one beside a count of the search - unless the person picked the one meant. The status
    of a ref decides only what a later read of that one object may do."""
    owners = _owners(env, rows)
    at = _carrier_named(env, draft, rows, owners)
    row = draft.get("row") if isinstance(draft.get("row"), dict) else {}
    if at is not None and row.get("position") != at:
        # the row of the object named by its ref, as the stored rows of a search keep it (ref, not object_ref)
        draft = {**draft, "row": {"position": at}}
    named = {owners[one] for one in (_carrier_named(env, other, rows, owners) for other in env.drafts
                                     if isinstance(other, dict) and other.get("kind") in _CARRIER_KINDS
                                     and _result_refs(other)[:1] == [result.ref]) if one is not None}
    counted = any(isinstance(other, dict) and other.get("kind") == "count" and result.ref in _result_refs(other)
                  for other in env.drafts)
    everyone = set(owners)
    position = row.get("position")
    unknown_row = isinstance(position, int) and not isinstance(position, bool) and at is None
    if (len(everyone) == 1 or counted or everyone <= named or unknown_row
            or (at is not None and _picked(env, rows, owners, at))):
        if draft["kind"] in _PER_ROW_KINDS:
            _per_row(draft, env, composed)
        else:
            _COMPOSERS[draft["kind"]](draft, env, composed)
        return
    summary = result.summary if isinstance(result.summary, dict) else {}
    value = one_line(summary.get("value")) or "that address"
    total = summary.get("count") if not result.complete and isinstance(summary.get("count"), int) else 0
    lists = f"{len(everyone)} of the {total}" if total > len(everyone) else f"the {len(everyone)}"
    last = len(rows) - 1
    reason = (f"{result.ref} lists {lists} objects that carry {value} and the drafts name "
              f"{len(named & everyone)} of them; every one has the address, whatever its status: draft an existence "
              f"for each row of {result.ref} (row positions 0 to {last}), which the answer shows as one table with "
              f"each object's kind and parent, or put a count over {result.ref} beside this draft")
    said = f"I found {len(everyone)} objects with the address {value}, but the answer did not name every one of them."
    composed.parts.append(failed_part(env, draft, Failed("R-ROW-FOR-TARGET", "malformed_request", reason, said=said),
                                      []))


@dataclass(frozen=True)
class NamedListing:
    """Things NG keeps by name, listed whole by one operation of a tool."""

    op: str
    #: The argument a call of the tool names one of them by.
    key: str
    #: The operations that read one of them by that name.
    naming: frozenset[str]
    #: The operation the model looks one name up with.
    look_up: str


#: The listings of things NG keeps by name, by tool.
NAMED_LISTINGS = {
    "tags": NamedListing("list", "tag", frozenset({"list", "items"}), "items"),
    "custom_groups": NamedListing("list", "group", frozenset({"list", "members", "detail"}), "detail"),
    "reports": NamedListing("list", "report", frozenset({"list", "detail"}), "detail"),
}
#: Kinds of drafts that say whether a thing of some name is there.
_NAME_THERE_KINDS = frozenset({"absence", "existence", "none_passed"})
#: The most names of a listing an absence over it says; past it, how many it lists.
NAMES_LISTED = 10


def _named_listing_of(draft: dict[str, Any], env: ComposeEnv
                      ) -> tuple[Result, list[dict[str, Any]], NamedListing] | None:
    """The listing of things NG keeps by name that a draft naming no row and no object rests on, with its rows."""
    refs = _result_refs(draft)
    row = draft.get("row") if isinstance(draft.get("row"), dict) else {}
    subject = draft.get("subject") if isinstance(draft.get("subject"), dict) else {}
    if not refs or subject.get("object_refs") or any(value is not None for value in row.values()):
        return None
    listing = _listing_kept(env, refs[0])
    read = checked_read(env, refs[0]) if listing is not None else None
    if read is None or isinstance(read, Refusal):
        return None
    result, data = read
    hint = draft.get("entity_kind")
    if hint and hint != listed_entity(result):
        return None
    # narrowed, it lists only some of them: no absence rests on it, but an existence is still judged by name
    if _narrowing(result, listing) and draft.get("kind") != "existence":
        return None
    rows = rows_of(data)
    return (result, rows, listing) if rows and result.empty is None else None


def _narrowing(result: Result, listing: NamedListing) -> list[str]:
    """The arguments besides the name a listing was read with, each leaving out some of the things it lists."""
    args = result.recipe.args if isinstance(result.recipe.args, dict) else {}
    return [key for key, value in args.items() if key not in ("op", listing.key) and value not in (None, "", [], {})]


def _listing_kept(env: ComposeEnv, ref: str) -> NamedListing | None:
    """The listing of names a stored result is, read from its identity before its data is read."""
    try:
        result = env.store.get_result(env.ctx, ref)
    except Refusal:
        return None
    listing = NAMED_LISTINGS.get(result.tool)
    args = result.recipe.args if isinstance(result.recipe.args, dict) else {}
    return listing if listing is not None and args.get("op") == listing.op else None


def _names_judged(result: Result, env: ComposeEnv, listing: NamedListing) -> list[str] | Failed | None:
    """The names a listing read in this turn is judged by: the one it was read for, else those this turn looked up."""
    looked = _names_looked_up(env, result.tool, listing)
    own = _own_name(result, listing)
    fresh = result.ref in env.fresh_results
    if own is None:
        return looked if fresh else None
    others = [name for name in looked if _folded(name) != _folded(own)]
    if fresh and not others:
        return [own]
    # the call was about that name, so what it read answers for no other
    when = "" if fresh else " in an earlier turn"
    instead = f", not {listed_names([repr(one) for one in others], 'or')}" if others else ""
    return Failed("R-ROW-FOR-TARGET", "malformed_request", f"{result.ref} was read for {own!r}{when}{instead}: "
                                                           f"{_read_again_words(result, listing, others)}")


def _own_name(result: Result, listing: NamedListing) -> str | None:
    own = (result.recipe.args if isinstance(result.recipe.args, dict) else {}).get(listing.key)
    return own.strip() if isinstance(own, str) and own.strip() else None


def _row_of_another_name(draft: dict[str, Any], env: ComposeEnv) -> Failed | None:
    """R-ROW-FOR-TARGET: a listed row wearing none of the names this turn looked up is not the thing asked about."""
    refs = _result_refs(draft)
    row = draft.get("row") if isinstance(draft.get("row"), dict) else {}
    listing = _listing_kept(env, refs[0]) if refs and any(value is not None for value in row.values()) else None
    read = checked_read(env, refs[0]) if listing is not None else None
    if read is None or isinstance(read, Refusal):
        return None
    result, data = read
    try:
        at, chosen = row_for(result, rows_of(data), None, row, [])
    except Failed:
        return None
    # the name a listing was read with speaks for its row only when no name was looked up otherwise
    names = _names_looked_up(env, result.tool, listing, listed=False) or _names_looked_up(env, result.tool, listing)
    if not names or any(_wears(chosen, name) for name in names):
        return None
    asked = listed_names([repr(one) for one in names], "or")
    return Failed("R-ROW-FOR-TARGET", "malformed_request",
                  f"row {at} of {result.ref} is {one_line(chosen.get('name'))!r}, not {asked}, the name looked up in "
                  f"this turn: point at the row of that name, or draft an absence over "
                  f"{_absence_over(env, result, listing, names)} when no row wears it")


def _absence_over(env: ComposeEnv, result: Result, listing: NamedListing, names: list[str]) -> str:
    """The read an absence of the names can be drafted over: this listing when it lists every one for them."""
    own = _own_name(result, listing)
    dropped = [listing.key] if own is not None and any(_folded(one) != _folded(own) for one in names) else []
    dropped += _narrowing(result, listing)
    if result.ref in env.fresh_results and not dropped:
        return result.ref
    return f"{result.tool} op {listing.op} read again in this turn" + (
        f" with no {listed_names(dropped, 'or')}" if dropped else "")


def _no_row_named(env: ComposeEnv, result: Result, listing: NamedListing, names: list[str]) -> Failed:
    """R-ROW-FOR-TARGET: no row of a listing that carries no absence wears a name looked up in this turn."""
    kept = _narrowing(result, listing)
    why = ([] if result.ref in env.fresh_results else ["was read in an earlier turn"]) + (
        [f"lists only the {_noun_of(result)} narrowed by {listed_names(kept)}"] if kept else [])
    return Failed("R-ROW-FOR-TARGET", "malformed_request",
                  f"no row of {result.ref} is named {listed_names([repr(one) for one in names], 'or')}, the name "
                  f"looked up in this turn, and {result.ref} {' and '.join(why)}, so it does not say that none is: "
                  f"draft an absence over {_absence_over(env, result, listing, names)}")


def _judged_by_name(draft: dict[str, Any], env: ComposeEnv, composed: Composed,
                    found: tuple[Result, list[dict[str, Any]], NamedListing]) -> None:
    """Judged by the name looked up: its row says it is there, no row over the whole listing says it is not."""
    result, rows, listing = found
    names = _names_judged(result, env, listing)
    kind = draft["kind"]
    if isinstance(names, Failed):
        composed.parts.append(failed_part(env, draft, names, []))
        return
    if names is None:
        looked = _names_looked_up(env, result.tool, listing)
        if kind == "existence" and looked and not any(_wears(row, name) for row in rows for name in looked):
            composed.parts.append(failed_part(env, draft, _no_row_named(env, result, listing, looked), []))
        elif kind == "existence":
            _row_less_existence(draft, env, composed, result, _read_before(result, listing, looked).reason)
        else:
            composed.parts.append(failed_part(env, draft, _read_before(result, listing, looked), []))
        return
    worn = {name: [at for at, row in enumerate(rows) if _wears(row, name)] for name in names}
    absent = [name for name, at in worn.items() if not at]
    if kind == "existence" and len(worn) == 1 and len(worn[names[0]]) == 1:
        _said_as_its_row(draft, env, composed, result, names[0], worn[names[0]][0])
    elif kind == "existence" and absent and len(absent) == len(names) and _narrowing(result, listing):
        composed.parts.append(failed_part(env, draft, _no_row_named(env, result, listing, absent), []))
    elif absent and (kind != "existence" or len(absent) == len(names)):
        if (seen := _found_elsewhere(env, result, listing, absent)) is not None:
            composed.parts.append(failed_part(env, draft, seen, []))
            return
        near = _near(rows, absent)
        ids = [_row_id(row) for row in near]
        offered = {ident for seen in env.refusals if seen.tool == result.tool for ident, *_rest in seen.candidates}
        askable = bool(near) and not env._question_made and all(one in offered for one in ids)
        before = len(composed.parts)
        attempt(env, composed, draft, lambda run: _names_absent(env, run, result, rows, absent, near=near,
                                                                asked=askable))
        if askable and composed.parts[before:] and composed.parts[-1].claim["verification"]["passed"]:
            asked = question_part(env, composed, why="near_name", options=[{"value": one} for one in ids],
                                  allow_free_text=True, result_refs=[result.ref], alone=False,
                                  checks=[f"{result.ref} holds no row of the name; rows of names close to it are "
                                          "asked about, never said in its place"])
            if asked is not None:
                composed.parts.append(asked)
    elif kind == "existence":
        _row_less_existence(draft, env, composed, result, _which_row_words(env, result, listing, worn))
    else:
        composed.parts.append(failed_part(env, draft, _not_absent(env, draft, result, rows, listing, worn), []))


def _look_ups(env: ComposeEnv, tool: str, listing: NamedListing) -> list[tuple[str, Result]]:
    """This turn's reads by the tool that named one thing, with the name each was read for."""
    out = []
    for ref in sorted(env.fresh_results, key=lambda one: (len(one), one)):
        try:
            result = env.store.get_result(env.ctx, ref)
        except Refusal:
            continue
        args = result.recipe.args if isinstance(result.recipe.args, dict) else {}
        value = args.get(listing.key)
        if result.tool == tool and args.get("op") in listing.naming and isinstance(value, str) and value.strip():
            out.append((value.strip(), result))
    return out


def _names_looked_up(env: ComposeEnv, tool: str, listing: NamedListing, *, listed: bool = True) -> list[str]:
    """The names this turn's calls of the tool looked one thing up by: one it found nothing of, or one a read named."""
    said = [seen.asked for seen in env.refusals if seen.tool == tool and seen.asked]
    said += [name for name, read in _look_ups(env, tool, listing) if listed or read.recipe.args.get("op") != listing.op]
    kept: dict[str, str] = {}
    for one in said:
        kept.setdefault(_folded(one), one)
    return list(kept.values())


def _found_elsewhere(env: ComposeEnv, result: Result, listing: NamedListing, absent: list[str]) -> Failed | None:
    """R-EMPTY-STATEMENT: a name a look-up of this turn found is never said to be absent, whatever a listing shows."""
    folded = {_folded(one) for one in absent}
    # a listing may name one thing without finding it; a look-up refuses when nothing wears the name
    found = [(name, read) for name, read in _look_ups(env, result.tool, listing)
             if read.recipe.args.get("op") != listing.op and _folded(name) in folded]
    if not found:
        return None
    name, read = found[0]
    return Failed("R-EMPTY-STATEMENT", "malformed_request",
                  f"{read.ref} found the {counted_noun(_noun_of(result), 1)} {name!r} in this turn, so it is not "
                  f"absent though no row of {result.ref} wears it: {_read_again_words(result, listing, [name])}")


def _read_before(result: Result, listing: NamedListing, looked: list[str]) -> Failed:
    """R-EMPTY-STATEMENT: a listing read in an earlier turn does not say what NG lists now."""
    return Failed("R-EMPTY-STATEMENT", "malformed_request",
                  f"{result.ref} was read in an earlier turn, so it does not say whether NG lists a "
                  f"{counted_noun(_noun_of(result), 1)} of that name now: {_read_again_words(result, listing, looked)}")


def _wears(row: dict[str, Any], name: str) -> bool:
    """The row is the thing of that name: NG's name of it, case and runs of spaces aside, or its own id."""
    return (_folded(row.get("name") or "") == _folded(name)
            or any(key.endswith("_id") and row.get(key) == name for key in row))


def _near(rows: list[dict[str, Any]], names: list[str]) -> list[dict[str, Any]]:
    """Rows whose name holds a name no row wears, or is held in it: how the tools offer names like one."""
    asked = [_folded(one) for one in names]
    return [row for row in rows if (held := _folded(row.get("name") or ""))
            and any(one in held or held in one for one in asked)][:NAMES_LISTED]


def _row_id(row: dict[str, Any]) -> str | None:
    ids = [str(row[key]) for key in row if key.endswith("_id") and row.get(key)]
    return ids[0] if len(ids) == 1 else None


def _noun_of(result: Result) -> str:
    return COUNTED.get(result.tool, ("", "things"))[1]


def _whole(result: Result, rows: list[dict[str, Any]]) -> bool:
    return result.complete and len(rows) == result.row_count


def _every_name(names: list[str]) -> str:
    return names[0] if len(names) == 1 else f"{', '.join(names[:-1])} and {names[-1]}"


def _said_as_its_row(draft: dict[str, Any], env: ComposeEnv, composed: Composed, result: Result, name: str,
                     at: int) -> None:
    before = len(composed.parts)
    existence_draft({**draft, "row": {"position": at}}, env, composed)
    for part in composed.parts[before:]:
        part.claim["verification"]["checks"].append(
            f"R-ROW-FOR-TARGET: row {at} of {result.ref} is the one named {name!r}, the name looked up in this turn, "
            "judged as NG spells it, case aside")


def _names_absent(env: ComposeEnv, run: Attempt, result: Result, rows: list[dict[str, Any]], absent: list[str], *,
                  near: list[dict[str, Any]], asked: bool) -> Part:
    """'NG shows you no tag named "gold". It lists 6 tags: ...'; names close to it are asked or said instead."""
    checks = run.checks
    noun = _noun_of(result)
    quoted = listed_names([f'"{one_line(name)}"' for name in absent], "or")
    if not _whole(result, rows):
        raise Failed("R-COMPLETE", "malformed_request", f"{result.ref} holds only part of the {noun} NG shows you, so "
                                                        f"that none is named {quoted} cannot be said")
    checks += [f"R-SOURCE: {result.ref} lists {noun} (read from the result)",
               f"R-COMPLETE: {result.ref} holds every one of the {len(rows)} {noun} NG shows you, narrowed by nothing",
               f"R-EMPTY-STATEMENT: no row of {result.ref} is named {quoted}: each row was judged by that name as NG "
               f"spells it, case aside, and it is the name {result.tool} looked up in this turn"]
    statement = f"NG shows you no {counted_noun(noun, 1)} named {quoted}."
    listed = [one_line(row.get("name")) for row in rows if one_line(row.get("name"))]
    if asked:
        text = statement
    elif near:
        close = [one_line(row.get("name")) for row in near]
        text = f"{statement} Names close to it: {listed_names(close)}."
        env.title_names.update(close)
    elif len(listed) == len(rows) <= NAMES_LISTED:
        text = f"{statement} It lists {len(rows)} {counted_noun(noun, len(rows))}: {_every_name(listed)}."
        env.title_names.update(listed)
    else:
        text = f"{statement} It lists {len(rows)} {counted_noun(noun, len(rows))}."
    claim = new_claim(env, "absence", text=text, rule="R-SOURCE R-EMPTY-STATEMENT R-COMPLETE", checks=checks,
                      failed=[], passed=True, result_refs=[result.ref], tool=result.tool, rows_used=len(rows),
                      reloaded=result.reloaded_from is not None)
    claim.update({"statement": statement, "does_not_mean": [], "reason": None,
                  "checked": {"kind": f"{result.tool}: {noun}", "complete": True, "filters": []}})
    return Part(claim=claim, block="text", badges=result_badges(result, None, env=env), merge=("text",))


def _look_up_words(env: ComposeEnv, result: Result, listing: NamedListing) -> str:
    over = _absence_over(env, result, listing, [])
    return (f"look the name up ({result.tool} op {listing.look_up} with {listing.key} as the person wrote it) and "
            f"draft over {over}{' again' if over == result.ref else ''}: every row of it is judged by that name")


def _read_again_words(result: Result, listing: NamedListing, looked: list[str]) -> str:
    dropped = listed_names([listing.key, *_narrowing(result, listing)], "or")
    again = f"read {result.tool} op {listing.op} in this turn with no {dropped} and draft over that read"
    return again if looked else (f"{again}, with the name looked up ({result.tool} op {listing.look_up} with "
                                 f"{listing.key} as the person wrote it)")


def _which_row_words(env: ComposeEnv, result: Result, listing: NamedListing, worn: dict[str, list[int]]) -> str:
    """How to put right an existence naming no row when the names looked up do not pick one row."""
    if not worn:
        return (f"if the question names a {counted_noun(_noun_of(result), 1)}, {_look_up_words(env, result, listing)};"
                f" if it asks whether there are any, draft a count over {result.ref}")
    held = [f"{name!r} (row{'s' if len(at) > 1 else ''} {', '.join(str(one) for one in at)})"
            for name, at in worn.items() if at]
    missing = [name for name, at in worn.items() if not at]
    ways = [f"point at the row meant: {listed_names(held)}"] if held else []
    if missing:
        ways.append(f"an absence over {_absence_over(env, result, listing, missing)} says no row is named "
                    f"{listed_names([repr(name) for name in missing], 'or')}")
    return "; ".join(ways)


def _not_absent(env: ComposeEnv, draft: dict[str, Any], result: Result, rows: list[dict[str, Any]],
                listing: NamedListing, worn: dict[str, list[int]]) -> Failed:
    """Why a draft that nothing of a name is there does not pass over a listing of names."""
    kind, noun = draft.get("kind"), _noun_of(result)
    one = counted_noun(noun, 1)
    if not _whole(result, rows):
        return Failed("R-COMPLETE", "malformed_request", f"{result.ref} holds only part of the {noun} NG shows you, "
                                                         "so that none has a name cannot be said")
    if not worn:
        return Failed("R-SUBJECT", "malformed_request",
                      f"the {kind} names no {one} it is about, and {result.ref} lists {len(rows)} {noun}, so it is not "
                      f"an empty answer; {_look_up_words(env, result, listing)}")
    held = ", ".join(f"{name!r} (row {at[0]})" for name, at in worn.items())
    return Failed("R-EMPTY-STATEMENT", "malformed_request",
                  f"{result.ref} lists the {one} named {held}, the name looked up in this turn, so it is not absent: "
                  f"an existence draft pointing at that row says it is there; if the {kind} is about another name, "
                  f"{_look_up_words(env, result, listing)}")


def _row_less_existence(draft: dict[str, Any], env: ComposeEnv, composed: Composed, result: Result,
                        put_right: str) -> None:
    """A set question gets the listing, never its one row as the thing asked; else the model is told how to ask."""
    before = len(composed.parts)
    existence_draft(draft, env, composed)
    made = composed.parts[before:]
    if len(made) != 1 or not _names_no_row(draft, made[0].claim):
        return
    if _listing_of(draft, env) is not None:
        del composed.parts[before:]
        _listing_in_place_of_a_row(draft, env, composed, result.ref)
        if all(part.claim["verification"]["passed"] for part in composed.parts[before:]):
            return
        del composed.parts[before:]
    exc = Failed("R-ROW-FOR-TARGET", "malformed_request", f"the draft does not say which row of {result.ref} it "
                                                          f"means; {put_right}")
    composed.parts[before:] = [failed_part(env, draft, exc, made[0].claim["verification"]["checks"])]


#: Row kinds (identity.ROW_KINDS) whose count can answer in place of a refusal that a later read put right.
LISTED_ROWS = frozenset({"object", "device"})


def _answered_by_a_later_read(draft: dict[str, Any], env: ComposeEnv, composed: Composed) -> bool:
    """True when a later call of the same tool already read what this refusal was about, so its count answers instead."""
    code = str(draft.get("unavailable_reason") or "")
    if code not in CALL_WORD_CODES:
        return False
    # the refusal the draft passes on: of its own objects when it names any, else the newest of that code
    about = {ref for ref in ((draft.get("subject") or {}).get("object_refs") or []) if isinstance(ref, str)}
    same_code = [one for one in reversed(env.refusals) if one.code == code]
    if about:
        same_code = [one for one in same_code if about & set(one.object_refs)] or same_code[:0]
    seen = same_code[0] if same_code else None
    if seen is None or not seen.put_right_by:
        return False
    ref = seen.put_right_by
    try:
        result = env.store.get_result(env.ctx, ref)
    except Refusal:
        return False
    if any(isinstance(other, dict) and other is not draft and ref in (other.get("result_refs") or [])
           for other in env.drafts):
        composed.notes.append(f"a refusal of {seen.tool}'s own words ({code}) was put right by {ref}, which another "
                              "draft of this answer already answers from; the refusal is not said")
        return True
    summary = result.summary if isinstance(result.summary, dict) else {}
    if result.tool not in tools_for_kind("count") or summary.get("row_kind") not in LISTED_ROWS:
        return False  # only a listing is said by its count; any other read stays with its own drafts
    before = len(composed.parts)
    count_draft({"kind": "count", "result_refs": [ref]}, env, composed)
    for part in composed.parts[before:]:
        part.claim["verification"]["checks"].append(
            f"R-REASON-CODE: {seen.tool} refused its own words with {code}, and a later call of it read {ref}; that "
            "read answers, not the refusal")
    return True


def _held_objects(env: ComposeEnv, refs: Iterable[str]) -> list[ObjectRef]:
    held = []
    for ref in refs:
        try:
            held.append(env.store.get_object_ref(env.ctx, ref))
        except Refusal:
            continue
    return held


def _docs_data(env: ComposeEnv, ref: str) -> dict[str, Any] | None:
    try:
        result = env.store.get_result(env.ctx, ref)
        data = env.store.read_result_data(env.ctx, ref) if result.tool == "search_docs" else None
    except Refusal:
        return None
    return data if isinstance(data, dict) else None


def _no_passage(data: dict[str, Any] | None) -> str | None:
    if data is None or data.get("band") != "nothing" or not isinstance(data.get("says"), str):
        return None
    # the closest pages by name only: their addresses are listed under the sentence (see _closest_pages)
    return plain_text(data["says"], links_apart=True).strip() or None


def _closest_pages(data: dict[str, Any] | None) -> list[dict[str, str]]:
    """The pages a "no passage" sentence names, as the links listed under it."""
    pages = (data or {}).get("closest") or []
    return [{"title": str(page["title"]), "url": str(page["url"])} for page in pages
            if isinstance(page, dict) and isinstance(page.get("url"), str) and page["url"].startswith("https://")]


def _manual_says(env: ComposeEnv, draft: dict[str, Any]) -> tuple[str | None, str | None, dict[str, Any] | None]:
    """A manual with no passage for the question is not "out of scope" - it gets its own message, not that one.
    Gives that sentence (None unless the draft names the look-up), and the look-up and its data: the one the draft
    names, else this turn's newest."""
    for ref in _result_refs(draft):
        data = _docs_data(env, ref)
        said = _no_passage(data)
        if said is not None:
            return said, ref, data
    newest = None
    for ref in env.fresh_results:
        try:
            result = env.store.get_result(env.ctx, ref)
        except Refusal:
            continue
        if result.tool == "search_docs" and (newest is None or (result.created_at, len(ref), ref) > newest[0]):
            newest = ((result.created_at, len(ref), ref), ref)
    if newest is None:
        return None, None, None
    return None, newest[1], _docs_data(env, newest[1])


#: Tools that look a word up as the name of something monitored.
NAME_LOOKUPS = frozenset({"search_objects", "find_by_address"})


def _setting_named(draft: dict[str, Any], env: ComposeEnv) -> MeasureRef | None:
    """The configuration property an unavailable draft names by measure_ref, or None."""
    ref = draft.get("measure_ref")
    if not is_ref(ref, "p"):
        return None
    try:
        measure = env.store.get_measure_ref(env.ctx, str(ref))
    except Refusal:
        return None
    return measure if measure.measure_kind == "property" else None


#: Tools whose reads hold nothing NG records for a question: the installation's map, NG's words, the manual.
#: Reads of the map, NG's words, the manual and NG's own scheduled reports: none of them reads what NG records of the
#: monitored estate, so an out-of-scope draft after only these has read nothing for the question.
NO_DATA_TOOLS = frozenset({"about", "platforms", "search_docs", "reports"})
#: What an out-of-scope draft over no data is sent back with, once.
READ_WHAT_NG_RECORDS = ("out of scope was given, but this turn read nothing of what NG records for the question: read "
                        "capabilities (or list_objects) for the kind or platform the question names; answer from it "
                        "or say which measure NG does not record for it; when the person asks to change, run or "
                        "retry something, the reason is change_requested")


def _read_nothing_ng_records(draft: dict[str, Any], env: ComposeEnv) -> bool:
    """True when every read of this turn but the map, NG's words or the manual came back empty, and the draft names
    none of them."""
    if any(item.get("evidence") for item in asked_of(env.asked, env)):
        return False  # a declared evidence is sent back by its own reader (the coverage check)
    named = set(_result_refs(draft))
    answers = [tool for tool, _summary in env.answered if tool not in NO_DATA_TOOLS]
    for ref in env.fresh_results:
        try:
            result = env.store.get_result(env.ctx, ref)
        except Refusal:
            continue
        if result.tool in NO_DATA_TOOLS:
            continue
        if result.empty is None or ref in named:
            return False
        if result.tool in answers:
            answers.remove(result.tool)
    # a tool answer kept as no stored result (an offer of measures) did answer something
    return not answers


#: What an out-of-scope draft is sent back with, once, when this turn saw measures only through word offers that
#: listed part of what NG offers for the kind.
WHOLE_OFFER_UNREAD = ("out of scope was given, but this turn read capabilities only with a word, and NG offers more "
                      "measures than those offers listed ({listed}): read capabilities without query ({calls}) and "
                      "answer from that whole offer, or say which measure NG does not record for it")


def _word_offers_only(env: ComposeEnv) -> list[Result]:
    """This turn's capabilities answers, when every one was a word offer that came back empty and listed only part of
    what NG offers for its kind (summary.whole_offer); [] otherwise."""
    offers = [summary for tool, summary in env.answered if tool == "capabilities"]
    if not offers or any(not summary.get("whole_offer") for summary in offers):
        return []
    found = []
    for ref in env.fresh_results:
        try:
            result = env.store.get_result(env.ctx, ref)
        except Refusal:
            continue
        if result.tool == "capabilities" and result.summary.get("whole_offer"):
            found.append(result)
    return found


def _whole_offer_step(offers: list[Result]) -> str:
    listed = ", ".join(f"{one.summary.get('offered', 0)} of {one.summary['whole_offer']}" for one in offers[:3])
    calls = "; ".join(dict.fromkeys(
        "capabilities " + json.dumps({key: value for key, value in one.recipe.args.items() if key != "query"},
                                     ensure_ascii=False, sort_keys=True) for one in offers))
    return WHOLE_OFFER_UNREAD.format(listed=listed, calls=calls)


def _unavailable_draft(draft: dict[str, Any], env: ComposeEnv, composed: Composed) -> Part:
    """An out-of-scope draft that rests on word offers alone goes back once to read the whole offer of the kind: a word
    no measure has says nothing of the measures NG keeps under other words. Said as it would be if it stands."""
    part = _unavailable_said(draft, env, composed)
    claim = part.claim
    if (str(draft.get("unavailable_reason") or "") != "unsupported" or claim.get("kind") != "unavailable"
            or claim.get("reason_code") != "unsupported" or claim.get("tool") == "search_docs"
            or _setting_named(draft, env) is not None):
        return part
    offers = _word_offers_only(env)
    if not offers:
        return part
    verification = claim["verification"]
    verification["failed"] = ([one for one in verification["failed"] if READ_WHAT_NG_RECORDS not in one]
                              + [f"R-REASON-CODE: {_whole_offer_step(offers)}"])
    verification["passed"] = False
    claim["failed_claim_kind"] = "unavailable"
    # resting on no read the send-back can put right, whatever the draft named
    claim["source"]["result_refs"] = []
    return part


def _gap_part(env: ComposeEnv, draft: dict[str, Any], about: ObjectRef | None) -> Part | None:
    """What a result this draft cites from this turn says NG does not collect, for the draft's object when it names
    one; None when no such gap is cited."""
    for ref in dict.fromkeys(draft.get("result_refs") or []):
        if ref not in env.fresh_results:
            continue
        try:
            result = env.store.get_result(env.ctx, ref)
        except Refusal:
            continue
        gaps = [one for one in (result.summary or {}).get("not_collected") or [] if isinstance(one, dict)
                and str(one.get("says") or "").strip() and (about is None or (
                    one.get("platform") == about.platform and one.get("kind") in (None, about.kind)))]
        if not gaps:
            continue
        said = " ".join(str(one["says"]).strip() for one in gaps)
        part = unavailable_part(env, "unsupported", said, rule="R-REASON-CODE", about=about, said=said,
                                result_refs=[ref], plain=True,
                                checks=["R-REASON-CODE: a tool of this turn said NG does not collect it"])
        part.limits = tuple(dict.fromkeys([str(one.get(key)) for one in gaps for key in ("phrase", "name")
                                           if one.get(key)]
                                          + [CONCEPT_LIMIT + str(one["concept"]) for one in gaps
                                             if one.get("concept")]))
        return part
    return None


def _unavailable_said(draft: dict[str, Any], env: ComposeEnv, composed: Composed) -> Part:
    """R-REASON-CODE: the reason must be a real tool refusal code, or one of the two the assistant may say itself
    ('unsupported', 'change_requested'); anything else falls back to what actually stopped the reads. A refusal
    that asks which of several things of one name is meant is asked, not said as a failure."""
    code = str(draft.get("unavailable_reason") or "")
    if code == "ambiguous_subject" and not env._question_made:
        asked = refused_choice(env, composed)
        if asked is not None:
            return asked
    about = None
    for ref in (draft.get("subject") or {}).get("object_refs") or []:
        try:
            about = env.store.get_object_ref(env.ctx, ref)
            break
        except Refusal:
            continue
    # "not collected" is no refusal code: only the gap a cited result of this turn gives can stand for it
    gap = _gap_part(env, draft, about) if code == "not_collected" else None
    if gap is not None:
        return gap
    if code == CHANGE_REQUESTED_REASON:
        return unavailable_part(env, "unsupported", CHANGE_REQUESTED, rule="R-REASON-CODE", about=about,
                                checks=["R-REASON-CODE: a request to change something, said in the service's words"],
                                said=CHANGE_REQUESTED)
    if code not in REFUSAL_CODES:
        return unavailable_part(env, "internal_error", "the reason given is not a refusal code",
                                rule="R-REASON-CODE", failed=["R-REASON-CODE: not a code of the closed list"],
                                failed_kind="unavailable", about=about,
                                said=what_happened(env, given_up=True) or RULE_WORDS["R-REASON-CODE"])
    setting = _setting_named(draft, env) if code == "unsupported" else None
    if setting is not None:
        said = wrong_kind_sentence(setting)
        return unavailable_part(env, code, said, rule="R-REASON-CODE", about=about, said=said,
                                checks=["R-REASON-CODE: the draft names a configuration property, which NG keeps "
                                        "only as its current value; that is said as the reason"])
    seen = next((one for one in reversed(env.refusals) if one.code == code), None)
    if seen is not None:
        # the refusal passed on is about the objects its call named: it answers for them, whether or not the draft
        # names them too
        refused = _held_objects(env, seen.object_refs)
        if about is None and refused and len({" ".join(one.name.casefold().split()) for one in refused}) == 1:
            about = refused[0]
        return unavailable_part(env, code, seen.message, rule="R-REASON-CODE",
                                checks=[f"R-REASON-CODE: {seen.tool} refused with {code} in this turn"],
                                tool=seen.tool, about=about, result_refs=draft.get("result_refs"),
                                covers=[one.ref for one in refused], said=seen_said(env, seen))
    if code == "unsupported":
        gap = _gap_part(env, draft, about)
        if gap is not None:
            return gap
        manual, _docs_ref, docs = _manual_says(env, draft)
        if manual is not None:
            # the manual's own sentence alone: "I could not answer this question:" before it says nothing more
            part = unavailable_part(env, code, manual, rule="R-REASON-CODE", about=about, said=manual,
                                    tool="search_docs", result_refs=draft.get("result_refs"), plain=True,
                                    checks=["R-REASON-CODE: the manual has no passage for the question; the "
                                            "look-up's own sentence is said"])
            closest = _closest_pages(docs)
            if closest:
                part.config = {"markdown": part.claim["text"], "citations": closest}
            return part
        stopped = what_happened(env)
        if stopped is not None:
            return unavailable_part(env, code, stopped, rule="R-REASON-CODE", about=about, said=stopped,
                                    checks=["R-REASON-CODE: out of scope was given after this turn's reads were "
                                            "refused; what refused them is said"])
        if _read_nothing_ng_records(draft, env):
            # resting on no read it goes back once, in the same words if it stands
            return unavailable_part(env, code, OUT_OF_SCOPE, rule="R-REASON-CODE", said=OUT_OF_SCOPE, about=about,
                                    failed=[f"R-REASON-CODE: {READ_WHAT_NG_RECORDS}"], failed_kind="unavailable")
        return unavailable_part(env, code, OUT_OF_SCOPE, rule="R-REASON-CODE", said=OUT_OF_SCOPE,
                                checks=["R-REASON-CODE: out of scope, said in the service's own words"], about=about)
    return unavailable_part(env, "internal_error", f"the reason {code} was given, but no tool of this turn refused "
                                                   "with it", rule="R-REASON-CODE",
                            failed=[f"R-REASON-CODE: no tool refused with {code} in this turn"],
                            failed_kind="unavailable", about=about,
                            said=what_happened(env, given_up=True) or RULE_WORDS["R-REASON-CODE"])
