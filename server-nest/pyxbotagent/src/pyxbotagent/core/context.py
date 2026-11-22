"""Call context and credentials: trust rests on the bearer token and short validity, not a signature; this never replaces NG's own permission checks, and credentials are never stored or logged."""

from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass
from typing import Annotated, Any, ClassVar, Literal

from pydantic import AfterValidator, Field

from .errors import Refusal
from .model import (CALL_CONTEXT_CONTRACT, EpochMs, IanaTimezone, McpContextId, NonEmptyStr, PositiveInt, Sha256Hex,
                    Uuid, XbotModel, is_lower_hex)
from .period import is_zone

Channel = Literal["chat", "mcp", "dev"]


def _check_nonce(value: str) -> str:
    if not is_lower_hex(value, 32):
        raise ValueError("a nonce is 32 lowercase hex characters")
    return value


Nonce = Annotated[str, AfterValidator(_check_nonce)]


class Client(XbotModel):
    kind: Literal["ng-ui", "mcp-client", "harness", "dev"]
    name: str | None = Field(default=None, max_length=128)
    version: str | None = Field(default=None, max_length=64)


class Signature(XbotModel):
    alg: Literal["HMAC-SHA256"] = "HMAC-SHA256"
    key_id: NonEmptyStr
    value: Sha256Hex


class StoredContext(XbotModel):
    """The ownership part of a context, as an owner row carries it."""

    installation_id: NonEmptyStr
    user_id: PositiveInt
    thread_id: Uuid | None = None
    mcp_context_id: McpContextId | None = None
    turn_seq: PositiveInt | None = None
    channel: Channel


class CallContext(XbotModel):
    schema_version: Literal["agent.call-context/1"] = CALL_CONTEXT_CONTRACT
    installation_id: NonEmptyStr
    user_id: PositiveInt
    group_ids: list[PositiveInt] = Field(default_factory=list)
    thread_id: Uuid | None = None
    mcp_context_id: McpContextId | None = None
    turn_seq: PositiveInt | None = None
    timezone: IanaTimezone
    channel: Channel
    client: Client
    issued_at: EpochMs
    expires_at: EpochMs
    nonce: Nonce | None = None
    signature: Signature | None = None
    #: Where NG's UI is reached from outside it (NG's ALERTING_XORMON_URL); accepted before Nest sends it so older calls don't break.
    ui_base: str | None = Field(default=None, min_length=1, max_length=512)

    omit_when_none: ClassVar[frozenset[str]] = frozenset({"nonce", "ui_base"})

    def stored(self) -> StoredContext:
        return StoredContext(installation_id=self.installation_id, user_id=self.user_id, thread_id=self.thread_id,
                             mcp_context_id=self.mcp_context_id, turn_seq=self.turn_seq, channel=self.channel)

    def with_turn(self, turn_seq: int | None) -> "CallContext":
        """The same context inside one turn (sub-calls inherit everything else unchanged)."""
        return CallContext.model_validate({**self.model_dump(), "turn_seq": turn_seq})


class ModelConfig(XbotModel):
    """The model configuration from NG settings (LLM_*), decrypted by Nest; kept for one turn only."""

    provider: NonEmptyStr
    model: NonEmptyStr
    endpoint: NonEmptyStr
    api_key: str | None = Field(default=None, repr=False)
    project_id: str | None = None
    enabled: bool
    source: Literal["ng-settings", "env-override"]


class Credentials(XbotModel):
    """The NG API key of this call (the chat window's temporary key, or an MCP caller's own), the NG address and
    the model configuration. Only the NG client and the model adapter of this call read them."""

    ng_api_key: str = Field(min_length=16, max_length=128, repr=False)
    ng_base_url: str | None = None
    model: ModelConfig | None = None


