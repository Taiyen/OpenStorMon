"""A capabilities word no measure of the kind has as a whole word ('reservation', 'uptime', 'license', 'fan') is offered
the measures whose NG key or label shares its stem, glued or numbered (summary.near, each with a ref and the words it
shares a stem with). They are offers: the offer stays a miss and nothing is taken in the word's place. Short words
and halves of a hyphenated word are never offered anything."""

from __future__ import annotations

import pytest

from pyxbotagent.core import words

VMS = {"kind": "vm", "platform": "vmware"}
SWITCHES = {"kind": "device", "platform": "lancisco"}


@pytest.mark.parametrize("key,label,asked,shares", [
    ("Reserved_MHz", "Reserved", "cpu reservation", {"reservation"}),       # a stem with another ending
    ("ds_provisioned", "Provisioned", "provision", {"provision"}),
    ("cleanable_capacity_total", "Cleanable", "clean", {"clean"}),
    ("licensedCapacity", "Licensed", "license", {"license"}),
    ("up_time", "Days up", "uptime", {"uptime"}),                            # a key's words glued into one
    ("PHYSICALREADS", "Physical", "physical reads", {"physical", "reads"}),  # the asked words glued into one
    ("Pagelifeexpectancy", "Life expectancy", "page life expectancy", {"page", "life", "expectancy"}),
    ("file_system_used", "File system used", "filesystem", {"filesystem"}),
    ("stackport1_status", "Stackport1", "stack", {"stack"}),               # a numbered key word
    ("fan1_state", "Fan1 state", "fan", {"fan"}),
])
def test_stems_glued_and_numbered_names_are_near_but_never_named(key, label, asked, shares):
    wanted = words.words_of(asked)
    assert words.stem_covers(key, label, wanted) >= shares
    assert not words.names_measure(key, label, None, wanted)


@pytest.mark.parametrize("key,label,asked", [
    ("has_sdwan", "SD-WAN", "wan"), ("nas_share", "NAS", "na"), ("portal_id", "Portal", "port"),
    ("database_size", "Database", "data"), ("interval", "Interval", "interface"), ("transmit", "Transmit", "transaction"),
    ("namespace", "Namespace", "space"), ("supports_x", "Supports", "ports"), ("io1", "IO1", "io"),
    ("repaired", "Repaired", "backlog"), ("link_status", "Link status", "state down"), ("status", "Status", "state"),
])
def test_short_words_and_other_words_share_no_stem(key, label, asked):
    assert words.stem_covers(key, label, words.words_of(asked)) == frozenset()


def test_a_glued_run_shares_a_stem_only_when_it_reaches_its_last_word():
    # 'repair backlog' glued is not 'repaired': only 'repair' is near it
    assert words.stem_covers("repaired", "Repaired", words.words_of("repair backlog")) == {"repair"}
    assert words.stem_covers("link_status", "Link status", words.words_of("status state down")) == {"status"}


def test_a_word_one_measure_holds_by_stem_is_offered_it_with_a_ref_never_taken(run):
    answer = run("capabilities", {"scope": VMS, "query": "cpu reservation"},
                 sentence="how many VMs have reserved CPU?").answer
    near = answer.summary["near"]
    assert [(one["key"], one["label"], one["measure_kind"], one["stem_of"]) for one in near] == [
        ("Reserved_MHz", "Reserved", "property", ["reservation"])], near
    assert near[0]["ref"].startswith("p_")
    assert near[0]["ref"] in [one.ref for one in answer.refs_out.measure_refs]
    # the offer itself is what 'cpu' covers, and it stays a miss of 'reservation'
    assert answer.summary["no_measure_has"] == ["reservation"]
    assert [one["label"] for one in answer.extras["measures"]] == ["CPU usage", "CPU ready", "vCPU"]
    assert "usual_measure" not in answer.summary
    assert answer.empty is not None and "'cpu reservation'" in answer.empty.statement
    assert any("summary.near" in note and "'reservation'" in note for note in answer.notes), answer.notes


def test_a_word_of_one_object_is_offered_the_same_way(run, lab):
    found = run("list_objects", {"scope": SWITCHES}).answer
    ref = found.extras["rows"][0]["ref"] if "rows" in found.extras else found.rows[0]["ref"]
    answer = run("capabilities", {"object_ref": ref, "query": "uptime"}).answer
    assert [(one["key"], one["label"], one["stem_of"]) for one in answer.summary["near"]] == [
        ("up_time", "Days up", ["uptime"])]
    # the whole offer still stands, and the near ref is one of its refs
    assert answer.summary["offered"] == len(answer.extras["measures"]) == 5
    assert answer.summary["near"][0]["ref"] in [one["ref"] for one in answer.extras["measures"]]


def test_a_numbered_key_is_near_its_unnumbered_word(run):
    answer = run("capabilities", {"scope": SWITCHES, "kind_of": "properties", "query": "fan"}).answer
    assert [one["key"] for one in answer.summary["near"]] == ["fan1_state"]


def test_counterexample_a_word_a_measure_has_is_narrowed_as_before_with_nothing_near(run):
    answer = run("capabilities", {"scope": VMS, "query": "reserved"}).answer
    assert [one["label"] for one in answer.extras["measures"]] == ["Reserved"]
    assert "near" not in answer.summary and answer.empty is None


def test_counterexample_a_word_no_name_shares_a_stem_with_is_a_plain_miss(run):
    answer = run("capabilities", {"scope": VMS, "query": "backlog"}).answer
    assert "near" not in answer.summary
    assert not any("summary.near" in note for note in answer.notes)
    assert answer.empty is not None
