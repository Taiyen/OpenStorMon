"""Refusals: a typed code, a sentence the person reads, and a bounded detail; an NG error becomes a refusal with the code that fits the question."""

from __future__ import annotations

from typing import Any, Iterable, Literal, get_args

from .bounds import MAX_ANSWER_BYTES, MAX_MESSAGE_CHARS, cut_text, json_bytes, json_text, shown_part
from .model import TOOLS_CONTRACT, LimitedText, XbotModel

RefusalCode = Literal[
    "malformed_request",
    "unknown_tool",
    "unknown_ref",
    "wrong_ref_kind",
    "ref_not_in_context",
    "unknown_scope_value",
    "unknown_item",
    "unknown_selection",
    "unknown_family",
    "unknown_measure",
    "ng_error",
    "ng_not_configured",
    "no_access",
    "timeout",
    "internal_error",
    "budget_exceeded",
    "result_expired",
    "selection_expired",
    "context_invalid",
    "context_expired",
    "cancelled",
    "unsupported",
    "ambiguous_subject",
    "period_required",
    "period_mismatch",
]
REFUSAL_CODES: frozenset[str] = frozenset(get_args(RefusalCode))

#: Added to a refusal whose detail had to be shortened to fit one answer.
SHORTENED_DETAIL = " The detail was shortened to fit one answer: a long list shows its first items and how many it has."
#: Room kept for the tool name when a refusal is measured before the tool is known.
_TOOL_NAME_ROOM = 64


class HarnessError(AssertionError):
    """Raised by a test double on a test setup error; never turned into a refusal, so a fixture gap fails the test."""


#: Detail key naming what the assistant can do instead (refs, tools, args); never shown to the person.
NEXT_STEP = "next_step"
#: Detail key marking that a refusal's sentence is meant for the person even though its code usually addresses the assistant.
FOR_PERSON = "for_person"
#: Detail key naming objects the question isn't about (found along the way, not the answer's subject).
NOT_THE_SUBJECT = "not_the_subject"
#: Detail key naming the top-level arguments a refusal found wrong.
AT_ARGS = "wrong_args"
#: Detail key holding the same tool's whole argument set, already put right.
RETRY_WITH = "retry_with"
#: Detail key a tool sets to changes of its top-level arguments (None drops one); the registry turns it into
#: RETRY_WITH when the result is valid.
PUT_RIGHT = "put_right"
#: The same for the words of the call's scope (args.scope, args.subject.scope, else the call's own class/platform).
SCOPE_PUT_RIGHT = "scope_put_right"


class Refusal(Exception):
    """A tool or store refusal; `message` is for the person (never a ref/id/tool), `next_step` is assistant-only guidance in detail.
    `for_person` forces the message to reach the person even for a code that normally addresses the assistant."""

    def __init__(self, code: str, message: str, *, detail: Any = None, next_step: str | None = None,
                 for_person: bool = False) -> None:
        if code not in REFUSAL_CODES:
            raise ValueError(f"{code!r} is not a refusal code")
        super().__init__(message)
        if next_step or for_person:
            if detail is not None and not isinstance(detail, dict):
                detail = {"detail": detail}
            detail = dict(detail or {})
            if next_step:
                detail[NEXT_STEP] = next_step
            if for_person:
                detail[FOR_PERSON] = True
        self.code = code
        self.message = message
        self.detail = detail

    def body(self, *, tool: str = "") -> "RefusalBody":
        return bounded_refusal(self.code, self.message, self.detail, tool=tool)

    def __repr__(self) -> str:
        return f"Refusal({self.code!r}, {self.message!r})"


class NotInUse(Refusal):
    """A class or platform NG defines that nothing of is monitored in this installation: a definite answer, not a
    wrong word. A tool that can say an absence answers it as an empty answer; any other says it to the person."""

    def __init__(self, statement: str, *, detail: Any = None) -> None:
        super().__init__("unknown_scope_value", statement, detail=detail, for_person=True)


CONVERSATION_NOT_HELD = ("This conversation is no longer held: the service keeps conversations only in memory, and "
                         "it has been restarted or let this one go after a long pause. Start a new conversation to "
                         "go on.")
