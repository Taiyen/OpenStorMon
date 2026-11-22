"""Registered tools and tools.json signatures are the same list; a tool without a signature is refused."""

from __future__ import annotations

import pytest

from pyxbotagent.agent.prompt import COMPOSE_TOOL
from pyxbotagent.core import schemas
from pyxbotagent.tools.registry import REGISTRY, Registry, load_tool_modules


def test_the_registered_tools_and_the_signed_tools_are_the_same_list():
    load_tool_modules()
    signed = set(schemas.tool_names())
    assert set(REGISTRY.names()) == signed - {COMPOSE_TOOL}
    assert COMPOSE_TOOL in signed and COMPOSE_TOOL not in REGISTRY


def test_counterexample_a_tool_registered_without_a_signature_is_refused():
    own = Registry()
    with pytest.raises(ValueError, match="has no signature in tools.json"):
        own.tool("a_tool_nobody_signed")


def test_counterexample_a_tool_registered_twice_is_refused():
    own = Registry()
    name = schemas.tool_names()[0]

    @own.tool(name)
    def first(tctx, store, ng, args):  # pragma: no cover - never called
        return None

    with pytest.raises(ValueError, match="registered twice"):
        @own.tool(name)
        def second(tctx, store, ng, args):  # pragma: no cover - never called
            return None
