"""search_docs: passages of the product manual for a how-to/what-is question, decided in bands (pyxbotagent.docs) -
accept (quote the page's sections the question reaches), clarify (ask about the intended feature or task), or
nothing (no passage, which says nothing about the product itself or object identity). It never reads NG; a clarify
is resolved by calling again with the clarified query or the page of the chosen feature."""

from __future__ import annotations

import logging
from typing import Any

from ..core import schemas
from ..core.envelope import EmptyMeaning, RefsOut, ToolAnswer
from ..core.errors import Refusal
from ..core.protocols import NgClient, RefStore, ToolCtx
from ..core.refs import Column, Freshness, Recipe, Result, Subject, pending_data
from ..docs import NO_PASSAGE, DocsAnswer, ManualUnavailable, look_up, manual
from ..docs.answer import answer_sections, hit_json, page_link
from ..docs.index import Manual
from ..docs.search import decide_on_page, passages_on_page
from ..docs.text import is_picture_link, links, plain_text
from .registry import REGISTRY, Registry

__all__ = ["search_docs", "register", "TOOL", "NOTHING_MEANS", "BAND_WHY", "stored_data", "on_picked_page",
           "unknown_words_note"]

LOG = logging.getLogger("pyxbotagent.tools.docs")
TOOL = "search_docs"

#: What an answer without a passage means, for the model only; a person reads the answer's `says`.
NOTHING_MEANS = EmptyMeaning(statement="The manual has no passage that answers this question.",
                             does_not_mean=["the product cannot do it", "the feature does not exist"])

#: Why the band is what it is, in words.
BAND_WHY = {
    "ok": "one page of the manual answers this clearly",
    "page_tie": "different supported passages fit about equally well; the intended feature needs clarification",
    "score_band": "the closest passage is not a clear enough match to quote",
    "below_clarify": "no passage of the manual comes close",
    "low_coverage": "the supported passages do not cover enough of the question",
    "unknown_subject": "too many words in the question are absent from the manual to support an answer",
    "no_match": "no passage of the manual shares a word with the question",
    "no_terms": "the question has no word to search the manual for",
    "picked_page": "the person picked this page of the manual",
    "picked_page_no_passage": "the question's words reach no passage of the page the person picked",
}

#: What the model is told to do with each band.
_NEXT = {
    "accept": ("Answer from this result with one doc_answer claim: doc_hit = the chunk_id of the first hit, "
               "result_refs [this result]. The composer quotes every section of that page the question reaches, in "
               "page order, and adds its source line; do not retell it or add to it."),
    "clarify": ("Ask what the person is trying to do, distinguishing the features by the supported titles and "
                "passages. Do not ask them to choose a manual page or filename. For feature choices use a question "
                "with why other and the corresponding pages' files only as internal option values. Then call "
                "search_docs with the clarified query, or page = the chosen feature's file. No passage may be "
                "answered from until accepted; do not answer from general knowledge."),
    "nothing": ("The manual has no passage for this: say so with an unavailable claim (unsupported) naming this "
                "result. Never answer it from general knowledge."),
}


def unknown_words_note(words: list[str]) -> str:
    """What the model does with a nothing whose question has words the manual never uses."""
    listed = ", ".join(f"'{word}'" for word in words)
    return (f"The manual never uses: {listed}. Unknown words alone are not evidence of object identity; they may "
            "be technical terms or words in another language. Only if the user's request or established context "
            "supports an explicitly named monitored object, look up that name with search_objects as the person "
            "wrote it and answer from the lookup. Do not search objects merely because these words are unknown. "
            "For a manual question not in English, retry search_docs with the question in English, preserving its "
            "meaning and any explicit names. If no supporting passage is found, say the manual has no passage "
            "(unavailable, unsupported, result_refs [this result]); do not answer from general knowledge.")


_COLUMNS = [Column(key="title", label="Page", kind="text"), Column(key="heading", label="Section", kind="text"),
            Column(key="score", label="Score", kind="number")]


