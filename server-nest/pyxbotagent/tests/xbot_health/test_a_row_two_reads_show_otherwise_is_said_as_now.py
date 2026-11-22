"""Reads of one condition at two moments: each row is said as the fresher read shows it, the earlier as a change."""

from __future__ import annotations

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.core.refs import GrainCount, Order, Recipe, Selection, SelectionOrigin
from pyxbotagent.tools import identity, sets, state

TEN_MINUTES = 600_000
CRITICAL = "Critical health is XorMon's health state error."


def _texts(message):
    return [block["config"]["markdown"] for block in message["blocks"] if block["type"] == "text"]


def _everything_said(message):
    return " ".join([claim["text"] for claim in message["claims"]]
                    + [block["fallback_text"] for block in message["blocks"]])


def _badges(message):
    return [badge["text"] for block in message["blocks"] for badge in block["badges"]]


def _two_moments(fake_ng, lab):
    s = lab.status
    fake_ng.add("GET", "global_status", response=[s("a1", "arr-1", "error", platform="netapp", kind="device",
                                                    note="disk failed"),
                                                  s("a2", "arr-2", "ok", platform="netapp", kind="device")])
    fake_ng.add("GET", "global_status", response=[s("a1", "arr-1", "ok", platform="netapp", kind="device"),
                                                  s("a2", "arr-2", "ok", platform="netapp", kind="device")])


@pytest.mark.parametrize("older_first", [True, False])
def test_an_older_and_a_fresh_read_of_one_condition_say_the_row_as_now_and_the_earlier_state_as_a_change(
        run, compose, fake_ng, lab, clock, older_first, collection_ok):
    _two_moments(fake_ng, lab)
    collection_ok()
    older = run("health", {"severity": "critical"}).answer
    clock.advance(TEN_MINUTES)
    collection_ok()
    fresh = run("health", {"severity": "critical"}).answer
    assert [row["state"] for row in older.rows] == ["error"] and fresh.rows == []
    drafts = [{"kind": "count", "result_refs": [older.refs_out.result_ref]},
              {"kind": "absence", "result_refs": [fresh.refs_out.result_ref]}]
    message = compose(*(drafts if older_first else drafts[::-1]))
    texts = _texts(message)
    print(texts)  # shown when a test fails
    assert [block["type"] for block in message["blocks"]] == ["text", "table"]
    assert texts[0].startswith("No device has health error.")
    assert "Since XorMon's Health status page was read at" in texts[0]
    assert texts[0].endswith("arr-1 went from health error to health ok.")
    # the earlier verdict is said nowhere as a state of now, not even in a claim or a fallback text
    assert "arr-1 (health error)" not in _everything_said(message)
    assert "1 device is in error" not in _everything_said(message)


def test_a_row_only_the_older_read_holds_stays_and_a_row_the_fresher_read_holds_is_said_as_it_is_now(
        run, compose, fake_ng, lab, store, ctx, clock):
    s = lab.status
    fake_ng.add("GET", "global_status", response=[
        s("a1", "arr-1", "error", platform="netapp", kind="device", note="disk failed"),
        s("a2", "arr-2", "ok", platform="netapp", kind="device"),
        s("a3", "arr-3", "error", platform="netapp", kind="device", note="controller down")])
    fake_ng.add("GET", "global_status", response=[
        s("a1", "arr-1", "ok", platform="netapp", kind="device"),
        s("a2", "arr-2", "ok", platform="netapp", kind="device"),
        s("a3", "arr-3", "error", platform="netapp", kind="device", note="controller down")])
    now = clock()
    older = run("health", {"subject": {"selection_ref": _held(store, ctx, now, ["a1", "a2", "a3"])},
                           "severity": "critical"}).answer
    clock.advance(TEN_MINUTES)
    fresh = run("health", {"subject": {"selection_ref": _held(store, ctx, now, ["a1"])},
                           "severity": "critical"}).answer
    message = compose({"kind": "count", "result_refs": [older.refs_out.result_ref]},
                      {"kind": "count", "result_refs": [fresh.refs_out.result_ref]})
    texts = _texts(message)
    print(texts)  # shown when a test fails
    assert len(texts) == 1 and texts[0].startswith("1 device has health error: arr-3")
    assert "XorMon watches 3 of the 3 objects asked" in texts[0]
    assert texts[0].endswith("arr-1 went from health error to health ok.")
    assert "arr-1 (health error)" not in _everything_said(message)
    [table] = [block for block in message["blocks"] if block["type"] == "table"]
    errors = [column["key"] for column in table["config"]["columns"]].index("error")
    assert table["config"]["rows_inline"][-1][errors] == 1


