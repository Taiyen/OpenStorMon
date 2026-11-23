"""What the person said about the scope of a turn (contract 1, scope kept): the runs of their sentence NG's
vocabulary reads as a class, platform or kind, and the objects they named or picked. One reading fills it
(tools.identity, from NG's vocabulary, never a pattern); the loop and the composer take it as it is and never read
the sentence again."""

from __future__ import annotations

from dataclasses import dataclass
import re
from typing import Any, Callable, Collection, Iterable, Literal, Mapping

#: What a run of the sentence was read as.
ReadAs = Literal["class", "platform", "kind"]
#: Where the ask came from: the sentence, the confirmed subject of the conversation (the sentence named no scope and
#: no object), the page the chat was opened from (neither of those), or nowhere.
AskSource = Literal["sentence", "working_state", "page", "none"]


@dataclass(frozen=True)
class ScopeWord:
    """One run of the sentence read through NG's vocabulary; a run with several readings is one ScopeWord each."""

    word: str  # as the person wrote it
    as_: ReadAs
    label: str
    class_: str | None
    platforms: tuple[str, ...]  # the platforms this reading covers
    kind: str | None = None
    #: read only once a slip in it was mended; it binds the answer like any word, when it has one reading
    mended: bool = False
    #: the platform, kind and NG's label of each kind the reading's platforms record, and of its named kinds
    records: tuple[tuple[str, str, str], ...] = ()
    #: kinds of other platforms that NG labels with the same name, which the name stands for as well
    named_kinds: tuple[tuple[str, str], ...] = ()
    #: the kinds the catalog pairs with the name as its own objects; the named kinds stand beside these only
    own_kinds: tuple[str, ...] = ()
    #: what XorMon's dictionary of vendors says of the word, said beside an answer about its platforms
    note: str = ""
    #: a vendor or model word: every platform it stands for is one the answer is about, whatever NG counts
    by_vendor: bool = False
    #: its platforms that hold other vendors' devices too, which XorMon does not tell apart: never a part to read
    shared: tuple[str, ...] = ()

    def several(self) -> bool:
        """Whether the name stands for more than one read."""
        return self.as_ == "platform" and (len(self.platforms) > 1 or bool(self.named_kinds))

    def records_kind(self, platform: str, kind: str) -> bool:
        return any((one, own) == (platform, kind) for one, own, _label in self.records)

    def label_of(self, platform: str, kind: str) -> str | None:
        return next((label for one, own, label in self.records if (one, own) == (platform, kind)), None)


@dataclass(frozen=True)
class MissingAnchor:
    """An explicit name whose complete lookup found nothing, with evidence and possible near-name choices."""

    name: str
    result_ref: str
    near_refs: tuple[str, ...] = ()


