from __future__ import annotations

import json
import logging
from typing import Any

import pytest

from pyxbotagent.compose import ComposeEnv, SeenRefusal, build_message, compose_answer, measure_name
from pyxbotagent.compose.base import Composed, unavailable_part
from pyxbotagent.compose.plain import UNSAID, program_words
from pyxbotagent.core import schemas
from pyxbotagent.core.envelope import EMPTY_MEANINGS
from pyxbotagent.core.model import Grain
from pyxbotagent.core.parts import EmptyMeaning
from pyxbotagent.core.period import window_of
from pyxbotagent.core.refs import (Freshness, MeasureOrigin, MeasureRef, ObjectRef, Origin, Parent, Recipe, Result,
                             Subject, pending_data)
from pyxbotagent.testing import StaticCatalog

TODAY = {"kind": "calendar", "calendar": "today"}
NEVER_SAID = ("does not back", "cannot be compared", "was not empty", "draft", "row_b", "R-", "r_", "missing_ids",
              "refusal code", "topology_path")


class World:
    def __init__(self, store, ctx, clock) -> None:
        self.store, self.ctx, self.clock = store, ctx, clock
        self.fresh: set[str] = set()
        self.refusals: list[SeenRefusal] = []

    def obj(self, name: str, item_id: str, *, kind: str = "vm", status: str = "determined",
            parent: str | None = None) -> ObjectRef:
        made = ObjectRef(ref=self.store.allocate_ref(self.ctx, "o"), item_id=item_id, platform="vmware", kind=kind,
                         name=name, parent=Parent(item_id=f"p-{parent}", name=parent) if parent else None,
                         verified_by="search", verified_at=self.clock(), status=status, candidates_found=1,
                         origin=Origin(turn_seq=1, how="named", phrase=name))
        self.store.put_object_ref(self.ctx, made)
        return made

    def measure(self) -> MeasureRef:
        made = MeasureRef(ref=self.store.allocate_ref(self.ctx, "m"), measure_kind="metric",
                          grain=Grain(platform="vmware", kind="vm"), key="cpu_usage_proc", unit="%", label="Usage",
                          source="ng-metadata", origin=MeasureOrigin(turn_seq=1, how="capabilities"))
        self.store.put_measure_ref(self.ctx, made)
        return made

    def result(self, tool: str, data: Any, *, args: dict[str, Any] | None = None, window: Any = None,
               subject: Subject | None = None, empty: EmptyMeaning | None = None, missing: list[str] | None = None,
               shape: str = "rows", complete: bool = True) -> Result:
        now = self.clock()
        made = Result(ref=self.store.allocate_ref(self.ctx, "r"), tool=tool,
                      recipe=Recipe(tool=tool, args=dict(args or {}), window=window), subject=subject or Subject(),
                      shape=shape, window=window, values_mode="avg" if tool == "read_metrics" else None, empty=empty,
                      missing_ids=list(missing or []), complete=complete, freshness=Freshness(read_at=now),
                      data=pending_data(now), created_at=now)
        kept = self.store.put_result(self.ctx, made, data)
        self.fresh.add(kept.ref)
        return kept

    def env(self) -> ComposeEnv:
        return ComposeEnv(ctx=self.ctx, store=self.store, ng=None, clock=self.clock, turn_seq=1,
                          catalog=StaticCatalog(), fresh_results=set(self.fresh), refusals=list(self.refusals))

    def message(self, composed: Composed, known: list[str] | None = None) -> dict[str, Any]:
        message = build_message(composed, thread_id=self.ctx.thread_id, turn_seq=1, created_at=self.clock(),
                                trace=[], usage=None, turn_ms=0, known=known or [])
        problems = schemas.errors(message, "message")
        assert not problems, problems
        return message

    def compose(self, *drafts: dict[str, Any]) -> dict[str, Any]:
        return self.message(compose_answer(list(drafts), self.env()))


@pytest.fixture
def world(store, ctx, clock) -> World:
    return World(store, ctx, clock)


def _said(message: dict[str, Any]) -> str:
    return " ".join([one["text"] for one in message["claims"]] + [block["fallback_text"] for block in message["blocks"]]
                    + [badge["text"] for block in message["blocks"] for badge in block["badges"]])


