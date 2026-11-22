"""Storage devices: what NG tracks is read from the tracker, what it does not track is said, never as no change."""

from __future__ import annotations

from pyxbotagent.core.period import parse_period, window_of
from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.testing.ng_rows import root_parent

ITEMS = "architecture/items"
LAST_30_DAYS = {"kind": "rolling", "rolling": "lastDay", "count": 30}
THIS_MONTH = {"kind": "calendar", "calendar": "this_month"}
DEVICES = [("ocs-01", "array-01", "oceanstor"), ("ocs-02", "array-02", "oceanstor"), ("3par-01", "array-03", "3par")]
CAPACITY = [{"property": "capacity_total", "property_label": "Total capacity"}]


def _device(item_id: str, name: str, platform: str) -> dict:
    return {"item_id": item_id, "label": name, "root_parent": None, "class": "storage", "hw_type": platform,
            "subsystem": "device", "class_label": "Storage", "subsystem_label": "Device",
            "hw_type_label": "Huawei OceanStor" if platform == "oceanstor" else "3PAR",
            "ui_path": f"/storage/{platform}/device?item_id={item_id}", "deleted": False}


def _page(kit, view, items, *, events, objects, tracked, untracked, scope_objects, not_tracked=()):
    page = kit.answer(view, items, events=events, objects=objects, scope_objects=scope_objects)
    history = kit.history(gaps=(), untracked=untracked, tracked=False, not_tracked=not_tracked)
    if tracked:
        history["tracked"] = [{"hw_type": "oceanstor", "subsystem": "device", "properties": CAPACITY}]
    page["data"]["history"] = history
    return page


def _window(clock, ctx, period):
    return window_of(parse_period(period), timezone=ctx.timezone, now_ms=clock())


def _held(store, ctx, item_id: str, name: str, platform: str) -> str:
    ref = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=item_id, class_="storage", platform=platform,
                    kind="device", name=name, verified_by="search", verified_at=0, status="determined",
                    candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase=name))
    store.put_object_ref(ctx, ref)
    return ref.ref


def test_what_changed_on_one_device_over_the_last_30_days_is_each_change_with_its_values(estate, run, kit, store,
                                                                                         ctx, clock):
    ref = _held(store, ctx, "ocs-01", "array-01", "oceanstor")
    window = _window(clock, ctx, LAST_30_DAYS)
    change = {**_device("ocs-01", "array-01", "oceanstor"), "event_id": "ev-1", "event_kind": "property_changed",
              "property": "capacity_total", "property_label": "Total capacity", "unit": "bytes",
              "old_value": "1099511627776", "new_value": "2199023255552", "old_display": "1.1 TB",
              "new_display": "2.2 TB", "detected_at": "2026-09-20T08:00:00.000000Z", "via_os_agent": False}
    estate.answers({"item_ids": ["ocs-01"], "start": window.from_, "end": window.to, "view": "events",
                    "limit": 1000},
                   _page(kit, "events", [change], events=1, objects=1, tracked=True, untracked=(), scope_objects=1))

    outcome = run("configuration_changes", {"subject": {"object_ref": ref}, "period": LAST_30_DAYS,
                                            "view": "events"}, sentence="what changed on array-01 in the last 30 days?")

    assert outcome.ok, outcome.refusal
    [row] = outcome.answer.rows
    assert (row["object_ref"], row["property"], row["old"], row["new"]) == (ref, "Total capacity", "1.1 TB", "2.2 TB")
    assert outcome.answer.summary["count"] == 1


def test_did_the_version_change_on_a_device_whose_kind_ng_does_not_track_is_refused_to_the_person(estate, run, kit,
                                                                                                  store, ctx, clock):
    ref = _held(store, ctx, "3par-01", "array-03", "3par")
    window = _window(clock, ctx, THIS_MONTH)
    estate.answers({"item_ids": ["3par-01"], "start": window.from_, "end": window.to, "properties": ["version"],
                    "view": "objects", "limit": 1000},
                   _page(kit, "objects", [], events=0, objects=0, tracked=False, untracked=(("3par", "device"),),
                         scope_objects=1, not_tracked=("version",)))

    outcome = run("configuration_changes", {"subject": {"object_ref": ref}, "period": THIS_MONTH,
                                            "properties": ["version"]},
                  sentence="did the version of array-03 change this month?")

    assert outcome.refusal is not None and outcome.refusal.code == "unsupported"
    assert outcome.refusal.message == "NG does not track configuration changes of 3PAR Devices, so it has no " \
                                      "history of them."


