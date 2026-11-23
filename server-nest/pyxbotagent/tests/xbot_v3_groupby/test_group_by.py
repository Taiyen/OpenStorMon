"""aggregate_objects group_by: one table of a set's members per typed stored value of one key, under the same lock."""

from __future__ import annotations

import json
from copy import deepcopy

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent import runner
from pyxbotagent.catalog import load_catalog
from pyxbotagent.core.errors import NgError
from pyxbotagent.tools.aggregate import AggregateTask, matches_ask
from tests.xbot_v3_groupby.groupworld import GroupWorld, call, chat, objects, table_rows

TAPE = {"class": "tape", "kind": "drive"}
DRIVES = {("ibmts4500", "drive"): [("firmware", "Firmware", "text", None), ("status", "Status", "text", None)],
          ("quantumscalar", "drive"): [("firmwareVersion", "Firmware Version", "text", None)]}
ESXI = {"platform": "vmware", "kind": "esxi"}
HOSTS = {("vmware", "esxi"): [("sw_fullName", "Version", "text", None), ("cores", "Cores", "number", None),
                              ("patch", "Patch", "text", None)]}
NEW, OLD = "VMware ESXi 8.0.2 build-23305546", "VMware ESXi 8.0.1 build-22088125"


@pytest.fixture
def agent_catalog():
    return load_catalog(None)


@pytest.fixture
def loops(monkeypatch):
    found = []
    original = runner.run_loop

    def recorded(**kwargs):
        result = original(**kwargs)
        found.append(result)
        return result

    monkeypatch.setattr(runner, "run_loop", recorded)
    return found


def drives(ts4500=None, quantum=None) -> GroupWorld:
    return GroupWorld(objects("ibmts4500", "drive", "tape", ts4500 or [{"firmware": "M4G1"}] * 16)
                      + objects("quantumscalar", "drive", "tape", quantum or [{"firmwareVersion": "PBC4"}] * 12),
                      DRIVES)


def hosts(values=None) -> GroupWorld:
    return GroupWorld(objects("vmware", "esxi", "virtualization", values or (
        [{"sw_fullName": NEW, "cores": 40}] * 4 + [{"sw_fullName": OLD, "cores": 20}])), HOSTS)


def grouped(key, *, quantity="drive by firmware", about=(), **more):
    task = {"operation": "count", "language": "en", "group_by": {"key": key},
            "asked": [{"form": "count", "about": list(about), "quantity": quantity}]}
    task.update(more)
    return task


def compose_last(kind="count"):
    """The model drafts over the result its last tool call handed out, as it reads it from that answer."""
    def step(request):
        answer = json.loads(request["messages"][-1]["content"])
        asked = next(call["arguments"]["asked"] for message in reversed(request["messages"])
                     for call in message.get("tool_calls") or [] if call["name"] == "aggregate_objects")
        drafts = [{"kind": kind, "result_refs": [answer["refs_out"]["result_ref"]]}]
        return tool_calls(("compose_answer", {"claims": drafts, "asked": asked, "language": "en"}))
    return step


def claim_of(message, kind="count"):
    return next(one for one in message["claims"] if one["kind"] == kind)


def groups_of(outcome):
    """(group, count) of each row the call hands the model, the group without a value as None."""
    return [(row["group"], row["count"]) for row in outcome.answer.to_json()["rows"]]


