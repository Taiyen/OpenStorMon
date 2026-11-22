"""XBOT-013, the catalog's part: the signed catalog lists the plain plurals of NG's kind vm that NG itself does not
spell ('vms', 'virtual machine(s)') as that kind on every platform, and nothing that merely ends like them."""

from __future__ import annotations

import pytest

from pyxbotagent.catalog.catalog import load_catalog


@pytest.fixture(scope="module")
def catalog():
    return load_catalog(None)


@pytest.mark.parametrize("word", ["vms", "VMs", "virtual machine", "Virtual Machines"])
def test_a_plain_word_for_vms_is_the_kind_vm_on_every_platform(catalog, word):
    rows = catalog.kind_words_anywhere(word)
    assert [(one.subsystem, one.platform, one.class_) for one in rows] == [("vm", None, None)]


@pytest.mark.parametrize("word", ["has", "vm folders", "virtual"])
def test_counterexample_a_word_that_only_looks_alike_is_not_the_kind_vm(catalog, word):
    assert not [one for one in catalog.kind_words_anywhere(word) if one.subsystem == "vm"]
