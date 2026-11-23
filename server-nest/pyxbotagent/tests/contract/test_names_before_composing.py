from __future__ import annotations

import dataclasses

import pytest

from pyxbotagent.compose.display import DisplayNames, grains_in, names_from
from pyxbotagent.core.refs import Subject


def test_names_hold_what_ng_lists_and_the_kinds_of_this_conversation(world, kit):
    world.obj("app01", "vm-1")
    world.obj("pool-a", "p-1", platform="3par", kind="pool", class_="storage")
    world.result("list_objects", [], subject=Subject(scope={"platform": "sanbrcd", "kind": "port"}))
    metadata = kit.FakeMetadata()
    names = names_from(metadata, grains_in(world.store, world.ctx),
                       rows=[{"item_id": "vm-1", "ui_path": "/virtualization/vmware/vm?item_id=vm-1"},
                             {"item_id": "x-1", "ui_path": "https://elsewhere.invalid/x"}])
    assert sorted(metadata.asked) == [("3par", "pool"), ("sanbrcd", "port"), ("vmware", "vm")]
    assert names.class_label("virtualization") == "Server" and names.platform_label("3par") == "HPE 3PAR"
    assert names.kind_label("vmware", "vm") == "VM" and names.kind_label("sanbrcd", "port") == "Port"
    assert names.class_of("sanbrcd") == "san"
    # only a path inside NG is a page path
    assert names.path_of("vm-1") == "/virtualization/vmware/vm?item_id=vm-1" and names.path_of("x-1") is None
    assert names.kind_label("vmware", "esxi") is None
    with pytest.raises(dataclasses.FrozenInstanceError):
        names.platforms = {}  # type: ignore[misc]


def test_without_metadata_only_what_rows_say_is_kept():
    names = names_from(None, [("vmware", "vm")], rows=[{"item_id": "vm-1", "ui_path": "/a/b/c?item_id=vm-1"}])
    assert names == DisplayNames(paths={"vm-1": "/a/b/c?item_id=vm-1"})


def test_the_composer_asks_ng_nothing_even_for_a_label_it_lacks(world, kit):
    app = world.obj("app01", "vm-1", platform="nutanix")
    cpu = world.metric(platform="nutanix")
    window = world.window()
    result = world.result("read_metrics", {"rows": [{"item_id": "vm-1", "object_ref": app.ref, "name": "app01",
                                                     "platform": "nutanix", "kind": "vm", "value": 3.0}]},
                          window=window, values_mode="avg", rows=1,
                          subject=Subject(object_refs=[app.ref], measure_refs=[cpu.ref]))
    message = world.compose({"kind": "value", "subject": {"object_refs": [app.ref], "selection_ref": None},
                             "result_refs": [result.ref], "measure_ref": cpu.ref, "row": {"object_ref": app.ref}},
                            names=DisplayNames())
    assert world.ng.calls == []
    drawn = message["blocks"][0]["config"]["subject"]
    assert drawn["platform_label"] is None and drawn["kind_label"] is None and drawn["platform"] == "nutanix"
