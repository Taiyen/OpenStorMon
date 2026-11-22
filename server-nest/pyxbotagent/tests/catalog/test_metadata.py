from __future__ import annotations

import pytest

from pyxbotagent.catalog import DAY_MS, CatalogView, NgMetadataCache, catalog_for, load_catalog
from pyxbotagent.catalog.metadata import family_default_of, grain_default_of
from pyxbotagent.core import schemas
from pyxbotagent.core.bounds import sha256_of
from pyxbotagent.core.catalog_api import Catalog
from pyxbotagent.core.errors import NgError
from pyxbotagent.testing import StaticCatalog, chat_context

# NG 404s hw_types for a class nobody uses, so "database" here has none recorded
CLASSES = [{"class": "virtualization", "label": "Server", "active": True},
           {"class": "backup", "label": "Backup", "active": True},
           {"class": "database", "label": "Database", "active": False}]
VIRT = [{"hw_type": "vmware", "label": "VMware"}, {"hw_type": "windows", "label": "Windows / Hyper-V"}]
BACKUP = [{"hw_type": "veeam", "label": "Veeam B&R"}, {"hw_type": "veeambr", "label": "Veeam B&R 13"}]
KINDS = {
    ("virtualization", "vmware"): [{"subsystem": "vm", "label": "VM"}, {"subsystem": "datastore", "label": "Datastore"},
                                   {"subsystem": "datacenter", "label": "Datacenter"}],
    ("virtualization", "windows"): [{"subsystem": "vm", "label": "VM"}],
    ("backup", "veeam"): [{"subsystem": "job", "label": "Job"}],
    ("backup", "veeambr"): [{"subsystem": "job", "label": "Job"}],
}


def _record_top(fake_ng, *, virt=VIRT):
    fake_ng.add("GET", "architecture/classes", response=CLASSES)
    fake_ng.add("GET", "architecture/class/virtualization/hw_types", response=virt)
    fake_ng.add("GET", "architecture/class/backup/hw_types", response=BACKUP)


def _record_kinds(fake_ng):
    for (class_, platform), rows in KINDS.items():
        fake_ng.add("GET", f"architecture/class/{class_}/hw_type/{platform}/subsystems", response=rows)


@pytest.fixture
def cache(clock) -> NgMetadataCache:
    return NgMetadataCache(clock=clock)


def test_the_key_is_ngs_own_answer_and_a_user_is_served_from_memory(cache, ctx, fake_ng):
    _record_top(fake_ng)
    view = cache.view(ctx, fake_ng)
    assert view.version == sha256_of({"classes": CLASSES, "hw_types": {"virtualization": VIRT, "backup": BACKUP}})
    assert view.platform_names()["veeambr"] == "Veeam B&R 13"
    assert view.class_of("windows") == "virtualization"
    asked = len(fake_ng.requests)
    assert asked == 3
    assert [row["class"] for row in view.classes()] == ["virtualization", "backup", "database"]
    assert not any("class/database/" in path for _, path, _ in fake_ng.requests)
    assert cache.view(ctx, fake_ng).version == view.version
    assert len(fake_ng.requests) == asked


def test_users_who_see_the_same_share_one_entry(cache, ctx, fake_ng):
    _record_top(fake_ng)
    _record_kinds(fake_ng)
    first = cache.view(ctx, fake_ng)
    assert first.kind_keys("vmware") == ["vm", "datastore", "datacenter"]
    other = cache.view(chat_context(user_id=8), fake_ng)
    assert other.version == first.version and cache.keys() == [first.version]
    before = len(fake_ng.requests)
    assert other.kind_keys("vmware") == ["vm", "datastore", "datacenter"]
    assert len(fake_ng.requests) == before


