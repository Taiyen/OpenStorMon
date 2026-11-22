"""A composer bug must be reported as an internal error, never phrased as a statement about the data being unreadable
(the data was in fact read fine). Every name and id here is a placeholder."""

from __future__ import annotations

from typing import Any

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.compose import facts
from pyxbotagent.core import schemas
from pyxbotagent.core.parts import EmptyMeaning
from pyxbotagent.core.refs import Freshness, ObjectRef, Origin, Parent, Recipe, Result, Subject, pending_data
from pyxbotagent.testing import StaticCatalog


def _obj(store, ctx, clock, name: str, item_id: str) -> ObjectRef:
    ref = store.allocate_ref(ctx, "o")
    made = ObjectRef(ref=ref, item_id=item_id, platform="vmware", kind="vm", name=name,
                     parent=Parent(item_id="p-cluster", name="cluster"), verified_by="search",
                     verified_at=clock(), status="determined", candidates_found=1,
                     origin=Origin(turn_seq=1, how="named", phrase=name))
    store.put_object_ref(ctx, made)
    return made


def _empty_alerts(store, ctx, clock, obj: ObjectRef, *, complete: bool = True) -> Result:
    ref = store.allocate_ref(ctx, "r")
    now = clock()
    result = Result(ref=ref, tool="alerts_active", recipe=Recipe(tool="alerts_active", args={}),
                    subject=Subject(object_refs=[obj.ref]), shape="rows", columns=[], row_count=0, summary={},
                    empty=EmptyMeaning(statement="Nothing is firing now for this scope.",
                                       does_not_mean=["healthy", "no problems"]),
                    complete=complete, freshness=Freshness(read_at=now), data=pending_data(now), created_at=now)
    return store.put_result(ctx, result, {"rows": []})


def _compose(store, ctx, clock, fake_ng, fresh: set[str], *drafts: dict[str, Any]) -> dict[str, Any]:
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     state_freshness_s=900, fresh_results=set(fresh))
    message = build_message(compose_answer(list(drafts), env), thread_id=ctx.thread_id, turn_seq=1,
                            created_at=clock(), trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message")
    return message


def test_a_composer_that_breaks_says_an_internal_error_and_nothing_about_the_data(store, ctx, clock, fake_ng,
                                                                                    monkeypatch):
    app = _obj(store, ctx, clock, "app01", "vm-1")
    result = _empty_alerts(store, ctx, clock, app)

    def broken(draft: dict[str, Any], _env: Any, run: Any):
        run.subject(draft["subject"]["object_refs"][0])  # the draft's object was found, as in a real composer
        raise AttributeError("a fault of the composer")

    monkeypatch.setattr(facts, "_absence", broken)
    message = _compose(store, ctx, clock, fake_ng, {result.ref},
                       {"kind": "absence", "subject": {"object_refs": [app.ref]}, "result_refs": [result.ref]})
    claim = message["claims"][0]
    assert claim["kind"] == "unavailable" and claim["reason_code"] == "internal_error"
    assert claim["text"] == ("I could not answer this for app01: a fault in this service stopped this part of the "
                             "answer.")
    said = claim["text"].lower()
    assert "data" not in said and "could not be read" not in said and "ng" not in said.split()
    assert message["blocks"][0]["tone"] == "cannot_answer"


def test_counterexample_a_failed_check_is_still_said_in_its_own_words(store, ctx, clock, fake_ng):
    app = _obj(store, ctx, clock, "app01", "vm-1")
    partial = _empty_alerts(store, ctx, clock, app, complete=False)
    message = _compose(store, ctx, clock, fake_ng, {partial.ref},
                       {"kind": "absence", "subject": {"object_refs": [app.ref]}, "result_refs": [partial.ref]})
    claim = message["claims"][0]
    assert claim["verification"]["failed"][0].startswith("R-COMPLETE")
    assert "internal error" not in claim["text"]


def test_counterexample_an_absence_that_composes_is_the_tools_statement(store, ctx, clock, fake_ng):
    app = _obj(store, ctx, clock, "app01", "vm-1")
    result = _empty_alerts(store, ctx, clock, app)
    message = _compose(store, ctx, clock, fake_ng, {result.ref},
                       {"kind": "absence", "subject": {"object_refs": [app.ref]}, "result_refs": [result.ref]})
    assert message["claims"][0]["text"] == "No alert from XorMon rules is active on app01 right now."
