"""Solved questions are shown to the model only when a pool file is named: the few most like the sentence by words,
never the sentence itself, right before it; without a pool no request changes."""

from __future__ import annotations

import json

from pyxbotagent.agent.examples import HEAD, examples_text, for_sentence
from pyxbotagent.core.config import load_config

POOL = [
    {"id": "a", "question": "read to write ratio of vol_db_25 on SIM - powerflex?",
     "calls": ["search_objects {query: vol_db_25}", "capabilities {object_ref, query: read}",
               "read_metrics {measure_ref: IO Read}", "read_metrics {measure_ref: IO Write}"],
     "answer": "value (derived ratio)"},
    {"id": "b", "question": "what is the quietest hour for vol_app_19?",
     "calls": ["search_objects {query: vol_app_19}", "read_table {series: hour_of_day}"], "answer": "value"},
    {"id": "c", "question": "how many VMs are on each datastore?",
     "calls": ["aggregate_related {count VMs per datastore}"], "answer": "count"},
    {"id": "d", "question": "which pools are more than 80 percent full?",
     "calls": ["read_capacity_table {derived percent_of, filter}"], "answer": "count"},
]


def _pool(tmp_path) -> str:
    path = tmp_path / "pool.json"
    path.write_text(json.dumps(POOL), encoding="utf-8")
    return str(path)


def test_the_most_similar_solved_questions_are_shown(tmp_path):
    found = for_sentence(_pool(tmp_path), "what is the read write ratio of vol_db_7?")
    assert found and found[0].startswith("Q: read to write ratio of vol_db_25")
    assert "Reads:" in found[0] and "read_metrics {measure_ref: IO Write}" in found[0]
    assert len(found) <= 3


def test_the_sentence_itself_is_never_its_own_example(tmp_path):
    found = for_sentence(_pool(tmp_path), "what is the quietest hour for vol_app_19?")
    assert not any("quietest hour for vol_app_19" in one for one in found)


def test_without_a_pool_or_a_sentence_nothing_is_shown(tmp_path):
    assert for_sentence(None, "read to write ratio") == []
    assert for_sentence(str(tmp_path / "missing.json"), "read to write ratio") == []
    assert for_sentence(_pool(tmp_path), "") == []


def test_the_text_heads_the_examples_with_how_to_read_them(tmp_path):
    text = examples_text(for_sentence(_pool(tmp_path), "how many vms per datastore"))
    assert text.startswith(HEAD) and "aggregate_related" in text


def test_the_switch_is_off_unless_a_file_is_named():
    assert load_config({}).examples_file == ""
    assert load_config({"PYXBOT_AGENT_EXAMPLES": "/x/pool.json"}).examples_file == "/x/pool.json"


def test_the_examples_stand_right_before_the_sentence():
    from pyxbotagent.agent.prompt import conversation_messages

    def build(examples):
        return conversation_messages([], turn_seq=1, kinds=["value"], objects=[], measures=[], selections=[],
                                     results=[], open_question=None, notes=[], page=None, now_ms=0,
                                     timezone="UTC", sentence="read to write ratio of vol_db_7", examples=examples)

    plain, shown = build(None), build("EXAMPLES")
    assert len(shown) == len(plain) + 1
    assert shown[-2]["role"] == "system" and shown[-2]["content"] == "EXAMPLES"
    assert shown[-1]["role"] == "user"
