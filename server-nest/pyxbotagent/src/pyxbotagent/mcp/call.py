"""One MCP tool call: from Nest's request (POST /v1/mcp/call) to the body the client receives.

Runs in a tool context named by context_id (from begin_context), or the caller's implicit one shared by every
conversation on that API key. A ref belongs to whichever context handed it out: held by another of the caller's
contexts it's ref_not_in_context, from before a restart (implicit context only) it's context_expired, otherwise
unknown_ref.

The body is McpToolAnswer, McpBeginContextAnswer, or McpToolError, checked against its schema; is_error is decided
in one place (`answered`), true exactly for McpToolError.
"""

from __future__ import annotations

import hashlib
import logging
import time
from typing import Annotated, Any, Literal

from pydantic import AfterValidator, Field

from ..core import schemas
from ..core.context import CallContext, Client, Credentials, check_context
from ..core.deadline import TimedNg
from ..core.errors import Refusal, RefusalBody
from ..core.ids import new_mcp_context_id, parse_ref, refs_in
from ..core.model import TOOLS_CONTRACT, EpochMs, IanaTimezone, NonEmptyStr, PositiveInt, XbotModel, check_mcp_context_id
from ..core.protocols import ToolCtx
from ..core.refs import HOUR_MS
from ..core.runtime import Runtime
from ..core.threads import ToolCall, ToolContext
from ..core.asked_unit import OUTPUT_UNIT
from ..tools.registry import CARRIED, Registry
from .instructions import BEGIN_CONTEXT, INSTRUCTIONS
from .tools import BEGIN_INPUT_REF, CONTEXT_ARG, ERROR_REF, MCP_CONTRACT, answer_ref_of, mcp_tool_names

LOG = logging.getLogger("pyxbotagent.mcp")

DAY_MS = 24 * HOUR_MS
#: Call timeout: shorter than the client's 60s and Nest's 55s, so a slow call ends here with a refusal, not a
#: transport error.
CALL_BUDGET_S = 45.0
CALL_REF = "mcp-context#/$defs/McpCallRequest"
CALL_ANSWER_REF = "mcp-context#/$defs/McpCallAnswer"
SERVICE_ERROR_REF = "mcp-context#/$defs/McpServiceError"

IMPLICIT_NOTE = ("No context_id was sent, so this call ran in the implicit tool context of your API key, which every "
                 "conversation over that key shares: the refs any of them was given are taken here too. Call "
                 "begin_context once per conversation and send its context_id with every call.")
CONTEXT_GONE = ("This conversation's tool context is no longer held: the service keeps tool contexts only in memory, "
                "and it was restarted, the context was unused too long, or newer contexts of yours took its place.")
CONTEXT_GONE_NEXT = ("Call begin_context for a new context_id and find the objects again; the refs of the old context "
                     "name nothing now.")
REF_FROM_BEFORE = ("That was found before the service restarted, and the service keeps what it finds only in memory, "
                   "so it has to be found again.")
REF_ELSEWHERE = "That was found in another conversation, so it cannot be used in this one; it has to be found again."
REF_ELSEWHERE_NEXT = ("A ref lives only in the tool context that handed it out: send the context_id it came with, or "
                      "find the object again in this context.")
REF_UNKNOWN_NEXT = ("This context never handed out that ref: find the object again in this context, and send refs "
                    "exactly as this context's answers gave them.")
NO_STORE = "This service keeps no tool contexts, so no tool can be called over MCP."
NO_NG = "No NG client is installed in this service, so nothing can be read."


def _check_key_digest(value: str) -> str:
    if not (16 <= len(value) <= 64 and all(ch in "0123456789abcdef" for ch in value)):
        raise ValueError("a key digest is 16 to 64 lowercase hex characters")
    return value


KeyDigest = Annotated[str, AfterValidator(_check_key_digest)]


class McpCaller(XbotModel):
    """mcp-context.json McpCaller: who calls, as Nest knows it from the API key."""

    installation_id: NonEmptyStr
    user_id: PositiveInt
    group_ids: list[PositiveInt]
    timezone: IanaTimezone
    api_key_digest: KeyDigest
    client: Client
    issued_at: EpochMs
    expires_at: EpochMs
    ui_base: str | None = Field(default=None, min_length=1, max_length=512)


