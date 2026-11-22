"""Connection check: verifies a model can hold the chat's protocol (tool calls, tool_choice, context size) with a
small scripted exchange, once per (provider, endpoint, model), before the chat's first real turn with it."""

from __future__ import annotations

import json
import threading
import time
from dataclasses import dataclass, field
from typing import Any, Callable
from urllib.parse import urlsplit

import httpx
from jsonschema import Draft202012Validator
from jsonschema.exceptions import best_match

from ..core.clock import system_clock
from . import fit
from .base import PROVIDER_NAMES, AdapterError, ModelChoice, ollama_address
from .profiles import RETIRED_NAMES, is_generic
from .strict import enabled_for as strict_tools_for
from .reminders import MIN_REMINDER_S, REMINDERS, missing_call, reminder_request

#: How long a check result is kept (chosen, not measured).
SUCCESS_TTL_S = 3600.0
FAILURE_TTL_S = 120.0
#: Minimum context to allow; catches Ollama's 4096 default for direct adapter use.
MIN_CONTEXT_TOKENS = 32_768
#: Time the first real call needs after the check runs (not measured).
MIN_CALL_S = 5.0
#: How long the question to Ollama about the context may take.
PROBE_TIMEOUT_S = 5.0

HOST = "app01"
CPU_PERCENT = 42.5

LOOKUP_TOOL: dict[str, Any] = {
    "name": "find_host",
    "description": "Find a host by its name and return what is known about it.",
    "parameters": {"type": "object",
                   "properties": {"name": {"type": "string", "description": "The host name, as the user wrote it."}},
                   "required": ["name"], "additionalProperties": False},
}
ANSWER_TOOL: dict[str, Any] = {
    "name": "give_answer",
    "description": "Give the final answer about one host.",
    "parameters": {"type": "object",
                   "properties": {"host": {"type": "string", "description": "The host the answer is about."},
                                  "cpu_percent": {"type": "number", "description": "Its CPU load in percent."},
                                  "sentence": {"type": ["string", "null"],
                                               "description": "The answer in one sentence."}},
                   "required": ["host", "cpu_percent"], "additionalProperties": False},
}
_SYSTEM = "You answer only by calling the offered tools. Never answer in plain text."
_QUESTION = f"What is the CPU load of host {HOST}? Look the host up with find_host first."
_FINISH = "Now give the final answer with give_answer."


@dataclass(frozen=True)
class Verification:
    """What the check found: the verified record, the refusal (if not admitted), and what the server told about
    tool_choice and context."""

    verified: dict[str, Any]
    refusal: str | None = None
    code: str = "unsupported"
    tool_choice_ignored: bool = False
    transient: bool = False
    served_context: int | None = None
    fixed_part: fit.FixedPart | None = None
    checked_input_tokens: int | None = None

    @property
    def admitted(self) -> bool:
        return bool(self.verified.get("admitted"))


Key = tuple[str, str, str]


def key_of(choice: ModelChoice) -> Key:
    """What a check is kept by: the provider, the address and the model name (never the key)."""
    return (choice.config.provider, choice.endpoint, choice.config.model)


class VerificationCache:
    """The results of the checks of this process, each kept for its time; one check at a time per model."""

    def __init__(self, *, clock: Callable[[], float] = time.monotonic, success_ttl_s: float = SUCCESS_TTL_S,
                 failure_ttl_s: float = FAILURE_TTL_S) -> None:
        self._clock = clock
        self._ttl = {True: float(success_ttl_s), False: float(failure_ttl_s)}
        self._entries: dict[Key, tuple[float, Verification]] = {}
        self._locks: dict[Key, threading.Lock] = {}
        self._guard = threading.Lock()

    def get(self, key: Key) -> Verification | None:
        with self._guard:
            entry = self._entries.get(key)
            if entry is None:
                return None
            if self._clock() >= entry[0]:
                del self._entries[key]
                return None
            return entry[1]

    def put(self, key: Key, verification: Verification) -> None:
        if verification.transient:
            return
        with self._guard:
            self._entries[key] = (self._clock() + self._ttl[verification.admitted], verification)

    def lock(self, key: Key) -> threading.Lock:
        with self._guard:
            return self._locks.setdefault(key, threading.Lock())

    def clear(self) -> None:
        with self._guard:
            self._entries.clear()


