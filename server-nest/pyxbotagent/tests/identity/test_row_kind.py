"""A stored result's row_kind comes from a closed vocabulary and stays as the source tool said it."""

from __future__ import annotations

import pytest

from pyxbotagent.tools.identity import ROW_KINDS, rows_are, rows_kept_from


def test_a_listing_a_count_and_the_root_devices_each_say_what_their_rows_are(run, estate, store, ctx):
    estate.architecture()
    jobs = [{"item_id": f"id-job-{n}", "label": f"job-{n}", "hw_type": "veeam", "subsystem": "job", "parent": "vbr01"}
            for n in range(3)]
    estate.ng.add("POST", "architecture/items",
                  body={"subject": {"subsystem": "job", "hw_type": "veeam"}, "page": 1, "limit": 1000},
                  response={"count": 3, "page": 1, "limit": 1000, "items": jobs})
    estate.ng.add("POST", "architecture/items", body={"subject": {"subsystem": "job", "hw_type": "veeambr"},
                                                      "count": True}, response={"count": 0})
    listing = run("list_objects", {"scope": {"platform": "veeam", "kind": "job"}}).answer
    estate.ng.add("POST", "architecture/items", body={"subject": {"subsystem": "vm"}, "count": True},
                  response={"count": 7})
    counted = run("list_objects", {"scope": {"kind": "vm"}, "count_only": True}).answer
    estate.ng.add("POST", "architecture/items", body={"subject": {"devices": True}, "page": 1, "limit": 1000},
                  response={"count": 1, "items": [
        {"item_id": "id-vbr", "label": "vbr01", "hw_type": "veeam", "class": "backup", "subsystem": "server"}]})
    devices = run("devices", {}).answer

    for answer, kind in ((listing, "object"), (counted, "object"), (devices, "device")):
        stored = store.get_result(ctx, answer.refs_out.result_ref).summary
        # the model reads the same words the stored result keeps
        assert stored["row_kind"] == answer.summary["row_kind"] == kind
        assert stored["rows_are"] == answer.summary["rows_are"]
    assert "without reading" in counted.summary["rows_are"]


def test_the_row_kinds_are_a_closed_vocabulary_kept_as_the_source_said_them():
    assert rows_are("event") == {"row_kind": "event", "rows_are": ROW_KINDS["event"]}
    assert rows_are("member", "members of CG-1")["rows_are"] == "members of CG-1"
    with pytest.raises(ValueError):
        rows_are("value")  # a claim kind is not a row kind; a tool that writes one fails before it answers
    # what a later result keeps: the kind when it is one of the vocabulary, and the source's own words
    assert rows_kept_from({"row_kind": "related_object", "rows_are": "children of host-1"}) == {
        "row_kind": "related_object", "rows_are": "children of host-1"}
    assert rows_kept_from({"rows_are": "child"}) == {"rows_are": "child"}
    assert rows_kept_from({"row_kind": "tag_item"}) == {"row_kind": "tag_item", "rows_are": ROW_KINDS["tag_item"]}
    assert rows_kept_from({"row_kind": "made-up", "count": 3}) == {}
    assert rows_kept_from(None) == {}
