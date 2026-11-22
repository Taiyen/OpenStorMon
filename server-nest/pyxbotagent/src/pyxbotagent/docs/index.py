"""The loaded manual (index + settings, read once per process) and its search fields. A missing setting fails
loudly rather than silently defaulting to zero; a missing/broken index or `enabled: false` leaves the manual
unavailable, and the tool then refuses cleanly."""

from __future__ import annotations

import json
import math
import re
import threading
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any
from urllib.parse import quote

from ..core import schemas
from ..core.period import slipped_word
from .text import _words, fold, links, normalize, passage, tokens

__all__ = [
    "DATA_DIR", "INDEX_FILE", "CONFIG_FILE", "ManualUnavailable", "Settings", "Page", "Chunk", "Field", "Manual",
    "load_manual", "manual", "reset_cache",
]

DATA_DIR = Path(__file__).resolve().parents[3] / "data"
INDEX_FILE = DATA_DIR / "docs-index.json"
CONFIG_FILE = DATA_DIR / "docs-config.json"
INDEX_REF = "docs-index#/$defs/DocsIndex"
CONFIG_REF = "docs-index#/$defs/DocsConfig"


class ManualUnavailable(Exception):
    """The manual can't be searched here (`why`: missing / off / broken)."""

    def __init__(self, why: str, message: str) -> None:
        super().__init__(message)
        self.why = why
        self.message = message


def _number(tree: dict[str, Any], path: str) -> float:
    node: Any = tree
    for part in path.split("."):
        if not isinstance(node, dict) or part not in node:
            raise ManualUnavailable("broken", f"the manual's settings lack {path}")
        node = node[part]
    if isinstance(node, bool) or not isinstance(node, (int, float)):
        raise ManualUnavailable("broken", f"the manual's setting {path} is not a number")
    return float(node)


@dataclass(frozen=True)
class Settings:
    """The thresholds and weights of the search, as docs-config.json states them."""

    stopwords: frozenset[str]
    k1: float
    b: float
    title_boost: float
    headings_boost: float
    body_boost: float
    page_candidates: int
    chunk_k: int
    page_score_weight: float
    quote_words: int
    #: A passage of the answer's page joins the quote when it scores this share of the best passage's own score.
    section_share: float
    #: The most words the passages of one answer quote together; the best passage is always quoted.
    answer_words: int
    accept_score: float
    accept_gap: float
    max_oov_mass: float
    min_term_coverage: float
    clarify_score: float
    clarify_pages: int
    images_enabled: bool
    image_weight: float
    image_url_prefix: str
    images_in_answer: bool
    max_images: int
    #: Whether in-house pages (not published on the docs site) may be cited (retrieval.cite_internal_pages).
    cite_internal_pages: bool = False
    #: Abbreviations the manual writes and what they stand for (tokenizer.abbreviations), as (pattern, words).
    abbreviations: tuple[tuple[re.Pattern[str], str], ...] = ()
    #: A passage of steps is what an answer is built around when it scores this share of the best summary section
    #: (retrieval.summary_weight); 0 leaves the best passage as it scored.
    summary_weight: float = 0.0

    def spelled_out(self, text: str, *, once: bool = False) -> str:
        """The text with each abbreviation followed by the words it stands for ("CLI" -> "CLI command line"), so
        either spelling finds the other. `once` (a question) adds each abbreviation's words once at the end, so a
        question repeating it costs no more than the question; the manual is read once, every abbreviation spelled."""
        if once:
            said = [words for pattern, words in self.abbreviations if pattern.search(text)]
            return " ".join([text, *said]) if said else text
        for pattern, words in self.abbreviations:
            text = pattern.sub(lambda found, words=words: f"{found.group(0)} {words}", text)
        return text

    @classmethod
    def from_config(cls, config: dict[str, Any]) -> "Settings":
        images = config.get("images") if isinstance(config.get("images"), dict) else {}
        images_enabled = bool(images.get("enabled", False))
        stopwords = config.get("tokenizer", {}).get("stopwords")
        if not isinstance(stopwords, list):
            raise ManualUnavailable("broken", "the manual's settings lack tokenizer.stopwords")
        prefix = str(images.get("url_prefix") or "")
        if images_enabled and not prefix:
            raise ManualUnavailable("broken", "the manual's settings lack images.url_prefix")
        return cls(
            stopwords=frozenset(str(word) for word in stopwords),
            k1=_number(config, "retrieval.bm25.k1"),
            b=_number(config, "retrieval.bm25.b"),
            title_boost=_number(config, "retrieval.field_boosts.title"),
            headings_boost=_number(config, "retrieval.field_boosts.headings"),
            body_boost=_number(config, "retrieval.field_boosts.body"),
            page_candidates=int(_number(config, "retrieval.page_candidates")),
            chunk_k=int(_number(config, "retrieval.chunk_k")),
            page_score_weight=_number(config, "retrieval.page_score_weight"),
            quote_words=int(_number(config, "retrieval.quote_words")),
            section_share=_number(config, "retrieval.section_share"),
            answer_words=int(_number(config, "retrieval.answer_words")),
            accept_score=_number(config, "bands.accept_score"),
            accept_gap=_number(config, "bands.accept_gap"),
            max_oov_mass=_number(config, "bands.max_oov_mass"),
            min_term_coverage=_number(config, "bands.min_term_coverage"),
            clarify_score=_number(config, "bands.clarify_score"),
            clarify_pages=int(_number(config, "bands.clarify_pages")),
            images_enabled=images_enabled,
            image_weight=_number(config, "images.image_weight") if images_enabled else 0.0,
            image_url_prefix=prefix,
            images_in_answer=images_enabled and bool(images.get("show_in_answer", False)),
            max_images=int(_number(config, "images.max_in_answer")) if images_enabled else 0,
            cite_internal_pages=bool((config.get("retrieval") or {}).get("cite_internal_pages", False)),
            summary_weight=float((config.get("retrieval") or {}).get("summary_weight") or 0.0),
            abbreviations=tuple((re.compile(rf"(?<![\w&]){re.escape(str(short))}(?![\w&])", re.IGNORECASE), str(words))
                                for short, words in (config.get("tokenizer", {}).get("abbreviations") or {}).items()),
        )


