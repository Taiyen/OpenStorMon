"""A no-access refusal reads the same sentence everywhere; only a closed list of causes maps to it, not NG's raw words."""

from __future__ import annotations

import pytest

from pyxbotagent.compose.base import CODE_WORDS, said_reason
from pyxbotagent.core.errors import ACCESS_NOT_CONFIRMED, DOOR_REFUSED, NO_LICENCE, NgError
from pyxbotagent.ngclient.errors import refusal_for
from pyxbotagent.store.access import FORBIDDEN_SENTENCE, NOT_CONFIRMED_SENTENCE, NotConfirmed
from pyxbotagent.tools.relations import TAGS_NEED_ADMIN
from pyxbotagent.tools.sets import NOT_CONFIRMED_SENTENCE as SETS_SENTENCE

HOST = "6947625b-1111-2222-3333-444455556666"


def test_the_access_check_has_one_sentence_for_every_reader(call, allow, make_set):
    assert NOT_CONFIRMED_SENTENCE == FORBIDDEN_SENTENCE == SETS_SENTENCE == CODE_WORDS["no_access"]
    assert NotConfirmed(403, "Forbidden", ["a"]).sentence == NOT_CONFIRMED_SENTENCE
    sel, result = make_set(["vm-1", "vm-2"])
    allow(["vm-1", "vm-2"], status=403)
    outcome = call("read_result", {"result_ref": result.ref})
    assert outcome.refusal_code == "no_access" and outcome.refusal.message == NOT_CONFIRMED_SENTENCE
    assert said_reason("anything a tool wrote", code="no_access") == NOT_CONFIRMED_SENTENCE


@pytest.mark.parametrize("status, ids, sentence", [
    (401, [], DOOR_REFUSED), (403, [], DOOR_REFUSED), (403, [HOST], ACCESS_NOT_CONFIRMED), (402, [HOST], NO_LICENCE),
])
def test_ngs_refusal_for_rights_names_neither_its_door_nor_its_words(status, ids, sentence):
    path = f"architecture/relations/{HOST}"
    refusal = refusal_for(NgError(status, path, body="Forbidden resource: role viewer"), asked_ids=ids)
    assert refusal.code == "no_access" and refusal.message == sentence
    assert "architecture" not in refusal.message and "Forbidden" not in refusal.message and HOST not in refusal.message
    assert refusal.detail["path"] == path and refusal.detail["status"] == status
    assert refusal.detail["ng_said"] == "Forbidden resource: role viewer" and refusal.detail["for_person"] is True
    assert said_reason(refusal.message, code="no_access", for_person=True) == sentence


def test_a_sentence_a_tool_wrote_for_the_person_is_said_as_it_stands():
    assert said_reason(TAGS_NEED_ADMIN, code="no_access", for_person=True) == TAGS_NEED_ADMIN
    assert NO_LICENCE != NOT_CONFIRMED_SENTENCE
