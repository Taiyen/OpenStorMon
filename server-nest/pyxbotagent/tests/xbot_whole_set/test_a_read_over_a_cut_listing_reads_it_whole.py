"""A read over a set whose listing kept only its first rows reads the whole set by the scope it was listed by."""

from __future__ import annotations

import json
from typing import Any

import pytest

from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.translation import SAY_TOOL, translate

from .conftest import HELD, LATEST, PLATFORMS, POOL_ROWS, coverage_of, only, table_of

WHOLE = {"kind": "pool", "class": "storage"}
#: More pools than NG's capacity row is read beside, all on one platform.
PICKED = 12


def _first_turn(bench) -> Any:
    """'how many storage pools are there?': NG counts 49, the listing holds the first 20."""
    bench.architecture()
    listed = bench.list_pools(POOL_ROWS)
    held = bench.store.get_selection(bench.ctx, listed.refs_out.selection_ref)
    assert not held.complete and held.total_count == len(POOL_ROWS) and len(held.item_ids) == HELD
    first = only(bench.compose({"kind": "count", "result_refs": [listed.refs_out.result_ref]},
                               asked=[{"form": "which", "about": [held.ref]}]))
    assert first["verification"]["passed"] and first["count"] == len(POOL_ROWS), first
    return listed


def _capacity(bench, subject_ref: str, sentence: str, **more: Any) -> Any:
    measure = bench.metric()
    return bench.run("read_metrics", {"subject": {"selection_ref": subject_ref}, "measure_ref": measure,
                                      "period": LATEST, **more}, sentence=sentence)


@pytest.mark.parametrize("sentence", ["show them with capacity", "vypiš je s kapacitou"])
def test_the_pools_counted_before_are_all_read_with_their_capacity(bench, cut, sentence):
    listed = _first_turn(bench)
    s_1 = listed.refs_out.selection_ref
    bench.next_turn()
    bench.capacity_metrics()
    bench.aggregate(WHOLE, POOL_ROWS, family=True, coverage=coverage_of(POOL_ROWS))

    read = _capacity(bench, s_1, sentence)

    assert read.page.rows_in_selection == len(POOL_ROWS)
    result = bench.store.get_result(bench.ctx, read.refs_out.result_ref)
    assert result.complete and result.subject.selection_ref is None and result.subject.scope == WHOLE
    assert result.summary["objects"]["asked"] == len(POOL_ROWS)
    # the held set is never changed: the read makes a new one of what the listing gives now
    assert len(bench.store.get_selection(bench.ctx, s_1).item_ids) == HELD
    whole = bench.store.get_selection(bench.ctx, read.refs_out.selection_ref)
    assert whole.complete and whole.item_ids == [one[0] for one in POOL_ROWS]
    assert any(s_1 in note and "listed" in note for note in read.notes), read.notes

    message = bench.compose({"kind": "count", "result_refs": [result.ref]}, asked=[{"form": "which", "about": [s_1]}])

    claim = only(message)
    assert claim["verification"]["passed"] and claim["count"] == len(POOL_ROWS) and claim["complete"] is True
    table = table_of(message)
    assert table["config"]["data_ref"]["total"] == len(POOL_ROWS)
    assert not any("not read whole" in one["text"] for one in table["badges"]), table["badges"]


def test_the_whole_read_said_in_czech_keeps_all_49(bench, cut):
    listed = _first_turn(bench)
    bench.next_turn()
    bench.capacity_metrics()
    bench.aggregate(WHOLE, POOL_ROWS, family=True, coverage=coverage_of(POOL_ROWS))
    read = _capacity(bench, listed.refs_out.selection_ref, "vypiš je s kapacitou")
    message = bench.compose({"kind": "count", "result_refs": [read.refs_out.result_ref]},
                            asked=[{"form": "which", "about": [listed.refs_out.selection_ref]}])
    english = only(message)["text"]
    assert english.startswith("49 ")

    def model(request: dict[str, Any]) -> dict[str, Any]:
        asked = json.loads(request["messages"][-1]["content"])["texts"]
        czech = "49 objektů s hodnotou Capacity total" + english[len("49 objects with a value of Capacity total"):]
        return tool_calls((SAY_TOOL, {"texts": [czech if one == english else f"Česky: {one}" for one in asked]}))

    said = translate(message, "cs", adapter=ScriptedAdapter([model]), profile_id="P-TEST", max_output_tokens=8000,
                     timeout_s=10.0, metadata={"thread_id": None, "turn_seq": 2, "call_no": 3})

    assert said.ok, said.note
    assert table_of(said.message)["fallback_text"].startswith("49 objektů")


