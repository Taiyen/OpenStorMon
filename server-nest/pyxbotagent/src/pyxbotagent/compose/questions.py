"""Builds question claims: options and labels come only from refs/values this conversation holds, never the
model's wording (R-OPTIONS-FROM-RESULTS). A single option decides instead of asking; a refusal covering every
option's kind replaces the question instead."""

from __future__ import annotations

import logging
import re
from typing import Any

import json

from ..core.errors import Refusal
from ..core.ids import is_ref
from ..core.period import CALENDAR_LABELS, COMPARE_LABELS, LATEST_LABEL, ROLLING_LABELS, compared_windows, periods_said
from ..core.refs import ObjectRef, Parent, Selection
from ..core.threads import QuestionRecord
from ..core.units import printable_unit
from .base import (ComposeEnv, Composed, Part, SeenRefusal, checked_read, containers_of, new_claim, period_pair_value,
                   read_words, seen_said, unavailable_part, what_happened)
from .names import (LABEL_SEPARATOR, container_part, distinct_labels, key_words, label_parts, labelled_kind,
                    measure_name, merge_views, object_label, platform_words)
from .pages import keep_pages
from .sentences import listed_names, question_text
from .tables import rows_of

LOG = logging.getLogger("pyxbotagent.compose")

MAX_OPTIONS = 8
MIN_OPTIONS = 2
# confirmations may offer just one option (yes/no about one thing)
CONFIRMATION_WHYS = frozenset({"confirm_new_selection"})
# "which of several objects": never asked with fewer than two
FOUND_CHOICE_WHYS = frozenset({"ambiguous_object"})
# names close to one nothing wears: asked even with one, never decided for the person
NEAR_NAME = "near_name"
# questions whose sentence asks on its own ("Which period do you mean?"): the person may answer in words, no option
FREE_TEXT_WHYS = frozenset({"missing_period", "missing_measure", "missing_scope", "choose_platform"})
# whys whose question without an option is left to their own rules (a confirmation; a choice between found objects)
OWN_RULE_WHYS = CONFIRMATION_WHYS | FOUND_CHOICE_WHYS
# tools whose result IS the set; members are never offered as a choice (listed_set_of)
LISTING_TOOLS = frozenset({"find_by_address", "list_objects", "devices"})
# word searches whose matches are themselves the answer (found_set_of)
FOUND_BY_WORDS_TOOLS = frozenset({"search_objects", "find_by_address"})
NEW_SELECTION = "new_selection"
NEW_SELECTION_LABEL = "Make a new selection"
#: One object asked about by name: {one} is its name with what its label says of it.
ONE_MEANT = "Did you mean {one}?"
#: Said before a question over objects that wear the name, but not as the kind the person wrote before it.
NOT_NAMED = "No {what} is named {phrase}."


def _folded(text: Any) -> str:
    return " ".join(str(text or "").casefold().split())


def _kind_not_worn(env: ComposeEnv, objects: list[ObjectRef]) -> tuple[str, str] | None:
    """(kind word, name) when the newest search of these candidates says no object of the kind written wears it."""
    if not objects or any(obj.status != "candidate" for obj in objects):
        return None
    refs = {obj.ref for obj in objects}
    names = {_folded(obj.name) for obj in objects}
    for result in reversed(env.store.list_results(env.ctx)):
        if result.tool != "search_objects" or not refs <= set(result.subject.object_refs):
            continue
        said = result.summary.get("kind_said") if isinstance(result.summary, dict) else None
        for one in said if isinstance(said, list) else []:
            if not isinstance(one, dict) or not one.get("worn_by_other_kinds"):
                continue
            word = one.get("word")
            if isinstance(word, str) and word.strip() and names == {_folded(one.get("name"))}:
                return " ".join(word.split()), " ".join(str(one["name"]).split())
        return None
    return None


def _nothing_to_choose(env: ComposeEnv) -> str | None:
    """What the person reads for a question with nothing to choose: what this turn read and did not, when it read."""
    return what_happened(env, given_up=True)


def _said_already(env: ComposeEnv, why: str) -> str | None:
    """What a free-text question of this why asks for when the sentence already names it: a period, a measure the
    catalogue knows, a scope or an object, a platform."""
    from .asked import _named_this_turn  # the asks' reading of the objects named this turn
    from .evidence import sentence_mentions_of

    words = env.named or []
    if why == "missing_period" and periods_said(env.sentence).names_window:
        return "the period"
    if why == "missing_measure" and sentence_mentions_of(env):
        return "the measure"
    # a bare kind or class word ('the volumes') leaves which ones open; a platform or a named object does not
    if why == "missing_scope" and (any(one.as_ == "platform" for one in words) or _named_this_turn(env) or any(
            one.origin.turn_seq == env.turn_seq and one.origin.how == "composer_pick"
            for one in env.store.list_object_refs(env.ctx))):
        return "the objects"
    if why == "choose_platform" and any(one.as_ == "platform" for one in words):
        return "the platform"
    return None


def _no_choice(why: str, offered: int) -> bool:
    """True when a question would offer nothing to choose between: one option, or fewer than two objects found."""
    if why in CONFIRMATION_WHYS or why == NEAR_NAME:
        return False
    if why in FOUND_CHOICE_WHYS:
        return offered < MIN_OPTIONS
    return 0 < offered < MIN_OPTIONS


