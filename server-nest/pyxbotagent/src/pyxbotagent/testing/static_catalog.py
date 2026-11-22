"""StaticCatalog: a Catalog filled from plain dictionaries, for tests. Words are compared without case and with
runs of spaces taken as one."""

from __future__ import annotations

from typing import Iterable, Mapping

from ..core.catalog_api import Direction


def _word(value: str) -> str:
    return " ".join(str(value).casefold().split())


class StaticCatalog:
    def __init__(self, *, families: Mapping[str, Iterable[str]] | None = None,
                 platform_words: Mapping[str, Iterable[str]] | None = None,
                 kind_words: Mapping[str, Iterable[tuple[str, str]]] | None = None,
                 directions: Mapping[str, Direction] | None = None,
                 default_measures: Mapping[tuple[str, str], str] | None = None,
                 measure_words: Mapping[str, Iterable[str]] | None = None,
                 version: str | None = "static") -> None:
        self._families = {name: list(members) for name, members in (families or {}).items()}
        self._platforms = {_word(word): list(keys) for word, keys in (platform_words or {}).items()}
        self._kinds = {_word(word): [(platform, kind) for platform, kind in pairs]
                       for word, pairs in (kind_words or {}).items()}
        self._directions = {_word(family): direction for family, direction in (directions or {}).items()}
        self._defaults = dict(default_measures or {})
        self._measure_words = {_word(word): list(named) for word, named in (measure_words or {}).items()}
        self._version = version

    def platform_families(self) -> dict[str, list[str]]:
        return {name: list(members) for name, members in self._families.items()}

    def platforms_by_word(self, word: str) -> list[str]:
        return list(self._platforms.get(_word(word), []))

    def kinds_by_word(self, word: str) -> list[tuple[str, str]]:
        return list(self._kinds.get(_word(word), []))

    def family_direction(self, family: str) -> Direction | None:
        return self._directions.get(_word(family))

    def families_by_word(self, word: str) -> list[str]:
        return list(self._measure_words.get(_word(word), []))

    def default_measure(self, platform: str, kind: str) -> str | None:
        return self._defaults.get((platform, kind))

    def catalog_version(self) -> str | None:
        return self._version
