"""A tool-explained alternative of one ambiguous word is not a second independent request."""
import pytest
from pyxbotagent.compose import build_message, compose_answer, coverage_gaps
from pyxbotagent.core.parts import SET_NOTE
from pyxbotagent.core.refs import Subject
from pyxbotagent.core.scope_ask import ScopeAsk, ScopeWord
from tests.agent.test_k7_answer_covers_the_ask import answers


def readings(word="units", kind="unit"):
    return [
        ScopeWord(word, "class", "Unit systems", "unit_systems", ("shelf_vendor",)),
        ScopeWord(word, "kind", "Workload units", "workload", ("compute_vendor",), kind=kind,
                  records=(("compute_vendor", kind, "Workload units"),)),
    ]


def source(answers, *, word="units", kind="unit", platform="compute_vendor", note=True, metadata=True,
           complete=True, class_="workload"):
    scope = {"class": class_, "platform": platform, "kind": kind}
    summary = {"count": 2, "count_only": True, "row_kind": "object"}
    if metadata:
        summary["also_reads_as"] = [{"read_as": "class", "word": word, "label": "Unit systems",
                                    "class": "unit_systems", "platforms": ["shelf_vendor"]}]
    if note:
        summary[SET_NOTE] = f"The word {word!r} also names the class Unit systems; this answer is about the kind only."
    result = answers.result("list_objects", [], args={"scope": scope, "count_only": True,
                           "conditions": [{"key": "deployment_band", "op": "eq", "value": "standby"}]},
                            subject=Subject(scope=scope), summary=summary)
    if not complete:
        result = result.model_copy(update={"complete": False})
        answers.store.put_result(answers.ctx, result, [])
    return result


def composed(answers, primary, *, named=None, auxiliary=()):
    env = answers.env([{"form": "count", "about": []}], named=readings() if named is None else named)
    env.sentence = f"How many standby {env.named[0].word} do we have?"
    answer = compose_answer([{"kind": "count", "result_refs": [primary.ref, *(one.ref for one in auxiliary)]}], env)
    assert all(part.claim["verification"]["passed"] for part in answer.parts), answer.parts
    return env, answer


def scope_gaps(env, answer):
    return [gap for gap in coverage_gaps(answer, env) if gap.form == "scope"]


@pytest.mark.parametrize("word,kind", [("units", "unit"), ("queues", "queue")])
def test_visible_explanation_of_the_same_words_alternative_is_not_a_second_task(answers, word, kind):
    words = readings(word, kind)
    assert ScopeAsk(words=tuple(words)).settled() == ()
    result = source(answers, word=word, kind=kind)
    env, answer = composed(answers, result, named=words)
    message = build_message(answer, thread_id=answers.ctx.thread_id, turn_seq=1, created_at=answers.clock(),
                            trace=[], usage=None, turn_ms=0)
    assert any(badge == {"kind": "note", "text": result.summary[SET_NOTE]}
               for block in message["blocks"] for badge in block["badges"])
    assert answer.parts[0].claim["count"] == 2
    assert not scope_gaps(env, answer)


@pytest.mark.parametrize("change", [{"kind": "container"}, {"platform": "other_vendor"}])
def test_another_population_cannot_borrow_the_explanation(answers, change):
    env, answer = composed(answers, source(answers, **change))
    assert scope_gaps(env, answer)


@pytest.mark.parametrize("change", [{"note": False}, {"metadata": False}, {"word": "another word"}])
def test_note_and_matching_tool_alternative_are_both_required(answers, change):
    env, answer = composed(answers, source(answers, **change))
    assert scope_gaps(env, answer)


def test_a_note_that_is_not_visible_cannot_explain_the_alternative(answers):
    env, answer = composed(answers, source(answers))
    for part in answer.parts:
        part.badges = []
    assert scope_gaps(env, answer)


def test_an_explicit_class_reading_remains_binding(answers):
    env, answer = composed(answers, source(answers), named=readings()[:1])
    assert scope_gaps(env, answer)


@pytest.mark.parametrize("extra", [
    ScopeWord("unit hardware", "class", "Unit systems", "unit_systems", ("shelf_vendor",)),
    ScopeWord("shelf vendor", "platform", "Shelf vendor", "unit_systems", ("shelf_vendor",)),
])
def test_a_separately_named_class_or_platform_still_needs_its_own_read(answers, extra):
    env, answer = composed(answers, source(answers), named=[*readings(), extra])
    assert scope_gaps(env, answer)


def test_auxiliary_result_cannot_relabel_the_primary_population(answers):
    primary = source(answers, kind="container", note=False, metadata=False)
    auxiliary = source(answers)
    env, answer = composed(answers, primary, auxiliary=[auxiliary])
    assert scope_gaps(env, answer)


def test_an_incomplete_primary_does_not_establish_the_alternative(answers):
    env, answer = composed(answers, source(answers, complete=False))
    assert scope_gaps(env, answer)


def test_every_primary_grain_must_belong_to_the_explained_reading(answers):
    result = source(answers)
    scope = {"class": "workload", "kind": "unit", "platforms": ["compute_vendor", "other_vendor"]}
    result.subject = Subject(scope=scope)
    result.recipe.args["scope"] = scope
    answers.store.put_result(answers.ctx, result, [])
    env, answer = composed(answers, result)
    assert scope_gaps(env, answer)
