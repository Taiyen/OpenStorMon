"""XBOT-013: 'VM', 'VMs' and 'VMS' are one kind wherever the person's word is read - in what they asked and when the
model looks the word up as a name. A three-letter word ending in s is the plural of a two-letter key only when
written as an abbreviation or listed by the catalog ('has' is never HA), and an object that wears the word is still
found. Every name is a placeholder."""

from __future__ import annotations

import pytest

from pyxbotagent.testing import StaticCatalog, tool_ctx
from pyxbotagent.tools.registry import call_tool

SENTENCE = "show me all {} with configuration changes during last month"


@pytest.mark.parametrize("word", ["VM", "VMs", "VMS"])
def test_the_word_looked_up_as_a_name_is_the_kind_vm(run, meta, estate, word):
    estate.search(word)
    answer = run("search_objects", {"query": word}, sentence=SENTENCE.format(word)).answer
    assert [(one["kind"], one["platforms"]) for one in answer.summary["read_as"]] == [
        ("vm", ["nutanix", "vmware", "xenserver"])]
    assert answer.empty is None


def test_a_lowercase_plural_is_the_kind_only_when_the_catalog_lists_it(meta, estate, store, ctx, fake_ng, clock):
    estate.search("vms")
    plain = call_tool("search_objects", tool_ctx(call=ctx, sentence=SENTENCE.format("vms"), catalog=StaticCatalog(),
                                                 clock=clock), store, fake_ng, {"query": "vms"}).answer
    assert "read_as" not in plain.summary
    listed = StaticCatalog(kind_words={"vms": [("vmware", "vm"), ("nutanix", "vm"), ("xenserver", "vm")]})
    estate.search("vms")
    read = call_tool("search_objects", tool_ctx(call=ctx, sentence=SENTENCE.format("vms"), catalog=listed,
                                                clock=clock), store, fake_ng, {"query": "vms"}).answer
    assert {one["kind"] for one in read.summary["read_as"]} == {"vm"}


def test_has_is_never_the_kind_ha(run, meta, estate):
    estate.search("has")
    answer = run("search_objects", {"query": "has"}, sentence="which pool has HA on").answer
    assert "read_as" not in answer.summary


def test_an_object_wearing_the_word_is_still_found(run, meta, estate):
    estate.search("VMS", estate.row("x-1", "VMS", "netapp", "volume"))
    answer = run("search_objects", {"query": "VMS"}, sentence="how full is the volume VMS").answer
    assert [one["name"] for one in answer.extras["candidates"]] == ["VMS"]
