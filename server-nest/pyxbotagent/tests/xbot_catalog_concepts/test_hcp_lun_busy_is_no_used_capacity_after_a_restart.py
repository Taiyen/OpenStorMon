"""Recheck of 842de4e238 (11 Oct): after a restart the metadata cache holds only the grain the offer read, so the
check that HCP's LUN busy % is no used capacity found nothing and the family door read it as HCP's used capacity %.
What NG's metadata does not hold yet is read from NG; the family door is taken only when every platform is known."""

from __future__ import annotations

from contextlib import suppress

import pytest

from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef
from pyxbotagent.testing.fake_ng import MissingRecording
from pyxbotagent.tools.measure import AGGREGATE_PATH

from .test_hcp_lun_busy_is_no_used_capacity import CEPH, HCP, THREEPAR, TODAY, _storage


def used_percent(bench) -> MeasureRef:
    used = MeasureRef(ref=bench.store.allocate_ref(bench.ctx, "m"), measure_kind="metric",
                      grain=Grain(class_="storage", platform="3par", kind="volume"), key="capacity_used_percent",
                      family="utilization", unit="percent", label="Capacity Used %", shortcut="%",
                      direction="higher_is_worse", source="ng-metadata",
                      origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    bench.store.put_measure_ref(bench.ctx, used)
    return used


def posted_after_a_cold_offer(bench, grains) -> list:
    _storage(bench, grains)
    bench.run("capabilities", {"scope": {"platform": "3par", "kind": "volume"}})  # only 3PAR's grain held
    used = used_percent(bench)
    with suppress(MissingRecording):
        bench.call("read_metrics", {"subject": {"scope": {"kind": "volume"}}, "measure_ref": used.ref,
                                    "period": TODAY, "ordering": {"direction": "desc", "limit": 10}})
    return [body for method, path, body in bench.ng.requests if method == "POST" and path == AGGREGATE_PATH]


def test_a_cold_cache_never_reads_hcp_lun_busy_as_used_capacity(bench):
    posted = posted_after_a_cold_offer(bench, (("3par", THREEPAR), ("hcp", HCP)))
    assert posted and not any("metric_family" in body for body in posted), posted


def test_counterexample_a_family_the_catalogue_rules_nothing_out_of_is_still_read_by_family(bench):
    posted = posted_after_a_cold_offer(bench, (("3par", THREEPAR), ("ceph", CEPH)))
    assert posted and all(body.get("metric_family") == "utilization" for body in posted), posted
