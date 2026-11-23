"""The agent catalog read from its directory: words for platforms, kinds and metric families, platform families, and
metric direction. Language only - what actually exists on an installation comes from NG via CatalogView. Word
matching is case/whitespace-insensitive but exact, no stemming or guessing."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Any, Iterable

from ..core.catalog_api import Direction
from .files import CatalogFiles, read_catalog_files


def fold(word: Any) -> str:
    """A word as the catalog compares it: lower case, surrounding space dropped, inner runs of space as one."""
    return " ".join(str(word or "").casefold().split())


@dataclass(frozen=True)
class AliasTarget:
    kind: str
    class_: str | None
    platform: str | None
    subsystem: str | None
    key: str | None
    family: str | None


@dataclass(frozen=True)
class AliasEntry:
    """A word and what it means (catalog.json AliasEntry)."""

    phrase: str
    target: AliasTarget
    source: str
    decision: str | None


@dataclass(frozen=True)
class ScopeWord:
    """A word that names a platform, a kind or a kind on one platform (catalog.json ScopeWord)."""

    phrase: str
    class_: str | None
    subsystem: str | None
    platform: str | None
    source: str

    @property
    def names_platform_only(self) -> bool:
        return self.platform is not None and self.subsystem is None

    @property
    def names_grain(self) -> bool:
        return self.platform is not None and self.subsystem is not None

    @property
    def names_kind_anywhere(self) -> bool:
        """A kind word without a platform: it names the kind on every platform (of its class, when it has one)."""
        return self.platform is None and self.subsystem is not None


@dataclass(frozen=True)
class FamilyDirection:
    family: str
    direction: Direction
    aliases: tuple[str, ...]
    source: str


@dataclass(frozen=True)
class PlatformFamily:
    family: str
    members: tuple[str, ...]
    names: dict[str, str]
    source: str


@dataclass(frozen=True)
class StateWord:
    """A state word on one platform and kind, and the value NG records for it under the kind's state property."""

    phrase: str
    platform: str
    kind: str
    property: str
    value: str
    source: str


@dataclass(frozen=True)
class Concept:
    """One thing an admin asks about (concepts.json): meaning, the admin's words, roles and how values add up."""

    concept: str
    name: str
    meaning: str
    admin_words: tuple[str, ...]
    roles: dict[str, str | None]
    dimensions: tuple[str, ...]
    aggregation: dict[str, Any]
    not_this: tuple[dict[str, str], ...]

    @property
    def words(self) -> str:
        """The concept's name as words ('capacity used')."""
        return self.concept.replace("_", " ")


@dataclass(frozen=True)
class Binding:
    """One NG key of a concept on a platform and kind (bindings.json), with what reading it right takes."""

    platform: str
    kind: str
    measure_kind: str
    key: str
    concept: str
    role: str
    evidence: str
    ng_unit: str | None = None
    variant: str | None = None
    unit_fix: dict[str, Any] | None = None
    label_fix: str | None = None
    check: dict[str, Any] | None = None
    do_not_use: dict[str, Any] | None = None
    invalid_values: str | None = None
    not_offered: str | None = None

    @property
    def proven(self) -> bool:
        """A value read on .40 or a collector line backs it; an unverified fix is never applied."""
        return self.evidence != "unverified"


@dataclass(frozen=True)
class Gap:
    """A concept NG does not collect on a platform or kind, or one that does not apply there (gaps.json)."""

    platform: str
    kind: str | None
    concept: str
    verdict: str
    reason: str


def _alias(raw: dict[str, Any]) -> AliasEntry:
    target = raw["target"]
    return AliasEntry(phrase=raw["phrase"], source=raw["source"], decision=raw["decision"],
                      target=AliasTarget(kind=target["kind"], class_=target["class"], platform=target["platform"],
                                         subsystem=target["subsystem"], key=target["key"], family=target["family"]))


def _scope_word(raw: dict[str, Any]) -> ScopeWord:
    return ScopeWord(phrase=raw["phrase"], class_=raw["class"], subsystem=raw["subsystem"], platform=raw["platform"],
                     source=raw["source"])


def _index(entries: Iterable[Any]) -> dict[str, list[Any]]:
    out: dict[str, list[Any]] = {}
    for entry in entries:
        out.setdefault(fold(entry.phrase), []).append(entry)
    return out