def test_pools_without_the_measure_are_left_out_of_the_values_but_not_of_the_set_asked(bench, cut):
    listed = _first_turn(bench)
    bench.next_turn()
    bench.capacity_metrics(without=("cohesity",))
    bench.aggregate(WHOLE, POOL_ROWS, family=True, coverage=coverage_of(POOL_ROWS, unmeasured=("cohesity",)),
                    unmeasured=("cohesity",))

    read = _capacity(bench, listed.refs_out.selection_ref, "show them with capacity")

    result = bench.store.get_result(bench.ctx, read.refs_out.result_ref)
    measured = [one for one in POOL_ROWS if one[2] != "cohesity"]
    assert read.page.rows_in_selection == len(measured) == 44
    # the part measured stands beside the 49 NG counted in the set asked, never beside the 20 held
    assert result.summary["objects"]["asked"] == len(POOL_ROWS)
    assert result.subject.selection_ref is None and not result.complete
    assert any(one.platform == "cohesity" and one.status == "skipped" for one in result.coverage.platforms)


def test_a_narrowing_by_platform_is_read_whole_by_the_same_platform(bench, cut, fake_ng):
    listed = _first_turn(bench)
    s_1 = listed.refs_out.selection_ref
    held = bench.store.get_selection(bench.ctx, s_1).item_ids
    fake_ng.add("POST", "exporter/configuration", body={"uuids": held, "typed": True, "properties": []},
                response=[{"item_id": item_id, "label": name, "hw_type": platform, "subsystem": "pool",
                           "parent": f"{platform}-array", "configuration": {}}
                          for item_id, name, platform in POOL_ROWS[:HELD]])
    narrowed = bench.run("narrow_selection", {"selection_ref": s_1, "platforms": ["netapp"]})
    s_2 = bench.store.get_selection(bench.ctx, narrowed.refs_out.selection_ref)
    assert not s_2.complete and len(s_2.item_ids) == 5
    netapp = [one for one in POOL_ROWS if one[2] == "netapp"]
    bench.next_turn()
    bench.capacity_metrics()
    bench.aggregate({**WHOLE, "platforms": ["netapp"]}, netapp, family=False, coverage=coverage_of(netapp))

    read = _capacity(bench, s_2.ref, "and the netapp ones with capacity")

    assert read.page.rows_in_selection == len(netapp) == 12
    claim = only(bench.compose({"kind": "count", "result_refs": [read.refs_out.result_ref]},
                               asked=[{"form": "which", "about": [s_2.ref]}]))
    assert claim["verification"]["passed"] and claim["count"] == 12 and claim["complete"] is True


def test_counterexample_a_set_picked_by_hand_is_read_by_its_members_and_never_said_whole(bench, cut, fake_ng):
    listed = _first_turn(bench)
    s_1 = listed.refs_out.selection_ref
    held = bench.store.get_selection(bench.ctx, s_1).item_ids
    fake_ng.add("POST", "exporter/configuration", body={"uuids": held, "typed": True, "properties": []},
                response=[{"item_id": item_id, "label": name, "hw_type": platform, "subsystem": "pool",
                           "parent": f"{platform}-array", "configuration": {}}
                          for item_id, name, platform in POOL_ROWS[:HELD]])
    picked_refs = [one.ref for one in listed.refs_out.object_refs[:PICKED]]
    picked = bench.run("narrow_selection", {"selection_ref": s_1, "object_refs": picked_refs})
    s_2 = bench.store.get_selection(bench.ctx, picked.refs_out.selection_ref)
    assert not s_2.complete and len(s_2.item_ids) == PICKED
    bench.next_turn()
    bench.capacity_metrics()
    bench.aggregate({"kind": "pool", "platforms": ["3par"], "item_ids": s_2.item_ids}, POOL_ROWS[:PICKED],
                    family=False, coverage=coverage_of(POOL_ROWS[:PICKED]))

    read = _capacity(bench, s_2.ref, "show those with capacity")

    result = bench.store.get_result(bench.ctx, read.refs_out.result_ref)
    assert result.subject.selection_ref == s_2.ref and not result.complete
    claim = only(bench.compose({"kind": "count", "result_refs": [result.ref]},
                               asked=[{"form": "which", "about": [s_2.ref]}]))
    assert not claim["verification"]["passed"]
    assert claim["verification"]["failed"][0].startswith("R-COMPLETE")