def _owner_id(env: ComposeEnv) -> str:
    return env.ctx.thread_id or env.ctx.mcp_context_id or ""


def _known_platform(env: ComposeEnv, key: str) -> bool:
    catalog = env.catalog
    if catalog is None:
        return False
    if key in catalog.platforms_by_word(key):
        return True
    return any(key in members for members in catalog.platform_families().values())


def _names_of(env: ComposeEnv, refs: Any) -> str | None:
    """The names of the objects a listing or a refusal was about, as a question says whose its options are."""
    names = []
    for ref in refs or ():
        try:
            names.append(env.store.get_object_ref(env.ctx, str(ref)).name)
        except Refusal:
            continue
    return listed_names(list(dict.fromkeys(names))) or None


def _map_type_label(env: ComposeEnv, value: str) -> tuple[str, str | None] | None:
    """Map type's NG label from a refusal that listed types this turn, else the newest stored map-types listing,
    with whose maps they are; None if nothing here lists it."""
    for seen in reversed(env.refusals):
        for key, label in seen.map_types:
            if key == value:
                return label or value, _names_of(env, seen.object_refs)
    for result in reversed(env.store.list_results(env.ctx)):
        if result.tool != "list_topology_types":
            continue
        read = checked_read(env, result.ref)
        if isinstance(read, Refusal):
            continue
        for row in rows_of(read[1]):
            if str(row.get("type") or "") == value:
                return str(row.get("label") or "").strip() or value, _names_of(env, result.subject.object_refs)
    return None


def _manual_page_title(env: ComposeEnv, value: str) -> str | None:
    """Title of a manual page offered by a look-up this conversation made (newest first); None if none offered it."""
    for result in reversed(env.store.list_results(env.ctx)):
        if result.tool != "search_docs":
            continue
        read = checked_read(env, result.ref)
        if isinstance(read, Refusal) or not isinstance(read[1], dict):
            continue
        for page in read[1].get("pages") or []:
            if isinstance(page, dict) and page.get("file") == value:
                return str(page.get("title") or "").strip() or value
    return None


_LINK = re.compile(r"\[([^\]]*)\]\([^)\s]*\)")
#: The longest hint under a manual page offered as an option: its first sentence, cut after a whole word.
PAGE_HINT_CHARS = 110


def _manual_page_hint(env: ComposeEnv, value: str) -> tuple[str | None, str | None]:
    """What the newest look-up that offered a manual page quotes of it, so the pages a question offers can be told
    apart: (the first sentence of its best passage, the section that passage stands in); None for what it lacks."""
    for result in reversed(env.store.list_results(env.ctx)):
        if result.tool != "search_docs":
            continue
        read = checked_read(env, result.ref)
        if isinstance(read, Refusal) or not isinstance(read[1], dict):
            continue
        hit = next((one for one in read[1].get("hits") or [] if isinstance(one, dict) and one.get("page") == value),
                   None)
        if hit is None:
            continue
        section = str(hit.get("heading") or "").split(" ▸ ")[-1].strip()
        section = section if section and section != str(hit.get("title") or "").strip() else None
        for line in str(hit.get("plain") or "").splitlines():
            # a hint says words, not marks: a link keeps its caption
            words = " ".join(_LINK.sub(r"\1", line).replace("**", "").replace("`", "").split())
            if len(words.split()) < 4 or line.strip().startswith(("**", "```", "- ")):
                continue  # a heading, a code block or a list item says less than a sentence
            sentence = words.split(". ")[0].rstrip(".")
            if len(sentence) > PAGE_HINT_CHARS:
                sentence = sentence[:PAGE_HINT_CHARS].rsplit(" ", 1)[0] + "…"
            return sentence, section
        return None, section
    return None, None


def _period_pair(env: ComposeEnv, value: str) -> tuple[str, str] | None:
    """(value, label) for a two-period comparison option; matches a refusal's own offer first (overlapping
    periods), else labels the pair from the windows it makes."""
    try:
        asked = json.loads(value)
    except ValueError:
        asked = None
    pair = isinstance(asked, dict) and set(asked) == {"period", "compare_period"}
    kept_as = period_pair_value(asked["period"], asked["compare_period"]) if pair else None
    words = " ".join(value.casefold().split())
    for seen in reversed(env.refusals):
        for kept, said in seen.offers:
            if kept_as == kept or words == " ".join(said.casefold().split()):
                return kept, said
    if not pair:
        return None
    try:
        compared = compared_windows(asked["period"], asked["compare_period"], timezone=env.timezone,
                                    now_ms=env.clock())
    except (Refusal, ValueError):
        return None
    return kept_as, compared.reading


