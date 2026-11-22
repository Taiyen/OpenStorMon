"""Refusal wording and when a claim is marked "found but not answered"; when one candidate needs no question; a
refusal beside a question keeps or replaces it; and a failed meaning-check gets one retry. Every name, id and number
is a placeholder."""

from __future__ import annotations

import json
import logging
from typing import Any

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.compose import ComposeEnv, SeenRefusal, build_message, compose_answer, partial_badges
from pyxbotagent.compose.review import FIX_MESSAGE
from pyxbotagent.core import schemas
from pyxbotagent.core.refs import ObjectRef, Origin, Parent
from pyxbotagent.agent.runner import NOT_RUN
from pyxbotagent.testing import StaticCatalog

TODAY = {"kind": "calendar", "calendar": "today"}
NG_FAILED = ("XorMon closed the connection without answering on exporter/timeseries/aggregate, also when asked a second "
             "time. Nothing was read: this is XorMon failing on the request, not an empty answer.")
BADGE = "was found but not answered"


class Answer:
    """Refs the conversation holds and the refusals this turn's tools gave, and the composer over them."""

    def __init__(self, store, ctx, clock) -> None:
        self.store, self.ctx, self.clock = store, ctx, clock
        self.refusals: list[SeenRefusal] = []

    def obj(self, name: str, item_id: str, *, kind: str = "vm", status: str = "determined", found: int = 1,
            parent: str | None = None, turn: int = 1, phrase: str | None = "same") -> ObjectRef:
        made = ObjectRef(ref=self.store.allocate_ref(self.ctx, "o"), item_id=item_id, platform="vmware", kind=kind,
                         name=name, parent=Parent(item_id=f"p-{parent}", name=parent) if parent else None,
                         verified_by="search", verified_at=self.clock(), status=status, candidates_found=found,
                         origin=Origin(turn_seq=turn, how="named", phrase=name if phrase == "same" else phrase))
        self.store.put_object_ref(self.ctx, made)
        return made

    def compose(self, *drafts: dict[str, Any], turn: int = 1) -> tuple[dict[str, Any], Any]:
        env = ComposeEnv(ctx=self.ctx, store=self.store, ng=None, clock=self.clock, turn_seq=turn,
                         catalog=StaticCatalog(), refusals=list(self.refusals))
        composed = compose_answer(list(drafts), env)
        message = build_message(composed, thread_id=self.ctx.thread_id, turn_seq=turn, created_at=self.clock(),
                                trace=[], usage=None, turn_ms=0,
                                extra_badges=partial_badges(composed, self.store, self.ctx, turn))
        problems = schemas.errors(message, "message")
        assert not problems, problems
        return message, composed


@pytest.fixture
def answer(store, ctx, clock) -> Answer:
    return Answer(store, ctx, clock)


def _unavailable(code: str, *refs: str) -> dict[str, Any]:
    draft: dict[str, Any] = {"kind": "unavailable", "result_refs": [], "unavailable_reason": code}
    if refs:
        draft["subject"] = {"object_refs": list(refs), "selection_ref": None}
    return draft


def _question(*refs: str) -> dict[str, Any]:
    return {"kind": "question", "result_refs": [], "question": {
        "text": "", "why": "ambiguous_object", "allow_free_text": True,
        "options": [{"object_ref": ref} for ref in refs]}}


def _badges(message: dict[str, Any]) -> list[str]:
    return [badge["text"] for block in message["blocks"] for badge in block["badges"]]


def test_ng_failing_on_a_read_is_said_as_that_and_what_ng_did_goes_to_the_log(answer, caplog):
    answer.refusals.append(SeenRefusal(tool="read_metrics", code="ng_error", message=NG_FAILED))
    with caplog.at_level(logging.INFO, logger="pyxbotagent.compose"):
        message, _ = answer.compose(_unavailable("ng_error"))
    [claim] = message["claims"]
    assert claim["text"] == "I could not answer this question: XorMon did not answer this read."
    assert "exporter" not in json.dumps(message["blocks"])
    assert any("exporter/timeseries/aggregate" in record.getMessage() for record in caplog.records)


def test_a_tools_sentence_written_for_the_person_is_said_as_it_stands(answer):
    answer.refusals.append(SeenRefusal(tool="search_objects", code="unknown_item",
                                       message="No object named sol11 in this installation."))
    message, _ = answer.compose(_unavailable("unknown_item"))
    assert message["claims"][0]["text"] == "I could not answer this question: no object named sol11 in this " \
                                           "installation."


