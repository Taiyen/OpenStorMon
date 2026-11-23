"""Members of a custom group or a tag that share a name (the same drive name in two libraries) are told apart by
their parent: NG's parent of each is read once for all of them, and the table gets a Parent column. Members whose
names are all different read nothing more and show no Parent column."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.tools import relations  # noqa: F401 - registers the group and tag tools
from pyxbotagent.testing.ng_rows import root_parent

GROUPS = [{"custom_group_id": "g-1", "label": "testes", "class": "tape", "hw_type": "ibmts4500",
           "subsystem": "drive", "group_id": None, "shared": True}]
TAGS = [{"tag_id": "t-1", "label": "gold", "category": None}]
CONFIGURATION = "exporter/configuration"


def _drives(names: list[tuple[str, str]]) -> list[dict[str, Any]]:
    return [{"item_id": f"{library}_drive_{name}", "label": name, "hw_type": "ibmts4500", "subsystem": "drive"}
            for name, library in names]


def _vms(names: list[tuple[str, str]]) -> list[dict[str, Any]]:
    return [{"item_id": f"{host}_vm_{name}", "label": name, "hw_type": "vmware", "subsystem": "vm"}
            for name, host in names]


PARENTS = {"lib-a": ("Kokos-A", "device", "ibmts4500"), "lib-b": ("Kokos-B", "device", "ibmts4500"),
           "esx-a": ("esx-a.lab", "esxi", "vmware"), "esx-b": ("esx-b.lab", "esxi", "vmware")}


def _parents_of(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    out = []
    for row in rows:
        parent_id = row["item_id"].split("_", 1)[0]
        name, kind, platform = PARENTS[parent_id]
        out.append({**row, **root_parent(name, parent_id, kind=kind, platform=platform), "configuration": {}})
    return out


def _members(estate, tool: str, rows: list[dict[str, Any]]) -> None:
    if tool == "custom_groups":
        estate.ng.add("GET", "custom_groups", response=GROUPS)
        estate.ng.add("GET", "custom_groups/g-1/items", response=rows)
    else:
        estate.ng.add("GET", "tags", response=TAGS)
        estate.ng.add("GET", "tags/t-1/items", response={"tag_id": "t-1", "label": "gold", "category": None,
                                                         "items": rows})


def _run(run, tool: str):
    args = {"op": "members", "group": "testes"} if tool == "custom_groups" else {"op": "items", "tag": "gold"}
    outcome = run(tool, args)
    assert outcome.ok, outcome.to_json()
    return outcome.answer


CASES = [
    ("custom_groups", _drives([("F1C4R1", "lib-a"), ("F1C4R1", "lib-b"), ("F1C4R2", "lib-a"), ("F1C4R2", "lib-b"),
                               ("F1C4R9", "lib-a")])),
    ("tags", _vms([("app01", "esx-a"), ("app01", "esx-b"), ("web07", "esx-a")])),
]


@pytest.mark.parametrize(("tool", "rows"), CASES)
def test_members_of_one_name_get_their_parent_in_one_read(run, estate, store, ctx, tool, rows):
    _members(estate, tool, rows)
    counted: dict[str, int] = {}
    for row in rows:
        counted[row["label"]] = counted.get(row["label"], 0) + 1
    repeating = [row for row in rows if counted[row["label"]] > 1]
    estate.ng.add("POST", CONFIGURATION, body={"uuids": [row["item_id"] for row in repeating], "typed": True,
                                               "properties": []},
                  response=_parents_of(repeating))
    answer = _run(run, tool)
    assert estate.paths("POST").count(CONFIGURATION) == 1
    result = store.get_result(ctx, answer.refs_out.result_ref)
    assert "parent" in [one.key for one in result.columns]
    stored = store.read_result_data(ctx, answer.refs_out.result_ref)
    parents = {row["item_id"]: (row.get("parent"), (row.get("parent_cell") or {}).get("item_id"))
               for row in stored["rows"]}
    for row in repeating:
        parent_id = row["item_id"].split("_", 1)[0]
        assert parents[row["item_id"]] == (PARENTS[parent_id][0], parent_id)
    # a member no other one shares a name with is left as NG listed it
    assert all(parents[row["item_id"]] == (None, None) for row in rows if row not in repeating)


@pytest.mark.parametrize(("tool", "rows"), [
    ("custom_groups", _drives([("F1C4R1", "lib-a"), ("F1C4R2", "lib-b")])),
    ("tags", _vms([("app01", "esx-a"), ("web07", "esx-b")])),
])
def test_members_of_different_names_read_nothing_more_and_have_no_parent_column(run, estate, store, ctx, tool, rows):
    _members(estate, tool, rows)
    answer = _run(run, tool)
    assert CONFIGURATION not in estate.paths("POST")
    assert "parent" not in [one.key for one in store.get_result(ctx, answer.refs_out.result_ref).columns]


def test_ng_not_answering_leaves_the_members_as_listed(run, estate, store, ctx):
    rows = _drives([("F1C4R1", "lib-a"), ("F1C4R1", "lib-b")])
    _members(estate, "custom_groups", rows)
    estate.ng.add("POST", CONFIGURATION, body={"uuids": [row["item_id"] for row in rows], "typed": True,
                                               "properties": []},
                  error={"status": 403, "kind": "status", "body": "forbidden"})
    answer = _run(run, "custom_groups")
    assert len(answer.rows) == 2
    assert "parent" not in [one.key for one in store.get_result(ctx, answer.refs_out.result_ref).columns]
