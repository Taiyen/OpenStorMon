"""The service: health answers without secrets; an ask needs the service token and a valid, fresh context; a good
ask answers a Message that message.json accepts. No network, no port - the app is called in process."""

from __future__ import annotations

import pytest
from starlette.testclient import TestClient

from pyxbotagent.core import schemas
from pyxbotagent.core.clock import ManualClock
from pyxbotagent.core.config import Config
from pyxbotagent.core.runtime import Runtime
from pyxbotagent.service import create_app, placeholder_run_turn
from pyxbotagent.testing import SAMPLE_NOW_MS, ask_request

TOKEN = "service-token-for-tests"
AUTH = {"Authorization": f"Bearer {TOKEN}"}


def _client(token: str = TOKEN, now_ms: int = SAMPLE_NOW_MS) -> TestClient:
    runtime = Runtime(config=Config(service_token=token), clock=ManualClock(now_ms))
    return TestClient(create_app(runtime=runtime, runner=placeholder_run_turn))


def _body(**overrides) -> dict:
    return ask_request(**overrides).to_json()


def test_health_says_what_runs_and_nothing_secret():
    response = _client().get("/v1/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok" and body["runner"] == "placeholder"
    assert TOKEN not in response.text


@pytest.mark.parametrize("headers, token", [({}, TOKEN), ({"Authorization": "Bearer wrong"}, TOKEN),
                                            ({"Authorization": "Basic " + TOKEN}, TOKEN), (AUTH, "")])
def test_an_ask_without_the_service_token_is_refused(headers, token):
    response = _client(token=token).post("/v1/ask", json=_body(), headers=headers)
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "unauthorized"
    schemas.validate(response.json(), "ask-request#/$defs/AskError")


def test_a_good_ask_answers_a_valid_message():
    response = _client().post("/v1/ask", json=_body(), headers=AUTH)
    assert response.status_code == 200, response.text
    message = response.json()
    schemas.validate(message, "message")
    assert message["thread_id"] == _body()["context"]["thread_id"]
    assert [claim["kind"] for claim in message["claims"]] == ["unavailable"]
    assert message["blocks"][0]["fallback_text"] == message["claims"][0]["text"]


def test_an_expired_context_is_refused():
    late = SAMPLE_NOW_MS + 10 * 60_000
    response = _client(now_ms=late).post("/v1/ask", json=_body(), headers=AUTH)
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "context_expired"


@pytest.mark.parametrize("change, code", [
    (lambda body: body.pop("credentials"), "malformed_request"),
    (lambda body: body.update(message=""), "malformed_request"),
    (lambda body: body["context"].update(thread_id=None), "malformed_request"),
    (lambda body: body["context"].update(expires_at=body["context"]["issued_at"] + 86_400_000), "context_invalid"),
    # nothing verifies a signature, so one sent is refused
    (lambda body: body.update(context_raw="{}"), "context_invalid"),
    (lambda body: body["context"].update(signature={"alg": "HMAC-SHA256", "key_id": "k1", "value": "0" * 64}),
     "context_invalid"),
    # a streamed ask whose turn cannot start is refused as the plain ask is: the same code, as JSON, never a stream
    (lambda body: body.update(stream=True, message=""), "malformed_request"),
    (lambda body: body.update(stream=True) or body["context"].update(thread_id=None), "malformed_request"),
])
def test_a_broken_ask_is_refused_with_its_reason(change, code):
    body = _body()
    change(body)
    response = _client().post("/v1/ask", json=body, headers=AUTH)
    assert response.status_code == 400
    assert response.headers["content-type"].startswith("application/json")
    assert response.json()["error"]["code"] == code


def test_a_body_that_is_not_json_is_refused():
    response = _client().post("/v1/ask", content=b"{not json", headers={**AUTH, "Content-Type": "application/json"})
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "malformed_request"
