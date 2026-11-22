"""The person asks about a datastore by a name no datastore wears, but two storage volumes do. The question says
first that no datastore is named so, then asks whether one of the volumes is meant, each told apart by the device
above it. One such object alone is asked about the same way and never decided for a datastore. Objects of the kind
said are asked between as before. Every name is made up."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.core import schemas

SENTENCE = "Show me VMs using datastore vol_oracle_data_02."
NAME = "vol_oracle_data_02"


def _volumes(estate, *devices: str) -> None:
    rows = [estate.row(f"vol-{index}", NAME, "eseries", "volume", parent="host_oracle_02", parent_id=f"h-{index}",
                       parent_kind="host")
            for index, _device in enumerate(devices, start=1)]
    estate.search(NAME, *rows)
    for index, device in enumerate(devices, start=1):
        estate.above(f"vol-{index}", (f"h-{index}", "host_oracle_02", "eseries", "host", 1),
                     (f"dev-{index}", device, "eseries", "device", 2))


def _question(ask, options: list[str]) -> dict[str, Any]:
    message, _model = ask(SENTENCE, [
        tool_calls(("search_objects", {"query": NAME})),
        tool_calls(("compose_answer", {"claims": [{"kind": "question", "result_refs": ["r_1"], "question": {
            "text": "Which object do you mean? No datastore has this name.", "why": "ambiguous_object",
            "allow_free_text": True, "options": [{"object_ref": one} for one in options]}}], "language": "en"}))])
    assert not schemas.errors(message, "message")
    [claim] = message["claims"]
    return claim


def test_the_question_says_no_object_of_the_kind_said_wears_the_name(ask, estate, store, ctx):
    _volumes(estate, "SIM - eseries", "SIM - eseries - 2")
    claim = _question(ask, ["o_1", "o_2"])
    assert claim["kind"] == "question"
    assert claim["question"] == f'No datastore is named "{NAME}". Did you mean one of these?'
    labels = [one["label"] for one in claim["options"]]
    assert len(set(labels)) == 2 and all(label.startswith(f"{NAME} · Volume · E-series") for label in labels)
    assert {store.get_object_ref(ctx, ref).status for ref in ("o_1", "o_2")} == {"candidate"}


def test_one_object_of_another_kind_is_asked_about_and_never_decided(ask, estate, store, ctx):
    _volumes(estate, "SIM - eseries")
    claim = _question(ask, ["o_1"])
    assert claim["kind"] == "question" and len(claim["options"]) == 1
    assert claim["question"] == (f'No datastore is named "{NAME}". Did you mean {NAME} (Volume, E-series, under '
                                 "host_oracle_02)?")
    assert store.get_object_ref(ctx, "o_1").status == "candidate"


@pytest.mark.parametrize("sentence", [f"Show me VMs using volume {NAME}.", f"Show me what uses {NAME}."])
def test_counterexample_objects_of_the_kind_said_or_of_no_kind_said_are_asked_as_before(ask, estate, sentence):
    _volumes(estate, "SIM - eseries", "SIM - eseries - 2")
    message, _model = ask(sentence, [
        tool_calls(("search_objects", {"query": NAME})),
        tool_calls(("compose_answer", {"claims": [{"kind": "question", "result_refs": ["r_1"], "question": {
            "text": "", "why": "ambiguous_object", "allow_free_text": True,
            "options": [{"object_ref": "o_1"}, {"object_ref": "o_2"}]}}], "language": "en"}))])
    [claim] = message["claims"]
    assert claim["question"] == f'Several objects match "{NAME}". Which one do you mean?'

