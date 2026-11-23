"""F9: 'ports' under a SAN switch platform is its SAN Port (the only port kind Brocade has, labelled 'SAN Port' as on
.40), not the Port of a storage array, so a count of Brocade's SAN ports answers the question. F8: a vendor word on
platforms that hold other vendors' devices too ('Lenovo storage': Storwize also holds IBM's) does not send the model
to read those platforms whole; the answer stands with the note that XorMon does not tell the vendors apart there."""

from __future__ import annotations

from typing import Any

import pytest

from tools.offline_pilot import World, item
from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.runner import default_registry, run_turn
from pyxbotagent.catalog import NgMetadataCache, load_catalog
from pyxbotagent.core import schemas
from pyxbotagent.core.config import Config
from pyxbotagent.core.runtime import Runtime
from pyxbotagent.core.scope_ask import ScopeAsk
from pyxbotagent.testing import ask_request, credentials, tool_ctx, turn_world
from pyxbotagent.tools import identity

STORAGE_KINDS = [{"subsystem": "device", "label": "Storage"}, {"subsystem": "volume", "label": "Volume"}]
SAN_KINDS = [{"subsystem": "device", "label": "Device"}, {"subsystem": "sanport", "label": "SAN Port"}]
#: the chat's own catalog: 'brocade' is its word for SAN Brocade
CATALOG = load_catalog(None)


def model(key: str, class_: str, label: str, platform: str) -> dict[str, Any]:
    return {"model_key": key, "class": class_, "label": label, "hw_type": platform}


class Estate(World):
    """Storage arrays with ports and volumes, Brocade and Cisco SAN switches, and NG's dictionary of vendors."""

    PLATFORMS = {"storage": [("3par", "3PAR", STORAGE_KINDS + [{"subsystem": "port", "label": "Port"}]),
                             ("swiz", "IBM Storwize", STORAGE_KINDS), ("eseries", "E-series", STORAGE_KINDS)],
                 "san": [("sanbrcd", "SAN Brocade", SAN_KINDS), ("sancisco", "SAN Cisco", SAN_KINDS)]}
    VENDORS = [
        {"vendor_key": "BROADCOM", "vendor_label": "Broadcom", "models": [model("BROCADE", "san", "Brocade", "sanbrcd")]},
        {"vendor_key": "CISCO", "vendor_label": "Cisco", "models": [model("MDS", "san", "MDS", "sancisco")]},
        {"vendor_key": "HPE", "vendor_label": "HPE", "models": [model("PAR3", "storage", "3PAR", "3par")]},
        {"vendor_key": "IBM", "vendor_label": "IBM", "models": [model("STORWIZE", "storage", "Storwize", "swiz")]},
        {"vendor_key": "LENOVO", "vendor_label": "Lenovo", "models": [
            model("STORAGE_V", "storage", "Storage V series", "swiz"),
            model("TS_DE_SERIES", "storage", "ThinkSystem DE series", "eseries")]},
        {"vendor_key": "NETAPP", "vendor_label": "NetApp", "models": [model("EF_SERIES", "storage", "E/EF series",
                                                                            "eseries")]},
    ]

    def __init__(self) -> None:
        super().__init__()
        self.add("GET", "architecture/metadata/version", response={"definitions_revision": "rev-1"})
        self.add("GET", "architecture/classes", response=[{"class": "storage", "label": "Storage", "active": True},
                                                          {"class": "san", "label": "SAN", "active": True}])
        for class_, rows in self.PLATFORMS.items():
            self.add("GET", f"architecture/class/{class_}/hw_types",
                     response=[{"hw_type": key, "label": label} for key, label, _kinds in rows])
            for platform, _label, kinds in rows:
                self.add("GET", f"architecture/class/{class_}/hw_type/{platform}/subsystems", response=kinds)
                for kind in kinds:
                    grain = f"architecture/class/{class_}/hw_type/{platform}/subsystem/{kind['subsystem']}"
                    self.add("GET", f"{grain}/metrics", response=[])
                    self.add("GET", f"{grain}/properties", params={"typed": "true"}, response=[])
        self.add("GET", "hostcfg/vendors", params={"include_models": "true"},
                 response={"statusCode": 200, "data": self.VENDORS})
        self.items = ([item(f"brcd-port-{n}", "sanbrcd", "sanport", "san") for n in (1, 2)]
                      + [item(f"3par-port-{n}", "3par", "port", "storage") for n in (1, 2, 3)]
                      + [item(f"de-vol-{n}", "eseries", "volume", "storage") for n in (1, 2)]
                      + [item(f"swiz-vol-{n}", "swiz", "volume", "storage") for n in (1, 2, 3)])


@pytest.fixture(autouse=True)
def metadata_cache(clock):
    cache = NgMetadataCache(clock=clock, revision_every_s=60)
    identity.use_metadata_cache(cache)
    yield cache
    identity.use_metadata_cache(None)


def turn(clock, store, sentence: str, platform: str, kind: str, *, token: str = "turn-1") -> dict[str, Any]:
    runtime = Runtime(config=Config(), clock=clock, store=store, catalog=CATALOG, ng_factory=lambda c, k: Estate())
    adapter = ScriptedAdapter([
        tool_calls(("list_objects", {"scope": {"kind": kind, "platform": platform}, "count_only": True})),
        tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": ["r_1"]}], "language": "en"})),
    ] + [tool_calls()] * 3, language="en")
    request = ask_request(sentence, credentials=credentials(model=turn_world.model_config()), turn_token=token)
    answer = run_turn(request, runtime, adapter_factory=lambda choice: adapter, registry=default_registry(),
                      environ={})
    assert not schemas.errors(answer, "message"), schemas.errors(answer, "message")
    return answer