def _value_option(env: ComposeEnv, value: str) -> dict[str, Any] | None:
    """Builds a non-ref option (period word, comparison, stored result, measure, platform, map type, manual page,
    or new-selection confirmation); every label is composed here, never taken from the model. `_what` says what the
    option is, so a question over options of one sort can name it."""
    what: str | None = None
    whose: str | None = None
    hint: str | None = None
    hint_section: str | None = None
    if value == NEW_SELECTION:
        label = NEW_SELECTION_LABEL
    elif value in CALENDAR_LABELS:
        label, what = CALENDAR_LABELS[value], "period"
    elif value in ROLLING_LABELS:
        label, what = ROLLING_LABELS[value], "period"
    elif value == "latest":
        label, what = LATEST_LABEL, "period"
    elif value in COMPARE_LABELS:
        label, what = COMPARE_LABELS[value], "comparison"
    elif is_ref(value, "r"):
        # a list shown before that has no set of its own ("show more" of which list): named by what it read
        said = read_words(env, [value])
        if not said:
            return None
        label, what = said[:1].upper() + said[1:], "list"
    elif is_ref(value, "m", "p"):
        try:
            measure = env.store.get_measure_ref(env.ctx, value)
        except Refusal:
            return None
        # the unit as a person reads it ("%", "CPU core"), never NG's key of it ("percent", "cpu_core")
        unit = printable_unit(measure.unit, shortcut=measure.shortcut)
        label = measure_name(measure) + (f" ({unit})" if unit else "")
        # two measures may share a name on different grains or keys; that is what tells them apart
        extras = [f"{measure.grain.platform} {measure.grain.kind}", str(measure.key or measure.family)]
        return {"object_ref": None, "selection_ref": None, "value": value, "label": label, "_extras": extras,
                "_item": measure.ref, "_what": "measure"}
    elif _known_platform(env, value):
        label, what = value, "platform"
    else:
        pair = _period_pair(env, value)
        if pair is not None:
            (value, label), what = pair, "comparison"
        else:
            mapped = _map_type_label(env, value)
            if mapped is not None:
                (label, whose), what = mapped, "topology map"
            else:
                page = _manual_page_title(env, value)
                if page is None:
                    return None
                label, what = page, "feature"
                sentence, section = _manual_page_hint(env, value)
                hint, hint_section = sentence or section, section
    return {"object_ref": None, "selection_ref": None, "value": value, "label": label, "_item": None,
            "_what": what, "_whose": whose, "_hint": hint, "_hint_section": hint_section}


def _candidate_option(env: ComposeEnv, value: str) -> dict[str, Any] | None:
    """A thing of one name a refusal listed by its id, described like an object: name, kind, platform, category."""
    for seen in reversed(env.refusals):
        for ident, name, what, extras in seen.candidates:
            if ident != value:
                continue
            fields = dict(extras)
            platform, kind, class_ = fields.get("platform"), fields.get("kind"), fields.get("class")
            # a label the refusal's card gives beside a key comes before the turn's
            kind_label = fields.get("kind_label") or env.names.kind_label(platform, kind)
            class_words = (fields.get("class_label") or env.names.class_label(class_) or key_words(class_)
                           if class_ else None)
            where = (fields.get("platform_label") or env.names.platform_label(platform) or key_words(platform)
                     if platform else class_words)
            label = object_label(name, kind_label, where, None)
            if fields.get("category"):
                label += LABEL_SEPARATOR + fields["category"]
            told = [key_words(kind) if kind and not kind_label else None, class_words if platform else None]
            return {"object_ref": None, "selection_ref": None, "value": value, "label": label,
                    "_extras": [one for one in told if one], "_item": value, "_what": what, "_whose": None,
                    "_named": name}
    return None


def refused_choice(env: ComposeEnv, composed: Composed) -> Part | None:
    """The question a refusal of this turn asks: which of several things of one name is meant, its options the
    ids it listed. None when no such refusal is waiting."""
    seen = next((one for one in reversed(env.refusals) if one.code == "ambiguous_subject"
                 and len(one.candidates) >= MIN_OPTIONS and one.put_right_by is None), None)
    if seen is None:
        return None
    checks = [f"R-OPTIONS-FROM-RESULTS: {seen.tool} listed {len(seen.candidates)} things of one name to choose from"]
    return question_part(env, composed, why="ambiguous_object", allow_free_text=True, result_refs=[],
                         options=[{"value": ident} for ident, *_rest in seen.candidates], checks=checks)


def _selection_option(selection: Selection) -> dict[str, Any]:
    """Selection option: size and order, plus grains/phrase extras for when two sets read alike."""
    grains = ", ".join(f"{one.platform} {one.kind}" for one in selection.grains)
    phrase = selection.origin.phrase
    extras = [one for one in (grains, f'"{phrase}"' if phrase else None) if one]
    return {"object_ref": None, "selection_ref": selection.ref, "value": None, "_extras": extras, "_what": "set",
            "_item": selection.ref, "label": f"the set of {selection.total_count} objects ({selection.order.label})"}


def _parent_is_no_place(obj: ObjectRef, offered: set[str]) -> bool:
    """True if the option's parent is itself another option, or shares its name - so it says nothing about where
    the object is."""
    parent = obj.parent
    if parent is None:
        return False
    return parent.item_id in offered or " ".join(parent.name.casefold().split()) == " ".join(
        obj.name.casefold().split())


