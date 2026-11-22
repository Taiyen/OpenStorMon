"""A streamed ask is the same turn told as SSE events: accepted, a status per step, one end. Also covers a client
going away and how a turn counts its model calls."""

from __future__ import annotations

import asyncio
import functools
import json
import threading
import time
import uuid
from typing import Any

import pytest
from starlette.testclient import TestClient

from pyxbotagent import service
from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent import runner
from pyxbotagent.agent.loop import COMPOSING_NOTE, GENERIC_STEP_NOTE, NEXT_STEP_NOTE, STEP_NOTES, step_note
from pyxbotagent.agent.turns import UNDERSTANDING
from pyxbotagent.compose.plain import program_words
from pyxbotagent.core import schemas
from pyxbotagent.core.config import Config
from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.core.runtime import Runtime
from pyxbotagent.service import create_app
from pyxbotagent.testing import MemoryStore, ask_request, chat_context, credentials

TOKEN = "service-token-for-tests"
AUTH = {"Authorization": f"Bearer {TOKEN}"}
TODAY = {"kind": "calendar", "calendar": "today"}
WAIT_S = 5.0


def value_draft(obj: str, result: str, measure: str) -> dict:
    return {"kind": "value", "subject": {"object_refs": [obj], "selection_ref": None}, "result_refs": [result],
            "measure_ref": measure, "row": {"object_ref": obj}}


def value_script(measure: str) -> list[Any]:
    return [
        tool_calls(("search_objects", {"query": "app01"})),
        tool_calls(("read_metrics", {"subject": {"object_ref": "o_1"}, "measure_ref": measure, "period": TODAY})),
        tool_calls(("compose_answer", {"claims": [value_draft("o_1", "r_1", measure)]})),
    ]


def app_for(runtime: Runtime, world, adapter: ScriptedAdapter):
    runtime.config = Config(service_token=TOKEN)
    run = functools.partial(runner.run_turn, adapter_factory=lambda choice: adapter, registry=world.registry,
                            environ={})
    return create_app(runtime=runtime, runner=run)


def body_of(kit, runtime: Runtime, sentence: str = "What is the CPU of app01 today?", **fields: Any) -> dict:
    return ask_request(sentence, credentials=credentials(model=kit.model_config()), now_ms=runtime.clock(),
                       **fields).to_json()


def events_of(text: str) -> list[dict[str, Any]]:
    """The events of an SSE body, as a browser reads them: comment lines skipped, the event name beside its JSON."""
    events = []
    for frame in text.split("\n\n"):
        lines = [line for line in frame.split("\n") if line and not line.startswith(":")]
        if not lines:
            continue
        name = next(line[len("event: "):] for line in lines if line.startswith("event: "))
        data = json.loads("\n".join(line[len("data: "):] for line in lines if line.startswith("data: ")))
        assert data["event"] == name
        events.append(data)
    return events


def is_subsequence(wanted: list[Any], seen: list[Any]) -> bool:
    """True when every item of `wanted` appears in `seen`, in the same order (others may stand between)."""
    rest = iter(seen)
    return all(any(one == item for item in rest) for one in wanted)


def assert_stream_order(events: list[dict[str, Any]]) -> None:
    """accepted, then statuses only, then exactly one end, seq numbers counting from 1 without a gap."""
    names = [one["event"] for one in events]
    assert names and names[0] == "accepted", names
    ends = [index for index, name in enumerate(names) if name in ("done", "failed")]
    assert ends == [len(names) - 1], names
    assert set(names[1:-1]) <= {"status"}, names
    assert [one["seq"] for one in events] == list(range(1, len(events) + 1))


def test_counterexample_two_ends_or_a_status_after_the_end_break_the_order():
    good = [{"event": "accepted", "seq": 1}, {"event": "status", "seq": 2}, {"event": "done", "seq": 3}]
    assert_stream_order(good)
    for broken in ([*good, {"event": "failed", "seq": 4}], [*good, {"event": "status", "seq": 4}],
                   [good[1], good[0], good[2]], [good[0], good[2]] + [{"event": "status", "seq": 3}]):
        with pytest.raises(AssertionError):
            assert_stream_order(broken)
    assert is_subsequence(["a", "c"], ["a", "b", "c"]) and not is_subsequence(["c", "a"], ["a", "b", "c"])