def said_kinds(ctx, clock, sentence: str) -> list[tuple[str, tuple[str, ...]]]:
    tctx = tool_ctx(call=ctx, sentence=sentence, catalog=CATALOG, clock=clock)
    identity.ng_metadata(tctx, Estate()).all_kinds()
    words = identity.asked_scope(tctx)
    return [(one.kind, one.platforms) for one in ScopeAsk(words=tuple(words)).settled() if one.as_ == "kind"]


@pytest.mark.parametrize("sentence", ["How many ports are under Brocade?", "How many ports are under SAN Brocade?",
                                      "How many Brocade ports are there?"])
def test_ports_under_brocade_are_its_san_ports(ctx, clock, store, sentence):
    assert said_kinds(ctx, clock, sentence) == [("sanport", ("sanbrcd",))]
    answer = turn(clock, store, sentence, "sanbrcd", "sanport")
    claim = answer["claims"][0]
    assert claim["kind"] == "count" and claim["verification"]["passed"] and claim["count"] == 2


def test_counterexample_ports_under_3par_stay_its_ports_and_another_kind_is_still_refused(ctx, clock, store):
    assert said_kinds(ctx, clock, "How many ports are under 3PAR?") == [("port", ("3par",))]
    answer = turn(clock, store, "How many ports are under 3PAR?", "3par", "port")
    assert answer["claims"][0]["verification"]["passed"] and answer["claims"][0]["count"] == 3
    # Brocade's ports answered with a storage array's ports is still not an answer
    refused = turn(clock, store, "How many ports are under Brocade?", "3par", "port", token="turn-2")
    assert not refused["claims"][0]["verification"]["passed"]


def test_counterexample_ports_named_with_no_platform_keep_their_reading(ctx, clock):
    assert ("port", ("3par",)) in said_kinds(ctx, clock, "How many ports are there?")


def test_a_vendor_on_platforms_shared_with_other_vendors_is_not_read_whole(clock, store):
    answer = turn(clock, store, "How many volumes are on the Lenovo storage?", "eseries", "volume")
    claim = answer["claims"][0]
    assert claim["verification"]["passed"] and claim["count"] == 2
    # no demand to read Storwize (IBM's too) and combine it in, yet the answer says Storwize is not in it
    assert not any("not given" in step["summary"] or "Read it too" in step["summary"] for step in answer["trace"])
    badges = [badge for block in answer["blocks"] for badge in block.get("badges") or []]
    assert [badge["text"] for badge in badges if badge.get("kind") == "partial"] == [
        "The Volume objects of IBM Storwize are not in this answer: those devices may be of other vendors too, which "
        "XorMon does not tell apart."]
    notes = " ".join(badge["text"] for badge in badges if badge.get("kind") == "note")
    assert "IBM Storwize also holds IBM Storwize devices" in notes and "does not tell apart here" in notes


def test_the_shared_platforms_of_a_vendor_word_are_kept_beside_its_own(ctx, clock):
    tctx = tool_ctx(call=ctx, sentence="How many Lenovo volumes are there?", catalog=CATALOG, clock=clock)
    identity.ng_metadata(tctx, Estate()).all_kinds()
    lenovo = [one for one in identity.asked_scope(tctx) if one.word == "lenovo"]
    assert len(lenovo) == 1 and lenovo[0].by_vendor
    assert set(lenovo[0].platforms) == {"swiz", "eseries"} and set(lenovo[0].shared) == {"swiz", "eseries"}
    tctx = tool_ctx(call=ctx, sentence="How many HPE volumes are there?", catalog=CATALOG, clock=clock)
    hpe = [one for one in identity.asked_scope(tctx) if one.word == "hpe"]
    # a platform only the vendor's models are monitored as is its own, and still read whole
    assert len(hpe) == 1 and hpe[0].platforms == ("3par",) and hpe[0].shared == ()


def test_a_shared_platform_one_part_of_the_answer_read_is_never_said_to_be_left_out(clock, store):
    runtime = Runtime(config=Config(), clock=clock, store=store, catalog=CATALOG, ng_factory=lambda c, k: Estate())
    adapter = ScriptedAdapter([
        tool_calls(("list_objects", {"scope": {"kind": "volume", "platform": "eseries"}, "count_only": True})),
        tool_calls(("list_objects", {"scope": {"kind": "volume", "platform": "swiz"}, "count_only": True})),
        tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": ["r_1"]},
                                                  {"kind": "count", "result_refs": ["r_2"]}], "language": "en"})),
    ] + [tool_calls()] * 3, language="en")
    request = ask_request("How many volumes are on the Lenovo storage?",
                          credentials=credentials(model=turn_world.model_config()), turn_token="turn-1")
    answer = run_turn(request, runtime, adapter_factory=lambda choice: adapter, registry=default_registry(),
                      environ={})
    assert [claim["count"] for claim in answer["claims"]] == [2, 3]
    badges = [badge for block in answer["blocks"] for badge in block.get("badges") or []]
    assert not [badge for badge in badges if badge.get("kind") == "partial"], badges
