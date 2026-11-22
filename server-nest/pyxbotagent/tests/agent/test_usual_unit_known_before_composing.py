"""Before composing, the turn reads from the cached definitions which metric NG marks as each family's usual one
(grain_default), for the families of the measures it holds; a kind whose definitions are not cached decides nothing
and NG is not asked."""

from __future__ import annotations

from pyxbotagent.agent.runner import turn_names
from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef
from pyxbotagent.tools import identity

METRICS = "architecture/class/virtualization/hw_type/vmware/subsystem/vm/metrics"
ROWS = [{"metric": "net_bits_in", "label": "Net in", "unit": "bits_per_second", "family": "net",
         "grain_default": True},
        {"metric": "net_bytes_in", "label": "Net in", "unit": "bytes_per_second", "family": "net",
         "grain_default": False},
        {"metric": "cpu_util", "label": "CPU", "unit": "percent", "family": "cpu", "grain_default": True}]


def _measure(store, ctx, key: str, family: str, unit: str, *, platform: str = "vmware") -> str:
    ref = store.allocate_ref(ctx, "m")
    store.put_measure_ref(ctx, MeasureRef(ref=ref, measure_kind="metric", grain=Grain(platform=platform, kind="vm"),
                                          key=key, family=family, unit=unit, label=key, source="ng-metadata",
                                          origin=MeasureOrigin(turn_seq=1, how="capabilities")))
    return ref


def test_the_usual_metric_of_each_family_comes_from_the_cached_definitions(store, ctx, tctx, fake_ng):
    fake_ng.add("GET", METRICS, response=ROWS)
    identity.ng_metadata(tctx, fake_ng).view.metrics("vmware", "vm")  # a capabilities read cached them
    _measure(store, ctx, "net_bytes_in", "net", "bytes_per_second")
    _measure(store, ctx, "cpu_util", "cpu", "percent")
    _measure(store, ctx, "net_rx", "net", "bytes_per_second", platform="hyperv")
    requests = len(fake_ng.requests)
    names = turn_names(tctx, store, set())
    assert names.usual_of("vmware", "vm", "net") == ("net_bits_in", "bits_per_second")
    assert names.usual_of("vmware", "vm", "cpu") == ("cpu_util", "percent")
    # hyperv's definitions are not cached: nothing is known of them, and NG is not asked
    assert names.usual_of("hyperv", "vm", "net") is None and len(fake_ng.requests) == requests
