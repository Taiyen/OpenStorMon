"""The registry of tools and the one way a tool is called: Registry.call validates arguments and the answer's
envelope, turns any failure into a bounded refusal, and collects the NG calls made for the trace.
"""

from __future__ import annotations

import importlib
import json
import logging
import pkgutil
import re
import time
from contextvars import ContextVar
from dataclasses import dataclass, field
from typing import Any, Callable

from ..compose.links import caller_of, serving, tallying, tally_said
from ..core import schemas, turnlog
from ..core.asked_unit import GRAPH_TOOLS, OUTPUT_UNIT, UNIT_REFUSED, refused_unit, unit_refused
from ..core.bounds import holds_stored_marker
from ..core.envelope import ToolAnswer, ToolError, finish
from ..core.errors import (AT_ARGS, PUT_RIGHT, RETRY_WITH, SCOPE_PUT_RIGHT, HarnessError, NgError, NotInUse, Refusal,
                           RefusalBody)
from ..core.ids import refs_in
from ..core.parts import READ_AS_SENT
from ..core.period import (current_as_sent, parse_period, reading_as_sent, stop_reading_as_sent,
                               without_period_words)
from ..core.protocols import NgClient, RefStore, ToolCtx, ToolFn
from ..core.threads import NgCall
from ..core.units import conversion_from, output_unit_of, unit_refusal
from .catalog_reads import bindings

LOG = logging.getLogger("pyxbotagent.tools")
ENVELOPE_REF = "tool-envelope#/$defs/ToolAnswer"

#: Union args whose own parser names every accepted shape; the schema's generic message would hide it.
RICHER_PARSERS: dict[str, Callable[[Any], Any]] = {"period#/$defs/Period": parse_period}
#: A read's word that it keeps the last answer's measure: the chat's turn checks it, no tool reads it.
CARRIED = "carried"

#: The notes left for the answer of the tool call under way (say_in_answer); None outside a call.
_SAID: ContextVar[list[str] | None] = ContextVar("pyxbotagent_said_in_answer", default=None)


def say_in_answer(note: str) -> None:
    """Adds a note to the current tool call's answer (deduped); does nothing outside a tool call."""
    held = _SAID.get()
    if held is not None and note not in held:
        held.append(note)


@dataclass(frozen=True)
class ToolSpec:
    name: str
    fn: ToolFn
    input_ref: str
    extras_ref: str | None
    stage: str | None


@dataclass
class ToolOutcome:
    """One finished tool call: its answer or refusal, NG calls made, timing and refs - everything the trace needs."""

    tool: str
    answer: ToolAnswer | None
    refusal: RefusalBody | None
    ng_calls: list[NgCall] = field(default_factory=list)
    ms: int = 0
    refs_in: list[str] = field(default_factory=list)

    @property
    def ok(self) -> bool:
        return self.answer is not None

    @property
    def refusal_code(self) -> str | None:
        return self.refusal.code if self.refusal is not None else None

    @property
    def answer_bytes(self) -> int:
        return self.answer.bytes if self.answer is not None else 0

    def refs_out(self) -> list[str]:
        return self.answer.refs_out.ids() if self.answer is not None else []

    def to_json(self) -> dict[str, Any]:
        """What the caller (the model, an MCP client) receives: the answer, or {contract, tool, error}."""
        if self.answer is not None:
            return self.answer.to_json()
        assert self.refusal is not None
        return ToolError(tool=self.tool, error=self.refusal).to_json()


