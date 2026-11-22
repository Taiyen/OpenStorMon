"""Three ESXi hosts share a name across vCenters; the advisor doesn't cover ESXi hosts. Covers telling them apart by
vCenter (not by id tail), the advisor's refusal reaching the person as written, and no question being asked when
every candidate's kind is refused."""

from __future__ import annotations

import ast
from pathlib import Path
from typing import Any

import pytest

from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.runner import default_registry, run_turn
from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.compose.base import UNSAID_CODES, SeenRefusal, names_internal, said_reason
from pyxbotagent.compose.names import distinct_labels
from pyxbotagent.core import schemas
from pyxbotagent.core.refs import ObjectRef, Origin, Parent
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, ask_request, credentials, tool_ctx
from pyxbotagent.tools import state  # noqa: F401 - registers the advisor
from pyxbotagent.tools.registry import REGISTRY
from pyxbotagent.testing.ng_rows import search_parents

NAME = "esx-01.lab.example"
SENTENCE = f"Is ESXi host {NAME} oversized?"
VCENTERS = ("vc-east", "vc-west", "vc-north")
HOST_IDS = tuple(f"vmware_{one}_esxi_host-1" for one in ("0e", "0w", "0n"))
BADGE_WORDS = "found but not answered"


def _search_row(index: int) -> dict[str, Any]:
    vcenter = VCENTERS[index]
    return {"label": NAME, "item_id": HOST_IDS[index], "hw_type": "vmware", "class": "virtualization",
            "subsystem": "esxi", **search_parents("DC-1", f"dc-{vcenter}", kind="datacenter")}


def _parents(index: int) -> dict[str, Any]:
    """One host's parents: its datacenter, cluster, vCenter and datastores."""
    vcenter = VCENTERS[index]

    def row(item_id: str, label: str, kind: str, *, root: bool = False) -> dict[str, Any]:
        return {"item_id": item_id, "label": label, "hw_type": "vmware", "subsystem": kind, "depth": 1,
                "is_root": root}

    return {"item": {"item_id": HOST_IDS[index], "label": NAME, "hw_type": "vmware", "subsystem": "esxi"},
            "direction": "parents",
            "items": [row(f"dc-{vcenter}", "DC-1", "datacenter"), row(f"cl-{vcenter}", "Prod", "cluster"),
                      row(f"vcenter-{vcenter}", vcenter, "vcenter", root=True),
                      row(f"ds1-{vcenter}", "ds-1", "datastore"), row(f"ds2-{vcenter}", "ds-2", "datastore")]}


def _record_search(fake_ng) -> None:
    fake_ng.add("GET", "architecture/search", params={"search": NAME, "limit": 200},
                response={"metadata": {"total": 3}, "items": [_search_row(index) for index in range(3)]})


def _record_parents(fake_ng) -> None:
    for index in range(3):
        fake_ng.add("GET", f"architecture/relations/{HOST_IDS[index]}", params={"direction": "ancestry", "depth": 3},
                    response=_parents(index))


def _parents_read(fake_ng) -> list[str]:
    return [path for _method, path, _payload in fake_ng.requests if path.startswith("architecture/relations/")]


def _compose(*drafts: dict[str, Any]) -> dict[str, Any]:
    return tool_calls(("compose_answer", {"claims": list(drafts)}))


def _question(*refs: str) -> dict[str, Any]:
    return {"kind": "question", "result_refs": [], "question": {
        "text": "", "why": "ambiguous_object", "allow_free_text": True,
        "options": [{"object_ref": ref} for ref in refs]}}


UNAVAILABLE = {"kind": "unavailable", "result_refs": [], "unavailable_reason": "unsupported"}


def _texts(message: dict[str, Any]) -> list[str]:
    return [block["fallback_text"] for block in message["blocks"]]


def _badges(message: dict[str, Any]) -> list[str]:
    return [badge["text"] for block in message["blocks"] for badge in block["badges"]]


