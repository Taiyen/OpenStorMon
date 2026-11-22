"""XBOT-015 with the catalog's own word for a kind on every platform of a class ('server' is a server of the class
virtualization wherever NG records it). A word inside a platform name is still no kind word, a loose word of another
class keeps the one object wearing the name to ask about, and one of the same class still finds its object. Every
name is a placeholder."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.catalog.catalog import ScopeWord

ROWS = [ScopeWord(phrase=phrase, class_="virtualization", subsystem="server", platform=None, source="test")
        for phrase in ("server", "servers")]


class _ClassWide:
    """The estate's catalog plus its word for a kind on every platform of one class."""

    def __init__(self, base: Any) -> None:
        self._base = base

    def __getattr__(self, name: str) -> Any:
        return getattr(self._base, name)

    def kind_words_anywhere(self, word: str) -> list[ScopeWord]:
        said = " ".join(word.casefold().split())
        return [row for row in ROWS if row.phrase == said]

    def scope_words(self, word: str) -> list[ScopeWord]:
        return self.kind_words_anywhere(word)


@pytest.fixture
def words(words):
    return _ClassWide(words)


def _statuses(run, estate, name: str, sentence: str, *rows) -> list[tuple[str, str]]:
    estate.search(name, *rows)
    answer = run("search_objects", {"query": name}, sentence=sentence).answer
    return [(one["kind"], one["status"]) for one in answer.extras["candidates"]]


def test_server_inside_sql_server_is_no_kind_word(run, meta, estate):
    assert _statuses(run, estate, "prod01", "how busy is SQL Server prod01",
                     estate.row("d", "prod01", "sqlserver", "db")) == [("db", "determined")]


def test_a_server_word_before_a_database_keeps_it_to_ask_about(run, meta, estate):
    assert _statuses(run, estate, "pg-main", "show the load of the server pg-main",
                     estate.row("d", "pg-main", "postgres", "db")) == [("db", "candidate")]


def test_a_server_word_before_an_esxi_host_still_finds_it(run, meta, estate):
    assert _statuses(run, estate, "esxi-01", "How many VMs are running on ESXi server esxi-01?",
                     estate.row("h", "esxi-01", "vmware", "esxi")) == [("esxi", "determined")]


def test_a_server_word_leaves_out_the_vm_of_the_same_name(run, meta, estate):
    assert _statuses(run, estate, "p10-a", "CPU of server p10-a",
                     estate.row("s", "p10-a", "power", "server"),
                     estate.row("v", "p10-a", "vmware", "vm")) == [("server", "determined")]
