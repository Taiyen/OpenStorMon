"""A slow wide call is retried split by platform (up to 8 in parallel), merged back, unless that can't be done faithfully."""

from __future__ import annotations

import json
import threading
import time

import httpx
import pytest

from pyxbotagent.core.errors import NgError
from pyxbotagent.ngclient import NgHttpClient, post_wide_or_split, rerank

AGG = "exporter/timeseries/aggregate"


class ScriptedNg:
    """An NG client whose answers come from a function of (body, timeout_s); it counts calls running at once."""

    wide_timeout_s = 20.0

    def __init__(self, answer) -> None:
        self.answer = answer
        self.posts: list[tuple[object, float | None]] = []
        self._lock = threading.Lock()
        self.running = 0
        self.most_at_once = 0

    def post(self, path, body=None, *, timeout_s=None):
        with self._lock:
            self.posts.append((body["scope"].get("platforms"), timeout_s))
            self.running += 1
            self.most_at_once = max(self.most_at_once, self.running)
        try:
            return self.answer(body, timeout_s)
        finally:
            with self._lock:
                self.running -= 1

    def get(self, path, params=None, *, timeout_s=None):  # pragma: no cover - not used here
        raise AssertionError("no GET here")

    def take_calls(self):
        return []


def rows_of(platform: str, values: dict[str, float]) -> dict:
    return {"metadata": {"total": len(values), "returned": len(values), "interval": 300,
                         "coverage": [{"platform": platform, "key": "cpu", "items_count": len(values)}]},
            "items": [{"item_id": name, "label": name, "hw_type": platform, "value": value}
                      for name, value in values.items()],
            "set": None}


PER_PLATFORM = {"vmware": {"vm1": 10.0, "vm2": 90.0}, "nutanix": {"nx1": 50.0}, "proxmox": {"px1": 70.0}}


def splitting_answer(failing: set[str] = frozenset()):
    def answer(body, timeout_s):
        platforms = body["scope"].get("platforms")
        if not platforms:
            raise NgError(None, AGG, "timeout", "slow")
        platform = platforms[0]
        if platform in failing:
            raise NgError(500, AGG, "status", "boom")
        return rows_of(platform, PER_PLATFORM[platform])
    return answer


def wide_body(**extra) -> dict:
    return {"scope": {"kind": "vm"}, "metric": ["cpu"], "values": "avg", **extra}


def test_a_wide_call_that_answers_is_not_split_and_had_the_wide_patience():
    ng = ScriptedNg(lambda body, timeout_s: rows_of("vmware", {"vm1": 1.0}))
    answer = post_wide_or_split(ng, AGG, wide_body(), platforms=["vmware", "nutanix"])
    assert answer.split is None and answer.data["items"][0]["item_id"] == "vm1"
    assert ng.posts == [(None, 20.0)]


def test_a_wide_timeout_is_split_merged_reranked_and_says_who_did_not_answer():
    ng = ScriptedNg(splitting_answer(failing={"proxmox"}))
    body = wide_body(ordering={"direction": "desc", "limit": 2})
    answer = post_wide_or_split(ng, AGG, body, platforms=["vmware", "nutanix", "proxmox"])
    assert [row["item_id"] for row in answer.data["items"]] == ["vm2", "nx1"]
    meta = answer.data["metadata"]
    assert meta["total"] == 3 and meta["returned"] == 2
    assert [row["platform"] for row in meta["coverage"]] == ["vmware", "nutanix"]
    report = answer.split
    assert report.reason == "timeout" and report.first_timeout_s == 20.0
    assert report.answered == ["vmware", "nutanix"]
    assert report.failed == [{"platform": "proxmox", "status": 500, "kind": "status"}]
    assert "proxmox" in report.note()
    # each part asked one platform, under the client's own per-call limit
    assert sorted(p for p, _ in ng.posts[1:]) == [["nutanix"], ["proxmox"], ["vmware"]]
    assert all(timeout is None for _, timeout in ng.posts[1:])


