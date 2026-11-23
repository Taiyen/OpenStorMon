"""The core's models dump documents their JSON Schemas accept, and the schema set itself loads and resolves."""

from __future__ import annotations

import json

import pytest
from jsonschema import Draft202012Validator

from pyxbotagent.core import schemas
from pyxbotagent.core.ask import AskError, PageContext
from pyxbotagent.core.context import Client, request_digest
from pyxbotagent.core.envelope import MeasureRefOut, RefsOut, ToolAnswer, finish
from pyxbotagent.core.model import ErrorBody, Grain
from pyxbotagent.core.period import CalendarPeriod, window_of
from pyxbotagent.core.refs import (Column, Freshness, GrainCount, MeasureOrigin, MeasureRef, ObjectRef, Order, Origin,
                             Parent, Recipe, Result, Selection, SelectionOrigin, Subject, SummaryMeasure,
                             data_state_of)
from pyxbotagent.core.threads import (MessageRecord, NgCall, QuestionRecord, Thread, ToolCall, ToolCallRecord, ToolContext,
                                Turn)
from pyxbotagent.testing import SAMPLE_MCP_CONTEXT_ID, SAMPLE_NOW_MS, SAMPLE_THREAD_ID, ask_request, chat_context, credentials

NOW = SAMPLE_NOW_MS
PRAGUE = "Europe/Prague"


def _object_ref() -> ObjectRef:
    return ObjectRef(ref="o_1", item_id="abc-123", class_="virtualization", platform="vmware", kind="vm",
                     name="app01", parent=Parent(item_id="cl-1", name="cluster-a", kind="cluster"),
                     verified_by="search", verified_at=NOW, status="determined", candidates_found=1,
                     origin=Origin(turn_seq=1, how="named", phrase="app01"))


def _window():
    return window_of({"kind": "calendar", "calendar": "today"}, timezone=PRAGUE, now_ms=NOW)


def test_the_schema_set_loads_and_resolves():
    docs = schemas.documents()
    assert len(docs) >= 21
    assert all(doc_id.startswith(schemas.URN_PREFIX) for doc_id in docs)
    # tool count isn't hardcoded here (see test_every_tool_is_signed)
    assert len(set(schemas.tool_names())) == len(schemas.tool_names()) > 0
    assert schemas.input_defaults("search_objects") == {"limit": 10, "include_capabilities": False, "name_op": "eq"}


@pytest.mark.parametrize("document, ref", [
    (lambda: chat_context().to_json(), "call-context"),
    (lambda: credentials().to_json(), "credentials"),
    (lambda: ask_request(page_context=PageContext(item_id="abc-123", class_="virtualization")).to_json(),
     "ask-request"),
    (lambda: AskError(error=ErrorBody(code="context_expired", message="expired")).to_json(),
     "ask-request#/$defs/AskError"),
    (lambda: _object_ref().to_json(), "object-ref"),
    (lambda: _object_ref().summary(measures=[SummaryMeasure(ref="m_1", label="CPU", unit="%")]).to_json(),
     "object-ref#/$defs/ObjectRefSummary"),
    (lambda: MeasureRef(ref="m_1", measure_kind="metric", grain=Grain(class_="virtualization", platform="vmware",
                                                                      kind="vm"),
                        key="cpu_util", unit="%", label="CPU", direction="higher_is_worse", source="ng-metadata",
                        origin=MeasureOrigin(turn_seq=1, phrase="CPU", how="capabilities")).to_json(),
     "measure-ref"),
    (lambda: Selection(ref="s_1", recipe=Recipe(tool="list_objects", args={"scope": {"kind": "vm"}}),
                       item_ids=["a", "b"],
                       grains=[GrainCount(class_="virtualization", platform="vmware", kind="vm", count=2)],
                       order=Order(by="name", direction="asc", label="by name"), complete=True, total_count=2,
                       origin=SelectionOrigin(turn_seq=1, phrase="all VMs", operation="tool"),
                       created_at=NOW).to_json(), "selection"),
    (lambda: Result(ref="r_1", tool="read_metrics",
                    recipe=Recipe(tool="read_metrics", args={"measure_ref": "m_1"}, window=_window(),
                                  period_asked=CalendarPeriod(kind="calendar", calendar="today")),
                    subject=Subject(object_refs=["o_1"], measure_refs=["m_1"]), shape="rows",
                    columns=[Column(key="value", label="CPU", unit="%", kind="number")], row_count=1,
                    summary={"avg": 25.0}, window=_window(), values_mode="avg", complete=True,
                    freshness=Freshness(read_at=NOW, latest_sample_at=NOW - 60_000),
                    data=data_state_of([{"item_id": "abc-123", "value": 25.0}], now_ms=NOW, hours=24),
                    created_at=NOW).to_json(), "result"),
    (lambda: Thread(thread_id=SAMPLE_THREAD_ID, installation_id="lab-test", user_id=7, created_at=NOW,
                    last_activity_at=NOW).to_json(), "turn#/$defs/Thread"),
    (lambda: Turn(thread_id=SAMPLE_THREAD_ID, seq=1, state="running", turn_token="t-1",
                  request_sha256=request_digest("hi", None), channel="chat", started_at=NOW, heartbeat_at=NOW,
                  last_seq_at_start=0).to_json(), "turn#/$defs/Turn"),
    (lambda: ToolContext(context_id=SAMPLE_MCP_CONTEXT_ID, installation_id="lab-test", user_id=7,
                         api_key_digest="ab" * 16, implicit=False, client=Client(kind="mcp-client"),
                         created_at=NOW, last_activity_at=NOW, expires_at=NOW + 3_600_000).to_json(), "mcp-context"),
    (lambda: ToolCallRecord(**ToolCall(turn_seq=1, step=1, tool="search_objects", args={"query": "app01"}, ok=True,
                                       refs_out=["o_1"], ng_calls=[NgCall(method="GET", path="architecture/search",
                                                                          status=200, ms=12, bytes=345)],
                                       answer_bytes=900, ms=15, at=NOW).model_dump(),
                            owner_id=SAMPLE_THREAD_ID, call_seq=1).to_json(), "storage#/$defs/tool_calls"),
    (lambda: MessageRecord(message_id="0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b", thread_id=SAMPLE_THREAD_ID, seq=1,
                           role="user", text="CPU of app01 today?", created_at=NOW).to_json(),
     "storage#/$defs/messages"),
])
def test_models_dump_what_the_schemas_accept(document, ref):
    schemas.validate(document(), ref)


