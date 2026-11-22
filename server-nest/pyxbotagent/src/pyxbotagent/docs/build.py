"""Builds the docs search index from a synced manual source directory (MANIFEST.json + markdown pages +
IMAGES.json).

A chunk is one heading's section: a too-short one merges into its neighbour, a too-long one splits on blank
lines/line ends, never inside a table or code block. Output is byte-stable for the same source."""

from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from .text import heading_of, is_fence, links, search_text, word_count

__all__ = ["BuildError", "Limits", "INDEX_VERSION", "BUILDER", "build_index", "dump_index"]

INDEX_VERSION = "agent.docs-index/1"
BUILDER = "pyxbotagent/tools/build_docs_index.py 1"
MANIFEST_NAME = "MANIFEST.json"
IMAGES_NAME = "IMAGES.json"


class BuildError(ValueError):
    """The source directory cannot be read into an index; the sentence says what is missing."""


@dataclass(frozen=True)
class Limits:
    #: A section shorter than this is a heading with nothing under it and merges into a neighbour.
    min_chunk_words: int = 5
    #: A section longer than this is split on paragraph and line boundaries.
    max_chunk_words: int = 400


def _front_matter(text: str) -> tuple[dict[str, str], str]:
    """(front matter as flat key:value pairs, body); only the dates are read from it here."""
    if not text.startswith("---\n"):
        return {}, text
    end = text.find("\n---\n", 3)
    if end == -1:
        return {}, text
    meta: dict[str, str] = {}
    for line in text[4:end].splitlines():
        if line.startswith((" ", "-")) or ":" not in line:
            continue
        key, value = line.split(":", 1)
        meta[key.strip()] = value.strip()
    return meta, text[end + 5:]


def _slug(text: str) -> str:
    """Lower-case letters and digits of a heading, every other run of characters one hyphen."""
    out: list[str] = []
    for ch in text.lower():
        if ("a" <= ch <= "z") or ("0" <= ch <= "9"):
            out.append(ch)
        elif out and out[-1] != "-":
            out.append("-")
    return "".join(out).strip("-") or "section"


def _sections(body: str) -> list[tuple[int, str, str]]:
    """The body cut at its headings, as [(level, heading, text)]; text above the first heading is level 0, and a
    "#" inside a code block doesn't count."""
    out: list[tuple[int, str, str]] = []
    level, heading, lines = 0, "", []
    in_fence = False
    for line in body.splitlines():
        if is_fence(line):
            in_fence = not in_fence
        found = None if in_fence else heading_of(line)
        if found:
            if lines and "".join(lines).strip():
                out.append((level, heading, "\n".join(lines).strip()))
            level, heading, lines = found[0], found[1], [line]
        else:
            lines.append(line)
    if lines and "".join(lines).strip():
        out.append((level, heading, "\n".join(lines).strip()))
    return out


def _blocks(text: str) -> list[str]:
    """Paragraph-like blocks a split may not cut through: a table (its "|" lines) and a code block are one block."""
    blocks: list[str] = []
    current: list[str] = []
    in_fence = False
    in_table = False
    for line in text.splitlines():
        is_row = line.lstrip().startswith("|")
        if is_fence(line):
            in_fence = not in_fence
            current.append(line)
            if not in_fence:
                blocks.append("\n".join(current))
                current = []
            continue
        if in_fence:
            current.append(line)
            continue
        if is_row:
            in_table = True
            current.append(line)
            continue
        if in_table:
            in_table = False
            if line.strip():
                current.append(line)
                continue
            blocks.append("\n".join(current))
            current = []
            continue
        if not line.strip():
            if current:
                blocks.append("\n".join(current))
                current = []
            continue
        current.append(line)
    if current:
        blocks.append("\n".join(current))
    return [block for block in blocks if block.strip()]


