"""K7: a thing read whole is shown whole (a report's every setting and what each of its items shows, a group's
settings), custom groups can be narrowed to a class, platform or kind with a plain answer when none is for it, and
related rows carry their own health. Every name here is made up."""

from __future__ import annotations

from typing import Any

from pyxbotagent.testing import tool_ctx
from pyxbotagent.tools import identity
from pyxbotagent.tools import relations  # noqa: F401 - registers the tools

REPORT = {"report_id": "r-1", "label": "tertete", "disabled": False,
          "schedule": {"freq": "DAILY", "hour": [6], "tzid": "Europe/Prague"},
          "last_run_at": "2026-09-28T06:00:00.000Z", "shared": False, "group_id": None,
          "recipients": [{"mail_group_id": 5, "label": "Ops", "mails_count": 3}], "items_count": 2}
ITEMS = [
    {"report_item_id": "ri-1", "class": "virtualization", "hw_type": "vmware", "subsystem": "vm", "type": "top",
     "format": "pdf", "data": {"metrics": ["cpu_util", "mem_used"], "interval": "last_week", "maxItems": 10,
                               "overrideLabel": "Busiest VMs"}},
    {"report_item_id": "ri-2", "class": "san", "hw_type": "sanbrcd", "subsystem": "sanport", "type": "graph",
     "format": "csv", "data": {"metric": "port_rx", "interval": "last_day"}},
]
VM_METRICS = [{"metric": "cpu_util", "label": "CPU usage", "unit": "%"},
              {"metric": "mem_used", "label": "Memory used", "unit": "GiB"}]


def _report(estate) -> None:
    estate.ng.add("GET", "reports", response=[REPORT])
    estate.ng.add("GET", "reports/r-1", response={**REPORT, "items": ITEMS})


def _held_vm_metrics(estate, ctx, clock) -> None:
    """XorMon's metric definitions of VMware VMs, as a capabilities read would have left them in the cache."""
    estate.architecture()
    estate.ng.add("GET", "architecture/class/virtualization/hw_type/vmware/subsystem/vm/metrics",
                  response=VM_METRICS)
    identity.ng_metadata(tool_ctx(call=ctx, clock=clock), estate.ng).view.metrics("vmware", "vm")


def test_a_report_read_whole_keeps_what_each_of_its_items_shows(run, estate, ctx, clock):
    _held_vm_metrics(estate, ctx, clock)
    _report(estate)
    [row] = run("reports", {"op": "detail", "report": "tertete"}).answer.rows
    first, second = row["items"]
    assert (first["title"], first["metrics"], first["interval"], first["limit"]) == (
        "Busiest VMs", ["CPU usage", "Memory used"], "last_week", 10)
    # a kind whose definitions the cache does not hold keeps NG's key
    assert (second["metrics"], second["interval"], second["limit"]) == (["port_rx"], "last_day", None)


def test_an_existence_over_a_report_read_whole_is_its_card_and_what_it_holds(run, estate, compose):
    _report(estate)
    ref = run("reports", {"op": "detail", "report": "tertete"}).answer.refs_out.result_ref
    card, contents = compose({"kind": "existence", "result_refs": [ref], "row": {"position": 0}}, fresh=[ref])
    assert card["verification"]["passed"] and card["text"] == "Report 'tertete' as XorMon keeps it:"
    assert {"Schedule", "Status", "Recipient groups", "Last run", "Items"} <= set(card["details"])
    assert "Disabled" not in card["details"]  # said by Status already
    assert contents["text"] == "Report 'tertete' holds 2 items."


def test_the_contents_table_says_each_item_in_words(run, estate, ctx, store, fake_ng, clock):
    from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
    from pyxbotagent.testing import StaticCatalog

    _report(estate)
    ref = run("reports", {"op": "detail", "report": "tertete"}).answer.refs_out.result_ref
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={ref})
    composed = compose_answer([{"kind": "existence", "result_refs": [ref], "row": {"position": 0}}], env)
    message = build_message(composed, thread_id=ctx.thread_id, turn_seq=1, created_at=clock(), trace=[], usage=None,
                            turn_ms=0)
    tables = [block for block in message["blocks"] if block["type"] == "table"]
    held = tables[-1]["config"]
    labels = [one["label"] for one in held["columns"]]
    assert labels == ["Title", "Item", "Class", "Platform", "Kind", "Metrics", "Interval", "Limit", "Format"]
    first = dict(zip(labels, held["rows_inline"][0]))
    assert (first["Title"], first["Metrics"], first["Interval"], first["Limit"]) == (
        "Busiest VMs", "Cpu util, Mem used", "Last week", "10")


