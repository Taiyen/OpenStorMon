"""A word right before a name is a kind only when it is NG's whole word for it, the person's plural or the catalog's."""

from __future__ import annotations

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.core import schemas
from pyxbotagent.testing import turn_world

ESXI = "esxi-04.dr.lab.local"
CZECH = f"Jaké je vytížení CPU na {ESXI} za poslední hodinu?"
LAST_HOUR = {"kind": "rolling", "rolling": "lastHour", "count": 1}


def _esxi(estate, item_id: str = "host-4"):
    return estate.row(item_id, ESXI, "vmware", "esxi", parent="DC-Simulator", parent_id="dc-1",
                      parent_kind="datacenter")


def _statuses(answer) -> list[tuple[str, str]]:
    return [(one["kind"], one["status"]) for one in answer.extras["candidates"]]


def test_the_czech_cpu_question_reads_its_one_esxi_host(ask, estate, monkeypatch):
    # the model's recorded calls, with NG's search answering the one host of that name
    estate.search(ESXI, _esxi(estate))
    monkeypatch.setitem(turn_world.SAMPLES, "host-4", [29.0, 41.8])
    message, _model = ask(CZECH, [
        tool_calls(("search_objects", {"query": ESXI})),
        tool_calls(("capabilities", {"object_ref": "o_1", "query": "cpu"})),
        tool_calls(("read_series", {"subject": {"object_ref": "o_1"}, "measure_ref": "m_1",
                                    "period": {**LAST_HOUR, "words": "za poslední hodinu"}})),
        tool_calls(("compose_answer", {"language": "en", "claims": [
            {"kind": "value", "subject": {"object_refs": ["o_1"], "selection_ref": None}, "result_refs": ["r_2"],
             "measure_ref": "m_1", "row": {"object_ref": "o_1"}}]}))])
    assert not schemas.errors(message, "message")
    tools = {step["tool"]: step for step in message["trace"] if step["kind"] == "tool"}
    assert "right before" not in tools["search_objects"]["summary"]
    assert tools["read_series"]["ok"] and tools["read_series"]["refusal_code"] is None
    assert [claim["kind"] for claim in message["claims"]] != ["question"]
    assert "timeseries" in [block["type"] for block in message["blocks"]]


def test_a_czech_preposition_before_the_one_match_says_no_kind(search, estate):
    answer = search(ESXI, CZECH, _esxi(estate))
    assert _statuses(answer) == [("esxi", "determined")]
    assert "kind_said" not in answer.summary
    assert not any("right before" in note for note in answer.notes)


@pytest.mark.parametrize("sentence", [CZECH, f"what runs on os {ESXI}"])
def test_a_word_is_never_read_as_an_ng_word_cut_short(search, estate, sentence):
    # NAS and OSS are NG's words; 'na' and 'os' are only their first letters
    answer = search(ESXI, sentence, _esxi(estate))
    assert _statuses(answer) == [("esxi", "determined")]
    assert "kind_said" not in answer.summary


def test_a_short_word_ending_in_s_is_no_plural_of_ngs_word(search, estate):
    # HA is NG's word; 'has' is read as its plural only when written as an abbreviation
    answer = search(ESXI, f"Which cluster has {ESXI}?", _esxi(estate))
    assert _statuses(answer) == [("esxi", "determined")]
    assert "kind_said" not in answer.summary


def test_counterexample_a_short_plural_written_as_an_abbreviation_still_narrows(search, estate):
    answer = search("fw01", "compare the HAs fw01", estate.row("f", "fw01", "firewallcisco", "ha"),
                    estate.row("v", "fw01", "vmware", "vm"))
    assert _statuses(answer) == [("ha", "determined")]


def test_a_word_cut_from_a_kind_narrows_nothing_among_several(search, estate):
    answer = search("box01", "Jaká je kapacita na box01?", estate.row("n", "box01", "unity", "nas"),
                    estate.row("v", "box01", "vmware", "vm"))
    assert sorted(_statuses(answer)) == [("nas", "candidate"), ("vm", "candidate")]
    assert "kind_said" not in answer.summary


def test_a_class_word_with_a_kind_cut_short_is_no_kind_of_that_class(search, estate):
    answer = search(ESXI, f"Jaká je kapacita storage na {ESXI}?", _esxi(estate))
    assert _statuses(answer) == [("esxi", "determined")]
    assert "kind_said" not in answer.summary


def test_counterexample_ngs_whole_label_still_narrows(search, estate):
    answer = search("box01", "how full is the NAS box01", estate.row("n", "box01", "unity", "nas"),
                    estate.row("v", "box01", "vmware", "vm"))
    assert _statuses(answer) == [("nas", "determined")]
    assert answer.summary["kind_said"][0]["left_out"] == 1


def test_counterexample_the_persons_plural_of_ngs_word_still_narrows(search, estate):
    answer = search("box01", "compare the NASes box01", estate.row("n", "box01", "unity", "nas"),
                    estate.row("v", "box01", "vmware", "vm"))
    assert _statuses(answer) == [("nas", "determined")]


def test_counterexample_a_whole_kind_word_of_another_class_is_still_asked_about(search, estate):
    answer = search("box01", "how busy is the NAS box01", estate.row("v", "box01", "vmware", "vm"))
    assert _statuses(answer) == [("vm", "candidate")]
    assert answer.summary["kind_said"][0]["worn_by_other_kinds"] == {"vmware vm": 1}


def test_counterexample_three_esxi_hosts_of_one_name_are_still_asked_between(search, estate):
    rows = [estate.row(f"h{index}", "esxi-01", "vmware", "esxi", parent=f"vc-{index}", parent_id=f"p{index}")
            for index in (1, 2, 3)]
    answer = search("esxi-01", "How many VMs are running on ESXi server esxi-01?", *rows)
    assert [one["status"] for one in answer.extras["candidates"]] == ["candidate"] * 3
    assert answer.extras["same_name_groups"][0]["refs"] == ["o_1", "o_2", "o_3"]