def test_a_split_never_widens_the_scopes_own_platform_list():
    ng = ScriptedNg(splitting_answer())
    body = {"scope": {"kind": "vm", "platforms": ["vmware", "nutanix"]}, "metric": ["cpu"], "values": "avg"}

    def answer(body, timeout_s):
        if len(body["scope"]["platforms"]) > 1:
            raise NgError(504, AGG, "status", "gateway timeout")
        return splitting_answer()({"scope": body["scope"]}, timeout_s)

    ng.answer = answer
    result = post_wide_or_split(ng, AGG, body, platforms=["vmware", "nutanix", "proxmox"])
    assert result.split.reason == "status 504"
    assert sorted(result.split.platforms) == ["nutanix", "vmware"]


@pytest.mark.parametrize("body", [
    {"scope": {"kind": "vm", "item_ids": ["vm1", "vm2"]}, "metric": ["cpu"], "values": "avg"},
    wide_body(set_aggregate="avg"),
    wide_body(ordering={"direction": "desc", "limit": 3}, windows=[{"preset": "today"}, {"preset": "yesterday"}]),
])
def test_what_cannot_be_put_back_together_is_not_split(body):
    ng = ScriptedNg(lambda body, timeout_s: (_ for _ in ()).throw(NgError(None, AGG, "timeout", "slow")))
    with pytest.raises(NgError) as failed:
        post_wide_or_split(ng, AGG, body, platforms=["vmware", "nutanix"])
    assert failed.value.kind == "timeout"
    assert len(ng.posts) == 1


def test_when_no_platform_answers_the_wide_error_stands():
    ng = ScriptedNg(splitting_answer(failing={"vmware", "nutanix"}))
    with pytest.raises(NgError) as failed:
        post_wide_or_split(ng, AGG, wide_body(), platforms=["vmware", "nutanix"])
    assert failed.value.kind == "timeout"


def test_other_errors_are_not_split():
    ng = ScriptedNg(lambda body, timeout_s: (_ for _ in ()).throw(NgError(403, AGG, "status", "no")))
    with pytest.raises(NgError) as failed:
        post_wide_or_split(ng, AGG, wide_body(), platforms=["vmware", "nutanix"])
    assert failed.value.status == 403 and len(ng.posts) == 1


def test_at_most_eight_platforms_are_asked_at_once():
    platforms = [f"p{n}" for n in range(12)]

    def answer(body, timeout_s):
        if not body["scope"].get("platforms"):
            raise NgError(None, AGG, "timeout", "slow")
        time.sleep(0.05)
        return rows_of(body["scope"]["platforms"][0], {})

    ng = ScriptedNg(answer)
    result = post_wide_or_split(ng, AGG, wide_body(), platforms=platforms)
    assert 1 < ng.most_at_once <= 8
    assert result.split.answered == platforms


def test_a_ranking_by_one_metric_keeps_all_rows_of_the_ranked_objects():
    rows = [
        {"item_id": "a", "contributed_key": "cpu", "value": 10}, {"item_id": "a", "contributed_key": "mem", "value": 99},
        {"item_id": "b", "contributed_key": "cpu", "value": 80}, {"item_id": "b", "contributed_key": "mem", "value": 1},
        {"item_id": "c", "contributed_key": "cpu", "value": None},
    ]
    ranked = rerank(rows, {"by": "cpu", "direction": "desc", "limit": 2})
    assert [(row["item_id"], row["contributed_key"]) for row in ranked] == [("b", "cpu"), ("b", "mem"),
                                                                          ("a", "cpu"), ("a", "mem")]


def test_the_parts_share_the_client_and_its_call_log():
    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        platforms = body["scope"].get("platforms")
        if not platforms:
            raise httpx.ReadTimeout("slow", request=request)
        return httpx.Response(200, json=rows_of(platforms[0], PER_PLATFORM[platforms[0]]))

    ng = NgHttpClient("https://ng.test", "key-of-this-call-0001", transport=httpx.MockTransport(handler),
                      wide_timeout_s=5)
    answer = post_wide_or_split(ng, AGG, wide_body(), platforms=["vmware", "nutanix"])
    assert answer.split.first_timeout_s == 5
    calls = ng.take_calls()
    assert [call.status for call in calls][0] is None
    assert sorted(call.status for call in calls[1:]) == [200, 200]
