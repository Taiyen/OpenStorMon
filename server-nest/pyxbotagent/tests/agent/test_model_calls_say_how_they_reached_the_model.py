from __future__ import annotations

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.core import schemas


def _unavailable():
    return tool_calls(("compose_answer", {"claims": [{"kind": "unavailable", "result_refs": [],
                                                       "unavailable_reason": "unsupported"}]}))


def test_each_model_call_keeps_how_it_reached_the_provider(turn, store, ctx):
    first = tool_calls(("search_objects", {"query": "app01"}))
    first["connection"] = {"new": 1, "reused": 0, "retried": 0}
    second = tool_calls(("search_objects", {"query": "app02"}))
    second["connection"] = {"new": 0, "reused": 1, "retried": 1}
    third = _unavailable()
    third["connection"] = {"new": "one", "reused": 0, "retried": 0}
    turn("What are app01 and app02?", [first, second, third])
    calls = store.list_model_calls(ctx)
    assert [None if one.connection is None else one.connection.to_json() for one in calls] == [
        {"new": 1, "reused": 0, "retried": 0}, {"new": 0, "reused": 1, "retried": 1}, None]
    for one in calls:
        assert not schemas.errors(one.to_json(), "storage#/$defs/model_calls")


def test_a_stand_in_model_says_nothing_of_a_connection(turn, store, ctx):
    turn("What is app01?", [_unavailable(), _unavailable()])
    assert [one.connection for one in store.list_model_calls(ctx)] == [None, None]
