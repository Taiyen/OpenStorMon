"""Record nouns from a verified NG source are not monitored-object kinds."""
import pytest
from tests.agent.test_k7_answer_covers_the_ask import answers, _scope_word, _subject_message
from pyxbotagent.core.refs import Subject


def source_result(answers, tool):
    summary = {"events": 1, "objects": 1, "rows": 1} if tool != "alert_rules" else {"groups": 1, "rules": 1, "row_kind": "group"}
    return answers.result(tool, {"rows": [{"name": "rule one", "platform": "vmware", "kind": "vm"}]},
                          subject=Subject(scope={"platform": "vmware", "kind": "vm"}), rows=1, summary=summary)


@pytest.mark.parametrize("tool,word", [("alerts_active", "alerts"), ("alert_events", "alerts"),
                                       ("alert_rules", "alerts"), ("alert_rules", "groups"),
                                       ("platform_events", "alerts")])
def test_alert_records_are_not_inventory_kinds_with_the_same_words(answers, tool, word):
    result = source_result(answers, tool)
    message = _subject_message(answers, "Show NG alerts and alert groups.", [_scope_word(word, "inventory_" + word)],
                               {"kind": "count", "result_refs": [result.ref]})
    assert all(c["verification"]["passed"] for c in message["claims"]), message["claims"]
    assert message["claims"][0]["kind"] == "count"


def test_a_count_of_the_vendor_events_read_answers_how_many_events(answers):
    # live 4 Oct 2026: "how many events did it have in the last 7 days?" after a vendor events read was refused as
    # "the objects read are not the requested Event", three runs of five
    result = source_result(answers, "platform_events")
    message = _subject_message(answers, "how many events did it have in the last 7 days?",
                               [_scope_word("events", "event")], {"kind": "count", "result_refs": [result.ref]})
    assert all(c["verification"]["passed"] for c in message["claims"]), message["claims"]


def test_alert_source_does_not_excuse_a_wrong_monitored_subject_kind(answers):
    result = source_result(answers, "alerts_active")
    message = _subject_message(answers, "Show alerts on storage pools.", [_scope_word("pools", "pool")],
                               {"kind": "count", "result_refs": [result.ref]})
    assert message["claims"][0]["verification"]["rule"] == "R-SUBJECT"


def test_unrelated_inventory_cannot_borrow_alert_record_nouns(answers):
    result = answers.result("list_objects", {"rows": [{"item_id": "v1", "name": "vm", "platform": "vmware", "kind": "vm"}]},
                            subject=Subject(scope={"platform": "vmware", "kind": "vm"}), rows=1, summary={"count": 1})
    message = _subject_message(answers, "Show alerts.", [_scope_word("alerts", "alert")],
                               {"kind": "count", "result_refs": [result.ref]})
    assert message["claims"][0]["verification"]["rule"] == "R-SUBJECT"


@pytest.mark.parametrize("sentence", ['Show the kind named alerts.', 'Show the "alerts" objects.'])
def test_an_explicit_inventory_name_is_not_erased_by_record_words(answers, sentence):
    result = source_result(answers, "alerts_active")
    message = _subject_message(answers, sentence, [_scope_word("alerts", "alert")],
                               {"kind": "count", "result_refs": [result.ref]})
    assert message["claims"][0]["verification"]["rule"] == "R-SUBJECT"


@pytest.mark.parametrize("sentence", ["Show alerts on groups.", "Show alert rule groups and the monitored groups.",
                                      "Show rules for groups.", "Show events from groups."])
def test_record_words_cannot_cover_a_separate_monitored_group(answers, sentence):
    result = source_result(answers, "alert_rules")
    message = _subject_message(answers, sentence, [_scope_word("groups", "group")],
                               {"kind": "count", "result_refs": [result.ref]})
    assert message["claims"][0]["verification"]["rule"] == "R-SUBJECT"


def test_disabled_record_groups_are_not_a_second_inventory_request(answers):
    result = source_result(answers, "alert_rules")
    message = _subject_message(answers, "Show configured NG alert groups. Are disabled groups monitoring anything?",
                               [_scope_word("alerts", "alert"), _scope_word("groups", "group")],
                               {"kind": "count", "result_refs": [result.ref]})
    assert all(c["verification"]["passed"] for c in message["claims"])


@pytest.mark.parametrize("sentence,word,kind", [("Show monitored alert rule groups.", "groups", "group"),
                                                ("Show monitored alert rules.", "rules", "rule")])
def test_a_shorter_record_span_cannot_escape_the_full_subject_qualifier(answers, sentence, word, kind):
    result = source_result(answers, "alert_rules")
    message = _subject_message(answers, sentence, [_scope_word(word, kind)],
                               {"kind": "count", "result_refs": [result.ref]})
    assert message["claims"][0]["verification"]["rule"] == "R-SUBJECT"


def _records(answers, tool, rows, *, records_are="event", records_of=None, args=None):
    summary = {"rows": len(rows), **({"records_are": records_are} if records_are else {}),
               **({"records_of": records_of} if records_of else {})}
    return answers.result(tool, {"rows": rows}, args=args or {}, rows=len(rows), summary=summary)