def test_drives_are_grouped_by_firmware_after_the_refused_count_the_model_sent_first(runtime):
    # the calls a model made for this question, the refused count among them, then the grouped count
    first_call = {"operation": "count", "scope": TAPE, "language": "en",
                  "asked": [{"form": "count", "about": ["s_1"], "quantity": "drives by firmware version"}]}
    message, model = chat(runtime, drives(), "group drives by firmware version across all libraries", [
        tool_calls(("capabilities", {"scope": TAPE, "query": "firmware"})),
        tool_calls(("read_properties", {"subject": {"scope": TAPE}, "property_refs": ["p_1", "p_2"]})),
        tool_calls(("read_result", {"result_ref": "r_1", "paging": {"offset": 20, "page_size": 20}})),
        tool_calls(("aggregate_objects", first_call)),
        tool_calls(("aggregate_objects", grouped("firmware", quantity="drives by firmware", about=["s_1"],
                                                 selection_ref="s_1"))),
        compose_last(), tool_calls(),
    ])
    steps = [step for step in message["trace"] if step.get("tool") == "aggregate_objects"]
    assert [step["ok"] for step in steps] == [False, True], message["trace"]
    assert "does not match the request declared" in steps[0]["summary"]
    claim = claim_of(message)
    assert claim["verification"]["passed"] and claim["count"] == 28, message
    assert table_rows(message) == [["M4G1", 16], ["no value", 12]]
    assert "grouped by Firmware into 1 value" in claim["text"]
    # the Quantum drives keep the same fact as Firmware Version: said as that, never as not recorded (4 Oct)
    assert ("12 are of a kind that keeps it as Firmware Version instead and are not grouped here "
            "(Quantum Scalar Drive: 12)") in claim["text"]
    assert "does not record" not in claim["text"]
    assert "have no Firmware" not in claim["text"]


def test_the_nights_restatement_groups_by_the_key_it_names_and_says_which_kind_does_not_record_it(runtime):
    call = grouped("firmwareVersion", quantity="drives by firmware version", about=["s_1"], selection_ref="s_1")
    message, model = chat(runtime, drives(), "group drives by firmware version across all libraries", [
        tool_calls(("capabilities", {"scope": TAPE, "query": "firmware"})),
        tool_calls(("read_properties", {"subject": {"scope": TAPE}, "property_refs": ["p_1", "p_2"]})),
        tool_calls(("aggregate_objects", call)), compose_last(), tool_calls(),
    ])
    claim = claim_of(message)
    assert claim["verification"]["passed"] and claim["count"] == 28, message
    assert table_rows(message) == [["PBC4", 12], ["no value", 16]]
    # 4 Oct: "16 are of a kind that does not record Firmware Version" was false - the TS4500 keeps Firmware
    assert ("16 are of a kind that keeps it as Firmware instead and are not grouped here "
            "(IBM TS4500 Drive: 16)") in claim["text"]
    assert "does not record" not in claim["text"]
    assert "have no Firmware Version" not in claim["text"]


def test_hosts_are_counted_per_build_and_an_aggregate_only_batch_finishes_without_compose(runtime):
    # the host running another build is a row of its own, and the largest group is named
    message, model = chat(runtime, hosts(), "tell me how many hosts run each build", [
        tool_calls(("list_objects", {"scope": ESXI, "count_only": False})),
        tool_calls(("capabilities", {"scope": ESXI, "kind_of": "properties", "query": "version"})),
        tool_calls(("aggregate_objects", grouped("sw_fullName", quantity="esxi per version", about=["s_1"],
                                                 selection_ref="s_1"))),
    ])
    assert len(model.requests) == 3, message
    claim = claim_of(message)
    assert claim["verification"]["passed"] and claim["count"] == 5
    assert table_rows(message) == [[NEW, 4], [OLD, 1]]
    assert "grouped by Version into 2 values" in claim["text"] and f"largest group is {NEW} with 4" in claim["text"]
    table = next(block for block in message["blocks"] if block["type"] == "table")
    assert table["config"]["order"] == "most members first" and [one["label"] for one in table["config"]["columns"]] \
        == ["Version", "Count"]


def test_a_scope_spelling_of_the_listed_hosts_is_grouped_over_that_listing(runtime, loops):
    message, model = chat(runtime, hosts(), "tell me how many hosts run each build", [
        tool_calls(("list_objects", {"scope": ESXI, "count_only": False})),
        tool_calls(("capabilities", {"scope": ESXI, "kind_of": "properties", "query": "version"})),
        tool_calls(("aggregate_objects", grouped("sw_fullName", quantity="esxi per version", about=["s_1"],
                                                 scope=ESXI))),
    ])
    assert len(model.requests) == 3, message
    assert loops[0].task_plans[0]["selection_ref"] == "s_1" and "scope" not in loops[0].task_plans[0]
    assert table_rows(message) == [[NEW, 4], [OLD, 1]]