def test_an_entry_lives_a_day_and_a_new_answer_starts_a_new_entry(cache, ctx, fake_ng, clock):
    _record_top(fake_ng)
    grown = VIRT + [{"hw_type": "nutanix", "label": "Nutanix"}]
    fake_ng.add("GET", "architecture/class/virtualization/hw_types", response=grown)
    first = cache.view(ctx, fake_ng)
    clock.advance(DAY_MS - 1)
    assert cache.view(ctx, fake_ng).version == first.version
    clock.advance(1)
    second = cache.view(ctx, fake_ng)
    assert second.version != first.version
    assert "nutanix" in second.platform_keys() and "nutanix" not in first.platform_keys()
    assert cache.keys() == [second.version]


def test_metrics_and_properties_are_read_once_per_grain(cache, ctx, fake_ng):
    _record_top(fake_ng)
    metrics = [{"metric": "cpu_percent", "label": "CPU", "shortcut": None, "unit": "%"}]
    fake_ng.add("GET", "architecture/class/virtualization/hw_type/vmware/subsystem/vm/metrics", response=metrics)
    fake_ng.add("GET", "architecture/class/virtualization/hw_type/vmware/subsystem/vm/properties",
                params={"typed": True}, response=[{"property_name": "os", "label": "OS", "type": "string"}])
    view = cache.view(ctx, fake_ng)
    assert view.metrics("vmware", "vm") == metrics
    assert view.properties("vmware", "vm")[0]["property_name"] == "os"
    before = len(fake_ng.requests)
    view.metrics("vmware", "vm")
    view.properties("vmware", "vm")
    assert len(fake_ng.requests) == before
    assert view.metrics("nosuch", "vm") == [] and len(fake_ng.requests) == before
    schemas.validate(view.snapshot(), "catalog#/$defs/NgMetadataCache")


def test_a_failed_read_reaches_the_tool_and_is_not_cached(cache, ctx, fake_ng):
    _record_top(fake_ng)
    path = "architecture/class/backup/hw_type/veeam/subsystems"
    fake_ng.add("GET", path, error={"status": 500, "body": "boom"})
    fake_ng.add("GET", path, response=KINDS[("backup", "veeam")])
    view = cache.view(ctx, fake_ng)
    with pytest.raises(NgError):
        view.kinds("veeam")
    assert view.kind_keys("veeam") == ["job"]


def test_the_catalog_a_user_sees_adds_ngs_names_and_spreads_kind_words(cache, ctx, fake_ng):
    _record_top(fake_ng)
    _record_kinds(fake_ng)
    view = catalog_for(load_catalog(None), ctx, fake_ng, cache=cache)
    assert isinstance(view, Catalog) and isinstance(view, CatalogView)
    assert view.platforms_by_word("windows / hyper-v") == ["windows"]
    assert view.platforms_by_word("hyperv") == ["windows"]
    assert view.kinds_by_word("datacenter") == [("vmware", "datacenter")]
    assert view.kinds_by_word("Datastore") == [("vmware", "datastore")]
    assert view.siblings("veeam") == ["veeambr"]
    assert view.ng_metadata_version() == view.metadata.version
    assert view.catalog_version() == load_catalog(None).catalog_version()


def test_the_view_works_over_any_catalog(cache, ctx, fake_ng):
    _record_top(fake_ng)
    view = catalog_for(StaticCatalog(platform_words={"esx": ["vmware"]}), ctx, fake_ng, cache=cache)
    assert view.platforms_by_word("esx") == ["vmware"]
    assert view.platforms_by_word("VMware") == ["vmware"]
    assert view.platform_names()["windows"] == "Windows / Hyper-V"


# metric rows shaped as a newer NG returns them (family per metric, plus the kind's usual-measure mark)
FAMILY_ROWS = [
    {"metric": "cpu_utilization_cores", "label": "Usage", "shortcut": None, "unit": "cpu_core",
     "family": "cpu_consumption", "grain_default": False},
    {"metric": "cpu_utilization_percent", "label": "Usage", "shortcut": "%", "unit": "percent",
     "family": "cpu_utilization", "grain_default": True},
    {"metric": "cpu_ready", "label": "CPU ready", "shortcut": None, "unit": "percent", "family": None,
     "grain_default": False},
]
VM_METRICS = "architecture/class/virtualization/hw_type/vmware/subsystem/vm/metrics"


