"""A chosen page and synthetic spelling helpers do not supply a missing question topic."""

import pytest

from pyxbotagent.docs import decide
from pyxbotagent.tools.docs import on_picked_page


@pytest.mark.parametrize("query,page", [
    ("how do I send alert notifications to Slack?", "pages/alerting.md"),
    ("How do I set up LDAP?", "pages/timezone-setup.md"),
    ("how do I label devices so I can filter by the label?", "pages/menu-filtering.md"),
    ("how often are the samples collected?", "pages/server-service-processor-utilization-metrics.md"),
])
def test_a_picked_page_cannot_answer_an_unknown_or_missing_topic(shipped, query, page):
    # Use the actual file by title for the source whose slug may differ from its name.
    if "timezone" in page:
        page = next(one.file for one in shipped.pages if one.title == "Timezone setup")
    answer = on_picked_page(shipped, query, page, k=3)
    assert answer.band != "accept" and not answer.sections


def test_a_picked_page_does_not_bypass_the_configured_score_floor(example_manual):
    held = example_manual([("Widgets", ["## Widgets\n\nOpen Settings to configure widgets."])], accept_score=99.0)
    answer = on_picked_page(held, "widgets", held.pages[0].file, k=3)
    assert answer.band != "accept" and not answer.sections


def test_a_picked_page_does_not_bypass_the_configured_coverage_floor(example_manual):
    held = example_manual([("Widgets", ["## Widgets\n\nOpen Settings to configure widgets."]),
                           ("Snapshots", ["## Snapshots\n\nSnapshots preserve every backup."])],
                          min_term_coverage=1.0)
    answer = on_picked_page(held, "widgets snapshots", held.pages[0].file, k=3)
    assert answer.band != "accept" and not answer.sections


@pytest.mark.parametrize("topic", ["Widgets", "Gadgets"])
def test_joined_setup_words_do_not_get_the_topic_title_boost(example_manual, topic):
    held = example_manual([
        ("Timezone setup", ["## Timezone setup\n\nSet the timezone in the setup dialog."]),
        (topic, [f"## {topic}\n\nOpen Settings and configure {topic}. " + "Save the setting. " * 20]),
        ("Connection setup", ["## Connection setup\n\nSet the connection in the setup dialog."]),
    ])
    decision = decide(held, f"How do I set up {topic}?")
    assert decision.band == "accept" and decision.hits[0].page.title == topic


def test_real_feature_choices_remain_answerable_after_the_person_picks_one(shipped):
    choice = decide(shipped, "alerting")
    assert choice.band == "clarify"
    for page in choice.pages:
        answer = on_picked_page(shipped, "alerting", page.file, k=3)
        assert answer.band == "accept" and answer.pages == [page] and answer.sections


@pytest.mark.parametrize("query", ["own groups", "my own group"])
def test_a_rare_incidental_body_word_is_not_an_explicit_feature_topic(shipped, query):
    decision = decide(shipped, query)
    assert decision.band == "clarify" and decision.reason == "page_tie"
    assert {"Storage Grouping", "Custom Group"} <= {page.title for page in decision.pages}


@pytest.mark.parametrize("query", [
    pytest.param("how do I label devices so I can filter by the label?", marks=pytest.mark.xfail(
        strict=True, reason="since captions no longer score the page title's words (2026-10), Menu filtering scores "
                            "under accept and is asked back instead of refused; no page is answered from")),
])
def test_an_incidental_word_without_the_requested_content_is_not_an_answer(shipped, query):
    decision = decide(shipped, query)
    assert decision.band == "nothing" and decision.reason == "low_coverage"


@pytest.mark.parametrize("query", [
    "how do I label devices so I can filter by the label?",
    # two product pages head a section "... does XorMon collect, and how often?" since 2026-11
    "how often are reports sent?", "how often does XorMon check the alerts?", "how often does the alert repeat?"])
def test_an_incidental_word_is_never_answered_from(shipped, query):
    # what the refusal above has become still answers from no page: it is asked back or refused
    assert decide(shipped, query).band != "accept"


@pytest.mark.parametrize("query", ["how often are the samples collected?", "how often is data collected from VMware?"])
def test_how_often_asks_for_the_frequency_page(shipped, query):
    decision = decide(shipped, query)
    assert decision.band == "accept" and decision.hits[0].page.file == "pages/data-frequency.md"


def test_a_title_match_without_substantive_body_cannot_supply_the_requested_content(example_manual):
    held = example_manual([("Widget snapshots", ["## Widget snapshots\n\nWidget snapshots"]),
                           ("Archives", ["## Archives\n\nSnapshots preserve a recovery point."])])
    decision = decide(held, "widget snapshots")
    assert decision.band != "accept"


def test_supported_content_can_span_several_reached_sections_of_the_same_page(example_manual):
    held = example_manual([("Widget snapshots", ["## Widgets\n\nCreate widgets in Settings.",
                                                 "## Snapshots\n\nSave snapshots with the backup button."]),
                           ("Colors", ["## Colors\n\nChoose a color in Preferences."])])
    decision = decide(held, "widgets snapshots")
    assert decision.band == "accept" and decision.hits[0].page.title == "Widget snapshots"



def test_literal_joined_spelling_supports_its_original_words_in_passage_context(example_manual):
    from pyxbotagent.docs.search import _supported_coverage
    held = example_manual([("Workflow", ["## Workflow\n\nConfigure this workflow in Settings."]),
                           ("Work", ["## Work\n\nWork items are scheduled."]),
                           ("Flow", ["## Flow\n\nFlow data is retained."])])
    assert _supported_coverage(held, held.pages[0], "work flow") == 1.0
    assert _supported_coverage(held, held.pages[0], "flow work") == 0.0


@pytest.mark.xfail(strict=True, reason="since the 2026-10 refresh the page title 'Tape Drive Usage In Time' ties on "
                   "'time': the question is asked back, not answered (still no wrong page)")
def test_time_zone_spelling_still_reaches_the_literal_timezone_instructions(shipped):
    decision = decide(shipped, "where do I set the time zone")
    assert decision.band == "accept" and decision.hits[0].page.title == "Timezone setup"