class McpCallRequest(XbotModel):
    """mcp-context.json McpCallRequest: one tool call as Nest forwards it."""

    schema_version: Literal["agent.mcp/1"] = MCP_CONTRACT
    tool: str = Field(min_length=1, max_length=128)
    arguments: dict[str, Any]
    caller: McpCaller
    credentials: Credentials


def answered(body: dict[str, Any]) -> dict[str, Any]:
    """McpCallAnswer: the body plus is_error (true exactly for McpToolError) - the one place that's decided."""
    return {"schema_version": MCP_CONTRACT, "body": body, "is_error": "error" in body}


def service_error(code: str, message: str) -> dict[str, Any]:
    """McpServiceError: a request the MCP routes could not take at all."""
    return {"schema_version": MCP_CONTRACT, "error": {"code": code, "message": message[:2000]}}


def context_note(context_id: str, *, implicit: bool, notes: list[str]) -> dict[str, Any]:
    """ContextNote: the context the call ran in, and what the client should know about it."""
    return {"context_id": context_id, "implicit": implicit, "note": " ".join(notes) if notes else None}


def tool_error(tool: str, refusal: RefusalBody, note: dict[str, Any] | None) -> dict[str, Any]:
    """McpToolError: a refusal of the tool or of its context."""
    return {"contract": TOOLS_CONTRACT, "tool": tool, "error": refusal.to_json(), "context": note}


def refused(tool: str, code: str, message: str, note: dict[str, Any] | None = None, *, detail: Any = None,
            next_step: str | None = None) -> dict[str, Any]:
    return answered(tool_error(tool, Refusal(code, message, detail=detail, next_step=next_step).body(tool=tool), note))


def implicit_context_id(caller: McpCaller) -> str:
    """The implicit context id for this caller's key: stable per key+user+installation, unique to them."""
    material = "\x00".join(("pyxbotagent-mcp-implicit/1", caller.installation_id, str(caller.user_id),
                            caller.api_key_digest))
    return "tc_" + hashlib.sha256(material.encode("utf-8")).hexdigest()[:32]


def call_context(caller: McpCaller, context_id: str) -> CallContext:
    """The call context of one MCP call in one tool context: no thread, no turn."""
    return CallContext(installation_id=caller.installation_id, user_id=caller.user_id, group_ids=caller.group_ids,
                       thread_id=None, mcp_context_id=context_id, turn_seq=None, timezone=caller.timezone,
                       channel="mcp", client=caller.client, issued_at=caller.issued_at, expires_at=caller.expires_at,
                       ui_base=caller.ui_base)


def _is_context_id(value: Any) -> bool:
    try:
        check_mcp_context_id(value)
    except (ValueError, TypeError, AttributeError):
        return False
    return True


def _held(store: Any, ctx: CallContext, ref: str) -> bool:
    """Whether the context holds `ref` (of any kind a tool takes)."""
    parsed = parse_ref(ref)
    getters = {"o": store.get_object_ref, "s": store.get_selection, "r": store.get_result, "m": store.get_measure_ref,
               "p": store.get_measure_ref}
    if parsed is None or parsed[0] not in getters:
        return False
    try:
        getters[parsed[0]](ctx, ref)
    except Refusal:
        return False
    return True


def placed(refusal: RefusalBody, *, tool: str, args: dict[str, Any], store: Any, ctx: CallContext,
           implicit: bool) -> RefusalBody:
    """A tool's unknown_ref made more specific from what the store knows: context_expired if the ref predates this
    run (implicit context only), ref_not_in_context if another of the caller's open contexts holds it, else left as
    unknown_ref."""
    if refusal.code != "unknown_ref":
        return refusal
    missing = [ref for ref in refs_in(args) if not _held(store, ctx, ref)]
    # only the implicit context outlives a restart
    older = [ref for ref in missing if store.issued_before_start(ctx, ref)] if implicit else []
    if older:
        return Refusal("context_expired", REF_FROM_BEFORE, detail={"refs": older[:20]},
                       next_step=CONTEXT_GONE_NEXT).body(tool=tool)
    holding = getattr(store, "mcp_contexts_holding", None)
    elsewhere: dict[str, list[str]] = {}
    for ref in missing if callable(holding) else []:
        ids = holding(ctx, ref)
        if ids:
            elsewhere[ref] = ids[:5]
    if elsewhere:
        return Refusal("ref_not_in_context", REF_ELSEWHERE, detail={"refs": dict(list(elsewhere.items())[:20])},
                       next_step=REF_ELSEWHERE_NEXT).body(tool=tool)
    if not missing:
        return refusal
    return Refusal("unknown_ref", refusal.message, detail=refusal.detail, next_step=REF_UNKNOWN_NEXT).body(tool=tool)


