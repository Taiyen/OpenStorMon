"""The interfaces the agent builds against: the NG client, the store, the tool signature and the turn runner."""

from __future__ import annotations

from dataclasses import dataclass
from typing import TYPE_CHECKING, Any, Callable, Mapping, Protocol, runtime_checkable

from .ask import AskRequest
from .catalog_api import Catalog
from .clock import Clock
from .context import CallContext, Credentials
from .envelope import ToolAnswer
from .model import ErrorBody
from .refs import MeasureRef, ObjectRef, Result, Selection
from .threads import (MessageRecord, ModelCall, ModelCallRecord, NgCall, QuestionRecord, Thread, ToolCall,
                      ToolCallRecord, ToolContext, Turn, TurnCommit, TurnStart)

if TYPE_CHECKING:  # pragma: no cover
    from .runtime import Runtime


@runtime_checkable
class NgClient(Protocol):
    """One caller's door to the NG public API; answers parsed data or raises NgError, and logs every call for the
    trace (never the key or body)."""

    def get(self, path: str, params: Mapping[str, Any] | None = None, *, timeout_s: float | None = None) -> Any:
        ...

    def post(self, path: str, body: Any = None, *, timeout_s: float | None = None) -> Any:
        ...

    def take_calls(self) -> list[NgCall]:
        ...


#: Makes the NG client of one call: (context, credentials) -> client. Refuses ng_not_configured without an address.
NgFactory = Callable[[CallContext, Credentials], NgClient]


@runtime_checkable
class RefStore(Protocol):
    """What tools read and write: refs, selections, results and questions of one owner (a thread, or an MCP tool
    context). A stored thing of another owner is ref_not_in_context; a missing ref is unknown_ref; a ref of the
    wrong kind is wrong_ref_kind."""

    def allocate_ref(self, ctx: CallContext, kind: str) -> str:
        """Hand out the next ref of a kind (o, s, r, m, p, c, q); a number is never handed out twice."""
        ...

    def put_object_ref(self, ctx: CallContext, ref: ObjectRef) -> None:
        """Save (or update, e.g. a candidate confirmed by code) an object ref."""
        ...

    def get_object_ref(self, ctx: CallContext, ref: str) -> ObjectRef:
        ...

    def object_refs_for_item(self, ctx: CallContext, item_id: str) -> list[ObjectRef]:
        """The refs this owner already holds for one NG item, oldest first."""
        ...

    def list_object_refs(self, ctx: CallContext) -> list[ObjectRef]:
        ...

    def put_measure_ref(self, ctx: CallContext, ref: MeasureRef) -> None:
        ...

    def get_measure_ref(self, ctx: CallContext, ref: str) -> MeasureRef:
        ...

    def list_measure_refs(self, ctx: CallContext) -> list[MeasureRef]:
        ...

    def put_selection(self, ctx: CallContext, selection: Selection) -> None:
        ...

    def get_selection(self, ctx: CallContext, ref: str) -> Selection:
        ...

    def list_selections(self, ctx: CallContext) -> list[Selection]:
        ...

    def put_result(self, ctx: CallContext, result: Result, data: Any) -> Result:
        """Saves a result's identity and bulk data; past the per-thread limit, the owner's oldest data expires
        first, but the new result is always kept."""
        ...

    def get_result(self, ctx: CallContext, ref: str) -> Result:
        """The identity of a result, with `data.state` telling whether its bulk is present, expired or purged."""
        ...

    def read_result_data(self, ctx: CallContext, ref: str) -> Any:
        """The bulk data of a result; reading it extends its expiry, and refuses result_expired once it's gone."""
        ...

    def list_results(self, ctx: CallContext) -> list[Result]:
        ...

    def put_question(self, ctx: CallContext, question: QuestionRecord) -> None:
        """Save or update a question (its owner_id must be the context's owner)."""
        ...

    def get_question(self, ctx: CallContext, question_id: str) -> QuestionRecord:
        ...

    def record_tool_call(self, ctx: CallContext, call: ToolCall) -> ToolCallRecord:
        """Keep one tool call in the trace; the store numbers it within the owner."""
        ...

    def record_model_call(self, ctx: CallContext, call: ModelCall) -> ModelCallRecord:
        ...


