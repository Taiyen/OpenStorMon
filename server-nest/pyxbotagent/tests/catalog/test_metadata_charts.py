"""The titles NG puts on its pages of a kind (charts, tabs, tables) are read from NG at run time, once per revision of
its definitions; an NG that does not state them yet has none, and nothing else changes."""

from __future__ import annotations

import pytest

from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.catalog.metadata import grain_path, version_path

CLASSES = [{"class": "lan", "label": "LAN", "active": True}]
PLATFORMS = [{"hw_type": "fortigate", "label": "FortiGate"}]
CHARTS_PATH = grain_path("lan", "fortigate", "device", "charts")
#: FortiGate's device chart as NG's definition declares it (Lan.ts): drawn from the physical interfaces, as a total.
WAN = {"title": "WAN Data [b]", "within": None, "place": "overview", "children": True, "total": True,
       "metrics": [{"metric": "bits_data_in", "subsystem": "physical"},
                   {"metric": "bits_data_out", "subsystem": "physical"}]}


def _top(fake_ng, *revisions: str) -> None:
    fake_ng.add("GET", "architecture/classes", response=CLASSES)
    fake_ng.add("GET", "architecture/class/lan/hw_types", response=PLATFORMS)
    for one in revisions:
        fake_ng.add("GET", version_path(), response={"statusCode": 200, "data": {"definitions_revision": one}})


def _asked(fake_ng, path: str) -> int:
    return sum(1 for _method, asked, _payload in fake_ng.requests if asked == path)


@pytest.fixture
def cache(clock) -> NgMetadataCache:
    return NgMetadataCache(clock=clock, revision_every_s=60)


def test_a_versioned_ng_states_its_page_titles_and_they_are_kept(cache, ctx, fake_ng):
    _top(fake_ng, "r1")
    fake_ng.add("GET", CHARTS_PATH, response={"statusCode": 200, "data": [WAN]})
    view = cache.view(ctx, fake_ng)
    assert view.charts("fortigate", "device") == [WAN]
    assert cache.view(ctx, fake_ng).charts("fortigate", "device") == [WAN]
    assert _asked(fake_ng, CHARTS_PATH) == 1
    assert view.snapshot()["charts_by_grain"] == {"fortigate/device": [WAN]}


def test_a_new_revision_reads_the_titles_again(cache, ctx, fake_ng, clock):
    _top(fake_ng, "r1", "r2")
    renamed = {**WAN, "title": "WAN Traffic [b]"}
    fake_ng.add("GET", CHARTS_PATH, response=[WAN])
    fake_ng.add("GET", CHARTS_PATH, response=[renamed])
    assert cache.view(ctx, fake_ng).charts("fortigate", "device") == [WAN]
    clock.advance(60_000)
    assert cache.view(ctx, fake_ng).charts("fortigate", "device") == [renamed]


@pytest.mark.parametrize("status", [404, 405])
def test_an_ng_without_the_route_has_no_titles_and_is_asked_once(cache, ctx, fake_ng, status):
    _top(fake_ng, "r1")
    fake_ng.add("GET", CHARTS_PATH, error={"status": status})
    view = cache.view(ctx, fake_ng)
    assert view.charts("fortigate", "device") == []
    assert view.charts("fortigate", "device") == []
    assert _asked(fake_ng, CHARTS_PATH) == 1


def test_counterexample_an_ng_that_names_no_revision_is_never_asked(clock, ctx, fake_ng):
    _top(fake_ng)
    legacy = NgMetadataCache(clock=clock)
    assert legacy.view(ctx, fake_ng).charts("fortigate", "device") == []
    assert _asked(fake_ng, CHARTS_PATH) == 0


def test_counterexample_another_failure_is_no_answer_and_is_not_kept(cache, ctx, fake_ng):
    from pyxbotagent.core.errors import NgError

    _top(fake_ng, "r1")
    fake_ng.add("GET", CHARTS_PATH, error={"status": 500})
    fake_ng.add("GET", CHARTS_PATH, response=[WAN])
    view = cache.view(ctx, fake_ng)
    with pytest.raises(NgError):
        view.charts("fortigate", "device")
    assert view.charts("fortigate", "device") == [WAN]
