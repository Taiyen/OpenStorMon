"""A question in Czech takes the same course, because nothing is read from the words of the sentence."""

from __future__ import annotations

import json
from typing import Any

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.translation import SAY_TOOL
from pyxbotagent.core.language import text_slots

from .conftest import ARRAY, SAN_MAP, SERVER_MAP, VCENTER, VMS

MARK = "Česky: "
USING = f"Ukaž mi všechny VM, které využívají kapacitu ze storage „{ARRAY}“."
SHOW = f"Ukaž mi topologii {ARRAY}."
VMS_BELOW = {"direction": "children", "kind": "vm"}


def _told(request: dict[str, Any]) -> dict[str, Any]:
    return json.loads(request["messages"][-1]["content"])


def _translator(request: dict[str, Any]) -> dict[str, Any]:
    return tool_calls((SAY_TOOL, {"texts": [MARK + one for one in _told(request)["texts"]]}))


def test_the_vms_using_the_array_asked_in_czech_come_from_its_server_map(ask, estate):
    estate.array()

    def count_them(request: dict[str, Any]) -> dict[str, Any]:
        told = _told(request)
        return tool_calls(("compose_answer", {"claims": [{"kind": "count",
                                                          "result_refs": [told["refs_out"]["result_ref"]]}],
                                              "language": "cs"}))

    message, _model = ask(USING, [
        tool_calls(("search_objects", {"query": ARRAY})),
        tool_calls(("relations", {"object_ref": "o_1", **VMS_BELOW, "depth": 4})),
        count_them,
        _translator,
    ], language=None)
    assert message["language"] == "cs"
    assert all(text.startswith(MARK) for _path, text in text_slots(message))
    [claim] = message["claims"]
    assert claim["kind"] == "count" and claim["count"] == 6, claim
    shown = json.dumps(message["blocks"], ensure_ascii=False)
    assert all(name in shown for name in VMS) and VCENTER in shown
    assert sorted(estate.map_reads()) == sorted([SAN_MAP["type"], SERVER_MAP["type"]])


def test_the_topology_asked_in_czech_is_still_the_persons_pick(ask, estate):
    estate.array()
    message, _model = ask(SHOW, [
        tool_calls(("search_objects", {"query": ARRAY})),
        tool_calls(("topology", {"subject": {"object_ref": "o_1"}, "type": ""})),
        tool_calls(("compose_answer", {"claims": [{"kind": "question", "result_refs": [], "question": {
            "text": "", "why": "other", "allow_free_text": True,
            "options": [{"value": SAN_MAP["type"]}, {"value": SERVER_MAP["type"]}]}}], "language": "cs"})),
        _translator,
    ], language=None)
    [block] = message["blocks"]
    assert block["type"] == "question" and message["language"] == "cs"
    # the options are the two maps, said by NG's labels, and no map was read before the pick
    labels = [one["label"] for one in block["config"]["options"]]
    assert [label.removeprefix(MARK) for label in labels] == [SAN_MAP["label"], SERVER_MAP["label"]]
    assert estate.map_reads() == []
