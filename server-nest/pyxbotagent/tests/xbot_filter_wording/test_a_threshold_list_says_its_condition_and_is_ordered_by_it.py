"""A threshold listing says the condition it tested and keeps its rows by the tested value, wherever they are read."""

from __future__ import annotations

import pytest

from pyxbotagent.compose import page_of

from .conftest import CPU_KEY, LAST_DAY, SCOPE, column, in_czech, names, only, table_of

QUESTION = "Give me a list of Nutanix VMs with average CPU% above 25% over the last 24 hours."
#: The 10 of the lab's 30 Nutanix VMs above 25 %, in the order NG returned them, which is by item id.
PASSED = {("b3f6f7c7-4004-4abc-90ab-000000010004", "vm-oracle-prod-01"): 28.21697705464911,
          ("b3f6f7c7-4007-4abc-90ab-000000010007", "vm-app-web-002"): 29.038279828792657,
          ("b3f6f7c7-400c-4abc-90ab-00000001000c", "vm-vdi-pool-001"): 26.88372904980224,
          ("b3f6f7c7-400f-4abc-90ab-00000001000f", "vm-vdi-pool-004"): 26.358138845357317,
          ("b3f6f7c7-4011-4abc-90ab-000000010011", "vm-vdi-pool-006"): 25.815385193442616,
          ("b3f6f7c7-4015-4abc-90ab-000000010015", "vm-monitoring-graf"): 28.19632916367427,
          ("b3f6f7c7-4016-4abc-90ab-000000010016", "vm-ad-dc-01"): 25.61654737851345,
          ("b3f6f7c7-4018-4abc-90ab-000000010018", "vm-ci-jenkins-001"): 29.09394768106814,
          ("b3f6f7c7-4019-4abc-90ab-000000010019", "vm-ci-runner-001"): 27.236287011668242,
          ("b3f6f7c7-401b-4abc-90ab-00000001001b", "vm-fileserver-01"): 27.343520298735193}
HIGHEST_FIRST = ["vm-ci-jenkins-001", "vm-app-web-002", "vm-oracle-prod-01", "vm-monitoring-graf", "vm-fileserver-01",
                 "vm-ci-runner-001", "vm-vdi-pool-001", "vm-vdi-pool-004", "vm-vdi-pool-006", "vm-ad-dc-01"]
CONDITION = "average CPU % above 25 %"
TITLE = f"10 Nutanix VMs on NTNX-57A7B317-NUTANIX-1 with {CONDITION} in the last 24 hours, ending now, of 30 checked"


def _args(measure: str, flt: dict, **more) -> dict:
    return {"subject": {"scope": SCOPE}, "measure_ref": measure, "period": LAST_DAY, "filter": flt, **more}


def _nutanix_list(bench, sentence: str | None = QUESTION) -> tuple[dict, object]:
    """The .40 turn: read_metrics with the average above 25 % over the last 24 hours, then one count drafted."""
    measure = bench.cpu()
    bench.aggregate(PASSED, op="gt", threshold=25, statistic="avg", checked=30)
    read = bench.run("read_metrics", _args(measure, {"op": "gt", "value": 25}, values="avg"), sentence=sentence)
    message = bench.compose({"kind": "count", "result_refs": [read.refs_out.result_ref]},
                            asked=[{"form": "which", "about": [read.refs_out.selection_ref]}])
    return message, read


@pytest.mark.parametrize("sentence", [QUESTION, None])
def test_the_nutanix_list_says_average_above_25_of_30_and_shows_the_highest_first(bench, sentence):
    message, _read = _nutanix_list(bench, sentence)

    claim = only(message)
    assert claim["verification"]["passed"] and claim["count"] == 10, claim
    assert claim["text"].startswith(f"10 Nutanix VMs with {CONDITION} (of the 30 checked) in the last 24 hours")
    table = table_of(message)
    assert table["title"] == TITLE
    assert "passed" not in table["title"] and "passed" not in claim["text"]
    assert names(table) == HIGHEST_FIRST
    values = column(table, "value")
    assert values == sorted(values, reverse=True)
    assert table["config"]["order"] == "highest average CPU % first"


