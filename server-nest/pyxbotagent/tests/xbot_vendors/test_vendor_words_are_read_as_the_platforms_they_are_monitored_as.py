"""Vendor and model words (backlog 78): XorMon's dictionary of vendors (public API hostcfg/vendors, open to every
signed-in user) says which platform each model is monitored as. A sentence naming a vendor or a model is read as the
platforms of this installation its models are monitored as, with a note saying so and that a shared platform holds
other vendors' devices too; a vendor this installation monitors nowhere is said plainly; a vendor's name that is
also XorMon's own platform name keeps that reading and says the vendor's other platforms beside it."""

from __future__ import annotations

import sys

from typing import Any

import pytest

from tools.offline_pilot import World, item
from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.runner import default_registry, run_turn
from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.core import schemas
from pyxbotagent.core.config import Config
from pyxbotagent.core.runtime import Runtime
from pyxbotagent.core.scope_ask import ScopeAsk
from pyxbotagent.testing import StaticCatalog, ask_request, credentials, tool_ctx, turn_world
from pyxbotagent.tools import identity

CLASSES = {"storage": "Storage", "serversp": "Server SP", "tape": "Tape", "virtualization": "Server",
           "container": "Container"}
#: eternus (Fujitsu storage), vmax, datacore and the LAN platforms are not listed here
PLATFORMS = {"storage": [("compellent", "Dell Compellent"), ("unity", "EMC Unity"), ("eseries", "E-series"),
                         ("dothill", "HPE MSA"), ("netapp", "NetApp"), ("storagegrid", "StorageGrid"),
                         ("3par", "3PAR"), ("ceph", "Ceph")],
             "serversp": [("didrac", "Dell iDRAC"), ("lxclarity", "Lenovo XClarity")],
             "tape": [("quantumscalar", "Quantum Scalar Tape Library")],
             "virtualization": [("vmware", "VMware")],
             "container": [("tanzu", "VMware Tanzu")]}
KINDS = {"storagegrid": [{"subsystem": "node", "label": "Node"}],
         "didrac": [{"subsystem": "device", "label": "Server"}],
         "lxclarity": [{"subsystem": "device", "label": "Server"}],
         "quantumscalar": [{"subsystem": "device", "label": "Library"}, {"subsystem": "drive", "label": "Drive"}],
         "vmware": [{"subsystem": "vm", "label": "VM"}, {"subsystem": "esxi", "label": "ESXi"}],
         "tanzu": [{"subsystem": "cluster", "label": "Cluster"}]}
STORAGE_KINDS = [{"subsystem": "device", "label": "Storage"}, {"subsystem": "volume", "label": "Volume"}]


def model(key: str, class_: str, label: str, platform: str | None) -> dict[str, Any]:
    return {"model_key": key, "class": class_, "label": label, "hw_type": platform}


#: NG's dictionary as the door answers it (labels as on .40); vmax is a Dell platform this installation does not list.
VENDORS = [
    {"vendor_key": "DELL", "vendor_label": "Dell", "models": [model("IDRAC", "serversp", "iDRAC", "didrac")]},
    {"vendor_key": "DELL_EMC", "vendor_label": "Dell EMC²", "models": [
        model("SCS_COMPELLENT", "storage", "SC Series (Compellent)", "compellent"),
        model("UNITY", "storage", "Unity", "unity"), model("POWERVAULT_MD3K", "storage", "PowerVault MD3000", "eseries"),
        model("POWERVAULT_ME4", "storage", "PowerVault ME4", "dothill"), model("VMAX", "storage", "VMAX", "vmax")]},
    {"vendor_key": "HPE", "vendor_label": "HPE", "models": [model("MSA_P2K", "storage", "MSA", "dothill"),
                                                           model("PAR3", "storage", "3PAR", "3par")]},
    {"vendor_key": "LENOVO", "vendor_label": "Lenovo", "models": [
        model("TS_DE_SERIES", "storage", "ThinkSystem DE series", "eseries"),
        model("TS_DS_SERIES", "storage", "ThinkSystem DS Series", "dothill"),
        model("TS_DM_SERIES", "storage", "ThinkSystem DM / DG Series", "netapp"),
        model("XCLARITY", "serversp", "XClarity", "lxclarity")]},
    {"vendor_key": "NETAPP", "vendor_label": "NetApp", "models": [
        model("EF_SERIES", "storage", "E/EF series", "eseries"), model("AFF_ASERIES", "storage", "AFF A-series", "netapp"),
        model("STORAGE_GRID", "storage", "StorageGrid", "storagegrid")]},
    {"vendor_key": "OTHER", "vendor_label": "Other", "models": [model("CISCO_COMPATIBLE", "lan", "Cisco compatible",
                                                                      "lancisco")]},
    {"vendor_key": "RED_HAT", "vendor_label": "Red Hat", "models": [model("CEPH", "storage", "Ceph Storage", "ceph")]},
    {"vendor_key": "DATA_CORE", "vendor_label": "DataCore", "models": [model("SANSYMPHONY", "storage", "SANsymphony",
                                                                            "datacore")]},
    {"vendor_key": "FUJITSU", "vendor_label": "Fujitsu", "models": [
        model("ETERNUS", "storage", "Eternus", "eternus"),
        model("FUJITSU_SCALAR", "tape", "Storage Scalar Tape Library", "quantumscalar")]},
    {"vendor_key": "VMWARE", "vendor_label": "VMware", "models": [
        model("VSPHERE", "virtualization", "VMware vSphere", "vmware"), model("TANZU", "container", "Tanzu", "tanzu")]},
]
DE_NOTE = ("XorMon monitors Lenovo ThinkSystem DE series as E-series; E-series also holds Dell EMC² PowerVault MD3000 "
           "and NetApp E/EF series devices, which XorMon does not tell apart here.")
