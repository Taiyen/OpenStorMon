"""The model's misplaced request reaches coverage checks only when it is unambiguous."""

from copy import deepcopy
import json

import pytest

from pyxbotagent.adapters.scripted import tool_calls


ASKED = [{"form": "value", "about": ["o_1"], "quantity": "CPU"}]
TODAY = {"kind": "calendar", "calendar": "today"}


def draft(measure, asked=None):
    value = {"kind": "value", "result_refs": ["r_1"], "measure_ref": measure,
             "subject": {"object_refs": ["o_1"], "selection_ref": None}, "row": {"object_ref": "o_1"}}
    if asked is not None:
        value["asked"] = deepcopy(asked)
    return value


def reads(measure):
    return [tool_calls(("search_objects", {"query": "app01"})),
            tool_calls(("read_metrics", {"subject": {"object_ref": "o_1"}, "measure_ref": measure,
                                        "period": TODAY}))]


@pytest.mark.parametrize("duplicate", ["none", "top", "draft"])
def test_nested_asked_is_lifted_without_another_model_call(turn, store, ctx, kit, duplicate):
    measure = kit.seed_cpu(store, ctx)
    claims = [draft(measure, ASKED)]
    if duplicate == "draft":
        claims.append(draft(measure, ASKED))
    args = {"claims": claims, "language": "en"}
    if duplicate == "top":
        args["asked"] = deepcopy(ASKED)
    original = deepcopy(args)
    message, model = turn("What is the CPU of app01 today?", reads(measure) + [
        tool_calls(("compose_answer", args)),
    ])
    assert args == original
    assert len(model.requests) == 3, message
    assert all(one["verification"]["passed"] for one in message["claims"]), message
    assert any(one.get("value", {}).get("number") == 25 for one in message["claims"])
    assert not any(step.get("refusal_code") for step in message["trace"]), message


@pytest.mark.parametrize("conflict", ["top", "draft", "invalid", "invalid_top"])
def test_nested_asked_conflict_or_invalid_content_refuses_the_whole_call(turn, store, ctx, kit, conflict):
    measure = kit.seed_cpu(store, ctx)
    other = [{"form": "course", "about": ["o_1"]}]
    args = {"claims": [draft(measure, ASKED), draft(measure)], "language": "en"}
    if conflict == "top":
        args["asked"] = other
    elif conflict == "draft":
        args["claims"][1]["asked"] = other
    elif conflict == "invalid_top":
        args["asked"] = {"form": "value"}
    else:
        args["claims"][0]["asked"] = [{"form": "invented"}]
    message, model = turn("What is the CPU of app01 today?", reads(measure) + [
        tool_calls(("compose_answer", args)),
        tool_calls(("compose_answer", {"claims": [draft(measure)], "asked": ASKED, "language": "en"})),
    ])
    assert len(model.requests) == 4, message
    refusal = json.loads(model.requests[3]["messages"][-1]["content"])["error"]
    assert refusal["code"] == "malformed_request"
    assert refusal["detail"]["errors"][0].startswith("asked:")
    assert message["claims"][0]["verification"]["passed"]


