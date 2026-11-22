"""A scope's class (a disagreeing class word yields to the platform's own class), an empty set under a condition
(empty is empty, not "none passed"), and the address column an address search adds."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.compose.tables import rows_of
from pyxbotagent.core import schemas
from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog

ITEMS = "architecture/items"
CONFIGURATION = "exporter/configuration"


def _vm(n: int) -> dict[str, Any]:
    return {"item_id": f"vm-{n}", "label": f"app0{n}", "hw_type": "vmware", "subsystem": "vm", "class": "virtualization"}


def _compose(ctx, store, clock, *drafts: dict[str, Any]) -> dict[str, Any]:
    env = ComposeEnv(ctx=ctx, store=store, ng=None, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={one.ref for one in store.list_results(ctx)})
    message = build_message(compose_answer(list(drafts), env), thread_id=ctx.thread_id, turn_seq=1,
                            created_at=clock(), trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message")
    return message


def test_a_class_word_that_is_not_the_platforms_own_is_read_as_the_platforms_class(run, estate, store, ctx):
    estate.architecture()
    estate.ng.add("POST", ITEMS, body={"subject": {"subsystem": "vm", "class": "virtualization", "hw_type": "vmware"},
                                       "page": 1, "limit": 1000},
                  response={"count": 2, "page": 1, "limit": 1000, "items": [
                      {**_vm(n), "ui_path": f"/virtualization/vmware/vm?item_id=vm-{n}"} for n in (1, 2)]})
    outcome = run("list_objects", {"scope": {"class": "backup", "platform": "vmware", "kind": "vm"}},
                  sentence="list the VMware VMs")
    assert outcome.ok, outcome.to_json()
    answer = outcome.answer
    assert answer.extras["count"] == 2
    assert any("is not theirs" in note for note in answer.notes)
    result = store.get_result(ctx, answer.refs_out.result_ref)
    # the result keeps the scope as it was read, so a later read of its set names it the way NG knows it
    assert result.recipe.args["scope"]["class"] == "virtualization"
    assert result.subject.scope["class"] == "virtualization"
    # every stored row carries NG's labels beside the keys and the path of its page; the model's page has no path
    row = rows_of(store.read_result_data(ctx, result.ref))[0]
    assert (row["class_label"], row["platform_label"], row["kind_label"]) == ("Virtualization", "VMware", "VMs")
    assert row["ui_path"] == "/virtualization/vmware/vm?item_id=vm-1"
    assert all("ui_path" not in one and "item_id" not in one for one in answer.rows)


@pytest.mark.parametrize("scope, why", [
    ({"platform": "vmware", "kind": "job"}, "kind 'job' is not recorded on platform 'vmware'"),
    ({"class": "storage", "platform": "vmware", "kind": "vm"}, "class 'storage' is not a class NG lists"),
])
def test_a_pair_ng_does_not_know_and_a_class_ng_does_not_list_are_still_refused(run, estate, scope, why):
    estate.architecture()
    outcome = run("list_objects", {"scope": scope}, sentence="list them")
    assert outcome.refusal_code == "unknown_scope_value" and why in outcome.refusal.message
    assert ITEMS not in estate.paths("POST")


@pytest.fixture
def cluster(store, ctx) -> str:
    ref = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id="cl-1", class_="virtualization", platform="vmware",
                    kind="cluster", name="Production", verified_by="search", verified_at=SAMPLE_NOW_MS,
                    status="determined", candidates_found=1,
                    origin=Origin(turn_seq=1, how="named", phrase="Production", from_ref=None, matched_words=None))
    store.put_object_ref(ctx, ref)
    return ref.ref


CONDITION = [{"key": "power_state", "op": "eq", "value": "on"}]
UNDER = {"subsystem": "vm", "container": {"item_id": "cl-1"}, "hw_type": "vmware"}


def _whole_kind(estate, count: int = 7) -> None:
    # an empty set under a container asks once whether the kind holds objects anywhere
    estate.ng.add("POST", ITEMS, body={"subject": {"subsystem": "vm", "hw_type": "vmware", "class": "virtualization"},
                                       "count": True}, response={"count": count, "items": []})


def _under_cluster(estate, *, kept: int, members: list[dict[str, Any]]) -> None:
    estate.ng.add("POST", ITEMS, body={"subject": UNDER, "conditions": CONDITION, "page": 1, "limit": 1000},
                  response={"count": kept, "page": 1, "limit": 1000, "items": []})
    estate.ng.add("POST", ITEMS, body={"subject": UNDER, "page": 1, "limit": 1000},
                  response={"count": len(members), "page": 1, "limit": 1000, "items": members})
    _whole_kind(estate)


def _list_under(run, cluster: str, conditions: list[dict[str, Any]] | None = CONDITION):
    args: dict[str, Any] = {"scope": {"platform": "vmware", "kind": "vm", "container_ref": cluster}}
    if conditions:
        args["conditions"] = conditions
    return run("list_objects", args, sentence="VMs under cluster Production that are powered on")


@pytest.mark.parametrize("drafted", ["count", "absence", "none_passed"])
def test_a_condition_over_a_set_that_holds_nothing_says_the_set_is_empty(run, estate, cluster, ctx, store, clock,
                                                                         drafted):
    estate.architecture()
    _under_cluster(estate, kept=0, members=[])
    answer = _list_under(run, cluster).answer
    assert answer.summary["judged"]["set_size"] == 0 and answer.narrowed.asked == 0
    [claim] = _compose(ctx, store, clock, {"kind": drafted, "result_refs": [answer.refs_out.result_ref]})["claims"]
    assert claim["verification"]["passed"], claim["text"]
    assert claim["kind"] == ("count" if drafted == "count" else "absence")
    assert "Production" in claim["text"] and 'so nothing could match "power state is on"' in claim["text"]
    assert "None of the" not in claim["text"]


def test_an_empty_set_without_a_condition_is_an_absence_and_never_none_passed(run, estate, cluster, ctx, store,
                                                                             clock):
    estate.ng.add("POST", ITEMS, body={"subject": UNDER, "page": 1, "limit": 1000},
                  response={"count": 0, "page": 1, "limit": 1000, "items": []})
    _whole_kind(estate)
    estate.architecture()
    answer = _list_under(run, cluster, conditions=None).answer
    assert answer.narrowed is None and "judged" not in answer.summary
    absence, none_passed = _compose(ctx, store, clock, {"kind": "absence", "result_refs": [answer.refs_out.result_ref]},
                                    {"kind": "none_passed", "result_refs": [answer.refs_out.result_ref]})["claims"]
    assert absence["verification"]["passed"] and "check against the condition" not in absence["text"]
    assert not none_passed["verification"]["passed"]


def test_objects_under_a_container_are_judged_by_their_own_values(run, estate, cluster, ctx, store, clock):
    estate.architecture()
    _under_cluster(estate, kept=0, members=[_vm(1), _vm(2)])
    estate.ng.add("POST", CONFIGURATION, body={"uuids": ["vm-1", "vm-2"], "typed": True, "properties": ["power_state"]},
                  response=[{"item_id": f"vm-{n}", "label": f"app0{n}", "hw_type": "vmware", "subsystem": "vm",
                             "configuration": {"power_state": {"value": "off", "raw": "off", "type": "string",
                                                               "label": "Power state"}}} for n in (1, 2)])
    answer = _list_under(run, cluster).answer
    assert answer.narrowed.asked == answer.narrowed.outside == 2
    assert answer.summary["judged"]["set_size"] == 2
    [claim] = _compose(ctx, store, clock, {"kind": "none_passed", "result_refs": [answer.refs_out.result_ref]})["claims"]
    assert claim["verification"]["passed"] and claim["kind"] == "none_passed"
    assert claim["text"].startswith("None of the 2")


def test_an_address_listing_shows_the_address_it_matched(run, estate, store, ctx):
    rows = [dict(estate.found(f"id-{n}", f"db0{n}", "vmware", "vm"), matched_ips=[f"10.22.111.{n}"]) for n in range(3)]
    estate.ng.add("GET", "architecture/search", params={"ip_op": "prefix", "limit": 200, "ip": "10.22"},
                  response={"metadata": {"start": 0, "end": 199, "max": 0, "page": 0, "total": 3, "limit": 200},
                            "items": rows})
    answer = run("find_by_address", {"value": "10.22", "operator": "prefix"},
                 sentence="find IP starts with 10.22").answer
    result = store.get_result(ctx, answer.refs_out.result_ref)
    assert "matched_ip" in [one.key for one in result.columns]
    stored = rows_of(store.read_result_data(ctx, result.ref))
    assert [row["matched_ip"] for row in stored] == ["10.22.111.0", "10.22.111.1", "10.22.111.2"]
    assert answer.rows[0]["matched_ip"] == "10.22.111.0"


def test_a_listing_by_kind_has_no_address_column(run, estate, store, ctx):
    estate.architecture()
    estate.ng.add("POST", ITEMS, body={"subject": {"subsystem": "vm", "hw_type": "vmware"}, "page": 1, "limit": 1000},
                  response={"count": 1, "page": 1, "limit": 1000, "items": [_vm(1)]})
    answer = run("list_objects", {"scope": {"platform": "vmware", "kind": "vm"}}, sentence="list the VMware VMs").answer
    result = store.get_result(ctx, answer.refs_out.result_ref)
    assert "matched_ip" not in [one.key for one in result.columns]
    assert "matched_ip" not in rows_of(store.read_result_data(ctx, result.ref))[0]
