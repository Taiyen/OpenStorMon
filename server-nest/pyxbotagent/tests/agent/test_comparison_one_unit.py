from __future__ import annotations

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.compose.sentences import spoken_pair
from pyxbotagent.core import schemas
from pyxbotagent.core.model import Grain
from pyxbotagent.core.period import window_of
from pyxbotagent.core.refs import (Freshness, MeasureOrigin, MeasureRef, ObjectRef, Origin, Recipe, Result, Subject,
                             pending_data)
from pyxbotagent.testing import StaticCatalog


def test_a_pair_is_said_sharp_enough_to_tell_it_apart():
    assert spoken_pair(327.8, 305.3, "W") == ("328 W", "305 W")
    assert spoken_pair(327.84, 327.81, "W") == ("327.84 W", "327.81 W")
    # counter-cases
    assert spoken_pair(40.0, 40.0, "%") == ("40 %", "40 %")
    assert spoken_pair(30.0, 40.0, "%") == ("30 %", "40 %")


def test_a_change_of_power_between_two_weeks_shows_both_weeks_in_watts(store, ctx, clock, fake_ng):
    host = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id="esx-4", platform="vmware", kind="esxi",
                     name="esxi-04.dr.lab.local", verified_by="search", verified_at=clock(), status="determined",
                     candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase="esxi-04.dr.lab.local"))
    store.put_object_ref(ctx, host)
    power = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric",
                       grain=Grain(platform="vmware", kind="esxi"), key="power", unit="W", label="Power usage",
                       source="ng-metadata", origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    store.put_measure_ref(ctx, power)
    this_week = window_of({"kind": "calendar", "calendar": "this_week"}, timezone=ctx.timezone, now_ms=clock())
    last_week = window_of({"kind": "calendar", "calendar": "last_week"}, timezone=ctx.timezone, now_ms=clock())
    row = {"item_id": host.item_id, "object_ref": host.ref, "name": host.name, "unit": "W", "value": 305.3,
           "text": "0.3 kW", "compare_value": 327.8, "compare_text": "0.3 kW", "change": -22.5, "direction": "down"}
    now = clock()
    result = store.put_result(ctx, Result(
        ref=store.allocate_ref(ctx, "r"), tool="read_metrics", recipe=Recipe(tool="read_metrics",
                                                                             args={"measure_ref": power.ref}),
        subject=Subject(object_refs=[host.ref], measure_refs=[power.ref]), shape="rows", window=this_week,
        values_mode="avg", summary={"reading": "this week so far, against last week"}, complete=True,
        freshness=Freshness(read_at=now), data=pending_data(now), created_at=now),
        {"rows": [row], "set": None, "windows": [this_week.to_json(), last_week.to_json()]})
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={result.ref})
    message = build_message(compose_answer([{"kind": "comparison", "result_refs": [result.ref],
                                             "row": {"object_ref": host.ref}}], env),
                            thread_id=ctx.thread_id, turn_seq=1, created_at=clock(), trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message"), schemas.errors(message, "message")
    [claim] = message["claims"]
    assert claim["kind"] == "comparison" and claim["verification"]["passed"], claim
    assert "0.3 kW" not in claim["text"]
    assert [side["value"]["text"] for side in claim["sides"]] == ["328 W", "305 W"]
    # each side says which statistic of its week it is
    assert "average 328 W" in claim["text"] and "average 305 W" in claim["text"], claim["text"]
