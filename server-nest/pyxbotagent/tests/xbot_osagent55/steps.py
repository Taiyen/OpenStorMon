"""Model steps and answer readers the OS Agent list replays share."""

from __future__ import annotations

import json
from typing import Any

from pyxbotagent.adapters.scripted import tool_calls

SERVERS = {"platforms": ["linux", "as400", "windows"], "kind": "server"}
SOLARIS_AGENTS = {"platform": "solaris", "kind": "osagent"}
SOLARIS_CDOMS = {"platform": "solaris", "kind": "cdom"}
#: The door's other pairs, in NG's order of its rows.
REST = [SOLARIS_CDOMS, SOLARIS_AGENTS]


def told(request: dict[str, Any]) -> dict[str, Any]:
    return json.loads(request["messages"][-1]["content"])


def _json(text: str) -> dict[str, Any]:
    try:
        return json.loads(text)
    except ValueError:
        return {}


def follow(tool: str):
    """A model step that sends the call the last refusal put right; with none put right the test fails."""
    def step(request: dict[str, Any]) -> dict[str, Any]:
        said = told(request)
        retry = (said.get("error") or {}).get("detail", {}).get("retry_with")
        assert retry is not None, f"the refusal put nothing right: {json.dumps(said)[:600]}"
        return tool_calls((tool, retry))
    return step


def union_of_last_two(first: int = -2):
    """A union of the newest set with the one made before it, or with the `first` set made."""
    def step(request: dict[str, Any]) -> dict[str, Any]:
        made = [ref for one in request["messages"] if one.get("role") == "tool"
                for ref in [(_json(one["content"]).get("refs_out") or {}).get("selection_ref")] if ref]
        assert len(made) >= 2, f"two sets were not made: {made}"
        return tool_calls(("combine_selections", {"op": "union", "a": made[first], "b": made[-1]}))
    return step


def compose_over_last(kind: str = "count"):
    def step(request: dict[str, Any]) -> dict[str, Any]:
        ref = (told(request).get("refs_out") or {}).get("result_ref")
        assert ref, f"the last call made no result: {json.dumps(told(request))[:600]}"
        return tool_calls(("compose_answer", {"claims": [{"kind": kind, "result_refs": [ref]}],
                                              "asked": [{"form": "which", "about": []}]}))
    return step


def ranking_over_last():
    """compose_answer as gpt-4.1 sent it on .40: a top-5 ranking over the last result, asked about its set."""
    def step(request: dict[str, Any]) -> dict[str, Any]:
        refs = told(request).get("refs_out") or {}
        assert refs.get("result_ref"), f"the last call made no result: {json.dumps(told(request))[:600]}"
        return tool_calls(("compose_answer", {"claims": [{"kind": "ranking", "result_refs": [refs["result_ref"]],
                                                          "top_n": 5}],
                                              "asked": [{"form": "which", "about": [refs["selection_ref"]]}]}))
    return step


def send_again():
    """The model sends the drafts it sent before, putting nothing right."""
    def step(request: dict[str, Any]) -> dict[str, Any]:
        last = next(one for one in reversed(request["messages"]) if one.get("role") == "assistant"
                    and any(call.get("name") == "compose_answer" for call in one.get("tool_calls") or []))
        call = next(one for one in last["tool_calls"] if one.get("name") == "compose_answer")
        arguments = call.get("arguments")
        return tool_calls(("compose_answer", json.loads(arguments) if isinstance(arguments, str) else arguments))
    return step


def the_whole_list(first: Any) -> list[Any]:
    """The reads that make the whole list after `first`: the servers, then each other pair joined to them."""
    return [first, tool_calls(("list_objects", {"scope": SOLARIS_CDOMS})), union_of_last_two(),
            tool_calls(("list_objects", {"scope": SOLARIS_AGENTS})), union_of_last_two(), compose_over_last()]


def badges(message: dict[str, Any]) -> list[str]:
    return [badge["text"] for block in message["blocks"] for badge in block["badges"]]


def tool_steps(message: dict[str, Any], tool: str) -> list[dict[str, Any]]:
    return [step for step in message["trace"] if step.get("tool") == tool and step.get("kind") == "tool"]


def listed(message: dict[str, Any]) -> list[tuple[str, str]]:
    rows = [row for block in message["blocks"] if block["type"] == "table"
            for row in block["config"].get("rows_inline") or []]
    return [tuple(row[0]["item_id"].split("-")[:2]) for row in rows]


def scope_sent(args: dict[str, Any]) -> dict[str, Any]:
    return args.get("scope") or args["subject"]["scope"]


def counted(message: dict[str, Any]) -> list[str]:
    return [claim["text"] for claim in message["claims"] if claim["verification"]["passed"]]
