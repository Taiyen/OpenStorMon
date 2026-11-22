"""Which manual pages the chat may cite, and how a mistyped word is matched to the manual's own words."""

from __future__ import annotations

import pytest

from pyxbotagent.docs import look_up, manual
from pyxbotagent.docs import index as docs_index
from pyxbotagent.testing import StaticCatalog, tool_ctx
from pyxbotagent.tools import docs as docs_tool
from pyxbotagent.tools.registry import Registry


@pytest.fixture
def search_docs(ctx, store, clock):
    registry = Registry()
    docs_tool.register(registry)

    def call(args):
        return registry.call("search_docs", tool_ctx(call=ctx, catalog=StaticCatalog(), clock=clock), store, None,
                             args)

    return call


def _internal_page():
    return next(page for page in manual().pages if page.internal)


def test_an_internal_page_is_not_citable_by_default():
    held = manual()
    assert held.settings.cite_internal_pages is False
    assert not held.citable(_internal_page())
    assert all(held.citable(page) for page in held.pages if not page.internal)


def test_no_look_up_names_an_internal_page(search_docs):
    held = manual()
    for question in ("users", "how to configure alerting", "dashboard", "custom links", "event log widget"):
        answer = look_up(held, question, k=5)
        named = list(answer.pages) + list(answer.closest) + [held.pages[held.by_file[hit["page"]]]
                                                              for hit in answer.hits]
        assert not [page.file for page in named if page.internal], question


def test_an_internal_page_picked_as_the_page_is_refused_as_a_page_the_manual_lacks(search_docs):
    refused = search_docs({"query": "how is it configured", "page": _internal_page().file})
    assert refused.refusal_code == "unknown_scope_value"
    lacking = search_docs({"query": "how is it configured", "page": "pages/no-such-page.md"})
    assert lacking.refusal_code == "unknown_scope_value"


def test_counterexample_the_settings_may_let_the_chat_cite_internal_pages(settings_file):
    held = docs_index.load_manual(index_path=docs_index.CONFIG_FILE.parent / "docs-index.json",
                                  config_path=settings_file(retrieval={"cite_internal_pages": True}))
    assert held.citable(_internal_page())


@pytest.mark.parametrize("question", ["how to confgure alerting", "how to configure alertng",
                                      "how to configure alerting"])
def test_a_word_with_a_slip_of_the_hand_is_read_as_the_manuals_word(question):
    answer = look_up(manual(), question)
    assert answer.band == "accept" and answer.pages[0].title == "Alerting"


@pytest.mark.parametrize("question", ["how do I send alert notifications to Slack?", "qwxz blorf",
                                      "What's the CPU of vm11-1?"])
def test_counterexample_a_word_that_fits_no_word_of_the_manual_stays_unknown(question):
    assert look_up(manual(), question).band == "nothing"


def test_a_word_that_fits_several_words_of_the_manual_is_left_as_written():
    held = manual()
    # ambiguous between two words (one slip away from each): left as written
    assert {"adapted", "adapter"} <= held.words
    assert held.read_words("adaptex") == "adaptex"
    assert held.read_words("confgure") == "configure"


def test_duplicate_instructions_do_not_make_an_internal_source_citable(search_docs, monkeypatch, example_manual):
    from dataclasses import replace
    instructions = "## Widgets\n\nOpen Settings, choose Widgets and save the selected widget."
    held = example_manual([("Widget settings", [instructions]), ("Widget controls", [instructions])])
    held.pages[0] = replace(held.pages[0], internal=True, url=None)
    monkeypatch.setattr(docs_tool, "manual", lambda: held)
    outcome = search_docs({"query": "widget"})
    assert outcome.ok and outcome.answer.extras["band"] == "accept"
    assert outcome.answer.extras["pages"] == [{"file": held.pages[1].file, "title": held.pages[1].title}]
    assert all(hit["page"] == held.pages[1].file for hit in outcome.answer.extras["hits"])
    assert outcome.answer.extras["hits"][0]["citation"] == held.pages[1].citation