@pytest.mark.parametrize("rule, name", [("first", HIGHEST_FIRST[0]), ("last", HIGHEST_FIRST[-1])])
def test_a_row_picked_or_paged_by_its_place_is_the_row_shown_there(bench, store, ctx, rule, name):
    message, read = _nutanix_list(bench)
    selection = store.get_selection(ctx, read.refs_out.selection_ref)
    bench.allow(selection.item_ids, times=2)

    picked = bench.run("pick_from_result", {"result_ref": read.refs_out.result_ref, "rule": rule})
    page = bench.run("read_result", {"result_ref": read.refs_out.result_ref})

    assert names(table_of(message))[0 if rule == "first" else -1] == name
    assert picked.summary["picked"]["row"]["name"] == name
    assert [one.name for one in picked.refs_out.object_refs] == [name]
    assert [row["name"] for row in read.rows] == [row["name"] for row in page.rows] == HIGHEST_FIRST
    assert selection.item_ids == [item for shown in HIGHEST_FIRST for (item, one) in PASSED if one == shown]
    assert selection.order.direction == "desc" and "XorMon returned" not in page.page.order


def test_every_later_page_of_the_list_keeps_the_order_shown(bench, store, ctx, clock):
    measure = bench.cpu()
    many = {(f"vm-{n:02d}", f"vm-{n:02d}"): 25.5 + (n * 7) % 25 for n in range(25)}
    bench.aggregate(many, op="gt", threshold=25, statistic="avg", checked=40)
    read = bench.run("read_metrics", _args(measure, {"op": "gt", "value": 25}, values="avg"), sentence=QUESTION)
    table = table_of(bench.compose({"kind": "count", "result_refs": [read.refs_out.result_ref]}))
    assert len(table["config"]["rows_inline"]) == 20 and table["config"]["total_rows"] == 25

    result = store.get_result(ctx, read.refs_out.result_ref)
    data = store.read_result_data(ctx, result.ref)
    first, rest = (page_of(result, data, offset=offset, limit=20, access_checked_at=clock())
                   for offset in (0, 20))
    shown = [row[0]["text"] for row in table["config"]["rows_inline"]]
    key = [one["key"] for one in first["columns"]].index("name")
    assert [row[key]["text"] for row in first["rows"]] == shown
    later = [row[key]["text"] for row in rest["rows"]]
    ordered = sorted(many.items(), key=lambda one: one[1], reverse=True)
    assert shown + later == [name for (_item, name), _value in ordered]


def test_a_list_below_a_threshold_shows_the_lowest_first(bench):
    measure = bench.cpu()
    low = {(f"vm-idle-{n}", f"vm-idle-{n}"): value for n, value in enumerate((4.5, 0.2, 3.1, 1.75))}
    bench.aggregate(low, op="lt", threshold=5, statistic="avg", checked=30)
    read = bench.run("read_metrics", _args(measure, {"op": "lt", "value": 5}, values="avg"),
                     sentence="Which Nutanix VMs had an average CPU% below 5% over the last 24 hours?")

    message = bench.compose({"kind": "count", "result_refs": [read.refs_out.result_ref]})

    table = table_of(message)
    assert names(table) == ["vm-idle-1", "vm-idle-3", "vm-idle-2", "vm-idle-0"]
    assert table["config"]["order"] == "lowest average CPU % first"
    assert table["title"].startswith("4 Nutanix VMs on NTNX-57A7B317-NUTANIX-1 with average CPU % below 5 % in the "
                                     "last 24 hours")
    assert table["title"].endswith(", of 30 checked")
    assert only(message)["text"].startswith("4 Nutanix VMs with average CPU % below 5 % (of the 30 checked)")


def test_none_passing_says_the_same_condition_the_list_says(bench):
    measure = bench.cpu()
    bench.aggregate({}, op="gt", threshold=25, statistic="avg", checked=30, passed=0)
    read = bench.run("read_metrics", _args(measure, {"op": "gt", "value": 25}, values="avg"), sentence=QUESTION)

    for kind in ("count", "none_passed"):
        claim = only(bench.compose({"kind": kind, "result_refs": [read.refs_out.result_ref]}))
        assert claim["kind"] == "none_passed" and claim["verification"]["passed"], claim
        assert claim["text"].startswith(f'None of the 30 objects matched "{CONDITION}", in the last 24 hours')


