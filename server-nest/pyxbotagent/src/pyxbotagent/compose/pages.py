"""The names an answer's blocks say in words (a title, a sentence, a text, a question), each beside the page NG gave
the object it names, so the client draws them as links into NG's UI the way it draws a table's names. Only NG's own
pages are used (compose.links: the page NG gave, compose.display.object_path); none is ever put together from a
platform and a kind.

The words stay exactly as written: the model's history, the answer checks, the translation, the MCP tools and every
text view read them unchanged, and a block naming no such object carries nothing new. A name is linked only where it
stands whole: never inside a longer name, a longer token ("esxi-01" in "esxi-01.lab.local") or the person's own
quoted words (in the quotes of any language the answer is said in), and never when it names several objects of which
the block is about none in particular. The client finds the names in the words by the same rule (ui-react
.../agent/markdownText.tsx, nameStretches), longest first, so a longer name sent unlinked beside them ("SIM -
compellent - 2") keeps a shorter one inside it from being linked. Names and words are read with their spaces as one
(one_name, one_spaced), so a name NG wrote with two spaces still holds a shorter one."""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any, Iterable, Iterator, Mapping, Sequence

from ..core.errors import Refusal
from .display import object_path
from .links import in_app_path, path_given

#: The most names one block links, and the most it sends unlinked beside them; the rest stay plain words.
MOST_LINKS = 50
MOST_HELD = 50
#: Names longer than this are never looked for (message.json NameLink.text).
LONGEST_NAME = 300
#: What joins a name to more of a longer token: "esxi-01" of "esxi-01.lab.local", "vol1" of "vol1/qtree".
JOINERS = frozenset("-._/:@\\+#")
#: Between two parts of one name, as NG names a second object of a name: "SIM - compellent - 2".
DASH = " - "
#: A quote that opens the person's own words, and the quotes that close it, in the languages an answer is said in:
#: "…" “…” „…“ „…” ‚…‘ ‚…’ ‘…’ «…» »…« ‹…› ›…‹ 「…」 『…』 (the client's QUOTES are the same).
QUOTES: dict[str, str] = {'"': '"”', "“": '”"', "„": '“”"', "‚": "‘’", "‘": "’", "«": "»", "»": "«", "‹": "›",
                          "›": "‹", "「": "」", "『": "』"}
#: A name holding one of these is never looked for: the client reads them as marks of the words around it.
_MARKS = frozenset("*`\n" + "".join(QUOTES) + "".join(QUOTES.values()))
#: Where a text and a question keep the words they show besides their title and sentence.
_WORDS_OF = {"text": "markdown", "question": "question"}
#: Spaces read as one: in a name every run of them (and a line break), in the words every run within a line.
_NAME_SPACES = re.compile(r"[ \t\r\n\f\v]+")
_LINE_SPACES = re.compile(r"[ \t\r\f\v]+")


@dataclass(frozen=True)
class Named:
    """A name the conversation holds, the object it names and that object's page (None: NG gave none)."""

    text: str
    item_id: str | None
    link: str | None
    #: The thread's ref of the object, or of the object it is above (a parent, a container).
    ref: str | None = None
    #: True for a parent or a container of the object `ref` names.
    above: bool = False


#: A path inside NG's UI, or None (compose.links.in_app_path: the one rule for every link the chat sends).
in_app = in_app_path


def one_name(name: Any) -> str:
    """A name as the words say it: its spaces (and any line break) as one, none at its ends ("app01  backup " is
    "app01 backup"); the client reads a name of `links` the same way."""
    return _NAME_SPACES.sub(" ", name).strip(" ") if isinstance(name, str) else ""


def one_spaced(words: str) -> str:
    """The words with every run of spaces within a line as one space; a line break stays."""
    return _LINE_SPACES.sub(" ", words)


def pages_known(env: Any) -> tuple[Named, ...]:
    """The objects the conversation holds and what is above each, by name, with the page NG gave each one."""
    try:
        objects = env.store.list_object_refs(env.ctx)
    except Refusal:
        return ()
    names = env.names
    named: list[Named] = []
    for obj in objects:
        named.append(Named(one_name(obj.name), obj.item_id, in_app(object_path(obj, names)), obj.ref))
        for above in [obj.parent, *(obj.containers or [])]:
            if above is not None and above.name:
                page = names.path_of(above.item_id) or path_given(above.item_id)
                named.append(Named(one_name(above.name), above.item_id, in_app(page), obj.ref, above=True))
    return tuple(named)


