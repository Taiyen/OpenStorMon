"""Step 3: when the model's own words name a concept the catalogue records NG does not collect on the platform it
sent, the tool says so in a plain sentence instead of offering look-alike measures, and the answer check lets that
truthful limit through."""

from __future__ import annotations

import pytest

from pyxbotagent.compose import ComposeEnv, compose_answer
from pyxbotagent.testing.shown import shown
from pyxbotagent.compose.asked import coverage_gaps

FAN_SAID = "NG does not collect fan speed for 3PAR Device."
UPTIME_SAID = "NG does not collect uptime for 3PAR Device."


def _three_par(bench, *, properties=None):
    bench.architecture()
    bench.definitions("3par", "device", metrics=[{"metric": "port_speed", "label": "Port speed", "unit": "bits"}],
                      properties=properties)
    bench.definitions("3par", "volume")
    bench.definitions("3par", "snapshot", properties=[{"property_name": "start_time", "label": "Start time"}])
    for kind in ("volume", "device", "snapshot"):
        bench.ng.add("POST", "architecture/items", body={"subject": {"subsystem": kind, "hw_type": "3par"},
                                                          "page": 1, "limit": 1}, response={"count": 0, "items": []})


def _absence(bench, answer, obj, quantity):
    ref = answer.refs_out.result_ref
    message = bench.compose({"kind": "absence", "result_refs": [ref], "subject": {"object_refs": [obj.ref]}},
                            fresh={ref}, asked=[{"form": "value", "about": [obj.ref], "quantity": quantity}])
    [claim] = message["claims"]
    return claim


def test_fan_speed_on_3par_is_said_in_a_plain_sentence_not_port_speed(bench):
    _three_par(bench)
    obj = bench.obj("SIM - 3par", "3par-1", platform="3par", kind="device")
    answer = bench.run("capabilities", {"object_ref": obj.ref, "query": "fan speed"})
    assert answer.extras["measures"] == [] and answer.summary["offered"] == 0
    claim = _absence(bench, answer, obj, "fan speed")
    assert claim["verification"]["passed"], claim
    assert shown(FAN_SAID) in claim['text']
    assert "Port speed" not in claim["text"] and "NG stores no fan key" not in claim["text"]


@pytest.mark.parametrize("reason", ["not_collected", "unsupported"])
def test_an_unavailable_draft_says_the_gap_the_tool_gave(bench, reason):
    _three_par(bench)
    obj = bench.obj("SIM - 3par", "3par-1", platform="3par", kind="device")
    answer = bench.run("capabilities", {"object_ref": obj.ref, "query": "fan speed"})
    ref = answer.refs_out.result_ref
    message = bench.compose({"kind": "unavailable", "result_refs": [ref], "unavailable_reason": reason},
                            fresh={ref}, asked=[{"form": "value", "about": [obj.ref], "quantity": "fan speed"}])
    [claim] = message["claims"]
    assert claim["verification"]["passed"], claim
    assert shown(FAN_SAID) in claim['text']


@pytest.mark.parametrize("declared", [[], [{"property_name": "model", "label": "Model"}]])
def test_the_honest_limit_passes_the_answer_check_with_or_without_declared_properties(bench, declared):
    _three_par(bench, properties=declared)
    obj = bench.obj("SIM - 3par", "3par-1", platform="3par", kind="device")
    answer = bench.run("capabilities", {"object_ref": obj.ref, "query": "uptime"})
    assert "stored_properties_unchecked" not in answer.summary and "no_measure_has" not in answer.summary
    claim = _absence(bench, answer, obj, "uptime")
    assert claim["verification"]["passed"], claim
    assert shown(UPTIME_SAID) in claim['text']
    env = ComposeEnv(ctx=bench.ctx, store=bench.store, ng=bench.ng, clock=bench.clock, turn_seq=1,
                     catalog=bench.catalog, fresh_results={answer.refs_out.result_ref},
                     asked=[{"form": "value", "about": [obj.ref], "quantity": "uptime"}], named=[])
    composed = compose_answer([{"kind": "absence", "result_refs": [answer.refs_out.result_ref],
                                "subject": {"object_refs": [obj.ref]}}], env)
    assert coverage_gaps(composed, env) == []


