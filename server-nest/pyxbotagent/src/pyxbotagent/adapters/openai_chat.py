"""The adapter for the OpenAI chat-completions interface: OpenAI, DeepSeek, Ollama and any server that copies it
(vLLM). Reasoning returned in a provider-specific field or inline <think> tags is moved into provider_extra and
replayed unchanged on the turn's next call, as those providers require."""

from __future__ import annotations

import json
import time
from typing import Any

import httpx

from . import fit, posting, strict
from .base import AdapterError, ModelChoice, ollama_address
from .reminders import REMINDERS, complete_with_reminders

_FINISH = {"stop": "stop", "tool_calls": "tool_calls", "function_call": "tool_calls", "length": "length",
           "content_filter": "content_filter"}
#: Never the message, which can quote a key.
_SAFE_ERROR_FIELDS = ("type", "code")
REASONING_FIELDS = ("reasoning_content", "reasoning")
#: Where the whole text is kept when the reasoning came inline, between these tags.
INLINE_THINKING = "content_with_thinking"
THINK_OPEN, THINK_CLOSE = "<think>", "</think>"
#: How Ollama's own /api/chat spells the thinking a reasoning_effort asks for.
_THINK_OF_EFFORT: dict[str, Any] = {"none": False, "minimal": "low"}
#: How long the after-turn request that keeps a model loaded may take; it only resets the server's unload timer.
KEEP_LOADED_TIMEOUT_S = 10.0
#: What the chat template of Qwen 3.5 and later says to a system message that is not the first one.
SYSTEM_ONLY_FIRST = "system message must be at the beginning"
#: What the chat template of Llama 3.1 and 3.3 says to a step with more than one tool call.
SINGLE_CALL_ONLY = "only supports single tool-calls at once"
#: The servers that took only one system message, first: (provider, address, model).
_ONE_SYSTEM: set[tuple[str, str, str]] = set()
#: The servers that took only one tool call per step.
_ONE_CALL: set[tuple[str, str, str]] = set()
#: Each refusal of a chat template, and the servers learned to need the layout it asks for.
_LAYOUTS = {SYSTEM_ONLY_FIRST: _ONE_SYSTEM, SINGLE_CALL_ONLY: _ONE_CALL}


class _LayoutRefused(AdapterError):
    """The server's chat template refused the layout of the conversation; `servers` are those that need the other."""

    def __init__(self, servers: set[tuple[str, str, str]], *args: Any, **kwargs: Any) -> None:
        super().__init__(*args, **kwargs)
        self.servers = servers


def forget_layouts() -> None:
    """Forget which servers need another layout of the conversation (for tests)."""
    for servers in _LAYOUTS.values():
        servers.clear()


