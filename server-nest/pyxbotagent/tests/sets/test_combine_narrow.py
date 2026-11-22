"""Set algebra and narrowing work on whole selections and carry incompleteness forward; empty is never "unknown"."""

from __future__ import annotations

from pyxbotagent.core import schemas

IDS_A = [f"id-{n:02d}" for n in range(30)]  # more members than one page shows
IDS_B = [f"id-{n:02d}" for n in range(20, 40)]


def test_intersection_uses_every_member_not_the_first_page(call, allow, make_set, store, ctx):
    a, _ = make_set(IDS_A)
    b, _ = make_set(IDS_B)
    both = IDS_A[20:]
    allow(both)
    outcome = call("combine_selections", {"op": "intersect", "a": a.ref, "b": b.ref})
    assert outcome.ok, outcome.to_json()
    answer = outcome.answer
    assert answer.extras == {"size_a": 30, "size_b": 20, "size": 10}
    assert answer.narrowed.asked == 30 and answer.narrowed.outside == 20
    # names come from the rows the two sets were read with
    assert [row["name"] for row in answer.rows] == [f"vm {one}" for one in both]
    assert all("item_id" not in row for row in answer.rows)  # the page carries no raw id

    made = store.get_selection(ctx, answer.refs_out.selection_ref)
    assert made.item_ids == both and made.complete and made.total_count == 10
    assert made.origin.operation == "intersect" and made.origin.derived_from == [a.ref, b.ref]
    assert made.related_to.relation == "intersection_of"
    assert store.get_selection(ctx, a.ref).item_ids == IDS_A  # the inputs stay as they were
    schemas.validate(made.to_json(), "selection")
    result = store.get_result(ctx, answer.refs_out.result_ref)
    schemas.validate(result.to_json(), "result")
    assert result.summary["derived"]["operation"] == "intersect"
    assert [row["item_id"] for row in store.read_result_data(ctx, result.ref)["rows"]] == both


def test_an_incomplete_input_makes_an_incomplete_output_that_says_why(call, allow, make_set, store, ctx):
    a, _ = make_set(IDS_A, complete=False, note="the door answered its first 30 of 40")
    b, _ = make_set(IDS_B)
    allow(IDS_A + IDS_B[10:])
    outcome = call("combine_selections", {"op": "union", "a": a.ref, "b": b.ref})
    answer = outcome.answer
    assert answer.page.whole_selection_in_this_answer is False
    assert "not all there is" in answer.page.shows
    assert a.ref in answer.page.note and "first 30 of 40" in answer.page.note
    made = store.get_selection(ctx, answer.refs_out.selection_ref)
    assert made.complete is False and made.note == answer.page.note
    assert answer.extras["size"] == 40 and answer.narrowed is None


def test_a_difference_that_leaves_nothing_is_an_answer_with_a_stated_meaning(call, make_set):
    a, _ = make_set(IDS_B[:5])
    b, _ = make_set(IDS_B)
    outcome = call("combine_selections", {"op": "subtract", "a": a.ref, "b": b.ref})
    answer = outcome.answer
    assert outcome.ok and answer.extras["size"] == 0 and answer.rows == []
    assert answer.narrowed.outside == answer.narrowed.asked == 5
    assert "nothing is left" in answer.empty.statement


def _config(item_id, label, platform, **props):
    return {"item_id": item_id, "label": label, "hw_type": platform, "subsystem": "vm", "parent": "cluster-a",
            "configuration": {key: {"raw": str(value), "value": value, "unit": None, "type": "number",
                                    "label": key} for key, value in props.items()}}


def test_narrowing_reads_the_whole_selection_once_and_keeps_its_order(call, make_set, fake_ng, store, ctx):
    ids = [f"id-{n:02d}" for n in range(25)]
    sel, _ = make_set(ids)
    rows = [_config(one, f"app{n:02d}" if n % 2 else f"db{n:02d}", "vmware", vcpus=n % 8) for n, one in
            enumerate(ids)]
    fake_ng.add("POST", "exporter/configuration", body={"uuids": ids, "typed": True, "properties": ["vcpus"]},
                response=rows)
    # nothing wears "APP" as a whole name, so it's checked as a name fragment instead
    fake_ng.add("GET", "architecture/search", params={"search": "APP", "limit": 1000},
                response=[{"item_id": one, "label": f"app{n:02d}", "hw_type": "vmware", "subsystem": "vm"}
                          for n, one in enumerate(ids) if n % 2])
    outcome = call("narrow_selection", {"selection_ref": sel.ref, "name_contains": "APP",
                                        "conditions": [{"key": "vcpus", "op": "ge", "value": 4}]})
    assert outcome.ok, outcome.to_json()
    expected = [one for n, one in enumerate(ids) if n % 2 and n % 8 >= 4]
    answer = outcome.answer
    assert [row["name"] for row in answer.rows] == [f"app{int(one[3:]):02d}" for one in expected]
    assert [row["vcpus"] for row in answer.rows] == [int(one[3:]) % 8 for one in expected]
    assert answer.extras["kept"] == len(expected) and answer.extras["dropped"] == 25 - len(expected)
    assert [call.path for call in outcome.ng_calls] == ["exporter/configuration", "architecture/search"]
    made = store.get_selection(ctx, answer.refs_out.selection_ref)
    assert made.item_ids == expected
    assert made.related_to.relation == "narrowed_from" and made.related_to.ref == sel.ref
    assert [one.key for one in made.filters] == ["name", "vcpus"]
    schemas.validate(made.to_json(), "selection")