def _is_atomic(block: str) -> bool:
    """A table or a code block: cut, a quote would show a wreck."""
    lines = [line for line in block.splitlines() if line.strip()]
    if not lines:
        return False
    if is_fence(lines[0]):
        return True
    rows = sum(1 for line in lines if line.lstrip().startswith("|"))
    return rows >= max(2, len(lines) // 2)


def _line_split(block: str, limits: Limits) -> list[str]:
    """A long prose or list block cut between whole lines (a list item is the smallest thing worth keeping)."""
    if _is_atomic(block):
        return [block]
    out: list[str] = []
    current: list[str] = []
    count = 0
    for line in block.splitlines():
        words = word_count(line)
        if current and count + words > limits.max_chunk_words:
            out.append("\n".join(current))
            current, count = [], 0
        current.append(line)
        count += words
    if current:
        out.append("\n".join(current))
    return out or [block]


def _split_long(text: str, limits: Limits) -> list[str]:
    """One section over the limit -> parts of at most max_chunk_words where the blocks allow it."""
    parts: list[str] = []
    current: list[str] = []
    count = 0
    for block in (piece for whole in _blocks(text) for piece in _line_split(whole, limits)):
        words = word_count(block)
        if current and count + words > limits.max_chunk_words:
            parts.append("\n\n".join(current))
            current, count = [], 0
        current.append(block)
        count += words
        if count >= limits.max_chunk_words:  # one block that cannot be split may pass the limit alone
            parts.append("\n\n".join(current))
            current, count = [], 0
    if current:
        parts.append("\n\n".join(current))
    return parts or [text]


def _images_in(markdown: str, pictures: dict[str, str]) -> list[str]:
    """The local picture files a passage links to, in the passage's order, each once."""
    out: list[str] = []
    for link in links(markdown):
        local = pictures.get(link.url)
        if local and local not in out:
            out.append(local)
    return out


def _page_chunks(file_id: str, title: str, body: str, pictures: dict[str, str], limits: Limits,
                 tabs: frozenset[str] = frozenset()) -> list[dict]:
    """The chunks of one page, with short sections merged and long ones split. A heading with nothing under it joins
    the section after it when that one stands below it (a tab's name over the tab's first section), else the one
    before. `tabs` are headings the site shows as tabs: kept in the heading path even when they repeat the title."""
    raw: list[dict[str, Any]] = []
    trail: dict[int, str] = {}
    pending = ""  # a heading with nothing under it, waiting for the next section
    sections = _sections(body)
    for position, (level, heading, text) in enumerate(sections):
        if level:
            trail[level] = heading
            for deeper in [key for key in trail if key > level]:
                trail.pop(deeper)
        crumbs = [trail[key] for key in sorted(trail)] or [title]
        if crumbs[0] != title:
            crumbs = [title] + crumbs
        path: list[str] = []
        for crumb in crumbs:
            if crumb not in path or crumb in tabs:
                path.append(crumb)
        item = {"heading": heading or title, "heading_path": " ▸ ".join(path), "level": level, "text": text}
        # a heading alone over a deeper section opens it, whatever its length ("## Users / Groups / ACLs" is five words)
        following = sections[position + 1] if position + 1 < len(sections) else None
        heads_the_next = bool(level) and len(text.strip().splitlines()) == 1 and following is not None \
            and following[0] > level
        if word_count(text) < limits.min_chunk_words or heads_the_next:
            if raw and not heads_the_next:
                raw[-1]["text"] = raw[-1]["text"] + "\n\n" + text
            else:
                pending = pending + "\n\n" + text if pending else text
            continue
        if pending:
            item["text"] = pending + "\n\n" + item["text"]
            pending = ""
        raw.append(item)
    if pending and not raw:  # the whole page is one heading: it stays findable as one chunk
        raw.append({"heading": title, "heading_path": title, "level": 1, "text": pending})

    chunks: list[dict] = []
    seen: dict[str, int] = {}
    for item in raw:
        parts = (_split_long(item["text"], limits) if word_count(item["text"]) > limits.max_chunk_words
                 else [item["text"]])
        for number, part in enumerate(parts):
            base = f"{file_id}#{_slug(item['heading'])}"
            seen[base] = seen.get(base, 0) + 1
            suffix = "" if seen[base] == 1 else f"~{seen[base]}"
            chunks.append({
                "id": base + suffix,
                "page": file_id,
                "heading": item["heading"],
                "heading_path": (item["heading_path"] if len(parts) == 1
                                 else f"{item['heading_path']} ({number + 1}/{len(parts)})"),
                "level": item["level"],
                "words": word_count(part),
                "text": part,
                "search_text": search_text(part),
                "images": _images_in(part, pictures),
            })
    return chunks


def _read_json(path: Path) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except OSError as exc:
        raise BuildError(f"{path} cannot be read ({exc.strerror or exc})") from None
    except ValueError as exc:
        raise BuildError(f"{path} is not JSON ({exc})") from None


def _picture_map(source: Path) -> tuple[dict[str, str], bytes]:
    """Picture address -> local file under pics/ (and its raw bytes); no IMAGES.json means no pictures."""
    path = source / IMAGES_NAME
    if not path.is_file():
        return {}, b""
    raw = path.read_bytes()
    try:
        doc = json.loads(raw.decode("utf-8"))
    except ValueError as exc:
        raise BuildError(f"{path} is not JSON ({exc})") from None
    return {str(one["url"]): str(one["file"]) for one in doc.get("images", []) if one.get("url") and one.get("file")}, raw


def _source_label(source: Path, base: Path | None) -> str:
    """Names the source relative to `base` when possible, so builds from different checkouts write the same
    bytes."""
    resolved = source.resolve()
    if base is not None:
        try:
            return resolved.relative_to(base.resolve()).as_posix()
        except ValueError:
            pass
    return resolved.as_posix()


def build_index(source_dir: str | Path, *, limits: Limits = Limits(), base: Path | None = None) -> dict[str, Any]:
    """The index of the manual in `source_dir` (docs-index.json, DocsIndex). `base` is the directory the source is
    named relative to in the index."""
    source = Path(source_dir)
    manifest = _read_json(source / MANIFEST_NAME)
    entries = manifest.get("pages") if isinstance(manifest, dict) else None
    if not isinstance(entries, list) or not entries:
        raise BuildError(f"{source / MANIFEST_NAME} lists no pages")
    pictures, pictures_raw = _picture_map(source)

    digest = hashlib.sha256()
    pages: list[dict[str, Any]] = []
    chunks: list[dict[str, Any]] = []
    for entry in entries:
        file_id = str(entry.get("file") or "")
        path = source / file_id
        if not file_id or not path.is_file():
            raise BuildError(f"the manifest names a page that is not in {source}: {file_id!r}")
        raw = path.read_bytes()
        digest.update(b"page\0" + file_id.encode("utf-8") + b"\0" + raw + b"\0")
        # line ends read the way a text file is read, whatever the file was saved with
        text = raw.decode("utf-8", errors="replace").replace("\r\n", "\n").replace("\r", "\n")
        meta, body = _front_matter(text)
        title = str(entry.get("title") or meta.get("title") or file_id)
        tabs = frozenset(str(tab["heading"]) for tab in entry.get("tabs") or [])
        page_chunks = _page_chunks(file_id, title, body, pictures, limits, tabs)
        pages.append({
            "file": file_id,
            "title": title,
            # citation address; none for an in-house page, and never guessed from the text
            "url": entry.get("url") or None,
            "internal": bool(entry.get("internal")),
            "category": str(entry.get("category") or ""),
            "aliases": [str(alias) for alias in entry.get("aliases") or []],
            "dated": meta.get("fetched") or meta.get("written") or "",
            "headings": [chunk["heading"] for chunk in page_chunks],
            "words": word_count(body),
            # sections the site shows as tabs, with the anchor that opens each; only pages that have them carry the key
            **({"tabs": [{"heading": str(tab["heading"]), "anchor": str(tab["anchor"])} for tab in entry["tabs"]]}
               if entry.get("tabs") else {}),
        })
        chunks += page_chunks
    if pictures_raw:
        digest.update(b"images\0" + pictures_raw)

    return {
        "version": INDEX_VERSION,
        "generated": str(manifest.get("synced_at") or manifest.get("source_generated") or ""),
        "builder": BUILDER,
        "source_dir": _source_label(source, base),
        "source_generated": str(manifest.get("source_generated") or ""),
        "source_sha256": digest.hexdigest(),
        "page_count": len(pages),
        "chunk_count": len(chunks),
        "limits": {"min_chunk_words": limits.min_chunk_words, "max_chunk_words": limits.max_chunk_words},
        "pages": pages,
        "chunks": chunks,
    }


def dump_index(index: dict[str, Any]) -> str:
    """The index as it is written: one key per line at the top levels, so a rebuild's diff can be read."""
    return json.dumps(index, ensure_ascii=False, indent=1) + "\n"