#: The checks of this process.
CACHE = VerificationCache()


def verification_of(choice: ModelChoice, cache: VerificationCache = CACHE) -> Verification | None:
    return cache.get(key_of(choice))


class _OutOfTime(Exception):
    pass


class _CountMissing(Exception):
    """Server's token count didn't arrive and the estimate alone would refuse the model; `failure`/`note` say why."""

    def __init__(self, failure: AdapterError, note: dict[str, Any]) -> None:
        super().__init__(failure.message)
        self.failure = failure
        self.note = note


def _host_of(endpoint: str) -> str:
    """The server of an address as a sentence may name it: no user or password, no path, no query."""
    netloc = urlsplit(endpoint).netloc
    return netloc.rsplit("@", 1)[-1] or endpoint.split("?", 1)[0]


def _who(choice: ModelChoice) -> str:
    provider = PROVIDER_NAMES.get(choice.config.provider, choice.config.provider)
    return f"The model '{choice.config.model}' ({provider} at {_host_of(choice.endpoint)})"


def _in_a_sentence(message: str) -> str:
    """An adapter's message said after a colon."""
    return message[:1].lower() + message[1:]


def _schema_error(tool: dict[str, Any], arguments: Any) -> str | None:
    error = best_match(Draft202012Validator(tool["parameters"]).iter_errors(arguments))
    return None if error is None else error.message[:200]


def _check(name: str, ok: bool, note: str | None = None) -> dict[str, Any]:
    return {"name": name, "ok": bool(ok), "note": note}


def _message(role: str, content: str | None, *, tool_calls: list[dict[str, Any]] | None = None,
             tool_call_id: str | None = None, provider_extra: dict[str, Any] | None = None) -> dict[str, Any]:
    return {"role": role, "content": content, "tool_calls": tool_calls, "tool_call_id": tool_call_id,
            "provider_extra": provider_extra, "cache_boundary": False}


def _request(choice: ModelChoice, messages: list[dict[str, Any]], tools: list[dict[str, Any]], tool_choice: Any,
             call_no: int) -> dict[str, Any]:
    return {"profile_id": choice.profile_id, "messages": messages, "tools": tools, "tool_choice": tool_choice,
            "max_output_tokens": choice.limit("max_output_tokens"), "stream": False,
            "metadata": {"thread_id": None, "turn_seq": None, "call_no": call_no}}


def _said(answers: list[dict[str, Any]], wanted: str) -> str:
    """What the model gave instead of the call of `wanted`, for a sentence."""
    plain = sum(1 for one in answers if not one.get("tool_calls"))
    others = [str(call.get("name") or "?") for one in answers for call in one.get("tool_calls") or []
              if call.get("name") != wanted]
    parts = []
    if plain:
        parts.append(f"answered in plain text {plain} time{'s' if plain > 1 else ''}")
    if others:
        parts.append(f"called another tool ({', '.join(dict.fromkeys(others))}) {len(others)} "
                     f"time{'s' if len(others) > 1 else ''}")
    return " and ".join(parts) or "gave no answer"


