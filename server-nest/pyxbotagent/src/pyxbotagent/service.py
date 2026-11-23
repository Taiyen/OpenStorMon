"""The agent web service: Starlette routes for ask/data/model-check/feedback/models/starters/suggest and MCP, all
guarded by the shared service bearer token."""

from __future__ import annotations

import asyncio
import contextlib
import hmac
import json
import logging
import threading
from typing import Any, AsyncIterator

from pydantic import ValidationError
from starlette.applications import Starlette
from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import JSONResponse, Response, StreamingResponse
from starlette.routing import Route

from . import __version__
from .agent.turns import TurnWatch, following
from .compose.links import serving
from .compose.tables import page_of, rows_of
from .core import schemas
from .core.ask import AskRequest, ask_error
from .core.config import Config, load_config
from .core.context import ModelConfig, check_context
from .core.datapage import PAGE_ERROR_STATUS, DataRequest, PageRefused, data_page_error
from .core.bindings import is_well_formed
from .core.errors import CONVERSATION_NOT_HELD, EARLIER_PART_NOT_HELD, BindingRefused, ConversationNotHeld, Refusal
from .core.ids import is_ref, new_uuid
from .core.model import ASK_CONTRACT, MESSAGE_CONTRACT
from .core.product import product_words
from .core.protocols import TurnRunner
from .core.refs import Result
from .core.runtime import Runtime, build_runtime, find_runner
from .docs import ManualUnavailable, manual
from .store.access import FORBIDDEN_SENTENCE, check_result_access

LOG = logging.getLogger("pyxbotagent.service")


_MANUAL_READ = threading.Event()


def _start_reading_the_manual() -> None:
    """On the first question to the chat, reads the manual aside (about a second, tens of MB): a question about it
    then finds it read, and an install where nobody uses the chat never holds it."""
    if not _MANUAL_READ.is_set():
        _MANUAL_READ.set()
        threading.Thread(target=_read_the_manual, name="manual-read", daemon=True).start()


def _read_the_manual() -> None:
    """Reads the manual once; a missing or switched-off manual is said when it is asked for."""
    try:
        manual()
    except ManualUnavailable:
        pass
    except Exception:  # noqa: BLE001 - a broken manual must not take the service down; the look-up says why
        LOG.exception("the manual could not be read at start")


ASK_REF = "ask-request"
MESSAGE_REF = "message"
MAX_BODY_BYTES = 256_000
MAX_DATA_BODY_BYTES = 64_000
DATA_PAGE_REF = "data-ref#/$defs/DataPage"
DATA_READ_REF = "data-ref#/$defs/DataReadRequest"
DATA_PAGE_ERROR_REF = "data-ref#/$defs/DataPageError"
#: HTTP status for a data-read failure not about the data itself.
_SERVICE_STATUS = {"unauthorized": 401, "unsupported": 503, "ng_not_configured": 503, "timeout": 504,
                   "ng_error": 502, "internal_error": 500, "no_access": 402}
#: Generic messages only - never repeat NG's own wording or an item id back to the client.
_NG_TIMEOUT_SENTENCE = "The public API did not answer in time while confirming access to this data; try again."
_NG_KEY_SENTENCE = ("The public API did not accept the key used to confirm access to this data (it may have expired "
                    "or been replaced); try again.")
_NG_FAILED_SENTENCE = "The public API could not confirm access to this data just now; try again."
PLACEHOLDER_REASON = "the agent is not installed in this service yet, so nothing was read"
STREAM_EVENT_REF = "stream-event"
#: A quiet stream sends a comment line so a proxy doesn't close it as dead.
KEEPALIVE_S = 15.0
_KEEPALIVE = b": still working\n\n"
_SSE_HEADERS = {"Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no"}
_CANCEL_REASONS = frozenset({"replaced", "closed", "timeout", "budget"})
_BROKEN_ANSWER = "The answer broke its contract and was not sent."
_TURN_FAILED = "The turn failed inside the service."
MODEL_CHECK_CONTRACT = "agent.model-check/1"
MODEL_CHECK_REF = "model-check#/$defs/ModelCheckRequest"
MODEL_CHECK_RESULT_REF = "model-check#/$defs/ModelCheckResult"
#: Nest itself waits 100 s for the whole request.
MODEL_CHECK_BUDGET_S = 90.0
MAX_CHECK_BODY_BYTES = 16_000
MAX_FEEDBACK_BODY_BYTES = 32_000
MAX_MCP_BODY_BYTES = 256_000
MAX_STARTERS_BODY_BYTES = 64_000
STARTERS_REQUEST_REF = "starters#/$defs/StartersRequest"
MAX_SUGGEST_BODY_BYTES = 16_000
SUGGEST_REQUEST_REF = "suggest#/$defs/SuggestRequest"
_SUGGEST_STATUS = {"unsupported": 400, "ref_not_in_context": 400, "context_invalid": 400, "malformed_request": 400,
                   "ng_not_configured": 503, "timeout": 504, "ng_error": 502}
#: Reported in /v1/health so Nest can gate chat-window UI on them.
FEATURES = ("bindings", "suggest")
MALFORMED_TEXT = "The message holds a character the chat cannot send. Remove it and try again."


def model_check_error(code: str, message: str) -> dict[str, Any]:
    return {"schema_version": MODEL_CHECK_CONTRACT, "error": {"code": code, "message": message[:2000]}}