def test_members_without_a_value_are_one_group_said_apart_from_a_kind_that_does_not_record_the_key(runtime):
    world = drives([{"firmware": "M4G1"}] * 3 + [{}] * 2, [{"firmwareVersion": "PBC4"}] * 4)
    message, model = chat(runtime, world, "group drives by firmware", [
        tool_calls(("aggregate_objects", grouped("firmware", scope=TAPE)))])
    claim = claim_of(message)
    assert claim["verification"]["passed"] and claim["count"] == 9, message
    assert table_rows(message) == [["M4G1", 3], ["no value", 6]]
    assert ("2 have no Firmware (IBM TS4500 Drive: 2); 4 are of a kind that keeps it as Firmware Version instead "
            "and are not grouped here (Quantum Scalar Drive: 4)") in claim["text"]


def test_a_kind_that_keeps_nothing_like_the_key_is_said_as_not_recording_it(runtime):
    world = GroupWorld(objects("ibmts4500", "drive", "tape", [{"firmware": "M4G1"}] * 3)
                       + objects("quantumscalar", "drive", "tape", [{"status": "ok"}] * 4),
                       {**DRIVES, ("quantumscalar", "drive"): [("status", "Status", "text", None)]})
    message, model = chat(runtime, world, "group drives by firmware", [
        tool_calls(("aggregate_objects", grouped("firmware", scope=TAPE)))])
    claim = claim_of(message)
    assert "4 are of a kind that does not record Firmware (Quantum Scalar Drive: 4)" in claim["text"], claim
    assert "keeps it as" not in claim["text"]


def test_members_of_kinds_that_record_the_key_without_a_value_are_said_per_kind(runtime):
    both = {**DRIVES, ("quantumscalar", "drive"): [("firmware", "Firmware", "text", None)]}
    world = GroupWorld(objects("ibmts4500", "drive", "tape", [{"firmware": "M4G1"}] * 3 + [{}] * 2)
                       + objects("quantumscalar", "drive", "tape", [{"firmware": "PBC4"}] + [{}] * 4), both)
    message, model = chat(runtime, world, "group drives by firmware", [
        tool_calls(("aggregate_objects", grouped("firmware", scope=TAPE)))])
    claim = claim_of(message)
    assert claim["verification"]["passed"] and claim["count"] == 10, message
    assert table_rows(message) == [["M4G1", 3], ["PBC4", 1], ["no value", 6]]
    assert "6 have no Firmware (IBM TS4500 Drive: 2, Quantum Scalar Drive: 4)" in claim["text"]
    assert "does not record" not in claim["text"]


def test_numbers_group_by_their_value_and_versions_by_their_stored_text(ctx, store, clock, agent_catalog):
    world = hosts([{"cores": 8}, {"cores": 8.0}, {"cores": 16}, {"patch": "1.10"}, {"patch": "1.10"},
                   {"patch": "1.1"}, {"patch": "9.0.1d"}, {"patch": "9.0.1D"}])
    by_cores = call(world, ctx, store, clock, agent_catalog, {**grouped("cores"), "scope": ESXI, "asked": None})
    assert groups_of(by_cores) == [(8, 2), (16, 1), (None, 5)]
    by_patch = call(world, ctx, store, clock, agent_catalog, {**grouped("patch"), "scope": ESXI, "asked": None})
    assert groups_of(by_patch) == [("1.10", 2), ("1.1", 1), ("9.0.1D", 1), ("9.0.1d", 1), (None, 3)]


def test_equal_groups_follow_their_values_with_digit_runs_read_as_numbers(ctx, store, clock, agent_catalog):
    world = hosts([{"patch": "1.10"}, {"patch": "1.9"}, {"patch": "1.2"}])
    outcome = call(world, ctx, store, clock, agent_catalog, {**grouped("patch"), "scope": ESXI, "asked": None})
    assert [group for group, _count in groups_of(outcome)] == ["1.2", "1.9", "1.10"]


