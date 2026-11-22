"""Access refusal is final for the subject; invalid NG requests need a verified correction."""
from types import SimpleNamespace

import pytest

from pyxbotagent.agent.loop import TriedCall, _tried_before, call_key, road_of
from pyxbotagent.core.errors import NgError, RETRY_WITH


def _turn(status, args, *, retry=None, tool='read_properties'):
    refused = NgError(status, 'exporter/configuration', body='Rejected').refusal()
    detail = {**refused.detail, **({RETRY_WITH: retry} if retry is not None else {})}
    road = road_of(tool, args, refused.code, detail)
    tried = TriedCall(code=refused.code, message=refused.message, detail=detail,
                      key=call_key(tool, args))
    return SimpleNamespace(failed={road: [tried]}, tried={}, tool=tool), refused


def _blocked(turn, args):
    return _tried_before(turn, turn.tool, args, call_key(turn.tool, args)) is not None


@pytest.mark.parametrize('status', [401, 402, 403])
def test_access_refusal_cannot_be_retried_by_changing_property(status):
    args = {'subject': {'object_ref': 'o_1'}, 'properties': ['memory']}
    turn, refused = _turn(status, args)
    assert refused.code == 'no_access'
    assert _blocked(turn, args)
    assert _blocked(turn, {**args, 'properties': ['cpu']})
    assert not _blocked(turn, {**args, 'subject': {'object_ref': 'o_2'}})


@pytest.mark.parametrize('status', [400, 422])
def test_invalid_ng_request_is_not_a_transient_failure_or_a_property_guess(status):
    args = {'subject': {'object_ref': 'o_1'}, 'properties': ['bad_key']}
    turn, refused = _turn(status, args)
    assert refused.code == 'ng_error' and refused.detail['retryable'] is False
    assert _blocked(turn, args)
    assert _blocked(turn, {**args, 'properties': ['guessed_key']})


def test_verified_complete_correction_remains_possible_for_same_subject():
    args = {'subject': {'object_ref': 'o_1'}, 'properties': ['bad_key']}
    corrected = {**args, 'properties': ['memory']}
    turn, _ = _turn(422, args, retry=corrected)
    assert not _blocked(turn, corrected)
    assert _blocked(turn, {**args, 'properties': ['guessed_key']})


@pytest.mark.parametrize('status', [500, 503])
def test_server_failure_still_allows_one_equivalent_retry(status):
    args = {'subject': {'object_ref': 'o_1'}, 'properties': ['memory']}
    turn, refused = _turn(status, args)
    assert refused.code == 'ng_error'
    assert not _blocked(turn, args)


def test_no_items_found_remains_object_absence_not_invalid_input():
    assert NgError(400, 'exporter/configuration', body='No items found').refusal(asked_ids=['one']).code == 'unknown_item'


@pytest.mark.parametrize('status', [400, 422, 403])
def test_loop_runs_no_guessed_second_read_after_ng_rejection(turn, world, status):
    from pyxbotagent.adapters.scripted import tool_calls
    ran = []

    @world.registry.tool('read_properties')
    def properties(tctx, store, ng, args):
        ran.append(args)
        raise NgError(status, 'exporter/configuration', body='Rejected').refusal()

    message, _ = turn('What is the memory setting of app01?', [
        tool_calls(('search_objects', {'query': 'app01'})),
        tool_calls(('read_properties', {'subject': {'object_ref': 'o_1'}, 'properties': ['memory']})),
        tool_calls(('read_properties', {'subject': {'object_ref': 'o_1'}, 'properties': ['guessed_key']})),
        tool_calls(('compose_answer', {'claims': [{'kind': 'unavailable',
                   'unavailable_reason': 'no_access' if status == 403 else 'ng_error'}]})),
    ])
    assert len(ran) == 1
    assert any(step.get('tool') == 'read_properties' and 'not run again' in step['summary']
               for step in message['trace'])


def test_invalid_request_on_one_scope_does_not_close_an_independent_scope():
    args = {'subject': {'scope': {'platform': 'one', 'kind': 'server'}}, 'properties': ['memory']}
    turn, _ = _turn(400, args)
    assert _blocked(turn, args)
    assert not _blocked(turn, {**args, 'subject': {'scope': {'platform': 'two', 'kind': 'server'}}})


