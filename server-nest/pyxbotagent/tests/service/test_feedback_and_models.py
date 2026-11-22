"""POST /v1/feedback files one rating line per turn; GET /v1/models names only models with a written-down profile."""

from __future__ import annotations

import json

import pytest
from starlette.testclient import TestClient

from pyxbotagent.adapters.profiles import profile_for
from pyxbotagent.agent.model_hints import RECOMMENDED, recommended_models
from pyxbotagent.agent.turns import TurnOutput, book_for
from pyxbotagent.core.clock import ManualClock
from pyxbotagent.core.config import Config
from pyxbotagent.core.ids import new_uuid
from pyxbotagent.core.model import MESSAGE_CONTRACT
from pyxbotagent.core.runtime import Runtime
from pyxbotagent.core.threads import ToolCall
from pyxbotagent.service import create_app, placeholder_run_turn
from pyxbotagent.store import feedback
from pyxbotagent.store.feedback import FEEDBACK_FILE, MAX_NOTE_CHARS
from pyxbotagent.testing import SAMPLE_NOW_MS, MemoryStore, ask_request, chat_context

TOKEN = "service-token-for-tests"
AUTH = {"Authorization": f"Bearer {TOKEN}"}


class _World:
    def __init__(self, directory, monkeypatch) -> None:
        monkeypatch.setattr(feedback, "FEEDBACK_DIR", directory)
        self.file = directory / FEEDBACK_FILE
        self.clock = ManualClock(SAMPLE_NOW_MS)
        self.store = MemoryStore(clock=self.clock)
        self.ctx = chat_context()
        self.store.open_thread(self.ctx)
        runtime = Runtime(config=Config(service_token=TOKEN), clock=self.clock, store=self.store)
        self.client = TestClient(create_app(runtime=runtime, runner=placeholder_run_turn))
        self.message_id = ""

    def answer_one_turn(self) -> None:
        clock = self.clock

        def work(handle):
            handle.store.record_tool_call(handle.ctx, ToolCall(step=1, tool="search_objects", args={"query": "app01"},
                                                               ok=True, at=clock()))
            self.message_id = handle.message_id
            return TurnOutput(message={
                "schema_version": MESSAGE_CONTRACT, "id": handle.message_id, "thread_id": handle.ctx.thread_id,
                "turn_seq": handle.seq, "role": "assistant", "state": "ready", "handler": "agent",
                "created_at": clock(), "blocks": [], "claims": [],
                "trace": [{"step": 1, "kind": "tool", "tool": "search_objects", "summary": "search_objects: 1 found",
                           "refs_in": [], "refs_out": [], "ms": 3, "ok": True, "refusal_code": None}],
                "usage": None, "standing": None, "error": None, "turn_ms": 5})

        answer = book_for(self.store, clock=clock).run(
            ask_request("What is app01?", turn_token="seed-1", now_ms=clock()), work)
        assert answer["state"] == "ready"

    def rate(self, *, turn: int = 1, verdict: str = "wrong", note=None, context=None, headers=AUTH, **more):
        body = {"schema_version": "agent.feedback/1",
                "context": (context or chat_context(now_ms=self.clock())).to_json(),
                "turn": turn, "verdict": verdict, "note": note, **more}
        return self.client.post("/v1/feedback", json=body, headers=headers)

    def lines(self) -> list[dict]:
        if not self.file.exists():
            return []
        return [json.loads(line) for line in self.file.read_text(encoding="utf-8").splitlines() if line]


@pytest.fixture
def world(tmp_path, monkeypatch) -> _World:
    return _World(tmp_path / "ratings", monkeypatch)


def test_a_rating_is_filed_as_one_line_with_the_turns_own_record(world):
    world.answer_one_turn()
    response = world.rate(note="  It should have listed the  host too.  ")
    assert response.status_code == 200, response.text
    assert response.json() == {"schema_version": "agent.feedback/1", "recorded": True, "ok": True}
    [line] = world.lines()
    assert (line["verdict"], line["turn"], line["thread_id"]) == ("wrong", 1, world.ctx.thread_id)
    assert line["note"] == "It should have listed the host too."
    assert line["agent"] == f"human:{world.ctx.user_id}" and line["message_id"] == world.message_id
    record = line["record"]
    assert record["sentence"] == "What is app01?"
    assert record["message"]["trace"][0]["tool"] == "search_objects"
    assert [one["tool"] for one in record["tool_calls"]] == ["search_objects"]
    assert "credentials" not in json.dumps(line)


def test_two_clicks_are_two_lines_and_a_note_is_cut_to_500(world):
    world.answer_one_turn()
    assert world.rate(verdict="correct").status_code == 200
    assert world.rate(verdict="wrong", note="x" * 900).status_code == 200
    first, second = world.lines()
    assert (first["verdict"], second["verdict"]) == ("correct", "wrong")
    assert first["note"] is None and len(second["note"]) == MAX_NOTE_CHARS


def test_a_turn_the_service_does_not_hold_is_not_found_and_nothing_is_filed(world):
    world.answer_one_turn()
    response = world.rate(turn=2)
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "not_found"
    assert world.lines() == []


def test_another_persons_thread_is_not_found_alike(world):
    world.answer_one_turn()
    response = world.rate(context=chat_context(user_id=77, now_ms=world.clock()))
    assert response.status_code == 404 and response.json()["error"]["code"] == "not_found"
    assert world.lines() == []


def test_a_message_id_that_is_not_the_turns_answer_is_not_found(world):
    world.answer_one_turn()
    response = world.rate(message_id=new_uuid())
    assert response.status_code == 404 and world.lines() == []
    assert world.rate(message_id=world.message_id).status_code == 200


@pytest.mark.parametrize("change", [{"verdict": "maybe"}, {"turn": 0}, {"unknown": 1}])
def test_a_body_that_is_not_a_rating_is_refused_and_nothing_is_filed(world, change):
    world.answer_one_turn()
    response = world.rate(**change)
    assert response.status_code == 400 and response.json()["error"]["code"] == "malformed_request"
    assert world.lines() == []


def test_a_rating_without_the_service_token_is_refused(world):
    world.answer_one_turn()
    response = world.rate(headers={"Authorization": "Bearer wrong"})
    assert response.status_code == 401 and world.lines() == []


def test_the_recommended_models_are_the_written_down_ones_with_a_profile():
    answer = recommended_models()
    assert answer["schema_version"] == "agent.models/1"
    assert {(one["provider"], one["model"]) for one in answer["models"]} == {("openai", "gpt-4.1"),
                                                                            ("ollama", "qwen3:32b")}
    for provider, (model, why) in RECOMMENDED.items():
        assert profile_for(provider, model) is not None and why
    by_provider = {one["provider"]: one for one in answer["providers"]}
    # counterpart: a provider nothing was measured on is listed with its models and no recommendation
    assert by_provider["anthropic"]["recommended"] is None and by_provider["anthropic"]["models"]
    assert by_provider["deepseek"]["recommended"] is None
    assert "watsonx" not in by_provider  # no adapter speaks it, so nothing is suggested for it


def test_the_models_route_answers_only_nest():
    runtime = Runtime(config=Config(service_token=TOKEN), clock=ManualClock(SAMPLE_NOW_MS))
    client = TestClient(create_app(runtime=runtime, runner=placeholder_run_turn))
    response = client.get("/v1/models", headers=AUTH)
    assert response.status_code == 200 and response.json() == recommended_models()
    assert client.get("/v1/models").status_code == 401