def _refused(exc: ManualUnavailable) -> Refusal:
    """The manual cannot be searched here: said for a person, with the technical reason in the log."""
    LOG.warning("the manual cannot be searched: %s", exc.message)
    if exc.why == "broken":
        return Refusal("internal_error", "The product manual on this install cannot be read, so I cannot look "
                                         "this up in it.")
    return Refusal("unsupported", "The product manual is not available on this install, so I cannot look this up "
                                  "in it.")


#: Captions that say nothing of where a link leads.
VAGUE_CAPTIONS = frozenset({"here", "link", "this", "this link", "click here", "page", "docu", "documentation"})


def _passage_links(text: str, titles: dict[str, str]) -> list[dict[str, str]]:
    """The addresses a passage links to (never a picture), each named by the manual page it is, else its caption;
    the text block shows captions only, so these are listed below it."""
    out: list[dict[str, str]] = []
    for link in links(text):
        url = link.url.strip()
        if not url.startswith(("http://", "https://")) or is_picture_link(link) or any(one["url"] == url
                                                                                       for one in out):
            continue
        # named as the text says it, so the reader finds it below; a bare "here" gets the page's title instead
        said = " ".join(link.caption.split())
        out.append({"title": said if len(said) > 4 and said.casefold() not in VAGUE_CAPTIONS
                    else titles.get(url) or said or url, "url": url})
    return out


def stored_data(found: DocsAnswer, held: Manual | None = None) -> dict[str, Any]:
    """Data kept for the stored result: hits and an accept's sections (each with page url, block-format text, the
    addresses it links to and its place on the page), pages, closest pages, band, the sentence read for it, and the
    question's words the manual never uses."""
    urls = {page.file: page.url for page in list(found.pages) + list(found.closest)}
    if found.decision is not None:
        urls.update({hit.page.file: hit.page.url for hit in found.decision.hits})
    titles = {page.url: page.title for page in (held.pages if held is not None else ()) if page.url}
    titles.update({page.url: page.title for page in list(found.pages) + list(found.closest) if page.url})

    chunks = {chunk.id: chunk for chunk in held.chunks} if held is not None else {}

    def kept(hit: dict[str, Any]) -> dict[str, Any]:
        place = held.place.get(hit["chunk_id"]) if held is not None else None
        chunk = chunks.get(hit["chunk_id"])
        # a passage from a tab links the page opened on that tab, and names it
        url = held.url_of(chunk) if held is not None and chunk is not None else urls.get(hit["page"])
        tab = held.tab_of(chunk) if held is not None and chunk is not None else None
        captions = held.image_captions(chunk) if held is not None and chunk is not None else []
        return {**hit, "url": url, **({"tab": tab} if tab else {}),
                **({"image_captions": captions} if any(captions) else {}),
                # the block's title says the page and its tab: a heading repeating either is not said again
                "plain": plain_text(hit["text"], title=tuple(name for name in (hit.get("title"), tab) if name),
                                    links_inline=True),
                "links": _passage_links(hit["text"], titles),
                **({"position": place} if "position" not in hit and place is not None else {})}

    data: dict[str, Any] = {
        "band": found.band, "reason": found.reason, "query": found.query, "index_version": found.index_version,
        "hits": [kept(hit) for hit in found.hits], "pages": [page.to_json() for page in found.pages],
        "closest": [page.to_json() for page in found.closest], "says": found.says}
    if found.sections:
        data["sections"] = [kept(one) for one in found.sections]
        if held is not None and found.pages:
            on_page = len(held.chunks_of_page.get(held.by_file.get(found.pages[0].file, -1), ()))
            data["more_on_page"] = on_page > len(found.sections)
    if found.band == "nothing" and found.unknown:
        data["unknown_words"] = list(found.unknown)
    return data