def test_a_narrowing_that_keeps_nothing_is_none_passed_not_unknown(call, make_set, fake_ng):
    ids = ["id-1", "id-2", "id-3"]
    sel, _ = make_set(ids)
    fake_ng.add("POST", "exporter/configuration", body={"uuids": ids, "typed": True, "properties": ["vcpus"]},
                response=[_config(one, one, "vmware", vcpus=2) for one in ids])
    answer = call("narrow_selection", {"selection_ref": sel.ref,
                                       "conditions": [{"key": "vcpus", "op": "gt", "value": 8}]}).answer
    assert answer.rows == [] and answer.extras["kept"] == 0
    assert answer.narrowed.outside == answer.narrowed.asked == 3  # the composer's none_passed test
    assert answer.empty.statement == 'No member of the list matched "vcpus above 8".'
    assert "the members are unknown" in answer.empty.does_not_mean


def test_a_value_that_cannot_be_compared_makes_the_narrowing_incomplete(call, make_set, fake_ng, store, ctx):
    ids = ["id-1", "id-2"]
    sel, _ = make_set(ids)
    fake_ng.add("POST", "exporter/configuration", body={"uuids": ids, "typed": True, "properties": ["vcpus"]},
                response=[_config("id-1", "a", "vmware", vcpus=16), _config("id-2", "b", "vmware")])
    answer = call("narrow_selection", {"selection_ref": sel.ref,
                                       "conditions": [{"key": "vcpus", "op": "gt", "value": 8}]}).answer
    made = store.get_selection(ctx, answer.refs_out.selection_ref)
    assert made.item_ids == ["id-1"] and answer.extras["undecided"] == 1
    assert made.complete is False


def test_members_that_could_not_be_compared_are_not_none_passed(call, make_set, fake_ng, store, ctx):
    ids = ["id-1", "id-2", "id-3"]
    sel, _ = make_set(ids)
    # NG stores no number for any of them, so a threshold in a unit that converts still compares nobody
    rows = [_config(one, one, "vmware", memory="n/a") for one in ids]
    for row in rows:
        row["configuration"]["memory"]["unit"] = "megabytes"
    fake_ng.add("POST", "exporter/configuration", body={"uuids": ids, "typed": True, "properties": ["memory"]},
                response=rows)
    answer = call("narrow_selection", {"selection_ref": sel.ref, "conditions": [
        {"key": "memory", "op": "gt", "value": 8, "unit": "GB"}]}).answer
    assert answer.rows == [] and answer.extras["undecided"] == 3
    assert answer.narrowed.asked == 3 and answer.narrowed.outside == 0  # nobody compared, so nobody failed
    assert "passed" not in answer.empty.statement and "could be compared" in answer.empty.statement
    assert store.get_selection(ctx, answer.refs_out.selection_ref).complete is False


def test_narrowing_to_a_container_and_explicit_refs_never_adds_objects(call, make_set, make_object, fake_ng, store,
                                                                         ctx):
    ids = ["id-1", "id-2", "id-3"]
    sel, _ = make_set(ids)
    host = make_object("host-9", "esx09", kind="host")
    outsider = make_object("id-7", "vm7")
    inside = make_object("id-2", "vm2")
    fake_ng.add("POST", "exporter/configuration", body={"uuids": ids, "typed": True, "properties": []},
                response=[_config(one, one, "vmware") for one in ids])
    fake_ng.add("GET", "architecture/relations/host-9", params={"direction": "children"},
                response={"item": {"item_id": "host-9"}, "direction": "children", "items_dropped": 4,
                          "items": [{"item_id": "id-2"}, {"item_id": "id-3"}, {"item_id": "id-7"}]})
    answer = call("narrow_selection", {"selection_ref": sel.ref, "container_ref": host.ref,
                                       "object_refs": [inside.ref, outsider.ref]}).answer
    made = store.get_selection(ctx, answer.refs_out.selection_ref)
    assert made.item_ids == ["id-2"]
    assert answer.rows[0]["object_ref"] == inside.ref and answer.rows[0]["name"] == "vm2"
    assert answer.extras["not_members"] == [outsider.ref]
    # every member passed the access check, so the hidden children don't make this incomplete
    assert made.complete is True and made.note is None
    assert any("4 objects under" in one and "none of them is a member" in one for one in answer.notes)


def test_a_member_no_longer_visible_refuses_the_whole_narrowing(call, make_set, fake_ng):
    ids = ["id-1", "id-2"]
    sel, _ = make_set(ids)
    fake_ng.add("POST", "exporter/configuration", body={"uuids": ids, "typed": True, "properties": []},
                error={"status": 403, "kind": "status", "body": "Item not visible"})
    outcome = call("narrow_selection", {"selection_ref": sel.ref, "name_contains": "a"})
    assert outcome.refusal_code == "no_access"
