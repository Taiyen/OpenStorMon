"""configuration_changes reads the Change Tracker with the caller's rights and says what NG's records miss."""

from __future__ import annotations

import pytest

SENTENCE = "show me all vm with configuration changes during last calendar month"
VMS = {"scope": {"kind": "vm"}}
EVERY_VM = {"subsystem": "vm"}


def _changes(run, args, sentence=SENTENCE):
    return run("configuration_changes", args, sentence=sentence)


def test_last_month_is_the_previous_calendar_month_in_the_persons_zone(estate, run, kit):
    estate.answers(kit.body(EVERY_VM), kit.answer("objects", kit.AUGUST, events=1780, objects=3))

    outcome = _changes(run, {"subject": VMS, "period": kit.LAST_MONTH})

    assert outcome.ok, outcome.refusal
    [asked] = estate.asked()
    # Aug 1 00:00 to Sep 1 00:00 in Europe/Prague, the end left out
    assert (asked["start"], asked["end"]) == (kit.AUG_FROM, kit.AUG_TO)
    window = outcome.answer.window
    assert (window.kind, window.label, window.timezone) == ("calendar", "last calendar month", "Europe/Prague")


def test_counterexample_the_last_30_days_are_not_what_last_month_means(estate, run, kit):
    outcome = _changes(run, {"subject": VMS, "period": {"kind": "rolling", "rolling": "lastMonth"}})

    assert outcome.refusal is not None and outcome.refusal.code == "period_mismatch"
    assert estate.asked() == []


def test_one_row_per_changed_object_with_objects_and_changes_counted_apart(estate, run, kit):
    estate.answers(kit.body(EVERY_VM), kit.answer("objects", kit.AUGUST, events=1780, objects=3))

    answer = _changes(run, {"subject": VMS, "period": kit.LAST_MONTH}).answer

    assert (answer.summary["count"], answer.summary["objects"], answer.summary["events"]) == (3, 3, 1780)
    assert answer.extras == {"view": "objects", "objects": 3, "events": 1780, "rows_read": 3}
    assert [(row["name"], row["changes"]) for row in answer.rows] == [
        ("lnx-app-029", 907), ("lnx-app-006", 870), ("old-vm-777", 3)]
    assert answer.rows[0]["what_changed"] == "Memory (254), vCPU (207), Power State (36), object created"
    assert answer.page.whole_selection_in_this_answer


def test_a_deleted_object_keeps_its_history_and_name_but_no_ref_and_no_page(estate, run, kit, store, ctx):
    estate.answers(kit.body(EVERY_VM), kit.answer("objects", kit.AUGUST, events=1780, objects=3))

    answer = _changes(run, {"subject": VMS, "period": kit.LAST_MONTH}).answer

    gone = answer.rows[2]
    assert gone["name"] == "old-vm-777" and gone["deleted"] == "deleted in NG" and "object_ref" not in gone
    assert [one.name for one in answer.refs_out.object_refs] == ["lnx-app-029", "lnx-app-006"]
    stored = store.read_result_data(ctx, answer.refs_out.result_ref)["rows"]
    assert stored[2]["ui_path"] is None and stored[0]["ui_path"] == "/virtualization/vmware/vm?item_id=5000-029"


def test_each_change_with_the_old_and_new_value_as_ng_shows_them_and_the_stored_ones_kept(estate, run, kit, store,
                                                                                            ctx):
    ref_row = kit.event("5000-029", "lnx-app-029", at="2026-08-31T21:58:09.628123Z")
    agent_row = kit.event("5000-029", "lnx-app-029", at="2026-08-31T21:58:09.628122Z", label="Agent version",
                          old="7.1", new="7.2", old_display="7.1", new_display="7.2", via_os_agent=True)
    created = kit.event("5000-006", "lnx-app-006", at="2026-08-10T11:05:05.812000Z", kind="item_created")
    estate.answers(kit.body(EVERY_VM, view="events"),
                   kit.answer("events", [ref_row, agent_row, created], events=3, objects=2))

    answer = _changes(run, {"subject": VMS, "period": kit.LAST_MONTH, "view": "events"}).answer

    first, agent, made = answer.rows
    assert (first["change"], first["property"], first["old"], first["new"]) == ("changed", "Memory", "4 GB", "8 GB")
    assert agent["recorded_by"] == "its OS agent"
    assert (made["change"], made["property"], made["old"], made["new"]) == ("object created", None, None, None)
    assert "old_raw" not in first and "event_id" not in first
    stored = store.read_result_data(ctx, answer.refs_out.result_ref)["rows"][0]
    # the database's own precision and value are kept for a check, beside what a person reads
    assert (stored["old_raw"], stored["new_raw"], stored["detected_at"]) == (
        "4294967296", "8589934592", "2026-08-31T21:58:09.628123Z")
    assert (answer.summary["count"], answer.summary["objects"]) == (3, 2)


