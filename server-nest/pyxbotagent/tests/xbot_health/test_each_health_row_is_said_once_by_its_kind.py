"""Each health row said once: a named device by the kind that keeps it, a held set by own rows, one verdict."""

from __future__ import annotations

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.core.parts import judged_of
from pyxbotagent.core.refs import (Freshness, GrainCount, ObjectRef, Order, Origin, Recipe, Result, Selection,
                                   SelectionOrigin, Subject, pending_data)
from pyxbotagent.tools import identity, sets, state

MORPHEUS = "HPEMorpheus"
BY_CONNECTION = "XorMon shows HPEMorpheus in error for its connection; its own health state is unknown."
GROUP_KEYS = ("not_ok", "health trouble", "health down", "health not")
UPDATED_AGO = 60_000


def _held_device(store, ctx, lab40, label):
    row = next(one for one in lab40.global_status if one["label"] == label)
    held = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=row["item_id"], class_="virtualization",
                     platform=row["hw_type"], kind="device", name=label, verified_by="search",
                     verified_at=lab40.recorded_at, status="determined", candidates_found=1,
                     origin=Origin(turn_seq=1, how="named", phrase=label))
    store.put_object_ref(ctx, held)
    return held.ref


def _shown(message):
    said = " ".join(claim["text"] for claim in message["claims"])
    return said, said + " " + " ".join(badge["text"] for block in message["blocks"] for badge in block["badges"])


@pytest.mark.parametrize("severity, counted", [("critical", "Whether there are objects with health error cannot be "
                                                            "said: none of the 1 could be checked."),
                                               ("trouble", "1 object in trouble."),
                                               ("down", "1 object with a connection or data error."),
                                               ("not_ok", "1 object not ok.")])
def test_a_named_device_in_error_by_its_connection_is_never_counted_as_a_health_state(run, compose, lab40, store,
                                                                                       ctx, severity, counted):
    ref = _held_device(store, ctx, lab40, MORPHEUS)
    answer = run("health", {"subject": {"object_ref": ref}, "severity": severity}).answer
    message = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref],
                       "subject": {"object_refs": [ref], "selection_ref": None}},
                      asked=[{"form": "yes_no", "about": [ref]}])
    said, shown = _shown(message)
    assert said == counted and "1 object with health" not in said
    # the kind that keeps the device is said beside the count, and no group key reaches the person
    assert BY_CONNECTION in shown
    assert not any(key in shown for key in GROUP_KEYS)


@pytest.mark.parametrize("severity", ["trouble", "down"])
def test_a_named_device_in_error_by_its_connection_says_the_connection_beside_its_state(run, compose, lab40, store,
                                                                                         ctx, severity):
    ref = _held_device(store, ctx, lab40, MORPHEUS)
    answer = run("health", {"subject": {"object_ref": ref}, "severity": severity}).answer
    message = compose({"kind": "state", "result_refs": [answer.refs_out.result_ref], "row": {"object_ref": ref}},
                      asked=[{"form": "yes_no", "about": [ref]}])
    said, shown = _shown(message)
    assert said.startswith(f"{MORPHEUS} health: unknown") and BY_CONNECTION in shown


def test_counterexample_a_named_device_in_error_by_its_health_has_no_connection_sentence(run, compose, store, ctx,
                                                                                         fake_ng, lab, clock):
    held = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id="a1", class_="storage", platform="netapp",
                     kind="device", name="arr-1", verified_by="search", verified_at=clock(), status="determined",
                     candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase="arr-1"))
    store.put_object_ref(ctx, held)
    fake_ng.add("GET", "global_status", params={"item_id": "a1"},
                response=[lab.status("a1", "arr-1", "error", platform="netapp", kind="device", note="disk failed")])
    answer = run("health", {"subject": {"object_ref": held.ref}, "severity": "critical"}).answer
    message = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref],
                       "subject": {"object_refs": [held.ref], "selection_ref": None}})
    said, shown = _shown(message)
    assert said == "1 object with health error." and "for its connection" not in shown


