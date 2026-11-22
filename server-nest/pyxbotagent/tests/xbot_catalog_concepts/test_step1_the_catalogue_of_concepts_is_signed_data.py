"""Step 1: concepts, bindings and gaps are signed catalogue files, read by the catalogue and checked against NG."""

from __future__ import annotations

import logging

from pyxbotagent.catalog import DEFAULT_DIR, read_catalog_files
from pyxbotagent.testing import tool_ctx
from pyxbotagent.tools.catalog_reads import held_by_ng

from .conftest import grain_path


def test_the_three_files_are_signed_beside_the_others_and_read_as_entries(signed_catalog):
    files = read_catalog_files(DEFAULT_DIR)
    assert {"concepts", "bindings", "gaps"} <= set(files.entries)
    assert signed_catalog.concept("txid_wraparound").aggregation["across_objects"] == "max"
    assert signed_catalog.concept("fan_speed").name == "fan speed"
    [size] = signed_catalog.bindings_of("3par", "volume", "size")
    assert size.unit_fix == {"unit": "MiB"} and size.ng_unit is None and size.proven
    [copy] = signed_catalog.bindings_of("vmware", "datastore", "ds_provisioned")
    assert copy.do_not_use["instead"] == {"measure_kind": "metric", "key": "disk_provisioned"}
    assert signed_catalog.concepts_named("fan speed") == ["fan_speed"]
    [gap] = signed_catalog.gaps_of("3par", "device", "uptime")
    assert gap.verdict == "not_collected"


def test_a_fix_stands_only_where_every_proven_binding_says_it(signed_catalog):
    # NG's bytes are right for RDS (the collector multiplies by 1024^3); only an unverified binding said GB on gcloud
    assert all(one.unit_fix is None for one in signed_catalog.bindings_of("aws", "rds", "storage"))
    assert all(one.unit_fix is None for one in signed_catalog.bindings_of("gcloud", "database", "dataDiskSizeGb"))


def test_a_gap_ng_holds_elsewhere_or_a_binding_contradicts_is_left_out(signed_catalog):
    # 3PAR's health blob carries port and disk states, NetApp's a fan fault, Rubrik's its backup results
    assert not signed_catalog.gaps_of("3par", None, "port_state")
    assert not signed_catalog.gaps_of("netapp", None, "fan_speed")
    assert not signed_catalog.gaps_of("rubrik", None, "job_last_result")
    assert not signed_catalog.gaps_of("commvault", "storagepool", "capacity_free")
    assert not signed_catalog.gaps_of("kubernetes", "persistentvolume", "capacity_total")
    assert signed_catalog.gaps_of("sanbrcd", None, "fan_speed")


def test_the_same_signed_files_are_checked_once():
    assert read_catalog_files(DEFAULT_DIR) is read_catalog_files(DEFAULT_DIR)


def test_a_binding_ng_does_not_declare_is_not_used_and_logged_once(bench, ctx, clock, caplog):
    bench.architecture().definitions("vmware", "datastore", metrics=[{"metric": "disk_used", "label": "Used"}])
    tctx = tool_ctx(call=ctx, catalog=bench.catalog, clock=clock)
    with caplog.at_level(logging.WARNING, logger="pyxbotagent.tools.catalog"):
        assert held_by_ng(tctx, bench.ng, "vmware", "datastore", "metric", "disk_used")
        assert not held_by_ng(tctx, bench.ng, "vmware", "datastore", "metric", "disk_provisioned")
        assert not held_by_ng(tctx, bench.ng, "vmware", "datastore", "metric", "disk_provisioned")
    assert sum("disk_provisioned" in one.getMessage() for one in caplog.records) == 1
    reads = [path for method, path, _body in bench.ng.requests if path == grain_path("vmware", "datastore", "metrics")]
    assert len(reads) == 1
