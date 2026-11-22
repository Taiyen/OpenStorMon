"""A listed object's parent becomes a link (parent_cell) in the person's table only when NG named it by both id and
platform; named by id alone it keeps no link (a relation may cross platforms), and named only by name it is never
linked at all, since several objects can wear one name. The model still reads the parent by name alone."""

from __future__ import annotations

from typing import Any

from pyxbotagent.compose.tables import page_of


def _host(item_id: str, name: str, **parent: Any) -> dict[str, Any]:
    return {"item_id": item_id, "label": name, "hw_type": "vmware", "class": "virtualization", "subsystem": "host",
            **parent}


def _found_before(run, estate, query: str, *parents: dict[str, Any]) -> None:
    """NG's search found the parents earlier, each with the page NG's UI opens it on."""
    estate.search(query, *({"class": "virtualization", **one} for one in parents))
    assert run("search_objects", {"query": query}, sentence=f"find {query}").ok


def _stored(store, ctx, answer) -> list[dict[str, Any]]:
    data = store.read_result_data(ctx, answer.refs_out.result_ref)
    return data["rows"] if isinstance(data, dict) else data


def _parent_cells(store, ctx, answer) -> list[Any]:
    """The Parent column of the person's table, as every page of it is drawn."""
    ref = answer.refs_out.result_ref
    page = page_of(store.get_result(ctx, ref), store.read_result_data(ctx, ref), access_checked_at=0)
    at = [column["key"] for column in page["columns"]].index("parent")
    return [row[at] for row in page["rows"]]


def test_a_parent_named_by_its_id_is_a_link_to_its_page(run, estate, store, ctx):
    link = "/virtualization/vmware/cluster-totals?item_id=cl-1"
    _found_before(run, estate.architecture(), "Production", {"item_id": "cl-1", "label": "Production",
                                                               "hw_type": "vmware", "subsystem": "cluster",
                                                               "ui_path": link})
    estate.search("esx-03", _host("h-3", "esx-03", parent="Production", parent_id="cl-1",
                                  parent_subsystem="cluster", parent_hw_type="vmware"))
    answer = run("search_objects", {"query": "esx-03"}, sentence="find esx-03").answer
    assert _parent_cells(store, ctx, answer) == [{"text": "Production", "item_id": "cl-1", "link": link,
                                                  "link_only": True}]
    # the row keeps the parent's name for the model and for sentences
    [row] = _stored(store, ctx, answer)
    assert row["parent"] == "Production"
    [candidate] = answer.extras["candidates"]
    assert candidate["parent"] == "Production"


def test_two_objects_of_one_name_under_two_parents_link_to_two_pages(run, estate, store, ctx):
    rows = [_host("h-3a", "esx-03", parent="SIM - vmware - 3", parent_id="vc-3", parent_subsystem="cluster",
                  parent_hw_type="vmware"),
            _host("h-3b", "esx-03", parent="SIM - vmware", parent_id="vc-1", parent_subsystem="cluster",
                  parent_hw_type="vmware")]
    pages = {"vc-3": "/virtualization/vmware/cluster-totals?item_id=vc-3",
             "vc-1": "/virtualization/vmware/cluster-totals?item_id=vc-1"}
    estate.architecture()
    for item_id, name in (("vc-3", "SIM - vmware - 3"), ("vc-1", "SIM - vmware")):
        _found_before(run, estate, name, {"item_id": item_id, "label": name, "hw_type": "vmware",
                                          "subsystem": "cluster", "ui_path": pages[item_id]})
    estate.search("esx-03", *rows)
    answer = run("search_objects", {"query": "esx-03"}, sentence="find esx-03").answer
    parents = _parent_cells(store, ctx, answer)
    assert [one["item_id"] for one in parents] == ["vc-3", "vc-1"]
    assert [one["link"] for one in parents] == [pages["vc-3"], pages["vc-1"]]


