"""What a look-up in the manual answers: an accept quotes the accepted page's passages (its sections: every passage of
the page the question reaches near the best one, in page order), a clarify offers each candidate page's best passage,
a nothing gives none. Passages are cut after whole paragraphs or lines, with "…"."""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any

from .index import HEADING_STEP, Chunk, Manual, Page, section_of
from .search import Decision, _has_body, _weight, decide, named_tab, passages_on_page
from .text import passage, word_count

__all__ = ["NO_PASSAGE", "DocsAnswer", "look_up", "hit_json", "page_link", "answer_sections"]

#: What a person reads when the manual has no passage for the question.
NO_PASSAGE = "I have no passage in the manual for that."
#: How many closest pages the sentence for "no passage" names.
CLOSEST_NAMED = 2
#: Nothing for these reasons: the pages that won matched only the question's frame, so none is named as closest.
FRAME_ONLY = frozenset({"unknown_subject", "no_match"})
#: Between the headings of a passage's heading path.


@dataclass
class DocsAnswer:
    band: str
    reason: str
    query: str
    index_version: str
    #: SearchHit documents (docs-index.json), best first.
    hits: list[dict[str, Any]] = field(default_factory=list)
    #: The pages to choose from ({file, title}); on an accept, the accepted page.
    pages: list[Page] = field(default_factory=list)
    #: A sentence for a person: the question to ask on a clarify, the refusal on a nothing; None on an accept.
    says: str | None = None
    #: The pages closest to a question the manual has no passage for (named in `says`).
    closest: list[Page] = field(default_factory=list)
    decision: Decision | None = None
    #: The question's words the manual never uses, in the order said.
    unknown: list[str] = field(default_factory=list)
    #: On an accept, the passages of the page quoted as the answer: SearchHit documents with a "position", in page
    #: order.
    sections: list[dict[str, Any]] = field(default_factory=list)


def page_link(page: Page) -> str:
    return f"[{page.title}]({page.url})" if page.url else f"**{page.title}**"


def _listed(pages: list[Page], last_word: str) -> str:
    names = [page_link(page) for page in pages]
    if len(names) < 2:
        return "".join(names)
    return f"{', '.join(names[:-1])} {last_word} {names[-1]}"


def hit_json(manual: Manual, chunk: Chunk, score: float) -> dict[str, Any]:
    """One passage as a SearchHit: the quotable text, where on the page it stands, the citation and the pictures."""
    page = manual.page_of(chunk)
    return {
        "chunk_id": chunk.id,
        "page": page.file,
        "title": page.title,
        "heading": chunk.heading_path or chunk.heading or None,
        "score": round(score, 4),
        "text": passage(chunk.text, manual.settings.quote_words),
        "citation": manual.citation_of(chunk),
        "images": manual.image_paths(chunk),
    }


def _accepted_passages(manual: Manual, decision: Decision, k: int) -> list[dict[str, Any]]:
    best = decision.hits[0]
    out = [hit_json(manual, best.chunk, best.score)]
    weight = manual.settings.page_score_weight * best.page_score
    for chunk, score in passages_on_page(manual, best.page, decision.query, limit=k + 1):
        if len(out) >= k:
            break
        if chunk.id != best.chunk.id:
            out.append(hit_json(manual, chunk, score + weight))
    return out


def _parent(chunk: Chunk) -> str | None:
    """The heading a passage stands under; None for the page's own top passage."""
    head, step, _last = chunk.heading_path.rpartition(HEADING_STEP)
    return head if step else None


#: Stands for "no tab": a section name no page has, so only passages outside the tabs are quoted.
NO_TAB = "\0no tab"


def _words_of(text: str) -> str:
    """A passage's words without its headings, for telling a repeated block from a new one."""
    prose = " ".join(line for line in text.splitlines() if not line.lstrip().startswith("#"))
    return " ".join(prose.split()).casefold()


