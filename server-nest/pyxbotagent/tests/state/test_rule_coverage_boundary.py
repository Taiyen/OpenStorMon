"""Visible rule configuration and current/event absence do not establish actual monitoring or health."""
import pytest

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.testing import StaticCatalog
from pyxbotagent.tools.state import ALERT_PAGE


def _shown(ctx, store, clock, ref, kind='count'):
    env = ComposeEnv(ctx=ctx, store=store, ng=None, clock=clock, turn_seq=1, catalog=StaticCatalog(), fresh_results={ref})
    message = build_message(compose_answer([{'kind': kind, 'result_refs': [ref]}], env), thread_id=ctx.thread_id,
                            turn_seq=1, created_at=clock(), trace=[], usage=None, turn_ms=0)
    return '\n'.join(block['fallback_text'] + ' ' + ' '.join(str(badge.get('text', '')) for badge in block.get('badges', []))
                     for block in message['blocks'])


@pytest.mark.parametrize('tool', ['alerts_active', 'alert_events'])
def test_absence_has_visible_unknown_rule_coverage_without_more_reads(run, fake_ng, put_object, ctx, store, clock, tool):
    ref = put_object('node-a', 'archive-node')
    args = {'subject': {'object_ref': ref}}
    params = {'item_ref': 'node-a', 'page': 1, 'limit': ALERT_PAGE}
    path = 'alerting/active'
    if tool == 'alert_events':
        path = 'alerting/events'
        args['period'] = {'kind': 'calendar', 'calendar': 'today'}
        params.update({'from': '2026-09-23T22:00:00.000Z', 'to': '2026-09-24T08:00:00.000Z'})
    fake_ng.add('GET', path, params=params, response={'count': 0, 'events': []})
    outcome = run(tool, args)
    assert outcome.ok
    assert outcome.answer.summary['rule_coverage']['status'] == 'unknown'
    shown = _shown(ctx, store, clock, outcome.answer.refs_out.result_ref)
    assert 'rule coverage' in shown.lower() and 'not verified' in shown.lower()
    assert 'archive-node' in shown and 'healthy' not in shown.lower()


def _group(*, disabled=False, platform='vmware', rules=True):
    out = {'alerting_group_id': 'g-1', 'label': 'Selected VMs', 'class': 'virtualization',
           'hw_type': platform, 'subsystem': 'vm', 'disabled': disabled, 'item_group_id': 'selected-only'}
    if rules:
        out['alerts'] = [{'alerting_id': 'a-1', 'metric': 'cpu', 'exclude_start': 18, 'exclude_end': 6}]
    return out


@pytest.mark.parametrize('groups,status,phrase', [
    ([], 'no_visible_enabled_rules', 'no enabled rule'),
    ([_group(disabled=True)], 'no_visible_enabled_rules', 'no enabled rule'),
    ([_group()], 'configured_candidate_rules', 'candidate'),
    ([_group(platform=None)], 'unknown', 'cannot be determined'),
    ([_group(rules=False)], 'unknown', 'cannot be determined'),
    ([_group(disabled=None)], 'unknown', 'cannot be determined'),
])
def test_configuration_coverage_is_visible_and_bound_to_available_groups(run, fake_ng, ctx, store, clock, groups, status, phrase):
    fake_ng.add('GET', 'alerting/groups', response={'data': groups})
    outcome = run('alert_rules', {'platform': 'vmware', 'kind': 'vm'})
    assert outcome.ok
    summary = outcome.answer.summary['rule_coverage']
    assert summary['status'] == status and summary['visibility'] == 'caller_visible'
    assert summary['eligibility'] == 'unknown'
    shown = _shown(ctx, store, clock, outcome.answer.refs_out.result_ref)
    assert phrase in shown.lower() and 'visible to you' in shown.lower()
    assert 'health' in shown.lower() and 'healthy' not in shown.lower()
    assert 'Disabled groups do not evaluate their rules' in shown
    assert 'other enabled groups may cover the same objects' in shown
    if groups and groups[0]['hw_type'] is None:
        assert 'cannot' in outcome.answer.empty.statement.lower()


def test_configuration_preserves_exact_selector_and_suspension_fields(run, fake_ng, stored):
    group = _group()
    fake_ng.add('GET', 'alerting/groups', response={'data': [group]})
    answer = run('alert_rules', {}).answer
    _, data = stored(answer.refs_out.result_ref)
    row = data['rows'][0]
    assert row['item_group_id'] == 'selected-only' and row['disabled'] is False
    fake_ng.add('GET', 'alerting/groups', response={'data': [group]})
    fake_ng.add('GET', 'alerting/alerts/g-1', response={'data': group['alerts']})
    answer = run('alert_rules', {'group': 'g-1'}).answer
    _, data = stored(answer.refs_out.result_ref)
    assert data['rows'][0]['exclude_start'] == 18 and data['rows'][0]['exclude_end'] == 6


@pytest.mark.parametrize('payload', [{}, {'unexpected': []}, [None]])
def test_malformed_group_payload_cannot_mean_no_visible_rules(run, fake_ng, payload):
    fake_ng.add('GET', 'alerting/groups', response={'data': payload})
    outcome = run('alert_rules', {})
    assert not outcome.ok and outcome.refusal.code == 'ng_error'
    assert outcome.answer is None


def test_configured_candidates_are_a_floor_when_another_group_is_unassessed(run, fake_ng, ctx, store, clock):
    unknown = {**_group(platform=None), 'alerting_group_id': 'g-2'}
    fake_ng.add('GET', 'alerting/groups', response={'data': [_group(), unknown]})
    answer = run('alert_rules', {'platform': 'vmware', 'kind': 'vm'}).answer
    assert answer.summary['rule_coverage']['candidates_complete'] is False
    shown = _shown(ctx, store, clock, answer.refs_out.result_ref)
    assert 'at least 1 rule' in shown.lower() and 'could not be fully assessed' in shown.lower()


@pytest.mark.parametrize('rules', [[None], [{'alerting_id': 'a-1'}, None]])
def test_incomplete_nested_rules_cannot_establish_absence_of_enabled_rules(run, fake_ng, ctx, store, clock, rules):
    group = {**_group(), 'alerts': rules}
    fake_ng.add('GET', 'alerting/groups', response={'data': [group]})
    answer = run('alert_rules', {'platform': 'vmware', 'kind': 'vm'}).answer
    assert answer.summary['rule_coverage']['status'] == 'unknown'
    shown = _shown(ctx, store, clock, answer.refs_out.result_ref).lower()
    assert 'cannot be determined' in shown and 'no enabled rule is configured' not in shown
