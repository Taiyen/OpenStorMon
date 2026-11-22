"""A measuring read checks its scope's words against the NG metadata the thread already holds, before any read: a
word NG does not list is refused with the call put right when the word has one reading, and NG is not asked for
anything more. Without held metadata the words go to NG as they are."""

from __future__ import annotations

import pytest

from pyxbotagent.tools import identity

LAST_DAY = {"kind": "rolling", "rolling": "lastDay"}


def _held_metadata(fake_ng, tctx) -> None:
    fake_ng.add("GET", "architecture/classes", response=[
        {"class": "database", "label": "Database", "active": True},
        {"class": "virtualization", "label": "Virtualization", "active": True}])
    fake_ng.add("GET", "architecture/class/database/hw_types", response=[{"hw_type": "postgres",
                                                                           "label": "PostgreSQL"}])
    fake_ng.add("GET", "architecture/class/virtualization/hw_types", response=[{"hw_type": "vmware",
                                                                                 "label": "VMware"}])
    fake_ng.add("GET", "architecture/class/database/hw_type/postgres/subsystems",
                response=[{"subsystem": "database", "label": "Database"}])
    fake_ng.add("GET", "architecture/class/virtualization/hw_type/vmware/subsystems",
                response=[{"subsystem": "vm", "label": "VM"}])
    meta = identity.ng_metadata(tctx, fake_ng)  # what an earlier read of the thread has read
    for platform in ("postgres", "vmware"):
        meta.kind_keys(platform)


@pytest.mark.parametrize("sent, meant, grain", [
    ({"platform": "postgresql", "kind": "database"}, {"platform": "postgres", "kind": "database"},
     ("postgres", "database", "cpu_usage")),
    ({"platform": "vmware", "kind": "vms"}, {"platform": "vmware", "kind": "vm"},
     ("vmware", "vm", "cpu_utilization_percent")),
])
def test_a_scope_word_ng_does_not_list_is_put_right_before_any_read(kit_m, sent, meant, grain):
    tctx = kit_m.tctx("What was the average CPU of the databases over the last 24 hours?")
    _held_metadata(kit_m.ng, tctx)
    asked = len(kit_m.ng.requests)
    args = {"subject": {"scope": sent}, "measure_ref": kit_m.metric(*grain, "CPU"), "period": LAST_DAY,
            "values": "avg"}

    outcome = kit_m.read(None, args, tctx=tctx)

    assert outcome.refusal_code == "unknown_scope_value"
    assert outcome.refusal.detail["retry_with"]["subject"]["scope"] == meant
    assert len(kit_m.ng.requests) == asked


def test_counterexample_without_held_metadata_the_words_go_to_ng_as_they_are(kit_m):
    args = {"subject": {"scope": {"platform": "postgresql", "kind": "database"}},
            "measure_ref": kit_m.metric("postgres", "database", "cpu_usage", "CPU"), "period": LAST_DAY,
            "values": "avg"}
    start, end = kit_m.window(LAST_DAY)
    body = {"values": "avg", "metric": ["cpu_usage"], "scope": {"kind": "database", "platforms": ["postgresql"]},
            "start": start, "end": end}
    kit_m.aggregate(body, [], platform="postgresql", key="cpu_usage", count=0,
                    error={"status": 400, "kind": "status", "body": "subject.hw_type 'postgresql' is unknown"})
    outcome = kit_m.read(None, args)
    assert not outcome.ok and outcome.refusal_code != "unknown_scope_value"
    assert [path for _method, path, _body in kit_m.ng.requests] == ["exporter/timeseries/aggregate"]


def test_counterexample_a_word_with_no_reading_in_the_held_metadata_is_left_to_ng(kit_m):
    tctx = kit_m.tctx(None)
    _held_metadata(kit_m.ng, tctx)
    args = {"subject": {"scope": {"platform": "hyperv", "kind": "vm"}},
            "measure_ref": kit_m.metric("hyperv", "vm", "cpu_usage", "CPU"), "period": LAST_DAY, "values": "avg"}
    start, end = kit_m.window(LAST_DAY)
    body = {"values": "avg", "metric": ["cpu_usage"], "scope": {"kind": "vm", "platforms": ["hyperv"]},
            "start": start, "end": end}
    kit_m.aggregate(body, [], platform="hyperv", key="cpu_usage", count=0,
                    error={"status": 400, "kind": "status", "body": "subject.hw_type 'hyperv' is unknown"})
    outcome = kit_m.read(None, args, tctx=tctx)
    # the held list may be older than NG's: only NG says a platform it may know is unknown
    assert not outcome.ok and outcome.refusal_code != "unknown_scope_value"
    assert kit_m.ng.requests[-1][1] == "exporter/timeseries/aggregate"