#: The digest the site's product pages carry beside their sections headed by a question.
DIGEST_HEADING = "key points"


def _is_summary(chunk: Chunk) -> bool:
    """Whether a passage stands in a section that sums the page up for a reader in a hurry: one the site heads with a
    question ("Which Synology metrics does XorMon monitor?") or its "Key points". Such a section says the product's
    words densely, so it outscores the steps it only points to."""
    steps = re.sub(r" \(\d+/\d+\)$", "", chunk.heading_path).split(HEADING_STEP)[1:]
    return any(step.rstrip().endswith("?") or step.strip().casefold() == DIGEST_HEADING for step in steps)


def _tab_saying(manual: Manual, page: Page, primary: set[str]) -> str | None:
    """The one tab that says the rarest word of the question any tab of the page says ("Docker" in the upgrade
    page's Container tab, which no tab is named by); None when several tabs say it, or no tab says a word of it."""
    said: dict[str, set[str]] = {}
    for number in manual.chunks_of_page.get(manual.by_file[page.file], ()):
        chunk = manual.chunks[number]
        tab = manual.tab_of(chunk)
        if tab is not None:
            said.setdefault(tab, set()).update(primary & manual.passage_terms(chunk))
    heard = set().union(*said.values())
    if not heard:
        return None
    rarest = max(heard, key=lambda term: (_weight(manual, term), term))
    saying = [tab for tab, has in said.items() if rarest in has]
    return saying[0] if len(saying) == 1 else None


def answer_sections(manual: Manual, page: Page, query: str, best: Chunk) -> list[dict[str, Any]]:
    """The passages of the page an accepted answer quotes, in page order, while their quoted words fit answer_words;
    the best one always.

    On a page the site shows as tabs the passages come from one tab: one technology's steps
    (install-backup.php#Veeam) must not be quoted with another's. That is the best passage's tab, or, when the best
    passage stands outside the tabs (the page's introduction), the tab the question names ("… from the CLI") or the
    only tab that says its product word ("… in Docker"); naming none, it quotes no tab (the introduction names
    them), since the tab that merely scores best may be another technology's. A tab is one technology's procedure,
    so it is quoted as one: its sections in page order, the second part of a long section only after every first
    part, a section too long for what is left passed over for the next ("add a Unity" is its prerequisites, its
    connectivity and its configuration, not the certificate note that scored best).

    Elsewhere: the passages under the best one's heading, then each other passage the question reaches that scores
    Elsewhere: the passages under the best one's heading, then each other passage the question reaches that scores
    at least section_share of the best one's own score, best first in both. When the best one is a summary section
    (_is_summary) and a passage of steps scores summary_weight of it, the steps' heading takes the best one's place
    there: "how do I set up Rubrik monitoring" is its installation, which its summary only names. A passage whose
    words another quoted passage already says (a block repeated in two tabs or sections) is quoted once."""
    settings = manual.settings
    numbers = manual.chunks_of_page.get(manual.by_file[page.file], ())
    scored = passages_on_page(manual, page, query, limit=len(numbers))
    score_of = {chunk.id: score for chunk, score in scored}
    best_own = score_of.get(best.id, 0.0)
    parent = _parent(best)
    tabs = dict(page.tabs)
    tab = section_of(best) if section_of(best) in tabs else None
    untabbed_best = tab is None and bool(tabs)
    if untabbed_best:
        primary = set(manual.tokens(query, joins=False))
        tab = named_tab(manual, manual.by_file[page.file], primary) or _tab_saying(manual, page, primary) or NO_TAB
    procedure = tab is not None and tab != NO_TAB
    if procedure:
        in_tab = [manual.chunks[number] for number in numbers if section_of(manual.chunks[number]) == tab]
        candidates = [(chunk, score_of.get(chunk.id, 0.0))
                      for chunk in sorted(in_tab, key=lambda one: (_continues(one), manual.place.get(one.id, 0)))]
    else:
        # the introduction of a page that has such sections sums it up as they do
        summed_up = _is_summary(best) or (parent is None and any(_is_summary(chunk) for chunk, _score in scored))
        if settings.summary_weight and summed_up:
            # a summary scored best: the answer is built around the page's steps when they come near it
            steps = next(((chunk, score) for chunk, score in scored
                          if not _is_summary(chunk) and _parent(chunk) is not None and _has_body(manual, chunk)), None)
            if steps is not None and steps[1] >= settings.summary_weight * best_own:
                parent = _parent(steps[0])
        candidates = [(chunk, score) for chunk, score in scored
                      if (best_own > 0 and score >= settings.section_share * best_own)
                      or (parent is not None and _parent(chunk) == parent)]
        # the steps beside the best passage come first; the page's other sections only fill what is left
        candidates.sort(key=lambda one: parent is None or _parent(one[0]) != parent)
    chosen = [hit_json(manual, best, best_own)]
    used = word_count(chosen[0]["text"])
    said = {_words_of(best.text)}
    for chunk, score in candidates:
        if chunk.id == best.id:
            continue
        if tab is not None and section_of(chunk) != tab and not (untabbed_best and section_of(chunk) not in tabs):
            continue
        if _words_of(chunk.text) in said or not _has_body(manual, chunk):
            continue  # said already, or headings with nothing under them
        quoted = hit_json(manual, chunk, score)
        words = word_count(quoted["text"])
        if used + words > settings.answer_words:
            if procedure:
                continue  # a later, shorter step of the procedure may still fit
            break
        chosen.append(quoted)
        said.add(_words_of(chunk.text))
        used += words
    for one in chosen:
        one["position"] = manual.place.get(one["chunk_id"], 0)
    return sorted(chosen, key=lambda one: one["position"])