@pytest.fixture
def turn(clock, store, fake_ng):
    """One turn of the service with its real tools, NG recorded, and a scripted model."""
    from pyxbotagent.core.config import Config
    from pyxbotagent.core.runtime import Runtime
    from pyxbotagent.core.context import ModelConfig

    runtime = Runtime(config=Config(), clock=clock, store=store, catalog=StaticCatalog(),
                      ng_factory=lambda ctx, creds: fake_ng)
    model = ModelConfig(provider="openai", model="gpt-4.1-2025-04-14",
                        endpoint="https://llm.invalid/v1/chat/completions", api_key="sk-placeholder-000000",
                        project_id=None, enabled=True, source="ng-settings")
    counter = {"n": 0}

    def run(message: str, steps: list[Any], **fields: Any) -> dict[str, Any]:
        counter["n"] += 1
        adapter = ScriptedAdapter(steps)
        request = ask_request(message, credentials=credentials(model=model), turn_token=f"turn-{counter['n']}",
                              **fields)
        answer = run_turn(request, runtime, adapter_factory=lambda choice: adapter, registry=default_registry(),
                          environ={})
        assert not schemas.errors(answer, "message"), schemas.errors(answer, "message")
        return answer

    return run


def _ask_which(turn, fake_ng) -> dict[str, Any]:
    """Turn 1 the way it went live: the search finds three hosts and the model asks which one."""
    _record_search(fake_ng)
    _record_parents(fake_ng)
    return turn(SENTENCE, [tool_calls(("search_objects", {"query": NAME})), _compose(_question("o_1", "o_2", "o_3"))])


def test_hosts_of_one_name_are_offered_by_their_vcenter_never_by_the_end_of_an_id(turn, fake_ng, store, ctx):
    message = _ask_which(turn, fake_ng)
    [claim] = message["claims"]
    assert claim["kind"] == "question"
    labels = [option["label"] for option in claim["options"]]
    # NG's label of the platform, read once before composing; NG gives no label of esxi or vcenter here, so no key
    # is said: the vCenter's name tells them apart
    assert labels == [f"{NAME} · VMware · under DC-1 · {vcenter}" for vcenter in VCENTERS]
    assert not any("id …" in label for label in labels)
    # the cluster is the same for all three, so it tells nothing and is not said
    assert not any("Prod" in label for label in labels)
    # one read of the parents per host, kept with its ref (the datastores it uses are not what it sits in)
    assert sorted(_parents_read(fake_ng)) == sorted(f"architecture/relations/{one}" for one in HOST_IDS)
    for index, ref in enumerate(("o_1", "o_2", "o_3")):
        held = store.get_object_ref(ctx, ref)
        assert [(one.kind, one.name) for one in held.containers] == [("cluster", "Prod"),
                                                                      ("vcenter", VCENTERS[index])]


def test_a_typed_answer_names_the_host_by_its_vcenter(turn, fake_ng, store, ctx):
    _ask_which(turn, fake_ng)
    message = turn("the one in vc-west", [tool_calls(("advisor", {"subject": {"object_ref": "o_2"}})),
                                         _compose(UNAVAILABLE)])
    chosen = store.get_object_ref(ctx, "o_2")
    assert chosen.status == "confirmed" and chosen.origin.how == "corrected"
    assert "vc-west" in chosen.origin.matched_words
    assert message["claims"][0]["kind"] == "unavailable"


def test_a_question_asked_again_reads_nothing_more_from_ng(turn, fake_ng, store, ctx):
    first = _ask_which(turn, fake_ng)
    question = first["claims"][0]["question_id"]
    read_before = len(_parents_read(fake_ng))
    again = turn("", [], answer_to={"question_id": question, "free_text": "neither of them"})
    assert again["claims"][0]["kind"] == "question"
    assert [one["label"] for one in again["claims"][0]["options"]] == [
        one["label"] for one in first["claims"][0]["options"]]
    assert len(_parents_read(fake_ng)) == read_before


