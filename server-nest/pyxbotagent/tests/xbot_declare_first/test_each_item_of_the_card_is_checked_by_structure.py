"""Each item of the card declared before reading is checked against the composed answer by structure only: a gap
names the item and the card's own words for the model, an answer that gives the item passes, an item the card marks
unclear is not demanded, and an unavailable claim whose covers name the item says why it is not given."""

from __future__ import annotations

import pytest

from pyxbotagent.compose import Composed, coverage_gaps
from pyxbotagent.compose.declared import card_gaps

from .cards import LAST_WEEK, LATEST, TODAY, Reads, card, drafted, order, part, ranking, window

CPU = ("a", "CPU")
MEMORY = ("b", "memory")


@pytest.fixture
def reads(store, ctx, clock) -> Reads:
    return Reads(store, ctx, clock)


def gaps(env, *parts):
    """The card's gaps of an answer of these parts, all of them verified."""
    return card_gaps(env, list(parts))


def told(found) -> str:
    return " | ".join(gap.told for gap in found)


# ----------------------------------------------------------------------------- order

def test_an_order_with_no_ranking_in_the_answer_is_told_by_its_measure_and_cut(reads):
    ref = reads.result("read_metrics", period=LAST_WEEK)
    the_card = card("ranking", measures=[CPU], window="last week", order=order("a", "desc", 5))
    found = gaps(reads.env(the_card, drafted("value", ref, covers=["a"])), part("value", ref))
    assert [gap.form for gap in found] == ["card_order"], found
    assert 'a ("CPU")' in found[0].told and "highest first, top 5" in found[0].told
    assert 'covers ["a"]' in found[0].told and "ordering" in found[0].told
    assert found[0].said == "The ranking asked for (by CPU, highest first, top 5) is not given here."


def test_a_ranking_by_the_cards_measure_its_way_and_within_its_cut_passes(reads):
    ref = reads.result("read_metrics", args={"ordering": {"direction": "desc", "limit": 5}}, period=LAST_WEEK)
    the_card = card("ranking", measures=[CPU], window="last week", order=order("a", "desc", 5))
    assert gaps(reads.env(the_card, drafted("ranking", ref, covers=["a"])), ranking(ref, rows=5)) == []


def test_a_ranking_the_other_way_is_told_which_way_the_card_asks(reads):
    ref = reads.result("read_metrics", args={"ordering": {"direction": "asc", "limit": 5}}, period=LAST_WEEK)
    the_card = card("ranking", measures=[CPU], window="last week", order=order("a", "desc", 5))
    found = gaps(reads.env(the_card, drafted("ranking", ref, covers=["a"])), ranking(ref, direction="asc"))
    assert [gap.form for gap in found] == ["card_order"]
    assert "the ranking drawn is lowest first: read it ordered desc" in found[0].told


def test_a_ranking_by_another_measure_than_the_cards_order_is_told_by_both_measures(reads):
    ref = reads.result("read_metrics", args={"ordering": {"direction": "desc", "limit": 5}}, period=LAST_WEEK)
    the_card = card("ranking", measures=[CPU, MEMORY], window="last week", order=order("a", "desc", 5))
    found = gaps(reads.env(the_card, drafted("ranking", ref, covers=["b"])), ranking(ref))
    by = [gap for gap in found if gap.form == "card_order"]
    assert len(by) == 1 and 'the card ranks by a ("CPU")' in by[0].told
    assert 'answers b ("memory")' in by[0].told and 'covers ["a"]' in by[0].told
    # the measure itself is then answered by no claim either
    assert any(gap.form == "card_measure" and gap.told.startswith('the card\'s measure a ("CPU")') for gap in found)


def test_more_rows_than_the_cards_top_n_are_told_as_the_cut_asked(reads):
    ref = reads.result("read_metrics", args={"ordering": {"direction": "desc", "limit": 10}}, period=LAST_WEEK)
    the_card = card("ranking", measures=[CPU], window="last week", order=order("a", "desc", 5))
    found = gaps(reads.env(the_card, drafted("ranking", ref, covers=["a"])), ranking(ref, rows=10))
    assert [gap.form for gap in found] == ["card_order"]
    assert "the card asks for the top 5 and the ranking drawn shows 10: send the ranking draft with top_n 5" in (
        found[0].told)
    assert found[0].said == "More are shown here than the top 5 asked for."


