"""The sentence naming the platform is a text of the answer like the coverage note: said in Czech, English kept."""

from __future__ import annotations

import json

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.translation import SAY_TOOL
from pyxbotagent.core.language import english_of, text_slots

from .conftest import COLUMNS, lab, says_why, visible, whole_turn

ASKED = "Dej mi seznam všech 3PAR poolů s kapacitou (celková, obsazená, volná)"
MARK = "Česky: "
WHY = ("XorMon declares no metric of 3PAR Pools as their total, used or free capacity; XorMon lists Allocated, Used "
       "Total, Used and Free for them but marks none of them as such.")


def _translator(request: dict) -> dict:
    asked = json.loads(request["messages"][-1]["content"])
    return tool_calls((SAY_TOOL, {"texts": [MARK + one for one in asked["texts"]]}))


def test_the_czech_answer_says_the_sentence_in_czech_and_keeps_the_english_beside_it(estate, runtime):
    lab(estate)
    message, model = whole_turn(runtime, ASKED, [
        tool_calls(("read_capacity_table", {"scope": {"kind": "pool", "platform": "3par"}, **COLUMNS})),
        tool_calls(("compose_answer", {"claims": [{"kind": "unavailable", "unavailable_reason": "unknown_measure"}],
                                       "language": "cs"})),
        _translator], language=None)
    assert message["language"] == "cs" and model.requests[-1]["tool_choice"] == {"name": SAY_TOOL}
    said = [text for _path, text in text_slots(message) if "3PAR" in text]
    assert said and all(text.startswith(MARK) for text in said), said
    assert any(text.endswith(WHY) for text in said), said
    [why] = says_why(visible(english_of(message)), "3PAR")
    assert why.endswith(WHY.split("; ")[0] + ";"), why
