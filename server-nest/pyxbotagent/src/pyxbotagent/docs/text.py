"""The manual's tokenizer and markdown helpers. Everything here walks the text character by character (no regex),
and the same tokenizer runs over the manual and the question, so a word only has to be spelled the same on both
sides, not correctly. A picture link keeps its caption and drops the address, which goes nowhere on an install with
no route to the internet."""

from __future__ import annotations

import re
import textwrap
import unicodedata
from dataclasses import dataclass
from functools import lru_cache
from typing import Callable, Iterable

__all__ = [
    "Link", "fold", "heading_of", "is_fence", "is_picture_link", "links", "normalize", "passage", "plain_text",
    "search_text", "tokens", "without_picture_links", "word_count", "PICTURE_EXTENSIONS", "REST_ON_PAGE", "REST_WORDS",
]

#: File endings of a picture link in the manual.
PICTURE_EXTENSIONS = (".jpg", ".jpeg", ".png", ".gif", ".webp")

_LOWER = frozenset("abcdefghijklmnopqrstuvwxyz")
_WORD_CHARS = frozenset("abcdefghijklmnopqrstuvwxyz0123456789")

#: Suffix folding rules, in order (plain -s before -es, so "sample rate" stays findable); each exists because some
#: page spelled a word two ways.
_SUFFIXES: tuple[tuple[str, str, int], ...] = (
    ("sses", "ss", 3), ("ches", "ch", 3), ("shes", "sh", 3), ("xes", "x", 2),
    ("zes", "z", 2), ("ies", "y", 2),
    ("s", "", 3),
    ("ing", "", 4), ("edly", "", 4), ("ed", "", 4), ("ly", "", 4),
    ("ion", "", 5), ("ation", "ate", 4),
    ("e", "", 4),
)


def _is_word_char(ch: str) -> bool:
    """A letter, a digit or an underscore in any script: what counts as part of a word at a word's edge."""
    return ch.isalnum() or ch == "_"


def _join_letter_hyphens(text: str) -> str:
    """"e-mail" -> "email": joins a single leading letter, a hyphen, and 2+ letters; left to right, non-overlapping."""
    parts: list[str] = []
    at, n = 0, len(text)
    i = text.find("-")
    while i != -1:
        if (i >= 1 and i - 1 >= at and text[i - 1] in _LOWER and (i == 1 or not _is_word_char(text[i - 2]))
                and i + 2 < n and text[i + 1] in _LOWER and text[i + 2] in _LOWER):
            j = i + 1
            while j < n and text[j] in _LOWER:
                j += 1
            parts.append(text[at:i])
            parts.append(text[i + 1:j])
            at = j
            i = text.find("-", j)
            continue
        i = text.find("-", i + 1)
    parts.append(text[at:])
    return "".join(parts)


def normalize(text: str) -> str:
    """Lower-cased, accents folded away (a stray accent is not a different word), letter-hyphens joined."""
    text = text or ""
    if text.isascii():
        plain = text.lower()
    else:
        folded = unicodedata.normalize("NFKD", text)
        plain = "".join(ch for ch in folded if not unicodedata.combining(ch)).lower()
    return _join_letter_hyphens(plain) if "-" in plain else plain


#: Every byte that is not a-z or 0-9 becomes a space; a character outside ASCII is never part of a word.
_SPACES = bytes(byte if chr(byte) in _WORD_CHARS else 0x20 for byte in range(256))


def _words(text: str) -> list[str]:
    """The runs of a-z and 0-9 in already normalized text."""
    return text.encode("ascii", "replace").translate(_SPACES).decode("ascii").split()


@lru_cache(maxsize=65536)
def fold(word: str) -> str:
    """Folds word tails to a fixpoint (up to 3 rounds), since one round alone is inconsistent ("samples"->"sample"
    but "sample"->"sampl")."""
    for _ in range(3):
        if word.endswith("ss"):
            return word
        folded = word
        for suffix, replacement, min_left in _SUFFIXES:
            if word.endswith(suffix) and len(word) - len(suffix) >= min_left:
                folded = word[: -len(suffix)] + replacement
                break
        if folded == word:
            return word
        word = folded
    return word


