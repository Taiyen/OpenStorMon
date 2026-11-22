"""A scope's class follows its platform in NG's metadata; a mismatched class word gives way to the platform's own."""

from __future__ import annotations

import pytest

from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.testing import StaticCatalog, tool_ctx
from pyxbotagent.tools import identity
from pyxbotagent.tools.measure import _scope_of


@pytest.fixture(autouse=True)
def metadata_cache(clock):
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    yield cache
    identity.use_metadata_cache(None)


def _architecture(fake_ng):
    fake_ng.add("GET", "architecture/classes", response=[
        {"class": "virtualization", "label": "Virtualization", "active": True},
        {"class": "server", "label": "Server", "active": True}])
    fake_ng.add("GET", "architecture/class/virtualization/hw_types", response=[{"hw_type": "vmware",
                                                                                 "label": "VMware"}])
    fake_ng.add("GET", "architecture/class/server/hw_types", response=[{"hw_type": "power", "label": "IBM Power"}])


def _held(ctx, clock, fake_ng):
    tctx = tool_ctx(call=ctx, catalog=StaticCatalog(), clock=clock)
    _architecture(fake_ng)
    identity.ng_metadata(tctx, fake_ng)  # what a read of the scope has already read
    return tctx


def _class(tctx, store, asked, platforms):
    return _scope_of(tctx, store, {"kind": "vm", "platforms": platforms, **({"class": asked} if asked else {})}).class_


def test_the_class_ng_receives_is_the_platforms_own(ctx, clock, store, fake_ng):
    tctx = _held(ctx, clock, fake_ng)
    assert _class(tctx, store, "server", ["vmware"]) == "virtualization"
    assert _class(tctx, store, None, ["vmware"]) == "virtualization"
    assert _class(tctx, store, "virtualization", ["vmware"]) == "virtualization"


def test_counterexample_without_ngs_metadata_the_class_goes_as_sent(ctx, clock, store):
    tctx = tool_ctx(call=ctx, catalog=StaticCatalog(), clock=clock)
    assert _class(tctx, store, "server", ["vmware"]) == "server"
    assert _class(tctx, store, None, ["vmware"]) is None


def test_counterexample_a_platform_ng_does_not_list_keeps_the_class_as_sent(ctx, clock, store, fake_ng):
    tctx = _held(ctx, clock, fake_ng)
    assert _class(tctx, store, "server", ["hyperv"]) == "server"


def test_counterexample_platforms_of_two_classes_name_no_class_and_no_platform_keeps_the_word(ctx, clock, store,
                                                                                              fake_ng):
    tctx = _held(ctx, clock, fake_ng)
    assert _class(tctx, store, "server", ["vmware", "power"]) is None
    assert _class(tctx, store, "server", []) == "server"
