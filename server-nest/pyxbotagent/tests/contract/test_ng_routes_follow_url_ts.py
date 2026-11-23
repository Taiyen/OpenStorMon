from __future__ import annotations

import hashlib
import json
from pathlib import Path
from typing import Any, Callable

import pytest

from pyxbotagent.compose.links import routes

NEXTGEN = Path(__file__).resolve().parents[4]
URL_TS = NEXTGEN / "server-nest" / "src" / "service" / "menu" / "menu" / "URL.ts"
# the tables of the copy, and where each stands in URL.ts
TABLES = {"transformed": "static transformed", "without_url": "static withoutUrl",
          "no_hs_page_defaults": "static noHsPageDefaults", "skip_custom_device": "const skipCustomDevice"}


class Literal:
    def __init__(self, text: str, start: int, spread: Callable[[str], dict[str, Any]]) -> None:
        self.text, self.at, self.spread = text, start, spread

    def _skip(self) -> None:
        text = self.text
        while self.at < len(text):
            char = text[self.at]
            if char.isspace():
                self.at += 1
            elif text.startswith("//", self.at):
                end = text.find("\n", self.at)
                self.at = len(text) if end < 0 else end + 1
            elif text.startswith("/*", self.at):
                end = text.find("*/", self.at + 2)
                self.at = len(text) if end < 0 else end + 2
            else:
                return

    def _peek(self) -> str:
        self._skip()
        return self.text[self.at] if self.at < len(self.text) else ""

    def _take(self, char: str) -> None:
        if self._peek() != char:
            raise ValueError(f"expected {char!r} at {self.at}: {self.text[self.at:self.at + 40]!r}")
        self.at += 1

    def _word(self) -> str:
        self._skip()
        start = self.at
        while self.at < len(self.text) and (self.text[self.at].isalnum() or self.text[self.at] in "_$."):
            self.at += 1
        if start == self.at:
            raise ValueError(f"expected a word at {self.at}: {self.text[self.at:self.at + 40]!r}")
        return self.text[start:self.at]

    def _string(self) -> str:
        quote = self._peek()
        self.at += 1
        out = []
        while self.text[self.at] != quote:
            if self.text[self.at] == "\\":
                self.at += 1
            out.append(self.text[self.at])
            self.at += 1
        self.at += 1
        return "".join(out)

    def value(self) -> Any:
        char = self._peek()
        if char == "{":
            return self._object()
        if char == "[":
            return self._array()
        if char in "'\"":
            return self._string()
        word = self._word()
        if word in ("true", "false"):
            return word == "true"
        if word.replace(".", "", 1).isdigit():
            return float(word) if "." in word else int(word)
        raise ValueError(f"not a plain literal: {word!r}")

    def _object(self) -> dict[str, Any]:
        self._take("{")
        out: dict[str, Any] = {}
        while self._peek() != "}":
            if self.text.startswith("...", self.at):
                self.at += 3
                out.update(self.spread(self._word()))
            else:
                key = self._string() if self._peek() in "'\"" else self._word()
                self._take(":")
                out[key] = self.value()
            if self._peek() == ",":
                self.at += 1
        self._take("}")
        return out

    def _array(self) -> list[Any]:
        self._take("[")
        out: list[Any] = []
        while self._peek() != "]":
            out.append(self.value())
            if self._peek() == ",":
                self.at += 1
        self._take("]")
        return out


def literal_after(text: str, marker: str) -> Any:
    """The literal that follows the first `=` after `marker` in the source."""
    at = text.find(marker)
    if at < 0:
        raise ValueError(f"{marker!r} is not in the source")
    at = text.find("=", at + len(marker)) + 1

    def spread(name: str) -> dict[str, Any]:
        return literal_after(text, "static readonly " + name.rsplit(".", 1)[-1])

    return Literal(text, at, spread).value()


def tables_of(text: str) -> dict[str, Any]:
    return {key: literal_after(text, marker) for key, marker in TABLES.items()}


def sha_of(tables: dict[str, Any]) -> str:
    return hashlib.sha256(json.dumps(tables, sort_keys=True, separators=(",", ":")).encode("utf-8")).hexdigest()


def test_the_sha_of_the_copy_is_the_sha_of_its_own_tables():
    table = routes()
    assert table["source_sha256"] == sha_of({key: table[key] for key in TABLES})


@pytest.mark.skipif(not URL_TS.exists(), reason="NG's source is not beside this service")
def test_the_copy_holds_exactly_the_tables_of_ngs_url_ts():
    table = routes()
    from_ng = tables_of(URL_TS.read_text(encoding="utf-8"))
    for key in TABLES:
        assert set(table[key]) == set(from_ng[key]), key
        assert table[key] == from_ng[key], key
    assert table["source_sha256"] == sha_of(from_ng)


@pytest.mark.skipif(not URL_TS.exists(), reason="NG's source is not beside this service")
def test_counterexample_a_changed_word_in_ngs_table_turns_the_check_red():
    text = URL_TS.read_text(encoding="utf-8")
    changed = text.replace("esxi: 'esxi-cpu'", "esxi: 'esxi-mem'", 1)
    assert changed != text
    assert sha_of(tables_of(changed)) != routes()["source_sha256"]
    dropped = text.replace("datastore_vm: true,", "", 1)
    assert dropped != text
    assert "datastore_vm" not in tables_of(dropped)["without_url"]["vmware"]


def test_the_walker_reads_comments_quotes_spreads_and_trailing_commas():
    source = ("const base = { a: true, };\n"
              "class X {\n  private static readonly base = { a: true, 'b-c': \"x\" };\n"
              "  static table = {\n    // a comment\n"
              "    one: { ...X.base, two: 'y', }, /* skip */ three: [ 'p', \"q\", ],\n  };\n}\n")
    assert literal_after(source, "static table") == {"one": {"a": True, "b-c": "x", "two": "y"},
                                                     "three": ["p", "q"]}
    with pytest.raises(ValueError):
        literal_after(source, "static missing")