def tokens(text: str, stopwords: frozenset[str] = frozenset(), *, joins: bool = True) -> list[str]:
    """Terms of a text: folded words minus stopwords/single letters, plus joined neighbour pairs taken before that
    drop (so "ibm i" survives)."""
    words = [fold(word) for word in _words(normalize(text))]
    out = [word for word in words if len(word) >= 2 and word not in stopwords]
    if joins:
        out += [fold(first + second) for first, second in zip(words, words[1:])
                if len(first) + len(second) >= 4 and not (first in stopwords and second in stopwords)]
    return out


def word_count(text: str) -> int:
    return len(text.split())


def is_fence(line: str) -> bool:
    """A line that opens or closes a code block, also one that opens it in a list item ("  2. ```")."""
    stripped = re.sub(r"^(?:[-*+]|\d+[.)])\s+", "", line.lstrip())
    return stripped.startswith("```") or stripped.startswith("~~~")


def heading_of(line: str) -> tuple[int, str] | None:
    """(level, heading) of a markdown heading line: one to four "#", a space, the heading; trailing "#" dropped."""
    hashes = 0
    while hashes < len(line) and line[hashes] == "#":
        hashes += 1
    if not 1 <= hashes <= 4 or hashes >= len(line) or not line[hashes].isspace():
        return None
    return hashes, line[hashes:].rstrip("#").strip()


@dataclass(frozen=True)
class Link:
    """One markdown link or picture, `[caption](url)` or `![caption](url)`, at text[start:end]."""

    start: int
    end: int
    caption: str
    url: str


def _link_at(text: str, i: int) -> Link | None:
    """The link beginning at text[i], if any: optional "!", "[caption](", then an address with no spaces up to
    ")". The caption may hold brackets of its own ("[…lang=[en]](…)"), the way the site writes some addresses."""
    n = len(text)
    start = i
    if text[i] == "!":
        if i + 1 >= n or text[i + 1] != "[":
            return None
        i += 1
    if text[i] != "[":
        return None
    close, depth = i + 1, 1
    while close < n:
        if text[close] == "[":
            depth += 1
        elif text[close] == "]":
            depth -= 1
            if depth == 0:
                break
        close += 1
    if close >= n or close + 1 >= n or text[close + 1] != "(":
        return None
    j, depth = close + 2, 0
    while j < n and (text[j] != ")" or depth):
        if text[j].isspace():
            return None
        depth += {"(": 1, ")": -1}.get(text[j], 0)  # an address may hold a pair of its own: ".../a_(b)"
        j += 1
    if j >= n:
        return None
    return Link(start=start, end=j + 1, caption=text[i + 1:close], url=text[close + 2:j])


def links(text: str, accept: Callable[[Link], bool] | None = None) -> list[Link]:
    """Every link in the text, left to right, non-overlapping; with `accept`, a rejected link's caption can still
    hide another link inside it."""
    out: list[Link] = []
    i, n = 0, len(text)
    while i < n:
        if text[i] in "![":
            found = _link_at(text, i)
            if found is not None and (accept is None or accept(found)):
                out.append(found)
                i = found.end
                continue
        i += 1
    return out


def _replace(text: str, found: Iterable[Link], by: Callable[[Link], str]) -> str:
    parts: list[str] = []
    at = 0
    for link in found:
        parts.append(text[at:link.start])
        parts.append(by(link))
        at = link.end
    parts.append(text[at:])
    return "".join(parts)


def _bare_url_at(text: str, i: int) -> int:
    """End of a bare address ("http://..." or "<https://...>") starting at text[i], or -1; runs to the next
    space."""
    j = i + 1 if text[i] == "<" else i
    for scheme in ("http://", "https://"):
        if text.startswith(scheme, j):
            k = j + len(scheme)
            end = k
            while end < len(text) and not text[end].isspace():
                end += 1
            return end if end > k else -1
    return -1


def _without_bare_urls(text: str) -> str:
    parts: list[str] = []
    i, n = 0, len(text)
    while i < n:
        if text[i] in "<h":
            end = _bare_url_at(text, i)
            if end != -1:
                parts.append(" ")
                i = end
                continue
        parts.append(text[i])
        i += 1
    return "".join(parts)


def search_text(markdown: str) -> str:
    """A passage as search sees it: links become captions and addresses are stripped, since address words otherwise
    drown out real content."""
    captions = _replace(markdown, links(markdown), lambda link: link.caption or " ")
    return _without_bare_urls(captions)


def is_picture_link(link: Link) -> bool:
    url = link.url.lower()
    for scheme in ("http://", "https://"):
        if url.startswith(scheme):
            rest = url[len(scheme):]
            return any(rest.endswith(ext) and len(rest) > len(ext) for ext in PICTURE_EXTENSIONS)
    return False


