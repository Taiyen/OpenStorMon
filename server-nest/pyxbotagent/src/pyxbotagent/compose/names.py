"""Names things for the composer: measures from NG's label/key, and objects - merging alternate-view rows, telling
objects of one name apart by where they are, and look-alike option labels by parent, platform or id tail."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Mapping, Sequence

from ..core.period import STATISTIC_WORDS
from ..core.refs import MeasureRef, ObjectRef, Parent
from ..core.words import MIN_FOLDED_CHARS, compound_words, same_word, words_of

# spelling for key words folded into a name; other words just get capitalized
HEAD_SPELLING = {
    "cpu": "CPU", "vcpu": "vCPU", "gpu": "GPU", "mem": "Memory", "net": "Network", "io": "IO", "iops": "IOPS",
    "lan": "LAN", "san": "SAN", "fc": "FC", "ram": "RAM", "vm": "VM", "db": "DB", "sql": "SQL", "nfs": "NFS",
    "hba": "HBA", "nic": "NIC", "tcp": "TCP", "udp": "UDP", "lun": "LUN", "ssd": "SSD", "hdd": "HDD",
}
MAX_HEAD_WORDS = 2

# (platform, view kind) -> (object kind, id separator) for NG's duplicate-view rows
VIEW_KINDS: dict[tuple[str, str], tuple[str, str]] = {("vmware", "esxi_vm"): ("vm", "_vm_")}

LABEL_SEPARATOR = " · "
MIN_ID_TAIL = 6


def key_words(key: Any) -> str:
    """A key NG gave no label for, said as words: 'port_mapping' -> 'port mapping', 'hwType' -> 'hw type'."""
    text = " ".join(str(key or "").split())
    out = []
    for index, char in enumerate(text):
        if char in "_-":
            out.append(" ")
        elif char.isupper() and index and text[index - 1].islower():
            out.append(" " + char.lower())
        else:
            out.append(char)
    return " ".join("".join(out).split())


def _key_words(key: str | None) -> list[str]:
    """The words of a metric key or family: cpu_usage_proc -> [cpu, usage, proc]."""
    return words_of(" ".join(str(key or "").replace("_", " ").replace("-", " ").replace(".", " ").split()))


def _said_by(word: str, label_words: Sequence[str]) -> bool:
    """True when a label word says the key word: the same word or its plural ('library' in 'libraries'), or one the
    other begins ('mem' in 'memory')."""
    for said in label_words:
        if said == word or _plural_ies(said, word):
            return True
        if len(word) >= 3 and said.startswith(word):
            return True
        if len(said) >= 3 and word.startswith(said):
            return True
    return False


def _plural_ies(one: str, other: str) -> bool:
    short, long_ = sorted((one, other), key=len)
    return len(short) >= MIN_FOLDED_CHARS and short.endswith("y") and long_ == short[:-1] + "ies"


def _spell(word: str, first: bool) -> str:
    if word in HEAD_SPELLING:
        return HEAD_SPELLING[word]
    return word[:1].upper() + word[1:] if first else word


def _lower_first(label: str) -> str:
    """A label run on after a head word: its first word lowered, unless it is written in capitals ('CPU %')."""
    first = label.split(" ", 1)[0]
    if len(first) > 1 and first[0].isupper() and first[1:].islower():
        return first.lower() + label[len(first):]
    return label


def _named_from(measure: MeasureRef) -> str | None:
    """Key to name from; a family ref (no key) is named from its family instead."""
    return measure.key or measure.family


def _named_words(measure: MeasureRef) -> list[str]:
    return [one for one in _key_words(_named_from(measure)) if not one.isdigit()]


def _said_at(words: Sequence[str], label: str) -> int | None:
    """Where the first key word the label says stands among the key's words; None when it says none. Words written
    together say the same as apart: 'SD-WAN' and 'L2 Hit' say 'sdwan' and 'l2hit', 'BBCredits' says 'bb credits'."""
    said = words_of(label)
    label_words = (said + ["".join(pair) for pair in zip(said, said[1:])]
                   + ["".join(parts) for parts in compound_words(label) if len(parts) > 1])
    return next((index for index, word in enumerate(words)
                 if _said_by(word, label_words) or "".join(words[index:index + 2]) in said), None)


def _head(measure: MeasureRef, label: str) -> str | None:
    """The key words a label leaves unsaid in front of it, spelled; None when the label says them. A label saying
    none of them takes the key's first word, which tells it from the kind's other measures of that label ('Blob
    availability %' beside 'Queue availability %')."""
    words = _named_words(measure)
    if len(words) < 2 and measure.key:
        return None  # a one-word key names itself; its label says it or says something better
    said_at = _said_at(words, label)
    head = words[:said_at] if said_at is not None else words[:1]
    head = head[:MAX_HEAD_WORDS]
    if not head:
        return None
    return " ".join(_spell(word, index == 0) for index, word in enumerate(head))


def _statistics(label: str) -> set[str]:
    """The peak or low a label says; an average is left out ('one-minute averages' is a load, not a statistic)."""
    return {STATISTIC_WORDS[word] for word in words_of(label) if STATISTIC_WORDS.get(word) in ("max", "min")}


def measure_name(measure: MeasureRef) -> str:
    """Measure name for a sentence: label with unsaid key words prefixed ('CPU usage'), NG's fuller name when the
    label says none of the key's words ('CPU %' for 'Usage') or a peak the label leaves out ('CPU % (Peak)' for
    'CPU'), or the key/family spelled out when there's no label."""
    label = (measure.label or measure.shortcut or "").strip()
    if not label:
        words = _key_words(_named_from(measure))
        if not words:
            return measure.ref
        return " ".join(_spell(word, index == 0) for index, word in enumerate(words))
    fuller = " ".join((getattr(measure, "long_label", None) or "").split())
    words = _named_words(measure)
    if fuller and fuller.casefold() != label.casefold() and words and _said_at(words, label) is None:
        return fuller
    # 'CPU' beside 'CPU % (Peak)': the peak is a statistic the label leaves out
    if fuller and _statistics(fuller) - _statistics(label):
        return fuller
    head = _head(measure, label)
    return f"{head} {_lower_first(label)}" if head else label


def asked_otherwise(measure: MeasureRef) -> str | None:
    """The person's words for a measure when they are its key's words but not the name it is shown by ('Drives With
    Cartridge' for 'Used Drives'); None otherwise, so no word NG does not use is ever quoted back."""
    phrase = " ".join((measure.origin.phrase or "").split())
    asked, keyed = words_of(phrase), _key_words(measure.key)
    if not asked or not keyed or not all(any(same_word(word, one) for one in keyed) for word in asked):
        return None
    shown = words_of(measure_name(measure))
    return None if all(_said_by(word, shown) for word in asked) else phrase


def viewed_item(obj: ObjectRef) -> tuple[str, str] | None:
    """(object kind, object item id) an object ref is a second view of, or None."""
    rule = VIEW_KINDS.get((obj.platform, obj.kind))
    if rule is None:
        return None
    kind, separator = rule
    if separator not in obj.item_id:
        return None
    tail = obj.item_id.rsplit(separator, 1)[1]
    return (kind, tail) if tail else None


@dataclass
class Merged:
    """One object among several refs: the ref kept, and the refs that are views of the same object."""

    kept: ObjectRef
    views: list[ObjectRef] = field(default_factory=list)

    @property
    def refs(self) -> list[str]:
        return [self.kept.ref] + [one.ref for one in self.views]


def merge_views(objects: Sequence[ObjectRef]) -> list[Merged]:
    """Groups refs by the object they're a view of, first-seen order; a view without its object stays standalone."""
    view_of: dict[str, str] = {}
    for obj in objects:
        seen = viewed_item(obj)
        if seen is None:
            continue
        kind, item_id = seen
        target = next((one for one in objects if one.platform == obj.platform and one.kind == kind
                       and one.item_id == item_id), None)
        if target is not None:
            view_of[obj.ref] = target.ref
    groups: dict[str, Merged] = {}
    order: list[str] = []
    by_ref = {obj.ref: obj for obj in objects}
    for obj in objects:
        kept_ref = view_of.get(obj.ref, obj.ref)
        if kept_ref not in groups:
            groups[kept_ref] = Merged(kept=by_ref[kept_ref])
            order.append(kept_ref)
        if obj.ref != kept_ref:
            groups[kept_ref].views.append(obj)
    return [groups[ref] for ref in order]


def distinct_objects(objects: Sequence[ObjectRef]) -> int:
    """How many objects the refs are, a view and its object counted once."""
    return len(merge_views(objects))


def kind_words(obj: ObjectRef, names: Any = None) -> str:
    """Object's kind label (NG metadata, then DisplayNames), else its key said as words."""
    return labelled_kind(obj, names) or key_words(obj.kind)


def labelled_kind(obj: Any, names: Any = None) -> str | None:
    """Object's kind as NG labels it; None when NG gives no label."""
    return getattr(obj, "kind_label", None) or _said_kind(names, obj.platform, obj.kind)


def platform_words(platform: str | None, names: Any = None) -> str | None:
    """Platform label from DisplayNames, else its key said as words."""
    if not platform:
        return platform
    said = names.platform_label(platform) if names is not None else None
    return said or key_words(platform)


def _said_kind(names: Any, platform: str | None, kind: str | None) -> str | None:
    if names is None or not platform or not kind:
        return None
    return names.kind_label(platform, kind)


def kind_words_of(platform: str | None, kind: str, held: Sequence[ObjectRef]) -> str:
    """Label for a kind with no single object to carry it: borrowed from a held ref of that kind, else the key."""
    for obj in held:
        if obj.kind == kind and (platform is None or obj.platform == platform) and obj.kind_label:
            return obj.kind_label
    return key_words(kind)


def object_label(name: str, kind: str | None, platform: str | None, parent: str | None) -> str:
    """How an option names an object: name · kind · platform · under parent; a word already said (a kind NG labels
    as its platform) is said once."""
    parts: list[str] = []
    for part in (name, kind, platform):
        if part and _folded(part) not in {_folded(one) for one in parts}:
            parts.append(part)
    if parent:
        parts.append(f"under {parent}")
    return LABEL_SEPARATOR.join(parts)


def label_parts(merged: Merged, names: Any = None) -> tuple[str, list[str]]:
    """Base label plus extras (hosts from merged view rows, then a kind NG gives no label for) that can be appended
    to disambiguate it."""
    obj = merged.kept
    kind = labelled_kind(obj, names)
    base = object_label(obj.name, kind, platform_words(obj.platform, names), obj.parent.name if obj.parent else None)
    extras = []
    for view in merged.views:
        host = view.parent.name if view.parent else None
        if host and host != (obj.parent.name if obj.parent else None):
            extras.append(f"on {host}")
    if not kind and obj.kind:
        extras.append(key_words(obj.kind))
    return base, list(dict.fromkeys(extras))


def _id_tails(item_ids: Sequence[str]) -> list[str]:
    """The shortest ends (at least MIN_ID_TAIL characters) that tell these item ids apart."""
    longest = max(len(one) for one in item_ids)
    for size in range(MIN_ID_TAIL, longest + 1):
        tails = [one[-size:] for one in item_ids]
        if len(set(tails)) == len(tails):
            return tails
    return list(item_ids)


def _folded(text: str) -> str:
    return " ".join(text.casefold().split())


def container_part(container: Parent, names: Any = None, platform: str | None = None) -> str:
    """Container's label: its kind (via DisplayNames if held) followed by its name; its name alone when NG gives the
    kind no label. The kind is labelled on the container's own platform when NG named it (a FortiGate above a
    FortiSwitch), else on `platform`."""
    kind = _said_kind(names, container.platform or platform, container.kind)
    return f"{kind} {container.name}" if kind else container.name


def _telling_container(members: Sequence[Sequence[Parent]]) -> str | None:
    """Nearest shared container kind whose name differs between members; containers are ordered nearest-first."""
    if len(members) < 2 or not all(members):
        return None
    by_kind = [{one.kind: one.name for one in reversed(held) if one.kind} for held in members]
    for container in members[0]:
        kind = container.kind
        if not kind or not all(kind in held for held in by_kind):
            continue
        if len({_folded(held[kind]) for held in by_kind}) > 1:
            return kind
    return None


def _clashes(labels: Sequence[str]) -> list[list[int]]:
    """Groups of positions whose labels read alike."""
    groups: dict[str, list[int]] = {}
    for index, label in enumerate(labels):
        groups.setdefault(_folded(label), []).append(index)
    return [group for group in groups.values() if len(group) > 1]


def distinct_labels(options: Sequence[tuple[str, list[str], str | None]],
                    containers: Sequence[Sequence[Parent] | None] | None = None, *, names: Any = None,
                    platforms: Sequence[str | None] | None = None, ids: bool = True) -> list[str]:
    """Disambiguates look-alike labels by adding, in order: the extras of each level where they differ inside the
    clash, then differing container names (repeated until no clash remains), then - only with `ids`, for the options
    of a question - item-id tails."""
    labels = [label for label, _extras, _item in options]
    above = list(containers or [None] * len(options))

    def clashes() -> list[list[int]]:
        return _clashes(labels)

    depth = max((len(extras) for _label, extras, _item in options), default=0)
    for level in range(depth):
        for group in clashes():
            said = [options[index][1][level] if level < len(options[index][1]) else "" for index in group]
            if len({_folded(one) for one in said}) < 2:
                continue  # the same for all of them: it tells nothing apart
            for index, extra in zip(group, said):
                if extra:
                    labels[index] += LABEL_SEPARATOR + extra
    told = True
    while told:
        told = False
        for group in clashes():
            kind = _telling_container([above[index] or [] for index in group])
            if kind is None:
                continue
            for index in group:
                held = next(one for one in above[index] or [] if one.kind == kind)
                labels[index] += LABEL_SEPARATOR + container_part(
                    held, names, platforms[index] if platforms and index < len(platforms) else None)
            told = True
    for group in clashes() if ids else ():
        tails = [options[index][2] for index in group]
        if all(tails) and len(set(tails)) == len(tails):
            for index, tail in zip(group, _id_tails([str(one) for one in tails])):
                labels[index] += f"{LABEL_SEPARATOR}id …{tail}"
    return labels


def place_words(parents: Sequence[str | None], above: Sequence[Sequence[Parent] | None]) -> list[str]:
    """For objects that wear one name, where each one is, as far as it tells them apart: 'on <parent>' when their
    parents differ, then 'under <container>' at the nearest level above whose names differ (said after the parent,
    repeated while objects still read alike). '' for an object nothing NG records tells from the others."""
    words = [""] * len(parents)
    if len({_folded(one or "") for one in parents}) > 1:
        words = [f"on {one}" if one else "" for one in parents]
    told = True
    while told:
        told = False
        for group in _clashes(words):
            kind = _telling_container([above[index] or [] for index in group])
            if kind is None:
                continue
            for index in group:
                held = next(one for one in above[index] or [] if one.kind == kind)
                start = words[index] or (f"on {parents[index]}" if parents[index] else "")
                words[index] = f"{start} under {held.name}".strip()
            told = True
    return words


def shown_names(objects: Sequence[Any], names: Any = None, parents: Mapping[str, str] | None = None,
                above: Mapping[str, Sequence[Parent] | None] | None = None) -> dict[str, str]:
    """ref -> display name for each object. Objects of one name are told apart by where they are (place_words: the
    parent - the read's own before the ref's - then what is above it), then by kind or platform where those differ;
    never by an id. A duplicate ref is shown once."""
    unique = list({obj.ref: obj for obj in objects}.values())
    labels = [obj.name for obj in unique]
    for group in _clashes(labels):
        members = [unique[index] for index in group]
        held = [getattr(obj, "parent", None) for obj in members]
        said = place_words([(parents or {}).get(obj.ref) or (one.name if one is not None else None)
                            for obj, one in zip(members, held)],
                           [(above or {}).get(obj.ref) or getattr(obj, "containers", None) for obj in members])
        for index, words in zip(group, said):
            if words:
                labels[index] = f"{labels[index]} {words}"
    options = [(label, [kind_words(obj, names), platform_words(obj.platform, names) or ""], None)
               for obj, label in zip(unique, labels)]
    return {obj.ref: label for obj, label in zip(unique, distinct_labels(options, ids=False))}
