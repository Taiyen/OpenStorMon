"""Searches the manual in two stages (BM25 over pages, then over the winning pages' chunks - so one long page can't
fill every slot) and decides which band the best passage falls into:

  accept   best passage clears accept_score without an equally plausible, different answer
  clarify  good enough to ask about the intended feature or task, not to answer from
  nothing  below that, or the question is mostly words the manual never uses (max_oov_mass)

Thresholds and weights are data (docs-config.json)."""

from __future__ import annotations

from dataclasses import dataclass, replace

from .index import Chunk, Field, Manual, Page, section_of
from .text import _any_heading, _same_words, fold, passage, plain_text, tokens

__all__ = ["Hit", "Decision", "search", "decide", "passages_on_page", "decide_on_page", "BANDS"]

BANDS = ("accept", "clarify", "nothing")


@dataclass(frozen=True)
class Hit:
    chunk: Chunk
    page: Page
    chunk_score: float
    page_score: float
    score: float


@dataclass(frozen=True)
class Decision:
    band: str
    #: Why this band, in a few words: ok, page_tie, score_band, below_clarify, low_coverage, unknown_subject,
    #: no_match or no_terms.
    reason: str
    query: str
    #: The best passage per page, best first.
    hits: tuple[Hit, ...] = ()
    #: The distinct pages of the hits, best first, at most clarify_pages: what a clarify offers.
    pages: tuple[Page, ...] = ()
    coverage: float = 0.0
    oov: float = 0.0
    gap: float = 0.0
    score: float = 0.0
    #: The question's words the manual never uses, in the order said; this is not evidence of object identity.
    unknown: tuple[str, ...] = ()


def _score(manual: Manual, fld: Field, query: list[str], *, restrict: set[int] | None = None) -> dict[int, float]:
    k1, b = manual.settings.k1, manual.settings.b
    out: dict[int, float] = {}
    for term in query:
        posting = fld.postings.get(term)
        if not posting:
            continue
        idf = fld.idf.get(term, 0.0)
        for doc, count in posting.items():
            if restrict is not None and doc not in restrict:
                continue
            length = fld.lengths[doc] or 1
            out[doc] = out.get(doc, 0.0) + idf * count * (k1 + 1.0) / (count + k1 * (1.0 - b + b * length
                                                                                     / fld.avg_len))
    return out


def _picture_scores(manual: Manual, query: list[str], candidates: set[int]) -> dict[int, float]:
    """The picture field's score of each candidate passage, leaving out the words of the passage's own page title: a
    caption that repeats the page's name ("Alerting event" on the Alerting page) tells no passage of that page from
    another, so it must not decide which of them answers."""
    title = manual.title.postings
    out: dict[int, float] = {}
    for term in query:
        on_titles = title.get(term, {})
        kept = {doc for doc in candidates if manual.by_file[manual.chunks[doc].page] not in on_titles}
        for doc, score in _score(manual, manual.image_field, [term], restrict=kept).items():
            out[doc] = out.get(doc, 0.0) + score
    return out


def _idf_mass(fld: Field, query: list[str]) -> float:
    """What a perfect match of the question could score: the idf of each of its terms once."""
    return sum(fld.idf.get(term, 0.0) for term in dict.fromkeys(query)) or 1.0


def _weight(manual: Manual, term: str) -> float:
    """How much a term says; a term the manual has never seen says the most."""
    return manual.body.idf.get(term) or manual.title.idf.get(term) or manual.max_idf


def _known(manual: Manual, term: str) -> bool:
    return term in manual.body.postings or term in manual.title.postings or term in manual.chunk_field.postings


def _oov_mass(manual: Manual, query: list[str]) -> float:
    """The idf share of the question's terms the manual has never seen at all - high when the subject itself is
    unknown."""
    seen = dict.fromkeys(query)
    if not seen:
        return 0.0
    total = sum(_weight(manual, term) for term in seen) or 1.0
    return sum(_weight(manual, term) for term in seen if not _known(manual, term)) / total


def _coverage(manual: Manual, page: int, query: list[str]) -> float:
    """The idf-weighted share of the question's terms that the page itself contains (title, headings or body)."""
    seen = dict.fromkeys(query)
    if not seen:
        return 0.0
    total = matched = 0.0
    for term in seen:
        weight = _weight(manual, term)
        total += weight
        if (page in manual.body.postings.get(term, {}) or page in manual.title.postings.get(term, {})
                or page in manual.headings.postings.get(term, {})):
            matched += weight
    return matched / (total or 1.0)