def _is_empty_row(line: str) -> bool:
    """"|", "||", "| |" or "| --- |": what is left of the one-cell table the manual wraps a picture in."""
    inner = line.strip()
    if not inner.startswith("|"):
        return False
    rest = inner[1:].strip()
    if rest in ("", "|"):
        return True
    if rest.endswith("|"):
        middle = rest[:-1].strip()
        return (bool(middle) and set(middle) == {"-"}) or middle == ""
    return False


def _single_cell(line: str) -> str | None:
    """The content of a line that is one table cell ("| caption |"), else None."""
    inner = line.strip()
    if len(inner) < 2 or not inner.startswith("|") or not inner.endswith("|"):
        return None
    middle = inner[1:-1]
    return None if "|" in middle else middle


def without_picture_links(markdown: str) -> str:
    """A quotable passage: picture links become captions, and the empty table wrapper around a picture is
    dropped."""
    pictures = links(markdown, is_picture_link)
    captions = {link.caption.strip() for link in pictures}
    text = _replace(markdown, pictures, lambda link: link.caption.strip())
    kept: list[str] = []
    for line in text.splitlines():
        if "|" in line and _is_empty_row(line):
            continue
        cell = _single_cell(line)
        if cell is not None and cell.strip() in captions:
            continue
        kept.append(line)
    return "\n".join(kept)


def _single_blank_lines(text: str) -> str:
    """Runs of blank lines (what is left where pictures stood) as one blank line."""
    kept: list[str] = []
    for line in text.splitlines():
        if not line.strip() and kept and not kept[-1].strip():
            continue
        kept.append("" if not line.strip() else line)
    return "\n".join(kept)


def _is_anchor_bullet(line: str) -> bool:
    """"- [Performance](#Performance)": a bullet that is only a link within the page (a contents list, a tab bar)."""
    inner = line.strip()
    if len(inner) < 3 or inner[0] not in "-*+" or not inner[1].isspace():
        return False
    rest = inner[1:].strip()
    found = links(rest)
    return len(found) == 1 and found[0].start == 0 and found[0].end == len(rest) and found[0].url.startswith("#")


def _is_frame(block: list[str]) -> bool:
    """A table of one row under an empty header: the frame a lost picture's caption sits in."""
    return len(block) == 3 and _is_separator_row(block[1]) and not any(_table_cells(block[0]))


def _without_frames(markdown: str) -> str:
    """What reads as noise in a quote: picture frames and bullets that only jump within the page."""
    lines = markdown.splitlines()
    kept: list[str] = []
    i = 0
    while i < len(lines):
        if _is_table_row(lines[i]):
            end = i
            while end < len(lines) and _is_table_row(lines[end]):
                end += 1
            if not _is_frame(lines[i:end]):
                kept += lines[i:end]
            i = end
            continue
        if not _is_anchor_bullet(lines[i]):
            kept.append(lines[i])
        i += 1
    return "\n".join(kept)


def passage(markdown: str, max_words: int) -> str:
    """A quotable passage of at most `max_words` words (with a closing "…" if cut): whole paragraphs while they fit,
    then whole lines, and only a lone over-budget line is cut mid-word. Picture frames and in-page contents bullets
    are left out."""
    text = _single_blank_lines(without_picture_links(_without_frames(markdown))).strip()
    if max_words <= 0 or word_count(text) <= max_words:
        return text
    kept: list[str] = []
    used = 0
    for paragraph in text.split("\n\n"):
        count = word_count(paragraph)
        if used + count > max_words:
            break
        kept.append(paragraph)
        used += count
    if kept:
        body = "\n\n".join(kept)
    else:
        lines: list[str] = []
        for line in text.split("\n\n", 1)[0].splitlines():
            count = word_count(line)
            if lines and used + count > max_words:
                break
            lines.append(line)
            used += count
        body = "\n".join(lines)
        if used > max_words:
            body = " ".join(body.split()[:max_words])
    return body.rstrip() + "\n\n…"


def _table_cells(line: str) -> list[str]:
    inner = line.strip()
    if inner.startswith("|"):
        inner = inner[1:]
    if inner.endswith("|"):
        inner = inner[:-1]
    return [cell.strip() for cell in inner.split("|")]