#: The same for a question, or a table or chart, from before a restart in a conversation that went on since.
EARLIER_PART_NOT_HELD = ("This conversation is no longer held as far back as that answer: the service has been "
                         "restarted since. Ask again to read it anew.")


class ConversationNotHeld(Exception):
    """A chat request continuing a conversation this service no longer holds; answered before any turn starts with thread_not_found, never by silently reopening as new."""

    code = "thread_not_found"

    def __init__(self, message: str = CONVERSATION_NOT_HELD) -> None:
        super().__init__(message)
        self.message = message


#: Codes an ask with picked objects is refused with before any turn starts (request codes, not tool refusal codes).
BindingRefusalCode = Literal["invalid_binding", "binding_not_visible", "ng_error", "timeout", "ng_not_configured",
                             "no_access"]
BINDING_REFUSAL_CODES: frozenset[str] = frozenset(get_args(BindingRefusalCode))


class BindingRefused(Exception):
    """A picked object can't be taken (bad binding, not visible to the person, or NG's check failed); answered before any turn exists, with detail naming the bindings so the window can strike them out."""

    def __init__(self, code: str, message: str, *, status: int = 400, detail: Any = None) -> None:
        if code not in BINDING_REFUSAL_CODES:
            raise ValueError(f"{code!r} is not a binding refusal code")
        super().__init__(message)
        self.code = code
        self.message = message
        self.status = status
        self.detail = detail


class RefusalBody(XbotModel):
    """tool-envelope.json Refusal: what a caller receives in place of an answer."""

    code: RefusalCode
    message: LimitedText
    detail: Any = None
    contract: Literal["agent.tools/1"] = TOOLS_CONTRACT


def bounded_refusal(code: str, message: str, detail: Any = None, *, tool: str = "") -> RefusalBody:
    """A refusal bounded like an answer: `message` is cut to MAX_MESSAGE_CHARS, `detail` shortened if the whole thing wouldn't fit."""
    if code not in REFUSAL_CODES:
        raise ValueError(f"{code!r} is not a refusal code")
    text = cut_text(str(message or ""), MAX_MESSAGE_CHARS)
    name_room = max(len(tool), _TOOL_NAME_ROOM)

    def frame(said: str) -> int:
        return json_bytes({"contract": TOOLS_CONTRACT, "tool": "x" * name_room,
                           "error": {"code": code, "message": said, "detail": None, "contract": TOOLS_CONTRACT}})

    if detail is None or json_bytes(detail) <= MAX_ANSWER_BYTES - frame(text) + json_bytes(None):
        return RefusalBody(code=code, message=text, detail=detail)
    if len(text) + len(SHORTENED_DETAIL) > MAX_MESSAGE_CHARS:
        text = cut_text(text, MAX_MESSAGE_CHARS - len(SHORTENED_DETAIL))
    text += SHORTENED_DETAIL
    return RefusalBody(code=code, message=text,
                       detail=shown_part(detail, MAX_ANSWER_BYTES - frame(text) + json_bytes(None)))


#: What the person reads when NG withholds objects for access/licence; NG's own words, status and door go in detail (and the log), not the sentence.
ACCESS_NOT_CONFIRMED = "NG did not confirm that you may see every object asked about, so nothing of them is shown."
DOOR_REFUSED = "NG did not allow this read with your access rights."
NO_LICENCE = "NG has no active API licence for this technology."

NgErrorKind = Literal["status", "timeout", "connection", "incomplete", "not_json"]
NG_ERROR_KINDS: frozenset[str] = frozenset(get_args(NgErrorKind))


def _listed(values: list[str]) -> str:
    return ", ".join(values[:5]) + (" ..." if len(values) > 5 else "")


def door_of(path: str) -> str:
    """The NG path as a person reads it: leading plain-word segments only, dropping ids ('architecture/relations/<id>' -> 'architecture/relations'); the full path stays in detail."""
    words = []
    for part in str(path or "").strip("/").split("/"):
        if not part or not all(char.islower() or char == "-" for char in part):
            break
        words.append(part)
    return "/".join(words) or "the public API"