@dataclass(frozen=True)
class ScopeAsk:
    """What the person said about the scope in this turn."""

    words: tuple[ScopeWord, ...] = ()
    anchors: tuple[str, ...] = ()  # o_ refs the person named or picked in this turn
    source: AskSource = "none"
    missing: tuple[MissingAnchor, ...] = ()

    def settled(self) -> tuple[ScopeWord, ...]:
        """The words with one reading; a word read two ways binds nothing until the person says which."""
        readings: dict[str, int] = {}
        for one in self.words:
            readings[one.word] = readings.get(one.word, 0) + 1
        return tuple(one for one in self.words if readings[one.word] == 1)

    def platforms(self) -> frozenset[str]:
        return frozenset(platform for one in self.settled() if one.as_ == "platform" for platform in one.platforms)

    def classes(self) -> frozenset[str]:
        return frozenset(one.class_ for one in self.settled() if one.as_ == "class" and one.class_)

    def kinds(self) -> frozenset[str]:
        return frozenset(one.kind for one in self.settled() if one.as_ == "kind" and one.kind)

    def overrides_page(self, *, platform: str, kind: str, class_: str | None = None) -> bool:
        """A separately named scope takes precedence over an unrelated page's default object."""
        return bool((self.kinds() and kind not in self.kinds())
                    or (self.platforms() and platform not in self.platforms())
                    or (class_ and self.classes() and class_ not in self.classes()))

    def independent_kinds(self, sentence: str, missing_names: Iterable[str]) -> frozenset[str]:
        """A separately stated kind can survive a missing name in another clause.

        This is deliberately conservative: only an explicit global clause establishes a new scope.
        The vocabulary still comes from NG, not from a second list of platform or kind names.
        """
        from .words import says

        clauses = re.split(r"[;?\n]+|\band\s+(?=(?:how\s+many|which|list|show)\b)", sentence, flags=re.I)
        missing = tuple(missing_names)
        def global_clause(clause: str) -> bool:
            return (bool(re.search(r"\b(are there|in total|altogether|across all|in the installation)\b", clause, re.I))
                    and not re.search(r"\b(it|its|them|their|that|this|those|these|therein)\b", clause, re.I)
                    and not any(says(clause, name) for name in missing))

        return frozenset(word.kind for word in self.settled() if word.as_ == "kind" and word.kind
                         and any(says(clause, word.word) and global_clause(clause) for clause in clauses))

    def __bool__(self) -> bool:
        return bool(self.words or self.anchors or self.missing)


#: A turn whose sentence says nothing about the scope.
NO_ASK = ScopeAsk()


def _platforms_of(scope: Mapping[str, Any]) -> list[str]:
    one = scope.get("platform")
    several = scope.get("platforms") if isinstance(scope.get("platforms"), list) else []
    return [str(one)] if one else [str(value) for value in several if value]


def dropped_words(refused: Mapping[str, Any], sent: Mapping[str, Any], ask: ScopeAsk, *,
                  put_right: Mapping[str, Any] | None = None,
                  class_of: Mapping[str, str] | None = None) -> dict[str, Any]:
    """The scope words a call sent after a refusal left out that the person said and that the refused call carried,
    or its put-right scope added (detail.retry_with's scope: 'k8s_cluster' put right to Kubernetes' cluster): a
    platform or class they named, or the container they named (an anchor). A call may put its words right; it may
    not drop these. `class_of` maps a platform to its class, so a platform of the named class keeps the class. Empty
    when nothing said was dropped."""
    out: dict[str, Any] = {}
    right = put_right or {}
    was, now = list(dict.fromkeys(_platforms_of(refused) + _platforms_of(right))), _platforms_of(sent)
    said = [one for one in was if one in ask.platforms()]
    # a call that keeps any platform the person named drops none of them; nor does one reading another kind of the name
    if said and not set(now) & ask.platforms() and not _reads_named_kind(sent, ask):
        out.update({"platform": said[0]} if len(said) == 1 else {"platforms": said})
    classes = class_of or {}
    kept_class = sent.get("class") or next((classes.get(one) for one in now if classes.get(one)), None)
    carried = [one for one in (refused.get("class"), right.get("class")) if one in ask.classes()]
    if carried and not kept_class and not out:
        out["class"] = carried[0]
    container = refused.get("container_ref")
    if container and container in ask.anchors and not sent.get("container_ref"):
        out["container_ref"] = container
    return out


def _reads_named_kind(sent: Mapping[str, Any], ask: ScopeAsk) -> bool:
    now = _platforms_of(sent)
    return bool(sent.get("kind")) and any(kind == sent["kind"] and (not now or platform in now)
                                          for word in ask.settled() for platform, kind in word.named_kinds)


