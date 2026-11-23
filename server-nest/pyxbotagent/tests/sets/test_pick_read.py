"""Reading stored data always redoes the live access check, and expired data is told apart from a gone set."""

from __future__ import annotations

from pyxbotagent.core import schemas
from pyxbotagent.core.refs import HOUR_MS, Column

SERIES = [
    {"item_id": "id-1", "label": "app01", "unit": "%",
     "points": [[1_000, 10.0], [2_000, 42.5], [3_000, None], [4_000, 42.5], [5_000, 7.0]]},
    {"item_id": "id-2", "label": "app02", "unit": "%", "points": [[1_000, 30.0], [2_000, None]]},
]


def test_read_result_pages_rows_after_the_access_check(call, allow, make_set, fake_ng):
    ids = [f"id-{n:02d}" for n in range(45)]
    sel, result = make_set(ids)
    allow(ids)
    outcome = call("read_result", {"result_ref": result.ref, "paging": {"offset": 20, "page_size": 20}})
    assert outcome.ok, outcome.to_json()
    answer = outcome.answer
    assert [row["label"] for row in answer.rows] == [f"vm {one}" for one in ids[20:40]]
    assert all("item_id" not in row for row in answer.rows)
    assert answer.page.rows_in_selection == 45 and answer.page.next_offset == 40
    assert answer.page.order == "by name"
    assert answer.summary["access"]["outcome"] == "data_present"
    assert answer.refs_out.selection_ref == sel.ref
    assert [call.path for call in outcome.ng_calls] == ["exporter/configuration"]


def test_a_refused_access_check_refuses_the_whole_result(call, allow, make_set):
    ids = ["id-1", "id-2"]
    _sel, result = make_set(ids)
    allow(ids, status=403)
    outcome = call("read_result", {"result_ref": result.ref})
    assert outcome.refusal_code == "no_access"
    assert outcome.refusal.detail["access"]["outcome"] == "forbidden"


def test_series_are_told_in_numbers_and_points_page_by_series(call, allow, make_set):
    _sel, result = make_set(["id-1", "id-2"], rows=SERIES, tool="read_series", shape="series")
    allow(["id-1", "id-2"])
    summary = call("read_result", {"result_ref": result.ref}).answer
    assert "points" not in summary.rows[0]
    assert summary.rows[0]["max"] == {"value": 42.5, "time": 2_000} and summary.rows[0]["null_points"] == 1
    points = call("read_result", {"result_ref": result.ref, "series_index": 0, "points_offset": 3}).answer
    assert points.rows[0]["points"] == [[4_000, 42.5], [5_000, 7.0]]
    assert points.rows[0]["points_total"] == 5


def test_expired_data_with_held_objects_is_not_a_gone_set(call, make_set, clock):
    _sel, result = make_set(["id-1"], tool="read_metrics")
    clock.advance(25 * HOUR_MS)
    outcome = call("read_result", {"result_ref": result.ref})
    assert outcome.refusal_code == "result_expired"
    access = outcome.refusal.detail["access"]
    assert access["outcome"] == "data_expired_identity_present" and access["reload_possible"] is True
    schemas.validate(access, "result#/$defs/ResultAccess")


def test_read_selection_lists_every_member_even_after_its_rows_expired(call, make_set, make_object, clock,
                                                                       fake_ng):
    ids = [f"id-{n:02d}" for n in range(3)]
    sel, _result = make_set(ids)
    held = make_object("id-01", "app-one")
    clock.advance(25 * HOUR_MS)
    fake_ng.add("POST", "exporter/configuration", body={"uuids": ids, "typed": True, "properties": []},
                response=[{"item_id": one, "label": f"ng {one}", "hw_type": "vmware", "subsystem": "vm",
                           "parent": None, "configuration": {}} for one in ids])
    answer = call("read_selection", {"selection_ref": sel.ref}).answer
    assert [row["name"] for row in answer.rows] == ["ng id-00", "app-one", "ng id-02"]  # a held ref first
    assert answer.rows[1]["object_ref"] == held.ref and all("item_id" not in row for row in answer.rows)
    assert answer.refs_out.result_ref is None and "no longer stored" in answer.notes[0]
    assert answer.page.whole_selection_in_this_answer


def test_the_peak_of_a_series_and_its_time_are_derived_and_kept(call, allow, make_set, store, ctx):
    _sel, result = make_set(["id-1", "id-2"], rows=SERIES, tool="read_series", shape="series")
    allow(["id-1", "id-2"])
    outcome = call("pick_from_result", {"result_ref": result.ref, "rule": "max", "series_index": 0})
    assert outcome.ok, outcome.to_json()
    picked = outcome.answer.extras["picked"]
    assert (picked["value"], picked["time"], picked["point_index"]) == (42.5, 2_000, 1)  # the first of equal peaks
    assert picked["unit"] == "%" and picked["row"]["label"] == "app01"
    kept = store.get_result(ctx, outcome.answer.refs_out.result_ref)
    assert kept.summary["derived"] == {"operation": "max", "from_result": result.ref}
    schemas.validate(kept.to_json(), "result")
    schemas.validate({"result_refs": [kept.ref], "tool": "pick_from_result", "rows_used": 1, "reloaded": False,
                      "derived": kept.summary["derived"]}, "claim#/$defs/Source")


