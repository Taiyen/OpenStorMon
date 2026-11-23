"""Correctly counting volumes does not answer a request for datastores."""

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.tools import identity


@pytest.mark.parametrize("sentence, accepted", [
    ("How many datastores are there?", False),
    ("How many volumes are there?", True),
])
def test_a_count_keeps_the_kind_in_the_question(ask, estate, tools, sentence, accepted):
    tools.tool("list_objects")(identity.list_objects)
    estate.ng.add("POST", "architecture/items",
                  body={"subject": {"hw_type": "eseries", "subsystem": "volume"}, "count": True},
                  response={"count": 3})
    count = tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": ["r_1"]}],
                                           "language": "en"}))
    message, _ = ask(sentence, [
        tool_calls(("list_objects", {"scope": {"platform": "eseries", "kind": "volume"}, "count_only": True})),
        count, count,
    ])
    assert bool([one for one in message["claims"] if one["kind"] == "count"
                 and one["verification"]["passed"]]) == accepted
    if not accepted:
        assert "requested Datastore" in message["claims"][0]["text"]