def one_system(messages: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Every system message joined into one, first, the rest in their order (as the Anthropic adapter sends them)."""
    said = [one["content"] for one in messages if one["role"] == "system" and isinstance(one.get("content"), str)
            and one["content"].strip()]
    rest = [one for one in messages if one["role"] != "system"]
    return ([{"role": "system", "content": "\n\n".join(said)}] if said else []) + rest


def one_call_per_step(messages: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Each step with several tool calls split into one step per call, each followed by its own result."""
    out: list[dict[str, Any]] = []
    at = 0
    while at < len(messages):
        message = messages[at]
        calls = message.get("tool_calls") or []
        at += 1
        if message["role"] != "assistant" or len(calls) < 2:
            out.append(message)
            continue
        results: list[dict[str, Any]] = []
        while at < len(messages) and messages[at]["role"] == "tool":
            results.append(messages[at])
            at += 1
        for index, call in enumerate(calls):
            # the reasoning and text stay with the first call
            out.append({**message, "tool_calls": [call]} if index == 0 else
                       {"role": "assistant", "content": "", "tool_calls": [call]})
            out += [one for one in results if one.get("tool_call_id") == call["id"]]
        out += [one for one in results if one.get("tool_call_id") not in {call["id"] for call in calls}]
    return out


class OpenAIChatAdapter:
    def __init__(self, choice: ModelChoice, *, transport: httpx.BaseTransport | None = None,
                 reminders: int | None = None) -> None:
        self.choice = choice
        self._transport = transport
        self.shape = choice.shape
        # no reminders needed when the provider already holds the model to tool_choice
        self.reminders = (int(reminders) if reminders is not None
                          else 0 if self.shape.get("tool_choice") == "enforced" else REMINDERS)

    def __repr__(self) -> str:  # the key stays out of any repr
        return f"OpenAIChatAdapter({self.choice.config.model!r} at {self.choice.endpoint!r})"

    def headers(self) -> dict[str, str]:
        config = self.choice.config
        headers = {"Content-Type": "application/json"}
        if config.api_key:
            headers["Authorization"] = f"Bearer {config.api_key}"
        if config.provider == "openai" and config.project_id:
            headers["OpenAI-Project"] = config.project_id
        return headers

    def _server(self) -> tuple[str, str, str]:
        return (self.choice.config.provider, self.choice.endpoint, self.choice.config.model)

    def body_of(self, request: dict[str, Any]) -> dict[str, Any]:
        """The provider's request body for one AdapterRequest."""
        sampling = self.choice.profile.get("sampling") or {}
        shape = self.shape
        messages = [_provider_message(one) for one in request["messages"]]
        if self._server() in _ONE_SYSTEM:
            messages = one_system(messages)
        if self._server() in _ONE_CALL:
            messages = one_call_per_step(messages)
        body: dict[str, Any] = {
            "model": self.choice.config.model,
            "messages": messages,
            str(shape.get("token_field") or "max_tokens"): int(request["max_output_tokens"]),
        }
        tools = request.get("tools") or []
        if tools:
            strict_on = strict.enabled_for(self.choice)
            plain = bool(shape.get("plain_unions"))
            body["tools"] = [_function(one, strict_on, plain) for one in tools]
            choice = request.get("tool_choice", "required")
            body["tool_choice"] = ({"type": "function", "function": {"name": choice["name"]}}
                                   if isinstance(choice, dict) else choice)
            if shape.get("parallel_tool_calls"):
                body["parallel_tool_calls"] = False
        for name, value in (shape.get("extra") or {}).items():
            body.setdefault(name, value)
        if shape.get("reasoning_effort") is not None:
            body["reasoning_effort"] = shape["reasoning_effort"]
        if sampling.get("temperature") is not None:
            body["temperature"] = sampling["temperature"]
        if sampling.get("seed") is not None:
            body["seed"] = sampling["seed"]
        for name in ("top_p", "presence_penalty"):
            if sampling.get(name) is not None:
                body[name] = sampling[name]
        return body

    def complete(self, request: dict[str, Any], *, timeout_s: float) -> dict[str, Any]:
        """One request, with a reminder or two if the answer skips the tool call it was asked for."""
        return complete_with_reminders(self.complete_once, request, timeout_s=timeout_s, reminders=self.reminders)

    def complete_once(self, request: dict[str, Any], *, timeout_s: float) -> dict[str, Any]:
        """One request to the provider and its answer, nothing more."""
        body = self.body_of(request)
        counted = fit.check(self.choice, body, output_tokens=int(request["max_output_tokens"]))
        while True:
            try:
                data, latency_ms, connection = self._post(body, timeout_s)
                break
            except _LayoutRefused as refused:
                if self._server() in refused.servers:
                    raise
                # from now on this server gets the layout its template takes
                refused.servers.add(self._server())
                body = self.body_of(request)
                counted = fit.check(self.choice, body, output_tokens=int(request["max_output_tokens"]))
        answer = parse_response(data, configured_model=self.choice.config.model, latency_ms=latency_ms)
        connections = posting.counted(connection)
        if connections is not None:
            answer["connection"] = connections
        fit.learn(self.choice, counted, answer["usage"].get("input_tokens"))
        return answer

    def keep_loaded(self) -> bool:
        """Asks Ollama's own /api/chat to keep the model loaded for the shape's keep_alive (its OpenAI interface
        ignores the field); False when there is nothing to ask or the server did not answer."""
        keep = self.shape.get("keep_alive")
        url = ollama_address(self.choice.endpoint, "/api/chat")
        if not keep or url is None:
            return False
        try:
            self._post({"model": self.choice.config.model, "messages": [], "keep_alive": keep, "stream": False},
                       KEEP_LOADED_TIMEOUT_S, url=url)
        except AdapterError:
            return False
        return True

    def prompt_tokens(self, body: dict[str, Any], *, timeout_s: float, context: int) -> int | None:
        """What Ollama's own /api/chat (not its OpenAI interface, which silently truncates) counts for `body`'s
        prompt at `context` tokens with the model's own tokenizer; None if it can't be asked."""
        url = ollama_address(self.choice.endpoint, "/api/chat")
        native = ollama_count_body(body, context)
        if url is None or native is None:
            return None
        data, _, _ = self._post(native, timeout_s, url=url, refusal_of_a_long_prompt=True)
        count = data.get("prompt_eval_count") if isinstance(data, dict) else None
        return count if isinstance(count, int) and not isinstance(count, bool) and count > 0 else None

    def _post(self, body: dict[str, Any], timeout_s: float, *, url: str | None = None,
              refusal_of_a_long_prompt: bool = False) -> tuple[Any, int, str | None]:
        """POSTs `body` (to `url` or the configured address). With `refusal_of_a_long_prompt`, Ollama's refusal of
        an over-long prompt is raised as AdapterError budget_exceeded."""
        started = time.monotonic()
        try:
            posted = posting.post(url or self.choice.endpoint, body=body, headers=self.headers(),
                                  transport=self._transport, timeout_s=timeout_s, protocol=self.choice.protocol)
        except httpx.TimeoutException:
            raise AdapterError("timeout", f"The language model did not answer within {timeout_s:.0f} s.") from None
        except httpx.HTTPError as exc:
            raise AdapterError("internal_error", f"The language model service could not be reached "
                                                 f"({type(exc).__name__}).") from None
        latency_ms = int((time.monotonic() - started) * 1000)
        reply = posted.response
        if refusal_of_a_long_prompt and reply.status_code == 400 and _longer_than_the_context(reply):
            raise AdapterError("budget_exceeded", "The model's server refused the prompt: it is longer than the "
                                                  "context the server gives the model.", status=400)
        if reply.status_code >= 400:
            said = f"The language model service answered {reply.status_code}{_error_words(reply)}."
            servers = next((servers for words, servers in _LAYOUTS.items() if words in reply.text.lower()), None)
            if servers is not None:
                raise _LayoutRefused(servers, "internal_error", said, status=reply.status_code)
            raise AdapterError("internal_error", said, status=reply.status_code)
        try:
            data = reply.json()
        except ValueError:
            raise AdapterError("internal_error", "The language model service answered something that is not "
                                                 "JSON.", status=reply.status_code) from None
        return data, latency_ms, posted.connection


def ollama_count_body(body: dict[str, Any], context: int) -> dict[str, Any] | None:
    """The /api/chat request that counts `body`'s prompt at `context` tokens without truncating it (Ollama's OpenAI
    interface silently cuts long prompts, so this asks its native one instead); None if a message isn't plain text."""
    messages = []
    for one in body.get("messages") or []:
        if not isinstance(one, dict) or set(one) - {"role", "content"} or not isinstance(one.get("content"), str):
            return None
        messages.append({"role": one["role"], "content": one["content"]})
    native: dict[str, Any] = {"model": body.get("model"), "messages": messages, "stream": False, "truncate": False,
                              "options": {"num_ctx": int(context), "num_predict": 1}}
    if body.get("tools"):
        native["tools"] = body["tools"]
    effort = body.get("reasoning_effort")
    if isinstance(effort, str) and effort:
        native["think"] = _THINK_OF_EFFORT.get(effort, effort)
    return native


def _longer_than_the_context(reply: httpx.Response) -> bool:
    """True when Ollama's 400 is its refusal of an over-long prompt (read, never repeated to the person)."""
    try:
        said = reply.json().get("error")
    except (ValueError, AttributeError):
        return False
    said = (said if isinstance(said, str) else json.dumps(said)).lower()
    return "exceed" in said and "context" in said


#: Keywords whose value maps names to schemas: its keys are names, never keywords.
_NAMED_SCHEMAS = ("properties", "patternProperties", "$defs", "definitions", "dependentSchemas")


def plain_unions(schema: Any) -> Any:
    """`schema` with each oneOf sent as anyOf and each const as a one-value enum, the forms Ollama keeps for the
    model; it accepts every value the original does, and the registry still checks the original."""
    if isinstance(schema, list):
        return [plain_unions(one) for one in schema]
    if not isinstance(schema, dict):
        return schema
    out: dict[str, Any] = {}
    for key, value in schema.items():
        if key == "const":
            out["enum"] = [value]
        elif key == "enum":
            out.setdefault("enum", value)
        elif key in ("default", "examples"):
            out[key] = value
        elif key in ("oneOf", "anyOf") and isinstance(value, list):
            # no offered schema has both on one node (tested); were there one, its view would only be looser
            out["anyOf"] = [*out.get("anyOf", []), *plain_unions(value)]
        elif key in _NAMED_SCHEMAS and isinstance(value, dict):
            out[key] = {name: plain_unions(inner) for name, inner in value.items()}
        else:
            out[key] = plain_unions(value)
    return out


def _function(tool: dict[str, Any], strict_on: bool, plain: bool = False) -> dict[str, Any]:
    """One tool as the interface takes it: with `plain`, in the forms Ollama keeps (plain_unions); in its strict form
    (strict.py) where the model allows it; without a description when it has none (the trained form)."""
    parameters = plain_unions(tool["parameters"]) if plain else tool["parameters"]
    function: dict[str, Any] = {"name": tool["name"]}
    if tool["description"]:
        function["description"] = tool["description"]
    function["parameters"] = parameters
    if strict_on and tool["name"] in strict.STRICT_TOOLS:
        function["parameters"] = strict.variant(parameters)
        function["strict"] = True
    return {"type": "function", "function": function}


def _provider_message(message: dict[str, Any]) -> dict[str, Any]:
    role = message["role"]
    out: dict[str, Any] = {"role": role, "content": message.get("content")}
    extra = message.get("provider_extra") if isinstance(message.get("provider_extra"), dict) else {}
    if role == "assistant" and extra:
        # the reasoning goes back in the field it came in, and a text that carried it goes back whole
        for field in REASONING_FIELDS:
            if isinstance(extra.get(field), str):
                out[field] = extra[field]
        if isinstance(extra.get(INLINE_THINKING), str):
            out["content"] = extra[INLINE_THINKING]
    if role == "assistant" and message.get("tool_calls"):
        out["tool_calls"] = [{"id": call["id"], "type": "function",
                              "function": {"name": call["name"],
                                           "arguments": json.dumps(call.get("arguments") or {}, ensure_ascii=False)}}
                             for call in message["tool_calls"]]
    if role == "tool":
        out["tool_call_id"] = message.get("tool_call_id")
        out["content"] = message.get("content") or ""
    if out["content"] is None and role != "assistant":
        out["content"] = ""
    return out


def _error_words(reply: httpx.Response) -> str:
    """The type and code of a provider error, when it gave them - never its message."""
    try:
        error = reply.json().get("error")
    except (ValueError, AttributeError):
        return ""
    if not isinstance(error, dict):
        return ""
    said = [f"{name} {error[name]}" for name in _SAFE_ERROR_FIELDS
            if isinstance(error.get(name), str) and error[name] and len(error[name]) <= 80]
    return f" ({', '.join(said)})" if said else ""


def _count(value: Any) -> int:
    return value if isinstance(value, int) and not isinstance(value, bool) and value >= 0 else 0


def parse_usage(raw: Any, model: str) -> dict[str, Any]:
    raw = raw if isinstance(raw, dict) else {}
    prompt_details = raw.get("prompt_tokens_details") if isinstance(raw.get("prompt_tokens_details"), dict) else {}
    completion_details = (raw.get("completion_tokens_details")
                          if isinstance(raw.get("completion_tokens_details"), dict) else {})
    reasoning = completion_details.get("reasoning_tokens")
    # DeepSeek also says the cached part as prompt_cache_hit_tokens
    cached = prompt_details.get("cached_tokens")
    if not isinstance(cached, int):
        cached = raw.get("prompt_cache_hit_tokens")
    return {
        "input_tokens": _count(raw.get("prompt_tokens")),
        "cached_input_tokens": _count(cached),
        "output_tokens": _count(raw.get("completion_tokens")),
        "reasoning_tokens": _count(reasoning) if isinstance(reasoning, int) else None,
        "model_calls": 1,
        "cost_usd": None,
        "priced_by": None,
        "models_seen": [model] if model else [],
    }


def parse_response(data: Any, *, configured_model: str, latency_ms: int) -> dict[str, Any]:
    """An AdapterResponse from a chat completions answer."""
    if not isinstance(data, dict) or not isinstance(data.get("choices"), list) or not data["choices"]:
        raise AdapterError("internal_error", "The language model service answered without a choice.")
    first = data["choices"][0] if isinstance(data["choices"][0], dict) else {}
    message = first.get("message") if isinstance(first.get("message"), dict) else {}
    calls = []
    for raw in message.get("tool_calls") or []:
        if not isinstance(raw, dict):
            continue
        function = raw.get("function") if isinstance(raw.get("function"), dict) else {}
        arguments, valid = _arguments(function.get("arguments"))
        calls.append({"id": str(raw.get("id") or f"call_{len(calls) + 1}"), "name": str(function.get("name") or ""),
                      "arguments": arguments, "arguments_valid": valid})
    model = str(data.get("model") or configured_model)
    finish = _FINISH.get(str(first.get("finish_reason") or ""), "error")
    extra = {key: message[key] for key in ("refusal",) if message.get(key)}
    for field in REASONING_FIELDS:
        if isinstance(message.get(field), str) and message[field]:
            extra[field] = message[field]
    content = message.get("content") if isinstance(message.get("content"), str) else None
    answer, thought = split_thinking(content)
    if thought is not None:
        extra[INLINE_THINKING] = content
        content = answer
    return {
        "content": content,
        "tool_calls": calls,
        "finish_reason": finish,
        "usage": parse_usage(data.get("usage"), model),
        "model": model,
        "provider_extra": extra or None,
        "latency_ms": max(0, int(latency_ms)),
    }


def split_thinking(content: str | None) -> tuple[str | None, str | None]:
    """(answer, thinking) from text starting with <think>...</think>; a text with no closing tag is all answer."""
    if not content:
        return content, None
    end = content.find(THINK_CLOSE)
    if end < 0:
        return content, None
    head = content[:end]
    start = head.find(THINK_OPEN)
    if start >= 0 and head[:start].strip():
        return content, None  # the tags are inside the answer, not ahead of it
    thought = head[start + len(THINK_OPEN):] if start >= 0 else head
    answer = content[end + len(THINK_CLOSE):].strip()
    return (answer or None), thought.strip()


def _arguments(raw: Any) -> tuple[dict[str, Any], bool]:
    """The arguments of a tool call as an object, and whether they were one."""
    if isinstance(raw, dict):
        return raw, True
    if not isinstance(raw, str):
        return {}, False
    try:
        parsed = json.loads(raw) if raw.strip() else {}
    except ValueError:
        return {}, False
    # some models (Qwen on vLLM) say a call without arguments as null
    if parsed is None:
        return {}, True
    return (parsed, True) if isinstance(parsed, dict) else ({}, False)
