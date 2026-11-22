"""The health problems NG recorded over a period are read from NG's health_history door (read only) and said per
object: how many began, the hours of each state and the newest problem; an ordering ranks them by code.

Live, 4 Oct 2026 (category b of the forum sentences, gap B_HEALTH_HISTORY): "which servers had the most health
state changes this month?" and "which storage device has been unhealthy the longest?" could not be answered: NG kept
its health history only behind an internal route. Lukáš decided on a public, read-only route."""

from __future__ import annotations

import copy
from typing import Any

from pyxbotagent.compose import ComposeEnv, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.core.errors import NgError
from pyxbotagent.testing import StaticCatalog
from pyxbotagent.tools.registry import REGISTRY, load_tool_modules
from tests.conftest import TestNg

load_tool_modules()

HOUR = 3_600_000
ROWS = [
    {"item_id": "cmp-dev", "label": "compellent01", "hw_type": "compellent", "subsystem": "device", "changes": 1,
     "periods": 2, "ms_in_state": {"error": 24 * HOUR, "warning": 5 * HOUR}, "events_total": 2,
     "events": [{"status": "warning", "started_at": 1_788_000_000_000, "ended_at": 1_788_018_000_000,
                 "reason": "fan 2 degraded"}]},
    {"item_id": "nim-dev", "label": "NIMBLE-AF40", "hw_type": "nimble", "subsystem": "device", "changes": 3,
     "periods": 3, "ms_in_state": {"error": 2 * HOUR}, "events_total": 3,
     "events": [{"status": "error", "started_at": 1_788_500_000_000, "ended_at": None, "reason": "disk failed"}]},
]


class HistoryNg(TestNg):
    """NG with the health_history door: answers every read of it with ROWS (or a 404 for an older NG)."""

    __test__ = False

    def __init__(self, rows: list[dict[str, Any]] | None = None, *, missing_door: bool = False) -> None:
        super().__init__()
        self.rows = ROWS if rows is None else rows
        self.missing_door = missing_door
        self.bodies: list[Any] = []

    def _play(self, method, path, payload):
        if method == "POST" and path.strip("/") == "health_history":
            self.bodies.append(copy.deepcopy(payload))
            self.requests.append((method, path, copy.deepcopy(payload)))
            if self.missing_door:
                raise NgError(404, "health_history", "status", "not found")
            return {"statusCode": 200, "data": copy.deepcopy(self.rows)}
        return super()._play(method, path, payload)


def _env(ctx, store, ng, clock, ref: str) -> ComposeEnv:
    return ComposeEnv(ctx=ctx, store=store, ng=ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                      fresh_results={ref})


def test_the_objects_are_ranked_by_how_many_health_problems_began_and_the_ranking_is_composed(tctx, store, ctx,
                                                                                             clock):
    ng = HistoryNg()
    outcome = REGISTRY.call("health_history", tctx, store, ng,
                            {"period": {"kind": "calendar", "calendar": "this_month"},
                             "ordering": {"by": "changes", "direction": "desc", "limit": 5}})
    schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
    assert outcome.ok, outcome.refusal
    answer = outcome.answer
    body = ng.bodies[0]
    assert set(body) == {"start", "end", "statuses"} and body["statuses"] == ["error", "warning", "unknown"]
    assert body["start"] == answer.window.from_ and body["end"] == answer.window.to
    rows = store.read_result_data(ctx, answer.refs_out.result_ref)["rows"]
    assert [row["name"] for row in rows] == ["NIMBLE-AF40", "compellent01"]
    assert rows[1]["hours_error"] == 24.0 and rows[1]["hours_warning"] == 5.0 and rows[1]["hours_in_problem"] == 29.0
    assert rows[0]["last_state"] == "error" and rows[0]["last_ended"] is None
    composed = compose_answer([{"kind": "ranking", "result_refs": [answer.refs_out.result_ref]}],
                              _env(ctx, store, ng, clock, answer.refs_out.result_ref))
    assert not composed.failed, composed.parts[0].claim.get("verification")
    claim = composed.parts[0].claim
    assert claim["kind"] == "ranking" and claim["order"]["direction"] == "desc"
    assert [one["label"] for one in claim["top"]] == ["NIMBLE-AF40", "compellent01"]
    assert "3 changes" in claim["text"]
    # the ranking names what it ranks by, never "value"
    assert "by health problems begun" in composed.parts[0].title and "by value" not in composed.parts[0].title


