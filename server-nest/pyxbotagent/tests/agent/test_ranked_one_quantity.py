"""A named top/bottom-one value card answers only the metric and freshness actually requested."""
from types import SimpleNamespace

import pytest

from pyxbotagent.compose import ComposeEnv, compose_answer, coverage_gaps
from pyxbotagent.compose.display import DisplayNames
from pyxbotagent.core.model import Grain
from pyxbotagent.core.period import window_of
from pyxbotagent.core.refs import (Column, Freshness, MeasureOrigin, MeasureRef, ObjectRef, Origin,
                                   Recipe, Result, Subject, pending_data)
from pyxbotagent.core.scope_ask import ScopeWord
from pyxbotagent.testing import StaticCatalog, tool_ctx
from pyxbotagent.tools.registry import REGISTRY


@pytest.fixture
def ranked_one(store, ctx, clock):
    obj = ObjectRef(ref=store.allocate_ref(ctx, 'o'), item_id='sample-01', platform='sample', kind='database',
                    name='Sample', verified_by='search', verified_at=clock(), status='determined', candidates_found=1,
                    origin=Origin(turn_seq=1, how='named', phrase='Sample'))
    store.put_object_ref(ctx, obj)
    measure = MeasureRef(ref=store.allocate_ref(ctx, 'm'), measure_kind='metric',
                         grain=Grain(platform='sample', kind='database'), key='size', label='Size', unit='bytes', shortcut='B',
                         source='ng-metadata', origin=MeasureOrigin(turn_seq=1, how='capabilities'))
    store.put_measure_ref(ctx, measure)
    window = window_of({'kind': 'latest'}, timezone=ctx.timezone, now_ms=clock())
    data = {'rows': [{'item_id': obj.item_id, 'object_ref': obj.ref, 'name': obj.name, 'platform': obj.platform,
                     'kind': obj.kind, 'value': 25, 'unit': 'bytes', 'text': '25 B'}]}
    result = Result(ref=store.allocate_ref(ctx, 'r'), tool='read_metrics',
                    recipe=Recipe(tool='read_metrics', args={'measure_ref': measure.ref,
                                  'ordering': {'direction': 'asc', 'limit': 1}}, window=window),
                    subject=Subject(object_refs=[obj.ref], measure_refs=[measure.ref]), shape='rows',
                    columns=[Column(key='name', label='Object', kind='text'),
                             Column(key='value', label='Size', kind='number', unit='bytes')],
                    row_count=1, window=window, values_mode='last', complete=True,
                    freshness=Freshness(read_at=clock()), data=pending_data(clock()), created_at=clock())
    store.put_result(ctx, result, data)
    env = ComposeEnv(ctx=ctx, store=store, ng=None, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={result.ref})
    return SimpleNamespace(env=env, result=result, data=data, obj=obj, measure=measure)


def _gaps(world, quantity, about=None):
    world.env.store.put_result(world.env.ctx, world.result, world.data)
    world.env._access.clear()
    composed = compose_answer([{'kind': 'value', 'result_refs': [world.result.ref], 'row': {'position': 0}}], world.env)
    assert not composed.failed
    assert composed.parts[0].claim['verification']['passed']
    assert composed.parts[0].config['subject']['item_id'] == world.obj.item_id
    world.env.asked = [{'form': 'which', 'about': about or [], 'quantity': quantity, 'evidence': 'metric'}]
    return coverage_gaps(composed, world.env)


@pytest.mark.parametrize('direction', ['asc', 'desc'])
@pytest.mark.parametrize('quantity', ['Size', 'current size', 'latest size'])
def test_ranked_one_card_keeps_matching_metric_and_latest_data(ranked_one, direction, quantity):
    ranked_one.result.recipe.args['ordering']['direction'] = direction
    assert _gaps(ranked_one, quantity) == []


@pytest.mark.parametrize('quantity', ['CPU utilization', 'allocated size', 'size and memory', None, 'current'])
def test_ranked_one_card_does_not_answer_a_different_or_undefined_quantity(ranked_one, quantity):
    assert _gaps(ranked_one, quantity)


@pytest.mark.parametrize('quantity', ['current size', 'latest size'])
@pytest.mark.parametrize('damage', ['historical', 'averaged'])
def test_current_ranked_one_requires_latest_last_sample(ranked_one, quantity, damage):
    if damage == 'historical':
        window = window_of({'kind': 'calendar', 'calendar': 'today'},
                           timezone=ranked_one.env.ctx.timezone, now_ms=ranked_one.env.clock())
        ranked_one.result.window = ranked_one.result.recipe.window = window
    else:
        ranked_one.result.values_mode = 'avg'
    assert _gaps(ranked_one, quantity)


