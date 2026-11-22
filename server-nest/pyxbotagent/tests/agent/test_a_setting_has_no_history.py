"""A configuration property has only its current value: asked for as a graph or a value over time (the FgT1 shape:
a property card, then "show with graph"), the person reads that it has no history, named by its label - never a
ref, a tool or "the assistant". A metric asked for as a property is said the same plain way."""

from __future__ import annotations

import re
from typing import Any

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.testing.shown import shown
from pyxbotagent.agent import prompt
from pyxbotagent.compose import program_words
from pyxbotagent.compose.base import CODE_WORDS, MISSING_WORDS, READS_NOT_MADE, RULE_WORDS, said_reason
from pyxbotagent.compose.sentences import ASKED_MEASURE, MODEL_ENDED, NO_HISTORY, NOT_A_SETTING, wrong_kind_sentence
from pyxbotagent.core.errors import FOR_PERSON, NEXT_STEP
from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef, ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, tool_ctx
from pyxbotagent.tools import measure  # noqa: F401  (registers the tools)
from pyxbotagent.tools.registry import REGISTRY, Registry

TODAY = {"kind": "calendar", "calendar": "today"}
CONFIGURATION = "exporter/configuration"
NO_YES = [{"value": "0", "meaning": "no"}, {"value": "1", "meaning": "yes"}]
SAID_HAS_SDWAN = NO_HISTORY.format(name="Has SD-WAN")
#: Words no sentence for the person may carry: who made the call, or what the program calls things.
INTERNAL_WORDS = re.compile(r"\b(assistant|model|tools?|refs?|requests?)\b", re.IGNORECASE)


def _object(store, ctx) -> str:
    ref = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id="fgt-1", class_="lan", platform="fortigate",
                    kind="device", name="FgT1", verified_by="search", verified_at=SAMPLE_NOW_MS, status="determined",
                    candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase="FgT1"))
    store.put_object_ref(ctx, ref)
    return ref.ref


