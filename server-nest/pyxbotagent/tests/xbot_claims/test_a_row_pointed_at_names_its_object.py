"""Live 11 Oct: total, used and free of three oVirt storage domains were drafted as values of rows 0-2 of three
reads of the whole kind, and every draft failed "names no object": only a ranking's rows got refs. A row of a read
of this turn names its object exactly, so the row a draft points at is held as that object."""

from __future__ import annotations

from types import SimpleNamespace

from pyxbotagent.compose.base import ComposeEnv, implied_object
from pyxbotagent.compose.claims import compose_answer
from pyxbotagent.core.model import Grain
from pyxbotagent.core.period import Window
from pyxbotagent.core.refs import (Freshness, MeasureOrigin, MeasureRef, Recipe, Result, Subject, pending_data)
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog

ROWS = [{"item_id": f"sd-{n}", "name": f"data-{n}", "platform": "ovirt", "kind": "storage_domain", "value": n}
        for n in range(3)]


def _env(ctx, store, clock, fresh=("r_9",)):
    return SimpleNamespace(ctx=ctx, store=store, clock=clock, turn_seq=1, fresh_results=set(fresh), _named=None)


def _read(ref="r_9"):
    return SimpleNamespace(ref=ref, subject=SimpleNamespace(selection_ref="s_4", object_refs=[], measure_refs=[]))


def test_the_row_a_draft_points_at_is_held_as_its_object_once(ctx, store, clock):
    env = _env(ctx, store, clock)
    ref = implied_object(env, _read(), {"rows": ROWS}, {"position": 1})
    held = store.get_object_ref(ctx, ref)
    assert (held.item_id, held.name, held.platform, held.kind) == ("sd-1", "data-1", "ovirt", "storage_domain")
    assert held.origin.how == "listed" and held.origin.from_ref == "s_4"
    assert implied_object(env, _read(), {"rows": ROWS}, {"position": 1}) == ref


def test_a_row_of_an_earlier_turns_read_or_past_the_end_names_nothing(ctx, store, clock):
    assert implied_object(_env(ctx, store, clock, fresh=()), _read(), {"rows": ROWS}, {"position": 0}) is None
    assert implied_object(_env(ctx, store, clock), _read(), {"rows": ROWS}, {"position": 3}) is None


def test_a_row_without_its_name_or_kind_names_nothing(ctx, store, clock):
    rows = [{key: value for key, value in ROWS[0].items() if key != "kind"}]
    assert implied_object(_env(ctx, store, clock), _read(), {"rows": rows}, {"position": 0}) is None


def _whole_kind_read(ctx, store, rows):
    """A read_metrics of every storage domain, as NG answered it: rows with no refs, the measure on the result."""
    measure = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric", key="total", unit="bytes",
                         grain=Grain(class_="virtualization", platform="ovirt", kind="storage_domain"), label="Total",
                         source="ng-metadata", origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    store.put_measure_ref(ctx, measure)
    made = Result(ref=store.allocate_ref(ctx, "r"), tool="read_metrics", recipe=Recipe(tool="read_metrics", args={}),
                  subject=Subject(scope={"platform": "ovirt", "kind": "storage_domain"}, measure_refs=[measure.ref]),
                  shape="rows", columns=[], row_count=len(rows), summary={}, values_mode="last",
                  window=Window(kind="latest", label="right now", from_=SAMPLE_NOW_MS - 3_600_000, to=SAMPLE_NOW_MS,
                                timezone="UTC"),
                  complete=True, freshness=Freshness(read_at=SAMPLE_NOW_MS), data=pending_data(SAMPLE_NOW_MS),
                  created_at=SAMPLE_NOW_MS)
    store.put_result(ctx, made, {"rows": rows})
    return made.ref


def test_values_of_rows_of_a_whole_kind_read_are_composed_and_told_apart_by_their_parents(ctx, store, clock,
                                                                                          fake_ng):
    rows = [{"item_id": f"sd-{n}", "object_ref": None, "name": name, "platform": "ovirt", "kind": "storage_domain",
             "parent": parent, "value": 2 ** 40 * (n + 1), "unit": "bytes", "time": SAMPLE_NOW_MS - 60_000}
            for n, (name, parent) in enumerate([("data", "engine-a"), ("data", "engine-b"), ("iso", "engine-a")])]
    ref = _whole_kind_read(ctx, store, rows)
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={ref})
    composed = compose_answer([{"kind": "value", "result_refs": [ref], "row": {"position": n}} for n in range(3)],
                              env)
    texts = [part.claim["text"] for part in composed.parts]
    assert all(part.claim["verification"]["passed"] for part in composed.parts), texts
    assert "data on engine-a" in texts[0] and "data on engine-b" in texts[1], texts
    assert all(store.get_object_ref(ctx, one).class_ == "virtualization"
               for one in (part.claim["subject"]["object_refs"][0] for part in composed.parts))