HEADING_STEP = " ▸ "
#: A word named by the titles or tabs of at most this many pages names a subject (Manual.subject_words).
SUBJECT_PAGES = 2
#: The most new words of one question read as a typo of a manual word (each costs a pass over the manual's words).
TYPO_READS = 30
#: The most question words whose typo reading is remembered; the memory starts over past it.
READ_AS_LIMIT = 50_000
#: Between a page's title and its tab where a person reads the source of an answer.
TAB_STEP = "›"


def section_of(chunk: "Chunk") -> str | None:
    """The page section a passage belongs to (its first heading under the title, a split's "(1/2)" left out); None for
    the page's own top passage."""
    steps = re.sub(r" \(\d+/\d+\)$", "", chunk.heading_path).split(HEADING_STEP)
    return steps[1] if len(steps) > 1 else None


@dataclass(frozen=True)
class Page:
    file: str
    title: str
    #: None = written in-house and not published; the citation says so.
    url: str | None
    internal: bool
    category: str
    aliases: tuple[str, ...]
    #: The page's sections the site shows as tabs, one at a time, as (heading, anchor): url#anchor opens the tab.
    tabs: tuple[tuple[str, str], ...] = ()

    @property
    def citation(self) -> str:
        """The one source line an answer may carry, built here and never by a model."""
        if self.url:
            return f"Source: [{self.title}]({self.url})"
        return f"Source: **{self.title}** — XorMon documentation (written in-house)"

    def to_json(self) -> dict[str, Any]:
        return {"file": self.file, "title": self.title, "url": self.url}


@dataclass(frozen=True)
class Chunk:
    id: str
    page: str
    heading: str
    heading_path: str
    words: int
    text: str
    search_text: str
    #: Local picture files under the manual's pics/ directory, in the passage's order.
    images: tuple[str, ...]
    #: Each picture's caption as the passage writes it, in the same order ("" when it has none).
    captions: tuple[str, ...]


def _captions(text: str, images: tuple[str, ...]) -> tuple[str, ...]:
    """Each picture's caption: text of the first link in the passage pointing at that file."""
    found: dict[str, str] = {}
    for link in links(text):
        for image in images:
            if image not in found and (link.url == image or link.url.endswith("/" + image)):
                found[image] = link.caption.strip()
                break
    return tuple(found.get(image, "") for image in images)


