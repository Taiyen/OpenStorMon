"""Contract 1, one reading: the answer's check takes the scope words from the tools' own reading of the sentence
(asked_scope), so a platform written with a slip that has one reading binds the answer like one written right.
Every name and id is a placeholder."""

from __future__ import annotations

import json
from typing import Any

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.compose import COVER_MESSAGE

GROUP_ROWS = [
    {"custom_group_id": "g-1", "label": "CG_Cloud", "class": "cloud", "hw_type": "aws", "subsystem": "api"},
    {"custom_group_id": "g-2", "label": "CG1", "class": "virtualization", "hw_type": "hyperv", "subsystem": "vm"},
    {"custom_group_id": "g-3", "label": "CG_LAN", "class": "lan", "hw_type": None, "subsystem": "device"},
]


@pytest.fixture
def groups_tool(world, fake_ng):
    from pyxbotagent.tools import relations

    world.registry.tool("custom_groups")(relations.custom_groups)
    fake_ng.add("GET", "custom_groups", response=GROUP_ROWS)
    return fake_ng


def _compose(*drafts: dict[str, Any]):
    return tool_calls(("compose_answer", {"claims": list(drafts)}))


def _told(model, call: int) -> dict[str, Any]:
    return json.loads(model.requests[call - 1]["messages"][-1]["content"])


@pytest.mark.parametrize("sentence, label", [("List custom groups for Vmwaare.", "VMware"),
                                             ("List custom groups for Vmwrae.", "VMware")])
def test_a_platform_written_with_a_slip_binds_the_answer_like_one_written_right(turn, groups_tool, sentence, label):
    message, model = turn(sentence, [
        tool_calls(("custom_groups", {"op": "list"})),
        _compose({"kind": "count", "result_refs": ["r_1"]}),
        tool_calls(("custom_groups", {"op": "list", "platform": "vmware"})),
        _compose({"kind": "none_passed", "result_refs": ["r_2"]}),
    ])
    told = _told(model, 3)["error"]
    assert told["message"].startswith(COVER_MESSAGE) and label in told["message"]
    assert message["claims"][0]["kind"] == "none_passed"


@pytest.mark.parametrize("sentence", ["List custom groups for Hyperrv.", "List custom groups for Hpyerv."])
def test_counterexample_a_slip_in_a_platform_the_answer_covers_sends_nothing_back(turn, groups_tool, sentence):
    message, model = turn(sentence, [
        tool_calls(("custom_groups", {"op": "list"})),
        _compose({"kind": "count", "result_refs": ["r_1"]}),
    ])
    assert len(model.requests) == 2 and message["claims"][0]["kind"] == "count"