def _model_named(config: ModelConfig, endpoint: str) -> str:
    """Human-readable model description; never includes the key."""
    from urllib.parse import urlsplit

    from .adapters.base import PROVIDER_NAMES

    host = urlsplit(endpoint).netloc.rsplit("@", 1)[-1] or "its address"
    return f"The model '{config.model}' ({PROVIDER_NAMES.get(config.provider, config.provider)} at {host})"


def _admitted_message(config: ModelConfig, endpoint: str, verification: Any) -> str:
    """Message shown to the admin when the model check passes."""
    said = (f"{_model_named(config, endpoint)} can run the chat: it called a tool and gave its final answer through "
            "a tool, as the chat asks.")
    if verification.tool_choice_ignored:
        said += (" Its provider does not hold it to calling a tool, so the chat reminds it whenever it answers in "
                 "plain text.")
    context = next((one for one in verification.verified.get("checks") or []
                    if one.get("name") == "context_size_declared"), None)
    if context is not None and context.get("note"):
        said += (f" Context: {context['note']}." if context.get("ok")
                 else f" Its context was not checked: {context['note']}.")
    return said


def check_saved_model(body: dict[str, Any], *, adapters: Any = None, cache: Any = None, transport: Any = None,
                      budget_s: float = MODEL_CHECK_BUDGET_S, prompt_profile: str = "full") -> dict[str, Any]:
    """Re-checks a saved model's request and replaces its cached verdict; `adapters`/`cache`/`transport` are
    overridable for tests."""
    from .adapters import ADAPTERS, CACHE, ModelUnusable, choose_model
    from .adapters.verify import check_model, key_of

    raw = body.get("model")
    config = ModelConfig.model_validate(raw) if raw is not None else None
    try:
        choice = choose_model(config)
    except ModelUnusable as exc:
        return {"schema_version": MODEL_CHECK_CONTRACT, "admitted": False, "code": exc.code,
                "message": exc.message[:2000], "checks": []}
    make = (adapters if adapters is not None else ADAPTERS).get(choice.protocol)
    if make is None:
        return {"schema_version": MODEL_CHECK_CONTRACT, "admitted": False, "code": "unsupported",
                "message": f"No adapter speaks {choice.protocol} in this version, so the chat cannot use "
                           f"{_model_named(choice.config, choice.endpoint)}.", "checks": []}
    from .agent.prompt import offered_tools, tool_schemas
    from .agent.runner import chat_request_tokens, default_registry, prompt_profile_of

    # match the chat's own first-request context budget
    registry = default_registry()
    profile = prompt_profile_of(choice, prompt_profile)
    needs = chat_request_tokens(choice, tool_schemas(registry, offered_tools(registry), profile=profile),
                                profile=profile)
    kept = cache if cache is not None else CACHE
    # serialize checks per model; a turn checking the same one waits and reuses this verdict
    with kept.lock(key_of(choice)):
        verification = check_model(choice, make, budget_s=budget_s, transport=transport, chat_request_tokens=needs)
        kept.put(key_of(choice), verification)
    checks = [{"name": str(one.get("name")), "ok": bool(one.get("ok")),
               "note": None if one.get("note") is None else str(one.get("note"))[:500]}
              for one in verification.verified.get("checks") or [] if isinstance(one, dict) and one.get("name")]
    if verification.admitted:
        return {"schema_version": MODEL_CHECK_CONTRACT, "admitted": True, "code": None,
                "message": _admitted_message(choice.config, choice.endpoint, verification)[:2000], "checks": checks}
    return {"schema_version": MODEL_CHECK_CONTRACT, "admitted": False, "code": verification.code,
            "message": (verification.refusal or f"{_model_named(choice.config, choice.endpoint)} cannot run the "
                                               "chat.")[:2000], "checks": checks}


def placeholder_run_turn(request: AskRequest, runtime: Runtime) -> dict[str, Any]:
    """Stands in for the agent: one unavailable claim and the text block that says it."""
    turn_seq = request.context.turn_seq or 1
    text = f"I could not answer this question: {PLACEHOLDER_REASON}."
    claim = {
        "id": "c_1", "kind": "unavailable", "turn_seq": turn_seq, "text": text,
        "subject": {"object_refs": [], "selection_ref": None, "subject_count_found": None},
        "source": {"result_refs": [], "tool": None, "rows_used": None, "reloaded": False, "derived": None},
        "measure_ref": None, "window": None, "values_mode": None,
        "verification": {"rule": "R-REASON-CODE", "checks": ["reason_code is a refusal code"], "failed": [],
                         "passed": True},
        "reason_code": "unsupported", "reason": PLACEHOLDER_REASON, "tool": None, "failed_claim_kind": None,
    }
    block = {
        "id": "b_1", "type": "text", "state": "ready", "title": None, "fallback_text": text, "claim_ids": ["c_1"],
        "badges": [], "error": None, "config": {"markdown": text, "citations": []},
    }
    return {
        "schema_version": MESSAGE_CONTRACT, "id": new_uuid(), "thread_id": request.context.thread_id,
        "turn_seq": turn_seq, "role": "assistant", "state": "ready", "handler": "agent", "created_at": runtime.clock(),
        "blocks": [block], "claims": [claim], "trace": [], "usage": None, "standing": None, "error": None,
        "turn_ms": 0,
    }