def family_left_out(sent: Mapping[str, Any], ask: ScopeAsk, siblings: Collection[str]) -> list[str]:
    """The platforms of a name the person said that a call reading others of them leaves out, among `siblings`."""
    now = _platforms_of(sent)
    kind = sent.get("kind")
    out: list[str] = []
    for word in ask.settled():
        if word.as_ == "platform" and word.several() and set(now) & set(word.platforms):
            kept = _kept_by_other_words(word, [(one, str(kind)) for one in now], ask)
            out += [one for one in word.platforms if one not in now and one in siblings and one not in word.shared
                    and kept((one, str(kind)))]
            if kind in word.own_kinds:
                # the other platforms the name stands for with this kind are read in the same call
                out += [one for one, other in word.named_kinds if other == kind and one not in now
                        and kept((one, other))]
    return list(dict.fromkeys(out))


def family_reads(word: ScopeWord, kind: str | None, siblings: Collection[str] | None = None) -> list[dict[str, Any]]:
    """The reads a name with several readings stands for, for one kind of it."""
    out: list[dict[str, Any]] = []
    on = [one for one in word.platforms if kind and word.records_kind(one, kind) and one not in word.shared
          and (siblings is None or one in siblings or word.by_vendor)]
    named = word.named_kinds if kind is None or kind in word.own_kinds else ()
    # the name's other platforms of the same kind are one read with its own
    on += [platform for platform, other in named if kind and other == kind and platform not in on]
    if on:
        out.append({"platform": on[0], "kind": kind} if len(on) == 1 else {"platforms": on, "kind": kind})
    out += [{"platform": platform, "kind": other} for platform, other in named if not (kind and other == kind)]
    return out


def family_left_unread(grains: Iterable[tuple[str, str]], ask: ScopeAsk,
                       siblings: Collection[str] | None = None) -> list[tuple[ScopeWord, list[dict[str, Any]]]]:
    """The reads each name with several readings still needs once the grains read a part of it."""
    held = list(dict.fromkeys(grains))
    out: list[tuple[ScopeWord, list[dict[str, Any]]]] = []
    for word in ask.settled():
        if not word.several():
            continue
        kinds = [kind for platform, kind in held if platform in word.platforms]
        named = [grain for grain in held if grain in word.named_kinds]
        if not kinds and not named:
            continue
        missing: list[dict[str, Any]] = []
        kept = _kept_by_other_words(word, held, ask)
        for kind in list(dict.fromkeys(kinds)) or list(word.own_kinds[:1]) or [None]:
            # beside a read of the name's own platforms, only a sibling NG counts objects of is asked for
            for scope in family_reads(word, kind, siblings if kinds else None):
                left = [grain for grain in _grains_of(scope) if grain not in held and kept(grain)]
                if left and _scope_of(left) not in missing:
                    missing.append(_scope_of(left))
        if missing:
            out.append((word, missing))
    return out


def family_whole(grains: Iterable[tuple[str, str]], ask: ScopeAsk,
                 siblings: Collection[str] | None = None) -> tuple[ScopeWord, list[tuple[str, str]]] | None:
    """The name the grains read only part of, with every platform and kind it holds, in the name's order."""
    held = list(dict.fromkeys(grains))
    for word, missing in family_left_unread(held, ask, siblings):
        # a read of what another platform or kind word of the sentence names is that word's part, so it stays as sent
        if _held_by_other_words(word, held, ask):
            continue
        if all(platform in word.platforms or (platform, kind) in word.named_kinds for platform, kind in held):
            whole = list(dict.fromkeys(held + [grain for scope in missing for grain in _grains_of(scope)]))
            return word, _in_name_order(word, whole)
    return None


def family_own_unnamed(held: Iterable[tuple[str, str]], named: Collection[tuple[str, str]],
                       ask: ScopeAsk) -> list[tuple[str, str]]:
    """The pairs of the name's own platforms that a read of the name's whole list holds and its call did not name."""
    grains = list(dict.fromkeys(held))
    for word in ask.settled():
        if word.several() and all(platform in word.platforms or (platform, kind) in word.named_kinds
                                  for platform, kind in grains):
            return [grain for grain in grains if grain[0] in word.platforms and grain not in named]
    return []