def test_no_value_for_the_objects_asked_is_said_with_their_names_the_measure_and_the_period(world):
    vm, host = world.obj("vm11-1", "vm-11"), world.obj("hvehost7", "hv-7", kind="host")
    cpu = world.measure()
    window = window_of(TODAY, timezone=world.ctx.timezone, now_ms=world.clock())
    statement, does_not_mean = EMPTY_MEANINGS["read_metrics/objects"]
    result = world.result("read_metrics", {"rows": [], "set": None, "windows": [window.to_json()]},
                          args={"subject": {"object_refs": [vm.ref, host.ref]}, "measure_ref": cpu.ref},
                          window=window, subject=Subject(object_refs=[vm.ref, host.ref], measure_refs=[cpu.ref]),
                          empty=EmptyMeaning(statement=statement, does_not_mean=list(does_not_mean)),
                          missing=[vm.item_id, host.item_id])
    message = world.compose({"kind": "absence", "result_refs": [result.ref]})
    [claim] = message["claims"]
    assert claim["kind"] == "absence" and claim["verification"]["passed"], claim
    assert claim["text"].startswith(f"XorMon has no value of {measure_name(cpu)} for vm11-1 and hvehost7 today so far (")
    assert claim["statement"] == statement  # kept for the assistant, never read by the person
    assert not any(word in _said(message) for word in NEVER_SAID)


def test_a_read_the_tool_narrowed_to_a_level_says_the_level_in_the_persons_words(world):
    app = world.obj("NIMBLE-01", "st-1", kind="storage")
    narrowed = ("No alert events of level critical were recorded for this scope in this window; other levels were "
                "not asked.")
    window = window_of(TODAY, timezone=world.ctx.timezone, now_ms=world.clock())
    result = world.result("alert_events", {"rows": [], "events": [], "count": 0},
                          args={"subject": {"object_ref": app.ref}, "level": "critical"}, window=window,
                          subject=Subject(object_refs=[app.ref]),
                          empty=EmptyMeaning(statement=narrowed, does_not_mean=["healthy"]))
    [claim] = world.compose({"kind": "absence", "result_refs": [result.ref],
                             "subject": {"object_refs": [app.ref]}})["claims"]
    # "nothing critical" is not "nothing": the level the read was narrowed to is never dropped
    assert claim["text"].startswith("No alert from XorMon rules of level critical was recorded for NIMBLE-01 today so far (")
    assert "scope" not in claim["text"] and "window" not in claim["text"]


def test_no_failed_check_is_said_in_the_words_of_the_check(world):
    app = world.obj("app01", "vm-app01")
    cpu = world.measure()
    window = window_of(TODAY, timezone=world.ctx.timezone, now_ms=world.clock())
    metrics = world.result("read_metrics", {"rows": [{"item_id": app.item_id, "object_ref": app.ref, "name": "app01",
                                                      "unit": "%", "value": 25.0}], "set": None,
                                            "windows": [window.to_json()]},
                           args={"subject": {"object_ref": app.ref}, "measure_ref": cpu.ref}, window=window,
                           subject=Subject(object_refs=[app.ref], measure_refs=[cpu.ref]))
    advice = world.result("advisor", {"rows": []})
    message = world.compose(
        {"kind": "value", "result_refs": [advice.ref], "row": {"position": 0}},              # not a measured read
        {"kind": "comparison", "result_refs": [metrics.ref], "row": {"object_ref": app.ref}},  # one side only
        {"kind": "absence", "result_refs": [metrics.ref]},                                    # not empty
        {"kind": "ranking", "result_refs": [metrics.ref]},                                    # not ranked
        {"kind": "unavailable", "result_refs": [], "unavailable_reason": "the XorMon was sad"})   # no such reason
    assert all(claim["kind"] == "unavailable" and not claim["verification"]["passed"] for claim in message["claims"])
    said = _said(message)
    assert not any(word in said for word in NEVER_SAID), said
    assert "I read CPU usage of app01 today so far" in said and "I read the sizing advice" in said


def test_a_text_that_names_program_words_is_not_shown_and_is_logged(world, caplog):
    env = world.env()
    leaks = ["No value was returned for the objects in missing_ids in this window.", "It rests on o_12 and r_7.",
             "the check R-SOURCE failed", "the object 6947625b-1111-2222-3333-444455556666 is gone",
             'Schedule: {"freq": "daily"}', "SIM - vmware → topology_path → Production"]
    parts = [unavailable_part(env, "unsupported", "reason", said=leak) for leak in leaks]
    parts[0].badges.append({"kind": "note", "text": "read for o_12"})
    with caplog.at_level(logging.ERROR, logger="pyxbotagent.compose"):
        message = world.message(Composed(parts=parts))
    assert [claim["text"] for claim in message["claims"]] == [UNSAID] * len(leaks)
    assert all(badge["text"] != "read for o_12" for block in message["blocks"] for badge in block["badges"])
    assert sum("program words" in record.getMessage() for record in caplog.records) >= len(leaks)


