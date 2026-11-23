"""reports-1: a question about one thing the person named, read whole by its name (a report, a custom group), is
answered by that thing; the answer check never adds 'Which ones are not named here.' to it. A listing of several
things still has to say which of them. Every name and id is made up."""

from __future__ import annotations

import pytest

from pyxbotagent.compose import compose_answer
from pyxbotagent.compose.asked import coverage_gaps
from pyxbotagent.core.refs import Column

WHICH = [{"form": "which", "about": []}]


def _reports(bench, names, *, op, **args):
    rows = [{"report_id": f"r-{name}", "name": name, "status": "enabled", "schedule": None,
             "items": [{"type": "metric", "platform": "ts3500", "kind": "device", "metrics": ["Drives total"]}]}
            for name in names]
    return bench.result("reports", {"rows": rows}, args={"op": op, **args}, rows=len(rows),
                        columns=[Column(key="report_id", label="Id", kind="id"),
                                 Column(key="name", label="Report", kind="text"),
                                 Column(key="status", label="Status", kind="status"),
                                 Column(key="schedule", label="Schedule", kind="text", empty_text="Not scheduled"),
                                 Column(key="items", label="Contents", kind="json", show="export")])


def _groups(bench, names, *, op, **args):
    rows = [{"custom_group_id": f"g-{name}", "name": name, "class": "virtualization", "platform": "vmware",
             "kind": "vm"} for name in names]
    return bench.result("custom_groups", {"rows": rows}, args={"op": op, **args}, rows=len(rows),
                        columns=[Column(key="name", label="Name", kind="text"),
                                 Column(key="platform", label="Platform", kind="text")])


READS = [(_reports, "report", "report"), (_groups, "group", "custom_group")]


def _gaps(bench, *drafts, asked=WHICH):
    env = bench.env(asked=asked)
    composed = compose_answer(list(drafts), env)
    assert all(part.claim["verification"]["passed"] for part in composed.parts), \
        [(part.claim["text"], part.claim["verification"]) for part in composed.parts]
    return coverage_gaps(composed, env)


@pytest.mark.parametrize("read, arg, entity", READS)
def test_one_thing_read_whole_by_its_name_says_which_one(bench, read, arg, entity):
    result = read(bench, ["eegeg"], op="detail", **{arg: "eegeg"})
    assert _gaps(bench, {"kind": "existence", "result_refs": [result.ref], "entity_kind": entity,
                         "row": {"position": 0}}) == []


@pytest.mark.parametrize("read, arg, entity", READS)
def test_counterexample_a_listing_of_several_still_has_to_say_which(bench, read, arg, entity):
    result = read(bench, ["eegeg", "tertete", "restetet"], op="list")
    gaps = _gaps(bench, {"kind": "existence", "result_refs": [result.ref], "entity_kind": entity,
                         "row": {"position": 0}})
    assert [gap.form for gap in gaps] == ["which"]
