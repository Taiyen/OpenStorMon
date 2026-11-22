"""aggregate_objects and compose_answer offer one asked; its about says what goes there and takes any word."""

from __future__ import annotations

from pyxbotagent.agent import prompt
from pyxbotagent.agent.runner import default_registry
from pyxbotagent.compose.asked import asked_of
from pyxbotagent.core import schemas


def _asked(tool_name: str) -> dict:
    [tool] = prompt.tool_schemas(default_registry(), [tool_name])
    return tool["parameters"]["properties"]["asked"]


def test_both_tools_offer_the_same_flat_asked():
    aggregate, compose = _asked("aggregate_objects"), _asked("compose_answer")
    assert aggregate == compose and "allOf" not in aggregate
    about = aggregate["items"]["properties"]["about"]
    assert about["items"] == {"type": "string"}
    assert "never a kind or platform name" in about["description"] and "[]" in about["description"]
    assert "about:" not in aggregate["description"]


def test_a_kind_name_in_about_is_a_valid_aggregate_call():
    call = {"operation": "sum", "scope": {"kind": "esxi", "platform": "vmware"}, "quantity": "CPU threads",
            "language": "en", "asked": [{"form": "total", "about": ["esxi"], "quantity": "CPU threads"}]}
    assert schemas.is_valid(call, schemas.tool_input_ref("aggregate_objects"))


def test_the_about_both_paths_keep_is_the_refs_compose_answer_keeps():
    from pyxbotagent.compose.asked import about_refs

    item = {"form": "compare", "about": ["o_1", "cpu", "s_2", 3, "o_1", "r_4"]}
    assert about_refs(item) == ["o_1", "s_2"] == asked_of([item])[0]["about"]
    assert about_refs({"form": "count"}) == [] == about_refs(None)
