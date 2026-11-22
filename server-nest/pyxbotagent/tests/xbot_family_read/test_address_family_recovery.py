"""A missing part of an address search needs the same predicate and reader, never a bare inventory list."""
import json
from copy import deepcopy
from types import SimpleNamespace

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.loop import _family_notes
from pyxbotagent.core import schemas
from pyxbotagent.core.envelope import RefsOut, ToolAnswer
from pyxbotagent.core.scope_ask import ScopeAsk
from pyxbotagent.tools.registry import ToolOutcome

from .conftest import compose_over_last, row, told

PREFIX = 'Continue the same address search with these calls: '


def continuation(notes):
    return json.loads(next(note[len(PREFIX):] for note in notes if note.startswith(PREFIX)))


@pytest.mark.parametrize('predicate', [
    {'field': 'mac', 'value': 'aa-11-bb-22-cc-33'},
    {'field': 'wwn', 'value': '11:22:33:44:55:66:77:88', 'operator': 'contains'},
    {'field': 'volid', 'value': '00112233'},
    {'field': 'ip', 'value': '10.23.', 'operator': 'prefix'},
    {'field': 'ip', 'value': '10.23.0.0/24', 'operator': 'subnet', 'cidr': '10.23.0.0/24'},
    {'field': 'ip', 'value': '10.23.0.1-10.23.0.4', 'operator': 'range',
     'ip_from': '10.23.0.1', 'ip_to': '10.23.0.4'},
])
def test_family_recovery_keeps_every_address_argument(monkeypatch, predicate):
    import pyxbotagent.agent.loop as loop
    missing = [{'platforms': ['second', 'third'], 'kind': 'server'}, {'platform': 'fourth', 'kind': 'zone'}]
    original = {**predicate, 'scope': {'platform': 'first', 'kind': 'agent', 'class': 'hosts'}, 'limit': 7}
    saved = deepcopy(original)
    monkeypatch.setattr(loop, 'metadata_in_cache', lambda _: object())
    monkeypatch.setattr(loop, '_asked', lambda _: ScopeAsk())
    monkeypatch.setattr(loop, '_grains_read', lambda *args: [('first', 'agent')])
    monkeypatch.setattr(loop, 'family_left_unread', lambda *args: [(SimpleNamespace(label='Fleet'), missing)])
    monkeypatch.setattr(loop, 'name_readings_said', lambda *args: 'Fleet kinds')
    monkeypatch.setattr(loop, 'scope_said', lambda *args: 'other Fleet kinds')
    answer = ToolAnswer(tool='find_by_address', refs_out=RefsOut(selection_ref='s_1'))
    calls = continuation(_family_notes(SimpleNamespace(tctx=object()), original,
                                       ToolOutcome(tool='find_by_address', answer=answer, refusal=None)))
    assert calls == [{'tool': 'find_by_address', 'arguments': {
        **original, 'scope': {'class': 'hosts', **scope}}} for scope in missing]
    assert all(schemas.is_valid(one['arguments'], schemas.tool_input_ref(one['tool'])) for one in calls)
    assert original == saved


def test_real_mac_recovery_searches_missing_family_with_the_same_identifier(real_turn, estate):
    estate.agent_list().every_kind()
    address = 'aa-11-bb-22-cc-33'
    normalized = 'aa11bb22cc33'
    found = row('linux', 'server', 1)
    for platform, kind in [('solaris', 'osagent'), ('solaris', 'cdom'),
                           ('linux', 'server'), ('as400', 'server'), ('windows', 'server')]:
        items = [found] if platform == 'linux' else []
        estate.ng.add('GET', 'architecture/search', params={
            'mac': normalized, 'limit': 200, 'hw_type': platform, 'subsystem': kind},
            response={'metadata': {'total': len(items), 'limit': 200, 'page': 0}, 'items': items})
    first = {'field': 'mac', 'value': address, 'scope': {'platform': 'solaris', 'kind': 'osagent'}}

    def recover(request):
        calls = continuation(told(request)['notes'])
        servers = next(one for one in calls if one['arguments']['scope'].get('kind') == 'server')
        assert servers == {'tool': 'find_by_address', 'arguments': {
            **first, 'scope': {'platforms': ['linux', 'as400', 'windows'], 'kind': 'server'}}}
        assert not any(method == 'POST' and path == 'architecture/items'
                       for method, path, _ in estate.ng.requests)
        return tool_calls(*[(one['tool'], one['arguments']) for one in calls])

    estate.ng.add('POST', 'exporter/configuration', body={
        'uuids': [found['item_id']], 'typed': True, 'properties': []}, response=[{**found, 'configuration': {}}])
    message, _ = real_turn(f'Which OS Agent server has MAC {address}?', [
        tool_calls(('find_by_address', first)), recover,
        tool_calls(('combine_selections', {'op': 'union', 'a': 's_1', 'b': 's_2'})),
        tool_calls(('combine_selections', {'op': 'union', 'a': 's_4', 'b': 's_3'})), compose_over_last(),
    ])
    searches = [payload for method, path, payload in estate.ng.requests if path == 'architecture/search']
    assert any(one.get('hw_type') == 'linux' and one.get('subsystem') == 'server' for one in searches)
    assert all(one.get('mac') == normalized for one in searches)
    access_reads = [payload for method, path, payload in estate.ng.requests if path == 'exporter/configuration']
    assert access_reads and all(one['properties'] == [] and one['uuids'] == [found['item_id']] for one in access_reads)
    assert any(claim['kind'] == 'count' and claim['count'] == 1 and claim['verification']['passed']
               for claim in message['claims'])
    assert 'linux-server-01' in json.dumps(message['blocks'])


def test_address_hint_preserves_container_and_omits_invalid_or_unscoped_calls():
    from pyxbotagent.agent.loop import _address_family_calls
    predicate = {'field': 'mac', 'value': 'ab:cd', 'operator': 'contains', 'limit': 3}
    assert _address_family_calls(predicate, [{'platform': 'second', 'kind': 'server'}]) == []
    args = {**predicate, 'scope': {'platform': 'first', 'kind': 'agent', 'container_ref': 'o_7'}}
    calls = _address_family_calls(args, [{'platform': 'second', 'kind': 'server'}])
    assert calls == [{'tool': 'find_by_address', 'arguments': {
        **predicate, 'scope': {'platform': 'second', 'kind': 'server', 'container_ref': 'o_7'}}}]
    assert _address_family_calls(args, []) == []
    assert _address_family_calls(args, [{'platform': [], 'kind': 'server'}]) == []


def test_other_readers_do_not_receive_address_calls(monkeypatch):
    import pyxbotagent.agent.loop as loop
    monkeypatch.setattr(loop, 'metadata_in_cache', lambda _: object())
    monkeypatch.setattr(loop, '_asked', lambda _: ScopeAsk())
    monkeypatch.setattr(loop, '_grains_read', lambda *args: [('first', 'agent')])
    monkeypatch.setattr(loop, 'family_left_unread', lambda *args: [
        (SimpleNamespace(label='Fleet'), [{'platform': 'second', 'kind': 'server'}])])
    monkeypatch.setattr(loop, 'name_readings_said', lambda *args: 'Fleet kinds')
    monkeypatch.setattr(loop, 'scope_said', lambda *args: 'other Fleet kinds')
    outcome = ToolOutcome(tool='list_objects', answer=ToolAnswer(tool='list_objects'), refusal=None)
    notes = _family_notes(SimpleNamespace(tctx=object()), {'scope': {'platform': 'first', 'kind': 'agent'}}, outcome)
    assert notes and not any(note.startswith(PREFIX) for note in notes)
