"""K7: 'what is wrong with X' names the parts of X that are not ok, each with NG's own note, from NG's health row of
each part (NG's relations of X carry them); an object NG's status page has no row for is said by its own health
row; an NG that sends no health rows gives today's answer. Every name here is made up."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog

UPDATED = SAMPLE_NOW_MS - 60_000


def status_row(item_id: str, name: str, status: str, *, platform: str, note: str = "") -> dict[str, Any]:
    return {"item_id": item_id, "label": name, "hw_type": platform, "hw_type_label": platform, "class": "Backup",
            "subsystem": "device", "status": status, "updatedAt": UPDATED, "connection_status": "ok",
            "data_status": "ok", "connection_updated_at": UPDATED, "data_updated_at": UPDATED, "note": note,
            "ignored": False, "ignore_reason": None, "parent": None, "url": None}


def part(item_id: str, name: str, kind: str, platform: str, status: str | None, note: str | None = None
         ) -> dict[str, Any]:
    health = None if status is None else {"status": status, "note": note, "updated_at": UPDATED}
    return {"item_id": item_id, "label": name, "hw_type": platform, "subsystem": kind, "depth": 1,
            "is_root": False, **({} if status == "absent" else {"health": health})}


def children(fake_ng, item_id: str, items: list[dict[str, Any]], own: dict[str, Any] | None = None) -> None:
    fake_ng.add("GET", f"architecture/relations/{item_id}", params={"direction": "children"},
                response={"item": {"item_id": item_id, **({"health": own} if own is not None else {})},
                          "direction": "children", "items": items, "items_dropped": 0})


@pytest.fixture
def compose(ctx, store, clock):
    def claims(*drafts: dict[str, Any]) -> list[dict[str, Any]]:
        env = ComposeEnv(ctx=ctx, store=store, ng=None, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                         fresh_results={one.ref for one in store.list_results(ctx)})
        message = build_message(compose_answer(list(drafts), env), thread_id=ctx.thread_id, turn_seq=1,
                                created_at=clock(), trace=[], usage=None, turn_ms=0)
        assert not schemas.errors(message, "message")
        return message["claims"]

    return claims


@pytest.mark.parametrize(("platform", "device", "parts", "said"), [
    # a backup server whose managed servers are in error
    ("veeambr", "VeeamBR150", [part("ms-1", "enterprise01.tech.local", "managed_server", "veeambr", "error",
                                    "Host is not reachable"),
                               part("ms-2", "vcenter03.tech.local", "managed_server", "veeambr", "error"),
                               part("ms-3", "repo01", "repository", "veeambr", "ok")],
     ["enterprise01.tech.local (managed server, error - Host is not reachable)",
      "vcenter03.tech.local (managed server, error)"]),
    # a media agent in maintenance on another backup platform
    ("commvault", "ComvaultTestx", [part("ma-1", "ma-prague", "media_agent", "commvault", "warning",
                                         "MediaAgent is in maintenance mode"),
                                    part("lib-1", "tape-lib", "library", "commvault", None)],
     ["ma-prague (media agent, warning - MediaAgent is in maintenance mode)"]),
])
def test_a_named_device_in_trouble_names_its_parts_not_ok(run, fake_ng, put_object, stored, compose, platform,
                                                          device, parts, said):
    ref = put_object("dev-1", device, platform=platform, kind="device")
    fake_ng.add("GET", "global_status", params={"item_id": "dev-1"}, response=[
        status_row("dev-1", device, "warning", platform=platform, note=f"{len(said)} component(s) in error state")])
    children(fake_ng, "dev-1", parts)
    answer = run("health", {"subject": {"object_ref": ref}}).answer
    [row] = answer.rows
    assert row["parts_not_ok"] == len(said) and "parts" not in row  # the model reads the count, the store the parts
    assert answer.summary["parts_not_ok"] == len(said)
    _result, data = stored(answer.refs_out.result_ref)
    assert [one["name"] for one in data["rows"][0]["parts"]] == [one.split(" (")[0] for one in said]

    [claim] = compose({"kind": "state", "result_refs": [answer.refs_out.result_ref], "row": {"object_ref": ref}})
    assert claim["verification"]["passed"] and claim["state"] == "warning"
    assert claim["text"].endswith("Not ok: " + ", ".join(said) + ".")
    assert [one["name"] for one in claim["parts"]] == [one.split(" (")[0] for one in said]


def test_an_object_the_status_page_has_no_row_for_is_said_by_its_own_health_row(run, fake_ng, put_object, compose):
    ref = put_object("ma-1", "ma-prague", platform="commvault", kind="media_agent")
    fake_ng.add("GET", "global_status", params={"item_id": "ma-1"}, response=[])
    children(fake_ng, "ma-1", [], own={"status": "warning", "note": "MediaAgent is in maintenance mode",
                                       "updated_at": UPDATED})
    answer = run("health", {"subject": {"object_ref": ref}}).answer
    [row] = answer.rows
    assert (row["object_ref"], row["state"], row["reason"]) == (ref, "warning", "MediaAgent is in maintenance mode")
    assert answer.missing_ids == [] and answer.empty is None
    [claim] = compose({"kind": "state", "result_refs": [answer.refs_out.result_ref], "row": {"object_ref": ref}})
    assert claim["text"].startswith("ma-prague health: warning - MediaAgent is in maintenance mode")


def test_counterexample_an_ng_without_health_rows_gives_the_answer_it_gave_before(run, fake_ng, put_object, compose):
    ref = put_object("dev-2", "VeeamBR151", platform="veeambr", kind="device")
    fake_ng.add("GET", "global_status", params={"item_id": "dev-2"}, response=[
        status_row("dev-2", "VeeamBR151", "warning", platform="veeambr", note="2 component(s) in error state")])
    # an older NG: relations rows without a health field
    children(fake_ng, "dev-2", [part("ms-9", "enterprise09", "managed_server", "veeambr", "absent")])
    answer = run("health", {"subject": {"object_ref": ref}}).answer
    assert "parts_not_ok" not in answer.rows[0] and "parts_not_ok" not in answer.summary
    [claim] = compose({"kind": "state", "result_refs": [answer.refs_out.result_ref], "row": {"object_ref": ref}})
    assert "Not ok" not in claim["text"] and "parts" not in claim
    # NG's "N word(s)" is said by its number
    assert "2 components in error state" in claim["text"]


def test_counterexample_a_named_object_ng_keeps_no_row_for_stays_missing(run, fake_ng, put_object):
    ref = put_object("vm-7", "app07", platform="vmware", kind="vm")
    fake_ng.add("GET", "global_status", params={"item_id": "vm-7"}, response=[])
    children(fake_ng, "vm-7", [], own=None)
    answer = run("health", {"subject": {"object_ref": ref}}).answer
    assert answer.rows == [] and answer.missing_ids == ["vm-7"]
    assert "cannot be determined" in answer.empty.statement
