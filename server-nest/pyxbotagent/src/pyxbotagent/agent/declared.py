"""The question card of a turn, declared before anything is read (opt-in: Config.declare_first).

With the switch on, the first model request of a turn names declare_question, and the model restates the person's
question as a card in their own words before any tool answers: the card is then the question the answer is checked
against (compose.declared), where compose_answer's asked, written after reading, restates what was read. Here the
tool is offered, a card is admitted or refused and kept on the turn across both of its rounds, and the covers each
claim draft names (the card's measure ids it answers) are lifted off the drafts for the check. With the switch off
nothing here runs and no request changes."""

from __future__ import annotations

import copy
import json
from dataclasses import dataclass, field
from typing import Any

from ..compose.declared import CARD_ITEMS, Declared, Drafted
from ..core import schemas
from . import compact_prompt
from .prompt import (COMPOSE_TOOL, DECLARE_PURPOSE, _nullable_types, _shared_properties, provider_parameters,
                     without_refused_keywords)

DECLARE_TOOL = "declare_question"
#: The card, as the model sends it (schema/tools.json).
CARD_REF = f"{schemas.TOOLS_ID}#/$defs/QuestionCard"
#: The covers of one claim draft, offered on compose_answer's drafts while the card is.
COVERS_REF = f"{schemas.TOOLS_ID}#/$defs/Covers"
#: How many problems of one card a refusal names.
MAX_CARD_PROBLEMS = 12
#: Derived operations of two operands: b is a measure id or a number.
TWO_OPERANDS = frozenset({"percent_of", "ratio", "difference", "sum"})
#: The card items the answer is held to when the card holds them (the order of the ack).
HELD_ITEMS = ("order", "window", "compare_window", "derived", "filter", "group_by")

REFUSED_INVALID = ("The question card does not match its schema; send declare_question again with every problem in "
                   "detail.errors put right.")
REFUSED_AFTER_READ = ("The question card is declared before reading: after a read it stays as declared. Answer it, or "
                      "say in the answer what of it cannot be given.")
#: What the model reads when its card is kept.
KEPT_NEXT_STEP = ("Read what the card asks. Each compose_answer claim draft names in covers the card's measure ids it "
                  "answers; an unavailable draft names in covers what it says cannot be given.")
#: The trace line of a first request that named declare_question.
ASKED_FIRST = "question card asked first by name"


def _said(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False)


#: The fields of the card's subject, and of its relation, a model sometimes writes beside the subject.
SUBJECT_FIELDS = ("kind_words", "platform_words", "class_words", "names", "relation", "previous")
RELATION_FIELDS = ("anchor", "as")
#: How many cards a turn may have refused before it goes on without one.
CARD_TRIES = 2
GONE_ON_WITHOUT = ("No question card is kept for this turn, and none is asked again: do not send declare_question "
                   "again; read what the question needs and answer it.")


def card_as_meant(card: Any) -> Any:
    """A card written almost right, read as meant before its schema is checked (4 Oct: Haiku wrote the subject as
    '<parameter name="kind_words">mtrees' and put relation beside it): parameter markup read as the object it spells,
    the subject's fields sent beside it moved into it (the relation's anchor and as into its relation), a subject
    sent as words read as the words of its kind, and a card without measures (a count) given none. The model's call
    is read, never the person's sentence; anything else stays as sent for the schema to judge."""
    from ..tools.registry import _markup_value  # the loop's tools load after this module

    if not isinstance(card, dict):
        return card
    fixed: dict[str, Any] = {}
    for key, value in card.items():
        parsed = _markup_value(value) if isinstance(value, str) else None
        fixed[key] = parsed if parsed is not None else value
    subject = fixed.get("subject")
    if isinstance(subject, str):
        subject = {"kind_words": subject}
    subject = dict(subject) if isinstance(subject, dict) else {}
    for key in SUBJECT_FIELDS:
        if key in fixed and key not in subject:
            subject[key] = fixed.pop(key)
    relation = subject.get("relation")
    if isinstance(relation, str):
        relation = {"anchor": relation}
    if isinstance(relation, dict) or any(key in fixed for key in RELATION_FIELDS):
        relation = dict(relation or {})
        for key in RELATION_FIELDS:
            if key in fixed and key not in relation:
                relation[key] = fixed.pop(key)
        subject["relation"] = relation
    fixed["subject"] = subject
    fixed.setdefault("measures", [])
    # an unclear note that names no item of the card holds nothing open: left out, the check stays as strict
    ids = {str(one.get("id")) for one in fixed["measures"] if isinstance(one, dict)}
    if isinstance(fixed.get("unclear"), list):
        fixed["unclear"] = [one for one in fixed["unclear"] if not isinstance(one, dict)
                            or one.get("item") in CARD_ITEMS or one.get("item") in ids]
    return fixed