def _object_options(env: ComposeEnv, refs: list[str], checks: list[str]) -> dict[str, dict[str, Any]]:
    """One option per object (ref -> option), folding in second views; an uninformative parent is resolved later
    via _place."""
    held: list[ObjectRef] = []
    for ref in refs:
        try:
            held.append(env.store.get_object_ref(env.ctx, ref))
        except Refusal:
            checks.append(f"dropped option {ref!r}: not held in this conversation")
    offered = {obj.item_id for obj in held}
    out: dict[str, dict[str, Any]] = {}
    for merged in merge_views(held):
        base, extras = label_parts(merged, env.names)
        kept = merged.kept
        no_place = _parent_is_no_place(kept, offered - {kept.item_id})
        if no_place:
            base = object_label(kept.name, labelled_kind(kept, env.names), platform_words(kept.platform, env.names),
                                None)
            checks.append(f"{kept.ref}: its parent is another option or wears its name, so it does not say where "
                          "it is")
        option = {"object_ref": merged.kept.ref, "selection_ref": None, "value": None, "label": base,
                  "_extras": extras, "_item": merged.kept.item_id, "_covers": merged.refs,
                  "_phrase": merged.kept.origin.phrase, "_object": merged.kept, "_no_place": no_place}
        for view in merged.views:
            checks.append(f"{view.ref} ({view.kind}) is a view of {merged.kept.ref} ({merged.kept.kind}): NG links "
                          "it to the page of that object, so it is offered once")
        for ref in merged.refs:
            out[ref] = option
    return out


def _read_label_clashes(options: list[dict[str, Any]]) -> list[int]:
    """The options whose labels still read like another's once the words of their refs are said."""
    plain = distinct_labels([(one["label"], one.get("_extras") or [], None) for one in options])
    seen: dict[str, list[int]] = {}
    for index, label in enumerate(plain):
        seen.setdefault(label.casefold(), []).append(index)
    return [index for group in seen.values() if len(group) > 1 for index in group]


def _held_containers(env: ComposeEnv, option: dict[str, Any], checks: list[str]) -> list[Parent] | None:
    """Object's containers (base.containers_of); None if NG didn't answer."""
    obj: ObjectRef | None = option.get("_object")
    if obj is None:
        return None
    if obj.containers is not None:
        return list(obj.containers)
    # every option of a question is placed: its reads are not limited like an answer's
    found = containers_of(env, obj, checks, budget=False)
    if found is not None:
        option["_object"] = obj.model_copy(update={"containers": found})
    return found


def _records_asked(env: ComposeEnv, options: list[dict[str, Any]], checks: list[str]) -> None:
    """Appends to each option's label whether its kind records what was asked, when that differs between the
    options; never filters options out."""
    by_ref = {str(one["object_ref"]): one for one in options if one.get("_object") is not None}
    if len(by_ref) < 2:
        return
    for tool, summary in reversed(env.answered):
        group = (summary.get("candidate_of") or {}).get("candidates") if tool == "capabilities" else None
        if not isinstance(group, list):
            continue
        said = {str(one.get("ref")): one for one in group if isinstance(one, dict)}
        covered = {ref: said[ref] for ref in by_ref if ref in said}
        if len(covered) != len(by_ref):
            continue
        having = [one for one in covered.values() if one.get("records_asked")]
        if not having or len(having) == len(covered):
            return  # recorded for all of them, or for none: it tells no option apart
        names = [label for one in having for label in one.get("labels") or []]
        name = names[0] if names else None
        for ref, one in covered.items():
            if one.get("records_asked"):
                words = f"records {', '.join(dict.fromkeys(one.get('labels') or []))}" if one.get("labels") else \
                    "records what was asked"
            else:
                words = f"does not list {name}" if name else "does not record what was asked"
            by_ref[ref]["label"] += f"{LABEL_SEPARATOR}{words}"
        checks.append(f"what was asked is recorded for {len(having)} of the {len(covered)} options' kinds; each "
                      "option says so")
        return


def _place(env: ComposeEnv, options: list[dict[str, Any]], checks: list[str]) -> None:
    """Appends "on <container>" for options whose own parent didn't say where they are."""
    offered = {str(one.get("_item")) for one in options if one.get("_object") is not None}
    for option in options:
        if not option.get("_no_place"):
            continue
        obj: ObjectRef = option["_object"]
        own = " ".join(obj.name.casefold().split())
        above = _held_containers(env, option, checks) or []
        nearest = next((one for one in above if one.item_id not in offered
                        and " ".join(one.name.casefold().split()) != own), None)
        if nearest is not None:
            option["label"] += f"{LABEL_SEPARATOR}on {container_part(nearest, env.names, obj.platform)}"


def _containers(env: ComposeEnv, options: list[dict[str, Any]], checks: list[str]) -> list[list[Parent] | None]:
    """Containers per option, fetched only where labels clash; None elsewhere, or when NG's read fails (the id
    tail disambiguates instead)."""
    out: list[list[Parent] | None] = [None] * len(options)
    for index in _read_label_clashes(options):
        found = _held_containers(env, options[index], checks)
        if found is None and options[index].get("_object") is not None:
            checks.append(f"option {index + 1}: its id tells it apart")
        out[index] = found
    return out


def _refused_for_all(env: ComposeEnv, objects: list[ObjectRef]) -> SeenRefusal | None:
    """Newest refusal covering every object's kind, unless the assistant already passed it on itself (then the
    question still stands for the rest of the answer)."""
    if not objects:
        return None
    for seen in reversed(env.refusals):
        if seen.code == "unsupported" and all(seen.refuses_kind_of(obj) for obj in objects):
            passed_on = any(isinstance(draft, dict) and draft.get("kind") == "unavailable"
                            and draft.get("unavailable_reason") == seen.code for draft in env.drafts)
            return None if passed_on else seen
    return None


