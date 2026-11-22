"""One verdict over XorMon's status page: every row once, nothing unwatched, unknown or unread said as none or ok."""

from __future__ import annotations

import pytest

from pyxbotagent.core.parts import judged_of
from pyxbotagent.tools import state

ESTATE = {"object_refs": [], "selection_ref": None}
HOUR = 3_600_000
PLATFORMS = [("netapp", "Storage"), ("morpheus", "Server")]


def _row(item_id, name, status, *, platform="netapp", klass="Storage", connection="ok", data="ok", ignored=False,
         note=None, ignore_reason=None, updated=None, now):
    """One row of XorMon's public status page: its class label, its parent connection and its times."""
    return {"item_id": item_id, "label": name, "hw_type": platform, "hw_type_label": platform.title(),
            "class": klass, "subsystem": "device", "status": status, "updatedAt": updated or now - 60_000,
            "connection_status": connection, "data_status": data, "connection_updated_at": now - 60_000,
            "data_updated_at": now - 60_000, "note": note, "ignored": ignored, "ignore_reason": ignore_reason,
            "parent": name, "url": f"/{platform}/health-status"}


def _verdict(run, compose, rows, fake_ng, *, severity=None, asked=None, draft="count"):
    fake_ng.add("GET", "global_status", response=rows)
    answer = run("health", {"severity": severity} if severity else {}).answer
    message = compose({"kind": draft, "result_refs": [answer.refs_out.result_ref], "subject": ESTATE}, asked=asked)
    [claim] = message["claims"]
    assert claim["verification"]["passed"], claim
    return answer, claim, message


@pytest.mark.parametrize("platform, klass", PLATFORMS)
def test_warning_is_not_critical_and_connection_or_data_never_match_warning(run, compose, fake_ng, clock, platform,
                                                                          klass):
    now = clock()
    rows = [_row("w1", "arr-w", "warning", platform=platform, klass=klass, now=now),
            _row("d1", "arr-d", "ok", data="warning", platform=platform, klass=klass, now=now),
            _row("c1", "arr-c", "unknown", connection="error", platform=platform, klass=klass, now=now)]
    critical, claim, _message = _verdict(run, compose, rows, fake_ng, severity="critical")
    # error is the health state alone: the device XorMon lost the connection to is unknown, never in error
    assert critical.rows == []
    assert claim["text"].startswith("XorMon shows no device with health error among the 2 it can tell of the 3 objects "
                                    "on XorMon's Health status page, so health error cannot be ruled out: 1 is unknown "
                                    "to XorMon: arr-c")
    warning = run("health", {"severity": "warning"}).answer
    assert [row["name"] for row in warning.rows] == ["arr-w"]


@pytest.mark.parametrize("platform, klass", PLATFORMS)
def test_a_connection_error_is_counted_apart_from_the_health_states(run, compose, fake_ng, clock, platform, klass):
    now = clock()
    rows = [_row("c1", "arr-c", "unknown", connection="error", data="unknown", platform=platform, klass=klass,
                 now=now),
            _row("o1", "arr-o", "ok", platform=platform, klass=klass, now=now)]
    _answer, _claim, message = _verdict(run, compose, rows, fake_ng)
    [table] = [block for block in message["blocks"] if block["type"] == "table"]
    labels = [column["label"] for column in table["config"]["columns"]]
    assert labels == ["Class", "Objects", "Error", "Warning", "OK", "Unknown", "Ignored", "Connection error"]
    # the device is unknown in health and in error by its connection, each in its own column, counted once
    assert table["config"]["rows_inline"] == [[klass, 2, 0, 0, 1, 1, 0, 1]]


