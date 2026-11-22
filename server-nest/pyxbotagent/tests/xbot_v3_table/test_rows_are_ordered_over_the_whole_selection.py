"""A table is ordered by code over every member before its cut: by number, instant or natural text order."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.compose import ComposeEnv, compose_answer
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog

from .conftest import LAST_WEEK, Estate, call_with

VMS = {"platform": "proxmox", "kind": "vm"}
HOUR_S = 3600


def _vms(ng, count: int, *, uptime: dict[str, Any] | None = None, memory: dict[str, Any] | None = None,
         firmware: dict[str, Any] | None = None, load: dict[str, Any] | None = None) -> Estate:
    members = [(f"vm-{n:02d}", f"vm{n:02d}", "pve01") for n in range(count)]
    booted = {item: (SAMPLE_NOW_MS // 1000) - (n + 1) * 7 * HOUR_S for n, (item, _name, _parent) in enumerate(members)}
    return Estate(ng, class_="virtualization", platform="proxmox", kind="vm", members=members,
                  metrics={"cpu_load": ("CPU load", "percent", load if load is not None
                                        else {one[0]: float(n) for n, one in enumerate(members)})},
                  properties={"uptime": ("Uptime", None, "timestamp", uptime if uptime is not None else booted),
                              "maxmem": ("Memory", "bytes", "number", memory or {}),
                              "firmware": ("Firmware", None, "string", firmware or {})},
                  labels=("Virtualization", "Proxmox", "VM"))


def _read(run, extra: dict[str, Any], keys: tuple[str, ...]) -> Any:
    selection = run("list_objects", {"scope": VMS}).refs_out.selection_ref
    refs = {one.key: one.ref for one in run("capabilities", {"scope": VMS}).refs_out.measure_refs}
    return run("read_table", {"selection_ref": selection, "columns": [[refs[key]] for key in keys],
                              "period": LAST_WEEK, "values": "avg", **extra})


def _env(ctx, store, ng, clock, result: str) -> ComposeEnv:
    return ComposeEnv(ctx=ctx, store=store, ng=ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                      fresh_results={result})


def test_the_order_is_taken_over_every_member_before_the_cut(fake_ng, run, ctx, store, clock):
    _vms(fake_ng, 25).table()
    answer = _read(run, {"order_by": {"column": "column_1", "direction": "desc", "limit": 3}}, ("cpu_load",))
    # vm22-vm24 lie past the first page of 20: a cut taken first would rank vm00-vm02
    assert [row["name"] for row in answer.rows] == ["vm24", "vm23", "vm22"]
    assert answer.narrowed.asked == 25 and answer.narrowed.outside == 22
    composed = compose_answer([{"kind": "ranking", "result_refs": [answer.refs_out.result_ref]}],
                              _env(ctx, store, fake_ng, clock, answer.refs_out.result_ref))
    assert not composed.failed, composed.failed
    claim = composed.parts[0].claim
    assert [one["label"] for one in claim["top"]] == ["vm24", "vm23", "vm22"] and claim["of_total"] == 25
    assert claim["order"]["label"] == "highest avg CPU load first"
    count = compose_answer([{"kind": "count", "result_refs": [answer.refs_out.result_ref]}],
                           _env(ctx, store, fake_ng, clock, answer.refs_out.result_ref))
    assert count.failed and not count.parts or all(part.claim["kind"] != "count" for part in count.parts)


def test_configuration_times_are_ordered_by_instant_and_said_as_latest_first(fake_ng, run, ctx, store, clock):
    _vms(fake_ng, 4).table()
    answer = _read(run, {"order_by": {"column": "column_1", "direction": "desc", "limit": 4}}, ("uptime",))
    assert [row["name"] for row in answer.rows] == ["vm00", "vm01", "vm02", "vm03"]
    assert answer.summary["order"] == "latest Uptime first"
    composed = compose_answer([{"kind": "ranking", "result_refs": [answer.refs_out.result_ref]}],
                              _env(ctx, store, fake_ng, clock, answer.refs_out.result_ref))
    assert not composed.failed, composed.failed
    claim = composed.parts[0].claim
    assert claim["top"][0]["value"]["number"] is None and claim["top"][0]["value"]["text"]
    assert "last 7 days" not in claim["text"]


def test_numbers_are_ordered_by_value_not_by_their_text(fake_ng, run):
    _vms(fake_ng, 3, memory={"vm-00": 9, "vm-01": 100, "vm-02": 16}).table()
    answer = _read(run, {"order_by": {"column": "column_1", "direction": "desc", "limit": 3}}, ("maxmem",))
    assert [row["name"] for row in answer.rows] == ["vm01", "vm02", "vm00"]


def test_version_like_text_is_ordered_naturally_and_other_text_case_folded(fake_ng, run):
    firmware = {"vm-00": "10.0", "vm-01": "9.2.1a", "vm-02": "9.0.1d", "vm-03": "9.10"}
    _vms(fake_ng, 4, firmware=firmware).table()
    answer = _read(run, {"order_by": {"column": "column_1", "direction": "asc", "limit": 4}}, ("firmware",))
    assert [row["column_1"]["value"] for row in answer.rows] == ["9.0.1d", "9.2.1a", "9.10", "10.0"]
    assert "9.0.1 before 10.0" in answer.notes[0]


def test_text_is_ordered_without_regard_to_case(fake_ng, run):
    _vms(fake_ng, 3, firmware={"vm-00": "beta", "vm-01": "Alpha", "vm-02": "gamma"}).table()
    answer = _read(run, {"order_by": {"column": "column_1", "direction": "asc", "limit": 3}}, ("firmware",))
    assert [row["column_1"]["value"] for row in answer.rows] == ["Alpha", "beta", "gamma"]


def test_rows_without_a_value_go_last_and_are_counted(fake_ng, run, ctx, store, clock):
    _vms(fake_ng, 4, memory={"vm-01": 4, "vm-03": 8}).table()
    answer = _read(run, {"order_by": {"column": "column_1", "direction": "desc", "limit": 4}}, ("maxmem",))
    assert [row["name"] for row in answer.rows] == ["vm03", "vm01", "vm00", "vm02"]
    assert answer.summary["ordered_by"]["without_value"] == 2
    assert "2 without a value are listed last" in answer.notes[0]
    composed = compose_answer([{"kind": "ranking", "result_refs": [answer.refs_out.result_ref]}],
                              _env(ctx, store, fake_ng, clock, answer.refs_out.result_ref))
    assert [one["label"] for one in composed.parts[0].claim["top"]] == ["vm03", "vm01"]


def test_a_tie_at_the_cut_is_said_with_the_rows_that_share_it(fake_ng, run, ctx, store, clock):
    load = {"vm-00": 5.0, "vm-01": 4.0, "vm-02": 3.0, "vm-03": 3.0, "vm-04": 3.0, "vm-05": 1.0}
    _vms(fake_ng, 6, load=load).table()
    answer = _read(run, {"order_by": {"column": "column_1", "direction": "desc", "limit": 3}}, ("cpu_load",))
    assert answer.summary["ties_beyond"]["count"] == 2 and answer.summary["ties_beyond"]["position"] == 3
    composed = compose_answer([{"kind": "ranking", "result_refs": [answer.refs_out.result_ref], "top_n": 3}],
                              _env(ctx, store, fake_ng, clock, answer.refs_out.result_ref))
    assert not composed.failed, composed.failed
    claim = composed.parts[0].claim
    assert claim["ties"]["count"] == 2 and set(claim["ties"]["names"]) == {"vm03 on pve01", "vm04 on pve01"}
    assert any("Place 3 is shared" in badge["text"] for badge in composed.parts[0].badges)


def test_a_tie_that_ends_inside_the_cut_is_not_said(fake_ng, run):
    load = {"vm-00": 5.0, "vm-01": 3.0, "vm-02": 3.0, "vm-03": 1.0}
    _vms(fake_ng, 4, load=load).table()
    answer = _read(run, {"order_by": {"column": "column_1", "direction": "desc", "limit": 3}}, ("cpu_load",))
    assert "ties_beyond" not in answer.summary


def test_a_ranking_drafted_by_another_measure_than_the_table_was_ordered_by_is_refused(fake_ng, run, ctx, store,
                                                                                      clock):
    _vms(fake_ng, 3, memory={"vm-00": 1, "vm-01": 2, "vm-02": 3}).table()
    answer = _read(run, {"order_by": {"column": "column_2", "direction": "desc", "limit": 3}}, ("cpu_load", "maxmem"))
    cpu = store.get_result(ctx, answer.refs_out.result_ref).summary["sources"][0]["measure_ref"]
    composed = compose_answer([{"kind": "ranking", "result_refs": [answer.refs_out.result_ref], "measure_ref": cpu}],
                              _env(ctx, store, fake_ng, clock, answer.refs_out.result_ref))
    assert composed.failed and not any(part.claim["kind"] == "ranking" for part in composed.parts)


def test_the_uptime_question_of_the_night_run_is_answered_shortest_first(fake_ng, turn):
    _vms(fake_ng, 20).table()
    held: dict[str, Any] = {}
    steps = [
        tool_calls(("capabilities", {"scope": {"kind": "vm", "platform": "proxmox"}, "kind_of": "properties",
                                     "query": "uptime"})),
        call_with("list_objects", lambda answer: (held.update(uptime=answer["refs_out"]["measure_refs"][0]["ref"]),
                                                  {"scope": {"kind": "vm", "platform": "proxmox"}})[1]),
        call_with("read_table", lambda answer: {
            "selection_ref": answer["refs_out"]["selection_ref"], "columns": [[held["uptime"]]],
            "period": {"kind": "latest"}, "values": "last",
            "order_by": {"column": "column_1", "direction": "desc", "limit": 20}}),
        call_with("compose_answer", lambda answer: {
            "claims": [{"kind": "count", "result_refs": [answer["refs_out"]["result_ref"]]},
                       {"kind": "ranking", "result_refs": [answer["refs_out"]["result_ref"]],
                        "measure_ref": held["uptime"], "top_n": 20}],
            "asked": [{"form": "count", "about": [answer["refs_out"]["selection_ref"]], "quantity": "VMs"}],
            "language": "en"}),
    ]
    message, _model = turn("uptime of all pve vms, shortest first", steps)
    kinds = {claim["kind"]: claim for claim in message["claims"]}
    assert set(kinds) == {"count", "ranking"}, message["claims"]
    assert all(claim["verification"]["passed"] for claim in message["claims"])
    ranking = kinds["ranking"]
    assert ranking["order"]["label"] == "latest Uptime first"
    assert ranking["text"].index("vm00") < ranking["text"].index("vm19")


def test_a_tie_at_the_cut_of_an_ascending_order_is_said_too(fake_ng, run):
    load = {"vm-00": 1.0, "vm-01": 2.0, "vm-02": 2.0, "vm-03": 4.0}
    _vms(fake_ng, 4, load=load).table()
    answer = _read(run, {"order_by": {"column": "column_1", "direction": "asc", "limit": 2}}, ("cpu_load",))
    assert [row["name"] for row in answer.rows] == ["vm00", "vm01"]
    assert answer.summary["ties_beyond"]["count"] == 1 and answer.summary["order"] == "lowest avg CPU load first"


def test_an_order_within_a_set_that_was_itself_cut_says_that_set(fake_ng, run, ctx, store, clock):
    estate = _vms(fake_ng, 6, memory={f"vm-{n:02d}": 6 - n for n in range(6)})
    estate.ranked("cpu_load", direction="desc", limit=3)
    estate.table(ids=["vm-05", "vm-04", "vm-03"])
    refs = {one.key: one.ref for one in run("capabilities", {"scope": VMS}).refs_out.measure_refs}
    top = run("read_metrics", {"subject": {"scope": VMS}, "measure_ref": refs["cpu_load"], "period": LAST_WEEK,
                               "ordering": {"direction": "desc", "limit": 3}})
    answer = run("read_table", {"selection_ref": top.refs_out.selection_ref, "columns": [[refs["maxmem"]]],
                                "period": LAST_WEEK, "values": "avg",
                                "order_by": {"column": "column_1", "direction": "desc", "limit": 2}})
    assert [row["name"] for row in answer.rows] == ["vm03", "vm04"]
    assert "The source set was itself narrowed" in answer.notes[0]
    composed = compose_answer([{"kind": "ranking", "result_refs": [answer.refs_out.result_ref]}],
                              _env(ctx, store, fake_ng, clock, answer.refs_out.result_ref))
    assert not composed.failed, composed.failed
    claim = composed.parts[0].claim
    assert claim["of_total"] == 3
    assert 'matching "ranking: the 3 highest avg CPU load first"' in claim["text"]


def test_a_time_column_is_filtered_by_a_named_instant_and_never_by_a_bare_number(fake_ng, run, refused):
    _vms(fake_ng, 4).table()
    before = datetime.fromtimestamp(SAMPLE_NOW_MS / 1000 - 20 * HOUR_S, tz=timezone.utc).isoformat()
    answer = _read(run, {"filter": [{"column": "column_1", "op": "lt", "value": before}]}, ("uptime",))
    assert [row["name"] for row in answer.rows] == ["vm02", "vm03"]
    assert answer.summary["filter"] == f"Uptime before {before}"
    selection = run("list_objects", {"scope": VMS}).refs_out.selection_ref
    refs = {one.key: one.ref for one in run("capabilities", {"scope": VMS}).refs_out.measure_refs}
    outcome = refused("read_table", {"selection_ref": selection, "columns": [[refs["uptime"]]], "period": LAST_WEEK,
                                     "values": "avg", "filter": [{"column": "column_1", "op": "lt", "value": 30}]})
    assert outcome.refusal_code == "malformed_request" and "ISO" in outcome.refusal.message


def test_a_whole_order_within_a_cut_set_is_of_that_set_not_of_what_it_was_cut_from(fake_ng, run, ctx, store, clock):
    estate = _vms(fake_ng, 6, memory={f"vm-{n:02d}": 6 - n for n in range(6)})
    estate.ranked("cpu_load", direction="desc", limit=3)
    estate.table(ids=["vm-05", "vm-04", "vm-03"])
    refs = {one.key: one.ref for one in run("capabilities", {"scope": VMS}).refs_out.measure_refs}
    top = run("read_metrics", {"subject": {"scope": VMS}, "measure_ref": refs["cpu_load"], "period": LAST_WEEK,
                               "ordering": {"direction": "desc", "limit": 3}})
    answer = run("read_table", {"selection_ref": top.refs_out.selection_ref, "columns": [[refs["maxmem"]]],
                                "period": LAST_WEEK, "values": "avg",
                                "order_by": {"column": "column_1", "direction": "desc", "limit": 3}})
    composed = compose_answer([{"kind": "ranking", "result_refs": [answer.refs_out.result_ref]}],
                              _env(ctx, store, fake_ng, clock, answer.refs_out.result_ref))
    assert not composed.failed, composed.failed
    claim = composed.parts[0].claim
    assert claim["of_total"] == 3 and [one["label"] for one in claim["top"]] == ["vm03", "vm04", "vm05"]
    assert 'matching "ranking: the 3 highest avg CPU load first"' in claim["text"]