def test_conditions_are_applied_before_the_members_are_grouped(runtime):
    pods = {("kubernetes", "pod"): [("status", "Status", "text", None), ("namespace", "Namespace", "text", None)]}
    world = GroupWorld(objects("kubernetes", "pod", "container", [
        {"status": "Running", "namespace": "ci-cd"}, {"status": "Running", "namespace": "ci-cd"},
        {"status": "Running", "namespace": "payments"}, {"status": "Pending", "namespace": "ci-cd"},
        {"status": "Failed", "namespace": "ci-cd"}, {"status": "Pending", "namespace": "payments"}]), pods)
    task = grouped("namespace", quantity="pod by namespace", scope={"platform": "kubernetes", "kind": "pod"},
                   conditions=[{"key": "status", "op": "neq", "value": "Running"}])
    message, model = chat(runtime, world, "which namespace has the most pods that are not in Running state?",
                          [tool_calls(("aggregate_objects", task))])
    claim = claim_of(message)
    assert claim["verification"]["passed"] and claim["count"] == 3, message
    assert table_rows(message) == [["ci-cd", 2], ["payments", 1]]
    assert "Running" in claim["text"] and "largest group is ci-cd with 2" in claim["text"]


def test_stored_text_that_differs_only_in_case_is_two_groups_each_shown_as_stored(runtime):
    pods = {("kubernetes", "pod"): [("namespace", "Namespace", "text", None)]}
    world = GroupWorld(objects("kubernetes", "pod", "container", [
        {"namespace": "payments"}, {"namespace": "payments"}, {"namespace": "Payments"}]), pods)
    task = grouped("namespace", quantity="pod by namespace", scope={"platform": "kubernetes", "kind": "pod"})
    message, model = chat(runtime, world, "how many pods per namespace", [tool_calls(("aggregate_objects", task))])
    claim = claim_of(message)
    assert table_rows(message) == [["payments", 2], ["Payments", 1]]
    assert "largest group is payments with 2" in claim["text"]


def test_the_lock_still_refuses_an_unfiltered_grouped_count_for_a_filtered_ask(runtime, loops):
    task = grouped("firmware", quantity="failed drive by firmware", scope={"platform": "ibmts4500", "kind": "drive"})
    world = drives([{"firmware": "M4G1", "status": "failed"}, {"firmware": "M4G1", "status": "ok"}])
    message, model = chat(runtime, world, "failed drives by firmware", [
        tool_calls(("aggregate_objects", task)), tool_calls()])
    [step] = [one for one in message["trace"] if one.get("tool") == "aggregate_objects"]
    assert not step["ok"] and "does not match the request declared" in step["summary"]
    assert not loops[0].task_plans and not any(one["kind"] == "count" for one in message["claims"])


def test_a_filtered_grouped_count_with_its_predicate_is_admitted_and_counts_only_what_passed(runtime):
    task = grouped("firmware", quantity="failed drive by firmware", scope={"platform": "ibmts4500", "kind": "drive"},
                   conditions=[{"key": "status", "op": "eq", "value": "failed"}])
    world = drives([{"firmware": "M4G1", "status": "failed"}, {"firmware": "M4G2", "status": "ok"}])
    message, model = chat(runtime, world, "failed drives by firmware", [tool_calls(("aggregate_objects", task))])
    claim = claim_of(message)
    assert claim["verification"]["passed"] and claim["count"] == 1, message
    assert table_rows(message) == [["M4G1", 1]]


@pytest.mark.parametrize("change,admitted", [("none", True), ("no_group", False), ("other_key", False),
                                             ("kind_only", True), ("by_label", True)])
def test_a_grouped_restatement_names_the_grouping_the_call_makes(change, admitted):
    task = grouped("firmwareVersion", quantity="drive by firmware version", scope={**TAPE, "platform": "quantumscalar"})
    labels = {("quantumscalar", "drive"): "Drive"}
    if change == "no_group":
        task.pop("group_by")
    elif change == "other_key":
        task["group_by"] = {"key": "model"}
    elif change == "kind_only":
        task["asked"][0]["quantity"] = "drive"
    elif change == "by_label":
        task["asked"][0]["quantity"] = "drives grouped by firmware version"
    assert matches_ask(task["asked"][0], task, kind_labels=labels) is admitted


