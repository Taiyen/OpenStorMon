"""Only a name that stands for several kinds widens a listing; names of one kind and other words read as before."""

from __future__ import annotations

from pyxbotagent.adapters.scripted import tool_calls

from . import conftest
from .conftest import badges, compose_over_last, counted, told


def plain(message, model, at: int = 1) -> dict:
    """The read's answer, once it is shown to say nothing of the name's other kinds."""
    read = told(model.requests[at])
    assert not any("The name" in note for note in read.get("notes") or [])
    assert not any(word in text for text in badges(message) for word in ("Solaris", "Windows", "CDOM"))
    return read


def test_a_list_whose_name_holds_one_kind_reads_only_the_scope_sent(real_turn, estate):
    estate.agent_list([("linux", "server"), ("as400", "server")]).every_kind()
    message, model = real_turn("how many OS Agent Servers are there?", [
        tool_calls(("list_objects", {"scope": {"platforms": ["linux", "as400"], "kind": "server"},
                                     "count_only": True})),
        compose_over_last(),
    ])
    read = plain(message, model)
    assert read["summary"] == {**read["summary"], "count": 42, "count_only": True}
    assert estate.items_read(counts=True) == [("linux", "server"), ("as400", "server")]
    assert estate.items_read() == []


def test_counterexample_solaris_os_agents_are_the_solaris_kind_alone(real_turn, estate):
    estate.agent_list().every_kind()
    message, model = real_turn("list all Solaris OS Agents", [
        tool_calls(("list_objects", {"scope": {"platform": "solaris", "kind": "osagent"}})),
        compose_over_last(),
    ])
    assert plain(message, model)["summary"]["count"] == 8
    assert estate.items_read() == [("solaris", "osagent")]


def test_counterexample_linux_servers_are_not_widened(real_turn, estate):
    estate.agent_list().every_kind()
    message, model = real_turn("how many Linux servers are there?", [
        tool_calls(("list_objects", {"scope": {"platform": "linux", "kind": "server"}, "count_only": True})),
        compose_over_last(),
    ])
    assert plain(message, model)["summary"]["count"] == 36
    assert ("linux", "server") in estate.items_read(counts=True) and estate.items_read() == []
    assert not any(platform in ("solaris", "windows") for platform, _kind in estate.items_read(counts=True))


def test_counterexample_os_agent_jobs_are_the_jobs_alone(real_turn, estate):
    estate.agent_list().every_kind()
    message, model = real_turn("list OS Agent jobs", [
        tool_calls(("list_objects", {"scope": {"platforms": ["linux", "as400"], "kind": "job"}})),
        compose_over_last(),
    ])
    assert plain(message, model)["summary"]["count"] == 5
    assert sorted(estate.items_read()) == [("as400", "job"), ("linux", "job")]


def test_counterexample_a_listing_by_names_reads_the_names_alone(run, estate):
    estate.agent_list().every_kind()
    estate.ng.add("POST", conftest.ITEMS, body={"subject": {"subsystem": "server", "names": ["linux-server-01"]},
                                                "page": 1, "limit": 1000},
                  response={"count": 1, "items": [conftest.row("linux", "server", 1)]})
    estate.ng.add("GET", "architecture/search", params={"search": "linux-server-01", "limit": 200},
                  response={"metadata": {"start": 0, "end": 199, "max": 0, "page": 0},
                            "items": [conftest.row("linux", "server", 1)]})
    answer = run("list_objects", {"scope": {"platforms": ["linux", "as400", "windows"], "kind": "server"},
                                  "names": ["linux-server-01"]},
                 sentence="is linux-server-01 one of the OS Agent Servers?").to_json()
    assert answer["summary"]["count"] == 1
    assert not any("The name" in note for note in answer.get("notes") or [])


def test_a_kind_of_the_name_that_holds_nothing_is_read_and_not_said_as_left_out(real_turn, estate, monkeypatch):
    monkeypatch.setitem(conftest.HELD, ("solaris", "osagent"), 0)
    estate.no_agent_list().every_kind()
    message, model = real_turn("how many OS Agent Servers are there?", [
        tool_calls(("list_objects", {"scope": {"platforms": ["linux", "as400"], "kind": "server"},
                                     "count_only": True})),
        compose_over_last(),
    ])
    read = told(model.requests[1])
    assert ("solaris", "osagent") in estate.items_read()
    assert ("solaris", "osagent", "covered") in [(one["platform"], one["kind"], one["status"])
                                                 for one in read["coverage"]["platforms"]]
    [text] = counted(message)
    assert text.startswith("42 objects")
    assert not any("not in this answer" in one for one in badges(message))
    assert len(model.requests) == 2
