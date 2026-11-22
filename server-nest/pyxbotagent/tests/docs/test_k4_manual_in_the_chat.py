"""How the manual's search results become chat messages: passages, clarifying questions, and "no passage" answers."""

from __future__ import annotations

import pytest

from pyxbotagent.compose import ComposeEnv, SeenRefusal, build_message, compose_answer
from pyxbotagent.testing.shown import shown
from pyxbotagent.compose.review import fixable_failures
from pyxbotagent.compose.sentences import OUT_OF_SCOPE
from pyxbotagent.core import schemas
from pyxbotagent.docs import NO_PASSAGE, load_manual, manual
from pyxbotagent.docs.index import INDEX_FILE
from pyxbotagent.docs.text import REST_WORDS
from pyxbotagent.testing import StaticCatalog, tool_ctx
from pyxbotagent.tools import docs as docs_tool
from pyxbotagent.tools.registry import REGISTRY, Registry, load_tool_modules


@pytest.fixture
def look_up(ctx, store, clock):
    registry = Registry()
    docs_tool.register(registry)

    def call(args):
        outcome = registry.call("search_docs", tool_ctx(call=ctx, catalog=StaticCatalog(), clock=clock), store, None,
                                args)
        schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
        return outcome

    return call


@pytest.fixture
def compose(ctx, store, clock, fake_ng):
    def message(*drafts, fresh, answered=(), refusals=(), composed_too=False):
        env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                         fresh_results=set(fresh), answered=list(answered), refusals=list(refusals))
        composed = compose_answer(list(drafts), env)
        made = build_message(composed, thread_id=ctx.thread_id, turn_seq=1, created_at=clock(), trace=[], usage=None,
                             turn_ms=0)
        problems = schemas.errors(made, "message")
        assert not problems, problems
        return (made, composed) if composed_too else made

    return message


def _no_passage(ref):
    return {"kind": "unavailable", "result_refs": [ref], "unavailable_reason": "unsupported"}


def test_the_service_loader_switches_the_manual_on():
    load_tool_modules()
    assert "search_docs" in REGISTRY
    assert "page" in schemas.tool_signatures()["search_docs"]["properties"]["input"]["properties"]


def test_an_answer_quotes_the_sections_of_its_page_in_page_order_under_its_page_as_the_source(look_up, store, ctx,
                                                                                               compose):
    outcome = look_up({"query": "how to configure alerting"})
    ref = outcome.answer.refs_out.result_ref
    data = store.read_result_data(ctx, ref)
    hit, sections = data["hits"][0], data["sections"]
    assert hit["chunk_id"] in [one["chunk_id"] for one in sections]
    message = compose({"kind": "doc_answer", "result_refs": [ref], "doc_hit": hit["chunk_id"]}, fresh=[ref])
    [claim] = message["claims"]
    [block] = message["blocks"]
    assert claim["kind"] == "doc_answer" and claim["verification"]["passed"]
    markdown = block["config"]["markdown"]
    # every section in page order, each once, then one line saying where the rest is
    at = [markdown.index(one["plain"].replace("… " + REST_WORDS, "").strip()) for one in sections]
    assert at == sorted(at) and markdown.count(REST_WORDS) <= 1
    assert "Source:" not in markdown
    # the page alone is the source; the addresses the sections link to are links in the text, [caption](address)
    citations = block["config"]["citations"]
    # the passage stands in the page's "Performance" tab (the one the site opens first): the source names and opens it
    assert citations == [{"title": "Alerting › Performance", "url": hit["url"]}]
    linked = [link["url"] for one in sections for link in one["links"]]
    assert linked and all(f"]({url})" in markdown for url in linked)
    assert not any(one["url"] in markdown for one in citations if one["url"])
    assert hit["url"].startswith("https://xormon.com/") and claim["page"]["url"] == hit["url"]
    # the claim also carries the citation and every quoted section, for a client that reads claims only
    assert claim["text"].endswith(hit["citation"].strip()) and claim["heading"] == hit["heading"]
    assert all(one["text"].strip() in claim["passage"] for one in sections)
    images = [image for one in sections for image in one["images"]]
    assert block["config"].get("images", []) == list(dict.fromkeys(images))[:8]