def test_a_group_read_whole_is_its_card_of_settings(run, estate, compose):
    estate.ng.add("GET", "custom_groups", response=GROUPS)
    estate.ng.add("GET", "custom_groups/g-1", response={"groups": [{"rules": []}]})
    ref = run("custom_groups", {"op": "detail", "group": "Prod DB"}).answer.refs_out.result_ref
    [card] = compose({"kind": "existence", "result_refs": [ref], "row": {"position": 0}}, fresh=[ref])
    assert card["text"] == "Custom group 'Prod DB' as XorMon keeps it:"
    assert card["details"]["Rule blocks"] == "1" and card["details"]["Platform"] == "vmware"


GROUPS = [
    {"custom_group_id": "g-1", "label": "Prod DB", "class": "virtualization", "hw_type": "vmware",
     "subsystem": "vm", "shared": True},
    {"custom_group_id": "g-2", "label": "All virtual", "class": "virtualization", "hw_type": None,
     "subsystem": None, "shared": False},
    {"custom_group_id": "g-3", "label": "Fabric A", "class": "san", "hw_type": "sanbrcd", "subsystem": "switch",
     "shared": False},
]


def test_groups_for_a_platform_keep_its_own_and_those_of_its_whole_class(run, estate):
    estate.architecture().ng.add("GET", "custom_groups", response=GROUPS)
    answer = run("custom_groups", {"op": "list", "platform": "vmware"}).answer
    assert [row["name"] for row in answer.rows] == ["Prod DB", "All virtual"]
    assert answer.summary["filters_applied"][0]["value"] == "vmware"
    assert any("whole class" in note for note in answer.notes)

    by_class = run("custom_groups", {"op": "list", "class": "san"}).answer
    assert [row["name"] for row in by_class.rows] == ["Fabric A"]


def test_no_group_for_a_platform_is_said_plainly_with_what_the_groups_are_for(run, estate, compose):
    estate.architecture().ng.add("GET", "custom_groups", response=[GROUPS[0], GROUPS[2]])
    answer = run("custom_groups", {"op": "list", "kind": "datastore"}).answer
    assert answer.rows == [] and answer.empty.statement == "No custom group visible to you is for the kind datastore."
    assert answer.summary["set_note"] == "The 2 custom groups visible to you are for Brocade, VMware."
    ref = answer.refs_out.result_ref
    [claim] = compose({"kind": "none_passed", "result_refs": [ref]}, fresh=[ref])
    assert claim["verification"]["passed"] and claim["kind"] == "none_passed"
    assert "2 custom groups" in claim["text"] and "datastore" in claim["text"]


def test_a_platform_word_ng_does_not_know_is_refused_with_the_ones_like_it(run, estate):
    estate.architecture().ng.add("GET", "custom_groups", response=GROUPS)
    refused = run("custom_groups", {"op": "list", "platform": "vmwar"}).refusal
    assert refused.code == "unknown_scope_value"


def _related(item_id: str, name: str, status: str | None, note: str | None = None) -> dict[str, Any]:
    row = {"item_id": item_id, "label": name, "hw_type": "vmware", "subsystem": "esxi", "depth": 1,
           "is_root": False}
    if status is not None:
        row["health"] = {"status": status, "note": note, "updated_at": 1}
    return row


def test_related_rows_carry_their_own_health_when_ng_gives_it(run, estate, store, ctx):
    vc = estate.architecture().hold("id-vc", "vc01", "vmware", "cluster")
    estate.relations("id-vc", {"direction": "children"},
                     [_related("id-e1", "esxi-01", "error", "Host not responding"), _related("id-e2", "esxi-02", "ok")])
    answer = run("relations", {"object_ref": vc.ref, "direction": "children"}).answer
    assert answer.summary["by_health"] == {"error": 1, "ok": 1}
    stored = store.read_result_data(ctx, answer.refs_out.result_ref)
    assert {(row["name"], row["health"], row["health_note"]) for row in stored} == {
        ("esxi-01", "error", "Host not responding"), ("esxi-02", "ok", None)}

    plain = estate.hold("id-vc2", "vc02", "vmware", "cluster")
    estate.relations("id-vc2", {"direction": "children"}, [_related("id-e3", "esxi-03", None)])
    older = run("relations", {"object_ref": plain.ref, "direction": "children"}).answer
    assert "by_health" not in older.summary
