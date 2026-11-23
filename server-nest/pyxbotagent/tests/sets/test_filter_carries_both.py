"""A narrowing's result carries passed, not-passed and undecided members together, but only passed ones show."""

from __future__ import annotations

IDS = ["vm-1", "vm-2", "vm-3", "vm-4"]


def _config(item_id, vcpus):
    typed = {"raw": str(vcpus), "value": vcpus, "unit": None, "type": "number", "label": "vCPUs"}
    return {"item_id": item_id, "label": f"app{item_id[3:]}", "hw_type": "vmware", "subsystem": "vm",
            "parent": "cluster-a", "configuration": {"vcpus": typed} if vcpus is not None else {"vcpus": {
                **typed, "raw": "", "value": None}}}


def _narrow(call, fake_ng, sel, vcpus, value):
    fake_ng.add("POST", "exporter/configuration", body={"uuids": IDS, "typed": True, "properties": ["vcpus"]},
                response=[_config(one, count) for one, count in zip(IDS, vcpus)])
    return call("narrow_selection", {"selection_ref": sel.ref, "conditions": [
        {"key": "vcpus", "op": "ge", "value": value}]})


def test_passed_are_the_rows_and_the_rest_is_kept_beside_them(call, allow, make_set, fake_ng, store, ctx):
    sel, _ = make_set(IDS)
    outcome = _narrow(call, fake_ng, sel, [8, 2, None, 16], 4)
    answer = outcome.answer
    stored = store.read_result_data(ctx, answer.refs_out.result_ref)
    assert [row["item_id"] for row in stored["rows"]] == ["vm-1", "vm-4"]
    assert [row["item_id"] for row in stored["not_passed"]] == ["vm-2"]
    assert [row["item_id"] for row in stored["undecided"]] == ["vm-3"]
    assert stored["not_passed"][0]["vcpus"] == 2 and stored["undecided"][0]["vcpus"] is None
    assert answer.summary["judged"]["passed"] == 2 and answer.summary["judged"]["not_passed"] == 1
    assert answer.summary["judged"]["undecided"] == 1
    result = store.get_result(ctx, answer.refs_out.result_ref)
    assert result.row_count == 2
    assert [row["name"] for row in answer.rows] == ["app1", "app4"]
    # read_result must be allowed for every member the result holds, passed or not
    allow(["vm-1", "vm-4", "vm-2", "vm-3"])
    page = call("read_result", {"result_ref": result.ref})
    assert page.ok, page.to_json()
    assert [row["name"] for row in page.answer.rows] == ["app1", "app4"]


def test_a_narrowing_that_kept_nothing_shows_nothing_of_the_set(call, allow, make_set, fake_ng, store, ctx):
    sel, _ = make_set(IDS)
    answer = _narrow(call, fake_ng, sel, [1, 2, 2, 1], 4).answer
    assert answer.rows == [] and answer.narrowed.outside == answer.narrowed.asked == 4
    stored = store.read_result_data(ctx, answer.refs_out.result_ref)
    assert stored["rows"] == [] and len(stored["not_passed"]) == 4
    allow(IDS)
    page = call("read_result", {"result_ref": answer.refs_out.result_ref}).answer
    assert page.rows == []
    members = call("read_selection", {"selection_ref": answer.refs_out.selection_ref}).answer
    assert members.rows == []


def test_the_selection_of_a_narrowing_holds_only_what_passed(call, make_set, fake_ng, store, ctx):
    sel, _ = make_set(IDS)
    answer = _narrow(call, fake_ng, sel, [8, 2, 4, 1], 4).answer
    made = store.get_selection(ctx, answer.refs_out.selection_ref)
    assert made.item_ids == ["vm-1", "vm-3"] and made.total_count == 2
    assert answer.extras["kept"] == 2 and answer.extras["dropped"] == 2
