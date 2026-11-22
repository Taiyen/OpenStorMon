"""The catalog as one user sees it: the catalog's words (hyper-v, storage array, ...) over NG's own platforms and
kinds for that user. Nothing is filtered away - a catalog pair NG doesn't list is still answered, and the caller
checks it against NG."""

from __future__ import annotations

from typing import Any, Iterable

from ..core.catalog_api import Catalog, Direction
from ..core.context import CallContext
from ..core.protocols import NgClient
from .catalog import fold
from .metadata import MetadataView, NgMetadataCache, grain_default_of, metadata_for


def _unique(values: Iterable[Any]) -> list[Any]:
    return list(dict.fromkeys(values))


class CatalogView:
    """Implements the core Catalog interface over a catalog and one user's NG metadata."""

    def __init__(self, catalog: Catalog, metadata: MetadataView) -> None:
        self.catalog = catalog
        self.metadata = metadata

    def platform_families(self) -> dict[str, list[str]]:
        return self.catalog.platform_families()

    def platforms_by_word(self, word: str) -> list[str]:
        """The catalog's platform words, then NG's platform keys and display labels spelled the same way."""
        said = fold(word)
        from_ng = [key for key, label in self._platform_words() if said in (fold(key), fold(label))]
        return _unique([*self.catalog.platforms_by_word(word), *from_ng])

    def kinds_by_word(self, word: str) -> list[tuple[str, str]]:
        """The catalog's pairs, its kind words spread over NG's platforms, then NG's own kind keys/labels spelled
        the same way."""
        said = fold(word)
        kinds = self.metadata.kinds_by_platform()
        pairs: list[tuple[str, str]] = list(self.catalog.kinds_by_word(word))
        anywhere = getattr(self.catalog, "kind_words_anywhere", None)
        for row in (anywhere(word) if callable(anywhere) else []):
            for platform, keys in kinds.items():
                if row.subsystem in keys and (row.class_ is None or self.metadata.class_of(platform) == row.class_):
                    pairs.append((platform, row.subsystem))
        for platform in kinds:
            for kind in self.metadata.kinds(platform):
                key, label = str(kind.get("subsystem") or ""), str(kind.get("label") or "")
                if said and said in (fold(key), fold(label)):
                    pairs.append((platform, key))
        return _unique(pairs)

    def family_direction(self, family: str) -> Direction | None:
        return self.catalog.family_direction(family)

    def families_by_word(self, word: str) -> list[str]:
        """The catalog's word table as it is: which family NG puts a measure in is on NG's own rows, so the view
        adds nothing here."""
        return self.catalog.families_by_word(word)

    def default_measure(self, platform: str, kind: str) -> str | None:
        """The kind's usual measure per NG's metadata (grain_default), else the catalog's (which has none)."""
        return (grain_default_of(self.metadata.metrics(platform, kind))
                or self.catalog.default_measure(platform, kind))

    def catalog_version(self) -> str | None:
        return self.catalog.catalog_version()

    def ng_metadata_version(self) -> str:
        return self.metadata.version

    def platform_names(self) -> dict[str, str]:
        """NG's display labels, with the catalog's names for platforms NG gives no label."""
        own = getattr(self.catalog, "platform_names", None)
        names = dict(own()) if callable(own) else {}
        names.update(self.metadata.platform_names())
        return names

    def siblings(self, platform: str) -> list[str]:
        """The other members of the platform's families (veeam -> veeambr)."""
        return _unique(member for members in self.platform_families().values() if platform in members
                       for member in members if member != platform)

    def _platform_words(self) -> list[tuple[str, str]]:
        names = self.metadata.platform_names()
        return [(key, names.get(key, key)) for key in self.metadata.platform_keys()]


def catalog_for(catalog: Catalog, ctx: CallContext, ng: NgClient, *,
                cache: NgMetadataCache | None = None) -> CatalogView:
    """The catalog the calling user sees: `catalog` over the user's NG metadata from the process cache (or
    `cache`)."""
    return CatalogView(catalog, metadata_for(ctx, ng, cache=cache))
