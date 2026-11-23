"""Catalog lookups tools may use: word meanings, platform families, metric direction, and grain defaults; catalog owns language, NG owns technical definitions."""

from __future__ import annotations

from typing import Literal, Protocol, runtime_checkable

Direction = Literal["higher_is_worse", "lower_is_worse", "neutral", "unknown"]


@runtime_checkable
class Catalog(Protocol):
    def platform_families(self) -> dict[str, list[str]]:
        """Family name -> its member platforms (hw_type keys), e.g. veeam -> [veeam, veeambr]."""
        ...

    def platforms_by_word(self, word: str) -> list[str]:
        """The platforms (hw_type keys) a word names; empty when the word names none."""
        ...

    def kinds_by_word(self, word: str) -> list[tuple[str, str]]:
        """The (platform, kind) pairs a word names, e.g. 'datastore' -> [(vmware, datastore)]."""
        ...

    def family_direction(self, family: str) -> Direction | None:
        """Which way is worse for a metric family; None when the catalog does not say."""
        ...

    def families_by_word(self, word: str) -> list[str]:
        """The metric families a word names (e.g. 'ram' -> memory); empty when the word names none."""
        ...

    def default_measure(self, platform: str, kind: str) -> str | None:
        """The metric key a grain is read by when nothing else was said; None when there is no default."""
        ...

    def catalog_version(self) -> str | None:
        """The version stamp recorded on every measure ref and recipe made with this catalog."""
        ...