def test_out_of_scope_is_never_said_after_the_reads_were_refused(answer):
    # the model tried to compare two weeks, its reads were refused, and it gave up saying "unsupported"
    for code in ("period_mismatch", "malformed_request", "malformed_request"):
        answer.refusals.append(SeenRefusal(tool="read_metrics", code=code, message="refused"))
    message, _ = answer.compose(_unavailable("unsupported"))
    [claim] = message["claims"]
    assert claim["text"] == "I could not answer this question: I could not make the reads this question needs."
    assert "changes nothing" not in claim["text"] and "outside" not in claim["text"]


def test_changes_nothing_is_said_only_to_a_request_to_change_something(answer):
    outside, _ = answer.compose(_unavailable("unsupported"))
    assert outside["claims"][0]["text"] == ("I could not answer this question: this is outside what I can answer "
                                            "from XorMon's monitoring data and configuration.")
    change, _ = answer.compose(_unavailable("change_requested"))
    [claim] = change["claims"]
    assert claim["verification"]["passed"] and claim["reason_code"] == "unsupported"
    assert claim["text"] == ("I could not answer this question: I only read XorMon's monitoring data and configuration "
                             "and change nothing.")


def test_a_reason_no_tool_gave_is_never_said_as_a_code(answer):
    message, _ = answer.compose(_unavailable("the XorMon was sad"), _unavailable("no_access"))
    for claim in message["claims"]:
        assert not claim["verification"]["passed"]
        assert "code" not in claim["text"] and "the XorMon was sad" not in claim["text"]
        assert claim["text"] == "I could not answer this question: I could not put the answer together."


def test_a_turn_that_asks_marks_nothing_as_not_answered(answer):
    first = answer.obj("vm11-1", "vm-111", status="candidate", found=2, parent="cloud1", turn=2)
    second = answer.obj("vm11-1", "inst-111", kind="instance", status="candidate", found=2, parent="cloud2",
                        turn=2)
    answer.obj("hvehost7", "hv-7", kind="host", turn=2)
    message, _ = answer.compose(_question(first.ref, second.ref), turn=2)
    assert [claim["kind"] for claim in message["claims"]] == ["question"]
    assert not any(BADGE in badge for badge in _badges(message))


def test_a_final_answer_still_marks_an_object_named_and_not_answered(answer):
    first = answer.obj("vm11-1", "vm-111", turn=2)
    answer.obj("hvehost7", "hv-7", kind="host", turn=2)
    answer.refusals.append(SeenRefusal.of("advisor", "unsupported", "XorMon's advisor gives no advice for vm11-1 here.",
                                          refs=[first.ref]))
    message, _ = answer.compose(_unavailable("unsupported", first.ref), turn=2)
    assert "hvehost7 was found but not answered" in _badges(message)


VM_ID = "vm-6006"


def test_a_question_with_one_object_to_choose_is_decided_not_asked(answer, store, ctx):
    vm = answer.obj("app-006", VM_ID, status="candidate", found=2, parent="DB-Tier")
    view = answer.obj("app-006", f"esx6_vm_{VM_ID}", kind="esxi_vm", status="candidate", found=2, parent="esxi-06")
    message, composed = answer.compose(_question(vm.ref, view.ref))
    [claim] = message["claims"]
    assert claim["kind"] == "unavailable" and not composed.questions
    assert claim["text"] == "I could not answer this question: only app-006 matches these words, and its answer " \
                            "was not read."
    assert "internal error" not in claim["text"]
    assert store.get_object_ref(ctx, vm.ref).status == "determined"


def test_two_objects_of_one_name_are_still_asked_about(answer):
    first = answer.obj("db01", "vm-db01-a", status="candidate", found=2, parent="cluster-a")
    second = answer.obj("db01", "vm-db01-b", status="candidate", found=2, parent="host-b")
    message, composed = answer.compose(_question(first.ref, second.ref))
    assert [claim["kind"] for claim in message["claims"]] == ["question"] and composed.questions


def test_a_leftover_candidate_is_never_decided_in_place_of_the_one_the_person_picked(answer, store, ctx):
    answer.obj("db01", "vm-db01-a", status="confirmed", found=2, parent="cluster-a")
    leftover = answer.obj("db01", "vm-db01-b", status="candidate", found=2, parent="host-b")
    message, _ = answer.compose(_question(leftover.ref))
    [claim] = message["claims"]
    assert claim["kind"] == "unavailable" and "only db01 matches" not in claim["text"]
    assert store.get_object_ref(ctx, leftover.ref).status == "candidate"


