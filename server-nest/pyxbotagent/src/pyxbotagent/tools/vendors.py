"""XorMon's dictionary of vendors and their models (public API hostcfg/vendors, open to every signed-in user): the
platform each model is monitored as. A vendor or model the person names is read as the platforms of this
installation its models are monitored as; a platform holds the devices of every model monitored as it, which XorMon
does not tell apart. Nothing here names a vendor: every word comes from the dictionary NG answers."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Callable, Iterable, Mapping, Sequence

from ..core.errors import NgError, Refusal
from ..core.words import words_of

#: NG's dictionary of vendors with their models; the same for every user of an installation.
VENDORS_PATH = "hostcfg/vendors"
VENDORS_PARAMS = {"include_models": "true"}
#: Where a metadata cache entry keeps the dictionary, read once while the entry lives.
_TABLE = "vendor_models"
#: The most models kept from one answer.
MAX_MODELS = 2000
#: The most other models a note names on one platform.
OTHERS_NAMED = 4


@dataclass(frozen=True)
class VendorModel:
    """One model of NG's dictionary: its vendor, its label, its class and the platform it is monitored as."""

    vendor: str
    vendor_label: str
    model: str
    label: str
    class_: str | None
    platform: str | None

    @property
    def said(self) -> str:
        """'Lenovo ThinkSystem DE series': the vendor's name before the model's, unless the model already says it."""
        if words_of(self.label)[:len(words_of(self.vendor_label))] == words_of(self.vendor_label):
            return self.label
        return f"{self.vendor_label} {self.label}"


@dataclass(frozen=True)
class VendorRead:
    """What a run of the person's words names in the dictionary: a vendor (with every vendor whose name begins with
    its name, 'Dell' and 'Dell EMC²') or some models of it."""

    written: str
    label: str
    models: tuple[VendorModel, ...]
    vendors: tuple[str, ...]
    whole_vendor: bool
    #: the vendor's platforms of the same kind left out with another class ('HPE volumes' keeps the storage ones)
    left_out: tuple[str, ...] = ()

    def platforms(self) -> list[str]:
        """The platforms its models are monitored as, in the dictionary's order."""
        return list(dict.fromkeys(one.platform for one in self.models if one.platform))

    def present(self, listed: Iterable[str]) -> list[str]:
        """Those of them this installation lists."""
        held = set(listed)
        return [one for one in self.platforms() if one in held]

    def keep(self, models: Iterable[VendorModel], said: str, left_out: Sequence[str] = ()) -> "VendorRead":
        """The same read kept to some of its models by the words said beside it ('Fujitsu storage')."""
        return VendorRead(self.written, f"{self.label} {said}", tuple(models), self.vendors, False, tuple(left_out))


def _plain_name(label: str) -> bool:
    """A vendor name written like an ordinary word ('Dell', 'Other'): read only where the person writes it as a name."""
    return len(words_of(label)) == 1 and label[:1].isupper() and label[1:].islower()


def _name_forms(label: str) -> set[tuple[str, ...]]:
    """A vendor's label as words, and with a mark that ends a word dropped ('Dell EMC²' is also 'Dell EMC')."""
    words = tuple(words_of(label))
    bare = tuple(word.rstrip("".join({ch for ch in word if not (ch.isascii() and ch.isalnum())})) for word in words)
    return {one for one in (words, bare) if one and all(one)}


