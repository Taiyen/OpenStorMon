"""Contract 1, the scope record: what the person's sentence says about the scope is read once, through NG's
vocabulary and the metadata the cache already holds, never by asking NG. Every name is a placeholder."""

from __future__ import annotations

from pyxbotagent.core.scope_ask import ScopeAsk
from pyxbotagent.testing import StaticCatalog, tool_ctx
from pyxbotagent.tools import identity


def _ask(at, sentence: str, **kwargs) -> ScopeAsk:
    return ScopeAsk(words=identity.asked_scope(at(sentence), **kwargs), source="sentence")


def test_a_platform_and_its_kind_are_read_whatever_word_names_the_platform(meta, at):
    for said in ("show me all kubernetes clusters", "show me all k8s clusters"):
        ask = _ask(at, said)
        assert ask.platforms() == {"kubernetes"} and ask.kinds() == {"cluster"}, said
    ask = _ask(at, "show me all openshift clusters")
    assert ask.platforms() == {"openshift"} and ask.kinds() == {"cluster"}


def test_a_class_word_with_its_own_kind_is_that_class_not_another_platforms_kind_of_the_same_words(meta, at):
    for said, kind in (("Give me a list of all storage pools with capacity (total, used, free)", "pool"),
                       ("list all storage volumes", "volume")):
        ask = _ask(at, said)
        assert ask.classes() == {"storage"} and ask.kinds() == {kind}, said
        assert not ask.platforms()
    # the platform named with them: its own kind of those words
    for said, kind in (("Give me a list of Nutanix storage pools with capacity", "storage_pool"),
                       ("list the nutanix storage volumes", "storage_volume")):
        ask = _ask(at, said)
        assert ask.platforms() == {"nutanix"} and ask.kinds() == {kind}, said


def test_a_word_mended_of_one_slip_counts_with_its_one_reading(meta, at):
    ask = _ask(at, "show me top 5 databases on Pstgresql by size")
    [word] = [one for one in ask.words if one.as_ == "platform"]
    assert word.mended and word.platforms == ("postgres",)
    assert ask.platforms() == {"postgres"}
    # 'databases' reads as the class and the kind: it binds neither until the person says which
    assert not ask.classes() and not ask.kinds()


def test_a_name_the_turn_holds_is_no_scope_word(meta, at):
    sentence = 'Show me datastores using storage "SIM - eseries"'
    assert "eseries" in _ask(at, sentence).platforms()
    ask = _ask(at, sentence, leave_out=["SIM - eseries"])
    assert not ask.platforms() and ask.classes() == {"storage"} and ask.kinds() == {"datastore"}


def test_nothing_is_read_without_a_sentence_or_without_metadata_and_ng_is_never_asked(estate, fake_ng, at):
    assert identity.asked_scope(at("show me all kubernetes clusters")) == ()  # nothing held yet
    estate.architecture()
    identity.ng_metadata(at(None), fake_ng).all_kinds()
    asked = len(fake_ng.requests)
    assert identity.asked_scope(at(None)) == ()
    assert identity.asked_scope(at("show me all kubernetes clusters"))
    assert len(fake_ng.requests) == asked


def test_a_short_plural_is_an_abbreviation_only_when_written_as_one(meta, at, ctx, clock):
    for said in ("show me all vm with configuration changes", "show me all VM with configuration changes",
                 "show me all VMs with configuration changes", "show me all VMS with configuration changes"):
        assert _ask(at, said).kinds() == {"vm"}, said
    # 'has' is never the plural of a two-letter key, and neither is a lowercase 'vms' the catalog does not list
    assert _ask(at, "which one has vm tools").kinds() == {"vm"}
    assert _ask(at, "Has any VM crashed").kinds() == {"vm"}
    assert _ask(at, "which pool has HA on").kinds() == {"pool", "ha"}
    assert not _ask(at, "show me all vms").kinds()
    listed = StaticCatalog(kind_words={"vms": [("vmware", "vm"), ("nutanix", "vm"), ("xenserver", "vm")],
                                       "virtual machines": [("vmware", "vm"), ("nutanix", "vm"),
                                                            ("xenserver", "vm")]})
    for said in ("show me all vms", "show me all virtual machines"):
        tctx = tool_ctx(call=ctx, sentence=said, catalog=listed, clock=clock)
        assert ScopeAsk(words=identity.asked_scope(tctx)).kinds() == {"vm"}, said


def test_the_kinds_a_run_of_words_spells_are_found_as_one_by_one_spelling_would_find_them(meta):
    platforms = sorted(meta.platforms)
    for phrase in ("pools", "pool", "storage pools", "storage pool", "vms", "vm", "clusters", "Storage volume",
                   "storagepool", "instance", "instances", "nodes", "has", "esxi", "datastores", "nothing here"):
        one_by_one = [(platform, row["kind"], row["label"]) for platform in platforms for row in meta.kinds_of(platform)
                      if identity.spelled_alike(phrase, row["kind"]) or identity.spelled_alike(phrase, row["label"])]
        assert meta.kinds_spelled(phrase, platforms) == one_by_one, phrase


def test_a_platform_key_ng_lists_not_is_told_the_platforms_the_sentence_names(meta, at, store, fake_ng):
    # live 11 Oct: "volumes from Lenovo DE and Compellent" sent the guessed key 'lenovode'; the refusal named no
    # platform, so the table was read for Compellent alone
    from pyxbotagent.tools.registry import call_tool

    fake_ng.add("POST", "architecture/items", body={"count": True, "subject": {"hw_type": "lenovode"}},
                error={"status": 400, "kind": "status", "body": "unknown hw_type"})
    outcome = call_tool("list_objects", at("Show me the volumes of NetApp and E-Series"), store, fake_ng,
                        {"scope": {"platforms": ["lenovode", "eseries"], "kind": "volume"}})
    assert not outcome.ok and outcome.refusal_code == "unknown_scope_value", outcome.to_json()
    message, step = outcome.refusal.message, outcome.refusal.detail["next_step"]
    assert "The sentence names" in message and "netapp (NetApp)" in message, message
    assert step.endswith("The platforms the sentence names are, as NG's keys: netapp, eseries."), step


def test_a_name_found_whole_outside_the_scope_asked_is_told_the_call_that_holds_it(meta, at, store, fake_ng, estate):
    # live 11 Oct: "VMs using capacity from storage SIM - eseries" searched the kind storage and gave up
    from pyxbotagent.tools.registry import call_tool

    estate.search("SIM - eseries", estate.row("d-1", "SIM - eseries", "eseries", "device"))
    outcome = call_tool("search_objects", at("Show me all VMs using capacity from storage SIM - eseries."), store,
                        fake_ng, {"query": "SIM - eseries", "scope": {"kind": "volume"}})
    assert outcome.ok, outcome.to_json()
    note = next(one for one in outcome.answer.notes if one.startswith("None of them lies in the asked scope"))
    assert "search_objects with scope {platform: eseries, kind: device} holds it" in note, note