def _authorized(request: Request, expected: str) -> bool:
    """Bearer token, compared in constant time. No token configured = no access, never "open to everyone"."""
    if not expected:
        return False
    scheme, _, value = (request.headers.get("authorization") or "").partition(" ")
    return scheme.lower() == "bearer" and hmac.compare_digest(value.strip().encode(), expected.encode())


def _refused(code: str, message: str, status: int, detail: Any = None) -> JSONResponse:
    headers = {"WWW-Authenticate": "Bearer"} if status == 401 else None
    return JSONResponse(ask_error(code, message, detail), status_code=status, headers=headers)


def _page_refused(code: str, message: str) -> tuple[int, dict[str, Any]]:
    message = product_words(message)
    refusal = PageRefused(code, message)
    return refusal.status, data_page_error(code, message)


def _service_refused(code: str, message: str) -> tuple[int, dict[str, Any]]:
    return _SERVICE_STATUS.get(code, 502), ask_error(code, message)


def _gone(ref: str, state: str) -> tuple[int, dict[str, Any]]:
    if state == "purged":
        return _page_refused("purged", f"The data of {ref} was removed; ask again to read it anew.")
    return _page_refused("expired", f"The data of {ref} is no longer kept; ask again to read it anew.")


def _ng_failed(exc: Refusal) -> tuple[int, dict[str, Any]]:
    """NG failed to confirm access (timeout/auth) or has no licence for it - not a verdict that the objects are
    gone, so a client may retry."""
    status = exc.detail.get("status") if isinstance(exc.detail, dict) else None
    LOG.warning("the access check of a data page failed: %s (NG status %s)", exc.code, status)
    if exc.code == "timeout":
        return _service_refused("timeout", _NG_TIMEOUT_SENTENCE)
    if exc.code == "no_access" and status == 402:
        return _service_refused("no_access", exc.message)
    if exc.code == "no_access":
        return _service_refused("ng_error", _NG_KEY_SENTENCE)
    if exc.code in _SERVICE_STATUS and exc.code != "ng_error":
        return _service_refused(exc.code, _NG_FAILED_SENTENCE)
    return _service_refused("ng_error", _NG_FAILED_SENTENCE)


def _series_of(data: Any) -> list[dict[str, Any]]:
    """The series of a stored result, found the way page_of finds them."""
    return rows_of(data, "series") or rows_of(data)


def _check_series(result: Result, data: Any, series_index: int | None) -> None:
    """Refuses an ambiguous/out-of-range series_index instead of letting page_of default to series 0."""
    if result.shape != "series":
        return
    count = len(_series_of(data))
    if series_index is None:
        if count > 1:
            raise PageRefused("malformed_request", f"This result holds {count} series; name the one to read with "
                                                   f"series_index (0 to {count - 1}).")
        return
    if series_index >= max(count, 1):
        raise PageRefused("malformed_request", f"This result holds {count} series; series_index {series_index} is "
                                               f"not one of them.")


def serve_data_page(request: DataRequest, runtime: Runtime) -> tuple[int, dict[str, Any]]:
    """Serves one page of a stored result: checks store/thread/result/data, then live NG access, then builds the
    page."""
    store = runtime.store
    if store is None:
        return _service_refused("unsupported", "This service keeps no threads, so it holds no data to page.")
    ctx = request.context
    ref = request.ref
    try:
        if store.get_thread(ctx) is None:
            return _page_refused("thread_not_found", CONVERSATION_NOT_HELD)
    except Refusal:
        return _page_refused("thread_not_found", "This thread is not held here.")
    if not is_ref(ref, "r"):
        return _page_refused("unknown_ref", f"{ref!r} names no stored result.")
    if store.issued_before_start(ctx, ref):
        # result numbering resets on restart; an old ref may now name something else
        return _page_refused("thread_not_found", EARLIER_PART_NOT_HELD)
    try:
        result = store.get_result(ctx, ref)
    except Refusal as exc:
        if exc.code in ("ref_not_in_context", "context_invalid"):
            return _page_refused("thread_not_found", "This thread is not held here.")
        return _page_refused("unknown_ref", f"{ref} is not a result of this thread.")
    if result.data.state != "present":
        return _gone(ref, result.data.state)

    factory = runtime.ng_factory
    if factory is None:
        return _service_refused("ng_not_configured", "No NG client is installed in this service, so access to the "
                                                     "data cannot be confirmed.")
    try:
        ng = factory(ctx, request.credentials)
    except Refusal as exc:
        return _service_refused(exc.code if exc.code in _SERVICE_STATUS else "ng_not_configured", exc.message)
    try:
        read = check_result_access(store, ctx, ng, ref, now_ms=int(runtime.clock()))
    except Refusal as exc:
        if exc.code == "unknown_item":  # NG no longer holds one of the objects: gone for this caller too
            return _page_refused("forbidden", FORBIDDEN_SENTENCE)
        if exc.code in ("ref_not_in_context", "context_invalid"):
            return _page_refused("thread_not_found", "This thread is not held here.")
        if exc.code in ("unknown_ref", "wrong_ref_kind"):
            return _page_refused("unknown_ref", f"{ref} is not a result of this thread.")
        return _ng_failed(exc)
    finally:
        close = getattr(ng, "close", None)
        if callable(close):
            close()

    outcome = read.access.outcome
    if outcome == "forbidden":
        return _page_refused("forbidden", FORBIDDEN_SENTENCE)
    if outcome == "unknown_ref":
        return _page_refused("unknown_ref", f"{ref} is not a result of this thread.")
    if outcome != "data_present" or read.result is None or read.checked_at is None:
        return _gone(ref, read.result.data.state if read.result is not None else "expired")
    try:
        _check_series(read.result, read.data, request.series_index)
    except PageRefused as exc:
        return exc.status, data_page_error(exc.code, exc.message)
    # an OS agent's page as the caller's turn showed it, from the list already kept (no NG read here)
    with serving(ng, ctx, read=False):
        page = page_of(read.result, read.data, offset=request.offset, limit=request.limit,
                       series_index=request.series_index, timezone=ctx.timezone, access_checked_at=read.checked_at)
    problems = schemas.errors(page, DATA_PAGE_REF)
    if problems:
        LOG.error("a data page of %s broke data-ref.json: %s", result.tool, problems[:3])
        return _service_refused("internal_error", "The page broke its contract and was not sent.")
    _note_rows_read(store, ctx, ref, page)
    return 200, page