DE_UNMONITORED = ("XorMon monitors no Lenovo ThinkSystem DE series in this installation: nothing in the Storage area "
                  "is monitored here.")
NETAPP_NOTE = ("NetApp is also a vendor in XorMon, whose models are monitored as E-series and StorageGrid as well; "
               "this answer reads NetApp as the platform NetApp only.")


def _estate(ng, *, storage: bool = True) -> None:
    ng.add("GET", "architecture/metadata/version", response={"definitions_revision": "rev-1"})
    ng.add("GET", "architecture/classes", response=[{"class": key, "label": label, "active": storage or key != "storage"}
                                                    for key, label in CLASSES.items()])
    for class_, rows in PLATFORMS.items():
        if class_ == "storage" and not storage:
            continue  # NG lists no platform of a class nothing of is monitored
        ng.add("GET", f"architecture/class/{class_}/hw_types", response=[{"hw_type": key, "label": label}
                                                                          for key, label in rows])
        for platform, _label in rows:
            ng.add("GET", f"architecture/class/{class_}/hw_type/{platform}/subsystems",
                   response=KINDS.get(platform, STORAGE_KINDS))
    ng.add("GET", "hostcfg/vendors", params={"include_models": "true"}, response={"statusCode": 200, "data": VENDORS})


@pytest.fixture(autouse=True)
def metadata_cache(clock):
    """The service's cache: it asks NG for its definitions revision, as the running chat does."""
    cache = NgMetadataCache(clock=clock, revision_every_s=60)
    identity.use_metadata_cache(cache)
    yield cache
    identity.use_metadata_cache(None)


@pytest.fixture
def said(ctx, clock, fake_ng):
    """What asked_scope reads in a sentence once the turn's first read held the metadata and the dictionary."""
    def read(sentence: str) -> tuple[list[Any], Any]:
        tctx = tool_ctx(call=ctx, sentence=sentence, catalog=StaticCatalog(), clock=clock)
        identity.ng_metadata(tctx, fake_ng).all_kinds()
        return list(identity.asked_scope(tctx)), tctx

    return read


def _vendor_word(words: list[Any], written: str) -> Any:
    found = [one for one in words if one.word == written]
    assert len(found) == 1, words
    return found[0]


def test_dell_is_read_as_every_platform_of_this_installation_its_models_are_monitored_as(fake_ng, said):
    _estate(fake_ng)
    words, _tctx = said("Show me the Dell arrays")
    dell = _vendor_word(words, "dell")
    assert dell.as_ == "platform" and dell.label == "Dell and Dell EMC²"
    # Dell's iDRAC and Dell EMC²'s storage models; VMAX is not a platform this installation lists
    assert set(dell.platforms) == {"didrac", "compellent", "unity", "eseries", "dothill"}
    assert ScopeAsk(words=tuple(words)).platforms() == set(dell.platforms)
    assert dell.note.startswith("XorMon monitors Dell and Dell EMC² as ")
    assert "E-series also holds Lenovo ThinkSystem DE series and NetApp E/EF series devices" in dell.note
    assert dell.note.endswith("which XorMon does not tell apart here.")


