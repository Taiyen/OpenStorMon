"""F27 (factory world-gaps round, 11 Oct): "What errors did the tape libraries log in the last 7 days?" read the
TS4500's event objects right, and the count was refused: the catalogue reads 'tape libraries' as the device kind and
the read returned events. NG roots each event object in its library device, so the events answer for the devices."""

from __future__ import annotations

import pytest

from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.runner import default_registry, run_turn
from pyxbotagent.catalog import load_catalog
from pyxbotagent.core.config import Config
from pyxbotagent.core.runtime import Runtime
from pyxbotagent.testing import ask_request, credentials, turn_world

from .test_errors_a_tape_library_logged_come_from_its_event_objects import libraries

WEEK = {"kind": "rolling", "rolling": "lastWeek"}


def _turn(events_ng, clock, store, sentence: str, read: dict):
    runtime = Runtime(config=Config(), clock=clock, store=store, catalog=load_catalog(None),
                      ng_factory=lambda ctx, creds: events_ng)
    model = ScriptedAdapter([tool_calls(("platform_events", read)),
                             tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": ["r_1"]}],
                                                            "language": "en"})), tool_calls(), tool_calls()])
    return run_turn(ask_request(sentence, credentials=credentials(model=turn_world.model_config())), runtime,
                    adapter_factory=lambda choice: model, registry=default_registry(), environ={})


@pytest.mark.parametrize("sentence", ["What errors did the tape libraries log in the last 7 days?",
                                      "what errors did the tape library log in the last 7 days"])
def test_the_events_of_the_libraries_platform_answer_what_the_tape_libraries_logged(lab, events_ng, clock, store,
                                                                                     labelled, sentence):
    libraries(lab)
    message = _turn(events_ng, clock, store, sentence,
                    {"subject": {"scope": {"platform": "ibmts4500"}}, "record_kind": "event", "period": WEEK,
                     "severity": ["error"]})
    [claim] = message["claims"]
    assert claim["kind"] == "count" and claim["verification"]["passed"], claim