def outcome_said(outcome: ToolOutcome) -> str:
    """What came of a tool call, for the turn's log line: refusal code and message, or what the answer holds."""
    ng = f", {len(outcome.ng_calls)} NG call(s)" if outcome.ng_calls else ""
    if outcome.refusal is not None:
        return f"refused {outcome.refusal.code} ({outcome.ms} ms{ng}): {outcome.refusal.message}"
    answer = outcome.answer
    assert answer is not None
    parts = [f"ok ({outcome.ms} ms{ng})"]
    if answer.rows:
        parts.append(f"rows {len(answer.rows)}")
    if outcome.refs_out():
        parts.append(f"refs {' '.join(outcome.refs_out())}")
    if answer.empty is not None:
        parts.append(f"empty: {answer.empty.statement}")
    elif answer.page is not None:
        parts.append(f"shows: {answer.page.shows}")
    if answer.summary:
        parts.append(f"summary {turnlog.compact(answer.summary)}")
    if answer.notes:
        parts.append(f"{len(answer.notes)} note(s): {answer.notes[0]}")
    return "; ".join(parts)


def _take_calls(ng: NgClient | None) -> list[NgCall]:
    if ng is None:
        return []
    return list(ng.take_calls())


class Registry:
    def __init__(self) -> None:
        self._tools: dict[str, ToolSpec] = {}

    def tool(self, name: str, *, input_ref: str | None = None) -> Callable[[ToolFn], ToolFn]:
        """Registers a tool under `name`, checked against tools.json (or `input_ref` if given)."""
        signatures = schemas.tool_signatures()
        if input_ref is None and name not in signatures:
            raise ValueError(f"{name!r} has no signature in tools.json")

        def register(fn: ToolFn) -> ToolFn:
            if name in self._tools:
                raise ValueError(f"tool {name!r} is registered twice ({self._tools[name].fn.__module__} and "
                                 f"{fn.__module__})")
            self._tools[name] = ToolSpec(
                name=name, fn=fn, input_ref=input_ref or schemas.tool_input_ref(name),
                extras_ref=schemas.tool_extras_ref(name) if name in signatures else None,
                stage=signatures.get(name, {}).get("x-stage"),
            )
            return fn

        return register

    def names(self) -> list[str]:
        return sorted(self._tools)

    def get(self, name: str) -> ToolSpec | None:
        return self._tools.get(name)

    def __contains__(self, name: object) -> bool:
        return name in self._tools

    def input_schema(self, name: str) -> dict[str, Any]:
        """The tool's input schema as one self-contained document (for a model provider or an MCP client)."""
        spec = self._tools.get(name)
        if spec is None:
            raise KeyError(name)
        return schemas.inline(spec.input_ref)

    def call(self, name: str, tctx: ToolCtx, store: RefStore, ng: NgClient | None, args: Any) -> ToolOutcome:
        started = time.monotonic()
        _take_calls(ng)  # whatever came before this call belongs to no tool
        answer: ToolAnswer | None = None
        refusal: RefusalBody | None = None
        # every page NG answers inside the call is kept before the tool reads its rows, and its links are the caller's
        with tallying() as links, serving(ng, caller_of(tctx.call)) as kept:
            try:
                answer = self._run(name, tctx, store, kept, args)
            except NotInUse as exc:
                answer = _not_in_use(name, tctx, store, args, exc)
                if answer is None:
                    refusal = exc.body(tool=name)
            except Refusal as exc:
                _put_right(exc, self._tools.get(name), args)
                _measure_never_offered(exc, args)
                refusal = exc.body(tool=name)
        said = tally_said(links)
        if said:
            LOG.info("tool %s %s", name, said)
        outcome = ToolOutcome(tool=name, answer=answer, refusal=refusal, ng_calls=_take_calls(ng),
                              ms=int((time.monotonic() - started) * 1000),
                              refs_in=refs_in(args) if isinstance(args, dict) else [])
        turnlog.tool_called(name, args, outcome_said(outcome))
        return outcome

    def _run(self, name: str, tctx: ToolCtx, store: RefStore, ng: NgClient | None, args: Any) -> ToolAnswer:
        spec = self._tools.get(name)
        if spec is None:
            raise Refusal("unknown_tool", f"{name!r} is not a tool of this service.", detail={"tools": self.names()})
        if not isinstance(args, dict):
            raise Refusal("malformed_request", f"The arguments of {name} are one JSON object.")
        if any(_names_nothing(value) for value in args.values()):
            # an empty subject names nothing, so it is left out where the tool allows that
            subjects = {key for def_ref in ("tools#/$defs/SubjectArg", "tools#/$defs/AreaSubjectArg")
                        for key in schemas.fields_using(spec.input_ref, def_ref)}
            bare = {key: value for key, value in args.items() if key not in subjects or not _names_nothing(value)}
            if bare != args and schemas.is_valid(bare, spec.input_ref):
                args = bare
        problems = schemas.errors(args, spec.input_ref)
        if problems and (unwrapped := _as_meant(args, spec.input_ref)) is not None:
            args, problems = unwrapped, []
        if problems:
            raise _malformed(name, spec.input_ref, args, problems)
        early = _measure_refused(store, tctx, name, args) if args.get(OUTPUT_UNIT) else None
        if early is not None:
            raise early
        said: list[str] = []
        token = _SAID.set(said)
        # a caller that checked the call first (the turn's window) collects what it was read through itself
        own = current_as_sent() is None
        held, sent_token = reading_as_sent() if own else (None, None)
        try:
            # the person's words for a period are the turn's to read, never the tool's
            answer = spec.fn(tctx, store, ng, without_period_words(  # type: ignore[arg-type]
                {key: value for key, value in args.items() if key != CARRIED}))
        except (Refusal, HarnessError):
            raise
        except NgError as exc:
            raise exc.refusal() from exc
        except Exception as exc:  # noqa: BLE001 - a failing tool answers a refusal, never a crash of the turn
            LOG.exception("tool %s failed", name)
            raise Refusal("internal_error", f"The tool {name} failed ({type(exc).__name__}); no answer was read "
                                            "from it.") from exc
        finally:
            _SAID.reset(token)
            if sent_token is not None:
                stop_reading_as_sent(sent_token)
        if held and isinstance(answer, ToolAnswer):
            say_read_as_sent(store, tctx, answer, held)
        if not isinstance(answer, ToolAnswer):
            raise Refusal("internal_error", f"The tool {name} answered something other than a tool answer.")
        if answer.tool != name:
            raise Refusal("internal_error", f"The tool {name} answered under the name {answer.tool}.")
        for note in said:
            if note not in answer.notes:
                answer.notes.append(note)
        try:
            answer = finish(answer)
        except ValueError as exc:
            raise Refusal("internal_error", str(exc)) from exc
        problems = schemas.errors(answer.to_json(), ENVELOPE_REF)
        if not problems and spec.extras_ref and not holds_stored_marker(answer.extras):
            problems = [f"extras/{problem}" for problem in schemas.errors(answer.extras, spec.extras_ref)]
        if problems:
            LOG.error("the answer of tool %s broke its contract: %s", name, problems[:3])
            raise Refusal("internal_error", f"The answer of {name} broke its contract: {problems[0]}",
                          detail={"errors": problems})
        refused = _unit_refused(store, tctx, answer) if args.get(OUTPUT_UNIT) else None
        if refused is not None:
            raise refused
        return answer


