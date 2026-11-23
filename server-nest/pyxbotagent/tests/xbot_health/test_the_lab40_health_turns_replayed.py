"""The lab's health questions replayed call by call: one verdict first, one table, Critical named by its kind."""

from __future__ import annotations

import json

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.testing.shown import shown
from pyxbotagent.agent.translation import SAY_TOOL
from pyxbotagent.core import schemas
from pyxbotagent.tools import identity, sets, state

MORPHEUS = "HPEMorpheus"
#: The recording is said in the test context's zone, Europe/Prague.
SINCE = "connection error since Sep 23 15:46"
WATCHED = "NG watches 2 of the 94 objects on NG's Health status page (1 unknown, 1 ok, 92 ignored)"
IGNORED = "NG's reason for the 92 ignored: Device is disabled"
NEVER = ("could not be checked", "60 more", "126", "At least", "at least", "None found", f"{MORPHEUS} has health error",
         f"{MORPHEUS} (Server, health error")
#: Error is the health state alone: the device NG lost the connection to is unknown, never in error.
NO_HEALTH = ("NG shows no device with health {state} among the 1 it can tell of the {of} objects on NG's Health status "
             "page, so health {state} cannot be ruled out: 1 is unknown to NG: HPEMorpheus (")
LOST = f"Beside the health status, XorMon has lost the connection to {MORPHEUS} since Sep 23 15:46"
CRITICAL_SAID = "Critical health is XorMon's health state error."


@pytest.fixture
def ask(turn, lab40):
    """One turn of the lab, asked when the recording was made."""
    def run(message, steps, **fields):
        return turn(message, steps, now_ms=lab40.recorded_at, **fields)

    return run


def _register(world):
    world.registry.tool("devices")(identity.devices)
    world.registry.tool("health")(state.health)
    world.registry.tool("read_result")(sets.read_result)


def _compose(*claims, form="which", about=(), language="en"):
    return tool_calls(("compose_answer", {"claims": list(claims), "asked": [{"form": form, "about": list(about)}],
                                          "language": language}))


def _texts(message):
    claims = [claim["text"] for claim in message["claims"]]
    badges = [badge["text"] for block in message["blocks"] for badge in block["badges"]]
    return claims, badges


def _words(text):
    """The words a text says, whatever its layout: list marks and line breaks aside, a clause ended as a sentence."""
    return " ".join(text.replace("\n- ", "\n").replace(";", ".").split())


def _tables(message):
    return [block for block in message["blocks"] if block["type"] == "table"]


def _told(model, call):
    return json.loads(model.requests[call]["messages"][-1]["content"])


def _status_reads(fake_ng):
    return [payload for method, path, payload in fake_ng.requests if path == "global_status"]


def _never_said(text):
    for word in NEVER:
        assert word not in text, word


def _class_rows(table):
    labels = [column["label"] for column in table["config"]["columns"]]
    return labels, {row[0]: row[1:] for row in table["config"]["rows_inline"]}


