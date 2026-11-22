"""Bod 2 (training findings 2026-10-09): a refusal of what a model writes carries the call put right more often. A
kind word that ends a longer NG label ('port' of SAN Port, 'libraries' of Logical Library) or that every reading
inside the class takes as one key is put right; a read without the period its tool requires is put right with the
one the sentence names or the conversation reads, and with neither it is told to ask (missing_period). The model
sends the call put right itself (the loop sending it was measured without gain on 4 Oct and stays off)."""

from __future__ import annotations

import json
from typing import Any

import pytest

from tests.conftest import *  # noqa: F401,F403
from tests.xbot_training_fix.test_f9_f8_kind_and_vendor_words_on_the_named_platforms import CATALOG
from tests.xbot_training_fix.test_f9_f8_kind_and_vendor_words_on_the_named_platforms import Estate as SanEstate
from tests.xbot_v3_table.conftest import metadata_cache  # noqa: F401
from tests.xbot_v3_table.test_code_reads_the_table_the_model_stopped_short_of import (  # noqa: F401
    checks_logged, gave_up, real_catalog, step, world)
from tests.xbot_v3_table.test_rankings_and_questions_hold_to_the_sentence import eseries_twice, offered
from tools.offline_pilot import World
from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.loop import MISSING_PERIOD_STEP
from pyxbotagent.agent.runner import default_registry, run_turn
from pyxbotagent.core.config import Config
from pyxbotagent.core.runtime import Runtime
from pyxbotagent.testing import ask_request, credentials, tool_ctx, turn_world

KINDS = {"san": {"sanbrcd": {"device": "Device", "sanport": "SAN Port"},
                 "sancisco": {"device": "Device", "sanport": "SAN Port"}},
         "tape": {"quantumscalar": {"device": "Device", "logicallibrary": "Logical Library"},
                  "ibmts4500": {"device": "Device", "logicallibrary": "Logical Library"}},
         "lan": {"lancisco": {"device": "Device", "physical": "LAN Port", "vlan": "VLAN Port"}},
         "storage": {"ds8k": {"device": "Device", "port": "Port", "volume": "Volume"}},
         "backup": {"netbackup": {"device": "Device", "tapelibrary": "Tape Library"}},
         "virtualization": {"oraclevm": {"server": "Server", "vm": "VM", "server_disk": "Server Disk",
                                         "vm_disk": "VM Disk"}}}
#: NG's class labels as .40 shows them: the virtualization class is called Server.
CLASS_LABELS = {"virtualization": "Server"}


class Kinds(World):
    """NG's classes, platforms and kinds with the labels .40 shows."""

    def __init__(self) -> None:
        super().__init__()
        self.add("GET", "architecture/metadata/version", response={"definitions_revision": "rev-1"})
        self.add("GET", "architecture/classes", response=[{"class": key, "label": CLASS_LABELS.get(key, key.upper()),
                                                           "active": True} for key in KINDS])
        for class_, platforms in KINDS.items():
            self.add("GET", f"architecture/class/{class_}/hw_types",
                     response=[{"hw_type": key, "label": key} for key in platforms])
            for platform, kinds in platforms.items():
                self.add("GET", f"architecture/class/{class_}/hw_type/{platform}/subsystems",
                         response=[{"subsystem": key, "label": label} for key, label in kinds.items()])
                for key in kinds:
                    grain = f"architecture/class/{class_}/hw_type/{platform}/subsystem/{key}"
                    self.add("GET", f"{grain}/metrics", response=[])
                    self.add("GET", f"{grain}/properties", params={"typed": "true"}, response=[])
        self.add("GET", "hostcfg/vendors", params={"include_models": "true"}, response={"statusCode": 200, "data": []})


def put_right(ctx, clock, store, scope: dict[str, Any]) -> Any:
    tctx = tool_ctx(call=ctx, sentence="How many are there?", catalog=CATALOG, clock=clock)
    out = default_registry().call("list_objects", tctx, store, Kinds(), {"scope": scope, "count_only": True})
    assert not out.ok and out.refusal.code == "unknown_scope_value"
    return (out.refusal.detail or {}).get("retry_with")