def check_model(choice: ModelChoice, make: Callable[..., Any], *, budget_s: float,
                transport: httpx.BaseTransport | None = None, now_ms: Callable[[], int] = system_clock,
                chat_request_tokens: int | None = None) -> Verification:
    """Runs the scripted check against a fresh adapter made by `make`, within `budget_s`; `chat_request_tokens`
    (the chat's smallest request) is checked against the model's real context."""
    adapter = make(choice, transport=transport)
    send = getattr(adapter, "complete_once", None) or adapter.complete
    started = time.monotonic()
    request_limit = float(choice.limit("request_timeout_s"))
    checks: list[dict[str, Any]] = []
    answers_seen: list[dict[str, Any]] = []

    def left() -> float:
        return float(budget_s) - (time.monotonic() - started)

    def ask(request: dict[str, Any]) -> list[dict[str, Any]]:
        answers: list[dict[str, Any]] = []
        current = request
        for attempt in range(1 + REMINDERS):
            if attempt and left() < MIN_REMINDER_S:
                break
            timeout = min(request_limit, left())
            if timeout < 1.0:
                raise _OutOfTime()
            answer = send(current, timeout_s=timeout)
            answers.append(answer)
            answers_seen.append(answer)
            if missing_call(request, answer) is None:
                break
            current = reminder_request(current, answer)
        return answers

    def done(admitted: bool, refusal: str | None = None, *, code: str = "unsupported", ignored: bool = False,
             transient: bool = False, served: int | None = None, fixed: fit.FixedPart | None = None) -> Verification:
        if answers_seen and not any(one["name"] == "usage_reported" for one in checks):
            reported = any(int((one.get("usage") or {}).get("input_tokens") or 0) > 0 for one in answers_seen)
            checks.append(_check("usage_reported", reported,
                                 None if reported else "the provider reported no token usage"))
        return Verification(verified={"at": int(now_ms()), "checks": list(checks), "admitted": admitted},
                            checked_input_tokens=chat_request_tokens,
                            refusal=refusal, code=code, tool_choice_ignored=ignored, transient=transient,
                            served_context=served, fixed_part=fixed)

    who = _who(choice)
    try:
        # 1. force a tool call; both tools are offered from the start so request 2 changes nothing a thinking model saw
        tools = [LOOKUP_TOOL, ANSWER_TOOL]
        first = _request(choice, [_message("system", _SYSTEM), _message("user", _QUESTION)], tools, "required", 1)
        answers = ask(first)
        checks.append(_check("reachable", True))
        ignored = missing_call(first, answers[0]) is not None
        last = answers[-1]
        call = next((one for one in last.get("tool_calls") or [] if one.get("name") == LOOKUP_TOOL["name"]), None)
        if call is None:
            said = _said(answers, LOOKUP_TOOL["name"])
            checks.append(_check("tool_call_roundtrip", False, f"no call of find_host: it {said}"))
            return done(False, f"{who} did not call a tool as it was asked to (it {said}), so the chat cannot use "
                               f"it: the chat works only through tool calls.", ignored=ignored)
        problem = ("its arguments were not a JSON object" if not call.get("arguments_valid", True)
                   else _schema_error(LOOKUP_TOOL, call.get("arguments")))
        if problem is None and str(call["arguments"].get("name", "")).strip().lower() != HOST:
            problem = f"it asked for '{call['arguments'].get('name')}' instead of '{HOST}'"
        if problem is not None:
            checks.append(_check("tool_call_roundtrip", False, f"find_host: {problem}"))
            return done(False, f"{who} called the tool find_host, but {problem}, so the chat cannot rely on its "
                               f"tool calls.", ignored=ignored)
        reminded = len(answers) - 1
        checks.append(_check("tool_call_roundtrip", True,
                             f"called find_host after {reminded} reminder{'s' if reminded > 1 else ''}: the provider "
                             "does not hold the model to tool_choice, so it is reminded when it slips"
                             if reminded else None))

        # 2. the final answer, asked for by name, after the tool's result
        result = json.dumps({"host": HOST, "cpu_percent": CPU_PERCENT, "unit": "%"})
        messages = first["messages"] + [
            _message("assistant", last.get("content"), provider_extra=last.get("provider_extra"),
                     tool_calls=[{"id": call["id"], "name": call["name"], "arguments": call["arguments"]}]),
            _message("tool", result, tool_call_id=call["id"]),
            _message("user", _FINISH),
        ]
        second = _request(choice, messages, tools, {"name": ANSWER_TOOL["name"]}, 2)
        finals = ask(second)
        ignored = ignored or missing_call(second, finals[0]) is not None
        # fields where adapters keep the model's reasoning, across providers
        thought = [name for name in ("reasoning_content", "reasoning", "content_with_thinking", "content_blocks")
                   if (last.get("provider_extra") or {}).get(name)]
        if thought:
            checks.append(_check("thinking_passthrough", True,
                                 f"the model's reasoning ({thought[0]}) went back with the next request and was "
                                 "accepted"))
        answer = next((one for one in finals[-1].get("tool_calls") or [] if one.get("name") == ANSWER_TOOL["name"]),
                      None)
        if answer is None:
            said = _said(finals, ANSWER_TOOL["name"])
            checks.append(_check("final_output_validates", False, f"no call of give_answer: it {said}"))
            return done(False, f"{who} did not give its final answer through the tool it was asked to call (it "
                               f"{said}), so the chat cannot use it: a turn ends only through that call.",
                        ignored=ignored)
        problem = ("its arguments were not a JSON object" if not answer.get("arguments_valid", True)
                   else _schema_error(ANSWER_TOOL, answer.get("arguments")))
        if problem is None:
            said = answer["arguments"]
            if str(said.get("host", "")).strip().lower() != HOST or said.get("cpu_percent") != CPU_PERCENT:
                problem = (f"it said host '{said.get('host')}' with {said.get('cpu_percent')} % instead of "
                           f"'{HOST}' with {CPU_PERCENT} % from the tool's result")
        if problem is not None:
            checks.append(_check("final_output_validates", False, f"give_answer: {problem}"))
            return done(False, f"{who} gave its final answer, but {problem}, so the chat cannot rely on its "
                               f"answers.", ignored=ignored)
        checks.append(_check("final_output_validates", True,
                             "give_answer was sent in its strict form, and the provider took it"
                             if strict_tools_for(choice) else None))

        # 3. the context the model really has, and what the chat's instructions and tools take of it
        served, context_check, short, code, fixed = _context(choice, transport, left, chat_request_tokens,
                                                             adapter=adapter, request_limit=request_limit)
        checks.append(context_check)
        if short is not None:
            return done(False, short, code=code, ignored=ignored, served=served)
        return done(True, ignored=ignored, served=served, fixed=fixed)
    except _CountMissing as missing:
        checks.append(missing.note)
        failure = missing.failure
        return done(False, f"{who} answered the check's tool calls, but its server did not count the chat's "
                           f"instructions and tools: {_in_a_sentence(failure.message)} By the careful estimate alone "
                           f"they would leave no room for the model's answer; only the server's own count, made with "
                           f"the model's tokenizer, can tell. Nothing was decided about the model; ask again.",
                    code="timeout" if failure.code == "timeout" else "internal_error", ignored=ignored,
                    transient=True)
    except _OutOfTime:
        if not any(one["name"] == "reachable" for one in checks):
            checks.append(_check("reachable", bool(answers_seen), "the check ran out of time"))
        return done(False, f"{who} could not be checked in the time of this request (it may still be loading); "
                           "ask again.", code="timeout", transient=True)
    except AdapterError as exc:
        if not any(one["name"] == "reachable" for one in checks):
            checks.append(_check("reachable", exc.status is not None, exc.message[:200]))
        return _failed(choice, who, exc, done)


