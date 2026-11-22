"""A difference or an intersection over the name is never told to read and union back the part it took."""

from __future__ import annotations

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.testing.fake_ng import normalize_path

from .conftest import compose_over_last, counted, send_again, tool_answers

SERVERS = {"platforms": ["linux", "as400", "windows"], "kind": "server"}
CDOM = {"platform": "solaris", "kind": "cdom"}
SOLARIS = {"platform": "solaris", "kind": "osagent"}
READ_BACK = "combine the sets with combine_selections op union"


@pytest.fixture(autouse=True)
def no_configuration(fake_ng):
    """NG's configuration door, which the answer over a combined set asks, holds nothing for these objects."""
    play = fake_ng._play

    def answer(method, path, payload):
        if method == "POST" and normalize_path(path) == "exporter/configuration":
            fake_ng.requests.append((method, normalize_path(path), payload))
            return {}
        return play(method, path, payload)

    fake_ng._play = answer


@pytest.mark.parametrize("sentence, reads, op, size", [
    ("how many OS Agent servers are not CDOMs?", [SERVERS, CDOM], "subtract", 53),
    ("Which CDOMs are OS Agent servers?", [CDOM, SERVERS], "intersect", 2),
    ("Which Solaris OS Agents are OS Agent servers?", [SOLARIS, SERVERS], "intersect", 8),
])
def test_arithmetic_over_the_name_is_not_told_to_read_the_rest(real_turn, estate, sentence, reads, op, size):
    estate.agent_list().every_kind()
    message, model = real_turn(sentence, [*(tool_calls(("list_objects", {"scope": one})) for one in reads),
                                          tool_calls(("combine_selections", {"op": op, "a": "s_1", "b": "s_2"})),
                                          compose_over_last(), send_again, send_again])
    [combined] = tool_answers(model, "combine_selections")
    assert combined["summary"]["size"] == size
    assert not any(READ_BACK in note for note in combined["notes"]), combined["notes"]
    assert counted(message)[0].startswith(str(size)), counted(message)