@pytest.mark.parametrize('status', [400, 422, 403])
@pytest.mark.parametrize('changed', [
    {'subject': {'scope': {'kind': 'vm'}}},
    {'subject': {'scope': {'platforms': ['one', 'two'], 'kind': 'vm'}}},
    {},
])
def test_dropping_a_rejected_scope_restriction_is_not_an_independent_read(status, changed):
    args = {'subject': {'scope': {'platform': 'one', 'kind': 'vm'}}, 'properties': ['memory']}
    turn, _ = _turn(status, args)
    assert _blocked(turn, {**changed, 'properties': ['memory']})


@pytest.mark.parametrize('field,before,after', [
    ('period', {'kind': 'calendar', 'calendar': 'today'}, {'kind': 'latest'}),
    ('filters', [{'key': 'state', 'value': 'warning'}], []),
])
def test_a_schema_valid_retry_hint_cannot_remove_filter_or_change_time(field, before, after):
    args = {'subject': {'object_ref': 'o_1'}, 'properties': ['bad_key'], field: before}
    corrected = {**args, 'properties': ['memory'], field: after}
    turn, _ = _turn(400, args, retry=corrected)
    # Use a controlled signature check: schema validity alone is insufficient evidence of semantic preservation.
    from unittest.mock import patch
    with patch('pyxbotagent.agent.loop.schemas.is_valid', return_value=True):
        assert _blocked(turn, corrected)


@pytest.mark.parametrize('status', [400, 403])
def test_guessing_a_narrower_or_overlapping_scope_does_not_reopen_the_rejected_population(status):
    args = {'subject': {'scope': {'platforms': ['one', 'two'], 'kind': 'vm'}}, 'properties': ['memory']}
    turn, _ = _turn(status, args)
    for platforms in [['one'], ['one', 'three']]:
        assert _blocked(turn, {**args, 'subject': {'scope': {'platforms': platforms, 'kind': 'vm'}}})
    assert not _blocked(turn, {**args, 'subject': {'scope': {'platform': 'three', 'kind': 'vm'}}})


@pytest.mark.parametrize('field,before,after', [
    ('filter', {'op': 'gt', 'value': 80, 'unit': '%'}, None),
    ('ordering', {'direction': 'desc', 'limit': 5}, {'direction': 'asc', 'limit': 5}),
    ('measure_ref', 'm_1', 'm_2'),
    ('set_aggregate', 'sum', 'avg'),
])
def test_schema_valid_metric_repair_keeps_the_quantity_filter_and_ranking(field, before, after):
    from pyxbotagent.core import schemas
    args = {'subject': {'object_ref': 'o_1'}, 'measure_ref': 'm_1', 'period': {'kind': 'latest'}, field: before}
    corrected = {**args, field: after}
    assert schemas.is_valid(args, schemas.tool_input_ref('read_metrics'))
    assert schemas.is_valid(corrected, schemas.tool_input_ref('read_metrics'))
    turn, _ = _turn(400, args, retry=corrected, tool='read_metrics')
    assert _blocked(turn, corrected)


def test_access_denied_on_named_object_cannot_be_replaced_by_unanchored_scope():
    args = {'subject': {'object_ref': 'o_1'}, 'properties': ['memory']}
    turn, _ = _turn(403, args)
    assert _blocked(turn, {**args, 'subject': {'scope': {'kind': 'vm'}}})
    assert not _blocked(turn, {**args, 'subject': {'object_ref': 'o_2'}})


@pytest.mark.parametrize('bad', [{'platform': {}}, {'platforms': [{}]}, {'platforms': 1}])
def test_malformed_platform_input_cannot_crash_the_retry_guard(bad):
    args = {'subject': {'scope': {'platform': 'one', 'kind': 'vm'}}, 'properties': ['memory']}
    turn, _ = _turn(403, args)
    assert _blocked(turn, {**args, 'subject': {'scope': {'kind': 'vm', **bad}}})


