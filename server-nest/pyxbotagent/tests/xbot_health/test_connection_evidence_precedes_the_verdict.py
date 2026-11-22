"""An estate verdict includes collection evidence without inventing a device for a connection."""

import pytest

from pyxbotagent.core.refs import GrainCount, Order, Recipe, Selection, SelectionOrigin

ESTATE = {"object_refs": [], "selection_ref": None}


def collection_row(clock, *, state="error", ignored=False, platform="vmware"):
    return {"asked_item_ids": [], "connection": {"hostcfg_id": "conn-1", "label": "collector-off-page",
            "hw_type": platform, "enabled": True, "ignored": ignored}, "devices": [],
            "state": {"connection": {"status": state, "updated_at": clock(), "reason": "Connection refused"},
                      "data": {"status": "unknown" if state == "error" else "ok", "updated_at": clock()}},
            "events": []}


def read_health(run, compose, fake_ng, lab, clock, *, severity=None, collection=None, error=None, rows=None):
    fake_ng.add("GET", "global_status", response=rows if rows is not None else [lab.status("d1", "healthy", "ok")])
    fake_ng.add("POST", "data_status", body={"start": clock(), "end": clock(), "problems_only": True},
                response=collection, error=error)
    answer = run("health", {"severity": severity} if severity else {}).answer
    message = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref], "subject": ESTATE},
                      asked=[{"form": "yes_no", "about": []}])
    return answer, message


@pytest.mark.parametrize("severity", [None, "trouble", "critical", "down", "not_ok"])
def test_connection_problem_without_health_row_prevents_all_clear(run, compose, fake_ng, lab, clock, severity):
    answer, message = read_health(run, compose, fake_ng, lab, clock, severity=severity,
                                  collection=[collection_row(clock)])
    [claim] = message["claims"]
    assert answer.summary["verdict"]["collection_problem_count"] == 1
    assert answer.summary["verdict"]["hit_count"] == claim["count"] == 0
    assert claim["text"].startswith("XorMon reports connection or data problems in the requested scope.")
    assert "collector-off-page" in claim["text"]
    assert "No, no device" not in claim["text"]
    assert not claim["complete"]
    assert not any(row["name"] == "collector-off-page" for row in answer.rows)


@pytest.mark.parametrize("status", [403, 404, 500, 504])
def test_unread_collection_is_not_an_empty_collection(run, compose, fake_ng, lab, clock, status):
    answer, message = read_health(run, compose, fake_ng, lab, clock,
                                  error={"status": status, "kind": "status", "body": "unavailable"})
    [claim] = message["claims"]
    assert answer.summary["verdict"]["collection_unread"] is True
    assert "No, no device" not in claim["text"]
    assert "connection and data status could not be fully checked" in claim["text"]
    assert not claim["complete"]


def test_empty_collection_and_known_healthy_rows_allow_a_scoped_negative(run, compose, fake_ng, lab, clock):
    answer, message = read_health(run, compose, fake_ng, lab, clock, collection=[])
    assert answer.summary["verdict"]["collection_unread"] is False
    assert message["claims"][0]["text"].startswith("No, no device has trouble.")
    assert message["claims"][0]["complete"]


def test_ignored_connection_is_not_an_active_problem(run, compose, fake_ng, lab, clock):
    answer, message = read_health(run, compose, fake_ng, lab, clock,
                                  collection=[collection_row(clock, ignored=True)])
    assert answer.summary["verdict"]["collection_problem_count"] == 0
    assert message["claims"][0]["text"].startswith("No, no device has trouble.")


def test_empty_health_page_still_reports_known_connection_problem(run, compose, fake_ng, lab, clock):
    _answer, message = read_health(run, compose, fake_ng, lab, clock, rows=[], collection=[collection_row(clock)])
    assert message["claims"][0]["text"].startswith("XorMon reports connection or data problems in the requested scope.")


def test_health_warning_is_not_relabelled_as_a_connection_error(run, compose, fake_ng, lab, clock):
    _answer, message = read_health(run, compose, fake_ng, lab, clock, severity="warning",
                                   collection=[collection_row(clock)])
    assert message["claims"][0]["text"].startswith("No, no device has health warning.")
    assert "collector-off-page" in message["claims"][0]["text"]


@pytest.mark.parametrize("response", [None, {"error": "failed"}, {"data": {}}, [None], [{}],
                                      [{"asked_item_ids": [], "connection": {}, "state": {}}]])
def test_malformed_collection_is_not_an_empty_success(run, compose, fake_ng, lab, clock, response):
    answer, message = read_health(run, compose, fake_ng, lab, clock, collection=response)
    assert answer.summary["verdict"]["collection_unread"]
    assert not message["claims"][0]["complete"]
    assert "No, no device" not in message["claims"][0]["text"]


def test_failed_collection_keeps_a_known_positive_problem(run, compose, fake_ng, lab, clock):
    _answer, message = read_health(run, compose, fake_ng, lab, clock,
                                   rows=[lab.status("d1", "failed-device", "error")],
                                   error={"status": 503, "body": "unavailable"})
    [claim] = message["claims"]
    assert claim["text"].startswith("Yes, 1 device has trouble: failed-device")
    assert "could not be fully checked" in claim["text"]
    assert not claim["complete"]


def test_merged_verdict_keeps_collection_evidence_from_nonleading_read(run, compose, fake_ng, lab, clock):
    fake_ng.add("GET", "global_status", response=[lab.status("d1", "healthy", "ok")])
    body = {"start": clock(), "end": clock(), "problems_only": True}
    fake_ng.add("POST", "data_status", body=body, response=[])
    fake_ng.add("POST", "data_status", body=body, response=[collection_row(clock)])
    first = run("health", {}).answer.refs_out.result_ref
    second = run("health", {}).answer.refs_out.result_ref
    message = compose(*[{"kind": "count", "result_refs": [ref]} for ref in [first, second]],
                      asked=[{"form": "yes_no", "about": []}])
    text = " ".join(block["config"]["markdown"] for block in message["blocks"] if block["type"] == "text")
    assert "No, no device" not in text
    assert text.startswith("XorMon reports connection or data problems in the requested scope.")