def test_two_drafts_over_one_look_up_are_one_block_that_says_each_section_once(look_up, store, ctx, compose):
    outcome = look_up({"query": "how to configure alerting", "k": 3})
    ref = outcome.answer.refs_out.result_ref
    data = store.read_result_data(ctx, ref)
    hits = data["hits"]
    assert len(hits) >= 2
    drafts = [{"kind": "doc_answer", "result_refs": [ref], "doc_hit": hit["chunk_id"]} for hit in hits[:2]]
    message = compose(*drafts, fresh=[ref])
    [block] = message["blocks"]
    assert all(claim["verification"]["passed"] for claim in message["claims"])
    markdown = block["config"]["markdown"]
    for one in data["sections"]:
        assert markdown.count(one["plain"].replace("… " + REST_WORDS, "").strip()) == 1
    # a hit a draft names beside the sections is quoted too, once
    for hit in hits[:2]:
        assert hit["plain"].replace("… " + REST_WORDS, "").strip() in markdown
    assert markdown.count(REST_WORDS) <= 1
    citations = block["config"]["citations"]
    assert citations[0]["url"] == hits[0]["url"]
    assert len({one["url"] for one in citations}) == len(citations)


@pytest.mark.parametrize("query, headings, left_out", [
    ("How do I add a Synology to monitoring?",
     ["Synology Monitoring", "Install Prerequisites", "Storage SNMP configuration", "XorMon storage configuration"],
     ["- Synology Storage monitoring", "- Synology Storage management"]),
    ("How do I create a tag and assign it to a device?",
     ["Tags", "Create an individual Tag", "Assign Tags to items"],
     ["- Settings - Tags", "- Add Items — Item Selection"]),
])
def test_one_answer_from_the_manual_is_the_steps_of_its_page_without_picture_frames(look_up, store, ctx, compose,
                                                                                   query, headings, left_out):
    outcome = look_up({"query": query})
    ref = outcome.answer.refs_out.result_ref
    data = store.read_result_data(ctx, ref)
    assert data["band"] == "accept"
    message = compose({"kind": "doc_answer", "result_refs": [ref], "doc_hit": data["hits"][0]["chunk_id"]},
                      fresh=[ref])
    [block] = message["blocks"]
    markdown = block["config"]["markdown"]
    quoted = [one["heading"].split(" ▸ ")[-1] for one in data["sections"]]
    assert all(heading in quoted for heading in headings)
    assert [one["position"] for one in data["sections"]] == sorted(one["position"] for one in data["sections"])
    assert not any(line in markdown for line in left_out)
    assert markdown.count("rest is on the page") <= 1
    assert [one["title"] for one in block["config"]["citations"]][:1] == [data["hits"][0]["title"]]


def test_the_san_alert_answer_leaves_the_pages_contents_out(look_up, store, ctx, compose):
    outcome = look_up({"query": "How do I set up an alert when a SAN port goes down?"})
    ref = outcome.answer.refs_out.result_ref
    data = store.read_result_data(ctx, ref)
    message = compose({"kind": "doc_answer", "result_refs": [ref], "doc_hit": data["hits"][0]["chunk_id"]},
                      fresh=[ref])
    markdown = message["blocks"][0]["config"]["markdown"]
    assert "SAN port" in markdown
    assert not any(line.strip() in ("- Performance", "- Event SAN", "- Prediction") for line in markdown.splitlines())
    # the passage stands in the page's "Event SAN" tab: the source opens the page on that tab
    assert message["blocks"][0]["config"]["citations"][0] == {"title": "Alerting › Event SAN",
                                                              "url": "https://xormon.com/alerting.php#EventSAN"}
    # each picture keeps the manual's own caption, for the words a reader of the picture is told
    config = message["blocks"][0]["config"]
    assert dict(zip(config["images"], config["image_captions"]))[
        "/api/pyxbot/v1/doc-image/SAN-monitoring/SAN-port-alerting.jpg"] == "SAN port alerting"