def test_lenovo_de_volumes_are_e_series_volumes_with_the_shared_platform_said(fake_ng, said):
    _estate(fake_ng)
    words, _tctx = said("Show all Lenovo DE volumes with their write latency")
    de = _vendor_word(words, "lenovo de")
    assert (de.as_, de.platforms, de.label) == ("platform", ("eseries",), "Lenovo ThinkSystem DE series")
    assert de.note == DE_NOTE
    assert ScopeAsk(words=tuple(words)).platforms() == {"eseries"}
    assert ScopeAsk(words=tuple(words)).kinds() == {"volume"}


def test_lenovo_de_where_nothing_of_its_platform_is_monitored_is_said_plainly(fake_ng, said):
    _estate(fake_ng, storage=False)
    words, tctx = said("Show all Lenovo DE volumes with their write latency")
    assert not [one for one in words if one.as_ == "platform"]
    assert identity.vendors_unmonitored(tctx) == [DE_UNMONITORED]


def test_netapp_keeps_its_platform_reading_and_says_the_vendors_other_platforms(fake_ng, said):
    """A vendor whose name is XorMon's own platform name: the platform reading binds as before (never widened to
    E-series and StorageGrid), and the note says what else the vendor's models are monitored as."""
    _estate(fake_ng)
    words, tctx = said("List the NetApp volumes")
    netapp = _vendor_word(words, "netapp")
    assert (netapp.as_, netapp.platforms) == ("platform", ("netapp",))
    assert netapp.note == NETAPP_NOTE
    assert ScopeAsk(words=tuple(words)).platforms() == {"netapp"}
    assert identity.vendors_unmonitored(tctx) == []


@pytest.mark.parametrize("sentence", ["Show the other volumes of each 3PAR", "Which storage volumes are the busiest?",
                                      "How many IBM Power LPARs are there?"])
def test_a_sentence_naming_no_vendor_reads_as_without_the_dictionary(fake_ng, said, sentence):
    _estate(fake_ng)
    words, tctx = said(sentence)
    from pyxbotagent.tools.vendors import NO_DICTIONARY

    held = identity.metadata_in_cache(tctx)
    assert held is not None and held.vendors
    held.vendors = NO_DICTIONARY
    assert words == list(identity.asked_scope(tctx, held))
    assert identity.vendors_unmonitored(tctx) == []


def test_a_vendor_sent_as_a_platform_is_put_right_to_its_platforms(fake_ng, said, store):
    from pyxbotagent.tools.registry import REGISTRY

    _estate(fake_ng)
    _words, tctx = said("Show all Lenovo DE volumes")
    outcome = REGISTRY.call("list_objects", tctx, store, fake_ng, {"scope": {"kind": "volume", "platform": "lenovo_de"}})
    schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
    assert not outcome.ok
    assert outcome.refusal.detail["retry_with"] == {"scope": {"kind": "volume", "platform": "eseries"}}
    assert DE_NOTE in outcome.refusal.message


# ----------------------------------------------------------------------------- whole turns: what the person sees

class Estate(World):
    """The estate above with its volumes listed by the stand-in NG."""

    def __init__(self, *, storage: bool = True) -> None:
        super().__init__()
        _estate(self, storage=storage)
        self.items = [item(f"de-vol-{n}", "eseries", "volume", "storage") for n in (1, 2)] + [
            item(f"sc-vol-{n}", "compellent", "volume", "storage") for n in (1, 2, 3)]
        for class_, rows in PLATFORMS.items():
            for platform, _label in rows:
                for kind in KINDS.get(platform, STORAGE_KINDS):
                    grain = f"architecture/class/{class_}/hw_type/{platform}/subsystem/{kind['subsystem']}"
                    self.add("GET", f"{grain}/metrics", response=[])
                    self.add("GET", f"{grain}/properties", params={"typed": "true"}, response=[])


def _turn(clock, store, ng, sentence: str, steps: list[Any]) -> dict[str, Any]:
    runtime = Runtime(config=Config(), clock=clock, store=store, catalog=StaticCatalog(), ng_factory=lambda c, k: ng)
    adapter = ScriptedAdapter(steps, language="en")
    request = ask_request(sentence, credentials=credentials(model=turn_world.model_config()), turn_token="turn-1")
    answer = run_turn(request, runtime, adapter_factory=lambda choice: adapter, registry=default_registry(),
                      environ={})
    assert not schemas.errors(answer, "message"), schemas.errors(answer, "message")
    return answer


def _notes(answer: dict[str, Any]) -> list[str]:
    return [badge["text"] for block in answer["blocks"] for badge in block.get("badges") or []
            if badge.get("kind") == "note"]