def test_every_row_is_counted_once_and_the_classes_add_up_to_the_rows_ng_returned(run, compose, fake_ng, lab40):
    _answer, _claim, message = _verdict(run, compose, list(lab40.global_status), fake_ng)
    [table] = [block for block in message["blocks"] if block["type"] == "table"]
    labels = [column["label"] for column in table["config"]["columns"]]
    rows = {row[0]: dict(zip(labels[1:], row[1:])) for row in table["config"]["rows_inline"]}
    total = rows.pop("All")
    states = ("Error", "Warning", "OK", "Unknown", "Ignored")
    assert sum(one["Objects"] for one in rows.values()) == total["Objects"] == len(lab40.global_status)
    for one in rows.values():
        assert sum(one[state] for state in states) == one["Objects"]
    by_ng = {}
    for row in lab40.global_status:
        by_ng[row["class"]] = by_ng.get(row["class"], 0) + 1
    assert {label: one["Objects"] for label, one in rows.items()} == by_ng


def test_an_ignored_device_that_ng_still_collects_is_said_with_ngs_reason(run, compose, fake_ng, clock):
    now = clock()
    rows = [_row("i1", "arr-i", "ignored", connection="ignored", data="ignored", ignored=True,
                 ignore_reason="replaced next week", now=now),
            _row("t1", "arr-t", "test", now=now), _row("o1", "arr-o", "ok", now=now)]
    _answer, claim, _message = _verdict(run, compose, rows, fake_ng, severity="ok")
    assert claim["text"].startswith("1 device is healthy (health ok): arr-o (Storage).")
    assert "1 ok, 1 ignored, 1 in test" in claim["text"]
    assert "XorMon's reason for the 1 ignored: replaced next week" in claim["text"]


def test_health_ok_with_a_data_error_is_trouble_never_all_ok(run, compose, fake_ng, clock):
    now = clock()
    rows = [_row("o1", "arr-o", "ok", data="error", now=now), _row("o2", "arr-p", "ok", now=now)]
    _answer, claim, _message = _verdict(run, compose, rows, fake_ng, asked=[{"form": "yes_no", "about": []}])
    assert claim["text"].startswith("Yes, 1 device has trouble: arr-o (Storage, data error).")


def test_one_device_with_three_problems_is_one_device_listed_by_its_health(run, compose, fake_ng, clock):
    now = clock()
    rows = [_row("e1", "arr-e", "error", connection="error", data="error", note="Disk failed", now=now)]
    answer, claim, _message = _verdict(run, compose, rows, fake_ng, severity="error")
    assert claim["count"] == 1
    assert claim["text"].startswith("1 device has health error: arr-e (Storage). arr-e: as of ")
    assert judged_of(answer.summary)["passed"] == 1


def test_two_devices_of_one_name_stay_two(run, compose, fake_ng, clock):
    now = clock()
    rows = [_row("a1", "arr", "error", now=now), _row("a2", "arr", "error", now=now)]
    _answer, claim, _message = _verdict(run, compose, rows, fake_ng, severity="error")
    assert claim["count"] == 2 and claim["text"].startswith("2 devices have health error: arr (Storage), arr "
                                                            "(Storage).")


def test_nothing_unknown_says_no_with_what_ng_watches_but_an_unknown_one_never_lets_it(run, compose, fake_ng, clock):
    now = clock()
    rows = [_row("o1", "arr-o", "ok", now=now), _row("u1", "arr-u", "unknown", note="No current data", now=now)]
    _answer, claim, _message = _verdict(run, compose, rows, fake_ng, severity="warning", draft="absence")
    assert claim["text"].startswith("XorMon shows no device with health warning among the 1 it can tell of the 2 "
                                    "objects on XorMon's Health status page, so health warning cannot be ruled out: 1 "
                                    "is unknown to XorMon: arr-u (No current data).")
    assert claim["complete"] is False and "No " not in claim["text"].split(":")[0]


def test_counterexample_a_whole_page_with_nothing_unknown_says_no(run, compose, fake_ng, clock):
    now = clock()
    rows = [_row("o1", "arr-o", "ok", now=now), _row("i1", "arr-i", "unknown", ignored=True,
                                                    note="Device is disabled", updated=None, now=now)]
    _answer, claim, _message = _verdict(run, compose, rows, fake_ng, severity="warning", draft="absence",
                                        asked=[{"form": "yes_no", "about": []}])
    assert claim["text"].startswith("No, no device has health warning. XorMon watches 1 of the 2 objects on XorMon's Health "
                                    "status page (1 ok, 1 ignored): arr-o health ok; XorMon's reason for the 1 ignored: "
                                    "Device is disabled.")
    assert claim["complete"] is True