def _other_platforms(word: ScopeWord, ask: ScopeAsk) -> set[str]:
    """The platforms the sentence's other platform words name; the same name said twice is not another word."""
    return {platform for one in ask.settled() if one.as_ == "platform"
            and (one.platforms, one.named_kinds) != (word.platforms, word.named_kinds) for platform in one.platforms}


def _other_kinds(word: ScopeWord, ask: ScopeAsk) -> set[tuple[str, str]]:
    """The name's other kinds the sentence's kind words name; the name's own kind is its noun and bounds nothing."""
    return {(platform, one.kind) for one in ask.settled() if one.as_ == "kind" and one.kind
            and one.kind not in word.own_kinds for platform in one.platforms} & set(word.named_kinds)


def _held_by_other_words(word: ScopeWord, held: list[tuple[str, str]], ask: ScopeAsk) -> bool:
    """Whether every pair the grains read is one another platform or kind word of the sentence names."""
    platforms, kinds = _other_platforms(word, ask), _other_kinds(word, ask)
    return bool(platforms or kinds) and all(grain[0] in platforms or grain in kinds for grain in held)


def _kept_by_other_words(word: ScopeWord, held: list[tuple[str, str]],
                         ask: ScopeAsk) -> Callable[[tuple[str, str]], bool]:
    """The name's reads a part may leave out: all, or when other words hold the part only what they name."""
    if not _held_by_other_words(word, held, ask):
        return lambda _grain: True
    platforms, kinds = _other_platforms(word, ask), _other_kinds(word, ask)
    narrowed = {platform for platform, _kind in kinds}
    # a kind word narrows a platform word on its own platform; elsewhere each word names its own part
    return lambda grain: grain in kinds or (grain[0] in platforms and grain[0] not in narrowed)


def _in_name_order(word: ScopeWord, grains: list[tuple[str, str]]) -> list[tuple[str, str]]:
    """The name's own platforms first, then its other platforms of the same kind, then its other kinds."""
    own = next((kind for platform, kind in grains if platform in word.platforms), None)

    def rank(grain: tuple[str, str]) -> tuple[int, int]:
        platform, kind = grain
        if platform in word.platforms:
            return 0, word.platforms.index(platform)
        named = word.named_kinds.index(grain) if grain in word.named_kinds else len(word.named_kinds)
        return (1 if kind == own else 2), named

    return sorted(grains, key=rank)


def _grains_of(scope: Mapping[str, Any]) -> list[tuple[str, str]]:
    return [(platform, str(scope["kind"])) for platform in _platforms_of(scope)]


def _scope_of(grains: list[tuple[str, str]]) -> dict[str, Any]:
    platforms = [platform for platform, _kind in grains]
    kind = grains[0][1]
    return {"platform": platforms[0], "kind": kind} if len(platforms) == 1 else {"platforms": platforms, "kind": kind}


def outside_ask(grains: Iterable[tuple[str | None, str | None, str | None]], ask: ScopeAsk) -> list[tuple[str | None,
                                                                                                      str | None,
                                                                                                      str | None]]:
    """The (class, platform, kind) grains of rows that lie outside what the person said: another platform when they
    named platforms, another class when they named a class, another kind when they named a kind. Empty for an ask
    that names none of these."""
    platforms, classes, kinds = ask.platforms(), ask.classes(), ask.kinds()
    named = {grain for word in ask.settled() for grain in word.named_kinds}
    out = []
    for grain in dict.fromkeys(grains):
        class_, platform, kind = grain
        if (platform, kind) in named:
            continue
        if ((platforms and platform not in platforms) or (classes and not platforms and class_ not in classes)
                or (kinds and kind not in kinds)):
            out.append(grain)
    return out


__all__ = ["AskSource", "NO_ASK", "ReadAs", "ScopeAsk", "ScopeWord", "dropped_words", "family_left_out",
           "family_left_unread", "family_own_unnamed", "family_reads", "family_whole", "outside_ask"]