def check_context(ctx: CallContext, *, now_ms: int, max_lifetime_s: int, skew_s: int = 30,
                  context_raw: str | None = None) -> None:
    """Validates a context; rejects an expired, malformed, or mis-owned one, or one carrying a signature (signatures aren't verified here)."""
    if ctx.expires_at <= ctx.issued_at:
        raise Refusal("context_invalid", "The context expires before it was issued.")
    if ctx.issued_at > now_ms + skew_s * 1000:
        raise Refusal("context_invalid", "The context was issued in the future; check the clocks of Nest and the agent.")
    if ctx.expires_at - ctx.issued_at > max_lifetime_s * 1000:
        raise Refusal("context_invalid", f"The context lives {(ctx.expires_at - ctx.issued_at) // 1000} s; this "
                                         f"service accepts at most {max_lifetime_s} s.")
    if now_ms >= ctx.expires_at:
        raise Refusal("context_expired", "The context has expired; Nest issues a new one with the next call.")
    if (ctx.thread_id is None) == (ctx.mcp_context_id is None):
        raise Refusal("context_invalid", "A context names exactly one owner: a thread (chat) or a tool context (MCP).")
    if ctx.channel == "mcp" and ctx.mcp_context_id is None:
        raise Refusal("context_invalid", "An MCP context names its tool context.")
    if ctx.channel == "chat" and ctx.thread_id is None:
        raise Refusal("context_invalid", "A chat context names its thread.")
    if ctx.signature is not None or context_raw is not None:
        raise Refusal("context_invalid", "This service does not verify context signatures; send none.")
    if not is_zone(ctx.timezone):
        raise Refusal("context_invalid", f"{ctx.timezone!r} is not an IANA time zone.")


@dataclass(frozen=True)
class Owner:
    """Who stored things belong to: a chat thread or an MCP tool context, of one user on one installation."""

    kind: Literal["thread", "mcp_context"]
    id: str
    installation_id: str
    user_id: int


def owner_of(ctx: CallContext) -> Owner:
    """The owner a context speaks for; a context naming both or neither is refused."""
    if ctx.thread_id is not None and ctx.mcp_context_id is None:
        return Owner("thread", ctx.thread_id, ctx.installation_id, ctx.user_id)
    if ctx.mcp_context_id is not None and ctx.thread_id is None:
        return Owner("mcp_context", ctx.mcp_context_id, ctx.installation_id, ctx.user_id)
    raise Refusal("context_invalid", "A context names exactly one owner: a thread (chat) or a tool context (MCP).")


def same_owner(ctx: CallContext, *, installation_id: str, user_id: int, owner_id: str) -> bool:
    """True when a stored owner row (installation, user, thread or tool context id) belongs to this caller."""
    owner = owner_of(ctx)
    return (owner.installation_id == installation_id and owner.user_id == user_id and owner.id == owner_id)


def check_owner(ctx: CallContext, *, installation_id: str, user_id: int, owner_id: str) -> None:
    """Refuse a stored thing whose owner row belongs to another installation, user, thread or tool context."""
    if not same_owner(ctx, installation_id=installation_id, user_id=user_id, owner_id=owner_id):
        raise Refusal("ref_not_in_context", "That belongs to another thread, tool context or user.")


def request_digest(message: str, answer_to: Any, bindings: Any = None) -> str:
    """Digest of a turn's request; picks count only by position/text/item (not window hints), and omitting picks keeps the pre-picks digest for backward compatibility."""
    if hasattr(answer_to, "to_json"):
        answer_to = answer_to.to_json()
    body: dict[str, Any] = {"message": message, "answer_to": answer_to}
    if bindings:
        picked = []
        for one in bindings:
            one = one.to_json() if hasattr(one, "to_json") else dict(one)
            picked.append({"type": one["type"], "range": {"start": one["range"]["start"], "end": one["range"]["end"]},
                           "text": one["text"], "target": {"item_id": one["target"]["item_id"]}})
        body["bindings"] = picked
    text = json.dumps(body, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
    return hashlib.sha256(text.encode("utf-8")).hexdigest()
