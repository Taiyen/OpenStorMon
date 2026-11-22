"""F16: a map the sentence does not name by its label is drawn when the object's own kind has that one map, and asked
by the labels of the object's own maps when it has several ("to what Storage is connected Cisco SAN switch?")."""

from __future__ import annotations

import pytest

from .conftest import san_row

SENTENCE = "to what Storage is connected Cisco SAN switch?"
ZONING = {"type": "zoning", "label": "Zoning"}
OVERVIEW = {"type": "san-overview", "label": "SAN All"}
SERVERS = {"type": "server-switch-topology", "label": "SAN Switch - Server"}


def test_a_switch_whose_kind_has_one_map_draws_it_unnamed(run, estate):
    switch = estate.hold("sw-1")
    estate.maps("brocade", OVERVIEW, ZONING).kind_maps("brocade", "switch", ZONING)
    estate.drawn(ZONING, "sw-1", [san_row()])
    outcome = run("topology", {"subject": {"object_ref": switch.ref}, "type": ZONING["type"]}, sentence=SENTENCE)
    assert outcome.answer is not None, outcome.to_json()
    assert outcome.answer.summary["label"] == "Zoning"
    assert any("NG draws one map for fab-a-sw01, Zoning" in note for note in outcome.answer.notes)


def test_a_switch_whose_kind_has_several_maps_is_asked_by_their_labels(run, estate):
    switch = estate.hold("sw-1")
    estate.maps("brocade", OVERVIEW, ZONING, SERVERS).kind_maps("brocade", "switch", ZONING, SERVERS)
    outcome = run("topology", {"subject": {"object_ref": switch.ref}, "type": ZONING["type"]}, sentence=SENTENCE)
    assert outcome.refusal is not None and outcome.refusal.code == "ambiguous_subject"
    assert outcome.refusal.detail["types"] == [{"type": "zoning", "label": "Zoning"},
                                               {"type": "server-switch-topology", "label": "SAN Switch - Server"}]
    assert estate.map_reads() == []


def test_a_map_the_kind_does_not_list_still_asks(run, estate):
    switch = estate.hold("sw-1")
    estate.maps("brocade", OVERVIEW, ZONING).kind_maps("brocade", "switch", ZONING)
    asked_other = run("topology", {"subject": {"object_ref": switch.ref}, "type": OVERVIEW["type"]},
                      sentence=SENTENCE)
    assert asked_other.refusal is not None and asked_other.refusal.code == "ambiguous_subject"
    assert estate.map_reads() == []


@pytest.mark.parametrize("sentence", [SENTENCE, "show the SAN All map of fab-a-sw01"])
def test_the_map_the_model_sent_is_drawn_and_said_whatever_other_map_the_sentence_names(run, estate, sentence):
    # recheck 11 Oct: the model reads the sentence; its map is drawn, and the note says which one it is
    switch = estate.hold("sw-1")
    estate.maps("brocade", OVERVIEW, ZONING).kind_maps("brocade", "switch", ZONING)
    estate.drawn(ZONING, "sw-1", [san_row()])
    outcome = run("topology", {"subject": {"object_ref": switch.ref}, "type": ZONING["type"]}, sentence=sentence)
    assert outcome.answer is not None and outcome.answer.summary["label"] == "Zoning", outcome.to_json()
    assert any("NG draws one map for fab-a-sw01, Zoning" in note for note in outcome.answer.notes)