@pytest.mark.parametrize("scope, kind", [
    ({"class": "san", "kind": "port"}, "sanport"),
    ({"platform": "sanbrcd", "kind": "port"}, "sanport"),
    ({"platforms": ["sanbrcd", "sancisco"], "kind": "ports"}, "sanport"),
])
def test_a_kind_word_ending_ngs_label_is_put_right_to_its_key(ctx, clock, store, scope, kind):
    assert put_right(ctx, clock, store, scope) == {"scope": {**scope, "kind": kind}, "count_only": True}


@pytest.mark.parametrize("scope", [
    {"class": "tape", "kind": "library"},  # Logical Library is a part of a library, not the library itself
    {"class": "lan", "kind": "ports"},  # LAN Port and VLAN Port both end in it
    {"platform": "oraclevm", "kind": "disk"},  # Server Disk and VM Disk; the class label Server names no platform
    {"class": "tape", "kind": "libraries"},
    {"platforms": ["ds8k", "sanbrcd"], "kind": "port"},  # ds8k records port itself: no one key for both
    {"kind": "library"},  # no class: Logical Library (tape) and NetBackup's Tape Library
])
def test_counterexample_a_word_of_several_kinds_is_not_put_right(ctx, clock, store, scope):
    assert put_right(ctx, clock, store, scope) is None


def test_brocades_ports_sent_as_port_come_back_put_right_and_that_call_answers(clock, store):
    runtime = Runtime(config=Config(), clock=clock, store=store, catalog=CATALOG, ng_factory=lambda c, k: SanEstate())
    adapter = ScriptedAdapter([
        tool_calls(("list_objects", {"scope": {"platform": "sanbrcd", "kind": "port"}, "count_only": True})),
        tool_calls(("list_objects", {"scope": {"platform": "sanbrcd", "kind": "sanport"}, "count_only": True})),
        tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": ["r_1"]}], "language": "en"})),
    ] + [tool_calls()] * 3, language="en")
    answer = run_turn(ask_request("How many ports does Brocade have?",
                                  credentials=credentials(model=turn_world.model_config()), turn_token="turn-1"),
                      runtime, adapter_factory=lambda choice: adapter, registry=default_registry(), environ={})
    told = json.loads(adapter.requests[1]["messages"][-1]["content"])
    assert told["error"]["detail"]["retry_with"]["scope"] == {"platform": "sanbrcd", "kind": "sanport"}
    claim = answer["claims"][0]
    assert claim["verification"]["passed"] and claim["count"] == 2


def offer() -> Any:
    return step("capabilities", {"scope": {"kind": "volume", "platform": "eseries"}, "query": "read iops"})


def read_without_period(seen: list[dict[str, Any]]) -> dict[str, Any]:
    return {"subject": {"scope": {"kind": "volume", "platform": "eseries"}}, "measure_ref": offered(seen, "IO Read")}


def test_a_read_without_its_period_is_put_right_with_the_one_the_sentence_names(world):
    chat, lab = world(eseries_twice)
    message, model = chat("Show read IOPS of the E-series volumes last week",
                          [offer(), step("read_metrics", read_without_period)] + [gave_up("other")] * 3)
    told = json.loads(model.requests[2]["messages"][-1]["content"])
    assert told["error"]["detail"]["retry_with"]["period"] == {"kind": "rolling", "rolling": "lastWeek"}


def test_a_read_without_a_period_said_or_carried_is_told_to_ask(world):
    chat, lab = world(eseries_twice)
    # an average needs a window; a newest value is read now (Lukáš 10 Oct)
    message, model = chat("Show average read IOPS of the E-series volumes",
                          [offer(), step("read_metrics", lambda seen: {**read_without_period(seen), "values": "avg"})]
                          + [gave_up("other")] * 3)
    told = json.loads(model.requests[2]["messages"][-1]["content"])
    assert MISSING_PERIOD_STEP in json.dumps(told, ensure_ascii=False) and "retry_with" not in told["error"]["detail"]


