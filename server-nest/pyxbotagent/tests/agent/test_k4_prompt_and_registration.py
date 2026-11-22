from __future__ import annotations

import os
import subprocess
import sys
from pathlib import Path

from pyxbotagent.agent import prompt
from pyxbotagent.agent.runner import default_registry
from pyxbotagent.compose import COMPOSED_KINDS
from pyxbotagent.core import schemas

SRC = Path(__file__).resolve().parents[2] / "src"


def _text() -> str:
    return prompt.instructions(COMPOSED_KINDS)


def test_the_service_offers_the_manual_and_what_it_can_do_with_their_purposes():
    registry = default_registry()
    offered = prompt.offered_tools(registry)
    assert "search_docs" in offered and "about" in offered
    tools = {one["name"]: one for one in prompt.tool_schemas(registry, offered)}
    assert tools["about"]["description"].endswith("Backs claims: about.")
    assert "page = that file" in tools["search_docs"]["description"]
    assert "page" in tools["search_docs"]["parameters"]["properties"]
    for name in offered:
        assert name == prompt.COMPOSE_TOOL or name in prompt.TOOL_PURPOSES, name


def test_importing_the_modules_alone_switches_nothing_on():
    # the counter-case of the loader: a module that registers itself does so only when the service loads its tools
    code = ("import pyxbotagent.tools.about, pyxbotagent.tools.docs; from pyxbotagent.tools.registry import REGISTRY; "
            "raise SystemExit(int('about' in REGISTRY or 'search_docs' in REGISTRY))")
    env = {**os.environ, "PYTHONPATH": str(SRC)}
    assert subprocess.run([sys.executable, "-c", code], env=env, check=False).returncode == 0


def test_every_kind_of_claim_has_its_draft_shape_and_about_is_one():
    text = _text()
    assert "about" in COMPOSED_KINDS
    assert text.count("\n- about: ") == 1
    assert "about" in schemas.documents()[schemas.full_ref("claim")]["$defs"]["ClaimKind"]["enum"]


def test_how_to_questions_go_to_the_manual_and_are_no_longer_said_unsupported():
    text = _text()
    assert "answered from the manual (search_docs), never from general knowledge" in text
    assert '"what can you do?"' in text and "answered by about" in text
    # counter-case: the old words that sent every how-to question to unsupported are gone
    assert "how to do something in the product) is unavailable" not in text


def test_the_merged_laws_are_each_said_once():
    text = _text()
    for words in ("send the keys exactly as the summary gives them",
                  "a path, a URL or an item id is never part of a draft",
                  "The platform decides the class of a scope",
                  "the address each member matched",
                  "A value over a period is one statistic of it",
                  "read the course with read_series for the same subject, measure and period",
                  "with its unit (2 TB is value 2, unit TB), never worked out by hand; code puts it into NG's own unit",
                  "answer from the later result; the earlier refusal is never the reason",
                  "counts the alert rules firing now",
                  "property = the p_ ref read_properties gave for it"):
        assert text.count(words) == 1, words
    # counter-cases: the property is no longer named by a label the model spells, and a statistic is never assumed
    assert '"<property name as read>"' not in text
    assert "never a label or a key you spell yourself" in text


def test_the_tools_say_the_new_laws_where_the_model_reads_their_arguments():
    signatures = schemas.tool_signatures()
    values = signatures["read_metrics"]["properties"]["input"]["properties"]["values"]
    assert "course_asked" in values["description"]
    scope_class = schemas.documents()[schemas.TOOLS_ID]["$defs"]["ScopeArg"]["properties"]["class"]
    assert "The platform decides the class" in scope_class["description"]
    operator = signatures["find_by_address"]["properties"]["input"]["properties"]["operator"]
    assert "the address it matched" in operator["description"]
    assert "refs_out.measure_refs" in prompt.tool_description("read_properties")
    assert "alert rules firing" in prompt.tool_description("alerts_active")


def test_every_signature_carries_its_area_and_a_sentence_for_a_person():
    signatures = schemas.tool_signatures()
    assert len(signatures) == 41
    for name, signature in signatures.items():
        assert signature.get("x-area") in ("objects", "metrics", "alerts", "relations", "results", "help"), name
        summary = signature.get("x-summary")
        assert isinstance(summary, str) and 0 < len(summary) <= 140, name
        assert not [mark for mark in ("o_", "m_", "s_", "r_", "p_") if mark in summary], (name, summary)
    # the areas and the sentences are data for a person: the model is never offered them
    offered = prompt.tool_schemas(default_registry(), prompt.offered_tools(default_registry()))
    assert not [one["name"] for one in offered if "x-summary" in str(one) or "x-area" in str(one)]


def test_a_word_the_manual_never_uses_is_looked_up_as_a_name_before_its_refusal():
    text = _text()
    assert "what a feature or term of the product means" in text
    assert "a word search_docs says the manual never uses is looked up with search_objects" in text
    assert "summary.unknown_words" in prompt.tool_description("search_docs")
    assert "search_objects" in prompt.tool_description("search_docs")


def test_the_routing_rules_name_no_example_object():
    said = _text() + " ".join(prompt.tool_description(name) for name in prompt.TOOL_PURPOSES)
    # the surveyed names stay out of the prompt: the rule is by class, never by one word
    for name in ("qasar", "2kts", "tsmko", "fgt1", "synology"):
        assert name not in said.casefold(), name
