"""Request-fit checks against a model's context window: the careful token estimate, topped up by the server's own count when it reports one. All addresses, keys and names are placeholders."""

from __future__ import annotations

import json
from typing import Any

import pytest

from pyxbotagent.adapters import VerificationCache, choose_model, make_adapter
from pyxbotagent.adapters import fit
from pyxbotagent.adapters.base import AdapterError
from pyxbotagent.agent import prompt
from pyxbotagent.agent.prompt import chat_message
from pyxbotagent.compose.plain import program_words
from pyxbotagent.core.context import ModelConfig
from pyxbotagent.core.ids import new_uuid
from pyxbotagent.core.threads import MessageRecord
from pyxbotagent.core.tokens import Room, estimate_tokens, request_tokens
from pyxbotagent.testing import SAMPLE_NOW_MS, chat_context

import httpx

OLLAMA = "http://ollama.invalid:11434/v1/chat/completions"


def call(name: str, arguments: dict, call_id: str = "call_1") -> dict:
    return {"id": call_id, "type": "function", "function": {"name": name, "arguments": json.dumps(arguments)}}


def calls(*tool_calls: dict) -> dict:
    return {"id": "chatcmpl-1", "model": "served-model",
            "choices": [{"index": 0, "finish_reason": "tool_calls",
                         "message": {"role": "assistant", "content": None, "tool_calls": list(tool_calls)}}],
            "usage": {"prompt_tokens": 120, "completion_tokens": 12}}


#: The two answers of a model that passes the connection check.
LOOKED_UP = calls(call("find_host", {"name": "app01"}, "call_a"))
ANSWERED = calls(call("give_answer", {"host": "app01", "cpu_percent": 42.5}, "call_b"))


def asks_one_token(body: dict) -> bool:
    return body.get("max_tokens") == 1 or body.get("max_completion_tokens") == 1


def counted_answer(prompt_tokens: int | None) -> dict:
    answer = {"id": "chatcmpl-count", "model": "served-model",
              "choices": [{"index": 0, "finish_reason": "length", "message": {"role": "assistant", "content": ""}}]}
    if prompt_tokens is not None:
        answer["usage"] = {"prompt_tokens": prompt_tokens, "completion_tokens": 1}
    return answer


def native_answer(prompt_tokens: int | None) -> dict:
    # prompt_eval_count is Ollama's own field for the prompt count; left out when the server reports none
    answer = {"model": "served-model", "created_at": "2026-09-27T00:00:00Z",
              "message": {"role": "assistant", "content": ""}, "done": True, "done_reason": "length", "eval_count": 1}
    if prompt_tokens:
        answer["prompt_eval_count"] = prompt_tokens
    return answer


