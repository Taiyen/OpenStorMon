"""A plain listing of a kind that holds no object on its platform, while kinds there whose label has its word hold
objects (Veeam B&R: the empty Jobs kind beside VM Backup Job and Agent Backup Job), says those kinds and how many
objects each holds - in the tool's note and in the answer - never "there are none" alone (4 Oct: "NG lists none of
the Veeam B&R jobs" over 28 live jobs)."""

from __future__ import annotations

from typing import Any

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.testing import StaticCatalog, tool_ctx
from pyxbotagent.tools.registry import call_tool

KINDS = [{"subsystem": "jobs", "label": "Jobs"}, {"subsystem": "vmbackupjob", "label": "VM Backup Job"},
         {"subsystem": "agentbackupjob", "label": "Agent Backup Job"}, {"subsystem": "filetotapejob",
                                                                        "label": "File to Tape Job"},
         {"subsystem": "repository", "label": "Repository"}]
HELD = {"jobs": 0, "vmbackupjob": 10, "agentbackupjob": 3, "filetotapejob": 0, "repository": 5}


def _estate(fake_ng) -> None:
    fake_ng.add("GET", "architecture/classes", response=[{"class": "backup", "label": "Backup", "active": True}])
    fake_ng.add("GET", "architecture/class/backup/hw_types", response=[{"hw_type": "vbr", "label": "Veeam B&R"}])
    fake_ng.add("GET", "architecture/class/backup/hw_type/vbr/subsystems", response=KINDS)
    for kind, count in HELD.items():
        subject = {"subsystem": kind, "hw_type": "vbr", "class": "backup"}
        fake_ng.add("POST", "architecture/items", body={"subject": subject, "count": True},
                    response={"count": count, "items": []})
        listed = {"subsystem": kind, "hw_type": "vbr"}
        fake_ng.add("POST", "architecture/items", body={"subject": listed, "count": True},
                    response={"count": count, "items": []})
        fake_ng.add("POST", "architecture/items", body={"subject": listed, "page": 1, "limit": 1000},
                    response={"count": count, "page": 1, "limit": 1000, "items": [
                        {"item_id": f"{kind}-{n}", "label": f"{kind} {n}", "hw_type": "vbr", "subsystem": kind,
                         "class": "backup"} for n in range(count)]})


def _run(ctx, store, fake_ng, clock, args: dict[str, Any]):
    outcome = call_tool("list_objects", tool_ctx(call=ctx, sentence="sort Veeam jobs by their last successful run",
                                                 catalog=StaticCatalog(), clock=clock), store, fake_ng, args)
    schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
    assert outcome.ok, outcome.to_json()
    return outcome.answer


def _composed(answer, store, ctx, clock, fake_ng, kind: str) -> dict[str, Any]:
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={answer.refs_out.result_ref})
    message = build_message(compose_answer([{"kind": kind, "result_refs": [answer.refs_out.result_ref]}], env),
                            thread_id=ctx.thread_id, turn_seq=1, created_at=clock(), trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message"), schemas.errors(message, "message")
    return message


def test_an_empty_jobs_listing_names_the_job_kinds_that_hold_objects(ctx, store, fake_ng, clock):
    _estate(fake_ng)
    answer = _run(ctx, store, fake_ng, clock, {"scope": {"kind": "jobs", "platform": "vbr"}})
    held = answer.summary["kinds_holding_the_word"]
    assert [(one["kind"], one["objects"]) for one in held] == [("vmbackupjob", 10), ("agentbackupjob", 3)]
    assert any("VM Backup Job (vmbackupjob) 10" in note for note in answer.notes or [])
    [claim] = _composed(answer, store, ctx, clock, fake_ng, "absence")["claims"]
    assert claim["verification"]["passed"], claim
    assert claim["text"].endswith("kinds whose name has the word: VM Backup Job (10), Agent Backup Job (3).")


def test_an_empty_count_of_jobs_names_them_too(ctx, store, fake_ng, clock):
    _estate(fake_ng)
    answer = _run(ctx, store, fake_ng, clock, {"scope": {"kind": "jobs", "platform": "vbr"}, "count_only": True})
    [claim] = _composed(answer, store, ctx, clock, fake_ng, "count")["claims"]
    assert claim["count"] == 0 and "VM Backup Job (10)" in claim["text"], claim


def test_counterexample_an_empty_kind_whose_word_no_other_kind_holds_is_a_plain_absence(ctx, store, fake_ng, clock):
    _estate(fake_ng)
    answer = _run(ctx, store, fake_ng, clock, {"scope": {"kind": "filetotapejob", "platform": "vbr"}})
    assert "kinds_holding_the_word" not in answer.summary