@pytest.mark.parametrize("sentence", ["How many libraries are on quantumscalar?", "How many disks does oraclevm have?"])
def test_counterexample_a_kind_word_of_a_label_that_says_more_is_not_read_so(ctx, clock, sentence):
    from pyxbotagent.tools import identity
    tctx = tool_ctx(call=ctx, sentence=sentence, catalog=CATALOG, clock=clock)
    identity.ng_metadata(tctx, Kinds()).all_kinds()
    assert not [one for one in identity.asked_scope(tctx) if one.kind in ("logicallibrary", "server_disk")]


def _unused_libraries_case(ctx, clock):
    from pyxbotagent.tools import identity
    tctx = tool_ctx(call=ctx, sentence="How many libraries are on quantumscalar?", catalog=CATALOG, clock=clock)
    identity.ng_metadata(tctx, Kinds()).all_kinds()
    assert not [one for one in identity.asked_scope(tctx) if one.kind == "logicallibrary"]


LOCAL = turn_world.model_config(provider="ollama", endpoint="http://ollama.invalid:11434/v1/chat/completions",
                                model="qwen3.5:9b", api_key=None)


def san_turn(clock, store, model: Any) -> tuple[dict[str, Any], ScriptedAdapter]:
    runtime = Runtime(config=Config(), clock=clock, store=store, catalog=CATALOG, ng_factory=lambda c, k: SanEstate())
    adapter = ScriptedAdapter([
        tool_calls(("list_objects", {"scope": {"platform": "sanbrcd", "kind": "port"}, "count_only": True})),
        tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": ["r_1"]}], "language": "en"})),
    ] + [tool_calls()] * 3, language="en")
    answer = run_turn(ask_request("How many ports does Brocade have?", credentials=credentials(model=model),
                                  turn_token="turn-1"),
                      runtime, adapter_factory=lambda choice: adapter, registry=default_registry(), environ={})
    return answer, adapter


def test_a_local_model_gets_brocades_ports_read_at_once(clock, store):
    answer, adapter = san_turn(clock, store, LOCAL)
    claim = answer["claims"][0]
    assert claim["verification"]["passed"] and claim["count"] == 2
    assert any("the loop sent the call put right" in one["summary"] for one in answer["trace"])
    assert len(adapter.requests) == 2  # the put-right cost the model no round of its own


def test_counterexample_a_hosted_model_sends_the_put_right_itself(clock, store):
    answer, _adapter = san_turn(clock, store, turn_world.model_config())
    assert not any("the loop sent the call put right" in one["summary"] for one in answer["trace"])
    assert not answer["claims"][0]["verification"]["passed"]


SENT = {"subject": {"scope": {"kind": "port", "platform": "sanbrcd"}}, "measure_ref": "m_1",
        "period": {"kind": "latest"}}


@pytest.mark.parametrize("fixed, sent_by_the_loop", [
    ({**SENT, "subject": {"scope": {"kind": "sanport", "platform": "sanbrcd"}}}, True),
    ({**SENT, "subject": {"scope": {"kind": "port", "platform": "power"}}}, True),
    (dict(SENT), False),  # nothing changed
    ({**SENT, "subject": {"scope": {"kind": "sanport", "platform": "sanbrcd", "container_ref": "o_1"}}}, False),
    ({**SENT, "measure_ref": "m_2"}, False),
    ({**SENT, "period": {"kind": "calendar", "calendar": "today"}}, False),  # a period sent is changed, not added
    (None, False),
])
def test_the_loop_sends_only_ngs_names_for_the_scope_or_the_period_the_turn_names(fixed, sent_by_the_loop):
    from pyxbotagent.agent.loop import _names_or_period_only
    assert _names_or_period_only(SENT, fixed) is sent_by_the_loop
    dated = {key: value for key, value in SENT.items() if key != "period"}
    assert _names_or_period_only(dated, {**dated, "period": {"kind": "rolling", "rolling": "lastWeek"}})