def test_a_missing_sample_is_never_picked_as_a_value(call, allow, make_set):
    _sel, result = make_set(["id-2"], rows=[SERIES[1]], tool="read_series", shape="series")
    allow(["id-2"])
    newest = call("pick_from_result", {"result_ref": result.ref, "rule": "newest", "series_index": 0}).answer
    assert newest.extras["picked"]["value"] == 30.0 and newest.extras["picked"]["time"] == 1_000


def test_the_fullest_bin_and_the_first_ranked_row(call, allow, make_set):
    bins = [{"lower": 0, "upper": 50, "count": 4}, {"lower": 50, "upper": 100, "count": 9}]
    spread = {"histograms": [{"platform": "vmware", "kind": "vm", "key": "cpu", "unit": "%", "bins": bins}],
              "rows": [{"item_id": "id-5", "name": "vm5", "value": 71.0}], "windows": []}
    _s, dist = make_set(["id-5"], tool="distribution", shape="distribution", data=spread)
    allow(["id-5"])
    fullest = call("pick_from_result", {"result_ref": dist.ref, "rule": "bin_with_most"}).answer
    assert fullest.extras["picked"]["bin"] == {"lower": 50, "upper": 100, "count": 9}
    assert fullest.extras["picked"]["group"]["key"] == "cpu" and fullest.extras["picked"]["unit"] == "%"
    assert fullest.extras["derived"]["operation"] == "bin_count"

    ranked = [{"item_id": "id-9", "label": "db9", "cpu": 91.0}, {"item_id": "id-3", "label": "db3", "cpu": 55.0}]
    _s, top = make_set(["id-9", "id-3"], rows=ranked, tool="read_metrics",
                       columns=[Column(key="cpu", label="CPU", unit="%", kind="number")])
    allow(["id-9", "id-3"])
    first = call("pick_from_result", {"result_ref": top.ref, "rule": "first"}).answer
    assert first.extras["picked"]["position"] == 0 and first.extras["picked"]["row"]["label"] == "db9"


def test_the_average_of_a_series_is_its_mean_without_a_sample_time(call, allow, make_set, store, ctx):
    _sel, result = make_set(["id-1", "id-2"], rows=SERIES, tool="read_series", shape="series")
    allow(["id-1", "id-2"])
    outcome = call("pick_from_result", {"result_ref": result.ref, "rule": "avg", "series_index": 0})
    assert outcome.ok, outcome.to_json()
    picked = outcome.answer.extras["picked"]
    assert picked["value"] == (10.0 + 42.5 + 42.5 + 7.0) / 4  # the missing sample is left out, not zero
    assert "time" not in picked and "point_index" not in picked and picked["row"]["label"] == "app01"
    kept = store.get_result(ctx, outcome.answer.refs_out.result_ref)
    assert kept.summary["derived"] == {"operation": "mean", "from_result": result.ref}
    assert kept.summary["row_kind"] == "measurement" and kept.values_mode == "avg"
    schemas.validate(kept.to_json(), "result")
    schemas.validate({"result_refs": [kept.ref], "tool": "pick_from_result", "rows_used": 1, "reloaded": False,
                      "derived": kept.summary["derived"]}, "claim#/$defs/Source")


def test_the_average_of_several_series_needs_the_one_named(call, allow, make_set):
    _sel, result = make_set(["id-1", "id-2"], rows=SERIES, tool="read_series", shape="series")
    allow(["id-1", "id-2"])
    outcome = call("pick_from_result", {"result_ref": result.ref, "rule": "avg"})
    assert outcome.refusal_code == "malformed_request" and outcome.refusal.detail["series_count"] == 2
    only = call("pick_from_result", {"result_ref": result.ref, "rule": "avg", "series_index": 1}).answer
    assert only.extras["picked"]["value"] == 30.0


def test_counterexample_an_average_of_rows_is_no_pick(call, allow, make_set):
    ranked = [{"item_id": "id-9", "label": "db9", "cpu": 91.0}, {"item_id": "id-3", "label": "db3", "cpu": 55.0}]
    _s, top = make_set(["id-9", "id-3"], rows=ranked, tool="read_metrics",
                       columns=[Column(key="cpu", label="CPU", unit="%", kind="number")])
    allow(["id-9", "id-3"])
    assert call("pick_from_result", {"result_ref": top.ref, "rule": "avg"}).refusal_code == "malformed_request"
