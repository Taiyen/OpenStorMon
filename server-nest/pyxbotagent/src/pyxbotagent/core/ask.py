"""The /ask contract (ask-request.json) and the editor suggestions contract (suggest.json), sharing the binding range."""

from __future__ import annotations

from typing import Annotated, Any, Literal

from pydantic import Field

from .context import CallContext, Credentials
from .ids import QuestionId
from .model import ASK_CONTRACT, ClassKey, ErrorBody, ItemId, KindKey, PlatformKey, Uuid, XbotModel


class PageWindow(XbotModel):
    preset: str | None = None
    start: int | None = None
    end: int | None = None


class PageContext(XbotModel):
    """What the page the chat was opened from is about. Its item_id, once NG confirms this user sees that one
    object, makes the page's object: a ref with origin 'page', determined by the page (pyxbotagent.agent.runner). The
    label, kind and platform are the browser's words; they never pick an object, and nothing found by them stands
    in for an object NG does not show."""

    item_id: ItemId | None = None
    label: str | None = None
    platform: str | None = None
    kind: str | None = None
    class_: str | None = Field(default=None, alias="class")
    window: PageWindow | None = None
    page: str | None = None


class AnswerToQuestion(XbotModel):
    """A click on an option of a question block (or a typed answer), resolved by code before the model sees it."""

    question_id: QuestionId
    option_id: str | None = None
    free_text: Annotated[str, Field(max_length=2000)] | None = None


class Utf16Range(XbotModel):
    """A half-open range of the message in UTF-16 code units, as the browser measures a string. It is never an index
    into a Python str: the text at it is read through pyxbotagent.core.bindings."""

    start: Annotated[int, Field(ge=0)]
    end: Annotated[int, Field(ge=1, le=2000)]


class BindingTarget(XbotModel):
    """The object the person picked. Only the item id decides; the platform and the kind are the window's hints for
    its own line, read again from NG and never trusted."""

    item_id: ItemId
    platform: PlatformKey | None
    kind: KindKey | None


class Binding(XbotModel):
    """One occurrence of a name in the message that the person picked an object for in the editor: where it stands,
    the exact text there, and the object. It says who is meant at that place, never what to do with it."""

    type: Literal["object"]
    range: Utf16Range
    text: Annotated[str, Field(min_length=1, max_length=200)]
    target: BindingTarget


MAX_BINDINGS = 16


class AskRequest(XbotModel):
    schema_version: Literal["agent.ask/1"] = ASK_CONTRACT
    context: CallContext
    credentials: Credentials
    message: str = Field(max_length=2000)
    turn_token: Annotated[str, Field(max_length=80)] | None = None
    page_context: PageContext | None = None
    answer_to: AnswerToQuestion | None = None
    #: What the person picked in the editor, in the order of the text; None from a caller that sends none.
    bindings: Annotated[list[Binding], Field(max_length=MAX_BINDINGS)] | None = None
    stream: bool = False
    dev_options: dict[str, Any] | None = None
    context_raw: str | None = None


class AskError(XbotModel):
    """A refusal of the whole request before any turn started. A turn that started and failed answers with a
    Message in state error instead."""

    schema_version: Literal["agent.ask/1"] = ASK_CONTRACT
    error: ErrorBody


def ask_error(code: str, message: str, detail: Any = None) -> dict[str, Any]:
    return AskError(error=ErrorBody(code=code, message=message[:2000], detail=detail)).to_json()


#: The contract of POST /v1/starters (starters.json).
STARTERS_CONTRACT = "agent.starters/1"


class StartersRequest(XbotModel):
    """What the chat window asks when it opens (starters.json StartersRequest): the caller, the key to read NG with
    and the page it was opened from. Its item id alone can make the page's object, once NG confirms the caller sees
    it; the page's label, kind and platform are the browser's words and are never read for it."""

    schema_version: Literal["agent.starters/1"] = STARTERS_CONTRACT
    context: CallContext
    credentials: Credentials
    page_context: PageContext | None = None
    context_raw: str | None = None


def starters_error(code: str, message: str, detail: Any = None) -> dict[str, Any]:
    """starters.json StartersError: a request the route could not take at all."""
    return {"schema_version": STARTERS_CONTRACT,
            "error": ErrorBody(code=code, message=message[:2000], detail=detail).to_json()}


#: The contract of POST /v1/suggest (suggest.json).
SUGGEST_CONTRACT = "agent.suggest/1"
NameOp = Literal["eq", "prefix", "suffix", "contains"]


class SuggestFilter(XbotModel):
    """What the person narrowed the offer to: where to look (the last answer and the conversation, or all of NG as
    well) and the platform, kind and class the objects must be of."""

    scope: Literal["last_answer", "all"]
    platform: PlatformKey | None
    kind: KindKey | None
    class_: ClassKey | None = Field(alias="class")


class SuggestSelected(XbotModel):
    """An object already picked in the draft; it only orders the offer."""

    item_id: ItemId
    platform: PlatformKey | None
    kind: KindKey | None


class SuggestBody(XbotModel):
    """What the editor asks while the person writes (suggest.json SuggestBody)."""

    draft_id: Uuid
    request_id: Annotated[int, Field(ge=1, le=999_999_999)]
    fragment: Annotated[str, Field(min_length=1, max_length=200)]
    range: Utf16Range
    mode: Literal["auto", "objects", "measures"]
    name_op: NameOp
    filter: SuggestFilter
    selected: SuggestSelected | None


class SuggestRequest(XbotModel):
    """Nest's request for suggestions: the caller, the thread's NG key (no model) and the editor's request."""

    schema_version: Literal["agent.suggest/1"] = SUGGEST_CONTRACT
    context: CallContext
    credentials: Credentials
    suggest: SuggestBody
    context_raw: str | None = None


def suggest_error(code: str, message: str, detail: Any = None) -> dict[str, Any]:
    """suggest.json SuggestError: a request the route could not take at all."""
    return {"schema_version": SUGGEST_CONTRACT,
            "error": ErrorBody(code=code, message=message[:2000], detail=detail).to_json()}