class VendorDictionary:
    """The dictionary with its words indexed: vendor names (labels, never keys) and model labels, each as words."""

    def __init__(self, models: Iterable[VendorModel]) -> None:
        self.models = tuple(sorted(models, key=lambda one: (one.vendor_label.casefold(), one.label.casefold())))
        labels: dict[str, str] = {}
        for one in self.models:
            labels.setdefault(one.vendor, one.vendor_label)
        self.labels = labels
        #: vendor name as words -> (vendor key, written like an ordinary word)
        self.names: dict[tuple[str, ...], list[tuple[str, bool]]] = {}
        for vendor, label in labels.items():
            for form in _name_forms(label):
                self.names.setdefault(form, []).append((vendor, len(form) == 1 and _plain_name(label)))
        self.longest_name = max((len(one) for one in self.names), default=0)
        #: model label as words -> its models
        self.model_labels: dict[tuple[str, ...], list[VendorModel]] = {}
        for one in self.models:
            self.model_labels.setdefault(tuple(words_of(one.label)), []).append(one)

    def __bool__(self) -> bool:
        return bool(self.models)

    def family(self, vendor: str) -> list[str]:
        """The vendor and every vendor whose name begins with its name ('Dell' -> Dell, Dell EMC²)."""
        own = words_of(self.labels.get(vendor, ""))
        return [vendor, *(other for other, label in self.labels.items() if other != vendor and own
                          and words_of(label)[:len(own)] == own and len(words_of(label)) > len(own))]

    def _vendors_named(self, words: Sequence[str], named: Callable[[str], bool] | None) -> list[str]:
        found = self.names.get(tuple(words), [])
        return [vendor for vendor, plain in found if not plain or named is None or named(vendor)]

    def _models_of(self, vendors: Iterable[str]) -> list[VendorModel]:
        wanted = set(vendors)
        return [one for one in self.models if one.vendor in wanted]

    def _said_of(self, vendors: Sequence[str]) -> str:
        names = list(dict.fromkeys(self.labels[one] for one in vendors))
        return names[0] if len(names) == 1 else " and ".join([", ".join(names[:-1]), names[-1]])

    def models_of(self, vendor: str) -> list[VendorModel]:
        """The models of a vendor and of the vendors whose name begins with its name."""
        return self._models_of(self.family(vendor))

    def read(self, words: Sequence[str], cased: Sequence[str], plain: Callable[[str], bool], *,
             as_name: bool = False, mid_sentence: bool = False,
             confirmed: Callable[[list[VendorModel]], bool] | None = None) -> VendorRead | None:
        """What a run of words names: a vendor's name; a model's whole label of two words or more; or a vendor's
        name followed by its model's whole label, or by words of its models' labels that are no word of XorMon's
        own vocabulary ('Lenovo DE', never 'IBM storage'). A name written like an ordinary word ('Other') alone is
        the vendor only capitalised inside a sentence, or when `confirmed` finds the next word a kind or model of
        its platforms; `as_name` takes it whatever its case and place (a key the model sent). None when the words
        name none of these."""
        words, cased = list(words), list(cased)
        if not words:
            return None
        written = " ".join(cased)

        def named(vendor: str) -> bool:
            if as_name or (mid_sentence and cased[0][:1].isupper()):
                return True
            return confirmed is not None and confirmed(self.models_of(vendor))

        vendors = self._vendors_named(words, named)
        if vendors:
            family = list(dict.fromkeys(other for one in vendors for other in self.family(one)))
            return VendorRead(written, self._said_of(family), tuple(self._models_of(family)), tuple(family), True)
        if len(words) > 1 and tuple(words) in self.model_labels:
            models = self.model_labels[tuple(words)]
            label = models[0].said if len({one.vendor for one in models}) == 1 else models[0].label
            return VendorRead(written, label, tuple(models), tuple(dict.fromkeys(one.vendor for one in models)), False)
        for size in range(min(self.longest_name, len(words) - 1), 0, -1):
            # the model words after the name say it is the vendor, whatever its case
            vendors = self._vendors_named(words[:size], None)
            if not vendors:
                continue
            rest = words[size:]
            family = list(dict.fromkeys(other for one in vendors for other in self.family(one)))
            models = self._models_of(family)
            exact = [one for one in models if words_of(one.label) == rest]
            loose = [one for one in models if all(word in words_of(one.label) for word in rest)] if all(
                plain(word) for word in rest) else []
            chosen = exact or loose
            if chosen and len(chosen) < len(models):
                label = chosen[0].said if len(chosen) == 1 else written
                return VendorRead(written, label, tuple(chosen), tuple(dict.fromkeys(one.vendor for one in chosen)),
                                  False)
        return None

    def others_on(self, platform: str, read: VendorRead) -> list[str]:
        """The models of other reads monitored as the same platform, by their vendor's and their own name."""
        mine = set(read.models)
        return list(dict.fromkeys(one.said for one in self.models if one.platform == platform and one not in mine))


NO_DICTIONARY = VendorDictionary(())


def _rows(answer: Any) -> list[dict[str, Any]]:
    data = answer.get("data") if isinstance(answer, dict) and "data" in answer else answer
    return [row for row in data if isinstance(row, dict)] if isinstance(data, list) else []


def _text(value: Any) -> str:
    return str(value).strip() if isinstance(value, (str, int)) else ""


def dictionary_of(answer: Any) -> VendorDictionary:
    """The dictionary from NG's answer: vendors, each with its models."""
    models: list[VendorModel] = []
    for vendor in _rows(answer):
        key, label = _text(vendor.get("vendor_key")), _text(vendor.get("vendor_label") or vendor.get("label"))
        for row in vendor.get("models") or [] if isinstance(vendor.get("models"), list) else []:
            if not isinstance(row, dict) or len(models) >= MAX_MODELS:
                continue
            model, said = _text(row.get("model_key")), _text(row.get("label"))
            if key and label and model and said:
                models.append(VendorModel(key, label, model, said, _text(row.get("class")) or None,
                                          _text(row.get("hw_type")) or None))
    return VendorDictionary(models)


