"""A kind word sent to relations that is NG's label of a kind the object does have, under another key, is put right
to that kind (FortiSwitch's Port is kind physical, Power's LPAR is kind vm); several such kinds are listed, never
picked; a word that names none of them keeps today's refusal, with NG's labels beside the keys. Replays of turns
507d5b8e (network-1161) and bf4e1d1a (backup-tape-hw-0336), the steps this class changes."""

from __future__ import annotations

from pyxbotagent.adapters.scripted import tool_calls

from .conftest import CN, FSW, Model, last_result, replies


def _relations(adapter) -> list[dict]:
    return [one for one in replies(adapter) if one.get("tool") == "relations" or "error" in one]


def test_ports_of_a_fortiswitch_are_put_right_to_the_kind_ng_labels_port(ask, fake_ng):
    fake_ng.related("fsw-1", "port").related("fsw-1").related("fsw-1", "physical")
    model = Model(("search_objects", {"query": FSW}),
                  ("relations", {"object_ref": "o_1", "direction": "children", "kind": "port"}),
                  lambda request: ("compose_answer", {"claims": [{"kind": "count",
                                                                  "result_refs": [last_result(request)]}],
                                                      "language": "en"}))
    message, adapter = ask("list ports on FSW-DC1-01 with errors", model.steps())

    refused, read = _relations(adapter)[:2]
    error = refused["error"]
    assert error["code"] == "unknown_scope_value"
    assert error["message"] == ("FSW-DC1-01 (device) has no related object of kind 'port' among its children; NG "
                                "calls its Port objects kind 'physical', and it has 28 objects of that kind.")
    assert error["detail"]["retry_with"] == {"object_ref": "o_1", "direction": "children", "kind": "physical"}
    assert read["summary"]["count"] == 28 and read["summary"]["kind_asked"] == "physical"
    # put right before any walk down: nothing below the ports was read
    assert {path for _method, path, _body in fake_ng.requests if "relations" in path} == {
        "architecture/relations/fsw-1"}
    [claim] = message["claims"]
    assert claim["verification"]["passed"] and claim["count"] == 28, claim


def test_lpars_of_a_power_server_are_put_right_to_kind_vm_never_to_its_vms(run, fake_ng, hold):
    fake_ng.related("p10-1", "lpar").related("p10-1")
    server = hold("p10-1")
    refusal = run("relations", {"object_ref": server.ref, "direction": "children", "kind": "lpar"},
                  sentence="which LPARs run on p10-srv-01?").refusal

    assert refusal.code == "unknown_scope_value"
    assert refusal.message == ("p10-srv-01 (server) has no related object of kind 'lpar' among its children; NG "
                               "calls its LPAR objects kind 'vm', and it has 12 objects of that kind.")
    assert refusal.detail["retry_with"] == {"object_ref": server.ref, "direction": "children", "kind": "vm"}
    assert refusal.detail["kind_labels"] == {"vm": "LPAR", "server_vm": "VM"}


def test_a_depth_asked_with_the_word_is_put_right_without_walking_down(run, fake_ng, hold):
    fake_ng.related("fsw-1", "port").related("fsw-1").related("fsw-1", "physical")
    switch = hold("fsw-1")
    refusal = run("relations", {"object_ref": switch.ref, "direction": "children", "kind": "port", "depth": 4}).refusal

    assert refusal.detail["retry_with"] == {"object_ref": switch.ref, "direction": "children", "kind": "physical",
                                            "depth": 4}
    answer = run("relations", refusal.detail["retry_with"]).answer
    # the object's own children of the kind answer, as before: nothing below them is read
    assert answer.summary["count"] == 28
    assert len([one for one in fake_ng.requests if "relations" in one[1]]) == 3


def test_fans_an_xclarity_system_has_none_of_are_refused_with_its_labels_and_no_other_kind(ask, fake_ng):
    fake_ng.related("cn-1", "fan").related("cn-1")
    unavailable = {"kind": "unavailable", "result_refs": [], "unavailable_reason": "unsupported"}
    message, adapter = ask("at what RPM are the fans on CN9906B7 running?",
                           [tool_calls(("search_objects", {"query": CN})),
                            tool_calls(("relations", {"object_ref": "o_1", "direction": "children", "kind": "fan"})),
                            tool_calls(("compose_answer", {"claims": [unavailable], "language": "en"}))])

    [refused] = _relations(adapter)
    error = refused["error"]
    assert error["code"] == "unknown_scope_value"
    assert error["message"] == ("CN9906B7 (system) has no related object of kind 'fan' among its children; it has: "
                                "memory (8), processor (2), storage (1). NG's labels of these kinds: Memory (memory). "
                                "What lies below them was not read.")
    # the only call put right still asks for fans, further down: no other kind is offered as the fans
    assert error["detail"]["retry_with"]["kind"] == "fan" and error["detail"]["retry_with"]["depth"] == 4
    assert error["detail"]["available_kinds"] == [{"kind": "memory", "count": 8}, {"kind": "processor", "count": 2},
                                                  {"kind": "storage", "count": 1}]
    [claim] = message["claims"]
    assert claim["kind"] == "unavailable" and claim["verification"]["passed"], claim
    assert "no fan" not in claim["text"].lower()


def test_several_kinds_ng_labels_by_the_word_are_listed_never_picked(run, fake_ng, hold):
    fake_ng.related("ax-1", "port").related("ax-1")
    array = hold("ax-1")
    refusal = run("relations", {"object_ref": array.ref, "direction": "children", "kind": "port"}).refusal

    assert refusal.code == "unknown_scope_value"
    assert refusal.message.endswith("NG labels more than one of them by the word: Port (ethport), Port (fcport).")
    assert "retry_with" not in refusal.detail
    assert "ask which one" in refusal.detail["next_step"]


def test_counterexample_a_word_no_related_kind_is_labelled_keeps_the_walk_down(run, fake_ng, hold):
    fake_ng.related("fsw-1", "esxi").related("fsw-1")
    switch = hold("fsw-1")
    refusal = run("relations", {"object_ref": switch.ref, "direction": "children", "kind": "esxi"}).refusal

    assert refusal.message == ("FSW-DC1-01 (device) has no related object of kind 'esxi' among its children; it has: "
                               "physical (28). NG's labels of these kinds: Port (physical). What lies below them "
                               "was not read.")
    assert refusal.detail["retry_with"] == {"object_ref": switch.ref, "direction": "children", "kind": "esxi",
                                            "depth": 4}
