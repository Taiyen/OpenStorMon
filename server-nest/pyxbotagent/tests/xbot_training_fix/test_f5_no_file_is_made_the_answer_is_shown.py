"""F5: a request for a file ('... as CSV', 'export to a file', 'download') is never fulfilled silently: one sentence
says no file is made and the table (or the answer) is shown instead; the table stays."""

from __future__ import annotations

import pytest

from pyxbotagent.adapters.scripted import tool_calls

from .test_f4_a_tags_members_are_of_several_kinds import _message, _tagged

CSV_SAID = "I cannot create a CSV file, so the table is shown here instead."


def _notes(message) -> list[str]:
    return [badge["text"] for block in message["blocks"] for badge in block["badges"] if badge["kind"] == "note"]


@pytest.mark.parametrize("sentence, said", [
    ("Show the objects tagged development as CSV", CSV_SAID),
    ("Export the list of objects tagged development to a file", "I cannot create a file, so the table is shown here "
                                                                 "instead."),
    ("Which objects carry tag development? I want to download it", "I cannot create a file, so the table is shown "
                                                                   "here instead."),
    ("Put the objects tagged development into an Excel sheet", "I cannot create an Excel file, so the table is shown "
                                                               "here instead."),
])
def test_a_file_asked_for_is_said_not_made_and_the_table_stays(ctx, store, clock, fake_ng, sentence, said):
    ref = _tagged(ctx, store, clock, fake_ng)
    message = _message(ctx, store, clock, fake_ng, [ref], [], sentence=sentence)
    [table] = [block for block in message["blocks"] if block["type"] == "table"]
    assert table["config"]["rows_inline"] and message["claims"][0]["verification"]["passed"]
    assert _notes(message).count(said) == 1


@pytest.mark.parametrize("sentence", [
    "Show the objects tagged development",
    "Which file systems of app01 are the fullest?",
    "What is the download throughput of the objects tagged development?",
    "Which NFS exports are on the objects tagged development?",
    "Which of the objects tagged development belong to a file server?",
    "Show the objects tagged development that are stored in a file system",
    # CSV are also Cluster Shared Volumes, and a format word may be part of a name
    "Which objects tagged development are on the CSV?",
    "How full is the CSV volume of the objects tagged development?",
    "Is csv-node1 among the objects tagged development?",
    "Is excel-prod among the objects tagged development?",
])
def test_counterexample_no_file_sentence_without_a_file_asked(ctx, store, clock, fake_ng, sentence):
    ref = _tagged(ctx, store, clock, fake_ng)
    message = _message(ctx, store, clock, fake_ng, [ref], [], sentence=sentence)
    assert not [one for one in _notes(message) if "file" in one]


def test_the_whole_turn_says_no_file_is_made_beside_a_value(turn, store, ctx, kit):
    from tests.agent.test_loop_rules import TODAY, compose, read_cpu, value_draft

    measure = kit.seed_cpu(store, ctx)
    message, _model = turn("Give me the CPU of app01 today as CSV", [
        tool_calls(("search_objects", {"query": "app01"})),
        read_cpu("o_1", measure, TODAY),
        compose(value_draft("o_1", "r_1", measure)),
    ])
    assert message["claims"][0]["verification"]["passed"] and message["claims"][0]["value"]["number"] == 25.0
    assert _notes(message) == ["I cannot create a CSV file, so the answer is shown here instead."]