def search(manual: Manual, query: str, *, k: int | None = None, public_only: bool = False) -> list[Hit]:
    """Best passage per candidate page, best first, at most `k`; `public_only` drops unpublished in-house pages."""
    terms = manual.tokens(query)
    if not terms:
        return []
    settings = manual.settings
    limit = int(k or settings.chunk_k)
    pictures = settings.image_weight > 0
    fields = [(manual.title, settings.title_boost), (manual.headings, settings.headings_boost),
              (manual.body, settings.body_boost)]
    if pictures:
        fields.append((manual.page_image_field, settings.image_weight))
    page_scores: dict[int, float] = {}
    primary = set(manual.tokens(query, joins=False))
    for fld, boost in fields:
        scored = _score(manual, fld, terms)
        if fld is manual.title and boost > 1.0:
            # Joined spelling guesses remain searchable, but do not receive the title bonus of a word
            # the person actually supplied. Otherwise an incidental "set up" can outweigh the subject.
            joined = [term for term in terms if term not in primary]
            for doc, score in _score(manual, fld, joined).items():
                scored[doc] -= score * (1.0 - 1.0 / boost)
        for doc, score in scored.items():
            if public_only and manual.pages[doc].internal:
                continue
            page_scores[doc] = page_scores.get(doc, 0.0) + boost * score
    if not page_scores:
        return []
    ranked_pages = sorted(page_scores.items(), key=lambda pair: -pair[1])[: settings.page_candidates]
    best_page_score = ranked_pages[0][1] or 1.0

    candidates: set[int] = set()
    for page, _score_of_page in ranked_pages:
        candidates.update(manual.chunks_of_page.get(page, ()))
    chunk_scores = _score(manual, manual.chunk_field, terms, restrict=candidates)
    if pictures:
        for doc, score in _picture_scores(manual, terms, candidates).items():
            chunk_scores[doc] = chunk_scores.get(doc, 0.0) + settings.image_weight * score

    mass = _idf_mass(manual.chunk_field, terms)
    weight = settings.page_score_weight
    named = {page: tab for page, _score in ranked_pages if (tab := named_tab(manual, page, primary)) is not None}
    best_per_page: dict[int, Hit] = {}
    best_named: dict[int, Hit] = {}
    for doc, chunk_score in chunk_scores.items():
        chunk = manual.chunks[doc]
        page = manual.by_file[chunk.page]
        page_score = page_scores.get(page, 0.0) / best_page_score
        hit = Hit(chunk=chunk, page=manual.pages[page], chunk_score=chunk_score / mass, page_score=page_score,
                  score=chunk_score / mass + weight * page_score)
        held = best_per_page.get(page)
        if held is None or hit.score > held.score:
            best_per_page[page] = hit
        if page in named and named[page] == section_of(chunk) \
                and (page not in best_named or hit.score > best_named[page].score):
            best_named[page] = hit
    # the question names one tab of the page, and its best passage stands in another tab: that tab's passage instead
    for page, hit in best_named.items():
        best = best_per_page[page]
        if manual.tab_of(best.chunk) is not None and section_of(best.chunk) != named[page]:
            # a tab the question names too tells the same subject another way: the page keeps the score it was found by
            alike = bool(primary & _tab_words(manual, section_of(best.chunk) or ""))
            best_per_page[page] = replace(hit, score=best.score) if alike else hit
    # a page that ranked in stage one but scored no chunk still belongs on the list, just last
    for page, score in ranked_pages:
        if page not in best_per_page and manual.chunks_of_page.get(page):
            first = manual.chunks_of_page[page][0]
            best_per_page[page] = Hit(chunk=manual.chunks[first], page=manual.pages[page], chunk_score=0.0,
                                      page_score=score / best_page_score,
                                      score=weight * (score / best_page_score))
    ordered = sorted(best_per_page.values(), key=lambda hit: -hit.score)
    return _rarest_word_first(manual, ordered, primary)[:limit]


#: The product whose chat this is: of two tabs a question names alike, its own is the one meant.
OWN_PRODUCT = "xormon"


def _tab_words(manual: Manual, heading: str) -> set[str]:
    """The words a tab is named by."""
    return set(tokens(manual.settings.spelled_out(heading), manual.settings.stopwords, joins=False))


def named_tab(manual: Manual, page: int, primary: set[str]) -> str | None:
    """The one tab of a page the question's own words name best (install-backup.php: "Commvault", "Docker"): the
    most of its words, and among tabs alike in that, the one whose name the question says most of ("Linux (XorMon)"
    before "Linux NVIDIA (XorMon)" for "the agent on Linux"), then the one tab of them named after XorMon itself
    ("Linux (XorMon)" beside "Linux (LPAR2RRD)"). None when they name none, or several alike ("Veeam" of
    "Veeam ONE" and "Veeam B&R")."""
    tabs = manual.pages[page].tabs
    if not tabs or not primary:
        return None
    fits: dict[str, tuple[int, float]] = {}
    own: set[str] = set()
    for heading, _anchor in tabs:
        named = _tab_words(manual, heading)
        said = len(primary & named)
        fits[heading] = (said, said / (len(named) or 1))
        if OWN_PRODUCT in named:
            own.add(heading)
    most = max(fits.values())
    best = [heading for heading, fit in fits.items() if fit == most]
    if len(best) > 1 and len(own.intersection(best)) == 1:
        best = [heading for heading in best if heading in own]
    return best[0] if most[0] and len(best) == 1 else None


