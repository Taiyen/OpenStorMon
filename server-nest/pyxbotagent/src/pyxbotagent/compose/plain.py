"""Final gate that strips program-internal words (refs, rule ids, item ids, schema vocabulary) from any text
before it reaches a person; a leak is logged and replaced with a plain sentence instead of being shown."""

from __future__ import annotations

import logging
import re
from contextvars import ContextVar
from functools import lru_cache
from typing import Any, Iterable, Mapping

from ..core import schemas
from ..core.errors import REFUSAL_CODES
from ..core.ids import is_ref
from ..core.product import product_words
from .display import structure_cell
from .names import key_words

LOG = logging.getLogger("pyxbotagent.compose")

UNSAID = "Part of this answer could not be put in plain words, so it is not shown."
# UUID-shaped item id, as NG writes it (may carry a suffix)
_ITEM_ID = re.compile(r"[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}")
# composer rule code, e.g. R-SOURCE
_RULE = re.compile(r"^R-[A-Z]+(?:-[A-Z]+)*$")
# looks like raw JSON: object/list with quoted keys
_RAW_JSON = re.compile(r"[\[{]\s*\"[^\"]+\"\s*:")


def _walk(node: Any, words: set[str]) -> None:
    if isinstance(node, dict):
        fields = node.get("properties")
        if isinstance(fields, dict):
            words.update(str(one) for one in fields)
        for key in ("enum", "const"):
            held = node.get(key)
            for one in held if isinstance(held, list) else [held]:
                if isinstance(one, str):
                    words.add(one)
        for value in node.values():
            _walk(value, words)
    elif isinstance(node, list):
        for value in node:
            _walk(value, words)


@lru_cache(maxsize=1)
def program_vocabulary() -> frozenset[str]:
    """Program vocabulary (refusal codes, tool names, schema fields/enums); underscored only, so plain words like "count" aren't flagged."""
    words: set[str] = set(REFUSAL_CODES) | set(schemas.tool_signatures())
    for document in schemas.documents().values():
        _walk(document, words)
    return frozenset(word.casefold() for word in words if "_" in word)


def words_of_text(text: Any) -> list[str]:
    """Splits text into words (runs of letters/digits/_/-); a word glued to punctuation still counts on its own."""
    words: list[str] = []
    current: list[str] = []
    for char in str(text or ""):
        if char.isalnum() or char in "_-":
            current.append(char)
            continue
        if current:
            words.append("".join(current))
            current = []
    if current:
        words.append("".join(current))
    # a dash alone, or dashes around nothing, is punctuation
    return [word for word in words if any(char.isalnum() for char in word)]


def _names_words(known: Iterable[str]) -> set[str]:
    return {word.casefold() for name in known for word in words_of_text(name)}


def _is_program_word(word: str, vocabulary: frozenset[str]) -> bool:
    """True if word, or a dash-separated part of it, is a ref, rule code, item id or vocabulary word."""
    if _ITEM_ID.search(word):
        return True
    if _RULE.match(word) or word.casefold() in vocabulary:
        return True
    return any(is_ref(part) or part.casefold() in vocabulary for part in [word] + word.split("-"))


def program_words(text: Any, known: Iterable[str] = ()) -> list[str]:
    """Words in text that leak program internals; words from a known object name are exempt, even if id-shaped."""
    said = str(text or "")
    found: list[str] = []
    if _RAW_JSON.search(said):
        found.append("raw JSON")
    names = _names_words(known)
    vocabulary = program_vocabulary()
    for word in words_of_text(said):
        if word.casefold() in names:
            continue
        if _is_program_word(word, vocabulary):
            found.append("an item id" if _ITEM_ID.search(word) else word)
    return list(dict.fromkeys(found))


def raw_key(key: Any) -> bool:
    """True for a key shaped as code, one word joined by underscores, which no plain sentence says."""
    return isinstance(key, str) and "_" in key and words_of_text(key) == [key]


#: Pairs of fields where a block or claim gives a key of NG and NG's label of it.
_KEY_LABELS = (("key", "label"), ("key", "text"), ("platform", "platform_label"), ("kind", "kind_label"))