def test_counterexample_a_named_device_out_of_the_condition_is_said_by_ngs_critical_never_by_the_word(
        run, compose, lab40, store, ctx):
    ref = _held_device(store, ctx, lab40, "Power10")
    answer = run("health", {"subject": {"object_ref": ref}, "severity": "critical"}).answer
    message = compose({"kind": "absence", "result_refs": [answer.refs_out.result_ref],
                       "subject": {"object_refs": [ref], "selection_ref": None}})
    said, shown = _shown(message)
    assert said == "XorMon shows no object with health error among Power10 now."
    assert "health critical" not in shown and "for its connection" not in shown


def test_counterexample_a_health_state_alone_keeps_its_health_words_and_says_the_connection_beside(
        run, compose, lab40, store, ctx):
    ref = _held_device(store, ctx, lab40, MORPHEUS)
    answer = run("health", {"subject": {"object_ref": ref}, "severity": "warning"}).answer
    message = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref],
                       "subject": {"object_refs": [ref], "selection_ref": None}})
    said, shown = _shown(message)
    # its health is unknown while the connection fails: never a no
    assert said == "Whether there are objects with health warning cannot be said: none of the 1 could be checked."
    assert BY_CONNECTION in shown


def _held_vms(store, ctx, now, ids):
    args = {"scope": {"platform": "vmware", "kind": "vm"}, "names": ["app"]}
    result_ref, selection_ref = store.allocate_ref(ctx, "r"), store.allocate_ref(ctx, "s")
    recipe = Recipe(tool="list_objects", args=args)
    store.put_result(ctx, Result(
        ref=result_ref, tool="list_objects", recipe=recipe, subject=Subject(selection_ref=selection_ref),
        shape="rows", columns=[], row_count=len(ids), summary={"row_kind": "object", "rows_are": "monitored objects"},
        complete=True, freshness=Freshness(read_at=now), data=pending_data(now), created_at=now),
        {"rows": [{"item_id": one, "label": f"app-{one}"} for one in ids]})
    store.put_selection(ctx, Selection(
        ref=selection_ref, recipe=recipe, item_ids=ids, grains=[GrainCount(platform="vmware", kind="vm",
                                                                            count=len(ids))],
        order=Order(label="by name"), complete=True, total_count=len(ids),
        origin=SelectionOrigin(turn_seq=1, operation="tool"), result_ref=result_ref, created_at=now))
    return selection_ref


def _page_without_the_vms(fake_ng, now):
    host = {"item_id": "esx-1", "label": "esx-1", "hw_type": "vmware", "class": "Server", "subsystem": "host",
            "status": "ok", "updatedAt": now - UPDATED_AGO, "connection_status": "ok", "data_status": "ok",
            "note": None, "ignored": False, "parent": "vc"}
    fake_ng.add("GET", "global_status", response=[host])
    fake_ng.add("POST", "data_status", body={"start": now, "end": now, "problems_only": True}, response=[])


def _own_row(fake_ng, item_id, status, note, updated):
    """XorMon's relations of one VM as its public door answers them: the item with its own health row."""
    fake_ng.add("GET", f"architecture/relations/{item_id}", params={"direction": "children"},
                response={"item": {"item_id": item_id, "label": f"app-{item_id}", "hw_type": "vmware",
                                   "subsystem": "vm", "health": {"status": status, "note": note,
                                                                 "updated_at": updated}},
                          "direction": "children", "items": [], "items_dropped": 0})


def test_a_held_set_below_device_level_keeps_each_members_own_health_row(run, compose, fake_ng, store, ctx, clock,
                                                                       collection_ok):
    now = clock()
    selection_ref = _held_vms(store, ctx, now, ["i-1", "i-2"])
    _page_without_the_vms(fake_ng, now)
    collection_ok("i-1", "i-2")
    _own_row(fake_ng, "i-1", "warning", "Stopped", now - UPDATED_AGO)
    _own_row(fake_ng, "i-2", "ok", None, now - UPDATED_AGO)
    answer = run("health", {"subject": {"selection_ref": selection_ref}}).answer
    assert sorted((row["name"], row["state"]) for row in answer.rows) == [("app-i-1", "warning"), ("app-i-2", "ok")]
    message = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]})
    [claim] = message["claims"]
    print(claim["text"])  # shown when a test fails
    assert claim["text"].startswith("1 device has trouble: app-i-1 (health warning).")
    assert "XorMon's reason: Stopped" in claim["text"] and "app-i-2 health ok" in claim["text"]
    assert "XorMon shows no health status" not in claim["text"] and "no row" not in claim["text"]
    assert claim["complete"]


