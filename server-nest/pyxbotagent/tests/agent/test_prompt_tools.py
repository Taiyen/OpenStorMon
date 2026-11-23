"""Checks what the model is told: every tool has a purpose, backs its claims, and reaches the provider in a shape it accepts."""

from __future__ import annotations

from pyxbotagent.agent import prompt
from pyxbotagent.compose import COMPOSED_KINDS
from pyxbotagent.core import schemas
from pyxbotagent.tools.registry import Registry


def _all_tools() -> Registry:
    """A registry with a stand-in for every tool of the signatures (the real modules are other parts' work)."""
    registry = Registry()
    for name in schemas.tool_names():
        if name == prompt.COMPOSE_TOOL:
            continue
        registry.tool(name)(lambda tctx, store, ng, args: None)
    return registry


def test_the_composer_writes_every_kind_of_claim():
    kinds = schemas.documents()[schemas.full_ref("claim")]["$defs"]["ClaimKind"]["enum"]
    assert list(COMPOSED_KINDS) == list(kinds)


def test_the_instructions_show_a_draft_for_every_kind():
    text = prompt.instructions(COMPOSED_KINDS)
    for kind in COMPOSED_KINDS:
        assert f"\n- {kind}: " in text, kind
    assert "{" in text and "{{" not in text  # the braces of the examples survive formatting


def test_every_tool_has_a_purpose_and_says_what_it_backs():
    registry = _all_tools()
    names = prompt.offered_tools(registry)
    assert names[-1] == prompt.COMPOSE_TOOL
    tools = {one["name"]: one for one in prompt.tool_schemas(registry, names)}
    for name in names:
        if name == prompt.COMPOSE_TOOL:
            continue
        assert name in prompt.TOOL_PURPOSES, name
        claims = schemas.tool_signatures()[name].get("x-claims") or []
        described = tools[name]["description"]
        if name == "reload_result":
            assert "same claims" in described
        elif claims:
            assert f"Backs claims: {', '.join(claims)}." in described, name
        else:
            assert "backs no claim" in described, name


def test_every_tool_reaches_the_provider_without_a_condition_at_the_top():
    registry = _all_tools()
    for tool in prompt.tool_schemas(registry, prompt.offered_tools(registry)):
        parameters = tool["parameters"]
        assert parameters.get("type") == "object", tool["name"]
        assert not set(parameters) & set(prompt.TOP_LEVEL_REFUSED), tool["name"]


def test_the_model_reads_a_measure_by_its_full_name():
    from pyxbotagent.core.model import Grain
    from pyxbotagent.core.refs import MeasureOrigin, MeasureRef
    usage = MeasureRef(ref="m_4", measure_kind="metric", grain=Grain(platform="vmware", kind="esxi_vm"),
                       key="cpu_usage_proc", unit="%", label="Usage", source="ng-metadata",
                       origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    state = prompt.state_text(now_ms=1_790_236_800_000, timezone="Europe/Prague", objects=[], measures=[usage],
                              selections=[], results=[], open_question=None, notes=[])
    assert "- m_4 CPU usage (%) on vmware esxi_vm" in state