def _note_rows_read(store: Any, ctx: Any, ref: str, page: dict[str, Any]) -> None:
    """Records how far into the result the page reached, so "show more" resumes correctly; failing to note it
    never fails the page."""
    if page.get("kind") not in ("rows", "nodes"):
        return
    served = page.get("rows")
    note = getattr(store, "note_rows_read", None)
    if not callable(note) or not isinstance(served, list) or not served:
        return
    try:
        note(ctx, ref, int(page.get("offset") or 0) + len(served))
    except Exception:  # noqa: BLE001 - the page is served; only the note of how far it reached is lost
        LOG.warning("how far the window read %s could not be noted", ref)


def _turn_refused(exc: BaseException) -> JSONResponse:
    """Maps a turn-start failure to the same code/status a plain ask would get."""
    if isinstance(exc, ConversationNotHeld):
        return _refused(exc.code, exc.message, PAGE_ERROR_STATUS[exc.code])
    if isinstance(exc, BindingRefused):
        return _refused(exc.code, exc.message, exc.status, exc.detail)
    if isinstance(exc, Refusal):
        return _refused(exc.code, exc.message, 400, exc.detail)
    LOG.error("the turn runner failed", exc_info=exc)
    return _refused("internal_error", _TURN_FAILED, 500)


def _frame(event: dict[str, Any]) -> bytes:
    """One server-sent event as an SSE frame."""
    data = json.dumps(event, ensure_ascii=False, separators=(",", ":"))
    return f"event: {event['event']}\ndata: {data}\n\n".encode("utf-8")


def _leave(watch: TurnWatch) -> None:
    try:
        watch.leave()
    except Exception:  # noqa: BLE001 - a client that went away cannot fail the service
        LOG.exception("a turn whose client went away could not be stopped")


class _StreamedAsk:
    """Builds the SSE events for one streamed ask: relays the turn's own events, then sends its ending."""

    def __init__(self, request: AskRequest, clock: Any, worker: "asyncio.Future[Any]") -> None:
        self.base: dict[str, Any] = {"thread_id": request.context.thread_id, "turn_seq": None,
                                     "turn_token": request.turn_token or None}
        self.clock = clock
        self.last_seq = 0
        #: The turn's thread, held for as long as its events are sent.
        self.worker = worker

    def _event(self, name: str, **fields: Any) -> dict[str, Any]:
        self.last_seq += 1
        return {"seq": self.last_seq, "at": int(self.clock()), **self.base, "event": name, **fields}

    def take(self, event: dict[str, Any]) -> bytes | None:
        """Drops a stale event or one that breaks stream-event.json instead of sending it."""
        seq = event.get("seq")
        if not isinstance(seq, int) or seq <= self.last_seq:
            return None
        problems = schemas.errors(event, STREAM_EVENT_REF)
        if problems:
            LOG.error("a %s event of a turn broke stream-event.json and was not sent: %s", event.get("event"),
                      problems[:3])
            return None
        self.last_seq = seq
        self.base.update(turn_seq=event["turn_seq"], turn_token=event["turn_token"])
        return _frame(event)

    def ending(self, kind: str, value: Any) -> list[bytes]:
        """The closing events: accepted first if the turn sent none, then exactly one of done/cancelled/error."""
        frames: list[bytes] = []
        problems = schemas.errors(value, MESSAGE_REF) if kind == "end" else []
        broken = bool(problems)
        if broken:
            LOG.error("the turn runner answered a message that breaks message.json: %s", problems[:3])
        if kind == "failed":
            LOG.error("the turn runner failed", exc_info=value)
        if self.base["turn_seq"] is None and kind == "end" and not broken:
            self.base["turn_seq"] = value["turn_seq"]
            frames.append(_frame(self._event("accepted", message_id=value["id"], cancelled_turn_seq=None)))
        if self.base["turn_seq"] is None:
            return frames  # nothing was accepted, so there is no turn to end
        if kind != "end" or broken:
            said = _BROKEN_ANSWER if broken else _TURN_FAILED
            frames.append(_frame(self._event("error", error={"code": "internal_error", "message": said})))
            return frames
        frames.append(_frame(self._end_of(value)))
        return frames

    def _end_of(self, message: dict[str, Any]) -> dict[str, Any]:
        state = message.get("state")
        error = message.get("error") if isinstance(message.get("error"), dict) else None
        if state == "cancelled" and error is not None:
            detail = error.get("detail") if isinstance(error.get("detail"), dict) else {}
            reason, by = detail.get("reason"), detail.get("by_turn_seq")
            if reason in _CANCEL_REASONS:
                return self._event("cancelled", by_turn_seq=by if isinstance(by, int) and by >= 1 else None,
                                   reason=reason)
        if state == "error" and error is not None:
            return self._event("error", error=error)
        # any other end: report the whole message
        return self._event("done", message=message)

    async def frames(self, first: tuple[str, Any], items: "asyncio.Queue[tuple[str, Any]]",
                     watch: TurnWatch) -> AsyncIterator[bytes]:
        ended = False
        item: tuple[str, Any] | None = first
        try:
            while True:
                if item is None:
                    try:
                        item = await asyncio.wait_for(items.get(), KEEPALIVE_S)
                    except asyncio.TimeoutError:
                        yield _KEEPALIVE
                        continue
                kind, value = item
                item = None
                if kind == "event":
                    frame = self.take(value)
                    if frame is not None:
                        yield frame
                    continue
                ended = True
                for frame in self.ending(kind, value):
                    yield frame
                return
        finally:
            if not ended:
                # client gone: stop the turn off the event loop (store access may block)
                asyncio.get_running_loop().run_in_executor(None, _leave, watch)