def test_lifted_asked_still_requires_the_unanswered_part(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    asked = ASKED + [{"form": "course", "about": ["o_1"]}]
    composed = tool_calls(("compose_answer", {"claims": [draft(measure, asked)], "language": "en"}))
    message, model = turn("What is the CPU of app01 today?", reads(measure) + [composed, composed])
    assert len(model.requests) == 4, message
    assert any("part(s) of the question not given" in step["summary"] for step in message["trace"])
    assert any(one.get("value", {}).get("number") == 25 for one in message["claims"])
    assert any(badge["kind"] == "partial" and "No chart could be drawn" in badge["text"]
               for block in message["blocks"] for badge in block["badges"]), message


def _declaration(about, *, evidence='property', quantity='Configured state'):
    return {'form': 'which', 'about': [about], 'quantity': quantity, 'evidence': evidence}


def _nested_call(*declarations, **top):
    return {'claims': [{'kind': 'count', 'result_refs': [f'r_{index + 1}'], 'asked': asked}
                       for index, asked in enumerate(declarations)], 'language': 'en', **top}


def test_independent_nested_parts_are_stably_merged_and_exact_duplicates_collapse():
    from pyxbotagent.agent.loop import _lift_asked
    first, second, third = [_declaration(ref) for ref in ('s_2', 's_1', 's_3')]
    args = _nested_call([first], [second], [first, third])
    saved = deepcopy(args)
    lifted, problem = _lift_asked(args)
    assert problem is None
    assert lifted['asked'] == [first, second, third]
    assert all('asked' not in one for one in lifted['claims'])
    assert args == saved


def test_explicit_top_level_parts_are_authoritative_and_unanswered_parts_survive():
    from pyxbotagent.agent.loop import _lift_asked
    first, second, pending = [_declaration(ref) for ref in ('s_1', 's_2', 's_3')]
    args = _nested_call([second], [first], asked=[first, second, pending])
    lifted, problem = _lift_asked(args)
    assert problem is None
    assert lifted['asked'] == [first, second, pending]


@pytest.mark.parametrize('top', [None, [], [_declaration('s_1')]])
def test_nested_parts_cannot_add_an_obligation_missing_from_explicit_top_level(top):
    from pyxbotagent.agent.loop import _lift_asked
    args = _nested_call([_declaration('s_2')], asked=top)
    lifted, problem = _lift_asked(args)
    assert problem and 'conflict' in problem
    assert lifted == args


@pytest.mark.parametrize('count,accepted', [(4, True), (5, False)])
def test_merged_parts_obey_the_whole_declaration_limit(count, accepted):
    from pyxbotagent.agent.loop import _lift_asked
    args = _nested_call(*[[_declaration(f's_{index + 1}')] for index in range(count)])
    lifted, problem = _lift_asked(args)
    assert (problem is None) is accepted
    if accepted:
        assert len(lifted['asked']) == count
    else:
        assert problem.startswith('asked:') and lifted == args


@pytest.mark.parametrize('other', [
    _declaration('s_1', evidence='metric'),
    {**_declaration('s_1'), 'about': ['s_1', 's_2']},
])
def test_overlapping_nested_subjects_cannot_change_evidence_or_part_meaning(other):
    from pyxbotagent.agent.loop import _lift_asked
    args = _nested_call([_declaration('s_1')], [other])
    lifted, problem = _lift_asked(args)
    assert problem and 'conflict' in problem
    assert lifted == args


def test_unspecified_subjects_do_not_prove_independent_nested_parts():
    from pyxbotagent.agent.loop import _lift_asked
    args = _nested_call([{'form': 'which', 'about': [], 'quantity': 'First'}],
                        [{'form': 'which', 'about': [], 'quantity': 'Second'}])
    assert _lift_asked(args)[1] is not None


def test_an_invalid_item_prevents_partial_lifting_of_other_valid_parts():
    from pyxbotagent.agent.loop import _lift_asked
    args = _nested_call([_declaration('s_1')], [_declaration('s_2'), {'form': 'invented', 'about': []}])
    lifted, problem = _lift_asked(args)
    assert problem and lifted == args


def test_two_objects_nested_parts_reach_real_composition_without_a_repair_round(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    first = draft(measure, [{'form': 'value', 'about': ['o_1'], 'quantity': 'CPU', 'evidence': 'metric'}])
    second = {'kind': 'value', 'result_refs': ['r_2'], 'measure_ref': measure,
              'subject': {'object_refs': ['o_2'], 'selection_ref': None}, 'row': {'object_ref': 'o_2'},
              'asked': [{'form': 'value', 'about': ['o_2'], 'quantity': 'CPU', 'evidence': 'metric'}]}
    message, model = turn('What is the CPU of app01 and app02 today?', [
        tool_calls(('search_objects', {'query': 'app01'})),
        tool_calls(('search_objects', {'query': 'app02'})),
        tool_calls(('read_metrics', {'subject': {'object_ref': 'o_1'}, 'measure_ref': measure, 'period': TODAY})),
        tool_calls(('read_metrics', {'subject': {'object_ref': 'o_2'}, 'measure_ref': measure, 'period': TODAY})),
        tool_calls(('compose_answer', {'claims': [first, second], 'language': 'en'})),
    ])
    assert len(model.requests) == 5
    values = [one['value']['number'] for one in message['claims'] if one['kind'] == 'value']
    assert values == [25, 40.5]
    assert all(one['verification']['passed'] for one in message['claims'])
    assert not any(step.get('refusal_code') for step in message['trace'])
