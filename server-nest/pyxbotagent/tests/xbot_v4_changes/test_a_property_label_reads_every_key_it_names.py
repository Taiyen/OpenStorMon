"""A property named by NG's label is read by every key that label stands for in the scope, never refused."""

from __future__ import annotations

EVERYTHING = None


def _tracked_under_one_label(kit) -> dict:
    history = kit.history(gaps=(), untracked=(), not_tracked=("Memory",))
    history["tracked"] = [
        {"hw_type": "vmware", "subsystem": "vm",
         "properties": [{"property": "Memory_size", "property_label": "Memory"}]},
        {"hw_type": "nutanix", "subsystem": "vm",
         "properties": [{"property": "memory_mb", "property_label": "Memory"}]}]
    return history


def test_a_label_two_kinds_give_to_different_keys_reads_both_keys(estate, run, kit):
    first = kit.answer("objects", [], events=0, objects=0)
    first["data"]["history"] = _tracked_under_one_label(kit)
    estate.answers(kit.body(EVERYTHING, all=True, properties=["Memory"]), first)
    estate.answers(kit.body(EVERYTHING, all=True, properties=["Memory_size", "memory_mb"]),
                   kit.answer("objects", kit.AUGUST[:2], events=498, objects=2, untracked=()))

    outcome = run("configuration_changes", {"period": kit.LAST_MONTH, "properties": ["Memory"]},
                  sentence="which objects changed their memory last calendar month")

    assert outcome.ok, outcome.refusal
    assert outcome.answer.summary["properties_asked"] == ["Memory_size", "memory_mb"]
    assert outcome.answer.summary["count"] == 2


def test_counterexample_a_word_no_tracked_property_wears_is_still_refused(estate, run, kit):
    first = kit.answer("objects", [], events=0, objects=0)
    first["data"]["history"] = {**_tracked_under_one_label(kit), "properties_not_tracked": ["Firmware"]}
    estate.answers(kit.body(EVERYTHING, all=True, properties=["Firmware"]), first)

    outcome = run("configuration_changes", {"period": kit.LAST_MONTH, "properties": ["Firmware"]},
                  sentence="which objects changed their firmware last calendar month")

    assert outcome.refusal is not None and outcome.refusal.code == "unknown_measure"
    assert outcome.refusal.detail["tracked"] == ["Memory"]
    assert len(estate.asked()) == 1


def test_a_split_by_platform_is_given_only_when_every_changed_object_was_read(estate, run, kit, monkeypatch):
    from pyxbotagent.tools import changes

    estate.answers(kit.body(EVERYTHING, all=True), kit.answer("objects", kit.AUGUST, events=1780, objects=3))
    whole = run("configuration_changes", {"period": kit.LAST_MONTH}).answer
    assert whole.summary["by_platform"] == {"vmware": 3}

    monkeypatch.setattr(changes, "MAX_OBJECTS", 2)
    estate.answers(kit.body(EVERYTHING, all=True), kit.answer("objects", kit.AUGUST, events=1780, objects=3))
    cut = run("configuration_changes", {"period": kit.LAST_MONTH}).answer
    # two of NG's three objects were read, so a split of them is no split of NG's count
    assert "by_platform" not in cut.summary
    assert (cut.summary["count"], cut.summary["rows_read"]) == (3, 2)