def test_an_empty_page_says_ng_returned_no_rows(run, compose, fake_ng):
    _answer, claim, _message = _verdict(run, compose, [], fake_ng)
    assert claim["text"] == ("XorMon's Health status page returned no rows, so it is not known whether any device has "
                             "trouble.")
    assert claim["complete"] is False and claim["count"] == 0


def test_a_platform_with_no_row_says_so_and_is_never_healthy(run, compose, lab40, fake_ng):
    answer = run("health", {"subject": {"scope": {"platform": "vmware"}}, "severity": "ok"}).answer
    assert answer.rows == []
    message = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]})
    [claim] = message["claims"]
    assert claim["text"].startswith("XorMon's Health status page returned no rows for ")
    assert "healthy" not in claim["text"].split(",")[0] and claim["complete"] is False


def test_a_failed_read_of_the_page_is_a_refusal_never_an_empty_answer(run, fake_ng):
    fake_ng.add("GET", "global_status", error={"status": 500, "body": "boom"})
    outcome = run("health", {"severity": "error"})
    assert not outcome.ok and outcome.refusal_code == "ng_error"


def test_an_unknown_word_is_refused_once_with_the_words_and_groups_health_takes(run, fake_ng):
    outcome = run("health", {"severity": "healthy"})
    assert outcome.refusal_code == "unknown_scope_value" and fake_ng.requests == []
    assert outcome.refusal.detail["severities"] == list(state.HEALTH_STATES)
    assert set(outcome.refusal.detail["groups"]) == {"trouble", "not_ok", "down"}
    assert "trouble" in outcome.refusal.message and "critical is error" in outcome.refusal.message


@pytest.mark.parametrize("name", ["read_metrics", "read_series", "distribution"])
def test_counterexample_a_nested_empty_scope_stays_refused_where_an_object_is_needed(tctx, store, fake_ng, name):
    from pyxbotagent.tools.registry import Registry

    registry, ran = Registry(), []
    registry.tool(name)(lambda tctx, store, ng, args: ran.append(args))
    outcome = registry.call(name, tctx, store, fake_ng, {"subject": {"scope": {}}, "measure_ref": "m_1",
                                                          "period": {"kind": "calendar", "calendar": "today"}})
    assert outcome.refusal_code == "malformed_request" and not ran


def test_an_invented_class_is_refused_with_ngs_classes(run, lab40):
    outcome = run("health", {"subject": {"scope": {"class": "device"}}, "severity": "critical"})
    assert outcome.refusal_code == "unknown_scope_value"
    assert set(outcome.refusal.detail["classes"]) >= {"storage", "virtualization", "san", "lan", "backup"}


def _parts(fake_ng, item_id, now, parts):
    fake_ng.add("GET", f"architecture/relations/{item_id}", params={"direction": "children"}, response={
        "item": {"item_id": item_id, "label": "host", "health": {"status": "error", "note": None,
                                                                   "updated_at": now - 60_000}},
        "items": [{"item_id": f"{item_id}-{name}", "label": name, "hw_type": "morpheus", "subsystem": "vm",
                   "health": {"status": status, "note": note, "updated_at": now - age}}
                  for name, status, note, age in parts]})


def test_parts_are_aged_as_ngs_page_ages_them(run, compose, fake_ng, clock):
    now = clock()
    rows = [_row("h1", "host", "error", platform="morpheus", klass="Server", note="Licence expired", now=now)]
    _parts(fake_ng, "h1", now, [("vm-ok-old", "ok", None, 2 * HOUR), ("vm-warn-old", "warning", "Stopped", 2 * HOUR),
                                ("vm-err-old", "error", "Crashed", 48 * HOUR),
                                ("vm-warn-new", "warning", "Stopped", 10 * 60_000),
                                ("vm-ok-new", "ok", None, 10 * 60_000)])
    _answer, claim, _message = _verdict(run, compose, rows, fake_ng, severity="error")
    text = claim["text"]
    # an aged stored row is unknown with no current data, an error never ages, a fresh row stays as NG keeps it
    assert "vm-err-old (vm, error - Crashed, " in text
    assert "vm-ok-old (vm, unknown - No current data, row of " in text
    assert "vm-warn-old (vm, unknown - No current data, row of " in text
    assert "vm-warn-new (vm, warning - Stopped, " in text and "vm-ok-new" not in text


