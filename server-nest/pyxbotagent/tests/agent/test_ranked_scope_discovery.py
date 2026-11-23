"""A metric scope request is not an object request just because discovery found its platform's name."""
import pytest

from pyxbotagent.compose import compose_answer, coverage_gaps
from pyxbotagent.compose.display import DisplayNames
from pyxbotagent.core.refs import ObjectRef, Origin
from tests.agent.test_ranked_one_quantity import scoped_ranked_one


@pytest.fixture
def scope_ranking(scoped_ranked_one):
    world = scoped_ranked_one('desc', limit=5)
    # runner.scope_words excludes names found by discovery; the row metadata remains available.
    world.env.named = []
    world.env.names = DisplayNames(platforms={'postgres': 'Example Engine'}, classes={'database': 'Database'},
                                   kinds={('postgres', 'db'): 'Instance'},
                                   platform_classes={'postgres': 'database'})
    world.env.sentence = 'Show the 5 largest Example Engine databases by current size.'
    return world


def discovery(world, *, how='named', kind='vendor', name='Example Engine'):
    env = world.env
    obj = ObjectRef(ref=env.store.allocate_ref(env.ctx, 'o'), item_id='discovery-object', platform='postgres',
                    kind=kind, name=name, verified_by='search', verified_at=env.clock(), status='determined',
                    candidates_found=1, origin=Origin(turn_seq=1, how=how, phrase=name))
    env.store.put_object_ref(env.ctx, obj)
    return obj


def gaps(world, *, about=None, top_n=5, quantity='current size of Example Engine databases', explicit=None):
    env = world.env
    env.store.put_result(env.ctx, world.result, world.data)
    env._access.clear()
    composed = compose_answer([{'kind': 'ranking', 'result_refs': [world.result.ref], 'top_n': top_n}], env)
    assert not composed.failed
    assert composed.parts[0].claim['verification']['passed']
    # The real ranking already binds its output selection; no new selection bypass is needed.
    assert composed.parts[0].claim['subject']['selection_ref'] == world.selection.ref
    env.asked = [{'form': 'priority', 'about': about or [world.selection.ref],
                  'quantity': quantity, 'evidence': 'metric'}]
    if explicit:
        env.asked.append({'form': 'state', 'about': [explicit.ref], 'evidence': 'health'})
    return coverage_gaps(composed, env)


def test_actual_scope_ranking_uses_row_metadata_when_discovery_hid_scope_words(scope_ranking):
    assert gaps(scope_ranking) == []


@pytest.mark.parametrize('name', ['Example Engine', 'Another Platform'])
def test_discovery_of_a_platform_qualifier_does_not_require_the_incidental_object(scope_ranking, name):
    world = scope_ranking
    world.env.names = DisplayNames(platforms={'postgres': name}, classes={'database': 'Database'},
                                   kinds={('postgres', 'db'): 'Instance'},
                                   platform_classes={'postgres': 'database'})
    world.env.sentence = f'Show the 5 largest {name} databases by current size.'
    discovery(world, name=name)
    assert gaps(world, quantity=f'current size of {name} databases') == []


@pytest.mark.parametrize('sentence', [
    'Show current size for Example Engine.',
    'Show databases under Example Engine by current size.',
    'Show the largest "Example Engine" databases by current size.',
    'Show Example Engine databases and compare Example Engine.',
    'Show Example Engine; databases by current size.',
])
def test_explicit_or_separate_object_name_remains_binding(scope_ranking, sentence):
    obj = discovery(scope_ranking)
    scope_ranking.env.sentence = sentence
    assert any(gap.form == 'named' and gap.about == obj.ref for gap in gaps(scope_ranking))


@pytest.mark.parametrize('how', ['picked', 'corrected', 'address'])
def test_deliberately_identified_object_remains_binding(scope_ranking, how):
    obj = discovery(scope_ranking, how=how)
    assert any(gap.form == 'named' and gap.about == obj.ref for gap in gaps(scope_ranking))


def test_an_explicit_asked_object_cannot_be_discarded_as_discovery(scope_ranking):
    obj = discovery(scope_ranking)
    assert any(gap.form == 'named' and gap.about == obj.ref for gap in gaps(scope_ranking, explicit=obj))


def test_same_named_member_of_the_requested_kind_remains_ambiguous(scope_ranking):
    obj = discovery(scope_ranking, kind='db')
    assert any(gap.form == 'named' and gap.about == obj.ref for gap in gaps(scope_ranking))


@pytest.mark.parametrize('damage', ['wrong_platform', 'incomplete', 'filtered', 'cropped_table'])
def test_partial_or_other_population_cannot_explain_away_discovery(scope_ranking, damage):
    world = scope_ranking
    obj = discovery(world)
    if damage == 'wrong_platform':
        world.env.names = DisplayNames(platforms={'other': 'Example Engine'}, classes={'database': 'Database'},
                                       platform_classes={'postgres': 'database'})
    elif damage == 'incomplete':
        world.result.complete = False
    elif damage == 'filtered':
        world.result.recipe.args['filter'] = {'op': 'gt', 'value': 100}
    found = gaps(world, top_n=2 if damage == 'cropped_table' else 5)
    assert any(gap.form == 'named' and gap.about == obj.ref for gap in found)


@pytest.mark.parametrize('quantity', ['current size of Other Engine databases', 'current CPU of Example Engine databases'])
def test_the_words_the_model_declared_never_unmake_a_verified_ranking(scope_ranking, quantity):
    # Lukáš 11 Oct: the model reads the sentence; the code checks the ranking against its read, not words
    assert gaps(scope_ranking, quantity=quantity) == []


@pytest.mark.parametrize('binding', ['picked_alias', 'asked_alias'])
def test_an_explicit_alias_of_the_discovery_object_remains_binding(scope_ranking, binding):
    obj = discovery(scope_ranking)
    env = scope_ranking.env
    alias = obj.model_copy(update={'ref': env.store.allocate_ref(env.ctx, 'o'),
                                  'origin': Origin(turn_seq=1, how='picked' if binding == 'picked_alias' else 'named',
                                                   phrase=obj.name)})
    env.store.put_object_ref(env.ctx, alias)
    found = gaps(scope_ranking, explicit=alias if binding == 'asked_alias' else None)
    assert any(gap.form == 'named' and gap.about == obj.ref for gap in found)


def test_a_ranking_over_rows_of_two_platforms_still_answers_the_priority(scope_ranking):
    scope_ranking.data['rows'][1]['platform'] = 'other_platform'
    assert gaps(scope_ranking) == []