VM_ROWS = [{"item_id": "v1", "name": "vm01", "platform": "vmware", "kind": "vm"}]
SERVER_ROWS = [{"item_id": "s1", "name": "win01", "platform": "windows", "kind": "server"}]
TAPE_EVENTS = [{"item_id": "e1", "name": "event 1", "platform": "ibmts4500", "kind": "event"}]
EVENTS = _scope_word("events", "event", platform="ibmts4500")


@pytest.mark.parametrize("tool,rows,sentence", [
    ("configuration_changes", VM_ROWS, "Show all configuration changes in the last 24 hours, detailed as events."),
    ("health_history", VM_ROWS, "Show me all estate-wide error events from the last month."),
    ("logs", SERVER_ROWS, "Show the Windows event logs from the last day."),
])
def test_f28_events_said_of_changes_health_records_or_log_lines_are_their_records(answers, tool, rows, sentence):
    # F28 (factory regress round, 11 Oct): NG's tape event kind made "events" a kind these reads did not return
    result = _records(answers, tool, rows)
    message = _subject_message(answers, sentence, [EVENTS], {"kind": "count", "result_refs": [result.ref]})
    assert all(c["verification"]["passed"] for c in message["claims"]), message["claims"]


@pytest.mark.parametrize("sentence,named", [
    ("Which clusters had error events last week?", [_scope_word("clusters", "cluster", platform="vmware"), EVENTS]),
    ('Show the "events" objects.', [EVENTS]),
])
def test_f28_counterexample_another_kind_asked_or_an_explicit_name_still_binds(answers, sentence, named):
    # review 11 Oct: the records' own word explains only itself, never another kind the sentence asks for
    result = _records(answers, "health_history", VM_ROWS)
    message = _subject_message(answers, sentence, named, {"kind": "count", "result_refs": [result.ref]})
    assert message["claims"][0]["verification"]["rule"] == "R-SUBJECT"


def test_f28_counterexample_objects_listed_are_no_events(answers):
    result = answers.result("list_objects", {"rows": VM_ROWS}, rows=1, summary={"count": 1})
    message = _subject_message(answers, "Show events.", [EVENTS], {"kind": "count", "result_refs": [result.ref]})
    assert message["claims"][0]["verification"]["rule"] == "R-SUBJECT"


def test_f27_event_objects_rooted_in_the_devices_answer_for_the_devices(answers):
    # F27 (factory world-gaps round, 11 Oct): the catalogue reads 'tape libraries' as the device kind
    result = _records(answers, "platform_events", TAPE_EVENTS, records_are=None,
                      records_of=[["ibmts4500", "device"]],
                      args={"subject": {"scope": {"platform": "ibmts4500"}}, "record_kind": "event"})
    message = _subject_message(answers, "What errors did the tape libraries log in the last 7 days?",
                               [_scope_word("tape libraries", "device", platform="ibmts4500")],
                               {"kind": "count", "result_refs": [result.ref]})
    assert all(c["verification"]["passed"] for c in message["claims"]), message["claims"]


@pytest.mark.parametrize("records_of", [None, [["ibmts4500", "device"]]])
def test_f27_counterexample_events_rooted_elsewhere_are_not_the_drives(answers, records_of):
    # review 11 Oct: a read of the whole platform's events answers no kind its events are not rooted in
    result = _records(answers, "platform_events", TAPE_EVENTS, records_are=None, records_of=records_of,
                      args={"subject": {"scope": {"platform": "ibmts4500"}}, "record_kind": "event"})
    message = _subject_message(answers, "What errors did the drives log?",
                               [_scope_word("drives", "drive", platform="ibmts4500")],
                               {"kind": "count", "result_refs": [result.ref]})
    assert message["claims"][0]["verification"]["rule"] == "R-SUBJECT"


def test_f27_counterexample_a_device_of_another_class_is_not_where_the_tape_events_are_rooted(answers):
    # review 11 Oct: every vendor's root kind is 'device'; storage arrays never borrow a tape library's events
    from pyxbotagent.core.scope_ask import ScopeWord

    result = _records(answers, "platform_events", TAPE_EVENTS, records_are=None,
                      records_of=[["ibmts4500", "device"]],
                      args={"subject": {"scope": {"platform": "ibmts4500"}}, "record_kind": "event"})
    arrays = ScopeWord(word="storage arrays", as_="kind", label="device", class_="storage", platforms=(),
                       kind="device")
    message = _subject_message(answers, "What errors did the storage arrays log?", [arrays],
                               {"kind": "count", "result_refs": [result.ref]})
    assert message["claims"][0]["verification"]["rule"] == "R-SUBJECT"


def test_f28_counterexample_events_asked_of_a_platform_that_keeps_event_objects_are_not_its_health(answers):
    # review 11 Oct: health problems of the TS4500 do not answer how many events the TS4500 logged
    result = _records(answers, "health_history", [{"item_id": "d1", "name": "SIM - ibmts4500",
                                                   "platform": "ibmts4500", "kind": "device"}],
                      args={"subject": {"scope": {"platform": "ibmts4500"}}})
    message = _subject_message(answers, "How many events did the TS4500 log last week?", [EVENTS],
                               {"kind": "count", "result_refs": [result.ref]})
    assert message["claims"][0]["verification"]["rule"] == "R-SUBJECT"