def test_an_answer_stored_without_sections_quotes_its_passage_alone(look_up, store, ctx, compose):
    outcome = look_up({"query": "how to configure alerting"})
    ref = outcome.answer.refs_out.result_ref
    data = store.read_result_data(ctx, ref)
    hit = data["hits"][0]
    stored = {key: value for key, value in data.items() if key != "sections"}
    store.put_result(ctx, store.get_result(ctx, ref), stored)
    message = compose({"kind": "doc_answer", "result_refs": [ref], "doc_hit": hit["chunk_id"]}, fresh=[ref])
    assert message["blocks"][0]["config"]["markdown"] == hit["plain"].strip()
    assert message["claims"][0]["passage"] == hit["text"].strip()


def test_a_passage_is_never_quoted_from_a_look_up_that_did_not_accept_it(look_up, store, ctx, compose):
    outcome = look_up({"query": "alerting"})
    ref = outcome.answer.refs_out.result_ref
    hit = store.read_result_data(ctx, ref)["hits"][0]
    claim = compose({"kind": "doc_answer", "result_refs": [ref], "doc_hit": hit["chunk_id"]},
                    fresh=[ref])["claims"][0]
    assert claim["kind"] == "unavailable" and claim["verification"]["failed"][0].startswith("R-DOC-ACCEPT")


def test_a_clarify_asks_about_the_feature_with_supported_titles(look_up, store, ctx, compose):
    outcome = look_up({"query": "alerting"})
    ref = outcome.answer.refs_out.result_ref
    pages = store.read_result_data(ctx, ref)["pages"]
    assert len(pages) >= 2
    draft = {"kind": "question", "result_refs": [ref],
             "question": {"text": "", "options": [{"value": page["file"]} for page in pages[:2]], "why": "other",
                          "allow_free_text": True}}
    message = compose(draft, fresh=[ref])
    claim = message["claims"][0]
    assert claim["kind"] == "question" and claim["question"] == "Which feature do you mean?"
    assert "pages/" not in claim["question"]
    assert [option["label"] for option in claim["options"]] == [page["title"] for page in pages[:2]]
    assert [option["value"] for option in claim["options"]] == [page["file"] for page in pages[:2]]
    # each page is told apart by what its best passage says: a sentence of it, or the section it stands in
    hints = [option["hint"] for option in message["blocks"][0]["config"]["options"]]
    assert all(hints) and len(set(hints)) == len(hints) and all(len(hint) <= 111 for hint in hints)
    assert not any(hint.startswith(("**", "`", "- ")) for hint in hints)


def test_a_page_no_look_up_offered_is_no_option(look_up, store, ctx, compose):
    outcome = look_up({"query": "alerting"})
    ref = outcome.answer.refs_out.result_ref
    offered = {page["file"] for page in store.read_result_data(ctx, ref)["pages"]}
    others = [page.file for page in manual().pages if page.file not in offered][:2]
    draft = {"kind": "question", "result_refs": [ref],
             "question": {"text": "", "options": [{"value": file} for file in others], "why": "other",
                          "allow_free_text": True}}
    claim = compose(draft, fresh=[ref])["claims"][0]
    # neither file becomes an option: an open question (free text allowed) is left with nothing to pick
    assert not [option for option in claim.get("options") or [] if option.get("value") in others]


def test_the_page_the_person_picked_is_looked_up_alone(look_up, store, ctx):
    clarify = look_up({"query": "alerting"})
    picked = store.read_result_data(ctx, clarify.answer.refs_out.result_ref)["pages"][1]
    outcome = look_up({"query": "alerting", "page": picked["file"]})
    assert outcome.ok, outcome.refusal
    extras = outcome.answer.extras
    assert extras["band"] == "accept"
    assert extras["pages"] == [{"file": picked["file"], "title": picked["title"]}]
    assert {hit["page"] for hit in extras["hits"]} == {picked["file"]}
    assert store.read_result_data(ctx, outcome.answer.refs_out.result_ref)["reason"] == "picked_page"


def test_a_picked_page_the_words_do_not_reach_is_no_passage_and_a_page_the_manual_lacks_is_refused(look_up):
    # a page the chat may cite (a page written in-house is no page of the manual here, see test_citable_pages)
    page = next(one for one in manual().pages if manual().citable(one))
    answer = look_up({"query": "qwxz blorf", "page": page.file}).answer
    assert answer.extras["band"] == "nothing" and answer.extras["hits"] == []
    assert answer.summary["says"].startswith(NO_PASSAGE) and page.title in answer.summary["says"]
    refused = look_up({"query": "alerting", "page": "pages/no-such-page.md"})
    assert refused.refusal_code == "unknown_scope_value"