def test_all_health_statuses_lead_with_yes_and_name_the_device_by_its_connection(ask, world, lab40, fake_ng):
    _register(world)
    message, model = ask("check all health statuses. does any device have trouble?", [
        tool_calls(("health", {"subject": None})),
        _compose({"kind": "state", "result_refs": ["r_1"], "row": {"object_ref": "o_1"}},
                 {"kind": "state", "result_refs": ["r_1"], "row": {"object_ref": "o_2"}},
                 {"kind": "count", "result_refs": ["r_1"]}, form="state")])
    assert not schemas.errors(message, "message")
    assert "error" not in _told(model, 1)
    claims, badges = _texts(message)
    print(claims, badges)  # shown when a test fails
    verdict = claims[0]
    assert verdict.startswith(f"Yes, 1 device has trouble: {MORPHEUS} (Server, connection error).")
    assert f"{MORPHEUS}: {SINCE}; XorMon shows its health as unknown while the connection fails" in verdict
    assert "XorMon's reason: cloud1: Error: morpheus license expired" in verdict
    assert shown(f'{WATCHED}: Power10 health ok; {IGNORED}.') in verdict
    _never_said(verdict)
    # one verdict and one table: the states drafted of the device and of Power10 are checked and shown in it
    assert [block["type"] for block in message["blocks"]] == ["text", "table"]
    [table] = _tables(message)
    assert table["claim_ids"] == [claim["id"] for claim in message["claims"]] and len(claims) == 3
    # the bubble says the verdict's own words, a device a line of a list and the rest a paragraph each
    laid_out = message["blocks"][0]["config"]["markdown"]
    assert f"\n\n- {MORPHEUS}: {SINCE}; XorMon shows its health" in laid_out
    assert "\n\nXorMon's reason for the 92 ignored: Device is disabled.\n\n" in laid_out
    assert _words(laid_out) == _words(verdict) and message.get("standing") is None
    labels, rows = _class_rows(table)
    assert labels == ["Class", "Objects", "Error", "Warning", "OK", "Unknown", "Ignored", "Connection error"]
    assert rows["Server"] == [9, 0, 0, 1, 1, 7, 1] and rows["Storage"] == [25, 0, 0, 0, 0, 25, 0]
    assert rows["All"] == [94, 0, 0, 1, 1, 92, 1] and len(rows) == 10
    # NG's status page is read once, for the whole estate
    assert _status_reads(fake_ng) == [None]


def _access_of(fake_ng, store, ctx, ref):
    """NG's access check of the objects behind a result read again in a later turn."""
    from pyxbotagent.store.access import objects_behind

    result = store.get_result(ctx, ref)
    behind = objects_behind(store, ctx, result, store.read_result_data(ctx, ref))
    fake_ng.add("POST", "exporter/configuration", body={"uuids": behind.item_ids, "typed": True, "properties": []},
                response=[])


def test_list_them_lists_exactly_the_device_of_the_verdict(ask, world, lab40, fake_ng, store, ctx):
    _register(world)
    ask("check all health statuses. does any device have trouble?", [
        tool_calls(("health", {"subject": None})),
        _compose({"kind": "count", "result_refs": ["r_1"]}, form="state")])
    _access_of(fake_ng, store, ctx, "r_1")
    message, _model = ask("list them", [
        tool_calls(("read_result", {"result_ref": "r_1"})),
        _compose({"kind": "count", "result_refs": ["r_1"]}, about=["r_1"])])
    assert not schemas.errors(message, "message")
    [table] = _tables(message)
    print(table["config"]["rows_inline"])  # shown when a test fails
    assert [row[0]["text"] for row in table["config"]["rows_inline"]] == [MORPHEUS]
    assert table["title"].startswith("1 device has trouble")


@pytest.mark.parametrize("severity", ["critical", "error"])
def test_critical_and_error_say_the_device_ng_lost_as_unknown_in_one_read(ask, world, lab40, fake_ng, severity):
    _register(world)
    message, model = ask("Give me list of devices with critical health status", [
        tool_calls(("health", {"subject": {"scope": {}}, "severity": severity})),
        _compose({"kind": "absence", "result_refs": ["r_1"]})])
    assert not schemas.errors(message, "message")
    assert "error" not in _told(model, 1)
    claims, badges = _texts(message)
    print(claims, badges)  # shown when a test fails
    [verdict] = claims
    assert verdict.startswith(shown(NO_HEALTH.format(state="error", of=94))) and LOST in verdict
    _never_said(verdict)
    [table] = _tables(message)
    assert [column["label"] for column in table["config"]["columns"]][:3] == ["Class", "Objects", "Error"]
    if severity == "critical":
        assert sum(CRITICAL_SAID in one for one in badges) == 1
    assert _status_reads(fake_ng) == [None]


