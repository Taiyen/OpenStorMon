"""The typed .40 turn (7. 10.): volumes listed and drafted before any metric was read, sent back for the metric
samples, then one table over the same set. The draft over that table names the set the table was read over, and
the declared quantity lists several measures over the week, sorted by one of them; the table answers it."""

from __future__ import annotations

import json
from typing import Any

import pytest

from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent import prompt
from pyxbotagent.agent.runner import better, default_registry, run_turn
from pyxbotagent.catalog import load_catalog
from pyxbotagent.core import schemas
from pyxbotagent.core.config import Config
from pyxbotagent.core.context import ModelConfig
from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.core.runtime import Runtime
from pyxbotagent.testing import ask_request, credentials
from pyxbotagent.compose import ComposeEnv, compose_answer
from pyxbotagent.compose.asked import Gap, coverage_gaps
from pyxbotagent.testing import StaticCatalog

from . import conftest
from .conftest import LAST_WEEK, Estate, call_with

SCOPE = {"platform": "compellent", "kind": "volume"}
VOLUMES = [("vol-1", "Volume 1", "SIM - compellent"), ("vol-2", "Volume 2", "SIM - compellent"),
           ("vol-3", "Volume 3", "SIM - compellent - 2")]
METRICS = {"io_read": ("IO Read", "IOPS", [120.0, 80.0, 40.0]), "io_write": ("IO Write", "IOPS", [60.0, 90.0, 30.0]),
           "read_latency": ("Latency Read", "millisecond", [1.5, 2.5, 0.5]),
           "write_latency": ("Latency Write", "millisecond", [3.0, 1.0, 2.0]),
           "data_read": ("Data Read", "bytes_per_second", [5e6, 2e6, 1e6]),
           "data_write": ("Data Write", "bytes_per_second", [3e6, 4e6, 1e6])}
SENTENCE = ("Show me a table of all storage volumes from Compellent, including the average values for read IOPS, "
            "write IOPS, read latency, and write latency over the last 7 days. Sort by write latency.")
LISTED = ("average read IOPS, write IOPS, read latency and write latency over the last 7 days, sorted by write "
          "latency")
NOT_SHOWN = "The requested metric samples are not shown in this answer."


@pytest.fixture
def estate(fake_ng, monkeypatch) -> Estate:
    monkeypatch.setitem(conftest.SHORTCUTS, "IOPS", "IOPS")
    monkeypatch.setitem(conftest.SHORTCUTS, "millisecond", "ms")
    monkeypatch.setitem(conftest.SHORTCUTS, "bytes_per_second", "B/s")
    made = Estate(fake_ng, class_="storage", platform="compellent", kind="volume", members=VOLUMES,
                  metrics={key: (label, unit, {one[0]: value for one, value in zip(VOLUMES, values)})
                           for key, (label, unit, values) in METRICS.items()},
                  properties={"read_cache": ("Read Cache", None, "string", {one[0]: "enabled" for one in VOLUMES})},
                  labels=("Storage", "Dell Compellent", "Volume"))
    made.table()
    return made


def _steps(quantity: str, refs: dict[str, Any], *, limit: int = 3) -> list[Any]:
    """Offer, listing, a count drafted over the listing, then the table and a count over it naming the listing's set."""
    def asked() -> list[dict[str, Any]]:
        return [{"form": "which", "about": [refs["set"]], "evidence": "metric", "quantity": quantity}]

    def offered(answer: dict[str, Any]) -> dict[str, Any]:
        refs["columns"] = [[next(one["ref"] for one in answer["refs_out"]["measure_refs"] if one["label"] == label)]
                           for label, _unit, _values in METRICS.values()]
        return {"scope": SCOPE}

    def listed(answer: dict[str, Any]) -> dict[str, Any]:
        refs.update(set=answer["refs_out"]["selection_ref"], listing=answer["refs_out"]["result_ref"])
        return {"claims": [{"kind": "count", "result_refs": [refs["listing"]],
                            "subject": {"selection_ref": refs["set"]}}], "asked": asked(), "language": "en"}

    return [tool_calls(("capabilities", {"scope": SCOPE, "kind_of": "metrics"})),
            call_with("list_objects", offered),
            call_with("compose_answer", listed),
            lambda request: tool_calls(("read_table", {
                "selection_ref": refs["set"], "columns": refs["columns"], "period": LAST_WEEK, "values": "avg",
                "order_by": {"column": "column_4", "direction": "desc", "limit": limit}})),
            call_with("compose_answer", lambda answer: {
                "claims": [{"kind": "count", "result_refs": [answer["refs_out"]["result_ref"]],
                            "subject": {"selection_ref": refs["set"]}}], "asked": asked(), "language": "en"})]


