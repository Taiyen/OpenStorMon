"""Things of one name a refusal lists keep NG's label beside each field that tells them apart."""

from __future__ import annotations

from pyxbotagent.compose.base import SeenRefusal
from pyxbotagent.core.errors import Refusal

CARDS = [
    {"custom_group_id": "g-1", "name": "test", "platform": "tape-a", "platform_label": "Tape  Library\nA",
     "kind": "device", "kind_label": "Device", "class": "backup", "class_label": "Backup"},
    {"custom_group_id": "g-2", "name": "test", "platform": "backup-b", "platform_label": "Backup B",
     "kind": "job", "kind_label": "Job"},
]


def _seen(cards: list[dict[str, object]]) -> SeenRefusal:
    refusal = Refusal("ambiguous_subject", "2 custom groups are named 'test'.", detail={"candidates": cards})
    return SeenRefusal.of("custom_groups", refusal.code, refusal.message, detail=refusal.detail)


def test_each_label_a_card_gives_is_kept_beside_its_key():
    [first, second] = _seen(CARDS).candidates
    assert first[0] == "g-1" and first[1] == "test"
    fields = dict(first[3])
    assert fields["platform"] == "tape-a" and fields["platform_label"] == "Tape Library A"
    assert fields["kind_label"] == "Device" and fields["class_label"] == "Backup"
    assert dict(second[3])["platform_label"] == "Backup B" and "class_label" not in dict(second[3])


def test_a_card_with_no_labels_keeps_only_its_keys():
    [one] = _seen([{"custom_group_id": "g-3", "name": "test", "platform": "tape-a", "kind": "device"}]).candidates
    assert one[3] == (("platform", "tape-a"), ("kind", "device"))


def test_a_blank_or_non_text_label_is_left_out():
    card = {"custom_group_id": "g-4", "name": "test", "platform": "tape-a", "platform_label": "  ",
            "kind": "device", "kind_label": 7}
    [one] = _seen([card]).candidates
    assert one[3] == (("platform", "tape-a"), ("kind", "device"))
