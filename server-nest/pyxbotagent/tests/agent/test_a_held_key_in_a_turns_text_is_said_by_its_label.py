"""A key of NG the conversation holds, said in a turn's text with no block labelling it, reaches the person as NG's label."""

from __future__ import annotations

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent import runner
from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef

KEY = "capacity_used_percent"


def test_a_held_key_planted_in_a_claim_is_said_by_ngs_label(turn, store, ctx, monkeypatch):
    store.put_measure_ref(ctx, MeasureRef(
        ref=store.allocate_ref(ctx, "m"), measure_kind="metric", key=KEY, label="Capacity Used", unit="percent",
        grain=Grain(class_="storage", platform="vspg", kind="pool"), family="utilization", source="ng-metadata",
        origin=MeasureOrigin(turn_seq=1, how="capabilities")))
    built = runner.build_message

    def planting(composed, **fields):
        # stands in for a composer fallback that says the key, as a column or order label may
        composed.parts[0].claim["text"] += f" It was read by {KEY}."
        return built(composed, **fields)

    monkeypatch.setattr(runner, "build_message", planting)
    message, _model = turn("Are any storage pools more than 70% full?", [
        tool_calls(("compose_answer", {"claims": [{"kind": "unavailable", "result_refs": [],
                                                   "unavailable_reason": "unsupported"}], "language": "en"}))] * 2)

    [claim] = message["claims"]
    assert KEY not in claim["text"] and "It was read by Capacity Used." in claim["text"], claim["text"]
