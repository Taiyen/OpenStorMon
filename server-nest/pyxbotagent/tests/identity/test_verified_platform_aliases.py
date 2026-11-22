"""Q09a aliases name existing NG platforms, while longer object names keep their identity."""

import pytest

from pyxbotagent.catalog import NgMetadataCache, load_catalog
from pyxbotagent.testing import FakeNg, tool_ctx
from pyxbotagent.tools.identity import NgMetadata, read_as_vocabulary
from pyxbotagent.tools.registry import call_tool

PLATFORMS = {"sqlserver": ("database", "Microsoft SQL Server"),
             "power": ("virtualization", "IBM Power Systems"), "fortigate": ("lan", "FortiGate")}
WORDS = [("mssql", "sqlserver"), ("MSSQL", "sqlserver"), ("IBM Power", "power"),
         ("ibmpower", "power"), ("IBMPOWER", "power"), ("Fortinet", "fortigate"), ("FORTINET", "fortigate")]


@pytest.fixture(scope="module")
def signed_catalog():
    return load_catalog(None)


def metadata(ctx, clock, absent=()):
    ng = FakeNg()
    ng.add("GET", "architecture/classes", response=[{"class": own, "label": own, "active": True}
                                                    for own, _ in PLATFORMS.values()])
    for platform, (own, label) in PLATFORMS.items():
        ng.add("GET", f"architecture/class/{own}/hw_types",
               response=[] if platform in absent else [{"hw_type": platform, "label": label}])
        ng.add("GET", f"architecture/class/{own}/hw_type/{platform}/subsystems",
               response=[{"subsystem": "device", "label": "Device"}])
    return NgMetadata(NgMetadataCache(clock=clock).view(ctx, ng))


@pytest.mark.parametrize("word, platform", WORDS)
def test_signed_alias_resolves_to_ngs_platform_and_class(signed_catalog, ctx, clock, word, platform):
    assert signed_catalog.platforms_by_word(word) == [platform]
    assert signed_catalog.kinds_by_word(word) == []
    tctx = tool_ctx(call=ctx, sentence=f"show {word}", catalog=signed_catalog, clock=clock)
    [reading] = read_as_vocabulary(tctx, metadata(ctx, clock), word)
    assert (reading.as_, reading.platforms, reading.class_) == ("platform", (platform,), PLATFORMS[platform][0])


@pytest.mark.parametrize("word, platform", WORDS)
def test_an_alias_does_not_create_a_platform_ng_does_not_list(signed_catalog, ctx, clock, word, platform):
    tctx = tool_ctx(call=ctx, sentence=f"show {word}", catalog=signed_catalog, clock=clock)
    assert read_as_vocabulary(tctx, metadata(ctx, clock, absent=(platform,)), word) == []


@pytest.mark.parametrize("word", ["power consumption", "fortification", "mssqlbackup", "ibmpowerful"])
def test_common_words_are_not_new_platform_aliases(signed_catalog, ctx, clock, word):
    tctx = tool_ctx(call=ctx, sentence=f"show {word}", catalog=signed_catalog, clock=clock)
    assert not [one for one in read_as_vocabulary(tctx, metadata(ctx, clock), word) if one.as_ == "platform"]


def search(ng, word, name):
    ng.add("GET", "architecture/search", params={"search": word, "limit": 200},
           response={"metadata": {"start": 0, "end": 199, "max": 0, "page": 0},
                     "items": [{"item_id": "vm-one", "label": name, "hw_type": "vmware",
                                "class": "virtualization", "subsystem": "vm"}]})


@pytest.mark.parametrize("word, platform", [("MSSQL", "sqlserver"), ("IBM Power", "power"),
                                           ("Fortinet", "fortigate")])
def test_an_object_wearing_the_platform_alias_is_not_its_platform(signed_catalog, ctx, clock, store, fake_ng,
                                                                word, platform):
    search(fake_ng, word, word)
    outcome = call_tool("search_objects", tool_ctx(call=ctx, sentence=f"show all devices on {word}",
                                                   catalog=signed_catalog, clock=clock), store, fake_ng,
                        {"query": word})
    assert outcome.ok, outcome.to_json()
    assert outcome.answer.extras["candidates"] == []
    assert [one["platforms"] for one in outcome.answer.summary["read_as"]] == [[platform]]
    assert store.list_object_refs(ctx) == []


@pytest.mark.parametrize("name", ["SIM - MSSQL", "SIM - IBM Power", "SIM - Fortinet"])
def test_an_alias_inside_a_whole_object_name_keeps_the_name(signed_catalog, ctx, clock, store, fake_ng, name):
    search(fake_ng, name, name)
    outcome = call_tool("search_objects", tool_ctx(call=ctx, sentence=f"Show topology of {name}.",
                                                   catalog=signed_catalog, clock=clock), store, fake_ng,
                        {"query": name})
    assert outcome.ok, outcome.to_json()
    assert [(one["name"], one["status"]) for one in outcome.answer.extras["candidates"]] == [(name, "determined")]
    assert "read_as" not in outcome.answer.summary