def test_a_table_of_a_read_ordered_by_code_is_a_ranking_of_the_card(reads):
    ref = reads.result("read_table", rows=5, period=LAST_WEEK, summary={"ordered_by": {
        "column": "column_1", "direction": "desc", "limit": 5}})
    the_card = card("ranking", measures=[CPU], window="last week", order=order("a", "desc", 5))
    assert gaps(reads.env(the_card, drafted("count", ref, covers=["a"])), part("count", ref)) == []


def test_an_order_by_the_derived_value_wants_the_derived_column_ordered(reads):
    by_read = reads.result("read_table", rows=3, period=LATEST, summary={"ordered_by": {
        "column": "column_1", "direction": "asc", "limit": 5}}, args={"derived": [{"op": "percent_of"}]})
    by_share = reads.result("read_table", rows=3, period=LATEST, summary={
        "ordered_by": {"column": "derived_1", "direction": "asc", "limit": 5}, "computed": {"derived_1": {}}},
        args={"derived": [{"op": "percent_of"}]})
    the_card = card("ranking", measures=[("a", "free"), ("b", "capacity")],
                    derived={"op": "percent_of", "a": "a", "b": "b"}, order=order("derived", "asc", 5))
    found = gaps(reads.env(the_card, drafted("count", by_read, covers=["a", "b"])), part("count", by_read))
    assert [gap.form for gap in found] == ["card_order"]
    assert 'the card ranks by the value it derives (a ("free") as a percent of b ("capacity"))' in found[0].told
    assert gaps(reads.env(the_card, drafted("count", by_share, covers=["a", "b"])), part("count", by_share)) == []


def test_an_order_the_card_marks_unclear_is_not_demanded(reads):
    ref = reads.result("read_metrics", period=LAST_WEEK)
    the_card = card("ranking", measures=[CPU], window="last week", order=order("a", "desc", 5),
                    unclear=[("order", "most or least")])
    assert gaps(reads.env(the_card, drafted("value", ref, covers=["a"])), part("value", ref)) == []


def test_an_unavailable_claim_naming_the_order_says_why_it_is_not_given(reads):
    ref = reads.result("read_metrics", period=LAST_WEEK)
    the_card = card("ranking", measures=[CPU], window="last week", order=order("a", "desc", 5))
    env = reads.env(the_card, drafted("value", ref, covers=["a"]), drafted("unavailable", covers=["order"]))
    assert gaps(env, part("value", ref), part("unavailable", block="text")) == []


# ----------------------------------------------------------------------------- window

def test_values_read_now_for_a_card_that_names_a_period_are_told_with_the_period(reads):
    ref = reads.result("read_metrics", period=LATEST)
    the_card = card("value", measures=[CPU], names=["app01"], window="last week")
    found = gaps(reads.env(the_card, drafted("value", ref, covers=["a"])), part("value", ref, window=window(LATEST)))
    assert [gap.form for gap in found] == ["card_window"]
    assert found[0].told.startswith(f'the card asks for "last week" and the value claim over {ref} reads the value now')
    assert found[0].said == "What is shown is the value now, not over last week."


def test_values_read_over_a_period_pass_the_window(reads):
    ref = reads.result("read_metrics", period=LAST_WEEK)
    the_card = card("value", measures=[CPU], names=["app01"], window="last week")
    assert gaps(reads.env(the_card, drafted("value", ref, covers=["a"])),
                part("value", ref, window=window(LAST_WEEK))) == []


def test_a_configuration_property_read_now_is_no_gap_of_the_window(reads, store, ctx):
    ref = reads.result("read_properties", period=LATEST)
    the_card = card("value", measures=[("a", "firmware version")], names=["fsw01"], window="last week")
    assert gaps(reads.env(the_card, drafted("property", ref, covers=["a"])), part("property", ref)) == []


def test_a_window_the_card_marks_unclear_is_not_demanded(reads):
    ref = reads.result("read_metrics", period=LATEST)
    the_card = card("value", measures=[CPU], names=["app01"], window="at night",
                    unclear=[("window", "which hours count as night")])
    assert gaps(reads.env(the_card, drafted("value", ref, covers=["a"])),
                part("value", ref, window=window(LATEST))) == []