def test_unhealthy_the_longest_ranks_by_the_hours_in_a_problem_state(tctx, store, ctx):
    ng = HistoryNg()
    outcome = REGISTRY.call("health_history", tctx, store, ng,
                            {"ordering": {"by": "hours_in_problem", "direction": "desc", "limit": 1}})
    assert outcome.ok, outcome.refusal
    rows = store.read_result_data(ctx, outcome.answer.refs_out.result_ref)["rows"]
    assert [row["name"] for row in rows] == ["compellent01"] and rows[0]["value"] == 29.0
    result = store.get_result(ctx, outcome.answer.refs_out.result_ref)
    # cut at its limit: the set says it was narrowed, never that it is all there was
    assert result.narrowed is not None and result.narrowed.asked == 2 and result.narrowed.outside == 1
    # no period asked: the last 30 days, and the answer says so
    assert any("last 30 days" in note for note in outcome.answer.notes)


def test_no_recorded_problem_is_said_as_none_recorded_never_as_healthy(tctx, store, ctx, clock):
    ng = HistoryNg(rows=[])
    outcome = REGISTRY.call("health_history", tctx, store, ng, {"statuses": ["error"]})
    assert outcome.ok, outcome.refusal
    assert ng.bodies[0]["statuses"] == ["error"]
    assert outcome.answer.empty is not None and "recorded no health problem" in outcome.answer.empty.statement
    assert "healthy now" in outcome.answer.empty.does_not_mean
    composed = compose_answer([{"kind": "absence", "result_refs": [outcome.answer.refs_out.result_ref]}],
                              _env(ctx, store, ng, clock, outcome.answer.refs_out.result_ref))
    assert not composed.failed, composed.parts[0].claim.get("verification")


def test_an_ng_without_the_door_is_said_as_unsupported(tctx, store):
    outcome = REGISTRY.call("health_history", tctx, store, HistoryNg(missing_door=True), {})
    assert not outcome.ok and outcome.refusal.code == "unsupported"


CLASSES = [{"class": "storage", "label": "Storage", "active": True},
           {"class": "virtualization", "label": "Server", "active": True}]
PLATFORMS = {"storage": [{"hw_type": "eseries", "label": "E-series"}, {"hw_type": "netapp", "label": "NetApp"}],
             "virtualization": [{"hw_type": "xenserver", "label": "XenServer"}]}
KINDS = {"eseries": [{"subsystem": "device", "label": "Storage"}, {"subsystem": "pool", "label": "Pool"}],
         "netapp": [{"subsystem": "device", "label": "Cluster"}, {"subsystem": "pool", "label": "Aggregate"}],
         "xenserver": [{"subsystem": "storage", "label": "Storage"}, {"subsystem": "vm", "label": "VM"}]}
STORAGE_DEVICES = [
    {**ROWS[0], "item_id": "es-dev", "label": "SIM - eseries", "hw_type": "eseries"},
    {**ROWS[1], "item_id": "na-dev", "label": "SIM - netapp", "hw_type": "netapp"},
]


def _lab(ng: HistoryNg) -> HistoryNg:
    ng.add("GET", "architecture/classes", response=CLASSES)
    for class_, rows in PLATFORMS.items():
        ng.add("GET", f"architecture/class/{class_}/hw_types", response=rows)
        for row in rows:
            ng.add("GET", f"architecture/class/{class_}/hw_type/{row['hw_type']}/subsystems",
                   response=KINDS[row["hw_type"]])
    # XenServer keeps 3 objects of its kind 'storage'
    ng.add("POST", "architecture/items", body={"count": True, "subject": {"subsystem": "storage"}},
           response={"count": 3})
    return ng


def test_a_kind_no_recorded_problem_is_of_is_refused_never_said_as_none_recorded(tctx, store):
    # live, 4 Oct 2026: "which storage device has been unhealthy the longest?" was read with scope kind 'storage'
    # (a XenServer kind) and answered "NG recorded no health problem for the storages", while 7 storage devices had one
    ng = _lab(HistoryNg(rows=STORAGE_DEVICES))
    outcome = REGISTRY.call("health_history", tctx, store, ng, {"subject": {"scope": {"kind": "storage"}}})
    assert not outcome.ok, outcome.answer
    assert outcome.refusal.code == "unknown_scope_value"
    assert outcome.refusal.detail["recorded_for"] == {"storage device": 2}
    assert "never answer that no problem was recorded" in outcome.refusal.detail["next_step"]


def test_the_storage_area_reads_its_devices(tctx, store, ctx):
    ng = _lab(HistoryNg(rows=STORAGE_DEVICES))
    outcome = REGISTRY.call("health_history", tctx, store, ng,
                            {"subject": {"scope": {"class": "storage"}},
                             "ordering": {"by": "hours_in_problem", "direction": "desc", "limit": 1}})
    assert outcome.ok, outcome.refusal
    rows = store.read_result_data(ctx, outcome.answer.refs_out.result_ref)["rows"]
    assert [row["name"] for row in rows] == ["SIM - eseries"]