@pytest.mark.parametrize('status', [400, 403])
@pytest.mark.parametrize('before,after', [
    ({'object_ref': 'o_1'}, {'object_refs': ['o_1', 'o_2']}),
    ({'object_refs': ['o_1', 'o_2']}, {'object_ref': 'o_1'}),
])
def test_known_overlap_of_denied_object_refs_is_not_an_independent_read(status, before, after):
    args = {'subject': before, 'properties': ['memory']}
    turn, _ = _turn(status, args)
    assert _blocked(turn, {**args, 'subject': after})
    assert not _blocked(turn, {**args, 'subject': {'object_ref': 'o_3'}})


@pytest.mark.parametrize('status', [400, 403])
def test_independent_scoped_kind_under_the_same_container_remains_readable(status):
    from pyxbotagent.core import schemas
    args = {'subject': {'scope': {'container_ref': 'o_1', 'platform': 'vmware', 'kind': 'vm'}},
            'properties': ['Memory_size']}
    independent = {'subject': {'scope': {'container_ref': 'o_1', 'platform': 'vmware', 'kind': 'esxi'}},
                   'properties': ['host_memorySize_gb']}
    assert schemas.is_valid(args, schemas.tool_input_ref('read_properties'))
    assert schemas.is_valid(independent, schemas.tool_input_ref('read_properties'))
    turn, _ = _turn(status, args)
    assert not _blocked(turn, independent)
    assert _blocked(turn, {**args, 'properties': ['another_key']})
    # The container itself is also a different target from the refused child population.
    assert not _blocked(turn, {'subject': {'object_ref': 'o_1'}, 'properties': ['name']})


@pytest.mark.parametrize('status', [400, 403])
def test_changed_container_alone_is_not_proven_independent_until_a_new_turn(status):
    args = {'subject': {'scope': {'container_ref': 'o_1', 'platform': 'vmware', 'kind': 'vm'}},
            'properties': ['memory']}
    changed = {**args, 'subject': {'scope': {'container_ref': 'o_2', 'platform': 'vmware', 'kind': 'vm'}}}
    turn, _ = _turn(status, args)
    assert _blocked(turn, changed)
    fresh_turn = SimpleNamespace(failed={}, tried={}, tool='read_properties')
    assert not _blocked(fresh_turn, changed)


def _property_refused_turn(monkeypatch, *, key='tape_pool', replacement='pool_name', kind='tape',
                           available=None, definitions=None, status=400, conditions=None, container=None):
    from pyxbotagent.agent.loop import _remember_try
    from pyxbotagent.ngclient.errors import NgHttpError
    from pyxbotagent.tools.registry import ToolOutcome
    available = [replacement, 'barcode'] if available is None else available
    definitions = ([{'property_name': replacement, 'label': 'Volume Pool'},
                    {'property_name': 'barcode', 'label': 'Barcode'}] if definitions is None else definitions)
    reads = []
    def properties(platform, read_kind):
        reads.append((platform, read_kind))
        return definitions
    monkeypatch.setattr('pyxbotagent.agent.loop.ng_metadata',
                        lambda *args, **kwargs: SimpleNamespace(view=SimpleNamespace(properties=properties)))
    args = {'scope': {'platform': 'sample', 'kind': kind},
            'conditions': conditions or [{'key': key, 'op': 'eq', 'value': 'Scratch'}], 'count_only': True}
    if container is not None:
        args['scope']['container_ref'] = container
    refused = NgHttpError(status, 'architecture/items', data={
        'property': key, 'available': available, 'available_total': len(available)}).refusal()
    outcome = ToolOutcome(tool='list_objects', answer=None, refusal=refused.body())
    turn = SimpleNamespace(failed={}, tried={}, tool='list_objects', tctx=object(),
                           ng=SimpleNamespace(take_calls=lambda: []))
    _remember_try(turn, 'list_objects', args, call_key('list_objects', args), outcome)
    return turn, args, outcome, reads


def test_unknown_property_keeps_typed_ng_keys_without_parsing_error_text():
    from pyxbotagent.ngclient.errors import NgHttpError
    data = {'property': 'missing', 'available': ['published'], 'available_total': 1, 'private': 'discard'}
    refused = NgHttpError(400, 'architecture/items', body='short message', data=data).refusal()
    assert refused.detail['property_error'] == {key: data[key] for key in ('property', 'available', 'available_total')}
    assert 'property_error' not in NgError(400, 'architecture/items', body=str(data)).refusal().detail
    assert 'property_error' not in NgHttpError(403, 'architecture/items', data=data).refusal().detail