def test_counterexample_a_listing_under_conditions_is_read_by_its_members_and_never_said_whole(bench, cut):
    bench.architecture()
    online = [{"key": "status", "op": "eq", "value": "online"}]
    listed = bench.list_pools(POOL_ROWS, conditions=online, sentence="which storage pools are online?")
    held = bench.store.get_selection(bench.ctx, listed.refs_out.selection_ref)
    assert not held.complete and len(held.item_ids) == HELD
    bench.next_turn()
    bench.capacity_metrics()
    first_page = POOL_ROWS[:HELD]
    bench.aggregate({"kind": "pool", "platforms": ["3par", "netapp"], "item_ids": held.item_ids}, first_page,
                    family=False, coverage=coverage_of(first_page))

    read = _capacity(bench, held.ref, "show them with capacity")

    result = bench.store.get_result(bench.ctx, read.refs_out.result_ref)
    assert result.subject.selection_ref == held.ref and not result.complete
    assert read.page.rows_in_selection == HELD
    claim = only(bench.compose({"kind": "count", "result_refs": [result.ref]},
                               asked=[{"form": "which", "about": [held.ref]}]))
    assert not claim["verification"]["passed"]
    assert claim["verification"]["failed"][0].startswith("R-COMPLETE")


def test_counterexample_a_whole_listing_is_read_as_before(bench):
    bench.architecture()
    listed = bench.list_pools(POOL_ROWS)
    s_1 = listed.refs_out.selection_ref
    assert bench.store.get_selection(bench.ctx, s_1).complete
    bench.next_turn()
    bench.capacity_metrics()
    bench.aggregate(WHOLE, POOL_ROWS, family=True, coverage=coverage_of(POOL_ROWS))

    read = _capacity(bench, s_1, "show them with capacity")

    result = bench.store.get_result(bench.ctx, read.refs_out.result_ref)
    assert result.subject.selection_ref == s_1 and result.complete and read.refs_out.selection_ref is None
    assert not any("listed" in note and s_1 in note for note in read.notes), read.notes
    claim = only(bench.compose({"kind": "count", "result_refs": [result.ref]}, asked=[{"form": "which",
                                                                                        "about": [s_1]}]))
    assert claim["verification"]["passed"] and claim["count"] == len(POOL_ROWS)


def test_a_ranking_over_the_cut_listing_ranks_the_whole_set(bench, cut):
    listed = _first_turn(bench)
    s_1 = listed.refs_out.selection_ref
    bench.next_turn()
    bench.capacity_metrics()
    bench.aggregate(WHOLE, POOL_ROWS, family=True, coverage=coverage_of(POOL_ROWS), top=3)

    read = _capacity(bench, s_1, "which three have the most capacity?", ordering={"direction": "desc", "limit": 3})

    # the largest pools are listed last, past the rows the listing held
    assert [row["name"] for row in read.rows] == [one[1] for one in reversed(POOL_ROWS[-3:])]
    held = bench.store.get_selection(bench.ctx, s_1).item_ids
    assert not {one[0] for one in POOL_ROWS[-3:]} & set(held)
    result = bench.store.get_result(bench.ctx, read.refs_out.result_ref)
    assert result.subject.scope == WHOLE and result.summary["objects"]["read_whole_from"] == s_1


def test_the_properties_of_the_pools_counted_before_are_read_for_all_of_them(bench, cut, fake_ng):
    listed = _first_turn(bench)
    s_1 = listed.refs_out.selection_ref
    bench.next_turn()
    for key, _label in PLATFORMS:
        fake_ng.add("GET", f"exporter/v1/props/{key}/pool",
                    response=[{"property_name": "capacity_total", "label": "Capacity total"}])
    fake_ng.add("POST", "exporter/configuration",
                body={"subject": {"subsystem": "pool", "class": "storage"}, "typed": True,
                      "properties": ["capacity_total"]},
                response=[{"item_id": item_id, "label": name, "hw_type": platform, "subsystem": "pool",
                           "parent": f"{platform}-array",
                           "configuration": {"capacity_total": {"raw": str(n + 1), "value": n + 1, "unit": "TiB",
                                                                "type": "number", "label": "Capacity total"}}}
                          for n, (item_id, name, platform) in enumerate(POOL_ROWS)])

    read = bench.run("read_properties", {"subject": {"selection_ref": s_1}, "properties": ["capacity_total"]},
                     sentence="list them with their total capacity")

    assert read.page.rows_in_selection == len(POOL_ROWS)
    result = bench.store.get_result(bench.ctx, read.refs_out.result_ref)
    assert result.complete and result.subject.scope == WHOLE
    whole = bench.store.get_selection(bench.ctx, read.refs_out.selection_ref)
    assert whole.complete and whole.item_ids == [one[0] for one in POOL_ROWS]