def _table(message: dict[str, Any]) -> dict[str, Any]:
    return next(block for block in message["blocks"] if block["type"] == "table")


def _labels(message: dict[str, Any]) -> list[str]:
    return [column["label"].split(",")[0] for column in _table(message)["config"]["columns"]]


def _flagged(run, ctx, store, clock, labels: tuple[str, ...], quantities: list[str],
             scope: dict[str, str] = SCOPE, catalog: StaticCatalog | None = None) -> dict[str, bool]:
    """Whether the metric samples are still asked of one avg table of the week over these columns, per quantity."""
    held = run("list_objects", {"scope": scope})
    measures = run("capabilities", {"scope": scope}).refs_out.measure_refs
    columns = [[next(one.ref for one in measures if one.label == label)] for label in labels]
    ref = run("read_table", {"selection_ref": held.refs_out.selection_ref, "columns": columns, "period": LAST_WEEK,
                             "values": "avg"}).refs_out.result_ref
    out = {}
    for quantity in quantities:
        env = ComposeEnv(ctx=ctx, store=store, ng=None, clock=clock, turn_seq=1, catalog=catalog or StaticCatalog(),
                         fresh_results={ref},
                         asked=[{"form": "which", "about": [], "evidence": "metric", "quantity": quantity}])
        composed = compose_answer([{"kind": "count", "result_refs": [ref]}], env)
        out[quantity] = NOT_SHOWN in [gap.said for gap in coverage_gaps(composed, env)]
    return out


def test_a_draft_naming_the_set_the_table_was_read_over_keeps_the_table(estate, turn):
    refs: dict[str, Any] = {}
    message, _model = turn(SENTENCE, _steps("write latency", refs))
    assert [claim["verification"]["passed"] for claim in message["claims"]] == [True], message["claims"]
    assert {"IO Read", "IO Write", "Latency Read", "Latency Write"} <= set(_labels(message)), _labels(message)
    assert NOT_SHOWN not in json.dumps(message)


def test_a_draft_naming_a_set_the_table_kept_only_part_of_stays_refused(estate, run, ctx, store, clock):
    held = run("list_objects", {"scope": SCOPE})
    measures = run("capabilities", {"scope": SCOPE, "kind_of": "metrics"}).refs_out.measure_refs
    columns = [[one.ref] for one in measures if one.label in ("IO Read", "Latency Write")]
    estate.table(values="avg")
    shapes = {"whole": {"order_by": {"column": "column_2", "direction": "desc", "limit": 3}},
              "cut to 2": {"order_by": {"column": "column_2", "direction": "desc", "limit": 2}},
              "filtered to 2": {"filter": [{"column": "column_1", "op": "gt", "value": 50}]}}
    reads = {name: run("read_table", {"selection_ref": held.refs_out.selection_ref, "columns": columns,
                                      "period": LAST_WEEK, "values": "avg", **shape})
             for name, shape in shapes.items()}
    env = ComposeEnv(ctx=ctx, store=store, ng=None, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={one.refs_out.result_ref for one in reads.values()})
    passed = {name: compose_answer([{"kind": "count", "result_refs": [read.refs_out.result_ref],
                                     "subject": {"selection_ref": held.refs_out.selection_ref}}],
                                   env).parts[0].claim["verification"]["passed"] for name, read in reads.items()}
    # the whole set read into the table is its subject; the two a cut or a filter kept are not the three it names
    assert passed == {"whole": True, "cut to 2": False, "filtered to 2": False}


def test_a_table_answers_every_measure_the_quantity_lists_over_the_window_it_says(estate, turn):
    refs: dict[str, Any] = {}
    message, _model = turn(SENTENCE, _steps(LISTED, refs))
    assert [claim["verification"]["passed"] for claim in message["claims"]] == [True], message["claims"]
    assert {"IO Read", "IO Write", "Latency Read", "Latency Write"} <= set(_labels(message)), _labels(message)
    assert NOT_SHOWN not in json.dumps(message)


