"""Turns failed answer-draft checks into short retry hints for the assistant."""

from __future__ import annotations

from typing import Any

from ..core.errors import Refusal
from ..core.ids import is_ref, refs_in
from ..core.refs import Selection
from .base import ComposeEnv, Composed, Part, SeenRefusal, checked_read

# Rule codes for checks a retry can actually fix.
FIXABLE_RULES = frozenset({"R-SUBJECT", "R-SOURCE", "R-MEASURE", "R-ROW-FOR-TARGET", "R-EMPTY-STATEMENT",
                           "R-COUNT-ZERO", "R-ORDER", "R-NARROWED", "R-COMPARABLE", "R-PROPERTY-ASKED", "R-DERIVED",
                           "R-KIND", "R-REASON-CODE", "R-OPTIONS-FROM-RESULTS", "R-COMPLETE-OR-NARROWED",
                           "R-TOPIC"})
# Failure reasons caused by the draft itself, not by NG refusing to answer.
FIXABLE_CODES = frozenset({"malformed_request", "unknown_ref", "wrong_ref_kind", "ref_not_in_context",
                           "internal_error", "result_expired"})
MAX_LINES = 12
FIX_MESSAGE = ("Some claim drafts do not agree with the results they name, so the person would read that they were "
               "not answered. Put each one right - another draft over the same results, another read that answers "
               "the question as it was asked, or unavailable with the reason a tool gave - and call compose_answer "
               "again with every draft of the answer, the ones that passed too. Never draft a different question "
               "than the person asked to make a draft pass.")
COVER_MESSAGE = ("The drafts are true, but the answer does not give what the person asked. Read what gives it, or "
                 "say why it cannot be read (unavailable with the reason a tool gave), and call compose_answer again "
                 "with every draft of the answer, the ones that passed too.")


def fixable_failures(composed: Composed) -> list[str]:
    """One line per check the assistant can retry; empty if everything passed or failed only on data facts."""
    lines: list[str] = []
    for part in composed.parts:
        verification = part.claim["verification"]
        # a draft resting on no read can always be put right by reading, whatever refused the reads before
        rests_on_a_read = bool(part.claim["source"]["result_refs"])
        if verification["passed"] or (part.claim.get("reason_code") not in FIXABLE_CODES and rests_on_a_read):
            continue
        for failed in verification["failed"]:
            rule = str(failed).split(":", 1)[0].strip()
            if rule in FIXABLE_RULES:
                kind = part.claim.get("failed_claim_kind") or "claim"
                lines.append(f"a {kind} draft failed {failed}")
    return list(dict.fromkeys(lines))[:MAX_LINES]


#: The asked forms whose answer counts or lists the asked set, which a state the person set keeps to.
STATE_FORMS = frozenset({"count", "which", "contents", "total"})
#: Reads whose refusal says why the set could not be kept to the state, which an unavailable then passes on.
STATE_READS = frozenset({"narrow_selection", "read_properties"})
STATE_VERBS = {"count": ("count", "counts"), "total": ("add up", "adds up"), "which": ("list", "lists"),
               "contents": ("list", "lists")}
STATE_TOLD = ("the person asked for the ones {state}, and the drafts {verb} every one of {what}, whatever its state: "
              "{how}, and draft over that result (a count, or none_passed when it keeps none)")
STATE_SAID = "This {verb} every one, whatever its state; which of them are {state} was not read."
UNPUBLISHED_TOLD = ("NG answered that it does not publish the state of {what}: draft unavailable (unavailable_reason "
                    "unknown_measure) beside the drafts, which then {verb} every one, whatever its state")
UNPUBLISHED_SAID = "{said} This {verb} every one, whatever its state."


def _sets_of(env: ComposeEnv, part: Part) -> list[Selection]:
    """The sets a part rests on: its subject's, its reads' own and the ones their arguments name."""
    refs = [(part.claim.get("subject") or {}).get("selection_ref")]
    made: list[str] = []
    for ref in part.claim["source"]["result_refs"]:
        read = checked_read(env, ref)
        if isinstance(read, Refusal):
            continue
        result, _data = read
        refs += [result.subject.selection_ref, *refs_in(result.recipe.args)]
        made.append(result.ref)
    try:
        held = env.store.list_selections(env.ctx)
    except Refusal:
        held = []
    refs += [one.ref for one in held if one.result_ref in made]
    out: dict[str, Selection] = {}
    for ref in refs:
        if not is_ref(ref, "s") or ref in out:
            continue
        try:
            out[str(ref)] = env.store.get_selection(env.ctx, str(ref))
        except Refusal:
            continue
    return list(out.values())


def _grains(env: ComposeEnv, selection: Selection) -> list[tuple[str, str]]:
    """The kinds of a set, or of the sets it was narrowed from when it kept none."""
    if selection.grains:
        return [(one.platform.lower(), one.kind) for one in selection.grains]
    out: list[tuple[str, str]] = []
    for ref in selection.origin.derived_from:
        try:
            out += _grains(env, env.store.get_selection(env.ctx, ref))
        except Refusal:
            continue
    return list(dict.fromkeys(out))