def test_the_parents_own_platform_is_taken_when_ng_names_it(run, estate, store, ctx):
    # NG lists the object's parents with their own platforms: the link goes to the parent's page on that platform
    parent = {"item_id": "hv-9", "label": "hv-cluster", "hw_type": "hyperv", "subsystem": "cluster"}
    page = "/virtualization/hyperv/cluster?item_id=hv-9"
    _found_before(run, estate.architecture(), "hv-cluster", {**parent, "ui_path": page})
    estate.search("esx-09", _host("h-9", "esx-09", parent="hv-cluster", parent_id="hv-9",
                                  parent_subsystem="cluster", parents=[parent]))
    answer = run("search_objects", {"query": "esx-09"}, sentence="find esx-09").answer
    [cell] = _parent_cells(store, ctx, answer)
    assert cell["link"] == page
    assert "/vmware/" not in cell["link"]


def test_counterexample_a_parent_named_without_its_platform_keeps_its_id_and_no_link(run, estate, store, ctx):
    # NG names the parent by its id and kind but not by its platform (an NG before it sent parent_hw_type): the
    # parent may sit on another platform than its child, so no page is guessed for it
    estate.architecture().search("esx-07", _host("h-7", "esx-07", parent="hv-cluster", parent_id="hv-7",
                                                 parent_subsystem="cluster"))
    answer = run("search_objects", {"query": "esx-07"}, sentence="find esx-07").answer
    [cell] = _parent_cells(store, ctx, answer)
    assert cell == {"text": "hv-cluster", "item_id": "hv-7", "link_only": True}
    [row] = _stored(store, ctx, answer)
    assert row["parent"] == "hv-cluster"


def test_counterexample_a_parent_named_without_its_id_stays_its_name(run, estate, store, ctx):
    estate.architecture().search("esx-04", _host("h-4", "esx-04", parent="Production", parent_id=None))
    answer = run("search_objects", {"query": "esx-04"}, sentence="find esx-04").answer
    assert _parent_cells(store, ctx, answer) == ["Production"]
    [row] = _stored(store, ctx, answer)
    assert "parent_cell" not in row


def test_a_listing_keeps_the_parent_as_a_link_in_its_table_and_the_model_reads_its_name(run, estate, store, ctx):
    _found_before(run, estate.architecture(), "DR", {"item_id": "cl-2", "label": "DR", "hw_type": "vmware",
                                                       "subsystem": "cluster",
                                                       "ui_path": "/virtualization/vmware/cluster-totals?item_id=cl-2"})
    estate.ng.add("POST", "architecture/items",
                  body={"subject": {"subsystem": "host", "hw_type": "vmware"}, "page": 1, "limit": 1000},
                  response={"count": 2, "page": 1, "limit": 1000, "items": [
                      _host("h-1", "esx-01", parent="DR", parent_id="cl-2", parent_subsystem="cluster",
                            parent_hw_type="vmware"),
                      _host("h-2", "esx-02", parent="DR")]})
    answer = run("list_objects", {"scope": {"platform": "vmware", "kind": "host"}},
                 sentence="list the vmware hosts").answer
    first, second = _parent_cells(store, ctx, answer)
    assert first["item_id"] == "cl-2" and first["link"] == "/virtualization/vmware/cluster-totals?item_id=cl-2"
    assert second == "DR"
    result = store.get_result(ctx, answer.refs_out.result_ref)
    assert {one.key: one.kind for one in result.columns}["parent"] == "link"
    assert [row["parent"] for row in answer.rows] == ["DR", "DR"]
    # a later page of the stored rows, as the model reads it, names the parent and carries no id and no path; the
    # access check of the page asks NG about the objects listed, never about the parent's link
    estate.ng.add("POST", "exporter/configuration", body={"uuids": ["h-1", "h-2"], "typed": True,
                                                          "properties": []}, response={"items": []})
    paged = run("read_result", {"result_ref": answer.refs_out.result_ref}).answer
    assert [row["parent"] for row in paged.rows] == ["DR", "DR"]
    assert not [row for row in paged.rows if "parent_cell" in row or "ui_path" in row]