ENCRYPTION = {("ibmts4500", "drive"): [("encryptionCapable", "Encryption Capable", "boolean", None),
                                       ("firmware", "Firmware", "text", None)]}
TS4500 = {"platform": "ibmts4500", "kind": "drive"}


def encryption_world() -> GroupWorld:
    return GroupWorld(objects("ibmts4500", "drive", "tape", [{"encryptionCapable": True, "firmware": "A"}] * 2
                              + [{"encryptionCapable": True, "firmware": "B"}]
                              + [{"encryptionCapable": False, "firmware": "A"}] * 3
                              + [{"encryptionCapable": False, "firmware": "B"}] * 4), ENCRYPTION)


def lock_steps(message):
    return [(step["ok"], "does not match the request declared" in (step.get("summary") or ""))
            for step in message["trace"] if step.get("tool") == "aggregate_objects"]


@pytest.mark.parametrize("quantity", ["encryption capable drive", "drive with encryption capable",
                                      "every encryption capable drive"])
def test_an_unfiltered_grouping_on_the_asked_predicate_does_not_answer_the_filtered_ask(runtime, loops, quantity):
    task = grouped("encryptionCapable", quantity=quantity, scope=TS4500)
    message, model = chat(runtime, encryption_world(), "how many drives are encryption capable?", [
        tool_calls(("aggregate_objects", task)), tool_calls()])
    assert lock_steps(message) == [(False, True)], message["trace"]
    assert not loops[0].task_plans
    assert not any(one["kind"] == "count" and one["verification"]["passed"] for one in message["claims"]), message


def test_after_the_filtered_count_is_refused_the_filter_cannot_be_dropped_for_a_grouping_on_its_key(runtime, loops):
    asked = [{"form": "count", "about": [], "quantity": "encryption capable drive"}]
    filtered = {"operation": "count", "language": "en", "scope": TS4500, "asked": asked,
                "conditions": [{"key": "encryptionCapable", "op": "eq", "value": True}]}
    regrouped = {key: value for key, value in filtered.items() if key != "conditions"}
    regrouped["group_by"] = {"key": "encryptionCapable"}
    message, model = chat(runtime, encryption_world(), "how many drives are encryption capable?", [
        tool_calls(("aggregate_objects", filtered)), tool_calls(("aggregate_objects", regrouped)), tool_calls()])
    assert lock_steps(message) == [(False, True), (False, True)], message["trace"]
    assert not loops[0].task_plans
    assert not any(one["kind"] == "count" and one["verification"]["passed"] for one in message["claims"]), message


@pytest.mark.parametrize("quantity,admitted", [("encryption capable drive with firmware A", False),
                                               ("drive with firmware A by encryption capable", True)])
def test_a_filtered_grouping_explains_the_keys_words_only_where_they_name_the_grouping(runtime, quantity, admitted):
    task = grouped("encryptionCapable", quantity=quantity, scope=TS4500,
                   conditions=[{"key": "firmware", "op": "eq", "value": "A"}])
    message, model = chat(runtime, encryption_world(), "how many encryption capable drives have firmware A?", [
        tool_calls(("aggregate_objects", task)), tool_calls()])
    if not admitted:
        assert lock_steps(message) == [(False, True)], message["trace"]
        assert not any(one["kind"] == "count" and one["verification"]["passed"] for one in message["claims"])
        return
    claim = claim_of(message)
    assert claim["verification"]["passed"] and claim["count"] == 5, message
    assert sorted(table_rows(message)) == [["no", 3], ["yes", 2]]


@pytest.mark.parametrize("quantity,admitted", [("drive by encryption capable", True),
                                               ("drives grouped by the encryption capable", True),
                                               ("encryption capable drive", False),
                                               ("each encryption capable drive", False),
                                               ("drive by firmware encryption capable", False)])