def _measure(store, ctx, *, kind: str, key: str, label: str | None, unit: str | None = None) -> str:
    ref = MeasureRef(ref=store.allocate_ref(ctx, "p" if kind == "property" else "m"), measure_kind=kind,
                     grain=Grain(platform="fortigate", kind="device"), key=key, unit=unit, label=label,
                     source="ng-metadata", origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    store.put_measure_ref(ctx, ref)
    return ref.ref


def _firewall_in_ng(fake_ng) -> None:
    fake_ng.add("GET", "architecture/classes", response=[{"class": "lan", "label": "LAN", "active": True}])
    fake_ng.add("GET", "architecture/class/lan/hw_types", response=[{"hw_type": "fortigate", "label": "FortiGate"}])
    fake_ng.add("GET", "architecture/class/lan/hw_type/fortigate/subsystems",
                response=[{"subsystem": "device", "label": "Device"}])
    fake_ng.add("GET", "exporter/v1/props/fortigate/device",
                response=[{"property_name": "has_sdwan", "label": "SD-WAN"}])
    fake_ng.add("GET", "architecture/class/lan/hw_type/fortigate/subsystem/device/properties",
                params={"typed": "true"},
                response=[{"property_name": "has_sdwan", "label": "SD-WAN", "type": None, "unit": None,
                           "defaultPrefix": None, "allowed_values": NO_YES}])
    fake_ng.add("POST", CONFIGURATION, body={"uuids": ["fgt-1"], "typed": True, "properties": ["has_sdwan"]},
                response=[{"item_id": "fgt-1", "label": "FgT1", "hw_type": "fortigate", "subsystem": "device",
                           "parent": None, "configuration": {"has_sdwan": {"raw": "1", "value": 1, "unit": None,
                                                                          "type": "number", "label": "SD-WAN"}}}])


def _plain(sentence: str) -> None:
    assert not INTERNAL_WORDS.search(sentence) and "_" not in sentence, sentence
    assert program_words(sentence) == [], sentence


# -- the tools ---------------------------------------------------------------------------------------------------


@pytest.mark.parametrize("tool", ["read_series", "read_metrics", "distribution"])
def test_a_property_sent_to_a_reading_over_time_is_refused_for_the_person_by_its_label(store, ctx, fake_ng, tctx,
                                                                                      tool):
    obj = _object(store, ctx)
    prop = _measure(store, ctx, kind="property", key="has_sdwan", label="SD-WAN")
    subject = {"object_ref": obj} if tool != "distribution" else {"object_refs": [obj]}
    outcome = REGISTRY.call(tool, tctx, store, fake_ng, {"subject": subject, "measure_ref": prop, "period": TODAY})
    refusal = outcome.refusal
    assert refusal is not None and refusal.code == "wrong_ref_kind" and fake_ng.requests == []
    assert refusal.message == SAID_HAS_SDWAN and prop not in refusal.message
    _plain(refusal.message)
    # what to do instead is for the model only
    assert refusal.detail[FOR_PERSON] is True and "read_properties" in refusal.detail[NEXT_STEP]
    assert "capabilities" in refusal.detail[NEXT_STEP]


def test_a_metric_sent_as_a_property_is_refused_for_the_person_by_its_label(store, ctx, fake_ng, tctx):
    obj = _object(store, ctx)
    metric = _measure(store, ctx, kind="metric", key="bits_data_in", label="WAN Data", unit="bits_per_second")
    outcome = REGISTRY.call("read_properties", tctx, store, fake_ng,
                            {"subject": {"object_ref": obj}, "property_refs": [metric]})
    refusal = outcome.refusal
    assert refusal is not None and refusal.code == "wrong_ref_kind"
    # named as every other sentence names it: the key word the label leaves out, then the label
    assert refusal.message == NOT_A_SETTING.format(name="Bits WAN Data") and metric not in refusal.message
    _plain(refusal.message)
    assert refusal.detail[FOR_PERSON] is True and "read_metrics" in refusal.detail[NEXT_STEP]


def test_a_measure_without_a_name_is_said_as_the_measure_asked_about():
    nameless = MeasureRef(ref="p_4", measure_kind="property", grain=Grain(platform="fortigate", kind="device"),
                          key="_", source="ng-metadata", origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    said = wrong_kind_sentence(nameless)
    assert said == NO_HISTORY.format(name=ASKED_MEASURE[0].upper() + ASKED_MEASURE[1:]) and "p_4" not in said


# -- the words the person reads -------------------------------------------------------------------------------------


def test_no_fixed_reason_names_the_assistant_or_the_program():
    for words in (CODE_WORDS, RULE_WORDS, MISSING_WORDS):
        for code, said in words.items():
            assert not INTERNAL_WORDS.search(said) and program_words(said) == [], code
    for said in (READS_NOT_MADE, MODEL_ENDED, NO_HISTORY, NOT_A_SETTING):
        _plain(said)


def test_counterexample_a_slip_of_the_call_keeps_its_plain_code_words_not_the_tools_sentence():
    quoted = "p_3 is not an m_ ref; send it to read_properties"
    assert said_reason(quoted, code="wrong_ref_kind") == CODE_WORDS["wrong_ref_kind"]
    assert said_reason(SAID_HAS_SDWAN, code="wrong_ref_kind", for_person=True) == SAID_HAS_SDWAN


def test_the_instructions_keep_a_property_out_of_readings_over_time():
    assert "A p_ ref is a configuration property" in prompt.INSTRUCTIONS
    assert "never sent to read_series, read_metrics or distribution" in prompt.INSTRUCTIONS
    assert "why missing_measure, those m_ refs as options" in prompt.INSTRUCTIONS


# -- the FgT1 shape: a property card, then "show with graph" --------------------------------------------------------


@pytest.fixture
def firewall_world(world, fake_ng, store, ctx):
    """The real property and series tools over a firewall NG knows; FgT1 is held from the person's own words."""
    _firewall_in_ng(fake_ng)
    registry = Registry()
    for name in ("read_properties", "read_series"):
        registry.tool(name)(REGISTRY.get(name).fn)
    world.registry = registry
    return _object(store, ctx)


def _compose(*claims: dict[str, Any]):
    return tool_calls(("compose_answer", {"claims": list(claims)}))


def _card(turn, obj: str) -> str:
    message, _ = turn("show wan data of FgT1", [
        tool_calls(("read_properties", {"subject": {"object_ref": obj}, "properties": ["has_sdwan"]})),
        _compose({"kind": "property", "result_refs": ["r_1"], "row": {"object_ref": obj}}),
    ])
    claim = message["claims"][0]
    assert claim["kind"] == "property" and claim["verification"]["passed"], claim
    return "p_1"


def test_a_graph_asked_of_the_property_just_shown_says_it_has_no_history(turn, firewall_world):
    obj = firewall_world
    prop = _card(turn, obj)
    message, model = turn("show with graph", [
        tool_calls(("read_series", {"subject": {"object_ref": obj}, "measure_ref": prop, "period": TODAY,
                                    "carried": True})),
        _compose({"kind": "unavailable", "result_refs": [], "unavailable_reason": "wrong_ref_kind"}),
    ])
    told = [one for one in model.requests[1]["messages"] if one["role"] == "tool"][-1]["content"]
    assert f'"{FOR_PERSON}": true' in told and "read_properties" in told
    claim = message["claims"][0]
    assert claim["kind"] == "unavailable" and claim["reason_code"] == "wrong_ref_kind"
    assert claim['text'].endswith(shown(SAID_HAS_SDWAN[0].lower() + SAID_HAS_SDWAN[1:]))
    _plain(claim["text"])


def test_the_same_follow_up_answered_without_a_read_says_the_same(turn, firewall_world):
    obj = firewall_world
    prop = _card(turn, obj)
    message, _ = turn("show with graph", [
        _compose({"kind": "unavailable", "result_refs": [], "unavailable_reason": "unsupported",
                  "measure_ref": prop, "subject": {"object_refs": [obj]}}),
    ])
    claim = message["claims"][0]
    assert claim["kind"] == "unavailable" and claim["verification"]["passed"]
    assert claim['text'] == shown('I could not answer this for FgT1: ' + SAID_HAS_SDWAN[0].lower() + SAID_HAS_SDWAN[1:])
    _plain(claim["text"])


def test_counterexample_unsupported_naming_no_property_keeps_the_out_of_scope_words(turn, firewall_world):
    message, _ = turn("show with graph", [
        _compose({"kind": "unavailable", "result_refs": [], "unavailable_reason": "unsupported"}),
        _compose({"kind": "unavailable", "result_refs": [], "unavailable_reason": "unsupported"}),
    ])
    assert "configuration setting" not in message["claims"][0]["text"]


def test_what_can_be_drawn_instead_is_offered_beside_it(turn, firewall_world, store, ctx):
    obj = firewall_world
    prop = _card(turn, obj)
    latency, loss = (MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric",
                                grain=Grain(platform="fortigate", kind="sdwanmember"), key=key, unit=unit, label=label,
                                source="ng-metadata", origin=MeasureOrigin(turn_seq=2, how="capabilities"))
                     for key, unit, label in (("resp_t", "ms", "Latency"), ("packet_loss", "%", "Packet loss")))
    for one in (latency, loss):
        store.put_measure_ref(ctx, one)
    message, _ = turn("show with graph", [
        _compose({"kind": "unavailable", "result_refs": [], "unavailable_reason": "unsupported", "measure_ref": prop,
                  "subject": {"object_refs": [obj]}},
                 {"kind": "question", "result_refs": [], "question": {
                     "text": "", "why": "missing_measure", "allow_free_text": True,
                     "options": [{"value": latency.ref}, {"value": loss.ref}]}}),
    ])
    said, asked = message["claims"]
    assert said["kind"] == "unavailable" and said["text"].endswith(shown(SAID_HAS_SDWAN[0].lower() + SAID_HAS_SDWAN[1:]))
    assert asked["kind"] == "question" and asked["verification"]["passed"]
    assert [one["value"] for one in asked["options"]] == [latency.ref, loss.ref]
    assert [one["label"] for one in asked["options"]] == ["Resp latency (ms)", "Packet loss (%)"]
