"""Catalogue checks of an answer (step D): a part answering the concept the model declared (asked.quantity) must rest
on a key the catalogue reads as that concept on the part's platform and kind. Only the model's declaration and the
keys the claims rest on are read; where the catalogue knows nothing, nothing is said. Beside it, the concepts the
person's sentence says decide which columns a table must show (sentence_mentions, concepts_unshown)."""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any, Iterable

from ..catalog.catalog import parts_of
from ..core.errors import Refusal
from ..core.period import STATISTIC_WORDS
from ..core.words import names_measure, same_word, words_of
from .base import ComposeEnv, Part

#: Words that name nothing of a quantity ("speed of the fans").
_LINK_WORDS = frozenset({"of", "the", "a", "an"})
#: Claim kinds that state no value of a quantity.
_NO_DATA = frozenset({"question", "unavailable", "about", "doc_answer", "absence"})


def _words(text: Any) -> list[str]:
    return [one for one in words_of(str(text or "")) if one not in _LINK_WORDS]


def _within(some: list[str], other: list[str]) -> bool:
    return all(any(same_word(one, word) for word in other) for one in some)


def concept_of(catalog: Any, quantity: Any) -> str | None:
    """The one concept the declared quantity names: its whole phrase, or a phrase of two or more words of the
    concept (its name or an admin word) inside it; None for none or several."""
    named = getattr(catalog, "concepts_named", None)
    if named is None or not quantity:
        return None
    # a concept made of others (host load) has no key of its own to rest on: the table check reads it
    exact = [name for name in dict.fromkeys(named(str(quantity))) if not parts_of(catalog, catalog.concept(name))]
    if len(exact) == 1:
        return exact[0]
    if exact:
        return None
    # a variant word (logical, effective) names a variant of the concept, never which concept it is
    asked = [word for word in _words(quantity) if word not in VARIANT_WORDS]
    scored: dict[str, tuple[int, int]] = {}
    for concept in getattr(catalog, "concepts", lambda: [])():
        if parts_of(catalog, concept):
            continue
        for one in (concept.name, concept.words, *concept.admin_words):
            said = [word for word in _words(one) if word not in VARIANT_WORDS]
            if len(said) > 1 and _within(said, asked):
                # a statistic word ('average CPU load') says how it is read, so it weighs less than a word of it
                size = (sum(word not in STATISTIC_WORDS for word in said), len(said))
                scored[concept.concept] = max(scored.get(concept.concept, (0, 0)), size)
    # the concept whose phrase says the most of the quantity; a tie names none
    best = max(scored.values(), default=(0, 0))
    found = [name for name, size in scored.items() if size == best]
    return found[0] if len(found) == 1 else None


def _keys_of(env: ComposeEnv, part: Part) -> list[tuple[str, str, str]]:
    """(platform, kind, key) a part rests on: its measure, and the keys its sets were kept to."""
    from .review import _sets_of  # the review reads the parts through the composer, so it loads after it

    out: list[tuple[str, str, str]] = []
    ref = part.claim.get("measure_ref")
    if ref:
        try:
            measure = env.store.get_measure_ref(env.ctx, ref)
            if measure.key:
                out.append((measure.grain.platform, measure.grain.kind, measure.key))
        except Refusal:
            pass
    for selection in _sets_of(env, part):
        for one in selection.filters:
            if one.axis in (None, "property"):
                out += [(grain.platform, grain.kind, one.key) for grain in selection.grains]
    return list(dict.fromkeys(out))


def _named_not_it(concept: Any, platform: str, kind: str, key: str) -> bool:
    """A not_this line of the concept names this key on this platform and kind."""
    for one in concept.not_this:
        said = one["what"].casefold()
        names = set(re.split(r"[^0-9a-z_]+", said))
        words = names | set(re.split(r"[^0-9a-z]+", said))
        if key.casefold() in names and platform.casefold() in words and kind.casefold() in words:
            return True
    return False


def _excluded_here(catalog: Any, concept: Any, platform: str, key: str) -> bool:
    """A not_this line names this key: on the platforms the line names, or everywhere when it names none."""
    platforms = getattr(catalog, "platform_keys", lambda: set())()
    for one in concept.not_this:
        said = one["what"].casefold()
        names = set(re.split(r"[^0-9a-z_]+", said))
        if key.casefold() not in names:
            continue
        named = (names | set(re.split(r"[^0-9a-z]+", said))) & platforms
        if not named or platform.casefold() in named:
            return True
    return False