def test_a_held_set_judges_each_members_own_row_by_the_condition_asked(run, compose, fake_ng, store, ctx, clock):
    now = clock()
    selection_ref = _held_vms(store, ctx, now, ["i-1", "i-2"])
    _page_without_the_vms(fake_ng, now)
    _own_row(fake_ng, "i-1", "warning", "Stopped", now - UPDATED_AGO)
    _own_row(fake_ng, "i-2", "ok", None, now - UPDATED_AGO)
    answer = run("health", {"subject": {"selection_ref": selection_ref}, "severity": "warning"}).answer
    assert [row["name"] for row in answer.rows] == ["app-i-1"]
    assert judged_of(answer.summary)["passed"] == 1 and judged_of(answer.summary)["not_passed"] == 1
    message = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]})
    [claim] = message["claims"]
    assert claim["count"] == 1 and claim["text"].startswith("1 device has health warning: app-i-1")


def test_counterexample_an_own_row_past_ngs_age_limit_is_unknown_never_ok(run, compose, fake_ng, store, ctx, clock):
    now = clock()
    selection_ref = _held_vms(store, ctx, now, ["i-1"])
    _page_without_the_vms(fake_ng, now)
    _own_row(fake_ng, "i-1", "ok", None, now - 2 * state.STATUS_AGE_LIMIT_MS)
    answer = run("health", {"subject": {"selection_ref": selection_ref}, "severity": "ok"}).answer
    assert answer.rows == [] and judged_of(answer.summary)["passed"] == 0
    message = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]})
    [claim] = message["claims"]
    assert claim["count"] == 0 and claim["text"] == ("No device is healthy (health ok). Of the 1 object asked that XorMon "
                                                     "has a health row for: 1 unknown.")


def test_counterexample_a_member_with_neither_a_page_row_nor_an_own_row_is_no_state(run, compose, fake_ng, store,
                                                                                    ctx, clock):
    now = clock()
    selection_ref = _held_vms(store, ctx, now, ["i-1", "i-3"])
    _page_without_the_vms(fake_ng, now)
    _own_row(fake_ng, "i-1", "ok", None, now - UPDATED_AGO)
    answer = run("health", {"subject": {"selection_ref": selection_ref}}).answer
    assert [row["name"] for row in answer.rows] == ["app-i-1"]
    message = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]})
    [claim] = message["claims"]
    assert "XorMon's Health status page shows no row for 1 of the objects asked" in claim["text"]
    assert "not read" not in claim["text"]


def test_members_past_the_bound_or_whose_read_failed_are_said_as_not_read_never_as_none(run, compose, fake_ng,
                                                                                        store, ctx, clock,
                                                                                        collection_ok):
    now = clock()
    ids = [f"i-{number}" for number in range(1, 9)]
    collection_ok(*ids)
    selection_ref = _held_vms(store, ctx, now, ids)
    _page_without_the_vms(fake_ng, now)
    for item_id in ids[:4]:
        _own_row(fake_ng, item_id, "ok", None, now - UPDATED_AGO)
    fake_ng.add("GET", "architecture/relations/i-5", params={"direction": "children"},
                error={"status": 500, "body": "boom"})
    answer = run("health", {"subject": {"selection_ref": selection_ref}, "severity": "error"}).answer
    assert judged_of(answer.summary)["undecided"] == 4 and judged_of(answer.summary)["not_passed"] == 4
    message = compose({"kind": "absence", "result_refs": [answer.refs_out.result_ref]})
    [claim] = message["claims"]
    print(claim["text"])  # shown when a test fails
    assert claim["text"].startswith("XorMon shows no device with health error among the 4 it can tell of the 4 objects "
                                    "asked")
    assert claim["text"].endswith("4 more of the objects asked have no row on XorMon's Health status page and were not "
                                  "read by their own health row, so their health is not known.")
    assert not claim["complete"] and "No device" not in claim["text"]


def _register(world):
    world.registry.tool("devices")(identity.devices)
    world.registry.tool("health")(state.health)
    world.registry.tool("read_result")(sets.read_result)


