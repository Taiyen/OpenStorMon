"""Answers to a question the assistant asked, resolved by code (never a model) before the turn reads the message.
A click confirms its option's object directly; a typed reply is matched word-by-word against what tells the
candidates apart, and confirmed only when exactly one matches - otherwise the question is asked again. A question
whose options are values (not objects) has no candidates: an unmatched typed reply is just passed to the model as
the person's own words, so it's never asked again in a loop."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from ..core.ask import AnswerToQuestion, AskRequest
from ..core.catalog_api import Catalog
from ..core.context import CallContext
from ..core.errors import Refusal
from ..core.protocols import RefStore, Store
from ..core.refs import ObjectRef, Origin
from ..core.threads import QuestionRecord
from ..core.words import matched_words, words_of
from .names import LABEL_SEPARATOR
from .questions import NEW_SELECTION

#: What is taken off the ends of a word written between spaces before the catalog is asked about it.
_EDGE_PUNCTUATION = ".,;:!?()[]{}\"'“”‘’"


@dataclass
class Resolution:
    """What code decided about an answer, and what the model is told of it."""

    notes: list[str] = field(default_factory=list)
    confirmed: list[str] = field(default_factory=list)
    answered: str | None = None
    #: An explicit answer that picked nothing: this question is asked again, without the model.
    ask_again: QuestionRecord | None = None
    #: Words of a clicked value option (e.g. "VM - Storage"); a clicked object/set is carried by its ref instead.
    picked: list[str] = field(default_factory=list)


def _object_options(record: QuestionRecord) -> list[dict[str, Any]]:
    return [one for one in record.claim.get("options") or [] if isinstance(one, dict) and one.get("object_ref")]


def _terms(obj: ObjectRef, extra: list[str] | None = None) -> list[str]:
    # what is above the object (its vCenter, its cluster) was read when its name alone did not tell it apart, and
    # names it just as well
    above = [one.name for one in obj.containers or []]
    own = [term for term in (obj.name, obj.kind, obj.platform, obj.parent.name if obj.parent else None, *above)
           if term]
    return list(dict.fromkeys(own + list(extra or [])))


def label_terms(label: Any, obj: ObjectRef) -> list[str]:
    """Words an option's label adds beyond its ref's own (the host a VM runs on): each part whole, and a dotted
    name also split ('esxi-06.dr.lab.local' -> esxi-06, dr, lab, local)."""
    if not isinstance(label, str):
        return []
    own = {term.casefold() for term in _terms(obj)}
    out: list[str] = []
    for part in label.split(LABEL_SEPARATOR):
        part = part.strip()
        for prefix in ("on ", "under ", "id …"):
            if part.startswith(prefix):
                part = part[len(prefix):].strip()
        if not part or part.casefold() in own:
            continue
        out.append(part)
        if "." in part:
            out += [piece for piece in part.split(".") if piece]
    return list(dict.fromkeys(out))


def confirm_by_words(reply: str | None, candidates: list[ObjectRef], catalog: Catalog | None = None,
                     extra_terms: dict[str, list[str]] | None = None) -> tuple[ObjectRef | None, list[str]]:
    """The one candidate a typed reply names by the words that tell the candidates apart, and the words that
    matched; (None, words) when it names none or several. `extra_terms` adds, per ref, the words its option's
    label says beside the ref's own."""
    if not reply or not candidates:
        return None, []
    extra_terms = extra_terms or {}
    terms = {obj.ref: _terms(obj, extra_terms.get(obj.ref)) for obj in candidates}
    folded = {ref: {term.casefold() for term in held} for ref, held in terms.items()}
    shared = set.intersection(*folded.values()) if len(candidates) > 1 else set()
    telling = {obj.ref: [term for term in terms[obj.ref] if term.casefold() not in shared] for obj in candidates}
    said = matched_words(reply, [term for terms in telling.values() for term in terms])
    said_folded = {word.casefold() for word in said}
    platforms_said = _platforms_said(reply, catalog)
    hits = []
    for obj in candidates:
        named = [term for term in telling[obj.ref] if term.casefold() in said_folded]
        if obj.platform in platforms_said and obj.platform.casefold() not in shared:
            named.append(obj.platform)
        if named:
            hits.append((obj, named))
    if len(hits) == 1:
        return hits[0][0], list(dict.fromkeys(hits[0][1]))
    return None, said


def _platforms_said(reply: str, catalog: Catalog | None) -> set[str]:
    """Platforms the reply names by a word or a two-word name the catalog knows ('Hyper-V', 'Power Systems')."""
    if catalog is None:
        return set()
    found: set[str] = set()
    # a name as written between spaces ("Hyper-V"), then single words and pairs of words ("power systems")
    for token in reply.split():
        found.update(catalog.platforms_by_word(token.strip(_EDGE_PUNCTUATION)))
    words = words_of(reply)
    for size in (1, 2):
        for at in range(len(words) - size + 1):
            found.update(catalog.platforms_by_word(" ".join(words[at:at + size])))
    return found