ALL = tuple(label for label, _unit, _values in METRICS.values())


def test_a_measure_no_column_shows_or_another_window_or_statistic_still_lacks_its_samples(estate, run, ctx, store,
                                                                                       clock):
    quantities = [LISTED, "average read and write latency over the last 7 days",
                  "average read IOPS, write IOPS and queue depth over the last 7 days",
                  "peak read IOPS and write latency over the last 7 days",
                  "average read IOPS and write latency today",
                  "average read IOPS and write latency over the last hour"]
    flagged = _flagged(run, ctx, store, clock, ALL, quantities)
    assert [flagged[one] for one in quantities] == [False, False, True, True, True, True], flagged


def test_every_statistic_and_window_the_quantity_says_must_be_the_reads(estate, run, ctx, store, clock):
    quantities = ["minimum, average and maximum write latency over the last 7 days",
                  "average and peak read IOPS over the last 7 days",
                  "average read IOPS and peak write latency over the last 7 days",
                  "average read IOPS over the last 7 days and write latency over the last hour",
                  "average read IOPS and write latency over the last 7 days and today",
                  "daily average read IOPS and write latency over the last 7 days"]
    assert all(_flagged(run, ctx, store, clock, ALL, quantities).values())


def test_a_direction_alone_takes_the_measure_beside_it(estate, run, ctx, store, clock):
    assert _flagged(run, ctx, store, clock, ("IO Read", "Latency Write"),
                    ["IOPS read and write over the last 7 days", "read IOPS and write over the last 7 days"]) == {
        "IOPS read and write over the last 7 days": True, "read IOPS and write over the last 7 days": True}
    assert _flagged(run, ctx, store, clock, ("Latency Read", "IO Write"),
                    ["latency read and write over the last 7 days"]) == {
        "latency read and write over the last 7 days": True}
    assert _flagged(run, ctx, store, clock, ALL, ["IOPS read and write over the last 7 days"]) == {
        "IOPS read and write over the last 7 days": False}


def test_a_measure_shown_only_as_a_property_is_no_metric_sample(estate, run, ctx, store, clock):
    assert _flagged(run, ctx, store, clock, ("Read Cache", "Latency Write"),
                    ["read cache and write latency over the last 7 days", "write latency over the last 7 days"]) == {
        "read cache and write latency over the last 7 days": True, "write latency over the last 7 days": False}


def test_the_order_the_model_reads_says_which_end_comes_first_when_none_is_said():
    registry = default_registry()
    offered = {one["name"]: one for one in prompt.tool_schemas(registry, prompt.offered_tools(registry))}
    assert "(order_by: 'lowest first', 'top N by X'; 'sort by X' is highest first, text A to Z)" in offered[
        "read_table"]["description"]
    assert "With no direction said ('sort by X'): desc, highest first." in json.dumps(
        offered["read_metrics"]["parameters"]["properties"]["ordering"])


def test_the_window_and_the_kind_read_said_beside_the_measures_name_no_measure(estate, run, ctx, store, clock):
    given = ["average read IOPS, write IOPS, read latency and write latency in the last 7 days",
             "average read IOPS, write IOPS, read latency and write latency from the last 7 days",
             # the .40 quantity (58f90569)
             "average read IOPS, write IOPS, read latency, write latency of volumes over the last 7 days, sorted by "
             "write latency",
             "average write latency per volume during the last 7 days",
             "average read IOPS and write latency for the volumes over the last 7 days"]
    lacking = ["average read IOPS and queue depth of volumes in the last 7 days",
               "average read IOPS and write latency of queue depth over the last 7 days",
               "average read IOPS and write latency in the last hour"]
    flagged = _flagged(run, ctx, store, clock, ALL, given + lacking)
    assert [flagged[one] for one in given + lacking] == [False] * len(given) + [True] * len(lacking), flagged



