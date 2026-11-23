"""A platform NG lists with no kinds can answer nothing. When NG records the same product under another platform of its
class, one of the two names being the end of the other ('NetApp E-series' and 'E-series'), every call naming the empty
one is put right to that platform, and an unknown platform word is offered that platform in its place. A name that
only begins alike is the maker's other product and is never offered for it ('NetApp SolidFire' is not 'NetApp').

Live, 4 Oct 2026 (Haiku, T16 of the admin templates): "Give me a list of all E-series pools with capacity" was read
as platform ds5k (NetApp E-series), which NG lists with no kinds, and answered "Your account sees no NetApp E-series
devices" while NG holds 4 pools under eseries (E-series)."""

from __future__ import annotations

from typing import Any

from pyxbotagent.core import schemas
from pyxbotagent.tools.registry import REGISTRY, load_tool_modules

load_tool_modules()  # about registers itself only through its module's register()

PLATFORMS = [{"hw_type": "ds5k", "label": "NetApp E-series"}, {"hw_type": "eseries", "label": "E-series"},
             {"hw_type": "netapp", "label": "NetApp"}, {"hw_type": "solidfire", "label": "NetApp SolidFire"}]
KINDS = {"ds5k": [], "solidfire": [],
         "eseries": [{"subsystem": "device", "label": "Storage"}, {"subsystem": "pool", "label": "Pool"},
                     {"subsystem": "volume", "label": "Volume"}],
         "netapp": [{"subsystem": "device", "label": "Cluster"}, {"subsystem": "pool", "label": "Aggregate"},
                    {"subsystem": "volume", "label": "Volume"}]}


def _estate(fake_ng) -> None:
    fake_ng.add("GET", "architecture/classes", response=[{"class": "storage", "label": "Storage", "active": True}])
    fake_ng.add("GET", "architecture/class/storage/hw_types", response=PLATFORMS)
    for platform, kinds in KINDS.items():
        fake_ng.add("GET", f"architecture/class/storage/hw_type/{platform}/subsystems", response=kinds)


def _refused(tctx, store, fake_ng, tool: str, args: dict[str, Any]):
    outcome = REGISTRY.call(tool, tctx, store, fake_ng, args)
    schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
    assert not outcome.ok, outcome
    return outcome.refusal


def test_a_listing_of_the_empty_platform_is_put_right_to_the_one_ng_records_it_under(store, fake_ng, tctx):
    _estate(fake_ng)
    refusal = _refused(tctx, store, fake_ng, "list_objects", {"scope": {"kind": "pool", "platform": "ds5k"}})
    assert refusal.code == "unknown_scope_value"
    assert "'eseries' (E-series)" in refusal.message and "no kinds" in refusal.message
    assert refusal.detail["retry_with"] == {"scope": {"kind": "pool", "platform": "eseries"}}
    assert "never answer from ds5k alone" in refusal.detail["next_step"]


def test_the_empty_platform_among_several_is_replaced_and_the_others_kept(store, fake_ng, tctx):
    _estate(fake_ng)
    refusal = _refused(tctx, store, fake_ng, "list_objects",
                       {"scope": {"kind": "pool", "platforms": ["netapp", "ds5k"]}})
    assert refusal.detail["retry_with"] == {"scope": {"kind": "pool", "platforms": ["netapp", "eseries"]}}


def test_about_the_empty_platform_is_put_right_too(store, fake_ng, tctx):
    _estate(fake_ng)
    refusal = _refused(tctx, store, fake_ng, "about", {"platform": "ds5k"})
    assert refusal.detail["retry_with"] == {"platform": "eseries"}


def test_an_unknown_word_is_offered_the_platform_with_the_objects_never_the_empty_one(store, fake_ng, tctx):
    _estate(fake_ng)
    refusal = _refused(tctx, store, fake_ng, "list_objects", {"scope": {"kind": "pool", "platform": "netapp_e"}})
    offered = [one["platform"] for one in refusal.detail["platforms_like"]]
    assert "eseries" in offered and "ds5k" not in offered
    assert "E-series" in refusal.message and "NetApp E-series" not in refusal.message


def test_a_name_that_only_begins_alike_is_never_offered_for_the_empty_platform(store, fake_ng, tctx):
    _estate(fake_ng)
    refusal = _refused(tctx, store, fake_ng, "list_objects", {"scope": {"kind": "pool", "platform": "solidfire"}})
    assert "netapp" not in str(refusal.detail.get("retry_with") or "")
    assert "recorded_under" not in refusal.detail



def test_the_persons_name_of_the_empty_platform_is_read_where_ng_records_it(ctx, clock, fake_ng):
    """The answer check reads the person's 'NetApp E-series' as E-series too, so an answer over the E-series pools is
    about what they named (live, the check sent the model back to read ds5k, which holds nothing)."""
    from pyxbotagent.core.scope_ask import ScopeAsk
    from pyxbotagent.testing import StaticCatalog, tool_ctx
    from pyxbotagent.tools import identity

    _estate(fake_ng)
    words = StaticCatalog(platform_words={row["label"]: [row["hw_type"]] for row in PLATFORMS})

    def at(sentence: str | None):
        return tool_ctx(call=ctx, sentence=sentence, catalog=words, clock=clock)

    identity.ng_metadata(at(None), fake_ng).all_kinds()
    said = ScopeAsk(words=identity.asked_scope(at("Give me a list of all NetApp E-series pools with capacity")),
                    source="sentence")
    assert said.platforms() == {"eseries"}
    # a name that only begins alike keeps its own reading
    other = ScopeAsk(words=identity.asked_scope(at("list the NetApp SolidFire volumes")), source="sentence")
    assert other.platforms() == {"solidfire"}