def decide_single(env: ComposeEnv, objects: list[ObjectRef], checks: list[str]) -> ObjectRef | None:
    """If the words found exactly one object (views folded in), marks its candidate refs determined and returns
    it; None if the same words found more than one (including refs already resolved earlier)."""
    if any(obj.origin.how == NEAR_NAME for obj in objects):
        checks.append("a name close to the one asked is offered to the person, never decided for them")
        return None
    worn = _kind_not_worn(env, objects)
    if worn is not None:
        checks.append(f"no {worn[0]} wears the name {worn[1]!r}; an object wearing it as another kind is offered, "
                      "never decided")
        return None
    merged = merge_views(objects)
    if len(merged) != 1:
        return None
    kept = merged[0]
    phrase = _phrase_key(kept.kept)
    if phrase:
        same_words = [held for held in env.store.list_object_refs(env.ctx) if _phrase_key(held) == phrase]
        if len(merge_views(same_words)) != 1:
            return None
    elif max(one.candidates_found for one in objects) > 1:
        return None
    for obj in [kept.kept] + kept.views:
        held = env.store.get_object_ref(env.ctx, obj.ref)
        if held.status == "candidate":
            env.store.put_object_ref(env.ctx, held.model_copy(update={"status": "determined"}))
    checks.append(f"{kept.kept.ref} is the one object the words found ({len(kept.views)} second view(s) folded in); "
                  "it is decided, not asked about")
    return env.store.get_object_ref(env.ctx, kept.kept.ref)


def _single_option(env: ComposeEnv, why: str, shown: list[dict[str, Any]], result_refs: list[str],
                   checks: list[str]) -> Part:
    """Single-option question isn't asked: decides the object (if any) and tells the assistant to answer for it
    instead."""
    one = shown[0]
    obj = one.get("_object")
    decided = decide_single(env, [obj], checks) if obj is not None else None
    if decided is not None:
        said = f"only {decided.name} matches these words, and its answer was not read"
        check = (f"R-OPTIONS-FROM-RESULTS: the question offers one object only ({decided.ref}); it is decided, so "
                 "answer for it instead of asking")
    elif obj is not None:
        said = f"only {obj.name} was left to choose from, and its answer was not read"
        check = (f"R-OPTIONS-FROM-RESULTS: the question offers one object only ({obj.ref}), but the same words found "
                 "more objects; a question offers every object they found, or none is asked")
    else:
        said = f"only {one['label']} fits, so there was nothing to choose, and its answer was not read"
        check = (f"R-OPTIONS-FROM-RESULTS: the question offers one option only ({one.get('value') or one['label']}); "
                 "use it instead of asking")
    LOG.info("a %s question with one option is not asked; checks: %s", why, " | ".join(checks))
    return unavailable_part(env, "malformed_request", check, rule="R-OPTIONS-FROM-RESULTS", checks=checks,
                            failed=[check], failed_kind="question", result_refs=result_refs, said=said,
                            covers=[obj.ref] if obj is not None else [])


def _quoted(phrase: str) -> str:
    return f'"{phrase}"'


def _said_whole(option: dict[str, Any]) -> str:
    """The one option in a sentence: 'compellent01 (Device, Dell Compellent)'."""
    name = option["_object"].name
    label = str(option["label"])
    head = name + LABEL_SEPARATOR
    told = [one for one in label[len(head):].split(LABEL_SEPARATOR) if one] if label.startswith(head) else []
    return f"{name} ({', '.join(told)})" if told else name


def _refusal_instead(env: ComposeEnv, seen: SeenRefusal, objects: list[ObjectRef], covers: list[str],
                     checks: list[str]) -> Part:
    """The refusal said in place of a question whose every option it already rules out."""
    names = {" ".join(one.name.casefold().split()) for one in objects}
    return unavailable_part(env, seen.code, seen.message, rule="R-REASON-CODE", tool=seen.tool,
                            about=objects[0] if len(names) == 1 else None, covers=covers, said=seen_said(env, seen),
                            checks=checks + [f"R-REASON-CODE: {seen.tool} refused with {seen.code} for the kind of "
                                             "every option; asking which one would change nothing"])