#: What a 400 during the check most likely means, by the protocol the request was worded in.
_REFUSED_SHAPE = {
    "openai-chat-completions": " The model may not take tool calls over the OpenAI chat completions interface, "
                               "which the chat needs.",
    "anthropic-messages": " The model did not take the request as the chat words it for the Anthropic Messages "
                          "API (tools, a forced tool choice, effort or temperature).",
}

#: What a 400 during the check most likely means when the request sent the answer tool in its strict form.
STRICT_REFUSED = (" The request sent the answer tool in its strict form (strict tool use, which this model's profile "
                  "says the provider takes), so most likely the strict tool schema was refused by the provider; the "
                  "chat does not fall back to the tool without it.")


def _failed(choice: ModelChoice, who: str, exc: AdapterError, done: Callable[..., Verification]) -> Verification:
    """What a provider error during the check says: about the model (kept), or only about this moment (not kept)."""
    status = exc.status
    if exc.code == "timeout":
        return done(False, f"{who} did not answer the connection check in time ({exc.message}) - it may still be "
                           "loading; ask again.", code="timeout", transient=True)
    if status in (401, 403):
        return done(False, f"The model service at {_host_of(choice.endpoint)} refused the connection check "
                           f"({status}) - check LLM_API_KEY in Settings, XBot AI Chat.", transient=True)
    if status is None or status == 429 or status >= 500:
        return done(False, f"{who} could not be checked: {exc.message}", code="internal_error", transient=True)
    refused_shape = STRICT_REFUSED if strict_tools_for(choice) else _REFUSED_SHAPE.get(choice.protocol, "")
    hint = {404: " Check LLM_ENDPOINT and LLM_MODEL in Settings, XBot AI Chat.", 400: refused_shape}.get(status, "")
    retired = RETIRED_NAMES.get((choice.config.provider, choice.config.model))
    if retired:
        hint += f" {retired}."
    return done(False, f"{who} failed the connection check: {exc.message}{hint}")


