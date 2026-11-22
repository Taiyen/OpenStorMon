"""The search_docs tool, called through the registry like the service calls it, with its result stored under an
r_ ref for the composer."""

from __future__ import annotations

import os
import subprocess
import sys

import pytest

from pyxbotagent.core import schemas
from pyxbotagent.docs import NO_PASSAGE, ManualUnavailable, look_up
from pyxbotagent.testing import StaticCatalog, tool_ctx
from pyxbotagent.tools import docs as docs_tool
from pyxbotagent.tools.registry import Registry

from .conftest import PICS, XBOT

EXTRAS_REF = schemas.tool_extras_ref("search_docs")
ROUTE = "/api/pyxbot/v1/doc-image/"


@pytest.fixture
def run(ctx, store, clock):
    registry = Registry()
    docs_tool.register(registry)
    docs_tool.register(registry)  # a second call changes nothing

    def call(args):
        outcome = registry.call("search_docs", tool_ctx(call=ctx, catalog=StaticCatalog(), clock=clock), store, None,
                                args)
        schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
        if outcome.ok:
            schemas.validate(outcome.answer.extras, EXTRAS_REF)
        return outcome

    return call


@pytest.fixture
def stored(store, ctx):
    def read(ref):
        result = store.get_result(ctx, ref)
        schemas.validate(result.to_json(), "result#/$defs/Result")
        return result, store.read_result_data(ctx, ref)

    return read


def test_an_accepted_question_answers_passages_of_the_one_page_with_its_citation(run, stored):
    outcome = run({"query": "how to configure alerting"})
    assert outcome.ok
    extras = outcome.answer.extras
    assert extras["band"] == "accept"
    assert extras["pages"] == [{"file": "pages/alerting.md", "title": "Alerting"}]
    assert 1 <= len(extras["hits"]) <= 3
    assert {hit["page"] for hit in extras["hits"]} == {"pages/alerting.md"}
    first = extras["hits"][0]
    assert first["citation"] == "Source: [Alerting › Performance](https://xormon.com/alerting.php#Performance)"
    assert first["heading"].startswith("Alerting ▸ ")
    assert "https://xormon.com/pics" not in first["text"]
    assert extras["index_version"].startswith("agent.docs-index/1+")
    assert outcome.answer.empty is None
    assert any("doc_answer" in note for note in outcome.answer.notes)

    result, data = stored(outcome.answer.refs_out.result_ref)
    assert (result.tool, result.shape, result.row_count, result.complete) == ("search_docs", "hits",
                                                                             len(extras["hits"]), True)
    # the stored data adds the page address, which the extras don't carry
    assert data["band"] == "accept" and data["index_version"] == extras["index_version"]
    assert [hit["chunk_id"] for hit in data["hits"]] == [hit["chunk_id"] for hit in extras["hits"]]
    assert data["hits"][0]["url"].startswith("https://xormon.com/") and data["says"] is None
    assert result.recipe.args == {"query": "how to configure alerting"}
    plain = data["hits"][0]["plain"]
    # the page's tabs are sections since 2026-10; "Configuration" was the Prediction tab's all along
    # the block's title says "Alerting › Performance": the tab's own heading is not said again over its text
    assert plain.startswith("You can create alerts") and "#" not in plain and "**Performance**" not in plain
    assert not any(line.startswith(("|", "```")) for line in plain.splitlines())
    assert "plain" not in first and "url" not in first  # extras are exactly the closed SearchHit


def test_passages_carry_their_pictures_as_addresses_of_the_doc_image_route(run):
    hits = run({"query": "how to configure alerting", "k": 5}).answer.extras["hits"]
    pictures = [image for hit in hits for image in hit["images"]]
    assert pictures and all(image.startswith(ROUTE) for image in pictures)
    assert all((PICS / image[len(ROUTE):]).is_file() for image in pictures)
    assert all(len(hit["images"]) <= 4 for hit in hits)


def test_a_page_written_in_house_is_cited_by_title_alone(shipped):
    internal = next(page for page in shipped.pages if page.internal)
    assert internal.url is None
    assert internal.citation == f"Source: **{internal.title}** — XorMon documentation (written in-house)"
    published = next(page for page in shipped.pages if page.title == "Grafana")
    assert published.citation == f"Source: [Grafana]({published.url})"


def test_pictures_can_be_kept_out_of_answers_by_the_settings(settings_file):
    from pyxbotagent.docs import load_manual
    from pyxbotagent.docs.index import INDEX_FILE
    plain = load_manual(INDEX_FILE, settings_file(images={"show_in_answer": False}))
    found = look_up(plain, "how to configure alerting", k=5)
    assert found.band == "accept" and all(hit["images"] == [] for hit in found.hits)