def test_a_streamed_ask_says_each_step_and_ends_with_the_composed_message(runtime, world, kit, store, ctx):
    measure = kit.seed_cpu(store, ctx)
    app = app_for(runtime, world, ScriptedAdapter(value_script(measure)))
    with TestClient(app) as client:
        reply = client.post("/v1/ask", json=body_of(kit, runtime, stream=True), headers=AUTH)

    assert reply.status_code == 200 and reply.headers["content-type"].startswith("text/event-stream")
    assert reply.headers["cache-control"] == "no-cache, no-transform"
    events = events_of(reply.text)
    for event in events:
        assert schemas.errors(event, "stream-event") == [], event
    # the order, not a count: accepted, the statuses, one end; a step the runner adds later changes nothing here
    assert_stream_order(events)
    statuses = [(one["phase"], one["tool"], one["note"]) for one in events if one["event"] == "status"]
    loop_steps = [
        ("reading", None, UNDERSTANDING),
        ("calling_tool", "search_objects", "Finding app01…"),
        ("reading", None, NEXT_STEP_NOTE),
        ("calling_tool", "read_metrics", "Reading CPU for app01 from XorMon…"),
        ("reading", None, NEXT_STEP_NOTE),
        ("composing", "compose_answer", COMPOSING_NOTE),
    ]
    assert is_subsequence(loop_steps, statuses), statuses
    # every other status is one of the runner's own steps, never a sentence from anywhere else
    assert all(one in loop_steps or one[2] in runner.RUNNER_NOTES for one in statuses), statuses
    done = events[-1]["message"]
    assert schemas.errors(done, "message") == []
    assert done["state"] == "ready" and done["claims"][0]["kind"] == "value"
    assert done["claims"][0]["value"]["number"] == 25.0
    # one message from the start: the accepted event named it, the store keeps it
    assert events[0]["message_id"] == done["id"] == store.list_messages(ctx)[1].message["id"]
    assert kit.MODEL_KEY not in reply.text


def test_a_plain_ask_is_answered_as_before_and_says_what_the_streamed_one_says(runtime, world, kit, store, ctx,
                                                                              clock, fake_ng, agent_catalog):
    # the counterpart: without stream the answer is the one JSON message, and its meaning is the streamed one's
    measure = kit.seed_cpu(store, ctx)
    app = app_for(runtime, world, ScriptedAdapter(value_script(measure)))
    with TestClient(app) as client:
        plain = client.post("/v1/ask", json=body_of(kit, runtime), headers=AUTH)
    assert plain.status_code == 200 and plain.headers["content-type"].startswith("application/json")
    message = plain.json()
    assert message["schema_version"] == "agent.message/1" and "event:" not in plain.text

    other = MemoryStore(clock=clock)
    other.open_thread(ctx)
    kit.seed_cpu(other, ctx)
    twin = Runtime(config=Config(), clock=clock, store=other, catalog=agent_catalog,
                   ng_factory=lambda call, creds: fake_ng)
    streamed_app = app_for(twin, world, ScriptedAdapter(value_script(measure)))
    with TestClient(streamed_app) as client:
        streamed = events_of(client.post("/v1/ask", json=body_of(kit, twin, stream=True), headers=AUTH).text)
    done = streamed[-1]["message"]
    assert [one["text"] for one in done["claims"]] == [one["text"] for one in message["claims"]]
    assert [one["type"] for one in done["blocks"]] == [one["type"] for one in message["blocks"]]


def test_a_streamed_ask_that_cannot_start_is_refused_as_a_plain_one_is(runtime, world, kit):
    # a reply to a question in a conversation this service does not hold: refused before any turn, as JSON
    elsewhere = chat_context(thread_id=str(uuid.uuid4()), now_ms=runtime.clock())
    answer = {"question_id": "q_1", "option_id": "o_1", "free_text": None}
    app = app_for(runtime, world, ScriptedAdapter([]))
    with TestClient(app) as client:
        plain = client.post("/v1/ask", json=body_of(kit, runtime, "", context=elsewhere, answer_to=answer),
                            headers=AUTH)
        streamed = client.post("/v1/ask", json=body_of(kit, runtime, "", context=elsewhere, answer_to=answer,
                                                         stream=True), headers=AUTH)
    assert streamed.status_code == plain.status_code == 404
    assert streamed.headers["content-type"].startswith("application/json")
    assert streamed.json()["error"]["code"] == plain.json()["error"]["code"] == "thread_not_found"


