"""Every core model has exactly the fields of its schema type, under the schema's names; a field the schema
requires is always in a dump. A schema change that the models miss (or the other way round) fails here."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.core import schemas
from pyxbotagent.core.ask import AnswerToQuestion, AskError, AskRequest, PageContext
from pyxbotagent.core.context import CallContext, Client, Credentials, ModelConfig, Signature, StoredContext
from pyxbotagent.core.envelope import MeasureRefOut, Page, RefsOut, ToolAnswer
from pyxbotagent.core.errors import RefusalBody
from pyxbotagent.core.ids import RefCounters
from pyxbotagent.core.model import ErrorBody, Grain
from pyxbotagent.core.parts import AlsoPlatform, Coverage, CoveragePlatform, EmptyMeaning, ItemsDropped, Narrowed
from pyxbotagent.core.period import CalendarPeriod, DatePeriod, ExplicitPeriod, LatestPeriod, RollingPeriod, Window
from pyxbotagent.core.refs import (Column, DataState, Filter, Freshness, GrainCount, MeasureOrigin, MeasureRef, ObjectRef,
                             ObjectRefSummary, Order, Origin, PageChart, Parent, Recipe, RelatedTo, Result,
                             ResultAccess, Selection, SelectionOrigin, Subject, SummaryMeasure)
from pyxbotagent.core.threads import (MessageRecord, ModelCallRecord, NgCall, QuestionRecord, Thread, ToolCallRecord,
                                ToolContext, Turn, Usage)

PAIRS = [
    (CallContext, "call-context#/$defs/CallContext"), (Client, "call-context#/$defs/Client"),
    (Signature, "call-context#/$defs/Signature"), (StoredContext, "call-context#/$defs/StoredContext"),
    (ModelConfig, "credentials#/$defs/ModelConfig"), (Credentials, "credentials#/$defs/Credentials"),
    (PageContext, "ask-request#/$defs/PageContext"), (AnswerToQuestion, "ask-request#/$defs/AnswerToQuestion"),
    (AskRequest, "ask-request#/$defs/AskRequest"), (AskError, "ask-request#/$defs/AskError"),
    (ErrorBody, "common#/$defs/ErrorBody"), (Grain, "common#/$defs/Grain"),
    (Window, "period#/$defs/Window"), (CalendarPeriod, "period#/$defs/Period/oneOf/0"),
    (RollingPeriod, "period#/$defs/Period/oneOf/1"), (ExplicitPeriod, "period#/$defs/Period/oneOf/2"),
    (LatestPeriod, "period#/$defs/Period/oneOf/3"), (DatePeriod, "period#/$defs/Period/oneOf/6"),
    (Parent, "object-ref#/$defs/Parent"), (Origin, "object-ref#/$defs/Origin"),
    (ObjectRef, "object-ref#/$defs/ObjectRef"), (ObjectRefSummary, "object-ref#/$defs/ObjectRefSummary"),
    (SummaryMeasure, "object-ref#/$defs/ObjectRefSummary/properties/measures/items"),
    (MeasureRef, "measure-ref#/$defs/MeasureRef"), (MeasureOrigin, "measure-ref#/$defs/MeasureRef/properties/origin"),
    (PageChart, "measure-ref#/$defs/MeasureRef/properties/origin/properties/page_chart"),
    (Recipe, "selection#/$defs/Recipe"), (Order, "selection#/$defs/Order"), (Filter, "selection#/$defs/Filter"),
    (GrainCount, "selection#/$defs/GrainCount"), (Selection, "selection#/$defs/Selection"),
    (SelectionOrigin, "selection#/$defs/Selection/properties/origin"),
    (RelatedTo, "selection#/$defs/Selection/properties/related_to/anyOf/0"),
    (Column, "result#/$defs/Column"), (DataState, "result#/$defs/DataState"), (Subject, "result#/$defs/Subject"),
    (Freshness, "result#/$defs/Freshness"), (Result, "result#/$defs/Result"),
    (ResultAccess, "result#/$defs/ResultAccess"),
    (Page, "tool-envelope#/$defs/Page"), (EmptyMeaning, "tool-envelope#/$defs/EmptyMeaning"),
    (Narrowed, "tool-envelope#/$defs/Narrowed"), (Coverage, "tool-envelope#/$defs/Coverage"),
    (CoveragePlatform, "tool-envelope#/$defs/Coverage/properties/platforms/items"),
    (ItemsDropped, "tool-envelope#/$defs/Coverage/properties/items_dropped"),
    (AlsoPlatform, "tool-envelope#/$defs/AlsoPlatform"), (RefsOut, "tool-envelope#/$defs/RefsOut"),
    (MeasureRefOut, "tool-envelope#/$defs/RefsOut/properties/measure_refs/items"),
    (ToolAnswer, "tool-envelope#/$defs/ToolAnswer"), (RefusalBody, "tool-envelope#/$defs/Refusal"),
    (RefCounters, "turn#/$defs/RefCounters"), (Thread, "turn#/$defs/Thread"), (Turn, "turn#/$defs/Turn"),
    (Usage, "model-profile#/$defs/Usage"), (ToolContext, "mcp-context#/$defs/ToolContext"),
    (MessageRecord, "storage#/$defs/messages"), (QuestionRecord, "storage#/$defs/questions"),
    (ToolCallRecord, "storage#/$defs/tool_calls"), (ModelCallRecord, "storage#/$defs/model_calls"),
    (NgCall, "storage#/$defs/tool_calls/properties/ng_calls/items"),
]


def _schema(ref: str) -> dict[str, Any]:
    resolved = schemas.registry().resolver().lookup(schemas.full_ref(ref))
    contents, resolver = resolved.contents, resolved.resolver
    while "$ref" in contents and "properties" not in contents:
        resolved = resolver.lookup(contents["$ref"])
        contents, resolver = resolved.contents, resolved.resolver
    return contents


@pytest.mark.parametrize("model, ref", PAIRS, ids=[model.__name__ for model, _ref in PAIRS])
def test_model_fields_match_the_schema(model, ref):
    schema = _schema(ref)
    names = {field.alias or name for name, field in model.model_fields.items()}
    assert names == set(schema["properties"]), f"{model.__name__} vs {ref}"
    required = set(schema.get("required", []))
    assert not (set(model.omit_when_none) & required), f"{model.__name__} leaves out a required field"