def _checked(tool: str, body: dict[str, Any], note: dict[str, Any] | None) -> dict[str, Any]:
    """The body if it matches its schema, else a refusal saying the answer broke its own contract."""
    ref = ERROR_REF if "error" in body else answer_ref_of(tool)
    problems = schemas.errors(body, ref)
    if not problems:
        return answered(body)
    LOG.error("the MCP answer of %s broke %s: %s", tool, ref, problems[:3])
    return refused(tool, "internal_error", f"The answer of {tool} broke its contract and was not sent.", note)


def _record(store: Any, ctx: CallContext, call: ToolCall) -> None:
    """Records the call in the context's history; a failure to record never fails the answer."""
    try:
        store.record_tool_call(ctx, call)
    except Exception:  # noqa: BLE001 - the answer stands without its record
        LOG.warning("an MCP call of %s could not be recorded in its tool context", call.tool)


def _catalog(runtime: Runtime) -> Any:
    if runtime.catalog is not None:
        return runtime.catalog
    from ..agent.runner import _NoCatalog

    return _NoCatalog()


def _close(client: Any) -> None:
    close = getattr(client, "close", None)
    if callable(close):
        try:
            close()
        except Exception:  # noqa: BLE001 - a client that does not close cleanly changes no answer
            LOG.warning("an NG client of an MCP call did not close cleanly")


def _new_context(caller: McpCaller, context_id: str, *, implicit: bool, label: str | None, now_ms: int,
                 idle_ms: int) -> ToolContext:
    return ToolContext(context_id=context_id, installation_id=caller.installation_id, user_id=caller.user_id,
                       api_key_digest=caller.api_key_digest, implicit=implicit, label=label, client=caller.client,
                       created_at=now_ms, last_activity_at=now_ms, expires_at=now_ms + idle_ms)


def run_call(request: McpCallRequest, runtime: Runtime, registry: Registry, *,
             budget_s: float = CALL_BUDGET_S) -> dict[str, Any]:
    """Runs one MCP call end to end and returns its McpCallAnswer."""
    name = request.tool
    offered = mcp_tool_names(registry)
    if name not in offered:
        return refused(name, "unknown_tool", "That is not a tool of this service.", detail={"tools": offered},
                       next_step="Call one of the tools the service lists.")
    args = dict(request.arguments)
    # the chat's own words (its turns, its conversion): no MCP call runs or keeps them
    args.pop(CARRIED, None)
    args.pop(OUTPUT_UNIT, None)
    asked_context = None if name == BEGIN_CONTEXT else args.pop(CONTEXT_ARG, None)
    if asked_context is not None and not _is_context_id(asked_context):
        return refused(name, "malformed_request", "The context of this call is not one the service hands out.",
                       next_step="Send context_id exactly as begin_context answered it (tc_ and 32 hex), or none.")
    store = runtime.store
    if store is None or not callable(getattr(store, "enter_mcp_context", None)):
        return refused(name, "unsupported", NO_STORE)

    caller = request.caller
    now = int(runtime.clock())
    idle_ms = runtime.config.retention.thread_inactivity_days * DAY_MS
    if name == BEGIN_CONTEXT:
        context_id = new_mcp_context_id()
    else:
        context_id = asked_context if asked_context is not None else implicit_context_id(caller)
    ctx = call_context(caller, context_id)
    config = runtime.config
    try:
        check_context(ctx, now_ms=now, max_lifetime_s=config.context_max_lifetime_s, skew_s=config.context_skew_s)
    except Refusal as exc:
        return refused(name, exc.code, exc.message)

    if name == BEGIN_CONTEXT:
        return _begin(request, runtime, ctx, args, now_ms=now, idle_ms=idle_ms)

    if asked_context is not None:
        record = store.enter_mcp_context(ctx, now_ms=now, idle_ms=idle_ms)
        if record is None:
            return refused(name, "context_expired", CONTEXT_GONE, next_step=CONTEXT_GONE_NEXT)
    else:
        record = store.open_implicit_mcp_context(
            ctx, _new_context(caller, context_id, implicit=True, label=None, now_ms=now, idle_ms=idle_ms),
            now_ms=now, idle_ms=idle_ms)
    try:
        return _run_in_context(request, runtime, registry, ctx, record, args, now=now, budget_s=budget_s)
    finally:
        store.leave_mcp_context(ctx)