@pytest.fixture
def strict_manual(monkeypatch, settings_file):
    """A manual whose bands send every question to "no passage", so its closest pages are named."""
    held = load_manual(INDEX_FILE, settings_file(bands={"clarify_score": 99.0}))
    monkeypatch.setattr(docs_tool, "manual", lambda: held)
    return held


@pytest.mark.parametrize("query", ["grafana", "how to configure alerting"])
def test_no_passage_is_said_in_the_manuals_own_sentence(look_up, store, ctx, compose, strict_manual, query):
    outcome = look_up({"query": query})
    ref = outcome.answer.refs_out.result_ref
    assert outcome.answer.extras["band"] == "nothing" and "unknown_words" not in outcome.answer.summary
    message = compose(_no_passage(ref), fresh=[ref])
    claim = message["claims"][0]
    assert claim["kind"] == "unavailable" and claim["verification"]["passed"]
    assert NO_PASSAGE.rstrip(".") in claim["text"] and "closest" in claim["text"]
    assert OUT_OF_SCOPE not in claim["text"] and not claim["text"].startswith("I could not answer")
    # the pages are named in plain marks, their addresses listed under the sentence where they can be opened
    assert "](" not in claim["text"] and "https://" not in claim["text"]
    closest = store.read_result_data(ctx, ref)["closest"]
    assert message["blocks"][0]["config"]["citations"] == [{"title": page["title"], "url": page["url"]}
                                                          for page in closest]


@pytest.mark.parametrize("query", ["What is qasar?", "What is 2kts?", "How do I use snapshotting?",
                                   "Jak vytvořím tag a přiřadím ho k zařízení?"])
def test_unknown_words_alone_do_not_force_an_object_lookup_or_a_second_docs_call(
        look_up, store, ctx, compose, fake_ng, query):
    outcome = look_up({"query": query})
    ref = outcome.answer.refs_out.result_ref
    assert store.read_result_data(ctx, ref)["unknown_words"]
    message, composed = compose(_no_passage(ref), fresh=[ref], composed_too=True)
    [claim] = message["claims"]
    assert claim["kind"] == "unavailable" and claim["verification"]["passed"]
    assert claim["reason_code"] == "unsupported" and claim["source"]["result_refs"] == [ref]
    assert NO_PASSAGE.rstrip(".") in claim["text"] and "search_objects" not in claim["text"]
    assert not fixable_failures(composed) and not fake_ng.requests


def test_the_same_refusal_stands_once_the_turn_looked_the_word_up_or_searched_the_manual_again(look_up, store, ctx,
                                                                                               compose):
    first = look_up({"query": "What is qasar?"}).answer.refs_out.result_ref
    for answered, refusals in (([("search_objects", {"candidates_found": 0})], []),
                               ([], [SeenRefusal.of("find_by_address", "unknown_scope_value", "no such address")]),
                               ([("search_docs", {"band": "nothing"}), ("search_docs", {"band": "nothing"})], [])):
        claim = compose(_no_passage(first), fresh=[first], answered=answered, refusals=refusals)["claims"][0]
        assert claim["kind"] == "unavailable" and claim["verification"]["passed"], (answered, refusals)
        assert claim["reason_code"] == "unsupported" and NO_PASSAGE.rstrip(".") in claim["text"]


def test_unknown_words_do_not_invent_identity_evidence_for_a_refusal_without_a_source(look_up, compose):
    ref = look_up({"query": "What is qasar?"}).answer.refs_out.result_ref
    message, composed = compose({"kind": "unavailable", "result_refs": [], "unavailable_reason": "unsupported"},
                                fresh=[ref], composed_too=True)
    claim = message["claims"][0]
    assert claim['reason_code'] == 'unsupported' and shown(OUT_OF_SCOPE) in claim['text']
    # a turn that read only the manual is sent back once to read, never to look its unknown words up as names
    [told] = fixable_failures(composed)
    assert "capabilities" in told and "search_objects" not in told and "qasar" not in told