def _state_words(env: ComposeEnv, selection: Selection, state: str) -> list[tuple[str, str, Any]]:
    """Each kind of the set whose state words in the catalog read the state asked, with them by key."""
    from ..tools.sets import state_words_of  # the tools load with the registry, not with the composer

    out = []
    for platform, kind in _grains(env, selection):
        held = {key: words for key, words in state_words_of(env.catalog, platform, kind).items()
                if words.values_of(state) is not None}
        if held:
            out.append((platform, kind, held))
    return out


def _kept_to(env: ComposeEnv, selection: Selection, state: str) -> bool:
    """A set narrowed by a word condition on the state property of its kinds."""
    from ..tools.sets import WORD_OPS  # the tools load with the registry, not with the composer

    known = _state_words(env, selection, state)
    if len(known) != len(_grains(env, selection)) or not known:
        return False
    for _platform, _kind, held in known:
        confirmed = False
        for one in selection.filters:
            if one.axis not in (None, "property") or one.op not in WORD_OPS:
                continue
            words = one.value if isinstance(one.value, list) else [one.value]
            state_words = held.get(one.key)
            if state_words is None or not words or any(state_words.values_of(word) is None for word in words):
                continue
            if one.source != "narrow" and not all(state_words.writes(word) for word in words):
                continue
            allowed = frozenset(value for word in words for value in state_words.values_of(word))
            if one.op in ("ne", "neq"):
                allowed = frozenset(state_words.written) - allowed
            wanted = state_words.values_of(state)
            if allowed and allowed <= wanted:
                confirmed = True
        if not confirmed:
            return False
    return True


def _shows_state(env: ComposeEnv, part: Part, state: str) -> bool:
    """A part over a read of the state property of the set's kinds, which shows each one's state."""
    for ref in part.claim["source"]["result_refs"]:
        read = checked_read(env, ref)
        if isinstance(read, Refusal) or read[0].tool != "read_properties":
            continue
        result = read[0]
        summary = result.summary if isinstance(result.summary, dict) else {}
        keys = {str(one.get("key")) for one in summary.get("property_refs") or [] if isinstance(one, dict)}
        sets = [one for one in _sets_of(env, part) if _state_words(env, one, state)]
        if any(key in held for one in sets for _platform, _kind, held in _state_words(env, one, state)
               for key in keys):
            return True
    return False


def _unpublished(env: ComposeEnv, grains: set[tuple[str, str]]) -> SeenRefusal | None:
    """NG's answer this turn that it does not publish the state of the set's kinds."""
    return next((one for one in reversed(env.refusals) if one.tool in STATE_READS and one.code == "unknown_measure"
                 and one.for_person and {(str(p or "").lower(), k) for p, k in one.not_covered} & grains), None)


def _narrow_how(env: ComposeEnv, selection: Selection, state: str) -> str:
    conditions = []
    for platform, kind, held in _state_words(env, selection, state):
        # one route per kind, by the first of its state properties the catalog lists
        key, words = next(iter(held.items()))
        label = env.names.kind_label(platform, kind) or kind
        conditions.append(f"for {env.names.platform_label(platform) or platform} {label} "
                          f"{{key: {key!r}, op: 'eq', value: {state!r}}} (NG writes it as "
                          f"{', '.join(sorted(words.written.values()))})")
    return f"narrow {selection.ref} with narrow_selection conditions " + "; ".join(dict.fromkeys(conditions))


def state_unmet(env: ComposeEnv, item: dict[str, Any], data: list[Part], refused: list[Part]
                ) -> tuple[str, str] | None:
    """What the model is told and the person reads when the drafts count or list the asked set whatever its state."""
    state = item.get("in_state")
    if not state or item["form"] not in STATE_FORMS or not data:
        return None
    sets = [one for part in data for one in _sets_of(env, part)]
    # held to the state only where the catalog's state words read it for a kind of the set
    held = [one for one in sets if _state_words(env, one, state)]
    # A correctly filtered answer cannot discharge another unfiltered count beside it.
    relevant = [[one for one in _sets_of(env, part) if _state_words(env, one, state)] for part in data]
    if not held or all(any(_kept_to(env, one, state) for one in choices) for choices in relevant if choices):
        return None
    selection = next((one for one in held if one.item_ids), held[0])
    count = len(selection.item_ids)
    what = f"{selection.ref} ({count} object{'' if count == 1 else 's'})"
    verb, verbs = STATE_VERBS[item["form"]]
    unpublished = _unpublished(env, set(_grains(env, selection)))
    if unpublished is not None:
        if any(part.claim.get("tool") == unpublished.tool and part.claim.get("reason_code") == unpublished.code
               for part in refused):
            return None
        return (UNPUBLISHED_TOLD.format(what=what, verb=verb),
                UNPUBLISHED_SAID.format(said=unpublished.message, verb=verbs))
    return (STATE_TOLD.format(state=state, verb=verb, what=what, how=_narrow_how(env, selection, state)),
            STATE_SAID.format(verb=verbs, state=state))


__all__ = ["COVER_MESSAGE", "FIXABLE_RULES", "FIX_MESSAGE", "MAX_LINES", "STATE_FORMS", "fixable_failures",
           "state_unmet"]