@runtime_checkable
class Store(RefStore, Protocol):
    """RefStore plus the book of turns, the messages and the MCP tool contexts."""

    def open_thread(self, ctx: CallContext) -> Thread:
        """The context's thread, made on first use; refuses a mismatched installation/user or a threadless
        context."""
        ...

    def get_thread(self, ctx: CallContext) -> Thread | None:
        ...

    def thread_ended(self, ctx: CallContext) -> bool:
        """True once the thread existed and is now gone, so the request is refused rather than silently reopened."""
        ...

    def issued_before_start(self, ctx: CallContext, ref: str) -> bool:
        """True when the ref number predates this service run, so it may now name something else."""
        ...

    def delete_thread(self, ctx: CallContext) -> bool:
        """Delete the thread and everything under it; False when there was none."""
        ...

    def set_thread_summary(self, ctx: CallContext, *, summary: str | None, upto_seq: int | None) -> None:
        ...

    def begin_turn(self, ctx: CallContext, *, turn_token: str | None, request_sha256: str) -> TurnStart:
        """Hands out the next turn number and returns the previously-running turn for the caller to cancel."""
        ...

    def get_turn(self, ctx: CallContext, seq: int) -> Turn | None:
        ...

    def find_turn(self, ctx: CallContext, turn_token: str) -> Turn | None:
        """The latest turn of the thread carrying this token (idempotence: same token + same digest = same turn)."""
        ...

    def cancel_turn(self, ctx: CallContext, seq: int, *, by_seq: int | None, reason: str) -> bool:
        """Mark a running turn cancelled; False when it was no longer running."""
        ...

    def commit_turn(self, ctx: CallContext, commit: TurnCommit) -> bool:
        """Writes the turn atomically under a running_seq/last_seq guard; writes nothing if the guard no longer
        holds."""
        ...

    def end_turn(self, ctx: CallContext, seq: int, *, state: str, error: ErrorBody | None = None) -> None:
        """End a turn without a commit (error, or cancelled by a close or a timeout)."""
        ...

    def list_messages(self, ctx: CallContext, *, after_seq: int = 0) -> list[MessageRecord]:
        """The thread's messages in order (user, then assistant, per turn)."""
        ...

    def open_questions(self, ctx: CallContext) -> list[QuestionRecord]:
        ...

    def list_tool_calls(self, ctx: CallContext) -> list[ToolCallRecord]:
        """The owner's tool calls in order - what the "what ran" summary is computed from."""
        ...

    def list_model_calls(self, ctx: CallContext) -> list[ModelCallRecord]:
        ...

    def put_mcp_context(self, ctx: CallContext, record: ToolContext) -> None:
        ...

    def get_mcp_context(self, ctx: CallContext) -> ToolContext | None:
        ...

    def sweep(self) -> dict[str, int]:
        """Expires result data past its time and deletes idle threads past the retention; answers what it did."""
        ...


@dataclass(frozen=True)
class ToolCtx:
    """What a tool receives beside its arguments: call context, the turn's sentence (None outside a chat turn),
    catalog and clock."""

    call: CallContext
    sentence: str | None
    catalog: Catalog
    now: Clock
    #: The model sent this exact call again after the scope check stopped it once; the check lets it through.
    insisted: bool = False

    def now_ms(self) -> int:
        return int(self.now())


#: A tool: (tool context, store, NG client, validated arguments) -> answer; raises Refusal instead of answering an
#: error as data.
ToolFn = Callable[[ToolCtx, RefStore, NgClient, dict[str, Any]], ToolAnswer]


class TurnRunner(Protocol):
    """Runs one turn and answers a Message document as JSON; only a failure before a turn exists may raise."""

    def __call__(self, request: AskRequest, runtime: "Runtime") -> dict[str, Any]:
        ...


__all__ = ["NgClient", "NgFactory", "RefStore", "Store", "ToolCtx", "ToolFn", "TurnRunner"]