def question_part(env: ComposeEnv, composed: Composed, *, why: str, options: list[dict[str, Any]],
                  allow_free_text: bool, result_refs: list[str], checks: list[str],
                  phrase: str | None = None, alone: bool = True) -> Part | None:
    """Builds a question claim with code-composed labels; a second question in one answer is dropped (noted).
    `alone` False: the answer just said that nothing wears the name the close names are offered for."""
    if env._question_made:
        composed.notes.append("a second question in one answer was left out")
        return None
    objects = _object_options(env, [str(one["object_ref"]) for one in options if one.get("object_ref")], checks)
    shown: list[dict[str, Any]] = []
    seen: set[tuple[Any, Any, Any]] = set()
    covers: list[str] = []
    for option in options:
        made: dict[str, Any] | None = None
        if option.get("object_ref"):
            made = objects.get(str(option["object_ref"]))
        elif option.get("selection_ref"):
            try:
                selection = env.store.get_selection(env.ctx, option["selection_ref"])
            except Refusal:
                selection = None
            if selection is not None:
                made = _selection_option(selection)
        elif option.get("value"):
            made = _candidate_option(env, str(option["value"])) or _value_option(env, str(option["value"]))
        key = (option.get("object_ref"), option.get("selection_ref"), option.get("value"))
        if made is None:
            if not option.get("object_ref"):
                checks.append(f"dropped option {key[1] or key[2]!r}: not held in this conversation, not a period "
                              "word and not a known platform")
            continue
        folded = (made["object_ref"], made["selection_ref"], made["value"])
        if folded in seen:
            continue
        seen.add(folded)
        if len(shown) >= MAX_OPTIONS:
            checks.append(f"dropped option {key[0] or key[1] or key[2]!r}: more than {MAX_OPTIONS} options")
            continue
        shown.append(made)
        covers += made.get("_covers") or []
        phrase = phrase or made.get("_phrase")
    offered = [one["_object"] for one in shown if one.get("_object") is not None]
    if why in FOUND_CHOICE_WHYS and offered and len(offered) == len(shown) and all(
            obj.origin.how == NEAR_NAME for obj in offered):
        why = NEAR_NAME
        checks.append("every option is a name close to the one asked: asked whether one of them is meant")
    if shown and len(offered) == len(shown):
        refused = _refused_for_all(env, offered)
        if refused is not None:
            return _refusal_instead(env, refused, offered, covers, checks)
    worn = _kind_not_worn(env, offered) if offered and len(offered) == len(shown) else None
    if worn is not None:
        checks.append(f"no {worn[0]} wears the name {worn[1]!r}: asked whether one of the objects wearing it as "
                      "another kind is meant")
    # options that were offered but none of them is held: nothing to ask, free text or not
    if not shown and (options or not allow_free_text):
        return unavailable_part(env, "malformed_request", "the question offered no option this conversation holds",
                                rule="R-OPTIONS-FROM-RESULTS", checks=checks,
                                failed=["R-OPTIONS-FROM-RESULTS: no option is a held ref, a period word or a known "
                                        "platform"], failed_kind="question", said=_nothing_to_choose(env))
    # no option at all: only a question whose own sentence asks something leaves the person words to answer with
    if not shown and why not in FREE_TEXT_WHYS | OWN_RULE_WHYS:
        return unavailable_part(env, "malformed_request", "the question offered no option to choose from",
                                rule="R-OPTIONS-FROM-RESULTS", checks=checks,
                                failed=[f"R-OPTIONS-FROM-RESULTS: a question of why {why} with no option gives the "
                                        "person nothing to choose: its options are held refs (objects, sets, "
                                        "measures), period words or platform keys; when the sentence already says "
                                        "what to read, read it and draft over that read"],
                                failed_kind="question", said=_nothing_to_choose(env))
    said = _said_already(env, why) if not shown and why in FREE_TEXT_WHYS else None
    if said:
        return unavailable_part(env, "malformed_request", f"the question asked for {said} the sentence names",
                                rule="R-OPTIONS-FROM-RESULTS", checks=checks,
                                failed=[f"R-OPTIONS-FROM-RESULTS: a question of why {why} with no option asks for "
                                        f"{said}, which the sentence already names: read it as the sentence says "
                                        "and draft over that read"],
                                failed_kind="question", said=_nothing_to_choose(env))
    if worn is None and _no_choice(why, len(shown)):
        if len(shown) == 1:
            return _single_option(env, why, shown, result_refs, checks)
        LOG.error("a %s question was left with no option to choose from and is not asked; checks: %s", why,
                  " | ".join(checks))
        return unavailable_part(env, "internal_error", "the question it needed had no option to choose from",
                                rule="R-OPTIONS-FROM-RESULTS", checks=checks,
                                failed=[f"R-OPTIONS-FROM-RESULTS: no option is left once the views of one object are "
                                        "folded and the options nobody holds are dropped; a question offers at least "
                                        f"{MIN_OPTIONS}"],
                                failed_kind="question")
    _place(env, shown, checks)
    _records_asked(env, shown, checks)
    above = _containers(env, shown, checks)
    labels = distinct_labels([(one["label"], one.get("_extras") or [], one.get("_item")) for one in shown], above,
                             names=env.names,
                             platforms=[one["_object"].platform if one.get("_object") is not None else None
                                        for one in shown])
    for index, (one, label) in enumerate(zip(shown, labels), start=1):
        if label != one["label"]:
            checks.append(f"option {index} read like another; told apart as {label!r}")
        one["label"] = label
        one["id"] = str(index)
    env._question_made = True
    sorts = {one.get("_what") for one in shown}
    owners = {one.get("_whose") for one in shown}
    named = {one.get("_named") for one in shown}
    same_named = len(sorts) == 1 and len(named) == 1 and None not in named and why == "ambiguous_object"
    what = sorts.pop() if len(sorts) == 1 and (why == "other" or same_named) else None
    phrase = named.pop() if same_named else phrase
    one = shown[0] if len(shown) == 1 and shown[0].get("_object") is not None else None
    if worn is not None:
        asked = ONE_MEANT.format(one=_said_whole(one)) if one is not None else question_text(NEAR_NAME)
        text = f"{NOT_NAMED.format(what=worn[0], phrase=_quoted(worn[1]))} {asked}"
    elif why == NEAR_NAME and one is not None:
        # one close name is asked about by its name, not offered as a list of one
        text = ONE_MEANT.format(one=_said_whole(one))
        if alone and phrase:
            text = f"{NOT_NAMED.format(what='object', phrase=_quoted(phrase))} {text}"
    else:
        text = question_text(why, phrase if why in ("ambiguous_object", NEAR_NAME) else None, what=what,
                             of=owners.pop() if what and len(owners) == 1 else None, alone=alone)
    question_id = env.store.allocate_ref(env.ctx, "q")
    kept = [one["object_ref"] for one in shown if one["object_ref"]]
    claim = new_claim(env, "question", text=text, rule="R-OPTIONS-FROM-RESULTS",
                      checks=checks + [f"{len(shown)} option(s), labels composed by code"], failed=[], passed=True,
                      object_refs=kept, count_found=len(kept) or None, result_refs=result_refs)
    claim_options = [{"id": one["id"], "label": one["label"], "object_ref": one["object_ref"],
                      "selection_ref": one["selection_ref"], "value": one["value"]} for one in shown]
    claim.update({"question_id": question_id, "question": text, "options": claim_options, "why": why,
                  "allow_free_text": allow_free_text})
    composed.questions.append(QuestionRecord(owner_id=_owner_id(env), question_id=question_id,
                                             turn_seq=env.turn_seq, claim=claim, state="open"))
    config = {"question_id": question_id, "question": text,
              "options": [{"id": one["id"], "label": one["label"], "hint": hint}
                          for one, hint in zip(shown, _hints(shown))],
              "allow_free_text": allow_free_text}
    fallback = f"{text} " + "; ".join(f"{one['id']}) {one['label']}" for one in shown) if shown else text
    return Part(claim=claim, block="question", config=config, covers=list(dict.fromkeys(covers)),
                fallback=fallback.strip())