def _property_error(data: Any) -> dict[str, Any] | None:
    """Keep only NG's bounded unknown-property fields, never infer repair keys from its prose."""
    if not isinstance(data, dict):
        return None
    key, available, total = data.get("property"), data.get("available"), data.get("available_total")
    if (not isinstance(key, str) or not 0 < len(key) <= 200
            or not isinstance(available, list) or len(available) > 20
            or any(not isinstance(one, str) or not 0 < len(one) <= 200 for one in available)
            or type(total) is not int or total < len(available)):
        return None
    return {"property": key, "available": list(available), "available_total": total}


class NgError(Exception):
    """The public API refused (status set) or didn't answer (status None); `kind` says which, `body` is NG's short reply."""

    #: True for a call that was never sent because the turn had no time left for it (it still reads as a timeout).
    unsent_for_time = False

    def __init__(self, status: int | None, path: str, kind: str = "status", body: Any = None, *,
                 ms: int | None = None) -> None:
        if kind not in NG_ERROR_KINDS:
            raise ValueError(f"{kind!r} is not an NG error kind")
        said = body if isinstance(body, str) else ("" if body is None else json_text(body))
        super().__init__(f"NG {path} {'answered ' + str(status) if status else 'did not answer (' + kind + ')'}")
        self.status = status
        self.path = path
        self.kind = kind
        self.body = cut_text(said, 300)
        self.ms = ms

    def refusal(self, *, asked_ids: Iterable[str] = (), asked_names: Iterable[str] = (),
                within: str | None = None) -> Refusal:
        """What this error means for the question: 403 on a known id means lost access, 404 (or empty result) means the object is gone; a 404 within a scope only means nothing in that scope wears the name, not that it doesn't exist anywhere."""
        ids = [str(one) for one in asked_ids if str(one or "").strip()]
        names = [str(one) for one in asked_names if str(one or "").strip()]
        detail = {"status": self.status, "path": self.path, "kind": self.kind}
        if self.kind == "timeout":
            said = (f"The turn had no time left to ask the public API on {door_of(self.path)}."
                    if self.unsent_for_time else f"The public API did not answer on {door_of(self.path)} in time.")
            return Refusal("timeout", said, detail=detail)
        if self.status is None:
            return Refusal("ng_error", f"The public API did not answer on {door_of(self.path)} ({self.kind}).",
                           detail=detail)
        gone = self.status == 404 or (self.status == 400 and "no items found" in self.body.lower())
        # the ids go in the detail: the sentence is read by the person, who knows the objects by their names; a
        # container asked beside names is checked with a 403, so a 404 there is a name that matched nothing
        if ids and gone and not (names and self.status == 404):
            return Refusal("unknown_item", "The installation no longer holds one of the asked objects.",
                           detail={**detail, "asked_ids": ids[:50]})
        if names and self.status == 404 and within:
            return Refusal("unknown_item", f"No {within} is named {_listed(names)}; objects of other kinds were not "
                                           "asked.",
                           detail={**detail, "asked_names": names[:50], "within": within},
                           next_step="Whether any object wears the name is told by search_objects without a scope; "
                                     "never say that no object wears it from this read.")
        if names and self.status == 404:
            return Refusal("unknown_item", f"No object named {_listed(names)} in this installation.",
                           detail={**detail, "asked_names": names[:50]})
        if self.status in (401, 402, 403):
            # the person reads what NG did from the closed list; NG's words and the door stay in the detail
            detail = {**detail, "ng_said": self.body or None, "door": door_of(self.path)}
            if ids:
                detail["asked_ids"] = ids[:50]
            said = NO_LICENCE if self.status == 402 else ACCESS_NOT_CONFIRMED if ids else DOOR_REFUSED
            return Refusal("no_access", said, detail=detail, for_person=True)
        said = f"The public API answered {self.status} on {door_of(self.path)}."
        if self.status in (400, 422):
            property_error = _property_error(getattr(self, "data", None))
            if property_error is not None:
                detail["property_error"] = property_error
            return Refusal("ng_error", said + (f" {self.body}" if self.body else ""),
                           detail={**detail, "retryable": False},
                           next_step="Correct this request only from a verified tool or metadata hint; do not "
                                     "retry it unchanged or guess by dropping its subject or filters.")
        return Refusal("ng_error", said + (f" {self.body}" if self.body else ""), detail=detail)
