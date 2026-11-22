"""Every text the person reads names the product XorMon, never the team's word NG (7 Oct: 'pouze čtu monitorovací
data a konfiguraci NG'); names of objects that hold the letters stay as NG keeps them."""

from __future__ import annotations

import re

import pytest

from pyxbotagent.agent.turns import ended_message
from pyxbotagent.core.language import text_slots
from pyxbotagent.core.model import ErrorBody
from pyxbotagent.core.product import product_words
from tests.agent.test_answer_reasons import Answer, _unavailable

NG_WORD = re.compile(r"(?<![\w./-])NG(?![\w/-])")


@pytest.fixture
def answer(store, ctx, clock) -> Answer:
    return Answer(store, ctx, clock)


def test_a_request_to_change_something_is_answered_with_xormon(answer):
    message, _ = answer.compose(_unavailable("change_requested"))
    [claim] = message["claims"]
    assert claim["text"] == ("I could not answer this question: I only read XorMon's monitoring data and "
                             "configuration and change nothing.")
    assert not [text for _path, text in text_slots(message) if NG_WORD.search(text)]


def test_an_error_the_person_reads_names_xormon():
    error = ErrorBody(code="ng_error", message="NG did not answer in time.")
    assert error.message == "XorMon did not answer in time."
    ended = ended_message(thread_id="t", turn_seq=1, state="error", error=error, created_at=0)
    assert ended["error"]["message"] == "XorMon did not answer in time."


@pytest.mark.parametrize("text, known, said", [
    ("NG's Change Tracker recorded no change.", (), "XorMon's Change Tracker recorded no change."),
    ("the custom group NG-PeWu in NG", (), "the custom group NG-PeWu in XorMon"),
    ("members of NG Prod as NG lists them", ("NG Prod",), "members of NG Prod as XorMon lists them"),
    ("page /ng/topology and NGINX", (), "page /ng/topology and NGINX"),
])
def test_the_word_ng_becomes_xormon_and_names_holding_it_stay(text, known, said):
    assert product_words(text, known) == said


def test_ngs_data_in_cells_and_values_is_never_reworded_and_our_words_there_say_xormon():
    from pyxbotagent.compose.plain import plain_message
    from pyxbotagent.tools.catalog_reads import NO_VALID_VALUE
    from pyxbotagent.tools.data_status import SITUATION_WORDS

    rows = [["Main NG server", {"text": "NG Prod", "item_id": "vm-1"}]]
    message = {"claims": [], "standing": None, "blocks": [
        {"id": "b1", "type": "table", "title": None, "fallback_text": "", "badges": [],
         "config": {"columns": [], "rows_inline": rows}},
        {"id": "b2", "type": "value", "title": None, "fallback_text": "", "badges": [],
         "config": {"value": {"text": "NG DC Brno"}}}]}
    plain_message(message)
    assert message["blocks"][0]["config"]["rows_inline"] == [["Main NG server", {"text": "NG Prod", "item_id": "vm-1"}]]
    assert message["blocks"][1]["config"]["value"]["text"] == "NG DC Brno"
    # our own words that land in cells say XorMon where they are written
    assert NO_VALID_VALUE == "XorMon holds no valid value" and SITUATION_WORDS["connection_lost"] == "XorMon cannot connect"


def test_a_name_holding_ng_stays_in_every_sentence_of_the_message(answer):
    from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
    from pyxbotagent.compose.base import known_names
    from pyxbotagent.testing import StaticCatalog

    vm = answer.obj("NG Prod", "vm-ng", parent="NG Cluster")
    env = ComposeEnv(ctx=answer.ctx, store=answer.store, ng=None, clock=answer.clock, turn_seq=1,
                     catalog=StaticCatalog())
    composed = compose_answer([_unavailable("ng_error", vm.ref)], env)
    # as the runner builds it: with the names the conversation holds
    message = build_message(composed, thread_id=answer.ctx.thread_id, turn_seq=1, created_at=answer.clock(),
                            trace=[], usage=None, turn_ms=0, known=known_names(env))
    said = " ".join(text for _path, text in text_slots(message))
    assert "NG Prod" in said and "XorMon Prod" not in said


def test_xormon_ng_stays_one_name_and_an_error_keeps_its_length():
    assert product_words("XorMon NG 1.9 and NG") == "XorMon NG 1.9 and XorMon"
    assert len(ErrorBody(code="ng_error", message="NG " * 666).message) <= 2000
