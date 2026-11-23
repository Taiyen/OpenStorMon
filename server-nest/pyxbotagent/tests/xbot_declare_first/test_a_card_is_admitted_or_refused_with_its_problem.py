"""The card of declare_question is admitted when it matches its schema and every field points at what the card
holds; a broken card is refused with each problem named by where it sits, so the model can send it again put right."""

from __future__ import annotations

import pytest

from pyxbotagent.agent.declared import Declaration, card_as_meant, card_problems, held_to

from .cards import card, order

#: The examples of karta-zadani.txt, each unclear item naming what it leaves open.
EXAMPLES = [
    card("filter", measures=[("a", "used"), ("b", "capacity")], kind_words="datastores", statistic="last",
         derived={"op": "percent_of", "a": "a", "b": "b"},
         filters=[{"on": "derived", "op": "gt", "value": 80, "unit": "%"}]),
    card("ranking", measures=[("a", "CPU")], kind_words="VMs", statistic="avg", window="last week",
         order=order("a", "desc", 5)),
    card("value", measures=[("a", "memory")], kind_words="VMs",
         unclear=[("a", "whether memory means configured memory or memory usage")]),
    card("trend", measures=[("a", "free space")], kind_words="aggregates", window="since monday",
         derived={"op": "per_day", "a": "a", "b": None}),
    card("filter", measures=[("a", "errors")], kind_words="ports", statistic="sum", window="this week",
         filters=[{"on": "a", "op": "gt", "value": 0, "unit": None}], unclear=[("window", "which hours count as night")]),
    card("group", measures=[("a", "firmware version")], kind_words="tape drives", group_by="firmware version"),
    {"form": "count", "subject": {"names": [], "previous": False}, "measures": []},
]


@pytest.mark.parametrize("example", EXAMPLES)
def test_the_examples_of_the_card_format_are_admitted(example):
    assert card_problems(example) == []
    declaration = Declaration()
    assert declaration.declare(example) is None and declaration.card == example


def _broken(**changes):
    whole = card("ranking", measures=[("a", "CPU"), ("b", "memory")], kind_words="VMs", window="last week",
                 order=order("a", "desc", 5))
    for key, value in changes.items():
        if value is None and key in whole:
            del whole[key]
        else:
            whole[key] = value
    return whole


@pytest.mark.parametrize("broken, where, said", [
    (_broken(form="table"), "form", "'table' is not one of"),
    (_broken(subject=None), "(root)", "'subject' is a required property"),
    (_broken(measures=[{"id": "a", "words": "CPU"}, {"id": "a", "words": "memory"}]), "measures",
     'the id "a" is given to more than one measure'),
    (_broken(measures=[{"id": "cpu", "words": "CPU"}], order=None), "measures/0/id", "does not match"),
    (_broken(order={"by": "z", "direction": "desc", "limit": 5}), "order/by",
     '"z" is no measure id of the card (a, b) and not derived'),
    (_broken(order={"by": "derived", "direction": "desc", "limit": 5}), "order/by",
     "derived, and the card derives nothing"),
    (_broken(derived={"op": "percent_of", "a": "a", "b": "c"}), "derived/b",
     '"c" is no measure id of the card (a, b) and no number'),
    (_broken(derived={"op": "ratio", "a": "a"}), "derived/b", "ratio needs b"),
    (_broken(filter=[{"on": "derived", "op": "gt", "value": 1}]), "filter/0/on", "the card derives nothing"),
    (_broken(unclear=[{"item": "period", "words": "which week"}]), "unclear/0/item",
     '"period" is no item of the card'),
    (_broken(order={"by": "a", "direction": "down"}), "order/direction", "'down' is not one of ['desc', 'asc']"),
    (_broken(colour="red"), "(root)", "Additional properties are not allowed"),
])
def test_a_broken_card_is_refused_with_each_problem_where_it_sits(broken, where, said):
    problems = card_problems(broken)
    assert any(one.startswith(f"{where}:") and said in one for one in problems), problems
    declaration = Declaration()
    refused = declaration.declare(broken)
    if not card_problems(card_as_meant(broken)):
        # read as meant (a missing subject is none, an unclear note naming nothing holds nothing open): kept
        assert refused is None and declaration.card is not None
        return
    assert refused is not None and declaration.card is None
    message, named = refused
    assert "does not match its schema" in message and named == card_problems(card_as_meant(broken))


def test_a_card_sent_again_replaces_the_first_only_before_any_read():
    declaration = Declaration()
    first, second = EXAMPLES[1], EXAMPLES[5]
    assert declaration.declare(first) is None
    assert declaration.declare(second) is None and declaration.card == second
    declaration.locked = True
    refused = declaration.declare(first)
    assert refused is not None and "after a read it stays as declared" in refused[0] and refused[1] == []
    assert declaration.card == second


def test_the_ack_says_what_the_answer_is_held_to_and_leaves_out_what_is_unclear():
    assert held_to(EXAMPLES[1]) == ["form ranking", "measure a", "order", "window"]
    assert held_to(EXAMPLES[4]) == ["form filter", "measure a", "filter"]
    assert held_to(EXAMPLES[2]) == ["form value"]


def test_covers_are_taken_off_the_drafts_and_only_the_cards_ids_and_items_are_kept():
    declaration = Declaration()
    declaration.declare(EXAMPLES[1])
    args = {"claims": [{"kind": "ranking", "result_refs": ["r_2"], "covers": ["a", "order", "z"]},
                       {"kind": "unavailable", "result_refs": [], "covers": None},
                       {"kind": "count", "result_refs": ["r_3"]}], "language": "en"}
    lifted, covers, said = declaration.lift(args)
    assert [sorted(one) for one in covers] == [["a", "order"], [], []]
    assert all("covers" not in one for one in lifted["claims"]) and lifted["language"] == "en"
    assert said == ['compose_answer: the covers of draft 1 (["z"]) are left out: the question card holds no such id']
    assert "covers" in args["claims"][0]  # the model's own call is kept as sent
    declaration.composed(lifted["claims"], covers)
    declared = declaration.declared()
    assert [(one.kind, one.result_refs, sorted(one.covers)) for one in declared.drafted] == [
        ("ranking", ("r_2",), ["a", "order"]), ("unavailable", (), []), ("count", ("r_3",), [])]


def test_covers_without_a_card_are_left_out_and_nothing_is_checked():
    declaration = Declaration()
    lifted, covers, said = declaration.lift({"claims": [{"kind": "count", "result_refs": ["r_1"], "covers": ["a"]}]})
    assert covers == [frozenset()] and lifted["claims"] == [{"kind": "count", "result_refs": ["r_1"]}]
    assert said == ['compose_answer: the covers of draft 1 (["a"]) are left out: no question card was declared']
    assert declaration.declared() is None