def test_k_bounds_the_passages_and_a_missing_k_says_the_default_stood_in(run):
    one = run({"query": "grafana", "k": 1}).answer
    assert len(one.extras["hits"]) == 1 and not any("k was not given" in note for note in one.notes)
    default = run({"query": "grafana"}).answer
    assert len(default.extras["hits"]) <= 3 and any("k was not given" in note for note in default.notes)


def test_a_clarify_asks_the_users_purpose_with_supported_feature_choices(run, stored):
    outcome = run({"query": "alerting"})
    extras = outcome.answer.extras
    assert extras["band"] == "clarify"
    assert 2 <= len(extras["pages"]) <= 3 and len({hit["page"] for hit in extras["hits"]}) == len(extras["hits"])
    says = outcome.answer.summary["says"]
    assert "trying to do" in says and "[Alerting](" in says
    assert "which page" not in says.casefold() and "pages/" not in says
    _result, data = stored(outcome.answer.refs_out.result_ref)
    assert data["says"] == says and all(page["url"] for page in data["pages"])


def test_a_data_question_finds_no_passage_and_says_so_for_a_person(run, stored):
    outcome = run({"query": "What's the CPU of vm11-1?"})
    answer = outcome.answer
    assert answer.extras["band"] == "nothing" and answer.extras["hits"] == [] and answer.extras["pages"] == []
    assert answer.empty.statement == "The manual has no passage that answers this question."
    assert "the product cannot do it" in answer.empty.does_not_mean
    assert answer.summary["says"].startswith(NO_PASSAGE)
    assert any("unavailable" in note for note in answer.notes)
    result, data = stored(answer.refs_out.result_ref)
    assert result.empty is not None and result.row_count == 0 and data["says"] == answer.summary["says"]


def test_nonsense_finds_no_passage_and_names_no_page(run):
    answer = run({"query": "qwxz blorf"}).answer
    assert answer.extras["band"] == "nothing" and answer.summary["says"] == NO_PASSAGE


@pytest.mark.parametrize("args", [{}, {"query": ""}, {"query": "grafana", "k": 9}, {"query": "grafana", "x": 1}])
def test_arguments_outside_the_signature_are_refused_before_the_search(run, args):
    outcome = run(args)
    assert outcome.refusal_code == "malformed_request"


def test_a_question_of_spaces_is_refused(run):
    assert run({"query": "   "}).refusal_code == "malformed_request"


@pytest.mark.parametrize("why, code", [("missing", "unsupported"), ("off", "unsupported"), ("broken", "internal_error")])
def test_a_manual_that_cannot_be_searched_is_refused_in_words_a_person_reads(run, monkeypatch, why, code):
    def unavailable():
        raise ManualUnavailable(why, "docs-index.json: something technical")

    monkeypatch.setattr(docs_tool, "manual", unavailable)
    outcome = run({"query": "grafana"})
    assert outcome.refusal_code == code
    assert "manual" in outcome.refusal.message and "docs-index" not in outcome.refusal.message


def test_importing_the_module_registers_nothing():
    # a fresh interpreter, so what other tests registered in this process does not count
    code = ("import pyxbotagent.tools.docs; from pyxbotagent.tools.registry import REGISTRY; "
            "raise SystemExit('search_docs' in REGISTRY)")
    done = subprocess.run([sys.executable, "-c", code], cwd=XBOT, env={**os.environ, "PYTHONPATH": str(XBOT / "src")},
                          capture_output=True, text=True, timeout=120)
    assert done.returncode == 0, done.stderr[-2000:]


@pytest.mark.parametrize("query, words", [("What is qasar?", ["qasar"]), ("What is 2kts?", ["2kts"]),
                                          ("Jak vytvořím tag a přiřadím ho k zařízení?",
                                           ["jak", "vytvorim", "priradim", "ho", "zarizeni"])])
def test_a_no_passage_names_unknown_words_without_assuming_they_are_names(run, stored, query, words):
    answer = run({"query": query}).answer
    assert answer.extras["band"] == "nothing" and answer.summary["unknown_words"] == words
    [note] = [one for one in answer.notes if "never uses" in one]
    assert "Only if" in note and "explicitly named" in note and "search_objects" in note
    assert "technical terms" in note and "another language" in note
    assert "English" in note and "unavailable" in note
    assert "most often a name" not in note and "Only when neither finds it" not in note
    assert all(f"'{word}'" in note for word in words)
    _result, data = stored(answer.refs_out.result_ref)
    assert data["unknown_words"] == words and data["says"] == NO_PASSAGE