def test_when_ng_does_not_answer_about_the_parents_the_end_of_the_id_still_tells_them_apart(turn, fake_ng):
    _record_search(fake_ng)
    for index in range(3):
        fake_ng.add("GET", f"architecture/relations/{HOST_IDS[index]}", params={"direction": "ancestry", "depth": 3},
                    error={"status": 502, "kind": "status", "body": "Bad Gateway"})
    message = turn(SENTENCE, [tool_calls(("search_objects", {"query": NAME})), _compose(_question("o_1", "o_2"))])
    [claim] = message["claims"]
    assert claim["kind"] == "question" and len(claim["options"]) == 3
    labels = [option["label"] for option in claim["options"]]
    assert len(set(labels)) == 3 and all("id …" in label for label in labels)


def _parent(kind: str, name: str) -> Parent:
    return Parent(item_id=f"{kind}-{name}", name=name, kind=kind)


def test_labels_take_the_nearest_object_above_that_differs_and_split_again_where_needed():
    base = ("db01 · vm · vmware", [], None)
    above = [
        [_parent("esxi", "esx-1"), _parent("cluster", "c-a"), _parent("vcenter", "vc-1")],
        [_parent("esxi", "esx-1"), _parent("cluster", "c-b"), _parent("vcenter", "vc-1")],
        [_parent("esxi", "esx-1"), _parent("cluster", "c-b"), _parent("vcenter", "vc-2")],
    ]
    labels = distinct_labels([base, base, base], above)
    # the host is the same; the cluster tells the first apart; the vCenter then tells the other two apart
    assert labels == ["db01 · vm · vmware · c-a", "db01 · vm · vmware · c-b · vc-1", "db01 · vm · vmware · c-b · vc-2"]
    # nothing above differs: only then the end of the id
    same = [[_parent("vcenter", "vc-1")]] * 2
    tails = distinct_labels([("db01", [], "vm-aaaaaaa1"), ("db01", [], "vm-aaaaaaa2")], same)
    assert tails == ["db01 · id …aaaaa1", "db01 · id …aaaaa2"]


def _host(store, ctx, index: int, *, status: str = "candidate") -> str:
    obj = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=HOST_IDS[index], class_="virtualization",
                    platform="vmware", kind="esxi", name=NAME, verified_by="search", verified_at=SAMPLE_NOW_MS,
                    status=status, candidates_found=3, origin=Origin(turn_seq=1, how="named", phrase=NAME))
    store.put_object_ref(ctx, obj)
    return obj.ref


def _vm(store, ctx, item_id: str, name: str, *, status: str = "candidate") -> str:
    obj = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=item_id, class_="virtualization", platform="vmware",
                    kind="vm", name=name, verified_by="search", verified_at=SAMPLE_NOW_MS, status=status,
                    candidates_found=2, origin=Origin(turn_seq=1, how="named", phrase=name))
    store.put_object_ref(ctx, obj)
    return obj.ref


def test_the_advisor_refuses_hosts_by_name_and_kind_before_one_must_be_chosen(store, ctx, fake_ng, clock):
    refs = [_host(store, ctx, index) for index in range(3)]
    tctx = tool_ctx(call=ctx, sentence=SENTENCE, catalog=StaticCatalog(), clock=clock)
    outcome = REGISTRY.call("advisor", tctx, store, fake_ng, {"subject": {"object_refs": refs}})
    assert outcome.refusal_code == "unsupported"
    message = outcome.refusal.message
    assert message == ("NG's advisor gives right-sizing advice only for objects of kind vm, server, node or pool; "
                       f"{NAME} is of kind esxi, which it does not cover.")
    assert not names_internal(message)
    detail = outcome.refusal.detail
    assert detail["not_covered"] == [{"platform": None, "kind": "esxi"}] and detail["object_refs"] == refs
    assert "do not ask which" in detail["next_step"]
    assert fake_ng.requests == []  # refused before NG is asked