def _rarest_word_first(manual: Manual, hits: list[Hit], primary: set[str]) -> list[Hit]:
    """The question's rarest word that names a page or a tab of one says most what it is about ("Commvault" of "a
    read-only user for Commvault"): when the leading page never says it and another candidate does, the pages that
    say it go first. Their scores stay as they were, so the two usually end in a tie that is asked about, not
    answered."""
    subjects = manual.subject_words()
    known = [term for term in primary if term in subjects and _known(manual, term)]
    if not hits or not known:
        return hits
    rarest = max(known, key=lambda term: (_weight(manual, term), term))
    says = [hit for hit in hits if _page_says(manual, manual.by_file[hit.page.file], rarest)]
    if not says or says[0] is hits[0]:
        return hits
    return says + [hit for hit in hits if hit not in says]


def _page_says(manual: Manual, page: int, term: str) -> bool:
    return any(page in fld.postings.get(term, {}) for fld in (manual.title, manual.headings, manual.body))


def _has_body(manual: Manual, chunk: Chunk) -> bool:
    """Merged headings and their repeated titles are not instructions. Read once per passage."""
    known = manual.bodied.get(chunk.id)
    if known is None:
        known = manual.bodied[chunk.id] = _reads_as_body(chunk)
    return known


def _reads_as_body(chunk: Chunk) -> bool:
    lines = passage(chunk.text, 0).splitlines()
    headings = [heading for line in lines if (heading := _any_heading(line.strip())) is not None]
    body = "\n".join(line for line in lines if _any_heading(line.strip()) is None
                     and not any(_same_words(line, heading) for heading in headings))
    return bool(plain_text(body).strip())


def _reached_passages(manual: Manual, page: Page, query: str) -> tuple[str, ...] | None:
    """Exact reached passages in page order; headings alone do not establish a duplicate answer."""
    numbers = manual.chunks_of_page.get(manual.by_file[page.file], ())
    reached = {chunk.id for chunk, _score in passages_on_page(manual, page, query, limit=len(numbers))}
    chunks = [manual.chunks[number] for number in numbers if manual.chunks[number].id in reached]
    body = any(_has_body(manual, chunk) for chunk in chunks)
    return tuple(chunk.text.strip() for chunk in chunks) if body else None


def _supported_coverage(manual: Manual, page: Page, query: str) -> float:
    """Original query-word mass supported by reached passages with actual content.

    A heading gives its own instructions context, but a title or heading without substantive body is no
    answer. Combine reached sections in page order just as the quote does; synthetic joined query guesses
    and the ranking's title bonus add no evidence here.
    """
    primary = manual.tokens(query, joins=False)
    words = {term: _weight(manual, term) for term in primary}
    supported: set[str] = set()
    count = len(manual.chunks_of_page.get(manual.by_file[page.file], ()))
    for chunk, _score_of_chunk in passages_on_page(manual, page, query, limit=count):
        if _has_body(manual, chunk):
            supported.update(manual.passage_terms(chunk))
    matched = set(words) & supported
    literal_joins = (set(manual.tokens(query)) - set(primary)) & supported
    for first, second in zip(primary, primary[1:]):
        if fold(first + second) in literal_joins:
            matched.update((first, second))
    return sum(words[term] for term in matched) / (sum(words.values()) or 1.0)


def _dominant_topic(manual: Manual, query: str, best: Page) -> str | None:
    """A supplied word carrying more information than all other supplied words together.

    Only a topic actually named in the leading page title qualifies. Joined guesses and merely rare unknown
    words cannot invent one. Without this clear topic, preserve the ordinary ambiguity comparison.
    """
    weights = {term: _weight(manual, term) for term in manual.tokens(query, joins=False)}
    total = sum(weights.values())
    return next((term for term, weight in weights.items() if weight > total / 2
                 and manual.by_file[best.file] in manual.title.postings.get(term, {})), None)


