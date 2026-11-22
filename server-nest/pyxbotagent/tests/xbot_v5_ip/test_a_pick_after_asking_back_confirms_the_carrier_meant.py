"""When the chat asked which of the objects with an address was meant and the person picked one, the pick confirms
the object the question is about: an existence over its row of the address search passes, whether the model names
the row by the object's ref over the earlier turn's search or reads the address again first. The .40 thread
00215176 (turns a0de0b31, 183860db) ended 'I could not answer' twice instead. A pick made before the address was
searched again answers an earlier question, never a new one. Replays with a scripted model."""

from __future__ import annotations

from typing import Any

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.core import schemas
from tests.xbot_v5_ip.conftest import ADDRESS, HOST, SERVER, carriers

SENTENCE = f"which vm or server has ip {ADDRESS}"
FOUND = {"value": ADDRESS, "field": "ip", "operator": "eq"}
ITEMS = [row["item_id"] for row in carriers()]


def _composed(*claims: dict[str, Any]) -> Any:
    return tool_calls(("compose_answer", {"claims": list(claims), "language": "en"}))


def _picked_server(result: str) -> dict[str, Any]:
    """The draft of the pick turn on .40: the server's row named by its ref, the server as the subject."""
    return {"kind": "existence", "result_refs": [result], "row": {"object_ref": "o_4"},
            "subject": {"object_refs": ["o_4"]}, "entity_kind": "object"}


def _asked_back(ask, estate) -> dict[str, Any]:
    """Turn a0de0b31: the four objects with the address found, a draft naming none of them sent back, and the
    question which one is meant asked instead."""
    estate.address(carriers())
    message, _model = ask(SENTENCE, [
        tool_calls(("find_by_address", FOUND)),
        _composed({"kind": "existence", "result_refs": ["r_1"], "entity_kind": "object",
                   "note": "Multiple objects match IP 10.50.10.13: three ESXi host candidates and one determined "
                           "server; ask which is meant for the ESXi ones."}),
        _composed({"kind": "question", "result_refs": [], "question": {
            "text": f"Several objects have IP {ADDRESS}. Which one do you mean?", "why": "ambiguous_object",
            "allow_free_text": False, "options": [{"object_ref": f"o_{at}"} for at in range(1, 5)]}})])
    [claim] = message["claims"]
    assert claim["kind"] == "question" and len(claim["options"]) == 4
    assert claim["options"][3]["label"].startswith(SERVER)
    return claim


def _click(claim: dict[str, Any], option: int) -> dict[str, Any]:
    return {"question_id": claim["question_id"], "option_id": claim["options"][option]["id"]}


def _says_the_server(message: dict[str, Any]) -> None:
    assert not schemas.errors(message, "message")
    [claim] = message["claims"]
    assert claim["kind"] == "existence" and claim["verification"]["passed"], claim
    assert claim["text"] == f"XorMon lists '{SERVER}' (Server, OS Agent)."
    assert claim["subject"]["object_refs"] == ["o_4"]


def test_the_picked_server_is_said_from_the_search_the_question_was_asked_over(ask, estate, fake_ng, store, ctx):
    claim = _asked_back(ask, estate)
    # the search of the turn before is shown only after NG confirms the caller may still see what it found
    fake_ng.add("POST", "exporter/configuration", body={"uuids": ITEMS, "typed": True, "properties": []},
                response=[])
    message, model = ask("", [
        _composed(_picked_server("r_1")),
        tool_calls(("find_by_address", {"value": ADDRESS})),
        _composed(_picked_server("r_2"))], answer_to=_click(claim, 3))
    assert store.get_object_ref(ctx, "o_4").status == "confirmed"
    _says_the_server(message)
    assert len(model.requests) == 1


def test_the_picked_server_is_said_from_the_address_read_again_in_the_pick_turn(ask, estate):
    claim = _asked_back(ask, estate)
    message, model = ask("", [
        tool_calls(("find_by_address", {"value": ADDRESS})),
        _composed(_picked_server("r_2")), _composed(_picked_server("r_2"))], answer_to=_click(claim, 3))
    _says_the_server(message)
    assert len(model.requests) == 2


def test_counterexample_a_pick_before_the_address_was_searched_again_answers_no_new_question(ask, estate):
    claim = _asked_back(ask, estate)
    _second, _model = ask("", [
        tool_calls(("find_by_address", {"value": ADDRESS})),
        _composed(_picked_server("r_2")), _composed(_picked_server("r_2"))], answer_to=_click(claim, 3))
    every_row = [{"kind": "existence", "result_refs": ["r_3"], "row": {"position": at}, "entity_kind": "object"}
                 for at in range(4)]
    message, model = ask(SENTENCE, [
        tool_calls(("find_by_address", FOUND)),
        _composed({"kind": "existence", "result_refs": ["r_3"], "row": {"position": 3},
                   "subject": {"object_refs": ["o_4"]}, "entity_kind": "object"}),
        _composed(*every_row)])
    assert len(model.requests) == 3
    assert "r_3 lists the 4 objects that carry 10.50.10.13" in model.requests[2]["messages"][-1]["content"]
    [table] = [block for block in message["blocks"] if block["type"] == "table"]
    assert [row[0]["text"] for row in table["config"]["rows_inline"]] == [HOST] * 3 + [SERVER]