def test_objects_the_advisor_does_not_cover_among_others_are_left_out_and_said(store, ctx, fake_ng, clock):
    # two objects the person named, each found once: a set to read, not a choice to make
    host = _host(store, ctx, 0, status="determined")
    vm = _vm(store, ctx, "vm-1", "app01", status="determined")
    fake_ng.add("POST", "advisor", body={"hw_type": "vmware", "kind": "vm", "window": "week", "item_ids": ["vm-1"]},
                response={"hw_type": "vmware", "kind": "vm", "window": "week", "savings": None, "items": [
                    {"item_id": "vm-1", "label": "app01", "parent": "c-a", "score": 40,
                     "cpu": {"current": 8, "advice": 4, "diff": -4, "status": "decrease", "reason": "low use"},
                     "memory": None}]})
    tctx = tool_ctx(call=ctx, sentence=f"Are app01 and {NAME} oversized?", catalog=StaticCatalog(), clock=clock)
    outcome = REGISTRY.call("advisor", tctx, store, fake_ng, {"subject": {"object_refs": [vm, host]}})
    assert outcome.ok, outcome.to_json()
    answer = outcome.answer
    assert [row["object_ref"] for row in answer.rows] == [vm]
    assert answer.missing_ids == [HOST_IDS[0]]
    [skipped] = [one for one in answer.coverage.platforms if one.status == "skipped"]
    assert skipped.kind == "esxi" and f"{NAME} is of kind esxi, which" in skipped.reason
    # the answer does not cover every object asked, and says which one it left out and why
    assert f"{NAME} is of kind esxi, which" in answer.page.note
    assert any(f"{NAME} is of kind esxi" in note for note in answer.notes)


def test_after_the_pick_the_refusal_is_said_as_the_tool_wrote_it_and_no_badge_is_added(turn, fake_ng, store, ctx):
    first = _ask_which(turn, fake_ng)
    question = first["claims"][0]["question_id"]
    message = turn("", [tool_calls(("advisor", {"subject": {"object_ref": "o_3"}})), _compose(UNAVAILABLE)],
                   answer_to={"question_id": question, "option_id": "3"})
    [claim] = message["claims"]
    assert claim["kind"] == "unavailable" and claim["verification"]["passed"]
    assert claim["text"] == (f"I could not answer this for {NAME}: XorMon's advisor gives right-sizing advice only for "
                             f"objects of kind vm, server, node or pool; {NAME} is of kind esxi (VMware), which it "
                             "does not cover.")
    assert "o_3" not in claim["text"] and "outside what the service can answer" not in claim["text"]
    assert claim["subject"]["object_refs"] == ["o_3"]
    assert not any(BADGE_WORDS in badge for badge in _badges(message))


@pytest.mark.parametrize("ends_with", ["question", "unavailable", "both"])
def test_no_question_is_asked_when_the_operation_is_refused_for_the_kind_of_every_candidate(ends_with, turn,
                                                                                            fake_ng, store, ctx):
    _record_search(fake_ng)
    _record_parents(fake_ng)
    drafts = {"question": [_question("o_1", "o_2", "o_3")], "unavailable": [UNAVAILABLE],
              "both": [_question("o_1", "o_2", "o_3"), UNAVAILABLE]}[ends_with]
    message = turn(SENTENCE, [tool_calls(("search_objects", {"query": NAME})),
                              tool_calls(("advisor", {"subject": {"object_refs": ["o_1", "o_2", "o_3"]}})),
                              _compose(*drafts)])
    kinds = [claim["kind"] for claim in message["claims"]]
    if ends_with == "both":
        # the question is for another part of the sentence, so a refusal never silently replaces it
        assert kinds == ["question", "unavailable"], message["claims"]
        assert _texts(message)[1] == (f"I could not answer this for {NAME}: XorMon's advisor gives right-sizing advice "
                                      f"only for objects of kind vm, server, node or pool; {NAME} is of kind esxi "
                                      "(VMware), which it does not cover.")
        assert not any(BADGE_WORDS in badge for badge in _badges(message))
        return
    assert kinds == ["unavailable"], message["claims"]
    assert [block["type"] for block in message["blocks"]] == ["text"]
    # said once, even when the model both asked and passed the refusal on
    assert _texts(message) == [f"I could not answer this for {NAME}: XorMon's advisor gives right-sizing advice only for "
                               f"objects of kind vm, server, node or pool; {NAME} is of kind esxi (VMware), which it "
                               "does not cover."]
    assert set(message["claims"][0]["subject"]["object_refs"]) == {"o_1", "o_2", "o_3"}
    assert not any(BADGE_WORDS in badge for badge in _badges(message))
    # the search placed each host once, looking for a place the sentence names; the answer read nothing more
    assert sorted(_parents_read(fake_ng)) == sorted(f"architecture/relations/{one}" for one in HOST_IDS)