def test_a_turn_answered_without_events_streams_as_accepted_and_its_end(runtime, world, kit, store, ctx):
    # the same request again after its turn ended: the stored answer, told as accepted and done
    measure = kit.seed_cpu(store, ctx)
    app = app_for(runtime, world, ScriptedAdapter(value_script(measure)))
    body = body_of(kit, runtime, stream=True, turn_token="once")
    with TestClient(app) as client:
        first = events_of(client.post("/v1/ask", json=body, headers=AUTH).text)
        again = events_of(client.post("/v1/ask", json=body, headers=AUTH).text)
    assert [one["event"] for one in again] == ["accepted", "done"]
    assert [one["seq"] for one in again] == [1, 2]
    assert again[0]["message_id"] == again[1]["message"]["id"] == first[-1]["message"]["id"]
    for event in again:
        assert schemas.errors(event, "stream-event") == []


def test_a_quiet_stream_carries_a_comment_line_that_is_no_event(runtime, world, kit, store, ctx, monkeypatch):
    measure = kit.seed_cpu(store, ctx)
    monkeypatch.setattr(service, "KEEPALIVE_S", 0.05)
    script = value_script(measure)
    slow_first = script[0]

    def slow(request):
        time.sleep(0.3)
        return slow_first

    app = app_for(runtime, world, ScriptedAdapter([slow] + script[1:]))
    with TestClient(app) as client:
        reply = client.post("/v1/ask", json=body_of(kit, runtime, stream=True), headers=AUTH)
    assert ": still working" in reply.text
    events = events_of(reply.text)
    assert [one["seq"] for one in events] == list(range(1, len(events) + 1))
    assert events[-1]["event"] == "done"


def test_a_quick_stream_carries_no_comment_line(runtime, world, kit, store, ctx):
    measure = kit.seed_cpu(store, ctx)
    app = app_for(runtime, world, ScriptedAdapter(value_script(measure)))
    with TestClient(app) as client:
        reply = client.post("/v1/ask", json=body_of(kit, runtime, stream=True), headers=AUTH)
    assert ": still working" not in reply.text


async def _ask_and_go_away(app, body: dict) -> list[dict[str, Any]]:
    """Call the service as a browser that reads the first event of the stream and then closes the connection."""
    sent: list[dict[str, Any]] = []
    first_event = asyncio.Event()
    asked = False

    async def receive() -> dict[str, Any]:
        nonlocal asked
        if not asked:
            asked = True
            return {"type": "http.request", "body": json.dumps(body).encode(), "more_body": False}
        await first_event.wait()
        return {"type": "http.disconnect"}

    async def send(message: dict[str, Any]) -> None:
        sent.append(message)
        if message["type"] == "http.response.body" and b"event: accepted" in message.get("body", b""):
            first_event.set()

    scope = {"type": "http", "asgi": {"version": "3.0", "spec_version": "2.3"}, "http_version": "1.1",
             "method": "POST", "scheme": "http", "path": "/v1/ask", "raw_path": b"/v1/ask", "query_string": b"",
             "root_path": "", "client": ("test", 1), "server": ("test", 80),
             "headers": [(b"authorization", f"Bearer {TOKEN}".encode()), (b"content-type", b"application/json")]}
    await asyncio.wait_for(app(scope, receive, send), WAIT_S)
    return sent


def test_a_client_that_goes_away_stops_its_turn_as_closed_and_nothing_is_kept(runtime, world, kit, store, ctx):
    measure = kit.seed_cpu(store, ctx)
    release = threading.Event()
    script = value_script(measure)

    def held(request):
        release.wait(WAIT_S)
        return script[0]

    app = app_for(runtime, world, ScriptedAdapter([held] + script[1:]))
    try:
        sent = asyncio.run(_ask_and_go_away(app, body_of(kit, runtime, stream=True)))
        started = next(one for one in sent if one["type"] == "http.response.start")
        assert started["status"] == 200
        deadline = time.monotonic() + WAIT_S
        while time.monotonic() < deadline:
            turn = store.get_turn(ctx, 1)
            if turn is not None and turn.state != "running":
                break
            time.sleep(0.02)
        turn = store.get_turn(ctx, 1)
        assert (turn.state, turn.cancel_reason) == ("cancelled", "closed")
    finally:
        release.set()
    assert [one.role for one in store.list_messages(ctx)] == []


def _object(ref: str, name: str, turn_seq: int = 1) -> ObjectRef:
    return ObjectRef(ref=ref, item_id=f"vm-{name}", platform="vmware", kind="vm", name=name, verified_by="search",
                     verified_at=1, status="determined", candidates_found=1,
                     origin=Origin(turn_seq=turn_seq, how="named"))


