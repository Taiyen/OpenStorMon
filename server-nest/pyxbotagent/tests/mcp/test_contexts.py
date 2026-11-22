"""A ref resolves only in the context that handed it out (else ref_not_in_context); a context the service no longer
holds, for any reason, is context_expired."""

from __future__ import annotations

import pytest
from jsonschema import Draft7Validator, Draft202012Validator

from pyxbotagent.core.clock import ManualClock
from pyxbotagent.core.ids import run_floor
from pyxbotagent.mcp import BEGIN_CONTEXT, implicit_context_id
from pyxbotagent.mcp.call import IMPLICIT_NOTE, McpCaller
from pyxbotagent.store.memory import DAY_MS
from pyxbotagent.testing import SAMPLE_NOW_MS, FakeNg, MemoryStore, mcp_context


def output_schema(mcp, tool: str) -> dict:
    return next(one for one in mcp.tools()["tools"] if one["name"] == tool)["outputSchema"]


def valid(mcp, tool: str, body: dict) -> None:
    """The body as an MCP client checks it: against the tool's output schema, in both drafts."""
    schema = output_schema(mcp, tool)
    for validator in (Draft7Validator(schema), Draft202012Validator(schema)):
        problems = [error.message for error in validator.iter_errors(body)]
        assert not problems, problems[:3]


def found_vm(mcp, estate, name: str = "app01", item_id: str = "vm-1", **call) -> str:
    estate.architecture().search(name, estate.vm(item_id, name))
    answer = mcp.call("search_objects", {"query": name, **({"context_id": call.pop("context_id")}
                                                            if "context_id" in call else {})}, **call)
    assert answer["is_error"] is False, answer
    return answer["body"]["answer"]["extras"]["candidates"][0]["ref"]


def test_begin_context_answers_a_context_its_expiry_and_the_instructions(mcp, clock):
    answer = mcp.call("begin_context", {"label": "DR cluster"})
    assert answer["is_error"] is False
    begun, note = answer["body"]["answer"], answer["body"]["context"]
    assert begun["context_id"].startswith("tc_") and len(begun["context_id"]) == 35
    assert begun["expires_at"] > clock()
    assert note == {"context_id": begun["context_id"], "implicit": False, "note": None}
    valid(mcp, BEGIN_CONTEXT, answer["body"])
    record = mcp.store.get_mcp_context(mcp_context(mcp_context_id=begun["context_id"]))
    assert record.label == "DR cluster" and not record.implicit
    assert record.api_key_digest == mcp.digest_of(mcp.CALLER_KEY)  # a digest of the key, never the key
    assert mcp.CALLER_KEY not in record.model_dump_json()


def test_two_begins_are_two_contexts(mcp):
    assert mcp.begin() != mcp.begin()


def test_begin_context_takes_only_a_label(mcp):
    answer = mcp.call("begin_context", {"context_id": None, "label": "x"})
    assert answer["is_error"] is True
    assert answer["body"]["error"]["code"] == "malformed_request"
    valid(mcp, BEGIN_CONTEXT, answer["body"])


def test_a_call_without_context_id_runs_in_the_implicit_context_of_the_key_and_says_so(mcp, estate):
    estate.architecture().search("app01", estate.vm("vm-1", "app01"))
    first = mcp.call("search_objects", {"query": "app01"})
    note = first["body"]["context"]
    assert note["implicit"] is True and IMPLICIT_NOTE in note["note"]
    caller = McpCaller.model_validate(mcp.caller())
    assert note["context_id"] == implicit_context_id(caller)
    valid(mcp, "search_objects", first["body"])
    # the same key again: the same context, so the ref found before is its own
    ref = first["body"]["answer"]["extras"]["candidates"][0]["ref"]
    again = mcp.call("capabilities", {"object_ref": ref, "kind_of": "metrics"})
    assert again["is_error"] is False and again["body"]["context"]["context_id"] == note["context_id"]
    # another key, another user: other contexts
    other_key = McpCaller.model_validate(mcp.caller(key=mcp.OTHER_KEY))
    other_user = McpCaller.model_validate(mcp.caller(user_id=8))
    assert len({note["context_id"], implicit_context_id(other_key), implicit_context_id(other_user)}) == 3


def test_a_named_context_answers_with_a_note_that_is_not_implicit(mcp, estate):
    context_id = mcp.begin()
    estate.architecture().search("app01", estate.vm("vm-1", "app01"))
    answer = mcp.call("search_objects", {"query": "app01", "context_id": context_id})
    assert answer["body"]["context"] == {"context_id": context_id, "implicit": False, "note": None}


def test_a_ref_of_another_context_of_the_caller_is_refused_as_not_in_this_context(mcp, estate):
    first, second = mcp.begin("first"), mcp.begin("second")
    ref = found_vm(mcp, estate, context_id=first)
    refused = mcp.call("capabilities", {"object_ref": ref, "kind_of": "metrics", "context_id": second})
    assert refused["is_error"] is True
    error = refused["body"]["error"]
    assert error["code"] == "ref_not_in_context"
    assert error["detail"]["refs"] == {ref: [first]}
    assert "context_id" in error["detail"]["next_step"]
    assert ref not in error["message"]  # the sentence is for the person
    assert refused["body"]["context"]["context_id"] == second
    valid(mcp, "capabilities", refused["body"])
    # the implicit context of the key is another context too
    implicit = mcp.call("capabilities", {"object_ref": ref, "kind_of": "metrics"})
    assert implicit["body"]["error"]["code"] == "ref_not_in_context"
    # in its own context the ref reads
    own = mcp.call("capabilities", {"object_ref": ref, "kind_of": "metrics", "context_id": first})
    assert own["is_error"] is False