def kept_of_a_cut(context: int) -> int:
    # mirrors Ollama's own context-shift cut: keeps roughly half the context (contextShiftPromptLimit)
    return context - max((context - 5) // 2, 1)


def too_long(prompt_tokens: int, context: int) -> dict:
    # Ollama's own refusal body for a prompt longer than the context, passed through whole
    said = {"error": {"code": 400, "type": "exceed_context_size_error", "n_prompt_tokens": prompt_tokens,
                      "n_ctx": context,
                      "message": f"request ({prompt_tokens} tokens) exceeds the available context size ({context} "
                                 f"tokens), try increasing it"}}
    return {"error": json.dumps(said)}


class Service:
    """Mocks Ollama's context-counting quirks: /api/chat reports a token count (`counts`, by the model's tokenizer),
    refuses or cuts a too-long prompt depending on num_ctx/truncate, and `count_fails` can make the count itself fail."""

    def __init__(self, *steps: dict, running: list[dict] | None = None, then: dict | None = None,
                 counts: int | None = None, count_fails: Any = None) -> None:
        self.steps, self.then, self.running, self.counts = list(steps), then, running, counts
        self.count_fails = count_fails
        self.bodies: list[dict] = []
        self.counted: list[dict] = []
        self.count_paths: list[str] = []

    def served(self) -> int:
        return int((self.running or [{}])[0].get("context_length") or 1_000_000)

    def count(self, context: int, *, may_cut: bool) -> httpx.Response | int | None:
        if self.counts is None or self.counts < context:
            return self.counts
        if may_cut:
            return kept_of_a_cut(context)
        return httpx.Response(400, json=too_long(self.counts, context))

    def failed_count(self) -> httpx.Response | None:
        if isinstance(self.count_fails, BaseException):
            raise self.count_fails
        return self.count_fails

    def __call__(self, request: httpx.Request) -> httpx.Response:
        if request.method == "GET":
            return httpx.Response(200, json={"models": self.running or []})
        body = json.loads(request.content)
        if request.url.path.endswith("/api/chat"):
            self.counted.append(body)
            self.count_paths.append(request.url.path)
            context = int((body.get("options") or {}).get("num_ctx") or self.served())
            counted = self.failed_count() or self.count(context, may_cut=body.get("truncate") is not False)
            return counted if isinstance(counted, httpx.Response) else httpx.Response(200, json=native_answer(counted))
        if asks_one_token(body):
            self.counted.append(body)
            self.count_paths.append(request.url.path)
            return self.failed_count() or httpx.Response(200, json=counted_answer(self.count(self.served(),
                                                                                             may_cut=True)))
        self.bodies.append(body)
        at = len(self.bodies) - 1
        return httpx.Response(200, json=self.steps[at] if at < len(self.steps) or self.then is None else self.then)

    @property
    def transport(self) -> httpx.MockTransport:
        return httpx.MockTransport(self)


def turn_request(messages: list[dict]) -> dict:
    tools = [{"name": "search_objects", "description": "Find objects.",
              "parameters": {"type": "object", "properties": {"query": {"type": "string"}}, "required": ["query"]}}]
    return {"profile_id": "P-X", "tools": tools, "tool_choice": "required", "max_output_tokens": 2000,
            "stream": False, "metadata": {"thread_id": None, "turn_seq": 1, "call_no": 1}, "messages": messages}

GPT = ModelConfig(provider="openai", model="gpt-4.1", endpoint="https://llm.invalid/v1/chat/completions",
                  api_key="placeholder-model-key-0123456789abcdef", project_id=None, enabled=True, source="ng-settings")


def ollama(model: str = "qwen3.5:9b-ctx32k") -> ModelConfig:
    return ModelConfig(provider="ollama", model=model, endpoint=OLLAMA, api_key=None, project_id=None, enabled=True,
                       source="ng-settings")


def served(context: int, model: str = "qwen3.5:9b-ctx32k") -> list[dict[str, Any]]:
    return [{"name": model, "context_length": context}]


def big_request(chars: int) -> dict[str, Any]:
    words = ("The chat answers questions about monitored objects by calling tools. " * (chars // 70 + 1))[:chars]
    return turn_request(messages=[chat_message("system", words, cache_boundary=True),
                                  chat_message("user", "What is the CPU of app01 today?")])


@pytest.fixture(autouse=True)
def fresh_counts():
    fit.forget_counts()
    yield
    fit.forget_counts()


def test_the_estimate_counts_what_tokenizers_cannot_merge_one_by_one():
    assert estimate_tokens("") == 0
    assert estimate_tokens("1234567890") == 10           # every digit
    assert estimate_tokens('{"a":[1,2]}') == 11          # every sign and digit, and the letter
    assert estimate_tokens("description") == 3          # letters, one token for every four begun
    assert estimate_tokens("one two  six\n") == 3       # spaces and line breaks join the word after them
    assert estimate_tokens("procesorů") == 2 + 2       # "procesor" and the two bytes of "ů"
    assert estimate_tokens("ストレージ") == 15           # three bytes a sign


def test_a_request_is_counted_whole_with_its_reserve():
    body = {"model": "m", "messages": [{"role": "system", "content": "x" * 400}], "tools": [{"name": "t"}]}
    plain = estimate_tokens(json.dumps(body["messages"][0], ensure_ascii=False)) + estimate_tokens(
        json.dumps(body["tools"], ensure_ascii=False))
    assert request_tokens(body) >= plain * 1.1
    # what the request sets (the model's name, the output cap) is not part of the prompt
    assert request_tokens({**body, "max_tokens": 123_456, "model": "a-much-longer-name"}) == request_tokens(body)
    # a system prompt the provider takes apart from the messages counts as they do
    assert request_tokens({**body, "system": "y" * 400}) > request_tokens(body)


def test_a_request_that_does_not_fit_the_served_context_is_not_sent_and_says_why():
    service = Service(LOOKED_UP, ANSWERED, running=served(32_768))
    adapter = make_adapter(choose_model(ollama()), transport=service.transport, cache=VerificationCache())
    with pytest.raises(AdapterError) as refused:
        adapter.complete(big_request(120_000), timeout_s=60)
    assert refused.value.code == "budget_exceeded"
    said = refused.value.message
    assert "32,768" in said and "Nothing was cut off" in said and "num_ctx" in said
    assert "'qwen3.5:9b-ctx32k'" in said and "ollama.invalid" in said
    assert len(service.bodies) == 2  # only the connection check went out
    assert program_words(said, []) == []  # the person reads it as it stands


def test_a_request_that_fits_goes_out_as_before():
    service = Service(LOOKED_UP, ANSWERED, calls(call("search_objects", {"query": "app01"})),
                      running=served(32_768))
    adapter = make_adapter(choose_model(ollama()), transport=service.transport, cache=VerificationCache())
    answer = adapter.complete(big_request(2_000), timeout_s=60)
    assert answer["tool_calls"][0]["name"] == "search_objects" and len(service.bodies) == 3


def test_the_room_for_the_answer_is_what_the_request_asks_the_model_to_write_at_most():
    service = Service(LOOKED_UP, ANSWERED, then=calls(call("search_objects", {"query": "app01"})),
                      running=served(32_768))
    adapter = make_adapter(choose_model(ollama()), transport=service.transport, cache=VerificationCache())
    request = big_request(40_000)
    needed = request_tokens(adapter.body_of(request))
    request["max_output_tokens"] = 32_768 - needed + 1
    with pytest.raises(AdapterError):
        adapter.complete(request, timeout_s=60)
    request["max_output_tokens"] = 32_768 - needed
    assert adapter.complete(request, timeout_s=60)["tool_calls"]


def test_the_models_own_count_raises_the_estimate_when_it_counted_more():
    heavy = calls(call("search_objects", {"query": "app01"}))
    heavy["usage"] = {"prompt_tokens": 31_000, "completion_tokens": 12}
    service = Service(LOOKED_UP, ANSWERED, heavy, then=calls(call("search_objects", {"query": "app01"})),
                      running=served(32_768))
    adapter = make_adapter(choose_model(ollama()), transport=service.transport, cache=VerificationCache())
    request = big_request(20_000)
    assert fit.LEARN_FROM_TOKENS <= fit.estimate(adapter.body_of(request)) < 31_000
    adapter.complete(request, timeout_s=60)
    # the provider counted far more than the estimate: the next request of the same size no longer fits
    with pytest.raises(AdapterError) as refused:
        adapter.complete(request, timeout_s=60)
    assert refused.value.code == "budget_exceeded" and len(service.bodies) == 3


def test_a_small_request_never_teaches_the_ratio():
    """A small request is mostly the chat template's own words: its count would multiply every large request."""
    heavy = calls(call("search_objects", {"query": "app01"}))
    heavy["usage"] = {"prompt_tokens": 31_000, "completion_tokens": 12}
    service = Service(LOOKED_UP, ANSWERED, heavy, then=calls(call("search_objects", {"query": "app01"})),
                      running=served(32_768))
    adapter = make_adapter(choose_model(ollama()), transport=service.transport, cache=VerificationCache())
    adapter.complete(big_request(2_000), timeout_s=60)
    assert adapter.complete(big_request(20_000), timeout_s=60)["tool_calls"] and len(service.bodies) == 4


def test_a_lower_count_from_the_provider_never_lowers_the_estimate():
    light = calls(call("search_objects", {"query": "app01"}))
    light["usage"] = {"prompt_tokens": 1, "completion_tokens": 12}
    service = Service(LOOKED_UP, ANSWERED, light, running=served(32_768))
    adapter = make_adapter(choose_model(ollama()), transport=service.transport, cache=VerificationCache())
    adapter.complete(big_request(2_000), timeout_s=60)
    with pytest.raises(AdapterError):
        adapter.complete(big_request(120_000), timeout_s=60)
    assert len(service.bodies) == 3


def test_gpt41_is_never_held_back_by_its_context():
    service = Service(then=calls(call("search_objects", {"query": "app01"})))
    adapter = make_adapter(choose_model(GPT), transport=service.transport, cache=VerificationCache())
    adapter.connection_check.verification = object()  # the check is not what this test is about
    assert adapter.complete(big_request(400_000), timeout_s=30)["tool_calls"]
    assert "reasoning_effort" not in service.bodies[-1]


def test_a_whole_turn_whose_request_does_not_fit_32k_says_so_and_asks_the_model_nothing(clock, store, fake_ng):
    from pyxbotagent.agent.runner import run_turn
    from pyxbotagent.core.config import Config
    from pyxbotagent.core.runtime import Runtime
    from pyxbotagent.testing import StaticCatalog, ask_request, credentials

    service = Service(LOOKED_UP, ANSWERED, running=served(32_768))
    runtime = Runtime(config=Config(), clock=clock, store=store, catalog=StaticCatalog(),
                      ng_factory=lambda ctx, creds: fake_ng)
    message = run_turn(ask_request("What is hvehost7?", credentials=credentials(model=ollama()),
                                   turn_token="turn-fit-1"), runtime,
                       adapter_factory=lambda choice: make_adapter(choice, transport=service.transport,
                                                                   cache=VerificationCache()),
                       environ={})
    claim = message["claims"][0]
    assert claim["kind"] == "unavailable" and claim["reason_code"] == "budget_exceeded"
    assert "Nothing was cut off" in claim["text"] and "32,768" in claim["text"]
    assert len(service.bodies) == 2


def _turns(count: int, answer: str) -> list[MessageRecord]:
    thread = chat_context().thread_id
    records = []
    for seq in range(1, count + 1):
        records.append(MessageRecord(message_id=new_uuid(), thread_id=thread, seq=seq, role="user",
                                     text=f"Question number {seq}?", created_at=SAMPLE_NOW_MS))
        records.append(MessageRecord(message_id=new_uuid(), thread_id=thread, seq=seq, role="assistant",
                                     created_at=SAMPLE_NOW_MS,
                                     message={"claims": [], "trace": [],
                                              "blocks": [{"type": "text", "fallback_text": answer, "config": {}}]}))
    return records


def test_a_history_in_plain_ascii_that_fit_60000_characters_is_kept_whole_as_before():
    # three answers of 19 000 characters each, dense with numbers and signs: 57 000 characters in all
    answer = ("cpu 12.5 %, mem 81.25 %, disk 3.75 ms; " * 500)[:19_000]
    messages, in_lines = prompt.history_messages(_turns(3, answer), before_seq=4)
    assert in_lines == 0 and len(messages) == 6


@pytest.mark.parametrize("text", ["cpu 12.5 %, mem 81.25 %; ", "The CPU of app01 was 25 % today. ", "1234567890",
                                  "{\"a\":[1,2,3]} ", "\n\t  x"])
def test_plain_ascii_never_counts_more_tokens_than_it_has_characters(text):
    assert estimate_tokens(text * 50) <= len(text * 50)


def test_a_history_in_english_longer_than_60000_characters_may_now_be_read_whole():
    # three 25k-char answers now fit as tokens, though two of them alone exceeded the old 60k-char budget
    answer = ("The CPU of app01 was 25 % on average today, with its peak of 97.5 % at 10:00. " * 400)[:25_000]
    messages, in_lines = prompt.history_messages(_turns(3, answer), before_seq=4)
    assert in_lines == 0 and len(messages) == 6


def test_a_history_in_another_script_is_said_in_one_line_sooner_than_60000_characters():
    # Cyrillic costs two bytes a letter, so this no longer fits despite being under the old char-based budget
    answer = ("Загрузка процессора на сервере app01 сегодня составила 25 % в среднем. " * 300)[:16_000]
    assert estimate_tokens(answer) > len(answer)
    messages, in_lines = prompt.history_messages(_turns(3, answer), before_seq=4)
    assert in_lines >= 1 and len(messages) < 6
    assert messages[0]["content"].startswith(prompt.OLDER_TURNS_HEAD)


def test_the_history_takes_only_what_the_context_leaves_and_the_rest_is_said_in_one_line():
    answer = "The CPU of app01 was 25 % on average today, with its peak of 97.5 % at 10:00. " * 40
    records = _turns(3, answer)
    whole, _ = prompt.history_messages(records, before_seq=4)
    room = sum(estimate_tokens(one["content"]) for one in whole) // 2
    messages, in_lines = prompt.history_messages(records, before_seq=4, budget_tokens=room, room_tokens=room)
    assert 0 < in_lines < 3
    assert messages[0]["role"] == "system" and messages[0]["content"].startswith(prompt.OLDER_TURNS_HEAD)
    # even the newest turn is said in one line when it alone does not fit what the context leaves
    tight, said_in_lines = prompt.history_messages(records, before_seq=4, budget_tokens=10, room_tokens=10)
    assert said_in_lines == 3 and len(tight) == 1


def test_the_conversation_gives_the_history_half_of_what_the_context_leaves(clock):
    answer = "The CPU of app01 was 25 % on average today, with its peak of 97.5 % at 10:00. " * 60
    records = _turns(3, answer)
    common = dict(turn_seq=4, kinds=["value"], objects=[], measures=[], selections=[], results=[],
                  open_question=None, notes=[], page=None, now_ms=clock(), timezone="UTC", sentence="And now?")
    before = prompt.conversation_messages(records, **common)
    tight = prompt.conversation_messages(records, room=Room.of_request(request_tokens({"messages": before}) - 1_000),
                                         **common)
    wide = prompt.conversation_messages(records, room=Room.of_request(1_000_000), **common)
    assert [one["content"] for one in wide] == [one["content"] for one in before]
    assert len(tight) < len(before)
    assert any(one["content"].startswith(prompt.OLDER_TURNS_HEAD) for one in tight)


VLLM = "https://vllm.invalid/v1/chat/completions"
COMPOSED = calls(call("compose_answer", {"claims": [{"kind": "unavailable", "result_refs": [],
                                                     "unavailable_reason": "no_access"}]}, "call_c"))


def hosted(model: str, endpoint: str = "https://llm.invalid/v1/chat/completions") -> ModelConfig:
    return ModelConfig(provider="openai", model=model, endpoint=endpoint,
                       api_key="placeholder-model-key-0123456789abcdef", project_id=None, enabled=True,
                       source="ng-settings")


def whole_turn(clock, store, fake_ng, model: ModelConfig, service: Service, token: str,
               sentence: str = "What is hvehost7?", profile: str = "full") -> dict[str, Any]:
    from pyxbotagent.agent.runner import run_turn
    from pyxbotagent.core.config import Config
    from pyxbotagent.core.runtime import Runtime
    from pyxbotagent.testing import StaticCatalog, ask_request, credentials

    runtime = Runtime(config=Config(prompt_profile=profile), clock=clock, store=store, catalog=StaticCatalog(),
                      ng_factory=lambda ctx, creds: fake_ng)
    return run_turn(ask_request(sentence, credentials=credentials(model=model), turn_token=token), runtime,
                    adapter_factory=lambda choice: make_adapter(choice, transport=service.transport,
                                                                cache=VerificationCache()),
                    environ={})


def refused_for_size(message: dict[str, Any]) -> list[str]:
    return [one["text"] for one in message["claims"] if one.get("reason_code") == "budget_exceeded"]


@pytest.mark.parametrize("model", [hosted("gpt-5.2"), hosted("Qwen/Qwen3-8B", endpoint=VLLM)])
def test_a_model_nobody_described_is_not_held_to_a_context_nobody_knows(clock, store, fake_ng, model):
    # an OpenAI-interface server never reports its context, so nothing is enforced here
    service = Service(LOOKED_UP, ANSWERED, then=COMPOSED)
    message = whole_turn(clock, store, fake_ng, model, service, "turn-generic-1")
    assert refused_for_size(message) == []
    assert len(service.bodies) > 2  # the turn's own request reached the model
    assert fit.context_tokens(choose_model(model)) is None


@pytest.mark.parametrize("profile, served_context", [("compact-v1", 65_536), ("full", 131_072), ("full", 262_144)])
def test_a_model_nobody_described_on_ollama_has_the_context_its_server_gives_it(clock, store, fake_ng, profile,
                                                                                 served_context):
    # Ollama's reported context overrides whatever the generic profile assumed, smaller or larger
    model = ollama("phi4:14b-ctx64k")
    service = Service(LOOKED_UP, ANSWERED, then=COMPOSED, running=served(served_context, "phi4:14b-ctx64k"))
    message = whole_turn(clock, store, fake_ng, model, service, "turn-generic-ollama-1", profile=profile)
    assert refused_for_size(message) == []
    assert len(service.bodies) > 2

    choice = choose_model(model)
    checked = Service(LOOKED_UP, ANSWERED, calls(call("search_objects", {"query": "app01"})),
                      running=served(served_context, "phi4:14b-ctx64k"))
    make_adapter(choice, transport=checked.transport, cache=VerificationCache()).complete(big_request(2_000),
                                                                                        timeout_s=60)
    assert fit.context_tokens(choice) == served_context


def seed_turn(store, answer: str) -> None:
    from pyxbotagent.core.threads import TurnCommit

    ctx = chat_context()
    start = store.begin_turn(ctx, turn_token="seeded-turn", request_sha256="0" * 64)
    said = {"claims": [], "trace": [], "blocks": [{"type": "text", "fallback_text": answer, "config": {}}]}
    store.commit_turn(ctx, TurnCommit(
        seq=start.seq, last_seq_at_start=start.last_seq_at_start,
        user_message=MessageRecord(message_id=new_uuid(), thread_id=ctx.thread_id, seq=start.seq, role="user",
                                   text="What is app01?", created_at=SAMPLE_NOW_MS),
        assistant_message=MessageRecord(message_id=new_uuid(), thread_id=ctx.thread_id, seq=start.seq,
                                        role="assistant", created_at=SAMPLE_NOW_MS, message=said)))


CPU_WORDS = "The CPU of app01 was 25 % on average today, with its peak of 97.5 % at 10:00. "


@pytest.mark.parametrize("profile", ["full", "compact-v1"])
@pytest.mark.parametrize("share", [0.90, 0.95, 0.99, 1.0])
def test_an_earlier_answer_the_history_has_room_for_is_never_refused_by_the_check_of_the_same_request(
        clock, fake_ng, profile, share):
    # history sizing and the pre-send fit check must agree, or a full-history request could get refused here
    from pyxbotagent.testing import MemoryStore

    model_name = "qwen3.5:9b"
    model = ollama(model_name)
    choice = choose_model(model)
    output = choice.limit("max_output_tokens")
    # room for turns on top of the profile's instructions, tools and answer, so no profile's size caps the context
    context = the_chats_first_request(choice, profile=profile)[1] + output + 65_536
    fresh = MemoryStore(clock=clock)
    fresh.open_thread(chat_context())
    alone = Service(LOOKED_UP, ANSWERED, then=COMPOSED, running=served(context, model_name))
    baseline = whole_turn(clock, fresh, fake_ng, model, alone, "turn-alone-1", sentence="And its memory?",
                          profile=profile)
    assert refused_for_size(baseline) == [], "the fixture must fit before adding history"
    first = alone.bodies[2]
    room = context - output - fit.estimate(first)  # what the first request leaves for earlier turns

    store = MemoryStore(clock=clock)
    store.open_thread(chat_context())
    answer = CPU_WORDS * max(1, int(room * share / estimate_tokens(CPU_WORDS)))
    seed_turn(store, answer)
    service = Service(LOOKED_UP, ANSWERED, then=COMPOSED, running=served(context, model_name))
    message = whole_turn(clock, store, fake_ng, model, service, "turn-after-1", sentence="And its memory?",
                         profile=profile)
    assert refused_for_size(message) == []
    assert len(service.bodies) > 2


def asked_for(said: str) -> int:
    marker = "num_ctx of "
    at = said.index(marker) + len(marker)
    return int("".join(char for char in said[at:at + 12].split(" ")[0] if char.isdigit()))


def test_the_context_the_person_is_told_to_set_holds_a_turn_and_one_tool_answer_at_its_largest(clock, fake_ng):
    # the num_ctx we tell the person to set must also fit the first request plus one big tool answer
    from pyxbotagent.core.bounds import MAX_ANSWER_BYTES
    from pyxbotagent.testing import MemoryStore

    model = ollama("qwen3.5:9b-ctx32k")
    store = MemoryStore(clock=clock)
    store.open_thread(chat_context())
    small = Service(LOOKED_UP, ANSWERED, then=COMPOSED, running=served(32_768))
    refused = refused_for_size(whole_turn(clock, store, fake_ng, model, small, "turn-32k-1"))
    assert refused and "32,768" in refused[0] and "Nothing was cut off" in refused[0]
    wanted = asked_for(refused[0])

    store = MemoryStore(clock=clock)
    store.open_thread(chat_context())
    enough = Service(LOOKED_UP, ANSWERED, then=COMPOSED, running=served(wanted))
    message = whole_turn(clock, store, fake_ng, model, enough, "turn-wanted-1")
    assert refused_for_size(message) == [] and len(enough.bodies) > 2
    body = json.loads(json.dumps(enough.bodies[2]))
    body["messages"] += [
        {"role": "assistant", "content": None,
         "tool_calls": [{"id": "call_r", "type": "function",
                         "function": {"name": "read_metrics", "arguments": "{}"}}]},
        {"role": "tool", "tool_call_id": "call_r", "content": ("1," * MAX_ANSWER_BYTES)[:MAX_ANSWER_BYTES]},
    ]
    choice = choose_model(model)
    choice.profile["limits"]["context_tokens"] = min(choice.limit("context_tokens"), wanted)
    fit.check(choice, body, output_tokens=choice.limit("max_output_tokens"))


@pytest.mark.parametrize("counts", [None, 30_000, 40_000])
def test_the_connection_check_and_the_request_say_one_number(clock, fake_ng, counts):
    # the settings' Test button and a live chat must report the same required context, from the same counting logic
    from pyxbotagent.service import MODEL_CHECK_CONTRACT, check_saved_model
    from pyxbotagent.testing import MemoryStore

    model = ollama("qwen3.5:9b-ctx32k")
    store = MemoryStore(clock=clock)
    store.open_thread(chat_context())
    turn = Service(LOOKED_UP, ANSWERED, then=COMPOSED, running=served(32_768), counts=counts)
    refused = refused_for_size(whole_turn(clock, store, fake_ng, model, turn, "turn-32k-2"))
    tested = Service(LOOKED_UP, ANSWERED, running=served(32_768), counts=counts)
    verdict = check_saved_model({"schema_version": MODEL_CHECK_CONTRACT, "model": model.model_dump()},
                                cache=VerificationCache(), transport=tested.transport, budget_s=30)
    assert verdict["admitted"] is False
    assert refused and asked_for(verdict["message"]) == asked_for(refused[0])
    if counts == 30_000:  # the server counted: both say its number
        assert "30,000" in verdict["message"] and "30,000" in refused[0]
    else:  # no count, or a prompt the server would not take: both say the careful estimate
        _, estimated = the_chats_first_request(choose_model(model))
        assert f"{estimated:,}" in verdict["message"] and f"{estimated:,}" in refused[0]


@pytest.mark.parametrize("profile", ["full", "compact-v1"])
@pytest.mark.parametrize("room_for_turns", [8_192, 16_384, 73_728])
@pytest.mark.parametrize("share", [0.90, 0.95, 0.99])
def test_the_request_the_history_was_sized_for_passes_the_check_before_sending(clock, profile, room_for_turns, share):
    # the served context is what the instructions and tools take plus room for turns, so neither profile's size caps it
    from pyxbotagent.agent.runner import body_of_model, first_request

    choice = choose_model(ollama("qwen3.5:9b-ctx64k"))
    adapter = make_adapter(choice, cache=VerificationCache())
    tools, fixed = the_chats_first_request(choice, adapter, profile=profile)
    served_context = fixed + choice.limit("max_output_tokens") + room_for_turns
    choice.profile["limits"]["context_tokens"] = served_context  # what the check writes in once Ollama said it
    room = fit.room(choice, first_request(tools, choice), body_of_model(choice, adapter))
    common = dict(turn_seq=2, kinds=["value"], objects=[], measures=[], selections=[], results=[],
                  open_question=None, notes=[], page=None, now_ms=clock(), timezone="UTC", sentence="And its memory?",
                  profile=profile)
    alone = prompt.conversation_messages([], room=room, **common)
    left = room.tokens - room.count(alone)
    answer = CPU_WORDS * max(1, int(left * share / estimate_tokens(CPU_WORDS)))
    thread = chat_context().thread_id
    records = [MessageRecord(message_id=new_uuid(), thread_id=thread, seq=1, role="user", text="What is app01?",
                             created_at=SAMPLE_NOW_MS),
               MessageRecord(message_id=new_uuid(), thread_id=thread, seq=1, role="assistant",
                             created_at=SAMPLE_NOW_MS,
                             message={"claims": [], "trace": [],
                                      "blocks": [{"type": "text", "fallback_text": answer, "config": {}}]})]
    messages = prompt.conversation_messages(records, room=room, **common)
    body = adapter.body_of({**first_request(tools, choice), "messages": messages})
    fit.check(choice, body, output_tokens=choice.limit("max_output_tokens"))



def test_a_model_whose_context_nobody_knows_has_no_room_and_its_history_is_held_as_before(clock):
    choice = choose_model(hosted("gpt-5.2"))
    assert fit.room(choice, turn_request([])) is None
    fit.check(choice, {"messages": [{"role": "system", "content": "x " * 200_000}]}, output_tokens=4096)


def test_the_check_made_ahead_of_the_first_call_shares_that_calls_time_and_its_refusal():
    # the pre-built connection check shares its time budget and any refusal with the first real call
    service = Service(LOOKED_UP, ANSWERED, calls(call("search_objects", {"query": "app01"})), running=served(32_768))
    adapter = make_adapter(choose_model(ollama()), transport=service.transport, cache=VerificationCache())
    adapter.connection_check.prepare(30)
    assert len(service.bodies) == 2 and adapter.connection_check.verification.admitted
    assert adapter.complete(big_request(2_000), timeout_s=30)["tool_calls"] and len(service.bodies) == 3

    failing = Service(LOOKED_UP, ANSWERED, running=served(32_768))
    adapter = make_adapter(choose_model(ollama()), transport=failing.transport, cache=VerificationCache())
    adapter.connection_check.prepare(30, chat_request_tokens=40_000)
    with pytest.raises(AdapterError) as refused:
        adapter.complete(big_request(2_000), timeout_s=30)
    said = refused.value.message
    assert refused.value.code == "budget_exceeded" and "40,000" in said and "num_ctx" in said
    assert program_words(said, []) == []
    assert len(failing.bodies) == 2


def the_chats_first_request(choice, adapter: Any = None, profile: str = "full") -> tuple[list[dict[str, Any]], int]:
    # returns (tools offered, tokens the connection check is told the first request will need)
    from pyxbotagent.agent.prompt import offered_tools, tool_schemas
    from pyxbotagent.agent.runner import chat_request_tokens, default_registry

    registry = default_registry()
    tools = tool_schemas(registry, offered_tools(registry), profile=profile)
    return tools, chat_request_tokens(choice, tools, adapter, profile=profile)


def a_turns_first_messages(clock) -> list[dict[str, Any]]:
    from pyxbotagent.compose import COMPOSED_KINDS

    return prompt.conversation_messages([], turn_seq=1, kinds=COMPOSED_KINDS, objects=[], measures=[], selections=[],
                                        results=[], open_question=None, notes=[], page=None, now_ms=clock(),
                                        timezone="UTC", sentence="What is the CPU of app01 today?")


def asked_natively(counted: dict[str, Any], served_context: int) -> bool:
    # true only if the count was asked without truncation, at the server's real context, for exactly one token
    options = counted.get("options") or {}
    return (counted.get("truncate") is False and options.get("num_ctx") == served_context
            and options.get("num_predict") == 1 and "shift" not in counted and counted.get("stream") is False)


@pytest.mark.parametrize("name, counts", [("qwen3.5:9b-ctx32k", 20_000),   # 8 192 kept for a thinking answer
                                           ("llama3.1:8b-ctx32k", 30_000)])  # 2 000 kept for the answer
def test_a_32k_model_whose_server_counts_the_instructions_and_tools_within_its_context_is_asked_the_question(
        clock, store, fake_ng, name, counts):
    # the server's own count, not the careful estimate, decides here - it counted low enough for the model to pass
    model = ollama(name)
    choice = choose_model(model)
    _, estimated = the_chats_first_request(choice)
    assert estimated + choice.limit("max_output_tokens") > 32_768  # by the estimate alone it would be refused
    service = Service(LOOKED_UP, ANSWERED, then=COMPOSED, running=served(32_768, name), counts=counts)
    message = whole_turn(clock, store, fake_ng, model, service, "turn-counted-1")
    assert refused_for_size(message) == []
    assert len(service.counted) == 1 and len(service.bodies) > 2
    # what the server counted is what the turn sends first: the same instructions, the same tools
    counted, first = service.counted[0], service.bodies[2]
    assert service.count_paths == ["/api/chat"] and asked_natively(counted, 32_768)
    assert counted["model"] == name and counted["tools"] == first["tools"]
    assert counted["messages"][0]["role"] == "system" and counted["messages"][0] == first["messages"][0]
    assert fit.count(choice, first).measured == counts


@pytest.mark.parametrize("name, context, counts", [
    ("qwen3.5:9b-ctx32k", 32_768, 40_000),    # a cut would keep 16 387: room for the 8 192 of a thinking answer
    ("llama3.1:8b-ctx16k", 16_384, 25_000),   # a cut would keep 8 195: room for the 2 000 of its answer
])
def test_instructions_and_tools_longer_than_the_context_are_refused_by_the_server_and_the_model_is_never_admitted(
        clock, store, fake_ng, name, context, counts):
    # Ollama's OpenAI-interface cut-and-count trick must not fool the check into admitting a model that doesn't fit
    from pyxbotagent.service import MODEL_CHECK_CONTRACT, check_saved_model

    model = ollama(name)
    choice = choose_model(model)
    _, estimated = the_chats_first_request(choice)
    output = choice.limit("max_output_tokens")
    assert kept_of_a_cut(context) + output <= context  # a cut count would have let the model in
    service = Service(LOOKED_UP, ANSWERED, then=COMPOSED, running=served(context, name), counts=counts)
    said = refused_for_size(whole_turn(clock, store, fake_ng, model, service, "turn-too-long-1"))
    assert said and f"{context:,}" in said[0] and f"{estimated:,}" in said[0] and "num_ctx" in said[0]
    assert f"{kept_of_a_cut(context):,}" not in said[0] and "Nothing was cut off" in said[0]
    assert asked_for(said[0]) >= estimated + output
    assert program_words(said[0], []) == []
    assert len(service.bodies) == 2  # only the connection check reached the model
    assert service.count_paths == ["/api/chat"] and asked_natively(service.counted[0], context)
    assert fit.count(choice, service.counted[0]).measured == 0

    # the Test button says the same, and the refusal is kept like any failed check: a turn after it takes it and
    # asks the server nothing
    from pyxbotagent.adapters.verify import verification_of

    tested = Service(LOOKED_UP, ANSWERED, running=served(context, name), counts=counts)
    cache = VerificationCache()
    verdict = check_saved_model({"schema_version": MODEL_CHECK_CONTRACT, "model": model.model_dump()},
                                cache=cache, transport=tested.transport, budget_s=30)
    assert verdict["admitted"] is False and verdict["code"] == "budget_exceeded"
    assert asked_for(verdict["message"]) == asked_for(said[0])
    kept = verification_of(choice, cache)
    assert kept is not None and not kept.admitted and not kept.transient
    adapter = make_adapter(choose_model(model), transport=tested.transport, cache=cache)
    tools, _ = the_chats_first_request(choice)
    from pyxbotagent.agent.runner import chat_request_tokens
    adapter.connection_check.prepare(30, chat_request_tokens=chat_request_tokens(choice, tools, adapter))
    assert adapter.connection_check.refused is kept
    assert len(tested.counted) == 1 and len(tested.bodies) == 2


@pytest.mark.parametrize("error, code", [
    (too_long(40_000, 32_768)["error"], "budget_exceeded"),                  # llama-server's own wording
    ("the input length exceeds the context length", "budget_exceeded"),     # an older runner's wording
    ('"qwen3.5:9b-ctx32k" does not support thinking', "internal_error"),     # a refusal of something else
])
def test_only_the_servers_refusal_of_a_prompt_longer_than_the_context_says_the_prompt_does_not_fit(error, code):
    # only Ollama's specific "exceeds context" wording counts as a not-fit signal; any other 400 falls back to the estimate
    def service(request: httpx.Request) -> httpx.Response:
        return httpx.Response(400, json={"error": error})

    choice = choose_model(ollama())
    adapter = make_adapter(choice, transport=httpx.MockTransport(service), cache=VerificationCache())
    body = adapter.body_of(big_request(2_000))
    with pytest.raises(AdapterError) as refused:
        adapter.prompt_tokens(body, timeout_s=10, context=32_768)
    assert refused.value.code == code and refused.value.status == 400
    assert error not in refused.value.message


def test_a_count_that_leaves_no_room_for_the_answer_says_the_servers_number(clock, store, fake_ng):
    # the count fits the prompt but leaves no room for the answer, so it must still be refused, using the server's number
    model = ollama("qwen3.5:9b-ctx32k")
    choice = choose_model(model)
    output = choice.limit("max_output_tokens")
    service = Service(LOOKED_UP, ANSWERED, then=COMPOSED, running=served(32_768), counts=30_000)
    said = refused_for_size(whole_turn(clock, store, fake_ng, model, service, "turn-no-room-1"))
    assert said and "32,768" in said[0] and "30,000" in said[0] and "num_ctx" in said[0]
    assert program_words(said[0], []) == []
    assert len(service.counted) == 1 and len(service.bodies) == 2  # the turn's own request never went out
    assert fit.count(choice, service.counted[0]).measured == 0
    assert asked_for(said[0]) >= 30_000 + output + fit.one_answer(choice)


def test_a_server_that_reports_no_count_leaves_the_careful_estimate(clock, store, fake_ng):
    model = ollama("qwen3.5:9b-ctx32k")
    _, estimated = the_chats_first_request(choose_model(model))
    service = Service(LOOKED_UP, ANSWERED, then=COMPOSED, running=served(32_768), counts=None)
    said = refused_for_size(whole_turn(clock, store, fake_ng, model, service, "turn-no-count-1"))
    assert said and f"{estimated:,}" in said[0] and "Nothing was cut off" in said[0]
    assert len(service.counted) == 1 and len(service.bodies) == 2


@pytest.mark.parametrize("failure, code, words", [
    (httpx.Response(500, json={"error": "model runner has unexpectedly stopped"}), "internal_error", "answered 500"),
    (httpx.Response(429, json={"error": "server busy, please try again"}), "internal_error", "answered 429"),
    (httpx.ReadTimeout("no answer"), "timeout", "did not answer within"),
    (httpx.ConnectError("refused"), "internal_error", "could not be reached"),
])
def test_a_count_that_did_not_come_says_what_happened_and_is_asked_again(failure, code, words):
    # a failed/slow count must say what happened (not "may still be loading"), and nothing is cached, so it retries
    from pyxbotagent.adapters.verify import verification_of
    from pyxbotagent.service import MODEL_CHECK_CONTRACT, check_saved_model

    model = ollama("qwen3.5:9b-ctx32k")
    tested = Service(LOOKED_UP, ANSWERED, LOOKED_UP, ANSWERED, running=served(32_768), counts=20_000,
                     count_fails=failure)
    cache = VerificationCache()
    verdict = check_saved_model({"schema_version": MODEL_CHECK_CONTRACT, "model": model.model_dump()},
                                cache=cache, transport=tested.transport, budget_s=30)
    said = verdict["message"]
    assert verdict["admitted"] is False and verdict["code"] == code
    assert words in said and "instructions and tools" in said and "ask again" in said.lower()
    assert "loading" not in said and "num_ctx" not in said
    assert program_words(said, []) == []
    notes = {one["name"]: one for one in verdict["checks"]}
    assert notes["context_size_declared"]["ok"] is False and words in notes["context_size_declared"]["note"]
    # nothing was kept: the turn after it makes the check again, and the server is asked to count again
    assert verification_of(choose_model(model), cache) is None
    tested.count_fails = None
    adapter = make_adapter(choose_model(model), transport=tested.transport, cache=cache)
    from pyxbotagent.agent.runner import chat_request_tokens
    choice = adapter.choice
    tools, _ = the_chats_first_request(choice)
    adapter.connection_check.prepare(30, chat_request_tokens=chat_request_tokens(choice, tools, adapter))
    assert adapter.connection_check.verification.admitted and len(tested.counted) == 2


def test_a_model_whose_own_context_is_smaller_than_what_its_server_serves_is_held_to_its_own(clock, store, fake_ng):
    # the model's documented context can be smaller than what its server reports; the smaller one wins, no num_ctx
    # is advised since a bigger one wouldn't raise the model's own limit
    from pyxbotagent.service import MODEL_CHECK_CONTRACT, check_saved_model

    model = ollama("qwen3:8b")
    choice = choose_model(model)
    assert choice.limit("context_tokens") == 40_000 and 32_000 + choice.limit("max_output_tokens") <= 40_960
    tested = Service(LOOKED_UP, ANSWERED, running=served(40_960, "qwen3:8b"), counts=32_000)
    verdict = check_saved_model({"schema_version": MODEL_CHECK_CONTRACT, "model": model.model_dump()},
                                cache=VerificationCache(), transport=tested.transport, budget_s=30)
    said = verdict["message"]
    assert verdict["admitted"] is False and verdict["code"] == "budget_exceeded"
    assert "40,000" in said and "32,000" in said and "num_ctx" not in said and "larger context" in said
    assert program_words(said, []) == []

    service = Service(LOOKED_UP, ANSWERED, then=COMPOSED, running=served(40_960, "qwen3:8b"), counts=32_000)
    refused = refused_for_size(whole_turn(clock, store, fake_ng, model, service, "turn-own-context-1"))
    assert refused and "40,000" in refused[0] and "num_ctx" not in refused[0] and len(service.bodies) == 2


@pytest.mark.parametrize("profile, name, context, counts", [
    ("compact-v1", "qwen3.5:9b-ctx64k", 65_536, 60_000),
    ("full", "qwen3.5:9b-ctx128k", 131_072, 125_000),
])
def test_a_server_that_counts_more_than_estimated_is_believed(clock, store, fake_ng, profile, name, context, counts):
    # the estimate is meant to never undercount, but an unfamiliar model family can still beat it - the server wins
    model = ollama(name)
    choice = choose_model(model)
    _, estimated = the_chats_first_request(choice, profile=profile)
    output = choice.limit("max_output_tokens")
    assert estimated + output <= context < counts + output
    service = Service(LOOKED_UP, ANSWERED, then=COMPOSED, running=served(context, name), counts=counts)
    said = refused_for_size(whole_turn(clock, store, fake_ng, model, service, "turn-counted-more-1",
                                       profile=profile))
    assert said and f"{counts:,}" in said[0] and f"{context:,}" in said[0]
    assert len(service.bodies) == 2


@pytest.mark.parametrize("counts", [20_000, 70_000])
def test_the_servers_count_stands_for_the_instructions_and_tools_of_every_request_lower_or_higher(clock, counts):
    # the server's count only replaces the estimate for the part it measured; the rest of the request stays estimated
    from pyxbotagent.agent.runner import first_request

    choice = choose_model(ollama("qwen3.5:9b"))
    adapter = make_adapter(choice, cache=VerificationCache())
    tools, told = the_chats_first_request(choice, adapter)
    fit.use_measured(choice, fit.FixedPart.of(fit.counted_body(told), counts))
    request = first_request(tools, choice)
    messages = a_turns_first_messages(clock)
    body = adapter.body_of({**request, "messages": messages})
    rest = request_tokens({"messages": body["messages"][1:]})
    assert fit.count(choice, body).tokens == counts + rest
    assert fit.room(choice, request, adapter.body_of).count(messages) == counts + rest
    # a request that does not begin with the counted part - other tools offered - is estimated whole
    other = adapter.body_of({**request, "tools": tools[:1], "messages": messages})
    assert fit.count(choice, other).measured == 0
    assert fit.count(choice, other).tokens == request_tokens(other)


def test_gpt41_is_asked_exactly_as_before_and_nothing_of_it_is_counted(clock, store, fake_ng):
    # GPT-4.1's server never reports a context, so nothing here is server-counted or capped
    service = Service(LOOKED_UP, ANSWERED, then=COMPOSED, counts=12_345)
    message = whole_turn(clock, store, fake_ng, GPT, service, "turn-gpt-counted-1")
    assert refused_for_size(message) == [] and service.counted == []
    choice = choose_model(GPT)
    assert len(service.bodies) > 2
    for body in service.bodies:
        assert body["max_tokens"] == choice.limit("max_output_tokens") and "reasoning_effort" not in body
        assert fit.count(choice, body) == fit.Counted(measured=0, estimated=request_tokens(body), ratio=1.0)


def test_the_count_is_kept_with_the_check_for_as_long_as_the_check():
    # the count lives and dies with the cached connection check, not on its own
    from pyxbotagent.adapters.verify import SUCCESS_TTL_S
    from pyxbotagent.agent.runner import chat_request_tokens

    now = [0.0]
    cache = VerificationCache(clock=lambda: now[0])
    model = ollama("qwen3.5:9b-ctx32k")
    service = Service(LOOKED_UP, ANSWERED, LOOKED_UP, ANSWERED, then=calls(call("search_objects", {"query": "a"})),
                      running=served(32_768), counts=20_000)

    def a_turn():
        choice = choose_model(model)
        adapter = make_adapter(choice, transport=service.transport, cache=cache)
        tools, _ = the_chats_first_request(choice)
        adapter.connection_check.prepare(60, chat_request_tokens=chat_request_tokens(choice, tools, adapter))
        return choice, adapter.connection_check

    choice, check = a_turn()
    assert check.verification.admitted and len(service.counted) == 1
    fit.forget_counts()
    choice, check = a_turn()
    assert check.verification.admitted and len(service.counted) == 1
    assert fit.count(choice, service.counted[0]).measured == 20_000

    now[0] += SUCCESS_TTL_S + 1
    service.counts, service.running = None, served(131_072)
    choice, check = a_turn()
    assert len(service.counted) == 2 and check.verification.admitted
    assert fit.count(choice, service.counted[0]).measured == 0


def test_the_test_button_says_what_the_server_counted():
    from pyxbotagent.service import MODEL_CHECK_CONTRACT, check_saved_model

    model = ollama("qwen3.5:9b-ctx32k")
    tested = Service(LOOKED_UP, ANSWERED, running=served(32_768), counts=20_000)
    verdict = check_saved_model({"schema_version": MODEL_CHECK_CONTRACT, "model": model.model_dump()},
                                cache=VerificationCache(), transport=tested.transport, budget_s=30)
    assert verdict["admitted"] is True and len(tested.counted) == 1
    assert "20000" in verdict["message"] and "32768" in verdict["message"]