async def stream_turn(ask_request: AskRequest, run: TurnRunner, runtime: Runtime) -> Response:
    """Runs the turn in a worker thread and streams its events; a turn that fails to start is refused like a plain
    ask, since nothing is sent until it's accepted."""
    loop = asyncio.get_running_loop()
    items: asyncio.Queue[tuple[str, Any]] = asyncio.Queue()

    def put(kind: str, value: Any) -> None:
        loop.call_soon_threadsafe(items.put_nowait, (kind, value))

    watch = TurnWatch(lambda event: put("event", event))

    def work() -> None:
        outcome: tuple[str, Any] = ("failed", RuntimeError("the turn runner gave no answer"))
        try:
            with following(watch):
                outcome = ("end", run(ask_request, runtime))
        except Exception as exc:  # noqa: BLE001 - one broken turn answers an error, it never takes the service down
            outcome = ("failed", exc)
        finally:
            put(*outcome)

    worker = asyncio.ensure_future(run_in_threadpool(work))
    first = await items.get()
    if first[0] == "failed":
        return _turn_refused(first[1])
    if first[0] == "end" and schemas.errors(first[1], MESSAGE_REF):
        LOG.error("the turn runner answered a message that breaks message.json: %s",
                  schemas.errors(first[1], MESSAGE_REF)[:3])
        return _refused("internal_error", _BROKEN_ANSWER, 500)
    streamed = _StreamedAsk(ask_request, runtime.clock, worker)
    return StreamingResponse(streamed.frames(first, items, watch), media_type="text/event-stream",
                             headers=_SSE_HEADERS)