def held_set(store, ctx, clock, ids, *, complete=True):
    selection = Selection(ref=store.allocate_ref(ctx, "s"), recipe=Recipe(tool="list_objects", args={}),
                          item_ids=ids, grains=[GrainCount(platform="vmware", kind="vm", count=len(ids))],
                          order=Order(label="as listed"), complete=complete, total_count=len(ids),
                          origin=SelectionOrigin(turn_seq=1, operation="tool"), created_at=clock())
    store.put_selection(ctx, selection)
    return selection.ref


def test_connection_of_a_member_without_a_name_or_health_row_is_not_lost(
        run, compose, fake_ng, store, ctx, clock):
    selection = held_set(store, ctx, clock, ["missing-member"])
    fake_ng.add("GET", "global_status", response=[])
    row = {**collection_row(clock), "asked_item_ids": ["missing-member"]}
    fake_ng.add("POST", "data_status", body={"start": clock(), "end": clock(), "problems_only": True,
                                             "item_ids": ["missing-member"]}, response=[row])
    answer = run("health", {"subject": {"selection_ref": selection}}).answer
    assert answer.summary["verdict"]["outcome"] == "collection_problem"
    message = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]})
    assert "collector-off-page" in message["claims"][0]["text"]
    assert not message["claims"][0]["complete"]


def test_healthy_members_of_an_incomplete_set_are_not_an_all_clear(
        run, compose, fake_ng, lab, store, ctx, clock, collection_ok):
    selection = held_set(store, ctx, clock, ["d1"], complete=False)
    fake_ng.add("GET", "global_status", response=[lab.status("d1", "healthy", "ok")])
    collection_ok("d1")
    answer = run("health", {"subject": {"selection_ref": selection}}).answer
    assert answer.summary["verdict"]["outcome"] == "undetermined"
    message = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]},
                      asked=[{"form": "yes_no", "about": []}])
    assert "No, no device" not in message["claims"][0]["text"]
    assert not message["claims"][0]["complete"]


def test_members_beyond_the_collection_read_limit_remain_unchecked(
        run, compose, fake_ng, lab, store, ctx, clock, collection_ok):
    ids = [f"d{index}" for index in range(51)]
    selection = held_set(store, ctx, clock, ids)
    fake_ng.add("GET", "global_status", response=[lab.status(item_id, item_id, "ok") for item_id in ids])
    collection_ok(*ids[:50])
    answer = run("health", {"subject": {"selection_ref": selection}}).answer
    verdict = answer.summary["verdict"]
    assert verdict["collection_unread"] and not verdict["complete"]
    assert verdict["outcome"] == "undetermined"
    message = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]},
                      asked=[{"form": "yes_no", "about": []}])
    assert "No, no device" not in message["claims"][0]["text"]


def test_review_bad_record(run, compose, fake_ng, lab, clock):
    fake_ng.add("GET", "global_status", response=[lab.status("d1", "healthy", "ok")])
    fake_ng.add("POST", "data_status", body={"start": clock(), "end": clock(), "problems_only": True},
                response=[{}])
    answer = run("health", {}).answer
    message = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]},
                      asked=[{"form": "yes_no", "about": []}])
    verdict = answer.summary["verdict"]
    assert verdict["collection_unread"], "A malformed record must not establish collection coverage."
    assert verdict["outcome"] == "undetermined" and not verdict["complete"]
    assert "No, no device" not in message["claims"][0]["text"]
    assert not message["claims"][0]["complete"]


def test_review_second_pass_blank_collection_states_cannot_prove_all_clear(
        run, compose, fake_ng, lab, clock):
    row = collection_row(clock)
    row["recorded_for"] = None
    row["state"] = {"connection": {"status": ""}, "data": {"status": ""}}
    answer, message = read_health(run, compose, fake_ng, lab, clock, collection=[row])
    verdict = answer.summary["verdict"]
    assert verdict["collection_unread"], "Empty status strings do not prove collection coverage."
    assert verdict["outcome"] == "undetermined" and not verdict["complete"]
    assert not message["claims"][0]["complete"]
    assert "No, no device" not in message["claims"][0]["text"]


def test_review_second_pass_health_verdict_can_retain_individual_states(turn, world, lab40):
    from tests.xbot_health.test_the_lab40_health_turns_replayed import MORPHEUS, _compose, _register

    from pyxbotagent.adapters.scripted import tool_calls

    _register(world)
    message, model = turn("check all health statuses. does any device have trouble?", [
        tool_calls(("health", {"subject": None})),
        _compose({"kind": "state", "result_refs": ["r_1"], "row": {"object_ref": "o_1"}},
                 {"kind": "state", "result_refs": ["r_1"], "row": {"object_ref": "o_2"}}, form="yes_no"),
        _compose({"kind": "state", "result_refs": ["r_1"], "row": {"object_ref": "o_1"}},
                 {"kind": "count", "result_refs": ["r_1"]}, form="yes_no"),
    ], now_ms=lab40.recorded_at)
    assert len(model.requests) == 3
    assert all(claim["verification"]["passed"] for claim in message["claims"])
    verdict = message["claims"][0]["text"]
    assert verdict.startswith(f"Yes, 1 device has trouble: {MORPHEUS}")
    assert "Power10 health ok" in verdict
    assert [block["type"] for block in message["blocks"]] == ["text", "table"]