@pytest.mark.parametrize("first", [{"subject": {"scope": {"class": "virtualization"}}, "severity": "critical"},
                                   {"subject": {"scope": {}}, "severity": "critical"},
                                   {"subject": {"scope": {"class": "storage"}}, "severity": "critical"}])
def test_two_reads_of_one_condition_that_overlap_are_one_verdict_over_one_table(turn, world, lab40, fake_ng, first):
    _register(world)
    message, _model = turn("Give me list of devices with critical health status", [
        tool_calls(("health", first)),
        tool_calls(("health", {"severity": "critical"})),
        tool_calls(("compose_answer", {"claims": [{"kind": "absence", "result_refs": ["r_1"]},
                                                  {"kind": "absence", "result_refs": ["r_2"]}],
                                       "asked": [{"form": "which", "about": []}], "language": "en"}))],
        now_ms=lab40.recorded_at)
    texts = [block["config"]["markdown"] for block in message["blocks"] if block["type"] == "text"]
    print(texts)  # shown when a test fails
    assert [block["type"] for block in message["blocks"]] == ["text", "table"]
    # the device XorMon lost the connection to is unknown, never in error
    assert sum(one.count("1 is unknown to XorMon: HPEMorpheus") for one in texts) == 1
    # the widest read leads: the estate's 94 rows, each once
    assert texts[0].count("XorMon watches 2 of the 94 objects on XorMon's Health status page") == 1
    assert sum(one.count("Beside the health status") for one in texts) <= 1
    [table] = [block for block in message["blocks"] if block["type"] == "table"]
    labels = [column["label"] for column in table["config"]["columns"]]
    assert labels[:3] == ["Class", "Objects", "Error"] and not any(row[2] for row in table["config"]["rows_inline"])
    assert len(table["claim_ids"]) == 2


def _held(store, ctx, now, ids):
    held = Selection(ref=store.allocate_ref(ctx, "s"), recipe=Recipe(tool="list_objects", args={"ids": ids}),
                     item_ids=ids, grains=[GrainCount(platform="netapp", kind="device", count=len(ids))],
                     order=Order(label="as listed"), complete=True, total_count=len(ids),
                     origin=SelectionOrigin(turn_seq=1, operation="tool"), created_at=now)
    store.put_selection(ctx, held)
    return held.ref


def test_reads_of_two_held_sets_that_share_a_device_count_it_once(run, compose, fake_ng, lab, store, ctx, clock):
    now = clock()
    s = lab.status
    fake_ng.add("GET", "global_status", response=[
        s("a1", "arr-1", "error", platform="netapp", kind="device", note="disk failed"),
        s("a2", "arr-2", "ok", platform="netapp", kind="device"),
        s("a3", "arr-3", "warning", platform="netapp", kind="device", note="fan")])
    first = run("health", {"subject": {"selection_ref": _held(store, ctx, now, ["a1", "a2"])}}).answer
    second = run("health", {"subject": {"selection_ref": _held(store, ctx, now, ["a2", "a3"])}}).answer
    message = compose({"kind": "count", "result_refs": [first.refs_out.result_ref]},
                      {"kind": "count", "result_refs": [second.refs_out.result_ref]})
    texts = [block["config"]["markdown"] for block in message["blocks"] if block["type"] == "text"]
    print(texts)  # shown when a test fails
    assert len(texts) == 1 and texts[0].startswith("2 devices have trouble: arr-1")
    assert "XorMon watches 3 of the 3 objects asked" in texts[0] and texts[0].count("arr-2") == 1


def test_counterexample_two_drafts_over_one_read_say_its_verdict_once(run, compose, fake_ng, lab):
    s = lab.status
    fake_ng.add("GET", "global_status", response=[s("a1", "arr-1", "error", platform="netapp", kind="device"),
                                                  s("a2", "arr-2", "ok", platform="netapp", kind="device")])
    answer = run("health", {"severity": "critical"}).answer
    message = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]},
                      {"kind": "absence", "result_refs": [answer.refs_out.result_ref]})
    texts = [block["config"]["markdown"] for block in message["blocks"] if block["type"] == "text"]
    assert len(texts) == 1 and texts[0].count("1 device has health error: arr-1") == 1