@pytest.mark.parametrize("sentence", [
    "Show read IOPS of the E-series volumes on Monday last week",
    "Which E-series volumes had the highest read IOPS last week, and what is their read IOPS now?",
    "Show read IOPS of the E-series volumes at night during the last week",
    "Show daily read IOPS of the E-series volumes last week",
    "Zobraz IOPS cteni svazku E-series za minuly tyden",
])
def test_counterexample_a_period_is_not_put_right_where_the_sentence_says_more_or_other_words(world, sentence):
    chat, lab = world(eseries_twice)
    message, model = chat(sentence, [offer(), step("read_metrics", read_without_period)] + [gave_up("other")] * 3)
    told = json.loads(model.requests[2]["messages"][-1]["content"])
    assert "retry_with" not in told["error"]["detail"]


class BrocadeFamily(SanEstate):
    """SAN Brocade and SAN Brocade REST API: one name for both."""

    PLATFORMS = {**SanEstate.PLATFORMS, "san": [
        ("sanbrcd", "SAN Brocade", SanEstate.PLATFORMS["san"][0][2]),
        ("sanbrcdrestapi", "SAN Brocade REST API", SanEstate.PLATFORMS["san"][0][2]),
        ("sancisco", "SAN Cisco", SanEstate.PLATFORMS["san"][1][2])]}

    def __init__(self) -> None:
        super().__init__()
        from tools.offline_pilot import item
        self.items += [item(f"rest-port-{n}", "sanbrcdrestapi", "sanport", "san") for n in (1, 2, 3)]


def test_the_loops_put_right_for_a_local_model_keeps_the_family_the_name_stands_for(clock, store):
    runtime = Runtime(config=Config(), clock=clock, store=store, catalog=CATALOG,
                      ng_factory=lambda c, k: BrocadeFamily())
    adapter = ScriptedAdapter([
        tool_calls(("list_objects", {"scope": {"platform": "sanbrcd", "kind": "port"}, "count_only": True})),
        tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": ["r_1"]}], "language": "en"})),
    ] + [tool_calls()] * 3, language="en")
    answer = run_turn(ask_request("How many ports does SAN Brocade have?", credentials=credentials(model=LOCAL),
                                  turn_token="turn-1"),
                      runtime, adapter_factory=lambda choice: adapter, registry=default_registry(), environ={})
    claim = answer["claims"][0]
    assert claim["verification"]["passed"] and claim["count"] == 5
    # one kind over the family's platforms is said by its label, never its key
    assert "(SAN Port on SAN Brocade and SAN Brocade REST API)" in claim["text"] and "sanport" not in claim["text"]


def counted(ctx, clock, store, world: Any, scope: dict[str, Any], quantity: str) -> Any:
    from pyxbotagent.tools.registry import call_tool
    task = {"scope": scope, "operation": "count", "language": "en",
            "asked": [{"form": "count", "about": [], "quantity": quantity}]}
    return call_tool("aggregate_objects", tool_ctx(call=ctx, clock=clock, catalog=CATALOG, sentence="How many?"),
                     store, world, task)


def test_a_count_declared_as_ports_is_the_count_of_a_san_switchs_san_ports(ctx, clock, store, metadata_cache):
    outcome = counted(ctx, clock, store, SanEstate(), {"platform": "sanbrcd", "kind": "sanport"}, "ports")
    assert outcome.ok and outcome.answer.summary["count"] == 2, outcome.to_json()


