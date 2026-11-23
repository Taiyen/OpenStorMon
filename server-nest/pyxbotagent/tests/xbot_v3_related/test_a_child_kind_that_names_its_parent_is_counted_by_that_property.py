"""A kind NG relates to none of the parents may still name its parent in a property of its own (an OceanStor
snapshot keeps its source volume): the refusal lists the kind's properties and offers the count per that property;
a kind with no property naming the parent's kind gets the refusal as before."""

from __future__ import annotations

from .relworld import RelWorld

STORAGE = {"oceanstor": "Huawei OceanStor"}
KINDS = {("oceanstor", "device"): "Storage", ("oceanstor", "volume"): "Volume", ("oceanstor", "snapshot"): "Snapshot"}
VOLUMES = {"parent": {"scope": {"platform": "oceanstor", "kind": "volume"}}, "child_kind": "snapshot",
           "statistic": "count"}


def _array(*snapshot_props: tuple[str, str]) -> RelWorld:
    world = RelWorld(STORAGE, KINDS)
    for key, label in snapshot_props:
        world.prop("oceanstor", "snapshot", key, label, type_="text")
    world.obj("array", "SIM - oceanstor", "oceanstor", "device", "storage")
    volumes = [world.obj(f"vol-{n}", f"vol-{n}", "oceanstor", "volume", "storage", parent="array") for n in (1, 2)]
    snaps = [world.obj(f"snap-{n}", f"snap-{n}", "oceanstor", "snapshot", "storage", parent="array",
                       values={"source_volume": "vol-1"}) for n in (1, 2, 3)]
    world.relate("array", *volumes, *snaps)
    return world


def test_snapshots_that_name_their_volume_are_offered_the_count_per_that_property(related):
    outcome = related(_array(("source_volume", "Source Volume"), ("snapshot_time", "Created")), VOLUMES,
                      sentence="which volume has the most snapshots")
    refusal = outcome.refusal
    assert refusal is not None and refusal.code == "unsupported", outcome.to_json()
    assert refusal.detail["suggested_call"] == {"tool": "aggregate_objects", "arguments": {
        "operation": "count", "scope": {"platform": "oceanstor", "kind": "snapshot"},
        "group_by": {"key": "source_volume"}}}
    assert [one["key"] for one in refusal.detail["child_properties"]] == ["source_volume", "snapshot_time"]
    assert "Source Volume (source_volume)" in refusal.detail["next_step"]


def test_counterexample_a_kind_with_no_property_naming_the_parent_is_refused_as_before(related):
    outcome = related(_array(("snapshot_time", "Created")), VOLUMES, sentence="which volume has the most snapshots")
    refusal = outcome.refusal
    assert refusal is not None and refusal.code == "unsupported", outcome.to_json()
    assert "suggested_call" not in refusal.detail
    assert refusal.detail["why"] == "kind_related_to_none"