def _unique(values: Iterable[Any]) -> list[Any]:
    return list(dict.fromkeys(values))


class XbotCatalog:
    """Implements the core Catalog interface from the catalog files, plus a few readers the tools may use."""

    def __init__(self, files: CatalogFiles) -> None:
        self._files = files
        self._version = files.version
        self._aliases = [_alias(raw) for raw in files.entries.get("aliases", [])]
        self._scope_words = [_scope_word(raw) for raw in files.entries.get("scope_words", [])]
        self._directions = {
            fold(raw["family"]): FamilyDirection(family=raw["family"], direction=raw["direction"],
                                                 aliases=tuple(raw["aliases"]), source=raw["source"])
            for raw in files.entries.get("family_directions", [])}
        self._families = [PlatformFamily(family=raw["family"], members=tuple(raw["members"]),
                                         names=dict(raw["names"]), source=raw["source"])
                          for raw in files.entries.get("platform_families", [])]
        self._state_words = [StateWord(phrase=raw["phrase"], platform=raw["grain"]["platform"],
                                       kind=raw["grain"]["kind"], property=raw["property"], value=raw["value"],
                                       source=raw["source"]) for raw in files.entries.get("state_words", [])]
        self._concepts = {raw["concept"]: Concept(
            concept=raw["concept"], name=raw["name"], meaning=raw["meaning"], admin_words=tuple(raw["admin_words"]),
            roles={one["role"]: one["meaning"] for one in raw["roles"]}, dimensions=tuple(raw["unit"]["dimensions"]),
            aggregation=dict(raw["aggregation"]), not_this=tuple(raw["not_this"]))
            for raw in files.entries.get("concepts", [])}
        self._bindings: dict[tuple[str, str], list[Binding]] = {}
        self._concept_bindings: dict[tuple[str, str], list[Binding]] = {}
        for raw in files.entries.get("bindings", []):
            one = Binding(**{name: raw.get(name) for name in Binding.__dataclass_fields__})
            self._bindings.setdefault((one.platform, one.kind), []).append(one)
            self._concept_bindings.setdefault((one.concept, one.platform), []).append(one)
        self._gaps: dict[str, list[Gap]] = {}
        for raw in files.entries.get("gaps", []):
            gap = Gap(**{name: raw[name] for name in Gap.__dataclass_fields__})
            self._gaps.setdefault(gap.platform, []).append(gap)
        self._concept_words: dict[str, list[str]] = {}
        for concept in self._concepts.values():
            for word in (concept.concept, concept.words, *concept.admin_words):
                named = self._concept_words.setdefault(fold(word), [])
                if concept.concept not in named:
                    named.append(concept.concept)
        self._alias_index = _index(self._aliases)
        self._scope_index = _index(self._scope_words)
        # the platform keys and display names the catalog itself spells: family members and pinned platforms
        self._platform_words: dict[str, list[str]] = {}
        for family in self._families:
            for member in family.members:
                self._add_platform_word(member, member)
                if family.names.get(member):
                    self._add_platform_word(family.names[member], member)

    def _add_platform_word(self, word: str, platform: str) -> None:
        keys = self._platform_words.setdefault(fold(word), [])
        if platform not in keys:
            keys.append(platform)

    def platform_families(self) -> dict[str, list[str]]:
        return {family.family: list(family.members) for family in self._families}

    def platforms_by_word(self, word: str) -> list[str]:
        """Platforms a word names: a platform alias (hyper-v -> windows), or a key or display name of a family
        member. Words for a kind on a platform ('morpheus cluster') are kind words, not platform words."""
        said = fold(word)
        pinned = [one.platform for one in self._scope_index.get(said, []) if one.names_platform_only]
        return _unique([*pinned, *self._platform_words.get(said, [])])

    def kinds_by_word(self, word: str) -> list[tuple[str, str]]:
        """(platform, kind) pairs a word names on one platform. A kind word without a platform ('datacenter')
        needs the installation's platforms to become pairs: CatalogView answers it, this catalog does not."""
        return _unique((one.platform, one.subsystem) for one in self._scope_index.get(fold(word), [])
                       if one.names_grain)

    def family_direction(self, family: str) -> Direction | None:
        found = self._directions.get(fold(family))
        return found.direction if found else None

    def default_measure(self, platform: str, kind: str) -> str | None:
        """No default measure here: the only source would be a UI snapshot, which orders an offer but never
        decides a fact."""
        return None

    def catalog_version(self) -> str | None:
        return self._version

    @property
    def directory(self) -> Path:
        return self._files.directory

    def scope_words(self, word: str) -> list[ScopeWord]:
        """Every scope row a word matches, with its source, in file order."""
        return list(self._scope_index.get(fold(word), []))

    def kind_words_anywhere(self, word: str) -> list[ScopeWord]:
        """The rows that name a kind without a platform ('datacenter', 'file system')."""
        return [one for one in self._scope_index.get(fold(word), []) if one.names_kind_anywhere]

    def aliases(self, word: str) -> list[AliasEntry]:
        """The measure words (metric families, keys, properties) a word matches, with source and decision."""
        return list(self._alias_index.get(fold(word), []))

    def families_by_word(self, word: str) -> list[str]:
        """Metric families a word names: an alias row, or the family's own name."""
        said = fold(word)
        named = [one.target.family for one in self._alias_index.get(said, [])
                 if one.target.kind == "metric_family" and one.target.family]
        own = [found.family for key, found in self._directions.items() if key == said]
        return _unique([*named, *own])

    def direction_entry(self, family: str) -> FamilyDirection | None:
        return self._directions.get(fold(family))

    def family_of(self, platform: str) -> list[str]:
        """The families a platform belongs to (usually one)."""
        return [family.family for family in self._families if platform in family.members]

    def siblings(self, platform: str) -> list[str]:
        """The other members of every family the platform belongs to (veeam -> veeambr)."""
        return _unique(member for family in self._families if platform in family.members
                       for member in family.members if member != platform)

    def platform_names(self) -> dict[str, str]:
        """Display names the catalog carries (those of family members); NG's full list is in the metadata."""
        names: dict[str, str] = {}
        for family in self._families:
            names.update(family.names)
        return names

    def manifest(self) -> dict[str, Any]:
        return dict(self._files.manifest)

    def state_words(self, platform: str, kind: str) -> list[StateWord]:
        """The state words of one platform and kind, each with the value NG records for it, in file order."""
        return [one for one in self._state_words if one.platform == platform and one.kind == kind]


    def concept(self, name: str) -> Concept | None:
        return self._concepts.get(name)

    def concepts(self) -> list[Concept]:
        return list(self._concepts.values())

    def platform_keys(self) -> set[str]:
        """Every platform the concept files name (bindings and gaps), folded."""
        return ({platform.casefold() for platform, _kind in self._bindings}
                | {platform.casefold() for platform in self._gaps})

    def concepts_named(self, word: str) -> list[str]:
        """The concepts whose name or admin word the word is (folded, whole phrase): the model's word, never a
        person's sentence."""
        return list(self._concept_words.get(fold(word), []))

    def bindings_of(self, platform: str, kind: str, key: str | None = None,
                    measure_kind: str | None = None) -> list[Binding]:
        """The catalog's bindings on one platform and kind (of one key, metric or property, when given), in file
        order."""
        return [one for one in self._bindings.get((platform, kind), [])
                if (key is None or one.key == key) and (measure_kind is None or one.measure_kind == measure_kind)]

    def concept_bindings(self, concept: str, platform: str) -> list[Binding]:
        """The bindings of one concept on one platform, every kind of it, in file order."""
        return list(self._concept_bindings.get((concept, platform), []))

    def gaps_of(self, platform: str, kind: str | None = None, concept: str | None = None) -> list[Gap]:
        """What the catalog says NG does not collect (or what does not apply) on a platform; a gap without a kind
        holds for every kind of it."""
        return [one for one in self._gaps.get(platform, [])
                if (one.kind is None or kind is None or one.kind == kind)
                and (concept is None or one.concept == concept)]


def parts_of(catalog: Any, concept: Concept | None) -> list[str]:
    """The concepts a concept is made of: every role of it is a concept of its own (host load); else none."""
    roles = list(concept.roles) if concept is not None else []
    known = getattr(catalog, "concept", None)
    return roles if roles and known is not None and all(known(role) is not None for role in roles) else []


def load_catalog(config: Any = None, *, directory: str | Path | None = None) -> XbotCatalog:
    """Reads the catalog once at start; a broken catalog raises CatalogError. `config` is accepted for the entry
    point but not read yet."""
    return XbotCatalog(read_catalog_files(directory))