@pytest.mark.parametrize("platform, kind, label, flagged, given", [
    ("nutanix", "host_vm", "VM", ["average IO read per host over the last 7 days",
                                  "average IO read of the host over the last 7 days"], []),
    ("power", "server_vm", "VM", ["average IO read per server over the last 7 days"],
     ["average IO read per server vm over the last 7 days"]),
    ("eseries", "host_group", "Host Group", ["average IO read per host over the last 7 days"],
     ["average IO read per host group over the last 7 days"]),
    # a guard beside the cases above: the whole kind still names what was read
    ("nutanix", "host", "Host", [], ["average IO read per host over the last 7 days"]),
    ("compellent", "pool", "Pool", ["volumes of the pools with average IO read over the last 7 days"],
     ["pools of SIM - compellent with average IO read over the last 7 days"]),
])
def test_what_was_read_is_said_by_the_whole_name_of_its_kind(fake_ng, run, ctx, store, clock, platform, kind, label,
                                                             flagged, given):
    members = [(f"{kind}-1", f"{kind} 1", "parent 1"), (f"{kind}-2", f"{kind} 2", "parent 2")]
    Estate(fake_ng, class_="storage", platform=platform, kind=kind, members=members,
           metrics={"io_read": ("IO Read", "percent", {"%s-1" % kind: 10.0, "%s-2" % kind: 20.0})},
           labels=("Storage", platform, label)).table()
    said = _flagged(run, ctx, store, clock, ("IO Read",), flagged + given, scope={"platform": platform, "kind": kind})
    assert said == {**{one: True for one in flagged}, **{one: False for one in given}}, said



#: The .40 quantities of 7. 10. (turn 818b6ae9 and the typed run beside it).
BOUND = ("volumes of SIM - eseries and Compellent with average read IOPS, write IOPS, read data, write data, read "
         "latency, write latency over the last 7 days, sorted by write latency")
TYPED = ("storage volumes of SIM - eseries and Compellent with average read/write IOPS, read/write data and read/write "
         "latency over the last 7 days, sorted by write latency")


def test_a_lead_naming_the_kind_listed_names_no_measure_and_read_write_is_two(estate, run, ctx, store, clock):
    other = "queue depth with average read latency over the last 7 days"
    assert _flagged(run, ctx, store, clock, ALL, [BOUND, TYPED, other]) == {BOUND: False, TYPED: False, other: True}
    without = tuple(one for one in ALL if one != "Data Write")
    assert _flagged(run, ctx, store, clock, without, [BOUND, TYPED]) == {BOUND: True, TYPED: True}
    both = "average read/write latency over the last 7 days"
    assert _flagged(run, ctx, store, clock, ("Latency Write",), [both]) == {both: True}
    assert _flagged(run, ctx, store, clock, ("Latency Read", "Latency Write"), [both]) == {both: False}



def test_a_lead_is_cut_only_when_it_is_the_kind_read_of_the_names_it_lists(estate, run, ctx, store, clock):
    kinds = StaticCatalog(kind_words={"pool": [("compellent", "pool")], "volume": [("compellent", "volume")]})
    lacking = ["read IOPS and write IOPS of volumes with write latency over the last 7 days",
               "average read IOPS of the volumes with write latency over the last 7 days",
               "volumes and pools of SIM - compellent with average write latency over the last 7 days",
               "volumes of the pools with average write latency over the last 7 days"]
    given = "volumes of SIM - compellent with average write latency over the last 7 days"
    assert _flagged(run, ctx, store, clock, ("Latency Write",), lacking + [given], catalog=kinds) == {
        **{one: True for one in lacking}, given: False}



#: The .40 volumes as NG keys and labels them, IOPS without a shortcut saying it (7. 10., turns 56ba25bf, f814cece).
NG_KEYS = {"read_io": ("IO Read", "IOPS", [120.0, 80.0, 40.0]), "write_io": ("IO Write", "IOPS", [60.0, 90.0, 30.0]),
           "read": ("Data Read", "bytes_per_second", [5e6, 2e6, 1e6]),
           "write": ("Data Write", "bytes_per_second", [3e6, 4e6, 1e6]),
           "resp_t_r": ("Latency Read", "millisecond", [1.5, 2.5, 0.5]),
           "resp_t_w": ("Latency Write", "millisecond", [3.0, 1.0, 2.0])}
MODEL = ModelConfig(provider="openai", model="gpt-4.1-2025-04-14", endpoint="https://llm.invalid/v1/chat/completions",
                    api_key="sk-placeholder-000000", project_id=None, enabled=True, source="ng-settings")
SIX = ("average read IOPS, write IOPS, read data, write data, read latency, write latency over the last 7 days, "
       "sorted by write latency")