def _table(view: Any) -> dict[Any, Any] | None:
    entry = getattr(view, "entry", None)
    if entry is None or not hasattr(entry, "__dict__"):
        return None
    table = vars(entry).get(_TABLE)
    return table if table is not None else vars(entry).setdefault(_TABLE, {})


def dictionary_held(view: Any) -> VendorDictionary:
    """The dictionary the metadata cache entry holds; empty when none was read."""
    table = _table(view)
    held = table.get("dictionary") if table is not None else None
    return held if isinstance(held, VendorDictionary) else NO_DICTIONARY


def read_dictionary(tctx: Any, view: Any, ng: Any) -> VendorDictionary:
    """The dictionary, read from NG once while the cache entry lives, for a turn with a sentence and an NG that
    names its definitions revision; an NG without the door keeps none, a failed read is tried again next turn."""
    table = _table(view)
    if table is None:
        return NO_DICTIONARY
    held = table.get("dictionary")
    if isinstance(held, VendorDictionary):
        return held
    turn = (str(tctx.call.installation_id), str(tctx.call.thread_id), tctx.call.turn_seq)
    if not tctx.sentence or not getattr(view, "versioned", False) or turn in table:
        return NO_DICTIONARY
    try:
        answer = ng.get(VENDORS_PATH, VENDORS_PARAMS)
    except (NgError, Refusal) as exc:
        if isinstance(exc, NgError) and exc.status in (403, 404, 405):
            table["dictionary"] = NO_DICTIONARY
        else:
            table[turn] = NO_DICTIONARY
        return NO_DICTIONARY
    table["dictionary"] = found = dictionary_of(answer)
    return found


def _listed(names: Sequence[str]) -> str:
    return names[0] if len(names) == 1 else ", ".join(names[:-1]) + " and " + names[-1]


def _named_some(names: Sequence[str]) -> str:
    shown = list(names[:OTHERS_NAMED])
    if len(names) > len(shown):
        return ", ".join(shown) + f" and {len(names) - len(shown)} more"
    return _listed(shown)


def monitored_said(dictionary: VendorDictionary, read: VendorRead, present: Sequence[str],
                   name_of: Callable[[str], str]) -> str:
    """'XorMon monitors Lenovo ThinkSystem DE series as E-series; E-series also holds NetApp E/EF series devices,
    which XorMon does not tell apart here.'"""
    said = f"XorMon monitors {read.label} as {_listed([name_of(one) for one in present])}"
    shared = [(one, dictionary.others_on(one, read)) for one in present]
    shared = [(one, others) for one, others in shared if others]
    if not shared:
        return said + "."
    held = "; ".join(f"{name_of(one)} also holds {_named_some(others)} devices" for one, others in shared)
    return f"{said}; {held}, which XorMon does not tell apart here."


def unmonitored_said(read: VendorRead, name_of: Callable[[str], str | None],
                     areas: Mapping[str, tuple[str, bool]]) -> str:
    """'XorMon monitors no Lenovo ThinkSystem DE series in this installation: nothing in the Storage area is
    monitored here.' `name_of` is XorMon's name of a platform it does not list (None when unknown); `areas` maps a
    class to its label and whether anything of it is monitored."""
    said = f"XorMon monitors no {read.label} in this installation"
    platforms = read.platforms()
    if not read.models:
        return f"{said}."
    if not platforms:
        return f"{said}; XorMon has no platform for {read.label}."
    classes = list(dict.fromkeys(one.class_ for one in read.models if one.platform and one.class_))
    idle = [areas[one][0] for one in classes if one in areas and not areas[one][1]]
    if classes and len(idle) == len(classes):
        return f"{said}: nothing in the {_listed(idle)} area{'s' if len(idle) > 1 else ''} is monitored here."
    names = [name_of(one) for one in platforms]
    if all(names):
        return f"{said}; {read.label} would be monitored as {_listed([str(one) for one in names])}."
    return f"{said}."


def also_vendor_said(read: VendorRead, others: Sequence[str], reading: str, name_of: Callable[[str], str]) -> str:
    """'NetApp is also a vendor in XorMon, whose models are monitored as E-series and StorageGrid as well; this
    answer reads NetApp as the platform NetApp only.'"""
    return (f"{read.written} is also a vendor in XorMon, whose models are monitored as "
            f"{_listed([name_of(one) for one in others])} as well; this answer reads {read.written} as {reading} only.")


__all__ = ["NO_DICTIONARY", "VENDORS_PARAMS", "VENDORS_PATH", "VendorDictionary", "VendorModel", "VendorRead",
           "also_vendor_said", "dictionary_held", "dictionary_of", "monitored_said", "read_dictionary",
           "unmonitored_said"]
