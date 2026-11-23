"""A turn that ends without an answer says what it read by NG's labels, the same as a composed answer: the runner
reads the labels before it says the reads, on every road that ends without compose_answer. Every name, key and id
here is a placeholder."""

from __future__ import annotations

import re

import pytest

from pyxbotagent.adapters.scripted import text, tool_calls
from pyxbotagent.core import schemas
from pyxbotagent.core.envelope import RefsOut, ToolAnswer
from pyxbotagent.core.refs import Freshness, Recipe, Result, Subject, pending_data

#: The keys the stand-in reads carry; NG's labels for them are VMware, Hyper-V, VM and Server (conftest DEFINITIONS).
KEYS = ("vmware", "hyperv", "vm", "virtualization")
BAD = {"name": "list_objects", "arguments": {}, "arguments_valid": False}


def _scope_tools(world) -> None:
    """Stand-in reads over a scope, keeping its keys the way NG's rows carry them (no labels)."""

    def keep(tctx, store, tool: str, scope: dict, rows: list[dict], extras: dict) -> ToolAnswer:
        ref = store.allocate_ref(tctx.call, "r")
        now = tctx.now_ms()
        store.put_result(tctx.call, Result(
            ref=ref, tool=tool, recipe=Recipe(tool=tool, args={"scope": scope}), subject=Subject(scope=scope),
            shape="rows", row_count=len(rows), complete=True, freshness=Freshness(read_at=now),
            data=pending_data(now), summary={"count": len(rows)}, created_at=now), {"rows": rows})
        return ToolAnswer(tool=tool, refs_out=RefsOut(result_ref=ref), summary={"count": len(rows)}, extras=extras)

    @world.registry.tool("list_objects")
    def list_objects(tctx, store, ng, args):
        scope = args["scope"]
        rows = [{"item_id": f"{scope['platform']}-{n}", "name": f"{scope['platform']}{n}",
                 "platform": scope["platform"], "kind": scope["kind"]} for n in range(2)]
        return keep(tctx, store, "list_objects", scope, rows, {"count": len(rows), "count_only": False})

    @world.registry.tool("health")
    def health(tctx, store, ng, args):
        rows = [{"item_id": "vmware-0", "name": "vmware0", "platform": "vmware", "kind": "vm", "status": "ok"}]
        return keep(tctx, store, "health", args["subject"]["scope"], rows,
                    {"read_at": tctx.now_ms(), "by_status": {"ok": 1}})


READS = [tool_calls(("list_objects", {"scope": {"platform": "vmware", "kind": "vm"}}),
                    ("list_objects", {"scope": {"platform": "hyperv", "kind": "vm"}}),
                    ("health", {"subject": {"scope": {"class": "virtualization"}}}))]


@pytest.mark.parametrize(("ending", "code"), [
    ([text("Both lists are long.")], "internal_error"),  # the model stops with text: no_compose
    ([tool_calls(BAD), tool_calls(BAD)], "malformed_request"),  # arguments not valid twice: invalid
])
def test_a_turn_that_ended_without_an_answer_says_its_reads_by_ngs_labels(turn, world, ending, code):
    _scope_tools(world)
    message, _model = turn("which VMs are there and how healthy are they?", READS + ending)
    assert not schemas.errors(message, "message")
    [claim] = message["claims"]
    assert claim["kind"] == "unavailable" and claim["reason_code"] == code
    said = claim["text"]
    assert "the list of the VMware VMs, the list of the Hyper-V VMs and the health of the Server objects" in said
    assert said.endswith("You can ask me to show the list of the VMware VMs.")
    spoken = {word.casefold() for word in re.findall(r"[\w-]+", said) if word.islower()}
    assert not spoken & set(KEYS), said


def test_counterexample_a_turn_that_read_nothing_names_no_platform(turn, world):
    _scope_tools(world)
    message, _model = turn("which VMs are there?", [text("There are many.")])
    said = message["claims"][0]["text"]
    assert said.endswith("You can ask again and name the object, the measure or the period you mean.")
    assert not any(label in said for label in ("VMware", "Hyper-V", "Server"))
