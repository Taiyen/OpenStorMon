"""Each volume of a shared name answers its own VMs from the map, because NG relates nothing below a volume."""

from __future__ import annotations

import json
from typing import Any

from pyxbotagent.adapters.scripted import tool_calls

from .conftest import SERVER_MAP, SIBLING_VCENTER, VCENTER, server_row

ASKED = "Show me VMs using datastore vol_oracle_data_02."
VMS_BELOW = {"direction": "children", "kind": "vm"}


def _both_volumes(estate):
    estate.bare_volume("v-3").drawn(SERVER_MAP, "v-3", [server_row("e-3", "m-5", "v-3"),
                                                          server_row("e-3", "m-6", "v-3")])
    estate.bare_volume("w-3").drawn(SERVER_MAP, "w-3", [server_row("f-3", "n-5", "w-3", storage="s-2"),
                                                          server_row("f-3", "n-6", "w-3", storage="s-2")])


def test_each_volume_of_the_name_answers_its_own_vms(run, estate, store, ctx):
    _both_volumes(estate)
    for item_id, vcenter, vms in (("v-3", VCENTER, ["m-5", "m-6"]), ("w-3", SIBLING_VCENTER, ["n-5", "n-6"])):
        vol = estate.hold(item_id)
        outcome = run("relations", {"object_ref": vol.ref, **VMS_BELOW}, sentence=ASKED)
        assert outcome.answer is not None, outcome.refusal
        answer = outcome.answer
        assert [one["name"] for one in answer.rows] == ["lnx-app-017", "win-app-005"]
        assert store.get_selection(ctx, answer.refs_out.selection_ref).item_ids == vms
        stored = store.read_result_data(ctx, answer.refs_out.result_ref)
        assert {one["parent"] for one in stored} == {vcenter}
        # nothing of the volume lies between it and the VMs on the map
        assert all("through" not in one for one in answer.rows)


def test_a_vm_linked_to_the_volume_itself_is_never_said_as_its_child(run, estate, compose):
    _both_volumes(estate)
    vol = estate.hold("v-3")
    answer = run("relations", {"object_ref": vol.ref, **VMS_BELOW}, sentence=ASKED).answer
    [claim] = compose({"kind": "relation", "result_refs": [answer.refs_out.result_ref], "row": {"position": 0}},
                      fresh=[answer.refs_out.result_ref])
    # the map names no part of the volume on the way, so no relation of this row can be said: none is made up
    assert claim["kind"] == "unavailable" and claim["failed_claim_kind"] == "relation", claim
    assert "child" not in claim["text"]


def _told(request: dict[str, Any]) -> dict[str, Any]:
    return json.loads(request["messages"][-1]["content"])


def test_the_admin_question_after_the_pick_lists_the_vms_of_the_volume_picked(ask, estate):
    # the lab's first turn asked which of the two volumes; the pick then reads the one picked, through its map
    _both_volumes(estate)
    first, _model = ask(ASKED, [
        tool_calls(("search_objects", {"query": "vol_oracle_data_02"})),
        tool_calls(("compose_answer", {"claims": [{"kind": "question", "result_refs": [], "question": {
            "text": "", "why": "ambiguous_object", "allow_free_text": True,
            "options": [{"object_ref": "o_1"}, {"object_ref": "o_2"}]}}], "language": "en"})),
    ])
    [question] = [one for one in first["claims"] if one["kind"] == "question"]
    [option] = [one for one in question["options"] if one["object_ref"] == "o_1"]

    def count_them(request: dict[str, Any]) -> dict[str, Any]:
        told = _told(request)
        return tool_calls(("compose_answer", {"claims": [{"kind": "count",
                                                          "result_refs": [told["refs_out"]["result_ref"]]}],
                                              "language": "en"}))

    message, _model = ask("", [tool_calls(("relations", {"object_ref": "o_1", **VMS_BELOW})), count_them],
                          answer_to={"question_id": question["question_id"], "option_id": option["id"]})
    [claim] = message["claims"]
    assert claim["kind"] == "count" and claim["count"] == 2, claim
    shown = json.dumps(message["blocks"], ensure_ascii=False)
    assert "lnx-app-017" in shown and "win-app-005" in shown and VCENTER in shown
    assert SIBLING_VCENTER not in shown
