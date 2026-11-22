"""One person's verdict (correct/wrong + optional note) on one chat answer, filed as a line in feedback.jsonl with
the turn's own record as evidence - never rewritten, no key or address, since turn traces aren't kept in the database."""

from __future__ import annotations

import json
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Annotated, Any, Literal

from pydantic import Field

from ..core.context import CallContext
from ..core.errors import Refusal
from ..core.model import Uuid, XbotModel

#: The tag of the rating request, its receipt and its refusal (Nest's XbotFeedbackRequest).
FEEDBACK_CONTRACT = "agent.feedback/1"
#: The two words a person can say about an answer. Nothing else is a verdict.
VERDICTS = ("correct", "wrong")
#: One line of "what it should have been": a sentence, not an essay.
MAX_NOTE_CHARS = 500
#: The note may arrive longer (Nest cuts it too); anything far beyond is not a rating.
MAX_NOTE_SENT = 4000
FEEDBACK_FILE = "feedback.jsonl"
#: What a caller reads for a turn this service does not hold for them, whatever the reason.
NOT_HELD = ("This answer can no longer be rated: this service does not hold its conversation any more (the service "
            "keeps turns only while it runs).")

_XBOT_ROOT = Path(__file__).resolve().parents[3]
#: Where ratings are filed.
FEEDBACK_DIR = _XBOT_ROOT / "reports" / "feedback"
_WRITE_LOCK = threading.Lock()


class FeedbackRequest(XbotModel):
    """What Nest posts to /v1/feedback: whose call it is (the context names the person and the thread), which turn
    of that thread, the verdict and the person's own line. It reads nothing, so it carries no credentials. The
    message id, when the window sends it, pins the answer the person saw."""

    schema_version: Literal["agent.feedback/1"] = FEEDBACK_CONTRACT
    context: CallContext
    turn: Annotated[int, Field(ge=1, le=999_999_999)]
    verdict: Literal["correct", "wrong"]
    note: Annotated[str, Field(max_length=MAX_NOTE_SENT)] | None = None
    message_id: Uuid | None = None
    context_raw: str | None = None


class FeedbackRefused(Exception):
    """A rating that cannot be filed: its code, the sentence for the person and the HTTP status."""

    def __init__(self, code: str, message: str, status: int) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status = status


def feedback_error(code: str, message: str) -> dict[str, Any]:
    return {"schema_version": FEEDBACK_CONTRACT, "error": {"code": code, "message": str(message)[:2000]}}


def feedback_receipt() -> dict[str, Any]:
    """The receipt of a filed rating: Nest reads recorded, the chat window reads ok."""
    return {"schema_version": FEEDBACK_CONTRACT, "recorded": True, "ok": True}


def _now_iso(now_ms: int) -> str:
    stamp = datetime.fromtimestamp(now_ms / 1000, tz=timezone.utc).replace(microsecond=0)
    return stamp.isoformat().replace("+00:00", "Z")


def _dump(value: Any) -> Any:
    return value.model_dump(mode="json") if hasattr(value, "model_dump") else value


def turn_record(store: Any, ctx: CallContext, turn: int, message_id: str | None = None) -> dict[str, Any]:
    """The rated turn's record (sentence, answer, tool/model calls); refused as not_found if the thread/turn/message doesn't match."""
    try:
        if store.get_thread(ctx) is None:
            raise FeedbackRefused("not_found", NOT_HELD, 404)
        records = [one for one in store.list_messages(ctx, after_seq=turn - 1) if one.seq == turn]
    except Refusal as exc:
        raise FeedbackRefused("not_found", NOT_HELD, 404) from exc
    answer = next((one for one in records if one.role == "assistant" and isinstance(one.message, dict)), None)
    if answer is None or (message_id is not None and answer.message_id != message_id
                          and answer.message.get("id") != message_id):
        raise FeedbackRefused("not_found", NOT_HELD, 404)
    asked = next((one for one in records if one.role == "user"), None)
    tools = [_dump(one) for one in _listed(store, "list_tool_calls", ctx) if getattr(one, "turn_seq", None) == turn]
    models = [_dump(one) for one in _listed(store, "list_model_calls", ctx) if getattr(one, "turn_seq", None) == turn]
    return {
        "sentence": asked.text if asked is not None else None,
        "answered_question": _dump(asked.answer_to) if asked is not None and asked.answer_to is not None else None,
        "message": answer.message,
        "tool_calls": tools,
        "model_calls": models,
    }


def _listed(store: Any, name: str, ctx: CallContext) -> list[Any]:
    listed = getattr(store, name, None)
    if not callable(listed):
        return []
    try:
        return list(listed(ctx))
    except Refusal:
        return []


def feedback_line(request: FeedbackRequest, record: dict[str, Any], *, now_ms: int) -> dict[str, Any]:
    ctx = request.context
    note = " ".join((request.note or "").split())[:MAX_NOTE_CHARS] or None
    message = record.get("message") or {}
    return {
        "ts": _now_iso(now_ms),
        "installation_id": ctx.installation_id,
        "agent": f"human:{ctx.user_id}",
        "thread_id": ctx.thread_id,
        "turn": request.turn,
        "message_id": message.get("id"),
        "verdict": request.verdict,
        "note": note,
        "sentence": record.get("sentence"),
        "outcome": message.get("state"),
        "record": record,
    }


def file_feedback(store: Any, request: FeedbackRequest, *, now_ms: int, directory: Path | None = None) -> Path:
    """File one rating with its turn's record as one new line; answers the file. Nothing is written when the turn
    is not held (FeedbackRefused)."""
    ctx = request.context
    if ctx.channel != "chat" or ctx.thread_id is None:
        raise FeedbackRefused("malformed_request", "A rating names an answer of a chat thread.", 400)
    record = turn_record(store, ctx, request.turn, request.message_id)
    line = json.dumps(feedback_line(request, record, now_ms=now_ms), ensure_ascii=False, default=str)
    folder = directory if directory is not None else FEEDBACK_DIR
    path = folder / FEEDBACK_FILE
    with _WRITE_LOCK:
        folder.mkdir(parents=True, exist_ok=True)
        with path.open("a", encoding="utf-8") as handle:
            handle.write(line + "\n")
    return path


__all__ = ["FEEDBACK_CONTRACT", "FEEDBACK_DIR", "FEEDBACK_FILE", "FeedbackRefused", "FeedbackRequest",
           "MAX_NOTE_CHARS", "NOT_HELD", "VERDICTS", "feedback_error", "feedback_line",
           "feedback_receipt", "file_feedback", "turn_record"]
