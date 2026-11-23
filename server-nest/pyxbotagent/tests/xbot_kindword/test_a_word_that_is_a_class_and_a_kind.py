"""A word before a name that is both a class and a kind names the objects of that class too."""

from __future__ import annotations

NAME = "SIM - eseries"


def _statuses(answer) -> list[tuple[str, str]]:
    return [(one["kind"], one["status"]) for one in answer.extras["candidates"]]


def test_a_storage_device_after_the_word_storage_is_found(search, estate):
    answer = search(NAME, f'Show me datastores using storage "{NAME}"', estate.row("d", NAME, "eseries", "device"))
    assert _statuses(answer) == [("device", "determined")]
    assert "kind_said" not in answer.summary
    assert not any("right before" in note for note in answer.notes)


def test_neither_reading_of_the_word_pushes_the_other_out(search, estate):
    answer = search(NAME, f'Show me datastores using storage "{NAME}"', estate.row("d", NAME, "eseries", "device"),
                    estate.row("s", NAME, "proxmox", "storage", parent="pve01", parent_id="n1"))
    assert sorted(kind for kind, _status in _statuses(answer)) == ["device", "storage"]
    assert "kind_said" not in answer.summary


def test_the_class_alone_narrows_nothing_and_asks_as_usual(search, estate):
    answer = search(NAME, f'Show me datastores using storage "{NAME}"', estate.row("d", NAME, "eseries", "device"),
                    estate.row("f", NAME, "firewallcisco", "ha"))
    assert sorted(_statuses(answer)) == [("device", "candidate"), ("ha", "candidate")]
    assert "kind_said" not in answer.summary


def test_counterexample_the_kind_still_narrows_where_no_match_is_of_the_class(search, estate):
    answer = search("tank", "how full is storage tank", estate.row("s", "tank", "proxmox", "storage"),
                    estate.row("v", "tank", "vmware", "vm"))
    assert _statuses(answer) == [("storage", "determined")]
    assert answer.summary["kind_said"][0]["left_out"] == 1


def test_counterexample_a_kind_word_of_another_class_is_still_asked_about(search, estate):
    name = "vol_oracle_data_02"
    answer = search(name, f"Show me VMs using datastore {name}.", estate.row("v", name, "eseries", "volume"))
    assert _statuses(answer) == [("volume", "candidate")]
    [said] = answer.summary["kind_said"]
    assert (said["word"], said["worn_by_other_kinds"]) == ("datastore", {"eseries volume": 1})
