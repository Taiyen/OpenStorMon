from __future__ import annotations

from typing import Any

from pyxbotagent.compose import ComposeEnv, SeenRefusal, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.core.model import Grain
from pyxbotagent.core.period import window_of
from pyxbotagent.core.refs import (Freshness, MeasureOrigin, MeasureRef, ObjectRef, Origin, Recipe, Result, Subject,
                             pending_data)
from pyxbotagent.testing import StaticCatalog

TODAY = {"kind": "calendar", "calendar": "today"}


def _read(store, ctx, clock) -> tuple[ObjectRef, Result]:
    app = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id="vm-app01", platform="vmware", kind="vm", name="app01",
                    verified_by="search", verified_at=clock(), status="determined", candidates_found=1,
                    origin=Origin(turn_seq=1, how="named", phrase="app01"))
    store.put_object_ref(ctx, app)
    cpu = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric", grain=Grain(platform="vmware",
                                                                                         kind="vm"),
                     key="cpu_usage_proc", unit="%", label="Usage", source="ng-metadata",
                     origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    store.put_measure_ref(ctx, cpu)
    window = window_of(TODAY, timezone=ctx.timezone, now_ms=clock())
    row = {"item_id": app.item_id, "object_ref": app.ref, "name": app.name, "unit": "%", "value": 25.0,
           "text": "25 %"}
    now = clock()
    result = store.put_result(ctx, Result(
        ref=store.allocate_ref(ctx, "r"), tool="read_metrics", recipe=Recipe(tool="read_metrics",
                                                                             args={"measure_ref": cpu.ref}),
        subject=Subject(object_refs=[app.ref], measure_refs=[cpu.ref]), shape="rows", window=window,
        values_mode="avg", complete=True, freshness=Freshness(read_at=now), data=pending_data(now), created_at=now),
        {"rows": [row], "set": None})
    return app, result


def _message(store, ctx, clock, fake_ng, drafts: list[dict[str, Any]], *, fresh: set[str],
             refusals: list[SeenRefusal] = ()) -> dict[str, Any]:
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results=fresh, refusals=list(refusals))
    message = build_message(compose_answer(drafts, env), thread_id=ctx.thread_id, turn_seq=1, created_at=clock(),
                            trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message"), schemas.errors(message, "message")
    return message


ADVISOR = SeenRefusal.of("advisor", "unsupported", "NG's advisor gives right-sizing advice for vm, server, node, "
                                                   "pool only; o_1 is none of them.", refs=["o_1"])


def test_a_draft_that_failed_by_its_shape_is_left_out_beside_a_verified_claim_on_the_same_read(
        store, ctx, clock, fake_ng):
    app, result = _read(store, ctx, clock)
    message = _message(store, ctx, clock, fake_ng, [{"kind": "value", "result_refs": [result.ref]},
                                                    {"kind": "table", "result_refs": [result.ref]}],
                       fresh={result.ref})
    assert [claim["kind"] for claim in message["claims"]] == ["value"]
    assert "could not put the answer together" not in str(message["blocks"])


def test_a_refusal_beside_a_verified_claim_says_which_read_it_is_about(store, ctx, clock, fake_ng):
    app, result = _read(store, ctx, clock)
    message = _message(store, ctx, clock, fake_ng,
                       [{"kind": "value", "result_refs": [result.ref]},
                        {"kind": "unavailable", "result_refs": [], "unavailable_reason": "unsupported"}],
                       fresh={result.ref}, refusals=[ADVISOR])
    [value, refused] = message["claims"]
    assert value["verification"]["passed"] and refused["kind"] == "unavailable"
    assert refused["text"].startswith("The sizing advice was not answered: ")
    assert "I could not answer this question" not in refused["text"]


def test_counterpart_alone_the_refusal_is_the_answer_and_a_shape_failure_elsewhere_is_said(
        store, ctx, clock, fake_ng):
    app, result = _read(store, ctx, clock)
    message = _message(store, ctx, clock, fake_ng,
                       [{"kind": "unavailable", "result_refs": [], "unavailable_reason": "unsupported"}],
                       fresh={result.ref}, refusals=[ADVISOR])
    [refused] = message["claims"]
    assert refused["text"].startswith("I could not answer this")
    _app2, other = _read(store, ctx, clock)
    message = _message(store, ctx, clock, fake_ng, [{"kind": "value", "result_refs": [result.ref]},
                                                    {"kind": "table", "result_refs": [other.ref]}],
                       fresh={result.ref, other.ref})
    assert [claim["kind"] for claim in message["claims"]] == ["value", "unavailable"]