def decide(manual: Manual, query: str, *, public_only: bool = False) -> Decision:
    """Search, then the bands: accept, clarify or nothing (see the module's description)."""
    terms = manual.tokens(query)
    if not terms:
        return Decision(band="nothing", reason="no_terms", query=query)
    unknown = tuple(manual.unknown_words(query))
    hits = search(manual, query, public_only=public_only)
    if not hits:
        return Decision(band="nothing", reason="no_match", query=query, unknown=unknown)
    settings = manual.settings
    # joined-pair guesses don't count toward the unknown-word share
    oov = _oov_mass(manual, manual.tokens(query, joins=False))
    ranked: list[Page] = list(dict.fromkeys(hit.page for hit in hits))
    best = hits[0]
    coverage = _coverage(manual, manual.by_file[best.page.file], terms)
    rivals = hits[1:]
    # A second source of identical instructions is not a different answer.
    passages = _reached_passages(manual, best.page, query) if rivals else None
    if passages is not None:
        rivals = [hit for hit in rivals if _reached_passages(manual, hit.page, query) != passages]
    topic = _dominant_topic(manual, query, best.page)
    if topic is not None:
        # A page reached only by the question's incidental words is not another answer to its topic.
        rivals = [hit for hit in rivals if _coverage(manual, manual.by_file[hit.page.file], [topic]) > 0]
    runner = rivals[0] if rivals else None
    gap = 1.0 if runner is None else max(0.0, (best.page_score - runner.page_score) / (best.page_score or 1.0))
    common = {"hits": tuple(hits), "pages": tuple(ranked[: settings.clarify_pages]), "coverage": coverage,
              "oov": oov, "gap": gap, "score": best.score, "unknown": unknown}
    if oov > settings.max_oov_mass:
        return Decision(band="nothing", reason="unknown_subject", query=query, **common)
    if best.score < settings.clarify_score:
        return Decision(band="nothing", reason="below_clarify", query=query, **common)
    if coverage < settings.min_term_coverage:
        return Decision(band="nothing", reason="low_coverage", query=query, **common)
    if best.score < settings.accept_score:
        return Decision(band="clarify", reason="score_band", query=query, **common)
    # A page-level score cannot make an incidental word into an answer. At least half of the supplied
    # question's information must be supported by the passages the composer would actually quote.
    if _supported_coverage(manual, best.page, query) < 0.5:
        return Decision(band="nothing", reason="low_coverage", query=query, **common)
    if gap < settings.accept_gap:
        common["pages"] = tuple([best.page, *(hit.page for hit in rivals)][:settings.clarify_pages])
        return Decision(band="clarify", reason="page_tie", query=query, **common)
    return Decision(band="accept", reason="ok", query=query, **common)


def decide_on_page(manual: Manual, query: str, page: Page) -> Decision:
    """A person's page choice resolves a tie, not missing relevance or confidence.

    Keep global scores: searching only the chosen page would make even an incidental match look like the
    best page. A page outside the ordinary candidate set has no scored supporting passage here.
    """
    found = decide(manual, query, public_only=not manual.settings.cite_internal_pages)
    common = {"oov": found.oov, "unknown": found.unknown}
    if found.oov > manual.settings.max_oov_mass:
        return Decision(band="nothing", reason="unknown_subject", query=query, **common)
    hit = next((one for one in found.hits if one.page == page), None)
    if hit is None:
        return Decision(band="nothing", reason="picked_page_no_passage", query=query, **common)
    coverage = _coverage(manual, manual.by_file[page.file], manual.tokens(query))
    topic = _dominant_topic(manual, query, found.hits[0].page)
    if (coverage < manual.settings.min_term_coverage or _supported_coverage(manual, page, query) < 0.5
            or (topic is not None and _coverage(manual, manual.by_file[page.file], [topic]) == 0)):
        return Decision(band="nothing", reason="low_coverage", query=query, coverage=coverage, **common)
    if hit.score < max(manual.settings.accept_score, manual.settings.clarify_score):
        return Decision(band="nothing", reason="score_band", query=query, score=hit.score, **common)
    return Decision(band="accept", reason="picked_page", query=query, hits=(hit,), pages=(page,),
                    score=hit.score, coverage=coverage, **common)


def passages_on_page(manual: Manual, page: Page, query: str, *, limit: int) -> list[tuple[Chunk, float]]:
    """Passages of one page the question's words reach, best first with scores; unreached passages aren't
    offered."""
    wanted = set(manual.chunks_of_page.get(manual.by_file[page.file], ()))
    scored = _score(manual, manual.chunk_field, manual.tokens(query), restrict=wanted)
    mass = _idf_mass(manual.chunk_field, manual.tokens(query))
    order = sorted((doc for doc in wanted if scored.get(doc, 0.0) > 0), key=lambda doc: (-scored[doc], doc))
    return [(manual.chunks[doc], scored[doc] / mass) for doc in order[:limit]]