def test_every_page_of_objects_is_read_and_the_totals_are_ngs(estate, run, kit):
    first, second = kit.AUGUST[:2], kit.AUGUST[2:]
    estate.answers(kit.body(EVERY_VM), kit.answer("objects", first, events=1780, objects=3, next_cursor="c-2"))
    estate.answers(kit.body(EVERY_VM, cursor="c-2"), kit.answer("objects", second, events=1780, objects=3))

    answer = _changes(run, {"subject": VMS, "period": kit.LAST_MONTH}).answer

    assert [row["name"] for row in answer.rows] == ["lnx-app-029", "lnx-app-006", "old-vm-777"]
    assert answer.summary["count"] == 3 and "rows_read" not in answer.summary
    assert [one.get("cursor") for one in estate.asked()] == [None, "c-2"]


def test_changes_beyond_what_one_read_holds_are_said_as_the_first_of_ngs_total(estate, run, kit, monkeypatch):
    from pyxbotagent.tools import changes

    monkeypatch.setattr(changes, "MAX_EVENTS", 2)
    rows = [kit.event("5000-029", "lnx-app-029", at=f"2026-08-31T21:5{n}:09.628000Z") for n in (8, 7)]
    estate.answers(kit.body(EVERY_VM, view="events"),
                   kit.answer("events", rows, events=98435, objects=113, next_cursor="c-2"))

    outcome = _changes(run, {"subject": VMS, "period": kit.LAST_MONTH, "view": "events"})

    answer = outcome.answer
    assert (answer.summary["count"], answer.summary["rows_read"]) == (98435, 2)
    assert "NG recorded 98435 configuration changes here; the first 2 were read (newest change first)." in answer.notes
    assert len(estate.asked()) == 1


def test_a_scope_on_named_platforms_is_one_read_per_platform_counted_together(estate, run, kit):
    estate.answers(kit.body({"subsystem": "vm", "hw_type": "vmware"}),
                   kit.answer("objects", kit.AUGUST[:2], events=1777, objects=2, untracked=()))
    estate.answers(kit.body({"subsystem": "vm", "hw_type": "nutanix"}),
                   kit.answer("objects", [], events=0, objects=0, untracked=(("nutanix", "vm"),), tracked=False))

    answer = _changes(run, {"subject": {"scope": {"kind": "vm", "platforms": ["vmware", "nutanix"]}},
                            "period": kit.LAST_MONTH}).answer

    assert (answer.summary["count"], answer.summary["events"]) == (2, 1777)
    assert "NG does not track configuration changes of Nutanix VMs." in answer.summary["set_note"]


@pytest.mark.parametrize("subject, sent", [
    (None, {"all": True}),
    ({"scope": {"class": "virtualization"}}, {"subject": {"class": "virtualization"}}),
])
def test_everything_and_a_whole_area_are_named_to_ng_never_listed_first(estate, run, kit, subject, sent):
    named = kit.body(None) | sent
    estate.answers(named, kit.answer("objects", kit.AUGUST, events=1780, objects=3))

    outcome = _changes(run, {"subject": subject, "period": kit.LAST_MONTH})

    assert outcome.ok, outcome.refusal
    assert estate.asked() == [named]


def test_named_objects_are_read_by_their_ids(estate, run, kit, store, ctx):
    from pyxbotagent.core.refs import ObjectRef, Origin

    ref = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id="5000-029", class_="virtualization", platform="vmware",
                    kind="vm", name="lnx-app-029", verified_by="search", verified_at=0, status="determined",
                    candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase="lnx-app-029"))
    store.put_object_ref(ctx, ref)
    named = kit.body(None, view="events") | {"item_ids": ["5000-029"]}
    estate.answers(named, kit.answer("events", [kit.event("5000-029", "lnx-app-029", at="2026-08-31T21:58:09Z")],
                                     events=1, objects=1))

    answer = _changes(run, {"subject": {"object_ref": ref.ref}, "period": kit.LAST_MONTH, "view": "events"},
                      sentence="what changed on lnx-app-029 last calendar month").answer

    assert answer.rows[0]["object_ref"] == ref.ref and estate.asked() == [named]


def test_no_change_recorded_is_said_with_how_far_ngs_records_reach(estate, run, kit):
    estate.answers(kit.body(EVERY_VM), kit.answer("objects", [], events=0, objects=0, untracked=()))

    answer = _changes(run, {"subject": VMS, "period": kit.LAST_MONTH}).answer

    empty = answer.empty
    assert empty.statement.startswith("NG's Change Tracker recorded no configuration change for these objects last "
                                      "calendar month (Aug 1 00:00 - Sep 1 00:00")
    assert "nothing changed" in empty.does_not_mean
    assert empty.reason == "NG's change records begin at Aug 24 16:09; nothing before that is covered."
    assert empty.source == "backend"


def test_counterexample_a_window_ngs_records_cover_says_no_gap(estate, run, kit):
    estate.answers(kit.body(EVERY_VM), kit.answer("objects", [], events=0, objects=0, untracked=(), gaps=()))

    answer = _changes(run, {"subject": VMS, "period": kit.LAST_MONTH}).answer

    assert answer.empty.reason is None and answer.empty.source == "tool"
    assert answer.summary["set_note"].startswith("A change is timed when NG recorded it")