def test_the_calls_seen_live_over_the_device_listing_answer_over_the_whole_status_page(ask, world, lab40, fake_ng):
    _register(world)
    message, model = ask("Which devices are in error state?", [
        tool_calls(("health", {"subject": {"scope": {}}, "severity": "critical"})),
        tool_calls(("devices", {})),
        tool_calls(("health", {"subject": {"selection_ref": "s_1"}, "severity": "critical"})),
        _compose({"kind": "absence", "result_refs": ["r_3"]}, about=["s_1"])])
    assert not schemas.errors(message, "message")
    claims, _badges = _texts(message)
    print(claims)  # shown when a test fails
    [verdict] = claims
    assert verdict.startswith(shown(NO_HEALTH.format(state="error", of=94)))
    assert shown(WATCHED) in verdict
    _never_said(verdict)


@pytest.mark.parametrize("calls", ["direct", "over_the_listing"])
def test_no_warning_says_what_ng_watches(ask, world, lab40, fake_ng, calls):
    _register(world)
    steps = [tool_calls(("health", {"subject": {"scope": {}}, "severity": "warning"}))]
    result = "r_1"
    if calls == "over_the_listing":
        steps += [tool_calls(("devices", {})),
                  tool_calls(("health", {"subject": {"selection_ref": "s_1"}, "severity": "warning"}))]
        result = "r_3"
    message, _model = ask("Show me all devices with warning health", [
        *steps, _compose({"kind": "absence", "result_refs": [result]})])
    assert not schemas.errors(message, "message")
    claims, _badges = _texts(message)
    print(claims)  # shown when a test fails
    [verdict] = claims
    # the device NG lost the connection to is unknown: health warning cannot be ruled out
    assert verdict.startswith(shown(NO_HEALTH.format(state="warning", of=94)))
    assert not message["claims"][0]["complete"]
    assert shown(f'{WATCHED}: Power10 health ok; {IGNORED}.') in verdict
    _never_said(verdict)


def test_storage_nobody_watches_is_cannot_say_with_one_class_row(ask, world, lab40, fake_ng):
    _register(world)
    message, _model = ask("Are any storage devices unhealthy?", [
        tool_calls(("health", {"subject": {"scope": {"class": "storage"}}})),
        _compose({"kind": "count", "result_refs": ["r_1"]})])
    assert not schemas.errors(message, "message")
    claims, _badges = _texts(message)
    print(claims)  # shown when a test fails
    [verdict] = claims
    assert verdict.startswith("Whether any of the 25 Storage objects on XorMon's Health status page has trouble cannot be "
                              "said: XorMon watches none of them; all 25 are ignored by XorMon")
    assert "none is known healthy or unhealthy" in verdict
    _never_said(verdict)
    [table] = _tables(message)
    _labels, rows = _class_rows(table)
    # the 25 rows are not dumped: one row of the class stands for them
    assert rows == {"Storage": [25, 0, 0, 0, 0, 25]}
    assert _status_reads(fake_ng) == [None]


def _czech(request):
    asked = json.loads(request["messages"][-1]["content"])
    return tool_calls((SAY_TOOL, {"texts": ["CS " + one for one in asked["texts"]]}))


def test_czech_says_the_same_verdict_first(ask, world, lab40, fake_ng):
    _register(world)
    message, _model = ask("Má nějaké zařízení problém se zdravím?", [
        tool_calls(("health", {"subject": None})),
        _compose({"kind": "state", "result_refs": ["r_1"], "row": {"object_ref": "o_1"}},
                 {"kind": "count", "result_refs": ["r_1"]}, form="state", language="cs"), _czech])
    assert not schemas.errors(message, "message")
    assert message["language"] == "cs"
    english = {tuple(one["path"]): one["text"] for one in message["english"]}
    verdict = english[("blocks", 0, "config", "markdown")]
    assert verdict.startswith(f"Yes, 1 device has trouble: {MORPHEUS} (Server, connection error).")
    assert message["blocks"][0]["config"]["markdown"] == "CS " + verdict
    assert [block["type"] for block in message["blocks"]] == ["text", "table"]


