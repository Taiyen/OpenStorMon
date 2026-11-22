"""Searching the manual: known questions find their page, bands follow the settings' thresholds, and an uncovered
question finds no passage."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from pyxbotagent.docs import decide, load_manual, search
from pyxbotagent.docs.index import INDEX_FILE, section_of
from pyxbotagent.docs.text import normalize, passage, plain_text, tokens, without_picture_links

KIT = Path(__file__).resolve().parents[1] / "fixtures" / "docs" / "questions-docs-70.json"


def _top_title(decision) -> str | None:
    return decision.hits[0].page.title if decision.hits else None


@pytest.mark.parametrize("question, title", [
    ("how to configure alerting", "Alerting"),
    ("What is a custom group?", "Custom Group"),
])
def test_a_how_to_question_is_answered_from_its_page(shipped, question, title):
    decision = decide(shipped, question)
    assert decision.band == "accept", decision
    assert _top_title(decision) == title


def test_timezone_question_is_not_ambiguous_with_an_unrelated_change_tracker(shipped):
    decision = decide(shipped, "how to change the timezone")
    assert _top_title(decision) == "Timezone setup"
    assert decision.band == "accept" and decision.reason == "ok"
    # the runner-up is another page reached only by "change" (Change Tracker until the 2026-10 refresh)
    assert decision.hits[1].page.title == "Cisco SAN Monitoring Color Change"
    assert decision.gap >= shipped.settings.accept_gap


def test_the_ldap_question_is_answered_from_the_ldap_page(shipped):
    decision = decide(shipped, "How do I set up LDAP?")
    # the Users page (users.php) shows LDAP in its "AD / LDAP" tab
    assert decision.band == "accept" and decision.hits[0].page.file == "pages/ldap.md"
    assert section_of(decision.hits[0].chunk) == "AD / LDAP"


def test_the_ldap_page_is_found_when_the_question_does_not_say_set_up(shipped):
    decision = decide(shipped, "How do I connect XorMon to LDAP?")
    # the Users page (users.php) shows LDAP in its "AD / LDAP" tab
    assert decision.band == "accept" and decision.hits[0].page.file == "pages/ldap.md"
    assert section_of(decision.hits[0].chunk) == "AD / LDAP"


def test_one_best_passage_per_page_so_a_long_page_cannot_fill_every_slot(shipped):
    hits = search(shipped, "how to configure alerting")
    pages = [hit.page.file for hit in hits]
    assert len(pages) == len(set(pages)) and len(hits) <= shipped.settings.chunk_k


@pytest.mark.parametrize("question", ["What's the CPU of vm11-1?", "qwxz blorf", "How do I bake a cake?",
                                      "how do I send alert notifications to Slack?"])
def test_a_question_the_manual_does_not_cover_finds_nothing(shipped, question):
    assert decide(shipped, question).band == "nothing"


def test_a_data_question_names_a_subject_the_manual_never_uses(shipped):
    decision = decide(shipped, "What's the CPU of vm11-1?")
    assert decision.reason == "unknown_subject"
    assert decision.oov > shipped.settings.max_oov_mass


def test_a_question_of_stopwords_only_has_nothing_to_search_for(shipped):
    decision = decide(shipped, "what is the")
    assert (decision.band, decision.reason, decision.hits) == ("nothing", "no_terms", ())


def test_a_short_question_two_pages_fit_equally_is_a_clarify(shipped):
    decision = decide(shipped, "alerting")
    assert decision.band == "clarify" and decision.reason == "page_tie"
    assert decision.score >= shipped.settings.accept_score and decision.gap < shipped.settings.accept_gap
    assert {"Alerting", "Alerting Integrations"} <= {page.title for page in decision.pages}
    assert len(decision.pages) <= shipped.settings.clarify_pages


def test_a_short_question_one_page_owns_is_an_accept(shipped):
    decision = decide(shipped, "grafana")
    assert decision.band == "accept" and _top_title(decision) == "Grafana"
    assert decision.gap >= shipped.settings.accept_gap


def test_the_bands_follow_the_thresholds_in_the_settings(settings_file):
    tie_allowed = load_manual(INDEX_FILE, settings_file(bands={"accept_gap": 0.0}))
    assert decide(tie_allowed, "alerting").band == "accept"
    strict = load_manual(INDEX_FILE, settings_file(bands={"accept_score": 99.0}))
    decision = decide(strict, "grafana")
    assert (decision.band, decision.reason) == ("clarify", "score_band")
    nothing_below = load_manual(INDEX_FILE, settings_file(bands={"clarify_score": 99.0}))
    assert decide(nothing_below, "grafana").band == "nothing"


def test_settings_without_a_threshold_do_not_load(settings_file):
    from pyxbotagent.docs import ManualUnavailable
    with pytest.raises(ManualUnavailable, match="bands.accept_gap") as caught:
        load_manual(INDEX_FILE, settings_file(bands={"accept_gap": "wide"}))
    assert caught.value.why == "broken"


def test_settings_switched_off_leave_the_manual_unavailable(settings_file):
    from pyxbotagent.docs import ManualUnavailable
    with pytest.raises(ManualUnavailable) as caught:
        load_manual(INDEX_FILE, settings_file(enabled=False))
    assert caught.value.why == "off"


def test_a_missing_index_leaves_the_manual_unavailable(settings_file, tmp_path):
    from pyxbotagent.docs import ManualUnavailable
    with pytest.raises(ManualUnavailable) as caught:
        load_manual(index_path=tmp_path / "nowhere.json", config_path=settings_file())
    assert caught.value.why == "missing"


def test_pages_written_in_house_can_be_left_out(shipped):
    everything = search(shipped, "users")
    assert any(hit.page.internal for hit in everything)
    published = search(shipped, "users", public_only=True)
    assert published and not any(hit.page.internal for hit in published)


def test_the_tokenizer_joins_what_the_manual_writes_as_one_word():
    assert normalize("E-mail Žluťoučký") == "email zlutoucky"
    assert "timezon" in tokens("time zone") and "setup" in tokens("set up")
    assert tokens("the samples", frozenset({"the"})) == tokens("sample", frozenset({"the"}))[:1] + ["thesampl"]


def test_a_picture_in_its_table_frame_leaves_the_quote_and_a_picture_in_prose_leaves_its_caption():
    framed = "Text above.\n\n| [Setup dialog](https://docs.example/pics/a/b.png) |\n| --- |\n\nText below."
    assert "docs.example" not in without_picture_links(framed) and "|" not in without_picture_links(framed)
    assert passage(framed, 150) == "Text above.\n\nText below."
    inline = "Open ![the dialog](https://docs.example/pics/c.jpg) and see [the guide](https://docs.example/guide)."
    assert without_picture_links(inline) == "Open the dialog and see [the guide](https://docs.example/guide)."


def test_a_long_passage_is_cut_after_whole_paragraphs_and_says_so():
    text = "\n\n".join(" ".join([f"word{n}"] * 40) for n in range(6))
    cut = passage(text, 100)
    assert cut.endswith("\n\n…") and cut.count("\n\n") == 2 and "word2" not in cut
    table = "| a | b |\n| --- | --- |\n" + "\n".join("| x | " + "y " * 30 + "|" for _ in range(10))
    lines = passage(table, 100).split("\n")
    assert lines[0] == "| a | b |" and lines[-1] == "…" and all(line.startswith("|") for line in lines[:-2])


def test_a_passage_in_the_text_blocks_own_marks_keeps_every_word_and_no_markup_it_cannot_draw():
    quoted = ("## What a link consists of\n\n| Field | Meaning |\n| --- | --- |\n| **Label** | Text shown |\n"
              "| URL | Target address |\n\nSee [the guide](https://docs.example/guide) or [MCP](#mcp).\n\n"
              "```\ncurl -s http://host:9283/metrics\n```\n\n---\n\n> A note.\n\n…")
    plain = plain_text(quoted)
    assert plain.split("\n\n") == [
        "**What a link consists of**", "**Field — Meaning**", "- **Label** — Text shown\n- URL — Target address",
        "See the guide (https://docs.example/guide) or MCP.", "```\ncurl -s http://host:9283/metrics\n```", "A note.", "…"]
    # a code block stays one fenced block (the chat draws it); a fence line holds the fence alone
    assert not any(line.startswith(("#", "|", ">")) for line in plain.splitlines())
    assert all(line == "```" for line in plain.splitlines() if line.startswith("```"))


def test_a_passage_under_its_page_title_drops_the_heading_the_title_says_and_its_scraped_repeat():
    quoted = "# Custom Group\n\nCustom Group\n\n**Custom Group** is a set of objects.\n\n## Rules\n\nRules\n\nOne rule."
    tidy = plain_text(quoted, title="Custom Group")
    assert tidy.split("\n\n") == ["**Custom Group** is a set of objects.", "**Rules**", "One rule."]
    # a heading that is not the title stays (its scraped repeat still goes), and the default call keeps today's output
    assert plain_text(quoted, title="Custom groups").startswith("**Custom Group**\n\n**Custom Group** is")
    assert plain_text(quoted).split("\n\n")[:2] == ["**Custom Group**", "Custom Group"]


def test_links_listed_apart_leave_their_captions_and_a_cut_passage_points_below():
    quoted = ("# Alerting\n\nSee [ping testing](https://xormon.com/ping-test.php) and [MCP](#mcp).\n\n"
              "More words.\n\n…")
    apart = plain_text(quoted, title="Alerting", links_apart=True)
    assert apart.split("\n\n") == ["See ping testing and MCP.", "More words.", "… The rest is on the page linked below."]
    assert "https://" not in apart
    # without the options the address stays in the text and the lone mark stays as it is
    kept = plain_text(quoted)
    assert "ping testing (https://xormon.com/ping-test.php)" in kept and kept.endswith("\n\n…")


def _once(quoted: str) -> str:
    """The passage with a heading that repeats the heading above it (nothing but blank lines between) left out."""
    out: list[str] = []
    for line in quoted.splitlines():
        heading = line.lstrip("#").strip() if line.startswith("#") else None
        last = next((one for one in reversed(out) if one.strip()), "")
        if heading and last.startswith("#") and last.lstrip("#").strip() == heading:
            continue
        out.append(line)
    return "\n".join(out)


def _prose_lines(plain: str) -> list[str]:
    """The lines outside the fenced code blocks: a "#" in a block is a shell comment, not a heading."""
    out, in_code = [], False
    for line in plain.splitlines():
        if line == "```":
            in_code = not in_code
        elif not in_code:
            out.append(line)
    return out


def test_every_quoted_passage_of_the_manual_has_a_plain_form_without_marks_and_without_a_word_lost(shipped):
    from pyxbotagent.docs.text import _link_as_text, _replace, _words, links
    for chunk in shipped.chunks:
        quoted = passage(chunk.text, shipped.settings.quote_words)
        plain = plain_text(quoted)
        assert not any(line.startswith(("#", "|", "~~~")) for line in _prose_lines(plain)), chunk.id
        assert all(line == "```" for line in plain.splitlines() if line.startswith("```")), chunk.id
        # marks change, but no word is lost, added or reordered (links become their text, "#" stays with anchors);
        # only a heading that repeats the heading just above it is said once
        wanted = _words(normalize(_replace(_once(quoted), links(quoted), _link_as_text)))
        assert _words(normalize(plain)) == wanted, chunk.id


@pytest.mark.parametrize("public_only, least_right, known_wrong", [
    # as the kit was labelled: in-house pages are searched too
    (False, 36, set()),
    # as the chat sees it: in-house pages are never cited; the mail server row was answered wrongly in July already
    (True, 30, {"x003d"}),
])
def test_the_labelled_kit_keeps_its_measured_line(public_only, least_right, known_wrong):
    shipped = load_manual()
    rows = json.loads(KIT.read_text(encoding="utf-8"))["tests"]
    right = refused = undocumented = 0
    wrong: set[str] = set()
    for row in rows:
        if row["category"] == "confusion-data":
            continue
        decision = decide(shipped, row.get("docs_query") or row["query"], public_only=public_only)
        if not row.get("documented", row["category"] != "not-documented"):
            undocumented += 1
            refused += decision.band == "nothing"
            continue
        if decision.band == "accept":
            ok = row.get("expected_pages_ok") or [row["expected_page"]]
            right += decision.hits[0].page.file in ok
            if decision.hits[0].page.file not in ok:
                wrong.add(row["id"])
    # The 2026-11 refresh (docs-config.json bands._measured_2026_11): every undocumented row is refused again.
    assert undocumented == 10 and refused == 10
    assert right >= least_right and wrong <= known_wrong, sorted(wrong)


@pytest.mark.parametrize("question, reason, unknown", [
    ("What is qasar?", "no_match", ("qasar",)),
    ("What is 2kts?", "no_match", ("2kts",)),
    ("What does Tsmko monitor?", "unknown_subject", ("tsmko",)),
    ("Jak vytvořím tag a přiřadím ho k zařízení?", "unknown_subject",
     ("jak", "vytvorim", "priradim", "ho", "zarizeni")),
])
def test_a_no_passage_names_the_words_the_manual_never_uses(shipped, question, reason, unknown):
    decision = decide(shipped, question)
    assert (decision.band, decision.reason, decision.unknown) == ("nothing", reason, unknown)


@pytest.mark.parametrize("question", ["How do I configure alerting?", "What is a custom group?", "grafana",
                                      "how to change the timezone"])
def test_counterexample_a_question_of_manual_words_names_none(shipped, question):
    assert decide(shipped, question).unknown == ()


def test_stopwords_single_letters_and_repeats_are_never_named_unknown(shipped):
    # "does" folds to "doe", which is no stopword: the word is checked as said, before folding, too
    assert shipped.unknown_words("What does Tsmko do for Tsmko, x y z?") == ["tsmko"]
    assert shipped.unknown_words("the is a of") == []
    assert decide(shipped, "what is the").unknown == ()
    # a typo of a manual word is read as that word, so it is no unknown word
    assert shipped.unknown_words("How do I configure alertnig?") == []


def test_a_one_row_picture_frame_leaves_the_quote_with_or_without_a_link():
    for frame in ("|  |\n| --- |\n| Synology Storage monitoring |",
                  "|  |  |  |\n| --- | --- | --- |\n| Settings - Tags | New Tag | Tag List |",
                  "|  |\n| --- |\n| [SAN port alerting](https://docs.example/pics/san.jpg) |",
                  "  |  |\n  | --- |\n  | [Setup guide](https://docs.example/guide) |"):
        quoted = passage(f"Steps above.\n\n{frame}\n\nSteps below.", 150)
        assert quoted == "Steps above.\n\nSteps below.", frame


def test_a_bullet_that_only_jumps_within_the_page_leaves_the_quote():
    quoted = passage("# Alerting\n\n- [Performance](#Performance)\n- [Event SAN](#EventSAN)\n  * [Ping](#Ping)\n\n"
                     "Alerts are sent by email.", 150)
    assert quoted == "# Alerting\n\nAlerts are sent by email."


def test_counterexample_a_data_table_under_an_empty_header_and_an_anchor_in_a_sentence_stay():
    table = "|  |  |\n| --- | --- |\n| **Time interval** | **Retention** |\n| 1 hour | 6 months |"
    assert passage(table, 150) == table
    sentence = ("- Follow [the install](#xormon) first.\n- [Grafana](https://docs.example/grafana)\n"
                "Connect them as [Quantum Scalar](#Quantum), they are rebrands.")
    assert passage(sentence, 150) == sentence


SAME_INSTRUCTIONS = "## Widgets\n\nOpen Settings, choose Widgets and save the selected widget."


def test_identical_substantive_passages_on_two_pages_are_one_supported_answer(example_manual):
    held = example_manual([("Widget settings", [SAME_INSTRUCTIONS]), ("Widget controls", [SAME_INSTRUCTIONS])])
    hits = search(held, "widget")
    assert len(hits) == 2 and all(hit.score >= held.settings.accept_score for hit in hits)
    assert abs(hits[0].page_score - hits[1].page_score) < held.settings.accept_gap
    decision = decide(held, "widget")
    assert (decision.band, decision.reason) == ("accept", "ok")


@pytest.mark.parametrize("reverse", [False, True])
def test_different_features_with_equal_confidence_still_need_the_users_purpose(example_manual, reverse):
    pages = [("Email alerts", ["## Alerts\n\nSend alert messages to an email group."]),
             ("Webhook alerts", ["## Alerts\n\nSend alert messages to an HTTP endpoint."])]
    held = example_manual(pages[::-1] if reverse else pages)
    decision = decide(held, "alerts")
    assert (decision.band, decision.reason) == ("clarify", "page_tie")
    assert {page.title for page in decision.pages} == {"Email alerts", "Webhook alerts"}


def test_a_shared_best_passage_does_not_hide_different_reached_instructions(example_manual):
    held = example_manual([
        ("Widget settings", [SAME_INSTRUCTIONS, "## Widget removal\n\nRemove the widget permanently."]),
        ("Widget controls", [SAME_INSTRUCTIONS, "## Widget removal\n\nKeep the widget in the archive."])])
    hits = search(held, "widget")
    assert hits[0].chunk.text == hits[1].chunk.text == SAME_INSTRUCTIONS
    assert decide(held, "widget").band == "clarify"


@pytest.mark.parametrize("heading", ["## Widgets", "## Widgets\n\nWidgets"])
def test_headings_alone_on_two_pages_are_not_a_duplicate_substantive_answer(example_manual, heading):
    held = example_manual([("Widget settings", [heading]), ("Widget controls", [heading])])
    assert decide(held, "widget").band != "accept"


@pytest.mark.parametrize("bands, expected", [
    ({"accept_score": 99.0}, ("clarify", "score_band")),
    ({"clarify_score": 99.0}, ("nothing", "below_clarify")),
    ({"min_term_coverage": 1.0}, ("nothing", "low_coverage")),
])
def test_duplicate_passages_do_not_bypass_confidence_or_coverage(example_manual, bands, expected):
    held = example_manual([("Widget settings", [SAME_INSTRUCTIONS]), ("Widget controls", [SAME_INSTRUCTIONS])],
                          **bands)
    decision = decide(held, "widget selected")
    assert (decision.band, decision.reason) == expected


def test_duplicate_weak_matches_do_not_override_an_unknown_subject(example_manual):
    held = example_manual([("Widget settings", [SAME_INSTRUCTIONS]), ("Widget controls", [SAME_INSTRUCTIONS])])
    decision = decide(held, "widget snapshotting")
    assert (decision.band, decision.reason) == ("nothing", "unknown_subject")
    assert decision.unknown == ("snapshotting",)


def test_a_close_rival_can_be_the_intended_feature(shipped):
    decision = decide(shipped, "how do I create my own group of servers")
    assert _top_title(decision) == "Storage Grouping"
    assert decision.hits[1].page.title == "Custom Group"
    assert (decision.band, decision.reason) == ("clarify", "page_tie")


def test_same_prose_with_different_link_targets_does_not_establish_the_same_answer(example_manual):
    held = example_manual([
        ("Widget settings", ["## Widgets\n\nOpen the [widget settings](https://docs.example/general)."]),
        ("Widget controls", ["## Widgets\n\nOpen the [widget settings](https://docs.example/special)."])])
    assert decide(held, "widget").band == "clarify"


@pytest.mark.parametrize("instruction, expected", [("", "nothing"),
    ("\n\nOpen Settings and remove the selected widget.", "accept")])
def test_headings_merged_by_the_builder_need_actual_instructions_to_form_a_duplicate_answer(
        example_manual, instruction, expected):
    from pyxbotagent.docs.build import Limits, _page_chunks
    text = "# Widgets\n\n## Configuration\n\n### Removal" + instruction
    built = _page_chunks("pages/widgets.md", "Widget settings", text, {}, Limits())
    assert len(built) == 1 and built[0]["text"] == text
    held = example_manual([("Widget settings", [built[0]["text"]]), ("Widget controls", [built[0]["text"]])])
    decision = decide(held, "widget")
    assert decision.band == expected
    assert decision.score >= held.settings.accept_score


def test_a_code_block_opened_in_a_list_item_is_a_code_block():
    from pyxbotagent.docs.text import is_fence

    assert is_fence("  2. ```") and is_fence("- ```bash") and is_fence("   ```")
    assert not is_fence("2. run the command") and not is_fence("# chmod 755 run.sh")
    plain = plain_text("1. Log in.\n2. ```\n   apikey-create xormon\n   ```\n")
    assert plain == "1. Log in.\n2.\n\n```\napikey-create xormon\n```"


@pytest.mark.parametrize("question, tab", [
    # the site calls the tab "Container" since 2026-11; it is the only tab that says Docker (or Podman)
    ("how do I upgrade XorMon running in Docker?", "Container"),
    ("how do I upgrade XorMon with Podman?", "Container"),
    ("how do I upgrade XorMon from the CLI?", "CLI")])
def test_a_question_that_names_a_tab_is_answered_from_that_tab(question, tab):
    from pyxbotagent.docs import look_up

    answer = look_up(load_manual(), question, k=3)
    assert answer.band == "accept" and answer.pages[0].file == "pages/xormon-upgrade.md"
    assert {section["heading"].split(" ▸ ")[1] for section in answer.sections if " ▸ " in section["heading"]} == {tab}


def test_a_page_that_never_says_the_subject_of_the_question_is_not_answered_from():
    # "Commvault" names a tab of Install Backup; the Users page never says it, though its words fit "read-only user"
    decision = decide(load_manual(), "how do I create a read-only user for Commvault?", public_only=True)
    assert decision.band == "clarify" and decision.hits[0].page.file == "pages/install-backup.md"
    assert section_of(decision.hits[0].chunk) == "Commvault"


def test_counterexample_a_word_rare_by_chance_names_no_subject():
    # "own" is rare in the manual but names no page or tab: the Custom Group page still answers
    decision = decide(load_manual(), "how do I create a group of my own servers?")
    assert "own" not in load_manual().subject_words()
    assert decision.hits[0].page.file in ("pages/custom_groups.md", "pages/storage-grouping.md")


@pytest.mark.parametrize("question, tab", [("how do I upgrade XorMon from the command line?", "CLI"),
                                           ("how do I monitor Veeam B&R?", "Veeam B&R")])
def test_an_abbreviation_and_its_words_find_each_other(question, tab):
    held = load_manual()
    assert held.tokens("CLI", joins=False) == ["cli", "command", "line"]
    decision = decide(held, question)
    assert decision.band == "accept" and section_of(decision.hits[0].chunk) == tab


def test_a_line_the_page_breaks_stays_its_own_and_an_indented_line_goes_on_with_its_list_item():
    plain = plain_text("Single volume pool\nWe only have one.\nThe central place for the settings of the\n"
                       "application itself.\n\n- Add storage from the UI:\n  XorMon UI: Settings icon ➡ Device\n"
                       "- Run Test\n  - a nested item")
    assert plain.split("\n\n") == [
        "Single volume pool", "We only have one.", "The central place for the settings of the\napplication itself.",
        "- Add storage from the UI: XorMon UI: Settings icon ➡ Device\n- Run Test\n- a nested item"]


def test_a_caption_repeating_the_page_title_does_not_pick_the_tab():
    # the Event tab's picture is captioned "Alerting event": "alerting" names the page, not the tab
    decision = decide(load_manual(), "how to configure alerting")
    assert decision.band == "accept" and section_of(decision.hits[0].chunk) == "Performance"


def test_of_tabs_naming_the_same_word_the_one_the_question_says_most_of_is_named():
    from pyxbotagent.docs.search import named_tab

    held = load_manual()
    # the Linux agent has its own page since 2026-11; all three of its tabs say Linux
    page = held.by_file["pages/install-agent-linux.md"]
    assert named_tab(held, page, set(held.tokens("NVIDIA agent on Linux", joins=False))) == "Linux NVIDIA (XorMon)"
    assert named_tab(held, page, set(held.tokens("LPAR2RRD agent on Linux", joins=False))) == "Linux (LPAR2RRD)"
    # "Linux (XorMon)" and "Linux (LPAR2RRD)" are named alike: in XorMon's chat its own agent is meant
    assert named_tab(held, page, set(held.tokens("agent on Linux", joins=False))) == "Linux (XorMon)"
    aix = held.by_file["pages/install-agent-aix.md"]
    assert named_tab(held, aix, set(held.tokens("agent on AIX", joins=False))) == "AIX (XorMon)"
    # counterexample: a question that names no tab names none, XorMon's own tab or not
    assert named_tab(held, page, set(held.tokens("install the agent", joins=False))) is None


def _kinds(answer):
    from pyxbotagent.docs.answer import _is_summary

    held = load_manual()
    by_id = {chunk.id: chunk for chunk in held.chunks}
    return ["summary" if _is_summary(by_id[one["chunk_id"]]) else "steps" if " ▸ " in one["heading"] else "top"
            for one in answer.sections]


@pytest.mark.parametrize("question", ["How do I add a Synology NAS to monitoring?",
                                      "How do I configure Qumulo monitoring?", "how to set up Rubrik monitoring"])
def test_a_how_to_question_a_summary_section_scores_best_for_still_quotes_the_steps(question):
    from pyxbotagent.docs import look_up

    # the site's product pages sum themselves up in sections headed by a question since 2026-11
    answer = look_up(load_manual(), question, k=3)
    assert answer.band == "accept"
    assert "steps" in _kinds(answer), [one["heading"] for one in answer.sections]
    assert any("Installation and configuration" in one["heading"] for one in answer.sections)


@pytest.mark.parametrize("question, first", [
    ("Which Synology metrics does XorMon monitor?", "Which Synology metrics does XorMon monitor?"),
    ("Which Pure Storage metrics does XorMon collect?", "Which Everpure (Pure Storage) systems does XorMon monitor?"),
])
def test_counterexample_a_question_a_summary_section_answers_is_answered_from_the_summaries(question, first):
    from pyxbotagent.docs import look_up

    answer = look_up(load_manual(), question, k=3)
    kinds = _kinds(answer)
    assert answer.band == "accept" and answer.sections[0]["heading"].endswith(first)
    assert kinds.count("summary") >= 3 and kinds.count("steps") <= 1


def test_the_linux_agent_question_is_answered_from_xormons_own_tab():
    from pyxbotagent.docs import look_up

    answer = look_up(load_manual(), "How do I install the agent on Linux?", k=3)
    assert answer.band == "accept" and answer.pages[0].file == "pages/install-agent-linux.md"
    assert {section["heading"].split(" ▸ ")[1] for section in answer.sections} == {"Linux (XorMon)"}
    assert answer.hits[0]["heading"].split(" ▸ ")[1] == "Linux (XorMon)"


def test_counterexample_a_question_no_tab_says_a_word_of_quotes_no_tab():
    from pyxbotagent.docs import look_up

    answer = look_up(load_manual(), "how do I upgrade XorMon?", k=3)
    assert answer.band == "accept" and answer.pages[0].file == "pages/xormon-upgrade.md"
    assert [section["heading"] for section in answer.sections] == ["XorMon Upgrade"]


def test_an_address_written_in_angle_brackets_is_said_as_the_address():
    plain = plain_text("- UEM CLI download <https://www.dell.com/support/home/> for users", links_apart=True)
    assert plain == "- UEM CLI download https://www.dell.com/support/home/ for users"


def test_a_link_to_a_web_page_stays_a_link_for_the_chat_whole():
    quoted = ("Version [www.dell.com/docs#q=CLI&lang=[en]](https://www.dell.com/docs#q=CLI&lang=[en]) here, "
              "![a picture](https://xormon.com/pics/a.png) and [MCP](#mcp) and [wiki](https://e.org/a_(b)).")
    assert plain_text(quoted, links_inline=True) == (
        "Version [www.dell.com/docs#q=CLI&lang=(en)](https://www.dell.com/docs#q=CLI&lang=[en]) here, "
        " and MCP and [wiki](https://e.org/a_%28b%29).")