def _is_table_row(line: str) -> bool:
    inner = line.strip()
    return len(inner) > 1 and inner.startswith("|") and inner.endswith("|")


def _is_separator_row(line: str) -> bool:
    """"| --- | :---: |": the line under a table's header."""
    cells = _table_cells(line)
    return bool(cells) and all(cell and set(cell) <= set("-:") for cell in cells)


def _is_rule(line: str) -> bool:
    return len(line) >= 3 and set(line) <= set("-*_ ") and not set(line) <= {" "}


def _link_inline(link: Link) -> str:
    """A link as the chat's text block draws one, [caption](address), when it leads to a web page; a picture says
    nothing (the chat shows it apart), any other address leaves its caption. The caption loses its own brackets and
    the address its parentheses, so the chat reads one link, whole."""
    if is_picture_link(link):
        return ""
    caption = " ".join(link.caption.replace("[", "(").replace("]", ")").split())
    url = link.url.strip()
    if not url.lower().startswith(("https://", "http://")):
        return caption
    url = url.replace("(", "%28").replace(")", "%29")
    return f"[{caption or url}]({url})"


def _link_as_text(link: Link) -> str:
    """A link as plain text: its caption (joined to one line) plus the address if it leads off-page."""
    caption = _link_caption(link)
    if link.url.startswith(("http://", "https://")):
        return f"{caption} ({link.url})"
    return caption


def _link_caption(link: Link) -> str:
    """A link as its caption only; the address is listed apart, below the text. A picture says nothing in the text
    (the chat shows it apart, with its caption), and an address that is no web page is never said."""
    if is_picture_link(link):
        return ""
    caption = " ".join(link.caption.split())
    return caption or (link.url if link.url.lower().startswith(("https://", "http://")) else "")


#: Where the rest of a quoted page is.
REST_WORDS = "The rest is on the page linked below."
#: What a passage cut short ends with once its links are listed below it.
REST_ON_PAGE = f"… {REST_WORDS}"


def _same_words(one: str, other: str | None) -> bool:
    return other is not None and " ".join(_without_strong(one).casefold().split()) == " ".join(
        _without_strong(other).casefold().split())


def _without_strong(text: str) -> str:
    return text.replace("**", "")


def _any_heading(line: str) -> str | None:
    """The text of a heading line of any depth (the manual goes to five "#"), else None."""
    hashes = 0
    while hashes < len(line) and line[hashes] == "#":
        hashes += 1
    if not 1 <= hashes <= 6 or hashes >= len(line) or not line[hashes].isspace():
        return None
    return line[hashes:].rstrip("#").strip()


_LIST_ITEM = re.compile(r"^(?:[-*+]|\d+[.)])\s")


def _last_line(out: list[str]) -> int | None:
    """Where the last line with words stands in `out`, when nothing but blank lines follows it."""
    for at in range(len(out) - 1, -1, -1):
        if out[at].strip():
            return at
    return None


_AUTOLINK = re.compile(r"<(https?://[^>\s]+)>")
_BOLD_LINE = re.compile(r"\*\*[^*]+\*\*:?")


def _is_prose(line: str) -> bool:
    """A line of a paragraph: no list item, no line in bold alone, no code fence."""
    return bool(line.strip()) and not _LIST_ITEM.match(line) and not _BOLD_LINE.fullmatch(line) \
        and not line.startswith("```")


def _breaks_after(line: str, following: str) -> bool:
    """Whether two lines of prose are two lines on the page (a break), not one sentence wrapped: the first ends a
    sentence or a label, or the next starts one."""
    return line.rstrip().endswith((".", ":", "!", "?", ")")) or following[:1].isupper() or following[:1].isdigit()


def _lists_together(lines: list[str]) -> list[str]:
    """No blank line between two items of a list (a picture left out of a step leaves one), so the chat draws one
    list, numbered on, not two that each start at 1."""
    out: list[str] = []
    for at, line in enumerate(lines):
        if not line.strip():
            before = _last_line(out)
            after = next((one for one in lines[at + 1:] if one.strip()), None)
            if before is not None and after is not None and _LIST_ITEM.match(out[before]) and _LIST_ITEM.match(after):
                continue
        out.append(line)
    return out


def _code_block(lines: list[str]) -> list[str]:
    """A code block as the chat's text block reads it: fenced, its lines as written less their common indent."""
    body = textwrap.dedent("\n".join(lines)).strip("\n")
    return ["", "```", *body.splitlines(), "```", ""] if body.strip() else [""]


