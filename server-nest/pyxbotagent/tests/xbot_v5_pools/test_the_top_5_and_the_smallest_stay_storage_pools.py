"""The lab's 'top 5 storage pools' then 'and the smallest one?' replayed: both answers hold Storage pools only."""

from __future__ import annotations

import json
from typing import Any

from .conftest import LAB_CLASS_OF, LAB_POOLS, LATEST, Model, answers, compose

TOP5 = "Show me the top 5 storage pools by total capacity"
SMALLEST = "and the smallest one?"
LARGEST = ["pool0", "fb-prod-01", "DATA", "pool_nlsas_01", "pool_sas_01"]
STORAGE = [name for _item, name, platform, _total in LAB_POOLS if LAB_CLASS_OF[platform] == "storage"]


def _last(request: dict[str, Any], tool: str) -> dict[str, Any]:
    return next(one for one in reversed(answers(request)) if one.get("tool") == tool and "refs_out" in one)


def _ranked(request: dict[str, Any], top_n: int) -> dict[str, Any]:
    return compose([{"kind": "ranking", "result_refs": [_last(request, "read_metrics")["refs_out"]["result_ref"]],
                     "top_n": top_n}])


def _offered(request: dict[str, Any], refs: dict[str, Any]) -> str:
    refs["measure"] = next(one["ref"] for one in _last(request, "capabilities")["extras"]["measures"]
                           if one["label"] == "Total")
    return refs["measure"]


def _ranking(message: dict[str, Any]) -> dict[str, Any]:
    ranked = [claim for claim in message["claims"] if claim["kind"] == "ranking"]
    assert len(ranked) == 1 and ranked[0]["verification"]["passed"], json.dumps(message["claims"])[:3000]
    return ranked[0]


def _names(claim: dict[str, Any]) -> list[str]:
    return [one["label"].split(" (")[0] for one in claim["top"]]


def _ordering(direction: str, limit: int) -> dict[str, Any]:
    return {"period": LATEST, "ordering": {"direction": direction, "limit": limit}}


def test_the_lab_turns_by_a_scope_rank_the_storage_pools_and_name_the_smallest_of_them(turn):
    refs: dict[str, Any] = {}
    model = Model(("capabilities", {"scope": {"kind": "pool"}, "query": "capacity"}),
                  lambda request: ("read_metrics", {"subject": {"scope": {"kind": "pool"}},
                                                    "measure_ref": _offered(request, refs), **_ordering("desc", 5)}),
                  lambda request: _ranked(request, 5))
    first, _adapter = turn(TOP5, model.steps())
    top = _ranking(first)
    assert _names(top) == LARGEST
    assert top["of_total"] == len(STORAGE)
    # the follow-up reruns the ranking it was shown, now lowest first
    subject = next(args["subject"] for name, args in reversed(model.sent) if name == "read_metrics")
    again = Model(("read_metrics", {"subject": subject, "measure_ref": refs["measure"], **_ordering("asc", 1),
                                    "carried": True}),
                  lambda request: _ranked(request, 1))
    second, _adapter = turn(SMALLEST, again.steps())
    assert _names(_ranking(second)) == ["aggr1_ssd"]
    assert "MSDP_POOL_02" not in json.dumps(second)


def test_the_lab_turns_by_the_held_listing_rank_the_storage_pools_and_name_the_smallest_of_them(turn):
    refs: dict[str, Any] = {}

    def held(request: dict[str, Any]) -> dict[str, Any]:
        refs["held"] = {"selection_ref": _last(request, "list_objects")["refs_out"]["selection_ref"]}
        return refs["held"]

    model = Model(("list_objects", {"scope": {"kind": "pool"}, "count_only": False}),
                  ("capabilities", {"scope": {"class": "storage", "kind": "pool"}, "query": "capacity"}),
                  lambda request: ("read_metrics", {"subject": held(request), "measure_ref": _offered(request, refs),
                                                    **_ordering("desc", 5)}),
                  lambda request: _ranked(request, 5))
    first, _adapter = turn(TOP5, model.steps())
    assert _names(_ranking(first)) == LARGEST
    again = Model(("read_metrics", {"subject": refs["held"], "measure_ref": refs["measure"],
                                    **_ordering("asc", 1), "carried": True}),
                  lambda request: _ranked(request, 1))
    second, _adapter = turn(SMALLEST, again.steps())
    assert _names(_ranking(second)) == ["aggr1_ssd"]
    assert "MSDP_POOL_02" not in json.dumps(second)
