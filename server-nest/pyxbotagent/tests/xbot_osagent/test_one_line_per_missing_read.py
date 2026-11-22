"""What an answer about a name leaves out is said once per missing read, in NG's labels."""

from __future__ import annotations

from pyxbotagent.adapters.scripted import tool_calls

from .test_xbot_001_replays import SOLARIS_PART, badges, compose_over_last, every_os_agent, send_again, told

EVERY = "list all OS Agent Servers"
LINUX = {"platform": "linux", "kind": "server"}


def left_out(message) -> list[str]:
    return [text for text in badges(message) if "not in this answer" in text]


def test_a_read_of_linux_kept_after_the_warning_says_each_missing_read_once(real_turn, estate, meta):
    every_os_agent(estate)
    message, model = real_turn(EVERY, [
        tool_calls(("list_objects", {"scope": LINUX})),
        tool_calls(("list_objects", {"scope": LINUX})),
        compose_over_last(),
        send_again(),
    ])
    assert told(model.requests[1])["error"]["detail"]["why"] == "family_left_out"
    # the read kept after the warning takes in every reading of the name, so the first answer leaves nothing out
    assert told(model.requests[2])["summary"]["by_kind"] == {"server": 6, "osagent": 3}
    assert len(model.requests) == 3
    assert left_out(message) == []


def test_the_lines_say_ng_s_labels_of_what_the_turn_holds_none_of(real_turn, estate):
    every_os_agent(estate)
    message, model = real_turn(EVERY, [
        tool_calls(("list_objects", {"scope": SOLARIS_PART})),
        compose_over_last(),
        send_again(),
    ])
    assert told(model.requests[1])["summary"]["by_kind"] == {"osagent": 3, "server": 6}
    assert len(model.requests) == 2
    assert left_out(message) == []
