"""Metric evidence of a table is decided by the concepts the person's sentence says (the catalogue's phrases) and the
bindings of the columns' keys, never by how the model restated the request. The .40 turns of 7. 10. (Lenovo): one
table of the volumes of SIM - eseries and the Compellent arrays with six measures over the week."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.catalog import load_catalog
from pyxbotagent.compose import ComposeEnv, compose_answer
from pyxbotagent.compose.asked import coverage_gaps
from pyxbotagent.agent.runner import held_names
from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.testing import tool_ctx
from pyxbotagent.testing.fake_ng import Recording, request_key
from pyxbotagent.tools.identity import asked_scope

from .conftest import LAST_WEEK, Estate

SENTENCE = ("Show me a table of all storage volumes from SIM - eseries and Compellent, including the average values "
            "for read IOPS, write IOPS, read data, write data, read latency, and write latency over the last 7 days. "
            "Sort by write latency.")
NOT_SHOWN = "The requested metric samples are not shown in this answer."
#: NG's keys and labels of both platforms' volumes, each bound by the catalogue.
KEYS = {"read_io": ("IO Read", "IOPS"), "write_io": ("IO Write", "IOPS"), "read": ("Data Read", "bytes_per_second"),
        "write": ("Data Write", "bytes_per_second"), "resp_t_r": ("Latency Read", "millisecond"),
        "resp_t_w": ("Latency Write", "millisecond"), "queue_depth": ("Queue Depth", "count")}
SIX = ("IO Read", "IO Write", "Data Read", "Data Write", "Latency Read", "Latency Write")
ESERIES = [("es-1", "Volume A", "SIM - eseries"), ("es-2", "Volume B", "SIM - eseries")]
COMPELLENT = [("sc-1", "Volume 1", "SIM - compellent"), ("sc-2", "Volume 2", "SIM - compellent - 2")]
DEVICE = "es-device"


def _estate(fake_ng, platform: str, label: str, members: list[tuple[str, str, str]]) -> Estate:
    made = Estate(fake_ng, class_="storage", platform=platform, kind="volume", members=members,
                  metrics={key: (name, unit, {one[0]: 10.0 + at for at, one in enumerate(members)})
                           for key, (name, unit) in KEYS.items()},
                  labels=("Storage", label, "Volume"))
    for values in ("avg", "max"):
        made.table(values=values)
    made.table(start=made_day_start(), values="avg")
    return made


def made_day_start() -> int:
    from .conftest import SAMPLE_NOW_MS  # noqa: PLC0415
    return SAMPLE_NOW_MS - 86_400_000


@pytest.fixture
def volumes(fake_ng) -> dict[str, Estate]:
    held = {"eseries": _estate(fake_ng, "eseries", "E-series", ESERIES),
            "compellent": _estate(fake_ng, "compellent", "Dell Compellent", COMPELLENT)}
    # one class lists both platforms
    key = request_key("GET", "architecture/class/storage/hw_types")
    fake_ng._queues[key] = [Recording(method="GET", path="architecture/class/storage/hw_types", response=[
        {"hw_type": "eseries", "label": "E-series"}, {"hw_type": "compellent", "label": "Dell Compellent"}])]
    items = [held["eseries"].item(one) for one in ESERIES] + [held["compellent"].item(one) for one in COMPELLENT]
    fake_ng.add("POST", "exporter/configuration", body={"uuids": [one["item_id"] for one in items], "typed": True,
                                                         "properties": []},
                response=[{**one, "configuration": {}} for one in items])
    # the volumes NG lists under the picked device SIM - eseries
    under = [held["eseries"].item(one) for one in ESERIES]
    for subject in ({"subsystem": "volume", "container": {"item_id": DEVICE}},
                    {"subsystem": "volume", "hw_type": "eseries", "container": {"item_id": DEVICE}}):
        fake_ng.add("POST", "architecture/items", body={"subject": subject, "page": 1, "limit": 1000},
                    response={"count": len(under), "items": under, "page": 1, "limit": 1000})
    return held


@pytest.fixture
def catalog():
    return load_catalog(None)


@pytest.fixture
def answer(volumes, run, ctx, store, clock, catalog):
    """answer(asked, labels, sentence=..., values=..., period=..., over=...) -> (gaps said, every claim passed), as
    the turns ran: SIM - eseries picked in the editor (o_1), its volumes listed under it, the Compellent volumes by
    platform, their union read into one table ordered by write latency."""
    device = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=DEVICE, platform="eseries", kind="device",
                       name="SIM - eseries", verified_by="search", verified_at=clock(), status="confirmed",
                       candidates_found=1, origin=Origin(turn_seq=1, how="picked", phrase="SIM - eseries"))
    store.put_object_ref(ctx, device)
    eseries = run("list_objects", {"scope": {"kind": "volume", "container_ref": device.ref}}).refs_out.selection_ref
    compellent = run("list_objects", {"scope": {"platform": "compellent", "kind": "volume"}}).refs_out.selection_ref
    union = run("combine_selections", {"op": "union", "a": eseries, "b": compellent}).refs_out.selection_ref
    offered = run("capabilities", {"scope": {"kind": "volume", "platforms": ["eseries", "compellent"]},
                                   "kind_of": "metrics"}).refs_out.measure_refs
    sets = {"union": union, "eseries": eseries, "o_1": device.ref}
    told: list[str] = []

    def compose(asked: list[dict[str, Any]], labels: tuple[str, ...] = SIX, *, sentence: str | None = SENTENCE,
                values: str = "avg", period: dict[str, Any] = LAST_WEEK, over: str = "union") -> tuple[list[str], bool]:
        columns = [[one.ref for one in offered if one.label == label] for label in labels]
        table = run("read_table", {"selection_ref": sets[over], "columns": columns, "period": period,
                                   "values": values, "order_by": {"column": f"column_{len(labels)}",
                                                                  "direction": "desc", "limit": 72}}
                    ).refs_out.result_ref
        asked = [{**one, "about": [sets[ref] if ref in sets else ref for ref in one.get("about", [])]}
                 for one in asked]
        said = tool_ctx(call=ctx, sentence=sentence, catalog=catalog, clock=clock)
        env = ComposeEnv(ctx=ctx, store=store, ng=None, clock=clock, turn_seq=1, catalog=catalog,
                         fresh_results={table}, asked=asked, sentence=sentence,
                         named=list(asked_scope(said, leave_out=held_names(said, store, {table}))))
        composed = compose_answer([{"kind": "count", "result_refs": [table]}], env)
        told.extend(gap.told for gap in coverage_gaps(composed, env))
        return ([gap.said for gap in coverage_gaps(composed, env)],
                all(part.claim["verification"]["passed"] for part in composed.parts))

    compose.told = told  # type: ignore[attr-defined]
    return compose


def _metric(quantity: str, about: list[str] | None = None, form: str = "which") -> dict[str, Any]:
    return {"form": form, "about": about or [], "evidence": "metric", "quantity": quantity}


#: What the model declared over the table in turn be7a9195 (pyxbot-agent-error.log, 7. 10.): the one Lenovo turn a
#: faithful replay still refuses at 47bc0cdfd8; 818b6ae9, 56ba25bf and f814cece replayed so already keep their table.
BE7 = [_metric("read IOPS, write IOPS, read data, write data, read latency, write latency (average, last 7 days) of "
               "volumes of SIM - eseries and Compellent, sorted by write latency", ["o_1"])]
SIX_ASK = [_metric("average read IOPS, write IOPS, read data, write data, read latency, write latency over the last 7 "
                   "days, sorted by write latency", ["union"])]
LAST_DAY = {"kind": "rolling", "rolling": "lastDay"}


def test_the_lenovo_turn_that_still_failed_keeps_its_table_and_still_asks_what_it_lacks(answer):
    said = (answer(BE7), NOT_SHOWN in answer(BE7, SIX[:5])[0], NOT_SHOWN in answer(BE7, values="max")[0],
            NOT_SHOWN in answer(BE7, period=LAST_DAY)[0])
    assert said == (([], True), True, True, True), said


def test_what_the_sentence_asks_and_the_table_lacks_stays_a_gap(answer):
    week = "average read IOPS, write IOPS, read data, write data and read latency over the last 7 days"
    # write latency left out by the restatement and by the table; a table over another set than the one asked about
    assert (NOT_SHOWN in answer([_metric(week, ["union"])], SIX[:5])[0],
            NOT_SHOWN in answer(SIX_ASK, over="eseries")[0]) == (True, True)
    assert any("the table shows no column of what the sentence asks: write latency (write) of eseries volume" in one
               for one in answer.told), answer.told
    # the model read latency where the person said IOPS, and restated it so
    latency = ("Data Read", "Data Write", "Latency Read", "Latency Write")
    assert NOT_SHOWN in answer([_metric("average latency, read data and write data over the last 7 days",
                                        ["union"])], latency)[0]
    # only an ask of measures takes a concept off another one: volumes listed 'with latency' show no latency
    sentence = "Show IOPS and latency of the volumes over the last 7 days."
    asks = [{"form": "which", "about": ["union"], "evidence": "inventory", "quantity": "volumes with latency"},
            _metric("average IOPS over the last 7 days", ["union"])]
    assert (NOT_SHOWN in answer(asks, ("IO Read", "IO Write"), sentence=sentence)[0],
            answer(asks, ("IO Read", "IO Write", "Latency Read", "Latency Write"), sentence=sentence)) == (
        True, ([], True))


def test_concepts_only_restated_are_read_by_their_bindings_and_other_words_as_before(answer):
    plain = "Show me the volumes of SIM - eseries and Compellent with what they did over the last 7 days."
    queue = [_metric("average queue depth over the last 7 days", ["union"])]
    # the sentence says no concept: those the restatement names are read by the bindings of the columns, so a
    # platform in it is no measure; a measure no concept names is read by its words, as before
    assert (answer(BE7, sentence=plain), NOT_SHOWN in answer(BE7, SIX[:5], sentence=plain)[0],
            answer(queue, ("Queue Depth",), sentence=plain), NOT_SHOWN in answer(queue, SIX, sentence=plain)[0],
            answer(BE7)) == (([], True), True, ([], True), True, ([], True))
    # latency with no direction said: the total, else every direction the volumes have
    latency = "Show the average latency of the volumes over the last 7 days."
    week = [_metric("average latency over the last 7 days", ["union"])]
    assert (answer(week, ("Latency Read", "Latency Write"), sentence=latency),
            NOT_SHOWN in answer(week, ("Latency Write",), sentence=latency)[0]) == (([], True), True)


def test_how_busy_a_volume_is_asks_no_host_load_of_it(answer):
    busy = "How busy is the volume Volume 1 over the last 7 days?"
    iops = [_metric("average IOPS of Volume 1 over the last 7 days", ["union"])]
    assert (answer(iops, ("IO Read", "IO Write"), sentence=busy),
            NOT_SHOWN in answer(iops, ("IO Read",), sentence=busy)[0]) == (([], True), True)
