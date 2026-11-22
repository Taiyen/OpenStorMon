"""'What can you do?' names the configuration changes NG recorded as a kind of question, from the registered tool."""

from __future__ import annotations

from pyxbotagent.agent.runner import default_registry
from pyxbotagent.tools import about


def test_the_change_tracker_is_a_kind_of_question_only_while_its_tool_is_registered():
    registered = default_registry().names()
    kinds = {one["key"]: one for one in about.offered_kinds(registered)}
    without = {one["key"] for one in about.offered_kinds([name for name in registered
                                                          if name != "configuration_changes"])}

    assert kinds["changes"] == {"key": "changes", "section": "also",
                                "says": "the configuration changes NG's Change Tracker recorded"}
    assert "changes" not in without
    # the log lines stay their own kind: a change history is never offered as logs
    assert "logs" in without and kinds["logs"]["says"] == "log lines"
