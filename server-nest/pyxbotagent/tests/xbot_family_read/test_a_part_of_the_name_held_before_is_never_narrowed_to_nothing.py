"""A set of one part of the name, held from before, narrowed to another part is refused and never said as none."""

from __future__ import annotations

from pyxbotagent.adapters.scripted import tool_calls

from . import conftest
from .conftest import compose_over_last, send_again, told

SOLARIS = {"platform": "solaris", "kind": "osagent"}
NAME = "list all OS Agent Servers"


def solaris_seen(estate) -> None:
    """NG grants the access check of the Solaris OS Agents, which a set or result of an earlier turn needs."""
    estate.agent_list().every_kind()
    held = conftest.rows("solaris", "osagent")
    estate.ng.add("POST", "exporter/configuration",
                  body={"uuids": [one["item_id"] for one in held], "typed": True, "properties": []},
                  response=[{**one, "configuration": {}} for one in held])


def held_solaris(real_turn, estate) -> None:
    """The person first asks for the Solaris OS Agents alone, which makes s_1 and r_1 of that kind only."""
    solaris_seen(estate)
    first, model = real_turn("list all Solaris OS Agents", [
        tool_calls(("list_objects", {"scope": SOLARIS})),
        compose_over_last(),
    ])
    assert told(model.requests[1])["refs_out"]["selection_ref"] == "s_1"
    assert told(model.requests[1])["summary"]["by_kind"] == {"osagent": 8}
    assert [claim["text"] for claim in first["claims"]] == ["8 Solaris OS Agents."]


def test_the_held_solaris_set_narrowed_to_linux_is_refused_never_said_as_none_passed(real_turn, estate):
    held_solaris(real_turn, estate)
    message, model = real_turn(NAME, [
        tool_calls(("narrow_selection", {"selection_ref": "s_1", "platforms": ["linux"]})),
        tool_calls(("compose_answer", {"claims": [{"kind": "none_passed", "result_refs": ["r_1"]}]})),
        send_again,
    ])
    narrowed = told(model.requests[1])["error"]
    assert narrowed["code"] == "unknown_scope_value"
    assert "by construction" in narrowed["message"]
    next_step = narrowed["detail"]["next_step"]
    assert "scope platforms linux, as400, windows, kind server" in next_step
    assert "scope platform solaris, kind cdom" in next_step
    assert "combine it with s_1 by combine_selections op union" in next_step
    [draft] = [claim for claim in message["claims"] if "none_passed" in (claim["kind"], claim.get("failed_claim_kind"))]
    assert not draft["verification"]["passed"]
    assert not [claim for claim in message["claims"] if claim["kind"] == "none_passed"
                and claim["verification"]["passed"]]


def test_counterexample_the_held_set_narrowed_to_its_own_platform_narrows(run, estate):
    solaris_seen(estate)
    held = run("list_objects", {"scope": SOLARIS}, sentence="list all Solaris OS Agents").to_json()
    assert held["summary"]["by_kind"] == {"osagent": 8}
    narrowed = run("narrow_selection", {"selection_ref": held["refs_out"]["selection_ref"], "platforms": ["solaris"]},
                   sentence=NAME)
    assert narrowed.refusal is None, narrowed.to_json()
    assert narrowed.to_json()["summary"]["kept"] == 8