@dataclass
class Field:
    """One BM25 field: postings (term -> document -> count), idf and document lengths."""

    postings: dict[str, dict[int, int]] = field(default_factory=dict)
    idf: dict[str, float] = field(default_factory=dict)
    lengths: list[int] = field(default_factory=list)
    avg_len: float = 1.0

    @classmethod
    def of(cls, docs: list[list[str]]) -> "Field":
        built = cls()
        total = len(docs) or 1
        frequency: dict[str, int] = {}
        for number, doc in enumerate(docs):
            built.lengths.append(len(doc))
            counts: dict[str, int] = {}
            for term in doc:
                counts[term] = counts.get(term, 0) + 1
            for term, count in counts.items():
                built.postings.setdefault(term, {})[number] = count
                frequency[term] = frequency.get(term, 0) + 1
        built.avg_len = (sum(built.lengths) / total) or 1.0
        built.idf = {term: math.log(1.0 + (total - count + 0.5) / (count + 0.5)) for term, count in frequency.items()}
        return built


@dataclass
class Manual:
    """The loaded manual: pages, chunks and the fields the two-stage search scores."""

    pages: list[Page]
    chunks: list[Chunk]
    settings: Settings
    version: str
    by_file: dict[str, int]
    chunks_of_page: dict[int, list[int]]
    title: Field
    headings: Field
    body: Field
    chunk_field: Field
    #: Picture captions scored as a field apart from prose, so pages that show but don't name a thing still match.
    image_field: Field
    page_image_field: Field
    #: The idf of a term seen on exactly one page: the weight an unknown word takes.
    max_idf: float
    #: Every word the manual uses; the closed list a misspelled question word is corrected against.
    words: frozenset[str] = frozenset()
    #: Each passage's place on its page (0 = the first), by chunk id.
    place: dict[str, int] = field(default_factory=dict)
    _read_as: dict[str, str] = field(default_factory=dict, repr=False)
    #: Each passage's own words as quoted, by chunk id: read once, never through the typo reading meant for questions.
    _passage_terms: dict[str, frozenset[str]] = field(default_factory=dict, repr=False)
    #: Whether a passage has instructions under its headings, by chunk id (search._has_body, read once).
    bodied: dict[str, bool] = field(default_factory=dict, repr=False)
    _subjects: frozenset[str] | None = field(default=None, repr=False)

    def subject_words(self) -> frozenset[str]:
        """The words that name what one or two pages are about (their titles and tabs as written): products and
        technologies ("Commvault", "PowerStore"). A rare word no title names ("own", "upload") is rare by chance, and
        a word many titles share ("Microsoft", "VMware", "Storage") names no one page."""
        if self._subjects is None:
            pages_naming: dict[str, int] = {}
            for page in self.pages:
                said = " ".join([page.title, *(tab for tab, _anchor in page.tabs)])
                for term in set(tokens(said, self.settings.stopwords, joins=False)):
                    pages_naming[term] = pages_naming.get(term, 0) + 1
            self._subjects = frozenset(term for term, count in pages_naming.items() if count <= SUBJECT_PAGES)
        return self._subjects

    def passage_terms(self, chunk: Chunk) -> frozenset[str]:
        """The terms of a passage as it is quoted (joined pairs left out)."""
        terms = self._passage_terms.get(chunk.id)
        if terms is None:
            terms = self._passage_terms[chunk.id] = frozenset(
                tokens(self.settings.spelled_out(passage(chunk.text, 0)), self.settings.stopwords, joins=False))
        return terms

    def tokens(self, text: str, *, joins: bool = True) -> list[str]:
        """The terms of a question; an unknown word is corrected to the one manual word it's a typo of, else left
        as written."""
        return tokens(self.read_words(self.settings.spelled_out(text, once=True)), self.settings.stopwords, joins=joins)

    def knows(self, term: str) -> bool:
        """Whether the manual uses a (folded) term anywhere a search looks."""
        return term in self.body.postings or term in self.title.postings or term in self.chunk_field.postings

    def unknown_words(self, text: str) -> list[str]:
        """The words of a question the manual never uses, even read as a typo of one of its words; in the order
        said, each once."""
        stopwords = self.settings.stopwords
        out: list[str] = []
        tries = [TYPO_READS]
        for word in _words(normalize(text)):
            if len(word) < 2 or word in stopwords or word in out:
                continue
            term = fold(self._read_as_manual(word, tries))
            if len(term) >= 2 and term not in stopwords and not self.knows(term):
                out.append(word)
        return out

    def read_words(self, text: str) -> str:
        said = _words(normalize(text))
        tries = [TYPO_READS]  # each new unknown word costs a pass over the manual's words: a question gets a few
        return " ".join(self._read_as_manual(word, tries) for word in said)

    def _read_as_manual(self, word: str, tries: list[int]) -> str:
        """The manual word a question's word is a typo of, else the word as said. `tries` is what is left of the
        question's share of typo readings (TYPO_READS)."""
        known = self._read_as.get(word)  # one read: another thread may start the memory over in between
        if known is not None:
            return known
        if not word.isalpha() or word in self.settings.stopwords or self.knows(fold(word)):
            return word
        if tries[0] <= 0:
            read = word  # past the question's share: read as written, and remembered so, not tried again
        else:
            tries[0] -= 1
            fits = {one for one in self.words if abs(len(one) - len(word)) <= 1 and slipped_word(word, one)}
            read = min(fits) if len({fold(one) for one in fits}) == 1 else word
        if len(self._read_as) >= READ_AS_LIMIT:  # every new word a person types lands here: keep it bounded
            self._read_as.clear()
        self._read_as[word] = read
        return read

    def citable(self, page: "Page") -> bool:
        """Whether the chat may cite a page: any published page, or an in-house one only if settings allow it."""
        return not page.internal or self.settings.cite_internal_pages

    def page_of(self, chunk: Chunk) -> Page:
        return self.pages[self.by_file[chunk.page]]

    def tab_of(self, chunk: Chunk) -> str | None:
        """The tab a passage stands in when the site shows its section as one, else None."""
        section = section_of(chunk)
        return section if section in dict(self.page_of(chunk).tabs) else None

    def url_of(self, chunk: Chunk) -> str | None:
        """The address a passage is cited by: its page's, opening the passage's tab when the site shows the section
        as one (install-backup.php#Veeam); None for an in-house page."""
        page = self.page_of(chunk)
        anchor = dict(page.tabs).get(section_of(chunk))
        return f"{page.url}#{anchor}" if page.url and anchor else page.url

    def citation_of(self, chunk: Chunk) -> str:
        """The one source line for a passage, built here and never by a model: the page, and its tab when the
        passage stands in one ("Install Backup › Veeam ONE")."""
        page = self.page_of(chunk)
        url = self.url_of(chunk)
        tab = self.tab_of(chunk)
        name = f"{page.title} {TAB_STEP} {tab}" if tab else page.title
        return f"Source: [{name}]({url})" if url else page.citation

    def image_captions(self, chunk: Chunk) -> list[str]:
        """Each of image_paths' pictures' caption in the passage, in the same order ("" where it has none)."""
        return list(chunk.captions[: len(self.image_paths(chunk))])

    def image_paths(self, chunk: Chunk) -> list[str]:
        """Relative picture addresses for this passage (work on any host, no internet needed); empty if images are
        off."""
        if not self.settings.images_in_answer:
            return []
        prefix = self.settings.image_url_prefix.rstrip("/")
        chosen = chunk.images[: self.settings.max_images] if self.settings.max_images > 0 else chunk.images
        return [f"{prefix}/{quote(image.lstrip('/'), safe='/')}" for image in chosen]

    @classmethod
    def from_documents(cls, index: dict[str, Any], config: dict[str, Any]) -> "Manual":
        settings = Settings.from_config(config)
        pages = [Page(file=one["file"], title=one["title"] or one["file"], url=one["url"] or None,
                      internal=bool(one["internal"]), category=one["category"], aliases=tuple(one["aliases"]),
                      tabs=tuple((tab["heading"], tab["anchor"]) for tab in one.get("tabs") or ()))
                 for one in index["pages"]]
        chunks = []
        for one in index["chunks"]:
            images = tuple(one["images"])
            chunks.append(Chunk(id=one["id"], page=one["page"], heading=one["heading"],
                                heading_path=one["heading_path"], words=int(one["words"]), text=one["text"],
                                search_text=one["search_text"] or one["text"], images=images,
                                captions=_captions(one["text"], images)))
        by_file = {page.file: number for number, page in enumerate(pages)}

        def words(text: str) -> list[str]:
            return tokens(settings.spelled_out(text), settings.stopwords)

        chunks_of_page: dict[int, list[int]] = {}
        body_docs: list[list[str]] = [[] for _ in pages]
        page_image_docs: list[list[str]] = [[] for _ in pages]
        chunk_docs: list[list[str]] = []
        image_docs: list[list[str]] = []
        for number, chunk in enumerate(chunks):
            chunk_docs.append(words(f"{chunk.heading_path} {chunk.heading} {chunk.search_text}"))
            image_docs.append(words(" ".join(caption for caption in chunk.captions if caption)))
            page = by_file.get(chunk.page)
            if page is None:
                continue
            chunks_of_page.setdefault(page, []).append(number)
            body_docs[page] += words(chunk.search_text)
            page_image_docs[page] += image_docs[-1]
        title_docs = [words(f"{page.title} {' '.join(page.aliases)} {page.category}") for page in pages]
        heading_docs = [words(" ".join(chunks[one].heading_path for one in chunks_of_page.get(number, ())))
                        for number in range(len(pages))]
        version = (f"{index['version']}+{index['source_generated'] or 'undated'}"
                   f"+{str(index['source_sha256'])[:12]}")
        place = {chunks[one].id: at for numbers in chunks_of_page.values() for at, one in enumerate(numbers)}
        texts = ([f"{page.title} {' '.join(page.aliases)}" for page in pages]
                 + [f"{chunk.heading_path} {chunk.heading} {chunk.search_text}" for chunk in chunks])
        written = {word for text in texts for word in _words(normalize(text)) if word.isalpha() and len(word) >= 3}
        return cls(pages=pages, chunks=chunks, settings=settings, version=version, by_file=by_file,
                   chunks_of_page=chunks_of_page, title=Field.of(title_docs), headings=Field.of(heading_docs),
                   body=Field.of(body_docs), chunk_field=Field.of(chunk_docs), image_field=Field.of(image_docs),
                   page_image_field=Field.of(page_image_docs),
                   max_idf=math.log(1.0 + (len(pages) - 1 + 0.5) / 1.5), words=frozenset(written), place=place)


