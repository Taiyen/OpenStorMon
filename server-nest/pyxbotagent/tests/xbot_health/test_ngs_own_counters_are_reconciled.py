"""XorMon's own status counters file ignored devices under their state, so a verdict of the whole page reconciles them."""

from __future__ import annotations

RECONCILED = "XorMon's own status counters file the 92 ignored under Unknown, so they show Unknown 93 and Ignored 0."


def _said(message):
    return " ".join(claim["text"] for claim in message["claims"])


def test_a_verdict_of_the_whole_page_says_how_ngs_counters_file_the_ignored(run, compose, lab40):
    answer = run("health", {}).answer
    assert answer.summary["verdict"]["ignored"] == 92
    message = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]})
    print(_said(message))  # shown when a test fails
    assert _said(message).count(RECONCILED) == 1


def test_two_reads_of_the_whole_page_say_it_once(run, compose, lab40):
    first = run("health", {}).answer
    second = run("health", {"severity": "trouble"}).answer
    message = compose({"kind": "count", "result_refs": [first.refs_out.result_ref]},
                      {"kind": "count", "result_refs": [second.refs_out.result_ref]})
    texts = [block["config"]["markdown"] for block in message["blocks"] if block["type"] == "text"]
    assert len(texts) == 1 and texts[0].count("XorMon's own status counters") == 1


def test_counterexample_a_class_read_says_no_counters_of_the_whole_page(run, compose, lab40):
    answer = run("health", {"subject": {"scope": {"class": "storage"}}}).answer
    message = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]})
    assert "status counters" not in _said(message) and "ignored" in _said(message)


def test_counterexample_a_page_with_no_ignored_device_says_no_counters(run, compose, fake_ng, lab):
    s = lab.status
    fake_ng.add("GET", "global_status", response=[s("a1", "arr-1", "unknown", platform="netapp", kind="device"),
                                                  s("a2", "arr-2", "ok", platform="netapp", kind="device")])
    answer = run("health", {}).answer
    message = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]})
    assert "status counters" not in _said(message)
