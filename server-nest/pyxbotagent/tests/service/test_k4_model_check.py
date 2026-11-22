"""POST /v1/model/check always tries the model anew and replaces the kept verdict; no key ever leaks out."""

from __future__ import annotations

import logging
from typing import Any

import pytest
from starlette.testclient import TestClient

from pyxbotagent.adapters import ModelChoice, ScriptedAdapter, choose_model
from pyxbotagent.adapters.scripted import text, tool_calls
from pyxbotagent.adapters.verify import ConnectionCheck, Verification, VerificationCache, key_of
from pyxbotagent.core import schemas
from pyxbotagent.core.clock import ManualClock
from pyxbotagent.core.config import Config
from pyxbotagent.core.context import ModelConfig
from pyxbotagent.core.runtime import Runtime
from pyxbotagent.service import MODEL_CHECK_CONTRACT, check_saved_model, create_app, placeholder_run_turn
from pyxbotagent.testing import SAMPLE_NOW_MS

TOKEN = "service-token-for-the-model-check"
AUTH = {"Authorization": f"Bearer {TOKEN}"}
MODEL_KEY = "sk-model-check-SECRET-0123456789"
PROTOCOL = "openai-chat-completions"


def _model(**changes: Any) -> dict[str, Any]:
    fields = {"provider": "openai", "model": "gpt-4.1", "endpoint": "https://llm.invalid/v1/chat/completions",
              "api_key": MODEL_KEY, "project_id": None, "enabled": True, "source": "ng-settings"}
    fields.update(changes)
    return fields


def _body(model: dict[str, Any] | None) -> dict[str, Any]:
    return {"schema_version": MODEL_CHECK_CONTRACT, "model": model}


def _passes() -> list[Any]:
    """A model that calls the lookup tool, then gives its final answer through the answer tool."""
    return [tool_calls(("find_host", {"name": "app01"})),
            tool_calls(("give_answer", {"host": "app01", "cpu_percent": 42.5}))]


def _answers_in_text() -> list[Any]:
    """A model that answers in plain text however often it is reminded."""
    return [text("app01 is at 42.5 %")] * 6


class Maker:
    """A fresh scripted adapter for every check, counting how often one was made."""

    def __init__(self, steps: list[Any]) -> None:
        self.steps = steps
        self.made = 0

    def __call__(self, choice: ModelChoice, *, transport: Any = None) -> ScriptedAdapter:
        self.made += 1
        return ScriptedAdapter(list(self.steps))


def _check(body: dict[str, Any], maker: Maker, cache: VerificationCache) -> dict[str, Any]:
    verdict = check_saved_model(body, adapters={PROTOCOL: maker}, cache=cache, budget_s=30)
    schemas.validate(verdict, "model-check#/$defs/ModelCheckResult")
    return verdict


def _client(check: Any) -> TestClient:
    runtime = Runtime(config=Config(service_token=TOKEN), clock=ManualClock(SAMPLE_NOW_MS))
    return TestClient(create_app(runtime=runtime, runner=placeholder_run_turn, model_check=check))


def test_a_model_that_calls_tools_is_admitted_and_its_verdict_is_what_the_chat_keeps():
    cache = VerificationCache()
    maker = Maker(_passes())
    verdict = _check(_body(_model()), maker, cache)
    assert verdict["admitted"] is True and verdict["code"] is None
    assert verdict["message"].startswith("The model 'gpt-4.1' (OpenAI at llm.invalid) can run the chat")
    assert {step["name"] for step in verdict["checks"]} >= {"reachable", "tool_call_roundtrip",
                                                             "final_output_validates"}
    kept = cache.get(key_of(choose_model(ModelConfig(**_model()))))
    assert kept is not None and kept.admitted
    assert MODEL_KEY not in str(verdict)


def test_a_model_that_answers_in_text_is_a_verdict_not_a_refusal():
    verdict = _check(_body(_model()), Maker(_answers_in_text()), VerificationCache())
    assert verdict["admitted"] is False and verdict["code"] == "unsupported"
    assert "did not call a tool" in verdict["message"]
    assert MODEL_KEY not in str(verdict)