def _continues(chunk: Chunk) -> bool:
    """Whether a passage is a later part of a section split for length ("Prerequisites (2/2)")."""
    part = re.search(r" \((\d+)/\d+\)$", chunk.heading_path)
    return part is not None and part.group(1) != "1"


def _clarify_says(pages: list[Page]) -> str:
    if len(pages) > 1:
        return f"What are you trying to do with {_listed(pages, 'or')}?"
    return ("I need a more specific task to find a supporting passage. "
            f"What are you trying to do with {page_link(pages[0])}?")


def _nothing_says(closest: list[Page]) -> str:
    if not closest:
        return NO_PASSAGE
    which = "page I have is" if len(closest) == 1 else "pages I have are"
    covers = "it does not" if len(closest) == 1 else "neither covers it"
    return f"{NO_PASSAGE} The closest {which} {_listed(closest, 'and')}, and {covers}."


def look_up(manual: Manual, query: str, *, k: int = 3, public_only: bool = False) -> DocsAnswer:
    """Searches the manual and shapes the answer to what the band allows, citing only pages Manual.citable
    permits."""
    public_only = public_only or not manual.settings.cite_internal_pages
    decision = decide(manual, query, public_only=public_only)
    out = DocsAnswer(band=decision.band, reason=decision.reason, query=query, index_version=manual.version,
                     decision=decision, unknown=list(decision.unknown))
    if decision.band == "accept":
        best = decision.hits[0]
        out.hits = _accepted_passages(manual, decision, k)
        out.pages = [best.page]
        out.sections = answer_sections(manual, best.page, decision.query, best.chunk)
    elif decision.band == "clarify":
        out.hits = [hit_json(manual, hit.chunk, hit.score) for hit in decision.hits if hit.page in decision.pages][:k]
        out.pages = list(decision.pages)
        out.says = _clarify_says(out.pages)
    else:
        out.closest = [] if decision.reason in FRAME_ONLY else list(decision.pages[:CLOSEST_NAMED])
        out.says = _nothing_says(out.closest)
    return out