def test_counterexample_a_property_a_tracked_kind_does_not_track_names_the_ones_it_does(estate, run, kit, store, ctx,
                                                                                        clock):
    ref = _held(store, ctx, "ocs-02", "array-02", "oceanstor")
    window = _window(clock, ctx, THIS_MONTH)
    estate.answers({"item_ids": ["ocs-02"], "start": window.from_, "end": window.to, "properties": ["version"],
                    "view": "objects", "limit": 1000},
                   _page(kit, "objects", [], events=0, objects=0, tracked=True, untracked=(), scope_objects=1,
                         not_tracked=("version",)))

    outcome = run("configuration_changes", {"subject": {"object_ref": ref}, "period": THIS_MONTH,
                                            "properties": ["version"]},
                  sentence="did the version of array-02 change this month?")

    assert outcome.refusal is not None and outcome.refusal.code == "unknown_measure"
    assert outcome.refusal.detail["tracked"] == ["Total capacity"]


def _listing(fake_ng) -> None:
    rows = [{"item_id": item_id, "label": name, "hw_type": platform, "class": "storage", "subsystem": "device",
             **root_parent()} for item_id, name, platform in DEVICES]
    fake_ng.add("POST", ITEMS, body={"subject": {"class": "storage", "subsystem": "device"}, "page": 1,
                                     "limit": 1000},
                response={"count": len(rows), "page": 1, "limit": 1000, "items": rows})


def _devices_read(run, fake_ng, sentence):
    _listing(fake_ng)
    listed = run("list_objects", {"scope": {"class": "storage", "kind": "device"}}, sentence=sentence)
    return run("configuration_changes", {"subject": {"selection_ref": listed.answer.refs_out.selection_ref},
                                         "period": LAST_30_DAYS}, sentence=sentence)


def test_a_listed_set_is_read_from_the_tracker_and_the_kinds_ng_does_not_track_are_said(estate, run, fake_ng, kit,
                                                                                        clock, ctx):
    window = _window(clock, ctx, LAST_30_DAYS)
    changed = {**_device("ocs-01", "array-01", "oceanstor"), "events": 2, "property_changes": 2,
               "created_events": 0, "deleted_events": 0, "properties": [{**CAPACITY[0], "changes": 2}],
               "first_detected_at": "2026-09-10T08:00:00.000000Z", "last_detected_at": "2026-09-20T08:00:00.000000Z"}
    estate.answers({"item_ids": [one[0] for one in DEVICES], "start": window.from_, "end": window.to,
                    "view": "objects", "limit": 1000},
                   _page(kit, "objects", [changed], events=2, objects=1, tracked=True,
                         untracked=(("3par", "device"),), scope_objects=3))

    outcome = _devices_read(run, fake_ng, "list the storage devices whose configuration changed in the last 30 days")

    assert outcome.ok, outcome.refusal
    answer = outcome.answer
    assert [(row["name"], row["changes"], row["what_changed"]) for row in answer.rows] == [
        ("array-01", 2, "Total capacity (2)")]
    assert answer.summary["count"] == 1
    # the device whose kind NG does not track is said, so its missing row is never read as no change
    assert "NG does not track configuration changes of 3PAR Devices." in answer.summary["set_note"]


def test_tracked_devices_without_a_record_are_said_as_none_recorded(estate, run, fake_ng, kit, clock, ctx):
    window = _window(clock, ctx, LAST_30_DAYS)
    estate.answers({"item_ids": [one[0] for one in DEVICES], "start": window.from_, "end": window.to,
                    "view": "objects", "limit": 1000},
                   _page(kit, "objects", [], events=0, objects=0, tracked=True, untracked=(("3par", "device"),),
                         scope_objects=3))

    answer = _devices_read(run, fake_ng, "list the storage devices whose configuration changed in the last 30 "
                                         "days").answer

    assert answer.empty.statement.startswith("NG's Change Tracker recorded no configuration change for these "
                                             "objects in the last 30 days")
    assert answer.empty.reason == "NG does not track configuration changes of 3PAR Devices."
    assert "nothing changed" in answer.empty.does_not_mean


def test_counterexample_a_set_of_kinds_ng_does_not_track_is_refused_to_the_person(estate, run, fake_ng, kit, clock,
                                                                                  ctx):
    window = _window(clock, ctx, LAST_30_DAYS)
    estate.answers({"item_ids": [one[0] for one in DEVICES], "start": window.from_, "end": window.to,
                    "view": "objects", "limit": 1000},
                   _page(kit, "objects", [], events=0, objects=0, tracked=False,
                         untracked=(("oceanstor", "device"), ("3par", "device")), scope_objects=3))

    outcome = _devices_read(run, fake_ng, "list the storage devices whose configuration changed in the last 30 days")

    assert outcome.refusal is not None and outcome.refusal.code == "unsupported"
    assert outcome.refusal.message == ("NG does not track configuration changes of Huawei OceanStor Devices, 3PAR "
                                       "Devices, so it has no history of them.")