def test_the_model_reads_nothing_about_candidates_and_checks_only_what_their_kinds_decide():
    """Before the question, only kinds are checked - candidates are never read, alone or all at once."""
    from pyxbotagent.agent.prompt import INSTRUCTIONS, TOOL_PURPOSES
    from pyxbotagent.tools.state import ADVISOR_KINDS
    assert "no tool reads anything about the candidates - not one of them, not all of them in one call" in INSTRUCTIONS
    assert "no candidate is of those kinds" in INSTRUCTIONS
    assert "next_step" in INSTRUCTIONS
    purpose = TOOL_PURPOSES["advisor"]
    assert all(kind in purpose for kind in ADVISOR_KINDS)
    assert "refuses them by kind and reads nothing" in purpose
    assert "Candidates of a kind it covers are asked about first" in purpose


VM_NAME = "app-01.lab.example"
VM_IDS = tuple(f"vmware_{one}_vm-7" for one in ("0e", "0w", "0n"))
ADVICE_FOR_ONE_VM = {"hw_type": "vmware", "kind": "vm", "window": "week", "savings": None, "items": [
    {"item_id": "vm-1", "label": "app01", "parent": "c-a", "score": 40,
     "cpu": {"current": 8, "advice": 4, "diff": -4, "status": "decrease", "reason": "low use"}, "memory": None}]}


def _record_vms(fake_ng) -> None:
    """Three VMs of one name, each on a host of one name in its own vCenter: the search, and the parents of each."""
    rows = [{"label": VM_NAME, "item_id": VM_IDS[index], "hw_type": "vmware", "class": "virtualization",
             "subsystem": "vm", **search_parents("App-Tier", f"pool-{vcenter}", kind="pool")}
            for index, vcenter in enumerate(VCENTERS)]
    fake_ng.add("GET", "architecture/search", params={"search": VM_NAME, "limit": 200},
                response={"metadata": {"total": 3}, "items": rows})
    for index, vcenter in enumerate(VCENTERS):
        def row(item_id: str, label: str, kind: str, *, root: bool = False) -> dict[str, Any]:
            return {"item_id": item_id, "label": label, "hw_type": "vmware", "subsystem": kind, "depth": 1,
                    "is_root": root}

        fake_ng.add("GET", f"architecture/relations/{VM_IDS[index]}", params={"direction": "ancestry", "depth": 3},
                    response={"direction": "parents", "items": [
                        row(f"pool-{vcenter}", "App-Tier", "pool"), row(f"host-{vcenter}", NAME, "esxi"),
                        row(f"cl-{vcenter}", "Prod", "cluster"), row(f"vcenter-{vcenter}", vcenter, "vcenter", root=True),
                        row(f"ds1-{vcenter}", "ds-1", "datastore"), row(f"ds2-{vcenter}", "ds-2", "datastore")]})