def turn_context(profile: dict[str, Any], served: int) -> int:
    """Context a turn is held to: the smaller of what the server serves and the profile's documented limit, or just
    what's served for the generic profile, which assumes nothing about the model."""
    if is_generic(profile):
        return int(served)
    return min(int((profile.get("limits") or {}).get("context_tokens") or served), int(served))


def _context(choice: ModelChoice, transport: httpx.BaseTransport | None, left: Callable[[], float],
             chat_request_tokens: int | None = None, *, adapter: Any = None,
             request_limit: float = PROBE_TIMEOUT_S) -> tuple[int | None, dict[str, Any], str | None, str,
                                                               fit.FixedPart | None]:
    """Context served to the model, the check describing it, a refusal (with code) when it's too small, and the
    server's token count when it gave one. Raises _CountMissing when only the estimate would refuse the model and
    the server's count hasn't arrived yet."""
    if choice.config.provider != "ollama":
        if is_generic(choice.profile):
            said = _check("context_size_declared", False, "the server does not say the model's context; not checked")
        else:
            said = _check("context_size_declared", True,
                          f"{choice.limit('context_tokens')} tokens, from the provider's documentation")
        return None, said, None, "unsupported", None
    served = _ollama_context(choice, transport, min(PROBE_TIMEOUT_S, max(1.0, left())))
    if served is None:
        said = _check("context_size_declared", False,
                      "the Ollama server did not say the model's context (GET /api/ps); not checked")
        return None, said, None, "unsupported", None
    if chat_request_tokens is not None:
        context = turn_context(choice.profile, served)
        output = choice.limit("max_output_tokens")
        body = fit.counted_body(chat_request_tokens)
        # no server count yet, so estimate the body fresh rather than reuse an earlier check's count
        estimated = int(chat_request_tokens) if body is None else fit.estimated_need(choice, body)
        count = _Count() if body is None else _count(adapter, body, served, min(request_limit, left()))
        serves = f"Ollama serves the model with {served} tokens of context" + (
            "" if context == served else f", and its own context is {context}")
        if count.too_long:
            said = _check("context_size_declared", False,
                          f"{serves}; its server refused the chat's first request, its instructions and tools, as "
                          f"longer than the {served} tokens it serves")
            # server says the prompt alone exceeds what it serves; the estimate (never below the server's count) says by how much
            refusal = fit.too_big(choice, max(estimated, served), output, context, first=True)
            return served, said, refusal, "budget_exceeded", None
        if count.tokens is not None and count.tokens + output > context:
            said = _check("context_size_declared", False,
                          f"{serves}; its server counted {count.tokens} for the chat's first request, its "
                          f"instructions and tools, and the model's answer needs {output}")
            return served, said, fit.fixed_too_big(choice, count.tokens, output, context), "budget_exceeded", None
        if count.tokens is not None:
            said = _check("context_size_declared", True,
                          f"Ollama serves the model with {served} tokens; the chat's instructions and tools take "
                          f"{count.tokens} of them, as the server counted them")
            return served, said, None, "unsupported", fit.FixedPart.of(body, count.tokens)
        if estimated + output > context:
            if count.failed is not None:
                raise _CountMissing(count.failed, _check(
                    "context_size_declared", False,
                    f"{serves}; its server did not count the chat's instructions and tools: "
                    f"{_in_a_sentence(count.failed.message)}"))
            said = _check("context_size_declared", False,
                          f"{serves}; the chat's first request needs {estimated} and the model's answer {output}")
            refusal = fit.too_big(choice, estimated, output, context, first=True)
            return served, said, refusal, "budget_exceeded", None
    elif served < MIN_CONTEXT_TOKENS:
        said = _check("context_size_declared", False,
                      f"Ollama serves the model with {served} tokens of context; at least {MIN_CONTEXT_TOKENS} are "
                      "needed")
        return served, said, (
            f"{_who(choice)} runs with a context of {served} tokens, and at least {MIN_CONTEXT_TOKENS} are needed: "
            f"with less, Ollama cuts the start of the conversation without saying so. Give it more on the Ollama "
            f"server (OLLAMA_CONTEXT_LENGTH={MIN_CONTEXT_TOKENS} or more; Ollama recommends 64000 for agents), or "
            "use a model made with PARAMETER num_ctx."), "unsupported", None
    said = _check("context_size_declared", True, f"Ollama serves the model with {served} tokens")
    return served, said, None, "unsupported", None


