"""A class or platform NG defines that nothing of is monitored here is a definite answer, not a wrong word: a read
that can say an absence answers it empty with that statement, and the absence or zero drafted over it is verified.
A word NG does not know stays refused as an unknown word. A name no object under a container wears is said as that,
never as an object the installation no longer holds, and the listing without the names comes back as the call put
right."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.compose.plain import program_words
from pyxbotagent.core import schemas
from pyxbotagent.core.errors import RETRY_WITH
from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, tool_ctx
from pyxbotagent.tools import about as about_tool
from pyxbotagent.tools.identity import UNKNOWN_WORD_SAYS
from pyxbotagent.tools.registry import Registry

ITEMS = "architecture/items"


def _ng_defines(fake_ng, platform: str) -> None:
    fake_ng.add("POST", ITEMS, body={"subject": {"hw_type": platform}, "count": True}, response={"count": 0})


def _ng_does_not_know(fake_ng, platform: str) -> None:
    fake_ng.add("POST", ITEMS, body={"subject": {"hw_type": platform}, "count": True},
                error={"status": 400, "kind": "status", "body": f"subject.hw_type '{platform}' is unknown"})


def _compose(ctx, store, clock, draft: dict[str, Any]) -> dict[str, Any]:
    env = ComposeEnv(ctx=ctx, store=store, ng=None, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={one.ref for one in store.list_results(ctx)})
    message = build_message(compose_answer([draft], env), thread_id=ctx.thread_id, turn_seq=1, created_at=clock(),
                            trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message")
    [claim] = message["claims"]
    return claim


@pytest.mark.parametrize("platform, kind", [("oracledb", "instance"), ("mssql", "database")])
@pytest.mark.parametrize("drafted", ["absence", "count"])
def test_a_platform_ng_defines_but_nothing_monitors_is_an_empty_answer(run, estate, store, ctx, clock, platform,
                                                                       kind, drafted):
    estate.architecture()
    _ng_defines(estate.ng, platform)
    outcome = run("list_objects", {"scope": {"platform": platform, "kind": kind}})
    assert outcome.ok, outcome.to_json()
    answer = outcome.answer
    assert answer.empty.statement == f"{platform} is not monitored in this installation."
    assert not program_words(answer.empty.statement)
    # built by the registry for any tool that can say an absence: none of the tool's own extras
    assert answer.extras == {}
    claim = _compose(ctx, store, clock, {"kind": drafted, "result_refs": [answer.refs_out.result_ref]})
    assert claim["verification"]["passed"], claim
    assert f"{platform} is not monitored in this installation" in claim["text"]


def test_a_class_ng_lists_with_nothing_in_use_is_an_empty_answer_of_every_listing(run, estate, store, ctx, clock):
    estate.architecture()
    for tool, args in (("list_objects", {"scope": {"class": "database", "kind": "instance"}}),
                       ("devices", {"class": "database"})):
        outcome = run(tool, args)
        assert outcome.ok, outcome.to_json()
        assert outcome.answer.empty.statement == "Nothing in the Database area is monitored in this installation."
        claim = _compose(ctx, store, clock, {"kind": "absence", "result_refs": [outcome.answer.refs_out.result_ref]})
        assert claim["verification"]["passed"] and "Database area" in claim["text"]


def test_conditions_over_a_platform_not_in_use_had_nothing_to_judge(run, estate, store, ctx, clock):
    estate.architecture()
    _ng_defines(estate.ng, "oracledb")
    outcome = run("list_objects", {"scope": {"platform": "oracledb", "kind": "instance"},
                                   "conditions": [{"key": "state", "op": "eq", "value": "down"}]})
    assert outcome.ok, outcome.to_json()
    claim = _compose(ctx, store, clock, {"kind": "none_passed", "result_refs": [outcome.answer.refs_out.result_ref]})
    assert claim["kind"] == "absence" and claim["verification"]["passed"], claim


@pytest.mark.parametrize("word", ["vmwre", "orcl"])
def test_a_word_ng_does_not_know_stays_an_unknown_word(run, estate, word):
    estate.architecture()
    _ng_does_not_know(estate.ng, word)
    outcome = run("list_objects", {"scope": {"platform": word, "kind": "vm"}})
    assert outcome.refusal_code == "unknown_scope_value"
    assert UNKNOWN_WORD_SAYS in outcome.refusal.message


def test_a_word_the_catalog_reads_as_a_platform_is_refused_without_asking_ng(run, estate):
    estate.architecture()
    outcome = run("list_objects", {"scope": {"platform": "vsphere", "kind": "vm"}})
    assert outcome.refusal_code == "unknown_scope_value"
    # the person reads NG's name of the platform meant; the key to send is the model's
    assert "It may stand for VMware." in outcome.refusal.message
    assert "vmware (VMware)" in outcome.refusal.detail["next_step"]
    assert ITEMS not in estate.paths("POST")


def test_a_tool_that_says_no_absence_says_the_statement_to_the_person(estate, fake_ng, store, ctx, clock):
    estate.architecture()
    held = Registry()
    about_tool.register(held)
    outcome = held.call("about", tool_ctx(call=ctx, catalog=StaticCatalog(), clock=clock), store, fake_ng,
                        {"class": "database"})
    assert outcome.refusal_code == "unknown_scope_value"
    assert outcome.refusal.message == "Nothing in the Database area is monitored in this installation."
    assert outcome.refusal.detail["for_person"] is True


def _held(store, ctx, *, item_id: str, platform: str, kind: str, name: str) -> str:
    ref = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=item_id, class_="virtualization", platform=platform,
                    kind=kind, name=name, verified_by="search", verified_at=SAMPLE_NOW_MS, status="determined",
                    candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase=name, from_ref=None,
                                                      matched_words=None))
    store.put_object_ref(ctx, ref)
    return ref.ref


@pytest.mark.parametrize("platform, kind, container, name", [
    ("vmware", "vm", "cluster", "web01"),
    ("hyperv", "vm", "host", " db02"),
])
def test_a_name_no_object_under_a_container_wears_is_said_so_with_the_listing_put_right(
        run, estate, store, ctx, platform, kind, container, name):
    estate.architecture()
    box = _held(store, ctx, item_id="box-1", platform=platform, kind=container, name="box01")
    # the name as NG is asked it: without the spaces around it
    subject = {"subsystem": kind, "container": {"item_id": "box-1"}, "names": [name.strip()], "hw_type": platform}
    names = [name]
    estate.ng.add("POST", ITEMS, body={"subject": subject, "page": 1, "limit": 1000},
                  error={"status": 404, "kind": "status", "body": f"Item '{name.strip()}' not found"})
    scope = {"platform": platform, "kind": kind, "container_ref": box}
    outcome = run("list_objects", {"scope": scope, "names": names})
    assert outcome.refusal_code == "unknown_item"
    message = outcome.refusal.message
    assert "is named" in message and "no longer holds" not in message
    assert outcome.refusal.detail[RETRY_WITH] == {"scope": scope}


@pytest.mark.parametrize("scope, fixed", [
    # a class NG does not list beside a platform that says its own
    ({"class": "server", "platform": "vmware", "kind": "vm"}, {"platform": "vmware", "kind": "vm"}),
    ({"class": "compute", "platforms": ["hyperv"], "kind": "host"}, {"platforms": ["hyperv"], "kind": "host"}),
    # a word the catalog reads as exactly one platform
    ({"platform": "vsphere", "kind": "vm"}, {"platform": "vmware", "kind": "vm"}),
    ({"platform": "hyper-v", "kind": "host"}, {"platform": "hyperv", "kind": "host"}),
    # a kind word NG calls by another key on the platform asked
    ({"platform": "vmware", "kind": "vms"}, {"platform": "vmware", "kind": "vm"}),
    ({"platform": "hyperv", "kind": "hosts"}, {"platform": "hyperv", "kind": "host"}),
])
def test_a_scope_word_with_one_reading_comes_back_as_the_call_put_right(run, estate, scope, fixed):
    estate.architecture()
    outcome = run("list_objects", {"scope": scope, "count_only": True})
    assert outcome.refusal_code == "unknown_scope_value"
    assert outcome.refusal.detail[RETRY_WITH] == {"scope": fixed, "count_only": True}


def test_the_scope_put_right_is_found_inside_a_subject_too(estate, fake_ng, store, ctx, clock):
    from pyxbotagent.tools import state  # noqa: F401 - registers health
    from pyxbotagent.tools.registry import call_tool

    estate.architecture()
    outcome = call_tool("health", tool_ctx(call=ctx, catalog=StaticCatalog(platform_words={"vsphere": ["vmware"]}),
                                           clock=clock), store, fake_ng,
                        {"subject": {"scope": {"platform": "vsphere", "kind": "vm"}}, "severity": "error"})
    assert outcome.refusal_code == "unknown_scope_value"
    assert outcome.refusal.detail[RETRY_WITH] == {"subject": {"scope": {"platform": "vmware", "kind": "vm"}},
                                                  "severity": "error"}


def test_a_word_of_two_readings_gets_no_call_put_right(run, estate):
    estate.architecture()
    # 'veeam' and 'veeambr' both wear the word: which one is meant is not decided for the model
    outcome = run("list_objects", {"scope": {"platform": "vee", "kind": "job"}})
    assert outcome.refusal_code == "unknown_scope_value"
    assert len(outcome.refusal.detail["platforms_like"]) == 2 and RETRY_WITH not in outcome.refusal.detail


def test_a_kind_word_of_two_readings_on_one_platform_gets_no_call_put_right(run, fake_ng):
    fake_ng.add("GET", "architecture/classes", response=[{"class": "lan", "label": "LAN", "active": True}])
    fake_ng.add("GET", "architecture/class/lan/hw_types", response=[{"hw_type": "fortiswitch", "label": "FortiSwitch"}])
    # two kinds NG labels alike: which one is meant is not decided for the model
    fake_ng.add("GET", "architecture/class/lan/hw_type/fortiswitch/subsystems",
                response=[{"subsystem": "switch", "label": "Switch"}, {"subsystem": "port", "label": "Port"},
                          {"subsystem": "physical", "label": "Port"}])
    outcome = run("list_objects", {"scope": {"platform": "fortiswitch", "kind": "ports"}, "count_only": True})
    assert outcome.refusal_code == "unknown_scope_value"
    detail = outcome.refusal.detail
    assert {one["kind"] for one in detail["kinds_like"]} == {"port", "physical"}
    assert RETRY_WITH not in detail and "Send scope.kind port" not in detail["next_step"]


def test_a_platform_not_in_use_beside_one_in_use_is_refused_with_the_rest_put_right(run, estate, store, ctx):
    estate.architecture()
    _ng_defines(estate.ng, "oracledb")
    outcome = run("list_objects", {"scope": {"platforms": ["vmware", "oracledb"], "kind": "vm"}, "count_only": True})
    # never an empty answer that drops the VMware VMs
    assert outcome.refusal_code == "unknown_scope_value" and not store.list_results(ctx)
    assert outcome.refusal.message.startswith("oracledb is not monitored in this installation.")
    assert "for_person" not in outcome.refusal.detail
    assert outcome.refusal.detail[RETRY_WITH] == {"scope": {"platforms": ["vmware"], "kind": "vm"},
                                                  "count_only": True}


def test_every_platform_asked_not_in_use_is_the_answer(run, estate, store, ctx, clock):
    estate.architecture()
    for platform in ("oracledb", "mssql"):
        _ng_defines(estate.ng, platform)
    outcome = run("list_objects", {"scope": {"platforms": ["oracledb", "mssql"], "kind": "instance"},
                                   "count_only": True})
    assert outcome.ok, outcome.to_json()
    assert outcome.answer.empty.statement == "oracledb and mssql are not monitored in this installation."
    claim = _compose(ctx, store, clock, {"kind": "count", "result_refs": [outcome.answer.refs_out.result_ref]})
    assert claim["verification"]["passed"], claim


@pytest.mark.parametrize("tool, args, fixed", [
    ("list_objects", {"scope": {"class": "database", "platform": "vmware", "kind": "vm"}, "count_only": True},
     {"scope": {"platform": "vmware", "kind": "vm"}, "count_only": True}),
    ("list_objects", {"scope": {"class": "database", "platforms": ["vmware", "hyperv"], "kind": "vm"}},
     {"scope": {"platforms": ["vmware", "hyperv"], "kind": "vm"}}),
    ("devices", {"class": "database", "platform": "vmware"}, {"platform": "vmware"}),
    ("health", {"subject": {"scope": {"class": "database", "platform": "vmware"}}},
     {"subject": {"scope": {"platform": "vmware"}}}),
])
def test_a_class_not_in_use_beside_a_platform_in_use_is_a_wrong_class_word(run, estate, store, ctx, tool, args,
                                                                           fixed):
    from pyxbotagent.tools import state  # noqa: F401 - registers health

    estate.architecture()
    outcome = run(tool, args)
    assert outcome.refusal_code == "unknown_scope_value" and not store.list_results(ctx)
    assert "for_person" not in outcome.refusal.detail
    assert outcome.refusal.detail[RETRY_WITH] == fixed


def test_about_a_platform_beside_a_class_not_in_use_is_put_right(estate, fake_ng, store, ctx, clock):
    estate.architecture()
    held = Registry()
    about_tool.register(held)
    outcome = held.call("about", tool_ctx(call=ctx, catalog=StaticCatalog(), clock=clock), store, fake_ng,
                        {"class": "database", "platform": "vmware"})
    assert outcome.refusal_code == "unknown_scope_value" and "for_person" not in outcome.refusal.detail
    assert outcome.refusal.detail[RETRY_WITH] == {"platform": "vmware"}


def test_a_class_and_a_platform_both_not_in_use_are_the_answer(run, estate):
    estate.architecture()
    _ng_defines(estate.ng, "oracledb")
    outcome = run("list_objects", {"scope": {"class": "database", "platform": "oracledb", "kind": "instance"}})
    assert outcome.ok, outcome.to_json()
    assert outcome.answer.empty.statement == "oracledb is not monitored in this installation."


def test_a_class_in_use_beside_another_platform_lets_the_platform_decide(run, estate):
    estate.architecture()
    vm = {"item_id": "id-esx", "label": "esx01", "hw_type": "vmware", "class": "virtualization", "subsystem": "host"}
    estate.ng.add("POST", ITEMS, body={"subject": {"devices": True, "class": "virtualization", "hw_type": "vmware"},
                                       "page": 1, "limit": 1000}, response={"count": 1, "items": [vm]})
    outcome = run("devices", {"class": "backup", "platform": "vmware"})
    assert outcome.ok, outcome.to_json()
    assert [row["name"] for row in outcome.answer.rows] == ["esx01"]
    assert any("not its own" in note for note in outcome.answer.notes)