def _measure_refused(store: RefStore, tctx: ToolCtx, name: str, args: dict[str, Any]) -> Refusal | None:
    """A unit asked of one metric whose own unit it does not convert, refused before NG is read."""
    output = output_unit_of(args.get(OUTPUT_UNIT))
    if output is None or name in GRAPH_TOOLS or not isinstance(args.get("measure_ref"), str):
        return None
    try:
        measure = store.get_measure_ref(tctx.call, args["measure_ref"])
    except Refusal:
        return None
    if not measure.key or not measure.unit or conversion_from(measure.unit, output) is not None:
        return None
    # the catalogue may read the metric in another unit than NG declares; the read decides then
    if any(one.unit_fix for one in bindings(tctx, measure.grain.platform, measure.grain.kind, measure.key, "metric")):
        return None
    return refused_unit(unit_refusal(measure.label, measure.unit, output), args[OUTPUT_UNIT])


def _unit_refused(store: RefStore, tctx: ToolCtx, answer: ToolAnswer) -> Refusal | None:
    """A unit asked of a read none of whose numbers it converts (core.asked_unit.unit_refused); the stored read is
    marked, so no later question takes its unit as the conversation's."""
    ref = answer.refs_out.result_ref if answer.refs_out is not None else None
    try:
        result = store.get_result(tctx.call, ref) if ref else None
        if result is None:
            return None
        data = store.read_result_data(tctx.call, ref)
        measures = list(result.subject.measure_refs or [])
        label = store.get_measure_ref(tctx.call, measures[0]).label if len(measures) == 1 else None
    except Refusal:
        return None
    rows = data.get("rows") if isinstance(data, dict) else data
    refused = unit_refused(result, result.columns or [], label, rows if isinstance(rows, list) else [])
    if refused is not None:
        result.summary[UNIT_REFUSED] = refused.message
        store.put_result(tctx.call, result, data)
    return refused