def test_the_advisor_reads_nothing_for_candidates_until_the_person_chose(store, ctx, fake_ng, clock):
    """Only the kind is checked before the person chose; candidates are not read, alone or all at once."""
    refs = [_vm(store, ctx, f"vm-{index}", "app01") for index in range(3)]
    tctx = tool_ctx(call=ctx, sentence="Is VM app01 oversized?", catalog=StaticCatalog(), clock=clock)
    outcome = REGISTRY.call("advisor", tctx, store, fake_ng, {"subject": {"object_refs": refs}})
    assert outcome.refusal_code == "ambiguous_subject"
    assert outcome.refusal.message == ("More than one object wears the name app01, and which one is meant has not "
                                       "been chosen yet, so NG's advisor was not asked.")
    assert not names_internal(outcome.refusal.message)
    detail = outcome.refusal.detail
    assert detail["object_refs"] == refs and "a question with these refs as options" in detail["next_step"]
    host = _host(store, ctx, 0)
    for subject in ({"object_ref": refs[0]}, {"object_refs": [refs[0], host]}):
        again = REGISTRY.call("advisor", tctx, store, fake_ng, {"subject": subject})
        assert again.refusal_code == "ambiguous_subject", again.to_json()
    assert fake_ng.requests == []
    # the one the person picked is read, and only it
    picked = store.get_object_ref(ctx, refs[1])
    store.put_object_ref(ctx, picked.model_copy(update={"status": "confirmed"}))
    fake_ng.add("POST", "advisor", body={"hw_type": "vmware", "kind": "vm", "window": "week", "item_ids": ["vm-1"]},
                response=ADVICE_FOR_ONE_VM)
    chosen = REGISTRY.call("advisor", tctx, store, fake_ng, {"subject": {"object_ref": refs[1]}})
    assert chosen.ok, chosen.to_json()
    assert [row["object_ref"] for row in chosen.answer.rows] == [refs[1]]


def test_a_question_comes_before_advice_for_vms_of_one_name(turn, fake_ng):
    """The whole turn: the model sends every VM wearing the name to the advisor, nothing is read, and the question
    tells the VMs apart by their vCenter."""
    _record_vms(fake_ng)
    message = turn(f"Is VM {VM_NAME} oversized?", [
        tool_calls(("search_objects", {"query": VM_NAME})),
        tool_calls(("advisor", {"subject": {"object_refs": ["o_1", "o_2", "o_3"]}})),
        _compose(_question("o_1", "o_2", "o_3"))])
    [claim] = message["claims"]
    assert claim["kind"] == "question"
    assert [option["label"] for option in claim["options"]] == [
        f"{VM_NAME} · VM · VMware · under App-Tier · {vcenter}" for vcenter in VCENTERS]
    assert not [path for _method, path, _payload in fake_ng.requests if path == "advisor"]


def test_a_question_between_objects_of_other_kinds_than_the_refused_one_is_still_asked(store, ctx, clock):
    refs = [_vm(store, ctx, "vm-1", "app01"), _vm(store, ctx, "vm-2", "app01")]
    env = ComposeEnv(ctx=ctx, store=store, ng=None, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     refusals=[SeenRefusal.of("advisor", "unsupported", "not for hosts",
                                              detail={"not_covered": [{"platform": None, "kind": "esxi"}]})])
    composed = compose_answer([_question(*refs)], env)
    assert [part.claim["kind"] for part in composed.parts] == ["question"]


def test_an_answer_that_refuses_the_whole_question_marks_no_object_partial(store, ctx, clock):
    host = _host(store, ctx, 0, status="determined")
    obj = store.get_object_ref(ctx, host)
    store.put_object_ref(ctx, obj.model_copy(update={"origin": Origin(turn_seq=1, how="named", phrase=NAME)}))
    # the name was looked up and found in this turn, so the refusal rests on a read
    env = ComposeEnv(ctx=ctx, store=store, ng=None, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     answered=[("search_objects", {"candidates_found": 1})])
    composed = compose_answer([UNAVAILABLE], env)  # no tool refused: the service's own words
    from pyxbotagent.compose import partial_badges
    assert composed.parts[0].claim["verification"]["passed"]
    assert partial_badges(composed, store, ctx, 1) == []
    message = build_message(composed, thread_id=ctx.thread_id, turn_seq=1, created_at=clock(), trace=[], usage=None,
                            turn_ms=0, extra_badges=partial_badges(composed, store, ctx, 1))
    assert not any(BADGE_WORDS in badge for badge in _badges(message))