def test_a_device_that_turned_to_error_since_the_estate_was_read_is_in_the_verdict_of_its_class(
        turn, world, lab40_held, fake_ng):
    world.registry.tool("health")(state.health)
    world.registry.tool("read_result")(sets.read_result)
    world.registry.tool("devices")(identity.devices)
    turned = next(row for row in lab40_held.global_status if row["class"] == "Server" and row["status"] == "ok"
                  and not row["ignored"])
    later = [{**row, "status": "error", "note": "host not responding"} if row is turned else row
             for row in lab40_held.global_status]
    lab40_held.record()
    lab40_held.record(status=later)
    message, _model = turn("Is anything critical now?", [
        tool_calls(("health", {"severity": "critical"})),
        tool_calls(("health", {"subject": {"scope": {"class": "virtualization"}}, "severity": "critical"})),
        tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": ["r_1"]},
                                                  {"kind": "count", "result_refs": ["r_2"]}],
                                       "asked": [{"form": "yes_no", "about": []}], "language": "en"}))],
        now_ms=lab40_held.recorded_at)
    texts = _texts(message)
    print(texts)  # shown when a test fails
    assert [block["type"] for block in message["blocks"]] == ["text", "table"]
    # the device XorMon lost the connection to is unknown, not in error: the one that turned is
    assert texts[0].startswith(f"Yes, 1 device has health error: {turned['label']}")
    assert f"{turned['label']} went from health ok to health error" in texts[0]
    assert f"{turned['label']} health ok" not in _everything_said(message)
    assert texts[0].count("XorMon has failed to collect data from hmc-alias") == 1


def test_the_meaning_of_critical_survives_the_merge(run, compose, fake_ng, lab):
    s = lab.status
    fake_ng.add("GET", "global_status", response=[s("a1", "arr-1", "error", platform="netapp", kind="device"),
                                                  s("a2", "arr-2", "ok", platform="netapp", kind="device")])
    first = run("health", {"severity": "error"}).answer
    second = run("health", {"severity": "critical"}).answer
    message = compose({"kind": "count", "result_refs": [first.refs_out.result_ref]},
                      {"kind": "count", "result_refs": [second.refs_out.result_ref]})
    print(_badges(message))  # shown when a test fails
    assert _badges(message).count(CRITICAL) == 1


def test_the_meaning_of_critical_is_kept_when_the_read_that_carried_it_is_older(run, compose, fake_ng, lab, clock):
    _two_moments(fake_ng, lab)
    older = run("health", {"severity": "critical"}).answer
    clock.advance(TEN_MINUTES)
    fresh = run("health", {"severity": "error"}).answer
    message = compose({"kind": "count", "result_refs": [fresh.refs_out.result_ref]},
                      {"kind": "count", "result_refs": [older.refs_out.result_ref]})
    assert _badges(message).count(CRITICAL) == 1


def test_counterexample_two_reads_of_one_moment_are_one_verdict_with_no_change_said(run, compose, fake_ng, lab,
                                                                                    clock):
    s = lab.status
    fake_ng.add("GET", "global_status", response=[s("a1", "arr-1", "error", platform="netapp", kind="device"),
                                                  s("a2", "arr-2", "ok", platform="netapp", kind="device")])
    first = run("health", {"severity": "critical"}).answer
    clock.advance(TEN_MINUTES)
    second = run("health", {"severity": "critical"}).answer
    message = compose({"kind": "count", "result_refs": [first.refs_out.result_ref]},
                      {"kind": "count", "result_refs": [second.refs_out.result_ref]})
    texts = _texts(message)
    assert len(texts) == 1 and texts[0].count("1 device has health error: arr-1") == 1
    assert "Since" not in texts[0] and "went from" not in _everything_said(message)


def _held(store, ctx, now, ids):
    held = Selection(ref=store.allocate_ref(ctx, "s"), recipe=Recipe(tool="list_objects", args={"ids": ids}),
                     item_ids=ids, grains=[GrainCount(platform="netapp", kind="device", count=len(ids))],
                     order=Order(label="as listed"), complete=True, total_count=len(ids),
                     origin=SelectionOrigin(turn_seq=1, operation="tool"), created_at=now)
    store.put_selection(ctx, held)
    return held.ref


def test_held_sets_with_different_members_without_a_row_say_them_in_one_line(run, compose, fake_ng, lab, store,
                                                                             ctx, clock):
    now = clock()
    s = lab.status
    fake_ng.add("GET", "global_status", response=[s("a1", "arr-1", "ok", platform="netapp", kind="device"),
                                                  s("a2", "arr-2", "ok", platform="netapp", kind="device")])
    first = run("health", {"subject": {"selection_ref": _held(store, ctx, now, ["a1", "a2", "a4"])}}).answer
    second = run("health", {"subject": {"selection_ref": _held(store, ctx, now, ["a2", "a5"])}}).answer
    message = compose({"kind": "count", "result_refs": [first.refs_out.result_ref]},
                      {"kind": "count", "result_refs": [second.refs_out.result_ref]})
    texts = _texts(message)
    print(texts)  # shown when a test fails
    assert len(texts) == 1 and "XorMon watches 2 of the 2 objects asked" in texts[0]
    assert texts[0].count("shows no row for") == 1
    assert "XorMon's Health status page shows no row for 2 of the objects asked" in texts[0]