def _hints(shown: list[dict[str, Any]]) -> list[str | None]:
    """Each option's hint; two options saying the same ("There are 2 ways how to monitor Veeam") say their sections
    instead, or nothing, since a hint that tells no option apart is no help."""
    said = [one.get("_hint") for one in shown]
    hints = [one.get("_hint_section") if hint is not None and said.count(hint) > 1 else hint
             for one, hint in zip(shown, said)]
    return [hint if hint is None or hints.count(hint) == 1 else None for hint in hints]


def candidate_group(env: ComposeEnv, subject: ObjectRef) -> list[ObjectRef]:
    """Candidates from the same search phrase and turn as subject; an earlier search's leftovers don't count -
    only the latest reading of the words applies."""
    phrase = (subject.origin.phrase or "").casefold()
    group = [subject]
    for held in env.store.list_object_refs(env.ctx):
        if held.ref == subject.ref or held.status != "candidate":
            continue
        if (phrase and (held.origin.phrase or "").casefold() == phrase
                and held.origin.turn_seq == subject.origin.turn_seq):
            group.append(held)
    return group


def candidate_question(env: ComposeEnv, composed: Composed, subject: ObjectRef) -> Part | None:
    group = candidate_group(env, subject)
    checks = [f"R-SUBJECT: {subject.ref} is a candidate; a question takes the claim's place"]
    near = subject.origin.how == NEAR_NAME
    # a close name is never the words asked, so it never stands in for them
    return question_part(env, composed, why=NEAR_NAME if near else "ambiguous_object",
                         options=[{"object_ref": one.ref} for one in group], allow_free_text=True, result_refs=[],
                         checks=checks, phrase=subject.origin.phrase if near else subject.origin.phrase or subject.name)


def _phrase_key(obj: ObjectRef) -> str:
    return " ".join((obj.origin.phrase or "").casefold().split())


def found_group(env: ComposeEnv, options: list[dict[str, Any]], checks: list[str]
                ) -> tuple[list[dict[str, Any]], str | None]:
    """Options for a "which object" question: every object the anchor option's search phrase matched this turn,
    draft order first then the rest; other phrases/turns are dropped."""
    named: list[ObjectRef] = []
    for option in options:
        ref = option.get("object_ref")
        if not ref:
            continue
        try:
            named.append(env.store.get_object_ref(env.ctx, str(ref)))
        except Refusal:
            checks.append(f"dropped option {ref!r}: not held in this conversation")
    anchor = next((one for one in named if _phrase_key(one)), None)
    if anchor is None:
        return options, None
    phrase = _phrase_key(anchor)
    searched = anchor.origin.turn_seq
    group: list[str] = []
    for one in named:
        if _phrase_key(one) != phrase:
            checks.append(f"dropped option {one.ref}: found by other words than the question is about")
        elif one.origin.turn_seq != searched:
            checks.append(f"dropped option {one.ref}: an earlier search of the same words found it")
        else:
            group.append(one.ref)
    for held in env.store.list_object_refs(env.ctx):
        if (held.status == "candidate" and _phrase_key(held) == phrase and held.origin.turn_seq == searched
                and held.ref not in group):
            group.append(held.ref)
            checks.append(f"added option {held.ref}: the same search found it")
    left_out = [one for one in options if not one.get("object_ref")]
    if left_out:
        checks.append(f"dropped {len(left_out)} option(s) that are not objects")
    return [{"object_ref": ref} for ref in dict.fromkeys(group)], anchor.origin.phrase


