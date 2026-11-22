"""K13: the person reads only sentences written for them, filled with NG's labels. An empty read is said from the
person templates (with or without a subject), repeats are said once, a key NG gives no label for is never a title or
an option unless it is what tells two options apart, windows are said as a person says them, and a turn that ended
without an answer says what was read and what to ask instead. Every name here is made up."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.compose import ComposeEnv, SeenRefusal, build_message, compose_answer
from pyxbotagent.testing.shown import shown
from pyxbotagent.compose.base import Composed, Failed, ended_part, failed_part
from pyxbotagent.compose.display import DisplayNames
from pyxbotagent.compose.names import Merged, container_part, distinct_labels, label_parts
from pyxbotagent.compose.sentences import join_platform_kind, none_passed_sentence, value_sentence, window_phrase
from pyxbotagent.compose.tables import columns_of
from pyxbotagent.core import schemas
from pyxbotagent.core.envelope import EMPTY_MEANINGS
from pyxbotagent.core.model import Grain
from pyxbotagent.core.parts import EmptyMeaning
from pyxbotagent.core.period import Window, window_of
from pyxbotagent.core.refs import (Freshness, MeasureOrigin, MeasureRef, ObjectRef, Origin, Parent, Recipe, Result,
                                   Subject, pending_data)
from pyxbotagent.testing import StaticCatalog
from pyxbotagent.tools.relations import ANCESTRY_COLUMNS, RELATION_COLUMNS
from pyxbotagent.tools.state import LOGS_LATEST_LABEL

NAMES = DisplayNames(classes={"lan": "LAN", "backup": "Backup"},
                     platforms={"commvault": "Commvault", "fortiswitch": "FortiSwitch", "fortigate": "FortiGate",
                                "veeambr": "Veeam B&R", "compellent": "Dell Compellent"},
                     kinds={("commvault", "device"): "Device", ("commvault", "mediaagent"): "MediaAgent",
                            ("fortiswitch", "port"): "Port", ("fortigate", "interface"): "Interface",
                            ("veeambr", "backup"): "Backup", ("compellent", "host"): "Host"})
#: Words only the assistant reads; none reaches the person.
INTERNAL = ("scope", "window", "verified", "put together", "firing", "this set", "(3 times)", "(2 times)")


class World:
    def __init__(self, store, ctx, clock) -> None:
        self.store, self.ctx, self.clock = store, ctx, clock
        self.fresh: set[str] = set()
        self.refusals: list[SeenRefusal] = []

    def obj(self, name: str, item_id: str, *, platform: str = "veeambr", kind: str = "repository") -> ObjectRef:
        made = ObjectRef(ref=self.store.allocate_ref(self.ctx, "o"), item_id=item_id, platform=platform, kind=kind,
                         name=name, verified_by="search", verified_at=self.clock(), status="determined",
                         candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase=name))
        self.store.put_object_ref(self.ctx, made)
        return made

    def measure(self, key: str, label: str, *, platform: str = "veeambr", kind: str = "repository") -> MeasureRef:
        made = MeasureRef(ref=self.store.allocate_ref(self.ctx, "m"), measure_kind="metric",
                          grain=Grain(platform=platform, kind=kind), key=key, unit="GiB", label=label,
                          source="ng-metadata", origin=MeasureOrigin(turn_seq=1, how="capabilities"))
        self.store.put_measure_ref(self.ctx, made)
        return made

    def window(self, period: dict[str, Any]):
        return window_of(period, timezone=self.ctx.timezone, now_ms=self.clock())

    def result(self, tool: str, data: Any, *, args: dict[str, Any] | None = None, window: Any = None,
               subject: Subject | None = None, empty_key: str | None = None, statement: str | None = None,
               summary: dict[str, Any] | None = None) -> Result:
        now = self.clock()
        empty = None
        if empty_key or statement:
            said, does_not_mean = EMPTY_MEANINGS.get(empty_key or tool) or (statement, ())
            empty = EmptyMeaning(statement=statement or said, does_not_mean=list(does_not_mean))
        made = Result(ref=self.store.allocate_ref(self.ctx, "r"), tool=tool,
                      recipe=Recipe(tool=tool, args=dict(args or {}), window=window), subject=subject or Subject(),
                      shape="rows", window=window, values_mode="avg" if tool == "read_metrics" else None,
                      empty=empty, complete=True, freshness=Freshness(read_at=now), data=pending_data(now),
                      summary=summary or {}, created_at=now)
        kept = self.store.put_result(self.ctx, made, data)
        self.fresh.add(kept.ref)
        return kept

    def env(self, names: DisplayNames = NAMES) -> ComposeEnv:
        return ComposeEnv(ctx=self.ctx, store=self.store, ng=None, clock=self.clock, turn_seq=1,
                          catalog=StaticCatalog(), fresh_results=set(self.fresh), refusals=list(self.refusals),
                          names=names)

    def message(self, composed: Composed) -> dict[str, Any]:
        message = build_message(composed, thread_id=self.ctx.thread_id, turn_seq=1, created_at=self.clock(),
                                trace=[], usage=None, turn_ms=0)
        assert not schemas.errors(message, "message")
        return message

    def compose(self, *drafts: dict[str, Any]) -> dict[str, Any]:
        return self.message(compose_answer(list(drafts), self.env()))


@pytest.fixture
def world(store, ctx, clock) -> World:
    return World(store, ctx, clock)


def _absence(result: Result, *refs: str) -> dict[str, Any]:
    return {"kind": "absence", "result_refs": [result.ref], "subject": {"object_refs": list(refs)}}


def _said(message: dict[str, Any]) -> str:
    return " ".join([one["text"] for one in message["claims"]] + [block["fallback_text"] for block in message["blocks"]]
                    + [str((block.get("config") or {}).get("markdown") or "") for block in message["blocks"]])


# ------------------------------------------------------------------------------------------ empty reads


@pytest.mark.parametrize(("tool", "rolling", "lead"), [
    ("alert_events", "lastWeek", "No alert from NG rules was recorded in the last 7 days, ending now ("),
    ("logs", "lastDay", "NG has no log lines in the last 24 hours, ending now ("),
    ("data_status", "lastWeek", "NG recorded no connection or data outage in the last 7 days, ending now ("),
])
def test_an_empty_read_over_everything_is_said_without_a_subject(world, tool, rolling, lead):
    window = world.window({"kind": "rolling", "rolling": rolling})
    key = "data_status/outages" if tool == "data_status" else tool
    result = world.result(tool, {"rows": [], "count": 0}, window=window, empty_key=key,
                          args={"op": "outages"} if tool == "data_status" else {})
    [claim] = world.compose(_absence(result))["claims"]
    assert claim["kind"] == "absence" and claim["verification"]["passed"], claim
    assert claim['text'].startswith(shown(lead)) and claim['statement'] == shown(EMPTY_MEANINGS[key][0])
    assert not any(word in claim["text"] for word in INTERNAL)


@pytest.mark.parametrize(("tool", "scope", "said"), [
    ("health", {"platform": "commvault", "kind": "device"},
     "NG shows no health status for the Commvault Devices, so it is not known whether anything is wrong."),
    ("alerts_active", {"platform": "fortiswitch", "kind": "port"}, "No alert from NG rules is active on the FortiSwitch Ports "
                                                                  "right now."),
    ("list_topology_types", {"class": "lan"}, "NG has no topology map for the LAN objects."),
    ("alerts_active", {"platform": "veeambr"}, "No alert from NG rules is active on the Veeam B&R objects right now."),
])
def test_an_empty_read_over_a_scope_names_it_by_ngs_labels_never_by_keys(world, tool, scope, said):
    result = world.result(tool, {"rows": []}, subject=Subject(scope=scope), args={"scope": scope}, empty_key=tool)
    [claim] = world.compose(_absence(result))["claims"]
    assert claim["verification"]["passed"], claim
    assert claim['text'] == shown(said)
    assert not any(key in claim["text"] for key in ("commvault", "fortiswitch", "veeambr", " lan "))


def test_an_empty_listing_under_an_object_names_its_kind_by_ngs_label_and_the_object(world):
    switch = world.obj("Switch01", "sw-1", platform="fortigate", kind="switch")
    scope = {"platform": "fortiswitch", "kind": "port", "container_ref": switch.ref}
    result = world.result("list_objects", {"rows": []}, subject=Subject(scope=scope), args={"scope": scope},
                          empty_key="list_objects", summary={"count": 0})
    [claim] = world.compose({"kind": "count", "result_refs": [result.ref]})["claims"]
    assert claim["count"] == 0 and claim["text"] == "XorMon lists none of the FortiSwitch Ports under Switch01 now."


def test_every_empty_answer_ng_can_give_is_said_by_a_person_template():
    from pyxbotagent.compose.sentences import NOTHING_TEMPLATES, nothing_key

    for key in EMPTY_MEANINGS:
        held = nothing_key(key)
        assert held is not None, key
        assert NOTHING_TEMPLATES[held][0], key


# ------------------------------------------------------------------------------------------ repeats said once


@pytest.mark.parametrize("shift_ms", [0, 5000])
def test_metric_absences_join_only_when_the_actual_windows_agree(world, shift_ms):
    repository = world.obj("Backup Repository 3", "rep-3")
    drafts = []
    for step, (key, label) in enumerate((("used", "Capacity used"), ("used_gb", "Used capacity"),
                                         ("free", "Free capacity"))):
        window = window_of({"kind": "latest"}, timezone=world.ctx.timezone, now_ms=world.clock() + step * shift_ms)
        measure = world.measure(key, label)
        result = world.result("read_metrics", {"rows": [], "set": None}, window=window, empty_key="read_metrics",
                              subject=Subject(object_refs=[repository.ref], measure_refs=[measure.ref]),
                              args={"measure_ref": measure.ref})
        drafts.append(_absence(result, repository.ref))
    message = world.compose(*drafts)
    texts = [claim["text"] for claim in message["claims"]]
    assert len(set(texts)) == 3 and all(text.startswith("XorMon has no value of ") for text in texts)
    [block] = message["blocks"]
    if shift_ms:
        assert block["config"]["markdown"] == "\n\n".join(texts)
        assert all(text in block["fallback_text"] for text in texts)
    else:
        assert block["config"]["markdown"] == block["fallback_text"] == (
            "XorMon has no value of Capacity used, Used capacity or Free capacity for Backup Repository 3 in the last hour "
            f"({block['fallback_text'].split('(', 1)[1]}")
    assert "right now" not in block["fallback_text"]


def test_absences_over_different_scopes_keep_their_own_sentences(world):
    drafts = []
    for scope in ({"platform": "commvault", "kind": "device"}, {"platform": "veeambr", "kind": "backup"}):
        result = world.result("alerts_active", {"rows": []}, subject=Subject(scope=scope), args={"scope": scope},
                              empty_key="alerts_active")
        drafts.append(_absence(result))
    [block] = world.compose(*drafts)["blocks"]
    assert block["config"]["markdown"] == (
        "No alert from XorMon rules is active on the Commvault Devices right now.\n\n"
        "No alert from XorMon rules is active on the Veeam B&R Backups right now.")


def test_the_same_sentence_twice_is_said_once_without_a_count(world):
    drafts = []
    for _ in range(2):
        result = world.result("tags", {"rows": []}, args={"op": "list"}, empty_key="tags")
        drafts.append(_absence(result))
    [block] = world.compose(*drafts)["blocks"]
    assert block["config"]["markdown"] == "XorMon shows you no tags."
    assert "times" not in block["fallback_text"]


@pytest.mark.parametrize("query", ["sanadrese", "fgt-edge"])
def test_a_retry_without_the_applied_match_keeps_each_source_statement(world, query):
    first = world.result("search_objects", {"rows": []}, args={"query": query}, empty_key="search_objects")
    retried = world.result("search_objects", {"rows": []}, args={"query": query, "name_op": "contains"},
                           statement=f"No object visible to you has a name that contains '{query}'.")
    message = world.compose(_absence(first), _absence(retried))
    assert [claim["verification"]["passed"] for claim in message["claims"]] == [True, True]
    [block] = message["blocks"]
    assert block["config"]["markdown"] == "\n\n".join(claim["text"] for claim in message["claims"])


# ------------------------------------------------------------------------------------------ keys, titles, counts


def _held(number: int, name: str, item_id: str, kind: str, platform: str = "compellent",
          parent: str = "compellent01") -> ObjectRef:
    return ObjectRef(ref=f"o_{number}", item_id=item_id, platform=platform, kind=kind, name=name,
                     parent=Parent(item_id=f"p-{parent}", name=parent), verified_by="search", verified_at=1,
                     status="candidate", candidates_found=2, origin=Origin(turn_seq=1, how="named", phrase=name))


def test_a_kind_ng_gives_no_label_is_said_only_where_it_tells_options_apart():
    host, mapping = _held(1, "ESXi11", "h-1", "host"), _held(2, "ESXi11", "pm-1", "port_mapping")
    options = [label_parts(Merged(kept=one), NAMES) for one in (host, mapping)]
    # the host is labelled, so the two already read apart: the mapping's key is not said
    assert distinct_labels([(base, extras, None) for base, extras in options]) == [
        "ESXi11 · Host · Dell Compellent · under compellent01", "ESXi11 · Dell Compellent · under compellent01"]
    bare = [label_parts(Merged(kept=one), DisplayNames()) for one in (host, mapping)]
    # nothing but the kinds tells them apart: then they are said, as words
    assert distinct_labels([(base, extras, None) for base, extras in bare]) == [
        "ESXi11 · compellent · under compellent01 · host", "ESXi11 · compellent · under compellent01 · port mapping"]


@pytest.mark.parametrize(("kind", "said"), [("tenantbackuprepositoryfolder", "Cloud Repositories"),
                                            ("vcenter", "vc-north")])
def test_what_is_above_an_object_without_a_label_of_its_kind_is_said_by_its_name(kind, said):
    above = Parent(item_id="up-1", name=said, kind=kind, platform="veeambr")
    assert container_part(above, NAMES) == said
    assert container_part(Parent(item_id="up-2", name="Primary", kind="backup", platform="veeambr"),
                          NAMES) == "Backup Primary"


@pytest.mark.parametrize(("platform", "kind", "said"), [("SAN Brocade", "SAN Ports", "Brocade SAN Ports"),
                                                        ("Dell Compellent", "Hosts", "Dell Compellent Hosts"),
                                                        ("FortiSwitch", "FortiSwitches", "FortiSwitches")])
def test_a_kind_is_named_with_its_platform_each_word_once(platform, kind, said):
    assert join_platform_kind(platform, kind) == said


@pytest.mark.parametrize(("scope", "count", "said"), [
    ({"platform": "commvault", "kind": "mediaagent"}, 4, "4 Commvault MediaAgents."),
    ({"platform": "compellent", "kind": "host"}, 1, "1 Dell Compellent Host."),
])
def test_a_count_of_one_kind_is_said_by_that_kind(world, scope, count, said):
    rows = [{"item_id": f"i-{n}", "name": f"obj-{n}"} for n in range(count)]
    result = world.result("list_objects", {"rows": rows}, subject=Subject(scope=scope), args={"scope": scope},
                          summary={"count": count})
    [claim] = world.compose({"kind": "count", "result_refs": [result.ref]})["claims"]
    assert claim["count"] == count and claim["text"] == said


def test_a_count_of_the_values_of_one_kind_says_the_kind_and_what_was_counted(world):
    scope = {"platform": "fortigate", "kind": "interface"}
    rows = [{"item_id": f"if-{n}", "name": f"port{n}", "value": 1.0} for n in range(15)]
    result = world.result("read_metrics", {"rows": rows, "set": None}, subject=Subject(scope=scope),
                          window=world.window({"kind": "latest"}), args={"scope": scope})
    [claim] = world.compose({"kind": "count", "result_refs": [result.ref]})["claims"]
    assert claim["text"] == "15 FortiGate Interfaces with a value in the last hour (Sep 24 09:00-10:00, Europe/Prague)."


# ------------------------------------------------------------------------------------------ windows and tables


@pytest.mark.parametrize(("start", "end", "said"), [
    (1_790_163_600_000, 1_790_249_940_000, "from Sep 23 13:40 to Sep 24 13:39 (Europe/Prague)"),
    (1_790_200_000_000, 1_790_210_000_000, "from Sep 23 23:46 to Sep 24 02:33 (Europe/Prague)"),
])
def test_a_period_chosen_by_its_bounds_is_said_by_them(world, start, end, said):
    window = world.window({"kind": "explicit", "start": start, "end": end}).to_json()
    assert window_phrase(window) == said
    value = value_sentence(measure="Mounts", subject="sanadrease", window=window, mode="avg", value="3")
    assert value == f"Mounts of sanadrease {said}: average 3." and "as sent" not in value


@pytest.mark.parametrize("measure", ["Capacity free", "Bits data in"])
def test_right_now_is_said_alone_and_keeps_when_the_value_was_taken(world, measure):
    window = world.window({"kind": "latest"}).to_json()
    said = value_sentence(measure=measure, subject="compellent01", window=window, mode="last", value="1.2 TiB",
                          at=window["to"])
    assert said.startswith(f"{measure} of compellent01 right now: latest 1.2 TiB as of ")
    assert "newest sample" not in said and "(" not in said


@pytest.mark.parametrize("columns", [RELATION_COLUMNS, ANCESTRY_COLUMNS])
def test_whether_a_related_object_is_a_root_is_for_the_export_only(world, columns):
    rows = [{"item_id": f"c-{n}", "name": f"child{n}", "kind": "sensor", "depth": 1, "is_root": False}
            for n in range(2)]
    result = world.result("relations", {"rows": rows})
    held = {one["key"]: one.get("show") for one in columns_of(result.model_copy(update={"columns": columns}), rows)}
    assert held["is_root"] == "export"


# ------------------------------------------------------------------------------------------ a turn without an answer


def test_a_turn_that_ended_after_a_listing_says_what_it_read_and_offers_it(world):
    scope = {"platform": "commvault", "kind": "mediaagent"}
    world.result("list_objects", {"rows": [{"item_id": "ma-1", "name": "MA-01"}]}, subject=Subject(scope=scope),
                 args={"scope": scope}, summary={"count": 1})
    part = ended_part(world.env(), "internal_error", "no answer", failed=["R-END: no_compose"])
    assert part.claim["text"] == ("I could not answer this question: I read the list of the Commvault MediaAgents, but "
                                  "could not make an answer from it. You can ask me to show the list of the Commvault "
                                  "MediaAgents.")
    assert part.claim["verification"]["rule"] == "R-END" and not part.claim["verification"]["passed"]


def test_a_turn_that_ran_out_of_time_after_reading_a_measure_says_so_and_offers_that_read(world):
    repository = world.obj("Backup Repository 4", "rep-4")
    measure = world.measure("used", "Capacity used")
    world.result("read_metrics", {"rows": []}, window=world.window({"kind": "calendar", "calendar": "today"}),
                 subject=Subject(object_refs=[repository.ref], measure_refs=[measure.ref]),
                 args={"measure_ref": measure.ref})
    part = ended_part(world.env(), "timeout", "the turn ran out of time", failed=["R-END: timeout"])
    assert part.claim["text"] == ("I could not answer this question: I read Capacity used of Backup Repository 4 today "
                                  "so far, but there was not enough time to finish the answer. You can ask me to show "
                                  "Capacity used of Backup Repository 4 today so far.")


def test_a_turn_whose_reads_were_all_refused_says_what_stopped_them_and_what_to_ask(world):
    world.refusals.append(SeenRefusal.of("list_objects", "unknown_scope_value", "platform 'os_agent' is not a "
                                                                              "platform NG lists"))
    part = ended_part(world.env(), "malformed_request", "the model's drafts did not match twice",
                      failed=["R-END: invalid"])
    text = part.claim["text"]
    assert text.startswith("I could not answer this question: ")
    assert text.endswith("You can ask again and name the object, the measure or the period you mean.")
    assert "os_agent" not in text and not any(word in text for word in INTERNAL)


# ------------------------------------------------------------------------------------------ what a span of events says


def _last_hour(world, label: str):
    now = world.clock()
    return Window(kind="latest", label=label, from_=now - 3_600_000, to=now, timezone=world.ctx.timezone)


@pytest.mark.parametrize(("tool", "label", "rows", "said"), [
    ("logs", LOGS_LATEST_LABEL, [{"time": 1, "message": "link down"}] * 4, "4 log lines in the last hour ("),
    ("alert_events", "right now", [{"item_id": "rep-1", "name": "rep01", "level": "warning"}] * 3,
     "3 alert events (on 1 object) in the last hour ("),
])
def test_a_count_of_what_happened_right_now_says_the_span_it_read(world, tool, label, rows, said):
    result = world.result(tool, {"rows": rows}, window=_last_hour(world, label))
    [claim] = world.compose({"kind": "count", "result_refs": [result.ref]})["claims"]
    assert claim["text"].startswith(said) and claim["text"].endswith("Europe/Prague).")
    assert "right now" not in claim["text"]


@pytest.mark.parametrize(("over_span", "said"), [
    (True, 'None of the 12 log lines matched "level is error", in the last hour ('),
    (False, 'None of the 12 log lines matched "level is error", right now.'),
])
def test_none_passed_says_right_now_as_a_span_only_over_what_happened(world, over_span, said):
    window = _last_hour(world, "right now").to_json()
    text = none_passed_sentence(set_size=12, noun="log lines", by="level is error", window=window,
                                over_span=over_span)
    assert text.startswith(said)


def test_what_was_read_over_right_now_is_said_as_its_span_and_a_value_keeps_right_now(world):
    host, measure = world.obj("app01", "h-1"), world.measure("used", "Capacity used")
    logs = world.result("logs", {"rows": []}, window=_last_hour(world, LOGS_LATEST_LABEL),
                        subject=Subject(object_refs=[host.ref]))
    value = world.result("read_metrics", {"rows": []}, window=_last_hour(world, "right now"),
                         subject=Subject(object_refs=[host.ref], measure_refs=[measure.ref]),
                         args={"measure_ref": measure.ref})
    exc = Failed("R-PRESENT", "malformed_request", "no row", missing="it holds no line for the question")
    said = [failed_part(world.env(), {"kind": "count", "result_refs": [one.ref]}, exc, []).claim["text"]
            for one in (logs, value)]
    assert "I read the log lines of app01 in the last hour (" in said[0] and "right now" not in said[0]
    assert "I read Capacity used of app01 right now, but" in said[1]


@pytest.mark.parametrize(("tool", "window", "read"), [
    ("alert_events", {"kind": "rolling", "rolling": "lastWeek"}, "the alert history of rep01 and rep02"),
    ("alerts_active", None, "the active alerts of rep01 and rep02"),
])
def test_what_was_read_of_alerts_is_a_noun_that_takes_of(world, tool, window, read):
    held = [world.obj(name, item) for name, item in (("rep01", "rep-1"), ("rep02", "rep-2"))]
    world.result(tool, {"rows": []}, window=world.window(window) if window else None,
                 subject=Subject(object_refs=[one.ref for one in held]))
    text = ended_part(world.env(), "internal_error", "no answer", failed=["R-END: no_compose"]).claim["text"]
    assert f"I read {read}" in text and f"You can ask me to show {read}" in text
    # a window label is read after 'in', like every other window
    assert not any(word in text for word in ("recorded of", "now of", "rep02 the last"))
