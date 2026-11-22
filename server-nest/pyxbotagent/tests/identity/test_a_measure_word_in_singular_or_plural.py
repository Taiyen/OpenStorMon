"""A measure word covers its singular and its plural ('session' covers 'Sessions'), and an offer puts first what the
word names most closely: the measure whose label is the word (the usual one when NG marks none), then labels with the
word, then what only a key, a shortcut or a family has. NG's own mark still wins; a tie marks nothing."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.core.words import names_measure, title_covers, words_of
from pyxbotagent.testing import SAMPLE_NOW_MS

CLASSES = [{"class": "network", "label": "Network", "active": True},
           {"class": "san", "label": "SAN", "active": True}]
PLATFORMS = {"network": [{"hw_type": "fortigate", "label": "FortiGate"}],
             "san": [{"hw_type": "sanbrcd", "label": "Brocade"}]}
KINDS = {"fortigate": [{"subsystem": "device", "label": "Device"}],
         "sanbrcd": [{"subsystem": "switch", "label": "Switch"}]}
CLASS_OF = {"fortigate": "network", "sanbrcd": "san"}
#: FortiGate's session measures as the live NG lists them: 'sessions' is also the shortcut of the rate and SSL rows.
SESSIONS = [
    {"metric": "setup_rate", "label": "Session Setup Rate", "shortcut": "sessions", "unit": "per_second"},
    {"metric": "ssl_vpn_tunnels", "label": "SSL VPN Tunnels", "shortcut": "sessions", "unit": "count"},
    {"metric": "sessions_total", "label": "Sessions", "shortcut": None, "unit": "count"},
    {"metric": "sessions_ipv4", "label": "Sessions IPv4", "shortcut": None, "unit": "count"},
    {"metric": "sessions_ipv6", "label": "Sessions IPv6", "shortcut": None, "unit": "count"},
    {"metric": "sessions_used_percent", "label": "Sessions Used", "shortcut": "%", "unit": "percent"},
    {"metric": "ssl_web_users", "label": "SSL Web Users", "shortcut": "sessions", "unit": "count"},
    {"metric": "cpu_util", "label": "CPU", "shortcut": "%", "unit": "percent"},
]
PORTS = [
    {"metric": "port_errors", "label": "Port Errors", "shortcut": None, "unit": "count"},
    {"metric": "ports_total", "label": "Ports", "shortcut": None, "unit": "count"},
    {"metric": "port_online", "label": "Ports Online", "shortcut": None, "unit": "count"},
]


def test_a_word_covers_its_singular_and_plural_but_not_half_a_hyphenated_word():
    assert names_measure("sessions_total", "Sessions", None, ["session"])
    assert names_measure("sessions_ipv4", "Sessions IPv4", None, ["session"])
    assert names_measure("port_online", "Ports Online", None, words_of("port online"))
    assert names_measure("address_count", "Addresses", None, ["address"])
    # counterexamples: half of a hyphenated word, a short word and another word
    assert not names_measure("sdwan_bits", "SD-WAN", None, ["wan"])
    assert title_covers("SD-WAN members", ["wan"]) == set()
    assert not names_measure("ios", "IOS", None, ["io"])
    assert not names_measure("session_errors", "Errors", None, ["sessionless"])


def _architecture(fake_ng, platform: str, metrics: list[dict[str, Any]]) -> None:
    fake_ng.add("GET", "architecture/classes", response=CLASSES)
    for class_, rows in PLATFORMS.items():
        fake_ng.add("GET", f"architecture/class/{class_}/hw_types", response=rows)
    base = f"architecture/class/{CLASS_OF[platform]}/hw_type/{platform}"
    fake_ng.add("GET", f"{base}/subsystems", response=KINDS[platform])
    kind = KINDS[platform][0]["subsystem"]
    fake_ng.add("GET", f"{base}/subsystem/{kind}/metrics", response=metrics)


def _offer(run, fake_ng, store, ctx, platform: str, metrics: list[dict[str, Any]], query: str):
    _architecture(fake_ng, platform, metrics)
    kind = KINDS[platform][0]["subsystem"]
    obj = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id="id-1", class_=CLASS_OF[platform], platform=platform,
                    kind=kind, name="Box1", verified_by="search", verified_at=SAMPLE_NOW_MS, status="determined",
                    candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase="Box1", from_ref=None,
                                                      matched_words=None))
    store.put_object_ref(ctx, obj)
    answer = run("capabilities", {"object_ref": obj.ref, "kind_of": "metrics", "query": query},
                 sentence=f"How many {query} does Box1 have?").answer
    keys = {one["ref"]: store.get_measure_ref(ctx, one["ref"]).key for one in answer.extras["measures"]}
    return answer, keys


def test_the_measure_whose_label_is_the_word_comes_first_as_the_usual_one(run, fake_ng, store, ctx):
    answer, keys = _offer(run, fake_ng, store, ctx, "fortigate", SESSIONS, "session")
    measures = answer.extras["measures"]
    assert [keys[one["ref"]] for one in measures] == [
        "sessions_total", "setup_rate", "sessions_ipv4", "sessions_ipv6", "sessions_used_percent",
        "ssl_vpn_tunnels", "ssl_web_users"]
    assert keys[answer.summary["usual_measure"]] == "sessions_total"
    assert measures[0]["usual"] is True and not any("usual" in one for one in measures[1:])


def test_a_plural_word_on_another_platform_takes_its_own_label(run, fake_ng, store, ctx):
    answer, keys = _offer(run, fake_ng, store, ctx, "sanbrcd", PORTS, "port")
    assert [keys[one["ref"]] for one in answer.extras["measures"]] == ["ports_total", "port_errors", "port_online"]
    assert keys[answer.summary["usual_measure"]] == "ports_total"


def test_counterexample_ngs_own_mark_beats_the_label_that_is_the_word(run, fake_ng, store, ctx):
    marked = [dict(row, grain_default=row["metric"] == "sessions_ipv4") for row in SESSIONS]
    answer, keys = _offer(run, fake_ng, store, ctx, "fortigate", marked, "sessions")
    assert keys[answer.summary["usual_measure"]] == "sessions_ipv4"
    assert keys[answer.extras["measures"][0]["ref"]] == "sessions_ipv4"


@pytest.mark.parametrize("query", ["usage", "usages"])
def test_counterexample_several_labels_that_are_the_word_mark_nothing(run, fake_ng, store, ctx, query):
    usage = [{"metric": f"usage_{unit}", "label": "Usage", "shortcut": None, "unit": unit}
             for unit in ("percent", "hertz", "cpu_core")]
    answer, keys = _offer(run, fake_ng, store, ctx, "fortigate", usage, query)
    assert [keys[one["ref"]] for one in answer.extras["measures"]] == ["usage_percent", "usage_hertz",
                                                                     "usage_cpu_core"]
    assert "usual_measure" not in answer.summary