def card_problems(card: Any) -> list[str]:
    """What is wrong with a card, as "where: what": its schema, then what its fields point at - each measure id given
    once, derived, order and filter naming the card's own measures, unclear naming an item of the card."""
    problems = schemas.errors(card, CARD_REF, limit=MAX_CARD_PROBLEMS)
    if problems or not isinstance(card, dict):
        return problems
    ids = [str(one["id"]) for one in card.get("measures") or []]
    known = set(ids)
    listed = ", ".join(ids) or "none"
    found = [f"measures: the id {_said(one)} is given to more than one measure"
             for one in sorted({one for one in ids if ids.count(one) > 1})]
    derived = card.get("derived")
    if isinstance(derived, dict):
        if derived["a"] not in known:
            found.append(f"derived/a: {_said(derived['a'])} is no measure id of the card ({listed})")
        operand = derived.get("b")
        if isinstance(operand, str) and operand not in known:
            found.append(f"derived/b: {_said(operand)} is no measure id of the card ({listed}) and no number")
        if derived["op"] in TWO_OPERANDS and operand is None:
            found.append(f"derived/b: {derived['op']} needs b, a measure id of the card or a number")
    order = card.get("order")
    if isinstance(order, dict):
        if order["by"] == "derived" and not isinstance(derived, dict):
            found.append("order/by: derived, and the card derives nothing")
        elif order["by"] != "derived" and order["by"] not in known:
            found.append(f"order/by: {_said(order['by'])} is no measure id of the card ({listed}) and not derived")
    for index, one in enumerate(card.get("filter") or []):
        if one["on"] == "derived" and not isinstance(derived, dict):
            found.append(f"filter/{index}/on: derived, and the card derives nothing")
    for index, one in enumerate(card.get("unclear") or []):
        if one["item"] not in known and one["item"] not in CARD_ITEMS:
            found.append(f"unclear/{index}/item: {_said(one['item'])} is no item of the card: "
                         f"{', '.join(CARD_ITEMS)}, or a measure id ({listed})")
    return found[:MAX_CARD_PROBLEMS]


def held_to(card: dict[str, Any]) -> list[str]:
    """What an answer to the card is held to, in the card's own field names, for the model's ack."""
    unclear = {str(one.get("item")) for one in card.get("unclear") or [] if isinstance(one, dict)}
    held = [f"form {card['form']}"] if "form" not in unclear else []
    held += [f"measure {one['id']}" for one in card.get("measures") or [] if one["id"] not in unclear]
    for item in HELD_ITEMS:
        given = card.get(item)
        if item == "window":
            given = (given or {}).get("words") if isinstance(given, dict) else None
        if given not in (None, "", [], {}) and item not in unclear:
            held.append(item)
    return held


def kept_answer(card: dict[str, Any]) -> str:
    """The tool answer of a kept card: what the answer is held to, and how its drafts say what they answer."""
    return json.dumps({"tool": DECLARE_TOOL, "summary": {"card": "kept", "held_to": held_to(card)},
                       "next_step": KEPT_NEXT_STEP}, ensure_ascii=False)


def _provider(schema: dict[str, Any], profile: str) -> dict[str, Any]:
    """A schema as tool_schemas makes one acceptable to the provider."""
    parameters, _condition = provider_parameters(_shared_properties(schema))
    parameters = without_refused_keywords(_nullable_types(parameters))
    return compact_prompt.parameters(parameters) if profile == compact_prompt.PROFILE else parameters


def declare_tool(profile: str = "full") -> dict[str, Any]:
    """The ToolSchema of declare_question; its description is the tool's, said once."""
    schema = {key: value for key, value in schemas.inline(CARD_REF).items() if key != "description"}
    return {"name": DECLARE_TOOL, "description": DECLARE_PURPOSE, "parameters": _provider(schema, profile)}


