"""A count of the events of an object held but not named this turn is answered, not refused as another kind."""

from __future__ import annotations

import pytest

from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.runner import default_registry, run_turn
from pyxbotagent.core.config import Config
from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.core.runtime import Runtime
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, ask_request, credentials, turn_world
from tests.xbot_v4_events.conftest import CLASS_OF, CLUSTER
from tests.xbot_v4_fix_evid.test_critical_events_on_a_cluster_end_with_the_critical_alert import WEEK
from tests.xbot_v4_fix_keep.conftest import composed

NOUNS = ["events", "alerts"]


def _two_events(lab) -> None:
    lab.nutanix("2026-09-20T08:00:00", "kCritical", "Disk bad sectors.")
    lab.nutanix("2026-09-21T08:00:00", "kWarning", "Disk slow.")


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


def _count_only(cluster: str, result: str):
    return [tool_calls(("platform_events", {"subject": {"object_ref": cluster}, "period": WEEK, "count_only": True})),
            composed([{"kind": "count", "result_refs": [result]}],
                     [{"form": "count", "about": [cluster], "quantity": "events", "evidence": "device_events"}]),
            tool_calls(), tool_calls()]


def _counts_two(message) -> None:
    [claim] = message["claims"]
    assert claim["kind"] == "count" and claim["verification"]["passed"] and claim["count"] == 2, claim


@pytest.mark.parametrize("noun", NOUNS)
def test_a_follow_up_count_of_the_held_cluster_s_events_is_answered(lab, hold, events_ng, clock, store, labelled,
                                                                    noun):
    _two_events(lab)
    cluster = hold("ntnx-1")
    first, _ = _turn(events_ng, clock, store, f"any critical events on {CLUSTER} in the last 7 days?", "turn-a", [
        tool_calls(("platform_events", {"subject": {"object_ref": cluster}, "period": WEEK,
                                        "severity": ["critical"]})),
        composed([{"kind": "count", "result_refs": ["r_1"]}],
                 [{"form": "count", "about": [cluster], "quantity": "critical events", "evidence": "device_events"}]),
        tool_calls(), tool_calls()])
    assert first["turn_seq"] == 1 and first["claims"][0]["verification"]["passed"], first["claims"]

    message, model = _turn(events_ng, clock, store, f"how many {noun} did it have in the last 7 days?", "turn-b",
                           _count_only(cluster, "r_2"))

    assert message["turn_seq"] == 2 and len(model.requests) == 2
    _counts_two(message)


@pytest.mark.parametrize("noun", NOUNS)
def test_a_count_of_the_page_object_s_events_is_answered(lab, events_ng, clock, store, ctx, labelled, noun):
    _two_events(lab)
    cluster = _from_the_page(store, ctx, lab, "ntnx-1")

    message, model = _turn(events_ng, clock, store, f"how many {noun} did it have in the last 7 days?", "turn-a",
                           _count_only(cluster, "r_1"))

    assert len(model.requests) == 2
    _counts_two(message)


def test_counterexample_a_count_of_the_page_object_s_children_of_another_kind_is_still_refused(
        lab, events_ng, clock, store, ctx, labelled):
    device = _from_the_page(store, ctx, lab, "cv-1")

    message, _model = _turn(events_ng, clock, store, "how many alerts does it have?", "turn-a", [
        tool_calls(("relations", {"object_ref": device, "direction": "children", "kind": "client"})),
        composed([{"kind": "count", "result_refs": ["r_1"]}],
                 [{"form": "count", "about": [device], "quantity": "alerts", "evidence": "device_events"}]),
        tool_calls(), tool_calls()])

    failed = [one for claim in message["claims"] for one in claim["verification"]["failed"]]
    assert any(one.startswith("R-SUBJECT") and "client" in one for one in failed), message["claims"]