def test_counterexample_held_sets_that_share_no_device_are_two_verdicts(run, compose, fake_ng, lab, store, ctx,
                                                                        clock, collection_ok):
    now = clock()
    s = lab.status
    fake_ng.add("GET", "global_status", response=[s("a1", "arr-1", "error", platform="netapp", kind="device"),
                                                  s("a2", "arr-2", "ok", platform="netapp", kind="device")])
    collection_ok("a1")
    collection_ok("a2")
    first = run("health", {"subject": {"selection_ref": _held(store, ctx, now, ["a1"])}}).answer
    second = run("health", {"subject": {"selection_ref": _held(store, ctx, now, ["a2"])}}).answer
    message = compose({"kind": "count", "result_refs": [first.refs_out.result_ref]},
                      {"kind": "count", "result_refs": [second.refs_out.result_ref]})
    texts = _texts(message)
    assert len(texts) == 2 and texts[0].startswith("1 device has trouble: arr-1")
    assert texts[1].startswith("No device has trouble") and "XorMon watches 1 of the 1 object asked" in texts[1]


def _vms_off_the_page(fake_ng, lab, store, ctx, now):
    s = lab.status
    fake_ng.add("GET", "global_status", response=[s("a1", "arr-1", "error", platform="netapp", kind="device"),
                                                  s("a2", "arr-2", "ok", platform="netapp", kind="device")])
    fake_ng.add("POST", "data_status", body={"start": now, "end": now, "problems_only": True}, response=[])
    fake_ng.add("GET", "architecture/relations/i-1", params={"direction": "children"},
                response={"item": {"item_id": "i-1", "label": "app-1", "hw_type": "vmware", "subsystem": "vm",
                                   "health": {"status": "warning", "note": "Stopped", "updated_at": now - 60_000}},
                          "direction": "children", "items": [], "items_dropped": 0})
    held = Selection(ref=store.allocate_ref(ctx, "s"), recipe=Recipe(tool="list_objects", args={"ids": ["i-1"]}),
                     item_ids=["i-1"], grains=[GrainCount(platform="vmware", kind="vm", count=1)],
                     order=Order(label="as listed"), complete=True, total_count=1,
                     origin=SelectionOrigin(turn_seq=1, operation="tool"), created_at=now)
    store.put_selection(ctx, held)
    return held.ref


def test_the_estate_and_a_held_set_off_its_page_are_two_verdicts_each_in_its_own_words(run, compose, fake_ng, lab,
                                                                                         store, ctx, clock):
    selection_ref = _vms_off_the_page(fake_ng, lab, store, ctx, clock())
    estate = run("health", {}).answer
    vms = run("health", {"subject": {"selection_ref": selection_ref}}).answer
    message = compose({"kind": "count", "result_refs": [estate.refs_out.result_ref]},
                      {"kind": "count", "result_refs": [vms.refs_out.result_ref]})
    texts = _texts(message)
    print(texts)  # shown when a test fails
    assert len(texts) == 2 and "XorMon watches 2 of the 2 objects on XorMon's Health status page" in texts[0]
    assert texts[1].startswith("1 device has trouble: app-1 (health warning).")
    assert "objects asked" not in texts[0] and "on XorMon's Health status page (" not in texts[1]


def test_a_member_ng_answers_with_no_items_found_has_no_state_never_not_read(run, compose, fake_ng, lab, store, ctx,
                                                                              clock):
    selection_ref = _vms_off_the_page(fake_ng, lab, store, ctx, clock())
    fake_ng.add("GET", "architecture/relations/i-2", params={"direction": "children"},
                error={"status": 400, "body": "No items found"})
    held = store.get_selection(ctx, selection_ref)
    store.put_selection(ctx, held.model_copy(update={"item_ids": ["i-1", "i-2"], "total_count": 2}))
    answer = run("health", {"subject": {"selection_ref": selection_ref}}).answer
    message = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]})
    [claim] = message["claims"]
    print(claim["text"])  # shown when a test fails
    assert "shows no row for 1 of the objects asked" in claim["text"] and "not read" not in claim["text"]
    assert "objects_not_read" not in answer.summary


def test_the_verdict_note_names_the_read_it_tells_the_model_to_draft_over(run, fake_ng, lab):
    s = lab.status
    fake_ng.add("GET", "global_status", response=[s("a1", "arr-1", "ok", platform="netapp", kind="device")])
    answer = run("health", {}).answer
    ref = answer.refs_out.result_ref
    assert any(f"one count draft over {ref} says it first" in note for note in answer.notes)
    assert not any("over result_ref" in note for note in answer.notes)


def test_what_comes_first_is_answered_by_the_verdict_without_a_yes(run, compose, fake_ng, lab):
    s = lab.status
    fake_ng.add("GET", "global_status", response=[s("a1", "arr-1", "error", platform="netapp", kind="device")])
    answer = run("health", {}).answer
    message = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]},
                      asked=[{"form": "priority", "about": []}])
    [claim] = message["claims"]
    assert claim["text"].startswith("1 device has trouble: arr-1")
