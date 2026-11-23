"""A hyphenated word is one word when it names a measure: "wan" is half of "SD-WAN" (a FortiGate's yes/no flag that
it runs SD-WAN) and names no WAN data, so asking a FortiGate for "wan" must not narrow its offer to that flag alone.
A word that stands on its own in a name ("vpn" in "IPsec VPN") keeps covering it."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.core.words import compound_words, names_measure, words_of
from pyxbotagent.testing.ng_rows import search_parents

DEVICE = "architecture/class/lan/hw_type/fortigate/subsystem/device"
#: FortiGate device metrics and capability flags as NG's definition names them (Lan.ts).
METRICS = [
    {"metric": "cpu_usage", "label": "CPU Usage", "shortcut": "%", "unit": "percent"},
    {"metric": "sessions_total", "label": "Sessions", "shortcut": None, "unit": "count"},
    {"metric": "bits_data_in", "label": "Data in", "shortcut": "b/s", "unit": "bits_per_second"},
    {"metric": "bits_data_out", "label": "Data out", "shortcut": "b/s", "unit": "bits_per_second"},
]
PROPERTIES = [{"property_name": key, "label": label, "type": None, "unit": None}
              for key, label in (("model", "Model"), ("has_vpn", "IPsec VPN"), ("has_ssl_vpn", "SSL VPN"),
                                 ("has_sdwan", "SD-WAN"), ("has_bgp", "BGP"), ("has_link_monitor", "Link"))]


def _offer(run, estate, query: str) -> Any:
    found = {"item_id": "fgt-1", "label": "FgT1", "hw_type": "fortigate", "class": "lan", "subsystem": "device",
             **search_parents()}
    ng = estate.ng
    ng.add("GET", "architecture/classes", response=[{"class": "lan", "label": "LAN", "active": True}])
    ng.add("GET", "architecture/class/lan/hw_types", response=[{"hw_type": "fortigate", "label": "FortiGate"}])
    ng.add("GET", "architecture/class/lan/hw_type/fortigate/subsystems",
           response=[{"subsystem": "device", "label": "Device"}])
    ng.add("GET", f"{DEVICE}/metrics", response=METRICS)
    ng.add("GET", f"{DEVICE}/properties", params={"typed": "true"}, response=PROPERTIES)
    estate.search("FgT1", found)
    ref = run("search_objects", {"query": "FgT1"}).answer.extras["candidates"][0]["ref"]
    return run("capabilities", {"object_ref": ref, "query": query}, sentence=f"show {query} data of FgT1").answer


def _labels(answer) -> list[str]:
    return [one["label"] for one in answer.extras["measures"]]


def test_wan_does_not_narrow_a_fortigate_to_its_sd_wan_flag(run, estate):
    answer = _offer(run, estate, "wan")
    assert _labels(answer) != ["SD-WAN"]
    assert len(_labels(answer)) == len(METRICS) + len(PROPERTIES)
    assert any("No measure offered by NG's metadata for this grain has the word(s) 'wan'" in note for note in answer.notes)


@pytest.mark.parametrize("query", ["sd-wan", "SD WAN", "sdwan"])
def test_the_whole_hyphenated_word_still_names_the_flag(run, estate, query):
    assert _labels(_offer(run, estate, query)) == ["SD-WAN"]


def test_a_word_standing_alone_in_a_name_still_covers_it(run, estate):
    assert _labels(_offer(run, estate, "vpn")) == ["IPsec VPN", "SSL VPN"]


def test_half_of_a_hyphenated_label_covers_nothing_and_the_whole_word_does():
    assert names_measure("has_sdwan", "SD-WAN", None, words_of("wan")) is False
    assert names_measure(None, "SD-WAN", None, words_of("sd")) is False
    for asked in ("sd-wan", "sd wan", "sdwan", "SD WAN"):
        assert names_measure(None, "SD-WAN", None, words_of(asked)), asked
    assert names_measure("read_be", "Read Back-end", None, words_of("backend"))
    assert names_measure("read_be", "Read Back-end", None, words_of("read back-end"))
    assert names_measure("read_be", "Read Back-end", None, words_of("back")) is False
    # half of "Off-heap" is not heap memory; the whole word is
    assert names_measure("offheap", "Off-heap Memory", None, words_of("heap memory")) is False
    assert names_measure("offheap", "Off-heap Memory", None, words_of("off-heap memory"))


def test_counterexample_standalone_words_and_slash_sides_cover_as_before():
    assert names_measure("has_vpn", "IPsec VPN", None, words_of("vpn"))
    assert names_measure("has_ssl_vpn", "SSL VPN", None, words_of("ssl vpn"))
    # each side of a slash is a word of its own, and NG's camelCase key spells neither
    assert names_measure("avgOperationsPerDay", "Operations/Day", None, words_of("operations"))
    assert names_measure("rw", "Read/Write", None, words_of("read"))
    # a spaced dash separates words, it joins nothing
    assert names_measure("x", "Storage - Server", None, words_of("server"))


def test_compound_words_read_the_same_words_as_words_of():
    for text in ("SD-WAN", "(SD-WAN) links", "Out-of-band", "Storage - Server/VM", "today's-x", "Phase-2", "", "-"):
        assert [word for parts in compound_words(text) for word in parts] == words_of(text), text
    assert compound_words("Read Back-end I/O") == [("read",), ("back", "end"), ("i",), ("o",)]