@pytest.mark.parametrize('key,replacement,kind,label', [
    ('tape_pool', 'pool_name', 'tape', 'Volume Pool'),
    ('power_state', 'runtimeState', 'vm', 'Power State'),
    ('disk_capacity', 'size_bytes', 'disk', 'Capacity'),
])
def test_one_metadata_supported_condition_key_repair_keeps_predicate_and_scope(monkeypatch, key, replacement, kind, label):
    turn, args, outcome, reads = _property_refused_turn(monkeypatch, key=key, replacement=replacement, kind=kind,
        definitions=[{'property_name': replacement, 'label': label}, {'property_name': 'barcode', 'label': 'Barcode'}])
    fixed = outcome.refusal.detail[RETRY_WITH]
    assert fixed == {**args, 'conditions': [{'key': replacement, 'op': 'eq', 'value': 'Scratch'}]}
    assert reads == [('sample', kind)]
    assert not _blocked(turn, fixed)
    assert _blocked(turn, {**args, 'conditions': []})
    assert _blocked(turn, {**args, 'conditions': [{'key': 'barcode', 'op': 'eq', 'value': 'Scratch'}]})
    for field, value in [('op', 'neq'), ('value', 'Other'), ('unit', 'GB')]:
        assert _blocked(turn, {**fixed, 'conditions': [{**fixed['conditions'][0], field: value}]})
    assert _blocked(turn, {**fixed, 'scope': {'kind': kind}})
    # Exactly this one correction can run once, even if it subsequently succeeds.
    from pyxbotagent.agent.loop import _consume_condition_repair
    _consume_condition_repair(turn, 'list_objects', call_key('list_objects', fixed))
    assert _blocked(turn, fixed)


@pytest.mark.parametrize('changes', [
    {'available': []},
    {'available': ['barcode']},
    {'kind': 'server'},
    {'key': 'tape', 'definitions': [{'property_name': 'barcode', 'label': 'Barcode'}]},
    {'definitions': [{'property_name': 'pool_name', 'label': 'Volume Pool'},
                     {'property_name': 'another_pool', 'label': 'Volume Pool'}]},
    {'definitions': [{'property_name': 'tape_pool', 'label': 'Tape Pool'},
                     {'property_name': 'pool_name', 'label': 'Volume Pool'}]},
    {'conditions': [{'key': 'tape_pool', 'op': 'eq', 'value': 'Scratch'},
                    {'key': 'tape_pool', 'op': 'ne', 'value': 'Used'}]},
    {'status': 403},
])
def test_condition_repair_requires_unique_published_meaning_and_ng_availability(monkeypatch, changes):
    turn, args, outcome, _ = _property_refused_turn(monkeypatch, **changes)
    assert RETRY_WITH not in outcome.refusal.detail
    assert _blocked(turn, {**args, 'conditions': [{'key': 'pool_name', 'op': 'eq', 'value': 'Scratch'}]})


@pytest.mark.parametrize('data', [
    {'property': 'bad', 'available': ['good']},
    {'property': 'bad', 'available': [None], 'available_total': 1},
    {'property': 'bad', 'available': ['good'], 'available_total': 0},
    {'property': 'bad', 'available': ['good'], 'available_total': True},
    {'property': 'bad', 'available': ['x' * 201], 'available_total': 1},
])
def test_malformed_property_error_metadata_does_not_offer_a_repair(data):
    from pyxbotagent.ngclient.errors import NgHttpError
    assert 'property_error' not in NgHttpError(400, 'architecture/items', data=data).refusal().detail