def test_one_disabled_device_keeps_its_own_row(ask, world, lab40, fake_ng, store, ctx):
    from pyxbotagent.core.refs import ObjectRef, Origin

    _register(world)
    row = next(one for one in lab40.global_status if one["label"] == "SIM - netapp")
    held = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=row["item_id"], class_="storage", platform="netapp",
                     kind="device", name="SIM - netapp", verified_by="search", verified_at=lab40.recorded_at,
                     status="determined", candidates_found=1, origin=Origin(turn_seq=1, how="named",
                                                                            phrase="SIM - netapp"))
    store.put_object_ref(ctx, held)
    message, _model = ask("What is the health of SIM - netapp?", [
        tool_calls(("health", {"subject": {"object_ref": held.ref}})),
        _compose({"kind": "state", "result_refs": ["r_1"], "row": {"object_ref": held.ref}}, form="state",
                 about=[held.ref])])
    claims, _badges = _texts(message)
    assert claims == ["SIM - netapp health: ignored - Device is disabled (time not given)."]
    assert _status_reads(fake_ng) == [{"item_id": row["item_id"]}]


@pytest.mark.parametrize("calls", ["direct", "live"])
def test_healthy_is_exactly_the_one_ok_device(ask, world, lab40, fake_ng, calls):
    _register(world)
    if calls == "live":
        steps = [tool_calls(("health", {"subject": {"scope": {}}, "severity": "healthy"})),
                 tool_calls(("devices", {})),
                 tool_calls(("health", {"subject": {"selection_ref": "s_1"}, "severity": "healthy"})),
                 tool_calls(("health", {"subject": {"selection_ref": "s_1"}, "severity": "ok"})),
                 _compose({"kind": "count", "result_refs": ["r_2"]}, about=["s_1"])]
    else:
        steps = [tool_calls(("health", {"subject": {"scope": {}}, "severity": "ok"})),
                 _compose({"kind": "count", "result_refs": ["r_1"]})]
    message, model = ask("How many devices are healthy?", steps)
    assert not schemas.errors(message, "message")
    if calls == "live":
        refused = _told(model, 1)["error"]
        assert refused["code"] == "unknown_scope_value" and "ok" in refused["message"]
    claims, _badges = _texts(message)
    print(claims)  # shown when a test fails
    [verdict] = claims
    assert verdict.startswith("1 device is healthy (health ok): Power10 (Server).")
    assert shown(f"Of the 94 objects on XorMon's Health status page: 1 unknown, 1 ok, 92 ignored; {IGNORED}.") in verdict
    _never_said(verdict)



def _trouble(ref):
    return [tool_calls(("health", {"subject": None})), _compose({"kind": "count", "result_refs": [ref]},
                                                                  form="yes_no")]


def _critical(ref):
    return [tool_calls(("health", {"severity": "critical"})), _compose({"kind": "absence", "result_refs": [ref]})]


@pytest.mark.parametrize("question, steps, lead", [
    ("check all health statuses. does any device have trouble?", _trouble,
     f"Yes, 1 device has trouble: {MORPHEUS} (Server, connection error)."),
    ("Give me list of devices with critical health status", _critical, NO_HEALTH.format(state="error", of=94))])
@pytest.mark.parametrize("run", ["a new conversation", "after one device was asked about", "asked twice"])
def test_the_two_main_questions_answer_the_same_in_three_separate_runs(ask, world, lab40, fake_ng, store, ctx,
                                                                       question, steps, lead, run):
    from pyxbotagent.core.refs import ObjectRef, Origin

    _register(world)
    made = 0
    if run == "after one device was asked about":
        row = next(one for one in lab40.global_status if one["label"] == "SIM - netapp")
        held = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=row["item_id"], class_="storage",
                         platform="netapp", kind="device", name="SIM - netapp", verified_by="search",
                         verified_at=lab40.recorded_at, status="determined", candidates_found=1,
                         origin=Origin(turn_seq=1, how="named", phrase="SIM - netapp"))
        store.put_object_ref(ctx, held)
        ask("What is the health of SIM - netapp?", [
            tool_calls(("health", {"subject": {"object_ref": held.ref}})),
            _compose({"kind": "state", "result_refs": ["r_1"], "row": {"object_ref": held.ref}}, form="state")])
        made = 1
    for _turn in range(2 if run == "asked twice" else 1):
        made += 1
        message, _model = ask(question, steps(f"r_{made}"))
        claims, _badges = _texts(message)
        [verdict] = claims
        # the whole status page every time: never narrowed to the device asked about before, never partial
        assert verdict.startswith(shown(lead)) and shown(WATCHED) in verdict
        _never_said(verdict)


