"""/v1/ask with editor-picked objects: a bad pick or an unsendable message is refused before anything is written."""

from __future__ import annotations

import json

import pytest
from starlette.testclient import TestClient

from pyxbotagent.agent.composer import _not_confirmed
from pyxbotagent.testing.shown import shown
from pyxbotagent.agent.runner import run_turn
from pyxbotagent.core import schemas
from pyxbotagent.core.clock import ManualClock
from pyxbotagent.core.config import Config
from pyxbotagent.core.errors import ACCESS_NOT_CONFIRMED, NO_LICENCE, NgError, Refusal
from pyxbotagent.core.runtime import Runtime
from pyxbotagent.service import create_app
from pyxbotagent.store import CONFIGURATION_PATH
from pyxbotagent.testing import SAMPLE_NOW_MS, FakeNg, MemoryStore, StaticCatalog, ask_request, chat_context

TOKEN = "service-token-for-bindings"
AUTH = {"Authorization": f"Bearer {TOKEN}", "Content-Type": "application/json"}
MESSAGE = "show 🚀 𝔸pp cpu app-prod"
MALFORMED_TEXT = "The message holds a character the chat cannot send. Remove it and try again."


class _World:
    def __init__(self, runner=run_turn) -> None:
        self.clock = ManualClock(SAMPLE_NOW_MS)
        self.store = MemoryStore(clock=self.clock)
        self.ng = FakeNg()
        runtime = Runtime(config=Config(service_token=TOKEN), clock=self.clock, store=self.store,
                          ng_factory=lambda ctx, creds: self.ng, catalog=StaticCatalog())
        self.client = TestClient(create_app(runtime=runtime, runner=runner))

    def ask(self, body: dict):
        # ASCII JSON: a lone surrogate travels as the escape a browser would send
        return self.client.post("/v1/ask", content=json.dumps(body).encode("ascii"), headers=AUTH)


def _binding(start: int, end: int, text: str, item_id: str) -> dict:
    return {"type": "object", "range": {"start": start, "end": end}, "text": text,
            "target": {"item_id": item_id, "platform": None, "kind": None}}


def _body(message: str = MESSAGE, **extra) -> dict:
    body = ask_request(message).to_json()
    body.update(extra)
    return body


@pytest.mark.parametrize("stream", [False, True])
def test_a_refused_pick_is_named_in_the_detail_before_any_turn(stream):
    world = _World()
    bindings = [_binding(0, 4, "show", "k8s-ns-show"), _binding(16, 24, "app-prod", "k8s-ns-other")]
    response = world.ask(_body(bindings=bindings, stream=stream))
    assert response.status_code == 400, response.text
    assert response.headers["content-type"].startswith("application/json")  # never a stream: nothing was accepted
    answer = response.json()
    schemas.validate(answer, "ask-request#/$defs/AskError")
    assert answer["error"]["code"] == "invalid_binding"
    assert answer["error"]["detail"] == {"index": 1, "reason": "text_mismatch", "item_id": "k8s-ns-other"}
    assert world.store.get_thread(chat_context()) is None and world.ng.requests == []


@pytest.mark.parametrize("stream", [False, True])
def test_a_pick_ng_does_not_confirm_is_named_by_its_index(stream):
    world = _World()
    world.ng.add("POST", CONFIGURATION_PATH, body={"uuids": ["k8s-ns-app-prod-c1"], "typed": True, "properties": []},
                 error={"status": 403, "kind": "status", "body": "Item not visible"})
    response = world.ask(_body(bindings=[_binding(17, 25, "app-prod", "k8s-ns-app-prod-c1")], stream=stream))
    assert response.status_code == 400
    error = response.json()["error"]
    assert error["code"] == "binding_not_visible"
    assert error["detail"] == {"reason": "not_visible", "bindings": [{"index": 0, "item_id": "k8s-ns-app-prod-c1"}]}
    assert "Item not visible" not in response.text
    assert world.store.get_thread(chat_context()) is None


@pytest.mark.parametrize("stream", [False, True])
@pytest.mark.parametrize("status, answered, message", [(402, 402, NO_LICENCE), (401, 400, ACCESS_NOT_CONFIRMED)])
def test_a_pick_ng_refuses_for_its_licence_or_access_is_said_in_ngs_sentence(stream, status, answered, message):
    world = _World()
    world.ng.add("POST", CONFIGURATION_PATH, body={"uuids": ["k8s-ns-app-prod-c1"], "typed": True, "properties": []},
                 error={"status": status, "kind": "status", "body": "No licence for kubernetes"})
    response = world.ask(_body(bindings=[_binding(17, 25, "app-prod", "k8s-ns-app-prod-c1")], stream=stream))
    assert response.status_code == answered, response.text
    answer = response.json()
    schemas.validate(answer, "ask-request#/$defs/AskError")
    assert answer['error']['code'] == 'no_access' and answer['error']['message'] == shown(message)
    assert answer["error"]["detail"] == {"reason": "no_access", "status": status, "door": "exporter/configuration"}
    assert "No licence for" not in response.text
    assert world.store.get_thread(chat_context()) is None


@pytest.mark.parametrize("status, answered, message", [(402, 402, NO_LICENCE), (403, 400, ACCESS_NOT_CONFIRMED),
                                                       (401, 400, ACCESS_NOT_CONFIRMED)])
def test_ngs_refusal_of_the_picks_never_answers_401_or_403(status, answered, message):
    # Nest reads a 401/403 of the ask route as its own service token failing and would drop the sentence
    refused = _not_confirmed(NgError(status, CONFIGURATION_PATH, body="nope").refusal(asked_ids=["vm-1"]))
    assert (refused.code, refused.status, refused.message) == ("no_access", answered, message)


@pytest.mark.parametrize("bindings", [None, [_binding(0, 4, "show", "vm-1")]])
def test_a_lone_surrogate_is_refused_for_every_ask_and_nothing_is_written(bindings):
    world = _World()
    body = _body("show cpu", bindings=bindings)
    body["message"] = "show \ud83d cpu"  # what JSON lets through, and no model of the service would take
    response = world.ask(body)
    assert response.status_code == 400
    assert response.json()["error"] == {"code": "malformed_request", "message": MALFORMED_TEXT}
    assert world.store.get_thread(chat_context()) is None and world.ng.requests == []


def test_counterexample_an_ask_without_the_field_is_taken_as_before():
    body = _body("show cpu app-prod")
    body.pop("bindings", None)

    def runner(request, runtime):
        assert request.bindings is None
        raise Refusal("unsupported", "Stops here on purpose.")

    response = _World(runner=runner).ask(body)
    assert response.status_code == 400 and response.json()["error"]["code"] == "unsupported"


@pytest.mark.parametrize("stream", [False, True])
def test_a_refusal_before_the_turn_carries_its_detail(stream):
    def runner(request, runtime):
        raise Refusal("unsupported", "Stops here on purpose.", detail={"index": 1})

    response = _World(runner=runner).ask(_body("show cpu", stream=stream))
    assert response.status_code == 400
    assert response.json()["error"]["detail"] == {"index": 1}


def test_health_says_the_service_takes_bindings_and_suggests():
    response = _World().client.get("/v1/health")
    assert response.status_code == 200
    assert response.json()["features"] == ["bindings", "suggest"]