def _ng_volumes(ng) -> Estate:
    made = Estate(ng, class_="storage", platform="compellent", kind="volume", members=VOLUMES,
                  metrics={key: (label, unit, {one[0]: value for one, value in zip(VOLUMES, values)})
                           for key, (label, unit, values) in NG_KEYS.items()},
                  labels=("Storage", "Dell Compellent", "Volume"))
    made.table()
    return made


def test_a_column_shows_the_measure_the_catalogue_binds_its_key_to(fake_ng, run, ctx, store, clock):
    _ng_volumes(fake_ng)
    catalog = load_catalog(None)
    labels = tuple(label for label, _unit, _values in NG_KEYS.values())
    assert _flagged(run, ctx, store, clock, labels, [SIX], catalog=catalog) == {SIX: False}
    # a key bound to another concept, to the other direction, or to one direction for the total stays apart
    for shown, asked in ((("Latency Read",), "average read IOPS over the last 7 days"),
                         (("IO Read",), "average write IOPS over the last 7 days"),
                         (("IO Read",), "average IOPS over the last 7 days")):
        assert _flagged(run, ctx, store, clock, shown, [asked], catalog=catalog) == {asked: True}, asked


def test_the_typed_turn_keeps_the_table_it_read_for_the_metric_samples(fake_ng, store, clock):
    _ng_volumes(fake_ng)
    runtime = Runtime(config=Config(), clock=clock, store=store, catalog=load_catalog(None),
                      ng_factory=lambda ctx, creds: fake_ng)
    refs: dict[str, Any] = {}
    asked = lambda: [{"form": "which", "about": [refs["set"]], "evidence": "inventory",  # noqa: E731
                      "quantity": "storage volumes of the Compellent platform"},
                     {"form": "value", "about": [], "evidence": "metric", "quantity": SIX}]

    def offered(answer: dict[str, Any]) -> dict[str, Any]:
        refs["columns"] = [[one["ref"]] for one in answer["refs_out"]["measure_refs"]
                           if one["label"] in [label for label, _unit, _values in NG_KEYS.values()]]
        return {"scope": SCOPE}

    def listed(answer: dict[str, Any]) -> dict[str, Any]:
        refs.update(set=answer["refs_out"]["selection_ref"], listing=answer["refs_out"]["result_ref"])
        return {"claims": [{"kind": "count", "result_refs": [refs["listing"]],
                            "subject": {"selection_ref": refs["set"]}}], "asked": asked(), "language": "en"}

    steps = [tool_calls(("capabilities", {"scope": SCOPE, "kind_of": "metrics"})),
             call_with("list_objects", offered),
             call_with("compose_answer", listed),
             lambda request: tool_calls(("read_table", {
                 "selection_ref": refs["set"], "columns": refs["columns"], "period": LAST_WEEK, "values": "avg",
                 "order_by": {"column": "column_6", "direction": "desc", "limit": 3}})),
             call_with("compose_answer", lambda answer: {
                 "claims": [{"kind": "count", "result_refs": [answer["refs_out"]["result_ref"]]}], "asked": asked(),
                 "language": "en"})]
    adapter = ScriptedAdapter(steps)
    message = run_turn(ask_request(SENTENCE, credentials=credentials(model=MODEL), turn_token="turn-typed"), runtime,
                       adapter_factory=lambda choice: adapter, registry=default_registry(), environ={})
    assert not schemas.errors(message, "message"), schemas.errors(message, "message")
    assert {"IO Read", "Data Write", "Latency Write"} <= set(_labels(message)), _labels(message)
    assert NOT_SHOWN not in json.dumps(message) and "object inventory" not in json.dumps(message)