def on_picked_page(held: Manual, query: str, file: str, *, k: int) -> DocsAnswer:
    """The look-up after a person picked a feature: its passages still need supported relevance and confidence.
    A choice resolves the feature tie only. Refuses if the manual has no such page."""
    number = held.by_file.get(file)
    # a page the chat may not cite is no page of the manual here: the same decision the search of a question makes
    if number is None or not held.citable(held.pages[number]):
        raise Refusal("unknown_scope_value", f"The manual has no page {file!r}; pick one of the pages a look-up "
                                             "offered.", detail={"page": file})
    page = held.pages[number]
    decision = decide_on_page(held, query, page)
    passages = passages_on_page(held, page, query, limit=k) if decision.band == "accept" else []
    if not passages:
        return DocsAnswer(band="nothing", reason="picked_page_no_passage", query=query,
                          index_version=held.version, closest=[page], unknown=list(decision.unknown),
                          decision=decision, says=f"{NO_PASSAGE} The page {page_link(page)} does not cover it.")
    return DocsAnswer(band="accept", reason="picked_page", query=query, index_version=held.version,
                      hits=[hit_json(held, chunk, score) for chunk, score in passages], pages=[page],
                      sections=answer_sections(held, page, query, passages[0][0]))


def search_docs(tctx: ToolCtx, store: RefStore, ng: NgClient | None, args: dict[str, Any]) -> ToolAnswer:
    """Passages of the product manual for a question about how to use or set up the product."""
    query = " ".join(str(args.get("query") or "").split())
    if not query:
        raise Refusal("malformed_request", "There is no question to look up in the manual.")
    notes: list[str] = []
    k = args.get("k")
    if k is None:
        k = int(schemas.input_defaults(TOOL).get("k", 3))
        notes.append(f"At most {k} passages (k was not given).")
    try:
        held = manual()
    except ManualUnavailable as exc:
        raise _refused(exc) from None
    picked = " ".join(str(args.get("page") or "").split())
    found = on_picked_page(held, query, picked, k=int(k)) if picked else look_up(held, query, k=int(k))

    summary: dict[str, Any] = {"band": found.band, "why": BAND_WHY.get(found.reason, found.reason),
                               "passages": len(found.hits)}
    if found.band == "accept":
        summary["page"] = found.pages[0].title
    if found.says:
        summary["says"] = found.says
    unknown = list(found.unknown) if found.band == "nothing" else []
    if unknown:
        summary["unknown_words"] = unknown
    empty = NOTHING_MEANS.model_copy(deep=True) if found.band == "nothing" else None
    notes.append(unknown_words_note(unknown) if unknown else _NEXT[found.band])

    now = tctx.now_ms()
    ref = store.allocate_ref(tctx.call, "r")
    catalog_version = tctx.catalog.catalog_version() if tctx.catalog is not None else None
    result = Result(ref=ref, tool=TOOL,
                    recipe=Recipe(tool=TOOL, args=dict(args), window=None, period_asked=None,
                                  catalog_version=catalog_version),
                    subject=Subject(), shape="hits", columns=list(_COLUMNS), row_count=len(found.hits),
                    summary=summary, window=None, values_mode=None, empty=empty, narrowed=None, coverage=None,
                    missing_ids=[], complete=True, freshness=Freshness(read_at=now), data=pending_data(now),
                    reloaded_from=None, created_at=now)
    store.put_result(tctx.call, result, stored_data(found, held))

    extras = {"band": found.band, "hits": found.hits,
              "pages": [{"file": page.file, "title": page.title} for page in found.pages],
              "index_version": found.index_version}
    return ToolAnswer(tool=TOOL, refs_out=RefsOut(result_ref=ref), summary=summary, empty=empty, extras=extras,
                      notes=notes)


def register(registry: Registry = REGISTRY) -> None:
    """Register search_docs in `registry` (the service's by default); a second call changes nothing."""
    if TOOL in registry:
        return
    registry.tool(TOOL)(search_docs)