def say_read_as_sent(store: RefStore, tctx: ToolCtx, answer: ToolAnswer, held: list[tuple[str, str]]) -> None:
    """What a read was read through as sent goes beside its answer and its stored result, shown as assumed."""
    def merged(summary: dict[str, Any]) -> None:
        said = [one for one in str(summary.get(READ_AS_SENT) or "").split("; ") if one]
        words = "; ".join(dict.fromkeys(said + [one for _why, one in held if one]))
        if words:
            summary[READ_AS_SENT] = words
        summary[READ_AS_SENT_WHY] = sorted(set(summary.get(READ_AS_SENT_WHY) or []) | {why for why, _said in held})

    merged(answer.summary)
    ref = answer.refs_out.result_ref if answer.refs_out is not None else None
    if not ref:
        return
    try:
        result = store.get_result(tctx.call, ref)
        merged(result.summary)
        store.put_result(tctx.call, result, store.read_result_data(tctx.call, ref))
    except Refusal:
        return


#: Summary key of the gates a read was passed through as sent (the turn asks for the declared request after them).
READ_AS_SENT_WHY = "read_as_sent_why"


def _names_nothing(value: Any) -> bool:
    """A subject of only empty objects names no set, so it means the same as leaving the subject out."""
    return isinstance(value, dict) and all(_names_nothing(one) for one in value.values())


def _richer_parser(input_ref: str, key: str) -> Callable[[Any], Any] | None:
    for def_ref, parse in RICHER_PARSERS.items():
        if key in schemas.fields_using(input_ref, def_ref):
            return parse
    return None


def _bare_refs(value: Any) -> Any:
    """Every {"ref": "m_4"} inside a list written as the ref it holds ("m_4")."""
    if isinstance(value, list):
        return [one["ref"] if isinstance(one, dict) and set(one) == {"ref"} and isinstance(one["ref"], str)
                else _bare_refs(one) for one in value]
    if isinstance(value, dict):
        return {key: _bare_refs(one) for key, one in value.items()}
    return value


def _as_meant(args: dict[str, Any], ref: str) -> dict[str, Any] | None:
    """A call the schema refuses only for how it wrote what it meant is read as meant, when that alone makes it valid:
    refs written as {"ref": ...} objects in a list ('columns: [[{"ref": "m_4"}, {"ref": "m_5"}]]'), a list argument
    sent inside one more list, one word sent as an object of it or in braces ('values: {"last": true}'), or these
    together."""
    bare = _bare_refs(args)
    if bare != args and schemas.is_valid(bare, ref):
        return bare
    for one in ((args, bare) if bare != args else (args,)):
        unwrapped = _one_level_too_deep(one, ref)
        if unwrapped is not None:
            return unwrapped
        worded = _words_as_meant(one, ref)
        if worded is not None:
            return worded
        marked = _markup_as_meant(one, ref)
        if marked is not None:
            return marked
    return None


#: One parameter of the markup a model sometimes writes inside a string argument.
_MARKUP_TAG = re.compile(r'<parameter name="([A-Za-z_][A-Za-z0-9_]*)">')
_MARKUP_CLOSED = re.compile(r'<parameter name="([A-Za-z_][A-Za-z0-9_]*)">(.*?)</parameter>', re.S)


