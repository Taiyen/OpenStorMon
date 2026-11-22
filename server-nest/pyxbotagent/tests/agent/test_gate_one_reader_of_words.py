from __future__ import annotations

import pytest

from pyxbotagent.compose.base import names_internal
from pyxbotagent.compose.plain import UNSAID, plain, program_words

UUID = "6947625b-1111-2222-3333-444455556666"


@pytest.mark.parametrize("text", [
    "The answer rests on the read (r_1).",
    "It was read for ref:o_2 only.",
    "The tool said key=missing_ids.",
    "It rests on o_1,r_3 and nothing else.",
    "The check [R-SOURCE] failed.",
    "See item-o_1 for the rest.",
])
def test_a_program_word_glued_to_another_character_is_found(text):
    assert program_words(text) != []
    assert names_internal(text)
    assert plain(text, where="test") == UNSAID


@pytest.mark.parametrize("text", [
    "SIM - vmware holds 80 VMs.",
    "The address 10.22.111.40 answered.",
    "Power state: powered_on.",
    "db_prod_01 is of kind datastore.",
])
def test_names_and_values_ng_gave_pass_as_they_are(text):
    assert program_words(text) == []
    assert not names_internal(text)
    assert plain(text, where="test") == text


def test_an_item_id_inside_a_name_ng_gave_is_part_of_that_name():
    name = f"pvc-{UUID}"
    text = f"Volume {name} is 80 % full."
    assert program_words(text, [name]) == []
    assert plain(text, where="test", known=[name]) == text
    # a word of the name said alone is the name's too
    assert program_words(f"{name} (as read Sep 24 10:00)", [f"Volume {name} of cluster DR"]) == []


def test_a_bare_item_id_is_still_hidden():
    text = f"The object {UUID} is gone."
    assert program_words(text) == ["an item id"]
    assert program_words(text, [f"pvc-{UUID}"]) == ["an item id"]
    assert plain(text, where="test") == UNSAID