def test_a_ranking_with_a_threshold_keeps_the_order_it_was_ranked_in(bench, store, ctx, clock):
    measure = bench.cpu()
    lowest = {(f"vm-{n}", f"vm-{n}"): value for n, value in enumerate((25.2, 25.9, 26.4, 27.0))}
    bench.aggregate(lowest, op="gt", threshold=25, statistic="avg", checked=30, passed=10,
                    ordering={"direction": "asc", "limit": 8})
    read = bench.run("read_metrics", _args(measure, {"op": "gt", "value": 25}, values="avg",
                                           ordering={"direction": "asc", "limit": 3}),
                     sentence="Which 3 Nutanix VMs had the lowest CPU among those above 25 % over the last 24 hours?")

    message = bench.compose({"kind": "ranking", "result_refs": [read.refs_out.result_ref], "top_n": 3})

    assert only(message)["verification"]["passed"]
    assert names(table_of(message)) == ["vm-0", "vm-1", "vm-2"]
    result = store.get_result(ctx, read.refs_out.result_ref)
    page = page_of(result, store.read_result_data(ctx, result.ref), access_checked_at=clock())
    key = [one["key"] for one in page["columns"]].index("name")
    assert [row[key]["text"] for row in page["rows"]] == ["vm-0", "vm-1", "vm-2"]


def test_the_condition_and_both_numbers_are_said_in_czech(bench):
    message, _read = _nutanix_list(bench)
    english = only(message)["text"]
    czech_text = english.replace(f"10 Nutanix VMs with {CONDITION} (of the 30 checked) in the last 24 hours, ending "
                                 "now", "10 Nutanix VM s průměrným CPU % nad 25 % (z 30 zkontrolovaných) za "
                                 "posledních 24 hodin, končících nyní")
    czech_title = ("10 Nutanix VM na NTNX-57A7B317-NUTANIX-1 s průměrným CPU % nad 25 % za posledních 24 hodin, "
                   "končících nyní, z 30 zkontrolovaných")
    assert czech_text != english

    said = in_czech(message, {english: czech_text, TITLE: czech_title})

    assert said.ok, said.note
    table = table_of(said.message)
    assert table["title"] == czech_title and table["fallback_text"] == czech_text
    assert names(table) == HIGHEST_FIRST


def test_counterexample_a_czech_title_that_drops_the_threshold_stays_english(bench):
    message, _read = _nutanix_list(bench)
    said = in_czech(message, {TITLE: "10 Nutanix VM na NTNX-57A7B317-NUTANIX-1 s vysokým CPU, z 30 zkontrolovaných"})
    assert not said.ok and said.note.startswith("answer kept in English: saying it in cs changed")
    assert table_of(said.message)["title"] == TITLE


def test_counterexample_a_list_without_a_threshold_keeps_ngs_order_and_names_no_condition(bench):
    measure = bench.cpu()
    bench.aggregate(PASSED, checked=10)
    read = bench.run("read_metrics", {"subject": {"scope": SCOPE}, "measure_ref": measure, "period": LAST_DAY,
                                      "values": "avg"},
                     sentence="Show the average CPU of the Nutanix VMs over the last 24 hours.")

    table = table_of(bench.compose({"kind": "count", "result_refs": [read.refs_out.result_ref]}))

    assert names(table) == [name for _item, name in PASSED]
    assert table["config"]["order"] == "in the order XorMon returned them"
    assert "above" not in table["title"] and "checked" not in table["title"]


def test_counterexample_a_value_shown_that_is_not_the_one_tested_is_not_ordered_by(bench):
    measure = bench.cpu()
    bench.aggregate(PASSED, op="gt", threshold=25, statistic="max", shown="avg", checked=30)
    read = bench.run("read_metrics", _args(measure, {"op": "gt", "value": 25, "sample": "any"}, values="avg"))

    table = table_of(bench.compose({"kind": "count", "result_refs": [read.refs_out.result_ref]}))

    # the peak was tested and the average is shown: the rows are not ordered by a value the table does not hold
    assert "peak CPU % above 25 %" in table["title"]
    assert names(table) == [name for _item, name in PASSED]
    assert table["config"]["order"] == "in the order XorMon returned them"
    assert CPU_KEY not in table["title"]
