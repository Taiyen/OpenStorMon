"""Live 11 Oct (GPT-4.1): "Show the total, used and free capacity of the 3PAR pools" - the capacity table was refused
(NG declares no roles), the model then read 3PAR's own metrics with read_table, sent its drafts in a form compose
refused, and the turn ended saying "the measure asked for is not recorded for these objects". A refusal a later read
of measures followed is no longer why the answer is missing; NG failing always is."""

from __future__ import annotations

from pyxbotagent.agent.runner import reads_after
from pyxbotagent.agent.loop import ToolRefusal
from pyxbotagent.compose.base import SeenRefusal, ended_part
from pyxbotagent.core.model import Grain
from pyxbotagent.core.period import window_of
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef, Subject
from pyxbotagent.testing import tool_ctx

WHY = "NG declares no metric of 3PAR Pools as their total, used or free capacity."


def _allocated(bench) -> str:
    """A read of 3PAR pools' Allocated right now, made by this turn."""
    measure = MeasureRef(ref=bench.store.allocate_ref(bench.ctx, "m"), measure_kind="metric", key="capacity_allocated",
                         grain=Grain(class_="storage", platform="3par", kind="pool"), unit="bytes", label="Allocated",
                         source="ng-metadata", origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    bench.store.put_measure_ref(bench.ctx, measure)
    window = window_of({"kind": "latest"}, timezone=bench.ctx.timezone, now_ms=bench.clock())
    rows = [{"item_id": "p-1", "name": "FC_r6", "platform": "3par", "kind": "pool", "value": 2 ** 40}]
    return bench.result("read_metrics", {"rows": rows}, subject=Subject(measure_refs=[measure.ref]), window=window,
                        rows=1, args={"measure_ref": measure.ref}).ref


def _said(bench, refusal: SeenRefusal) -> str:
    env = bench.env()
    env.refusals = [refusal]
    return ended_part(env, "malformed_request", "invalid", failed=["R-END: invalid"]).claim["text"]


def test_a_refusal_a_later_read_of_measures_followed_is_not_the_reason(bench):
    read = _allocated(bench)
    said = _said(bench, SeenRefusal.of("read_capacity_table", "unknown_measure", WHY, read_after=[read]))
    assert "not recorded" not in said and said.startswith("I could not answer this question: I read "), said
    assert "allocated right now" in said.casefold(), said


def test_with_no_read_after_it_the_refusal_still_says_why(bench):
    _allocated(bench)  # read before the refusal: never taken as answering after it
    said = _said(bench, SeenRefusal.of("read_capacity_table", "unknown_measure", WHY))
    assert "not recorded for these objects" in said, said


def test_only_a_not_recorded_refusal_gives_way_to_a_later_read(bench):
    read = _allocated(bench)
    said = _said(bench, SeenRefusal.of("read_metrics", "ng_error", "NG answered 503", read_after=[read],
                                       detail={"status": 503}))
    assert "I read " not in said and "NG" in said, said


def _read(bench, tool: str, subject: Subject) -> str:
    return bench.result(tool, {"rows": []}, subject=subject).ref


def test_the_reads_after_a_refusal_are_later_reads_of_ng_of_the_platform_and_kind_it_named(bench):
    pools = _read(bench, "read_table", Subject(scope={"platform": "3par", "kind": "pool"}))
    picked = _read(bench, "pick_from_result", Subject(scope={"platform": "3par", "kind": "pool"}))
    hosts = _read(bench, "read_metrics", Subject(scope={"platform": "vmware", "kind": "esxi"}))
    trace = [{"step": 1, "kind": "tool", "tool": None, "ok": False, "refusal_code": "unknown_tool"},
             {"step": 2, "kind": "tool", "tool": "read_capacity_table", "ok": False, "refusal_code": "unknown_measure"},
             {"step": 3, "kind": "tool", "tool": "capabilities", "ok": True, "refs_out": ["m_1"]},
             {"step": 4, "kind": "tool", "tool": "read_metrics", "ok": True, "refs_out": [hosts]},
             {"step": 5, "kind": "tool", "tool": "pick_from_result", "ok": True, "refs_out": [picked]},
             {"step": 6, "kind": "tool", "tool": "read_table", "ok": True, "refs_out": ["s_3", pools]},
             {"step": 7, "kind": "tool", "tool": "read_metrics", "ok": False, "refusal_code": "ng_error"},
             {"step": 8, "kind": "tool", "tool": "read_table", "ok": True, "refs_out": [pools]}]
    refusals = [ToolRefusal("functions.read_table", "unknown_tool", "no such tool", step=1),
                ToolRefusal("read_capacity_table", "unknown_measure", WHY, detail={"grains": [["3par", "pool"]]},
                            step=2),
                ToolRefusal("read_metrics", "ng_error", "NG answered 503", detail={"platform": "3par",
                                                                                   "kind": "pool"}, step=7)]
    tctx = tool_ctx(call=bench.ctx, clock=bench.clock)
    # a read of other objects, a pick from an earlier read and NG failing never put a refusal aside
    assert reads_after(trace, refusals, bench.store, tctx) == [(), (pools, pools), ()]