def expired_set_question(env: ComposeEnv, composed: Composed, draft: dict[str, Any], reason: str) -> Part | None:
    """Asks to confirm a new selection when a draft's set is no longer held (never replaced silently); None if the
    answer already asks something."""
    if env._question_made:
        return None
    return question_part(env, composed, why="confirm_new_selection", options=[{"value": NEW_SELECTION}],
                         allow_free_text=True,
                         result_refs=[ref for ref in draft.get("result_refs") or [] if isinstance(ref, str)],
                         checks=[f"R-SOURCE: {reason}", "the earlier set is no longer held: a new one only when the "
                                                        "person confirms it"])


def listed_set_of(env: ComposeEnv, draft: dict[str, Any]) -> str | None:
    """The stored listing whose result set IS the answer (not a choice): every option came from one listing tool
    and none is a word-candidate. None otherwise."""
    question = draft.get("question") if isinstance(draft.get("question"), dict) else {}
    if str(question.get("why") or "") not in FOUND_CHOICE_WHYS:
        return None
    options = [one for one in question.get("options") or [] if isinstance(one, dict)]
    if not options or any(not one.get("object_ref") for one in options):
        return None
    objects: list[ObjectRef] = []
    for option in options:
        try:
            objects.append(env.store.get_object_ref(env.ctx, str(option["object_ref"])))
        except Refusal:
            return None
    if any(obj.status == "candidate" or obj.origin.how != "listed" for obj in objects):
        return None
    sources = {obj.origin.from_ref for obj in objects}
    if len(sources) != 1:
        return None
    source = sources.pop()
    if not is_ref(source, "s"):
        return None
    try:
        selection = env.store.get_selection(env.ctx, str(source))
    except Refusal:
        return None
    if selection.recipe.tool not in LISTING_TOOLS:
        return None  # a ranking or a relation keeps its own reading: which of its members "it" is may be asked
    return selection.result_ref


def needed_one_of(env: ComposeEnv, refs: set[str]) -> bool:
    """True if a tool already refused an operation on one of these objects this turn (question_part handles
    saying so)."""
    return any(refs & set(one.object_refs) for one in env.refusals)


def found_set_of(env: ComposeEnv, draft: dict[str, Any]) -> str | None:
    """Result of a word search whose matches ARE the answer (not a choice): every option is decided (no
    candidates) and nothing this turn needed to ask about them. None otherwise."""
    question = draft.get("question") if isinstance(draft.get("question"), dict) else {}
    if str(question.get("why") or "") not in FOUND_CHOICE_WHYS:
        return None
    options = {str(one["object_ref"]) for one in question.get("options") or []
               if isinstance(one, dict) and one.get("object_ref")}
    if not options or len(options) != len(question.get("options") or []):
        return None
    group: set[str] = set(options)
    for ref in options:
        try:
            held = env.store.get_object_ref(env.ctx, ref)
        except Refusal:
            return None
        members = candidate_group(env, held)
        if any(one.status == "candidate" for one in members):
            return None
        group |= {one.ref for one in members}
    if needed_one_of(env, group):
        return None
    for ref in sorted(env.fresh_results, key=lambda one: int(one.split("_", 1)[1]) if one[2:].isdigit() else 0,
                      reverse=True):
        try:
            result = env.store.get_result(env.ctx, ref)
        except Refusal:
            continue
        if result.tool in FOUND_BY_WORDS_TOOLS and options <= set(result.subject.object_refs):
            return result.ref
    return None


def question_draft(draft: dict[str, Any], env: ComposeEnv, composed: Composed) -> None:
    question = draft.get("question") or {}
    checks = ["R-OPTIONS-FROM-RESULTS: text and labels composed by code; the draft's wording hints are dropped"]
    why = str(question.get("why") or "other")
    options = list(question.get("options") or [])
    phrase = None
    if why in FOUND_CHOICE_WHYS or why == NEAR_NAME:
        options, phrase = found_group(env, options, checks)
    # free text is always allowed, as in the questions the code asks itself; the draft's flag is not the person's
    part = question_part(env, composed, why=why, options=options, allow_free_text=True,
                         result_refs=list(draft.get("result_refs") or []), checks=checks, phrase=phrase)
    if part is not None:
        composed.parts.append(part)


def question_again(record: QuestionRecord, env: ComposeEnv, *, note: str | None = None) -> Composed:
    """Ask a stored question again under a new id: an explicit answer that picked none of its options."""
    composed = Composed()
    claim = record.claim
    options = [{"object_ref": opt.get("object_ref"), "selection_ref": opt.get("selection_ref"),
                "value": opt.get("value")} for opt in claim.get("options") or []]
    part = question_part(env, composed, why=str(claim.get("why") or "other"), options=options,
                         allow_free_text=bool(claim.get("allow_free_text", True)),
                         result_refs=list((claim.get("source") or {}).get("result_refs") or []),
                         checks=[f"asked again: the answer to {record.question_id} picked none of its options"])
    if part is not None:
        composed.parts.append(part)
    if note:
        composed.notes.append(note)
    return keep_pages(env, composed)
