"""A card Haiku writes almost right is read as meant before its schema (4 Oct, live: subjects written as
<parameter> markup, the relation beside the subject, no measures for a count); after two refused cards the turn
goes on without one instead of spending its rounds on cards."""

from __future__ import annotations

from pyxbotagent.agent.declared import CARD_TRIES, GONE_ON_WITHOUT, Declaration, card_as_meant, card_problems


def test_the_live_cards_are_read_as_meant():
    count = {"form": "count", "subject": '<parameter name="kind_words">mtrees',
             "relation": '<parameter name="anchor">SIM - datadomain', "as": "under"}
    meant = card_as_meant(count)
    assert not card_problems(meant), card_problems(meant)
    assert meant["subject"] == {"kind_words": "mtrees", "relation": {"anchor": "SIM - datadomain", "as": "under"}}
    assert meant["measures"] == []
    compare = {"form": "compare", "subject": '<parameter name="kind_words">VMs in DR cluster',
               "measures": [{"id": "a", "words": "memory allocated"}]}
    assert not card_problems(card_as_meant(compare))
    unclear = {"form": "value", "subject": {"names": ["db01"]}, "measures": [{"id": "a", "words": "size"}],
               "unclear": [{"item": "measure", "words": "which size"}]}
    assert card_as_meant(unclear)["unclear"] == [] and not card_problems(card_as_meant(unclear))


def test_after_two_refused_cards_the_turn_goes_on_without_one():
    held = Declaration()
    broken = {"form": "not-a-form"}
    first = held.declare(broken)
    assert first is not None and first[0] != GONE_ON_WITHOUT
    second = held.declare(broken)
    assert second is not None and second[0] == GONE_ON_WITHOUT and CARD_TRIES == 2
    assert held.declare({"form": "count"})[0] == GONE_ON_WITHOUT and held.card is None
