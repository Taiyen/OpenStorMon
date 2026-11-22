"""K13: a custom group's class, platform and kind are shown by NG's labels, never by keys, and a group NG keeps for
a whole class says it is for all its platforms; the class is shown beside a platform only where a row names none.
Every name here is made up."""

from __future__ import annotations

from typing import Any

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.testing import StaticCatalog
from pyxbotagent.tools import relations  # noqa: F401 - registers the tools
from pyxbotagent.tools.relations import WHOLE_CLASS

GROUPS = [
    {"custom_group_id": "g-1", "label": "CG_VM", "class": "virtualization", "hw_type": "vmware", "subsystem": "vm",
     "shared": False},
    {"custom_group_id": "g-2", "label": "CG_Virtual", "class": "virtualization", "hw_type": None,
     "subsystem": "datastore", "shared": False},
    {"custom_group_id": "g-3", "label": "CG_Fabric", "class": "san", "hw_type": "sanbrcd", "subsystem": "sanport",
     "shared": True},
]
KEYS = {"virtualization", "vmware", "vm", "datastore", "san", "sanbrcd", "sanport"}


def _table(run, ctx, store, fake_ng, clock) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    answer = run("custom_groups", {"op": "list"}).answer
    ref = answer.refs_out.result_ref
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={ref})
    composed = compose_answer([{"kind": "count", "result_refs": [ref]}], env)
    message = build_message(composed, thread_id=ctx.thread_id, turn_seq=1, created_at=clock(), trace=[], usage=None,
                            turn_ms=0)
    [table] = [block for block in message["blocks"] if block["type"] == "table"]
    return answer.rows, table


def test_every_cell_of_a_group_is_ngs_label_and_a_whole_class_is_all_its_platforms(run, estate, ctx, store, fake_ng,
                                                                                    clock):
    estate.architecture().ng.add("GET", "custom_groups", response=GROUPS)
    rows, table = _table(run, ctx, store, fake_ng, clock)
    by_name = {row["name"]: row for row in rows}
    assert (by_name["CG_VM"]["class_label"], by_name["CG_VM"]["platform_label"],
            by_name["CG_VM"]["kind_label"]) == ("Virtualization", "VMware", "VMs")
    assert by_name["CG_Fabric"]["kind_label"] == "Ports"
    # NG keeps this group for the whole class: its kind is labelled on a platform of that class
    assert by_name["CG_Virtual"]["kind_label"] == "Datastores"
    assert by_name["CG_Virtual"]["platform_cell"] == {"text": WHOLE_CLASS}
    keys = [one["key"] for one in table["config"]["columns"]]
    cells = [dict(zip(keys, row)) for row in table["config"]["rows_inline"]]
    shown = [cell[key] for cell in cells for key in ("class", "platform", "kind")]
    texts = [one["text"] if isinstance(one, dict) else one for one in shown]
    assert not KEYS & set(texts), texts
    assert WHOLE_CLASS in texts
    # a row names no platform, so the class is shown beside it
    assert next(one for one in table["config"]["columns"] if one["key"] == "class").get("show") is None


def test_counterexample_when_every_group_names_its_platform_the_class_goes_to_the_export(run, estate, ctx, store,
                                                                                         fake_ng, clock):
    estate.architecture().ng.add("GET", "custom_groups", response=[GROUPS[0], GROUPS[2]])
    _rows, table = _table(run, ctx, store, fake_ng, clock)
    columns = {one["key"]: one for one in table["config"]["columns"]}
    assert columns["class"].get("show") == "export" and columns["platform"].get("show") is None