def test_counterexample_a_look_up_from_an_earlier_turn_does_not_send_the_refusal_back(look_up, compose):
    ref = look_up({"query": "What is qasar?"}).answer.refs_out.result_ref
    claim = compose(_no_passage(ref), fresh=[])["claims"][0]
    assert claim["verification"]["passed"] and NO_PASSAGE.rstrip(".") in claim["text"]


def test_a_refusal_that_names_no_look_up_stays_out_of_scope(compose):
    claim = compose({"kind": "unavailable", "result_refs": [], "unavailable_reason": "unsupported"},
                    fresh=[])["claims"][0]
    assert shown(OUT_OF_SCOPE) in claim['text']


def test_a_supported_duplicate_answer_survives_the_existing_composition_contract(
        look_up, store, ctx, compose, monkeypatch, example_manual):
    instructions = "## Widgets\n\nOpen Settings, choose Widgets and save the selected widget."
    held = example_manual([("Widget settings", [instructions]), ("Widget controls", [instructions])])
    monkeypatch.setattr(docs_tool, "manual", lambda: held)
    outcome = look_up({"query": "widget"})
    ref = outcome.answer.refs_out.result_ref
    data = store.read_result_data(ctx, ref)
    assert data["band"] == "accept"
    hit = data["hits"][0]
    message = compose({"kind": "doc_answer", "result_refs": [ref], "doc_hit": hit["chunk_id"]}, fresh=[ref])
    [claim] = message["claims"]
    [block] = message["blocks"]
    assert claim["kind"] == "doc_answer" and claim["verification"]["passed"]
    assert all(section["text"] in claim["passage"] for section in data["sections"])
    assert block["config"]["citations"][0] == {"title": hit["title"], "url": hit["url"]}
    assert len(data["pages"]) == 1 and not any(part["type"] == "question" for part in message["blocks"])


def test_a_translated_question_can_answer_from_the_manual_without_object_search(look_up, store, ctx, compose, fake_ng):
    original = look_up({"query": "Jak vytvořím tag a přiřadím ho k zařízení?"})
    assert original.answer.extras["band"] == "nothing"
    translated = look_up({"query": "How do I create a tag and assign it to a device?"})
    ref = translated.answer.refs_out.result_ref
    data = store.read_result_data(ctx, ref)
    message = compose({"kind": "doc_answer", "result_refs": [ref], "doc_hit": data["hits"][0]["chunk_id"]},
                      fresh=[original.answer.refs_out.result_ref, ref])
    [claim] = message["claims"]
    assert claim["verification"]["passed"] and claim["kind"] == "doc_answer"
    assert claim["page"]["title"] == "Tags" and not fake_ng.requests


def test_the_addresses_a_passage_links_to_are_links_in_its_text(look_up, store, ctx, compose):
    outcome = look_up({"query": "how do I upgrade XorMon from the CLI?"})
    ref = outcome.answer.refs_out.result_ref
    data = store.read_result_data(ctx, ref)
    message = compose({"kind": "doc_answer", "result_refs": [ref], "doc_hit": data["hits"][0]["chunk_id"]},
                      fresh=[ref])
    [source] = message["blocks"][0]["config"]["citations"]
    # the claim's source line says what the block shows: the page and its tab, at the address that opens the tab
    assert message["claims"][0]["citation"] == f"Source: [{source['title']}]({source['url']})"
    assert source["title"] == "XorMon Upgrade › CLI" and source["url"].endswith("#CLI")
    # the text says the link as the manual does, its caption opening the address, the address said once
    markdown = message["blocks"][0]["config"]["markdown"]
    assert "[Node.js v24 upgrade docu](https://xormon.com/upgrade-nodejs-v24.php)" in markdown
    assert markdown.count("https://xormon.com/upgrade-nodejs-v24.php") == 1


def test_options_saying_the_same_are_told_apart_by_their_sections():
    from pyxbotagent.compose.questions import _hints

    shown = [{"_hint": "There are 2 ways how to monitor Veeam", "_hint_section": "Veeam"},
             {"_hint": "There are 2 ways how to monitor Veeam", "_hint_section": "Veeam B&R"},
             {"_hint": "Users of XorMon", "_hint_section": None}]
    assert _hints(shown) == ["Veeam", "Veeam B&R", "Users of XorMon"]
    assert _hints([{"_hint": "Same", "_hint_section": None}, {"_hint": "Same", "_hint_section": None}]) == [None, None]
