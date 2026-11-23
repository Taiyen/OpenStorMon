"""An average or a peak over a period is the statistic of the measure NG shows, never NG's other metric whose label
is that measure's label followed by the statistic ('CPU Avg' beside 'CPU'), unless the sentence says that label.

Live, 4 Oct 2026 (Haiku, admin template T04): "Give me a list of HPE Morpheus VME VMs with average CPU% above 35% over
the last 24 hours" read the Morpheus metric 'CPU Avg' averaged over the day (37.2 %) instead of 'CPU' (41.3 %), and
left out a VM above the threshold."""

from __future__ import annotations

from pyxbotagent.testing import tool_ctx

from .conftest import LAST_WEEK, Estate

MEMBERS = [("vm-1", "mysql-002", "esx01"), ("vm-2", "redis-003", "esx02"), ("vm-3", "mongo-007", "esx03")]
SCOPE = {"platform": "morpheus", "kind": "vm"}


def _estate(ng) -> Estate:
    return Estate(ng, class_="virtualization", platform="morpheus", kind="vm", members=MEMBERS,
                  metrics={"cpu_usage_percent": ("CPU", "percent", {"vm-1": 41.3, "vm-2": 40.8, "vm-3": 38.0}),
                           "cpu_usage_avg_percent": ("CPU Avg", "percent", {"vm-1": 37.2, "vm-2": 36.7,
                                                                            "vm-3": 33.1})},
                  labels=("Server", "HPE Morpheus VME", "VM"))


def _refs(run) -> dict[str, str]:
    offered = run("capabilities", {"scope": SCOPE, "query": "CPU"})
    return {one.label: one.ref for one in offered.refs_out.measure_refs}


def test_an_average_read_of_the_avg_variant_is_put_right_to_the_measure_ng_shows(fake_ng, run, refused):
    _estate(fake_ng)
    refs = _refs(run)
    call = {"subject": {"scope": SCOPE}, "measure_ref": refs["CPU Avg"], "period": LAST_WEEK, "values": "avg",
            "filter": {"op": "gt", "value": 35}}
    refusal = refused("read_metrics", call).refusal
    assert refusal.code == "unknown_measure"
    assert refusal.detail["retry_with"] == {**call, "measure_ref": refs["CPU"]}
    assert "CPU Avg" in refusal.message and refs["CPU"] in refusal.detail["next_step"]


def test_the_variant_is_read_when_the_sentence_says_its_label(fake_ng, store, ctx, clock, run):
    from pyxbotagent.tools.measure import _statistic_read_as_variant

    _estate(fake_ng)
    refs = _refs(run)
    held = store.get_measure_ref(ctx, refs["CPU Avg"])
    said = tool_ctx(call=ctx, clock=clock, sentence="average CPU Avg of the Morpheus VMs over the last week")
    _statistic_read_as_variant(said, store, held, "avg")  # no refusal: the person named NG's CPU Avg


def test_another_statistic_than_the_labels_word_is_read_as_sent(fake_ng, store, ctx, clock, run):
    from pyxbotagent.tools.measure import _statistic_read_as_variant

    _estate(fake_ng)
    refs = _refs(run)
    held = store.get_measure_ref(ctx, refs["CPU Avg"])
    said = tool_ctx(call=ctx, clock=clock, sentence="peak CPU of the Morpheus VMs over the last week")
    _statistic_read_as_variant(said, store, held, "max")  # the maximum of CPU Avg is not the average read as it