def _run_in_context(request: McpCallRequest, runtime: Runtime, registry: Registry, ctx: CallContext,
                    record: ToolContext, args: dict[str, Any], *, now: int, budget_s: float) -> dict[str, Any]:
    """The call inside the context it entered: the NG client of the caller, the tool, the record of the call."""
    name = request.tool
    store = runtime.store
    context_id = record.context_id
    notes = [IMPLICIT_NOTE] if record.implicit else []

    factory = runtime.ng_factory
    if factory is None:
        return refused(name, "ng_not_configured", NO_NG, context_note(context_id, implicit=record.implicit, notes=notes))
    try:
        client = factory(ctx, request.credentials)
    except Refusal as exc:
        return refused(name, exc.code, exc.message, context_note(context_id, implicit=record.implicit, notes=notes))
    note = context_note(context_id, implicit=record.implicit, notes=notes)

    started = time.monotonic()
    timed = TimedNg(client, lambda: budget_s - (time.monotonic() - started), reserve_s=0.0)
    tctx = ToolCtx(call=ctx, sentence=None, catalog=_catalog(runtime), now=runtime.clock)
    try:
        outcome = registry.call(name, tctx, store, timed, args)
    finally:
        _close(client)
    refusal = outcome.refusal
    if refusal is not None:
        refusal = placed(refusal, tool=name, args=args, store=store, ctx=ctx, implicit=record.implicit)
    _record(store, ctx, ToolCall(turn_seq=None, step=1, tool=name, args=args, ok=outcome.ok,
                                 refusal_code=refusal.code if refusal is not None else None,
                                 refs_out=outcome.refs_out(), ng_calls=outcome.ng_calls,
                                 answer_bytes=outcome.answer_bytes, ms=outcome.ms, at=now))
    if outcome.answer is not None:
        body = {"answer": outcome.answer.to_json(), "context": note}
    else:
        assert refusal is not None
        body = tool_error(name, refusal, note)
    return _checked(name, body, note)


def _begin(request: McpCallRequest, runtime: Runtime, ctx: CallContext, args: dict[str, Any], *, now_ms: int,
           idle_ms: int) -> dict[str, Any]:
    """begin_context: a new tool context of the caller, its note, and the instructions again."""
    name = BEGIN_CONTEXT
    problems = schemas.errors(args, BEGIN_INPUT_REF)
    if problems:
        return refused(name, "malformed_request", f"The arguments of {name} do not match its signature: "
                                                  f"{problems[0]}", detail={"errors": problems})
    caller = request.caller
    context_id = ctx.mcp_context_id
    assert context_id is not None
    record = _new_context(caller, context_id, implicit=False, label=args.get("label"), now_ms=now_ms,
                          idle_ms=idle_ms)
    runtime.store.put_mcp_context(ctx, record)
    note = context_note(context_id, implicit=False, notes=[])
    _record(runtime.store, ctx, ToolCall(turn_seq=None, step=1, tool=name, args=args, ok=True, at=now_ms))
    body = {"answer": {"context_id": context_id, "expires_at": record.expires_at, "instructions": INSTRUCTIONS,
                       "ui_base": caller.ui_base},
            "context": note}
    return _checked(name, body, note)


__all__ = ["CALL_ANSWER_REF", "CALL_BUDGET_S", "CALL_REF", "IMPLICIT_NOTE", "McpCallRequest", "McpCaller",
           "SERVICE_ERROR_REF", "answered", "call_context", "implicit_context_id", "placed", "run_call",
           "service_error", "tool_error"]