#: Words of a declared quantity that name a variant of a concept, and that name its percent.
VARIANT_WORDS = frozenset({"logical", "effective", "physical", "raw", "usable", "virtual"})
PERCENT_WORDS = frozenset({"percent", "percentage", "pct"})
#: Words of a declared quantity that name one direction of a concept (its role, or that role as a percent).
DIRECTION_WORDS = {"read": "read", "write": "write", "in": "in", "inbound": "in", "received": "in", "rx": "in",
                   "out": "out", "outbound": "out", "sent": "out", "tx": "out"}
#: Words after 'in' that keep it a direction ('in and out'); before anything else it is 'traffic in Mb/s'.
_IN_GOES_ON = frozenset({"and", "or", "out", "outbound", "sent", "tx"})


def _told(item: dict[str, Any], concept: Any, keys: list[str], platform: str, kind: str, *,
          right: str | None = None, instead: str | None = None) -> tuple[str, str]:
    told = (f"the drafts answer {item.get('quantity')!r} from {', '.join(keys)} of {platform} {kind}, which the "
            f"catalogue does not read as {concept.name} there"
            + (f": read {right} of the same objects and draft over that read" if right else
               f": {instead}" if instead else ": say that this value is not given, with the reason"))
    return told, f"The {concept.name} is not given here."


def _of_direction(role: str, direction: str) -> bool:
    return role in (direction, f"{direction}_percent")


def _directions(asked: list[str], concept: Any) -> list[str]:
    """The directions the declared quantity names that the concept has a role of, in the order said."""
    out = []
    for at, word in enumerate(asked):
        direction = DIRECTION_WORDS.get(word)
        if direction == "in" and word == "in" and at + 1 < len(asked) and asked[at + 1] not in _IN_GOES_ON:
            continue
        if direction and direction not in out and any(_of_direction(role, direction) for role in concept.roles):
            out.append(direction)
    return out


def _variant_gap(item: dict[str, Any], concept: Any, asked: list[str], keys: list[str], found: list[Any],
                 platform: str, kind: str, covered: set[str]) -> tuple[str, str] | None:
    """The declared quantity names a variant (logical, effective), a percent or a direction (read, out) the keys of
    the part are not; a direction counts as answered when any part of the item rests on a key of it (`covered`)."""
    rested = [one for one in found if one.key in keys]
    if not rested:
        return None
    for word in VARIANT_WORDS.intersection(asked):
        def has(one: Any) -> bool:
            return word in _words(one.variant) or word in one.key.casefold().split("_")

        other = next((one for one in found if has(one) and one.key not in keys), None)
        if other is None or any(has(one) for one in rested):
            continue
        if other.do_not_use:
            return _told(item, concept, keys, platform, kind, instead=(
                f"NG's {word} value ({other.key}) is not used here: {other.do_not_use['reason']}; say that the "
                f"{word} value is not given, and give the value the drafts read as what it is"))
        return _told(item, concept, keys, platform, kind, right=other.key)
    if PERCENT_WORDS.intersection(asked) and not any(one.role.endswith("percent") for one in rested):
        other = next((one for one in found if one.role.endswith("percent") and one.proven and not one.do_not_use
                      and not one.not_offered), None)
        if other is not None:
            return _told(item, concept, keys, platform, kind, right=other.key)
    # each direction asked (read latency, traffic in and out) needs a key of it in some part of the item
    missing = [next((one.key for one in found if _of_direction(one.role, direction) and one.proven
                     and not one.do_not_use and not one.not_offered), None)
               for direction in _directions(asked, concept) if not any(_of_direction(role, direction)
                                                                       for role in covered)]
    if any(missing):
        return _told(item, concept, keys, platform, kind, right=" and ".join(one for one in missing if one))
    return None


def _about_grains(env: ComposeEnv, item: dict[str, Any]) -> list[tuple[str, str]]:
    """The platform and kind of what the declared item is about: its objects and sets, else this turn's reads."""
    refs = list(item.get("about") or [])
    for ref in sorted(env.fresh_results) if not refs else ():
        try:
            subject = env.store.get_result(env.ctx, ref).subject
        except Refusal:
            continue
        refs += list(subject.object_refs) + ([subject.selection_ref] if subject.selection_ref else [])
    out: list[tuple[str, str]] = []
    for ref in refs:
        try:
            if str(ref).startswith("o_"):
                held = env.store.get_object_ref(env.ctx, ref)
                out.append((held.platform, held.kind))
            elif str(ref).startswith("s_"):
                out += [(one.platform, one.kind) for one in env.store.get_selection(env.ctx, ref).grains]
        except Refusal:
            continue
    return list(dict.fromkeys(out))