def test_a_scope_of_3par_devices_says_the_gap_too(bench):
    _three_par(bench)
    answer = bench.run("capabilities", {"scope": {"platform": "3par", "kind": "device"}, "query": "fan speed"})
    assert answer.extras["measures"] == [] and answer.empty.statement == FAN_SAID
    kept = bench.store.get_result(bench.ctx, answer.refs_out.result_ref)
    assert kept.empty.statement == FAN_SAID


def test_a_mixed_scope_offers_no_look_alike_of_the_platform_with_the_gap(bench):
    bench.architecture()
    for platform in ("3par", "oceanstor"):
        bench.definitions(platform, "device", metrics=[{"metric": "port_speed", "label": "Port speed", "unit": "bits"}])
    bench.definitions("3par", "volume")
    bench.definitions("3par", "snapshot")
    answer = bench.run("capabilities", {"scope": {"class": "storage", "kind": "device"}, "query": "fan speed"})
    assert [gap["platform"] for gap in answer.summary["not_collected"]] == ["3par"]
    assert all("3par" not in one["platforms"] for one in answer.extras["measures"])


def test_find_concepts_drops_only_the_look_alikes_of_the_phrase_with_the_gap(bench):
    _three_par(bench)
    answer = bench.run("find_concepts", {"words": ["uptime", "port speed"], "platform": "3par"})
    rows = answer.extras["candidates"]
    assert any(row.get("key") == "port_speed" for row in rows)
    assert not any(row.get("key") == "start_time" for row in rows)
    [gap] = answer.summary["not_collected"]
    assert gap["says"] == "NG does not collect uptime for 3PAR." and gap["phrase"] == "uptime"
    assert not any("'port speed'" in one for one in answer.notes)


def test_find_concepts_takes_the_platform_only_from_its_arguments(bench):
    bench.architecture()
    bench.definitions("power", "server", metrics=[{"metric": "cpu_util", "label": "CPU utilization",
                                                   "unit": "percent"}])
    bench.definitions("fortiswitch", "device",
                      properties=[{"property_name": "max_poe_budget_watt", "label": "Max PoE budget"}])
    for platform, kind in (("power", "server"), ("fortiswitch", "device")):
        for limit in (1, 3):
            bench.ng.add("POST", "architecture/items", body={"subject": {"subsystem": kind, "hw_type": platform},
                                                              "page": 1, "limit": limit},
                         response={"count": 0, "items": []})
    answer = bench.run("find_concepts", {"words": ["poe power"]})
    assert "not_collected" not in answer.summary
    assert any(row.get("key") == "max_poe_budget_watt" for row in answer.extras["candidates"])


def test_a_measure_ng_offers_with_every_word_outweighs_a_stale_gap(bench):
    bench.architecture()
    bench.definitions("3par", "device", metrics=[{"metric": "uptime", "label": "Uptime", "unit": "second"}])
    obj = bench.obj("SIM - 3par", "3par-1", platform="3par", kind="device")
    answer = bench.run("capabilities", {"object_ref": obj.ref, "query": "uptime"})
    assert "not_collected" not in answer.summary
    assert [one["label"] for one in answer.extras["measures"]] == ["Uptime"]


def test_a_concept_the_platform_keeps_is_offered_as_before(bench):
    _three_par(bench)
    obj = bench.obj("SIM - 3par", "3par-1", platform="3par", kind="device")
    answer = bench.run("capabilities", {"object_ref": obj.ref, "query": "port speed"})
    assert "not_collected" not in answer.summary
    assert [one["label"] for one in answer.extras["measures"]] == ["Port speed"]


def _fan_gap(bench):
    _three_par(bench)
    obj = bench.obj("SIM - 3par", "3par-1", platform="3par", kind="device")
    return obj, bench.run("capabilities", {"object_ref": obj.ref, "query": "fan speed"}).refs_out.result_ref


def _composed(bench, drafts, fresh, *, asked=None, refusals=()):
    env = ComposeEnv(ctx=bench.ctx, store=bench.store, ng=bench.ng, clock=bench.clock, turn_seq=1,
                     catalog=bench.catalog, fresh_results=set(fresh), asked=list(asked or []), named=[])
    env.refusals.extend(refusals)
    return compose_answer(drafts, env), env