def test_a_count_names_its_grouping_after_the_counted_noun(quantity, admitted):
    task = grouped("encryptionCapable", quantity=quantity, scope=TS4500)
    assert matches_ask(task["asked"][0], task, kind_labels={("ibmts4500", "drive"): "Drive"}) is admitted


@pytest.mark.parametrize("quantity,admitted", [("capacity by encryption capable", True),
                                               ("encryption capable capacity", False)])
def test_a_grouped_sum_names_its_grouping_after_the_quantity(quantity, admitted):
    task = {**grouped("encryptionCapable", scope=TS4500), "operation": "sum", "quantity": "capacity"}
    task["asked"] = [{"form": "total", "about": [], "quantity": quantity}]
    assert matches_ask(task["asked"][0], task, kind_labels={}) is admitted


@pytest.mark.parametrize("key", ["firmware", "platform"])
def test_a_grouped_count_is_inventory_evidence_so_a_property_ask_is_not_admitted(key):
    # the composer gives a grouped count inventory evidence only, so a property ask would be left unanswered
    task = grouped(key, quantity=f"drive by {key}", scope={**TAPE, "platform": "ibmts4500"})
    task["asked"][0]["evidence"] = "property"
    assert not matches_ask(task["asked"][0], task, kind_labels={})
    task["asked"][0]["evidence"] = "inventory"
    assert matches_ask(task["asked"][0], task, kind_labels={})


class FirstConfigurationReadFails(GroupWorld):
    def _play(self, method, path, payload):
        if method == "POST" and path == "exporter/configuration" and not getattr(self, "failed", False):
            self.failed = True
            raise NgError(500, path, "status", "temporary read failure")
        return super()._play(method, path, payload)


def test_an_ungrouped_count_cannot_answer_the_grouped_task_left_by_a_failed_read(runtime, loops):
    world = FirstConfigurationReadFails(objects("ibmts4500", "drive", "tape", [{"firmware": "M4G1"}] * 3), DRIVES)
    scope = {"platform": "ibmts4500", "kind": "drive"}
    task = grouped("firmware", scope=scope)
    message, model = chat(runtime, world, "group drives by firmware", [
        tool_calls(("aggregate_objects", task)),
        tool_calls(("list_objects", {"scope": scope, "count_only": True})),
        compose_last(), tool_calls(),
    ])
    assert not loops[0].task_plans
    assert AggregateTask.of(loops[0].task_constraints[0]) == AggregateTask.of(task)
    assert loops[0].task_constraints[0]["group_by"] == {"key": "firmware", "limit": 100}
    assert not any(one["kind"] == "count" and one["verification"]["passed"] for one in message["claims"]), message
    assert any("original conditions" in step["summary"] for step in message["trace"])


def test_groups_past_the_limit_are_counted_in_the_total_and_said(runtime):
    world = drives([{"firmware": "A"}] * 3 + [{"firmware": "B"}] * 2 + [{"firmware": "C"}, {"firmware": "D"}, {}])
    task = grouped("firmware", scope={"platform": "ibmts4500", "kind": "drive"})
    task["group_by"]["limit"] = 2
    message, model = chat(runtime, world, "group drives by firmware", [tool_calls(("aggregate_objects", task))])
    claim = claim_of(message)
    assert claim["verification"]["passed"] and claim["count"] == 8, message
    assert table_rows(message) == [["A", 3], ["B", 2], ["no value", 1]]
    assert "into 4 values" in claim["text"] and "2 more values with 2 objects are not listed" in claim["text"]


def test_a_set_not_held_whole_is_grouped_as_at_least_what_it_holds(runtime):
    world = drives([{"firmware": "M4G1", "status": "failed"}, {"firmware": "M4G1"}, {"firmware": "M4G2",
                                                                                   "status": "ok"}])
    scope = {"platform": "ibmts4500", "kind": "drive"}
    message, model = chat(runtime, world, "failed drives by firmware", [
        tool_calls(("list_objects", {"scope": scope})),
        tool_calls(("narrow_selection", {"selection_ref": "s_1",
                                         "conditions": [{"key": "status", "op": "eq", "value": "failed"}]})),
        tool_calls(("aggregate_objects", grouped("firmware", about=["s_2"], selection_ref="s_2"))),
    ])
    claim = claim_of(message)
    assert claim["verification"]["passed"] and not claim["complete"], message
    assert claim["text"].startswith("At least 1 ") and table_rows(message) == [["M4G1", 1]]


