"""carried is a word of the six reads that take measure refs; the turn checks it, no tool receives it, and the
standing rules say when a follow-up sends it."""

from __future__ import annotations

import pytest

from pyxbotagent.agent.prompt import instructions
from pyxbotagent.compose import COMPOSED_KINDS
from pyxbotagent.core import schemas
from pyxbotagent.core.envelope import ToolAnswer
from pyxbotagent.tools.registry import Registry

SUBJECT = {"scope": {"platform": "aws", "kind": "ec2"}}
LATEST = {"kind": "latest"}
READS = {
    "read_metrics": {"subject": SUBJECT, "measure_ref": "m_1", "period": LATEST},
    "read_series": {"subject": {"object_ref": "o_1"}, "measure_ref": "m_1", "period": LATEST},
    "distribution": {"subject": SUBJECT, "measure_ref": "m_1", "period": LATEST},
    "read_properties": {"subject": SUBJECT, "property_refs": ["p_1"]},
    "read_table": {"selection_ref": "s_1", "columns": [["m_1"]], "period": LATEST, "values": "avg"},
    "aggregate_related": {"parent": {"object_ref": "o_1"}, "child_kind": "vm", "statistic": "sum",
                          "measure_ref": "p_1"},
}


@pytest.mark.parametrize("tool", sorted(READS))
def test_every_read_of_a_measure_ref_takes_carried(tool):
    ref = schemas.tool_input_ref(tool)
    assert "carried" in schemas.inline(ref)["properties"]
    sent = {**READS[tool], "carried": True}
    assert schemas.is_valid(sent, ref), schemas.errors(sent, ref)


def test_the_tool_never_receives_carried(tctx, store):
    registry = Registry()
    received = []

    @registry.tool("read_metrics")
    def read_metrics(tctx, store, ng, args):
        received.append(dict(args))
        return ToolAnswer(tool="read_metrics", extras={"windows": [], "set_value": None, "unit": None})

    outcome = registry.call("read_metrics", tctx, store, None, {**READS["read_metrics"], "carried": True})
    assert outcome.ok, outcome.to_json()
    assert received and "carried" not in received[0]


def test_the_rules_say_a_new_question_looks_its_quantity_up_and_a_follow_up_carries():
    said = instructions(COMPOSED_KINDS)
    # a new object keeps the measure ('for host X'); a quantity or a kind of its own makes a new question
    assert "A sentence naming its own quantity or kind is a new question" in said
    assert "'for host X', a ranking rerun), with carried: true" in said
    assert "Follow-up questions will be \nabout ...' keeps no measure" not in said
    assert "Follow-up questions will be about ...' keeps no measure" in said
    # the period stands on the working state's window, never on the line an answer ends with
    assert "its standing line" not in said and "what the conversation stands on" not in said
    compact = instructions(COMPOSED_KINDS, profile="compact-v1")
    assert "carried: true" in compact and "Working state binds follow-ups" not in compact
