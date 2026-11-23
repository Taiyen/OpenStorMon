"""The about template lays out the tool's answer, and says nothing the answer does not hold."""

from __future__ import annotations

from pyxbotagent.compose.about import TOP_PLATFORMS, about_block, about_fallback, about_markdown, platforms_line
from pyxbotagent.compose.plain import program_words
from pyxbotagent.core import schemas
from pyxbotagent.tools import about as about_tool
from pyxbotagent.tools.registry import REGISTRY


def _payload(**fields):
    registered = REGISTRY.names()
    base = {"view": "installation", "seen_by": about_tool.SEEN_BY_OWN, "class": None, "class_label": None,
            "platform": None, "platform_label": None,
            "devices_seen": 0, "areas": [], "kinds": [], "kinds_not_seen": [],
            "capabilities": [{**one, "example": None} for one in about_tool.offered_kinds(registered)],
            "limits": about_tool.limits_for(registered), "examples": []}
    base.update(fields)
    return base


def _platform(label, devices):
    return {"platform": label.lower().replace(" ", ""), "label": label, "devices": devices, "example": None}


def test_a_long_list_shows_the_busiest_and_counts_the_rest():
    rows = [_platform("Alpha", 1), _platform("Bravo", 5), _platform("Charlie", 2), _platform("Delta", 2),
            _platform("Echo", 9), _platform("Foxtrot", 1)]
    assert platforms_line(rows) == "Echo (9), Bravo (5), Charlie (2), Delta (2), +2 more"
    assert platforms_line(rows[:TOP_PLATFORMS]) == "Bravo (5), Charlie (2), Delta (2), Alpha (1)"


def test_the_installation_view_has_every_part(estate, run):
    estate.architecture().devices(*estate.DEVICES)
    extras = run({}).answer.extras
    text = about_markdown(extras)
    assert text.startswith("**What I can help with**")
    for heading in ("You can ask me to:", "What I don't do:"):
        assert heading in text
    if any(one["section"] == "also" for one in extras["capabilities"]):
        assert "I can also read:" in text
    assert "- **Storage** — 3PAR (3), NetApp (2), EMC Unity (1), IBM DS8k (1), +2 more" in text
    assert "- **Server** — VMware (2), IBM Power Systems (1)" in text
    assert '- list things (e.g. "list all 3PAR Storage systems")' in text
    # an area the key sees nothing of is not named
    assert "Backup" not in text and "Veeam" not in text


def test_every_example_and_platform_said_is_in_the_answer(estate, run):
    estate.architecture().devices(*estate.DEVICES)
    extras = run({}).answer.extras
    text = about_markdown(extras)
    quoted = [part for index, part in enumerate(text.split('"')) if index % 2 == 1]
    assert quoted and set(quoted) <= set(extras["examples"])
    known = {one["label"] for area in extras["areas"] for one in area["platforms"]}
    for platform in estate.PLATFORMS["backup"]:
        assert platform["label"] not in text
    for area in extras["areas"]:
        shown = sorted(area["platforms"], key=lambda one: -one["devices"])[:TOP_PLATFORMS]
        assert all(one["label"] in known and one["label"] in text for one in shown)


def test_a_class_lists_all_its_platforms(estate, run):
    estate.architecture().devices(*estate.DEVICES)
    text = about_markdown(run({"class": "storage"}).answer.extras)
    assert text.startswith("**What I can help with in Storage**")
    assert "Your account sees 9 devices in this area, on 6 platforms:" in text
    assert "- **3PAR** — 3 devices" in text and "- **Pure Storage** — 1 device" in text
    assert "VMware" not in text


def test_a_platform_lists_its_kinds(estate, run):
    estate.architecture().devices(*estate.DEVICES)
    text = about_markdown(run({"platform": "vmware"}).answer.extras)
    assert text.startswith("**What I can help with on VMware**")
    assert "NG records these kinds of VMware objects: VM, ESXI VM, ESXi, vCenter, VM Folder." in text
    assert '(e.g. "list all VMware VMs")' in text
    # a kind is what NG records, never a count of objects seen
    assert "— 146" not in text and "sees no objects of" not in text


def test_nothing_seen_is_said_plainly():
    assert ("Your account sees no monitored devices in this installation, so there is nothing I can read for you "
            "yet.") in about_markdown(_payload())
    assert "Your account sees no devices in the Backup area" in about_markdown(
        _payload(view="class", **{"class": "backup"}, class_label="Backup"))
    assert "Your account sees no VMware devices" in about_markdown(
        _payload(view="platform", platform="vmware", platform_label="VMware", devices_seen=0))


def test_a_text_block_of_a_message(estate, run):
    estate.architecture().devices(*estate.DEVICES)
    extras = run({}).answer.extras
    block = about_block(extras, block_id="b_3", claim_ids=["c_1"])
    schemas.validate(block, "message#/$defs/Block")
    assert block["config"]["markdown"] == about_markdown(extras)
    assert block["fallback_text"] == about_fallback(extras)
    assert "**" not in block["fallback_text"] and "\n" not in block["fallback_text"]
    assert ".." not in block["fallback_text"]
    # the gate every text passes on its way to the person would let all of it through
    assert program_words(block["config"]["markdown"]) == []
    assert program_words(block["fallback_text"]) == []


def test_the_fallback_says_the_same_facts(estate, run):
    estate.architecture().devices(*estate.DEVICES)
    extras = run({"platform": "vmware"}).answer.extras
    fallback = about_fallback(extras)
    for one in extras["kinds"]:
        assert one["label"] in fallback
    for example in extras["examples"]:
        assert f'"{example}"' in fallback
    for limit in extras["limits"]:
        assert limit in fallback