def _unread_gap(env: ComposeEnv, item: dict[str, Any], name: str, concept: Any) -> tuple[str, str] | None:
    """Only refusals answer the declared quantity, while the catalogue keeps a key of it on the platform asked
    about: the model is told to read that key."""
    catalog = env.catalog
    grains = _about_grains(env, item)
    for platform in dict.fromkeys(platform for platform, _kind in grains):
        kinds = {kind for one, kind in grains if one == platform}
        usable = [one for one in catalog.concept_bindings(name, platform)
                  if one.proven and not one.do_not_use and not one.not_offered and one.measure_kind == "property"
                  and one.kind in kinds]
        order = list(concept.roles)
        usable.sort(key=lambda one: order.index(one.role) if one.role in order else len(order))
        if not usable:
            continue
        key = usable[0].key
        held = list(dict.fromkeys(one.kind for one in usable if one.key == key))
        return (f"the drafts only say why {item.get('quantity')!r} was not read, but NG keeps it as {key} of "
                f"{platform} {', '.join(held)}: read {key} of those objects with read_properties and draft over "
                "that read", f"The {concept.name} is not given here.")
    return None


def concept_gaps(env: ComposeEnv, item: dict[str, Any], parts: Iterable[Part]) -> list[tuple[str, str]]:
    """(told, said) for a part that answers the declared quantity's concept from keys the catalogue does not read
    as that concept (its role or variant) on their platform and kind, or for refusals alone where the catalogue
    keeps a key of it; the model is told the key it reads as it."""
    catalog = env.catalog
    name = concept_of(catalog, item.get("quantity"))
    if name is None:
        return []
    concept = catalog.concept(name)
    from ..tools.sets import state_words_of  # the tools load with the registry, not with the composer

    parts = list(parts)
    asked = _words(item.get("quantity"))
    order = list(concept.roles)
    data = [part for part in parts if part.claim["kind"] not in _NO_DATA and part.claim["verification"]["passed"]]
    refused = [part for part in parts if part.claim["kind"] == "unavailable" and not part.limits]
    if not data:
        found = _unread_gap(env, item, name, concept) if refused else None
        return [found] if found else []
    if refused:
        return []  # the drafts already say what is not given
    rests = [_keys_of(env, part) for part in data]
    # the roles of the concept every part of the item rests on: a direction is answered by any of them
    covered = {one.role for keys in rests for platform, kind, key in keys
               for one in catalog.concept_bindings(name, platform) if one.kind == kind and one.key == key}
    # a part on a key of another declared item's concept answers that item (total beside used and free)
    gaps: list[tuple[str, str]] = []
    others: list[tuple[tuple[str, str], tuple[str, str]]] = []
    answered: set[tuple[str, str]] = set()
    for keys_of_part in rests:
        grains: dict[tuple[str, str], list[str]] = {}
        for platform, kind, key in keys_of_part:
            grains.setdefault((platform, kind), []).append(key)
        for (platform, kind), keys in grains.items():
            found = [one for one in catalog.concept_bindings(name, platform) if one.kind == kind]
            usable = sorted((one for one in found if one.proven and not one.do_not_use and not one.not_offered),
                            key=lambda one: order.index(one.role) if one.role in order else len(order))
            percent = bool(PERCENT_WORDS.intersection(asked))
            # a key the concept is worked out from answers only a percent asked of it
            own = {one.key for one in usable} | (_derived_keys(catalog, concept, platform, kind) if percent
                                                 else set())
            if percent:
                # a percent is answered by a percent: a bytes key is no hint for it
                usable = [one for one in usable if one.role.endswith("percent")]
            states = state_words_of(catalog, platform, kind)
            # a state word of the quantity names where NG keeps that state; every key of the concept there that
            # no not_this excludes answers it as well
            stated = [key for key, words in states.items() if any(words.values_of(word) is not None
                                                                     for word in asked)]
            accepted = set(stated) | {key for key in own if not _excluded_here(catalog, concept, platform, key)}
            # a key a not_this names on this very kind, with no usable binding of the concept there
            named = [key for key in keys if key not in own and _named_not_it(concept, platform, kind, key)]
            if stated:
                right = None if set(keys) & accepted else stated[0]
            elif named:
                right = next((one.key for one in usable if one.key not in keys), None)
            else:
                right = None if not usable or set(keys) & own else usable[0].key
            if right is not None or named:
                gap = _told(item, concept, keys, platform, kind, right=right)
                if _answers_another(env, item, name, platform, kind, keys):
                    others.append(((platform, kind), gap))
                else:
                    gaps.append(gap)
                continue
            variant = _variant_gap(item, concept, asked, keys, found, platform, kind, covered)
            if variant is not None:
                gaps.append(variant)
            elif set(keys) & accepted:
                answered.add((platform, kind))
    # a platform and kind no part answers the item on is its gap, whatever its parts answer for other items
    return gaps[:1] or [gap for grain, gap in others if grain not in answered][:1]