def keep_pages(env: Any, composed: Any) -> Any:
    """Every part of the answer keeps the conversation's objects and their pages as composing knew them; they stay
    with the part when the answer is joined with another (agent.runner). Returns the answer."""
    known: tuple[Named, ...] | None = None
    for part in composed.parts:
        if part.pages is None:
            known = pages_known(env) if known is None else known
            part.pages = known
    return composed


def with_name_links(message: dict[str, Any], composed: Any, known: Iterable[str] = ()) -> dict[str, Any]:
    """The message with `links` in the config of each block whose words (words_of) name an object with a page: the
    objects the block's own claims are about (and what is above them) and those the answer's blocks show with their
    page. `known` names the conversation's other things: never linked, only kept from holding a shorter name."""
    blocks = [one for one in message.get("blocks") or [] if isinstance(one, dict)]
    parts = {part.claim.get("id"): part for part in composed.parts if isinstance(part.claim, dict)}
    book = list(dict.fromkeys(one for part in composed.parts for one in (part.pages or ())))
    shown = list(dict.fromkeys(shown_names(blocks)))
    plain = [*known, *composed.known, *(one.text for one in book)]
    for block in blocks:
        words = words_of(block) if block.get("state", "ready") == "ready" else None
        if words is None:
            continue
        links = name_links(words, _choices(book, shown, _own_refs(block, parts)), plain)
        if links:
            block["config"]["links"] = links
    return message


def words_of(block: Mapping[str, Any]) -> str | None:
    """What a person reads of the block in words, a line each: its title, its sentence (drawn beside a distribution,
    and whenever the block itself cannot be drawn) and the words of a text or a question. None for a block with no
    config, and for a passage of the manual (said as the manual has it)."""
    config = block.get("config")
    if not isinstance(config, dict) or config.get("citations"):
        return None
    field = _WORDS_OF.get(str(block.get("type")))
    said = [block.get("title"), block.get("fallback_text"), config.get(field) if field else None]
    said = [one for one in said if isinstance(one, str) and one.strip()]
    return "\n".join(said) if said else None


def shown_names(blocks: Sequence[Mapping[str, Any]]) -> Iterator[Named]:
    """Every object the answer's blocks name beside its item id (a subject, a cell, a node), with its page."""
    for block in blocks:
        for one in _dicts(block.get("config")):
            item_id = one.get("item_id")
            name = one.get("label") if isinstance(one.get("label"), str) else one.get("text")
            if isinstance(item_id, str) and item_id.strip() and isinstance(name, str) and name.strip():
                yield Named(one_name(name), item_id, in_app(one.get("link")))


def _dicts(value: Any) -> Iterator[dict[str, Any]]:
    if isinstance(value, dict):
        yield value
        for one in value.values():
            yield from _dicts(one)
    elif isinstance(value, list):
        for one in value:
            yield from _dicts(one)


def _own_refs(block: Mapping[str, Any], parts: Mapping[Any, Any]) -> set[str]:
    """The objects the block's claims are about: their subjects and what they answer."""
    refs: set[str] = set()
    for claim_id in block.get("claim_ids") or []:
        part = parts.get(claim_id)
        if part is None:
            continue
        subject = part.claim.get("subject") if isinstance(part.claim.get("subject"), dict) else {}
        refs.update(one for one in subject.get("object_refs") or [] if isinstance(one, str))
        refs.update(one for one in part.covers or [] if isinstance(one, str))
    return refs


def _choices(book: Sequence[Named], shown: Sequence[Named],
             own: set[str]) -> dict[str, tuple[str | None, str | None]]:
    """name -> (item id, page) of what it names here; (None, None) for a name of several objects, none of them the
    block's own. Only the block's own objects (and what is above them) and the shown ones are named at all."""
    mine = {one.item_id for one in book if one.ref in own and one.item_id}
    page_of: dict[str, str] = {}
    for one in [*shown, *book]:
        if one.item_id and one.link:
            page_of.setdefault(one.item_id, one.link)
    held: dict[str, list[Named]] = {}
    for one in [*book, *shown]:
        held.setdefault(one.text, []).append(one)
    choices: dict[str, tuple[str | None, str | None]] = {}
    for name, named in held.items():
        if not any(one.ref is None or one.ref in own for one in named):
            continue  # only another thing the conversation holds: it keeps its name from being linked, no more
        ids = list(dict.fromkeys(one.item_id for one in named))
        if len(ids) > 1:
            ids = [one for one in ids if one in mine]
        choices[name] = (ids[0], page_of.get(ids[0])) if len(ids) == 1 and ids[0] else (None, None)
    return choices


