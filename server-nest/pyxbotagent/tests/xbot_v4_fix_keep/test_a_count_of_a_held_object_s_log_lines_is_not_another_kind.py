"""A count of the log lines of an object held but not named this turn is answered, not refused as another kind."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.runner import default_registry, run_turn
from pyxbotagent.compose import facts
from pyxbotagent.core.config import Config
from pyxbotagent.core.refs import ObjectRef, Origin, Subject
from pyxbotagent.core.runtime import Runtime
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, ask_request, credentials, turn_world
from tests.xbot_v4_events.conftest import CLASS_OF
from tests.xbot_v4_fix_evid.test_critical_events_on_a_cluster_end_with_the_critical_alert import WEEK
from tests.xbot_v4_fix_keep.conftest import composed

DAY_S = 86_400
NOUNS = ["events", "alerts"]


@pytest.fixture
def log_lines(events_ng, monkeypatch):
    """NG's logs door answers two error lines for whatever object is asked."""
    answer = events_ng._answer
    now = SAMPLE_NOW_MS // 1000

    def answered(method: str, clean: str, payload: Any) -> Any:
        if method == "POST" and clean == "logs":
            return {"items": [{"time": now - DAY_S, "severity": "error", "message": "disk read error",
                               "label": "vm01", "parent": {"label": "SIM - vmware"}, "log_id": 1},
                              {"time": now - 2 * DAY_S, "severity": "error", "message": "fs full",
                               "label": "vm01", "parent": {"label": "SIM - vmware"}, "log_id": 2}]}
        return answer(method, clean, payload)

    monkeypatch.setattr(events_ng, "_answer", answered)
    return events_ng


def _turn(events_ng, clock, store, sentence, token, steps):
    runtime = Runtime(config=Config(), clock=clock, store=store, catalog=StaticCatalog(),
                      ng_factory=lambda ctx, creds: events_ng)
    model = ScriptedAdapter(steps)
    message = run_turn(ask_request(sentence, credentials=credentials(model=turn_world.model_config()),
                                   turn_token=token), runtime, adapter_factory=lambda choice: model,
                       registry=default_registry(), environ={})
    return message, model


def _from_the_page(store, ctx, lab, item_id: str) -> str:
    name, platform, kind, _parent = lab.objects[item_id]
    ref = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=item_id, class_=CLASS_OF[platform], platform=platform,
                    kind=kind, name=name, verified_by="page", verified_at=SAMPLE_NOW_MS, status="determined",
                    candidates_found=1, origin=Origin(turn_seq=1, how="page"))
    store.put_object_ref(ctx, ref)
    return ref.ref


def _logs_count(vm: str, result: str, evidence: str):
    return [tool_calls(("logs", {"subject": {"object_ref": vm}, "period": WEEK, "severity": "error"})),
            composed([{"kind": "count", "result_refs": [result]}],
                     [{"form": "count", "about": [vm], "quantity": "error events", "evidence": evidence}]),
            tool_calls(), tool_calls()]


def _counts_two(message) -> None:
    [claim] = message["claims"]
    assert claim["kind"] == "count" and claim["verification"]["passed"] and claim["count"] == 2, claim
    assert not claim["verification"]["failed"], claim


@pytest.mark.parametrize("evidence", ["logs", "events"])
@pytest.mark.parametrize("noun", NOUNS)
def test_a_count_of_the_page_object_s_log_lines_is_answered(lab, events_ng, log_lines, clock, store, ctx, labelled,
                                                            noun, evidence):
    vm = _from_the_page(store, ctx, lab, "vm-1")

    message, model = _turn(events_ng, clock, store, f"how many error {noun} did it have in the last 7 days?",
                           "turn-a", _logs_count(vm, "r_1", evidence))

    assert len(model.requests) == 2
    _counts_two(message)


@pytest.mark.parametrize("noun", NOUNS)
def test_a_follow_up_count_of_the_held_vm_s_log_lines_is_answered(lab, hold, events_ng, log_lines, clock, store,
                                                                  labelled, noun):
    vm = hold("vm-1")
    first, _ = _turn(events_ng, clock, store, "show me the error log lines of vm01 in the last 7 days", "turn-a",
                     _logs_count(vm, "r_1", "logs"))
    assert first["turn_seq"] == 1 and first["claims"][0]["verification"]["passed"], first["claims"]

    message, model = _turn(events_ng, clock, store, f"how many error {noun} did it have in the last 7 days?",
                           "turn-b", _logs_count(vm, "r_2", "logs"))

    assert message["turn_seq"] == 2 and len(model.requests) == 2
    _counts_two(message)


def _read_for_one(stored, tool: str):
    part = stored(tool)
    result = stored.env.store.get_result(stored.env.ctx, part.claim["source"]["result_refs"][0])
    return result.model_copy(update={"subject": Subject(object_refs=["o_1"])})


@pytest.mark.parametrize("tool", ["platform_events", "configuration_changes", "alert_events", "alerts_active"])
def test_counterexample_listed_records_whose_rows_name_their_object_still_answer_for_it(stored, tool):
    assert facts._record_covers(_read_for_one(stored, tool), whole=False) == ["o_1"]


def test_log_lines_listed_for_one_object_answer_for_none(stored):
    assert facts._record_covers(_read_for_one(stored, "logs"), whole=True) == []
