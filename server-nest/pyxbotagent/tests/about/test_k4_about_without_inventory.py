""""What can you do?" answers from one device read and NG's metadata, never by searching the inventory; an example
only names an object the conversation already holds. Every name here is a placeholder."""

from __future__ import annotations

import json

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.testing.shown import shown
from pyxbotagent.compose.about import about_markdown
from pyxbotagent.core import schemas
from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog
from pyxbotagent.tools import about as about_tool
from pyxbotagent.tools.registry import REGISTRY


def _hold(store, ctx, item_id: str, name: str, platform: str, kind: str, *, status: str = "determined") -> ObjectRef:
    """An object the conversation holds, as a search of an earlier turn made it."""
    obj = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=item_id, platform=platform, kind=kind, name=name,
                    verified_by="search", verified_at=SAMPLE_NOW_MS, status=status,
                    candidates_found=1 if status != "candidate" else 2,
                    origin=Origin(turn_seq=1, how="named", phrase=name))
    store.put_object_ref(ctx, obj)
    return obj


def _compose(store, ctx, clock, ng, result_ref: str) -> dict:
    env = ComposeEnv(ctx=ctx, store=store, ng=ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={result_ref})
    composed = compose_answer([{"kind": "about", "result_refs": [result_ref]}], env)
    message = build_message(composed, thread_id=ctx.thread_id, turn_seq=1, created_at=clock(), trace=[], usage=None,
                            turn_ms=0)
    problems = schemas.errors(message, "message")
    assert not problems, problems
    return message


def test_the_service_loader_switches_the_tool_on_under_its_own_signature():
    assert about_tool.TOOL_NAME in REGISTRY
    signed = schemas.tool_signatures()[about_tool.TOOL_NAME]
    assert json.loads(json.dumps(about_tool.SIGNATURE)) == signed
    assert REGISTRY.get("about").input_ref == schemas.tool_input_ref("about")
    assert "about" in signed["x-claims"]


def test_the_installation_is_told_from_one_read_of_the_devices_and_no_object_is_searched(estate, run):
    estate.architecture().devices(*estate.DEVICES)
    outcome = run({})
    assert outcome.ok, outcome.refusal
    assert estate.device_reads() == 1
    assert estate.paths("POST") == ["architecture/items"] and "architecture/search" not in estate.paths()
    extras = outcome.answer.extras
    assert extras["devices_seen"] == 12
    # the examples speak of the busiest platform and kind by NG's labels
    assert "list all 3PAR Storage systems" in extras["examples"]


def test_without_an_object_in_the_conversation_no_example_names_one(estate, run):
    estate.architecture().devices(*estate.DEVICES)
    extras = run({}).answer.extras
    device_names = {row["label"] for row in estate.DEVICES}
    # the device list is not a source of names for examples
    assert not [one for one in extras["examples"] for name in device_names if name in one]
    assert not [one for one in extras["examples"] if one.startswith("find ")]


def test_an_object_the_conversation_holds_names_the_examples_with_its_own_grain(estate, run, store, ctx):
    _hold(store, ctx, "vm-1", "lnx-app-001", "vmware", "vm")
    estate.architecture().devices(*estate.DEVICES)
    extras = run({}).answer.extras
    assert "find lnx-app-001" in extras["examples"]
    # platform, kind and metric are the held object's, never the busiest grain's metric beside its name
    assert "list all VMware VMs" in extras["examples"]
    assert all("3par" not in one.casefold() for one in extras["examples"])
    assert estate.paths("POST") == ["architecture/items"]


def test_a_settled_object_is_taken_before_a_candidate(estate, run, store, ctx):
    _hold(store, ctx, "vm-2", "db-candidate", "vmware", "vm", status="candidate")
    _hold(store, ctx, "vm-1", "lnx-app-001", "vmware", "vm")
    _hold(store, ctx, "vm-3", "web-candidate", "vmware", "vm", status="candidate")
    estate.architecture().devices(*estate.DEVICES)
    extras = run({}).answer.extras
    assert "find lnx-app-001" in extras["examples"]
    assert not [one for one in extras["examples"] if "candidate" in one]