SRC_DIR = Path(__file__).resolve().parents[2] / "src" / "pyxbotagent"
#: Never formatted into what the person reads - a path is said by its door, without the id.
_INTERNAL_ATTRS = {"ref", "item_id", "tool", "selection_ref", "result_ref", "path"}
_INTERNAL_NAMES = {"ref", "ids", "tool_name", "sel_ref", "path"}
#: Words that point at what only the assistant sees.
_INTERNAL_PHRASES = ("detail.", "the detail", "door")
#: Refusals about the conversation itself: the caller's, never said as an answer.
_CONVERSATION_CODES = {"context_invalid", "context_expired", "cancelled"}


def _internal_value(expr: ast.AST) -> str | None:
    if isinstance(expr, ast.Call) and getattr(expr.func, "id", None) == "door_of":
        return None
    for node in ast.walk(expr):
        if isinstance(node, ast.Attribute) and node.attr in _INTERNAL_ATTRS:
            return ast.unparse(node)
        if isinstance(node, ast.Name) and (node.id in _INTERNAL_NAMES or node.id.endswith("_ref")):
            return node.id
        if isinstance(node, ast.Constant) and node.value in ("selection_ref", "object_ref"):
            return str(node.value)
    return None


def _with_parents(tree: ast.AST) -> ast.AST:
    for node in ast.walk(tree):
        for child in ast.iter_child_nodes(node):
            child.parent = node  # type: ignore[attr-defined]
    return tree


def _function_of(node: ast.AST) -> ast.AST | None:
    while node is not None and not isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
        node = getattr(node, "parent", None)
    return node


def _sentence_names(expr: ast.AST) -> set[str]:
    """The variables a message is put together from ('said + ...', 'message'); not the values formatted into it."""
    if isinstance(expr, ast.Name):
        return {expr.id}
    if isinstance(expr, (ast.BinOp, ast.IfExp)):
        return set().union(*(_sentence_names(one) for one in ast.iter_child_nodes(expr)))
    return set()


def _message_parts(node: ast.Call, message: ast.AST) -> list[ast.AST]:
    """The message, and when it is built in a variable first, every value that variable is given in the function."""
    names = _sentence_names(message)
    parts = [message]
    function = _function_of(node)
    for one in ast.walk(function) if function is not None and names else ():
        if isinstance(one, (ast.Assign, ast.AugAssign, ast.AnnAssign)) and one.value is not None:
            targets = one.targets if isinstance(one, ast.Assign) else [one.target]
            if any(isinstance(target, ast.Name) and target.id in names for target in targets):
                parts.append(one.value)
    return parts


def _person_refusals() -> list[tuple[str, int, list[ast.AST]]]:
    """Every refusal in the service whose sentence the composer says to the person."""
    found = []
    for path in sorted(SRC_DIR.rglob("*.py")):
        tree = _with_parents(ast.parse(path.read_text()))
        for node in ast.walk(tree):
            if not (isinstance(node, ast.Call) and getattr(node.func, "id", None) == "Refusal"
                    and len(node.args) >= 2 and isinstance(node.args[0], ast.Constant)):
                continue
            if node.args[0].value in UNSAID_CODES | _CONVERSATION_CODES:
                continue
            found.append((str(path.relative_to(SRC_DIR)), node.lineno, _message_parts(node, node.args[1])))
    return found