def _confirm(store: RefStore, ctx: CallContext, ref: str, *, turn_seq: int, how: str, now_ms: int,
             words: list[str] | None = None) -> ObjectRef:
    obj = store.get_object_ref(ctx, ref)
    if obj.status != "confirmed" or obj.origin.how != how:
        origin = Origin(turn_seq=turn_seq, how=how, phrase=obj.origin.phrase, from_ref=None,
                        matched_words=words or None)
        obj = obj.model_copy(update={"status": "confirmed", "verified_by": "user_pick", "verified_at": now_ms,
                                     "origin": origin})
        store.put_object_ref(ctx, obj)
    return obj


def _option_words(option: dict[str, Any]) -> list[str]:
    """What a clicked option says to the person: its label (its value when it has none). Never its ref or id, which
    nobody read."""
    said = option.get("label") or option.get("value")
    return [" ".join(said.split())] if isinstance(said, str) and said.strip() else []


def _label(option: dict[str, Any]) -> str:
    return str(option.get("label") or option.get("value") or option.get("object_ref") or option.get("id"))


def _answered(store: RefStore, ctx: CallContext, record: QuestionRecord, *, turn_seq: int,
              answer: AnswerToQuestion) -> None:
    store.put_question(ctx, record.model_copy(update={"state": "answered", "answered_turn_seq": turn_seq,
                                                      "answer": answer}))


def resolve_answer(*, store: RefStore, durable: Store, ctx: CallContext, turn_seq: int, request: AskRequest,
                   catalog: Catalog | None, now_ms: int) -> Resolution:
    """Resolve a click or a typed answer to the assistant's question; writes go to `store` (the turn's buffer)."""
    if request.answer_to is not None:
        return _explicit(store, ctx, turn_seq, request, catalog, now_ms)
    if request.message:
        return _typed(store, durable, ctx, turn_seq, request.message, catalog, now_ms)
    return Resolution()


def _explicit(store: RefStore, ctx: CallContext, turn_seq: int, request: AskRequest, catalog: Catalog | None,
              now_ms: int) -> Resolution:
    answer = request.answer_to
    assert answer is not None
    out = Resolution()
    try:
        record = store.get_question(ctx, answer.question_id)
    except Refusal:
        out.notes.append(f"The person answered question {answer.question_id}, which this conversation does not "
                         "hold; nothing was confirmed.")
        return out
    options = [one for one in record.claim.get("options") or [] if isinstance(one, dict)]
    if answer.option_id is not None:
        option = next((one for one in options if one.get("id") == answer.option_id), None)
        if option is None:
            out.notes.append(f"The person picked option {answer.option_id}, which question {record.question_id} "
                             "does not have.")
            out.ask_again = record
            return out
        if not option.get("object_ref") and not option.get("selection_ref"):
            out.picked = _option_words(option)
        if option.get("object_ref"):
            try:
                obj = _confirm(store, ctx, option["object_ref"], turn_seq=turn_seq, how="picked", now_ms=now_ms)
            except Refusal as exc:
                out.notes.append(f"The person picked {_label(option)}, but {option['object_ref']} is not held any "
                                 f"more ({exc.code}); nothing was confirmed.")
                return out
            _answered(store, ctx, record, turn_seq=turn_seq, answer=answer)
            out.answered = record.question_id
            out.confirmed.append(obj.ref)
            out.notes.append(f"The person picked {_label(option)} ({obj.ref}) for question {record.question_id}; "
                             f"{obj.ref} is now confirmed.")
            return out
        _answered(store, ctx, record, turn_seq=turn_seq, answer=answer)
        out.answered = record.question_id
        if option.get("selection_ref"):
            out.notes.append(f"The person picked {_label(option)} ({option['selection_ref']}) for question "
                             f"{record.question_id}.")
        elif option.get("value") == NEW_SELECTION:
            out.notes.append(_new_selection_note(record))
        else:
            out.notes.append(f"The person chose '{option.get('value')}' ({_label(option)}) for question "
                             f"{record.question_id} ({record.claim.get('why')}).")
        return out
    reply = answer.free_text or request.message
    if not _object_options(record):
        return _typed_value(store, ctx, turn_seq, record, answer, reply, out)
    candidates = _held(store, ctx, _object_options(record))
    chosen, words = confirm_by_words(reply, candidates, catalog, _option_terms(record, candidates))
    if chosen is None:
        out.notes.append(f"The typed answer to question {record.question_id} named none or several of its options; "
                         "nothing was confirmed.")
        out.ask_again = record
        return out
    option_id = next((one.get("id") for one in options if one.get("object_ref") == chosen.ref), None)
    _answered(store, ctx, record, turn_seq=turn_seq,
              answer=AnswerToQuestion(question_id=record.question_id, option_id=option_id,
                                      free_text=(reply or "")[:2000] or None))
    obj = _confirm(store, ctx, chosen.ref, turn_seq=turn_seq, how="corrected", now_ms=now_ms, words=words)
    out.answered = record.question_id
    out.confirmed.append(obj.ref)
    out.notes.append(f"The typed answer to question {record.question_id} named {obj.name} ({', '.join(words)}); "
                     f"{obj.ref} is now confirmed.")
    return out