def _markup_plain(text: str) -> Any:
    """A value inside the markup as the model meant it: a number, a list or a flag when it spells one, else words."""
    held = text.strip()
    try:
        return json.loads(held)
    except ValueError:
        return held


def _markup_value(text: str) -> Any:
    """'<parameter name="scope"><parameter name="kind">pool' read as {"scope": {"kind": "pool"}}; parameters each
    closed with </parameter> read as one object of them; None when the text holds no such markup."""
    if '<parameter name="' not in text:
        return None
    if "</parameter>" in text:
        pairs = _MARKUP_CLOSED.findall(text)
        if not pairs:
            return None
        out: dict[str, Any] = {}
        for name, inner in pairs:
            nested = _markup_value(inner)
            out[name] = nested if nested is not None else _markup_plain(inner)
        return out
    value: Any = _markup_plain(_MARKUP_TAG.split(text)[-1])
    for name in reversed(_MARKUP_TAG.findall(text)):
        value = {name: value}
    return value


def _markup_as_meant(args: dict[str, Any], ref: str) -> dict[str, Any] | None:
    """An argument the schema refuses that the model wrote as a string of <parameter name="..."> markup is read as
    the object it spells, when that alone makes the call valid (4 Oct: a capacity_forecast subject sent five times as
    such a string). The model's call is read, never the person's sentence."""
    failing = {where.split("/", 1)[0] for where, _ in schemas.failures(args, ref, limit=100)}
    fixed = dict(args)
    for key in failing:
        value = args.get(key)
        parsed = _markup_value(value) if isinstance(value, str) else None
        if isinstance(parsed, dict) and set(parsed) == {key}:
            parsed = parsed[key]  # the argument's own name written around its value
        if parsed is not None:
            fixed[key] = parsed
    return fixed if fixed != args and schemas.is_valid(fixed, ref) else None


def _words_as_meant(args: dict[str, Any], ref: str) -> dict[str, Any] | None:
    """An argument the schema refuses that was sent as an object of one key ({"last": true}) or as a word in braces
    or quotes ('{"last"}') is read as that word, when that alone makes the call valid."""
    failing = {where.split("/", 1)[0] for where, _ in schemas.failures(args, ref, limit=100)}
    fixed = dict(args)
    for key in failing:
        value = args.get(key)
        word = None
        if isinstance(value, dict) and len(value) == 1:
            word = next(iter(value))
        elif isinstance(value, str) and value.strip("{}[]\"' ") != value:
            word = value.strip("{}[]\"' ")
        if word:
            fixed[key] = word
    return fixed if fixed != args and schemas.is_valid(fixed, ref) else None


def _one_level_too_deep(args: dict[str, Any], ref: str) -> dict[str, Any] | None:
    """A list argument sent inside one more list is read as meant, when that alone makes the call valid."""
    for key, value in args.items():
        if isinstance(value, list) and len(value) == 1 and isinstance(value[0], list) and value[0]:
            fixed = {**args, key: value[0]}
            if schemas.is_valid(fixed, ref):
                return fixed
    return None


#: The listing tools that apply conditions, by the subject a refused call named its objects with.
_FILTERING_READS = {"scope": "list_objects", "selection_ref": "narrow_selection"}


def _filtered_first(name: str, input_ref: str, args: dict[str, Any], problems: list[str]) -> Refusal | None:
    """A read sent with conditions it does not take is valid without them: the listing that applies the conditions
    comes first, then the read over the set it answers. Never the read alone, which would answer every object."""
    if "conditions" not in args or "conditions" in (schemas.inline(input_ref).get("properties") or {}):
        return None
    rest = {key: value for key, value in args.items() if key != "conditions"}
    subject = rest.get("subject") if isinstance(rest.get("subject"), dict) else {}
    held = next((key for key in _FILTERING_READS if key in subject), None)
    if held is None or not schemas.is_valid(rest, input_ref):
        return None
    tool_name = _FILTERING_READS[held]
    first = ({"scope": subject["scope"], "conditions": args["conditions"]} if held == "scope"
             else {"selection_ref": subject["selection_ref"], "conditions": args["conditions"]})
    return Refusal("malformed_request", f"{name} takes no conditions: the objects that meet them are listed first "
                                        f"({tool_name}), then read.",
                   detail={"errors": problems, "next_reads": [{"tool": tool_name, "arguments": first}]},
                   next_step=f"Send {tool_name} with these conditions (detail.next_reads); then send this {name} "
                             "call without conditions, with subject {selection_ref: the s_ ref it answers}.")