def plain_text(quoted: str, *, title: str | tuple[str, ...] | None = None, links_apart: bool = False,
               links_inline: bool = False) -> str:
    """A quoted passage reduced to the few marks the chat's text block reads (paragraphs, "- " lists, **strong**,
    *emphasis*, `code`); headings and tables become bold lines, links keep their captions. With `title` (one name,
    or the page's and its tab's), a leading heading that repeats it is dropped, and so is a heading that repeats the
    one just above it; with `links_apart`, a link is its caption only (its address is listed below); with
    `links_inline`, a link to a web page stays one, [caption](address), for the chat to open."""
    names = (title,) if isinstance(title, str) else tuple(title or ())
    # an address written as <https://…> is the address itself: the chat opens a written-out address as a link
    quoted = _AUTOLINK.sub(r"\1", quoted)
    # the links first, over the whole passage: a caption may run over two lines
    by = _link_inline if links_inline else _link_caption if links_apart else _link_as_text
    lines = _replace(quoted, links(quoted), by).splitlines()
    out: list[str] = []
    code: list[str] | None = None  # the lines of an open code block, as written
    in_table = False
    tidy = title is not None or links_apart or links_inline
    # the heading on the last line with text, which a scraped page repeats as a plain line under it
    above: str | None = None
    for number, raw in enumerate(lines):
        line = raw.strip()
        heading_above = above
        if line:
            above = None
        if is_fence(line):
            # a list item that opens a code block keeps its number or dash as text
            marker = re.match(r"^(?:[-*+]|\d+[.)])\s+", line)
            if marker:
                out.append(marker.group(0).strip())
                line = line[marker.end():]
            if code is None:  # an opening fence may name a language, which is no line of the block
                out.append("")
                code = []
                continue
            out += _code_block(code)
            code = None
            # the manual glues prose onto a few closing fences
            line = line.lstrip("`~").strip()
            if not line:
                continue
        if code is not None:
            code.append(raw.rstrip())
            continue
        # markdown's escape of an underscore ("array\_total"): the chat reads no underscore as a mark
        line = line.replace("\\_", "_")
        if _is_table_row(line):
            if _is_separator_row(line):
                continue
            joined = " — ".join(cell for cell in _table_cells(line) if cell)
            if not joined:
                continue
            under_header = number + 1 < len(lines) and _is_table_row(lines[number + 1]) \
                and _is_separator_row(lines[number + 1])
            if not in_table:
                in_table = True
                out.append("")
            if under_header:
                out += [f"**{_without_strong(joined)}**", ""]
            else:
                out.append(f"- {joined}")
            continue
        if in_table:
            in_table = False
            out.append("")
        heading = _any_heading(line)
        if heading is not None:
            above = heading
            if not any(one.strip() for one in out) and any(_same_words(heading, name) for name in names):
                continue  # the block's title already says it
            bold = f"**{_without_strong(heading)}**" if heading else ""
            last = _last_line(out)
            if bold and last is not None and out[last] == bold:
                continue  # the same heading twice in a row (a tab named like its first section)
            out += ["", bold, ""]
            continue
        if _BOLD_LINE.fullmatch(line):
            out += ["", line, ""]  # a line in bold alone stands as a heading, apart from the sentence under it
            continue
        if line.startswith(">"):
            line = line[1:].strip()
        if _is_rule(line):
            continue
        if title is not None and _same_words(line, heading_above):
            continue  # the scraped page repeats its heading as a line of its own
        item = _last_line(out)
        if raw[:1] in (" ", "\t") and item is not None and _LIST_ITEM.match(out[item]) and not _LIST_ITEM.match(line):
            # an indented line goes on with the list item above it ("- Add storage from the UI:" / "  Settings ➡ …")
            del out[item + 1:]
            out[item] = f"{out[item]} {line}"
            continue
        if out and _is_prose(out[-1]) and _is_prose(line) and _breaks_after(out[-1], line):
            out.append("")  # the page breaks the line here (<br>): the chat would run the two together
        out.append(line)
    if code is not None:
        out += _code_block(code)
    text = _single_blank_lines("\n".join(_lists_together(out))).strip()
    if tidy:
        head, _gap, last = text.rpartition("\n\n")
        if last.strip() == "…":
            text = f"{head}\n\n{REST_ON_PAGE}" if head else REST_ON_PAGE
    return text
