"""Where out of scope stands at once: after a read that answered, over a read the draft names, after a refusal; and
'what can you do?' keeps its about answer while the about note no longer ends a data question."""

from __future__ import annotations

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.testing.shown import shown
from pyxbotagent.compose.sentences import OUT_OF_SCOPE
from pyxbotagent.tools.about import ABOUT_SAYS

from .conftest import STEP, compose, out_of_scope, told_back, tool_replies

NODES = {"kind": "node", "platform": "scalityring"}
EMPTY_OFFER = ("capabilities", {"scope": NODES, "query": "repair backlog"})


def test_out_of_scope_stands_at_once_only_where_the_turn_read_something_that_shows_it(ask):
    # an empty offer the draft does not name is no read yet: sent back
    _message, model = ask("is the repair backlog growing?", [tool_calls(EMPTY_OFFER), out_of_scope(), out_of_scope()])
    assert STEP in told_back(model)[0]
    # the same offer named by the draft, a listing that holds rows, an offer that lists measures: it stands at once
    for steps in ([tool_calls(EMPTY_OFFER), out_of_scope("r_2")],
                  [tool_calls(("list_objects", {"scope": NODES})), out_of_scope()],
                  [tool_calls(("capabilities", {"scope": NODES, "query": "repaired"})), out_of_scope()]):
        message, model = ask("is the repair backlog growing?", steps)
        [claim] = message["claims"]
        assert not told_back(model) and len(model.requests) == len(steps), steps
        assert claim['verification']['passed'] and shown(OUT_OF_SCOPE) in claim['text']
    # a refused read explains it: said by what refused it, at once
    message, model = ask("which drives need cleaning?", [
        tool_calls(("list_objects", {"scope": {"kind": "cleaning_drive"}})), out_of_scope()])
    [claim] = message["claims"]
    assert not told_back(model) and claim["verification"]["passed"]
    assert OUT_OF_SCOPE not in claim["text"] and "is not recorded on any platform" in claim["text"]


def test_what_can_you_do_keeps_its_about_answer_and_the_note_leaves_a_data_question_open(ask):
    message, model = ask("what can you do?", [tool_calls(("about", {})),
                                              compose({"kind": "about", "result_refs": ["r_1"]})])
    [claim] = message["claims"]
    assert claim["kind"] == "about" and claim["verification"]["passed"] and not told_back(model)
    assert message["blocks"][0]["config"]["markdown"].startswith("**What I can help with**")
    [note] = [one for one in tool_replies(model.requests[1])[0]["notes"] if "about template" in one]
    assert note == ABOUT_SAYS
    assert "what this chat can do" in note and "never a reason for unsupported" in note
