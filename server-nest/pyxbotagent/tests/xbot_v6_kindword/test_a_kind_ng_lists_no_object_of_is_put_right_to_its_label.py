"""A kind sent with no platform that NG lists no object of, while a kind of another platform that NG labels by the
same word holds them (IBM Z's lpar beside Power's vm, both LPAR), is refused with the call put right to that kind on
its platform, never read as an empty answer. A platform the call names, a platform the person names, and a kind that
holds objects are read as asked. Replay of turn 2b0cc7ab (power-os-1518) and the read of turn e96a7779
(power-os-1516)."""

from __future__ import annotations

from .conftest import Model, last_result, replies

POWER_LPARS = {"kind": "vm", "platform": "power"}


def test_lpars_in_error_are_read_as_powers_vm_never_as_none(ask, fake_ng, collection_ok):
    collection_ok()
    fake_ng.status(("p10-lpar-03", "error"), ("p10-lpar-04", "ok"), ("lpar-20", "ok"), ("vm-1", "error"))
    # NG relates nothing below the LPAR in error, whose parts health reads for the reason
    fake_ng.related("p10-lpar-03")
    model = Model(("health", {"subject": {"scope": {"kind": "lpar"}}, "severity": "error"}),
                  lambda request: ("compose_answer", {"claims": [{"kind": "count",
                                                                  "result_refs": [last_result(request)]}],
                                                      "language": "en"}))
    message, adapter = ask("any LPAR in error state?", model.steps())

    refused, read = replies(adapter)[:2]
    error = refused["error"]
    assert error["code"] == "unknown_scope_value"
    assert error["message"] == ("NG lists no object of kind 'lpar' (LPAR on IBM Z Mainframe). IBM Power Systems keeps "
                                "32 objects NG labels LPAR under kind 'vm'.")
    assert error["detail"]["retry_with"] == {"subject": {"scope": POWER_LPARS}, "severity": "error"}
    assert error["detail"]["kinds_like"] == [{"platform": "power", "kind": "vm", "label": "LPAR", "objects": 32}]
    assert fake_ng.counted() == [{"subsystem": "lpar"},
                                 {"subsystem": "vm", "hw_type": "power", "class": "virtualization"}]
    # the retry reads Power's LPARs: the VMware VM in error is not one of them
    assert read["tool"] == "health" and read["summary"]["rows"] == 1
    [claim] = message["claims"]
    assert claim["verification"]["passed"], claim
    assert "p10-lpar-03" in claim["text"] and "vm-1" not in claim["text"]


def test_a_count_of_lpars_last_month_is_put_right_the_same_way(run):
    refusal = run("list_objects", {"scope": {"kind": "lpar"}, "count_only": True},
                  sentence="which LPARs were live-migrated between frames last month?").refusal
    assert refusal.code == "unknown_scope_value"
    assert refusal.detail["retry_with"] == {"scope": POWER_LPARS, "count_only": True}


def test_counterexample_ibm_z_said_by_the_person_is_read_as_asked(run, fake_ng):
    answer = run("list_objects", {"scope": {"kind": "lpar"}, "count_only": True},
                 sentence="how many LPARs does IBM Z Mainframe have?").answer
    assert answer.summary["count"] == 0
    # Power lies outside what the person named, so its kind is not even counted
    assert fake_ng.counted() == [{"subsystem": "lpar"}]


def test_counterexample_a_platform_the_call_names_is_read_as_asked(run, fake_ng):
    answer = run("list_objects", {"scope": {"kind": "lpar", "platform": "mainframe"}, "count_only": True},
                 sentence="any LPAR in error state?").answer
    assert answer.summary["count"] == 0
    assert fake_ng.counted() == [{"subsystem": "lpar", "hw_type": "mainframe"}]


def test_counterexample_a_kind_with_objects_is_read_as_asked(run, fake_ng):
    # Brocade's ports hold objects: FortiSwitch's physical kind, labelled Port too, is not meant
    answer = run("list_objects", {"scope": {"kind": "port"}, "count_only": True}, sentence="how many ports are there?"
                 ).answer
    assert answer.summary["count"] == 4
    assert fake_ng.counted() == [{"subsystem": "port"}, {"subsystem": "port"}]


def test_counterexample_a_kind_no_other_platform_labels_by_its_word_is_not_counted_first(run, fake_ng):
    answer = run("list_objects", {"scope": {"kind": "esxi"}, "count_only": True}, sentence="how many hosts?").answer
    assert answer.summary["count"] == 0
    assert fake_ng.counted() == [{"subsystem": "esxi"}]