def test_a_platform_grouping_reads_no_property_and_shows_ngs_label(runtime):
    world = drives([{"firmware": "M4G1"}] * 2, [{"firmwareVersion": "PBC4"}] * 3)
    message, model = chat(runtime, world, "how many drives per platform", [
        tool_calls(("aggregate_objects", grouped("platform", quantity="drive by platform", scope=TAPE)))])
    claim = claim_of(message)
    assert claim["verification"]["passed"] and claim["count"] == 5, message
    assert table_rows(message) == [["Quantum Scalar", 3], ["IBM TS4500", 2]]
    assert not any((body or {}).get("properties") for _method, path, body in world.requests
                   if path == "exporter/configuration")


def test_a_grouped_sum_is_refused_with_its_reason_before_anything_is_read(ctx, store, clock, agent_catalog):
    world = hosts()
    task = {**grouped("sw_fullName"), "operation": "sum", "quantity": "cores", "scope": ESXI, "asked": None}
    outcome = call(world, ctx, store, clock, agent_catalog, task)
    assert outcome.refusal_code == "unsupported", outcome.to_json()
    assert "total per value is not offered" in outcome.refusal.message
    assert "group_by" in outcome.refusal.detail["next_step"]
    assert not world.requests


def test_a_grouped_sum_never_finishes_as_a_bare_total_of_the_whole_set(runtime, loops):
    # the calls a model makes for "total cores per build": the grouped sum, then the ungrouped sum in its place
    task = {**grouped("sw_fullName", about=["s_1"], selection_ref="s_1"), "operation": "sum", "quantity": "cores"}
    task["asked"] = [{"form": "total", "about": ["s_1"], "quantity": "cores by version"}]
    bare = {key: value for key, value in task.items() if key != "group_by"}
    message, model = chat(runtime, hosts(), "total cores per build", [
        tool_calls(("list_objects", {"scope": ESXI, "count_only": False})),
        tool_calls(("capabilities", {"scope": ESXI, "kind_of": "properties", "query": "version"})),
        tool_calls(("aggregate_objects", task)),
        tool_calls(("aggregate_objects", bare)),
        tool_calls(),
    ])
    steps = [step for step in message["trace"] if step.get("tool") == "aggregate_objects"]
    assert [step["ok"] for step in steps] == [False, False], message["trace"]
    assert "total per value is not offered" in steps[0]["summary"]
    assert not loops[0].task_plans
    assert not any(one["kind"] == "value" and one["verification"]["passed"] for one in message["claims"]), message


def test_a_grouped_sum_restated_with_its_quantity_alone_is_refused_by_the_tool_not_answered(runtime, loops):
    task = {**grouped("sw_fullName", about=["s_1"], selection_ref="s_1"), "operation": "sum", "quantity": "cores"}
    task["asked"] = [{"form": "total", "about": ["s_1"], "quantity": "cores"}]
    message, model = chat(runtime, hosts(), "total cores per build", [
        tool_calls(("list_objects", {"scope": ESXI, "count_only": False})),
        tool_calls(("aggregate_objects", task)), tool_calls(),
    ])
    [step] = [one for one in message["trace"] if one.get("tool") == "aggregate_objects"]
    assert not step["ok"] and "total per value is not offered" in step["summary"], message["trace"]
    assert not loops[0].task_plans
    assert not any(one["kind"] == "value" and one["verification"]["passed"] for one in message["claims"]), message


@pytest.mark.parametrize("group_by", [{"key": "sw_fullName", "limit": 0}, {"key": "sw_fullName", "limit": 101},
                                      {"key": "sw_fullName", "limit": True}, {"limit": 5}, "sw_fullName"])
