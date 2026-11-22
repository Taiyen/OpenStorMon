"""NG's self-monitoring keeps its own table sizes as timescaledb rows labelled with a platform's name ('Synology');
no search, listing or suggestion takes them for objects, while NG's own database row and real devices stay."""

from __future__ import annotations

import pytest

from pyxbotagent.tools import identity

PHANTOM = {"item_id": "tsdb-hw-synology", "label": "Synology", "object_id": "timescaledb", "hw_type": "timescaledb",
           "subsystem": "hw_type", "class": "database"}
REAL = {"item_id": "syn-1", "label": "Synology", "hw_type": "synology", "subsystem": "device", "class": "storage"}
NG_DB = {"item_id": "selfmonitdb", "label": "Synology tsdb", "hw_type": "timescaledb", "subsystem": "db",
         "class": "database"}


@pytest.mark.parametrize("platform, kind, kept_out", [
    ("timescaledb", "schema", True), ("timescaledb", "hw_type", True), ("timescaledb", "subsystem", True),
    ("timescaledb", "table", True), ("timescaledb", "db", False), ("synology", "hw_type", False),
    ("synology", "device", False)])
def test_only_the_bookkeeping_grain_of_timescaledb_is_kept_out(platform, kind, kept_out):
    assert identity.ng_bookkeeping(platform, kind) is kept_out
    row = {"item_id": "x", "label": "x", "hw_type_key": platform, "subsystem": kind}
    assert identity.bookkeeping_row(row) is kept_out
    assert (identity.listed_hit(row) is None) is kept_out


def test_a_search_drops_the_bookkeeping_row_and_does_not_count_it(fake_ng):
    params = {"search": "Synology", "limit": 20}
    fake_ng.add("GET", "architecture/search", params=params,
                response={"items": [PHANTOM, REAL, NG_DB], "metadata": {"total": 3}})
    read = identity.read_search(fake_ng, params)
    assert [hit.item_id for hit in read.hits] == ["syn-1", "selfmonitdb"]
    assert (read.total, read.dropped, read.whole) == (2, 0, True)


def test_the_real_synology_is_the_one_object_of_its_name(run, estate, store, ctx):
    estate.search("Synology", PHANTOM, REAL, NG_DB)
    outcome = run("search_objects", {"query": "Synology"}, sentence="How full is Synology?")
    [candidate] = outcome.answer.extras["candidates"]
    assert candidate["status"] == "determined"
    ref = store.get_object_ref(ctx, candidate["ref"])
    assert (ref.item_id, ref.platform, ref.candidates_found) == ("syn-1", "synology", 1)


def _timescaledb(estate) -> None:
    ng = estate.ng
    ng.add("GET", "architecture/classes", response=[{"class": "database", "label": "Database", "active": True}])
    ng.add("GET", "architecture/class/database/hw_types", response=[{"hw_type": "timescaledb", "label": "TimescaleDB"}])
    ng.add("GET", "architecture/class/database/hw_type/timescaledb/subsystems",
           response=[{"subsystem": kind, "label": kind} for kind in ("db", "schema", "hw_type", "subsystem")])


@pytest.mark.parametrize("count_only", [False, True])
def test_listing_timescaledb_platforms_lists_and_counts_no_bookkeeping(run, estate, count_only):
    _timescaledb(estate)
    other = dict(PHANTOM, item_id="tsdb-hw-vmware", label="VMware")
    estate.ng.add("POST", "architecture/items",
                  body={"subject": {"subsystem": "hw_type", "hw_type": "timescaledb"}, "page": 1, "limit": 1000},
                  response={"count": 2, "page": 1, "limit": 1000, "items": [PHANTOM, other]})
    answer = run("list_objects", {"scope": {"platform": "timescaledb", "kind": "hw_type"},
                                  "count_only": count_only}).answer
    assert answer.extras["count"] == 0
    assert "Synology" not in str(answer.to_json()) and "VMware" not in str(answer.to_json())