def test_real_listing_delivers_one_key_only_retry_and_preserves_filtered_count(turn, world, fake_ng, monkeypatch):
    import json
    from pyxbotagent.adapters.scripted import tool_calls
    from pyxbotagent.ngclient.errors import NgHttpError
    from pyxbotagent.tools.identity import list_objects

    world.registry.tool('list_objects')(list_objects)
    scope = {'platform': 'vmware', 'kind': 'vm'}
    predicate = {'key': 'vm_pool', 'op': 'eq', 'value': 'Scratch'}
    args = {'scope': scope, 'conditions': [predicate], 'count_only': True}
    fixed = {**args, 'conditions': [{**predicate, 'key': 'pool_name'}]}
    subject = {'hw_type': 'vmware', 'subsystem': 'vm'}
    for condition, response in [(predicate, None), (fixed['conditions'][0], {'count': 2})]:
        fake_ng.add('POST', 'architecture/items', body={'subject': subject, 'conditions': [condition], 'count': True},
                    **({'response': response} if response else {'error': {'status': 400, 'body': 'Unknown property'}}))
    property_path = 'architecture/class/virtualization/hw_type/vmware/subsystem/vm/properties'
    fake_ng.add('GET', property_path, params={'typed': True},
                response=[{'property_name': 'pool_name', 'label': 'Volume Pool'},
                          {'property_name': 'barcode', 'label': 'Barcode'}])
    original = fake_ng._play
    def typed_error(method, path, payload):
        try:
            return original(method, path, payload)
        except NgError as exc:
            if exc.status != 400:
                raise
            raise NgHttpError(400, path, body=exc.body, data={
                'property': 'vm_pool', 'available': ['pool_name', 'barcode'], 'available_total': 2}) from None
    monkeypatch.setattr(fake_ng, '_play', typed_error)

    def use_delivered_correction(request):
        replies = [json.loads(one['content']) for one in request['messages'] if one['role'] == 'tool']
        detail = replies[-1]['error']['detail']
        assert detail[RETRY_WITH] == fixed
        assert detail['property_error']['available'] == ['pool_name', 'barcode']
        return tool_calls(('list_objects', detail[RETRY_WITH]))

    message, _ = turn('Check matching VMware VMs.', [
        tool_calls(('list_objects', args)), use_delivered_correction,
        tool_calls(('list_objects', fixed)),  # A successful correction does not permit a third read.
        tool_calls(('compose_answer', {'claims': [{'kind': 'count', 'result_refs': ['r_1']}]})),
    ])
    posts = [payload for method, path, payload in fake_ng.requests if method == 'POST' and path == 'architecture/items']
    assert posts == [{'subject': subject, 'conditions': [predicate], 'count': True},
                     {'subject': subject, 'conditions': fixed['conditions'], 'count': True}]
    assert sum(path == property_path for _, path, _ in fake_ng.requests) == 1
    assert any(step.get('tool') == 'list_objects' and 'not run again' in step['summary'] for step in message['trace'])
    assert message['claims'][0]['kind'] == 'count'
    assert message['claims'][0]['count'] == 2


@pytest.mark.parametrize('status,available,container,expected', [
    (400, [], 'o_1', True), (422, [], 'o_1', True), (403, [], 'o_1', False),
    (400, [], None, False), (400, ['barcode'], 'o_1', False),
])
def test_only_proven_propertyless_children_offer_existing_relations_inspection(monkeypatch, status, available, container, expected):
    turn, args, outcome, reads = _property_refused_turn(monkeypatch, status=status, available=available, container=container)
    detail = outcome.refusal.detail
    assert ('inspect_children' in detail) is expected
    if expected:
        assert detail['inspect_children'] == {'tool': 'relations', 'arguments': {
            'object_ref': 'o_1', 'direction': 'children'}}
        assert 'preserve the original container and every condition' in detail['next_step']
        assert 'without a kind filter' in detail['next_step']
        assert not reads  # A hint does not itself read any relations or object population.
    assert RETRY_WITH not in detail
    assert _blocked(turn, {**args, 'conditions': []})


def test_missing_property_metadata_does_not_guess_relations_recovery():
    from pyxbotagent.agent.loop import _remember_try
    from pyxbotagent.tools.registry import ToolOutcome
    args = {'scope': {'platform': 'sample', 'kind': 'proxy', 'container_ref': 'o_1'},
            'conditions': [{'key': 'state', 'op': 'eq', 'value': 'running'}]}
    refused = NgError(400, 'architecture/items', body='Unknown property').refusal()
    outcome = ToolOutcome(tool='list_objects', answer=None, refusal=refused.body())
    turn = SimpleNamespace(failed={}, tried={}, tool='list_objects')
    _remember_try(turn, 'list_objects', args, call_key('list_objects', args), outcome)
    assert 'inspect_children' not in outcome.refusal.detail
    assert RETRY_WITH not in outcome.refusal.detail