def test_parts_ng_failed_to_answer_are_said_as_unchecked(run, compose, fake_ng, clock):
    now = clock()
    rows = [_row("h1", "host", "error", platform="morpheus", klass="Server", now=now)]
    fake_ng.add("GET", "architecture/relations/h1", params={"direction": "children"},
                error={"status": 500, "body": "boom"})
    _answer, claim, _message = _verdict(run, compose, rows, fake_ng, severity="error")
    assert "XorMon did not answer for its parts, so they could not be checked" in claim["text"]


def test_a_held_set_says_its_devices_with_no_row_as_no_state(run, compose, fake_ng, clock, store, ctx, collection_ok):
    from pyxbotagent.core.refs import GrainCount, Order, Recipe, Selection, SelectionOrigin

    now = clock()
    rows = [_row("o1", "arr-o", "ok", now=now)]
    held = Selection(ref=store.allocate_ref(ctx, "s"), recipe=Recipe(tool="list_objects", args={}),
                     item_ids=["o1", "x1", "x2"], grains=[GrainCount(platform="netapp", kind="device", count=1),
                                                          GrainCount(platform="linux", kind="server", count=2)],
                     order=Order(label="as listed"), complete=True, total_count=3,
                     origin=SelectionOrigin(turn_seq=1, operation="tool"), created_at=now)
    store.put_selection(ctx, held)
    collection_ok("o1", "x1", "x2")
    fake_ng.add("GET", "global_status", response=rows)
    answer = run("health", {"subject": {"selection_ref": held.ref}, "severity": "error"}).answer
    message = compose({"kind": "absence", "result_refs": [answer.refs_out.result_ref]})
    [claim] = message["claims"]
    assert "could not be checked" not in claim["text"]
    assert claim["text"].endswith("XorMon's Health status page shows no row for 2 of the objects asked (2 of platforms "
                                  "it shows no row of: linux 2): XorMon keeps no health state for them there.")
    assert judged_of(answer.summary)["no_state"] == 2 and judged_of(answer.summary)["undecided"] == 0


def test_every_combination_of_states_is_one_row_counted_once(run, compose, fake_ng, clock):
    import itertools

    now = clock()
    combinations = list(itertools.product(("ok", "warning", "error", "unknown", None), ("ok", "error", None),
                                          ("ok", "error", None), (False, True)))
    rows = [_row(f"d{number}", f"dev-{number}", "ignored" if ignored else health, connection=connection, data=data,
                 ignored=ignored, now=now, klass="Storage" if number % 2 else "SAN")
            for number, (health, connection, data, ignored) in enumerate(combinations)]
    answer, claim, message = _verdict(run, compose, rows, fake_ng)
    [table] = [block for block in message["blocks"] if block["type"] == "table"]
    labels = [column["label"] for column in table["config"]["columns"]]
    counted = {row[0]: dict(zip(labels[1:], row[1:])) for row in table["config"]["rows_inline"]}
    total = counted.pop("All")
    states = [label for label in labels[2:] if label not in ("Connection error", "Data error")]
    for one in counted.values():
        assert sum(one[label] for label in states) == one["Objects"]
    assert total["Objects"] == len(rows) == sum(one["Objects"] for one in counted.values())
    watched = [combo for combo in combinations if not combo[3]]
    assert total["Connection error"] == sum(1 for combo in watched if combo[1] == "error")
    assert total["Data error"] == sum(1 for combo in watched if combo[2] == "error")
    # each device in trouble once, whatever kinds of state it is in trouble by
    trouble = [combo for combo in watched if combo[0] in ("warning", "error") or "error" in combo[1:3]]
    assert answer.summary["verdict"]["hit_count"] == claim["count"] == len(trouble)
