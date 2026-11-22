"""A whole name no monitored object wears may be the name of a connection NG is configured with: the answer says
what that connection is, from NG's own facts - its platform, that it brought no objects, the problem NG holds open
on it. With no such connection, or an NG without the door, the answer is the plain absence as before. Every name
here is made up."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.testing.shown import shown
from pyxbotagent.compose.plain import program_words
from pyxbotagent.core import schemas
from pyxbotagent.testing import StaticCatalog, tool_ctx
from pyxbotagent.testing.samples import SAMPLE_TIMEZONE
from pyxbotagent.tools import identity
from pyxbotagent.tools.registry import REGISTRY

PLAIN_ABSENCE = "No object with this name was found in this installation."


def _connection(name: str, platform: str, label: str, *, objects: int = 0, devices: tuple[str, ...] = (),
                enabled: bool = True, last_data_at: str | None = None,
                problems: list[dict[str, Any]] | None = None) -> dict[str, Any]:
    return {"connection_id": f"hc-{name}", "name": name, "platform": platform, "platform_label": label,
            "class": "virtualization", "class_label": "Server", "enabled": enabled, "last_data_at": last_data_at,
            "status": None, "open_problems": problems or [],
            "objects": {"count": objects, "devices": [{"item_id": f"id-{one}", "label": one} for one in devices]}}


MORPH = _connection("Morphverze3", "morpheus", "HPE Morpheus VME",
                    problems=[{"type": "connection", "status": "error",
                               "reason": "TCP connection to 10.0.0.9:443 failed", "since": "2026-09-24T19:46:05Z"}])
TSM = _connection("Tsmko", "ibmtsm", "IBM Spectrum Protect", enabled=False, last_data_at="2026-09-20T08:00:00Z")
VC = _connection("vcprod01", "vmware", "VMware", objects=5, devices=("vcenter-01",))


def _nothing_named(fake_ng, query: str) -> None:
    fake_ng.add("GET", "architecture/search", params={"search": query, "limit": identity.SEARCH_READ},
                response={"metadata": {"start": 0, "end": 199, "max": 0, "page": 0, "total": 0}, "items": []})
    for part in identity.near_pieces(query):
        fake_ng.add("GET", "architecture/search",
                    params={"search": part, "name_op": "contains", "limit": identity.SEARCH_READ},
                    response={"metadata": {"start": 0, "end": 199, "max": 0, "page": 0, "total": 0}, "items": []})


def _connections(fake_ng, name: str, *rows: dict[str, Any]) -> None:
    fake_ng.add("GET", "connections", params={"name": name, "name_op": "eq"}, response=list(rows))


def _search(store, ctx, clock, fake_ng, query: str):
    tctx = tool_ctx(call=ctx, sentence=f"What is {query}?", catalog=StaticCatalog(), clock=clock)
    outcome = REGISTRY.call("search_objects", tctx, store, fake_ng, {"query": query})
    assert outcome.ok, outcome.to_json()
    return outcome.answer


def _said(store, ctx, clock, fake_ng, ref: str) -> dict[str, Any]:
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={ref})
    message = build_message(compose_answer([{"kind": "absence", "result_refs": [ref]}], env), thread_id=ctx.thread_id,
                            turn_seq=1, created_at=clock(), trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message"), schemas.errors(message, "message")
    return message["claims"][0]


def test_a_connection_without_objects_is_said_with_the_problem_ng_holds_on_it(store, ctx, clock, fake_ng):
    _nothing_named(fake_ng, "Morphverze3")
    _connections(fake_ng, "Morphverze3", MORPH)
    answer = _search(store, ctx, clock, fake_ng, "Morphverze3")
    statement = answer.empty.statement
    assert statement == ("No monitored object is named Morphverze3. Morphverze3 is a configured HPE Morpheus VME "
                         "connection with no monitored objects; NG has recorded a connection error on it since "
                         f"Sep 24 21:46 ({SAMPLE_TIMEZONE}).")
    assert not program_words(statement)
    # NG's own words for the problem ride as its reason, never inside the sentence
    assert answer.empty.reason == "TCP connection to 10.0.0.9:443 failed" and answer.empty.source == "backend"
    assert answer.summary["connections"] == [{"name": "Morphverze3", "platform": "morpheus", "enabled": True,
                                              "objects": 0, "open_problems": 1}]
    # the stored result carries the same statement, and the composer says it word for word
    stored = store.get_result(ctx, answer.refs_out.result_ref)
    assert stored.empty == answer.empty
    claim = _said(store, ctx, clock, fake_ng, answer.refs_out.result_ref)
    assert claim['verification']['passed'] and claim['text'] == shown(statement)


@pytest.mark.parametrize(("name", "row", "said"), [
    ("tsmko", TSM, "Tsmko is a configured IBM Spectrum Protect connection, switched off in NG, with no monitored "
                   f"objects; NG last received data through it on Sep 20 10:00 ({SAMPLE_TIMEZONE})."),
    ("vcprod01", VC, "vcprod01 is a configured VMware connection; its 5 monitored objects have their own names "
                     "(such as vcenter-01)."),
])
def test_other_connections_are_said_from_their_own_facts(store, ctx, clock, fake_ng, name, row, said):
    _nothing_named(fake_ng, name)
    _connections(fake_ng, name, row)
    answer = _search(store, ctx, clock, fake_ng, name)
    assert answer.empty.statement == f"No monitored object is named {name}. {said}"
    assert answer.empty.reason is None and answer.empty.source == "tool"
    assert not program_words(answer.empty.statement)


def test_without_such_a_connection_the_absence_is_said_as_before(store, ctx, clock, fake_ng):
    _nothing_named(fake_ng, "ghost01")
    _connections(fake_ng, "ghost01")
    answer = _search(store, ctx, clock, fake_ng, "ghost01")
    assert answer.empty.statement == PLAIN_ABSENCE and "connections" not in answer.summary
    claim = _said(store, ctx, clock, fake_ng, answer.refs_out.result_ref)
    assert claim["text"] == 'No object named "ghost01" was found in this installation.'


def test_a_connection_of_another_name_is_not_taken_for_it(store, ctx, clock, fake_ng):
    # NG matched the whole name; a row of another name is never said as the one asked
    _nothing_named(fake_ng, "Morph")
    _connections(fake_ng, "Morph", MORPH)
    assert _search(store, ctx, clock, fake_ng, "Morph").empty.statement == PLAIN_ABSENCE


@pytest.mark.parametrize("error", [{"status": 404, "kind": "status", "body": "Cannot GET"}, None])
def test_an_ng_without_the_connections_door_changes_nothing(store, ctx, clock, fake_ng, error):
    _nothing_named(fake_ng, "Morphverze3")
    if error is not None:
        fake_ng.add("GET", "connections", params={"name": "Morphverze3", "name_op": "eq"}, error=error)
    answer = _search(store, ctx, clock, fake_ng, "Morphverze3")
    assert answer.empty.statement == PLAIN_ABSENCE
    assert not [note for note in answer.notes if "connection" in note]


def test_a_failed_connections_read_keeps_the_absence_and_tells_the_model(store, ctx, clock, fake_ng):
    _nothing_named(fake_ng, "Morphverze3")
    fake_ng.add("GET", "connections", params={"name": "Morphverze3", "name_op": "eq"},
                error={"status": 500, "kind": "status", "body": "boom"})
    answer = _search(store, ctx, clock, fake_ng, "Morphverze3")
    assert answer.empty.statement == PLAIN_ABSENCE
    assert any("whether a configured connection has this name" in note for note in answer.notes)


def test_a_name_an_object_wears_never_reads_the_connections(store, ctx, clock, fake_ng):
    fake_ng.add("GET", "architecture/search", params={"search": "vc-prod", "limit": identity.SEARCH_READ},
                response={"metadata": {"start": 0, "end": 199, "max": 0, "page": 0, "total": 1},
                          "items": [{"item_id": "vc-1", "label": "vc-prod", "hw_type": "vmware",
                                     "class": "virtualization", "subsystem": "vcenter"}]})
    answer = _search(store, ctx, clock, fake_ng, "vc-prod")
    assert answer.empty is None
    assert "connections" not in [path for _method, path, _payload in fake_ng.requests]


@pytest.mark.parametrize("word", ["tsmko", "morphverze3"])
def test_an_unknown_platform_word_points_to_the_name_search(store, ctx, clock, fake_ng, word):
    fake_ng.add("GET", "architecture/classes", response=[{"class": "backup", "label": "Backup", "active": True}])
    fake_ng.add("GET", "architecture/class/backup/hw_types", response=[{"hw_type": "veeambr", "label": "Veeam B&R"}])
    # NG itself does not know the word as a platform either
    fake_ng.add("POST", "architecture/items", body={"subject": {"hw_type": word}, "count": True},
                error={"status": 400, "kind": "status", "body": f"subject.hw_type '{word}' is unknown"})
    tctx = tool_ctx(call=ctx, catalog=StaticCatalog(), clock=clock)
    refused = REGISTRY.call("devices", tctx, store, fake_ng, {"platform": word}).refusal
    assert refused.code == "unknown_scope_value"
    assert "it may be the name of an object or a connection instead." in refused.message
    # the message is said to the person as it stands, so the name lookup rides in next_step
    assert not [name for name in REGISTRY.names() if "_" in name and name in refused.message]
    assert refused.detail["next_step"] == identity.NAME_LOOKUP_NEXT