@pytest.mark.parametrize("model, said", [
    (None, "No chat model is configured"),
    (_model(provider="OpenAI"), "holds the label 'OpenAI'"),
    (_model(enabled=False), "switched off"),
])
def test_a_model_that_cannot_be_chosen_is_refused_as_the_chat_would_without_a_call(model, said):
    maker = Maker(_passes())
    verdict = _check(_body(model), maker, VerificationCache())
    assert verdict["admitted"] is False and verdict["checks"] == [] and said in verdict["message"]
    assert maker.made == 0


def test_the_check_runs_anew_and_its_verdict_replaces_the_kept_one():
    cache = VerificationCache()
    choice = choose_model(ModelConfig(**_model()))
    cache.put(key_of(choice), Verification(verified={"at": 1, "checks": [], "admitted": False},
                                           refusal="an old failure", code="unsupported"))
    maker = Maker(_passes())
    verdict = _check(_body(_model()), maker, cache)
    assert maker.made == 1 and verdict["admitted"] is True
    assert cache.get(key_of(choice)).admitted


def test_the_chat_keeps_reading_the_kept_verdict_without_checking_again():
    # the counter-case: a turn's connection check takes what the Test left, and makes no adapter of its own
    cache = VerificationCache()
    _check(_body(_model()), Maker(_passes()), cache)
    choice = choose_model(ModelConfig(**_model()))

    def no_check(*_args: Any, **_kwargs: Any) -> Any:
        raise AssertionError("the chat checked the model again")

    check = ConnectionCheck(adapter=ScriptedAdapter([]), choice=choice, make=no_check, cache=cache)
    assert check.ensure(30).admitted


def test_the_route_answers_the_verdict_and_never_the_key(caplog):
    cache = VerificationCache()
    client = _client(lambda body: check_saved_model(body, adapters={PROTOCOL: Maker(_passes())}, cache=cache,
                                                     budget_s=30))
    with caplog.at_level(logging.DEBUG):
        response = client.post("/v1/model/check", json=_body(_model()), headers=AUTH)
    assert response.status_code == 200, response.text
    body = response.json()
    schemas.validate(body, "model-check#/$defs/ModelCheckResult")
    assert body["admitted"] is True
    assert MODEL_KEY not in response.text and MODEL_KEY not in caplog.text


@pytest.mark.parametrize("headers, token", [({}, TOKEN), ({"Authorization": "Bearer wrong"}, TOKEN), (AUTH, "")])
def test_a_check_without_the_service_token_is_refused(headers, token):
    runtime = Runtime(config=Config(service_token=token), clock=ManualClock(SAMPLE_NOW_MS))
    client = TestClient(create_app(runtime=runtime, runner=placeholder_run_turn,
                                   model_check=lambda body: pytest.fail("the check ran without the token")))
    response = client.post("/v1/model/check", json=_body(_model()), headers=headers)
    assert response.status_code == 401
    body = response.json()
    schemas.validate(body, "model-check#/$defs/ModelCheckError")
    assert body["error"]["code"] == "unauthorized"


@pytest.mark.parametrize("sent", [
    {"model": _model()},
    {"schema_version": "agent.model-check/0", "model": _model()},
    _body(_model(api_key=12345678901234567890)),
    _body(_model(provider="")),
])
def test_a_body_that_is_no_check_is_refused_without_quoting_the_key(sent, caplog):
    client = _client(lambda body: pytest.fail("the check ran on a broken body"))
    with caplog.at_level(logging.DEBUG):
        response = client.post("/v1/model/check", json=sent, headers=AUTH)
    assert response.status_code == 400
    body = response.json()
    schemas.validate(body, "model-check#/$defs/ModelCheckError")
    assert body["error"]["code"] == "malformed_request"
    assert MODEL_KEY not in response.text and "12345678901234567890" not in response.text
    assert MODEL_KEY not in caplog.text


def test_a_check_that_fails_inside_the_service_says_so_without_the_key(caplog):
    def broken(body: dict[str, Any]) -> dict[str, Any]:
        raise RuntimeError(f"failed with {body['model']['api_key']}")

    with caplog.at_level(logging.DEBUG):
        response = _client(broken).post("/v1/model/check", json=_body(_model()), headers=AUTH)
    assert response.status_code == 500
    assert response.json()["error"]["code"] == "internal_error"
    assert MODEL_KEY not in response.text and MODEL_KEY not in caplog.text
