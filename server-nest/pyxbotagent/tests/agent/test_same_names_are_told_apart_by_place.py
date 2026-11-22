"""Every object an answer names is told apart from the other objects of its name the conversation or the result
holds, by the nearest place NG records that differs: 'Switch01 on FgT1x', 'port2 on Switch01 under FgT1x'. A place
is NG's name, read at run time; an id never shows. An object the person's words singled out is not 'one of N'."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.compose.base import one_of, told_apart
from pyxbotagent.compose.sentences import who
from pyxbotagent.core import schemas
from pyxbotagent.core.model import Grain
from pyxbotagent.core.period import window_of
from pyxbotagent.core.refs import (Column, Freshness, MeasureOrigin, MeasureRef, ObjectRef, Origin, Parent, Recipe,
                                   Result, Subject, pending_data)
from pyxbotagent.testing import StaticCatalog
from pyxbotagent.tools import identity

TODAY = {"kind": "calendar", "calendar": "today"}
HOUR_MS = 3_600_000
PLACE_READ = {"direction": "ancestry", "depth": identity.ABOVE_DEPTH}


class World:
    def __init__(self, store, ctx, clock, fake_ng) -> None:
        self.store, self.ctx, self.clock, self.ng = store, ctx, clock, fake_ng
        self.fresh: set[str] = set()

    def obj(self, name: str, item_id: str, *, platform: str, kind: str, parent: tuple[str, str] | None = None,
            status: str = "determined", found: int = 2) -> ObjectRef:
        made = ObjectRef(ref=self.store.allocate_ref(self.ctx, "o"), item_id=item_id, platform=platform, kind=kind,
                         name=name, parent=Parent(item_id=parent[0], name=parent[1]) if parent else None,
                         verified_by="search", verified_at=self.clock(), status=status, candidates_found=found,
                         origin=Origin(turn_seq=1, how="named", phrase=name))
        self.store.put_object_ref(self.ctx, made)
        return made

    def metric(self, platform: str, kind: str, key: str = "temperature", label: str = "Temperature",
               unit: str = "°C") -> MeasureRef:
        made = MeasureRef(ref=self.store.allocate_ref(self.ctx, "m"), measure_kind="metric",
                          grain=Grain(platform=platform, kind=kind), key=key, unit=unit, label=label,
                          source="ng-metadata", origin=MeasureOrigin(turn_seq=1, how="capabilities"))
        self.store.put_measure_ref(self.ctx, made)
        return made

    def result(self, tool: str, data: Any, *, measure: MeasureRef, objects: list[ObjectRef] = (),
               shape: str = "rows", columns: list[Column] | None = None, rows: int = 1,
               summary: dict[str, Any] | None = None, period: dict[str, Any] = TODAY,
               args: dict[str, Any] | None = None) -> Result:
        window = window_of(period, timezone=self.ctx.timezone, now_ms=self.clock())
        ref = self.store.allocate_ref(self.ctx, "r")
        now = self.clock()
        made = Result(ref=ref, tool=tool, recipe=Recipe(tool=tool, args={"measure_ref": measure.ref, **(args or {})}),
                      subject=Subject(object_refs=[one.ref for one in objects], measure_refs=[measure.ref]),
                      shape=shape, columns=list(columns or []), row_count=rows, summary=dict(summary or {}),
                      window=window, values_mode="avg", complete=True, freshness=Freshness(read_at=now),
                      data=pending_data(now), created_at=now)
        kept = self.store.put_result(self.ctx, made, data)
        self.fresh.add(ref)
        return kept

    def env(self) -> ComposeEnv:
        return ComposeEnv(ctx=self.ctx, store=self.store, ng=self.ng, clock=self.clock, turn_seq=1,
                          catalog=StaticCatalog(), fresh_results=set(self.fresh))

    def compose(self, *drafts: dict[str, Any]) -> dict[str, Any]:
        composed = compose_answer(list(drafts), self.env())
        message = build_message(composed, thread_id=self.ctx.thread_id, turn_seq=1, created_at=self.clock(),
                                trace=[], usage=None, turn_ms=0)
        assert not schemas.errors(message, "message"), schemas.errors(message, "message")
        return message


@pytest.fixture
def world(store, ctx, clock, fake_ng) -> World:
    return World(store, ctx, clock, fake_ng)


def _above(fake_ng, item_id: str, *rows: tuple[str, str, str, str]) -> None:
    fake_ng.add("GET", f"architecture/relations/{item_id}", params=PLACE_READ, response={
        "direction": "ancestry", "items": [{"item_id": one, "label": label, "hw_type": platform, "subsystem": kind,
                                            "depth": depth, "is_root": False}
                                           for depth, (one, label, platform, kind) in enumerate(rows, start=1)]})


def _placed(fake_ng) -> list[str]:
    return [path for _method, path, payload in fake_ng.requests if payload == PLACE_READ]


def _all_text(message: dict[str, Any]) -> str:
    import json
    return json.dumps(message, ensure_ascii=False)


# the same object twice over, on two platforms: the one singled out, and another of its name held beside it
PAIRS = [
    ("Switch01", "fortiswitch", "device", ("fgt-x", "FgT1x"), ("fgt-1", "FgT1")),
    ("app01", "vmware", "vm", ("host-b", "esx-b"), ("host-a", "esx-a")),
]


@pytest.mark.parametrize(("name", "platform", "kind", "own", "other"), PAIRS)
def test_an_object_singled_out_is_said_by_its_parent_in_the_sentence_the_card_and_the_carried_line(
        world, name, platform, kind, own, other):
    meant = world.obj(name, f"{name}-1", platform=platform, kind=kind, parent=own)
    world.obj(name, f"{name}-2", platform=platform, kind=kind, parent=other, status="candidate")
    measure = world.metric(platform, kind)
    read = world.result("read_metrics", {"rows": [{"item_id": meant.item_id, "object_ref": meant.ref, "name": name,
                                                   "platform": platform, "kind": kind, "unit": "°C", "value": 38.0,
                                                   "text": "38 °C"}]},
                        measure=measure, objects=[meant])
    message = world.compose({"kind": "value", "subject": {"object_refs": [meant.ref]}, "result_refs": [read.ref],
                             "measure_ref": measure.ref, "row": {"object_ref": meant.ref}})
    [claim] = message["claims"]
    told = f"{name} on {own[1]}"
    assert claim["text"].startswith(f"Temperature of {told} today so far (")
    assert message["blocks"][0]["config"]["subject"]["label"] == told
    assert message["standing"]["text"].startswith(f"Follow-up questions will be about Temperature of {told} today so far")
    assert "(one of" not in _all_text(message) and "id …" not in _all_text(message)
    assert world.ng.requests == []  # the parents told them apart: nothing was read


@pytest.mark.parametrize(("name", "platform", "kind", "own", "other"), PAIRS)
def test_a_chart_series_is_named_by_its_place_too(world, name, platform, kind, own, other):
    meant = world.obj(name, f"{name}-1", platform=platform, kind=kind, parent=own)
    world.obj(name, f"{name}-2", platform=platform, kind=kind, parent=other, status="candidate")
    measure = world.metric(platform, kind)
    start = world.clock() - 4 * HOUR_MS
    points = [[start + hour * HOUR_MS, value] for hour, value in enumerate([30.0, 38.0, 35.0])]
    read = world.result("read_series", {"series": [{"item_id": meant.item_id, "object_ref": meant.ref, "name": name,
                                                    "unit": "°C", "points": points}]},
                        measure=measure, objects=[meant], shape="series")
    message = world.compose({"kind": "value", "subject": {"object_refs": [meant.ref]}, "result_refs": [read.ref],
                             "measure_ref": measure.ref, "row": {"object_ref": meant.ref}})
    series = [one for block in message["blocks"] if block["type"] == "timeseries"
              for one in block["config"]["series"]]
    assert [one["label"] for one in series] == [f"{name} on {own[1]}"]
    assert [one["subject"]["label"] for one in series] == [f"{name} on {own[1]}"]


def test_a_candidate_still_says_it_is_one_of_those_found_after_its_place(world):
    first = world.obj("Switch01", "sw-x", platform="fortiswitch", kind="device", parent=("fgt-x", "FgT1x"),
                      status="candidate")
    world.obj("Switch01", "sw-1", platform="fortiswitch", kind="device", parent=("fgt-1", "FgT1"), status="candidate")
    env = world.env()
    assert who(told_apart(env, first), one_of(env, first)) == "Switch01 on FgT1x (one of 2 found)"
    decided = first.model_copy(update={"status": "determined"})
    assert who(told_apart(env, decided), one_of(env, decided)) == "Switch01 on FgT1x"


@pytest.mark.parametrize(("name", "platform", "kind", "parent_kind", "gate_platform", "gate_kind", "places"), [
    ("port2", "fortiswitch", "physical", "device", "fortigate", "device", ("FgT1x", "FgT1")),
    ("F1C4R1", "ibmts4500", "drive", "frame", "ibmts4500", "device", ("Kokos-A", "Kokos-B")),
])
def test_objects_whose_parents_share_a_name_too_are_told_apart_by_what_is_above(world, fake_ng, name, platform,
                                                                                kind, parent_kind, gate_platform,
                                                                                gate_kind, places):
    meant = world.obj(name, f"{name}-x", platform=platform, kind=kind, parent=("p-x", "Unit01"))
    other = world.obj(name, f"{name}-1", platform=platform, kind=kind, parent=("p-1", "Unit01"), status="candidate")
    for obj, place, parent in ((meant, places[0], "p-x"), (other, places[1], "p-1")):
        _above(fake_ng, obj.item_id, (parent, "Unit01", platform, parent_kind),
               (f"top-{place}", place, gate_platform, gate_kind))
    env = world.env()
    assert told_apart(env, meant) == f"{name} on Unit01 under {places[0]}"
    assert told_apart(env, other) == f"{name} on Unit01 under {places[1]}"
    # one read per object, kept with its ref: naming them again reads nothing
    assert sorted(_placed(fake_ng)) == sorted(f"architecture/relations/{one.item_id}" for one in (meant, other))
    assert told_apart(world.env(), meant) == f"{name} on Unit01 under {places[0]}"
    assert len(_placed(fake_ng)) == 2


def test_objects_nothing_tells_apart_keep_their_bare_name(world, fake_ng):
    meant = world.obj("(mgmt)", "mgmt-1", platform="fortigate", kind="physical", parent=("fgt-1", "FgT1"))
    other = world.obj("(mgmt)", "mgmt-2", platform="fortigate", kind="physical", parent=("fgt-1", "FgT1"),
                      status="candidate")
    for obj in (meant, other):
        _above(fake_ng, obj.item_id, ("fgt-1", "FgT1", "fortigate", "device"))
    assert told_apart(world.env(), meant) == "(mgmt)"


# a ranking of ports: two switches of one name under two FortiGates, and VMs of one name on hosts of one name
RANKED = {
    "ports": ("fortiswitch", "physical", [("port2", "sw-x"), ("port2", "sw-1"), ("port1", "sw-x"), ("port1", "sw-1")],
              {"sw-x": ("Switch01", "FgT1x"), "sw-1": ("Switch01", "FgT1")}, "fortigate", "device"),
    "vms": ("vmware", "vm", [("db01", "h-east"), ("db01", "h-west"), ("web01", "h-east"), ("web01", "h-west")],
            {"h-east": ("esx-1", "vc-east"), "h-west": ("esx-1", "vc-west")}, "vmware", "vcenter"),
}


@pytest.mark.parametrize("case", sorted(RANKED))
def test_a_ranking_tells_its_rows_apart_against_every_row_read_not_only_those_shown(world, fake_ng, case):
    platform, kind, members, parents, top_platform, top_kind = RANKED[case]
    measure = world.metric(platform, kind, key="power", label="Power", unit="W")
    rows = []
    for number, (name, parent_id) in enumerate(members):
        parent, _top = parents[parent_id]
        rows.append({"item_id": f"{case}-{number}", "name": name, "platform": platform, "kind": kind,
                     "parent": parent, "parent_cell": {"text": parent, "item_id": parent_id, "link_only": True},
                     "unit": "W", "value": 10.0 - number, "text": f"{10 - number} W"})
    for parent_id, (parent, top) in parents.items():
        _above(fake_ng, parent_id, (f"top-{top}", top, top_platform, top_kind))
    columns = [Column(key="name", label="Object", kind="text"), Column(key="parent", label="Parent", kind="link"),
               Column(key="value", label="Power", unit="W", kind="number")]
    read = world.result("read_metrics", {"rows": rows, "set": None}, measure=measure, columns=columns,
                        rows=len(rows), summary={"order": "highest average Power first"},
                        args={"ordering": {"direction": "desc", "limit": len(rows)}})
    message = world.compose({"kind": "ranking", "subject": {"object_refs": []}, "result_refs": [read.ref],
                             "top_n": 3})
    [claim] = message["claims"]
    assert claim["kind"] == "ranking", claim["verification"]
    (first, top_1), (second, top_2), (third, _top_3) = [(members[at][0], parents[members[at][1]][1])
                                                        for at in range(3)]
    unit = parents[members[0][1]][0]
    assert [one["label"] for one in claim["top"]] == [f"{first} on {unit} under {top_1}",
                                                     f"{second} on {unit} under {top_2}",
                                                     f"{third} on {unit} under {top_1}"]
    # the parent cells of one name say what is above each; the link stays the parent's
    cells = [row[1] for row in message["blocks"][0]["config"]["rows_inline"]]
    assert [one["text"] for one in cells] == [f"{unit} under {top_1}", f"{unit} under {top_2}",
                                             f"{unit} under {top_1}"]
    assert [one["item_id"] for one in cells] == [members[at][1] for at in range(3)]
    assert "id …" not in _all_text(message)
    # one read per parent, not per row
    assert sorted(_placed(fake_ng)) == sorted(f"architecture/relations/{one}" for one in parents)