def test_metric_rows_carry_ngs_family_and_usual_mark_as_ng_gave_them(cache, ctx, fake_ng):
    _record_top(fake_ng)
    fake_ng.add("GET", VM_METRICS, response=FAMILY_ROWS)
    view = cache.view(ctx, fake_ng)
    assert view.metrics("vmware", "vm") == FAMILY_ROWS
    snapshot = view.snapshot()
    assert snapshot["families"] == ["cpu_consumption", "cpu_utilization"]
    schemas.validate(snapshot, "catalog#/$defs/NgMetadataCache")


def test_the_view_takes_the_kinds_usual_measure_from_ngs_metadata_before_the_catalog(cache, ctx, fake_ng):
    _record_top(fake_ng)
    fake_ng.add("GET", VM_METRICS, response=FAMILY_ROWS)
    view = catalog_for(StaticCatalog(), ctx, fake_ng, cache=cache)
    assert view.default_measure("vmware", "vm") == "cpu_utilization_percent"


def test_counterexample_without_ngs_mark_the_view_has_no_usual_measure(cache, ctx, fake_ng):
    _record_top(fake_ng)
    unmarked = [{key: value for key, value in row.items() if key != "grain_default"} for row in FAMILY_ROWS]
    fake_ng.add("GET", VM_METRICS, response=unmarked)
    view = catalog_for(load_catalog(None), ctx, fake_ng, cache=cache)
    assert view.default_measure("vmware", "vm") is None
    assert view.metadata.snapshot()["families"] == ["cpu_consumption", "cpu_utilization"]


def test_counterexample_two_usual_measures_marked_decide_nothing(cache, ctx, fake_ng):
    _record_top(fake_ng)
    twice = [dict(row, grain_default=row["metric"] != "cpu_ready") for row in FAMILY_ROWS]
    fake_ng.add("GET", VM_METRICS, response=twice)
    assert catalog_for(StaticCatalog(), ctx, fake_ng, cache=cache).default_measure("vmware", "vm") is None


def test_the_kinds_usual_measure_comes_only_from_its_own_mark_not_from_a_familys(cache, ctx, fake_ng):
    # both usual marks as a newer NG gives them: the kind's CPU %, and each family's own usual metric
    _record_top(fake_ng)
    marked = [dict(row, family_default=row["family"] is not None) for row in FAMILY_ROWS]
    fake_ng.add("GET", VM_METRICS, response=marked)
    assert catalog_for(StaticCatalog(), ctx, fake_ng, cache=cache).default_measure("vmware", "vm") == \
        "cpu_utilization_percent"


def test_counterexample_a_kind_whose_only_mark_is_a_familys_usual_unit_has_no_usual_measure(cache, ctx, fake_ng):
    _record_top(fake_ng)
    unit_only = [dict(row, grain_default=False, family_default=row["metric"] == "cpu_utilization_cores")
                 for row in FAMILY_ROWS]
    fake_ng.add("GET", VM_METRICS, response=unit_only)
    assert catalog_for(StaticCatalog(), ctx, fake_ng, cache=cache).default_measure("vmware", "vm") is None


def test_a_familys_usual_metric_is_its_own_mark_and_an_older_ng_said_it_with_the_kinds_mark():
    newer = [{"metric": "bits_data_in", "grain_default": False, "family_default": True},
             {"metric": "data_in", "grain_default": False, "family_default": False}]
    assert (family_default_of(newer), grain_default_of(newer)) == ("bits_data_in", None)
    older = [{"metric": "bits_data_in", "grain_default": True}, {"metric": "data_in", "grain_default": False}]
    assert family_default_of(older) == "bits_data_in"
    # counterexample: two marked decide nothing
    assert family_default_of([dict(row, family_default=True) for row in newer]) is None
