from __future__ import annotations

import threading

import pytest

from pyxbotagent.catalog import NgMetadataCache, metadata
from pyxbotagent.catalog.metadata import LEGACY_TTL_MS, Definitions, check_service_revisions, version_path
from pyxbotagent.testing import chat_context

CLASSES = [{"class": "virtualization", "label": "Virtualization", "active": True}]
VIRT = [{"hw_type": "vmware", "label": "VMware"}]
METRICS_PATH = "architecture/class/virtualization/hw_type/vmware/subsystem/vm/metrics"
METRICS = [{"metric": "cpu_percent", "label": "CPU", "shortcut": None, "unit": "percent", "precision": 1}]


def _top(fake_ng, virt=VIRT) -> None:
    fake_ng.add("GET", "architecture/classes", response=CLASSES)
    fake_ng.add("GET", "architecture/class/virtualization/hw_types", response=virt)


def _revision(fake_ng, *revisions: str) -> None:
    for one in revisions:
        fake_ng.add("GET", version_path(), response={"statusCode": 200, "data": {"definitions_revision": one}})


def _asked(fake_ng, path: str) -> int:
    return sum(1 for _method, asked, _payload in fake_ng.requests if asked == path)


@pytest.fixture
def cache(clock) -> NgMetadataCache:
    return NgMetadataCache(clock=clock, revision_every_s=60)


def test_the_revision_is_asked_at_most_once_a_minute_while_in_use(cache, ctx, fake_ng, clock):
    _top(fake_ng)
    _revision(fake_ng, "r1")
    fake_ng.add("GET", METRICS_PATH, response=METRICS)
    view = cache.view(ctx, fake_ng)
    assert view.metrics("vmware", "vm") == METRICS
    assert _asked(fake_ng, version_path()) == 1
    clock.advance(30_000)
    assert cache.view(ctx, fake_ng).metrics("vmware", "vm") == METRICS
    assert _asked(fake_ng, version_path()) == 1
    clock.advance(30_000)
    again = cache.view(ctx, fake_ng)
    assert _asked(fake_ng, version_path()) == 2
    assert again.metrics("vmware", "vm") == METRICS and _asked(fake_ng, METRICS_PATH) == 1
    assert cache.diagnostics()["installations_by_mode"] == {"versioned": 1}


def test_a_new_revision_starts_the_definitions_anew_without_a_restart(cache, ctx, fake_ng, clock):
    _top(fake_ng)
    _revision(fake_ng, "r1", "r2")
    changed = [{**METRICS[0], "label": "CPU usage"}]
    fake_ng.add("GET", METRICS_PATH, response=METRICS)
    fake_ng.add("GET", METRICS_PATH, response=changed)
    first = cache.view(ctx, fake_ng)
    assert first.metrics("vmware", "vm") == METRICS
    clock.advance(60_000)
    second = cache.view(ctx, fake_ng)
    assert second.version != first.version
    assert second.metrics("vmware", "vm") == changed and _asked(fake_ng, METRICS_PATH) == 2
    assert first.entry.definitions is not second.entry.definitions


def test_definitions_are_shared_per_installation_whatever_each_user_sees(cache, fake_ng):
    from pyxbotagent.testing import FakeNg

    _top(fake_ng)
    _revision(fake_ng, "r1")
    fake_ng.add("GET", METRICS_PATH, response=METRICS)
    one = cache.view(chat_context(user_id=1), fake_ng)
    assert one.metrics("vmware", "vm") == METRICS
    # theirs has no response recorded for METRICS_PATH, so a re-read here would fail the test
    theirs = FakeNg()
    _top(theirs, VIRT + [{"hw_type": "hyperv", "label": "Hyper-V"}])
    other = cache.view(chat_context(user_id=2), theirs)
    assert other.version != one.version
    assert other.metrics("vmware", "vm") == METRICS and _asked(fake_ng, METRICS_PATH) == 1


def test_another_installation_reads_its_own_definitions(cache, fake_ng):
    _top(fake_ng)
    _revision(fake_ng, "r1")
    fake_ng.add("GET", METRICS_PATH, response=METRICS)
    cache.view(chat_context(), fake_ng).metrics("vmware", "vm")
    cache.view(chat_context(installation_id="other-db"), fake_ng).metrics("vmware", "vm")
    assert _asked(fake_ng, METRICS_PATH) == 2


def test_an_older_ng_without_a_version_is_trusted_for_a_limited_time_and_said_so(cache, ctx, fake_ng, clock):
    _top(fake_ng)
    fake_ng.add("GET", version_path(), error={"status": 404, "body": "Cannot GET"})
    fake_ng.add("GET", METRICS_PATH, response=METRICS)
    cache.view(ctx, fake_ng).metrics("vmware", "vm")
    assert cache.diagnostics()["installations_by_mode"] == {"legacy": 1}
    clock.advance(LEGACY_TTL_MS - 1)
    cache.view(ctx, fake_ng).metrics("vmware", "vm")
    assert _asked(fake_ng, METRICS_PATH) == 1
    clock.advance(1)
    cache.view(ctx, fake_ng).metrics("vmware", "vm")
    assert _asked(fake_ng, METRICS_PATH) == 2


def test_a_version_that_cannot_be_read_keeps_what_is_held_and_is_never_a_revision(cache, ctx, fake_ng, clock):
    _top(fake_ng)
    # NG fails on the first ask and names its revision on the next one
    fake_ng.add("GET", version_path(), error={"status": 500, "body": "boom"})
    _revision(fake_ng, "r1")
    fake_ng.add("GET", METRICS_PATH, response=METRICS)
    view = cache.view(ctx, fake_ng)
    assert view.metrics("vmware", "vm") == METRICS
    said = cache.diagnostics()
    assert said["installations_by_mode"] == {"unknown": 1} and said["last_check_failed"] == 1
    clock.advance(10_000)
    cache.view(ctx, fake_ng)
    assert _asked(fake_ng, version_path()) == 1  # asked again only after the interval
    clock.advance(60_000)
    cache.view(ctx, fake_ng)
    assert cache.diagnostics()["installations_by_mode"] == {"versioned": 1}


def test_without_revision_checks_ng_is_never_asked_for_a_version(clock, ctx, fake_ng):
    cache = NgMetadataCache(clock=clock)
    _top(fake_ng)
    cache.view(ctx, fake_ng)
    clock.advance(120_000)
    cache.view(ctx, fake_ng)
    assert _asked(fake_ng, version_path()) == 0 and cache.diagnostics()["revision_checks"] == "off"


def test_two_calls_for_one_definition_share_one_read():
    held = Definitions()
    table: dict = {}
    started, release = threading.Event(), threading.Event()
    reads: list[str] = []

    def read():
        reads.append("read")
        started.set()
        release.wait(5)
        return [{"metric": "cpu_percent"}]

    answers: list = []
    first = threading.Thread(target=lambda: answers.append(held.load(table, "vmware/vm", read)))
    first.start()
    started.wait(5)
    second = threading.Thread(target=lambda: answers.append(held.load(table, "vmware/vm", read)))
    second.start()
    release.set()
    first.join(5)
    second.join(5)
    assert reads == ["read"] and answers == [[{"metric": "cpu_percent"}]] * 2


def test_the_service_checks_every_minute_whatever_the_environment_says(monkeypatch):
    monkeypatch.setenv("PYXBOT_AGENT_METADATA_CHECK_S", "0")
    monkeypatch.setattr(metadata, "DEFAULT_CACHE", NgMetadataCache())
    check_service_revisions()
    assert metadata.DEFAULT_CACHE.checks_revisions and metadata.DEFAULT_CACHE._every_ms == 60_000