# ----------------------------------------------------------------------------- filter

ABOVE_80 = {"on": "a", "op": "gt", "value": 80, "unit": "%"}


def test_a_condition_no_claim_applied_is_told_with_the_cards_condition(reads):
    listing = reads.result("list_objects", period=None)
    the_card = card("filter", measures=[CPU], kind_words="VMs", filters=[ABOVE_80])
    found = gaps(reads.env(the_card, drafted("count", listing, covers=["a"])), part("count", listing))
    assert [gap.form for gap in found] == ["card_filter"]
    assert 'passes a ("CPU") gt 80 %' in found[0].told and "read_metrics filter" in found[0].told
    assert found[0].said == "The condition asked for is not applied here."


@pytest.mark.parametrize("how", ["filter", "judged", "none_passed", "narrowed set"])
def test_a_read_a_condition_kept_part_of_passes_the_filter(reads, how):
    the_card = card("filter", measures=[CPU], kind_words="VMs", filters=[ABOVE_80])
    if how == "filter":
        ref = reads.result("read_metrics", args={"filter": {"op": "gt", "value": 80}})
    elif how == "judged":
        ref = reads.result("read_table", summary={"judged": {"passed": 1, "not_passed": 1}})
    elif how == "none_passed":
        ref = reads.result("read_metrics", args={"filter": {"op": "gt", "value": 80}}, rows=0)
    else:
        kept = reads.selection("narrow_selection", args={"conditions": [{"key": "cpu", "op": "gt", "value": 80}]})
        ref = reads.result("read_metrics", selection_ref=kept)
    kind = "none_passed" if how == "none_passed" else "count"
    assert gaps(reads.env(the_card, drafted(kind, ref, covers=["a"])), part(kind, ref)) == []


def test_the_fill_a_forecast_is_read_for_is_no_condition_of_the_card(reads):
    ref = reads.result("capacity_forecast", args={"level": 90}, period=None)
    the_card = card("filter", measures=[("a", "days to full")], kind_words="pools",
                    filters=[{"on": "a", "op": "lt", "value": 30, "unit": "days"}])
    found = gaps(reads.env(the_card, drafted("count", ref, covers=["a"])), part("count", ref))
    assert [gap.form for gap in found] == ["card_filter"]
    words = reads.result("platform_events", args={"text": "link down"}, period=TODAY)
    assert gaps(reads.env(the_card, drafted("count", words, covers=["a"])), part("count", words)) == []


def test_a_ranking_cut_is_no_condition_of_the_card(reads):
    ref = reads.result("read_metrics", args={"ordering": {"direction": "desc", "limit": 5}},
                       narrowed="ranking: the 5 highest CPU first")
    the_card = card("filter", measures=[CPU], kind_words="VMs", filters=[ABOVE_80])
    found = gaps(reads.env(the_card, drafted("ranking", ref, covers=["a"])), ranking(ref))
    assert [gap.form for gap in found] == ["card_filter"]


# ----------------------------------------------------------------------------- derived

SHARE = {"op": "percent_of", "a": "a", "b": "b"}
FREE_AND_TOTAL = [("a", "free space"), ("b", "capacity")]


def test_a_derived_value_no_claim_computed_is_told_with_its_operands(reads):
    ref = reads.result("read_metrics", period=LATEST)
    the_card = card("value", measures=FREE_AND_TOTAL, kind_words="datastores", derived=SHARE)
    found = gaps(reads.env(the_card, drafted("count", ref, covers=["a", "b"])), part("count", ref))
    assert [gap.form for gap in found] == ["card_derived"]
    assert 'computed from a ("free space") and b ("capacity")' in found[0].told and "derived percent_of" in (
        found[0].told)
    assert found[0].said == "Free space as a percent of capacity is not computed here."


@pytest.mark.parametrize("tool", ["read_table", "read_capacity_table"])
def test_a_table_with_a_derived_column_passes_the_derived_value(reads, tool):
    ref = reads.result(tool, period=LATEST, args={"derived": [{"op": "percent_of", "a": "column_1", "b": "column_2"}]})
    the_card = card("value", measures=FREE_AND_TOTAL, kind_words="datastores", derived=SHARE)
    assert gaps(reads.env(the_card, drafted("count", ref, covers=["a", "b"])), part("count", ref)) == []