def _answers_another(env: ComposeEnv, item: dict[str, Any], name: str, platform: str, kind: str,
                     keys: list[str]) -> bool:
    """Every key of a part is a key of the concept of another item the drafts declare, on this platform and kind."""
    catalog = env.catalog
    for other in getattr(env, "asked", None) or []:
        if not isinstance(other, dict) or other == item:
            continue
        concept = concept_of(catalog, other.get("quantity"))
        if concept is None or concept == name:
            continue
        held = {one.key for one in catalog.concept_bindings(concept, platform) if one.kind == kind and one.proven
                and not one.do_not_use and not one.not_offered
                and not _excluded_here(catalog, catalog.concept(concept), platform, one.key)}
        if set(keys) <= held:
            return True
    return False


# ----------------------------------------------------------------------------- concepts the person's sentence says

#: Marks that end a run of words: a direction never reaches past them ('IOPS, read latency').
_CLAUSE_MARKS = re.compile(r"[,;:.!?()\[\]\n]+")
_JOINS = frozenset({"and", "or"})


@dataclass(frozen=True)
class Mention:
    """A concept phrase of the catalogue said in the person's sentence, with the directions said with it."""

    concepts: frozenset[str]
    words: tuple[str, ...]
    directions: frozenset[str]


def _phrases(catalog: Any) -> dict[tuple[str, ...], frozenset[str]]:
    """The catalogue's concept phrases (name and admin words, as find_concepts reads them) by their words; one word
    only when it is the concept's own name ('IOPS', 'latency')."""
    out: dict[tuple[str, ...], set[str]] = {}
    for concept in getattr(catalog, "concepts", lambda: [])():
        own = {tuple(words_of(concept.name)), tuple(words_of(concept.words))}
        for phrase in (concept.concept, concept.name, concept.words, *concept.admin_words):
            words = tuple(words_of(phrase))
            if len(words) > 1 or (words and words in own):
                out.setdefault(words, set()).add(concept.concept)
    return {words: frozenset(names) for words, names in out.items()}


def _phrase_at(index: dict[tuple[str, ...], frozenset[str]], words: list[str], at: int, longest: int
               ) -> tuple[int, frozenset[str]] | None:
    """The longest concept phrase starting at a word, its last word in the singular or the plural ('latencies')."""
    for size in range(min(longest, len(words) - at), 0, -1):
        said = tuple(words[at:at + size])
        last = said[-1]
        for one in (said, said[:-1] + (last[:-1],) if last.endswith("s") else None,
                    said[:-1] + (last[:-3] + "y",) if last.endswith("ies") else None):
            if one and one in index:
                return size, index[one]
    return None


def _direction_run(words: list[str], positions: Iterable[int], taken: set[int]) -> set[str]:
    """The directions of a run of direction words joined by and/or beside a phrase; 'in' only before and/or/out."""
    found: set[str] = set()
    for at in positions:
        word = words[at]
        if at in taken:
            break
        if word in _JOINS:
            continue
        direction = DIRECTION_WORDS.get(word)
        if direction is None or (word == "in" and not (at + 1 < len(words) and words[at + 1] in _IN_GOES_ON)):
            break
        found.add(direction)
    return found


