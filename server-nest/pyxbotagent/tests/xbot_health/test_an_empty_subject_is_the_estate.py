"""A state tool sent an empty subject reads every device, as it does without one."""

from __future__ import annotations

import pytest

from pyxbotagent.testing import StaticCatalog, tool_ctx
from pyxbotagent.tools import state


def _rows(lab, platform):
    s = lab.status
    return [s("d1", "arr-1", "error", platform=platform), s("d2", "arr-2", "ok", platform=platform),
            s("d3", "arr-3", "unknown", platform=platform, ignored=True)]


@pytest.mark.parametrize("platform", ["vmware", "hyperv"])
def test_an_empty_subject_reads_every_device_like_no_subject(ctx, store, fake_ng, clock, lab, platform):
    fake_ng.add("GET", "global_status", response=_rows(lab, platform))
    fake_ng.add("GET", "global_status", response=_rows(lab, platform))
    tctx = tool_ctx(call=ctx, catalog=StaticCatalog(), clock=clock)
    empty = state.health(tctx, store, fake_ng, {"subject": {}, "severity": "error"})
    left_out = state.health(tctx, store, fake_ng, {"severity": "error"})
    assert [row["name"] for row in empty.rows] == [row["name"] for row in left_out.rows] == ["arr-1"]
    assert empty.summary["judged"] == left_out.summary["judged"]
    stored = [store.get_result(ctx, one.refs_out.result_ref) for one in (empty, left_out)]
    assert [one.complete for one in stored] == [True, True]
    assert [one.subject.to_json() for one in stored][0] == [one.subject.to_json() for one in stored][1]


def test_counterexample_a_named_object_is_still_read_alone(ctx, store, fake_ng, clock, lab):
    from pyxbotagent.core.refs import ObjectRef, Origin
    from pyxbotagent.testing import SAMPLE_NOW_MS

    held = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id="d2", class_="virtualization", platform="vmware",
                     kind="vm", name="arr-2", verified_by="search", verified_at=SAMPLE_NOW_MS, status="determined",
                     candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase="arr-2"))
    store.put_object_ref(ctx, held)
    fake_ng.add("GET", "global_status", params={"item_id": "d2"}, response=_rows(lab, "vmware"))
    tctx = tool_ctx(call=ctx, catalog=StaticCatalog(), clock=clock)
    answer = state.health(tctx, store, fake_ng, {"subject": {"object_ref": held.ref}})
    assert [row["name"] for row in answer.rows] == ["arr-2"]