def test_a_growth_wants_a_change_and_a_read_of_two_periods_gives_it(reads):
    the_card = card("trend", measures=[("a", "free space")], kind_words="aggregates", window="since monday",
                    derived={"op": "per_day", "a": "a", "b": None})
    plain = reads.result("read_metrics", period=LAST_WEEK)
    found = gaps(reads.env(the_card, drafted("count", plain, covers=["a"])), part("count", plain))
    assert "card_derived" in [gap.form for gap in found]
    assert "no claim gives a change: read it with compare_period" in told(found)
    changed = reads.result("read_metrics", period=LAST_WEEK, args={
        "compare_period": {"kind": "start_to_end"}, "ordering": {"by": "change_per_day", "direction": "asc",
                                                                 "limit": 10}})
    assert gaps(reads.env(the_card, drafted("count", changed, covers=["a"])), part("count", changed)) == []


# ----------------------------------------------------------------------------- group_by

def test_figures_per_group_no_claim_gave_are_told_with_the_cards_grouping(reads):
    listing = reads.result("list_objects", period=None)
    the_card = card("group", measures=[("a", "firmware version")], kind_words="tape drives",
                    group_by="firmware version")
    found = gaps(reads.env(the_card, drafted("count", listing, covers=["a"])), part("count", listing))
    assert [gap.form for gap in found] == ["card_group"]
    assert 'per "firmware version"' in found[0].told and "aggregate_objects group_by" in found[0].told
    assert found[0].said == "The grouping asked for (by firmware version) is not given here."


@pytest.mark.parametrize("tool,args,kind", [
    ("aggregate_objects", {"operation": "count", "group_by": {"key": "firmware"}}, "count"),
    ("distribution", {}, "distribution"),
    ("aggregate_related", {"statistic": "count"}, "count"),
])
def test_a_grouped_aggregate_or_a_distribution_passes_the_grouping(reads, tool, args, kind):
    ref = reads.result(tool, args=args, period=None)
    the_card = card("group", measures=[("a", "firmware version")], kind_words="tape drives",
                    group_by="firmware version")
    assert gaps(reads.env(the_card, drafted(kind, ref, covers=["a"])), part(kind, ref)) == []


# ----------------------------------------------------------------------------- measures

def test_a_measure_no_claim_covers_is_told_by_its_id_and_words(reads):
    ref = reads.result("read_metrics")
    the_card = card("value", measures=[CPU, MEMORY], names=["app01"], window="today")
    found = gaps(reads.env(the_card, drafted("value", ref, covers=["a"])), part("value", ref, window=window(
        {"kind": "calendar", "calendar": "today"})))
    assert [gap.form for gap in found] == ["card_measure"]
    assert found[0].told == ('the card\'s measure b ("memory") is answered by no claim: draft the claim that gives it '
                             'with covers ["b"] (read it first when nothing read gives it), or unavailable with covers '
                             '["b"] saying why it cannot be read')
    assert found[0].said == "Memory is not given here."


def test_an_unavailable_claim_covering_a_measure_answers_it(reads):
    ref = reads.result("read_metrics")
    the_card = card("value", measures=[CPU, MEMORY], names=["app01"], window="today")
    env = reads.env(the_card, drafted("value", ref, covers=["a"]), drafted("unavailable", covers=["b"]))
    assert gaps(env, part("value", ref, window=window({"kind": "calendar", "calendar": "today"})),
                part("unavailable", block="text")) == []


def test_a_measure_the_card_marks_unclear_is_not_demanded(reads):
    ref = reads.result("read_metrics")
    the_card = card("value", measures=[CPU, MEMORY], names=["app01"],
                    unclear=[("b", "configured memory or memory usage")])
    assert gaps(reads.env(the_card, drafted("value", ref, covers=["a"])), part("value", ref)) == []


def test_drafts_code_made_name_no_covers_and_are_not_held_to_them(reads):
    ref = reads.result("aggregate_objects", args={"operation": "sum"}, period=None)
    the_card = card("value", measures=[("a", "CPU cores")], kind_words="ESXi hosts")
    assert gaps(reads.env(the_card, drafted("value", ref), programmatic=True), part("value", ref)) == []
    assert [gap.form for gap in gaps(reads.env(the_card, drafted("value", ref)), part("value", ref))] == [
        "card_measure"]