def _part_reading(catalog: Any, name: str, words: list[str], start: int, end: int, others: set[str]
                  ) -> frozenset[str] | None:
    """A concept made of others said of one of its parts ('how busy is the CPU of X') is that part: the parts a
    word of the clause names (a word of the part's name or a one-word admin word of it, or one the catalogue reads
    as its metric family), none when another phrase of the clause says them already. None when it is no such
    concept, names no part, or a part is joined to it ('the host X and its CPU': host load is asked too)."""
    concept = catalog.concept(name)
    parts = parts_of(catalog, concept)
    if not parts:
        return None
    if others & set(parts):
        return frozenset()
    own = {word for phrase in (concept.name, concept.words, *concept.admin_words) for word in words_of(phrase)}
    families = getattr(catalog, "families_by_word", lambda word: [])
    named: dict[int, set[str]] = {}
    for at, word in enumerate(words):
        if start <= at < end or word in own or word in STATISTIC_WORDS or word in _LINK_WORDS:
            continue
        for part in parts:
            held = catalog.concept(part)
            said = {one for phrase in (held.name, held.words) for one in words_of(phrase)}
            said |= {tuple(words_of(phrase))[0] for phrase in held.admin_words if len(words_of(phrase)) == 1}
            if word in said or part in families(word):
                named.setdefault(at, set()).add(part)
    joined = any(one in _JOINS for at in named for one in (words[end:at] if at >= end else words[at:start]))
    return None if not named or joined else frozenset(part for found in named.values() for part in found)


def _name_spans(words: list[str], names: Iterable[str]) -> list[tuple[int, int]]:
    """Where the words of a held object's name stand in a clause."""
    out = []
    for name in names:
        said = words_of(name)
        if len(name) < 3 or not said:
            continue
        out += [(at, at + len(said)) for at in range(len(words) - len(said) + 1) if words[at:at + len(said)] == said]
    return out


def sentence_mentions(catalog: Any, sentence: Any, names: Iterable[str] = ()) -> list[Mention]:
    """The concepts the person's sentence says, longest phrase first, each with the directions said in or beside it
    ('read and write latency', 'IOPS read and write') that the concept has a role of. A phrase wholly inside the
    name of a held object (a server called Paging) is that name, never a concept; one reaching past it stays."""
    index = _phrases(catalog)
    if not index or not sentence:
        return []
    names = list(names)
    longest = max(len(one) for one in index)
    out: list[Mention] = []
    for clause in _CLAUSE_MARKS.split(str(sentence)):
        words = words_of(clause)
        held = _name_spans(words, names)
        spans: list[tuple[int, int, frozenset[str]]] = []
        at = 0
        while at < len(words):
            found = _phrase_at(index, words, at, longest)
            if found is None:
                at += 1
                continue
            if not any(first <= at and at + found[0] <= last for first, last in held):
                spans.append((at, at + found[0], found[1]))
            at += found[0]
        for start, end, names_ in spans:
            others = {name for other in spans if other[0] != start for name in other[2]}
            readings = {name: _part_reading(catalog, name, words, start, end, others) for name in names_}
            concepts = frozenset(one for name, reading in readings.items()
                                 for one in (reading if reading is not None else {name}))
            if not concepts:
                continue
            taken = {one for other in spans if other[0] != start for one in range(other[0], other[1])}
            said = {DIRECTION_WORDS[one] for one in words[start:end] if one in DIRECTION_WORDS}
            said |= _direction_run(words, range(start - 1, -1, -1), taken)
            said |= _direction_run(words, range(end, len(words)), taken)
            roles = [role for name in concepts for role in catalog.concept(name).roles]
            directions = frozenset(one for one in said if any(_of_direction(role, one) for role in roles))
            out.append(Mention(concepts, tuple(words[start:end]), directions))
    return out


def _usable(catalog: Any, platform: str, kind: str, concept: str) -> list[Any]:
    return [one for one in catalog.bindings_of(platform, kind) if one.concept == concept and one.proven
            and not one.do_not_use and not one.not_offered]


#: Roles that are a concept itself rather than a side of it (CPU busy %, used memory, not idle or iowait).
HEADLINE_ROLES = frozenset({"total", "percent_total", "cores_used", "hz_used", "used", "used_percent", "free",
                            "free_percent", "load"})


#: The parts a kind must keep for a concept made of others to be read there without keys of its own: a host's.
HOST_PARTS = frozenset({"cpu_utilization", "memory_used"})


def _bound_here(catalog: Any, platform: str, kind: str, concept: str) -> bool:
    """The catalogue binds the concept on the platform and kind, or, for one made of others, the kind keeps its CPU
    or memory (a volume's IOPS make no host load)."""
    return bool(_usable(catalog, platform, kind, concept)) or any(
        _usable(catalog, platform, kind, part) for part in HOST_PARTS.intersection(parts_of(
            catalog, catalog.concept(concept))))


def _shown_roles(catalog: Any, concept: str, platform: str, kind: str, shown: list[tuple[Any, dict[str, Any]]]
                 ) -> set[str]:
    """The roles of a concept the shown columns of one platform and kind hold, by the catalogue's bindings."""
    keys = {(measure.measure_kind, source.get("key") or measure.key) for measure, source in shown}
    return {one.role for one in _usable(catalog, platform, kind, concept) if (one.measure_kind, one.key) in keys}