def test_a_whole_table_over_a_listed_set_shows_that_inventory_and_keeps_the_listing(estate, run, ctx, store, clock):
    held = run("list_objects", {"scope": SCOPE})
    measures = run("capabilities", {"scope": SCOPE, "kind_of": "metrics"}).refs_out.measure_refs
    columns = [[one.ref] for one in measures if one.label == "Latency Write"]
    tables = {limit: run("read_table", {"selection_ref": held.refs_out.selection_ref, "columns": columns,
                                        "period": LAST_WEEK, "values": "avg",
                                        "order_by": {"column": "column_1", "direction": "desc", "limit": limit}})
              for limit in (3, 2)}
    ask = [{"form": "which", "about": [], "evidence": "inventory", "quantity": "volumes"},
           {"form": "value", "about": [], "evidence": "metric",
            "quantity": "average write latency over the last 7 days"}]

    def env() -> ComposeEnv:
        return ComposeEnv(ctx=ctx, store=store, ng=None, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                          fresh_results={held.refs_out.result_ref,
                                         *(one.refs_out.result_ref for one in tables.values())}, asked=ask)

    def inventory_gap(limit: int) -> bool:
        draft = {"kind": "ranking", "result_refs": [tables[limit].refs_out.result_ref], "top_n": limit}
        composed = compose_answer([draft], env())
        return "The requested object inventory is not shown in this answer." in [
            gap.said for gap in coverage_gaps(composed, env())]

    # the table holds every listed volume; one cut to 2 of 3 is not the inventory
    assert (inventory_gap(3), inventory_gap(2)) == (False, True)
    first_env = env()
    first = compose_answer([{"kind": "count", "result_refs": [held.refs_out.result_ref],
                             "subject": {"selection_ref": held.refs_out.selection_ref}}], first_env)
    gaps = coverage_gaps(first, first_env)
    second_env = first_env.again()
    second = compose_answer([{"kind": "count", "result_refs": [tables[3].refs_out.result_ref]}], second_env)
    assert gaps and not coverage_gaps(second, second_env)
    assert better(second, coverage_gaps(second, second_env), first, gaps, env=second_env)
    # a repair that leaves something new unanswered is not taken
    store.put_object_ref(ctx, ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id="vol-x", platform="compellent",
                                        kind="volume", name="Volume X", verified_by="search", verified_at=clock(),
                                        status="determined", candidates_found=1,
                                        origin=Origin(turn_seq=1, how="named", phrase="Volume X")))
    left = coverage_gaps(second, second_env)
    assert left and not better(second, left, first, gaps, env=second_env)



def test_a_whole_table_keeps_a_listing_never_a_figure_read_over_the_same_set(estate, run, ctx, store, clock):
    held = run("list_objects", {"scope": SCOPE})
    measure = next(one.ref for one in run("capabilities", {"scope": SCOPE, "kind_of": "metrics"}).refs_out.measure_refs
                   if one.label == "Latency Write")
    table = run("read_table", {"selection_ref": held.refs_out.selection_ref, "columns": [[measure]],
                               "period": LAST_WEEK, "values": "avg",
                               "order_by": {"column": "column_1", "direction": "desc", "limit": 3}})
    estate.measured("write_latency")
    figure = run("read_metrics", {"subject": {"selection_ref": held.refs_out.selection_ref}, "measure_ref": measure,
                                  "period": LAST_WEEK, "values": "avg"})
    env = ComposeEnv(ctx=ctx, store=store, ng=None, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={held.refs_out.result_ref, table.refs_out.result_ref, figure.refs_out.result_ref})
    second = compose_answer([{"kind": "count", "result_refs": [table.refs_out.result_ref]}], env)
    closed = [Gap("evidence", "told", "The requested metric samples are not shown in this answer.")]
    taken = {}
    for name, read in (("listing", held), ("figure read over it", figure)):
        first = compose_answer([{"kind": "count", "result_refs": [read.refs_out.result_ref],
                                 "subject": {"selection_ref": held.refs_out.selection_ref}}], env)
        assert first.verified == 1, first.parts[0].claim["verification"]
        taken[name] = better(second, [], first, closed, env=env)
    assert taken == {"listing": True, "figure read over it": False}


def test_a_key_the_catalogue_does_not_offer_shows_no_measure(fake_ng, run, ctx, store, clock):
    members = [("ts-1", "TS4500 A", "lab"), ("ts-2", "TS4500 B", "lab")]
    Estate(fake_ng, class_="storage", platform="ibmts4500", kind="device", members=members,
           metrics={"read_max": ("Read Max", "terabytes", {"ts-1": 1.0, "ts-2": 2.0})},
           labels=("Storage", "IBM TS4500", "Device")).table()
    # the catalogue binds read_max to read throughput but does not offer it: the highest hourly volume, not a rate
    asked = "average read throughput over the last 7 days"
    assert _flagged(run, ctx, store, clock, ("Read Max",), [asked], scope={"platform": "ibmts4500", "kind": "device"},
                    catalog=load_catalog(None)) == {asked: True}