def test_a_yes_or_no_over_the_status_page_drafted_without_its_verdict_is_sent_back_once(ask, world, lab40, fake_ng):
    _register(world)
    message, model = ask("check all health statuses. does any device have trouble?", [
        tool_calls(("health", {"subject": None})),
        _compose({"kind": "state", "result_refs": ["r_1"], "row": {"object_ref": "o_1"}},
                 {"kind": "state", "result_refs": ["r_1"], "row": {"object_ref": "o_2"}}, form="yes_no"),
        _compose({"kind": "state", "result_refs": ["r_1"], "row": {"object_ref": "o_1"}},
                 {"kind": "count", "result_refs": ["r_1"]}, form="yes_no")])
    told = json.dumps(model.requests[2]["messages"][-1])
    assert "r_1 read NG's health status of a set" in told
    claims, _badges = _texts(message)
    assert claims[0].startswith(f"Yes, 1 device has trouble: {MORPHEUS}")
    assert [block["type"] for block in message["blocks"]] == ["text", "table"]


def test_counterexample_the_state_of_one_named_device_needs_no_verdict(ask, world, lab40, fake_ng):
    _register(world)
    message, model = ask("what is the health of HPEMorpheus?", [
        tool_calls(("health", {"subject": None})),
        _compose({"kind": "state", "result_refs": ["r_1"], "row": {"object_ref": "o_1"}}, form="state",
                 about=["o_1"])])
    assert len(model.requests) == 2
    claims, _badges = _texts(message)
    assert claims[0].startswith(f"{MORPHEUS} health: unknown")


def test_reads_of_three_classes_are_one_verdict_over_one_table(ask, world, lab40, fake_ng):
    _register(world)
    classes = ("virtualization", "lan", "storage")
    message, _model = ask("Give me list of devices with critical health status", [
        *[tool_calls(("health", {"subject": {"scope": {"class": one}}, "severity": "critical"})) for one in classes],
        _compose(*[{"kind": "absence", "result_refs": [f"r_{number}"], "subject": None} for number in (1, 2, 3)])])
    assert not schemas.errors(message, "message")
    claims, badges = _texts(message)
    print(claims, badges)  # shown when a test fails
    # one sentence, one table and the meaning of critical said once, never a badge and a sentence per class
    assert [block["type"] for block in message["blocks"]] == ["text", "table"]
    said = message["blocks"][0]["config"]["markdown"]
    assert said.startswith(shown(NO_HEALTH.format(state="error", of="43 Server, LAN and Storage")))
    assert "XorMon watches 2 of the 43 Server, LAN and Storage objects on XorMon's Health status page" in said
    assert sum(CRITICAL_SAID in one for one in badges) == 1
    [table] = _tables(message)
    assert [column["label"] for column in table["config"]["columns"]][:3] == ["Class", "Objects", "Error"]
    assert len(table["claim_ids"]) == 3


def test_reads_of_classes_with_nothing_in_error_are_one_verdict_over_one_class_table(ask, world, lab40, fake_ng):
    _register(world)
    message, _model = ask("Give me list of devices with critical health status", [
        *[tool_calls(("health", {"subject": {"scope": {"class": one}}, "severity": "critical"}))
          for one in ("lan", "storage")],
        _compose(*[{"kind": "absence", "result_refs": [f"r_{number}"]} for number in (1, 2)])])
    said = message["blocks"][0]["config"]["markdown"]
    assert said.startswith("Whether any of the 34 LAN and Storage objects on XorMon's Health status page has health "
                           "error cannot be said: XorMon watches none of them")
    _labels, rows = _class_rows(_tables(message)[0])
    assert set(rows) == {"Storage", "LAN", "All"} and rows["All"][0] == 34