def _labelled(words: Iterable[str], shown: list[tuple[Any, dict[str, Any]]]) -> bool:
    """A shown column's key or label names every one of the words."""
    return any(names_measure(source.get("key") or measure.key, measure.label, measure.shortcut, list(words))
               for measure, source in shown)


def _concept_lacks(catalog: Any, concept: str, directions: frozenset[str], platform: str, kind: str,
                   shown: list[tuple[Any, dict[str, Any]]], words: Iterable[str]) -> list[str]:
    """What of one concept the shown columns of one platform and kind lack: each direction said, else the total or
    every direction it has there, else its headline role (busy %, used, not idle) or a label naming the words; every
    part of a concept made of others, those of its host-load keys there or else every part bound there."""
    held = _usable(catalog, platform, kind, concept)
    roles = _shown_roles(catalog, concept, platform, kind, shown)
    parts = parts_of(catalog, catalog.concept(concept))
    if parts:
        kept = list(dict.fromkeys(one.role for one in held)) or [
            part for part in parts if _usable(catalog, platform, kind, part)]
        return [part for part in kept if part not in roles and _concept_lacks(
            catalog, part, frozenset(), platform, kind, shown, words_of(catalog.concept(part).name))]
    if directions:
        return [one for one in sorted(directions) if not any(_of_direction(role, one) for role in roles)]
    both = sorted({one for one in DIRECTION_WORDS.values() if any(_of_direction(bound.role, one) for bound in held)})
    if "total" in roles:
        return []
    if both:
        return [one for one in both if not any(_of_direction(role, one) for role in roles)] if roles else ["total"]
    headline = {one.role for one in held if one.role in HEADLINE_ROLES}
    if headline:
        return [] if roles & headline else sorted(headline)
    if any(role in HEADLINE_ROLES for role in catalog.concept(concept).roles):
        return [] if _labelled(words, shown) else ["a column named so"]
    return [] if roles else ["any"]


def concepts_unshown(catalog: Any, mentions: list[Mention], grains: Iterable[tuple[str, str]],
                     shown: list[tuple[Any, dict[str, Any]]]) -> list[str] | None:
    """What of the sentence's concepts a table's shown columns lack on each platform and kind it was read over, by
    the catalogue's bindings of their keys; a concept the catalogue binds none of there is met only by a label that
    names it. None when the catalogue binds no concept said on any of them: the sentence cannot decide."""
    grains = list(dict.fromkeys(grains))
    bound = [{grain: [name for name in sorted(mention.concepts) if _bound_here(catalog, *grain, name)]
              for grain in grains} for mention in mentions]
    if not any(any(one.values()) for one in bound):
        return None
    lacking: list[str] = []
    for mention, here_bound in zip(mentions, bound):
        said = " ".join(mention.words)
        for (platform, kind), names in here_bound.items():
            here = [(measure, source) for measure, source in shown
                    if (source.get("platform") or measure.grain.platform) == platform
                    and (source.get("object_kind") or measure.grain.kind) == kind]
            if not names and all(parts_of(catalog, catalog.concept(name)) for name in mention.concepts):
                continue  # 'how busy' of a kind that is no host asks no host load of it
            if not names:
                # XorMon keeps no key of it here that the catalogue knows: only a column named so shows it
                if not any(_labelled(words, here) for words in [mention.words] + [
                        words_of(catalog.concept(name).name) for name in sorted(mention.concepts)]):
                    lacking.append(f"{said} of {platform} {kind}")
                continue
            missing = [_concept_lacks(catalog, name, mention.directions, platform, kind, here, mention.words)
                       for name in names]
            if all(missing):
                what = ", ".join(dict.fromkeys(one for rest in missing for one in rest))
                lacking.append(f"{said} ({what}) of {platform} {kind}")
    return list(dict.fromkeys(lacking))


def _derived_keys(catalog: Any, concept: Any, platform: str, kind: str) -> set[str]:
    """Keys of the roles the concept is worked out from on this kind (free percent from the used percent)."""
    out: set[str] = set()
    for rule in concept.aggregation.get("derived_from") or []:
        out |= {one.key for one in catalog.concept_bindings(rule["concept"], platform)
                if one.kind == kind and one.role == rule["from_role"] and one.proven and not one.do_not_use}
    return out


__all__ = ["Mention", "concept_gaps", "concept_of", "concepts_unshown", "sentence_mentions"]