@pytest.fixture
def held(store, ctx, kit):
    """A thread that holds CPU (m_1) and two objects, app01 (o_1) and one named with underscores (o_2)."""
    measure = kit.seed_cpu(store, ctx)
    for name in ("app01", "db_prod_01"):
        ref = store.allocate_ref(ctx, "o")
        store.put_object_ref(ctx, _object(ref, name))
    return measure


def test_a_step_names_what_the_thread_holds(held, store, tctx):
    assert step_note("search_objects", {"query": "win-app-036"}, store, tctx) == "Finding win-app-036…"
    assert step_note("find_by_address", {"value": "10.22.111.87"}, store, tctx) == "Finding what is at 10.22.111.87…"
    one = {"subject": {"object_ref": "o_1"}, "measure_ref": held, "period": TODAY}
    assert step_note("read_metrics", one, store, tctx) == "Reading CPU for app01 from XorMon…"
    many = {"subject": {"object_refs": ["o_1", "o_2", "o_1", "o_2", "o_1"]}, "measure_ref": held, "period": TODAY}
    assert step_note("read_metrics", many, store, tctx) == "Reading CPU for 5 objects from XorMon…"
    scoped = {"subject": {"scope": {"kind": "vm"}}, "measure_ref": held, "period": TODAY}
    assert step_note("read_series", scoped, store, tctx) == "Reading CPU over time for all matching objects from XorMon…"
    # a name NG gave is said as it is, underscores and all
    assert step_note("capabilities", {"object_ref": "o_2"}, store, tctx) == "Checking what can be read for db_prod_01…"


def test_a_step_without_a_known_plain_name_says_the_sentence_without_names(held, store, tctx):
    # the counterpart: nothing unknown and nothing of the program is ever said
    assert step_note("read_metrics", {"subject": {"object_ref": "o_9"}, "measure_ref": held}, store, tctx) == \
        STEP_NOTES["read_metrics"][1]
    assert step_note("read_metrics", {"subject": {"object_ref": "o_1"}, "measure_ref": "m_9"}, store, tctx) == \
        STEP_NOTES["read_metrics"][1]
    assert step_note("search_objects", {"query": "r_12 missing_ids"}, store, tctx) == "Finding the objects…"
    assert step_note("search_objects", {}, store, tctx) == "Finding the objects…"
    # "what can you do" has a step sentence of its own now; a tool without one says the general sentence
    assert step_note("about", {"query": "what can you do"}, store, tctx) == STEP_NOTES["about"][1] \
        == "Checking what I can help with…"
    assert step_note("a_tool_without_a_sentence", {"query": "db01"}, store, tctx) == GENERIC_STEP_NOTE
    assert step_note("alerts_active", {"subject": {"object_ref": "o_1"}}, store, tctx) == \
        "Reading the active alerts from XorMon…"


def test_every_step_sentence_is_plain_words():
    for named, bare in STEP_NOTES.values():
        assert program_words(bare) == [], bare
        if named is not None:
            assert program_words(named.format(query="db01", address="10.0.0.1", object="db01", subject="db01",
                                              measure="CPU")) == [], named
    for sentence in (UNDERSTANDING, NEXT_STEP_NOTE, COMPOSING_NOTE, GENERIC_STEP_NOTE):
        assert program_words(sentence) == []


def test_a_long_search_is_said_cut_on_one_line(held, store, tctx):
    said = step_note("search_objects", {"query": "a  very\nlong " + "name" * 40}, store, tctx)
    assert said.startswith("Finding a very long name") and "\n" not in said and len(said) < 80


def test_the_model_calls_of_a_turn_are_the_requests_the_provider_was_sent(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    script = value_script(measure)
    script[0]["usage"]["model_calls"] = 2  # the adapter had to ask twice for the first step
    message, _ = turn("What is the CPU of app01 today?", script)
    assert message["usage"]["model_calls"] == 4
    assert [one.usage.model_calls for one in store.list_model_calls(ctx)] == [2, 1, 1]


def test_an_adapter_that_does_not_count_its_requests_counts_one_per_call(turn, store, ctx, kit):
    # the counterpart: no count, or not a count, is one request
    measure = kit.seed_cpu(store, ctx)
    script = value_script(measure)
    del script[0]["usage"]["model_calls"]
    script[1]["usage"]["model_calls"] = "two"
    message, _ = turn("What is the CPU of app01 today?", script)
    assert message["usage"]["model_calls"] == 3