def test_a_leak_in_one_sentence_never_takes_the_other_sentences_of_its_block_with_it(world):
    env = world.env()
    clean = unavailable_part(env, "unsupported", "reason", said="this is outside what I can answer")
    leaking = unavailable_part(env, "ng_error", "reason", said="XorMon answered on o_12")
    message = world.message(Composed(parts=[clean, leaking]))
    [block] = message["blocks"]
    assert block["config"]["markdown"] == ("I could not answer this question: this is outside what I can answer."
                                           f"\n\n{UNSAID}")


def test_values_ng_gave_and_names_of_held_objects_pass_the_gate_untouched(world):
    world.obj("db_prod_01", "vm-db")
    env = world.env()
    said = ("db_prod_01 Power state: powered_on, port WWN 500014402347da9a, pool thin_provisioned_02 (as read "
            "Sep 24 10:00)")
    message = world.message(Composed(parts=[unavailable_part(env, "unsupported", "reason", said=said)]),
                            known=["db_prod_01"])
    assert message["claims"][0]["text"] == f"I could not answer this question: {said}."
    assert program_words(said, ["db_prod_01"]) == []


def test_the_steps_of_a_path_carry_no_program_word(world):
    cluster = world.obj("SIM - vmware", "vc-1", kind="vcenter")
    path = [{"name": "Production", "kind": "cluster"}, {"name": "lnx-app-073", "kind": "vm"}]
    result = world.result("topology", {"rows": [{"item_id": "vol-1", "name": "Unknown volume", "kind": "volume",
                                                 "path": path}]},
                          args={"subject": {"object_ref": cluster.ref}, "type": "vm-storage"}, shape="relations",
                          subject=Subject(object_refs=[cluster.ref]))
    message = world.compose({"kind": "relation", "result_refs": [result.ref], "row": {"position": 0}})
    [claim] = message["claims"]
    # a map gives no relation claims, so this draft fails at its source
    assert claim["kind"] == "unavailable" and not claim["verification"]["passed"], claim
    assert claim["verification"]["failed"][0].startswith("R-SOURCE")
    assert "topology_path" not in json.dumps(message["blocks"]) and "topology_path" not in claim["text"]


#: Words written for the assistant or the code that a person template never says.
TEMPLATE_NEVER_SAYS = ("scope", "window", "claim", "verified", "firing", "binned", "as sent", "gives it", "missing_ids",
                       "right-sizing", "cannot be told", "this set", "this request")


def _person_templates() -> list[str]:
    from pyxbotagent.compose import base, sentences
    from pyxbotagent.core import period
    from pyxbotagent.tools import about

    said = [*sentences.QUESTION_TEMPLATES.values(), *sentences.RELATION_TEMPLATES.values(),
            *(form for pair in sentences.NOTHING_TEMPLATES.values() for form in pair if form),
            *(words for lead, phrases in sentences.NARROWED_NOTHING.values() for words in (lead, *phrases.values())),
            *sentences.ARG_WORDS.values(), sentences.NARROWED_BY_OTHER, sentences.MODEL_ENDED, sentences.NO_HISTORY,
            sentences.ENDED_READ, sentences.ENDED_NO_ANSWER, sentences.ENDED_TIMEOUT, sentences.ASK_AGAIN,
            *base.RULE_WORDS.values(), *base.MISSING_WORDS.values(), *base.CODE_WORDS.values(),
            *base.READ_WORDS.values(),
            *period.CALENDAR_LABELS.values(), *period.ROLLING_LABELS.values(), period.EXPLICIT_LABEL,
            period.LATEST_LABEL]
    for kind in about.QUESTION_KINDS:
        said += [kind.says, *(words for _tool, words in kind.parts)]
    return said


def _placeholders_out(text: str) -> str:
    out, depth = [], 0
    for char in text:
        depth += char == "{"
        if not depth:
            out.append(char)
        depth -= char == "}" and depth > 0
    return "".join(out).casefold()


def test_no_person_template_says_what_only_the_assistant_reads():
    said = _person_templates()
    assert len(said) > 150
    found = [(word, text) for text in said for word in TEMPLATE_NEVER_SAYS if word in _placeholders_out(text)]
    assert not found, found


@pytest.mark.parametrize("text", ["Nothing is firing now for {subject}.", "XorMon returned no sample of {measure}, so "
                                  "nothing was binned.", "no verified answer could be put together",
                                  "start and end as sent"])
def test_counterexample_the_words_the_lint_stops_are_caught(text):
    assert any(word in _placeholders_out(text) for word in TEMPLATE_NEVER_SAYS)