def keys_of(node: Any, found: dict[str, str] | None = None) -> dict[str, str]:
    """NG's keys a message's parts carry, each with the label NG gives it there, else the key's words."""
    found = {} if found is None else found
    if isinstance(node, list):
        for one in node:
            keys_of(one, found)
    elif isinstance(node, dict):
        for key_field, label_field in _KEY_LABELS:
            key, label = node.get(key_field), node.get(label_field)
            if label_field not in node or not raw_key(key):
                continue
            said = " ".join(label.split()) if isinstance(label, str) else ""
            if said and said.casefold() != key.casefold():
                found[key] = said
            else:
                found.setdefault(key, key_words(key))
        for value in node.values():
            if isinstance(value, (dict, list)):
                keys_of(value, found)
    return found


def _held(found: dict[str, str], keys: Mapping[str, str] | None) -> dict[str, str]:
    """The keys found with NG's labels of more keys the conversation holds; a plain word is never taken for one."""
    for key, label in (keys or {}).items():
        said = " ".join(str(label or "").split())
        if raw_key(key) and said and said.casefold() != key.casefold():
            found[key] = said
    return found


def said_keys(text: Any, keys: Mapping[str, str], known: Iterable[str] = ()) -> list[str]:
    """The held keys a text says as words, outside the names it may say."""
    if not keys:
        return []
    held = {key.casefold(): key for key in keys}
    names = _names_words(known)
    return list(dict.fromkeys(held[word.casefold()] for word in words_of_text(text)
                              if word.casefold() in held and word.casefold() not in names))


def unkeyed(text: str, keys: Mapping[str, str] | None, *, where: str, known: Iterable[str] = ()) -> str:
    """The text with each key of NG it says put in NG's label of it; the leak goes to the log."""
    said = said_keys(text, keys or {}, known)
    if not said:
        return text
    LOG.error("a text for the person named keys of NG (%s) in %s and says their labels instead: %r",
              ", ".join(said), where, str(text)[:300])
    for key in said:
        label = keys[key]
        text = re.sub(rf"(?<![\w-]){re.escape(key)}(?![\w-])", lambda _found, said=label: said, text,
                      flags=re.IGNORECASE)
    return text


#: The whole names a message shows while it passes the gate: a name holding the word NG is never reworded.
_NAMES: ContextVar[list[str] | None] = ContextVar("message_names", default=None)


def plain(text: str, *, where: str, known: Iterable[str] = (), keys: Mapping[str, str] | None = None) -> str:
    """The text when it is plain words; else the plain sentence that stands for it, and the leak in the log."""
    text = unkeyed(text, keys, where=where, known=known)
    leaked = program_words(text, known)
    if not leaked:
        return product_words(text, _NAMES.get() or known)
    LOG.error("a text for the person named program words (%s) in %s and was not shown: %r", ", ".join(leaked),
              where, str(text)[:300])
    return UNSAID


def plain_or_none(text: str | None, *, where: str, known: Iterable[str] = (),
                  keys: Mapping[str, str] | None = None) -> str | None:
    """A text that may be left out (a title): None when it names something of the program."""
    if text is None:
        return None
    text = unkeyed(text, keys, where=where, known=known)
    leaked = program_words(text, known)
    if not leaked:
        return product_words(text, _NAMES.get() or known)
    LOG.error("a %s named program words (%s) and was left out: %r", where, ", ".join(leaked), str(text)[:300])
    return None


def plain_parts(parts: Iterable[Any], known: Iterable[str] = ()) -> None:
    """Runs each claim's text through the gate independently; doc_answer claims are the manual's own text, skipped."""
    known = list(known)
    for part in parts:
        claim = part.claim
        if claim.get("kind") == "doc_answer":
            continue
        where = f"claim {claim.get('id')}"
        claim["text"] = plain(claim.get("text") or "", where=where, known=known)
        if part.fallback is not None:
            part.fallback = plain(part.fallback, where=f"plain text of {where}", known=known)
        if getattr(part, "short", None) is not None:
            part.short = plain(part.short, where=f"short text of {where}", known=known)
        if getattr(part, "layout", None) is not None:
            part.layout = part.layout.mapped(lambda one: plain(one, where=f"laid out text of {where}", known=known))
        if isinstance(part.config, dict) and isinstance(part.config.get("markdown"), str):
            part.config["markdown"] = plain(part.config["markdown"], where=f"text of {where}", known=known)