@dataclass(frozen=True)
class _Count:
    """What the server said about counting the prompt: a token count, that it's too long, or the failure that kept
    the count from coming for now (all None means no count, for good)."""

    tokens: int | None = None
    too_long: bool = False
    failed: AdapterError | None = None


def _count(adapter: Any, body: dict[str, Any], served: int, timeout_s: float) -> _Count:
    """Server's token count for `body` at the context it serves. No count for good if the adapter can't ask or the
    server won't count; no count for now on timeout, unreachable server, or 429/5xx."""
    ask = getattr(adapter, "prompt_tokens", None)
    if not callable(ask):
        return _Count()
    if timeout_s < 1.0:
        return _Count(failed=AdapterError("timeout", "no time was left for it in this request."))
    try:
        counted = ask(body, timeout_s=timeout_s, context=served)
    except AdapterError as exc:
        if exc.code == "budget_exceeded":
            return _Count(too_long=True)
        for_now = exc.code == "timeout" or exc.status is None or exc.status == 429 or exc.status >= 500
        return _Count(failed=exc if for_now else None)
    if not isinstance(counted, int) or isinstance(counted, bool) or counted <= 0:
        return _Count()
    return _Count(tokens=counted)


def _ollama_context(choice: ModelChoice, transport: httpx.BaseTransport | None, timeout_s: float) -> int | None:
    """The context Ollama gives the model now (it is loaded after the check), from GET /api/ps on the server of
    the address; None when the address is not the server's own OpenAI interface or the server does not say."""
    url = ollama_address(choice.endpoint, "/api/ps")
    if url is None:
        return None
    headers = {"Authorization": f"Bearer {choice.config.api_key}"} if choice.config.api_key else {}
    try:
        with httpx.Client(transport=transport, timeout=timeout_s) as client:
            reply = client.get(url, headers=headers)
        running = reply.json().get("models") if reply.status_code < 400 else None
    except (httpx.HTTPError, ValueError, AttributeError):
        return None
    model = choice.config.model
    names = {model} if ":" in model else {model, f"{model}:latest"}
    for one in running if isinstance(running, list) else []:
        if isinstance(one, dict) and (one.get("name") in names or one.get("model") in names):
            size = one.get("context_length")
            return size if isinstance(size, int) and not isinstance(size, bool) and size > 0 else None
    return None