def _with_covers(tool: dict[str, Any], profile: str) -> dict[str, Any]:
    """compose_answer with covers on each claim draft (taken off again before the drafts are checked)."""
    parameters = copy.deepcopy(tool["parameters"])
    items = ((parameters.get("properties") or {}).get("claims") or {}).get("items")
    if isinstance(items, dict) and isinstance(items.get("properties"), dict):
        items["properties"]["covers"] = _provider(schemas.inline(COVERS_REF), profile)
    return {**tool, "parameters": parameters}


def offered(tools: list[dict[str, Any]], *, profile: str = "full") -> list[dict[str, Any]]:
    """The tools of a turn with the question card: declare_question right before compose_answer, whose drafts take
    covers; every other tool as it was."""
    out: list[dict[str, Any]] = []
    for tool in tools:
        if tool["name"] == COMPOSE_TOOL:
            out += [declare_tool(profile), _with_covers(tool, profile)]
        else:
            out.append(tool)
    return out


@dataclass
class Declaration:
    """The question card of one turn and what the drafts of its answer said they cover, held across both rounds of
    the turn (the loop and the round that puts the drafts right)."""

    card: dict[str, Any] | None = None
    #: A read ran in this turn: from then on the card stays as declared.
    locked: bool = False
    #: Cards of this turn refused so far; after CARD_TRIES the turn goes on without one.
    refused: int = 0
    #: Each composed draft of the turn with the card ids it covers, in order, over both rounds.
    drafted: list[Drafted] = field(default_factory=list)

    def declare(self, card: Any) -> tuple[str, list[str]] | None:
        """Keep the card (read as meant), replacing an earlier one while nothing was read; else why not, with its
        problems. After CARD_TRIES refused cards the turn goes on without one, and says so."""
        if self.locked:
            return REFUSED_AFTER_READ, []
        if self.refused >= CARD_TRIES:
            return GONE_ON_WITHOUT, []
        meant = card_as_meant(card)
        problems = card_problems(meant)
        if problems:
            self.refused += 1
            return (GONE_ON_WITHOUT if self.refused >= CARD_TRIES else REFUSED_INVALID), problems
        self.card = copy.deepcopy(meant)
        return None

    def lift(self, args: dict[str, Any]) -> tuple[dict[str, Any], list[frozenset[str]], list[str]]:
        """compose_answer with each draft's covers taken off (a draft is checked without them), the covers by the
        draft's position (only the card's measure ids and items), and the trace lines of covers left out."""
        drafts = args.get("claims")
        if not isinstance(drafts, list):
            return args, [], []
        known = set(CARD_ITEMS) | {str(one["id"]) for one in (self.card or {}).get("measures") or []}
        kept: list[Any] = []
        covers: list[frozenset[str]] = []
        said: list[str] = []
        for position, draft in enumerate(drafts):
            if not isinstance(draft, dict) or "covers" not in draft:
                kept.append(draft)
                covers.append(frozenset())
                continue
            kept.append({key: value for key, value in draft.items() if key != "covers"})
            named = draft["covers"] if isinstance(draft["covers"], list) else []
            own = frozenset(one for one in named if isinstance(one, str) and one in known and self.card is not None)
            covers.append(own)
            left = [one for one in named if one not in own]
            if left or not isinstance(draft["covers"], (list, type(None))):
                why = "no question card was declared" if self.card is None else "the question card holds no such id"
                said.append(f"compose_answer: the covers of draft {position + 1} ({_said(left or draft['covers'])}) "
                            f"are left out: {why}")
        return {**args, "claims": kept}, covers, said

    def composed(self, drafts: list[Any], covers: list[frozenset[str]]) -> None:
        """The drafts of an answer handed to the composer, each with the covers lifted off it."""
        for draft, own in zip(drafts, covers):
            if isinstance(draft, dict):
                refs = tuple(str(ref) for ref in draft.get("result_refs") or [] if isinstance(ref, str))
                self.drafted.append(Drafted(kind=str(draft.get("kind")), result_refs=refs, covers=own))

    def declared(self, *, programmatic: bool = False) -> Declared | None:
        """What the composer checks the answer against; None while no card was kept."""
        if self.card is None:
            return None
        return Declared(card=copy.deepcopy(self.card), drafted=tuple(self.drafted), programmatic=programmatic)


__all__ = ["ASKED_FIRST", "CARD_REF", "DECLARE_TOOL", "Declaration", "card_problems", "declare_tool", "held_to",
           "kept_answer", "offered"]