def test_a_grouping_without_a_key_or_with_a_limit_out_of_range_is_refused_before_anything_is_read(
        group_by, ctx, store, clock, agent_catalog):
    world = hosts()
    outcome = call(world, ctx, store, clock, agent_catalog, {**grouped("x"), "group_by": group_by, "scope": ESXI,
                                                            "asked": None})
    assert outcome.refusal_code == "malformed_request" and "group_by" in outcome.refusal.message, outcome.to_json()
    assert not world.requests


def test_a_null_grouping_is_one_number(ctx, store, clock, agent_catalog):
    outcome = call(hosts(), ctx, store, clock, agent_catalog,
                   {**grouped("x"), "group_by": None, "scope": ESXI, "asked": None})
    assert outcome.ok and outcome.answer.summary["count"] == 5 and "group_by" not in outcome.answer.summary


def test_a_named_limit_inside_the_range_lists_that_many_groups(ctx, store, clock, agent_catalog):
    outcome = call(hosts(), ctx, store, clock, agent_catalog,
                   {**grouped("sw_fullName"), "group_by": {"key": "sw_fullName", "limit": 1}, "scope": ESXI,
                    "asked": None})
    assert outcome.ok, outcome.to_json()
    assert [row["group"] for row in outcome.answer.to_json()["rows"]] == [NEW]
    assert outcome.answer.summary["group_by"]["not_listed"] == {"groups": 1, "members": 1}


def test_an_empty_group_key_is_refused_before_anything_is_read(ctx, store, clock, agent_catalog):
    world = hosts()
    outcome = call(world, ctx, store, clock, agent_catalog, {**grouped(""), "scope": ESXI, "asked": None})
    assert outcome.refusal_code == "malformed_request" and not world.requests


def test_an_unknown_group_key_is_refused_with_what_ng_keeps(ctx, store, clock, agent_catalog):
    outcome = call(hosts(), ctx, store, clock, agent_catalog, {**grouped("build"), "scope": ESXI, "asked": None})
    assert outcome.refusal_code == "unknown_measure", outcome.to_json()
    assert outcome.refusal.detail["known"] == {"vmware/esxi": ["sw_fullName", "cores", "patch"]}


def test_each_group_hands_out_its_members_as_a_set_of_their_own(ctx, store, clock, agent_catalog):
    outcome = call(hosts(), ctx, store, clock, agent_catalog, {**grouped("sw_fullName"), "scope": ESXI, "asked": None})
    page = outcome.answer.to_json()["rows"]
    sizes = {row["group"]: store.get_selection(ctx, row["members"]).total_count for row in page}
    assert sizes == {NEW: 4, OLD: 1}
    held = store.get_selection(ctx, page[1]["members"])
    assert held.filters[-1].key == "sw_fullName" and held.filters[-1].value == OLD
    assert held.origin.derived_from == [outcome.answer.refs_out.selection_ref]


def test_rule_13_and_the_tool_line_say_what_the_grouping_is_and_is_not():
    from pyxbotagent.agent import prompt

    rule = prompt.INSTRUCTIONS[prompt.INSTRUCTIONS.index("13. "):prompt.INSTRUCTIONS.index("Send all requested")]
    for said in ("count or configuration sum", "one number or one grouped table", "ONE kind or ONE held set",
                 "no metric ranking or time condition"):
        assert said in " ".join(rule.split()), rule
    assert "group_by (property key, platform or kind) counts" in prompt.TOOL_PURPOSES["aggregate_objects"]


def test_the_grouping_keeps_the_aggregate_tool_small_in_the_first_request():
    from pyxbotagent.agent.prompt import offered_tools, tool_schemas
    from pyxbotagent.agent.runner import default_registry
    from pyxbotagent.core.tokens import estimate_tokens

    registry = default_registry()
    [tool] = [one for one in tool_schemas(registry, offered_tools(registry))
              if one.get("function", one).get("name") == "aggregate_objects"]
    lean = deepcopy(tool)
    lean.get("function", lean)["parameters"]["properties"].pop("group_by")
    assert estimate_tokens(json.dumps(tool)) - estimate_tokens(json.dumps(lean)) <= 50