def _read(path: Path, what: str) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        raise ManualUnavailable("missing", f"the {what} is not installed ({path.name})") from None
    except (OSError, ValueError) as exc:
        raise ManualUnavailable("broken", f"the {what} cannot be read ({path.name}: {exc})") from None


def load_manual(index_path: Path | str | None = None, config_path: Path | str | None = None) -> Manual:
    """Read and check the settings and the index. The settings name the index file (`artifact`, next to them)
    unless `index_path` is given."""
    config_file = Path(config_path) if config_path is not None else CONFIG_FILE
    config = _read(config_file, "manual's settings file")
    problems = schemas.errors(config, CONFIG_REF)
    if problems:
        raise ManualUnavailable("broken", f"the manual's settings do not match their schema: {problems[0]}")
    if not config.get("enabled"):
        raise ManualUnavailable("off", "looking things up in the manual is switched off on this install")
    index_file = Path(index_path) if index_path is not None else config_file.parent / str(config["artifact"])
    index = _read(index_file, "manual's index")
    problems = schemas.errors(index, INDEX_REF, limit=3)
    if problems:
        raise ManualUnavailable("broken", f"the manual's index does not match its schema: {problems[0]}")
    return Manual.from_documents(index, config)


_LOCK = threading.Lock()
_CACHE: dict[tuple[str, str], Manual | ManualUnavailable] = {}


def manual(index_path: Path | str | None = None, config_path: Path | str | None = None) -> Manual:
    """The manual for this process, loaded once and cached (including a raised ManualUnavailable, so failure isn't
    retried every time)."""
    key = (str(index_path or ""), str(config_path or CONFIG_FILE))
    with _LOCK:
        held = _CACHE.get(key)
        if held is None:
            try:
                held = load_manual(index_path, config_path)
            except ManualUnavailable as exc:
                held = exc
            _CACHE[key] = held
    if isinstance(held, ManualUnavailable):
        raise held
    return held


def reset_cache() -> None:
    """Forget the manual read so far; the next search reads the files again (after a rebuild, and in tests)."""
    with _LOCK:
        _CACHE.clear()