COUNT_DE = [tool_calls(("list_objects", {"scope": {"kind": "volume", "platform": "eseries"}, "count_only": True})),
            tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": ["r_1"]}], "language": "en"}))]


def test_the_answer_about_e_series_says_how_lenovo_de_was_read(clock, store):
    answer = _turn(clock, store, Estate(), "How many Lenovo DE volumes are there?", COUNT_DE)
    assert answer["claims"][0]["count"] == 2
    assert DE_NOTE in _notes(answer)


def test_an_answer_where_nothing_of_the_vendor_is_monitored_says_so_plainly(clock, store):
    answer = _turn(clock, store, Estate(storage=False), "How many Lenovo DE volumes are there?", [
        tool_calls(("list_objects", {"scope": {"kind": "volume", "platform": "lenovo_de"}, "count_only": True})),
        tool_calls(("compose_answer", {"claims": [{"kind": "absence", "result_refs": ["r_1"]}], "language": "en"}))])
    said = [answer["claims"][0]["text"], *_notes(answer)]
    assert sum(DE_UNMONITORED in one for one in said) == 1, said


def test_an_answer_where_the_model_read_nothing_still_says_the_vendor_is_not_monitored(clock, store):
    answer = _turn(clock, store, Estate(storage=False), "How many Lenovo DE volumes are there?", [
        tool_calls(("platforms", {"query": "Lenovo DE"})),
        tool_calls(("compose_answer", {"claims": [{"kind": "unavailable", "result_refs": ["r_1"],
                                                   "unavailable_reason": "unknown_scope_value"}],
                                       "language": "en"}))] * 1 + [tool_calls()] * 4)
    assert DE_UNMONITORED in " ".join([answer["claims"][0]["text"], *_notes(answer)])


def test_find_concepts_offers_the_platform_a_model_word_names_first_with_its_note(ctx, clock, store):
    from pyxbotagent.tools.registry import REGISTRY, load_tool_modules

    load_tool_modules()
    ng = Estate()
    tctx = tool_ctx(call=ctx, sentence="Show all Lenovo DE volumes", catalog=StaticCatalog(), clock=clock)
    outcome = REGISTRY.call("find_concepts", tctx, store, ng, {"words": ["Lenovo DE volumes"]})
    assert outcome.ok, outcome.refusal
    platforms = [row["platform"] for row in outcome.answer.extras["candidates"] if row["type"] in ("platform", "kind")]
    assert platforms and platforms[0] == "eseries"
    assert DE_NOTE in outcome.answer.notes


# ----------------------------------------------------------------------------- review round: context of a vendor word

def _platform_words(words: list[Any]) -> dict[str, tuple[str, ...]]:
    return {one.word: one.platforms for one in words if one.as_ == "platform"}


def test_a_name_written_like_an_ordinary_word_is_the_vendor_only_inside_a_sentence_or_before_its_kind(fake_ng, said):
    """'Other' opening a sentence is the English word; 'Dell' opening one before a kind its platforms record is Dell."""
    _estate(fake_ng)
    for sentence in ("Other than that, how many E-series volumes are there?",
                     "How many E-series volumes are there? Other questions later."):
        words, tctx = said(sentence)
        assert "other" not in {one.word for one in words}
        assert identity.vendors_unmonitored(tctx) == []
    words, _tctx = said("Dell volumes with the most IOPS?")
    assert set(_platform_words(words)["dell"]) == {"compellent", "unity", "eseries", "dothill"}


def test_find_concepts_reads_the_models_words_as_a_sentence_is_read(ctx, clock, store):
    """No name of the model's free words is taken whatever its case ('other'), and XorMon's own platform word wins
    over the vendor of the same name ('netapp')."""
    from pyxbotagent.tools.registry import REGISTRY, load_tool_modules

    load_tool_modules()
    ng = Estate()
    tctx = tool_ctx(call=ctx, sentence="How many other NetApp volumes are there?", catalog=StaticCatalog(), clock=clock)
    outcome = REGISTRY.call("find_concepts", tctx, store, ng, {"words": ["other volumes", "netapp volumes"]})
    assert outcome.ok, outcome.refusal
    assert not [note for note in outcome.answer.notes if "Other" in note or "XorMon monitors" in note]
    first = next(row["platform"] for row in outcome.answer.extras["candidates"] if row["type"] in ("platform", "kind"))
    assert first == "netapp"


def test_a_run_of_xormons_own_words_or_a_vendors_key_in_prose_is_never_a_vendor(fake_ng, said):
    _estate(fake_ng)
    words, tctx = said("Show the ceph storage volumes")
    assert _platform_words(words) == {"ceph": ("ceph",)}
    assert not [one for one in words if one.note]
    words, tctx = said("How high is the data core usage?")
    assert not [one for one in words if one.as_ == "platform"] and identity.vendors_unmonitored(tctx) == []


def test_a_vendor_word_is_kept_to_its_models_of_the_class_or_kind_said_beside_it(fake_ng, said):
    _estate(fake_ng)
    words, tctx = said("Which Fujitsu storage is busiest?")
    assert "fujitsu" not in _platform_words(words)  # never its tape library
    assert identity.vendors_unmonitored(tctx) == ["XorMon monitors no Fujitsu storage in this installation."]
    words, _tctx = said("Show the Dell servers")
    assert _platform_words(words)["dell"] == ("didrac",)
    # a word beside that keeps none of the vendor's models keeps nothing out and says no absence
    words, tctx = said("Show the Dell clusters")
    assert set(_platform_words(words)["dell"]) == {"didrac", "compellent", "unity", "eseries", "dothill"}
    assert identity.vendors_unmonitored(tctx) == []


def test_the_note_of_a_platform_word_names_only_the_vendors_platforms_of_its_class(fake_ng, said):
    _estate(fake_ng)
    words, _tctx = said("List the VMware VMs")
    assert _platform_words(words)["vmware"] == ("vmware",)
    assert not [one for one in words if one.note]  # Tanzu is another class


def test_a_catalog_word_naming_other_platforms_than_the_dictionary_gives_way_to_the_dictionary(fake_ng, ctx, clock):
    """The catalogue's 'lenovo' (E-series devices) is older than XorMon's dictionary, which says Lenovo's models are
    monitored as E-series, DotHill, NetApp and XClarity: the dictionary is read, kept to the servers said beside it."""
    _estate(fake_ng)
    tctx = tool_ctx(call=ctx, sentence="Show the Lenovo servers", clock=clock,
                    catalog=StaticCatalog(kind_words={"lenovo": [("eseries", "device")]}))
    identity.ng_metadata(tctx, fake_ng).all_kinds()
    words = list(identity.asked_scope(tctx))
    assert _platform_words(words) == {"lenovo": ("lxclarity",)}
    assert not [one for one in words if one.as_ == "kind" and one.word == "lenovo"]


def test_an_answer_over_part_of_a_vendors_platforms_names_the_rest(clock, store):
    """'How many Dell volumes?' read on Compellent alone leaves out the Dell platforms of this installation that
    record volumes: the composer sends the model back for them and, if it does not read them, says so."""
    answer = _turn(clock, store, Estate(), "How many Dell volumes are there?", [
        tool_calls(("list_objects", {"scope": {"kind": "volume", "platform": "compellent"}, "count_only": True})),
        tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": ["r_1"]}], "language": "en"})),
        tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": ["r_1"]}], "language": "en"})),
        tool_calls(), tool_calls()])
    said = " ".join(badge["text"] for block in answer["blocks"] for badge in block.get("badges") or [])
    assert "not in this answer" in said
    assert all(name in said for name in ("EMC Unity", "E-series", "HPE MSA")), said


def test_a_word_the_catalogue_pins_to_a_platform_keeps_its_platform():
    # 'cisco' is pinned to LAN Cisco; the dictionary's Cisco models on SAN Cisco never take it over
    reading = identity.WordReading("platform", "cisco", "LAN Cisco", class_="lan", platforms=("lancisco",))
    assert identity._stale_alias(None, "cisco", [reading], None, ()) is False


def test_a_vendors_kind_of_several_classes_is_read_in_the_class_most_platforms_record_it_in(fake_ng, said, monkeypatch):
    # 'HPE volumes': array volumes (3PAR, MSA); the hypervisor's volumes are left out and said
    monkeypatch.setitem(PLATFORMS, "virtualization", [("vmware", "VMware"), ("morpheus", "HPE Morpheus VME")])
    monkeypatch.setitem(KINDS, "morpheus", [{"subsystem": "volume", "label": "Volume"},
                                           {"subsystem": "vm", "label": "VM"}])
    hpe = {"vendor_key": "HPE", "vendor_label": "HPE", "models": [
        model("MSA_P2K", "storage", "MSA", "dothill"), model("PAR3", "storage", "3PAR", "3par"),
        model("MORPHEUS", "virtualization", "Morpheus VME", "morpheus")]}
    monkeypatch.setattr(sys.modules[__name__], "VENDORS", [hpe if one["vendor_key"] == "HPE" else one for one in VENDORS])
    _estate(fake_ng)
    words, _tctx = said("How many HPE volumes are there?")
    word = _vendor_word(words, "hpe")
    assert set(word.platforms) == {"dothill", "3par"}, word.platforms
    assert "HPE Morpheus VME volumes are not included; ask for them separately." in word.note, word.note
