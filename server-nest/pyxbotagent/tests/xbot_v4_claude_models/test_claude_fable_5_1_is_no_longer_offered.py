"""Claude Fable 5.1 is no longer a chat model: Settings naming it are refused and the model list leaves it out."""

from __future__ import annotations

import pytest
from starlette.testclient import TestClient

from pyxbotagent.adapters import base as adapter_base
from pyxbotagent.adapters.anthropic_profiles import UNKNOWN_OPTIONS, messages_options
from pyxbotagent.adapters.base import ModelUnusable
from pyxbotagent.adapters.profiles import PROFILES
from pyxbotagent.agent.model_hints import recommended_models
from pyxbotagent.core.clock import ManualClock
from pyxbotagent.core.config import Config
from pyxbotagent.core.runtime import Runtime
from pyxbotagent.service import create_app, placeholder_run_turn
from pyxbotagent.testing import SAMPLE_NOW_MS

from .conftest import KEY, settings

KNOWN_CLAUDE = ["claude-opus-5-5", "claude-sonnet-5-5", "claude-sonnet-5", "claude-haiku-4-5"]
TOKEN = "placeholder-service-token-0123456789"


def anthropic_of(payload: dict) -> dict:
    return next(one for one in payload["providers"] if one["provider"] == "anthropic")


@pytest.mark.parametrize("model", ["claude-fable-5-1", "claude-fable-5-1-20260901"])
def test_a_setting_that_names_fable_is_refused_with_the_models_this_version_knows(model):
    with pytest.raises(ModelUnusable) as caught:
        adapter_base.choose_model(settings(model))
    said = caught.value.message
    assert caught.value.code == "unsupported"
    assert said == (f"No model profile covers the anthropic model '{model}'; this version knows "
                    f"{', '.join(KNOWN_CLAUDE)}.")
    assert KEY not in said


def test_no_profile_and_no_request_option_of_fable_is_left():
    assert not [one for one in PROFILES if "fable" in one["model_match"] or "FABLE" in one["profile_id"]]
    assert messages_options("P-CLAUDE-FABLE-5-1") == UNKNOWN_OPTIONS


def test_the_model_list_names_sonnet_5_5_and_not_fable_and_recommends_no_claude():
    payload = recommended_models()
    anthropic = anthropic_of(payload)
    assert anthropic["models"] == KNOWN_CLAUDE
    assert anthropic["recommended"] is None
    assert not [one for one in payload["models"] if one["provider"] == "anthropic"]
    # counterpart: the providers that have a measured model keep their recommendation
    assert {(one["provider"], one["model"]) for one in payload["models"]} == {("openai", "gpt-4.1"),
                                                                            ("ollama", "qwen3:32b")}


def test_nest_reads_the_same_list_from_the_models_route():
    runtime = Runtime(config=Config(service_token=TOKEN), clock=ManualClock(SAMPLE_NOW_MS))
    client = TestClient(create_app(runtime=runtime, runner=placeholder_run_turn))
    answer = client.get("/v1/models", headers={"Authorization": f"Bearer {TOKEN}"}).json()
    assert anthropic_of(answer)["models"] == KNOWN_CLAUDE and "fable" not in str(answer)