def _new_selection_note(record: QuestionRecord) -> str:
    source = ", ".join((record.claim.get("source") or {}).get("result_refs") or []) or "the earlier read"
    return (f"The person confirmed a new selection for question {record.question_id}: the set {source} was read for "
            "is no longer held. Read the same request again (the same tool and arguments); the answer is a new "
            "selection, and it is said as one - never as the earlier set.")


def _typed_value(store: RefStore, ctx: CallContext, turn_seq: int, record: QuestionRecord,
                 answer: AnswerToQuestion, reply: str | None, out: Resolution) -> Resolution:
    """A typed answer to a question whose options are values: the one option its words name, else the question is
    answered in the person's words and the model reads them."""
    options = [one for one in record.claim.get("options") or [] if isinstance(one, dict)]
    words = {str(one.get("id")): [str(one[key]) for key in ("value", "label") if one.get(key)] for one in options}
    named = [one for one in options if matched_words(reply or "", words[str(one.get("id"))])]
    _answered(store, ctx, record, turn_seq=turn_seq,
              answer=AnswerToQuestion(question_id=record.question_id,
                                      option_id=named[0].get("id") if len(named) == 1 else None,
                                      free_text=(reply or "")[:2000] or None))
    out.answered = record.question_id
    if len(named) == 1 and named[0].get("value") == NEW_SELECTION:
        out.notes.append(_new_selection_note(record))
    elif len(named) == 1:
        out.notes.append(f"The typed answer to question {record.question_id} ({record.claim.get('why')}) names "
                         f"'{named[0].get('value')}' ({_label(named[0])}).")
    else:
        out.notes.append(f"The person answered question {record.question_id} ({record.claim.get('why')}) in their "
                         f"own words: {(reply or '').strip()[:500]!r}. Read them as the answer to that question.")
    return out


def _typed(store: RefStore, durable: Store, ctx: CallContext, turn_seq: int, message: str,
           catalog: Catalog | None, now_ms: int) -> Resolution:
    out = Resolution()
    open_ones = [one for one in durable.open_questions(ctx) if _object_options(one)]
    if not open_ones:
        return out
    record = max(open_ones, key=lambda one: one.turn_seq)
    candidates = _held(store, ctx, _object_options(record))
    chosen, words = confirm_by_words(message, candidates, catalog, _option_terms(record, candidates))
    if chosen is None:
        out.notes.append(f"Question {record.question_id} is still open; this message named none or several of its "
                         "options, so nothing was confirmed.")
        return out
    option_id = next((one.get("id") for one in _object_options(record) if one.get("object_ref") == chosen.ref), None)
    _answered(store, ctx, record, turn_seq=turn_seq,
              answer=AnswerToQuestion(question_id=record.question_id, option_id=option_id, free_text=message[:2000]))
    obj = _confirm(store, ctx, chosen.ref, turn_seq=turn_seq, how="corrected", now_ms=now_ms, words=words)
    out.answered = record.question_id
    out.confirmed.append(obj.ref)
    out.notes.append(f"This message answers question {record.question_id}: it names {obj.name} "
                     f"({', '.join(words)}); {obj.ref} is now confirmed.")
    return out


def _option_terms(record: QuestionRecord, candidates: list[ObjectRef]) -> dict[str, list[str]]:
    labels = {one.get("object_ref"): one.get("label") for one in _object_options(record)}
    return {obj.ref: label_terms(labels.get(obj.ref), obj) for obj in candidates}


def _held(store: RefStore, ctx: CallContext, options: list[dict[str, Any]]) -> list[ObjectRef]:
    held = []
    for option in options:
        try:
            held.append(store.get_object_ref(ctx, option["object_ref"]))
        except Refusal:
            continue
    return held


def supersede_open_questions(*, store: RefStore, durable: Store, ctx: CallContext, turn_seq: int,
                             keep: set[str]) -> list[str]:
    """Questions of earlier turns still open when a turn answers are superseded (the conversation moved on); a
    click on one of their options still resolves. Answers the questions superseded."""
    done = []
    for record in durable.open_questions(ctx):
        if record.question_id in keep or record.turn_seq >= turn_seq:
            continue
        store.put_question(ctx, record.model_copy(update={"state": "superseded"}))
        done.append(record.question_id)
    return done