# ----------------------------------------------------------------------------- forms

def test_how_many_wants_a_count_claim(reads):
    ref = reads.result("read_metrics", args={"ordering": {"direction": "desc", "limit": 5}})
    the_card = card("count", kind_words="VMs")
    found = gaps(reads.env(the_card, drafted("ranking", ref)), ranking(ref))
    assert [gap.form for gap in found] == ["card_form"]
    assert found[0].told.startswith("the card asks how many and no count claim gives it")
    assert found[0].said == "How many there are is not given here."
    listing = reads.result("list_objects", period=None)
    assert gaps(reads.env(the_card, drafted("count", listing)), part("count", listing)) == []


def test_a_forecast_wants_a_forecast_claim_or_a_read_of_ngs_forecast(reads):
    the_card = card("forecast", measures=[("a", "capacity")], kind_words="pools")
    now = reads.result("read_capacity_table", period=LATEST)
    found = gaps(reads.env(the_card, drafted("count", now, covers=["a"])), part("count", now))
    assert [gap.form for gap in found] == ["card_form"] and "read capacity_forecast" in found[0].told
    forecast = reads.result("capacity_forecast", period=None)
    assert gaps(reads.env(the_card, drafted("ranking", forecast, covers=["a"])), ranking(forecast)) == []


def test_a_trend_wants_a_course_or_a_change(reads):
    the_card = card("trend", measures=[CPU], names=["app01"], window="last week")
    one_value = reads.result("read_metrics", period=LAST_WEEK)
    found = gaps(reads.env(the_card, drafted("value", one_value, covers=["a"])),
                 part("value", one_value, block="value", window=window(LAST_WEEK)))
    assert [gap.form for gap in found] == ["card_form"]
    assert "no claim shows a course or a change" in found[0].told
    course = reads.result("read_series", period=LAST_WEEK)
    assert gaps(reads.env(the_card, drafted("value", course, covers=["a"])),
                part("value", course, block="timeseries", window=window(LAST_WEEK))) == []


def test_a_comparison_wants_every_side(reads):
    the_card = card("compare", measures=[CPU], names=["app01", "app02"], window="today")
    first = reads.result("read_metrics")
    found = gaps(reads.env(the_card, drafted("value", first, covers=["a"])),
                 part("value", first, subject={"object_refs": ["o_1"]}))
    assert [gap.form for gap in found] == ["card_form"] and "the drafts give one side" in found[0].told
    second = reads.result("read_metrics")
    env = reads.env(the_card, drafted("value", first, covers=["a"]), drafted("value", second, covers=["a"]))
    assert gaps(env, part("value", first, subject={"object_refs": ["o_1"]}),
                part("value", second, subject={"object_refs": ["o_2"]})) == []


# ----------------------------------------------------------------------------- the check and the gaps of the ask

def test_a_question_answered_from_the_manual_is_held_to_nothing_of_the_data(reads):
    the_card = card("explain", measures=[("a", "CPU ready")])
    assert gaps(reads.env(the_card), part("doc_answer", block="text")) == []


def test_the_cards_gaps_join_the_gaps_of_the_ask_and_nothing_joins_without_a_card(reads):
    ref = reads.result("read_metrics", period=LATEST)
    parts = [part("value", ref, window=window(LATEST))]
    the_card = card("value", measures=[CPU, MEMORY], names=["app01"], window="last week")
    with_card = coverage_gaps(Composed(parts=parts), reads.env(the_card, drafted("value", ref, covers=["a"])))
    assert [gap.form for gap in with_card] == ["card_window", "card_measure"]
    assert coverage_gaps(Composed(parts=parts), reads.env(None)) == []


def test_an_answer_that_asks_back_or_reads_nothing_is_held_to_nothing_of_the_card(reads):
    the_card = card("value", measures=[CPU], names=["app01"], window="last week")
    env = reads.env(the_card)
    question = part("question", block="question")
    assert coverage_gaps(Composed(parts=[question]), env) == []
    failed = part("value", "r_9")
    failed.claim["verification"]["passed"] = False
    assert coverage_gaps(Composed(parts=[failed]), env) == []