def test_the_refusals_a_person_may_read_name_no_ref_id_tool_argument_or_detail():
    refusals = _person_refusals()
    assert len(refusals) > 60  # the scan sees the whole service
    assert {file.split("/")[0] for file, _line, _parts in refusals} >= {"tools", "store", "core", "ngclient"}
    wrong = []
    for file, line, parts in refusals:
        for message in parts:
            for part in ast.walk(message):
                if isinstance(part, ast.FormattedValue) and _internal_value(part.value):
                    wrong.append(f"{file}:{line} formats {_internal_value(part.value)}")
                if isinstance(part, ast.Constant) and isinstance(part.value, str) and (
                        names_internal(part.value) or any(one in part.value for one in _INTERNAL_PHRASES)):
                    wrong.append(f"{file}:{line} says {part.value!r}")
    assert wrong == []


def test_an_ng_failure_names_the_door_never_the_id_in_its_path():
    from pyxbotagent.core.errors import NgError, door_of
    from pyxbotagent.ngclient.errors import refusal_for
    path = f"architecture/relations/{HOST_IDS[0]}"
    assert door_of(path) == "architecture/relations"
    assert door_of("exporter/timeseries/raw-aggregate") == "exporter/timeseries/raw-aggregate"
    assert door_of("architecture/class/virtualization/hw_types") == "architecture/class/virtualization"
    for error in (NgError(500, path, body="Internal Server Error"), NgError(None, path, "connection"),
                  NgError(None, path, "timeout"), NgError(409, path)):
        refusal = refusal_for(error)
        assert HOST_IDS[0] not in refusal.message and "architecture/relations" in refusal.message, refusal.message
        assert refusal.detail["path"] == path  # the whole path stays for the assistant and the log
    # a refusal for the caller's rights names neither the door nor the id: the person reads it from the closed list
    refusal = refusal_for(NgError(403, path, body="Forbidden resource"))
    assert "architecture" not in refusal.message and HOST_IDS[0] not in refusal.message
    assert refusal.detail["path"] == path and refusal.detail["ng_said"] == "Forbidden resource"
    candidates = NgError(409, path)
    candidates.data = [{"item_id": HOST_IDS[0], "label": NAME}]
    told = refusal_for(candidates, asked_names=[NAME])
    assert told.message == f"Several objects answer to the name {NAME}." and "picks" in told.detail["next_step"]


def test_an_internal_failure_is_said_in_plain_words_whatever_its_sentence(store, ctx, clock):
    env = ComposeEnv(ctx=ctx, store=store, ng=None, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     refusals=[SeenRefusal.of("advisor", "internal_error",
                                              "The tool advisor failed (KeyError); no answer was read from it.")])
    [part] = compose_answer([{"kind": "unavailable", "result_refs": [], "unavailable_reason": "internal_error"}],
                            env).parts
    assert part.claim["text"] == "I could not answer this question: a fault in this service stopped the answer."
    assert part.claim["verification"]["passed"] and part.claim["tool"] == "advisor"


def test_a_period_refusal_says_the_periods_in_words_and_keeps_the_period_to_send_for_the_assistant():
    from pyxbotagent.core.errors import Refusal
    from pyxbotagent.core.period import check_period_mismatch
    with pytest.raises(Refusal) as refused:
        check_period_mismatch({"kind": "rolling", "rolling": "lastDay"}, "What was the CPU of app01 today?")
    assert refused.value.message == ("The sentence says today, a calendar period, but a period counting back from "
                                     "now (the last 24 hours, ending now) was asked for.")
    assert refused.value.detail["next_step"] == "Send period {kind: calendar, calendar: today} instead."
    assert said_reason(refused.value.message, code="period_mismatch") == refused.value.message


def test_a_clean_sentence_naming_an_object_written_like_a_program_word_is_said_as_it_stands():
    sentence = "db_prod_01 is of kind datastore (vmware), which it does not cover."
    # a name NG gave is said as it stands, whether or not the conversation holds it
    assert said_reason(sentence, code="unsupported") == sentence
    assert said_reason(sentence, code="unsupported", known=["db_prod_01"]) == sentence
    leaking = "db_prod_01 is listed in missing_ids."
    assert said_reason(leaking, code="unsupported", known=["db_prod_01"]) != leaking