def test_unqualified_quantity_can_use_an_explicit_historical_window(ranked_one):
    window = window_of({'kind': 'calendar', 'calendar': 'today'},
                       timezone=ranked_one.env.ctx.timezone, now_ms=ranked_one.env.clock())
    ranked_one.result.window = ranked_one.result.recipe.window = window
    ranked_one.result.values_mode = 'avg'
    assert _gaps(ranked_one, 'size') == []


@pytest.mark.parametrize('actual_class', ['database', 'storage', None])
def test_subject_words_need_metadata_for_the_actual_primary_row(ranked_one, actual_class):
    ranked_one.env.named = [ScopeWord('database', 'class', 'Database', 'database', ('sample',))]
    ranked_one.env.names = DisplayNames(platform_classes={'sample': actual_class}) if actual_class else DisplayNames()
    assert bool(_gaps(ranked_one, 'current size of database')) is (actual_class != 'database')


@pytest.mark.parametrize('quantity', ['Size (bytes)', 'Size (B)', 'latest Size (bytes)'])
def test_ranked_one_accepts_the_metrics_documented_unit(ranked_one, quantity):
    assert _gaps(ranked_one, quantity) == []


@pytest.mark.parametrize('quantity', ['Size (seconds)', 'CPU (bytes)', 'bytes', 'B', 'current bytes', 'latest B'])
def test_ranked_one_unit_cannot_replace_or_change_the_metric(ranked_one, quantity):
    assert _gaps(ranked_one, quantity)


@pytest.mark.parametrize(('key', 'label', 'unit', 'shortcut'), [
    ('bytes', 'Bytes', 'bytes', 'B'),
    ('iops', 'IOPS', 'IOPS', 'IOPS'),
])
def test_ranked_one_keeps_a_metric_name_that_is_also_its_unit(ranked_one, key, label, unit, shortcut):
    ranked_one.measure.key, ranked_one.measure.label = key, label
    ranked_one.measure.unit, ranked_one.measure.shortcut = unit, shortcut
    ranked_one.env.store.put_measure_ref(ranked_one.env.ctx, ranked_one.measure)
    ranked_one.result.columns[1].label = label
    ranked_one.result.columns[1].unit = unit
    ranked_one.data['rows'][0].update(unit=unit, text=f'25 {shortcut}')
    assert _gaps(ranked_one, label) == []


@pytest.fixture
def scoped_ranked_one(store, ctx, clock, fake_ng):
    """Run the actual scope reader: its output selection is absent from Result.subject."""
    def read(direction='asc', limit=1):
        measure = MeasureRef(ref=store.allocate_ref(ctx, 'm'), measure_kind='metric',
                             grain=Grain(platform='postgres', kind='db'), key='size', label='Size',
                             unit='bytes', shortcut='B', source='ng-metadata',
                             origin=MeasureOrigin(turn_seq=1, how='capabilities'))
        store.put_measure_ref(ctx, measure)
        window = window_of({'kind': 'latest'}, timezone=ctx.timezone, now_ms=clock())
        rows = [{'item_id': f'db-{at}', 'label': f'Database {at}', 'hw_type': 'postgres', 'subsystem': 'db',
                 'contributed_key': 'size', 'unit': 'bytes', 'unit_shortcut': 'B', 'value': 25 + at}
                for at in range(13)]
        if direction == 'desc':
            rows.reverse()
        fake_ng.add('POST', 'exporter/timeseries/aggregate', body={
            'values': 'last', 'metric': ['size'], 'scope': {'kind': 'db', 'platforms': ['postgres']},
            'start': window.from_, 'end': window.to, 'ordering': {'direction': direction, 'limit': limit + 5}},
            response={'metadata': {'total': 13, 'returned': limit + 5, 'metric': ['size'], 'coverage': [
                {'platform': 'postgres', 'key': 'size', 'items_count': 13}]}, 'items': rows[:limit + 5]})
        fake_ng.add('POST', 'exporter/timeseries/aggregate', body={
            'uuids': [row['item_id'] for row in rows[:limit]], 'metric': ['size'], 'values': 'last',
            'start': window.from_, 'end': window.to}, response={'items': [
                {'item_id': row['item_id'], 'metric': 'size [B]', 'timeseries': [[clock(), row['value']]]}
                for row in rows[:limit]]})
        args = {'subject': {'scope': {'platform': 'postgres', 'kind': 'db'}}, 'measure_ref': measure.ref,
                'period': {'kind': 'latest'}, 'ordering': {'direction': direction, 'limit': limit}}
        outcome = REGISTRY.call('read_metrics', tool_ctx(call=ctx, catalog=StaticCatalog(), clock=clock),
                                store, fake_ng, args)
        assert outcome.ok, outcome.refusal
        result = store.get_result(ctx, outcome.answer.refs_out.result_ref)
        selection = store.get_selection(ctx, outcome.answer.refs_out.selection_ref)
        data = store.read_result_data(ctx, result.ref)
        obj = store.get_object_ref(ctx, data['rows'][0]['object_ref'])
        assert result.subject.selection_ref is None
        assert selection.result_ref == result.ref
        assert result.summary['objects']['asked'] == 13
        env = ComposeEnv(ctx=ctx, store=store, ng=None, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                         fresh_results={result.ref}, names=DisplayNames(platform_classes={'postgres': 'database'}))
        env.named = [ScopeWord('PostgreSQL', 'platform', 'PostgreSQL', 'database', ('postgres',)),
                     ScopeWord('database', 'kind', 'Database', 'database', ('postgres',), kind='db')]
        return SimpleNamespace(env=env, result=result, data=data, obj=obj, measure=measure, selection=selection)
    return read