def test_a_question_row_carries_a_claim_the_schema_accepts():
    claim = {
        "id": "c_1", "kind": "question", "turn_seq": 1, "text": "Which app01 did you mean?",
        "subject": {"object_refs": [], "selection_ref": None, "subject_count_found": 2},
        "source": {"result_refs": [], "tool": "search_objects", "rows_used": None, "reloaded": False,
                   "derived": None},
        "measure_ref": None, "window": None, "values_mode": None,
        "verification": {"rule": "R-OPTIONS-FROM-RESULTS", "checks": [], "failed": [], "passed": True},
        "question_id": "q_1", "question": "Which app01 did you mean?",
        "options": [{"id": "1", "label": "app01 · vm · vmware", "object_ref": "o_1", "selection_ref": None,
                     "value": None}],
        "why": "ambiguous_object", "allow_free_text": True,
    }
    row = QuestionRecord(owner_id=SAMPLE_THREAD_ID, question_id="q_1", turn_seq=1, claim=claim)
    schemas.validate(row.to_json(), "storage#/$defs/questions")


def test_a_tool_answer_with_refs_validates():
    answer = finish(ToolAnswer(tool="search_objects", refs_out=RefsOut(
        object_refs=[_object_ref().summary(platform_name="VMware")],
        measure_refs=[MeasureRefOut(ref="m_1", label="CPU", unit="%", key="cpu_util", measure_kind="metric")]),
        window=_window(), notes=["one of 1 found"]))
    schemas.validate(answer.to_json(), "tool-envelope#/$defs/ToolAnswer")


def test_a_wrong_document_is_refused_with_its_reasons():
    broken = chat_context().to_json()
    broken["channel"] = "fax"
    del broken["timezone"]
    with pytest.raises(schemas.SchemaError) as refused:
        schemas.validate(broken, "call-context")
    assert len(refused.value.errors) >= 2


def test_a_tool_input_inlines_into_one_self_contained_schema():
    inlined = schemas.inline(schemas.tool_input_ref("read_metrics"))
    assert "$ref" not in json.dumps(inlined)
    check = Draft202012Validator(inlined)
    good = {"subject": {"object_ref": "o_1"}, "measure_ref": "m_1", "period": {"kind": "calendar",
                                                                              "calendar": "today"}}
    assert check.is_valid(good)
    assert not check.is_valid({**good, "subject": {"object_ref": "app01"}})
    assert not check.is_valid({**good, "period": {"kind": "rolling", "rolling": "yesterday"}})


def test_fields_using_finds_a_def_alone_and_as_an_alternative():
    period = "period#/$defs/Period"
    assert schemas.fields_using(schemas.tool_input_ref("read_metrics"), period) == ("period", "compare_period")
    assert schemas.fields_using(schemas.tool_input_ref("search_objects"), period) == ()
    # a def named by a ref relative to its own document is found too
    assert "subject" in schemas.fields_using(schemas.tool_input_ref("read_series"), "tools#/$defs/SubjectArg")


def test_failures_name_where_each_problem_is():
    found = schemas.failures({"period": {"kind": "this_hour"}}, schemas.tool_input_ref("read_series"))
    assert ("period", "{'kind': 'this_hour'} is not valid under any of the given schemas") in found
    assert schemas.errors({"period": {"kind": "this_hour"}}, schemas.tool_input_ref("read_series")) == [
        f"{where}: {message}" for where, message in found]