def test_a_retention_shorter_than_the_window_and_objects_the_user_cannot_rate_are_said(estate, run, kit):
    estate.answers(kit.body(EVERY_VM), kit.answer("objects", kit.AUGUST[:2], events=1777, objects=2, untracked=(),
                                                  gaps=("past_retention",), retention=30,
                                                  deleted_objects="not_rated"))

    note = _changes(run, {"subject": VMS, "period": kit.LAST_MONTH}).answer.summary["set_note"]

    # the setting says what NG removes, not that the removal ran
    assert "NG is set to keep change records for 30 days, so older ones may be gone." in note
    assert "Objects deleted from NG are not included for this user." in note


def test_kinds_ng_does_not_track_are_refused_never_said_as_no_change(estate, run, kit):
    estate.answers(kit.body({"subsystem": "vm", "hw_type": "nutanix"}),
                   kit.answer("objects", [], events=0, objects=0, gaps=(), untracked=(("nutanix", "vm"),),
                              tracked=False, scope_objects=30))

    outcome = _changes(run, {"subject": {"scope": {"kind": "vm", "platform": "nutanix"}}, "period": kit.LAST_MONTH})

    assert outcome.refusal is not None and outcome.refusal.code == "unsupported"
    assert outcome.refusal.message == ("NG does not track configuration changes of Nutanix VMs, so it has no history "
                                       "of them.")


def test_an_ng_without_the_door_cannot_answer_and_says_so(estate, run, kit):
    estate.answers(kit.body(EVERY_VM), error={"status": 404,
                                              "body": "Cannot POST /api/public/v1/configuration/changes"})

    outcome = _changes(run, {"subject": VMS, "period": kit.LAST_MONTH})

    assert outcome.refusal is not None and outcome.refusal.code == "unsupported"
    assert "Change Tracker" in outcome.refusal.message


def test_a_property_asked_by_ngs_label_is_read_by_its_key(estate, run, kit):
    estate.answers(kit.body(EVERY_VM, properties=["Memory"]),
                   kit.answer("objects", [], events=0, objects=0, untracked=(), not_tracked=("Memory",)))
    estate.answers(kit.body(EVERY_VM, properties=["memory"]),
                   kit.answer("objects", kit.AUGUST[:2], events=498, objects=2, untracked=()))

    answer = _changes(run, {"subject": VMS, "period": kit.LAST_MONTH, "properties": ["Memory"]}).answer

    assert answer.summary["count"] == 2 and answer.summary["properties_asked"] == ["memory"]
    assert [one.get("properties") for one in estate.asked()] == [["Memory"], ["memory"]]


def test_a_property_ng_does_not_track_is_refused_with_the_ones_it_does(estate, run, kit):
    estate.answers(kit.body(EVERY_VM, properties=["os"]),
                   kit.answer("objects", [], events=0, objects=0, untracked=(), not_tracked=("os",)))

    outcome = _changes(run, {"subject": VMS, "period": kit.LAST_MONTH, "properties": ["os"]})

    assert outcome.refusal is not None and outcome.refusal.code == "unknown_measure"
    assert outcome.refusal.detail["tracked"] == ["Memory", "Power State", "vCPU"]


def test_right_now_holds_no_change(estate, run, kit):
    outcome = _changes(run, {"subject": VMS, "period": {"kind": "latest"}}, sentence="which vms changed right now")

    assert outcome.refusal is not None and outcome.refusal.code == "unsupported" and estate.asked() == []


def test_a_malformed_subject_is_refused_by_the_signature(estate, run, kit):
    outcome = _changes(run, {"subject": {"scope": {"kind": "vm", "flavour": "x"}}, "period": kit.LAST_MONTH})

    assert outcome.refusal is not None and outcome.refusal.code == "malformed_request" and estate.asked() == []


def test_a_later_read_of_the_table_checks_only_the_objects_ng_still_holds(estate, run, kit, store, ctx, fake_ng,
                                                                           clock):
    from pyxbotagent.store.access import CONFIGURATION_PATH, check_result_access

    estate.answers(kit.body(EVERY_VM), kit.answer("objects", kit.AUGUST, events=1780, objects=3))
    # NG refuses a check that names an object it no longer holds, as it refuses any id it does not show
    fake_ng.add("POST", CONFIGURATION_PATH, body={"uuids": ["5000-029", "5000-006", "5000-777"], "typed": True,
                                                  "properties": []}, error={"status": 403, "body": "Item not visible"})
    fake_ng.add("POST", CONFIGURATION_PATH, body={"uuids": ["5000-029", "5000-006"], "typed": True, "properties": []},
                response=[])
    ref = _changes(run, {"subject": VMS, "period": kit.LAST_MONTH}).answer.refs_out.result_ref

    read = check_result_access(store, ctx, fake_ng, ref, now_ms=clock())

    assert read.outcome == "data_present" and read.item_ids == ["5000-029", "5000-006"]
    assert [row["name"] for row in read.data["rows"]] == ["lnx-app-029", "lnx-app-006", "old-vm-777"]