@pytest.mark.parametrize("query", ["What does Tsmko monitor?", "What's the CPU of vm11-1?"])
def test_a_no_passage_won_only_on_the_questions_frame_names_no_closest_page(run, query):
    answer = run({"query": query}).answer
    assert answer.summary["why"] == docs_tool.BAND_WHY["unknown_subject"]
    assert answer.summary["says"] == NO_PASSAGE
    assert "QNAP" not in answer.summary["says"] and "Synology" not in answer.summary["says"]


def test_counterexample_a_no_passage_of_manual_words_keeps_its_note_and_its_closest_pages(run, stored, monkeypatch,
                                                                                            settings_file):
    from pyxbotagent.docs import load_manual
    from pyxbotagent.docs.index import INDEX_FILE
    strict = load_manual(INDEX_FILE, settings_file(bands={"clarify_score": 99.0}))
    monkeypatch.setattr(docs_tool, "manual", lambda: strict)
    answer = run({"query": "grafana"}).answer
    assert answer.extras["band"] == "nothing" and "unknown_words" not in answer.summary
    assert docs_tool._NEXT["nothing"] in answer.notes and not any("never uses" in one for one in answer.notes)
    assert "The closest" in answer.summary["says"] and "Grafana" in answer.summary["says"]
    _result, data = stored(answer.refs_out.result_ref)
    assert "unknown_words" not in data


def _within_the_budget(shipped, sections):
    from pyxbotagent.docs.text import word_count
    words = [word_count(one["text"]) for one in sections]
    return len(sections) == 1 or sum(words) <= shipped.settings.answer_words


@pytest.mark.parametrize("query, headings", [
    ("How do I add a Synology to monitoring?",
     ["Synology Monitoring",
      "Synology Monitoring ▸ Installation and configuration for Synology ▸ Install Prerequisites",
      "Synology Monitoring ▸ Installation and configuration for Synology ▸ Storage SNMP configuration",
      "Synology Monitoring ▸ Installation and configuration for Synology ▸ XorMon storage configuration"]),
    ("How do I create a tag and assign it to a device?",
     ["Tags ▸ Creating Tags ▸ Create an individual Tag", "Tags ▸ Creating Tags ▸ Assign Tags to items"]),
    ("how to configure alerting", ["Alerting ▸ Performance", "Alerting ▸ Performance ▸ How to create a new alert"]),
])
def test_an_accept_stores_the_sections_of_its_page_in_page_order_within_the_budget(run, stored, shipped, query,
                                                                                     headings):
    answer = run({"query": query}).answer
    assert answer.extras["band"] == "accept"
    assert any("every section" in note for note in answer.notes)
    _result, data = stored(answer.refs_out.result_ref)
    sections = data["sections"]
    assert data["hits"][0]["chunk_id"] in [one["chunk_id"] for one in sections]
    assert [one["position"] for one in sections] == sorted({one["position"] for one in sections})
    assert {one["page"] for one in sections} == {data["pages"][0]["file"]}
    assert all(heading in [one["heading"] for one in sections] for heading in headings)
    assert all(one["url"] and "plain" in one and "links" in one for one in sections)
    assert _within_the_budget(shipped, sections)
    # the hits the model sees stay the closed SearchHit, best first
    assert all("position" not in hit for hit in answer.extras["hits"])


def test_the_budget_and_the_share_come_from_the_settings(settings_file):
    from pyxbotagent.docs import load_manual
    from pyxbotagent.docs.index import INDEX_FILE
    from pyxbotagent.docs.search import passages_on_page
    alone = load_manual(INDEX_FILE, settings_file(retrieval={"answer_words": 1}))
    found = look_up(alone, "How do I add a Synology to monitoring?")
    assert [one["chunk_id"] for one in found.sections] == [found.hits[0]["chunk_id"]]
    question = "How do I create a tag and assign it to a device?"
    wide = load_manual(INDEX_FILE, settings_file(retrieval={"section_share": 0.0, "answer_words": 100000}))
    everything = look_up(wide, question)
    page = everything.pages[0]
    reached = passages_on_page(wide, page, question, limit=len(wide.chunks_of_page[wide.by_file[page.file]]))
    assert {one["chunk_id"] for one in everything.sections} == {chunk.id for chunk, _score in reached}


def test_a_picked_page_is_quoted_by_its_sections_too(run, stored):
    clarify = run({"query": "alerting"})
    picked = stored(clarify.answer.refs_out.result_ref)[1]["pages"][0]
    answer = run({"query": "alerting", "page": picked["file"]}).answer
    assert answer.extras["band"] == "accept"
    _result, data = stored(answer.refs_out.result_ref)
    assert data["reason"] == "picked_page" and data["sections"]
    assert data["hits"][0]["chunk_id"] in [one["chunk_id"] for one in data["sections"]]
    assert {one["page"] for one in data["sections"]} == {picked["file"]}