def _malformed(name: str, input_ref: str, args: dict[str, Any], problems: list[str]) -> Refusal:
    """Every failing arg with a richer parser is told in its words, whatever jsonschema ranks first."""
    filtered = _filtered_first(name, input_ref, args, problems)
    if filtered is not None:
        return filtered
    found = schemas.failures(args, input_ref, limit=100)
    richer: list[tuple[str, Refusal]] = []
    for key in dict.fromkeys(where.split("/", 1)[0] for where, _ in found):
        parse = _richer_parser(input_ref, key)
        if parse is None or key not in args:
            continue
        try:
            parse(args[key])
        except Refusal as exc:
            richer.append((key, exc))
    if richer:
        keys = [key for key, _ in richer]
        others = [f"{where}: {message}" for where, message in found if where.split("/", 1)[0] not in keys]
        also = f" Also {others[0]}" if others else ""
        told = [f"{key}: {said}" for key, exc in richer
                for said in (exc.detail.get("errors", []) if isinstance(exc.detail, dict) else [])]
        return Refusal(richer[0][1].code, f"The arguments of {name} do not match its signature at "
                                          f"{' and '.join(keys)}: {' '.join(exc.message for _, exc in richer)}"
                                          f"{also}",
                       detail={"errors": told + problems, AT_ARGS: schemas.wrong_args(args, input_ref)})
    told = [f"{where}: {message}" for where, message in schemas.telling(args, input_ref, limit=2)] or problems[:1]
    key = told[0].split(":", 1)[0].split("/", 1)[0]
    shape = schemas.accepted_shape(input_ref, key) if key in args else None
    message = f"The arguments of {name} do not match its signature: {told[0]}."
    if len(told) > 1:
        message += f" Also {told[1]}."
    if shape:
        message += f" {key} takes {'one of ' if ' | ' in shape else ''}{shape} ('?' may be left out)."
    detail: dict[str, Any] = {"errors": problems, AT_ARGS: schemas.wrong_args(args, input_ref)}
    retry = schemas.lifted(args, input_ref)
    if retry is not None:
        detail[RETRY_WITH] = retry
    return Refusal("malformed_request", message, detail=detail)


def _not_in_use(name: str, tctx: ToolCtx, store: RefStore, args: Any, exc: NotInUse) -> ToolAnswer | None:
    """A class or platform nothing of is monitored here, as the empty answer of a tool that can say an absence
    (its own extras are not built for it); None for any other tool, which refuses with the statement."""
    if "absence" not in (schemas.tool_signatures().get(name) or {}).get("x-claims", []) or not isinstance(args, dict):
        return None
    from .identity import not_in_use_answer  # the identity tools register into this module

    try:
        answer = finish(not_in_use_answer(tctx, store, tool_name=name, args=args, exc=exc))
    except (ValueError, Refusal) as failed:
        LOG.error("the empty answer of %s for a class or platform not in use failed: %s", name, failed)
        return None
    problems = schemas.errors(answer.to_json(), ENVELOPE_REF)
    if problems:
        LOG.error("the empty answer of %s for a class or platform not in use broke its contract: %s", name,
                  problems[:3])
        return None
    return answer


def _changed(held: dict[str, Any], changes: dict[str, Any]) -> dict[str, Any]:
    return {key: value for key, value in {**held, **changes}.items() if value is not None}