def raw_json_cell(cell: Any) -> bool:
    """True for a cell whose text a person would read as raw JSON (an object or a list of objects written out)."""
    text = cell.get("text") if isinstance(cell, dict) else cell
    return isinstance(text, str) and bool(_RAW_JSON.search(text))


def plain_cells(rows: Any, where: str) -> None:
    """Replaces any cell whose text is raw JSON with a structure placeholder (kept for export) and logs the leak."""
    for row in rows if isinstance(rows, list) else []:
        if not isinstance(row, list):
            continue
        for index, cell in enumerate(row):
            if raw_json_cell(cell):
                LOG.error("a cell of %s held raw JSON and was kept for the export only: %r", where, str(cell)[:300])
                raw = cell.get("raw", cell.get("text")) if isinstance(cell, dict) else cell
                row[index] = structure_cell(raw)


#: Config fields whose text the composer wrote for the person.
_SAID_FIELDS = ("label", "order", "hint", "empty_text")
#: Said fields a block does without: one naming program words is left out, not replaced.
_MAY_BE_LEFT_OUT = ("order", "hint", "empty_text")
#: Config fields holding NG's own data, shown as NG gave them.
_NG_DATA = ("rows_inline", "nodes")


def _shown_texts(node: Any) -> Iterable[str]:
    """The texts a cell or a node shows, never the keys, ids or links it carries for code."""
    if isinstance(node, str):
        yield node
    elif isinstance(node, list):
        for value in node:
            yield from _shown_texts(value)
    elif isinstance(node, dict):
        for field in ("text", "label"):
            if isinstance(node.get(field), str):
                yield node[field]
        for value in node.values():
            if isinstance(value, list):
                yield from _shown_texts(value)


def _ng_data(node: Any, found: list[str]) -> list[str]:
    """What NG itself gave that a message shows, which a sentence may say as NG gave it."""
    if isinstance(node, list):
        for one in node:
            _ng_data(one, found)
    elif isinstance(node, dict):
        if node.get("item_id"):
            found += [node[field] for field in ("label", "text") if isinstance(node.get(field), str)]
        if "number" in node and isinstance(node.get("text"), str):
            found.append(node["text"])
        for field, value in node.items():
            if field == "rows_inline":
                found += list(_shown_texts(_shown_cells(node)))
            elif field in _NG_DATA:
                found += list(_shown_texts(value))
            elif isinstance(value, (dict, list)):
                _ng_data(value, found)
    return found


def _shown_cells(table: dict[str, Any]) -> list[Any]:
    """The cells of a table's rows a person sees; an export-only column is never on screen."""
    columns = table.get("columns") if isinstance(table.get("columns"), list) else []
    hidden = {at for at, one in enumerate(columns) if isinstance(one, dict) and one.get("show") == "export"}
    rows = table.get("rows_inline") if isinstance(table.get("rows_inline"), list) else []
    return [[cell for at, cell in enumerate(row) if at not in hidden] for row in rows if isinstance(row, list)]


def plain_message(message: dict[str, Any], known: Iterable[str] = (),
                  keys: Mapping[str, str] | None = None) -> dict[str, Any]:
    """Runs every person-facing text in a Message (claims, block title/text/badges/config, table cells) through
    the gate; other NG data is untouched."""
    names = list(known) + _ng_data(message.get("blocks"), [])
    token = _NAMES.set(names)
    try:
        return _plain_message(message, sorted(_names_words(names)), keys)
    finally:
        _NAMES.reset(token)