def test_settings_without_the_answer_budget_do_not_load(settings_file):
    import json
    from pyxbotagent.docs import load_manual
    from pyxbotagent.docs.index import INDEX_FILE
    path = settings_file()
    config = json.loads(path.read_text(encoding="utf-8"))
    del config["retrieval"]["answer_words"]
    path.write_text(json.dumps(config), encoding="utf-8")
    with pytest.raises(ManualUnavailable, match="retrieval.answer_words"):
        load_manual(INDEX_FILE, path)


def test_a_duplicate_answer_keeps_the_existing_single_page_stored_contract(run, stored, monkeypatch, example_manual):
    instructions = "## Widgets\n\nOpen Settings, choose Widgets and save the selected widget."
    held = example_manual([("Widget settings", [instructions]), ("Widget controls", [instructions])])
    monkeypatch.setattr(docs_tool, "manual", lambda: held)
    answer = run({"query": "widget"}).answer
    assert answer.extras["band"] == "accept"
    result, data = stored(answer.refs_out.result_ref)
    assert result.complete and result.row_count == 1 and len(data["pages"]) == 1
    assert data["sections"][0]["text"] == instructions and data["says"] is None
    assert {hit["page"] for hit in data["hits"] + data["sections"]} == {data["pages"][0]["file"]}
    assert data["hits"][0]["citation"].endswith(f'({data["pages"][0]["url"]})')


def test_low_confidence_asks_for_the_task_without_asking_for_a_manual_page(run, stored, monkeypatch, settings_file):
    from pyxbotagent.docs import load_manual
    from pyxbotagent.docs.index import INDEX_FILE
    held = load_manual(INDEX_FILE, settings_file(bands={"accept_score": 99.0}))
    monkeypatch.setattr(docs_tool, "manual", lambda: held)
    answer = run({"query": "grafana"}).answer
    assert answer.extras["band"] == "clarify"
    _result, data = stored(answer.refs_out.result_ref)
    assert "trying to do" in data["says"] and "page you mean" not in data["says"]
    assert "sections" not in data and "which of these pages" not in " ".join(answer.notes)


def test_an_explicit_object_name_can_still_be_resolved_as_written_after_docs(ctx, store, clock, fake_ng):
    from pyxbotagent.tools import identity
    registry = Registry()
    docs_tool.register(registry)
    registry.tool("search_objects")(identity.search_objects)
    name = "Qasar-17"
    sentence = f"What does the object named {name} monitor?"
    tctx = tool_ctx(call=ctx, sentence=sentence, catalog=StaticCatalog(), clock=clock)
    docs = registry.call("search_docs", tctx, store, fake_ng, {"query": sentence})
    assert docs.ok and docs.answer.extras["band"] == "nothing"
    assert not fake_ng.requests
    assert any("explicitly named" in note and "as the person wrote it" in note for note in docs.answer.notes)
    row = {"item_id": "qasar-id", "label": name, "hw_type": "vmware", "subsystem": "vm",
           "class": "virtualization"}
    fake_ng.add("GET", "architecture/search", params={"search": name, "limit": identity.SEARCH_READ},
                response={"metadata": {"start": 0, "end": 0, "max": 0, "page": 0, "total": 1}, "items": [row]})
    found = registry.call("search_objects", tctx, store, fake_ng, {"query": name})
    assert found.ok, found.to_json()
    schemas.validate(found.to_json(), "tool-envelope#/$defs/ToolResult")
    [candidate] = found.answer.extras["candidates"]
    obj = store.get_object_ref(ctx, candidate["ref"])
    assert (obj.name, obj.item_id, obj.origin.phrase, obj.status) == (name, "qasar-id", name, "determined")
    assert store.read_result_data(ctx, docs.answer.refs_out.result_ref)["band"] == "nothing"


def test_duplicate_sources_do_not_hide_a_distinct_third_feature(run, stored, monkeypatch, example_manual):
    instructions = "## Widgets\n\nOpen Settings, choose Widgets and save the selected widget."
    different = instructions.replace("save", "delete")
    held = example_manual([("Widget settings", [instructions]), ("Widget controls", [instructions]),
                           ("Widget options", [different])])
    monkeypatch.setattr(docs_tool, "manual", lambda: held)
    answer = run({"query": "widget", "k": 5}).answer
    assert answer.extras["band"] == "clarify"
    _result, data = stored(answer.refs_out.result_ref)
    offered = {page["file"] for page in data["pages"]}
    assert offered == {held.pages[0].file, held.pages[2].file}
    assert {hit["page"] for hit in data["hits"]} == offered
    assert {hit["text"] for hit in data["hits"]} == {instructions, different}
    assert "sections" not in data and "trying to do" in data["says"]