def _put_right(exc: Refusal, spec: ToolSpec | None, args: Any) -> None:
    """A tool's changes to its own call (PUT_RIGHT) or to its scope's words (SCOPE_PUT_RIGHT) become the whole call
    put right (RETRY_WITH), kept only when that call is valid."""
    detail = exc.detail if isinstance(exc.detail, dict) else None
    if detail is None:
        return
    changes, words = detail.pop(PUT_RIGHT, None), detail.pop(SCOPE_PUT_RIGHT, None)
    if spec is None or not isinstance(args, dict):
        return
    fixed = dict(args)
    if isinstance(changes, dict):
        fixed = _changed(fixed, changes)
    if isinstance(words, dict):
        subject = fixed.get("subject") if isinstance(fixed.get("subject"), dict) else None
        if isinstance(fixed.get("scope"), dict):
            fixed["scope"] = _changed(fixed["scope"], words)
        elif subject is not None and isinstance(subject.get("scope"), dict):
            fixed["subject"] = {**subject, "scope": _changed(subject["scope"], words)}
        else:
            # a call that carries its class and platform as its own args (devices, about)
            fixed = _changed(fixed, words)
    if fixed != args and schemas.is_valid(fixed, spec.input_ref):
        detail[RETRY_WITH] = fixed


#: The arguments a call names its measures in.
_MEASURE_ARGS = ("measure_ref", "measure_refs", "property_refs")


def _offer_call(args: dict[str, Any]) -> dict[str, Any] | None:
    """The capabilities call that offers the measures of what a call reads: its scope or its first object."""
    subject = args.get("subject") if isinstance(args.get("subject"), dict) else {}
    if isinstance(subject.get("scope") or args.get("scope"), dict):
        return {"scope": subject.get("scope") or args.get("scope")}
    objects = [subject.get("object_ref")] if subject.get("object_ref") else list(subject.get("object_refs") or [])
    if objects and isinstance(objects[0], str):
        return {"object_ref": objects[0]}
    parent = args.get("parent") if isinstance(args.get("parent"), dict) else {}
    if isinstance(args.get("child_kind"), str) and isinstance(parent.get("object_ref"), str):
        return {"scope": {"kind": args["child_kind"], "container_ref": parent["object_ref"]}}
    return None


def _measure_never_offered(exc: Refusal, args: Any) -> None:
    """A measure ref the thread does not hold (m_1 sent before any offer made one) is answered with the call that
    offers the measures of what the call reads; refs of earlier turns of the thread stay held and never come here."""
    if exc.code != "unknown_ref" or not isinstance(args, dict):
        return
    named = [one for key in _MEASURE_ARGS for one in (args.get(key) if isinstance(args.get(key), list)
                                                     else [args.get(key)]) if isinstance(one, str)]
    ref = next((one for one in named if exc.message.startswith(f"{one} ")), None)
    if ref is None:
        return
    call = _offer_call(args)
    detail = exc.detail if isinstance(exc.detail, dict) else {}
    if call is not None:
        detail["next_reads"] = [{"tool": "capabilities", "arguments": call}]
    detail["next_step"] = (f"{ref} was never offered in this conversation: measure refs come from capabilities. "
                           + ("Send capabilities as detail.next_reads gives it and read with a ref it offers."
                              if call is not None else "Read capabilities for the objects asked first."))
    exc.detail = detail


def load_tool_modules(package: str = "pyxbotagent.tools") -> list[str]:
    """Imports every tool module (running @tool decorators) and calls any module-level register(), idempotently."""
    root = importlib.import_module(package)
    loaded: list[str] = []
    for info in pkgutil.iter_modules(root.__path__):
        if info.name == "registry" or info.name.startswith("_"):
            continue
        module = importlib.import_module(f"{package}.{info.name}")
        switch_on = getattr(module, "register", None)
        if callable(switch_on):
            switch_on()
        loaded.append(info.name)
    return loaded


#: The registry the service uses; tool modules register into it with @tool.
REGISTRY = Registry()
tool = REGISTRY.tool
call_tool = REGISTRY.call
