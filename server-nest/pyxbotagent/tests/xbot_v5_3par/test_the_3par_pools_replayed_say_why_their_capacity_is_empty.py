"""Five 3PAR pools NG declares no capacity column for, replayed as the lab read them: the reason is said by name."""

from __future__ import annotations

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.testing.shown import shown
from pyxbotagent.agent.prompt import offered_tools, tool_schemas
from pyxbotagent.agent.runner import default_registry
from pyxbotagent.testing import tool_ctx
from pyxbotagent.tools.registry import call_tool

from .conftest import COLUMNS, LAB_3PAR_POOLS, cells, lab, says_why, sentences, tables, visible, whole_turn

ASKED = "Give me a list of all 3PAR pools with capacity (total, used, free)"
THE_3PAR_POOLS = {"scope": {"kind": "pool", "platform": "3par"}}
WHY = ("NG declares no metric of 3PAR Pools as their total, used or free capacity; NG lists Allocated, Used Total, "
       "Used and Free for them but marks none of them as such.")
#: The clauses a person reads one after the other.
FIRST, RECORDED = WHY.split("; ")


def test_the_sonnet_calls_replayed_say_once_by_name_why_and_never_out_of_scope(estate, runtime):
    # 11 Oct: an empty table led GPT-4.1 to "outside what I can answer"; the refusal is the reason itself
    lab(estate)
    message, _ = whole_turn(runtime, ASKED, [
        tool_calls(("read_capacity_table", {**THE_3PAR_POOLS, **COLUMNS})),
        tool_calls(("compose_answer", {"claims": [{"kind": "unavailable", "unavailable_reason": "unknown_measure"}],
                                       "language": "en"}))])
    assert not tables(message)
    [why] = says_why(visible(message), '3PAR')
    assert why.endswith(shown([FIRST + ";"])[0]), why
    assert shown([RECORDED])[0] in sentences(visible(message))
    assert not any("outside what" in text for text in visible(message))


def test_the_haiku_reads_replayed_list_the_pools_and_say_why_once(estate, runtime):
    lab(estate)
    message, _ = whole_turn(runtime, ASKED, [
        tool_calls(("list_objects", THE_3PAR_POOLS)),
        tool_calls(("read_capacity_table", {"selection_ref": "s_1", **COLUMNS})),
        tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": ["r_1"]},
                                                  {"kind": "unavailable", "unavailable_reason": "unknown_measure"}],
                                       "language": "en"}))])
    [table] = tables(message)
    assert cells(table, "name") == [one[1] for one in LAB_3PAR_POOLS]
    [why] = says_why(visible(message), '3PAR')
    assert why.endswith(shown([FIRST + ";"])[0]), why
    assert shown([RECORDED])[0] in sentences(visible(message))


def test_nothing_is_read_for_them_and_the_next_step_names_what_ng_measures(estate, fake_ng, ctx, store, clock):
    lab(estate)
    outcome = call_tool("read_capacity_table", tool_ctx(call=ctx, clock=clock), store, fake_ng,
                        {**THE_3PAR_POOLS, **COLUMNS})
    assert not outcome.ok and outcome.refusal_code == "unknown_measure" and outcome.refusal.message == WHY
    assert "capabilities with scope {platform: 3par, kind: pool}" in outcome.refusal.detail["next_step"]
    assert not [path for _method, path, _body in fake_ng.requests if path.startswith("exporter/timeseries")]


def test_the_model_is_told_to_show_such_a_table_with_count_not_absence():
    registry = default_registry()
    [schema] = [one for one in tool_schemas(registry, offered_tools(registry)) if one["name"] == "read_capacity_table"]
    said = schema["parameters"]["properties"]["columns"]["description"]
    assert "declares none for" in said and "count over the table, not absence" in said