@dataclass
class ConnectionCheck:
    """Sits in front of an adapter's calls (via attach_check): the first call waits for the model's check and fails
    with its sentence if the model didn't pass; later calls go straight through."""

    adapter: Any = field(repr=False)
    choice: ModelChoice = field(repr=False)
    make: Callable[..., Any] = field(repr=False)
    cache: VerificationCache = field(default_factory=lambda: CACHE, repr=False)
    transport: httpx.BaseTransport | None = field(default=None, repr=False)
    verification: Verification | None = None
    _complete: Callable[..., dict[str, Any]] | None = field(default=None, repr=False)
    #: The chat's smallest request, when it said so via prepare().
    chat_request_tokens: int | None = None
    #: The check made ahead of the first call, when the model did not pass it: the first call answers with it.
    refused: Verification | None = field(default=None, repr=False)
    #: When the first call has to be over, when the check was made ahead of it: the two share one call's time.
    _first_call_by: float | None = field(default=None, repr=False)

    def ensure(self, timeout_s: float) -> Verification:
        """The model's check: kept, or made now (one at a time per model; a second turn waits). If admitted, the
        server's token count is applied to the model's requests from now on."""
        key = key_of(self.choice)
        def reusable():
            held = self.cache.get(key)
            if (held is not None and not held.admitted and held.code == "budget_exceeded"
                    and held.checked_input_tokens != self.chat_request_tokens):
                return None
            return held

        kept = reusable()
        if kept is None:
            with self.cache.lock(key):
                kept = reusable()
                if kept is None:
                    kept = check_model(self.choice, self.make, budget_s=timeout_s, transport=self.transport,
                                       chat_request_tokens=self.chat_request_tokens)
                    self.cache.put(key, kept)
        if kept.admitted:
            fit.use_measured(self.choice, kept.fixed_part)
        return kept

    def prepare(self, timeout_s: float, *, chat_request_tokens: int | None = None) -> None:
        """Runs (or reuses) the check within `timeout_s`, before the first call is built, so that call is sized by
        the context found; the first call then gets whatever time is left."""
        if self.verification is not None or self.refused is not None:
            return
        if chat_request_tokens is not None:
            self.chat_request_tokens = chat_request_tokens
        self._first_call_by = time.monotonic() + float(timeout_s)
        verification = self.ensure(timeout_s)
        if verification.admitted:
            self._admit(verification)
        else:
            self.refused = verification

    def __call__(self, request: dict[str, Any], *, timeout_s: float) -> dict[str, Any]:
        if self.refused is not None:
            raise AdapterError(self.refused.code, self.refused.refusal or "The model did not pass the connection "
                                                                          "check.")
        if self.verification is None:
            started = time.monotonic()
            verification = self.ensure(timeout_s)
            if not verification.admitted:
                raise AdapterError(verification.code, verification.refusal or "The model did not pass the "
                                                                              "connection check.")
            self._admit(verification)
            timeout_s = float(timeout_s) - (time.monotonic() - started)
            if timeout_s < MIN_CALL_S:
                raise AdapterError("timeout", "Checking the model took the time of this request; the check is done "
                                              "and will not repeat - ask again.")
        elif self._first_call_by is not None:
            timeout_s = min(float(timeout_s), self._first_call_by - time.monotonic())
            self._first_call_by = None
            if timeout_s < MIN_CALL_S:
                raise AdapterError("timeout", "Checking the model took the time of this request; the check is done "
                                              "and will not repeat - ask again.")
        if self._complete is None:
            raise AdapterError("internal_error", "The connection check stands in front of no adapter.")
        return self._complete(request, timeout_s=timeout_s)

    def _admit(self, verification: Verification) -> None:
        """Model passed: store its check and the context a turn is held to (turn_context) in the profile."""
        self.verification = verification
        profile = self.choice.profile
        profile["verified"] = json.loads(json.dumps(verification.verified))
        served = verification.served_context
        limits = profile.get("limits") or {}
        if served is not None:
            limits["context_tokens"] = turn_context(profile, served)
        if verification.tool_choice_ignored and hasattr(self.adapter, "reminders"):
            self.adapter.reminders = max(int(self.adapter.reminders or 0), REMINDERS)


def attach_check(adapter: Any, choice: ModelChoice, make: Callable[..., Any], *,
                 cache: VerificationCache | None = None, transport: httpx.BaseTransport | None = None) -> Any:
    """Wraps `adapter` with the connection check (adapter.connection_check); `make` builds a fresh adapter for the
    check so nothing of it leaks into the turn's own adapter."""
    check = ConnectionCheck(adapter=adapter, choice=choice, make=make, cache=cache or CACHE, transport=transport,
                            _complete=adapter.complete)
    adapter.complete = check
    adapter.connection_check = check
    return adapter
