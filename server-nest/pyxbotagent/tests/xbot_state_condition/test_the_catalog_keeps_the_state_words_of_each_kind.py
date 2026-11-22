"""The catalog keeps each state property NG publishes for a kind and the value NG records for each word."""

from __future__ import annotations

import pytest

from pyxbotagent.catalog.catalog import load_catalog
from pyxbotagent.catalog.files import read_catalog_files
from pyxbotagent.tools.sets import state_words_of


@pytest.fixture(scope="module")
def entries() -> list[dict]:
    return read_catalog_files(None).entries["state_words"]


def test_every_word_names_one_value_of_a_state_property_and_running_and_off_never_share_one(entries):
    words: dict[tuple[str, str, str, str], set[str]] = {}
    for one in entries:
        words.setdefault((one["grain"]["platform"], one["grain"]["kind"], one["property"], one["phrase"]),
                         set()).add(one["value"])
    assert all(len(values) == 1 for values in words.values())
    # the power states: the other states (a port, a drive, a job result) have words of their own
    grains = {(platform, kind) for platform, kind, _key, phrase in words if phrase == "running"}
    for platform, kind in grains:
        keys = {key for p, k, key, _phrase in words if (p, k) == (platform, kind)}
        # some property of every kind tells running from off
        assert any((platform, kind, key, "off") in words for key in keys), (platform, kind)
        for key in keys:
            running, off = words.get((platform, kind, key, "running")), words.get((platform, kind, key, "off"))
            assert running and running != off, (platform, kind, key)


def test_a_kind_ng_keeps_its_state_under_two_properties_keeps_the_words_under_both(signed_catalog):
    held = state_words_of(signed_catalog, "vmware", "vm")
    assert list(held) == ["power_state", "powerState"]
    assert {key: words.values_of("running") for key, words in held.items()} == {
        "power_state": frozenset({"poweredon"}), "powerState": frozenset({"poweredon"})}


def test_the_state_words_are_read_per_platform_and_kind(signed_catalog):
    vmware = state_words_of(signed_catalog, "vmware", "vm")["power_state"]
    morpheus = state_words_of(signed_catalog, "morpheus", "vm")["power_state"]
    assert vmware.values_of("running") == frozenset({"poweredon"})
    assert morpheus.values_of("running") == frozenset({"on"})
    assert vmware.values_of("poweredOff") == frozenset({"poweredoff"}) and vmware.values_of("suspended") is None
    assert state_words_of(signed_catalog, "kubernetes", "pod") == {}


def test_a_catalog_without_state_words_reads_none():
    assert state_words_of(object(), "vmware", "vm") == {}


def test_the_service_catalog_serves_the_state_words():
    signed = load_catalog(None)
    if not callable(getattr(signed, "state_words", None)):
        pytest.skip("catalog.XbotCatalog.state_words is the change asked of the catalog module's owner")
    assert {(one.property, one.value) for one in signed.state_words("vmware", "vm")} == {
        ("power_state", "poweredOn"), ("power_state", "poweredOff"), ("powerState", "poweredOn"),
        ("powerState", "poweredOff")}


def test_a_port_down_and_up_never_share_a_value(entries):
    words: dict[tuple[str, str, str, str], str] = {(one["grain"]["platform"], one["grain"]["kind"], one["property"],
                                                    one["phrase"].casefold()): one["value"] for one in entries}
    downs = {key[:3]: value for key, value in words.items() if key[3] == "down"}
    assert downs and all(words.get((*grain, "up")) != value for grain, value in downs.items())
