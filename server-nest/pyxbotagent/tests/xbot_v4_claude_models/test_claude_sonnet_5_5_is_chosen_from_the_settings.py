"""Claude Sonnet 5.5 typed in Settings is chosen with its own profile, written from Anthropic's documentation."""

from __future__ import annotations

import pytest

from pyxbotagent.adapters import base as adapter_base, make_adapter
from pyxbotagent.adapters.anthropic import AnthropicMessagesAdapter
from pyxbotagent.adapters.anthropic_profiles import CLAUDE_PROFILES, messages_options
from pyxbotagent.adapters.base import ModelUnusable
from pyxbotagent.adapters.profiles import matches, profile_for
from pyxbotagent.core import schemas

from .conftest import KEY, MAX_OUTPUT, SONNET_55, settings


def sonnet_55() -> dict:
    return next(one for one in CLAUDE_PROFILES if one["model_match"] == SONNET_55)


def test_the_setting_the_live_chat_is_switched_to_is_chosen_and_not_refused():
    choice = adapter_base.choose_model(settings())
    assert choice.profile_id == "P-CLAUDE-SONNET-5-5"
    assert choice.protocol == "anthropic-messages" and choice.endpoint.endswith("/v1/messages")
    assert isinstance(make_adapter(choice), AnthropicMessagesAdapter)


def test_a_dated_snapshot_of_sonnet_5_5_shares_its_profile():
    assert adapter_base.choose_model(settings("claude-sonnet-5-5-20261015")).profile_id == "P-CLAUDE-SONNET-5-5"


@pytest.mark.parametrize("model, profile_id", [
    ("claude-sonnet-5", "P-CLAUDE-SONNET-5"), ("claude-sonnet-5-20260501", "P-CLAUDE-SONNET-5"),
    ("claude-opus-5-5", "P-CLAUDE-OPUS-5-5"), ("claude-haiku-4-5-20251001", "P-CLAUDE-HAIKU-4-5"),
])
def test_counterexample_the_other_claude_models_keep_their_own_profiles(model, profile_id):
    assert adapter_base.choose_model(settings(model)).profile_id == profile_id


@pytest.mark.parametrize("model", ["claude-sonnet-5-55", "claude-sonnet-5-5-1", "claude-sonnet-5-6", "sonnet-5-5"])
def test_counterexample_a_name_that_only_looks_like_sonnet_5_5_is_refused(model):
    with pytest.raises(ModelUnusable) as caught:
        adapter_base.choose_model(settings(model))
    assert f"No model profile covers the anthropic model '{model}'" in caught.value.message
    assert KEY not in caught.value.message


def test_sonnet_5_5_is_not_read_as_a_snapshot_of_sonnet_5():
    sonnet_5 = profile_for("anthropic", "claude-sonnet-5")
    assert not matches(sonnet_5, SONNET_55) and matches(sonnet_5, "claude-sonnet-5")
    assert profile_for("anthropic", SONNET_55)["profile_id"] == "P-CLAUDE-SONNET-5-5"


def test_the_profile_holds_what_the_documentation_says():
    profile = sonnet_55()
    assert not schemas.errors(profile, "model-profile#/$defs/ModelProfile")
    assert profile["provider"] == "anthropic" and profile["verified"] is None
    assert profile["limits"]["context_tokens"] == 1_000_000
    assert 0 < profile["limits"]["max_output_tokens"] <= MAX_OUTPUT
    assert profile["capabilities"]["thinking"] is True and profile["capabilities"]["tool_calls"] is True
    # a non-default temperature is refused by the model
    assert profile["sampling"]["temperature"] is None
    pricing = profile["pricing"]
    assert (pricing["input_per_million"], pricing["cached_input_per_million"], pricing["output_per_million"]) == (
        2.0, 0.20, 10.0)
    for page in ("https://platform.claude.com/docs/en/models/sonnet-5-5/overview",
                 "https://platform.claude.com/docs/en/about-claude/pricing"):
        assert page in pricing["source"]


def test_sonnet_5_5_is_never_forced_to_a_tool_and_thinks_at_medium_effort():
    assert messages_options("P-CLAUDE-SONNET-5-5") == {"forced_tool_choice": False, "effort": "medium"}
    assert messages_options("P-CLAUDE-SONNET-5") == {"forced_tool_choice": True, "effort": "medium"}
