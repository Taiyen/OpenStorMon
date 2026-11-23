"""A kind word a named platform does not record is refused with the kinds NG labels by that word: a kind whose key or
label is the word comes first ('interface' is FortiGate's physical, labelled Interface), a kind whose label only has
the word after it ('Tunnel Interface'). An unknown word gets the old refusal."""

from __future__ import annotations

from typing import Any

import pytest

ITEMS = "architecture/items"
CLASSES = [{"class": "network", "label": "Network", "active": True},
           {"class": "storage", "label": "Storage", "active": True}]
PLATFORMS = {"network": [{"hw_type": "fortigate", "label": "FortiGate"}],
             "storage": [{"hw_type": "storwize", "label": "IBM Storwize"}]}
KINDS = {
    "fortigate": [{"subsystem": "device", "label": "Device"}, {"subsystem": "physical", "label": "Interface"},
                  {"subsystem": "tunnel", "label": "Tunnel Interface"},
                  {"subsystem": "portchannel", "label": "Port Channel"},
                  {"subsystem": "managedswitchport", "label": "Managed Switch Port"}],
    "storwize": [{"subsystem": "pool", "label": "Pool"}, {"subsystem": "vdisk", "label": "Volume"},
                 {"subsystem": "vdiskcopy", "label": "Volume Copy"}],
}
CLASS_OF = {row["hw_type"]: class_ for class_, rows in PLATFORMS.items() for row in rows}


def _architecture(fake_ng) -> None:
    fake_ng.add("GET", "architecture/classes", response=CLASSES)
    for class_, rows in PLATFORMS.items():
        fake_ng.add("GET", f"architecture/class/{class_}/hw_types", response=rows)
    for platform, rows in KINDS.items():
        base = f"architecture/class/{CLASS_OF[platform]}/hw_type/{platform}"
        fake_ng.add("GET", f"{base}/subsystems", response=rows)
        for row in rows:
            fake_ng.add("GET", f"{base}/subsystem/{row['subsystem']}/properties", params={"typed": "true"},
                        response=[])


def _refused(run, fake_ng, scope: dict[str, Any]):
    _architecture(fake_ng)
    outcome = run("list_objects", {"scope": scope}, sentence="list the interfaces of FortiGate")
    assert outcome.refusal_code == "unknown_scope_value", outcome.to_json()
    assert ITEMS not in [path for method, path, _body in fake_ng.requests if method == "POST"]
    return outcome.refusal


@pytest.mark.parametrize("platform, word, first, label, worded", [
    ("fortigate", "interface", "physical", "Interface", ["tunnel"]),
    ("fortigate", "interfaces", "physical", "Interface", ["tunnel"]),
    ("storwize", "volumes", "vdisk", "Volume", ["vdiskcopy"]),
])
def test_a_kind_word_is_refused_with_the_kind_ng_labels_so(run, fake_ng, platform, word, first, label, worded):
    refusal = _refused(run, fake_ng, {"platform": platform, "kind": word})
    like = refusal.detail["kinds_like"]
    assert like[0] == {"platform": platform, "kind": first, "label": label, "from": "name"}
    assert [one["kind"] for one in like[1:]] == worded
    assert all(one["from"] == "label word" for one in like[1:])
    assert f"NG calls these {label}." in refusal.message
    assert refusal.detail["next_step"].startswith(f"Send scope.kind {first} (NG labels it {label})")
    # the keys stay beside it, as before
    assert refusal.detail["platform_kinds"] == [row["subsystem"] for row in KINDS[platform]]
    assert "property_of" not in refusal.detail


def test_a_word_only_a_label_has_is_offered_last_and_not_picked(run, fake_ng):
    refusal = _refused(run, fake_ng, {"platform": "fortigate", "kind": "channel"})
    assert refusal.detail["kinds_like"] == [{"platform": "fortigate", "kind": "portchannel", "label": "Port Channel",
                                             "from": "label word"}]
    assert "whose name has the word: Port Channel (portchannel)" in refusal.message
    assert "when that is the one meant" in refusal.detail["next_step"]


def test_counterexample_an_unknown_word_gets_the_old_refusal(run, fake_ng):
    refusal = _refused(run, fake_ng, {"platform": "fortigate", "kind": "gizmo"})
    assert "kinds_like" not in refusal.detail
    assert refusal.message == "kind 'gizmo' is not recorded on platform 'fortigate' (FortiGate) in this installation."
    assert refusal.detail["platform_kinds"] == [row["subsystem"] for row in KINDS["fortigate"]]


def test_without_a_platform_a_label_word_is_offered_only_when_nothing_matched_whole(run, fake_ng):
    whole = _refused(run, fake_ng, {"kind": "interfaces"})
    assert whole.detail["kinds_like"] == [{"platform": "fortigate", "kind": "physical", "label": "Interface",
                                           "from": "name"}]
    worded = run("list_objects", {"scope": {"kind": "copy"}}).refusal
    assert worded.detail["kinds_like"] == [{"platform": "storwize", "kind": "vdiskcopy", "label": "Volume Copy",
                                            "from": "label word"}]