REFUSED = ("XorMon's advisor gives right-sizing advice only for objects of kind vm, server, node or pool; "
           "esx-01.lab.example is of kind esxi (vmware), which it does not cover.")


def _hosts(answer: Answer) -> list[ObjectRef]:
    hosts = [answer.obj("esx-01.lab.example", f"host-{side}", kind="esxi", status="candidate", found=3,
                        parent=f"DC-{side}") for side in ("east", "west", "north")]
    answer.refusals.append(SeenRefusal.of("advisor", "unsupported", REFUSED, refs=[one.ref for one in hosts],
                                          detail={"not_covered": [{"platform": "vmware", "kind": "esxi"}]}))
    return hosts


def test_a_refusal_passed_on_beside_a_question_leaves_the_question_for_the_other_part(answer):
    hosts = _hosts(answer)
    message, composed = answer.compose(_unavailable("unsupported", *[one.ref for one in hosts]),
                                       _question(*[one.ref for one in hosts]))
    assert [claim["kind"] for claim in message["claims"]] == ["unavailable", "question"] and composed.questions
    assert REFUSED.split(";")[0].lower()[:30] in message["claims"][0]["text"].lower()


def test_a_question_the_refusal_makes_pointless_is_replaced_by_it(answer):
    hosts = _hosts(answer)
    message, composed = answer.compose(_question(*[one.ref for one in hosts]))
    assert [claim["kind"] for claim in message["claims"]] == ["unavailable"] and not composed.questions


def _value(obj: str, result: str, measure: str) -> dict[str, Any]:
    return {"kind": "value", "subject": {"object_refs": [obj], "selection_ref": None}, "result_refs": [result],
            "measure_ref": measure, "row": {"object_ref": obj}}


def _compose(*drafts: dict[str, Any]) -> dict[str, Any]:
    return tool_calls(("compose_answer", {"claims": list(drafts)}))


def _tool_answers(request: dict[str, Any]) -> dict[str, str]:
    return {one["tool_call_id"]: str(one["content"]) for one in request["messages"] if one["role"] == "tool"}


def test_a_failed_check_of_meaning_goes_back_to_the_model_once_and_its_new_drafts_are_the_answer(turn, store, ctx,
                                                                                                kit):
    measure = kit.seed_cpu(store, ctx)
    message, model = turn("CPU of app01 today?", [
        tool_calls(("search_objects", {"query": "app01"})),
        tool_calls(("read_metrics", {"subject": {"object_ref": "o_1"}, "measure_ref": measure, "period": TODAY})),
        # one period read, a comparison drafted: one side only
        _compose({"kind": "comparison", "result_refs": ["r_1"], "row": {"object_ref": "o_1"}}),
        _compose(_value("o_1", "r_1", measure)),
    ])
    assert [claim["kind"] for claim in message["claims"]] == ["value"]
    assert message["claims"][0]["verification"]["passed"] and message["claims"][0]["value"]["number"] == 25.0
    told = _tool_answers(model.requests[3])["call_1"]
    assert "R-COMPARABLE" in told and FIX_MESSAGE[:40] in told
    assert any("put its drafts right" in step["summary"] for step in message["trace"])


def test_a_failure_that_is_a_fact_of_the_data_is_the_answer_at_once(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    message, model = turn("CPU of web01 today?", [
        tool_calls(("search_objects", {"query": "web01"})),
        tool_calls(("read_metrics", {"subject": {"object_ref": "o_1"}, "measure_ref": measure, "period": TODAY})),
        _compose(_value("o_1", "r_1", measure)),
    ])
    assert len(model.requests) == 3
    [claim] = message["claims"]
    assert claim["kind"] == "unavailable" and claim["verification"]["failed"][0].startswith("R-PRESENT")
    assert claim["text"].endswith("but XorMon returned no value for web01 in it; a missing sample is not zero.")


def test_a_call_made_beside_compose_answer_is_answered_as_not_run(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    message, model = turn("CPU of app01 today?", [
        tool_calls(("search_objects", {"query": "app01"})),
        tool_calls(("read_metrics", {"subject": {"object_ref": "o_1"}, "measure_ref": measure, "period": TODAY})),
        tool_calls(("compose_answer", {"claims": [{"kind": "ranking", "result_refs": ["r_1"]}]}),
                   ("search_objects", {"query": "app02"})),
        _compose(_value("o_1", "r_1", measure)),
    ])
    answers = _tool_answers(model.requests[3])
    assert "R-ORDER" in answers["call_1"] and NOT_RUN in answers["call_2"]
    assert [claim["kind"] for claim in message["claims"]] == ["value"]