def create_app(*, config: Config | None = None, runtime: Runtime | None = None,
               runner: TurnRunner | None = None, model_check: Any = None) -> Starlette:
    """Builds the Starlette app; without arguments it reads config from the environment, tests pass their own
    runtime/runner/model_check."""
    owns_runtime = runtime is None
    if runtime is None:
        runtime = build_runtime(config or load_config())
        # refresh NG's metric definitions in the background so changes land without a restart
        from .catalog.metadata import check_service_revisions

        check_service_revisions()
    config = runtime.config
    chosen: TurnRunner = runner or find_runner() or placeholder_run_turn
    runner_name = ("placeholder" if chosen is placeholder_run_turn
                   else f"{getattr(chosen, '__module__', '?')}.{getattr(chosen, '__name__', type(chosen).__name__)}")

    async def health(request: Request) -> JSONResponse:
        """Liveness only: no database, no token, no secrets."""
        from .catalog.metadata import DEFAULT_CACHE

        return JSONResponse({"status": "ok", "service": "pyxbotagent", "version": __version__, "contract": ASK_CONTRACT,
                             "features": list(FEATURES), "runner": runner_name, **runtime.parts(), **runtime.modes(),
                             "metadata": DEFAULT_CACHE.diagnostics()})

    async def ask(request: Request) -> Response:
        if not _authorized(request, config.service_token):
            return _refused("unauthorized", "Missing or wrong bearer token.", 401)
        if owns_runtime:
            _start_reading_the_manual()
        raw = await request.body()
        if len(raw) > MAX_BODY_BYTES:
            return _refused("malformed_request", f"The body is larger than {MAX_BODY_BYTES} bytes.", 413)
        try:
            body = json.loads(raw)
        except ValueError:
            return _refused("malformed_request", "The body is not JSON.", 400)
        problems = schemas.errors(body, ASK_REF, secret_paths=("credentials",))
        if problems:
            return _refused("malformed_request", f"The body is not an ask: {problems[0]}", 400,
                            {"errors": problems})
        if not is_well_formed(body["message"]):
            # JSON lets a lone surrogate through; no store and no client can hold it, with or without picks
            return _refused("malformed_request", MALFORMED_TEXT, 400)
        try:
            ask_request = AskRequest.model_validate(body)
        except ValidationError as exc:
            return _refused("malformed_request", "The body is not an ask.", 400,
                            {"errors": [err["msg"] for err in exc.errors()[:10]]})
        try:
            check_context(ask_request.context, now_ms=runtime.clock(), max_lifetime_s=config.context_max_lifetime_s,
                          skew_s=config.context_skew_s, context_raw=ask_request.context_raw)
        except Refusal as exc:
            return _refused(exc.code, exc.message, 400)
        if ask_request.context.thread_id is None:
            return _refused("context_invalid", "An ask belongs to a chat thread; this context names none.", 400)
        if not ask_request.message and ask_request.answer_to is None:
            return _refused("malformed_request", "The message is empty and no question is being answered.", 400)
        if ask_request.stream:
            return await stream_turn(ask_request, chosen, runtime)
        try:
            message = await run_in_threadpool(chosen, ask_request, runtime)
        except ConversationNotHeld as exc:
            # the same code and status a page of that conversation gets
            return _refused(exc.code, exc.message, PAGE_ERROR_STATUS[exc.code])
        except BindingRefused as exc:
            # the detail names the picks that fell, so the window strikes out exactly those
            return _refused(exc.code, exc.message, exc.status, exc.detail)
        except Refusal as exc:
            return _refused(exc.code, exc.message, 400, exc.detail)
        except Exception:  # noqa: BLE001 - one broken turn answers an error, it never takes the service down
            LOG.exception("the turn runner failed")
            return _refused("internal_error", "The turn failed inside the service.", 500)
        problems = schemas.errors(message, MESSAGE_REF)
        if problems:
            LOG.error("the turn runner answered a message that breaks message.json: %s", problems[:3])
            return _refused("internal_error", "The answer broke its contract and was not sent.", 500)
        return JSONResponse(message)

    async def data(request: Request) -> JSONResponse:
        if not _authorized(request, config.service_token):
            return _refused("unauthorized", "Missing or wrong bearer token.", 401)

        def page_refused(code: str, message: str) -> JSONResponse:
            status, body = _page_refused(code, message)
            return JSONResponse(body, status_code=status)

        raw = await request.body()
        if len(raw) > MAX_DATA_BODY_BYTES:
            return page_refused("malformed_request", f"The body is larger than {MAX_DATA_BODY_BYTES} bytes.")
        try:
            body = json.loads(raw)
        except ValueError:
            return page_refused("malformed_request", "The body is not JSON.")
        problems = schemas.errors(body, DATA_READ_REF, secret_paths=("credentials",))
        if problems:
            return page_refused("malformed_request", f"The body is not a data read: {problems[0]}")
        try:
            data_request = DataRequest.model_validate(body)
        except ValidationError as exc:
            where = "; ".join(".".join(str(part) for part in err["loc"]) + ": " + err["msg"]
                              for err in exc.errors()[:5])
            return page_refused("malformed_request", f"The body is not a data read: {where}")
        ctx = data_request.context
        try:
            check_context(ctx, now_ms=runtime.clock(), max_lifetime_s=config.context_max_lifetime_s,
                          skew_s=config.context_skew_s, context_raw=data_request.context_raw)
        except Refusal as exc:
            return page_refused("context_invalid", exc.message)
        if ctx.thread_id is None or ctx.thread_id != data_request.thread_id:
            return page_refused("context_invalid", "A data read belongs to the thread its context names.")
        try:
            status, answer = await run_in_threadpool(serve_data_page, data_request, runtime)
        except Exception:  # noqa: BLE001 - one broken read answers an error, it never takes the service down
            LOG.exception("a data read failed")
            return _refused("internal_error", "The data read failed inside the service.", 500)
        return JSONResponse(answer, status_code=status)

    async def feedback(request: Request) -> JSONResponse:
        from .store.feedback import FeedbackRefused, FeedbackRequest, feedback_error, feedback_receipt, file_feedback

        def refused(code: str, message: str, status: int) -> JSONResponse:
            headers = {"WWW-Authenticate": "Bearer"} if status == 401 else None
            return JSONResponse(feedback_error(code, message), status_code=status, headers=headers)

        if not _authorized(request, config.service_token):
            return refused("unauthorized", "Missing or wrong bearer token.", 401)
        raw = await request.body()
        if len(raw) > MAX_FEEDBACK_BODY_BYTES:
            return refused("malformed_request", f"The body is larger than {MAX_FEEDBACK_BODY_BYTES} bytes.", 413)
        try:
            rating = FeedbackRequest.model_validate(json.loads(raw))
        except (ValueError, ValidationError):
            return refused("malformed_request", "The body is not a rating of an answer.", 400)
        try:
            check_context(rating.context, now_ms=runtime.clock(), max_lifetime_s=config.context_max_lifetime_s,
                          skew_s=config.context_skew_s, context_raw=rating.context_raw)
        except Refusal as exc:
            return refused(exc.code, exc.message, 400)
        if runtime.store is None:
            return refused("unsupported", "This service keeps no threads, so it holds no answer to rate.", 503)
        try:
            await run_in_threadpool(file_feedback, runtime.store, rating, now_ms=int(runtime.clock()))
        except FeedbackRefused as exc:
            return refused(exc.code, exc.message, exc.status)
        except Exception:  # noqa: BLE001 - one rating that cannot be filed never takes the service down
            LOG.exception("a rating could not be filed")
            return refused("internal_error", "The rating could not be filed inside the service.", 500)
        return JSONResponse(feedback_receipt())

    async def models(request: Request) -> JSONResponse:
        from .agent.model_hints import MODELS_CONTRACT, recommended_models

        if not _authorized(request, config.service_token):
            return JSONResponse({"schema_version": MODELS_CONTRACT,
                                 "error": {"code": "unauthorized", "message": "Missing or wrong bearer token."}},
                                status_code=401, headers={"WWW-Authenticate": "Bearer"})
        return JSONResponse(recommended_models())

    async def starters(request: Request) -> JSONResponse:
        from .core.ask import StartersRequest, starters_error
        from .tools.starters import STARTERS_REF, starters_for

        def refused(code: str, message: str, status: int) -> JSONResponse:
            headers = {"WWW-Authenticate": "Bearer"} if status == 401 else None
            return JSONResponse(starters_error(code, message), status_code=status, headers=headers)

        if not _authorized(request, config.service_token):
            return refused("unauthorized", "Missing or wrong bearer token.", 401)
        raw = await request.body()
        if len(raw) > MAX_STARTERS_BODY_BYTES:
            return refused("malformed_request", f"The body is larger than {MAX_STARTERS_BODY_BYTES} bytes.", 413)
        try:
            body = json.loads(raw)
        except ValueError:
            return refused("malformed_request", "The body is not JSON.", 400)
        # under credentials only the failed rule is named: a message would quote the key
        problems = schemas.errors(body, STARTERS_REQUEST_REF, secret_paths=("credentials",))
        if problems:
            return refused("malformed_request", f"The body is not a starters request: {problems[0]}", 400)
        try:
            asked = StartersRequest.model_validate(body)
        except ValidationError:
            return refused("malformed_request", "The body is not a starters request.", 400)
        try:
            check_context(asked.context, now_ms=runtime.clock(), max_lifetime_s=config.context_max_lifetime_s,
                          skew_s=config.context_skew_s, context_raw=asked.context_raw)
        except Refusal as exc:
            return refused(exc.code, exc.message, 400)
        if runtime.ng_factory is None:
            return refused("ng_not_configured", "No NG client is installed in this service, so nothing can be read.",
                           503)

        def work() -> dict[str, Any]:
            from .agent.runner import default_registry

            return starters_for(asked, runtime, default_registry().names())

        try:
            answer = await run_in_threadpool(work)
        except Refusal as exc:
            return refused(exc.code, exc.message, 503 if exc.code in ("ng_not_configured", "unsupported") else 400)
        except Exception:  # noqa: BLE001 - one broken request answers an error, it never takes the service down
            LOG.exception("the starters could not be made")
            return refused("internal_error", "The starters could not be made inside the service.", 500)
        problems = schemas.errors(answer, STARTERS_REF)
        if problems:
            LOG.error("the starters broke starters.json: %s", problems[:3])
            return refused("internal_error", "The starters broke their contract and were not sent.", 500)
        return JSONResponse(answer)

    async def suggest(request: Request) -> JSONResponse:
        from .core.ask import SuggestRequest, suggest_error
        from .tools.suggest import SUGGEST_REF, suggest_for

        def refused(code: str, message: str, status: int) -> JSONResponse:
            headers = {"WWW-Authenticate": "Bearer"} if status == 401 else None
            return JSONResponse(suggest_error(code, message), status_code=status, headers=headers)

        if not _authorized(request, config.service_token):
            return refused("unauthorized", "Missing or wrong bearer token.", 401)
        raw = await request.body()
        if len(raw) > MAX_SUGGEST_BODY_BYTES:
            return refused("malformed_request", f"The body is larger than {MAX_SUGGEST_BODY_BYTES} bytes.", 413)
        try:
            body = json.loads(raw)
        except ValueError:
            return refused("malformed_request", "The body is not JSON.", 400)
        # under credentials only the failed rule is named: a message would quote the key
        problems = schemas.errors(body, SUGGEST_REQUEST_REF, secret_paths=("credentials",))
        if problems:
            return refused("malformed_request", f"The body is not a suggest request: {problems[0]}", 400)
        try:
            asked = SuggestRequest.model_validate(body)
        except ValidationError:
            return refused("malformed_request", "The body is not a suggest request.", 400)
        try:
            check_context(asked.context, now_ms=runtime.clock(), max_lifetime_s=config.context_max_lifetime_s,
                          skew_s=config.context_skew_s, context_raw=asked.context_raw)
        except Refusal as exc:
            return refused(exc.code, exc.message, 400)
        if asked.context.thread_id is None:
            return refused("context_invalid", "Suggestions belong to a chat thread; this context names none.", 400)
        if runtime.ng_factory is None:
            return refused("ng_not_configured", "No NG client is installed in this service, so nothing can be "
                                                "suggested.", 503)
        try:
            answer = await run_in_threadpool(suggest_for, asked, runtime)
        except Refusal as exc:
            return refused(exc.code, exc.message, _SUGGEST_STATUS.get(exc.code, 400))
        except Exception:  # noqa: BLE001 - one broken request answers an error, it never takes the service down
            LOG.exception("the suggestions could not be made")
            return refused("internal_error", "The suggestions could not be made inside the service.", 500)
        problems = schemas.errors(answer, SUGGEST_REF)
        if problems:
            LOG.error("the suggestions broke suggest.json: %s", problems[:3])
            return refused("internal_error", "The suggestions broke their contract and were not sent.", 500)
        return JSONResponse(answer)

    check = model_check or (lambda body: check_saved_model(body, prompt_profile=config.prompt_profile))

    async def check_model_route(request: Request) -> JSONResponse:
        def refused(code: str, message: str, status: int) -> JSONResponse:
            headers = {"WWW-Authenticate": "Bearer"} if status == 401 else None
            return JSONResponse(model_check_error(code, message), status_code=status, headers=headers)

        if not _authorized(request, config.service_token):
            return refused("unauthorized", "Missing or wrong bearer token.", 401)
        raw = await request.body()
        if len(raw) > MAX_CHECK_BODY_BYTES:
            return refused("malformed_request", f"The body is larger than {MAX_CHECK_BODY_BYTES} bytes.", 413)
        try:
            body = json.loads(raw)
        except ValueError:
            return refused("malformed_request", "The body is not JSON.", 400)
        # under model only the failed rule is named: a message would quote the key
        problems = schemas.errors(body, MODEL_CHECK_REF, secret_paths=("model",))
        if problems:
            return refused("malformed_request", f"The body is not a model check: {problems[0]}", 400)
        try:
            verdict = await run_in_threadpool(check, body)
        except ValidationError:
            return refused("malformed_request", "The body is not a model check: the model settings do not fit.", 400)
        except Exception as exc:  # noqa: BLE001 - one broken check answers an error, it never takes the service down
            LOG.error("the model check failed inside the service (%s)", type(exc).__name__)
            return refused("internal_error", "The model check failed inside the service.", 500)
        problems = schemas.errors(verdict, MODEL_CHECK_RESULT_REF)
        if problems:
            LOG.error("the model check answered a verdict that breaks model-check.json: %s", problems[:3])
            return refused("internal_error", "The verdict of the model check broke its contract and was not sent.",
                           500)
        return JSONResponse(verdict)

    def mcp_refused(code: str, message: str, status: int) -> JSONResponse:
        from .mcp import service_error

        headers = {"WWW-Authenticate": "Bearer"} if status == 401 else None
        return JSONResponse(service_error(code, message), status_code=status, headers=headers)

    #: The tool list is the same for the whole life of the service: built on first use, checked once.
    listed: dict[str, Any] = {}

    def mcp_list() -> dict[str, Any]:
        from .agent.runner import default_registry
        from .mcp import TOOL_LIST_REF, tool_list

        if "tools" not in listed:
            document = tool_list(default_registry())
            problems = schemas.errors(document, TOOL_LIST_REF)
            if problems:
                raise ValueError(f"the MCP tool list breaks mcp-context.json: {problems[:3]}")
            listed["tools"] = document
        return listed["tools"]

    async def mcp_tools(request: Request) -> JSONResponse:
        if not _authorized(request, config.service_token):
            return mcp_refused("unauthorized", "Missing or wrong bearer token.", 401)
        try:
            return JSONResponse(await run_in_threadpool(mcp_list))
        except Exception:  # noqa: BLE001 - a list that cannot be built is said, never half sent
            LOG.exception("the MCP tool list could not be built")
            return mcp_refused("internal_error", "The tool list could not be built inside the service.", 500)

    async def mcp_call(request: Request) -> JSONResponse:
        from .agent.runner import default_registry
        from .mcp import CALL_ANSWER_REF, CALL_REF, McpCallRequest, run_call

        if not _authorized(request, config.service_token):
            return mcp_refused("unauthorized", "Missing or wrong bearer token.", 401)
        raw = await request.body()
        if len(raw) > MAX_MCP_BODY_BYTES:
            return mcp_refused("malformed_request", f"The body is larger than {MAX_MCP_BODY_BYTES} bytes.", 413)
        try:
            body = json.loads(raw)
        except ValueError:
            return mcp_refused("malformed_request", "The body is not JSON.", 400)
        # under credentials only the failed rule is named: a message would quote the key
        problems = schemas.errors(body, CALL_REF, secret_paths=("credentials",))
        if problems:
            return mcp_refused("malformed_request", f"The body is not an MCP call: {problems[0]}", 400)
        try:
            call_request = McpCallRequest.model_validate(body)
        except ValidationError:
            return mcp_refused("malformed_request", "The body is not an MCP call.", 400)
        def work() -> dict[str, Any]:
            # the first call loads the tool modules, which is no work for the event loop
            return run_call(call_request, runtime, default_registry())

        try:
            answer = await run_in_threadpool(work)
        except Exception:  # noqa: BLE001 - one broken call answers an error, it never takes the service down
            LOG.exception("an MCP call of %s failed inside the service", call_request.tool[:64])
            return mcp_refused("internal_error", "The call failed inside the service.", 500)
        problems = schemas.errors(answer, CALL_ANSWER_REF)
        if problems:
            LOG.error("an MCP call of %s answered what breaks mcp-context.json: %s", call_request.tool[:64],
                      problems[:3])
            return mcp_refused("internal_error", "The answer broke its contract and was not sent.", 500)
        return JSONResponse(answer)

    @contextlib.asynccontextmanager
    async def lifespan(_app: Starlette) -> AsyncIterator[None]:
        try:
            yield
        finally:
            if owns_runtime:
                runtime.close()

    return Starlette(routes=[
        Route("/v1/health", health, methods=["GET"]),
        Route("/v1/ask", ask, methods=["POST"]),
        Route("/v1/data", data, methods=["POST"]),
        Route("/v1/model/check", check_model_route, methods=["POST"]),
        Route("/v1/feedback", feedback, methods=["POST"]),
        Route("/v1/models", models, methods=["GET"]),
        Route("/v1/starters", starters, methods=["POST"]),
        Route("/v1/suggest", suggest, methods=["POST"]),
        Route("/v1/mcp/tools", mcp_tools, methods=["GET"]),
        Route("/v1/mcp/call", mcp_call, methods=["POST"]),
    ], lifespan=lifespan)
