"""Custom groups that share the name asked are offered with NG's labels of their class, platform and kind."""

from __future__ import annotations

import pytest

GROUPS = [
    {"custom_group_id": "g-1", "label": "test", "class": "storage", "hw_type": "arrayx", "subsystem": "device",
     "shared": False},
    {"custom_group_id": "g-2", "label": "test", "class": "virtualization", "hw_type": "virtx", "subsystem": "vm",
     "shared": True},
    {"custom_group_id": "g-3", "label": "prod", "class": "storage", "hw_type": "arrayx", "subsystem": "volume",
     "shared": False},
]
LABELS = ("class_label", "platform_label", "kind_label")


@pytest.mark.parametrize("op", ["members", "detail"])
def test_two_groups_of_one_name_are_offered_with_ngs_labels(run, estate, op):
    estate.ng.add("GET", "custom_groups", response=GROUPS)
    refusal = run("custom_groups", {"op": op, "group": "test"}).refusal

    assert refusal is not None and refusal.code == "ambiguous_subject", refusal
    candidates = refusal.detail["candidates"]
    assert [one["custom_group_id"] for one in candidates] == ["g-1", "g-2"]
    assert [tuple(one.get(key) for key in LABELS) for one in candidates] == [("Storage", "Array X", "Device"),
                                                                              ("Server", "Virt X", "VM")]
    # the keys stay beside the labels, as the listing gives them
    assert [(one["platform"], one["kind"]) for one in candidates] == [("arrayx", "device"), ("virtx", "vm")]


def test_counterexample_groups_ng_labels_nothing_for_are_offered_as_they_are(run, fake_ng):
    fake_ng.add("GET", "custom_groups", response=GROUPS)
    refusal = run("custom_groups", {"op": "members", "group": "test"}).refusal

    assert refusal is not None and refusal.code == "ambiguous_subject", refusal
    candidates = refusal.detail["candidates"]
    assert [one["custom_group_id"] for one in candidates] == ["g-1", "g-2"]
    assert not any(key in one for one in candidates for key in LABELS), candidates


def test_counterexample_one_group_of_the_name_is_read_without_asking(run, estate):
    estate.ng.add("GET", "custom_groups", response=GROUPS)
    estate.ng.add("GET", "custom_groups/g-3", response={"groups": []})
    answer = run("custom_groups", {"op": "detail", "group": "prod"}).answer

    assert answer is not None and answer.rows[0]["custom_group_id"] == "g-3"