@pytest.mark.parametrize('quantity', ['current size', 'the smallest PostgreSQL database by current size',
                                      'the smallest PostgreSQL database by current size (bytes)'])
def test_scope_ranking_card_answers_its_own_singleton_selection(scoped_ranked_one, quantity):
    world = scoped_ranked_one()
    assert _gaps(world, quantity, [world.selection.ref]) == []


@pytest.mark.parametrize(('direction', 'word'), [('asc', 'smallest'), ('asc', 'minimum'), ('asc', 'lowest'),
                                                 ('desc', 'largest'), ('desc', 'maximum'), ('desc', 'highest')])
def test_rank_direction_words_require_the_actual_direction(scoped_ranked_one, direction, word):
    world = scoped_ranked_one(direction)
    quantity = f'the {word} PostgreSQL database by current size (bytes)'
    assert _gaps(world, quantity, [world.selection.ref]) == []
    world.result.recipe.args['ordering']['direction'] = 'desc' if direction == 'asc' else 'asc'
    assert _gaps(world, quantity, [world.selection.ref])


@pytest.mark.parametrize('damage', ['other_result', 'other_id', 'whole_population', 'selection_incomplete',
                                   'result_incomplete'])
def test_scope_ranking_card_cannot_answer_an_unbound_or_incomplete_selection(scoped_ranked_one, damage):
    world = scoped_ranked_one()
    if damage == 'other_result':
        # An identical singleton from a separate real read is still a different result's output.
        another = scoped_ranked_one()
        about = another.selection.ref
    else:
        selection = world.selection
        if damage == 'other_id':
            selection.item_ids = ['other-database']
        elif damage == 'whole_population':
            selection.item_ids = [f'db-{at}' for at in range(13)]
            selection.total_count = 13
        elif damage == 'selection_incomplete':
            selection.complete = False
        else:
            world.result.complete = False
        world.env.store.put_selection(world.env.ctx, selection)
        about = selection.ref
    assert _gaps(world, 'current size', [about])


def test_a_card_from_top_two_is_not_a_singleton_ranking(scoped_ranked_one):
    world = scoped_ranked_one(limit=2)
    assert _gaps(world, 'the smallest PostgreSQL database by current size', [world.selection.ref])


@pytest.mark.parametrize(('key', 'label', 'direction', 'modifier'), [
    ('maximum_latency', 'Maximum Latency', 'asc', 'minimum'),
    ('minimum_latency', 'Minimum Latency', 'desc', 'maximum'),
])
def test_metric_name_is_not_reinterpreted_as_the_requested_rank_direction(
        ranked_one, key, label, direction, modifier):
    ranked_one.measure.key, ranked_one.measure.label = key, label
    ranked_one.measure.unit, ranked_one.measure.shortcut = 'millisecond', 'ms'
    ranked_one.env.store.put_measure_ref(ranked_one.env.ctx, ranked_one.measure)
    ranked_one.result.columns[1].label = label
    ranked_one.result.columns[1].unit = 'ms'
    ranked_one.data['rows'][0].update(unit='ms', text='25 ms')
    ranked_one.result.recipe.args['ordering']['direction'] = direction
    quantity = f'{modifier} {label}'
    assert _gaps(ranked_one, quantity) == []
    ranked_one.result.recipe.args['ordering']['direction'] = 'desc' if direction == 'asc' else 'asc'
    assert _gaps(ranked_one, quantity)