def name_links(words: str, choices: Mapping[str, tuple[str | None, str | None]],
               known: Iterable[str] = ()) -> list[dict[str, Any]]:
    """The names the words say with a page ({text, item_id, link}, in the order they first stand), then the longer
    names around or across them sent unlinked (link None), so the client finds each where it is found here. Names and
    words are read with their spaces as one (one_name, one_spaced)."""
    pages: dict[str, tuple[str | None, str | None]] = {}
    for name, one in choices.items():
        pages.setdefault(one_name(name), (one[0], in_app(one[1])))
    looked = {name for name in [*pages, *(one_name(one) for one in known)] if _looked_for(name)}
    words = one_spaced(words)
    taken = claimed(words, looked)
    linked = list(dict.fromkeys(name for _start, _end, name in taken if (pages.get(name) or (None, None))[1]))
    linked = linked[:MOST_LINKS]
    if not linked:
        return []
    kept = set(linked)
    while True:
        spots = [(at, at + len(name)) for name in kept for at in _finds(words, name)]
        more = {name for start, end, name in taken if name not in kept and _crosses(start, end, spots)}
        if not more:
            break
        kept |= more
    held = [name for name in dict.fromkeys(name for _start, _end, name in taken) if name in kept and name not in linked]
    if len(held) > MOST_HELD:
        return []  # too many names around them to send: none is linked rather than one wrongly
    return ([{"text": name, "item_id": pages[name][0], "link": pages[name][1]} for name in linked]
            + [{"text": name, "item_id": None, "link": None} for name in held])


def _looked_for(name: Any) -> bool:
    """A name worth finding in words: a word or more with a letter in it, nothing the client reads as a mark."""
    return (isinstance(name, str) and 2 <= len(name) <= LONGEST_NAME and name == name.strip()
            and any(char.isalpha() for char in name) and not any(char in _MARKS for char in name))


def claimed(words: str, names: Iterable[str]) -> list[tuple[int, int, str]]:
    """Where each name stands whole in the words (whole_at), longest first: a stretch a longer name took is not
    another's. Sorted by where they stand."""
    quoted = quoted_stretches(words)
    taken: list[tuple[int, int, str]] = []
    for name in sorted(set(names), key=lambda one: (-len(one), one)):
        for at in _finds(words, name):
            end = at + len(name)
            if whole_at(words, at, end) and not _crosses(at, end, quoted) and not _crosses(at, end, taken):
                taken.append((at, end, name))
    return sorted(taken)


def whole_at(words: str, start: int, end: int) -> bool:
    """True when words[start:end] is all of a name where it stands, not a piece of a longer word, token or name."""
    before = words[start - 1] if start > 0 else ""
    after = words[end] if end < len(words) else ""
    if _word(before) or _word(after):
        return False
    if (before in JOINERS and start > 1 and _word(words[start - 2])) or \
            (after in JOINERS and end + 1 < len(words) and _word(words[end + 1])):
        return False
    if words.startswith(DASH, end) and _word(words[end + len(DASH):end + len(DASH) + 1]):
        return False  # "SIM - compellent" of "SIM - compellent - 2"
    return not (start > len(DASH) and words[start - len(DASH):start] == DASH and _word(words[start - len(DASH) - 1]))


def quoted_stretches(words: str) -> list[tuple[int, int, str]]:
    """The stretches between quotes (QUOTES: each opening quote is closed only by its own), line by line: the person's
    own words said back, never an object's name. A quote left open quotes the rest of its line."""
    stretches: list[tuple[int, int, str]] = []
    opened: tuple[int, str] | None = None
    for at, char in enumerate(words):
        if char == "\n":
            if opened is not None:
                stretches.append((opened[0], at, ""))
            opened = None
        elif opened is None:
            if char in QUOTES:
                opened = (at, QUOTES[char])
        elif char in opened[1]:
            stretches.append((opened[0], at + 1, ""))
            opened = None
    if opened is not None:
        stretches.append((opened[0], len(words), ""))
    return stretches


def _word(char: str) -> bool:
    return bool(char) and (char.isalnum() or char == "_")


def _finds(words: str, name: str) -> Iterator[int]:
    at = words.find(name)
    while at >= 0:
        yield at
        at = words.find(name, at + 1)


def _crosses(start: int, end: int, stretches: Iterable[tuple[int, int, Any] | tuple[int, int]]) -> bool:
    return any(start < one[1] and one[0] < end for one in stretches)


__all__ = ["DASH", "JOINERS", "LONGEST_NAME", "MOST_HELD", "MOST_LINKS", "QUOTES", "Named", "claimed", "in_app",
           "keep_pages", "name_links", "one_name", "one_spaced", "pages_known", "quoted_stretches", "shown_names",
           "whole_at", "with_name_links", "words_of"]
