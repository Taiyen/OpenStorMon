"""The pools question asked in Czech gets the same capacity offer, with the same notes, as in English."""

from __future__ import annotations

import pytest

from .conftest import POOLS_SCOPE, offered

ASKED = {"en": "Give me a list of all storage pools with capacity (total, used, free)",
         "cs": "Dej mi seznam všech storage poolů s kapacitou (celková, obsazená, volná)"}


@pytest.mark.parametrize("language", ["cs", "en"])
def test_the_pools_question_in_either_language_offers_the_capacity_metrics(run, estate, store, ctx, language):
    estate.architecture().pools()
    run("list_objects", {"scope": POOLS_SCOPE}, sentence=ASKED[language])
    answer = run("capabilities", {"scope": POOLS_SCOPE, "kind_of": "properties", "query": "capacity"},
                 sentence=ASKED[language])
    measures = offered(answer, store, ctx)
    assert ("metric", "capacity_used", ["eseries", "unity"]) in measures
    assert not [one for one in measures if one[0] == "property" and one[1] == "capacity_used"]
    assert answer.summary["offered_as_metric"] == ["capacity_free", "capacity_total", "capacity_used"]
    assert any("period latest" in note for note in answer.notes)


def test_the_czech_offer_says_the_same_notes_as_the_english_one(run, estate, store, ctx):
    estate.architecture()
    said = {}
    for language in ("cs", "en"):
        answer = run("capabilities", {"scope": POOLS_SCOPE, "kind_of": "properties", "query": "capacity"},
                     sentence=ASKED[language])
        said[language] = (offered(answer, store, ctx), answer.notes)
    assert said["cs"] == said["en"]
    assert ("metric", "capacity_total", ["eseries", "unity"]) in said["cs"][0]