def _plain_message(message: dict[str, Any], known: list[str], keys: Mapping[str, str] | None) -> dict[str, Any]:
    keys = _held(keys_of([message.get("claims"), message.get("blocks")]), keys)
    for claim in message.get("claims") or []:
        claim["text"] = plain(claim.get("text") or "", where=f"claim {claim.get('id')}", known=known, keys=keys) \
            if claim.get("kind") != "doc_answer" else claim.get("text")
        if isinstance(claim.get("statement"), str):
            claim["statement"] = product_words(claim["statement"], _NAMES.get() or known)
    for block in message.get("blocks") or []:
        where = f"block {block.get('id')} ({block.get('type')})"
        config = block.get("config") if isinstance(block.get("config"), dict) else {}
        if config.get("citations"):
            continue  # a passage of the manual, said as the manual has it
        block["title"] = plain_or_none(block.get("title"), where=f"title of {where}", known=known, keys=keys)
        block["fallback_text"] = plain(block.get("fallback_text") or "", where=where, known=known, keys=keys)
        badges = []
        for one in block.get("badges") or []:
            said = plain_or_none(one.get("text"), where=f"badge of {where}", known=known, keys=keys)
            if said is not None:
                badges.append({**one, "text": said})
        block["badges"] = badges
        _plain_config(block, where, known, keys)
    standing = message.get("standing")
    if isinstance(standing, dict) and standing.get("text"):
        standing["text"] = plain(standing["text"], where="standing line", known=known, keys=keys)
    return message


def plain_columns(columns: Any, where: str, known: Iterable[str] = (),
                  keys: Mapping[str, str] | None = None) -> None:
    """A header that is a key of NG says NG's label of it; one naming other program words says Value."""
    keys = _held(keys_of(columns), keys)
    for column in columns if isinstance(columns, list) else []:
        if isinstance(column, dict):
            column.pop("_scale", None)  # tables.SCALE_KEY: how the cells were scaled, never sent
        label = column.get("label") if isinstance(column, dict) else None
        if not isinstance(label, str):
            continue
        said = unkeyed(label, keys, where=f"column of {where}", known=known)
        if said != label:
            said = said[:1].upper() + said[1:]
        if program_words(said, known):
            plain_or_none(said, where=f"column of {where}", known=known)  # logs the leak
            said = "Value"
        column["label"] = said


def _plain_said(node: Any, where: str, known: list[str], keys: Mapping[str, str]) -> None:
    """Every said field of a block's config through the gate, NG's own data left as NG gave it."""
    if isinstance(node, list):
        for one in node:
            _plain_said(one, where, known, keys)
        return
    if not isinstance(node, dict):
        return
    for field in list(node):
        value = node[field]
        if field in _NG_DATA:
            continue
        if isinstance(value, (dict, list)):
            _plain_said(value, where, known, keys)
        elif field in _SAID_FIELDS and isinstance(value, str):
            at = f"{field} of {where}"
            if field not in _MAY_BE_LEFT_OUT:
                node[field] = plain(value, where=at, known=known, keys=keys)
            elif (kept := plain_or_none(value, where=at, known=known, keys=keys)) is not None:
                node[field] = kept
            elif field == "empty_text":
                del node[field]
            else:
                node[field] = None


def _plain_config(block: dict[str, Any], where: str, known: list[str], keys: Mapping[str, str]) -> None:
    config = block.get("config")
    if not isinstance(config, dict):
        return
    kind = block.get("type")
    if kind == "text" and isinstance(config.get("markdown"), str) and not config.get("citations"):
        config["markdown"] = plain(config["markdown"], where=where, known=known, keys=keys)
    elif kind == "question":
        config["question"] = plain(config.get("question") or "", where=where, known=known, keys=keys)
        for option in config.get("options") or []:
            option["label"] = plain(option.get("label") or "", where=f"option of {where}", known=known, keys=keys)
    elif kind == "table":
        plain_columns(config.get("columns"), where, known, keys)
        plain_cells(config.get("rows_inline"), where)
    elif kind == "relations":
        for edge in config.get("edges") or []:
            if edge.get("kind") is not None:
                edge["kind"] = plain_or_none(edge["kind"], where=f"edge of {where}", known=known, keys=keys)
    # the rest of what the block says: its order, window, subject, measure and series labels, hints
    _plain_said(config, where, known, keys)


__all__ = ["UNSAID", "keys_of", "plain", "plain_cells", "plain_columns", "plain_message", "plain_or_none",
           "plain_parts", "program_vocabulary", "program_words", "raw_json_cell", "raw_key", "said_keys", "unkeyed",
           "words_of_text"]