def test_a_ref_nobody_of_this_caller_holds_stays_unknown(mcp, estate):
    found_vm(mcp, estate, context_id=mcp.begin())
    other_user = mcp.begin(user_id=8)
    refused = mcp.call("capabilities", {"object_ref": "o_1", "kind_of": "metrics", "context_id": other_user},
                       user_id=8)
    # another user's contexts are never looked at
    assert refused["body"]["error"]["code"] == "unknown_ref"


def test_a_context_nobody_made_is_expired(mcp):
    answer = mcp.call("search_objects", {"query": "app01", "context_id": "tc_" + "ab" * 16})
    assert answer["is_error"] is True
    assert answer["body"]["error"]["code"] == "context_expired"
    assert "begin_context" in answer["body"]["error"]["detail"]["next_step"]
    assert answer["body"]["context"] is None
    valid(mcp, "search_objects", answer["body"])


def test_another_users_context_reads_as_expired_never_as_someone_elses(mcp):
    context_id = mcp.begin()
    answer = mcp.call("search_objects", {"query": "app01", "context_id": context_id}, user_id=8)
    assert answer["body"]["error"]["code"] == "context_expired"


def test_a_context_unused_past_its_expiry_is_expired_and_each_call_holds_it_open(mcp, estate, clock):
    context_id = mcp.begin()
    idle = mcp.runtime.config.retention.thread_inactivity_days * DAY_MS
    clock.advance(idle - 1000)
    found_vm(mcp, estate, context_id=context_id)  # a call holds it open for another stretch
    clock.advance(idle - 1000)
    assert mcp.call("capabilities", {"object_ref": "o_1", "kind_of": "metrics",
                                     "context_id": context_id})["is_error"] is False
    clock.advance(idle + 1)
    expired = mcp.call("capabilities", {"object_ref": "o_1", "kind_of": "metrics", "context_id": context_id})
    assert expired["body"]["error"]["code"] == "context_expired"


def test_a_context_dropped_for_room_is_expired(clock, fake_ng, make_mcp):
    mcp = make_mcp(clock, MemoryStore(clock=clock, max_mcp_contexts=2), fake_ng)
    first = mcp.begin()
    clock.advance(1000)
    mcp.begin()
    clock.advance(1000)
    mcp.begin()
    assert mcp.store.describe()["mcp_contexts_dropped_for_room"] == 1
    answer = mcp.call("search_objects", {"query": "x", "context_id": first})
    assert answer["body"]["error"]["code"] == "context_expired"


def test_a_restart_loses_every_context_and_an_old_ref_is_never_taken_for_a_new_one(fake_ng, estate, make_mcp):
    before = ManualClock(SAMPLE_NOW_MS)
    first_run = make_mcp(before, MemoryStore(clock=before, floor=run_floor(before())), fake_ng)
    context_id = first_run.begin()
    estate.architecture().search("app01", estate.vm("vm-1", "app01"))
    old = first_run.call("search_objects", {"query": "app01"})["body"]["answer"]["extras"]["candidates"][0]["ref"]
    assert int(old.split("_")[1]) > run_floor(before())  # numbered above the floor of its run

    after = ManualClock(SAMPLE_NOW_MS + 3_600_000)
    second_run = make_mcp(after, MemoryStore(clock=after, floor=run_floor(after())), FakeNg())
    named = second_run.call("search_objects", {"query": "app01", "context_id": context_id})
    assert named["body"]["error"]["code"] == "context_expired"
    # the implicit context comes back under the same id, but the ref from before the restart names nothing in it
    stale = second_run.call("capabilities", {"object_ref": old, "kind_of": "metrics"})
    assert stale["is_error"] is True
    assert stale["body"]["error"]["code"] == "context_expired"
    assert stale["body"]["error"]["detail"]["refs"] == [old]


def test_mcp_calls_have_no_turn_the_context_numbers_them(mcp, estate):
    context_id = mcp.begin()
    ref = found_vm(mcp, estate, context_id=context_id)
    mcp.call("capabilities", {"object_ref": ref, "kind_of": "metrics", "context_id": context_id})
    calls = mcp.store.list_tool_calls(mcp_context(mcp_context_id=context_id))
    assert [(one.tool, one.call_seq, one.turn_seq) for one in calls] == [
        ("begin_context", 1, None), ("search_objects", 2, None), ("capabilities", 3, None)]
    assert all("context_id" not in one.args for one in calls)
    assert not any(mcp.CALLER_KEY in one.model_dump_json() for one in calls)


def test_two_calls_of_one_key_share_one_implicit_context(mcp, estate):
    estate.architecture().search("app01", estate.vm("vm-1", "app01"))
    estate.search("db01", estate.vm("vm-2", "db01"))
    first = mcp.call("search_objects", {"query": "app01"})["body"]
    second = mcp.call("search_objects", {"query": "db01"})["body"]
    assert first["context"]["context_id"] == second["context"]["context_id"]
    refs = [first["answer"]["extras"]["candidates"][0]["ref"], second["answer"]["extras"]["candidates"][0]["ref"]]
    assert refs[0] != refs[1]  # numbered on, never handed out twice


@pytest.mark.parametrize("context_id", ["tc_short", "o_1", 5, ""])
def test_a_context_id_that_is_none_the_service_hands_out_is_malformed(mcp, context_id):
    answer = mcp.call("search_objects", {"query": "app01", "context_id": context_id})
    assert answer["body"]["error"]["code"] == "malformed_request"
    valid(mcp, "search_objects", answer["body"])