@pytest.mark.parametrize("scope, quantity", [
    ({"platform": "sanbrcd", "kind": "sanport"}, "devices"),  # another kind of the platform
    ({"platform": "oraclevm", "kind": "vm_disk"}, "disks"),  # VM Disk and Server Disk both end in it
])
def test_counterexample_a_count_declared_by_a_word_of_another_or_of_two_kinds_is_refused(ctx, clock, store,
                                                                                      metadata_cache, scope, quantity):
    world = SanEstate() if scope["platform"] == "sanbrcd" else Kinds()
    outcome = counted(ctx, clock, store, world, scope, quantity)
    assert not outcome.ok and outcome.refusal_code == "malformed_request", outcome.to_json()


def test_a_count_put_right_to_the_family_its_name_stands_for_is_kept_by_the_aggregate_lock(clock, store, metadata_cache):
    first = {"scope": {"platform": "sanbrcd", "kind": "sanport"}, "operation": "count", "language": "en",
             "asked": [{"form": "count", "about": [], "quantity": "ports"}]}
    family = {**first, "scope": {"platforms": ["sanbrcd", "sanbrcdrestapi"], "kind": "sanport"}}
    runtime = Runtime(config=Config(), clock=clock, store=store, catalog=CATALOG,
                      ng_factory=lambda c, k: BrocadeFamily())
    adapter = ScriptedAdapter([tool_calls(("aggregate_objects", first)), tool_calls(("aggregate_objects", family)),
                               tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": ["r_2"]}],
                                                              "asked": first["asked"], "language": "en"}))]
                              + [tool_calls()] * 3, language="en")
    answer = run_turn(ask_request("How many ports does SAN Brocade have?",
                                  credentials=credentials(model=turn_world.model_config()), turn_token="turn-1"),
                      runtime, adapter_factory=lambda choice: adapter, registry=default_registry(), environ={})
    assert not any("Keep the aggregate subject" in one["summary"] for one in answer["trace"])
    claim = next(one for one in answer["claims"] if one.get("count") == 5 and one["verification"]["passed"])
    # a count over the set the aggregate kept says its kinds, not "the objects asked"
    assert "SAN Port" in claim["text"] and "objects asked" not in claim["text"], claim["text"]


@pytest.mark.parametrize("quantity, kind, matches", [
    ("volumes", "volume", True), ("volume", "volume", True), ("ports", "sanport", False),
    ("volume groups", "volume", False), ("pools", "volume", False),
])
def test_a_count_declared_by_its_kinds_key_in_either_number_matches_without_a_platform(quantity, kind, matches):
    from pyxbotagent.tools.aggregate import ScopeLabels, _count_kind_matches
    assert _count_kind_matches(quantity, {"kind": kind}, ScopeLabels()) is matches


class AcmeEstate(SanEstate):
    """A vendor whose models are monitored on a storage platform and on a SAN switch platform."""

    VENDORS = SanEstate.VENDORS + [{"vendor_key": "ACME", "vendor_label": "Acme", "models": [
        {"model_key": "A1", "class": "storage", "label": "A1", "hw_type": "eseries"},
        {"model_key": "A2", "class": "san", "label": "A2", "hw_type": "sanbrcd"}]}]


def test_a_vendor_sent_as_a_platform_is_put_right_only_to_its_platforms_of_the_kind(ctx, clock, store):
    from pyxbotagent.catalog import NgMetadataCache
    from pyxbotagent.tools import identity
    # the service's cache, which reads NG's definitions revision and with it the dictionary of vendors
    identity.use_metadata_cache(NgMetadataCache(clock=clock, revision_every_s=60))
    world = AcmeEstate()
    tctx = tool_ctx(call=ctx, sentence="How many Acme volumes are there?", catalog=CATALOG, clock=clock)
    identity.ng_metadata(tctx, world).all_kinds()
    identity.asked_scope(tctx)  # the turn reads the sentence, and with it the dictionary of vendors, first
    out = default_registry().call("list_objects", tctx, store, world,
                                  {"scope": {"platform": "acme", "kind": "volume"}, "count_only": True})
    assert not out.ok and out.refusal.detail["retry_with"]["scope"] == {"platform": "eseries", "kind": "volume"}