def test_a_platform_is_its_devices_and_the_kinds_ng_records_for_it_uncounted(estate, run):
    estate.architecture().devices(*estate.DEVICES)
    outcome = run({"platform": "vmware"})
    assert outcome.ok, outcome.refusal
    extras = outcome.answer.extras
    assert extras["view"] == "platform" and extras["devices_seen"] == 2
    assert extras["kinds"] == [{"kind": row["subsystem"], "label": row["label"]} for row in estate.KINDS["vmware"]]
    assert extras["kinds_total"] == len(estate.KINDS["vmware"])
    # no object of any kind is counted: no listing per kind, one read of the devices
    assert estate.paths("POST") == ["architecture/items"] and estate.device_reads() == 1
    assert outcome.answer.summary["counts_are"] == about_tool.KINDS_COUNT
    # the first kind in NG's order that is an object of its own speaks for the platform
    assert "list all VMware VMs" in extras["examples"]
    said = about_markdown(extras)
    assert "Your account sees 2 devices of VMware." in said
    assert "NG records these kinds of VMware objects: VM, ESXI VM, ESXi, vCenter, VM Folder." in said
    # counter-case: nothing is said as seen per kind
    assert "sees these kinds" not in said


def test_an_object_of_another_platform_names_no_example_of_this_one(estate, run, store, ctx):
    _hold(store, ctx, "d-3par-1", "3par-a", "3par", "device")
    estate.architecture().devices(*estate.DEVICES)
    extras = run({"platform": "vmware"}).answer.extras
    assert not [one for one in extras["examples"] if "3par-a" in one]
    _hold(store, ctx, "vm-1", "lnx-app-001", "vmware", "vm")
    extras = run({"platform": "vmware"}).answer.extras
    assert "find lnx-app-001" in extras["examples"]


def test_a_platform_the_key_sees_no_device_of_says_so_and_still_names_its_kinds(estate, run):
    estate.architecture().devices(estate.device("d-3par-1", "3par-a", "3par"))
    outcome = run({"platform": "vmware"})
    extras = outcome.answer.extras
    assert extras["devices_seen"] == 0 and len(extras["kinds"]) == 5
    assert outcome.answer.empty is not None
    assert outcome.answer.empty.statement == "Your account sees no VMware devices."
    assert "the platform is not monitored" in outcome.answer.empty.does_not_mean
    assert "Your account sees no VMware devices." in about_markdown(extras)


def test_the_about_claim_lays_the_answer_out_word_for_word(estate, run, store, ctx, clock, fake_ng):
    estate.architecture().devices(*estate.DEVICES)
    outcome = run({"platform": "vmware"})
    message = _compose(store, ctx, clock, fake_ng, outcome.answer.refs_out.result_ref)
    claim = message["claims"][0]
    assert claim["kind"] == "about" and claim["verification"]["passed"]
    assert claim["view"] == "platform" and claim["seen_by"] == "your account"
    block = message["blocks"][0]
    assert block["type"] == "text" and block["tone"] is None
    assert block['config']['markdown'] == shown(about_markdown(outcome.answer.extras))
    assert block["config"]["citations"] == []


def test_an_about_draft_over_another_read_is_refused(estate, run, store, ctx, clock, fake_ng):
    estate.architecture().devices(*estate.DEVICES)
    run({})
    from pyxbotagent.core.refs import Freshness, Recipe, Result, Subject, pending_data

    now = clock()
    other = Result(ref=store.allocate_ref(ctx, "r"), tool="devices",
                   recipe=Recipe(tool="devices", args={}, window=None),
                   subject=Subject(), shape="rows", columns=[], row_count=0, summary={}, complete=True,
                   freshness=Freshness(read_at=now), data=pending_data(now), created_at=now)
    store.put_result(ctx, other, [])
    message = _compose(store, ctx, clock, fake_ng, other.ref)
    claim = message["claims"][0]
    assert claim["kind"] == "unavailable" and not claim["verification"]["passed"]
    assert claim["verification"]["failed"][0].startswith("R-SOURCE")
