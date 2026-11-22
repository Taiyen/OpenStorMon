"""WAN words of the catalog name FortiGate's own kinds: "wan"/"sd-wan"/"sdwan" its SD-WAN members, "link monitor"/
"link health" its link monitors, "wan interface(s)"/"wan port(s)" its physical interfaces."""

from __future__ import annotations

import pytest

from pyxbotagent.catalog import CatalogView, NgMetadataCache, load_catalog
from pyxbotagent.testing import FakeNg, tool_ctx
from pyxbotagent.tools.identity import NgMetadata, read_as_vocabulary

KINDS = {"fortigate": [{"subsystem": "device", "label": "Device"}, {"subsystem": "physical", "label": "Interface"},
                       {"subsystem": "sdwanmember", "label": "SD-WAN"}, {"subsystem": "linkmonitor", "label": "Link"}],
         "lancisco": [{"subsystem": "device", "label": "Device"}, {"subsystem": "physical", "label": "Interface"}]}
NAMES = {"fortigate": "FortiGate", "lancisco": "Cisco"}

WORDS = [
    *[(word, "sdwanmember") for word in ("wan", "WAN", "sd-wan", "SD-WAN", "sdwan", "SDWAN", "sd wan",
                                         "SD-WAN members")],
    *[(word, "linkmonitor") for word in ("link monitor", "Link Monitors", "link-monitor", "link health")],
    *[(word, "physical") for word in ("wan interface", "WAN interfaces", "wan port", "wan ports")],
]


@pytest.fixture(scope="module")
def catalog():
    return load_catalog(None)


def _meta(ctx, clock, platforms=("fortigate", "lancisco")) -> NgMetadata:
    ng = FakeNg()
    ng.add("GET", "architecture/classes", response=[{"class": "lan", "label": "LAN", "active": True}])
    ng.add("GET", "architecture/class/lan/hw_types",
           response=[{"hw_type": one, "label": NAMES[one]} for one in platforms])
    for one in platforms:
        ng.add("GET", f"architecture/class/lan/hw_type/{one}/subsystems", response=KINDS[one])
    return NgMetadata(NgMetadataCache(clock=clock).view(ctx, ng))


@pytest.mark.parametrize("word, kind", WORDS)
def test_a_wan_word_names_its_fortigate_kind(catalog, ctx, clock, word, kind):
    assert catalog.kinds_by_word(word) == [("fortigate", kind)]
    meta = _meta(ctx, clock)
    tctx = tool_ctx(call=ctx, sentence=f"show {word} of FgT1", catalog=catalog, clock=clock)
    for named in ((), ("fortigate",)):
        readings = read_as_vocabulary(tctx, meta, word, platforms=named)
        assert [(one.as_, one.kind, one.platforms) for one in readings] == [("kind", kind, ("fortigate",))]


def test_the_view_over_ngs_kinds_keeps_the_pair(catalog, ctx, clock):
    view = CatalogView(catalog, _meta(ctx, clock).view)
    assert view.kinds_by_word("sdwan") == [("fortigate", "sdwanmember")]
    assert view.kinds_by_word("link health") == [("fortigate", "linkmonitor")]
    assert view.kinds_by_word("wan ports") == [("fortigate", "physical")]


def test_counterexample_without_a_fortigate_a_wan_word_names_no_kind(catalog, ctx, clock):
    meta = _meta(ctx, clock, platforms=("lancisco",))
    tctx = tool_ctx(call=ctx, sentence="show wan interfaces", catalog=catalog, clock=clock)
    for word in ("wan", "sd-wan", "link monitor", "wan interfaces"):
        assert read_as_vocabulary(tctx, meta, word) == []
    # the Cisco word stays Cisco's
    assert [(one.kind, one.platforms) for one in read_as_vocabulary(tctx, meta, "lan interface")] == [
        ("physical", ("lancisco",))]
