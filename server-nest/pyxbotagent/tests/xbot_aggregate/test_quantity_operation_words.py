"""The sum operation may repeat its name in a quantity; it cannot erase quantity distinctions."""
from copy import deepcopy

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from tests.xbot_aggregate.test_aggregate import (AggregateWorld, DEFINITIONS, ESXI_MEMORY, agent_catalog, args, call,
                                                 chat)


def memory_definitions():
    definitions = deepcopy(DEFINITIONS)
    next(row for row in definitions if row['property_name'] == 'memory_bytes')['label'] = 'Memory'
    return definitions


@pytest.mark.parametrize('quantity', ['memory total', 'sum memory', 'total sum memory'])
def test_redundant_sum_words_do_not_hide_one_exact_property(runtime, quantity):
    task = args(quantity=quantity)
    original = deepcopy(task)
    message, model = chat(runtime, AggregateWorld(definitions=memory_definitions(), memory_key=ESXI_MEMORY),
                          'What is their total memory?',
                          [tool_calls(('aggregate_objects', task))])
    values = [c for c in message['claims'] if c['kind'] == 'value']
    assert len(values) == 1, message
    assert values[0]['verification']['passed']
    assert values[0]['value']['number'] == 3 * 256 * 1024 ** 3
    assert len(model.requests) == 1
    assert task == original


def test_full_quantity_match_takes_priority_over_operation_word_fallback(ctx, store, clock, agent_catalog):
    definitions = memory_definitions() + [{'property_name': 'memory_total', 'label': 'Memory total', 'type': 'number', 'unit': 'bytes'}]
    world = AggregateWorld(definitions=definitions)
    for item in world.items:
        item['configuration']['memory_total'] = 100
    outcome = call(world, ctx, store, clock, agent_catalog, args(quantity='memory total'))
    assert outcome.ok, outcome.to_json()
    assert outcome.answer.summary['property'] == 'memory_total'
    assert outcome.answer.summary['set']['value'] == 300


@pytest.mark.parametrize('quantity,definitions', [
    ('CPU total', DEFINITIONS),
    ('total CPU cores', [DEFINITIONS[1]]),
    ('memory average', memory_definitions()),
    ('memory avg', memory_definitions()),
    ('allocated memory total', memory_definitions()),
    ('used memory total', memory_definitions()),
    ('total', [memory_definitions()[2]]),
    ('sum', [memory_definitions()[2]]),
    ('memory total', memory_definitions() + [{'property_name': 'memory_reserved', 'label': 'Memory reserved'}]),
])
def test_sum_words_never_relax_ambiguity_quantity_or_statistic(ctx, store, clock, agent_catalog, quantity, definitions):
    world = AggregateWorld(definitions=definitions)
    outcome = call(world, ctx, store, clock, agent_catalog, args(quantity=quantity))
    assert outcome.refusal_code == 'unknown_measure', outcome.to_json()
    assert not any(method == 'POST' for method, _, _ in world.requests)