def test_a_gap_is_said_only_from_a_result_the_draft_cites_from_this_turn(bench):
    obj, ref = _fan_gap(bench)
    other = bench.obj("srv-9", "srv-9", platform="3par", kind="volume")
    composed, _env = _composed(bench, [
        {"kind": "unavailable", "unavailable_reason": "not_collected", "result_refs": [ref],
         "subject": {"object_refs": [obj.ref]}},
        {"kind": "unavailable", "unavailable_reason": "unsupported", "result_refs": [],
         "subject": {"object_refs": [other.ref]}}], {ref})
    first, second = (part.claim for part in composed.parts)
    assert first["verification"]["passed"] and FAN_SAID in first["text"] and first["source"]["result_refs"] == [ref]
    assert FAN_SAID not in second["text"]
    # a result of an earlier turn is no evidence of this turn
    earlier, _env = _composed(bench, [{"kind": "unavailable", "unavailable_reason": "not_collected",
                                       "result_refs": [ref], "subject": {"object_refs": [obj.ref]}}], set())
    assert FAN_SAID not in earlier.parts[0].claim["text"]


def test_a_real_refusal_of_this_turn_keeps_its_place_before_a_gap(bench):
    from pyxbotagent.compose.base import SeenRefusal

    obj, ref = _fan_gap(bench)
    seen = SeenRefusal(tool="topology", code="unsupported", for_person=True, object_refs=(obj.ref,),
                       message="NG draws no topology map for SIM - 3par: it lists no map type for its class.")
    composed, _env = _composed(bench, [{"kind": "unavailable", "unavailable_reason": "unsupported",
                                        "result_refs": [ref], "subject": {"object_refs": [obj.ref]}}], {ref},
                               refusals=[seen])
    [part] = composed.parts
    assert "topology map" in part.claim["text"] and FAN_SAID not in part.claim["text"]


def test_a_gap_of_another_platform_is_never_said_of_the_drafts_object(bench):
    bench.architecture()
    for platform in ("3par", "oceanstor"):
        bench.definitions(platform, "device", metrics=[{"metric": "port_speed", "label": "Port speed",
                                                        "unit": "bits"}])
    answer = bench.run("capabilities", {"scope": {"class": "storage", "kind": "device"}, "query": "fan speed"})
    assert [one["platform"] for one in answer.summary["not_collected"]] == ["3par"]
    ocean = bench.obj("os-1", "os-1", platform="oceanstor", kind="device")
    ref = answer.refs_out.result_ref
    composed, _env = _composed(bench, [{"kind": "unavailable", "unavailable_reason": "unsupported",
                                        "result_refs": [ref], "subject": {"object_refs": [ocean.ref]}}], {ref})
    assert "3PAR" not in composed.parts[0].claim["text"]


@pytest.mark.parametrize("subject", [{}, {"object_refs": ["o_1"]}])
def test_a_gap_covers_only_the_asked_quantity_it_names(bench, subject):
    obj, ref = _fan_gap(bench)
    asked = [{"form": "value", "about": [obj.ref], "quantity": "fan speed"},
             {"form": "value", "about": [obj.ref], "quantity": "port speed"}]
    composed, env = _composed(bench, [{"kind": "unavailable", "unavailable_reason": "not_collected",
                                       "result_refs": [ref], "subject": subject}], {ref}, asked=asked)
    assert FAN_SAID in composed.parts[0].claim["text"]
    told = " ".join(gap.told for gap in coverage_gaps(composed, env))
    assert "port speed" in told and "fan speed" not in told


@pytest.mark.parametrize("quantity,covered", [("fan speed", True), ("fan speeds", True), ("speed of the fans", True),
                                              ("fan rpm", True), ("port speed", False)])
def test_a_gap_covers_the_quantity_in_the_words_the_model_declares_it(bench, quantity, covered):
    obj, ref = _fan_gap(bench)
    composed, env = _composed(bench, [{"kind": "unavailable", "unavailable_reason": "not_collected",
                                       "result_refs": [ref], "subject": {"object_refs": [obj.ref]}}], {ref},
                              asked=[{"form": "value", "about": [obj.ref], "quantity": quantity}])
    assert FAN_SAID in composed.parts[0].claim["text"]
    assert (coverage_gaps(composed, env) == []) is covered
