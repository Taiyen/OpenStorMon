"""Identity and scope: the tools that turn words into verified object refs and say what a scope can mean.

search_objects, find_by_address, list_objects, capabilities, platforms and devices. The laws they share:

- An object ref is made only from an NG answer and names exactly one NG item. Its status is set here, by code.
  How many objects the same words matched is counted on the search without the model's scope: a scope narrows
  what is listed, never the status. A ref is determined only when that search matched one object, or when a word
  the user actually wrote (a platform, a kind, a parent) singles it out among the matches; everything else stays
  a candidate. A ref the user already confirmed (or the page the chat was opened from) is never lowered again.
- The name the user wrote decides which objects are candidates at all, not the words the model searched. When the
  user's sentence says the searched words only inside the whole name of some matches ('SIM' inside 'SIM - vmware'),
  the model shortened the name: only the objects wearing that whole name are candidates, counted apart from the
  objects that merely contain the searched words. And among matches, an object whose whole name the sentence says
  outranks any object that platform, kind or parent words single out; a parent's name that is the whole name of
  one of the matches names that match, never its children.
- An object and the second views NG keeps of it (an ESXi VM row is the VM as its host reports it) are one object:
  one candidate, one status, counted once. Each row keeps its own ref - the view stays a grain its measures can be
  read on - but a view never turns one object into a choice between two. Only NG's own link folds them, never a
  name that looks alike.
- A platform and a kind are checked against what NG itself lists before a listing is asked for, so a typo or a pair
  NG never puts together is refused with the words that do exist - an empty listing is never read from a wrong
  word. A named platform says its class (NG lists each platform under one class): a class word beside it that is
  not the platform's own is read as the platform's class and said in a note, never refused, since the platform and
  the kind decide the set; the scope is kept as it was read. Suggestions for an unknown platform word come from the catalog's words and from NG's own names, and the
  refusal says that an unknown word says nothing about what is monitored. Sibling platforms of the same family (from
  the catalog) that the answer does not cover are named beside it; a family is a relation between platforms, never
  a word for them: its key names the one platform of that key, not its siblings.
- A listing's selection keeps exactly what NG listed for the checked scope - read whole, in NG's order, with NG's
  count - and its recipe is that scope alone unless names or conditions cut it, so a later read can name the whole
  set again by that scope in one NG call instead of listing its ids.
- A listing answers one page; the whole set is a selection (s_) and a stored result (r_). A count of zero carries
  the same stated meaning as an empty listing, and a count asked alone says that no rows were read.
- An address search that matches a set of addresses (prefix, suffix, contains, range, subnet) is a listing: the
  set it found, never a question which one. Only eq asks for one address. A range is read between two whole
  addresses; a part of an address is never filled in.
- One reader of the words that narrow a listing serves every listing (said_vocabulary): a word of the person that
  names a class, a platform or a kind is never passed over. A set read by a name or an address operation without a
  scope is narrowed to what the words said before the name or the address name among the objects found
  ("datastores which start with vmfs" are the datastores, not the volumes wearing the words); a word that names a
  class and a kind at once ("containers") is refused with both readings and how many objects each names, never read
  as one of them for the person, also when it is misspelled by one slip of the hand. A listing whose call sent one
  reading - a scope, a class, the devices of a class - says the other one beside its answer. A word that names
  nothing found narrows nothing, and a sentence that names nothing asks nothing of NG's definitions.
- A listing whose conditions kept nothing has not yet said that none passed: the values NG records for their keys
  are read once and every object is judged by them (the same law as a narrowing's): "none passed" is then the
  listing's result, and a word no object carries is said beside it with the values the objects do carry - never
  refused, never swapped for another word. A set NG's configuration door cannot name by its scope (under a
  container, named objects) is listed once without the conditions and judged by its members' ids; a set that holds
  no object at all is recorded as such (set_size 0), so its emptiness is said as the set's absence.
- Every stored object row carries NG's labels beside the keys and the path of its page (display_fields), written
  once from the metadata the read already has; the model's page of a row leaves them out. An address search that
  lists a set shows, per object, the addresses NG matched (its ips).
- An answer that found nothing carries its stated meaning (empty) and names a stored result that carries the very
  same statement, so "nothing" can be told to the person exactly as the tool said it and never more strongly. That
  holds for a name or an address found nowhere and for an offer of measures with nothing of the asked kind or
  word ("NG's metadata offers no metric matching 'cpu' for ..."). The statement names things in words, never by a ref.
- Every stored result says what one of its rows is (ROW_KINDS: an object, a device, an object with its value,
  an event, a group member, ...), set by the tool that read the rows and kept by every result made from it. The
  model never names it, and a sentence about a row is never chosen by guessing from a tool's name.
- NG's technical metadata (classes, platforms, kinds, metrics, properties) is read through the catalog's process
  cache (per user, a day long); this module keeps none of its own. It is metadata, never data of objects: nothing
  about an object is ever cached.
- The person's words are read in one order (READING_ORDER): a word the catalog - or NG's own metadata, where the
  call already read it - knows as a class, a platform, a kind or a property of a kind is read as that first, and
  only what is left is looked up as a name. "devices under Tape" is the class Tape, even when an object wears the
  name; a word inside a longer name the sentence says ('vmware' in 'SIM - vmware') is part of that name. A word
  that is none of these but that the catalog's word table knows as a measure ('CPU', 'RAM') is read as that measure
  beside the name search, never in its place: objects wearing the word are still found, the reading is said beside
  them (summary.read_as), and it narrows no set. The same law holds between tools: a property that counts another
  kind of its platform ('Port Count' of a switch, whose ports NG monitors as Port objects) is said with that kind
  wherever it is read (counted_kinds), and a word of the person that names both is never read as one of them.
- Which measures a word covers is one walk over two dictionaries (names_measure): NG's spelling of the measure and
  the catalog's word table, checked against the family NG gives the measure's row. An offer narrowed by 'ram' holds
  NG's memory measures; a row without a family is covered by its spelling alone.
- The classes a scope lies under are read by one function for every read over a scope (scope_classes): named
  platforms under their own classes, otherwise every platform that records the kind (of the named class). A kind
  NG keeps under several classes ('host' of a storage array and of a hypervisor, 'vm' of a hypervisor and of a
  cloud) sent alone is read over all of them, as NG reads it, and every such read says so in one sentence
  (several_classes_said): never refused, never one class chosen for the person.
- A kind the person wrote right before a name ('cluster Production') says which of its wearers are candidates:
  the others are left out and counted apart. Wearers of that kind are never joined into one: which one is meant
  is asked, each told apart by what is above it. A kind word after the name, or one naming none of the matches,
  narrows nothing. Nothing is read under a container the person has not settled (check_scope): a candidate is
  refused with the others of its words, to be asked between.
- Two matches of one name are two objects unless NG proves them one: a parent link (the Proxmox VM on a node is
  listed under the VM of the same name) or a shared parent (a Morpheus VM and the instance of its name, both under
  one cloud) is no proof. Only NG's own proof folds a view into its object (the ESXi VM row carries the VM's own
  item id).
- What NG records for a kind never picks one of several candidates, not even when only one kind records what was
  asked; the offer says for which of them it is recorded, and which one is meant is still asked. A word that names
  NG's health status ('state') names two things: the health status and a property of that name, never one for the
  other.
- What the person said about the scope is read once from their sentence (asked_scope, the cache only): a refusal of a
  scope word puts it right within what they said ('kubernetes clusters' keeps Kubernetes when the kind word was
  wrong), and a kind word that carries a class or platform word ('storage pools') is that class's kind, never
  another platform's kind of the same label unless that platform was named. Nothing under a container of another
  class is evidence of use: such a listing that finds nothing is refused, and relations are read instead.
- These tools only read NG, and so do the measurement and set tools (they use the same rule, reads_ng). A read
  that NG closed without sending anything back - not even a status - is asked exactly once more: a read changes
  nothing, so asking again is safe. When NG closes it again, the refusal says that NG closed the connection
  without answering, so NG failing on a request is told apart from an address that cannot be reached and is
  never mistaken for an empty answer. Nothing about the read is changed for the second try.
- NG failing on a read (an error answer, no answer, no answer in time) is the answer to that question for the rest
  of the turn. The refusal keeps the sentence the person may be shown and says in its detail that it is final: the
  question is not asked again in another form (another period, without its ranking, ranked by another measure),
  because a reply to that would be a reply to a question the user did not ask. The measurement tools hold a turn
  to it (measure.py); here every reading tool marks its refusal so (reads_ng, final_for_turn).
"""

from __future__ import annotations

import functools
import ipaddress
from collections.abc import Sequence
from dataclasses import dataclass, field, replace
from typing import Any, Callable, Iterable, Mapping
from urllib.parse import quote

from ..catalog.metadata import (DEFAULT_CACHE, MetadataView, NgMetadataCache, family_default_of, grain_default_of,
                                grain_path, is_family_default, metadata_for)
# the proof that a row is a second view of another object lives with the composer, which offers such rows once;
# the search reads the same proof, so the two can never disagree about what one object is
from ..compose.names import viewed_item
from ..compose.sentences import listed_names, plural_of
from ..core.bounds import json_bytes
from ..core.envelope import (DEFAULT_PAGE_SIZE, AlsoPlatform, Coverage, CoveragePlatform, EmptyMeaning,
                             MeasureRefOut, Narrowed, RefsOut, ToolAnswer, empty_meaning, page_facts, paged)
from ..core.errors import AT_ARGS, NEXT_STEP, PUT_RIGHT, SCOPE_PUT_RIGHT, NgError, NotInUse, Refusal, door_of
from ..core.model import Grain
from ..core.parts import SET_NOTE, VALUES_NOT_CARRIED
from ..core.protocols import NgClient, RefStore, ToolCtx
from ..core.scope_ask import ScopeAsk, ScopeWord, family_whole
from ..core.refs import (Column, Filter, Freshness, GrainCount, MeasureOrigin, MeasureRef, ObjectRef,
                         ObjectRefSummary, Order, Origin, PageChart, Parent, Recipe, Result, Selection,
                         SelectionOrigin, Subject, SummaryMeasure, pending_data)
from ..core.units import printable_unit
from ..core.words import (abbreviated, matched_words, measure_covers, names_measure, positions, same_word, says,
                          stem_covers, title_covers, words_of, written_words)
from .catalog_reads import (CONCEPTS_CUT, MAX_PLATFORMS, NO_MEASURE_NOTES, bound_concepts, concept_entries,
                            concepts_note, fix_config_rows, honest_gaps, meant_apart, not_used, parts_keyed,
                            refusal_for, ruled_out, usable_rows)
from .connections import named_but_no_object, read_connections
from .registry import say_in_answer, tool
from .vendors import (NO_DICTIONARY, VendorDictionary, VendorRead, also_vendor_said, dictionary_held,
                      monitored_said, read_dictionary, unmonitored_said)

__all__ = [
    "Hit", "SearchRead", "NgMetadata", "PlatformInfo", "CheckedScope", "Offer",
    "ng_metadata", "labels_source", "grain_measures", "use_metadata_cache", "forget_ng_metadata", "check_scope",
    "check_platform", "check_scope_words", "scope_classes", "several_classes_said", "class_said_before",
    "class_put_right",
    "check_class", "check_kind", "also_platforms", "set_siblings", "platform_suggestions", "hit_of", "read_search",
    "single_out",
    "names_written", "NG_BOOKKEEPING_PLATFORM", "NG_BOOKKEEPING_KINDS", "ng_bookkeeping", "bookkeeping_row",
    "listed_hit", "read_devices",
    "view_owners", "count_objects", "decide_statuses", "keep_object_ref", "summary_of", "parent_cell", "grain_of",
    "measure_offer",
    "listing_answer", "count_answer", "LISTING_COLUMNS", "UNKNOWN_WORD_SAYS", "NAME_LOOKUP_NEXT", "ROW_KINDS",
    "rows_are",
    "rows_kept_from", "keep_empty_answer", "OFFER_COLUMNS", "KIND_EMPTY_EVERYWHERE", "KINDS_HOLDING_THE_WORD",
    "LABEL_WORD",
    "NgClosedWithoutAnswer", "ReadingNg", "closed_without_answer", "reading", "reads_ng",
    "NG_FAILED_CODES", "FINAL_FOR_TURN_SAYS", "final_for_turn", "read_containers", "read_above",
    "read_ancestry", "AboveRead",
    "READING_ORDER", "WordReading", "spelled_alike", "read_as_vocabulary", "class_readings", "both_readings_note",
    "measure_readings", "families_named",
    "property_readings", "names_kind", "CountedKinds", "kinds_counted", "counted_kinds",
    "KindSaid", "kind_said_before", "linked_not_same", "HEALTH_WORDS", "names_health", "candidate_group",
    "settled_container", "CONTAINER_CHOICE_NEXT_STEP",
    "SaidWord", "said_vocabulary", "said_otherwise", "said_beside", "one_slip", "mended", "WordsNarrowing",
    "words_meet_found", "words_narrowing", "SetScope", "set_scope", "SetFound", "read_set",
    "name_slips", "near_pieces", "near_names", "Under", "name_under_container", "waiting_said",
    "held_definitions", "properties_note", "same_fact_properties_note", "KeptAsMetric", "kept_as_metric",
]

SEARCH_PATH = "architecture/search"
ITEMS_PATH = "architecture/items"
#: One object's parents: what tells objects of one name apart when nothing else does.
RELATIONS_PATH = "architecture/relations"

#: How many rows one name search reads. NG counts every match in its metadata, so a longer list is said, never
#: guessed; this many rows are enough to tell the objects wearing a name exactly from those that only contain it.
SEARCH_READ = 200
#: NG's largest page of one listing call, and the most rows one selection holds.
ITEMS_PAGE = 1_000
MAX_SELECTION_ROWS = 5_000
#: Measures ride along with the candidates of a search only when this few came back.
MAX_CAPABILITY_CANDIDATES = 3
MEASURES_PER_CANDIDATE = 5
#: The room an offer of measures or a list of platforms may take in one answer (it is said twice: in extras and in
#: refs_out), so the rest of the answer never has to be described away.
OFFER_BUDGET_BYTES = 16_000
PLATFORMS_BUDGET_BYTES = 16_000
#: A word shorter than this is too short to be looked for inside platform names.
MIN_LIKE_CHARS = 3
#: The longest run of words looked up in the catalog when a sentence is read for a narrowing word.
LONGEST_GRAM = 3

UNKNOWN_WORD_SAYS = ("An unknown word says nothing about what is monitored; it may be the name of an object or a "
                     "connection instead.")
#: Assistant-only: the person's message never names a tool, so the name lookup goes in next_step or notes.
NAME_LOOKUP_NEXT = "search_objects looks a word that names no platform up as the name of an object or a connection."
LISTING_ORDER = "in the order NG listed them"
SEARCH_ORDER = "by name, in the order NG's search answered"
VOCABULARY_SAYS = ("These are the platforms and kinds NG knows in this installation; the list does not say which of "
                   "them have objects here (list_objects and devices say that).")
_EDGE_PUNCTUATION = ".,;:!?()[]{}\"'“”‘’«»"
#: The condition operators of a listing as NG's listing door spells them; "in" has no door spelling.
_CONDITION_OPS = {"eq": "eq", "neq": "ne", "contains": "contains", "gt": "gt", "ge": "ge", "lt": "lt", "le": "le"}
#: Conditions on the age of a stored date: code judges them on the turn's clock, never NG's listing door.
AGE_OPS = ("older_than", "newer_than")
_KIND_OF = {"metrics": ("metric",), "properties": ("property",), "both": ("metric", "property")}

#: What one row of a stored result can be. The tool that reads the rows says which one, in the result's summary
#: (row_kind, and the same in words under rows_are); a result made from other results keeps what its source said.
#: So neither the model nor the composer has to guess from a tool's name what a row stands for: a listed object, a
#: related object, a group member, an event, or an object with its value.
ROW_KINDS: dict[str, str] = {
    "object": "monitored objects",
    "device": "devices NG monitors",
    "measurement": "objects, each with its value of one measure over the window",
    "series": "objects, each with the samples of one measure over the window",
    "sample": "one sample of a series, with its time",
    "bin": "one bin of a distribution, with how many objects fell in it",
    "properties": "objects, each with the configuration properties read now",
    "related_object": "objects related to one object",
    "member": "members of a custom group",
    "tag_item": "objects carrying a tag",
    "event": "alert events",
    "group": "groups",
    "rule": "alert rules",
    "measure": "measures NG records for one kind of object",
    "candidate": "objects the words matched",
    "tag": "tags",
    "report": "scheduled reports",
    "mail_group": "mail groups",
    "alert": "alerts firing now",
    "health": "objects, each with its health state",
    "log_line": "log lines",
    "advice": "objects, each with advice",
    "forecast": "objects, each with a capacity forecast",
    "topology_row": "chains of connected objects",
    "topology_type": "topology types",
}

#: The column of the addresses an address search matched on each object (NG's ips).
MATCHED_ADDRESS_COLUMN = Column(key="matched_ip", label="Matched address", kind="text")
LISTING_COLUMNS = [
    Column(key="ref", label="Ref", kind="id"),
    Column(key="item_id", label="Item id", kind="id"),
    Column(key="name", label="Name", kind="text"),
    Column(key="class", label="Class", kind="text"),
    Column(key="platform", label="Platform", kind="text"),
    Column(key="kind", label="Kind", kind="text"),
    # the parent is a cell naming an object of NG: its name, and its id and page link when NG named it by its id
    Column(key="parent", label="Parent", kind="link"),
]


# ----------------------------------------------------------------------------- reading NG

def closed_without_answer(exc: NgError) -> bool:
    """True when NG took the request and closed the connection before sending anything back, not even a status.

    Two failures that look alike are not this one: a connection that could not be opened at all (the request never
    left; the HTTP client already tries that once more, and it reads as an address that cannot be reached), and a
    call left unsent because the turn had no time for it (that is a timeout)."""
    return (exc.kind == "connection" and exc.status is None and not getattr(exc, "not_sent", False)
            and not exc.unsent_for_time)


class NgClosedWithoutAnswer(NgError):
    """A read NG closed without answering, after `tries` tries. The second try is missing only when the turn had no
    time left for it. The refusal says what happened in those words: NG failed on the request."""

    def __init__(self, last: NgError, *, tries: int) -> None:
        super().__init__(None, last.path, "connection", last.body, ms=last.ms)
        self.tries = tries

    def refusal(self, *, asked_ids: Iterable[str] = (), asked_names: Iterable[str] = ()) -> Refusal:
        again = ("also when asked a second time" if self.tries > 1
                 else "and the turn had no time left to ask again")
        return Refusal("ng_error", f"NG closed the connection without answering on {door_of(self.path)}, {again}. "
                                   "Nothing was read: this is NG failing on the request, not an empty answer.",
                       detail={"status": None, "path": self.path, "kind": self.kind, "closed_without_answer": True,
                               "tries": self.tries})


class ReadingNg:
    """The NG client of a tool that only reads. Every call such a tool makes is a read - the exporter POSTs as well:
    their body is a query and they change nothing - so a call NG closed without answering is asked exactly once
    more, the same call through the same client (same context, same key, the turn's time left). Every other error
    stands as it came. Everything else is the wrapped client's: the call log keeps both tries."""

    def __init__(self, inner: NgClient) -> None:
        self._inner = inner

    def __repr__(self) -> str:
        return f"ReadingNg({self._inner!r})"

    @property
    def inner(self) -> NgClient:
        return self._inner

    def get(self, path: str, params: Mapping[str, Any] | None = None, *, timeout_s: float | None = None) -> Any:
        return self._read(lambda: self._inner.get(path, params, timeout_s=timeout_s))

    def post(self, path: str, body: Any = None, *, timeout_s: float | None = None) -> Any:
        return self._read(lambda: self._inner.post(path, body, timeout_s=timeout_s))

    def take_calls(self) -> list[Any]:
        return self._inner.take_calls()

    def __getattr__(self, name: str) -> Any:
        # only reached for what this wrapper does not define itself: the wrapped client's own attributes
        if name.startswith("_"):
            raise AttributeError(name)
        return getattr(self._inner, name)

    @staticmethod
    def _read(send: Callable[[], Any]) -> Any:
        try:
            return send()
        except NgError as exc:
            if not closed_without_answer(exc):
                raise
            first = exc
        try:
            return send()
        except NgError as exc:
            if exc.unsent_for_time:
                raise NgClosedWithoutAnswer(first, tries=1) from exc
            if closed_without_answer(exc):
                raise NgClosedWithoutAnswer(exc, tries=2) from exc
            raise


def reading(ng: NgClient | None) -> NgClient | None:
    """The client as a reading tool uses it; a client that already reads this way is kept, so a tool that runs
    another tool never asks NG a third time."""
    if ng is None or isinstance(ng, ReadingNg):
        return ng
    return ReadingNg(ng)


#: The refusals that mean NG failed on the request itself (an error answer, no answer, no answer in time) - unlike
#: what NG says about the asked objects (gone, not visible to the caller).
NG_FAILED_CODES = frozenset({"ng_error", "timeout"})
#: What such a refusal tells the model, in its detail. The sentence of the refusal stays as NG's failure was said,
#: because the person may be shown it as the reason.
FINAL_FOR_TURN_SAYS = ("NG failed on this read, and that is the answer to this question for the rest of this turn. "
                       "It is not asked again, nor in another form: another period, the same objects without the "
                       "ranking or the filter, or ranked by another measure would answer a question the user did not "
                       "ask. Say that this part is unavailable, with this code.")


def final_for_turn(refusal: Refusal) -> Refusal:
    """The refusal of a read NG failed on, marked in its detail as final for the turn; any other refusal, and one
    already marked, is answered as it is."""
    if refusal.code not in NG_FAILED_CODES:
        return refusal
    detail = refusal.detail
    if detail is not None and not isinstance(detail, dict):
        detail = {"detail": detail}
    detail = dict(detail or {})
    if detail.get("final_for_this_turn"):
        return refusal
    detail.update({"final_for_this_turn": True, "what_it_means": FINAL_FOR_TURN_SAYS})
    return Refusal(refusal.code, refusal.message, detail=detail)


def reads_ng(fn: Callable[..., ToolAnswer]) -> Callable[..., ToolAnswer]:
    """Marks a tool that only reads NG: it receives its client through reading(), and a refusal caused by NG
    failing on one of its reads says that it is final for the turn (final_for_turn). Put it under @tool."""

    @functools.wraps(fn)
    def run(tctx: ToolCtx, store: RefStore, ng: NgClient | None, args: dict[str, Any]) -> ToolAnswer:
        try:
            return fn(tctx, store, reading(ng), args)
        except NgError as exc:
            raise final_for_turn(exc.refusal()) from exc
        except Refusal as exc:
            if not isinstance(exc.__cause__, NgError):
                raise
            marked = final_for_turn(exc)
            if marked is exc:
                raise
            raise marked from exc.__cause__

    run.reads_ng = True  # type: ignore[attr-defined]
    return run


# ----------------------------------------------------------------------------- small readers

def _text(value: Any) -> str:
    return "" if value is None else str(value).strip()


def _key_word(value: Any) -> str:
    """A class, platform or kind word the way NG spells its keys: lower case, no surrounding spaces."""
    return _text(value).lower()


def _is_key(value: str) -> bool:
    return bool(value) and all(ch.isascii() and (ch.isalnum() or ch in "_-") for ch in value)


def _same_name(left: str, right: str) -> bool:
    """Two spellings of one name: case and runs of spaces aside."""
    return " ".join(left.casefold().split()) == " ".join(right.casefold().split())


def _flat(text: Any) -> str:
    """Letters and digits only, lower case: 'Hyper-V' reads 'hyperv'."""
    return "".join(ch for ch in str(text or "").lower() if ch.isalnum())


def _unwrap(data: Any) -> Any:
    """NG's data without its {statusCode, data} wrapper, whether or not the client already took it off."""
    if isinstance(data, dict) and "statusCode" in data and "data" in data:
        return data["data"]
    return data


def _dict_rows(value: Any) -> list[dict[str, Any]]:
    """The rows of an answer: a bare list, or the items (or data) of an object."""
    value = _unwrap(value)
    if isinstance(value, dict):
        value = value.get("items") if isinstance(value.get("items"), list) else value.get("data")
    return [row for row in value if isinstance(row, dict)] if isinstance(value, list) else []


def _count_of(data: Any) -> int:
    count = data.get("count") if isinstance(data, dict) else None
    return count if isinstance(count, int) and not isinstance(count, bool) and count >= 0 else len(_dict_rows(data))


def _turn_seq(tctx: ToolCtx) -> int:
    # outside a chat turn (MCP) there is no turn number; the first one stands in, as the service does
    return tctx.call.turn_seq or 1


def _said(tctx: ToolCtx, phrase: str) -> str | None:
    """The phrase when the user's sentence says it literally - the only words a ref may call the user's own."""
    if tctx.sentence and phrase and len(phrase) <= 200 and says(tctx.sentence, phrase):
        return phrase
    return None


def _counts(values: Iterable[str]) -> dict[str, int]:
    out: dict[str, int] = {}
    for value in values:
        out[value] = out.get(value, 0) + 1
    return out


# ----------------------------------------------------------------------------- NG metadata, from the shared cache

@dataclass(frozen=True)
class PlatformInfo:
    platform: str
    name: str
    class_: str


class NgMetadata:
    """What NG says the caller's installation is - its classes, the platforms of the classes in use and, read when
    first needed, the kinds each platform records - as the identity tools read it. It is a view over the process
    cache of NG's definitions that the catalog keeps (one per user, a day long, keyed by NG's own answers), so this
    module never reads or keeps NG's metadata on its own. `version` is that cache's key."""

    def __init__(self, view: MetadataView) -> None:
        self.view = view
        #: the platform and kind pairs of NG's list of OS agents the caller sees, once read; empty when not read
        self.listed: tuple[tuple[str, str], ...] = ()
        #: NG's dictionary of vendors and the platforms their models are monitored as, once read; empty when not read
        self.vendors: VendorDictionary = NO_DICTIONARY
        self._spelled: dict[tuple[str, ...], dict[tuple[str, ...], list[Any]]] = {}
        self._longest: dict[tuple[str, ...], int] = {}
        self.classes: dict[str, dict[str, Any]] = {}
        for row in view.classes():
            key = _text(row.get("class"))
            if key and key not in self.classes:
                self.classes[key] = {"class": key, "label": _text(row.get("label")) or key,
                                     "active": row.get("active") is not False}
        names = view.platform_names()
        self.platforms: dict[str, PlatformInfo] = {}
        for row in view.platforms():
            platform, class_ = _text(row.get("hw_type")), _text(row.get("class"))
            if platform and class_ and platform not in self.platforms:
                self.platforms[platform] = PlatformInfo(platform, names.get(platform) or platform, class_)

    @property
    def version(self) -> str:
        return self.view.version

    def class_of(self, platform: str) -> str | None:
        info = self.platforms.get(platform)
        return info.class_ if info else None

    def class_label(self, class_: str | None) -> str | None:
        """NG's own label of a class; None when NG gives none (never the key in its place)."""
        if not class_:
            return None
        row = next((one for one in self.view.classes() if _text(one.get("class")) == class_), None)
        return _text(row.get("label")) or None if row is not None else None

    def platform_label(self, platform: str | None) -> str | None:
        """NG's own label of a platform; None when NG gives none (never the key in its place)."""
        return self.view.platform_names().get(platform) if platform else None

    def name_of(self, platform: str) -> str:
        info = self.platforms.get(platform)
        return info.name if info else platform

    def kinds_of(self, platform: str) -> list[dict[str, str]]:
        """The kinds a platform records, as [{kind, label}] in NG's order; empty for a platform NG does not list."""
        if platform not in self.platforms:
            return []
        return [{"kind": _text(row.get("subsystem")), "label": _text(row.get("label")) or _text(row.get("subsystem"))}
                for row in self.view.kinds(platform) if _text(row.get("subsystem"))]

    def kind_keys(self, platform: str) -> list[str]:
        return [row["kind"] for row in self.kinds_of(platform)]

    def kinds_spelled(self, phrase: str, platforms: Sequence[str]) -> list[tuple[str, str, str]]:
        """(platform, kind, label) of the kinds of `platforms` whose key or label a run of words spells
        (spelled_alike), in the order of the platforms and their kinds; one index per set of platforms, so a
        sentence read against every platform splits each label once."""
        key = tuple(platforms)
        index = self._spelled.get(key)
        if index is None:
            index = {}
            at = 0
            for platform in key:
                for row in self.kinds_of(platform):
                    for written in (row["kind"], row["label"]):
                        for spelling in _spellings(written):
                            index.setdefault(spelling, []).append((at, platform, row["kind"], row["label"]))
                    at += 1
            self._spelled[key] = index
        said = words_of(phrase)
        if not said:
            return []
        found = {entry[0]: entry for one in (("w", *said), ("j", "".join(said))) for entry in index.get(one, [])}
        return [(platform, kind, label) for _at, platform, kind, label in (found[at] for at in sorted(found))]

    def longest_name(self, platforms: Sequence[str]) -> int:
        """The most words NG's name of a class, a platform or a kind of `platforms` has."""
        key = tuple(platforms)
        if key not in self._longest:
            names = [one["label"] for one in self.classes.values()] + [one.name for one in self.platforms.values()]
            names += [row["label"] for platform in key for row in self.kinds_of(platform)]
            self._longest[key] = max((len(words_of(one)) for one in names), default=0)
        return self._longest[key]

    def all_kinds(self, *, class_: str | None = None) -> dict[str, list[str]]:
        """Platform -> the kinds it records, over every platform (of one class when named)."""
        wanted = [platform for platform, info in sorted(self.platforms.items())
                  if class_ is None or info.class_ == class_]
        return self.view.kinds_by_platform(wanted)


_metadata_cache: NgMetadataCache = DEFAULT_CACHE


def use_metadata_cache(cache: NgMetadataCache | None) -> None:
    """Read NG's metadata through another cache (a test with its own clock); None goes back to the process one."""
    global _metadata_cache
    _metadata_cache = cache if cache is not None else DEFAULT_CACHE


def forget_ng_metadata() -> None:
    """Drop everything the cache in use holds (tests, or an operator who knows NG changed)."""
    _metadata_cache.forget()


def ng_metadata(tctx: ToolCtx, ng: NgClient, *, include_listed: bool = True) -> NgMetadata:
    """The architecture the caller sees, from the shared cache; NG is read only when the cache has no live entry
    for this user."""
    meta = NgMetadata(metadata_for(tctx.call, ng, cache=_metadata_cache))
    if include_listed:
        read_listed(tctx, meta, ng)
    meta.vendors = read_dictionary(tctx, meta.view, ng) if include_listed else dictionary_held(meta.view)
    if include_listed and meta.vendors:
        _vendor_kinds_read(tctx, meta)
    return meta


def _vendor_kinds_read(tctx: ToolCtx, meta: NgMetadata) -> None:
    """The kinds of the platforms the sentence's vendor words stand for, read once per turn, so the reading and the
    answer check judge every one of them by its kinds."""
    table = vars(meta.view.entry).setdefault("vendor_kinds_read", set()) if hasattr(meta.view, "entry") else None
    turn = (str(tctx.call.installation_id), str(tctx.call.thread_id), tctx.call.turn_seq)
    if table is None or not tctx.sentence or turn in table:
        return
    table.add(turn)
    try:
        said = said_vocabulary(tctx, meta, platforms=_held_platforms(meta), vendors=meta.vendors)
        wanted = [platform for word in said if word.vendor is not None
                  and all(one.as_ == "vendor" for one in word.readings) for platform in word.vendor.present(meta.platforms)]
        if wanted:
            meta.view.kinds_by_platform(list(dict.fromkeys(wanted)))
    except (NgError, Refusal, _CachedOnly.NotCached):
        return


class _CachedOnly:
    """An NG client that answers nothing: metadata read through it is only what the cache already holds."""

    class NotCached(Exception):
        pass

    def get(self, path: str, params: Any = None, *, timeout_s: float | None = None) -> Any:
        raise self.NotCached(path)

    def post(self, path: str, body: Any = None, *, timeout_s: float | None = None) -> Any:
        raise self.NotCached(path)

    def take_calls(self) -> list[Any]:
        return []


def metadata_in_cache(tctx: ToolCtx) -> NgMetadata | None:
    """The architecture the caller sees as the cache already holds it, without asking NG anything; None when the cache
    holds nothing live for this user. Labels beside keys are read this way where a read has no other reason to ask NG
    for metadata: a label that is not held is left out, and the key is said in its place."""
    try:
        meta = NgMetadata(metadata_for(tctx.call, _CachedOnly(), cache=_metadata_cache))  # type: ignore[arg-type]
    except (_CachedOnly.NotCached, NgError, Refusal):
        return None
    meta.listed = _listed_held(tctx, meta.view) or ()
    meta.vendors = dictionary_held(meta.view)
    return meta


# ----------------------------------------------------------------------------- NG's list of OS agents

#: NG's list of the objects its OS Agent page shows, those the caller may see; the list's key is its name.
LISTED_PATH = "architecture/os_agents"
LISTED_NAME = " ".join(words_of(LISTED_PATH.rsplit("/", 1)[-1]))
#: Where a cache entry keeps what the list answered each user: it is read with the caller's key, like the rest.
_LISTED_TABLE = "listed_by_user"


def _listed_table(view: MetadataView) -> dict[tuple[Any, ...], tuple[tuple[str, str], ...]] | None:
    entry = getattr(view, "entry", None)
    if entry is None or not hasattr(entry, "__dict__"):
        return None
    table = vars(entry).get(_LISTED_TABLE)
    return table if table is not None else vars(entry).setdefault(_LISTED_TABLE, {})


def _caller(tctx: ToolCtx) -> tuple[str, int]:
    return str(tctx.call.installation_id), int(tctx.call.user_id)


def _listed_held(tctx: ToolCtx, view: MetadataView) -> tuple[tuple[str, str], ...] | None:
    """What the list answered this user while the entry lives: its pairs, empty for an NG without it, None unread."""
    table = _listed_table(view)
    return table.get(_caller(tctx)) if table is not None else None


def names_listed(phrase: str | None) -> bool:
    """Whether words are the list's name, written apart or run together."""
    return alike_in_number("".join(words_of(phrase)), "".join(words_of(LISTED_NAME)))


@functools.lru_cache(maxsize=1024)
def _says_listed(sentence: str) -> bool:
    spoken, size = words_of(sentence), len(words_of(LISTED_NAME))
    return any(names_listed(" ".join(spoken[at:at + width])) for width in range(1, size + 1)
               for at in range(len(spoken) - width + 1))


def read_listed(tctx: ToolCtx, meta: NgMetadata, ng: NgClient) -> None:
    """The list's name stands for what NG's OS Agent page shows the caller, so its pairs are read from NG."""
    table = _listed_table(meta.view)
    if table is None:
        return
    held = table.get(_caller(tctx))
    if held is not None:
        meta.listed = held
        return
    turn = (*_caller(tctx), str(tctx.call.thread_id), tctx.call.turn_seq)
    if not tctx.sentence or not _says_listed(tctx.sentence) or turn in table:
        return
    # an NG that names no definitions revision is older than the list
    if not getattr(meta.view, "versioned", False):
        return
    try:
        answer = ng.get(LISTED_PATH)
    except (NgError, Refusal) as exc:
        if isinstance(exc, NgError) and exc.status in (404, 405):
            # an NG without the door has no list; until one is read the name is read by NG's labels
            table[_caller(tctx)] = ()
        elif tctx.call.turn_seq is not None:
            table[turn] = ()  # asked again in the next turn, not on every read of this one
        return
    pairs = [(_key_word(row.get("hw_type")), _key_word(row.get("subsystem"))) for row in _dict_rows(answer)]
    table[_caller(tctx)] = meta.listed = tuple(dict.fromkeys(pair for pair in pairs if all(pair)))


def listed_by_name(meta: NgMetadata | None, phrase: str | None) -> tuple[tuple[str, str], ...]:
    """The pairs of NG's list of OS agents when the words are the list's name; empty otherwise or unread."""
    if meta is None or not meta.listed or not names_listed(phrase):
        return ()
    return meta.listed


def held_definitions(tctx: ToolCtx, what: str, platform: str | None, kind: str | None) -> list[dict[str, Any]]:
    """NG's metric ("metrics") or property ("properties") definitions of one kind as the cache already holds them;
    empty when it holds none, since NG is not asked for them here."""
    meta = metadata_in_cache(tctx)
    if meta is None or not platform or not kind:
        return []
    read = meta.view.metrics if what == "metrics" else meta.view.properties
    try:
        return read(platform, kind)
    except (_CachedOnly.NotCached, NgError, Refusal):
        return []


#: The most configuration properties an empty read names as holding what it did not get.
PROPERTIES_NAMED = 5
EMPTY_READ_PROPERTIES = ("NG may keep {what} as configuration properties of these objects{named}: read them with "
                         "read_properties for the same objects (with no property named it reads every one) and "
                         "answer from them.")


def _properties_named(tctx: ToolCtx, grains: Iterable[tuple[str | None, str | None]],
                      fits: Callable[[list[str], list[str]], bool]) -> list[str]:
    """Labels of NG's configuration properties of these kinds that `fits` (their key's words, their label's words)."""
    named: list[str] = []
    for platform, kind in grains:
        for row in held_definitions(tctx, "properties", platform, kind):
            key = _text(row.get("property_name") or row.get("key"))
            label = _text(row.get("label")) or key
            if key and fits(words_of(key), words_of(label)):
                named.append(label)
    return list(dict.fromkeys(named))[:PROPERTIES_NAMED]


def properties_note(tctx: ToolCtx, grains: Iterable[tuple[str | None, str | None]], words: Iterable[str],
                    what: str) -> str:
    """The note of a read that came back without values for named objects: NG's configuration properties of their
    kinds whose names share a word with what was read are named, when the cache holds their definitions."""
    wanted = {word for word in words if len(word) >= 3}
    named = _properties_named(tctx, grains, lambda key, label: bool(wanted & set(key + label)))
    return EMPTY_READ_PROPERTIES.format(what=what, named=f" ({', '.join(named)})" if named else "")


def same_fact_properties_note(tctx: ToolCtx, grains: Iterable[tuple[str | None, str | None]],
                              own: list[set[str]], what: str) -> str | None:
    """The note of a metric read without values for named objects, only when a property's key or label holds every
    word of each set in `own` (the metric's key and label words beyond its family); a shared family word alone ('CPU
    count' for 'CPU utilization') is another fact, so None then."""
    if not own:
        return None

    def holds(said: list[str]) -> bool:
        # a key abbreviates ('mem' of 'memory')
        return all(any(one.startswith(word) for one in said) for words in own for word in words)

    named = _properties_named(tctx, grains, lambda key, label: holds(key) or holds(label))
    return EMPTY_READ_PROPERTIES.format(what=what, named=f" ({', '.join(named)})") if named else None


def _labels_unread(exc: NgError | Refusal) -> str:
    """The note of an answer whose labels NG did not give now, with the read that failed and how."""
    if isinstance(exc, NgError):
        how = f"{exc.path}: {exc.status}" if exc.status else f"{exc.path}: {exc.kind}"
    else:
        how = exc.code
    return f"NG's labels could not be read just now ({how}); where a label is missing, its key stands in its place."


def labels_source(tctx: ToolCtx, ng: NgClient | None) -> NgMetadata | None:
    """The metadata NG's labels beside the keys of kept objects are read from: the same gate every read of NG's
    metadata goes through (ng_metadata - the process cache, NG only when the cache holds nothing live for the user),
    so what a row or a summary says never depends on whether another call happened to warm the cache, nor on the
    channel. When NG fails on its definitions, what the cache still holds stands in (often nothing): the keys are
    then said without labels, the call answers as it would have, and its answer says why the labels are missing -
    bare keys must not read as NG having no labels. A label is never worth a failed answer."""
    if ng is not None:
        try:
            return ng_metadata(tctx, ng)
        except (NgError, Refusal) as exc:
            say_in_answer(_labels_unread(exc))
    return metadata_in_cache(tctx)


#: The fields display_fields writes into a stored row, and the cells kept beside a field the row holds in words
#: (parent_cell: the parent with its id and link; branch_cell: the parents of a branch). They are for the person's
#: table; the model's page of a row leaves them out - it names objects by their keys and refs, and an id or the path
#: of a page is NG's.
DISPLAY_FIELDS = ("class_label", "platform_label", "kind_label", "ui_path", "parent_cell", "branch_cell")


def display_fields(meta: NgMetadata | None, *, class_: str | None, platform: str | None, kind: str | None,
                   item_id: str | None, ui_path: str | None = None, hit: "Hit | None" = None,
                   remember: bool = True) -> dict[str, Any]:
    """NG's labels and page for one stored object row, written once so every later page of the result says the same.
    remember=False for a row the chat stored itself: its page may be a caller's, never NG's word for the memory."""
    from ..compose.links import (FROM_EARLIER, FROM_NG, NO_PAGE, count_link, given_now, remember_path, row_ui_path,
                                 shown_page, ui_path_of)

    given = hit.labels() if hit is not None else {}
    own_class = class_ or (meta.class_of(platform) if meta is not None and platform else None)
    kind_label = given.get("kind_label")
    if kind_label is None and meta is not None and platform and kind:
        kind_label = _kind_label_of(meta, platform, kind)
    own = row_ui_path({"ui_path": hit.ui_path if hit is not None else ui_path})
    if own is not None or (hit is not None and hit.ui_path_sent):
        path = shown_page(item_id, own)
        if remember:
            remember_path(item_id, own)
        count_link(FROM_NG if own else NO_PAGE, item_id)
    else:
        path = ui_path_of(own_class, platform, kind, item_id, class_of=meta.class_of if meta is not None else None)
        # a page NG gave inside this call (the answer the row came from) is its word now, not an earlier one
        count_link((FROM_NG if given_now(item_id) else FROM_EARLIER) if path else NO_PAGE, item_id)
    return {"class_label": given.get("class_label") or (meta.class_label(own_class) if meta is not None else None),
            "platform_label": given.get("platform_label") or (meta.platform_label(platform) if meta is not None
                                                               else None),
            "kind_label": kind_label, "ui_path": path}


def grain_measures(tctx: ToolCtx, ng: NgClient, grain: Grain, measure_kind: str) -> tuple[list[dict[str, Any]], str]:
    """NG's metrics (measure_kind "metric") or configuration properties ("property") of one grain, as
    [{key, label, unit, shortcut}] in NG's order, and the version of the cached metadata they were read from - the
    stamp a measure ref carries. A metric keeps what a newer NG says of it beside them: the family it is in on the
    kind (family), whether it is the kind's usual measure (grain_default) and whether it is its family's usual
    metric there (family_default; None when NG doesn't say)."""
    if not grain.class_:
        raise ValueError("a grain's measures are read with its class")
    view = ng_metadata(tctx, ng).view
    if measure_kind == "metric":
        rows = [{"key": _text(row.get("metric")), "label": _text(row.get("label")) or None,
                 "unit": _text(row.get("unit")) or None, "shortcut": _text(row.get("shortcut")) or None,
                 "family": _text(row.get("family")) or None, "grain_default": row.get("grain_default") is True,
                 "family_default": row["family_default"] if isinstance(row.get("family_default"), bool) else None,
                 **definition_facts(row)}
                for row in view.metrics(grain.platform, grain.kind) if _text(row.get("metric"))]
    else:
        rows = [{"key": _text(row.get("property_name") or row.get("key")), "label": _text(row.get("label")) or None,
                 "unit": _text(row.get("unit")) or None, "shortcut": None}
                for row in view.properties(grain.platform, grain.kind)
                if _text(row.get("property_name") or row.get("key"))]
    return rows, view.version


#: The decimal places a measure may carry (MeasureRef.precision).
MAX_PRECISION = 12


def definition_facts(row: dict[str, Any]) -> dict[str, Any]:
    """What NG's definition of a metric states beside its key, label and unit, as a newer NG gives it: the decimal
    places it is shown with, whether its unit is settled (and why not), a longer label and a description. A fact NG
    does not state is left out, never guessed; a precision outside 0-12 is no precision."""
    out: dict[str, Any] = {}
    places = row.get("precision")
    if isinstance(places, int) and not isinstance(places, bool) and 0 <= places <= MAX_PRECISION:
        out["precision"] = places
    for key in ("unit_state", "unit_note", "unit_said", "long_label", "description"):
        said = _text(row.get(key))
        if said:
            out[key] = said
    roles = row.get("capacity_roles")
    if isinstance(roles, list) and roles and all(role in ("total", "used", "free") for role in roles):
        out["capacity_roles"] = list(dict.fromkeys(roles))
    return out


#: What unit_state says when NG gives a unit but has not settled it.
UNIT_NOT_CONFIRMED = "needs_evidence"


def _unsettled_unit(meta: "NgMetadata | None", measure: Any) -> dict[str, Any] | None:
    """NG's definition of the measure's metric when it marks the unit as not confirmed; None when the unit is
    settled, when NG says nothing about it, or when its definition is not at hand (nothing is read for it)."""
    if meta is None or not getattr(measure, "key", None):
        return None
    grain = measure.grain
    try:
        rows = meta.view.metrics(grain.platform, grain.kind)
    except (NgError, Refusal, _CachedOnly.NotCached):
        return None
    row = next((one for one in rows if _text(one.get("metric")) == measure.key), None)
    if row is None or _text(row.get("unit_state")) != UNIT_NOT_CONFIRMED:
        return None
    return row


def unit_not_confirmed(meta: "NgMetadata | None", measure: Any) -> str | None:
    """The sentence a person reads when NG marks the unit of a metric as not confirmed: NG's own short sentence for a
    person where it gives one, else that the unit is not confirmed. NG's evidence (unit_note, written for whoever
    settles the definition) is never part of it; it stays in the data of the answer (unit_evidence)."""
    row = _unsettled_unit(meta, measure)
    if row is None:
        return None
    label = measure.label or measure.key
    unit = f" ({measure.unit})" if measure.unit else ""
    said = _text(row.get("unit_said"))
    if said:
        return f"XorMon notes on {label}{unit}: {said}"
    return f"XorMon has not confirmed the unit of {label}{unit}; the values are given in the unit XorMon defines."


def unit_evidence(meta: "NgMetadata | None", measure: Any) -> str | None:
    """Why NG has not confirmed the unit, as its definition says it for whoever settles it; kept in the data of the
    answer, never said in a sentence."""
    row = _unsettled_unit(meta, measure)
    return (_text(row.get("unit_note")) or None) if row is not None else None


def withheld_matching(meta: NgMetadata, grain: Grain, query: str | None) -> list[dict[str, str]]:
    """The stored columns of a grain NG withholds whose key has every word of the query, with NG's reason: what
    XorMon keeps but does not offer as a metric ('utilization' of a TS4500 drive). Read only from an NG that names
    its definitions revision; empty otherwise."""
    wanted = words_of(query) if query else []
    if not wanted:
        return []
    out = []
    for row in meta.view.withheld(grain.platform, grain.kind):
        key, reason = _text(row.get("metric")), _text(row.get("reason"))
        if key and all(word in words_of(key) for word in wanted):
            found: dict[str, str] = {"metric": key, "reason": reason}
            # NG's name of the column and its sentence for a person, where its definition gives them
            for field in ("label", "said"):
                if _text(row.get(field)):
                    found[field] = _text(row.get(field))
            out.append(found)
    return out


def _withheld_for(meta: NgMetadata, grain: Grain, query: str, missing: Sequence[str]) -> list[dict[str, str]]:
    """The withheld columns with every asked word, else those with the words no measure has."""
    return withheld_matching(meta, grain, query) or (withheld_matching(meta, grain, " ".join(missing))
                                                     if missing else [])


#: At most this many titles on NG's pages are offered for one word.
MAX_PAGE_CHARTS = 6


@dataclass
class PageChartMatch:
    """A chart, tab or table title on NG's page of a grain that a word named, with the metrics of one kind it
    draws: the grain's own kind, or a kind of its children NG draws the chart from."""

    title: str
    place: str
    within: str | None
    kind: str
    keys: list[str]
    children: bool
    total: bool | None

    @property
    def origin(self) -> PageChart:
        return PageChart(title=self.title[:200], children=self.children, total=self.total)


def _listed_metrics(meta: NgMetadata, platform: str, kind: str) -> dict[str, dict[str, Any]]:
    try:
        rows = meta.view.metrics(platform, kind)
    except NgError:
        return {}  # a kind NG cannot describe draws nothing the chat can read
    return {_text(row.get("metric")): row for row in rows if _text(row.get("metric"))}


def page_charts_matching(meta: NgMetadata, grain: Grain, query: str | None) -> list[PageChartMatch]:
    """The titles on NG's pages of a grain that a word names, each with the metrics it draws: the title says at least
    one asked word, and every other asked word is said by the chart's measure itself ('wan in' keeps only the data in
    of WAN Data [b]). Only metrics NG lists for the kind they are drawn from are kept; a title with none left names
    nothing. Read only from an NG that names its revision and states its page titles; an NG that cannot say them
    gives none, so the offer stays what it was without them."""
    wanted = words_of(query) if query else []
    if not wanted:
        return []
    try:
        rows = meta.view.charts(grain.platform, grain.kind)
    except NgError:
        return []
    out: list[PageChartMatch] = []
    for row in rows:
        title = _text(row.get("title"))
        said = title_covers(title, wanted) if title else set()
        if not said:
            continue
        rest = [word for word in wanted if word not in said]
        drawn: dict[str, list[str]] = {}
        for one in row.get("metrics") or []:
            key = _text(one.get("metric")) if isinstance(one, dict) else ""
            if key:
                keys = drawn.setdefault(_text(one.get("subsystem")) or grain.kind, [])
                if key not in keys:
                    keys.append(key)
        for kind, keys in drawn.items():
            listed = _listed_metrics(meta, grain.platform, kind)
            kept = [key for key in keys if key in listed
                    and (not rest or names_measure(key, listed[key].get("label"), listed[key].get("shortcut"), rest))]
            if kept:
                total = row.get("total")
                out.append(PageChartMatch(title=title, place=_text(row.get("place")) or "overview",
                                          within=_text(row.get("within")) or None, kind=kind, keys=kept,
                                          children=kind != grain.kind or row.get("children") is True,
                                          total=total if isinstance(total, bool) else None))
    return out[:MAX_PAGE_CHARTS]


# ----------------------------------------------------------------------------- checking the words of a scope

def kept_under(meta: NgMetadata, platform: str) -> list[str]:
    """The platforms NG records the objects of a platform under when it lists that platform with no kinds: those of
    its class whose NG name is the end of its name or ends with its name ('NetApp E-series' and 'E-series': NG puts a
    maker before the product, so the same product carries both names) and that record kinds. Empty for a platform
    with kinds of its own, and when NG's kinds cannot be read. A name that only begins alike is not one of them: it
    is the maker's other product ('NetApp SolidFire' is not 'NetApp')."""
    try:
        if platform not in meta.platforms or meta.kind_keys(platform):
            return []
        own, class_ = words_of(meta.name_of(platform)), meta.class_of(platform)
        out: list[str] = []
        for other, info in sorted(meta.platforms.items()):
            theirs = words_of(info.name)
            if other == platform or info.class_ != class_ or not own or not theirs or len(own) == len(theirs):
                continue
            short, long_ = (theirs, own) if len(theirs) < len(own) else (own, theirs)
            if long_[-len(short):] == short and meta.kind_keys(other):
                out.append(other)
        return out
    except (NgError, Refusal, _CachedOnly.NotCached):
        return []


def kept_under_one(meta: NgMetadata, platform: str) -> str | None:
    """The one platform NG records the objects of a platform with no kinds under; None when there is not one."""
    found = kept_under(meta, platform)
    return found[0] if len(found) == 1 else None


def platform_suggestions(tctx: ToolCtx, meta: NgMetadata, word: str) -> list[dict[str, str]]:
    """The platforms an unknown platform word may stand for, from the catalog's words and from NG's own names and
    keys ('hyperv' inside 'Hyper-V'); never a guess from anywhere else. A family key is not such a word: families
    are read from display names that begin alike, which says nothing about what a word means ('OS Agent' and
    'OS Agent (IBM i)' are two products), so the key never stands for its siblings."""
    found: dict[str, str] = {}
    for platform in tctx.catalog.platforms_by_word(word):
        if platform in meta.platforms:
            found.setdefault(platform, "catalog")
    spoken = _flat(word)
    if len(spoken) >= MIN_LIKE_CHARS:
        for platform, info in sorted(meta.platforms.items()):
            written = [one for one in (_flat(info.name), _flat(platform)) if len(one) >= MIN_LIKE_CHARS]
            if any(spoken in one or one in spoken for one in written):
                found.setdefault(platform, "name")
    out: dict[str, str] = {}
    for platform, how in found.items():
        # a platform NG lists with no kinds can answer nothing: the one its objects are recorded under stands for it
        out.setdefault(kept_under_one(meta, platform) or platform, how)
    return [{"platform": platform, "name": meta.name_of(platform), "from": how} for platform, how in out.items()]


def check_class(meta: NgMetadata, class_: str) -> None:
    """Refuse a class NG does not list; a class NG lists with no platform in use is a definite answer (NotInUse)."""
    if not class_:
        return
    entry = meta.classes.get(class_)
    if entry is None:
        named = [key for key, one in meta.classes.items() if alike_in_number(class_, one["label"])]
        said = (f" It spells NG's label of the class {named[0]} ({meta.classes[named[0]]['label']})."
                if len(named) == 1 else "")
        raise Refusal("unknown_scope_value", f"class {class_!r} is not a class NG lists for this installation.{said}",
                      detail={"classes": sorted(meta.classes),
                              **({"class_named": named[0]} if len(named) == 1 else {})},
                      next_step="detail.classes are the ones it does.")
    if not entry["active"]:
        raise NotInUse(f"Nothing in the {entry['label']} area is monitored in this installation.",
                       detail={"class": class_,
                               "classes_in_use": sorted(key for key, one in meta.classes.items() if one["active"])})


def _scope_put_right(exc: Refusal, words: dict[str, Any]) -> None:
    """Marks a refusal of a scope's words with the words that put it right (the registry makes the whole call)."""
    if isinstance(exc.detail, dict):
        exc.detail[SCOPE_PUT_RIGHT] = words
    elif exc.detail is None:
        exc.detail = {SCOPE_PUT_RIGHT: words}


def _idle_name(tctx: ToolCtx, platform: str) -> str:
    """The name of a platform NG lists no label for (its class is not in use): the catalog's, else its key."""
    names = getattr(tctx.catalog, "platform_names", None)
    return (names() if callable(names) else {}).get(platform) or platform


def _ng_defines(ng: NgClient, platform: str) -> bool:
    """True when NG knows the platform and holds no object of it: its items door refuses a platform it does not
    know (400) and counts the objects of one it does."""
    try:
        return _count_of(_unwrap(ng.post(ITEMS_PATH, {"subject": {"hw_type": platform}, "count": True}))) == 0
    except (NgError, Refusal):
        return False


def _recorded_under(meta: NgMetadata, platform: str, held: str) -> Refusal:
    """A platform NG lists with no kinds, so a read of it can only find nothing, while NG records its objects under
    another platform (kept_under): the call is put right to that platform. An answer from the empty one alone would
    say none where the other holds the objects."""
    name, other = meta.name_of(platform), meta.name_of(held)
    return Refusal("unknown_scope_value",
                   f"NG lists no kinds under platform {platform!r} ({name}), so nothing is recorded there; NG records "
                   f"{name} under platform {held!r} ({other}), one of the two names being the end of the other.",
                   detail={"platform": platform, "platform_kinds": [], "recorded_under": held,
                           "platforms_like": [{"platform": held, "name": other, "from": "recorded under"}]},
                   next_step=f"Send {held} ({other}) in place of {platform}; never answer from {platform} alone, "
                             f"which holds nothing.")


#: Where a refusal says that the word sent as a platform is the name of objects the sentence writes whole.
OBJECT_NAMED = "object_named"


def _run_written(sentence: str | None, word: str) -> str | None:
    """The run of the sentence a word was made of, its letters and digits alike and from a word's start to a word's
    end ('simeseries' from 'SIM - eseries'); None when the sentence has none."""
    flat = "".join(ch.lower()[:1] for ch in word if ch.isalnum())
    if not sentence or len(flat) < MIN_LIKE_CHARS:
        return None
    at = [index for index, ch in enumerate(sentence) if ch.isalnum()]
    letters = "".join(sentence[index].lower()[:1] for index in at)
    start = letters.find(flat)
    while start >= 0:
        first, last = at[start], at[start + len(flat) - 1]
        if (first == 0 or not sentence[first - 1].isalnum()) and (
                last + 1 == len(sentence) or not sentence[last + 1].isalnum()):
            return sentence[first:last + 1]
        start = letters.find(flat, start + 1)
    return None


def _name_written_whole(tctx: ToolCtx, meta: NgMetadata, ng: NgClient | None,
                        word: str) -> tuple[str, list[Hit]] | None:
    """The whole name of objects the sentence writes that a word sent as a platform was made of, with the objects
    wearing it: one search of that run in NG. None when the sentence writes no such name, the run spells NG's own
    name of a platform or class (read as that before any name), or NG does not answer."""
    run = _run_written(tctx.sentence, word)
    if ng is None or run is None:
        return None
    spelled = [one for info in meta.platforms.values() for one in (info.platform, info.name)]
    spelled += [one for row in meta.classes.values() for one in (row["class"], row["label"])]
    if _flat(run) in {_flat(one) for one in spelled}:
        return None
    try:
        read = read_search(ng, {"search": run, "limit": SEARCH_READ})
    except (NgError, Refusal):
        return None
    for name in names_written(tctx, run, read.hits):
        wearing = [hit for hit in read.hits if _same_name(hit.name, name)]
        if wearing:
            return name, wearing
    return None


def _objects_said(meta: NgMetadata, wearing: Sequence[Hit]) -> str:
    """'an E-series Device': the platform and kind of each object wearing a name, by NG's labels."""
    said = list(dict.fromkeys(
        f"{meta.name_of(hit.platform)} {hit.kind_label or _label_held(meta, hit.platform, hit.kind)}"
        for hit in wearing))
    return _and_listed([f"{'an' if one[:1].lower() in 'aeiou' else 'a'} {one}" for one in said])


def check_platform(tctx: ToolCtx, meta: NgMetadata, platform: str, ng: NgClient | None = None, *,
                   kind: str | None = None, names: NgClient | None = None) -> None:
    """Refuse a platform word NG does not list, with the platforms it may stand for. With `ng`, a word nothing is
    suggested for that NG itself defines is a platform of a class not in use: a definite answer (NotInUse). With
    `ng` or `names`, a word made of the whole name of objects the sentence writes is said to be that name first."""
    if platform in meta.platforms:
        held = kept_under_one(meta, platform)
        if held is not None:
            raise _recorded_under(meta, platform, held)
        return
    _vendor_sent(tctx, meta, platform, kind)
    like = platform_suggestions(tctx, meta, platform)
    if not like and ng is not None and _ng_defines(ng, platform):
        raise NotInUse(f"{_idle_name(tctx, platform)} is not monitored in this installation.",
                       detail={"platform": platform})
    message = f"platform {platform!r} is not a platform NG lists for this installation."
    next_step = NAME_LOOKUP_NEXT
    heads = [one["platform"] for one in like if alike_in_number(platform, one["name"])]
    family = platform_family(tctx, meta, meta.name_of(heads[0]), heads) if len(heads) == 1 else ()
    own = own_kinds_of(tctx, meta, meta.name_of(heads[0]), family) if family else ()
    # the rest of a name stands beside its own kinds only; a call that says no kind gets only NG's same labels
    if not family or (kind and own and kind not in own):
        also: tuple[tuple[str, str], ...] = ()
    elif kind is None:
        also = kinds_named_alike(meta, meta.name_of(heads[0]), family, read=True)
    else:
        also = name_kinds(meta, meta.name_of(heads[0]), family, own, read=True)
    joined, also = fold_kind(family, kind, also)
    named = tuple(joined)
    plan = f" {named_kinds_plan(meta, also, from_list=kind is not None)}" if also else ""
    if len(named) > 1:
        message += (f" It spells NG's name {meta.name_of(heads[0])}, which stands for {family_said(meta, named)}"
                    + (f" with kind {kind}." if len(named) > len(family) else "."))
        next_step = f"Send scope.platforms {', '.join(named)}.{plan}"
    elif like:
        # NG's names for the person; the keys to send are the model's
        message += f" It may stand for {_and_listed([one['name'] for one in like], 'or')}."
        next_step = ("Send scope.platform as one of "
                     + ", ".join(f"{one['platform']} ({one['name']})" for one in like) + f". {NAME_LOOKUP_NEXT}")
    if len(named) <= 1:
        message += " " + UNKNOWN_WORD_SAYS
        next_step += plan
    sentence_platforms = _platforms_the_sentence_names(tctx, meta, platform) if not like and len(named) <= 1 else []
    if sentence_platforms:
        # the person's words read by NG's vocabulary (live 11 Oct: 'Lenovo DE' sent as 'lenovode' is eseries)
        message += (" The sentence names " + _and_listed([f"{key} ({label})" for key, label in sentence_platforms])
                    + " by NG's vocabulary.")
        next_step += (" The platforms the sentence names are, as NG's keys: "
                      + ", ".join(key for key, _label in sentence_platforms) + ".")
    worn = _name_written_whole(tctx, meta, names if names is not None else ng, platform) if len(named) <= 1 else None
    if worn is not None:
        # the person wrote the name of objects: those first, the platform its letters hold only as what not to read
        name, wearing = worn
        whole = _and_listed([f"{one['name']} ({one['platform']})" for one in like], "or")
        raise Refusal("unknown_scope_value",
                      f"{name!r} in the question is the name of {_objects_said(meta, wearing)} in XorMon, not a "
                      f"platform: platform {platform!r} is not a platform NG lists for this installation.",
                      detail={OBJECT_NAMED: {"name": name, "objects": [
                          {"name": hit.name, "platform": hit.platform, "kind": hit.kind} for hit in wearing]},
                              "platforms": sorted(meta.platforms)},
                      next_step=f"Find {name!r} with search_objects by that name and read what is under it "
                                f"(scope.container_ref), not the whole platform{f' {whole}' if like else ''}.")
    raise Refusal("unknown_scope_value", message,
                  detail={"platforms_like": like, "platforms": sorted(meta.platforms),
                          **({"platforms_named": list(named)} if len(named) > 1 else {}),
                          **({ALSO_READ: _also_read(also)} if also else {})},
                  next_step=next_step)


def _platforms_the_sentence_names(tctx: ToolCtx, meta: NgMetadata, sent: str) -> list[tuple[str, str]]:
    """(key, NG's name) of each platform the person's sentence names, read as the answer check reads it."""
    try:
        words = asked_scope(tctx, meta)
    except (NgError, Refusal):
        return []
    out = {key: meta.name_of(key) or word.label for word in words if word.as_ == "platform"
           for key in word.platforms if key != sent}
    return list(out.items())[:MAX_OTHER_PLATFORMS]


def _vendor_sent(tctx: ToolCtx, meta: NgMetadata, platform: str, kind: str | None = None) -> None:
    """A vendor or model of XorMon's dictionary sent as a platform: refused with the platforms of this installation
    its models are monitored as (the scope put right to them, only those recording the call's kind), or answered
    that none of them is monitored here."""
    said = words_of(platform)
    vendor = (meta.vendors.read(said, said, _plain_word(tctx, meta, ()), as_name=True)
              if meta.vendors and said else None)
    if vendor is None:
        return
    present = vendor.present(meta.platforms)
    if not present:
        raise NotInUse(_unmonitored(tctx, meta, vendor), detail={"platform": platform})
    recording = [one for one in present if kind and kind in _kind_keys_held(meta, one)]
    present = recording or present
    raise Refusal("unknown_scope_value",
                  f"platform {platform!r} is not a platform NG lists for this installation but a vendor or model of "
                  f"XorMon's dictionary of vendors. {monitored_said(meta.vendors, vendor, present, meta.name_of)}",
                  detail={"platforms_named": present, "platforms": sorted(meta.platforms), "vendor": vendor.label},
                  next_step=f"Send scope.platforms {', '.join(present)}; the answer says beside it which vendor's "
                            "devices those platforms hold.")


#: How a kind is said in detail.kinds_like when only its label has the word ('interface' in 'Tunnel Interface').
LABEL_WORD = "label word"
#: How a kind is said in detail.kinds_like when its longer label ends in the word ('port' of 'SAN Port'): the word
#: names it as its whole label would.
LABEL_END = "label end"
#: At most this many kinds are said as ones a word may stand for.
MAX_KINDS_LIKE = 8


def _kind_word_alike(kind: str, written: str) -> bool:
    spoken, own = _flat(kind), _flat(written)
    return bool(spoken and own) and (own in (spoken, spoken + "s") or spoken == own + "s"
                                     or alike_in_number(kind, written))


def _one_word(said: str, own: str) -> bool:
    """One word in the singular or the plural, -ies plurals too ('libraries' is 'Library')."""
    if same_word(said, own):
        return True
    short, long_ = sorted((said, own), key=len)
    return short.endswith("y") and long_ == short[:-1] + "ies"


def _ends_in(said: list[str], label: str) -> list[str] | None:
    """The words before `said` when a longer label ends in it, its last word in either number; else None."""
    own = words_of(label)
    if not said or len(own) <= len(said):
        return None
    tail = own[-len(said):]
    return own[:-len(said)] if said[:-1] == tail[:-1] and _one_word(said[-1], tail[-1]) else None


def short_label(meta: NgMetadata, platform: str, label: str) -> str | None:
    """What a longer label is also said as: the words after those that only name the platform or its class key,
    when no other kind of the platform ends in them ('Port' of a SAN switch's 'SAN Port'); else None."""
    own = words_of(label)
    names = {word for written in (platform, meta.name_of(platform), meta.class_of(platform))
             for word in words_of(written)}
    lead = 0
    while lead < len(own) - 1 and own[lead] in names:
        lead += 1
    tail = own[lead:]
    if not lead or sum(words_of(row["label"]) == tail or _ends_in(tail, row["label"]) is not None
                       for row in meta.kinds_of(platform)) != 1:
        return None
    return " ".join(tail)


def _label_ends_in(meta: NgMetadata, platform: str, kind: str, label: str) -> bool:
    """A kind word that is the last words of a longer label whose other words only name the platform or its class
    key, while no other kind of the platform ends in it ('port' of a SAN switch's 'SAN Port'); never a label that
    says more ('Logical Library' is not the library, 'Volume Copy' not any copy) nor one of two ('Server Disk' and
    'VM Disk': the class label Server names no platform)."""
    said = words_of(kind)
    lead = _ends_in(said, label)
    if lead is None or sum(_ends_in(said, row["label"]) is not None for row in meta.kinds_of(platform)) != 1:
        return False
    names = {word for written in (platform, meta.name_of(platform), meta.class_of(platform))
             for word in words_of(written)}
    return all(word in names for word in lead)


def _kinds_like(tctx: ToolCtx, meta: NgMetadata, kind: str, by_platform: dict[str, list[str]], *,
                label_words: bool = False, limit: int | None = MAX_KINDS_LIKE) -> list[dict[str, str]]:
    """Kinds a kind word may stand for, each with NG's label: the catalog's pairs for the word and NG kinds whose key
    or label is the word in the singular or the plural ('job' -> 'jobs') first, else kinds whose longer label ends in
    it ('port' of 'SAN Port'), then kinds whose label has every word of it ('interface' in 'Tunnel Interface') -
    always with `label_words`, else only when nothing matched whole."""
    found: dict[tuple[str, str], str] = {}
    for platform, other in tctx.catalog.kinds_by_word(kind):
        if other in by_platform.get(platform, []):
            found.setdefault((platform, other), "catalog")
    for platform in by_platform:
        for row in meta.kinds_of(platform):
            if _kind_word_alike(kind, row["kind"]) or _kind_word_alike(kind, row["label"]):
                found.setdefault((platform, row["kind"]), "name")
    for platform in by_platform if not found else ():
        for row in meta.kinds_of(platform):
            if _label_ends_in(meta, platform, kind, row["label"]):
                found.setdefault((platform, row["kind"]), LABEL_END)
    asked = words_of(kind)
    if asked and (label_words or not found):
        for platform in by_platform:
            for row in meta.kinds_of(platform):
                own = words_of(row["label"])
                if all(any(same_word(word, one) for one in own) for word in asked):
                    found.setdefault((platform, row["kind"]), LABEL_WORD)
    return [{"platform": platform, "kind": other, "label": _kind_label(meta, platform, other), "from": how}
            for (platform, other), how in list(found.items())[:limit]]


def _labels_listed(like: Sequence[dict[str, str]]) -> str:
    return _and_listed([f"{one['label']} ({one['kind']})" for one in like])


def _kinds_said_on(tctx: ToolCtx, meta: NgMetadata, platforms: Sequence[str], ask: "AskedScope | None") -> list[str]:
    """The kinds of `platforms` the sentence names, by a kind word or a platform word the catalog pairs with one."""
    if ask is None or not ask.spoken or not platforms:
        return []
    recorded = {key for one in platforms for key in meta.kind_keys(one)}
    found: list[str] = []
    for one in ask.ask.words:
        if one.as_ == "kind" and one.kind in recorded:
            found.append(one.kind)
        elif one.as_ == "platform":
            found += [key for owner, key in tctx.catalog.kinds_by_word(one.word) if owner in platforms
                      and key in recorded]
    return list(dict.fromkeys(found))


def _names_the_platform(meta: NgMetadata, kind: str, platform: str, owners: Sequence[str]) -> bool:
    """Whether a kind word, by its key or its NG label elsewhere, is the platform's own name."""
    name = meta.name_of(platform)
    return any(alike_in_number(word, name) for word in [kind, *(_kind_label(meta, one, kind) for one in owners)])


def _not_recorded(tctx: ToolCtx, meta: NgMetadata, kind: str, platforms: list[str],
                  ask: "AskedScope | None" = None) -> Refusal:
    """The refusal of a kind a named platform does not record, with the kinds NG labels by the word: one whose key or
    label is the word is a kind before anything else, a property of a kind comes next, and a kind whose label only
    has the word comes last."""
    platform = next(one for one in platforms if kind not in meta.kind_keys(one))
    recorded = meta.kind_keys(platform)
    elsewhere = sorted(one for one, kinds in meta.all_kinds().items() if kind in kinds)
    missing = {one: meta.kind_keys(one) for one in platforms if kind not in meta.kind_keys(one)}
    like = _kinds_like(tctx, meta, kind, missing, label_words=True)
    whole = [one for one in like if one["from"] != LABEL_WORD]
    if not whole:
        # the kind word carries the platform's own word ('k8s_cluster' on Kubernetes): the kind is what follows it
        whole = list({(platform, one.kind): {"platform": platform, "kind": one.kind, "label": one.label,
                                             "from": SCOPE_WORD}
                      for one in scoped_kinds(tctx, meta, kind) for platform in one.platforms
                      if platform in missing}.values())
        like = whole + like
    worded = [one for one in like if one["from"] == LABEL_WORD]
    # a kind of some platform is read as a kind; only a word no platform records may be a property
    owners = [] if elsewhere or whole else property_readings(meta, kind, platform)
    message = (f"kind {kind!r} is not recorded on platform {platform!r} ({meta.name_of(platform)}) in this "
               "installation.")
    next_step = (f"detail.platform_kinds are the kinds {platform} records and detail.kind_platforms the platforms "
                 f"that record {kind!r}.")
    readings = list(dict.fromkeys(one["kind"] for one in whole))
    if whole:
        first = whole[0]
        message += f" On {meta.name_of(first['platform'])} NG calls these {first['label']}."
        next_step = f"Send scope.kind {first['kind']} (NG labels it {first['label']})"
        next_step += ("; the others in detail.kinds_like are kinds whose label has the word." if len(like) > 1
                      else ".")
    if len(readings) > 1:
        next_step = (f"NG calls more than one kind by the word: {_labels_listed(whole)}. Send the one meant as "
                     "scope.kind, or ask which one when the question does not say.")
    if owners:
        message += " " + _property_sentence(meta, owners)
        next_step = ("The word names a configuration property of the kinds in detail.property_of: read it with "
                     "read_properties on objects of that kind, not as a kind of its own.")
    if worded:
        message += (f" Kinds on {_and_listed(list(dict.fromkeys(meta.name_of(one['platform']) for one in worded)))} "
                    f"whose name has the word: {_labels_listed(worded)}.")
        if not whole and not owners:
            first = worded[0]
            next_step = (f"detail.kinds_like are kinds whose label has the word: send scope.kind {first['kind']} "
                         f"(NG labels it {first['label']}) when that is the one meant, else ask which one; "
                         f"detail.platform_kinds are all the kinds {platform} records.")
    # put right only when the word has one reading, a kind every platform sent records under that key
    one_key = (len(readings) == 1 and not owners and set(missing) == set(platforms)
               and {one["platform"] for one in whole} >= set(platforms))
    put_right: dict[str, Any] | None = {"kind": whole[0]["kind"]} if one_key else None
    also: tuple[tuple[str, str], ...] = ()
    if not whole and not owners:
        itself = _names_the_platform(meta, kind, platform, elsewhere)
        # the platform's own name sent as a kind stands for the platform, so its family comes with it
        read_on = platform_family(tctx, meta, meta.name_of(platform), [platform]) if itself else tuple(platforms)
        said = [one for one in _kinds_said_on(tctx, meta, list(read_on), ask if ask is not None else AskedScope(tctx))
                if itself or all(one in meta.kind_keys(owner) for owner in platforms)]
        own = [f"{row['label']} ({row['kind']})" for row in meta.kinds_of(platform)]
        records = (f"{meta.name_of(platform)} records {_and_listed(own[:MAX_KINDS_LIKE])}"
                   + (f" and {len(own) - MAX_KINDS_LIKE} more" if len(own) > MAX_KINDS_LIKE else "") + "."
                   if own else f"NG lists no kinds of {meta.name_of(platform)}.")
        name_own = own_kinds_of(tctx, meta, meta.name_of(platform), read_on) if itself else ()
        # the rest of a name stands beside its own kinds only, never beside another kind the sentence says
        also = (name_kinds(meta, meta.name_of(platform), read_on, name_own, read=True)
                if itself and not (name_own and set(said) - set(name_own)) else ())
        on: list[str] = []
        if itself and len(said) == 1 and not worded:
            on, also = fold_kind([one for one in read_on if said[0] in meta.kind_keys(one)], said[0], also)
        if itself:
            message += f" {kind!r} is NG's name of {meta.name_of(platform)} itself, not a kind of it."
            for owner in elsewhere if not also else ():
                message += (f" {meta.name_of(owner)} records a kind NG calls {_kind_label(meta, owner, kind)} "
                            f"({kind}); it is meant only when {meta.name_of(owner)} is named.")
            message += " " + records
        plan = f" {named_kinds_plan(meta, also)}" if also else ""
        if len(said) == 1 and not worded:
            put_right = {"kind": said[0]}
            if itself:
                put_right.update({"platform": on[0], "platforms": None} if len(on) == 1
                                 else {"platform": None, "platforms": on})
            next_step = f"{records} {_put_right_said(put_right)}{plan}"
        elif not worded:
            next_step = (f"{records} Send scope.kind as the one the question asks for, or ask which one is meant; "
                         f"never answer with {kind!r} of another platform alone.{plan}")
    return Refusal("unknown_scope_value", message,
                   detail={"platform": platform, "kind": kind, "platform_kinds": recorded, "kind_platforms": elsewhere,
                           **({"kinds_like": like} if like else {}),
                           **({"property_of": [one.to_json() for one in owners]} if owners else {}),
                           **({SCOPE_PUT_RIGHT: put_right} if put_right else {}),
                           **({ALSO_READ: _also_read(also)} if also else {})},
                   next_step=next_step)


#: The detail key of the other reads a name stands for, beside the call a refusal puts right.
ALSO_READ = "also_read"


def _also_read(named: Sequence[tuple[str, str]]) -> list[dict[str, str]]:
    return [{"platform": platform, "kind": kind} for platform, kind in named]


def _twins(meta: NgMetadata, platform: str, kind: str) -> list[str]:
    """The other kinds of a platform that NG labels the same as `kind` (FortiSwitch's 'port' and 'physical', both
    'Port'); metadata only."""
    label = _kind_label(meta, platform, kind)
    return [row["kind"] for row in meta.kinds_of(platform)
            if row["kind"] != kind and alike_in_number(label, row["label"])]


def _counted_platform_wide(ng: NgClient, meta: NgMetadata, platform: str | None, kind: str,
                           class_: str | None = None) -> int:
    subject: dict[str, Any] = {"subsystem": kind}
    if platform:
        subject["hw_type"] = platform
    held_class = meta.class_of(platform) if platform else class_
    if held_class:
        subject["class"] = held_class
    return _count_of(_items_call(ng, {"subject": subject, "count": True}, [], []))


def _empty_twin(ng: NgClient, meta: NgMetadata, kind: str, covered: Sequence[str]) -> Refusal | None:
    """A kind NG keeps a row for that holds no object while another kind of the same label holds them (NG's sync
    leaves such rows behind): the kind with the objects is the one meant. Counted only where every covered platform
    has such a twin; a kind with objects anywhere is read as asked."""
    twins = {platform: _twins(meta, platform, kind) for platform in covered if not ng_bookkeeping(platform, kind)}
    if not covered or len(twins) != len(covered) or not all(twins.values()):
        return None
    try:
        if any(_counted_platform_wide(ng, meta, platform, kind) for platform in covered):
            return None
        ready = [{"platform": platform, "kind": twin, "label": _kind_label(meta, platform, twin),
                  "objects": _counted_platform_wide(ng, meta, platform, twin)}
                 for platform, kinds in twins.items() for twin in kinds]
    except Refusal:
        return None
    ready = [one for one in ready if one["objects"] > 0]
    if not ready:
        return None
    first = ready[0]
    return Refusal("unknown_scope_value",
                   f"{meta.name_of(first['platform'])} keeps its {first['label']} objects under another kind of the "
                   "same name; this one holds none.",
                   detail={"platform": first["platform"], "kind": kind, "kinds_like": ready,
                           **({SCOPE_PUT_RIGHT: {"kind": first["kind"]}} if len(ready) == 1 else {})},
                   next_step=f"Send scope.kind {first['kind']}.")


def _empty_elsewhere(ng: NgClient, meta: NgMetadata, kind: str, covered: Sequence[str], class_: str | None,
                     ask: "AskedScope") -> Refusal | None:
    """A kind sent with no platform that NG lists no object of, while kinds of other platforms whose key or NG label
    is the same word hold them (IBM Z's lpar beside Power's vm, both LPAR), within what the person named."""
    like = [(platform, row["kind"], row["label"]) for platform in meta.all_kinds(class_=class_)
            if platform not in covered for row in meta.kinds_of(platform)
            if not ng_bookkeeping(platform, row["kind"])
            and (alike_in_number(kind, row["kind"]) or alike_in_number(kind, row["label"]))
            and ask.inside(meta, platform, row["kind"]) is not False][:MAX_KINDS_LIKE]
    if not like:
        return None
    try:
        if _counted_platform_wide(ng, meta, None, kind, class_):
            return None
        ready = [{"platform": platform, "kind": other, "label": label,
                  "objects": _counted_platform_wide(ng, meta, platform, other)} for platform, other, label in like]
    except Refusal:
        return None
    ready = [one for one in ready if one["objects"] > 0]
    if not ready:
        return None
    own = _and_listed(list(dict.fromkeys(f"{_kind_label(meta, one, kind)} on {meta.name_of(one)}"
                                         for one in covered)))
    message = f"NG lists no object of kind {kind!r} ({own})."
    kinds = list(dict.fromkeys(one["kind"] for one in ready))
    put_right: dict[str, Any] | None = None
    if len(kinds) == 1:
        on = [one["platform"] for one in ready]
        put_right = ({"kind": kinds[0], "platform": on[0]} if len(on) == 1
                     else {"kind": kinds[0], "platform": None, "platforms": on})
        total = sum(one["objects"] for one in ready)
        message += (f" {_and_listed([meta.name_of(one) for one in on])} keep{'s' if len(on) == 1 else ''} "
                    f"{total} object{'' if total == 1 else 's'} NG labels {ready[0]['label']} under kind "
                    f"{kinds[0]!r}.")
        next_step = _put_right_said(put_right)
    else:
        message += " Kinds NG labels by the word that hold objects: " + ", ".join(
            f"{one['label']} ({one['kind']}) on {meta.name_of(one['platform'])}: {one['objects']}"
            for one in ready) + "."
        next_step = ("Send the one meant as scope.kind with its platform, or ask which one when the question does not "
                     "say.")
    return Refusal("unknown_scope_value", message,
                   detail={"kind": kind, "kind_platforms": list(covered), "kinds_like": ready,
                           **({SCOPE_PUT_RIGHT: put_right} if put_right else {})},
                   next_step=next_step)


#: How a kind is said in detail.kinds_like when the word carries its class or platform word first ('storage pool').
SCOPE_WORD = "scope word"
#: Marks a kind in detail.kinds_like that lies outside the class or platform the person named.
OUTSIDE_ASKED = "outside_asked"


def _put_right_said(words: dict[str, Any]) -> str:
    said = ", ".join(f"{key} {', '.join(value) if isinstance(value, list) else value}"
                     for key, value in words.items() if value is not None)
    return f"Send the scope with {said}: detail.retry_with is the call put right, every other word of it kept."


def _platform_named_by(meta: NgMetadata, word: str, class_: str | None) -> list[str]:
    """The platforms whose key or NG name is the word, in the singular or the plural ('fortigates' is FortiGate),
    within the class when one was sent."""
    return [platform for platform in sorted(meta.platforms)
            if (class_ is None or meta.class_of(platform) == class_)
            and (alike_in_number(word, platform) or alike_in_number(word, meta.name_of(platform)))]


def _recorded_nowhere(tctx: ToolCtx, meta: NgMetadata, kind: str, class_: str | None,
                      by_platform: dict[str, list[str]], ask: "AskedScope | None") -> Refusal:
    """The refusal of a kind no platform (of the class) records, with the kinds it may stand for: first a kind of
    the class or platform its own first words name ('storage_pool' in Storage is its pool), put right when that
    reading is the only one - with the class or platform added only when the person said it - then the kinds NG
    labels by the word. Kinds outside what the person named come last, marked outside_asked."""
    everywhere = meta.all_kinds()
    elsewhere = sorted(platform for platform, kinds in everywhere.items() if kind in kinds)
    scoped = [one for one in scoped_kinds(tctx, meta, kind) if class_ is None or one.class_ == class_]
    rows = {(platform, one.kind): {"platform": platform, "kind": one.kind, "label": one.label, "from": SCOPE_WORD}
            for one in scoped for platform in one.platforms}
    for row in _kinds_like(tctx, meta, kind, by_platform, limit=None):
        rows.setdefault((row["platform"], row["kind"]), row)
    like = list(rows.values())
    for row in like:
        inside = ask.inside(meta, row["platform"], row["kind"]) if ask is not None else None
        if inside is False or (class_ and meta.class_of(row["platform"]) != class_):
            row[OUTSIDE_ASKED] = True
    # every reading counts before the list is cut for the model
    taken = [one for one in like if not one.get(OUTSIDE_ASKED) and one["from"] != LABEL_WORD]
    like = ([row for row in like if not row.get(OUTSIDE_ASKED)] + [row for row in like if row.get(OUTSIDE_ASKED)]
            )[:MAX_KINDS_LIKE]
    where = f" of class {class_!r}" if class_ else ""
    message = f"kind {kind!r} is not recorded on any platform{where} in this installation."
    next_step = "Take the words from detail."
    readings = list(dict.fromkeys((one.as_, one.class_, one.scope_platforms, one.kind) for one in scoped))
    put_right: dict[str, Any] | None = None
    also: tuple[tuple[str, str], ...] = ()
    if len(readings) == 1:
        one = scoped[0]
        message += f" The word reads as {one.said()}."
        # a class or platform is added only when the person said it: a put-right never narrows the question
        put_right = ({"kind": one.kind} if class_ or (ask is not None and not ask.confirms(meta, one))
                     else one.scope_words())
        also = one.also if put_right != {"kind": one.kind} else ()
        next_step = _put_right_said(put_right) + (f" {named_kinds_plan(meta, also)}" if also else "")
    # a platform's own name sent as a kind ('fortigate', 'postgres'): its kinds are what the word stands for
    owned = [] if put_right is not None or like else _platform_named_by(meta, kind, class_)
    if owned:
        platform = owned[0]
        kinds = meta.kinds_of(platform)
        listed = _and_listed([f"{row['label']} ({row['kind']})" for row in kinds[:MAX_KINDS_LIKE]])
        message += (f" {kind!r} is the name of the platform {meta.name_of(platform)} ({platform}), not a kind; its "
                    f"kinds are {listed or 'none NG lists'}.")
        if len(kinds) == 1:
            put_right = {"platform": platform, "kind": kinds[0]["kind"]}
            next_step = _put_right_said(put_right)
        else:
            next_step = (f"Send scope {{platform: {platform}, kind: <one of its kinds>}} with the kind the question "
                         "asks about; ask which one only when the question does not say.")
    # every reading inside what was asked is one kind key ('port' in SAN: SAN Port on each of its switch platforms)
    if put_right is None and not owned and len({one["kind"] for one in taken}) == 1:
        first = taken[0]
        put_right = {"kind": first["kind"]}
        message += (f" NG calls it {first['label']} ({first['kind']}) on "
                    f"{_and_listed(list(dict.fromkeys(meta.name_of(one['platform']) for one in taken)))}.")
        next_step = _put_right_said(put_right)
    if elsewhere:
        outside = " (outside the class asked)" if class_ else ""
        message += f" Platforms of other classes that record it{outside}: {', '.join(elsewhere)}."
    if not like and put_right is None and not owned:
        next_step = ("detail.kinds are the kinds recorded here: send the one the question asks about, or ask which "
                     "one is meant.")
    if like and put_right is None:
        message += " Kinds the word may stand for: " + ", ".join(
            f"{one['label']} ({one['kind']}) on {meta.name_of(one['platform'])}" for one in like) + "."
    return Refusal("unknown_scope_value", message,
                   detail={"kind": kind, "kinds_like": like, "kind_platforms": elsewhere,
                           "kinds": sorted({one for kinds in by_platform.values() for one in kinds}),
                           **({SCOPE_PUT_RIGHT: put_right} if put_right else {}),
                           **({ALSO_READ: _also_read(also)} if also else {})},
                   next_step=next_step)


def _outside_asked(tctx: ToolCtx, meta: NgMetadata, kind: str, covered: list[str], class_: str | None,
                   ask: "AskedScope") -> Refusal | None:
    """A kind the call sent with no platform that lies wholly outside the class or platform the person named, while
    the kind word itself reads as that class or platform and its own kind ('storage pools' said, Nutanix's
    storage_pool sent): the refusal puts it right to the person's reading. None in every other case."""
    # only a kind word of several words can carry a class or platform word; the sentence is read after that
    if not ask.spoken or not covered or len(words_of(kind)) < 2:
        return None
    scoped = scoped_kinds(tctx, meta, kind)
    if not scoped or (class_ and class_ in ask.classes(meta)):
        return None
    if any(ask.inside(meta, platform) is not False for platform in covered):
        return None
    scoped = [one for one in scoped if ask.confirms(meta, one)]
    if len({(one.as_, one.class_, one.scope_platforms, one.kind) for one in scoped}) != 1:
        return None
    one = scoped[0]
    own = _kind_label(meta, covered[0], kind)
    names = _and_listed([meta.name_of(platform) for platform in covered])
    put_right = one.scope_words()
    return Refusal("unknown_scope_value",
                   f"The words asked for name {one.said()}; kind {kind!r} ({own}) is kept on {names}, outside "
                   "what was named, and is meant only when that platform is named.",
                   detail={"kind": kind, "kind_platforms": covered,
                           "kinds_like": [{"platform": platform, "kind": one.kind, "label": one.label,
                                           "from": SCOPE_WORD} for platform in one.platforms][:MAX_KINDS_LIKE - 1]
                           + [{"platform": platform, "kind": kind, "label": own, "from": "name",
                               OUTSIDE_ASKED: True} for platform in covered][:1],
                           SCOPE_PUT_RIGHT: put_right},
                   next_step=_put_right_said(put_right) + f" Read {kind} only if the person names {names}; the "
                                                          "answer may say in one sentence that it has them too.")


def _name_taken_for_kind(tctx: ToolCtx, meta: NgMetadata, kind: str, covered: list[str],
                         ask: "AskedScope") -> Refusal | None:
    """Refuses a kind kept elsewhere under the name of the platform the person said, put right to that platform."""
    if not ask.spoken or not covered or set(covered) & ask.ask.platforms():
        return None
    spellings = [kind, *(_kind_label(meta, one, kind) for one in covered)]
    for word in ask.ask.settled():
        if word.as_ != "platform" or not any(alike_in_number(one, word.label) or alike_in_number(one, word.word)
                                             for one in spellings):
            continue
        if all((one, kind) in word.named_kinds for one in covered):
            # the name stands for that kind too: it is one of the reads asked, not a read outside them
            return None
        said = _kinds_said_on(tctx, meta, list(word.platforms), ask)
        if len(said) != 1:
            return None
        on = [one for one in word.platforms if said[0] in meta.kind_keys(one)]
        if said[0] in word.own_kinds:
            on, _rest = fold_kind(on, said[0], word.named_kinds)
        put_right = {"platform": on[0], "kind": said[0]} if len(on) == 1 else {"platforms": on, "kind": said[0]}
        names, own = _and_listed([meta.name_of(one) for one in covered]), _kind_label(meta, covered[0], kind)
        return Refusal("unknown_scope_value",
                       f"The words asked for name {family_said(meta, word.platforms)} and "
                       f"{'their' if len(word.platforms) > 1 else 'its'} kind {_kind_label(meta, on[0], said[0])}; "
                       f"kind {kind!r} ({own}) is a kind of {names} that NG "
                       "labels with the same name, outside what was named.",
                       detail={"kind": kind, "kind_platforms": covered,
                               "kinds_like": [{"platform": one, "kind": said[0],
                                               "label": _kind_label(meta, one, said[0]), "from": SCOPE_WORD}
                                              for one in on][:MAX_KINDS_LIKE - 1]
                               + [{"platform": one, "kind": kind, "label": own, "from": "name", OUTSIDE_ASKED: True}
                                  for one in covered][:1],
                               SCOPE_PUT_RIGHT: put_right},
                       next_step=_put_right_said(put_right) + f" Read {kind} only if the person names {names}; the "
                                                              f"answer may say in one sentence that {names} has "
                                                              f"objects NG calls {own} too.")
    return None


def check_kind(tctx: ToolCtx, meta: NgMetadata, kind: str, platforms: list[str],
               class_: str | None = None, ng: NgClient | None = None, ask: "AskedScope | None" = None) -> list[str]:
    """The platforms a call over `kind` covers. With platforms named, each must record the kind; without, every
    platform (of the class) that records it is covered, and a kind no platform records is refused with the kinds
    it may stand for (_recorded_nowhere, put right within what the person said by `ask`). A word that is not a kind
    of a named platform may still be one of its words: a property NG records for one of its kinds ('slots' of a
    tape library's frames) is said in the refusal, so the word is read as what it is before anything else is
    tried. With `ng`, a kind that holds no object while a kind NG labels the same holds them is refused with that
    kind (_empty_twin)."""
    if platforms:
        if any(kind not in meta.kind_keys(platform) for platform in platforms):
            raise _not_recorded(tctx, meta, kind, platforms, ask)
        covered = list(platforms)
    else:
        by_platform = meta.all_kinds(class_=class_ or None)
        covered = [platform for platform, kinds in by_platform.items() if kind in kinds]
        if not covered:
            raise _recorded_nowhere(tctx, meta, kind, class_, by_platform, ask)
    twin = _empty_twin(ng, meta, kind, covered) if ng is not None else None
    if twin is None and ng is not None and ask is not None and not platforms:
        twin = _empty_elsewhere(ng, meta, kind, covered, class_ or None, ask)
    if twin is not None:
        raise twin
    return covered


# ----------------------------------------------------------------------------- how the person's words are read

#: The order in which a run of the person's words is read, the same for every tool that reads them: a word NG or
#: the catalog knows as a class, a platform, a kind or a property of a kind is read as that first, in this order,
#: and only what is left is looked up as the name of an object. "devices under Tape" asks for the devices of the
#: class NG calls Tape, even when some object also wears the name Tape; "slots under frames" asks for a property
#: of the frames, not for objects under them.
READING_ORDER: tuple[str, ...] = ("class", "platform", "kind", "property", "name")
#: What each reading is, in words, for the notes and refusals that say it.
_READ_AS_WORDS = {"class": "the class", "platform": "the platform", "kind": "the kind of object",
                  "property": "the configuration property"}
#: At most this many kinds of one platform are read for their properties when a word may be one of them.
MAX_PROPERTY_KINDS = 40


@dataclass(frozen=True)
class WordReading:
    """What one run of the person's words names when it is a word of NG's vocabulary: a class, a platform, a kind
    (with the platforms that record it), a property of one kind of one platform, or a measure (with the metric
    families the catalog's word table names for it)."""

    as_: str
    word: str
    label: str
    class_: str | None = None
    platforms: tuple[str, ...] = ()
    kind: str | None = None
    property_: str | None = None
    families: tuple[str, ...] = ()
    #: kinds of other platforms that NG labels with the same name, which the name stands for as well
    named_kinds: tuple[tuple[str, str], ...] = ()
    #: the kinds the catalog pairs with the name as its own objects
    own_kinds: tuple[str, ...] = ()

    def to_json(self) -> dict[str, Any]:
        out: dict[str, Any] = {"read_as": self.as_, "word": self.word, "label": self.label}
        if self.class_:
            out["class"] = self.class_
        if self.platforms:
            out["platforms"] = list(self.platforms)
        if self.named_kinds:
            out["also_kinds"] = [{"platform": platform, "kind": kind} for platform, kind in self.named_kinds]
        if self.kind:
            out["kind"] = self.kind
        if self.property_:
            out["property"] = self.property_
        if self.families:
            out["families"] = list(self.families)
        return out


def spelled_alike(phrase: str | None, written: str | None) -> bool:
    """True when a run of the person's words spells a word NG or the catalog writes: the same words, case, spaces
    and punctuation aside ('hyper-v' is 'hyperv', 'volume folder' is 'volume_folder'), or the same with its last
    word in a plural the person wrote ('frames' is 'Frame', 'devices' is 'device'). A name of several words NG
    ends in a plural is spelled with that last word in the singular too ('ibm power system' is 'IBM Power
    Systems'); a word on its own is never cut short, so 'na' is not NAS, and neither is a last word that is no
    plural: 'storage clas' is not Storage Class."""
    said, own = words_of(phrase), words_of(written)
    if not said or not own:
        return False
    if said == own or "".join(said) == "".join(own):
        return True
    if len(said) != len(own) or said[:-1] != own[:-1]:
        return False
    return said[-1] in (own[-1] + "s", own[-1] + "es") or (len(own) > 1 and said[-1] in _singulars(own[-1]))


def _singulars(word: str) -> tuple[str, ...]:
    """The singulars a word NG writes in the plural is cut to: none for a word of three letters or fewer, or one
    ending in ss ('Class', 'Process')."""
    if len(word) <= 3 or not word.endswith("s") or word.endswith("ss"):
        return ()
    return (word[:-1], word[:-2]) if word.endswith("es") else (word[:-1],)


def alike_in_number(one: str | None, other: str | None) -> bool:
    """Two words that differ at most in the number of their last word, either way round: NG's labels among
    themselves, the list's name, the model's own words, and the measure and property words NG writes in the plural
    ('Sessions', 'Slots'); never the person's word read as a class, a platform or a kind."""
    return spelled_alike(one, other) or spelled_alike(other, one)


def _spellings(written: str) -> list[tuple[str, ...]]:
    """The keys a word NG writes is found by in NgMetadata.kinds_spelled: its words, its words run together, its
    last word in the plural, and for a name of several words its plural last word in the singular - the same law as
    spelled_alike."""
    own = words_of(written)
    if not own:
        return []
    last, head = own[-1], tuple(own[:-1])
    out = [("w", *own), ("j", "".join(own)), ("w", *head, last + "s"), ("w", *head, last + "es")]
    if head:
        out += [("w", *head, one) for one in _singulars(last)]
    return out


#: Whether a name NG gives a platform stands for "every" reading NG gives it or for that "platform" alone.
NAME_STANDS_FOR = "every"


def families_of(tctx: ToolCtx, meta: NgMetadata, platforms: Iterable[str]) -> list[tuple[str, ...]]:
    """The catalog's families that hold one of `platforms`, each among the platforms NG lists."""
    asked = set(platforms)
    return [tuple(one for one in members if one in meta.platforms)
            for members in tctx.catalog.platform_families().values() if asked & set(members)]


def family_of(tctx: ToolCtx, meta: NgMetadata, platform: str) -> tuple[str, ...]:
    return tuple(dict.fromkeys([platform, *(one for members in families_of(tctx, meta, [platform])
                                            for one in members)]))


def platform_family(tctx: ToolCtx, meta: NgMetadata, phrase: str, named: Iterable[str]) -> tuple[str, ...]:
    """The platforms a name stands for: those it names and their same-class siblings whose NG name begins with it."""
    out = list(dict.fromkeys(named))
    if NAME_STANDS_FOR != "every":
        return tuple(out)
    for platform in list(out):
        head = meta.name_of(platform)
        if spelled_alike(phrase, head):
            # a sibling NG files under another class holds other objects; the answer only says it is left out
            out += [one for one in family_of(tctx, meta, platform)
                    if one not in out and meta.class_of(one) == meta.class_of(platform)
                    and meta.name_of(one).casefold().startswith(head.casefold())]
    return tuple(out)


def kinds_named_alike(meta: NgMetadata, phrase: str, family: Sequence[str], *,
                      read: bool = False) -> tuple[tuple[str, str], ...]:
    """The kinds of platforms outside `family` that NG labels with the name of one of its platforms."""
    if NAME_STANDS_FOR != "every" or not any(spelled_alike(phrase, meta.name_of(one)) for one in family):
        return ()
    held = meta if read else _held_only(meta)
    if read:
        try:
            meta.all_kinds()
        except (NgError, Refusal, _CachedOnly.NotCached):
            held = _held_only(meta)
    others = [one for one in _held_platforms(held) if one not in family]
    return tuple((platform, kind) for platform, kind, _label in held.kinds_spelled(phrase, others))


def name_kinds(meta: NgMetadata, phrase: str, family: Sequence[str], own: Sequence[str], *,
               read: bool = False) -> tuple[tuple[str, str], ...]:
    """A name NG keeps a list of stands for that whole list, else for every kind NG labels with the name."""
    listed = listed_by_name(meta, phrase) if NAME_STANDS_FOR == "every" else ()
    if listed:
        return tuple(pair for pair in listed if not (pair[0] in family and pair[1] in own))
    return kinds_named_alike(meta, phrase, family, read=read)


def fold_kind(platforms: Sequence[str], kind: str | None,
              named: Sequence[tuple[str, str]]) -> tuple[list[str], tuple[tuple[str, str], ...]]:
    """A name's reads of one kind made one read: its other pairs of that kind join the platforms read."""
    joined = list(dict.fromkeys([*platforms, *(platform for platform, other in named if kind and other == kind)]))
    return joined, tuple(pair for pair in named if not (kind and pair[1] == kind))


def kinds_read_for_names(tctx: ToolCtx, ng: NgClient) -> None:
    """Every platform's kinds, read once when the sentence says a platform's NG name and some are not held yet."""
    held = metadata_in_cache(tctx)
    if held is None or not tctx.sentence or len(_held_platforms(held)) == len(held.platforms):
        return
    if not any(one.as_ == "platform" and any(spelled_alike(one.word, held.name_of(platform))
                                             for platform in one.platforms) for one in asked_scope(tctx, held)):
        return
    try:
        ng_metadata(tctx, ng).all_kinds()
    except (NgError, Refusal):
        return


def sentence_names_platform(tctx: ToolCtx, platforms: Iterable[str]) -> bool:
    """Whether a run of the sentence is a catalog word of one of `platforms`, read without NG's metadata."""
    wanted = set(platforms)
    return bool(tctx.sentence) and any(set(tctx.catalog.platforms_by_word(run)) & wanted
                                       for run in _grams(tctx.sentence or ""))


def _held_only(meta: NgMetadata) -> NgMetadata:
    """The same metadata read from what its cache entry holds, so reading it asks NG nothing."""
    entry = getattr(meta.view, "entry", None)
    if entry is None:
        return meta
    held = NgMetadata(MetadataView(entry, _CachedOnly()))  # type: ignore[arg-type]
    held.listed, held.vendors = meta.listed, meta.vendors
    return held


def own_kinds_of(tctx: ToolCtx, meta: NgMetadata, phrase: str, family: Sequence[str]) -> tuple[str, ...]:
    """The kinds the catalog pairs with a platform's name as that platform's own objects."""
    said = [phrase, *(meta.name_of(one) for one in family)]
    return tuple(dict.fromkeys(kind for word in said for platform, kind in tctx.catalog.kinds_by_word(word)
                               if platform in family))


def family_said(meta: NgMetadata, platforms: Sequence[str]) -> str:
    return _and_listed([meta.name_of(one) for one in platforms])


def named_kinds_said(meta: NgMetadata, named: Sequence[tuple[str, str]]) -> str:
    return _and_listed([f"{meta.name_of(platform)}'s kind {_label_held(meta, platform, kind)} ({kind})"
                        for platform, kind in named])


def name_readings_said(meta: NgMetadata, word: ScopeWord) -> str:
    """Every reading of a name the person said, by NG's names and labels."""
    return _and_listed([meta.name_of(one) for one in word.platforms]
                       + ([named_kinds_said(meta, word.named_kinds)] if word.named_kinds else []))


def scope_said(meta: NgMetadata, scope: Mapping[str, Any]) -> str:
    """One read's scope by NG's labels."""
    platforms = [scope["platform"]] if scope.get("platform") else list(scope.get("platforms") or [])
    kind = str(scope.get("kind") or "")
    label = _label_held(meta, platforms[0], kind) if platforms else kind
    return f"the {label} ({kind}) objects of {family_said(meta, platforms)}"


def _label_held(meta: NgMetadata, platform: str, kind: str) -> str:
    try:
        return _kind_label(meta, platform, kind)
    except _CachedOnly.NotCached:
        return kind


def reads_said(scope: Mapping[str, Any]) -> str:
    """A read's scope as a call writes it."""
    return ", ".join(f"{key} {', '.join(value) if isinstance(value, list) else value}" for key, value in scope.items()
                     if value is not None)


def named_kinds_plan(meta: NgMetadata, named: Sequence[tuple[str, str]], *, from_list: bool = True) -> str:
    """What to do with the kinds of other platforms a name stands for too."""
    reads = "; ".join(f"scope platform {platform}, kind {kind}" for platform, kind in named)
    said = (f"NG's {LISTED_NAME} list holds {named_kinds_said(meta, named)} as well, and the name stands for the "
            "whole list" if from_list and meta.listed and set(named) <= set(meta.listed) else
            f"NG gives the same name to {named_kinds_said(meta, named)}, and the name stands for those as well")
    return (f"{said}: read them too ({reads}) and combine the sets with combine_selections op union, then draft or "
            "read the measure over the union.")


def read_as_vocabulary(tctx: ToolCtx, meta: NgMetadata | None, phrase: str, *,
                       platforms: Sequence[str] = ()) -> list[WordReading]:
    """What a whole run of the person's words names as a word of NG's vocabulary, read in READING_ORDER: the
    readings of the first of class, platform and kind that the run spells whole. Empty when it spells none of
    them; the run is then left for the name search. A word inside a longer run is part of that run and is not read
    on its own ('vmware' in 'SIM - vmware'). A property is a word of one kind, so it is read where the kind's
    platform is known (property_readings).

    The catalog's words are always read. NG's own words are read too when NG's metadata is already at hand for the
    call (`meta`): its class keys and labels, its platform keys and names, and the kinds of the `platforms` the call
    named. Nothing more is read from NG for it, so a plain name search stays one read of NG.

    A run that spells a class and a kind alike ('containers': the class Container and the kind container) is read
    as both: which of the two the person means is not chosen here, so the answer says both readings or asks.

    A run that is none of them but a word the catalog's word table knows as a measure ('cpu', 'ram') is read as
    that measure, with the families the table names (measure_readings). Unlike the others, a measure reading takes
    nothing away from the name search - objects may wear the word as their name - and it narrows no set."""
    classes = class_readings(tctx, meta, phrase)
    if classes:
        return classes + _kind_readings(tctx, meta, phrase, platforms)
    named: dict[str, None] = {}
    for platform in tctx.catalog.platforms_by_word(phrase):
        if meta is None or platform in meta.platforms:
            named.setdefault(platform, None)
    if meta is not None:
        for platform, info in sorted(meta.platforms.items()):
            if spelled_alike(phrase, platform) or spelled_alike(phrase, info.name):
                named.setdefault(platform, None)
    if named and meta is not None:
        # a name NG gives several things is one reading of all of them, never the first one met
        out: list[WordReading] = []
        for platform in named:
            if not any(platform in one.platforms for one in out):
                family = platform_family(tctx, meta, phrase, [platform])
                own = own_kinds_of(tctx, meta, phrase, family)
                out.append(WordReading("platform", phrase, meta.name_of(platform), class_=meta.class_of(platform),
                                       platforms=family, named_kinds=name_kinds(meta, phrase, family, own),
                                       own_kinds=own))
        return out
    if named:
        return [WordReading("platform", phrase, platform, platforms=(platform,)) for platform in named]
    return _kind_readings(tctx, meta, phrase, platforms) or measure_readings(tctx, phrase)


def measure_readings(tctx: ToolCtx, phrase: str) -> list[WordReading]:
    """The run of the person's words as a measure: one reading with the metric families the catalog's word table
    names for it ('RAM' -> memory); none when the table names none."""
    families = families_named(tctx, phrase)
    return [WordReading("measure", phrase, phrase, families=families)] if families else []


def families_named(tctx: ToolCtx, word: str | None) -> tuple[str, ...]:
    """The metric families the catalog's word table names for a word; none without a word, or from a catalog that
    keeps no word table."""
    if not word:
        return ()
    read = getattr(tctx.catalog, "families_by_word", None)
    return tuple(read(word)) if callable(read) else ()


def class_readings(tctx: ToolCtx, meta: NgMetadata | None, phrase: str) -> list[WordReading]:
    """The classes a whole run of the person's words spells: the catalog's class words, and NG's class keys and
    labels when NG's metadata is at hand."""
    classes: dict[str, WordReading] = {}
    for row in _catalog_rows(tctx, phrase):
        if row.class_ and row.subsystem is None and row.platform is None:
            classes.setdefault(row.class_, WordReading("class", phrase, row.phrase, class_=row.class_,
                                                       platforms=_class_platforms(meta, row.class_)))
    if meta is not None:
        for key, entry in sorted(meta.classes.items()):
            if spelled_alike(phrase, key) or spelled_alike(phrase, entry["label"]):
                classes.setdefault(key, WordReading("class", phrase, entry["label"], class_=key,
                                                    platforms=_class_platforms(meta, key)))
    return list(classes.values())


def _kind_readings(tctx: ToolCtx, meta: NgMetadata | None, phrase: str,
                   platforms: Sequence[str] = ()) -> list[WordReading]:
    """The kinds a whole run of the person's words spells: the catalog's kind words (on their platforms, or on every
    platform of their class) and NG's kind keys and labels of the `platforms` the call named."""
    by_kind: dict[str, dict[str, str]] = {}
    kind_class: dict[str, str | None] = {}

    def take(platform: str | None, kind: str, label: str, class_: str | None = None) -> None:
        held = by_kind.setdefault(kind, {})
        if platform:
            held.setdefault(platform, label)
        kind_class.setdefault(kind, class_ or (meta.class_of(platform) if meta is not None and platform else None))

    for platform, kind in tctx.catalog.kinds_by_word(phrase):
        if meta is None or kind in meta.kind_keys(platform):
            take(platform, kind, kind)
    anywhere = getattr(tctx.catalog, "kind_words_anywhere", None)
    for row in (anywhere(phrase) if callable(anywhere) else []):
        take(None, row.subsystem, row.subsystem, row.class_)
    if meta is not None:
        for platform, kind, label in meta.kinds_spelled(phrase, platforms):
            take(platform, kind, label)
    return [WordReading("kind", phrase, next(iter(labels.values()), kind), kind=kind, class_=kind_class.get(kind),
                        platforms=tuple(sorted(labels)))
            for kind, labels in by_kind.items()]


def _catalog_rows(tctx: ToolCtx, phrase: str) -> list[Any]:
    """The catalog's scope rows a word matches (a catalog without them answers none)."""
    rows = getattr(tctx.catalog, "scope_words", None)
    return list(rows(phrase)) if callable(rows) else []


def _class_platforms(meta: NgMetadata | None, class_: str) -> tuple[str, ...]:
    if meta is None:
        return ()
    return tuple(sorted(platform for platform, info in meta.platforms.items() if info.class_ == class_))


def property_readings(meta: NgMetadata, phrase: str, platform: str) -> list[WordReading]:
    """The configuration properties of the kinds one platform records that a word spells ('slots' is the Slots of
    a tape library's Frame), in the order NG lists the kinds. Metadata only; nothing about an object is read."""
    out: list[WordReading] = []
    for kind in meta.kind_keys(platform)[:MAX_PROPERTY_KINDS]:
        for row in meta.view.properties(platform, kind):
            key = _text(row.get("property_name") or row.get("key"))
            label = _text(row.get("label")) or key
            if key and (alike_in_number(phrase, key) or alike_in_number(phrase, label)):
                out.append(WordReading("property", phrase, label, class_=meta.class_of(platform),
                                       platforms=(platform,), kind=kind, property_=key))
    return out


def _kind_label(meta: NgMetadata, platform: str, kind: str) -> str:
    return next((row["label"] for row in meta.kinds_of(platform) if row["kind"] == kind and row["label"]), kind)


def _property_sentence(meta: NgMetadata, owners: list[WordReading]) -> str:
    """'Slots is a property NG records for the Frame objects of TS4500 Tape Library.'"""
    first = owners[0]
    kinds = list(dict.fromkeys(f"{_kind_label(meta, one.platforms[0], one.kind or '')} ({one.kind})"
                               for one in owners))
    platform = meta.name_of(first.platforms[0])
    return (f"{first.label} is a property NG records for the {' and '.join(kinds)} objects of {platform}, not a "
            "kind of object.")


#: Words that say how many of a thing a property holds, not which thing: 'Port Count', 'Total ports', 'Number of VMs'.
_COUNT_WORDS = frozenset({"count", "number", "num", "total", "used", "unused", "free", "available", "licensed", "of"})


def _alike(said: str, own: str, *, counted: bool) -> bool:
    """A word against one word of a kind: its plural always, the same word or its singular only as a count."""
    if said in (own + "s", own + "es"):
        return True
    return counted and (said == own or own in (said + "s", said + "es"))


def kinds_counted(meta: NgMetadata, platform: str, kind: str, key: str, label: str | None = None
                  ) -> list[WordReading]:
    """The other kinds of a platform that a property of one of its kinds counts ('Port Count' of a switch: its Port
    objects). Count words aside, the property's last word spells the kind - in the plural, or said with a count
    word; a kind of a longer label ('SAN Port') is met by its last word only with a count word. A property named
    after one thing ('Host' of a VM) counts nothing. Metadata only."""
    whole: dict[str, WordReading] = {}
    tail: dict[str, WordReading] = {}
    for spelling in (label, key):
        words = words_of(spelling)
        rest = [one for one in words if one not in _COUNT_WORDS]
        if not rest:
            continue
        head, counted = rest[-1], len(rest) < len(words)
        for row in meta.kinds_of(platform):
            other = row["kind"]
            if other == kind or other in whole:
                continue
            own = words_of(row["label"])
            reading = WordReading("kind", label or key, row["label"], class_=meta.class_of(platform),
                                  platforms=(platform,), kind=other)
            if any(_alike(head, one, counted=counted) for one in {"".join(words_of(other)), "".join(own)} if one):
                whole[other] = reading
            elif counted and len(own) > 1 and _alike(head, own[-1], counted=True):
                tail.setdefault(other, reading)
    return list(whole.values()) or list(tail.values())


def _and(items: Sequence[str]) -> str:
    return items[0] if len(items) == 1 else ", ".join(items[:-1]) + " and " + items[-1]


@dataclass(frozen=True)
class CountedKinds:
    """Properties of one kind that count the objects of other kinds of its platform, and the word of the person's
    sentence that names those kinds (None when the sentence names them nowhere but inside a property's own name)."""

    platform: str
    kind: str
    kind_label: str
    properties: tuple[tuple[str, str], ...]          # (key, NG's label) of each property that counts them
    counted: tuple[WordReading, ...]
    word: str | None = None

    def to_json(self) -> dict[str, Any]:
        out: dict[str, Any] = {"platform": self.platform, "kind": self.kind,
                               "properties": [key for key, _label in self.properties],
                               "counts": [{"kind": one.kind, "label": one.label} for one in self.counted]}
        if self.word:
            out["word"] = self.word
        return out

    def also_reads_as(self) -> list[dict[str, Any]]:
        """The kinds the person's word names beside the properties read, as a listing's also_reads_as says them."""
        return [{**one.to_json(), "word": self.word} for one in self.counted] if self.word else []

    def note(self, container_ref: str | None = None) -> str:
        """What the model is told beside the values: which reading they are and where the objects are listed; when
        the person's word names the objects, that neither reading is chosen for them."""
        labels = [label for _key, label in self.properties]
        objects = _and([one.label for one in self.counted])
        under = f", container_ref {container_ref} for those under it" if container_ref else ""
        how = (f"list_objects (scope kind {' or '.join(str(one.kind) for one in self.counted)}, platform "
               f"{self.platform}{under}) lists them; count_only counts them")
        if self.word is None:
            return (f"{_and(labels)} {'is a value' if len(labels) == 1 else 'are values'} the {self.kind_label} "
                    f"reports about itself, not the {objects} objects NG monitors: {how}. When the person asked "
                    "about those objects, say both or ask which one is meant.")
        readings = [WordReading("property", self.word, label, platforms=(self.platform,), kind=self.kind,
                                property_=key) for key, label in self.properties]
        return both_readings_note(self.word, [*readings, *self.counted]) + f" The {objects} objects: {how}."

    def said(self) -> str | None:
        """The sentence the person reads beside the values when their word names the objects too."""
        if self.word is None:
            return None
        labels = [label for _key, label in self.properties]
        what = "property" if len(labels) == 1 else "properties"
        return (f"The word {self.word!r} names both the {what} {_and(labels)} of the {self.kind_label} and the "
                f"{_and([one.label for one in self.counted])} objects NG monitors; the value shown is the {what}.")


def counted_kinds(tctx: ToolCtx, meta: NgMetadata, read: Iterable[tuple[str, str, str, str]], *,
                  leave_out: Sequence[str] = ()) -> list[CountedKinds]:
    """The kinds the properties read count (read: platform, kind, key and label of each property of a grain), one
    entry per grain, with the word of the person's sentence that names a counted kind. A property's own name said
    whole ('port count') names the property, not the kind; the names in `leave_out` are never read."""
    grains: dict[tuple[str, str], tuple[list[tuple[str, str]], dict[str, WordReading]]] = {}
    for platform, kind, key, label in read:
        try:
            found = kinds_counted(meta, platform, kind, key, label)
        except (NgError, Refusal, _CachedOnly.NotCached):
            continue  # kinds NG did not give now: the values are still the answer
        if not found:
            continue
        properties, counted = grains.setdefault((platform, kind), ([], {}))
        properties.append((key, label or key))
        for one in found:
            counted.setdefault(str(one.kind), one)
    out: list[CountedKinds] = []
    for (platform, kind), (properties, counted) in grains.items():
        named = [*leave_out, *(word for pair in properties for word in pair)]
        out.append(CountedKinds(platform=platform, kind=kind, kind_label=_kind_label(meta, platform, kind),
                                properties=tuple(properties), counted=tuple(counted.values()),
                                word=_word_for_kinds(tctx, meta, platform, list(counted.values()), named)))
    return out


def _word_for_kinds(tctx: ToolCtx, meta: NgMetadata, platform: str, kinds: list[WordReading],
                    leave_out: Sequence[str]) -> str | None:
    """The first word of the person's sentence, outside `leave_out`, that names one of the kinds: as the one reader
    of the person's words reads it, or spelled as the kind's key, label or the label's last word."""
    if not tctx.sentence:
        return None
    wanted = {one.kind for one in kinds}
    try:
        said = said_vocabulary(tctx, meta, leave_out=leave_out, platforms=(platform,))
    except (NgError, Refusal, _CachedOnly.NotCached):
        said = []
    for word in said:
        if not word.short_plural and any(one.as_ == "kind" and one.kind in wanted for one in word.readings):
            return word.written
    spoken = words_of(tctx.sentence)
    taken: set[int] = set()
    for phrase in leave_out:
        size = len(words_of(phrase))
        for at in positions(spoken, tuple(words_of(phrase))):
            taken.update(range(at, at + size))
    own = {spelled for one in kinds
           for spelled in ("".join(words_of(one.kind)), "".join(words_of(one.label)), *words_of(one.label)[-1:])
           if spelled}
    for at, spelled in enumerate(spoken):
        # a short plural ('has') is too often an English word to be read as a kind ('ha')
        if at not in taken and any(spelled == one or (len(spelled) > 3 and _alike(spelled, one, counted=True))
                                   for one in own):
            return spelled
    return None


def reading_note(name: str, readings: list[WordReading], wearing: Sequence["Hit"]) -> str:
    """What a search tells the model when the person's word is a word of NG's vocabulary: what it names, how to
    read that, and that objects wearing the word as a name are not what was asked."""
    first = readings[0]
    what = _READ_AS_WORDS.get(first.as_, first.as_)

    def on(one: WordReading) -> str:
        return f" (on {', '.join(one.platforms)})" if one.platforms else ""

    if len({one.as_ for one in readings}) > 1:
        return both_readings_note(name, readings, wearing)

    if first.as_ == "class":
        named = " and ".join(f"{what} {one.class_} ({one.label})" for one in readings)
        how = (f"list its objects with devices (class {first.class_}) or list_objects (a scope with class "
               f"{first.class_} and the kind asked)")
    elif first.as_ == "platform":
        named = " and ".join(f"{what} {one.platforms[0]} ({one.label})" for one in readings)
        how = "list its objects with list_objects (a scope with that platform and the kind asked)"
    else:
        named = " and ".join(f"{what} {one.kind}{on(one)}" for one in readings)
        how = "list them with list_objects (a scope with that kind), or under a container the person named"
    note = (f"{name!r} is what NG calls {named}. Words of NG's vocabulary are read as that before any name, so the "
            f"person's word is read as {what}, not as the name of an object: {how}.")
    if wearing:
        kinds = _counts(f"{hit.platform} {hit.kind}" for hit in wearing)
        note += (f" {len(wearing)} object(s) also wear the name {name!r} ("
                 + ", ".join(f"{grain}: {count}" for grain, count in kinds.items())
                 + "); they are not candidates for this sentence.")
    return note


def both_readings_note(name: str, readings: Sequence[WordReading], wearing: Sequence["Hit"] = ()) -> str:
    """What the model is told when one word of the person names both a class and a kind: neither is chosen for
    them. Both are read and said, or the person is asked which one is meant."""
    parts = []
    for one in readings:
        if one.as_ == "class":
            parts.append(f"the class {one.class_} ({one.label}; its devices are listed with devices, class "
                         f"{one.class_})")
        elif one.as_ == "kind":
            where = f" on {', '.join(one.platforms)}" if one.platforms else ""
            parts.append(f"the kind of object {one.kind}{where} (listed with list_objects, scope kind {one.kind})")
        else:
            parts.append(f"{_READ_AS_WORDS.get(one.as_, one.as_)} {one.label}")
    note = (f"{name!r} names both {' and '.join(parts)}. Which one the person means is not chosen for them: read "
            "both and draft both answers (each says which reading it is), or ask which one is meant (a question "
            "why other with the readings as values).")
    if wearing:
        note += f" {len(wearing)} object(s) also wear the name {name!r}; they are not candidates for this sentence."
    return note


def also_platforms(tctx: ToolCtx, meta: NgMetadata, asked: list[str], kind: str | None = None, *,
                   ng: NgClient | None = None, container_id: str | None = None) -> list[AlsoPlatform]:
    """The sibling platforms of the same catalog family as an asked platform that the answer does not cover (and
    that record the kind, when one is asked): Veeam is two platforms, and an answer over one of them is not an
    answer about Veeam. With `ng`, a sibling is kept only when NG counts objects of it (of the kind, under the
    container) that the answer left out."""
    out: dict[str, AlsoPlatform] = {}
    for members in families_of(tctx, meta, asked):
        for other in members:
            if other in asked or other in out:
                continue
            if kind and kind not in meta.kind_keys(other):
                continue
            if ng is not None and not _holds_any(ng, other, kind, container_id):
                continue
            out[other] = AlsoPlatform(platform=other, name=meta.name_of(other))
    return list(out.values())


def _holds_any(ng: NgClient, platform: str, kind: str | None, container_id: str | None) -> bool:
    subject: dict[str, Any] = {"hw_type": platform}
    if kind:
        subject["subsystem"] = kind
    if container_id:
        subject["container"] = {"item_id": container_id}
    try:
        return _count_of(_items_call(ng, {"subject": subject, "count": True}, [], [])) > 0
    except (NgError, Refusal):
        # without NG's count the sibling is still said
        return True


def set_siblings(tctx: ToolCtx, store: RefStore, selection: Selection) -> list[AlsoPlatform]:
    """The family siblings the read behind a held set left out; every later read of the set leaves them out too."""
    if selection.result_ref is None:
        return []
    try:
        result = store.get_result(tctx.call, selection.result_ref)
    except Refusal:
        return []
    held = {one.platform for one in selection.grains}
    return [one for one in result.also_platforms if one.platform not in held]


@dataclass
class CheckedScope:
    """A scope after the checks: its words as NG spells them, the platforms the call covers and the siblings it
    does not."""

    meta: NgMetadata
    kind: str
    class_: str | None = None
    platforms: list[str] = field(default_factory=list)
    container: ObjectRef | None = None
    covered: list[str] = field(default_factory=list)
    also: list[AlsoPlatform] = field(default_factory=list)
    #: What the check read differently from how the call wrote it (a class word that is not the platforms' own).
    notes: list[str] = field(default_factory=list)

    def admits(self, hit: "Hit") -> bool:
        """Whether an object found elsewhere lies inside this scope (the container as its direct parent)."""
        if hit.kind != self.kind:
            return False
        if self.platforms and hit.platform not in self.platforms:
            return False
        if self.class_ and (hit.class_ or self.meta.class_of(hit.platform)) != self.class_:
            return False
        if self.container is not None and hit.parent_id != self.container.item_id:
            return False
        return True

    def as_read(self, scope: dict[str, Any]) -> dict[str, Any]:
        """The scope argument as it was read: the class the check settled on in place of the one the call wrote, so a
        later read of the same set names it the way NG knows it."""
        if _key_word(scope.get("class")) == (self.class_ or ""):
            return scope
        out = {key: value for key, value in scope.items() if key != "class"}
        if self.class_:
            out["class"] = self.class_
        return out

    def search_filters(self) -> list[dict[str, str]]:
        """The same scope as NG's search takes it, one search per named platform."""
        base: dict[str, str] = {"subsystem": self.kind}
        if self.class_:
            base["class"] = self.class_
        return [{**base, "hw_type": platform} for platform in self.platforms] or [base]

    def coverage(self) -> Coverage:
        return Coverage(platforms=[CoveragePlatform(platform=platform, kind=self.kind, status="covered")
                                   for platform in self.covered])


#: What the assistant is told when a scope's container is one of several objects the person has not chosen between.
CONTAINER_CHOICE_NEXT_STEP = ("Ask which one is meant (a question with detail.object_refs as options) and use the ref "
                              "the person picks as container_ref; nothing is read under any of them before that.")


def waiting_said(objects: Sequence[ObjectRef], what: str) -> str:
    """Why nothing was read about unchosen objects, in the person's words; {them} in `what` reads 'it' or 'any of
    them'."""
    near = list(dict.fromkeys(obj.name for obj in objects if obj.origin.how == "near_name"))
    if near:
        phrase = next((obj.origin.phrase for obj in objects if obj.origin.how == "near_name" and obj.origin.phrase),
                      None)
        asked = f'No object is named "{phrase}"' if phrase else "No object wears the name asked"
        close = (f"{near[0]} has a name close to it, and whether it is the one meant has not been confirmed"
                 if len(near) == 1 else f"{_and_listed(near)} have names close to it, and whether one of them is "
                                        "meant has not been confirmed")
        return f"{asked}; {close}, so {what.format(them='it' if len(near) == 1 else 'any of them')}."
    done = what.format(them="any of them")
    phrases = list(dict.fromkeys(obj.origin.phrase for obj in objects if obj.origin.phrase))
    if phrases and all(obj.origin.phrase and not _same_name(obj.origin.phrase, obj.name) for obj in objects):
        # the words only matched these objects: the person's words are said, never a name as if it were theirs
        quoted = _and_listed(['"' + one + '"' for one in phrases])
        return f"More than one object matches {quoted}, and which one is meant has not been chosen yet, so {done}."
    names = list(dict.fromkeys(obj.name for obj in objects))
    worn = f"the name {names[0]}" if len(names) == 1 else f"the names {_and_listed(names)}"
    return f"More than one object wears {worn}, and which one is meant has not been chosen yet, so {done}."


def candidate_group(tctx: ToolCtx, store: RefStore, obj: ObjectRef) -> list[ObjectRef]:
    """The candidates the same search found beside `obj`: the thread's candidates of the same words (the phrase the
    person wrote, else the name) found in the same turn, `obj` first. A candidate an earlier search left behind is
    not one of them: the latest reading of the words decides which objects they may mean."""
    phrase = _phrase_of(obj)
    return [obj] + [held for held in store.list_object_refs(tctx.call)
                    if held.ref != obj.ref and held.status == "candidate" and _phrase_of(held) == phrase
                    and held.origin.turn_seq == obj.origin.turn_seq]


def _phrase_of(obj: ObjectRef) -> str:
    return " ".join((obj.origin.phrase or obj.name).casefold().split())


def settled_container(tctx: ToolCtx, store: RefStore, ref: str, ng: NgClient | None = None) -> ObjectRef:
    """The object a scope is read under, once the person has settled which one it is. A candidate - one of several
    objects the person's words matched, none picked - is refused before anything is read under it: reading under one
    of them would choose it for the person, and reading under all of them would answer about objects nobody named.
    With `ng`, a listed container the person's sentence names by its name first takes the status the name earns."""
    obj = store.get_object_ref(tctx.call, ref)
    if ng is not None:
        [obj] = named_now(tctx, store, ng, [obj], refuse=False)
    if obj.status != "candidate":
        return obj
    group = candidate_group(tctx, store, obj)
    if len(group) > 1 or obj.candidates_found > 1 or obj.origin.how == "near_name":
        said = waiting_said([obj], "nothing was read under it")
    else:
        # the words found one object, but NG matched more than were read: another may wear the name too
        said = (f"It is not known that {obj.name} is the only object of that name (NG matched more objects than "
                "were read), so nothing was read under it.")
    raise Refusal("ambiguous_subject", said,
                  detail={"object_refs": [one.ref for one in group], "container_ref": obj.ref},
                  next_step=CONTAINER_CHOICE_NEXT_STEP)


def scope_classes(meta: NgMetadata, kind: str, platforms: Sequence[str] = (),
                  class_: str | None = None) -> dict[str, list[str]]:
    """The classes a scope lies under, each with the platforms of it that the scope covers: named platforms under
    their own classes (a platform says its class, whatever class word came beside it), otherwise every platform that
    records the kind - of the named class, when there is one. The one reader of a scope's classes, for every read
    over a scope.

    NG keeps some kind keys under several classes ("host" is a storage array's host and a hypervisor, "vm" a
    virtualization, a container and a cloud VM), so a kind sent alone may lie under several classes; what a read
    over such a scope says about it is decided by its caller, never guessed here."""
    chosen = list(platforms) or [platform for platform, kinds in meta.all_kinds(class_=class_ or None).items()
                                 if kind in kinds]
    out: dict[str, list[str]] = {}
    for platform in chosen:
        own = meta.class_of(platform)
        if own:
            out.setdefault(own, []).append(platform)
    return out


#: How many platforms of one class the sentence below names before it only counts the rest.
CLASS_PLATFORMS_NAMED = 6


def several_classes_said(meta: NgMetadata, kind: str, classes: dict[str, list[str]]) -> str | None:
    """What a read over a kind sent alone says when the classes it covers (scope_classes) are more than one: that
    the set holds objects of every one of them, each class by NG's label with its platforms, and how to read one of
    them alone. None for one class or none.

    The read is made, as NG makes it: which of the classes the person's word meant is not in NG's data (the hosts
    of a storage array and the hypervisors carry one key and one label, and so do the VMs of VMware and of a cloud),
    so it is neither refused nor decided here - it is said, the same way by every read of a scope."""
    if len(classes) < 2:
        return None
    parts: list[str] = []
    for class_ in sorted(classes):
        names = sorted(meta.platform_label(one) or one for one in classes[class_])
        shown = names[:CLASS_PLATFORMS_NAMED]
        if len(names) > len(shown):
            shown.append(f"{len(names) - len(shown)} more")
        parts.append(f"{meta.class_label(class_) or class_} ({_and_listed(shown)})")
    alone = [f"class {one}" for one in sorted(classes)]
    return (f"NG keeps the kind {kind} under {len(classes)} classes, and the scope named no class and no platform, so "
            f"the set holds the {kind} objects of every one of them: {_and_listed(parts)}. Say which classes the "
            f"answer holds; a class sent beside the kind reads one of them alone ({_and_listed(alone, 'or')}).")


def _and_listed(words: Sequence[str], last: str = "and") -> str:
    return "".join(words) if len(words) < 2 else f"{', '.join(words[:-1])} {last} {words[-1]}"


def check_scope_words(tctx: ToolCtx, meta: NgMetadata, class_: str, asked: list[str], *, single: bool,
                      ng: NgClient | None, kind: str | None = None, names: NgClient | None = None) -> None:
    """The class and platforms of a scope, checked; a refusal of a word with one reading carries the scope's words
    put right (a class beside platforms that say their own is dropped, a platform word is its one platform), unless
    the word is the name of objects the sentence writes (check_platform; `names` looks it up where `ng` is not given).
    Nothing monitored (NotInUse) answers the call only when every word asked is not in use."""
    try:
        check_class(meta, class_)
    except NotInUse as exc:
        in_use = [one for one in asked if one in meta.platforms]
        if in_use:
            wrong = _class_not_in_use_beside(meta, class_, in_use, exc)
            if len(in_use) == len(asked):
                _scope_put_right(wrong, {"class": None})
            raise wrong from None
        if not asked:
            raise
    except Refusal as exc:
        # the platforms say their own class, so a wrong class word beside them is dropped with their words put right
        fixed = _platform_words_fixed(tctx, meta, asked, single, kind) if asked else None
        named = exc.detail.get("class_named") if isinstance(exc.detail, dict) else None
        if fixed is not None:
            _scope_put_right(exc, {"class": None, **fixed})
            _also_read_kept(tctx, meta, exc, asked, kind)
        elif not asked and named:
            _scope_put_right(exc, {"class": named})
        raise
    idle: dict[str, NotInUse] = {}
    for platform in asked:
        try:
            check_platform(tctx, meta, platform, ng, kind=kind, names=names)
        except NotInUse as exc:
            idle[platform] = exc
        except Refusal as exc:
            # a name the person wrote is never put right to the platform its letters hold
            named = isinstance(exc.detail, dict) and OBJECT_NAMED in exc.detail
            fixed = None if named else _platform_words_fixed(tctx, meta, asked, single, kind)
            if fixed is not None:
                _scope_put_right(exc, fixed)
            raise
    if idle:
        raise _platforms_not_in_use(tctx, asked, idle)


def _also_read_kept(tctx: ToolCtx, meta: NgMetadata, exc: Refusal, asked: list[str], kind: str | None) -> None:
    """A refusal of another word that puts a name's platform word right keeps the other reads that name stands for."""
    if not isinstance(exc.detail, dict) or ALSO_READ in exc.detail:
        return
    for platform in (one for one in asked if one not in meta.platforms):
        try:
            check_platform(tctx, meta, platform, kind=kind)
        except Refusal as refused:
            also = refused.detail.get(ALSO_READ) if isinstance(refused.detail, dict) else None
            if also:
                exc.detail[ALSO_READ] = also
                plan = named_kinds_plan(meta, [(one["platform"], one["kind"]) for one in also],
                                        from_list=kind is not None)
                exc.detail[NEXT_STEP] = f"{exc.detail.get(NEXT_STEP) or ''} {plan}".strip()
                return


def _platform_words_fixed(tctx: ToolCtx, meta: NgMetadata, asked: list[str], single: bool,
                          kind: str | None = None) -> dict[str, Any] | None:
    """The platform words of a scope put right to the platforms their names stand for; None when one has none."""
    out: list[str] = []
    for platform in asked:
        if platform in meta.platforms:
            out.append(kept_under_one(meta, platform) or platform)
            continue
        try:
            check_platform(tctx, meta, platform, kind=kind)
        except NotInUse:
            return None
        except Refusal as exc:
            detail = exc.detail if isinstance(exc.detail, dict) else {}
            like, family = detail.get("platforms_like") or [], detail.get("platforms_named") or []
            if family:
                out += family
            elif len(like) == 1:
                out.append(like[0]["platform"])
            else:
                return None
    out = list(dict.fromkeys(out))
    if single and len(out) == 1:
        return {"platform": out[0]}
    return {"platform": None, "platforms": out}


def _class_not_in_use_beside(meta: NgMetadata, class_: str, in_use: list[str], exc: NotInUse) -> Refusal:
    """A class nothing of is monitored, sent beside platforms that are: the platforms say their own class."""
    said = ", ".join(f"{platform} under {meta.class_of(platform)}" for platform in in_use)
    return Refusal("unknown_scope_value",
                   f"class {class_!r} is not the class of the platforms sent beside it: {exc.message[:1].lower()}"
                   f"{exc.message[1:]} NG lists {said}.",
                   detail={"class": class_, "classes_in_use": sorted(key for key, one in meta.classes.items()
                                                                     if one["active"]),
                           "platform_classes": {platform: meta.class_of(platform) for platform in in_use}},
                   next_step="The platforms say their own class: send the call without the class.")


def _platforms_not_in_use(tctx: ToolCtx, asked: list[str], idle: dict[str, NotInUse]) -> Refusal:
    """Platforms nothing of is monitored: the answer when they are all the call asked, else a refusal of them with
    the scope put right without them."""
    if len(idle) == 1 and len(asked) == 1:
        return next(iter(idle.values()))
    names = _and_listed([_idle_name(tctx, one) for one in idle])
    statement = f"{names} {'is' if len(idle) == 1 else 'are'} not monitored in this installation."
    if len(idle) == len(asked):
        return NotInUse(statement, detail={"platforms": list(idle)})
    rest = [one for one in asked if one not in idle]
    keys = ", ".join(idle)
    exc = Refusal("unknown_scope_value", f"{statement} The other platforms asked are monitored.",
                  detail={"not_in_use": list(idle), "in_use": rest},
                  next_step=f"Send the scope without {keys} for the rest; a scope of {keys} alone answers that "
                            f"nothing of {'it' if len(idle) == 1 else 'them'} is monitored.")
    _scope_put_right(exc, {"platforms": rest})
    return exc


def _container_kept(exc: Refusal, ref: str) -> None:
    """A refusal of a scope under a container keeps the container: what uses the container without lying under it
    is read by its relations, never by the same scope without it."""
    detail = exc.detail if isinstance(exc.detail, dict) else {}
    if SCOPE_PUT_RIGHT in detail:
        return  # the call put right keeps the container as it is
    detail["container_ref"] = ref
    said = (f"The scope stays under {ref}: a put-right call keeps container_ref. Objects that use {ref} without "
            f"lying under it are read with relations from {ref} (or topology); when NG gives no such relation, say "
            "so - never answer with the same scope without the container.")
    step = detail.get(NEXT_STEP)
    detail[NEXT_STEP] = f"{step} {said}" if step else said
    exc.detail = detail


def check_scope(tctx: ToolCtx, store: RefStore, ng: NgClient, scope: dict[str, Any]) -> CheckedScope:
    """Check a scope (ScopeArg) against NG's architecture before anything is listed: a known class, known
    platforms, a kind each named platform records (or that some platform records), and a container held by this
    thread. Refuses unknown_scope_value with the words that do exist.

    A named platform says its class: NG lists every platform under exactly one class, so the class of a scope with
    platforms is the class of those platforms, whatever class word the call carried beside them. The set the scope
    names does not change by it - a platform and a kind decide it whole - so a class word that disagrees is a slip
    of the call, said in a note and never a refusal. The platform and the kind are still checked as a pair: a kind
    the platform does not record is refused, and so is a class NG does not list at all.

    A kind sent alone - no class, no platform, no container - covers every class that records it, as NG's doors read
    it; when those are several, the note of several_classes_said says so for every read made over the scope."""
    meta = ng_metadata(tctx, ng)
    class_ = _key_word(scope.get("class"))
    single = _key_word(scope.get("platform"))
    several = [_key_word(one) for one in scope.get("platforms") or [] if _key_word(one)]
    if single and several:
        raise Refusal("malformed_request", "A scope names platform or platforms, not both.")
    asked = list(dict.fromkeys([single] if single else several))
    kind = _key_word(scope.get("kind"))
    if not kind:
        raise Refusal("malformed_request", "A scope names its kind.")
    check_scope_words(tctx, meta, class_, asked, single=bool(single), ng=ng, kind=kind)
    notes: list[str] = []
    if not asked and not class_ and not scope.get("container_ref"):
        # a kind sent alone covers every class that records it: said, never chosen
        said = several_classes_said(meta, kind, scope_classes(meta, kind))
        if said:
            notes.append(said)
    if asked and class_ and any(meta.class_of(platform) != class_ for platform in asked):
        said = ", ".join(f"{platform} under {meta.class_of(platform)}" for platform in asked)
        notes.append(f"The class {class_!r} sent beside the platforms is not theirs; NG lists {said}, so the scope "
                     "was read under the platforms' own class. The platform and the kind decide the set.")
        # one class when the platforms share it; none when they do not (each platform then says its own)
        classes = scope_classes(meta, kind, asked)
        class_ = next(iter(classes)) if len(classes) == 1 else ""
    ask = AskedScope(tctx, store)
    try:
        covered = check_kind(tctx, meta, kind, asked, class_ or None, ng=ng, ask=ask)
        class_put_right(ask, meta, scope, kind, covered)
        outside = None if asked else (_outside_asked(tctx, meta, kind, covered, class_ or None, ask)
                                      or _name_taken_for_kind(tctx, meta, kind, covered, ask))
        if outside is not None:
            raise outside
    except Refusal as exc:
        if scope.get("container_ref"):
            _container_kept(exc, str(scope["container_ref"]))
        raise
    container = None
    if scope.get("container_ref"):
        container = settled_container(tctx, store, scope["container_ref"], ng)
    also = also_platforms(tctx, meta, asked, kind, ng=ng, container_id=container.item_id if container else None)
    return CheckedScope(meta=meta, kind=kind, class_=class_ or None, platforms=asked, container=container,
                        covered=covered, also=also, notes=notes)


# ----------------------------------------------------------------------------- objects NG answered

@dataclass(frozen=True)
class Hit:
    """One object as an NG answer named it (search, listing, devices)."""

    item_id: str
    name: str
    platform: str
    kind: str
    class_: str | None = None
    parent_id: str | None = None
    parent_name: str | None = None
    parent_kind: str | None = None
    #: The platform of the parent, when NG's row names it (parent_hw_type, or the parent among the row's parents).
    parent_platform: str | None = None
    #: The names of every direct parent NG's row lists (its parents), beside the one it names as the parent.
    parent_names: tuple[str, ...] = ()
    #: (name, platform, kind) of each of those parents.
    parent_grains: tuple[tuple[str, str | None, str | None], ...] = ()
    #: The matched address of an address search, as NG answered it beside the object (never looked up).
    matched_ip: str | None = None
    #: The path of the object's page as NG gave it, when its row carries one.
    ui_path: str | None = None
    #: Whether NG's row carried the ui_path key at all: a null there says NG has no page for the object.
    ui_path_sent: bool = False
    #: The page of the parent named by parent_id as NG gave it (parent_ui_path, or the ui_path of that parent among
    #: the row's parents), and whether NG gave it at all: a null there says NG has no page for the parent.
    parent_ui_path: str | None = None
    parent_ui_path_sent: bool = False
    #: NG's labels of the object's class, platform and kind as its row gave them (None when the row has none).
    class_label: str | None = None
    platform_label: str | None = None
    kind_label: str | None = None

    def labels(self) -> dict[str, str | None]:
        """NG's labels of the row under the names an agent row gives them."""
        return {"class_label": self.class_label, "platform_label": self.platform_label, "kind_label": self.kind_label}


def _matched_ip(row: dict[str, Any]) -> str | None:
    """The addresses an address search matched on this object, as NG's search answers them beside it (matched_ips,
    present only when the search named its address operation); None when NG gave none."""
    ips = row.get("matched_ips")
    if not isinstance(ips, list):
        return None
    said = ", ".join(dict.fromkeys(_text(one) for one in ips if _text(one)))
    return said[:300] or None


def _parent_platform(row: dict[str, Any], parent_id: str | None) -> str | None:
    """The platform NG gives the parent a row names by its id: the row's parent_hw_type, else the parent's own
    hw_type among the parents NG lists with the row; None when NG names neither."""
    said = _text(row.get("parent_hw_type"))
    if _is_key(said):
        return said
    parents = row.get("parents")
    if not parent_id or not isinstance(parents, list):
        return None
    for one in parents:
        if isinstance(one, dict) and _text(one.get("item_id")) == parent_id:
            platform = _text(one.get("hw_type_key") or one.get("hw_type"))
            return platform if _is_key(platform) else None
    return None


def _parent_page(row: dict[str, Any], parent_id: str | None) -> tuple[str | None, bool]:
    """The page NG gives the parent a row names by its id, and whether it gave one at all: the row's parent_ui_path,
    else the ui_path of that parent among the parents NG lists with the row (a search row). (None, False) when NG
    said nothing of it."""
    if not parent_id:
        return None, False
    if "parent_ui_path" in row:
        return _page(row.get("parent_ui_path")), True
    parents = row.get("parents")
    for one in parents if isinstance(parents, list) else []:
        if isinstance(one, dict) and _text(one.get("item_id")) == parent_id and "ui_path" in one:
            return _page(one.get("ui_path")), True
    return None, False


def _page(path: Any) -> str | None:
    """A page of NG's UI: a root-relative path, never another site's (compose.links.in_app_path, the one rule)."""
    from ..compose.links import in_app_path

    return in_app_path(path)


def _parent_names(row: dict[str, Any]) -> tuple[str, ...]:
    """The names of the direct parents NG lists with a row (its parents), in NG's order."""
    parents = row.get("parents")
    names = [_text(one.get("label") or one.get("name")) for one in parents if isinstance(one, dict)] \
        if isinstance(parents, list) else []
    return tuple(dict.fromkeys(name for name in names if name))


def _parent_grains(row: dict[str, Any]) -> tuple[tuple[str, str | None, str | None], ...]:
    """(name, platform, kind) of each direct parent NG lists with a row."""
    parents = row.get("parents")
    found = []
    for one in parents if isinstance(parents, list) else []:
        name = _text(one.get("label") or one.get("name")) if isinstance(one, dict) else ""
        if name:
            found.append((name, _text(one.get("hw_type_key") or one.get("hw_type")) or None,
                          _text(one.get("subsystem")) or None))
    return tuple(found)


def hit_of(row: dict[str, Any]) -> Hit | None:
    """An object from one NG row; None for a row without an id, a platform or a kind (it cannot be a ref)."""
    item_id = _text(row.get("item_id"))
    platform = _text(row.get("hw_type_key") or row.get("hw_type"))
    kind = _text(row.get("subsystem"))
    if not item_id or len(item_id) > 128 or not _is_key(platform) or not _is_key(kind):
        return None
    class_ = _text(row.get("class"))
    parent = row.get("parent")
    parent_id = _text(row.get("parent_id")) or None
    parent_page, parent_page_sent = _parent_page(row, parent_id)
    return Hit(item_id=item_id, name=_text(row.get("label") or row.get("name")), platform=platform, kind=kind,
               class_=class_ if _is_key(class_) else None, parent_id=parent_id,
               parent_name=_text(parent) if isinstance(parent, str) and _text(parent) else None,
               parent_kind=_text(row.get("parent_subsystem")) or None,
               parent_platform=_parent_platform(row, parent_id), parent_names=_parent_names(row),
               parent_grains=_parent_grains(row),
               matched_ip=_matched_ip(row),
               ui_path=_page(row.get("ui_path")), ui_path_sent="ui_path" in row,
               parent_ui_path=parent_page, parent_ui_path_sent=parent_page_sent,
               class_label=_text(row.get("class_label")) or None,
               platform_label=_text(row.get("hw_type_label")) or None,
               kind_label=_text(row.get("subsystem_label")) or None)


#: NG's self-monitoring keeps its own table sizes as these rows; nobody monitors them, so nothing lists them.
NG_BOOKKEEPING_PLATFORM = "timescaledb"
NG_BOOKKEEPING_KINDS = frozenset({"schema", "hw_type", "subsystem", "table"})


def ng_bookkeeping(platform: str | None, kind: str | None) -> bool:
    """NG's own bookkeeping grain; NG's database itself (timescaledb/db) is a real object and stays."""
    return platform == NG_BOOKKEEPING_PLATFORM and kind in NG_BOOKKEEPING_KINDS


def bookkeeping_row(row: Mapping[str, Any]) -> bool:
    return ng_bookkeeping(_text(row.get("hw_type_key") or row.get("hw_type")), _text(row.get("subsystem")))


def listed_hit(row: dict[str, Any]) -> Hit | None:
    """hit_of for a row of an NG listing or search: None for NG's bookkeeping rows too."""
    return None if bookkeeping_row(row) else hit_of(row)


@dataclass
class SearchRead:
    """What one search read: the objects, how many NG counted, and the rows that could not be objects."""

    hits: list[Hit]
    total: int
    dropped: int = 0
    #: How NG says it matched names (its metadata.name_filter {version, op, value}), when it says so. An NG that
    #: says nothing matched as it always did: the name contains the searched words.
    name_filter: dict[str, Any] | None = None

    @property
    def whole(self) -> bool:
        """True when every object NG counted was read."""
        return self.total <= len(self.hits) + self.dropped


def read_search(ng: NgClient, params: dict[str, Any]) -> SearchRead:
    data = _unwrap(ng.get(SEARCH_PATH, params))
    rows = _dict_rows(data)
    metadata = data.get("metadata") if isinstance(data, dict) and isinstance(data.get("metadata"), dict) else {}
    total = len(rows)
    if isinstance(metadata.get("total"), int):
        total = metadata["total"]
    elif rows and isinstance(metadata.get("max"), int):
        total = metadata["max"] + 1  # NG says the last index of the whole match set, not its size
    total = max(total, len(rows))
    listed = [row for row in rows if not bookkeeping_row(row)]
    hits = [hit for hit in (hit_of(row) for row in listed) if hit is not None]
    said = metadata.get("name_filter") if isinstance(metadata.get("name_filter"), dict) else None
    return SearchRead(hits=hits, total=total - (len(rows) - len(listed)), dropped=len(listed) - len(hits),
                      name_filter=said)


#: How many levels above an object a read of its places goes (its parent, the parent's parent, one more).
ABOVE_DEPTH = 3
#: The most objects of one name whose places a search reads to find the one the sentence places.
MAX_ABOVE_READS = 8

#: How a name search may match the searched words: the whole name (eq), its start, its end, or anywhere in it.
NAME_OPS = ("eq", "prefix", "suffix", "contains")
#: The name operations that answer the set of objects whose names match, never a question which one.
NAME_SET_OPS = frozenset({"prefix", "suffix", "contains"})
#: How each name operation is said.
NAME_OP_WORDS = {"eq": "is", "prefix": "starts with", "suffix": "ends with", "contains": "contains"}


# ----------------------------------------------------------------------------- the words that narrow a listing
#
# One reader of the person's words for every listing: list_objects, the name search and the address search that
# answer a set (name_op / operator prefix, suffix, contains, range, subnet) and devices. A word of the sentence that
# names a class, a kind or a platform of NG says which objects the person asks about; it is never passed over. A set
# read without a scope is narrowed to the objects such a word names, a word that names two things (the class
# Container and the kind container) is never read as one of them for the person, and a listing whose call named one
# reading says the other one beside its answer.

#: A word the person wrote shorter than this is never read as a misspelled word of NG's vocabulary.
MIN_SLIP_CHARS = 6


def one_slip(said: str, own: str) -> bool:
    """True when a word the person wrote is a word of NG's vocabulary with one slip of the hand: two neighbouring
    letters swapped ('contianers'), one letter left out ('contaners') or one letter typed twice ('containners').
    The first letter is never the slip, and a word shorter than MIN_SLIP_CHARS is never read so, so a short word or
    another real word is not taken for a word it merely resembles."""
    if len(said) < MIN_SLIP_CHARS or not own or said == own or said[0] != own[0]:
        return False
    if len(said) == len(own):
        apart = [at for at, (one, other) in enumerate(zip(said, own)) if one != other]
        return (len(apart) == 2 and apart[1] == apart[0] + 1 and said[apart[0]] == own[apart[1]]
                and said[apart[1]] == own[apart[0]])
    if len(said) == len(own) - 1:
        return any(own[:at] + own[at + 1:] == said for at in range(1, len(own)))
    if len(said) == len(own) + 1:
        return any(said[at] == said[at - 1] and said[:at] + said[at + 1:] == own for at in range(1, len(said)))
    return False


def _vocabulary_words(meta: NgMetadata, platforms: Sequence[str]) -> set[str]:
    """The one-word class, platform and kind names NG gives (keys and labels, in the singular and the plural), for
    reading a misspelled word of the person against them."""
    words: set[str] = set()

    def add(text: str | None) -> None:
        spoken = words_of(text)
        if len(spoken) == 1:
            words.update({spoken[0], spoken[0] + "s", spoken[0] + "es"})

    for key, entry in meta.classes.items():
        add(key)
        add(entry["label"])
    for platform, info in meta.platforms.items():
        add(platform)
        add(info.name)
    for platform in platforms:
        for row in meta.kinds_of(platform):
            add(row["kind"])
            add(row["label"])
    return words


def mended(word: str, vocabulary: set[str]) -> str | None:
    """The one word of NG's vocabulary a word of the person spells with one slip of the hand (one_slip); None when
    the word is one of them as written, spells none of them, or could be more than one."""
    if word in vocabulary:
        return None
    found = {own for own in vocabulary if one_slip(word, own)}
    return found.pop() if len(found) == 1 else None


@dataclass(frozen=True)
class SaidWord:
    """A run of the person's words that names a word of NG's vocabulary, and what it names (read_as_vocabulary).
    `written` is the run as the person wrote it; `read` is the same run as NG spells it, which differs only when a
    slip of the hand in it was mended (one_slip)."""

    written: str
    read: str
    readings: tuple[WordReading, ...]
    #: what the run names in XorMon's dictionary of vendors, when the call read it with the dictionary
    vendor: VendorRead | None = None

    @property
    def names_both(self) -> bool:
        """True when the run names a class and a kind at once ('containers')."""
        return {"class", "kind"} <= {one.as_ for one in self.readings}

    @property
    def short_plural(self) -> bool:
        """True for a word of three letters ending in s, which may be the plural of a two-letter key of NG ('vms')
        or an English word that only looks like one ('has' and the HA kind): read as a narrowing word only where
        the objects found confirm it."""
        return len(self.written) <= 3 and self.written.endswith("s")

    def to_json(self) -> dict[str, Any]:
        out: dict[str, Any] = {"word": self.written, "readings": [one.to_json() for one in self.readings]}
        if self.read != self.written:
            out["read_as_written"] = self.read
        return out


def _longest_run(meta: NgMetadata | None, platforms: Sequence[str]) -> int:
    # NG's names run longer than the catalog's phrases, and a name read in pieces reads as another name
    if meta is None:
        return LONGEST_GRAM
    try:
        return max(LONGEST_GRAM, meta.longest_name(platforms))
    except _CachedOnly.NotCached:
        return max(LONGEST_GRAM, meta.longest_name(()))


def said_vocabulary(tctx: ToolCtx, meta: NgMetadata, *, before: str | None = None, leave_out: Sequence[str] = (),
                    platforms: Sequence[str] = (), vendors: VendorDictionary | None = None,
                    vendor_names: bool = False) -> list[SaidWord]:
    """The runs of the person's sentence that name words of NG's vocabulary - a class, a platform or a kind, read
    in READING_ORDER by read_as_vocabulary, or a measure - longest first and never overlapping, in the order they
    were said.

    `before` is the name or the address a set is looked up by: only the words said before it are read, since what a
    listing is of is said before what it is looked up by ("containers which start with SIM"); the whole sentence
    when the words are not said in it. The words of `leave_out` are never read: a name is not a narrowing word of
    its own search. Kinds are read on `platforms` beside the catalog's words. A single word that names nothing as
    written is read once more with one slip of the hand mended (mended), when exactly one word of NG's vocabulary is
    that close. Without a sentence (a call from outside a chat) nothing was said, so nothing is read.

    With `vendors`, a run that names nothing else but a vendor or model of that dictionary is read as it (a reading
    "vendor"), before any slip is mended, unless every word of it is a word of XorMon's own ('ceph storage'); a run
    read otherwise keeps its reading and carries the vendor it spells, except a catalog word that none of XorMon's
    own names spells and that names other platforms than the dictionary does ('lenovo'): the dictionary is read.
    `vendor_names` takes a one-word vendor name whatever its case and place (the model's own lookup)."""
    if not tctx.sentence:
        return []
    spoken = words_of(tctx.sentence)
    cased = written_words(tctx.sentence)
    cased = cased if len(cased) == len(spoken) else spoken
    opens = _sentence_openers(tctx.sentence)
    opens = opens if len(opens) == len(spoken) else [at == 0 for at in range(len(spoken))]
    end = len(spoken)
    if before:
        found = positions(spoken, tuple(words_of(before)))
        if found:
            end = found[0]
    taken: set[int] = set(range(end, len(spoken)))
    for phrase in leave_out:
        size = len(words_of(phrase))
        for at in positions(spoken, tuple(words_of(phrase))):
            taken.update(range(at, at + size))
    vocabulary: set[str] | None = None
    out: list[tuple[int, SaidWord]] = []
    for size in range(_longest_run(meta, platforms), 0, -1):
        for at in range(len(spoken) - size + 1):
            span = set(range(at, at + size))
            if span & taken:
                continue
            words = spoken[at:at + size]
            written = " ".join(words)
            # a run written with a dash or run together ('hyper-v', 'hyperv') is the same run of words
            spellings = [written] + (["-".join(words), "".join(words)] if size > 1 else [])
            read, readings = written, []
            for spelling in spellings:
                readings = read_as_vocabulary(tctx, meta, spelling, platforms=platforms)
                if readings:
                    break
            vendor = (vendors.read(words, cased[at:at + size], _plain_word(tctx, meta, platforms),
                                   as_name=vendor_names, mid_sentence=not opens[at],
                                   confirmed=_next_word_holds(tctx, meta, spoken, at + size, platforms))
                      if vendors else None)
            if vendor is not None and not readings and size > 1 and not any(
                    _plain_word(tctx, meta, platforms)(one) for one in words):
                vendor = None  # a run of XorMon's own words stays theirs
            if vendor is not None and readings and _stale_alias(meta, written, readings, vendor, platforms):
                readings = []
            if not readings and vendor is not None:
                readings = [WordReading("vendor", written, vendor.label, platforms=tuple(vendor.platforms()))]
            if not readings and size == 1:
                if vocabulary is None:
                    vocabulary = _vocabulary_words(meta, platforms)
                fixed = mended(written, vocabulary)
                if fixed is not None:
                    read, readings = fixed, read_as_vocabulary(tctx, meta, fixed, platforms=platforms)
            if readings:
                taken |= span
                out.append((at, SaidWord(written=written, read=read, readings=tuple(readings),
                                         vendor=vendor if read == written else None)))
    return [word for _at, word in sorted(out, key=lambda one: one[0])]


def _sentence_openers(text: str) -> list[bool]:
    """For each word of a text as words_of splits it, whether it opens a sentence (the first, or after . ! ? : ;)."""
    out: list[bool] = []
    current, opened = 0, True
    for ch in text + " ":
        if ch.lower().isalnum() or (ch in "'’" and current):
            current += 1
            continue
        if current:
            out.append(opened)
            opened, current = False, 0
        if ch in ".!?:;\n":
            opened = True
    return out


def _next_word_holds(tctx: ToolCtx, meta: NgMetadata, spoken: Sequence[str], at: int,
                     platforms: Sequence[str]) -> Callable[[list[Any]], bool]:
    """Whether the word after a vendor's name is a kind its platforms record or a word of its models' labels."""
    def holds(models: list[Any]) -> bool:
        if at >= len(spoken):
            return False
        word, own = spoken[at], {one.platform for one in models if one.platform}
        if any(word in words_of(one.label) for one in models):
            return True
        return any(one.as_ == "kind" and set(one.platforms) & own
                   for one in read_as_vocabulary(tctx, meta, word, platforms=platforms))
    return holds


def _stale_alias(meta: NgMetadata, phrase: str, readings: Sequence[WordReading], vendor: VendorRead,
                 platforms: Sequence[str]) -> bool:
    """A catalog word no class, platform or kind name of XorMon's spells, naming other platforms than XorMon's
    dictionary of vendors names for the same word: the dictionary is the newer word ('lenovo'). A word the catalogue
    pins to a platform ('cisco' is LAN Cisco) stays the catalogue's."""
    if any(reading.kind is None for reading in readings):
        return False
    if any(spelled_alike(phrase, key) or spelled_alike(phrase, entry["label"]) for key, entry in meta.classes.items()):
        return False
    if any(spelled_alike(phrase, key) or spelled_alike(phrase, info.name) for key, info in meta.platforms.items()):
        return False
    if meta.kinds_spelled(phrase, platforms):
        return False
    return set(vendor.present(meta.platforms)) != {one for reading in readings for one in reading.platforms}


def _plain_word(tctx: ToolCtx, meta: NgMetadata, platforms: Sequence[str]) -> Callable[[str], bool]:
    """Whether a word is none of XorMon's class, platform and kind words: one a vendor's name may take as its
    model's ('Lenovo DE'), never one of those ('IBM storage' is IBM and the class Storage)."""
    return lambda word: not any(one.as_ in ("class", "platform", "kind")
                                for one in read_as_vocabulary(tctx, meta, word, platforms=platforms))


def said_otherwise(tctx: ToolCtx, meta: NgMetadata, *, class_: str | None = None, kind: str | None = None,
                   platforms: Sequence[str] = (), leave_out: Sequence[str] = ()
                   ) -> tuple[SaidWord, list[WordReading], list[WordReading]] | None:
    """The word of the person's sentence that names what a listing is of - its kind, or its class - and names the
    other of the two as well ('containers': the kind container and the class Container), with the reading the
    listing took and the readings it did not. None when no word names what the listing is of in two ways."""
    for word in said_vocabulary(tctx, meta, leave_out=leave_out, platforms=platforms):
        taken = [one for one in word.readings
                 if (kind and one.as_ == "kind" and one.kind == kind)
                 or (class_ and one.as_ == "class" and one.class_ == class_)]
        if kind and not taken and spelled_alike(word.read, kind):
            # the listed kind spelled by its key: a kind reading even where NG's metadata of it is not at hand
            taken = [WordReading("kind", word.written, kind, kind=kind, platforms=tuple(platforms))]
        if not taken:
            continue
        other = "class" if taken[0].as_ == "kind" else "kind"
        others = [one for one in word.readings if one.as_ == other]
        if others:
            return word, taken, others
    return None


def reading_words(one: WordReading, meta: NgMetadata | None = None) -> str:
    """One reading as a person reads it: 'the class Container', 'the kind of object Container on Docker, Kubernetes
    and 2 more', 'the platform VMware'."""
    if one.as_ == "class":
        return f"the class {one.label}"
    if one.as_ == "platform":
        return f"the platform {one.label}"
    names = [meta.name_of(platform) if meta is not None else platform for platform in one.platforms]
    where = ""
    if names:
        shown = names[:2]
        where = " on " + ", ".join(shown) + (f" and {len(names) - len(shown)} more" if len(names) > len(shown)
                                            else "")
    return f"the kind of object {one.label}{where}"


def said_beside(tctx: ToolCtx, meta: NgMetadata, *, class_: str | None = None, kind: str | None = None,
                platforms: Sequence[str] = (), leave_out: Sequence[str] = ()) -> tuple[dict[str, Any], list[str]]:
    """What a listing whose call named one reading says beside its answer when the person's word names the other
    one too: the other readings (also_reads_as, for the assistant) and one sentence for the person that says which
    reading this answer is. Nothing when no word of the sentence names what is listed in two ways."""
    found = said_otherwise(tctx, meta, class_=class_, kind=kind, platforms=platforms, leave_out=leave_out)
    if found is None:
        return {}, []
    word, taken, others = found
    this = "the class" if taken[0].as_ == "class" else "the kind"
    said = (f"The word {word.written!r} names both {reading_words(taken[0], meta)} and "
            f"{' and '.join(reading_words(one, meta) for one in others)}; this answer is about {this} only.")
    note = both_readings_note(word.written, [*taken, *others])
    return {"also_reads_as": [one.to_json() for one in others], SET_NOTE: said}, [note]


# ----------------------------------------------------------------------------- what the person asked (contract 1)

@dataclass(frozen=True)
class ScopedKind:
    """A kind word that carries its own scope in its first words: 'storage pools' is the kind pool of the class
    Storage, 'k8s cluster' (or the key k8s_cluster) the kind cluster of the platform Kubernetes."""

    scope_word: str
    kind_word: str
    as_: str  # what the scope word reads as: "class" or "platform"
    class_: str | None
    scope_label: str
    scope_platforms: tuple[str, ...]  # every platform of that class, or the one platform
    platforms: tuple[str, ...]  # those of them that record the kind
    kind: str
    label: str
    #: kinds of other platforms NG labels with the scope word, which it stands for as well
    also: tuple[tuple[str, str], ...] = ()

    def scope_words(self) -> dict[str, Any]:
        """The scope words of this reading as a scope argument takes them."""
        if self.as_ == "class":
            return {"class": self.class_, "kind": self.kind}
        if len(self.platforms) == 1:
            return {"platform": self.platforms[0], "kind": self.kind}
        return {"platforms": list(self.platforms), "kind": self.kind}

    def said(self) -> str:
        if self.as_ == "class":
            where = f"the class {self.scope_label}"
        else:
            where = f"the platform{'s' if len(self.scope_platforms) > 1 else ''} {self.scope_label}"
        return f"{where} and {'their' if len(self.scope_platforms) > 1 and self.as_ != 'class' else 'its'} kind " \
               f"{self.label} ({self.kind})"


def _cuts(word: str) -> list[tuple[str, str]]:
    """Where a kind word may split into a scope word and a kind: between its words, or inside one run together."""
    spoken = words_of(word)
    if len(spoken) > 1:
        return [(" ".join(spoken[:cut]), " ".join(spoken[cut:])) for cut in range(1, len(spoken))]
    if not spoken:
        return []
    one = spoken[0]
    return [(one[:at], one[at:]) for at in range(MIN_LIKE_CHARS, len(one) - MIN_LIKE_CHARS + 1)]


def scoped_kinds(tctx: ToolCtx, meta: NgMetadata, word: str) -> list[ScopedKind]:
    """The readings of a kind word as a class or platform word followed by a kind that class or platform records,
    through NG's vocabulary (read_as_vocabulary) and NG's own kinds; metadata only. Empty when no split reads so."""
    out: list[ScopedKind] = []
    for head, rest in _cuts(word):
        for reading in read_as_vocabulary(tctx, meta, head):
            if reading.as_ not in ("class", "platform"):
                continue
            within = reading.platforms if reading.as_ == "platform" else _class_platforms(meta, reading.class_ or "")
            found: dict[str, list[str]] = {}
            labels: dict[str, str] = {}
            for platform in within:
                try:
                    rows = meta.kinds_of(platform)
                except _CachedOnly.NotCached:
                    continue  # a cache-only read asks NG nothing: a platform whose kinds are not held names none
                for row in rows:
                    if spelled_alike(rest, row["kind"]) or spelled_alike(rest, row["label"]):
                        found.setdefault(row["kind"], []).append(platform)
                        labels.setdefault(row["kind"], row["label"])
            label = family_said(meta, within) if reading.as_ == "platform" and len(within) > 1 else reading.label
            for kind, platforms in found.items():
                joined, also = (fold_kind(platforms, kind, reading.named_kinds) if kind in reading.own_kinds
                                else (platforms, ()))
                out.append(ScopedKind(scope_word=head, kind_word=rest, as_=reading.as_, class_=reading.class_,
                                      scope_label=label, scope_platforms=tuple(within), platforms=tuple(joined),
                                      kind=kind, label=labels[kind], also=also))
    return out


def _held_platforms(meta: NgMetadata) -> list[str]:
    """The platforms whose kinds the metadata at hand holds; a cache-only read asks NG nothing for the others."""
    held: list[str] = []
    for platform in sorted(meta.platforms):
        try:
            meta.kinds_of(platform)
        except _CachedOnly.NotCached:
            continue
        held.append(platform)
    return held


def _plural_read(tctx: ToolCtx, word: str) -> bool:
    """Whether a word may be read as a kind in the plural: any word but a three-letter one ending in s, which is
    read so only when written as an abbreviation ('VMs', never 'has') or listed by the catalog."""
    if len(word) > 3 or not word.lower().endswith("s"):
        return True
    return abbreviated(word) or _catalog_kind_word(tctx, word.lower())


def _catalog_kind_word(tctx: ToolCtx, word: str) -> bool:
    """True when the catalog itself lists the word as a kind word ('vms'): a word of the data, not a plural guessed."""
    anywhere = getattr(tctx.catalog, "kind_words_anywhere", None)
    return bool(tctx.catalog.kinds_by_word(word) or (callable(anywhere) and anywhere(word)))


def _scope_word_of(word: str, one: WordReading, mended_: bool, meta: NgMetadata | None = None) -> ScopeWord:
    platforms = tuple(one.platforms)
    if meta is not None and one.as_ == "platform" and len(platforms) == 1:
        # a name of a platform NG lists with no kinds is read where NG records that platform's objects (kept_under)
        held = kept_under_one(meta, platforms[0])
        platforms = (held,) if held is not None else platforms
    grains = [(platform, row["kind"], row["label"]) for platform in platforms if one.as_ == "platform"
              for row in _kinds_held(meta, platform)]
    grains += [(platform, kind, _label_held(meta, platform, kind)) for platform, kind in one.named_kinds
               if meta is not None]
    return ScopeWord(word=word, as_=one.as_, label=one.label, class_=one.class_,  # type: ignore[arg-type]
                     platforms=platforms, kind=one.kind, mended=mended_, records=tuple(grains),
                     named_kinds=one.named_kinds, own_kinds=one.own_kinds)


def _kind_keys_held(meta: NgMetadata, platform: str) -> list[str]:
    return [row["kind"] for row in _kinds_held(meta, platform)]


def _kinds_held(meta: NgMetadata | None, platform: str) -> list[dict[str, str]]:
    try:
        return meta.kinds_of(platform) if meta is not None else []
    except _CachedOnly.NotCached:
        return []


def _owner_kinds(meta: NgMetadata, word: SaidWord, one: WordReading, beside: Sequence[SaidWord]) -> list[ScopeWord]:
    """The kind a name stands for when said next to that kind's platform and next to no kind of its own platforms."""
    near = [reading for other in beside for reading in other.readings]
    # 'OS Agent servers' qualifies a kind of the name's own platforms, so the name is not used as a kind there
    if any(reading.as_ == "kind" and set(reading.platforms) & set(one.platforms) for reading in near):
        return []
    owners = {platform for reading in near if reading.as_ == "platform" for platform in reading.platforms}
    kinds: dict[str, list[str]] = {}
    for platform, kind in one.named_kinds:
        # only a kind NG labels with the name is that kind; the rest of a list of the name is not
        if platform in owners and spelled_alike(one.word, _label_held(meta, platform, kind)):
            kinds.setdefault(kind, []).append(platform)
    return [ScopeWord(word=word.written, as_="kind", label=_label_held(meta, platforms[0], kind),
                      class_=meta.class_of(platforms[0]), platforms=tuple(platforms), kind=kind)
            for kind, platforms in kinds.items()]


def _scoped_in_place(tctx: ToolCtx, meta: NgMetadata, word: SaidWord, readings: list[WordReading],
                     named: set[str]) -> list[ScopeWord] | None:
    """A run of words read as another platform's kind that NG labels with the same words ('storage pools', a kind
    of Nutanix) when it also reads as a class or platform word and its own kind: the person's words are that class
    and kind, unless the sentence names the platform of the other kind. None when the run reads otherwise."""
    if len(words_of(word.read)) < 2 or any(one.as_ != "kind" for one in readings):
        return None
    if any(set(one.platforms) & named for one in readings):
        return None
    if any(not one.platforms for one in readings):
        return None  # the catalogue's own phrase for a kind of a whole class ('tape library') is read as it says
    scoped = scoped_kinds(tctx, meta, word.read)
    if not scoped:
        return None
    out: list[ScopeWord] = []
    for one in scoped:
        scope = ScopeWord(word=one.scope_word, as_=one.as_, label=one.scope_label,  # type: ignore[arg-type]
                          class_=one.class_, platforms=one.scope_platforms)
        kind = ScopeWord(word=one.kind_word, as_="kind", label=one.label, class_=one.class_, platforms=one.platforms,
                         kind=one.kind)
        out += [part for part in (scope, kind) if part not in out]
    return out


def _kind_of_named(meta: NgMetadata, word: SaidWord, readings: list[WordReading],
                   named: set[str]) -> list[ScopeWord] | None:
    """A kind word none of whose readings is on a platform the sentence names, while a kind of a named platform has a
    longer label that ends in it, the rest naming the platform or its class ('ports' under Brocade: its SAN Port, not
    a storage array's Port): the person's word is that kind there. None when the run reads otherwise."""
    if not named or any(one.as_ != "kind" for one in readings) or any(set(one.platforms) & named for one in readings):
        return None
    kinds: dict[str, list[str]] = {}
    for platform in sorted(named):
        for row in _kinds_held(meta, platform):
            if _label_ends_in(meta, platform, word.read, row["label"]):
                kinds.setdefault(row["kind"], []).append(platform)
    return [ScopeWord(word=word.written, as_="kind", label=_label_held(meta, platforms[0], kind),
                      class_=meta.class_of(platforms[0]), platforms=tuple(platforms), kind=kind)
            for kind, platforms in kinds.items()] or None


def asked_scope(tctx: ToolCtx, meta: NgMetadata | None = None, *,
                leave_out: Sequence[str] = ()) -> tuple[ScopeWord, ...]:
    """What the person's sentence says about the scope: each run NG's vocabulary reads as a class, a platform or a
    kind (said_vocabulary, kinds read on every platform the metadata holds), one ScopeWord per reading. Read from the
    metadata the cache already holds (metadata_in_cache when none is given): NG is never asked, and without metadata
    nothing is read, so every check resting on it stays off. `leave_out` are the names the turn holds: 'eseries'
    inside 'SIM - eseries' is that name, not the platform.

    A word read only once a slip in it was mended counts only with one reading. A three-letter plural of a
    two-letter key counts only where the person wrote it as an abbreviation ('VMs', 'VMS'; 'has' is never HA). A
    run that reads as another platform's kind of the same words but also as a class or platform word and its own
    kind ('storage pools': the class Storage and its pools, not Nutanix's storage pool) is read as the latter,
    unless the sentence names that other platform. A kind word of none of the named platforms is the kind of theirs
    whose longer label ends in it (_kind_of_named).

    A run that names nothing else but a vendor or a model of XorMon's dictionary of vendors is read as the platforms
    of this installation its models are monitored as (one platform reading, with the note that says so); a run read
    otherwise that is also a vendor's name keeps its reading, with a note naming the vendor's other platforms."""
    if not tctx.sentence:
        return ()
    held = meta if meta is not None else metadata_in_cache(tctx)
    if held is None:
        return ()
    try:
        said = said_vocabulary(tctx, held, leave_out=leave_out, platforms=_held_platforms(held),
                               vendors=held.vendors or None)
        written = written_words(tctx.sentence)
        named = {platform for word in said for one in word.readings if one.as_ == "platform"
                 for platform in one.platforms}
        # a vendor or model word names its platforms too ('ports under Brocade')
        owned = named | {platform for word in said for one in word.readings if one.as_ == "vendor"
                         for platform in one.platforms}
        out: list[ScopeWord] = []
        for at, word in enumerate(said):
            readings = [one for one in word.readings if one.as_ in ("class", "platform", "kind")]
            mended_ = word.read != word.written
            if not readings and word.vendor is not None:
                read = _vendor_beside(held, said, at)
                out += [one for one in [_vendor_scope_word(held, word, read)] if one is not None]
                continue
            if not readings or (mended_ and len(readings) > 1):
                continue
            if (word.short_plural and all(one.as_ == "kind" for one in readings)
                    and not _catalog_kind_word(tctx, word.written)
                    and not any(abbreviated(one) for one in written if one.lower() == word.written)):
                continue
            scoped = _scoped_in_place(tctx, held, word, readings, named)
            if scoped is None:
                scoped = _kind_of_named(held, word, readings, owned)
            if scoped is None:
                beside = [*said[max(at - 1, 0):at], *said[at + 1:at + 2]]
                scoped = [kind for one in readings for kind in _owner_kinds(held, word, one, beside)] or None
            note = _also_vendor(held, word, readings) if scoped is None else ""
            out += scoped if scoped is not None else [replace(_scope_word_of(word.written, one, mended_, held),
                                                              note=note) for one in readings]
    except (NgError, Refusal, _CachedOnly.NotCached):
        return ()
    return tuple(dict.fromkeys(out))


def _vendor_beside(meta: NgMetadata, said: Sequence[SaidWord], at: int) -> VendorRead:
    """A vendor word kept to its models of the class or kind said right beside it ('Fujitsu storage' is Fujitsu's
    storage models; 'Dell servers' its models of a class whose label has the word, Server SP); a word that keeps
    none of them says nothing of the vendor and keeps nothing out."""
    read = said[at].vendor
    assert read is not None
    beside = [one for one in [*said[max(at - 1, 0):at], *said[at + 1:at + 2]]
              if any(reading.as_ in ("class", "kind") for reading in one.readings)]
    models, known, used, left_out = list(read.models), set(_held_platforms(meta)), [], []
    for one in beside:
        classes = {reading.class_ for reading in one.readings if reading.class_
                   and (reading.as_ == "class" or (reading.as_ == "kind" and not reading.platforms))}
        classes |= {key for key, entry in meta.classes.items()
                    if any(alike_in_number(one.read, word) for word in words_of(entry["label"]))}
        recorded = {platform for reading in one.readings if reading.as_ == "kind" for platform in reading.platforms}
        # a listed platform whose kinds are not held is not judged by a kind
        kept = [model for model in models if model.class_ in classes or model.platform in recorded
                or (recorded and model.platform in meta.platforms and model.platform not in known)]
        if kept and recorded and not classes:
            kept, left = _kind_class_of(meta, kept, recorded)
            left_out = [*left_out, *left]
        if kept:
            models, used = kept, [*used, one.written]
    if used and len(models) < len(read.models):
        return read.keep(models, " ".join(used), left_out=[one for one in dict.fromkeys(left_out)])
    return read


def _kind_class_of(meta: NgMetadata, kept: list[Any], recorded: set[str]) -> tuple[list[Any], list[str]]:
    """A kind of several classes ('volumes': storage and a hypervisor's) is read in the class most of XorMon's
    platforms recording it are of; the vendor's platforms of the others are left out, each said."""
    of = {platform: meta.class_of(platform) for platform in recorded if platform in meta.platforms}
    by_class: dict[str, int] = {}
    for class_ in of.values():
        if class_:
            by_class[class_] = by_class.get(class_, 0) + 1
    ranked = sorted(by_class.items(), key=lambda pair: -pair[1])
    if len(ranked) < 2 or ranked[0][1] == ranked[1][1]:
        return kept, []
    main = ranked[0][0]
    here = [model for model in kept if (of.get(model.platform) or model.class_) == main]
    if not here:
        return kept, []
    left = [model.platform for model in kept if model not in here and model.platform in meta.platforms]
    return here, left


def _vendor_scope_word(meta: NgMetadata, word: SaidWord, read: VendorRead) -> ScopeWord | None:
    """A vendor or model word as the platforms of this installation its models are monitored as; None when the
    installation lists none of them (vendors_unmonitored says so)."""
    present = read.present(meta.platforms)
    if not present:
        return None
    classes = {meta.class_of(one) for one in present}
    grains = [(platform, row["kind"], row["label"]) for platform in present for row in _kinds_held(meta, platform)]
    note = monitored_said(meta.vendors, read, present, meta.name_of)
    left = [meta.name_of(one) or one for one in read.left_out if one in meta.platforms]
    if left:
        kind = read.label.split(" ")[-1]
        note = " ".join(part for part in (note, f"{_and_listed(left)} {kind} are not included; ask for them "
                                                 "separately.") if part)
    shared = tuple(one for one in present if meta.vendors.others_on(one, read))
    return ScopeWord(word=word.written, as_="platform", label=read.label,
                     class_=next(iter(classes)) if len(classes) == 1 else None, platforms=tuple(present),
                     records=tuple(grains), note=note, by_vendor=True, shared=shared)


def _also_vendor(meta: NgMetadata, word: SaidWord, readings: Sequence[WordReading]) -> str:
    """The note of a word read as XorMon's own word that is also a vendor's name with platforms beyond that reading
    ('NetApp': the platform NetApp, while NetApp's E/EF series is monitored as E-series)."""
    if word.vendor is None or len(readings) != 1:
        return ""
    covered = set(readings[0].platforms)
    # only the vendor's other platforms of the class read; its products elsewhere are another subject
    classes = {meta.class_of(one) for one in covered}
    others = [one for one in word.vendor.present(meta.platforms) if one not in covered and meta.class_of(one) in classes]
    if not others:
        return ""
    return also_vendor_said(word.vendor, others, reading_words(readings[0], meta), meta.name_of)


def vendors_unmonitored(tctx: ToolCtx, *, leave_out: Sequence[str] | Callable[[], Sequence[str]] = ()) -> list[str]:
    """What the person said of each vendor or model of XorMon's dictionary that names no platform this installation
    lists, read from the metadata the cache holds: 'XorMon monitors no Lenovo ThinkSystem DE series in this
    installation; ...'. Empty without a sentence, metadata or dictionary; `leave_out` (or what it answers) are the
    names the turn holds."""
    held = metadata_in_cache(tctx) if tctx.sentence else None
    if held is None or not held.vendors:
        return []
    names = leave_out() if callable(leave_out) else leave_out
    try:
        said = said_vocabulary(tctx, held, leave_out=names, platforms=_held_platforms(held), vendors=held.vendors)
    except (NgError, Refusal, _CachedOnly.NotCached):
        return []
    reads = [_vendor_beside(held, said, at) for at, word in enumerate(said)
             if word.vendor is not None and all(one.as_ == "vendor" for one in word.readings)]
    return list(dict.fromkeys(_unmonitored(tctx, held, read) for read in reads if not read.present(held.platforms)))


def vendor_words_said(tctx: ToolCtx, meta: NgMetadata, words: Any, *,
                      as_name: bool = False) -> tuple[list[str], list[str]]:
    """The platforms the model's phrases name as vendors or models, read as a sentence is (XorMon's own words first,
    'netapp' stays the platform), and what XorMon's dictionary says of each; `as_name` for a lookup by name."""
    platforms: list[str] = []
    notes: list[str] = []
    phrases = words if isinstance(words, list) else str(words or "").replace(";", ",").split(",")
    for phrase in phrases if meta.vendors else []:
        try:
            said = said_vocabulary(replace(tctx, sentence=str(phrase)), meta, platforms=_held_platforms(meta),
                                   vendors=meta.vendors, vendor_names=as_name)
        except (NgError, Refusal, _CachedOnly.NotCached):
            continue
        for at, word in enumerate(said):
            if word.vendor is None or any(one.as_ != "vendor" for one in word.readings):
                continue
            read = _vendor_beside(meta, said, at)
            present = read.present(meta.platforms)
            platforms += [key for key in present if key not in platforms]
            notes.append(monitored_said(meta.vendors, read, present, meta.name_of) if present else
                         _unmonitored(tctx, meta, read))
    return platforms, list(dict.fromkeys(notes))


def _unmonitored(tctx: ToolCtx, meta: NgMetadata, read: VendorRead) -> str:
    """The plain sentence of a vendor or model none of whose platforms this installation lists."""
    names = getattr(tctx.catalog, "platform_names", None)
    known = names() if callable(names) else {}
    areas = {key: (str(entry["label"]), bool(entry["active"])) for key, entry in meta.classes.items()}
    return unmonitored_said(read, lambda one: meta.name_of(one) if one in meta.platforms else known.get(one), areas)


def _names_held(tctx: ToolCtx, store: RefStore | None) -> list[str]:
    """The names of the objects the thread holds: a word said inside one of them is that name."""
    if store is None:
        return []
    try:
        return list(dict.fromkeys(one.name for one in store.list_object_refs(tctx.call) if one.name))
    except Refusal:
        return []


class AskedScope:
    """What the person said about the scope (ScopeAsk), read once per check and only when a check needs it: the
    words of asked_scope with the names the thread holds left out. check_kind takes it to put a refusal right
    within what was said; a caller that checks a scope from the cache alone passes one the same way."""

    def __init__(self, tctx: ToolCtx, store: RefStore | None = None) -> None:
        self.tctx = tctx
        self.store = store

    @property
    def spoken(self) -> bool:
        return bool(self.tctx.sentence)

    @functools.cached_property
    def ask(self) -> ScopeAsk:
        words = asked_scope(self.tctx, leave_out=_names_held(self.tctx, self.store))
        return ScopeAsk(words=words, source="sentence" if words else "none")

    def classes(self, meta: NgMetadata) -> set[str]:
        """The classes the person named, by a class word or by a platform of it."""
        ask = self.ask
        return set(ask.classes()) | {meta.class_of(one) or "" for one in ask.platforms()} - {""}

    def class_said_with(self, kind: str) -> str | None:
        """The one class the person said the kind with every time they said it."""
        return class_said_before(self.tctx.sentence, self.ask.words, kind)

    def confirms(self, meta: NgMetadata, reading: ScopedKind) -> bool:
        """Whether the scope word of a reading is one the person said (a call from outside a chat confirms it)."""
        if not self.spoken:
            return True
        if reading.as_ == "platform":
            return bool(set(reading.scope_platforms) & set(self.ask.platforms()))
        return reading.class_ in self.classes(meta)

    def inside(self, meta: NgMetadata, platform: str, kind: str | None = None) -> bool | None:
        """Whether a platform lies within what the person named; None when they named no class and no platform."""
        ask = self.ask
        if not ask.platforms() and not ask.classes():
            return None
        # a kind the person's name stands for lies within it on whatever platform
        named = kind is not None and any((platform, kind) in word.named_kinds for word in ask.settled())
        return named or platform in ask.platforms() or meta.class_of(platform) in ask.classes()


def class_said_before(sentence: str | None, words: Iterable[Any], kind: str) -> str | None:
    """The one class whose word comes right before the kind's every time the sentence says the kind, else None."""
    ask = ScopeAsk(words=tuple(words))
    settled = ask.settled()
    classes = {one.class_ for one in settled if one.as_ == "class" and one.class_}
    if len(classes) != 1 or any(one.as_ == "platform" for one in settled):
        return None
    owners = [words_of(one.word) for one in settled if one.as_ == "class"]
    members = [one for one in ask.words if one.as_ == "kind" and getattr(one, "kind", None) == kind]
    if not any(one in settled for one in members):
        return None
    said = words_of(sentence)
    if all(any(_right_after(said, owner, words_of(one.word)) for owner in owners) for one in members):
        return next(iter(classes))
    return None


def _right_after(said: list[str], owner: list[str], member: list[str]) -> bool:
    """Whether the member's words are said, each time right after the owner's."""
    if not owner or not member:
        return False
    places = [at for at in range(len(said) - len(member) + 1) if said[at:at + len(member)] == member]
    return bool(places) and all(at >= len(owner) and said[at - len(owner):at] == owner for at in places)


#: What the class gate says; the loop lets the same call through once it has said it.
CLASS_SAID_PUT_RIGHT = "The kind also exists outside the class named in the question."


def class_put_right(ask: AskedScope, meta: NgMetadata, scope: Mapping[str, Any], kind: str,
                    covered: Sequence[str]) -> None:
    """Any reading tool puts a kind sent alone that NG keeps under several classes right to the class said with it,
    once per turn: the same call sent again reads the kind alone."""
    if (not ask.spoken or getattr(ask.tctx, "insisted", False) or _key_word(scope.get("class"))
            or _key_word(scope.get("platform"))
            or any(_key_word(one) for one in scope.get("platforms") or []) or scope.get("container_ref")):
        return
    class_ = ask.class_said_with(kind)
    if class_ is None:
        return
    if any(meta.class_of(one) == class_ for one in covered) and any(meta.class_of(one) != class_ for one in covered):
        right = {"class": class_, "kind": kind}
        raise Refusal("unknown_scope_value", CLASS_SAID_PUT_RIGHT, detail={SCOPE_PUT_RIGHT: right},
                      next_step=_put_right_said(right))


def _names_hit(meta: NgMetadata, reading: WordReading, hit: "Hit") -> bool:
    """Whether one reading of a word names this object: its class, its platform, or its kind on any platform (a
    kind word names the kind wherever NG records it)."""
    if reading.as_ == "class":
        return (hit.class_ or meta.class_of(hit.platform)) == reading.class_
    if reading.as_ == "platform":
        return hit.platform in reading.platforms
    if reading.as_ == "kind":
        return hit.kind == reading.kind
    return False


@dataclass
class WordsNarrowing:
    """What the person's words say about a set read without a scope: the classes, platforms and kinds their words
    name among the objects found (each dimension a union, the dimensions together), the words read, and the words
    that name none of the objects found."""

    meta: NgMetadata
    said: list[SaidWord] = field(default_factory=list)
    classes: list[str] = field(default_factory=list)
    platforms: list[str] = field(default_factory=list)
    kinds: list[str] = field(default_factory=list)
    unmatched: list[SaidWord] = field(default_factory=list)

    @property
    def narrows(self) -> bool:
        return bool(self.classes or self.platforms or self.kinds)

    def admits(self, hit: "Hit") -> bool:
        if self.classes and (hit.class_ or self.meta.class_of(hit.platform)) not in self.classes:
            return False
        if self.platforms and hit.platform not in self.platforms:
            return False
        return not self.kinds or hit.kind in self.kinds

    def search_filters(self) -> list[dict[str, str]]:
        """The same narrowing as NG's search takes it: one search per platform and kind named (with the class)."""
        base = {"class": self.classes[0]} if len(self.classes) == 1 else {}
        out = [dict(base)]
        if self.platforms:
            out = [{**one, "hw_type": platform} for one in out for platform in self.platforms]
        if self.kinds:
            out = [{**one, "subsystem": kind} for one in out for kind in self.kinds]
        return out

    def read_as(self) -> list[dict[str, Any]]:
        return [word.to_json() for word in self.said]

    def words(self) -> str:
        """What the set was narrowed to, in words: 'the kind of object Datastore'."""
        used = [one for word in self.said for one in word.readings
                if (one.as_ == "class" and one.class_ in self.classes)
                or (one.as_ == "platform" and set(one.platforms) & set(self.platforms))
                or (one.as_ == "kind" and one.kind in self.kinds)]
        return " and ".join(dict.fromkeys(reading_words(one, self.meta) for one in used))


def _both_readings_refused(word: SaidWord, hits: Sequence["Hit"], meta: NgMetadata, *, tool: str,
                           looked_up: str) -> Refusal:
    """The refusal of a set whose person's word names a class and a kind at once: both readings, each with how many
    of the objects found it names and the arguments that read it, so the assistant reads both or asks - never
    one of them chosen for the person."""
    readings: list[dict[str, Any]] = []
    said: list[str] = []
    for one in word.readings:
        if one.as_ not in ("class", "kind"):
            continue
        count = sum(1 for hit in hits if _names_hit(meta, one, hit))
        send: dict[str, Any] = {"class": one.class_} if one.as_ == "class" else {"scope": {"kind": one.kind}}
        readings.append({**one.to_json(), "objects_found": count, "send": send})
        said.append(f"{reading_words(one, meta)} ({count} of the objects found)" if count else
                    f"{reading_words(one, meta)} (none of the objects found)")
    written = repr(word.written) + ("" if word.read == word.written else f" (read as {word.read!r})")
    message = (f"The word {written} names both {' and '.join(said)}, and the question does not say which one is "
               f"meant, so neither was listed for {looked_up!r}.")
    return Refusal("ambiguous_subject", message,
                   detail={"why": "word_names_both", "word": word.written, "readings": readings},
                   next_step=(f"Neither reading is chosen for the person: call {tool} again with the same arguments "
                              "once per reading, adding that reading's detail.readings[].send, and draft both "
                              "answers, each saying which reading it is - or ask which one is meant (a question "
                              "why other with the readings as values)."),
                   for_person=True)


def _before_words(tctx: ToolCtx, looked_up: str) -> list[str]:
    """The words of the person's sentence said before what a set is looked up by, without its own words (the whole
    sentence when it is not said in it)."""
    spoken = words_of(tctx.sentence)
    at = positions(spoken, tuple(words_of(looked_up)))
    own = set(words_of(looked_up))
    return [word for word in (spoken[:at[0]] if at else spoken) if word not in own]


def words_meet_found(tctx: ToolCtx, hits: Sequence["Hit"], looked_up: str) -> bool:
    """Whether a word the person said before what a set is looked up by may name the class, the platform or the
    kind of an object found: as NG's key or the label its row or the cache holds, as the catalog's word for it, or
    with one slip of the hand. Read without asking NG anything, so a set whose sentence names nothing of what was
    found ('find the objects whose name starts with SIM') costs no read of NG's definitions."""
    if not tctx.sentence or not hits:
        return False
    said = _before_words(tctx, looked_up)
    if not said:
        return False
    cached = metadata_in_cache(tctx)
    own: set[str] = set()
    for hit in hits:
        class_ = hit.class_ or (cached.class_of(hit.platform) if cached is not None else None)
        labels = [hit.class_label, hit.platform_label, hit.kind_label]
        if cached is not None:
            labels += [cached.class_label(class_), cached.platform_label(hit.platform),
                       _kind_label_of(cached, hit.platform, hit.kind)]
        for text in (class_, hit.platform, hit.kind, *labels):
            spoken = words_of(text)
            if spoken:
                own.update({" ".join(spoken), spoken[-1]})
    vocabulary = {one for word in own for one in (word, word + "s", word + "es")}
    runs = [" ".join(said[at:at + size]) for size in range(1, LONGEST_GRAM + 1) for at in range(len(said) - size + 1)]
    platforms = {hit.platform for hit in hits}
    for run in runs:
        if run in vocabulary or mended(run, vocabulary) is not None:
            return True
        if set(tctx.catalog.platforms_by_word(run)) & platforms:
            return True
        if any(names_kind(tctx, run, hit) for hit in hits):
            return True
        if any(row.class_ and row.subsystem is None and row.platform is None for row in _catalog_rows(tctx, run)):
            return True
    return False


def words_narrowing(tctx: ToolCtx, meta: NgMetadata, hits: Sequence["Hit"], *, looked_up: str,
                    tool: str) -> WordsNarrowing:
    """The one law of a set read without a scope (a name or an address operation): the person's words said before
    what the set is looked up by say which of the objects found are asked about.

    A word that names the class, the platform or the kind of some of the objects found narrows the set to them; a
    word that names none of them narrows nothing (the words may call the objects loosely, or be about something
    else), and is kept aside to be said. A word that names both a class and a kind is read as one of them only where
    the other words decide it: beside a named platform, which says its class already, it is the kind ('kubernetes
    containers'); beside another word that names the listed kind, it is the class ('storage volumes'). Otherwise it
    is refused with both readings (_both_readings_refused), never read as one of them for the person."""
    platforms = list(dict.fromkeys(hit.platform for hit in hits))
    meta.view.kinds_by_platform(platforms)  # the kinds of every platform found, read side by side
    said = said_vocabulary(tctx, meta, before=looked_up, leave_out=[looked_up], platforms=platforms)
    # a measure word ('cpu') says what is read about the objects, not which objects: it narrows nothing, and it is
    # not a word that named none of them either
    said = [SaidWord(word.written, word.read, kept) for word in said
            if (kept := tuple(one for one in word.readings if one.as_ != "measure"))]
    out = WordsNarrowing(meta=meta)
    if not said:
        return out

    def names_some(one: WordReading) -> bool:
        return any(_names_hit(meta, one, hit) for hit in hits)

    platform_classes = {meta.class_of(platform) for word in said for one in word.readings if one.as_ == "platform"
                        for platform in one.platforms}
    kind_named = any(one.as_ == "kind" and names_some(one) for word in said if not word.names_both
                     for one in word.readings)
    for word in said:
        if word.names_both:
            classes = [one for one in word.readings if one.as_ == "class"]
            kinds = [one for one in word.readings if one.as_ == "kind"]
            if all(one.class_ in platform_classes for one in classes):
                word = SaidWord(word.written, word.read, tuple(kinds))
            elif kind_named:
                word = SaidWord(word.written, word.read, tuple(classes))
            else:
                raise _both_readings_refused(word, hits, meta, tool=tool, looked_up=looked_up)
        out.said.append(word)
        named = [one for one in word.readings if names_some(one)]
        if not named:
            if not word.short_plural:
                out.unmatched.append(word)
            continue
        for one in named:
            if one.as_ == "class" and one.class_ and one.class_ not in out.classes:
                out.classes.append(one.class_)
            elif one.as_ == "platform":
                out.platforms += [platform for platform in one.platforms if platform not in out.platforms]
            elif one.as_ == "kind" and one.kind and one.kind not in out.kinds:
                out.kinds.append(one.kind)
    return out


def unmatched_sentence(narrowing: WordsNarrowing, noun: str) -> str | None:
    """What the person reads when their word names a class or a kind that none of the objects found is: the list
    is not of that, and says so. None when every word read names some of them."""
    if not narrowing.unmatched or narrowing.narrows:
        return None
    named = " or ".join(dict.fromkeys(reading_words(one, narrowing.meta) for word in narrowing.unmatched
                                      for one in word.readings))
    return f"None of the {noun} found belongs to {named}; the list shows what was found instead."


@dataclass
class SetScope:
    """What a set read (a name or an address operation) is read over, as its call named it: a kind scope (checked
    like any scope), a class or a platform. A call that names none of them reads every object its words match, and
    the person's words then narrow what was found (words_narrowing)."""

    meta: NgMetadata | None = None
    checked: CheckedScope | None = None
    class_: str | None = None
    platform: str | None = None
    notes: list[str] = field(default_factory=list)
    #: What the answer says beside its set: the other reading of the person's word (also_reads_as) and the sentence
    #: for the person that says which reading this answer is (SET_NOTE).
    beside: dict[str, Any] = field(default_factory=dict)

    @property
    def named(self) -> bool:
        return self.checked is not None or bool(self.class_ or self.platform)

    @property
    def container(self) -> ObjectRef | None:
        return self.checked.container if self.checked is not None else None

    def search_filters(self) -> list[dict[str, str]]:
        if self.checked is not None:
            return self.checked.search_filters()
        base: dict[str, str] = {}
        if self.class_:
            base["class"] = self.class_
        if self.platform:
            base["hw_type"] = self.platform
        return [base]

    def admits(self, hit: "Hit") -> bool:
        if self.checked is not None:
            return self.checked.admits(hit)
        if self.platform and hit.platform != self.platform:
            return False
        own = hit.class_ or (self.meta.class_of(hit.platform) if self.meta is not None else None)
        return not self.class_ or own == self.class_


def set_scope(tctx: ToolCtx, store: RefStore, ng: NgClient, args: dict[str, Any], *, looked_up: str) -> SetScope:
    """What a set read's call asks it to be read over: its scope (a kind, checked like any scope), or only a class
    or a platform - the class reading of a word that names a class and a kind is sent this way. A call that names a
    reading reads it, and says beside its answer when the person's word names the other reading too
    (said_beside)."""
    scope = args.get("scope")
    class_ = _key_word(args.get("class"))
    platform = _key_word(args.get("platform"))
    if scope and (class_ or platform):
        raise Refusal("malformed_request", "A scope names its own class and platforms: send scope, or class and "
                                           "platform, not both.")
    if scope:
        checked = check_scope(tctx, store, ng, scope)
        out = SetScope(meta=checked.meta, checked=checked, notes=list(checked.notes))
        if checked.container is None:
            beside, notes = said_beside(tctx, checked.meta, kind=checked.kind,
                                        platforms=checked.platforms or checked.covered, leave_out=[looked_up])
            out.beside.update(beside)
            out.notes += notes
        return out
    if not (class_ or platform):
        return SetScope()
    meta = ng_metadata(tctx, ng)
    check_scope_words(tctx, meta, class_, [platform] if platform else [], single=True, ng=ng)
    notes: list[str] = []
    if platform:
        own = meta.class_of(platform)
        if class_ and own and own != class_:
            # a platform says its class (check_scope): the class word beside it is read as the platform's own
            notes.append(f"The class {class_!r} sent beside the platform is not its own; NG lists {platform} under "
                         f"{own}, so the set was read under {own}.")
            class_ = own
    out = SetScope(meta=meta, class_=class_ or None, platform=platform or None, notes=notes)
    if class_ and not platform:
        beside, more = said_beside(tctx, meta, class_=class_, platforms=_class_platforms(meta, class_),
                                   leave_out=[looked_up])
        out.beside.update(beside)
        out.notes += more
    return out


@dataclass
class SetFound:
    """What a set read found: NG's reads, the objects in them, how many NG counted, whether all of them were read,
    and what the person's words narrowed it to (when the call named no reading)."""

    reads: list[SearchRead]
    hits: list["Hit"]
    total: int
    whole: bool
    narrowing: WordsNarrowing | None = None

    @property
    def meta(self) -> NgMetadata | None:
        return self.narrowing.meta if self.narrowing is not None else None


def _hits_of(reads: Sequence[SearchRead], admits: Callable[["Hit"], bool]) -> list["Hit"]:
    hits: list[Hit] = []
    seen: set[str] = set()
    for read in reads:
        for hit in read.hits:
            if hit.item_id in seen or not admits(hit):
                continue
            seen.add(hit.item_id)
            hits.append(hit)
    return hits


def read_set(tctx: ToolCtx, ng: NgClient, params: dict[str, Any], scoped: SetScope, *, looked_up: str,
             tool: str) -> SetFound:
    """One set read, the same for names and addresses: NG's search over what the call named (scoped), and - when it
    named nothing - the objects found narrowed to what the person's words before `looked_up` name among them
    (words_narrowing). A narrowing of a read NG answered whole is taken from its rows; of a read in part, NG is
    asked again for exactly what the words name, so nothing of it is left unread."""
    reads = [read_search(ng, {**params, **filters}) for filters in scoped.search_filters()]
    hits = _hits_of(reads, scoped.admits)
    narrowing = None
    if not scoped.named and words_meet_found(tctx, hits, looked_up):
        narrowing = words_narrowing(tctx, ng_metadata(tctx, ng), hits, looked_up=looked_up, tool=tool)
        if narrowing.narrows:
            if all(read.whole for read in reads):
                hits = [hit for hit in hits if narrowing.admits(hit)]
                reads = [SearchRead(hits=hits, total=len(hits), name_filter=reads[0].name_filter)]
            else:
                reads = [read_search(ng, {**params, **filters}) for filters in narrowing.search_filters()]
                hits = _hits_of(reads, narrowing.admits)
    whole = all(read.whole for read in reads)
    total = sum(read.total for read in reads) if scoped.container is None else len(hits)
    return SetFound(reads=reads, hits=hits, total=max(total, len(hits)), whole=whole, narrowing=narrowing)


def said_of_set(found: SetFound, noun: str) -> tuple[dict[str, Any], list[str], list[str]]:
    """What a set read by the person's words says beside it: what the words were read as (read_as, for the
    assistant), and for the person a word read through a slip of the hand, or a word that names nothing found."""
    beside: dict[str, Any] = {}
    person: list[str] = []
    notes: list[str] = []
    narrowing = found.narrowing
    if narrowing is None or not narrowing.said:
        return beside, person, notes
    beside["read_as"] = narrowing.read_as()
    if narrowing.narrows:
        notes.append(f"The person's words name {narrowing.words()}: the set holds only the {noun} of it that were "
                     "found, never every kind the words matched (summary.read_as).")
        person += [f"{word.written!r} was read as {word.read!r}." for word in narrowing.said
                   if word.read != word.written]
    else:
        unmatched = unmatched_sentence(narrowing, noun)
        if unmatched:
            person.append(unmatched)
            notes.append(unmatched + " Say that; never present the list as what the person's word names.")
    return beside, person, notes


# ----------------------------------------------------------------------------- the status of a ref

def _grams(sentence: str) -> list[str]:
    """Runs of one to LONGEST_GRAM words of a sentence, as its words and as its written tokens ('hyper-v')."""
    spoken = words_of(sentence)
    written = [token.strip(_EDGE_PUNCTUATION).casefold() for token in sentence.split()]
    written = [token for token in written if token]
    out: dict[str, None] = {}
    for tokens in (spoken, written):
        for size in range(1, LONGEST_GRAM + 1):
            for at in range(len(tokens) - size + 1):
                out.setdefault(" ".join(tokens[at:at + size]), None)
    return list(out)


def view_owners(hits: Sequence[Hit]) -> list[int]:
    """For each hit, the index of the object it shows: its own index, or - for a second view NG keeps of an object
    that is among these hits too (the ESXi VM row of a VM) - the index of that object. NG's link is the proof (the
    view's item id carries the object's); a view whose object is not among the hits stays an object of its own."""
    index_of = {(hit.platform, hit.kind, hit.item_id): index for index, hit in enumerate(hits)}
    owners: list[int] = []
    for index, hit in enumerate(hits):
        # the proof reads only the platform, the kind and the item id, which a hit carries just as a ref does
        seen = viewed_item(hit)  # type: ignore[arg-type]
        target = index_of.get((hit.platform, seen[0], seen[1])) if seen else None
        owners.append(index if target is None else target)
    return owners


def count_objects(found: int, owners: Sequence[int]) -> int:
    """How many objects `found` matching rows are, when `owners` (view_owners of the rows read) folds views into
    their objects: each view read beside its object is not one more object."""
    return max(found - (len(owners) - len(set(owners))), 1 if owners else 0)


def single_out(tctx: ToolCtx, hits: Sequence[Hit], query: str, owners: Sequence[int] | None = None,
               above: Sequence[AboveRead | None] | None = None) -> tuple[int | None, list[str]]:
    """Which one of several matches the user's own sentence names, and the words that name it.

    A match's own whole name is the strongest word: when the sentence says the whole names of some of the objects
    and not of the others, only those compete, and when that is one object, it is the one named - whatever
    platform, kind or parent words would say about another. Among the objects that compete, a narrowing word
    decides: a platform, a kind or a parent name of a match written in the sentence - literally, or as a word the
    catalog gives to that platform or kind. A parent name that is itself the whole name of one of the matches names
    that match, never its children. The object named by the most narrowing words wins when it is the only one; a
    tie, or a sentence naming none, singles out nothing. The searched name itself never counts.

    With `owners` (view_owners), the words are counted per object: what names a view (the host an ESXi VM row hangs
    under) names its object, and the index returned is the object's. Every direct parent NG lists with a match
    counts as its parent, and `above` (per match) adds the names of what NG lists above those parents. A place
    counts only by its own name, never by a word the catalog or NG uses for a class, platform or kind; and a name
    read above singles one out only where every other object's read reached its roots, or holds the same kind at
    the same depth - past NG's depth cut, an unread place may wear it too."""
    owner = list(owners) if owners is not None else list(range(len(hits)))
    sentence = tctx.sentence
    if not sentence or len(set(owner)) < 2:
        return None, []
    query_words = words_of(query)
    own_names = {tuple(words_of(hit.name)) for hit in hits if words_of(hit.name)}
    names: dict[str, set[int]] = {}
    phrases: dict[str, set[int]] = {}
    places: dict[str, set[int]] = {}
    lifted: dict[str, set[int]] = {}  # the places only a read above gave
    first: dict[str, set[int]] = {}  # the places that are a match's first parent
    beside: dict[str, dict[int, set[tuple[str | None, str | None]]]] = {}  # other direct parents, by their grain
    grains: dict[int, set[tuple[str | None, str | None]]] = {}  # the grains of each object's direct parents

    def add(into: dict[str, set[int]], phrase: str | None, index: int) -> None:
        spoken = words_of(phrase)
        if spoken and spoken != query_words:
            into.setdefault(str(phrase), set()).add(owner[index])

    reads = list(above) if above is not None else [None] * len(hits)
    for index, hit in enumerate(hits):
        add(names, hit.name, index)
        for phrase in (hit.platform, hit.kind):
            add(phrases, phrase, index)
        # the parent of one match may be another match: its name then names that match, never the child under it
        direct = [one for one in (hit.parent_name, *hit.parent_names) if one]
        held = grains.setdefault(owner[index], set())
        if hit.parent_name:
            first.setdefault(hit.parent_name, set()).add(owner[index])
            held.add((hit.parent_platform, hit.parent_kind))
        held.update((platform, kind) for _name, platform, kind in hit.parent_grains)
        for name in hit.parent_names:
            if name != hit.parent_name:
                beside.setdefault(name, {}).setdefault(owner[index], set()).update(
                    (platform, kind) for one, platform, kind in hit.parent_grains if one == name and kind)
        for place in dict.fromkeys([*direct, *(one.name for one in (reads[index].places if reads[index] else ()))]):
            if tuple(words_of(place)) not in own_names:
                add(places, place, index)
                if place not in direct:
                    add(lifted, place, index)
    keys = {key for hit in hits for key in (hit.platform, hit.kind, hit.class_, hit.parent_kind, hit.parent_platform,
                                             hit.class_label, hit.platform_label, hit.kind_label) if key}
    keys.update(key for read in reads if read for one in read.places for key in (one.kind, one.platform) if key)
    places = {place: held for place, held in places.items() if not _scope_word(tctx, place, keys)}
    for gram in _grams(sentence):
        platforms = set(tctx.catalog.platforms_by_word(gram))
        pairs = set(tctx.catalog.kinds_by_word(gram))
        if not platforms and not pairs:
            continue
        for index, hit in enumerate(hits):
            if hit.platform in platforms or (hit.platform, hit.kind) in pairs:
                add(phrases, gram, index)
    # one reading of the sentence for names and narrowing words together, so a word said only inside a longer name
    # ('vmware' inside 'SIM - vmware') is part of that name and narrows nothing
    said = matched_words(sentence, [query, *names, *phrases, *places])
    by_name: dict[int, list[str]] = {}
    for phrase in said:
        for index in sorted(names.get(phrase, ())):
            by_name.setdefault(index, []).append(phrase)
    everyone = set(owner)
    competing = set(by_name) if by_name and len(by_name) < len(everyone) else everyone
    if by_name and len(competing) == 1:
        [index] = competing
        return index, by_name[index]
    named: dict[int, list[str]] = {}
    for phrase in said:
        for index in sorted({*phrases.get(phrase, ()), *places.get(phrase, ())}):
            if index in competing:
                named.setdefault(index, []).append(phrase)
    if not named:
        return None, []
    best = max(len(words) for words in named.values())
    winners = [index for index, words in named.items() if len(words) == best]
    if len(winners) != 1:
        return None, []
    [winner] = winners
    for phrase in named[winner]:
        others: set[int] = set()
        if phrase in places and winner in lifted.get(phrase, ()):
            others = competing - places[phrase]
        elif phrase in places and winner in beside.get(phrase, {}) and winner not in first.get(phrase, ()):
            # a parent beside the first decides alone only over objects with a direct parent of its kind
            kinds = beside[phrase][winner]
            others = {other for other in competing - places[phrase] if not kinds & grains.get(other, set())}
        if not all(_read_covers(reads[winner], reads[other], phrase) for other in others):
            return None, []
    return winner, [*by_name.get(winner, []), *named[winner]]


def _scope_word(tctx: ToolCtx, phrase: str, keys: Iterable[str]) -> bool:
    """True when a run of the person's words is a class, platform or kind word: the catalog's, or spelled like a
    key or label NG gave the objects at hand ('cluster')."""
    catalog = tctx.catalog
    if catalog.platforms_by_word(phrase) or catalog.kinds_by_word(phrase) or _catalog_rows(tctx, phrase):
        return True
    anywhere = getattr(catalog, "kind_words_anywhere", None)
    if callable(anywhere) and anywhere(phrase):
        return True
    return any(spelled_alike(phrase, key) for key in keys)


def _read_covers(own: AboveRead | None, other: AboveRead | None, name: str) -> bool:
    """True when `other`'s read shows it is not under the place `name` that `own`'s read found: it reached its
    roots, or it holds a place of that kind at that depth."""
    if own is None or other is None:
        return False
    if other.whole:
        return True
    levels = {(one.platform, one.kind, other.depths.get(one.item_id)) for one in other.places}
    wearing = [one for one in own.places if one.name == name]
    return bool(wearing) and all(one.kind and own.depths.get(one.item_id) is not None
                                 and (one.platform, one.kind, own.depths.get(one.item_id)) in levels
                                 for one in wearing)


def _spelled_whole(tctx: ToolCtx, phrase: str | None, written: str | None) -> bool:
    """The person's word names NG's word as spelled_alike reads it, a plural the person added only where
    _plural_read lets it stand."""
    if not spelled_alike(phrase, written):
        return False
    said = words_of(phrase)
    if len("".join(said)) <= len("".join(words_of(written))):
        return True
    return _plural_read(tctx, said[-1]) or any(abbreviated(one) for one in written_words(tctx.sentence)
                                               if one.lower() == said[-1])


def _kind_as_written(tctx: ToolCtx, meta: NgMetadata | None, phrase: str, one: WordReading) -> WordReading | None:
    """Keep a kind reading only where the words are NG's whole word for the kind or the catalog's."""
    if one.as_ != "kind" or meta is None or _spelled_whole(tctx, phrase, one.kind):
        return one
    anywhere = getattr(tctx.catalog, "kind_words_anywhere", None)
    if callable(anywhere) and any(row.subsystem == one.kind for row in anywhere(phrase)):
        return one
    listed = set(tctx.catalog.kinds_by_word(phrase))
    kept = tuple(platform for platform in one.platforms if (platform, one.kind) in listed
                 or _spelled_whole(tctx, phrase, _kind_label_of(meta, platform, one.kind or "")))
    if not kept:
        return None
    return one if kept == one.platforms else replace(one, platforms=kept)


def names_kind(tctx: ToolCtx, phrase: str, hit: Hit) -> bool:
    """True when a run of the person's words names the kind of this match: NG's key of the kind ('cluster',
    'volume folder' for volume_folder), as written or in the plural, or a catalog word for that kind on that
    platform or on every platform of its class. Nothing is read from NG for it."""
    if _spelled_whole(tctx, phrase, hit.kind):
        return True
    if (hit.platform, hit.kind) in set(tctx.catalog.kinds_by_word(phrase)):
        return True
    anywhere = getattr(tctx.catalog, "kind_words_anywhere", None)
    return any(row.subsystem == hit.kind and (row.class_ is None or hit.class_ is None or row.class_ == hit.class_)
               for row in (anywhere(phrase) if callable(anywhere) else []))


@dataclass
class KindSaid:
    """The matches of a name that the person's own kind word leaves as candidates, and the ones it leaves out.
    `unlike` when the kind said is of another class than every match: they are all kept, only to be asked about."""

    kept: list[Hit]
    outside: list[Hit] = field(default_factory=list)
    word: str | None = None
    unlike: bool = False

    @property
    def narrowed(self) -> bool:
        return bool(self.outside)


def _kind_word_classes(tctx: ToolCtx, meta: NgMetadata | None, phrase: str) -> set[str]:
    """The classes whose kinds a word names: the catalog's kind words, and NG's kind keys and labels as far as the
    cache holds them; empty when the word names no kind (then it may call an object loosely)."""
    classes: set[str] = set()
    for platform, _kind in tctx.catalog.kinds_by_word(phrase):
        classes.add((meta.class_of(platform) if meta is not None else None) or "")
    anywhere = getattr(tctx.catalog, "kind_words_anywhere", None)
    classes |= {row.class_ or "" for row in (anywhere(phrase) if callable(anywhere) else [])}
    if meta is not None:
        try:
            classes |= {meta.class_of(platform) or "" for platform, kind, label
                        in meta.kinds_spelled(phrase, _held_platforms(meta))
                        if _spelled_whole(tctx, phrase, kind) or _spelled_whole(tctx, phrase, label)}
        except (NgError, Refusal, _CachedOnly.NotCached):
            pass
    return classes - {""}


@dataclass(frozen=True)
class _KindBefore:
    """The run of words right before a name read as a kind: the kinds it names as (kind, platforms, class), no
    platforms meaning wherever the class records it, and their classes. `scoped` when a class or platform word in the
    run bounds the kind ('storage pool'): then only those kinds are named."""

    phrase: str
    kinds: tuple[tuple[str, tuple[str, ...], str | None], ...]
    classes: frozenset[str]
    scoped: bool = False
    as_class: frozenset[str] = frozenset()
    #: words that each name a kind or a platform ('ESXi host', 'VMware host'): no one kind of them is the one said
    several: bool = False

    def names(self, tctx: ToolCtx, hit: Hit, class_: str | None) -> bool:
        for kind, platforms, of_class in self.kinds:
            if hit.kind == kind and (hit.platform in platforms if platforms
                                     else of_class is None or class_ is None or of_class == class_):
                return True
        return not self.scoped and names_kind(tctx, self.phrase, hit)


def _run_readings(tctx: ToolCtx, meta: NgMetadata | None, run: Sequence[str],
                  held: Sequence[str]) -> list[WordReading]:
    """What a run of words names as a class, a platform or a kind, spelled whole, with dashes or run together."""
    for spelling in [" ".join(run)] + (["-".join(run), "".join(run)] if len(run) > 1 else []):
        try:
            found = read_as_vocabulary(tctx, meta, spelling, platforms=held)
        except (NgError, Refusal, _CachedOnly.NotCached):
            found = read_as_vocabulary(tctx, None, spelling)
        found = [kept for one in found if one.as_ in ("class", "platform", "kind")
                 and (kept := _kind_as_written(tctx, meta, spelling, one)) is not None]
        if found:
            return found
    return []


def _kind_before(tctx: ToolCtx, meta: NgMetadata | None, words: Sequence[str], at: int, hits: Sequence[Hit],
                 named: Callable[[], set[str]]) -> _KindBefore | None:
    """The kind said right before a name at word `at`, read the way the sentence reads its words: the longest run
    ending there that names something is the word said, and a shorter run inside it is part of it ('server' in
    'SQL Server'). A run read only as a class or a platform says no kind. A class or platform word followed by its
    own kind ('storage pool') is that kind of that class or platform, never another platform's kind labelled with
    the same words, unless the sentence names that platform (D2). None when no kind is said there."""
    held = _held_platforms(meta) if meta is not None else []
    for size in range(min(_longest_run(meta, held), at), 0, -1):
        run = words[at - size:at]
        phrase = " ".join(run)
        readings = _run_readings(tctx, meta, run, held)
        kinds = [one for one in readings if one.as_ == "kind"]
        scoped: list[ScopedKind] = []
        if meta is not None and size > 1:
            try:
                scoped = [one for one in scoped_kinds(tctx, meta, phrase)
                          if _spelled_whole(tctx, one.kind_word, one.kind)
                          or _spelled_whole(tctx, one.kind_word, one.label)]
            except (NgError, Refusal, _CachedOnly.NotCached):
                scoped = []
        if scoped and (not readings or (len(kinds) == len(readings)
                                        and not any(set(one.platforms) & named() for one in kinds))):
            classes = {one.class_ or meta.class_of(platform) or "" for one in scoped for platform in one.platforms}
            return _KindBefore(phrase, tuple((one.kind, one.platforms, one.class_) for one in scoped),
                               frozenset(classes - {""}), scoped=True)
        if readings:
            if not kinds:
                return None
            classes = {one.class_ or "" for one in kinds}
            if meta is not None:
                classes |= {meta.class_of(platform) or "" for one in kinds for platform in one.platforms}
            classes |= _kind_word_classes(tctx, meta, phrase)
            return _KindBefore(phrase, tuple((one.kind or "", one.platforms, one.class_) for one in kinds),
                               frozenset(classes - {""}),
                               as_class=frozenset(one.class_ for one in readings if one.as_ == "class" and one.class_))
        if any(names_kind(tctx, phrase, hit) for hit in hits):
            return _KindBefore(phrase, (), frozenset(_kind_word_classes(tctx, meta, phrase)))
        each = [_run_readings(tctx, meta, [word], held) for word in run] if size > 1 else []
        if (each and all(one and all(reading.as_ in ("kind", "platform") for reading in one) for one in each)
                and any(reading.as_ == "kind" for one in each for reading in one)):
            # words that each name a kind or a platform: which kind they say is the model's to read, so the matches
            # are neither narrowed by the last word alone nor said to be of no kind said
            return _KindBefore(phrase, (), frozenset(), several=True)
    return None


def name_is_object(tctx: ToolCtx, name: str) -> bool:
    """Whether a kind directly qualifies an unresolved name, using the same reader as successful searches."""
    meta = metadata_in_cache(tctx)
    words = words_of(tctx.sentence)
    named = lambda: set(AskedScope(tctx).ask.platforms())
    return any(_kind_before(tctx, meta, words, at, (), named) is not None
               for at in positions(words, tuple(words_of(name))))


def kind_said_before(tctx: ToolCtx, name: str, hits: Sequence[Hit]) -> KindSaid:
    """The kind a name is, when the person wrote it right in front of the name ('cluster Production', 'the VM
    app01'): only the matches of that kind are candidates for the name, counted without the others. An object and
    its second views stay together (what names a view names its object). The words before the name are read as the
    sentence reads them (_kind_before): 'server' in 'SQL Server' is no kind word, and 'storage pool' is a pool of the
    class Storage.

    It narrows when some matches are of the kind said and some are not. A kind word of the class of the matches that
    names none of them narrows nothing (the words may call the object loosely); one of another class than every
    match ('datastore' before a storage volume's name) keeps them all only to be asked about (`unlike`), never taken
    for the kind said. Nothing narrows on a kind word written after the name ('Production datastores' are the
    datastores in Production, not datastores named Production), nor on one said elsewhere in the sentence. Objects
    of the kind said that wear the name are never joined into one: which of them is meant is still asked. A word that
    is a class and a kind of another class names the matches of that class too, though the class alone narrows
    nothing."""
    sentence = tctx.sentence
    if not sentence or not hits:
        return KindSaid(kept=list(hits))
    words = words_of(sentence)
    meta = metadata_in_cache(tctx)
    platforms_named: list[set[str]] = []

    def named() -> set[str]:
        if not platforms_named:
            try:
                said = said_vocabulary(tctx, meta, leave_out=(name,)) if meta is not None else []
            except (NgError, Refusal, _CachedOnly.NotCached):
                said = []
            platforms_named.append({platform for word in said for one in word.readings if one.as_ == "platform"
                                    for platform in one.platforms})
        return platforms_named[0]

    found = [one for at in positions(words, tuple(words_of(name)))
             if (one := _kind_before(tctx, meta, words, at, hits, named)) is not None]
    if not found or any(one.several for one in found):
        return KindSaid(kept=list(hits))
    classes = [hit.class_ or (meta.class_of(hit.platform) if meta is not None else None) for hit in hits]
    owners = view_owners(hits)
    named_owners: set[int] = set()
    of_class_said: set[int] = set()
    word: str | None = None
    for index, hit in enumerate(hits):
        said = next((one for one in found if one.names(tctx, hit, classes[index])), None)
        if said is not None:
            named_owners.add(owners[index])
            word = word or said.phrase
        elif any(classes[index] in one.as_class - one.classes for one in found):
            of_class_said.add(owners[index])
    if not named_owners:
        held = {one for one in classes if one}
        classed = [one for one in found if one.classes]
        if not of_class_said and held and classed and all(not (one.classes & held) for one in classed):
            return KindSaid(kept=list(hits), word=classed[0].phrase, unlike=True)
        return KindSaid(kept=list(hits))
    named_owners |= of_class_said
    if len(named_owners) == len(set(owners)):
        return KindSaid(kept=list(hits))
    return KindSaid(kept=[hit for index, hit in enumerate(hits) if owners[index] in named_owners],
                    outside=[hit for index, hit in enumerate(hits) if owners[index] not in named_owners], word=word)


def linked_not_same(hits: Sequence[Hit]) -> list[tuple[int, int]]:
    """Pairs (child, parent) of matches of one name where NG lists one directly under the other (the Proxmox VM on
    a node is listed under the VM of the same name), and neither is a proven second view of the other. Such a link
    says where one object sits, never that the two are one: they stay two candidates."""
    index_of = {hit.item_id: index for index, hit in enumerate(hits)}
    owners = view_owners(hits)
    out: list[tuple[int, int]] = []
    for index, hit in enumerate(hits):
        parent = index_of.get(hit.parent_id or "")
        if parent is None or parent == index or owners[index] == owners[parent]:
            continue
        if _same_name(hit.name, hits[parent].name):
            out.append((index, parent))
    return out


def names_written(tctx: ToolCtx, query: str, hits: Sequence[Hit]) -> list[str]:
    """The names a search's matches are candidates for, as the user wrote them.

    The searched words are the model's; the user's sentence decides. When it says the searched words as a name of
    their own, or says nothing a match is named (no sentence, another language, a typo the model mended), the name
    is the searched words. When it says them only inside the whole name of one or more matches ('SIM' inside
    'SIM - vmware'), the model shortened the name, and those whole names are the names asked for, in the order the
    matches came."""
    if not tctx.sentence or not words_of(query):
        return [query]
    spellings: dict[str, str] = {}
    for hit in hits:
        key = " ".join(hit.name.casefold().split())
        if words_of(hit.name) and not _same_name(hit.name, query):
            spellings.setdefault(key, hit.name)
    said = matched_words(tctx.sentence, [query, *spellings.values()])
    if not said or query in said:
        return [query]
    return said


@dataclass
class _ExactRead:
    """What NG's exact read of a name answered: the ids of the objects it named, those of them it named whole enough
    to be refs, and whether it said that several objects wear the name (its 409)."""

    ids: set[str]
    hits: list[Hit]
    several: bool


def _exact_read(ng: NgClient, name: str) -> _ExactRead | None:
    """NG's listing by name, over everything the caller may see: the one object that wears the name, or all of them
    (a 409) when there are several. None when NG does not answer it."""
    try:
        rows = _dict_rows(ng.post(ITEMS_PATH, {"subject": {"names": [name]}, "page": 1, "limit": 50}))
        several = False
    except NgError as exc:
        if exc.status != 409:
            return None
        found = getattr(exc, "data", None)
        rows = [row for row in found if isinstance(row, dict)] if isinstance(found, list) else []
        several = True
    rows = [row for row in rows if not bookkeeping_row(row)]
    return _ExactRead(ids={_text(row.get("item_id")) for row in rows} - {""},
                      hits=[hit for hit in map(hit_of, rows) if hit is not None], several=several)


def _all_wearers_read(ng: NgClient, wearers: Sequence[Hit], notes: list[str]) -> bool:
    """Whether the objects of a search that wear a name exactly are all the objects that wear it, when the search
    read only part of its matches: one exact read of the name (NG's listing by name, over everything the caller may
    see) answers the one object that wears it, or all of them when there are several. True only when every object
    NG answers is among the wearers read; NG not answering, or naming one the search did not read, leaves it
    unknown."""
    if not wearers:
        return False
    name = wearers[0].name
    read = _exact_read(ng, name)
    if read is not None and read.ids and read.ids <= {hit.item_id for hit in wearers}:
        notes.append(f"NG's exact read of the name {name!r} answered {len(read.ids)} object(s), all of them read "
                     "here: no unread match wears the name.")
        return True
    return False


def _unread_wearers(ng: NgClient, wearers: Sequence[Hit], notes: list[str] | None, *, beside: Sequence[Hit] = (),
                    kinds: Iterable[str] | None = None) -> list[Hit] | None:
    """What NG's exact read of a name says beyond a whole search that settled it: None when the read agrees with the
    search or does not answer (the search's word then stands), otherwise the objects wearing the name the search
    did not read - of `kinds` when given; empty when NG said only that several wear it. `beside` are the objects the
    search read wearing the name that are no candidates (another kind than the person wrote)."""
    name = wearers[0].name
    read = _exact_read(ng, name)
    if read is None:
        return None
    seen = [*wearers, *beside]
    seen_ids = {hit.item_id for hit in seen}
    unread = [hit for hit in read.hits if hit.item_id not in seen_ids]
    owners = view_owners([*seen, *unread])
    # a second view of an object read is that object, not another one wearing its name
    taken = set(owners[:len(seen)])
    others = [hit for at, hit in enumerate(unread, start=len(seen)) if owners[at] == at and at not in taken]
    unnamed = read.ids - seen_ids - {hit.item_id for hit in read.hits}
    # a 409 without its rows still says several wear the name; with them, the rows are judged one by one
    several = read.several and not read.ids and len(set(view_owners(seen))) < 2
    wanted = set(kinds) if kinds is not None else None
    others = [hit for hit in others if wanted is None or hit.kind in wanted]
    if not others and not unnamed and not several:
        return None
    if notes is not None:
        notes.append(f"NG's exact read of the name {name!r} knows more objects wearing it than the search read, so "
                     "none of them is taken for the one meant.")
    return others


def settle_name(tctx: ToolCtx, ng: NgClient, wearers: Sequence[Hit], name: str, found: int, whole: bool,
                notes: list[str] | None = None, *, beside: Sequence[Hit] = (), kinds: Iterable[str] | None = None,
                places: dict[str, list[Parent]] | None = None
                ) -> tuple[list[tuple[str, list[str] | None]], list[Hit]]:
    """decide_statuses for the objects of a search wearing one name whole, and the wearers the search missed. What
    the search alone would settle is asked of a second door first, NG's exact read of the name: when it names
    another wearer, every wearer stays a candidate and the missed ones join them. A read that does not answer leaves
    the search's word standing."""
    statuses = decide_statuses(tctx, wearers, name, found, whole, ng=ng, places=places)
    if not (whole and wearers and any(status == "determined" for status, _words in statuses)):
        return statuses, []
    missed = _unread_wearers(ng, wearers, notes, beside=beside, kinds=kinds)
    if missed is None:
        return statuses, []
    return decide_statuses(tctx, wearers, name, found, False), missed


def _places_above(tctx: ToolCtx, ng: NgClient | None, hits: Sequence[Hit], owners: Sequence[int],
                  places: dict[str, list[Parent]] | None) -> list[AboveRead | None] | None:
    """What NG lists above each object's parents, read once per object when a few compete (None for an object NG
    did not answer for); None when there is no sentence, too many or too few compete, or nothing could be read."""
    objects = sorted(set(owners))
    if ng is None or not tctx.sentence or not 2 <= len(objects) <= MAX_ABOVE_READS:
        return None
    above: list[AboveRead | None] = [None] * len(hits)
    for index in objects:
        hit = hits[index]
        try:
            found = read_ancestry(ng, hit.item_id, hit.parent_id)
        except NgError:
            continue
        above[index] = found
        if places is not None:
            places[hit.item_id] = found.places
    return above if any(one is not None for one in above) else None


def decide_statuses(tctx: ToolCtx, matches: Sequence[Hit], query: str, found: int, whole: bool, *,
                    ng: NgClient | None = None, places: dict[str, list[Parent]] | None = None
                    ) -> list[tuple[str, list[str] | None]]:
    """The status of each match of an unfiltered search (`found` rows): determined when its object is the only one
    found, or when the user's sentence singles that object out (with the words that did); a candidate otherwise.
    An object and its second views share one status - they are one object, never a choice between two. Only a
    search read whole may single one out - an unread match could wear the same words.

    With `ng`, when the words said with the name single out none of a few objects, what NG lists above their
    parents is read once per object and may single one out ('port2 under FgT1x', FgT1x above port2's switch);
    what was read is kept in `places` by item id, for the refs."""
    owners = view_owners(matches)
    out: list[tuple[str, list[str] | None]] = [("candidate", None)] * len(matches)
    if count_objects(found, owners) == 1 and len(set(owners)) == 1 and whole:
        return [("determined", None)] * len(matches)
    if whole:
        index, words = single_out(tctx, matches, query, owners)
        if index is None:
            above = _places_above(tctx, ng, matches, owners, places)
            if above is not None:
                index, words = single_out(tctx, matches, query, owners, above)
        if index is not None:
            for at, owner in enumerate(owners):
                if owner == index:
                    out[at] = ("determined", words)
    return out


def _kind_label_of(meta: "NgMetadata | None", platform: str, kind: str) -> str | None:
    """NG's label of a kind from the metadata a tool already reads; None without it, when NG does not answer, or
    when NG gives no label."""
    if meta is None:
        return None
    try:
        # NG's own label, never the key standing in for a label NG does not give
        label = meta.view.kind_label(platform, kind) if platform in meta.platforms else None
    except (NgError, Refusal, _CachedOnly.NotCached):
        return None
    label = " ".join(str(label or "").split())
    return label[:200] or None


def keep_object_ref(tctx: ToolCtx, store: RefStore, hit: Hit, *, status: str, candidates_found: int,
                    origin: Origin, verified_by: str, keep_status: bool = False,
                    meta: NgMetadata | None = None, containers: list[Parent] | None = None) -> ObjectRef:
    """The ref of one NG object for this owner: the one it already holds for the item (so a thread keeps one ref
    per object), refreshed from this answer, or a new one.

    The status, the count and the origin come from this answer, except that a ref the user confirmed, or the page
    the chat was opened from, keeps its own; with `keep_status` (a listing, which proves nothing about words) an
    existing ref keeps them too."""
    ctx = tctx.call
    now = tctx.now_ms()
    held = store.object_refs_for_item(ctx, hit.item_id)
    old = held[0] if held else None
    class_ = hit.class_ or (meta.class_of(hit.platform) if meta else None) or (old.class_ if old else None)
    parent = (Parent(item_id=hit.parent_id, name=hit.parent_name, kind=hit.parent_kind, platform=hit.parent_platform)
              if hit.parent_id and hit.parent_name else (old.parent if old else None))
    if containers is None and old is not None and (old.parent.item_id if old.parent else None) == (
            parent.item_id if parent else None):
        containers = old.containers
    if old is not None and (keep_status or old.status == "confirmed" or old.origin.how == "page"):
        status, candidates_found, origin = old.status, old.candidates_found, old.origin
    ref = old.ref if old is not None else store.allocate_ref(ctx, "o")
    # NG's own label of the kind goes with the ref wherever it is made, so every sentence says it and never the key
    kind_label = _kind_label_of(meta, hit.platform, hit.kind) or (old.kind_label if old is not None else None)
    # what was read above the object to tell it from others of its name stays with it
    obj = ObjectRef(ref=ref, item_id=hit.item_id, class_=class_, platform=hit.platform, kind=hit.kind, name=hit.name,
                    parent=parent, containers=containers, verified_by=verified_by,
                    verified_at=now, status=status,
                    candidates_found=max(1, candidates_found), origin=origin,
                    access_checked_at=old.access_checked_at if old else None, kind_label=kind_label)
    store.put_object_ref(ctx, obj)
    return obj


@dataclass(frozen=True)
class AboveRead:
    """One read of what is above an object: the places (read_above), NG's depth of each by item id, and whether
    the read reached every root above the object."""

    places: list[Parent]
    depths: dict[str, int]
    whole: bool


def _depth(row: dict[str, Any]) -> int | None:
    depth = row.get("depth")
    return depth if isinstance(depth, int) and not isinstance(depth, bool) else None


def read_above(ng: NgClient, item_id: str, parent_id: str | None = None) -> list[Parent]:
    """The objects NG lists once above an object - the switch's FortiGate above a port, the cluster and the vCenter
    of a host - in one read of its ancestry ABOVE_DEPTH levels up, nearest first: NG's depth order, the roots it
    marks last. A kind NG lists more than once (the datastores of a host) is something it uses, not something it
    sits in, so it is left out; so is the parent `parent_id` already names. Raises NgError when NG does not
    answer."""
    return read_ancestry(ng, item_id, parent_id).places


def read_ancestry(ng: NgClient, item_id: str, parent_id: str | None = None) -> AboveRead:
    """read_above, with the depth of each place and whether the read is whole: nothing hidden from the person, and
    every row at NG's depth cut a root (below the cut NG lists every parent)."""
    data = ng.get(f"{RELATIONS_PATH}/{quote(item_id, safe='')}", {"direction": "ancestry", "depth": ABOVE_DEPTH})
    held = _unwrap(data)
    held = held if isinstance(held, dict) else {}
    cut = held.get("depth_max") if isinstance(held.get("depth_max"), int) else ABOVE_DEPTH
    whole = not held.get("items_dropped") and all(
        row.get("is_root") is True or (_depth(row) or cut) < cut for row in _dict_rows(data))
    rows = [row for row in _dict_rows(data) if _text(row.get("item_id")) and _text(row.get("label") or row.get("name"))]

    def grain(row: dict[str, Any]) -> tuple[str, str]:
        return _text(row.get("hw_type_key") or row.get("hw_type")), _text(row.get("subsystem"))

    per_kind: dict[tuple[str, str], int] = {}
    for row in rows:
        per_kind[grain(row)] = per_kind.get(grain(row), 0) + 1
    kept = [row for row in rows if per_kind[grain(row)] == 1
            and _text(row.get("item_id")) not in (parent_id, item_id)]
    depth = {id(row): row.get("depth") if isinstance(row.get("depth"), int) else 1 for row in kept}
    kept.sort(key=lambda row: (row.get("is_root") is True, depth[id(row)]))  # stable: NG's order within a level
    kept = kept[:ObjectRef.MAX_CONTAINERS]
    places = [Parent(item_id=_text(row["item_id"]), name=_text(row.get("label") or row.get("name")),
                     kind=_text(row.get("subsystem")) or None, platform=grain(row)[0] or None) for row in kept]
    depths = {_text(row["item_id"]): level for row in kept if (level := _depth(row)) is not None}
    return AboveRead(places=places, depths=depths, whole=whole)


def read_containers(ng: NgClient, obj: ObjectRef) -> list[Parent]:
    """read_above for a ref: what NG lists above it besides the parent the ref names."""
    return read_above(ng, obj.item_id, obj.parent.item_id if obj.parent else None)


def parent_cell(hit: Hit, meta: NgMetadata | None) -> dict[str, Any] | None:
    """The parent of a listed object as the person's table names it, kept beside the row's parent (its name, which
    the model reads): when NG named the parent by its id, its name with that id; and when NG also named its kind
    (parent_subsystem) and its platform (parent_hw_type, or its own hw_type among the parents NG lists with the
    row), the link to its page there - the page NG gave for the parent itself when its row carries one
    (parent_ui_path, or the parent's ui_path among the parents it lists), else the one NG gave before. Most
    relations stay inside one platform, but some do not (a FortiGate above
    its FortiSwitches, Docker containers under a Linux server), so the object's own platform says nothing of
    the parent's: without the platform from NG the cell keeps the id and no link. None when NG named no parent, or
    named it by its name alone: nothing is linked by a name, since several objects may wear one, and the name stays
    as it is. The parent's id is where the link goes, not an object the row reports on (display.link_cell): the
    access check of the stored rows does not ask about it, and opening it is NG's own check."""
    if not hit.parent_name or not hit.parent_id:
        return None
    from ..compose.display import link_cell
    from ..compose.links import remember_path, shown_page, ui_path_of

    platform = hit.parent_platform
    link = None
    if hit.parent_ui_path_sent:
        # NG's own word on the parent's page, a null included; the next table of the parent finds it kept
        remember_path(hit.parent_id, hit.parent_ui_path)
        link = shown_page(hit.parent_id, hit.parent_ui_path)
    elif platform and hit.parent_kind:
        class_of = meta.class_of if meta is not None else None
        class_ = (class_of(platform) if class_of is not None else None) or (
            hit.class_ if platform == hit.platform else None)
        link = ui_path_of(class_, platform, hit.parent_kind, hit.parent_id, class_of=class_of)
    return link_cell(hit.parent_name, item_id=hit.parent_id, link=link)


def _parent_of(hit: Hit, meta: NgMetadata | None) -> dict[str, Any]:
    """The parent's cell beside a stored row's parent, when there is one to keep."""
    cell = parent_cell(hit, meta)
    return {"parent_cell": cell} if cell is not None else {}


def summary_of(obj: ObjectRef, hit: Hit | None = None, meta: NgMetadata | None = None,
               measures: list[SummaryMeasure] | None = None) -> ObjectRefSummary:
    """The short form of a ref for the model; a parent NG named without its id (a listing's root parent) is said
    by name."""
    shown = display_fields(meta, class_=obj.class_, platform=obj.platform, kind=obj.kind, item_id=obj.item_id,
                           hit=hit)
    out = obj.summary(platform_label=shown["platform_label"], measures=measures, ui_path=shown["ui_path"])
    if out.kind_label is None and shown["kind_label"]:
        out.kind_label = shown["kind_label"]
    if out.parent is None and hit is not None and hit.parent_name:
        out.parent = hit.parent_name
    return out


# ----------------------------------------------------------------------------- measures

def grain_of(tctx: ToolCtx, ng: NgClient, obj: ObjectRef) -> Grain:
    """The grain of an object ref, its class read from NG's platforms when the ref does not carry it."""
    class_ = obj.class_
    if not class_:
        class_ = ng_metadata(tctx, ng).class_of(obj.platform)
    if not class_:
        raise Refusal("unknown_scope_value", f"platform {obj.platform!r} of {obj.name} is not a platform NG lists "
                                             "for this installation any more.",
                      detail={"platform": obj.platform, "object_refs": [obj.ref]})
    return Grain(class_=class_, platform=obj.platform, kind=obj.kind)


@dataclass
class Offer:
    refs: list[MeasureRef]
    total: int
    notes: list[str] = field(default_factory=list)
    created: list[MeasureRef] = field(default_factory=list)
    #: True when a word was asked for and no measure of the grain has it (the whole offer stands instead)
    unmatched: bool = False
    #: The usual measure among those offered, when NG's metadata marks exactly one of them (see _usual_among)
    usual: MeasureRef | None = None
    #: The titles on NG's pages the word named, when it named no measure by its own name
    charts: list[PageChartMatch] = field(default_factory=list)
    #: The asked words no measure of the grain has, when those with the rest of them are offered
    missing: tuple[str, ...] = ()
    #: The property keys offered as the metric the grain keeps under the same key
    as_metric: list[str] = field(default_factory=list)
    #: The measures whose key or label shares a word stem with an asked word no measure has, with those words
    near: list[tuple[MeasureRef, tuple[str, ...]]] = field(default_factory=list)


def _offer_entry_bytes(row: dict[str, Any]) -> int:
    # an offered measure is said twice (extras.measures and refs_out.measure_refs), with its ref and kind
    return 2 * json_bytes({"ref": "m_00000", "label": row.get("label") or row["key"], "unit": row.get("unit"),
                           "key": row["key"], "measure_kind": "property", "family": row.get("family")})


@dataclass
class _Narrowed:
    """What a word covers of one grain, before any ref is made."""

    rows: list[tuple[str, dict[str, Any], str]]
    #: Every metric of the grain: what a family reads is decided over all of them.
    metrics: list[dict[str, Any]]
    unmatched: bool = False
    usual_key: str | None = None
    notes: list[str] = field(default_factory=list)
    charts: list[PageChartMatch] = field(default_factory=list)
    #: The asked words some measure of the grain has.
    present: frozenset[str] = frozenset()
    #: The asked words no measure has, when each measure offered has all the others.
    missing: tuple[str, ...] = ()
    #: Measures sharing a word stem with an asked word no measure has (stem_covers), nearest first, with those words.
    near: list[tuple[str, dict[str, Any], str, tuple[str, ...]]] = field(default_factory=list)

    @property
    def every_word(self) -> bool:
        """A measure, or a title on NG's page, has every word asked; or no word was asked."""
        return bool(self.rows or self.charts) and not self.unmatched and not self.missing

    def chart_of(self, key: str) -> PageChart | None:
        """The first title of NG's page drawn from this grain that the word named and that draws `key`."""
        return next((chart.origin for chart in self.charts if not chart.children and key in chart.keys), None)


#: Said when no measure has every asked word and those with all the others are offered.
#: The most measures offered when the asked words are spread over several of them.
MAX_SPREAD = 6
SPREAD_OFFER = ("No single measure offered by NG's metadata for {where} has every word of {query!r}; the words are "
                "spread over several measures, offered here with the most words first. The question may need more "
                "than one of them (used and total, free and total): read those that name what was asked.")
PARTIAL_OFFER = ("No measure offered by NG's metadata for {where} has every word of {query!r}: none has {missing}, "
                 "and each one offered has {said}. Answer with one only when those words name what was asked; "
                 "otherwise report this metadata offer's absence. This offer did not check stored values.")


EMPTY_PROPERTY_OFFER = (
    "To check stored properties, call read_properties for these same objects, omitting properties and property_refs, "
    "and answer only from its returned values. For a scope with container_ref, first list that scope and read the "
    "resulting selection.")

#: How many measures sharing a word stem a miss offers.
MAX_NEAR_OFFERS = 6
#: Said when a miss offers measures whose names share a word stem with the words no measure has.
NEAR_OFFER = ("No measure has {words} as a word; summary.near lists the measures whose key or label shares its stem "
              "(stem_of). They are offers, not matches: read one, or filter by its key, only when its label names what "
              "was asked; otherwise report the absence.")


def _quoted(words: Iterable[str]) -> str:
    return ", ".join(f"'{word}'" for word in words)


def _near_rows(rows: list[tuple[str, dict[str, Any], str]], absent: Sequence[str]
               ) -> list[tuple[str, dict[str, Any], str, tuple[str, ...]]]:
    """The rows whose key or label shares a word stem with the asked words no measure has, those sharing more first."""
    found = []
    for measure_kind, row, digest in rows:
        shares = stem_covers(row.get("key"), row.get("label"), absent)
        if shares:
            found.append((measure_kind, row, digest, tuple(word for word in absent if word in shares)))
    found.sort(key=lambda one: -len(one[3]))
    return found[:MAX_NEAR_OFFERS]


def _near_entry(measure: MeasureRef, shares: Sequence[str]) -> dict[str, Any]:
    return {"ref": measure.ref, "label": measure.label or measure.key, "key": measure.key,
            "measure_kind": measure.measure_kind, "stem_of": list(shares)}


def _spread_over_one_word(rows: list[Any], covers: list[frozenset[str]], wanted: list[str]) -> list[Any]:
    """The measures that share one asked word and together have every asked word, the most words first (at most
    MAX_SPREAD): capacity_free, capacity_used and capacity_total for 'capacity free used total'. [] when no word is
    shared that way."""
    for word in dict.fromkeys(wanted):
        group = [(said, one) for one, said in zip(rows, covers) if word in said]
        if len(group) > 1 and frozenset().union(*(said for said, _one in group)) == frozenset(wanted):
            return [one for _said, one in sorted(group, key=lambda pair: -len(pair[0]))][:MAX_SPREAD]
    return []


#: Said when the words of a query each name measures of their own and no one measure has them all.
EACH_WORD_START = "No single measure has every word of"
EACH_WORD_OFFER = (EACH_WORD_START + " {query!r}; each word was matched on its own and its measures are offered: "
                   "{found}.")
#: Words of a query that name no measure on their own.
_QUERY_LINKS = frozenset({"and", "or", "of", "the", "a", "an", "per", "with", "for", "in", "on", "by"})


def _each_word(tctx: ToolCtx, grain: Grain, rows: list[Any], wanted: list[str]
               ) -> tuple[list[Any], dict[str, list[str]]] | None:
    """The measures each word of a query names on its own (its key, label, shortcut or NG family, or a key the
    catalogue binds there to the concept the word names), in the order of the words, with the labels found per
    word; None when fewer than two words or no word names any."""
    words = [word for word in dict.fromkeys(wanted) if word not in _QUERY_LINKS]
    if len(words) < 2:
        return None
    catalog = getattr(tctx, "catalog", None)
    own = {concept.concept for concept in getattr(catalog, "concepts", lambda: [])()
           if len(words_of(concept.name)) == 1}
    labels = {" ".join(words_of(one[1].get("label"))) for one in rows}
    # every word must name measures on its own (a family, a concept's own name, a whole label): 'memory usage' is one
    # measure's words spread over two, which stand in for nothing
    if not all(families_named(tctx, word) or set(getattr(catalog, "concepts_named", lambda one: [])(word)) & own
               or word in labels for word in words):
        return None
    offered: list[Any] = []
    found: dict[str, list[str]] = {}
    for word in words:
        named = families_named(tctx, word)
        concepts = set(getattr(catalog, "concepts_named", lambda one: [])(word))
        bound = {(one.measure_kind, one.key) for one in getattr(catalog, "bindings_of", lambda *a: [])(
            grain.platform, grain.kind) if one.concept in concepts and one.proven and not one.do_not_use
            and not one.not_offered}
        mine = [one for one in rows if (one[0], one[1].get("key")) in bound or measure_covers(
            one[1].get("key"), one[1].get("label"), one[1].get("shortcut"), [word], family=one[1].get("family"),
            families_named=named)]
        found[word] = [str(one[1].get("label") or one[1].get("key")) for one in mine]
        offered += [one for one in mine if one not in offered]
    return (offered, found) if offered else None


def _narrowed(tctx: ToolCtx, ng: NgClient, grain: Grain, *, kinds: Iterable[str], query: str | None,
              first_key: str | None, partial: bool = True) -> _Narrowed:
    """What a word covers of one grain; with `partial`, those with every word some measure has stand in for all."""
    rows: list[tuple[str, dict[str, Any], str]] = []
    metrics: list[dict[str, Any]] = []
    for measure_kind in kinds:
        read, digest = grain_measures(tctx, ng, grain, measure_kind)
        rows += [(measure_kind, row, digest) for row in read]
        if measure_kind == "metric":
            metrics = read
    # a key the catalogue marks not to use is never offered, nor one the word's concept names as not it here
    rows = usable_rows(tctx, grain.platform, grain.kind, rows)
    apart = meant_apart(tctx, query, grain.platform, grain.kind)
    rows = [one for one in rows if not ruled_out(tctx, apart, grain.platform, one[1].get("key"), grain.kind)]
    if first_key:
        rows.sort(key=lambda one: 0 if one[0] == "metric" and one[1]["key"] == first_key else 1)
    notes: list[str] = []
    offered = rows
    unmatched = False
    charts: list[PageChartMatch] = []
    present: frozenset[str] = frozenset()
    missing: tuple[str, ...] = ()
    near: list[tuple[str, dict[str, Any], str, tuple[str, ...]]] = []
    spread_offered = False
    if query:
        wanted = words_of(query)
        named = families_named(tctx, query)
        covers = [measure_covers(row.get("key"), row.get("label"), row.get("shortcut"), wanted,
                                 family=row.get("family"), families_named=named) for _kind, row, _digest in rows]
        present = frozenset().union(*covers)
        narrowed = [one for one, said in zip(rows, covers) if said == frozenset(wanted)]
        if not narrowed and "metric" in kinds:
            # a word no measure has may be a title NG puts on its page ("WAN Data [b]")
            charts = page_charts_matching(ng_metadata(tctx, ng), grain, query)
        if not narrowed and not charts:
            # a word no measure has may be NG's own word under another ending, glued or numbered: offered, never taken
            near = _near_rows(rows, [word for word in dict.fromkeys(wanted) if word not in present])
        # words spread over several measures make no stand-in: none of them is what was asked
        standing = [one for one, said in zip(rows, covers) if said == present] if partial and present else []
        # but when the measures sharing one asked word cover every word together, the question may need several of
        # them (capacity used and total): they are offered, the most words first, and the offer is no absence. Words
        # with nothing in common ('memory' of Active memory, 'usage' of CPU Usage) still stand in for nothing.
        spread = (_spread_over_one_word(rows, covers, wanted)
                  if partial and len(present) > 1 and present == frozenset(wanted) and not standing else [])
        each = _each_word(tctx, grain, rows, wanted) if not narrowed and not charts else None
        if narrowed:
            offered = narrowed
        elif each is not None and all(each[1].values()):
            # 'iops latency': every word names measures of its own, so all of them are offered, none stands in
            offered = each[0]
            spread_offered = True
            notes.append(EACH_WORD_OFFER.format(query=query, found="; ".join(
                f"{word!r}: {', '.join(labels)}" for word, labels in each[1].items())))
        elif charts:
            by_key = {row["key"]: (measure_kind, row, digest) for measure_kind, row, digest in rows
                      if measure_kind == "metric"}
            own = [key for chart in charts if not chart.children for key in chart.keys]
            offered = [by_key[key] for key in dict.fromkeys(own) if key in by_key]
        elif standing:
            offered = standing
            missing = tuple(dict.fromkeys(word for word in wanted if word not in present))
            notes.append(PARTIAL_OFFER.format(where="this grain", query=query, missing=_quoted(missing),
                                              said=_quoted(dict.fromkeys(word for word in wanted if word in present))))
        elif spread:
            offered = spread
            spread_offered = True
            notes.append(SPREAD_OFFER.format(where="this grain", query=query))
        elif each is not None:
            # 'IOPS latency data': no measure has every word, but some words name measures of their own
            offered, found = each
            spread_offered = True
            notes.append(EACH_WORD_OFFER.format(query=query, found="; ".join(
                f"{word!r}: {', '.join(labels)}" for word, labels in found.items() if labels)) + (
                f" No measure has {_quoted([word for word, labels in found.items() if not labels])}." if not all(
                    found.values()) else ""))
        else:
            unmatched = bool(rows)
            notes.append(f"No measure offered by NG's metadata for this grain has the word(s) {query!r} in its key, "
                         "label or shortcut; the whole offer is listed.")
    covered_by_word = bool(query) and not unmatched and not charts
    if covered_by_word:
        # its own label first, then a label with every word, then the key; among equals the label saying more words
        offered = sorted(offered, key=lambda one: (-_word_strength(query or "", one[1]),
                                                   -len(measure_covers(None, one[1].get("label"), None,
                                                                       words_of(query)))))
    # only among what a word covered: an offer nobody narrowed, one whose word matched nothing or one standing in for
    # words no measure has marks no measure; a chart is read whole, so it marks none either
    usual_key = (_usual_among([row for measure_kind, row, _digest in offered if measure_kind == "metric"],
                              query=query) if covered_by_word and not missing and not spread_offered else None)
    if usual_key is not None:
        offered = sorted(offered, key=lambda one: 0 if one[0] == "metric" and one[1]["key"] == usual_key else 1)
    return _Narrowed(rows=offered, metrics=metrics, unmatched=unmatched, usual_key=usual_key, notes=notes,
                     charts=charts, present=present, missing=missing, near=near)


def _word_strength(query: str, row: Mapping[str, Any]) -> int:
    """How closely a word names a measure it covers: 3 its label is the word, 2 its label has every word, 1 its key
    (with the label) has them, 0 only its shortcut or its family does."""
    label, wanted = row.get("label"), words_of(query)
    if label and alike_in_number(query, label):
        return 3
    if names_measure(None, label, None, wanted):
        return 2
    return 1 if names_measure(row.get("key"), label, None, wanted) else 0


def _usual_among(rows: list[dict[str, Any]], *, query: str | None = None) -> str | None:
    """The kind's usual measure among the metrics a word covered; failing that, when they are all of one family,
    that family's usual metric (a word for one traffic kept in bits and in bytes); failing that, the one metric
    whose label is the word itself ('Sessions' for 'session'). Several such labels mark nothing."""
    families = {row.get("family") for row in rows}
    one_family = len(families) == 1 and None not in families
    marked = grain_default_of(rows, key="key") or (family_default_of(rows, key="key") if one_family else None)
    if marked or not query:
        return marked
    named = [row["key"] for row in rows if row.get("label") and alike_in_number(query, row["label"])]
    return named[0] if len(named) == 1 else None


def _held_measures(tctx: ToolCtx, store: RefStore) -> dict[tuple[str, str, str, str], MeasureRef]:
    return {(one.measure_kind, one.grain.platform, one.grain.kind, one.key): one
            for one in store.list_measure_refs(tctx.call) if one.key}


#: An offer that says nothing of a measure's page chart (no word, or a word that matched nothing) leaves it as it was.
_KEEP_CHART: Any = object()


#: The longest fuller name a measure ref keeps (MeasureRef.long_label).
MAX_LONG_LABEL = 200


def _long_label(row: dict[str, Any]) -> str | None:
    said = row.get("long_label")
    return said if isinstance(said, str) and 0 < len(said) <= MAX_LONG_LABEL else None


def _keep_measure(tctx: ToolCtx, store: RefStore, grain: Grain, measure_kind: str, row: dict[str, Any], digest: str,
                  *, held: dict[tuple[str, str, str, str], MeasureRef], phrase: str | None, how: str,
                  offered_under: str | None, page_chart: Any = _KEEP_CHART) -> tuple[MeasureRef, bool]:
    """The held ref of an offered measure, else a new one (True when made now)."""
    ctx = tctx.call
    chart = None if page_chart is _KEEP_CHART else page_chart
    old = held.get((measure_kind, grain.platform, grain.kind, row["key"]))
    if old is not None:
        update: dict[str, Any] = {}
        if offered_under is not None and old.origin.offered_under != offered_under:
            update["offered_under"] = offered_under
        if page_chart is not _KEEP_CHART and old.origin.page_chart != chart:
            update["page_chart"] = chart
        # NG's fuller name reaches a ref held from before it was kept
        named = _long_label(row)
        if update or (named and old.long_label != named):
            if update:
                old.origin = old.origin.model_copy(update=update)
            if named:
                old.long_label = named
            store.put_measure_ref(ctx, old)
        return old, False
    measure = MeasureRef(
        ref=store.allocate_ref(ctx, "m" if measure_kind == "metric" else "p"), measure_kind=measure_kind,
        grain=grain, key=row["key"], family=row.get("family"), unit=row.get("unit"), label=row.get("label"),
        long_label=_long_label(row), shortcut=row.get("shortcut"), direction="unknown", source="ng-metadata",
        ng_metadata_version=digest, catalog_version=tctx.catalog.catalog_version(),
        origin=MeasureOrigin(turn_seq=_turn_seq(tctx), phrase=phrase, how=how, offered_under=offered_under,
                             page_chart=chart),
        precision=row.get("precision"))
    store.put_measure_ref(ctx, measure)
    held[(measure_kind, grain.platform, grain.kind, row["key"])] = measure
    return measure, True


def measure_offer(tctx: ToolCtx, store: RefStore, ng: NgClient, grain: Grain, *,
                  kinds: Iterable[str] = ("metric", "property"), query: str | None = None, how: str = "capabilities",
                  limit: int | None = None, first_key: str | None = None, as_metric: bool = False) -> Offer:
    """Measure refs (m_ metrics, p_ properties) for what NG records on a grain, in NG's order (`first_key` first).

    `query` narrows the offer to the measures it covers (names_measure): those whose key, label or shortcut has every
    word of it, and those NG puts in a family the catalog's word table names for it ('ram' covers NG's memory
    measures); when nothing is covered, the whole offer stands and a note says so. The kind's usual measure among
    those the word covered - the one metric NG's metadata marks grain_default, else, when the word covered one
    family, the one it marks family_default - comes first and is named (Offer.usual); NG marking none, or several,
    marks nothing, and so does an offer without a word or whose word matched nothing. A measure this owner already
    holds a ref for keeps that ref. Every measure an offer narrowed by a word lists is kept under that word
    (origin.offered_under), the ones held from before as well: which word
    covered it is a fact of the latest offer that listed it, not of the turn its ref was made in. A word no measure
    has may be a title NG puts on its page of the grain ("WAN Data [b]"): the metrics that chart draws from the grain
    itself are offered, each kept under that title (origin.page_chart), and the titles are in Offer.charts. The offer
    stops at `limit` or where one answer could no longer carry it, and says so."""
    narrowed = _narrowed(tctx, ng, grain, kinds=kinds, query=query, first_key=first_key)
    offered, replaced = _as_metrics(narrowed) if as_metric else (narrowed.rows, [])
    notes = list(narrowed.notes)
    held = _held_measures(tctx, store)
    phrase = _said(tctx, query or "")
    # the word this offer was narrowed by, as the tool was sent it; an offer whose word matched nothing narrowed
    # nothing and takes no word from what it lists
    offered_under = query[:200] if query and not narrowed.unmatched else None
    refs: list[MeasureRef] = []
    created: list[MeasureRef] = []
    used = 0
    for measure_kind, row, digest in offered:
        cost = _offer_entry_bytes(row)
        if (limit is not None and len(refs) >= limit) or (refs and used + cost > OFFER_BUDGET_BYTES):
            break
        used += cost
        measure, made = _keep_measure(tctx, store, grain, measure_kind, row, digest, held=held, phrase=phrase,
                                      how=how, offered_under=offered_under,
                                      page_chart=(_KEEP_CHART if offered_under is None
                                                  else narrowed.chart_of(row["key"]) if measure_kind == "metric"
                                                  else None))
        refs.append(measure)
        if made:
            created.append(measure)
    if len(refs) < len(offered) and limit is None:
        notes.append(f"The grain offers {len(offered)} measures; the first {len(refs)} are listed to stay within one "
                     "answer. Ask again with query (cpu, memory, latency, ...) for the rest.")
    usual = next((one for one in refs if narrowed.usual_key is not None and one.measure_kind == "metric"
                  and one.key == narrowed.usual_key), None)
    near: list[tuple[MeasureRef, tuple[str, ...]]] = []
    for measure_kind, row, digest, shares in narrowed.near:
        # the word did not cover it, so it is kept under no word
        measure = next((one for one in refs if one.measure_kind == measure_kind and one.key == row["key"]), None)
        if measure is None:
            measure, made = _keep_measure(tctx, store, grain, measure_kind, row, digest, held=held, phrase=phrase,
                                          how=how, offered_under=None)
            if made:
                created.append(measure)
        near.append((measure, shares))
    return Offer(refs=refs, total=len(offered), notes=notes, created=created, unmatched=narrowed.unmatched,
                 usual=usual, charts=narrowed.charts, missing=narrowed.missing,
                 as_metric=[key for key in dict.fromkeys(replaced)
                            if any(one.measure_kind == "metric" and one.key == key for one in refs)], near=near)


def reads_its_family(metrics: Iterable[Mapping[str, Any]], key: str | None, family: str | None) -> bool:
    """True when the family reads this key on the kind: its only metric there, or NG's usual one."""
    if not key or not family:
        return False
    members = [row for row in metrics if row.get("family") == family]
    itself = [row for row in members if row.get("key") == key]
    return bool(itself) and (len(members) == 1 or is_family_default(itself[0]))


def _measure_out(measure: MeasureRef) -> MeasureRefOut:
    # NG's unit key rides in unit and the short form NG prints beside it in unit_shortcut
    return MeasureRefOut.of(measure)


# ----------------------------------------------------------------------------- what a row is

def rows_are(kind: str, words: str | None = None) -> dict[str, str]:
    """The summary fields that say what one row of a result is: the kind (one of ROW_KINDS) and the same in words,
    said more exactly when the tool knows more (which measure, which set). An unknown kind is a mistake in the tool
    that wrote it, so it fails loudly instead of reaching an answer."""
    if kind not in ROW_KINDS:
        raise ValueError(f"unknown row kind {kind!r}; the kinds are {', '.join(ROW_KINDS)}")
    return {"row_kind": kind, "rows_are": words or ROW_KINDS[kind]}


def rows_kept_from(summary: Any) -> dict[str, str]:
    """What a stored result's summary says its rows are, for a result made from it to keep: the kind when it is one
    of ROW_KINDS, and the words the source tool used. Empty when the source says nothing; it is then never guessed
    from the source tool's name."""
    if not isinstance(summary, dict):
        return {}
    out: dict[str, str] = {}
    kind = summary.get("row_kind")
    if isinstance(kind, str) and kind in ROW_KINDS:
        out["row_kind"] = kind
    words = summary.get("rows_are")
    if isinstance(words, str) and words.strip():
        out["rows_are"] = words.strip()
    elif "row_kind" in out:
        out["rows_are"] = ROW_KINDS[out["row_kind"]]
    return out


# ----------------------------------------------------------------------------- listings

class _FirstPage(Sequence):
    """The rows of a listing as paged() reads them: the first page as the model sees it, and the length of the
    whole selection (the rest lives in the stored result)."""

    def __init__(self, first: list[dict[str, Any]], total: int) -> None:
        self._first = list(first)
        self._total = total

    def __len__(self) -> int:
        return self._total

    def __getitem__(self, index: Any) -> Any:
        if isinstance(index, slice):
            start, stop, step = index.indices(self._total)
            return [self._first[at] for at in range(start, min(stop, len(self._first)), step)]
        return self._first[index]


def _names_of_their_kind(meta: "NgMetadata | None", named: Sequence[tuple[str, str, str]]) -> set[str]:
    """The names (of (name, platform, kind)) that are their own kind's word, NG's key or label in either number, worn
    by one object of that kind: an object called 'jobs' of kind job. The sentence's word for the kind is not read as
    that object's name; two objects of one kind wearing it are still asked apart."""
    worn: dict[tuple[str, str, str], int] = {}
    for name, platform, kind in named:
        key = (" ".join(name.casefold().split()), platform, kind)
        worn[key] = worn.get(key, 0) + 1
    out: set[str] = set()
    for name, platform, kind in named:
        if worn[(" ".join(name.casefold().split()), platform, kind)] != 1:
            continue
        spellings = [kind]
        if meta is not None and platform:
            try:
                spellings.append(_kind_label(meta, platform, kind))
            except (NgError, Refusal, KeyError, _CachedOnly.NotCached):
                pass  # NG's label unread: the kind's key alone
        if any(alike_in_number("".join(words_of(name)), "".join(words_of(one))) for one in spellings if one):
            out.add(" ".join(name.casefold().split()))
    return out


def _said_names(tctx: ToolCtx, hits: Sequence[Hit], meta: "NgMetadata | None" = None) -> list[str]:
    """The names of these rows that the user's sentence says literally, one spelling per name; a name that is its
    own kind's word is said as the kind ('backup jobs'), not as the object."""
    out: dict[str, str] = {}
    kind_words = _names_of_their_kind(meta, [(hit.name, hit.platform, hit.kind) for hit in hits if hit.name])
    for name in matched_words(tctx.sentence, [hit.name for hit in hits if hit.name]):
        if " ".join(name.casefold().split()) not in kind_words:
            out.setdefault(" ".join(name.casefold().split()), name)
    return list(out.values())


def listing_answer(tctx: ToolCtx, store: RefStore, ng: NgClient, *, tool_name: str, args: dict[str, Any],
                   hits: list[Hit], total: int, complete: bool, scope: dict[str, Any] | None,
                   extras: dict[str, Any], empty_key: str, meta: NgMetadata | None = None, note: str | None = None,
                   coverage: Coverage | None = None, also: list[AlsoPlatform] | None = None,
                   filters: list[Filter] | None = None, notes: list[str] | None = None,
                   named: dict[str, tuple[str, int, list[str] | None, str]] | None = None,
                   row_kind: str = "object", judged: "_NothingPassed | None" = None,
                   empty: EmptyMeaning | None = None, beside: dict[str, Any] | None = None) -> ToolAnswer:
    """The answer of a listing: the whole set as a selection (s_) and a stored result (r_), the first page with a
    ref per row, and a summary over the whole set that also says what each row is (`row_kind`).

    A row whose name the user's sentence says, or that was asked by name (`named`: item id -> status, count, words,
    name), takes the status and the count its name earns on the unfiltered search, exactly as search_objects gives
    them: the scope the model chose for the listing never makes a name the user wrote determined. The other rows of
    a plain listing, which no word of the user named, become determined refs of the listing (origin listed)."""
    ctx = tctx.call
    now = tctx.now_ms()
    turn = _turn_seq(tctx)
    result_ref = store.allocate_ref(ctx, "r")
    selection_ref = store.allocate_ref(ctx, "s")
    recipe = Recipe(tool=tool_name, args=dict(args), catalog_version=tctx.catalog.catalog_version())
    notes = list(notes or [])

    page_hits = hits[:DEFAULT_PAGE_SIZE]
    # NG's labels go with every ref, row and summary the listing keeps, whichever channel asked
    labels = meta if meta is not None else labels_source(tctx, ng)
    by_name = named is not None
    if named is None:
        said = _said_names(tctx, page_hits, labels)
        named = _named_statuses(tctx, ng, said, page_hits, notes) if said else {}
    shown: list[tuple[ObjectRef, Hit]] = []
    for hit in page_hits:
        if hit.item_id in named or by_name:
            status, found, words, name = named.get(hit.item_id, ("candidate", 1, None, hit.name))
            origin = Origin(turn_seq=turn, how="named", phrase=_said(tctx, name), from_ref=selection_ref,
                            matched_words=words if status == "determined" and words else None)
            obj = keep_object_ref(tctx, store, hit, status=status, candidates_found=found, origin=origin,
                                  verified_by="listing", meta=labels)
        else:
            origin = Origin(turn_seq=turn, how="listed", from_ref=selection_ref)
            obj = keep_object_ref(tctx, store, hit, status="determined", candidates_found=1, origin=origin,
                                  verified_by="listing", keep_status=True, meta=labels)
        shown.append((obj, hit))
    ref_of = {hit.item_id: obj.ref for obj, hit in shown}
    unsure = {obj.name: obj.candidates_found for obj, hit in shown
              if hit.item_id in named and obj.status == "candidate" and obj.candidates_found > 1}
    for name, found in unsure.items():
        notes.append(f"{found} objects are named {name!r}, the listed one among them; its ref stays a candidate "
                     "until the user's words single one out (search_objects lists them apart).")

    def class_of(hit: Hit) -> str | None:
        return hit.class_ or (labels.class_of(hit.platform) if labels is not None else None)

    # NG's labels and the page path are written with each row, so every page of the listing says the same
    stored = [{"ref": ref_of.get(hit.item_id), "item_id": hit.item_id, "name": hit.name, "class": class_of(hit),
               "platform": hit.platform, "kind": hit.kind, "parent": hit.parent_name,
               **_parent_of(hit, labels),
               **display_fields(labels, class_=class_of(hit), platform=hit.platform, kind=hit.kind,
                                item_id=hit.item_id, hit=hit),
               **({"matched_ip": hit.matched_ip} if hit.matched_ip else {})} for hit in hits]
    model_rows = [{"ref": obj.ref, "name": obj.name, "platform": obj.platform, "kind": obj.kind,
                   "parent": hit.parent_name, **({"matched_ip": hit.matched_ip} if hit.matched_ip else {})}
                  for obj, hit in shown]
    summary: dict[str, Any] = {"count": total, "by_platform": _counts(hit.platform for hit in hits),
                               "by_kind": _counts(hit.kind for hit in hits), **rows_are(row_kind)}
    if len(hits) < total:
        summary["rows_read"] = len(hits)
    summary.update(beside or {})
    grains: dict[tuple[str | None, str, str], int] = {}
    for hit in hits:
        grain_key = (class_of(hit), hit.platform, hit.kind)
        grains[grain_key] = grains.get(grain_key, 0) + 1
    if total != 0:
        empty = None
    elif empty is None:
        empty = empty_meaning(empty_key)
    narrowed = _judged_parts(judged, summary)

    # an address search shows the addresses it matched on each object, as NG answered them; a column no row fills
    # is not declared
    from ..compose.tables import declared_columns

    columns = declared_columns(LISTING_COLUMNS + ([MATCHED_ADDRESS_COLUMN] if any(hit.matched_ip for hit in hits)
                                                  else []), stored)
    result = Result(ref=result_ref, tool=tool_name, recipe=recipe, subject=Subject(scope=scope), shape="rows",
                    columns=columns, row_count=len(hits), summary=summary, empty=empty, coverage=coverage,
                    also_platforms=list(also or []), complete=complete, freshness=Freshness(read_at=now),
                    data=pending_data(now), created_at=now, narrowed=narrowed)
    store.put_result(ctx, result, stored)
    store.put_selection(ctx, Selection(
        ref=selection_ref, recipe=recipe, item_ids=[hit.item_id for hit in hits],
        grains=[GrainCount(class_=class_, platform=platform, kind=kind, count=count)
                for (class_, platform, kind), count in grains.items()],
        order=Order(label=LISTING_ORDER), filters=list(filters or []), complete=complete, total_count=total,
        note=note, coverage=coverage, origin=SelectionOrigin(turn_seq=turn, operation="tool"),
        result_ref=result_ref, created_at=now))

    answer = ToolAnswer(tool=tool_name,
                        refs_out=RefsOut(object_refs=[summary_of(obj, hit, labels) for obj, hit in shown],
                                         selection_ref=selection_ref, result_ref=result_ref),
                        summary=summary, empty=empty, coverage=coverage, also_platforms=list(also or []),
                        extras=extras, notes=notes, narrowed=narrowed)
    return paged(answer, _FirstPage(model_rows, len(hits)), page_size=DEFAULT_PAGE_SIZE, complete=complete,
                 note=note, order=LISTING_ORDER)


def count_answer(tctx: ToolCtx, store: RefStore, *, tool_name: str, args: dict[str, Any], total: int,
                 scope: dict[str, Any] | None, extras: dict[str, Any], empty_key: str,
                 coverage: Coverage | None = None, also: list[AlsoPlatform] | None = None,
                 notes: list[str] | None = None, judged: "_NothingPassed | None" = None,
                 beside: dict[str, Any] | None = None) -> ToolAnswer:
    """The answer of a count asked alone: the number NG counted, kept as a result (r_) for the claim that says it;
    no rows were read and no selection is made. Zero carries the listing's stated meaning of an empty answer, and
    a zero under conditions every judged object failed is "none passed" (`judged`)."""
    ctx = tctx.call
    now = tctx.now_ms()
    result_ref = store.allocate_ref(ctx, "r")
    recipe = Recipe(tool=tool_name, args=dict(args), catalog_version=tctx.catalog.catalog_version())
    empty = empty_meaning(empty_key) if total == 0 else None
    summary = {"count": total, "count_only": True,
               **rows_are("object", "monitored objects, counted by NG without reading them"), **(beside or {})}
    narrowed = _judged_parts(judged, summary)
    store.put_result(ctx, Result(
        ref=result_ref, tool=tool_name, recipe=recipe, subject=Subject(scope=scope), shape="value", row_count=0,
        summary=summary, empty=empty, coverage=coverage, also_platforms=list(also or []), complete=True,
        freshness=Freshness(read_at=now), data=pending_data(now), created_at=now, narrowed=narrowed),
        {"count": total, "count_only": True})
    page = page_facts(0, 0, total, DEFAULT_PAGE_SIZE, count_only=True)
    page.next_offset = None  # there are no rows behind a count to page through
    return ToolAnswer(tool=tool_name, refs_out=RefsOut(result_ref=result_ref), page=page, summary=summary,
                      empty=empty, coverage=coverage, also_platforms=list(also or []), extras=extras,
                      notes=list(notes or []), narrowed=narrowed)


def _judged_parts(judged: "_NothingPassed | None", summary: dict[str, Any]) -> Narrowed | None:
    """What a listing whose conditions kept nothing carries once its objects were judged: the narrowing (how many
    were judged, how many failed) for "none passed", and beside it the values a word no object carries is not
    among."""
    if judged is None:
        return None
    summary["judged"] = {"asked": judged.asked, "not_passed": judged.failed,
                         "undecided": judged.asked - judged.failed}
    if judged.members is not None:
        # how many objects the set held before any condition: 0 says there was nothing to judge
        summary["judged"]["set_size"] = judged.members
    if judged.not_carried:
        summary[VALUES_NOT_CARRIED] = judged.not_carried
    return Narrowed(by=judged.by, asked=judged.asked, outside=judged.failed)


def keep_empty_answer(tctx: ToolCtx, store: RefStore, *, tool_name: str, args: dict[str, Any], empty: EmptyMeaning,
                      subject: Subject, summary: dict[str, Any], complete: bool = True,
                      rows: list[dict[str, Any]] | None = None, columns: list[Column] | None = None,
                      also: list[AlsoPlatform] | None = None, narrowed: Narrowed | None = None) -> str:
    """Keep an answer that found nothing as a stored result and answer its ref.

    "Nothing" is an answer the person may be told, and a claim can only rest on a stored result, so an answer that
    says nothing is kept like any other read: the very same statement, whether the read was whole, and what it was
    asked for. The absence said from it is then exactly this statement and nothing stronger. Tools that already
    keep a result for every read (listings, counts, measurements) need none of this."""
    ctx = tctx.call
    now = tctx.now_ms()
    ref = store.allocate_ref(ctx, "r")
    kept = list(rows or [])
    recipe = Recipe(tool=tool_name, args=dict(args), catalog_version=tctx.catalog.catalog_version())
    store.put_result(ctx, Result(
        ref=ref, tool=tool_name, recipe=recipe, subject=subject, shape="rows", columns=list(columns or []),
        row_count=len(kept), summary=summary, empty=empty, also_platforms=list(also or []), complete=complete,
        freshness=Freshness(read_at=now), data=pending_data(now), created_at=now, narrowed=narrowed), {"rows": kept})
    return ref


def not_in_use_answer(tctx: ToolCtx, store: RefStore, *, tool_name: str, args: dict[str, Any],
                      exc: NotInUse) -> ToolAnswer:
    """The empty answer of a read over a class or platform nothing of is monitored here, kept like any read: its
    statement is the definite one, and conditions had nothing to judge (an empty set, not "none passed")."""
    subject = args.get("subject") if isinstance(args.get("subject"), dict) else {}
    scope = args.get("scope") if isinstance(args.get("scope"), dict) else subject.get("scope")
    if not isinstance(scope, dict):
        scope = {key: args[key] for key in ("class", "platform") if args.get(key)} or None
    empty = EmptyMeaning(statement=exc.message, does_not_mean=[])
    summary: dict[str, Any] = {"count": 0, **rows_are("object", "monitored objects of the class or platform asked")}
    narrowed = None
    if args.get("conditions") or args.get("filter"):
        summary["judged"] = {"asked": 0, "not_passed": 0, "undecided": 0, "set_size": 0}
        narrowed = Narrowed(by="the conditions asked", asked=0, outside=0)
    ref = keep_empty_answer(tctx, store, tool_name=tool_name, args=args, empty=empty, subject=Subject(scope=scope),
                            summary=summary, narrowed=narrowed)
    return ToolAnswer(tool=tool_name, refs_out=RefsOut(result_ref=ref), summary=summary, empty=empty,
                      narrowed=narrowed)


def keep_found(tctx: ToolCtx, store: RefStore, *, tool_name: str, args: dict[str, Any],
               found: Sequence[tuple[ObjectRef, "Hit"]], count: int, complete: bool, summary: dict[str, Any],
               meta: NgMetadata | None = None, ng: NgClient | None = None) -> str:
    """Keep the objects a search by words found as the stored result of that search, and answer its ref.

    A search answers with objects, and an answer about them - that they exist, how many the words matched, a table
    of them with the address each matched - can only rest on a stored result. The rows are the objects as listed
    (with NG's labels and the path of their page, as a listing keeps them); `count` is how many objects the words
    matched, and `complete` whether every one of them is a row. Nothing here makes a set of them: which one the
    words meant stays each object's own status, and a later operation that needs one object still asks."""
    ctx = tctx.call
    now = tctx.now_ms()
    ref = store.allocate_ref(ctx, "r")
    labels_from = meta if meta is not None else labels_source(tctx, ng)
    rows = []
    for obj, hit in found:
        class_ = hit.class_ or obj.class_ or (labels_from.class_of(hit.platform) if labels_from is not None else None)
        rows.append({"ref": obj.ref, "item_id": hit.item_id, "name": hit.name, "class": class_,
                     "platform": hit.platform, "kind": hit.kind, "parent": hit.parent_name,
                     **_parent_of(hit, labels_from),
                     **display_fields(labels_from, class_=class_, platform=hit.platform, kind=hit.kind,
                                      item_id=hit.item_id, hit=hit),
                     **({"matched_ip": hit.matched_ip} if hit.matched_ip else {})})
    from ..compose.tables import declared_columns

    columns = declared_columns(LISTING_COLUMNS + ([MATCHED_ADDRESS_COLUMN] if any(hit.matched_ip for _obj, hit in found)
                                                  else []), rows)
    recipe = Recipe(tool=tool_name, args=dict(args), catalog_version=tctx.catalog.catalog_version())
    store.put_result(ctx, Result(
        ref=ref, tool=tool_name, recipe=recipe, subject=Subject(object_refs=[obj.ref for obj, _hit in found]),
        shape="rows", columns=columns, row_count=len(rows),
        summary={**summary, "count": count, **rows_are("object")}, complete=complete,
        freshness=Freshness(read_at=now), data=pending_data(now), created_at=now), {"rows": rows})
    return ref


# ----------------------------------------------------------------------------- names close to one nothing wears

#: A name needs this many letters and digits before names close to it are looked for.
NEAR_NAME_CHARS = 4
#: From this many letters and digits on, a name close to another may differ by two slips instead of one.
TWO_SLIPS_CHARS = 10
#: The most names close to one that are offered: as many as one question offers.
MAX_NEAR_NAMES = 8
#: The most objects a name said with the object it sits under is looked for under.
MAX_CONTAINERS = 5
#: How the objects a name said with its container found are said to have been matched.
UNDER_MATCHED = "a name under the object named with it"


def name_slips(said: Any, own: Any, most: int) -> int | None:
    """Letters put in, left out, changed or swapped with a neighbour between two names; None past `most`."""
    a, b = _flat(said), _flat(own)
    if abs(len(a) - len(b)) > most:
        return None
    before: list[int] = []
    row = list(range(len(b) + 1))
    for i in range(1, len(a) + 1):
        now = [i] + [0] * len(b)
        for j in range(1, len(b) + 1):
            now[j] = min(row[j] + 1, now[j - 1] + 1, row[j - 1] + (a[i - 1] != b[j - 1]))
            if i > 1 and j > 1 and a[i - 1] == b[j - 2] and a[i - 2] == b[j - 1]:
                now[j] = min(now[j], before[j - 2] + 1)
        if min(now) > most:
            return None
        before, row = row, now
    return row[-1] if row[-1] <= most else None


def near_pieces(query: str) -> list[str]:
    """Parts of a name to look for, cut so that one slip anywhere in a longer name leaves one part whole."""
    if len(_flat(query)) < NEAR_NAME_CHARS:
        return []
    q = query.casefold()
    if len(q) >= 7:
        middle = len(q) // 2
        pieces = [q[:middle], q[middle + 1:], q[:-1]]
    else:
        pieces = [q[:-1], q[1:]]
    return [one for one in dict.fromkeys(piece.strip() for piece in pieces) if len(one) >= MIN_LIKE_CHARS]


def near_names(tctx: ToolCtx, ng: NgClient, query: str) -> tuple[list[Hit], bool]:
    """The objects whose names are closest to one nothing wears, and whether every close name was read."""
    flat = _flat(query)
    most = 2 if len(flat) >= TWO_SLIPS_CHARS else 1
    seen: dict[str, tuple[Hit, int]] = {}
    whole = True
    for piece in near_pieces(query):
        try:
            read = read_search(ng, {"search": piece, "name_op": "contains", "limit": SEARCH_READ})
        except NgError:
            whole = False
            continue
        whole = whole and read.whole
        for hit in read.hits:
            slips = name_slips(query, hit.name, most) if hit.item_id not in seen else None
            if slips is not None:
                seen[hit.item_id] = (hit, slips)
    if not seen:
        return [], whole
    fewest = min(slips for _hit, slips in seen.values())
    close = [hit for hit, slips in seen.values() if slips == fewest]
    owners = view_owners(close)
    close = [hit for index, hit in enumerate(close) if owners[index] == index]
    if len(close) > MAX_NEAR_NAMES:
        close, whole = close[:MAX_NEAR_NAMES], False
    return close, whole


@dataclass
class Under:
    """A name said with the object it sits under ('brocade01 port 26'): what the rest names under it."""

    containers: list[Hit]
    rest: str
    matched: list[Hit] = field(default_factory=list)
    kinds: list[str] = field(default_factory=list)
    whole: bool = True

    def to_json(self) -> dict[str, Any]:
        out: dict[str, Any] = {"container": self.containers[0].name, "rest": self.rest}
        if self.kinds:
            out["kinds"] = list(self.kinds)
        return out


def _rest_written(query: str, start: int, end: int) -> str:
    """The words outside the run start..end, as the person wrote them."""
    kept: list[str] = []
    at = 0
    for token in query.split():
        size = len(words_of(token))
        if at < end and at + size > start and not (start <= at and at + size <= end):
            # the run ends inside a written token: the rest is said by its words
            spoken = words_of(query)
            return " ".join(spoken[:start] + spoken[end:])
        inside = start <= at and at + size <= end if size else start < at < end
        if not inside:
            kept.append(token)
        at += size
    return " ".join(kept).strip()


def _kind_word(tctx: ToolCtx, meta: NgMetadata | None, word: str, hit: Hit) -> bool:
    """True when the word names the kind of `hit`, by the catalog or by NG's key or label of it."""
    if names_kind(tctx, word, hit):
        return True
    label = _kind_label_of(meta, hit.platform, hit.kind) or hit.kind_label
    return any(spelled_alike(word, one) for one in [*words_of(hit.kind), *words_of(label)])


def _run_tier(words: list[str], own: list[str]) -> int | None:
    """0 when the words are the whole name, 1 its first words, 2 a run inside it."""
    if not words or not own:
        return None
    if words == own:
        return 0
    if own[:len(words)] == words:
        return 1
    return 2 if positions(own, tuple(words)) else None


def _under_tier(tctx: ToolCtx, meta: NgMetadata | None, child: Hit, rest: list[tuple[int, str]],
                beside: int) -> tuple[int | None, bool]:
    """How well the rest names one child, and whether it names only its kind."""
    kind_at = {at for at, word in rest if _kind_word(tctx, meta, word, child)}
    plain = [(at, word) for at, word in rest if at not in kind_at]
    tried = [rest, plain, [one for one in plain if one[0] != beside]]
    tiers = [tier for tier in (_run_tier([word for _at, word in one], words_of(child.name)) for one in tried)
             if tier is not None]
    only_kind = bool(kind_at) and not tried[2]
    return (min(tiers) if tiers else None), only_kind


def name_under_container(tctx: ToolCtx, ng: NgClient, meta: NgMetadata | None, query: str) -> Under | None:
    """A name nothing wears read as an object's name said first or last, with the name of something under it."""
    said = words_of(query)
    tokens = [one for one in (token.strip(_EDGE_PUNCTUATION) for token in query.split()) if one]
    if len(said) < 2 or not tokens:
        return None
    whole = True
    found: dict[str, Hit] = {}
    for token in dict.fromkeys((tokens[0], tokens[-1])):
        if len(_flat(token)) < MIN_LIKE_CHARS:
            continue
        try:
            read = read_search(ng, {"search": token, "name_op": "contains", "limit": SEARCH_READ})
        except NgError:
            whole = False
            continue
        whole = whole and read.whole
        for hit in read.hits:
            found.setdefault(hit.item_id, hit)
    runs: list[tuple[Hit, int, int]] = []
    for hit in found.values():
        own = words_of(hit.name)
        size = len(own)
        if not own or size >= len(said):
            continue
        if said[:size] == own:
            runs.append((hit, 0, size))
        elif said[-size:] == own:
            runs.append((hit, len(said) - size, len(said)))
    owners = view_owners([hit for hit, _start, _end in runs])
    runs = sorted((one for index, one in enumerate(runs) if owners[index] == index),
                  key=lambda one: one[2] - one[1], reverse=True)
    if len(runs) > MAX_CONTAINERS:
        runs, whole = runs[:MAX_CONTAINERS], False
    labels = meta if meta is not None else (labels_source(tctx, ng) if runs else None)
    read: list[tuple[Hit, int, int, list[tuple[int, Hit]], list[str]]] = []
    for container, start, end in runs:
        try:
            data = ng.get(f"{RELATIONS_PATH}/{quote(container.item_id, safe='')}", {"direction": "children"})
        except NgError:
            whole = False
            continue
        rest = [(at, word) for at, word in enumerate(said) if not start <= at < end]
        beside = end if start == 0 else start - 1
        tiers: list[tuple[int, Hit]] = []
        kinds: dict[str, None] = {}
        children = [child for child in map(listed_hit, _dict_rows(data)) if child is not None]
        for child in children:
            child = replace(child, parent_id=container.item_id, parent_name=container.name,
                            parent_kind=container.kind, parent_platform=container.platform)
            tier, only_kind = _under_tier(tctx, labels, child, rest, beside)
            if tier is not None:
                tiers.append((tier, child))
            elif only_kind:
                kinds.setdefault(_kind_label_of(labels, child.platform, child.kind) or child.kind_label or child.kind)
        if children:
            read.append((container, start, end, tiers, list(kinds)))
    if not read:
        return None
    best = min((tier for *_run, tiers, _kinds in read for tier, _child in tiers), default=None)
    if best is not None:
        chosen = [one for one in read if any(tier == best for tier, _child in one[3])]
    else:
        chosen = [one for one in read if one[4]] or read
        if len({(one[1], one[2]) for one in chosen}) > 1:
            return None  # nothing matched under objects named by other words: none of them is said to be meant
    size = max(end - start for _hit, start, end, _tiers, _kinds in chosen)
    chosen = [one for one in chosen if one[2] - one[1] == size]
    _first, start, end, _tiers, _kinds = chosen[0]
    under = Under(containers=[one[0] for one in chosen], rest=_rest_written(query, start, end), whole=whole)
    if best is not None:
        under.matched = list({child.item_id: child for one in chosen for tier, child in one[3]
                              if tier == best}.values())
    else:
        under.kinds = list(dict.fromkeys(kind for one in chosen for kind in one[4]))
    return under


# ----------------------------------------------------------------------------- search_objects

NAME_PROPERTY_DISCOVERY = (
    "This name lookup did not read stored property values. If the searched words are qualifiers rather than "
    "an explicit object name, keep this scope and follow next_reads: inspect its property offer, list its "
    "objects, then call read_properties with the returned selection_ref and without properties/property_refs "
    "to discover their stored keys and values. A property value is not a metadata-key query. Apply the "
    "evidenced condition with list_objects or narrow_selection before counting; neither a same-named object "
    "of another kind nor the unfiltered count answers that condition. An explicit object name stays a name; "
    "do not reinterpret it as a property value.")


def _name_property_reads(scope: dict[str, Any], conditions: Any = None) -> list[dict[str, Any]]:
    """Existing discovery calls over the checked scope; property values and the requested answer remain unread."""
    listing = {"scope": scope, **({"conditions": conditions} if conditions else {})}
    return [{"tool": "capabilities", "args": {"scope": scope, "kind_of": "properties"}},
            {"tool": "list_objects", "args": listing}]

def _vocabulary_of(tctx: ToolCtx, meta: NgMetadata | None, names: Sequence[str],
                   platforms: Sequence[str] = ()) -> dict[str, list[WordReading]]:
    """The names the person wrote that are words of NG's vocabulary, with what each names (read_as_vocabulary). Only
    words the sentence says literally are the person's own; without a sentence (MCP) a search is a name search as
    asked. NG's metadata is used when the call already read it (a search with a scope), or when a name the person
    wrote is worn whole by nothing found (search_objects reads it then)."""
    out: dict[str, list[WordReading]] = {}
    for name in names:
        if not _said(tctx, name):
            continue
        found = read_as_vocabulary(tctx, meta, name, platforms=platforms)
        if found:
            out[name] = found
    return out


def _mended_vocabulary(tctx: ToolCtx, meta: NgMetadata, names: Sequence[str]) -> dict[str, list[WordReading]]:
    """The names that spell a word of the person's sentence as read once a slip in it was mended, with what that
    word names as a class, a platform or a kind."""
    out: dict[str, list[WordReading]] = {}
    try:
        said = [word for word in said_vocabulary(tctx, meta) if word.read != word.written]
    except (NgError, Refusal, _CachedOnly.NotCached):
        return out
    for name in names:
        for word in said:
            found = [one for one in word.readings if one.as_ in ("class", "platform", "kind")]
            if found and alike_in_number(word.read, name):
                out[name] = found
                break
    return out


def _vocabulary_answer(query: str, readings: dict[str, list[WordReading]], notes: list[str]) -> ToolAnswer:
    """The answer of a search whose every name the person wrote is a word of NG's vocabulary: no candidates, and
    no empty answer either - the words were not looked for as a name, so "no object has this name" is not what
    was found. The summary says what the words name."""
    summary: dict[str, Any] = {"query": query, "candidates_found": 0, "listed": 0,
                               "matched": "words of NG's vocabulary, read before any name", "order": SEARCH_ORDER,
                               "read_as": [one.to_json() for said in readings.values() for one in said]}
    return ToolAnswer(tool="search_objects", refs_out=RefsOut(), summary=summary,
                      extras={"candidates": [], "same_name_groups": []}, notes=notes)


def _names_matching(tctx: ToolCtx, store: RefStore, ng: NgClient, args: dict[str, Any], query: str,
                    name_op: str) -> ToolAnswer:
    """The objects whose names start with, end with or contain the searched words: a set, listed and counted like
    any listing, never a question which one of them is meant. NG matches the names (name_op, case aside, the words
    taken literally) and says how it matched them; an NG that does not say so matched as it always did - the name
    contains the words - and the answer says that, never presents it as the operation asked.

    What the set is read over is the one law of every set read (set_scope, read_set): the scope, class or platform
    the call names, or - when it names none - the objects found narrowed to what the person's words name among
    them; a word that names a class and a kind at once is refused with both readings, never read as one of them."""
    scoped = set_scope(tctx, store, ng, args, looked_up=query)
    found = read_set(tctx, ng, {"search": query, "name_op": name_op, "limit": SEARCH_READ}, scoped,
                     looked_up=query, tool="search_objects")
    notes = list(scoped.notes)
    confirmed = all(_text((read.name_filter or {}).get("op")) == name_op for read in found.reads)
    applied = name_op if confirmed else "contains"
    hits, total = found.hits, found.total
    said = NAME_OP_WORDS[applied]
    beside: dict[str, Any] = {"query": query, "name_filter": {"asked": name_op, "applied": applied,
                                                               "confirmed": confirmed}}
    person: list[str] = []
    if not confirmed and name_op != "contains":
        # an older NG matched the words anywhere in the name: said so, never passed off as the asked operation
        person.append(f"XorMon did not confirm that it matched names that {NAME_OP_WORDS[name_op]} {query!r}; "
                      f"this list holds every object whose name contains {query!r}.")
        notes.append(f"NG did not say how it matched the names, so it matched as an older NG does: the name "
                     f"contains {query!r}. Say that; never present the list as names that {NAME_OP_WORDS[name_op]} "
                     f"{query!r}.")
    words_beside, words_person, words_notes = said_of_set(found, "objects")
    beside.update(words_beside)
    notes += words_notes
    other = scoped.beside.get(SET_NOTE)
    beside.update({key: value for key, value in scoped.beside.items() if key != SET_NOTE})
    person += words_person + ([other] if other else [])
    if person:
        beside[SET_NOTE] = " ".join(person)
    note = None
    if not found.whole:
        note = (f"NG counts {total} objects whose name {said} {query!r}; the first {len(hits)} were read. Narrow "
                "the words or the scope for the rest.")
    empty = None
    near_refs: list[tuple[ObjectRef, Hit]] = []
    near_whole = True
    labels = scoped.meta or found.meta
    if not hits:
        where = "." if not scoped.named else " in the asked scope."
        narrowed = found.narrowing is not None and found.narrowing.narrows
        if narrowed:
            where = f" among {found.narrowing.words()}."
        empty = EmptyMeaning(statement=f"No object visible to you has a name that {said} {query!r}{where}",
                             does_not_mean=["no object exists with a similar name elsewhere",
                                            "the name is unused in other words"])
        if not scoped.named and not narrowed:
            near, near_whole = near_names(tctx, ng, query)
            if near:
                labels = labels if labels is not None else labels_source(tctx, ng)
                near_refs = _keep_near(tctx, store, query, near, labels)
                beside["near_names"] = _near_said(near_refs)
    checked = scoped.checked
    answer = listing_answer(tctx, store, ng, tool_name="search_objects", args=args, hits=hits, total=total,
                            complete=found.whole,
                            scope=checked.as_read(args["scope"]) if checked is not None else None,
                            empty_key="search_objects", note=note, notes=notes, meta=labels,
                            empty=empty, beside=beside, also=checked.also if checked is not None else None,
                            extras={"candidates": [], "same_name_groups": [], "name_op_used": applied,
                                    "count": total, "count_only": False})
    if near_refs:
        answer.refs_out.object_refs += [summary_of(obj, hit, labels) for obj, hit in near_refs]
        answer.notes.append(_near_note(query, [obj for obj, _hit in near_refs], answer.refs_out.result_ref,
                                       near_whole))
    return answer


def _run_said(tctx: ToolCtx, name: str) -> bool:
    """Whether the sentence says the name, its last word in the singular or the plural."""
    spoken, size = words_of(tctx.sentence), len(words_of(name))
    return size > 0 and any(alike_in_number(" ".join(spoken[at:at + size]), name)
                            for at in range(len(spoken) - size + 1))


def _scoped_names(tctx: ToolCtx, store: RefStore, meta: NgMetadata | None, ng: NgClient, names: Sequence[str],
                  readings: Mapping[str, Any], hits: Sequence["Hit"]) -> dict[str, tuple[WordReading, str]]:
    """Searched names no object wears that read as a platform's name and its kind, with what to read instead."""
    unworn = [name for name in names if name not in readings and tctx.sentence and _run_said(tctx, name)
              and not any(_same_name(hit.name, name) for hit in hits)]
    source = (meta if meta is not None else labels_source(tctx, ng)) if unworn else None
    out: dict[str, tuple[WordReading, str]] = {}
    for name in unworn if source is not None else []:
        ask = AskedScope(tctx, store)
        found = [one for one in scoped_kinds(tctx, source, name) if ask.confirms(source, one)]
        if len({(one.as_, one.class_, one.scope_platforms, one.kind) for one in found}) != 1:
            continue
        if found[0].as_ == "platform":
            try:
                # every kind read once, so a kind of another platform NG labels with the same name is found too
                source.all_kinds()
                found = [one for one in scoped_kinds(tctx, source, name) if ask.confirms(source, one)] or found
            except (NgError, Refusal, _CachedOnly.NotCached):
                pass
        one = found[0]
        plan = f" {named_kinds_plan(source, one.also)}" if one.also else ""
        out[name] = (WordReading("kind", name, one.label, class_=one.class_, platforms=one.platforms, kind=one.kind,
                                 named_kinds=one.also),
                     f"{name!r} is what NG calls {one.said()}, not the name of an object: count or list them with "
                     f"list_objects, scope {reads_said(one.scope_words())}.{plan}")
    return out


#: The summary key of what the words of a name nothing wears name in NG's own names (search_objects).
WORDS_READ_AS = "words_read_as"


def _label_holds(words: Sequence[str], label: str) -> bool:
    own = words_of(label)
    return bool(words) and all(any(same_word(word, one) for one in own) for word in words)


def _platforms_worded(meta: NgMetadata, words: Sequence[str]) -> list[str]:
    """The platforms whose NG name holds the words whole and in a row ('Dell' of Dell iDRAC), or whose key they
    spell."""
    return [platform for platform, info in sorted(meta.platforms.items())
            if positions(words_of(info.name), tuple(words)) or spelled_alike(" ".join(words), platform)]


def _name_words_read(tctx: ToolCtx, meta: NgMetadata | None, query: str) -> list[dict[str, Any]]:
    """What the person's words that no object wears name in NG's own names, read at run time: a platform's words
    followed by words of the label of one of its kinds ('commvault pool': Commvault's Storage Pool), else the
    platforms whose NG name holds them ('Dell'), else the kinds whose NG key or label they spell, or - when none does -
    whose label holds each of them. Empty without a sentence that says them, or without NG's metadata."""
    said = words_of(query)
    if meta is None or not said or not tctx.sentence or not _run_said(tctx, query):
        return []
    out: dict[tuple[str, str | None], dict[str, Any]] = {}

    def take(platform: str, kind: str | None = None, label: str | None = None) -> None:
        if kind is None or not ng_bookkeeping(platform, kind):
            out.setdefault((platform, kind), {"read_as": "kind" if kind else "platform", "platform": platform,
                                              **({"kind": kind} if kind else {}),
                                              "label": label or meta.name_of(platform)})

    try:
        for cut in range(len(said) - 1, 0, -1):
            for platform in _platforms_worded(meta, said[:cut]):
                for row in meta.kinds_of(platform):
                    rest = said[cut:]
                    if _label_holds(rest, row["label"]) or _spelled_whole(tctx, " ".join(rest), row["kind"]):
                        take(platform, row["kind"], row["label"])
        if not out:
            for platform in _platforms_worded(meta, said):
                take(platform)
        if not out:
            rows = [(platform, row) for platform in meta.all_kinds() for row in meta.kinds_of(platform)]
            for platform, row in rows:
                if _spelled_whole(tctx, query, row["kind"]) or _spelled_whole(tctx, query, row["label"]):
                    take(platform, row["kind"], row["label"])
            for platform, row in rows if not out else ():
                if _label_holds(said, row["label"]):
                    take(platform, row["kind"], row["label"])
    except (NgError, Refusal, _CachedOnly.NotCached):
        return []
    return list(out.values())[:MAX_KINDS_LIKE]


def _with_objects(ng: NgClient, meta: NgMetadata, readings: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Each reading with the number of objects NG lists of it; one NG cannot count is left without a number."""
    for one in readings:
        subject = {"hw_type": one["platform"], **({"subsystem": one["kind"]} if one.get("kind") else {})}
        if meta.class_of(one["platform"]):
            subject["class"] = meta.class_of(one["platform"])
        try:
            one["objects"] = _count_of(_unwrap(ng.post(ITEMS_PATH, {"subject": subject, "count": True})))
        except (NgError, Refusal):
            continue
    return readings


def _words_said(meta: NgMetadata, readings: Sequence[dict[str, Any]]) -> str:
    kinds = [f"{one['label']} ({one['kind']}) of {meta.name_of(one['platform'])}" for one in readings
             if one.get("kind")]
    platforms = [one["label"] for one in readings if not one.get("kind")]
    return (f"the kind{'s' if len(kinds) > 1 else ''} {_and_listed(kinds)}" if kinds
            else f"the platform{'s' if len(platforms) > 1 else ''} {_and_listed(platforms)}")


def _words_read_empty(query: str, meta: NgMetadata, readings: Sequence[dict[str, Any]]) -> EmptyMeaning:
    said = f'"{" ".join(query.split())}"'
    return EmptyMeaning(statement=f"NG names no object {said}; {said} reads as {_words_said(meta, readings)}.",
                        does_not_mean=["no object of that platform or kind exists",
                                       "the person named an object NG does not know"])


def _words_read_note(query: str, meta: NgMetadata, readings: Sequence[dict[str, Any]]) -> str:
    held = [one for one in readings if one.get("objects")]
    scopes = "; ".join(reads_said({"platform": one["platform"], "kind": one.get("kind")}) for one in held or readings)
    return (f"{query!r} is no object's name: the words read as {_words_said(meta, readings)} in NG's own names. "
            f"Read those objects with list_objects (scope {scopes}) when they are what the question asks about; never "
            "say that NG has none of them because of this search.")


def _name_past_the_kind(checked: "CheckedScope | None", query: str) -> str | None:
    """The rest of a query that begins or ends with the word of the kind its scope asks ('drive 1.3' in a scope of
    Drives is the drive named '1.3'): NG's label of the kind against the model's query, never the person's sentence.
    None without a scope, or when the query is not the kind's word plus a name."""
    if checked is None or not checked.kind:
        return None
    parts = query.split()
    if len(parts) < 2:
        return None
    labels = {checked.kind, *(_kind_label(checked.meta, platform, checked.kind)
                              for platform in (checked.platforms or checked.covered))}
    kind_words = [words_of(label) for label in labels if label]

    def is_kind(said: list[str]) -> bool:
        words = words_of(" ".join(said))
        return bool(words) and any(len(words) == len(own) and all(same_word(a, b) for a, b in zip(words, own))
                                   for own in kind_words)

    for size in range(1, len(parts)):
        if is_kind(parts[:size]):
            return " ".join(parts[size:])
        if is_kind(parts[-size:]):
            return " ".join(parts[:-size])
    return None


@tool("search_objects")
@reads_ng
def search_objects(tctx: ToolCtx, store: RefStore, ng: NgClient, args: dict[str, Any]) -> ToolAnswer:
    query = _text(args["query"])
    if not query:
        raise Refusal("malformed_request", "query is a name or a part of one.")
    limit = int(args.get("limit", 10))
    scope = args.get("scope")
    name_op = _text(args.get("name_op")) or "eq"
    if name_op not in NAME_OPS:
        raise Refusal("malformed_request", f"name_op is one of {', '.join(NAME_OPS)}, not {name_op!r}.")
    if name_op in NAME_SET_OPS:
        return _names_matching(tctx, store, ng, args, query, name_op)
    if args.get("class") or args.get("platform"):
        raise Refusal("malformed_request", "class and platform narrow a set of names (name_op prefix, suffix or "
                                           "contains); a whole name is narrowed with scope.")
    checked = check_scope(tctx, store, ng, scope) if scope else None
    meta = checked.meta if checked is not None else None
    notes: list[str] = list(checked.notes) if checked is not None else []

    # the unfiltered search: what the words match anywhere decides how many were found and every status
    read = read_search(ng, {"search": query, "limit": SEARCH_READ})
    rest = None if read.hits else _name_past_the_kind(checked, query)
    if rest:
        # nothing wears the whole query, and its first or last word is the kind asked: the rest is the name
        again = read_search(ng, {"search": rest, "limit": SEARCH_READ})
        if again.hits:
            notes.append(f"No object wears the name {query!r}; the scope asks for the kind {checked.kind}, so its "
                         f"word was left out and the name {rest!r} was looked up.")
            query, read = rest, again
    # the names the user wrote pick the candidates: the searched words as written, or - when the sentence says them
    # only inside the whole name of some matches - those whole names, each counted on its own
    written = names_written(tctx, query, read.hits)
    # the person's words are read in READING_ORDER: a name they wrote that spells a class, a platform or a kind of
    # NG's vocabulary is read as that, and only the rest is looked up as a name
    readings = _vocabulary_of(tctx, meta, written, checked.platforms if checked is not None else ())
    if meta is None:
        # a word no object wears whole may be NG's own word for a platform, a class or a kind
        unworn = [name for name in written if _said(tctx, name)
                  and all(one.as_ == "measure" for one in readings.get(name, []))
                  and not any(_same_name(hit.name, name) for hit in read.hits)]
        meta = labels_source(tctx, ng) if unworn else None
        if meta is not None:
            readings.update(_vocabulary_of(tctx, meta, unworn))
            # 'VMS' is the kind 'VM' is: a kind word in the plural, on every platform whose kinds are held
            cached = metadata_in_cache(tctx)
            rest = [name for name in unworn if name not in readings and _plural_read(tctx, name)]
            if rest and cached is not None:
                readings.update(_vocabulary_of(tctx, meta, rest, _held_platforms(cached)))
    # a word the person wrote with a slip that the model mended ('Pstgresql' searched as 'PostgreSQL') is still their
    # word: read as NG's vocabulary before any object wearing it is taken for the technology
    unsaid = [name for name in written if name not in readings and not _said(tctx, name)]
    if unsaid and tctx.sentence:
        source = meta if meta is not None else labels_source(tctx, ng)
        if source is not None:
            readings.update(_mended_vocabulary(tctx, source, unsaid))
    # a measure word ('CPU') stays a name to look for: objects may wear it, and they are found as any name is; what
    # the word names as a measure is said beside them (summary.read_as), never in their place
    measure_words = {name: found for name, found in readings.items() if all(one.as_ == "measure" for one in found)}
    readings = {name: found for name, found in readings.items() if name not in measure_words}
    for name in measure_words:
        if not any(_same_name(hit.name, name) for hit in read.hits):
            notes.append(f"{name!r} names a measure and no object wears it as a name: its m_ ref comes from "
                         "capabilities (of one object, or of a whole kind with scope), never from a search.")
    scoped_said = _scoped_names(tctx, store, meta, ng, written, readings, read.hits)
    for name, (reading, _note) in scoped_said.items():
        readings[name] = [reading]
    if readings:
        wearing = {name: [hit for hit in read.hits if _same_name(hit.name, name)] for name in readings}
        notes += [scoped_said[name][1] if name in scoped_said else reading_note(name, found, wearing[name])
                  for name, found in readings.items()]
        written = [name for name in written if name not in readings]
        if not written:
            return _vocabulary_answer(query, readings, notes)
    by_name = [(name, [hit for hit in read.hits if _same_name(hit.name, name)]) for name in written]
    by_name = [(name, wearers) for name, wearers in by_name if wearers]
    from_sentence = [name for name, _wearers in by_name if not _same_name(name, query)]
    pool: list[tuple[Hit, str, list[str] | None, str]] = []
    # what was read above the wearers to place them goes with their refs
    places: dict[str, list[Parent]] = {}
    # a kind the person wrote right before a name says which of its wearers are candidates at all
    kind_kept: dict[str, set[str]] = {}
    kind_said: list[dict[str, Any]] = []
    left_out = 0
    missed_count = 0
    for name, wearers in by_name:
        said = kind_said_before(tctx, name, wearers)
        if said.narrowed:
            kind_kept[name] = {hit.kind for hit in said.kept}
            left_out += len(said.outside)
            kept_objects = count_objects(len(said.kept), view_owners(said.kept))
            outside = _counts(f"{hit.platform} {hit.kind}" for hit in said.outside)
            kind_said.append({"name": name, "word": said.word, "candidates": kept_objects,
                              "left_out": len(said.outside), "left_out_kinds": outside})
            notes.append(f"The person wrote {said.word!r} right before {name!r}: only the {kept_objects} object(s) "
                         f"of that kind wearing the name are candidates. {len(said.outside)} more wear the name as "
                         "another kind (" + ", ".join(f"{grain}: {count}" for grain, count in outside.items())
                         + ") and are not candidates for this sentence.")
            wearers = said.kept
        elif said.unlike:
            worn = _counts(f"{hit.platform} {hit.kind}" for hit in wearers)
            kind_said.append({"name": name, "word": said.word,
                              "candidates": count_objects(len(wearers), view_owners(wearers)), "left_out": 0,
                              "worn_by_other_kinds": worn})
            notes.append(f"The person wrote {said.word!r} right before {name!r}, but no object of that kind wears it; "
                         "it is worn by another kind (" + ", ".join(f"{grain}: {count}" for grain, count in worn.items())
                         + f"). Say that no {said.word} has this name and ask whether one of these is meant; never "
                         f"take one for a {said.word}.")
        missed: list[Hit] = []
        if read.whole:
            # what the search alone would settle is asked of NG's exact read of the name too
            statuses, missed = settle_name(tctx, ng, wearers, name, len(wearers), True, notes,
                                           beside=said.outside if said.narrowed else (),
                                           kinds=kind_kept.get(name), places=places)
        else:
            # a search read in part cannot tell alone that no unread match wears the name exactly: one exact read
            # of the name does (NG answers the one object, or all of them)
            statuses = decide_statuses(tctx, wearers, name, len(wearers), _all_wearers_read(ng, wearers, notes),
                                       ng=ng, places=places)
        if said.unlike:
            # a wearer of another kind than the one said is asked about, never taken on its own
            statuses = [("candidate", None)] * len(statuses)
        for hit, (status, words) in zip(wearers, statuses):
            if status == "determined" and name in from_sentence:
                # the whole name the user wrote is what set this object apart from the others the search matched
                words = list(dict.fromkeys([name, *(words or [])]))
            pool.append((hit, status, words, name))
        pool += [(hit, "candidate", None, name) for hit in missed]
        missed_count += len(missed)
    if not by_name:
        statuses = decide_statuses(tctx, read.hits, query, read.total, read.whole, ng=ng, places=places)
        pool = [(hit, status, words, query) for hit, (status, words) in zip(read.hits, statuses)]
    # nothing wears the name: maybe it was said with its device, else offer close names (never taken for it)
    split: Under | None = None
    near: list[Hit] = []
    near_whole = True
    words_read: list[dict[str, Any]] = []
    words_meta: NgMetadata | None = None
    explicit = False
    if not pool:
        if len(words_of(query)) > 1:
            split = name_under_container(tctx, ng, meta, query)
        if split is None:
            explicit = name_is_object(tctx, query)
            words_meta = meta if meta is not None or not _run_said(tctx, query) else labels_source(tctx, ng)
            words_read = _name_words_read(tctx, words_meta, query)
        if split is not None and split.matched:
            said_as = [split.containers[0].name, split.rest]
            statuses = decide_statuses(tctx, split.matched, query, len(split.matched), split.whole)
            pool = [(hit, status, list(dict.fromkeys([*said_as, *(words or [])])) if status == "determined" else words,
                     query) for hit, (status, words) in zip(split.matched, statuses)]
        elif split is not None and split.kinds:
            statuses = decide_statuses(tctx, split.containers, split.containers[0].name, len(split.containers),
                                       split.whole)
            pool = [(hit, status, words, hit.name) for hit, (status, words) in zip(split.containers, statuses)]
        elif split is None:
            near, near_whole = near_names(tctx, ng, query)
            # words naming a platform or kind that has objects are not offered close names of other things
            if near and words_read and words_meta is not None and not explicit and any(
                    one.get("objects") for one in _with_objects(ng, words_meta, words_read)):
                near, near_whole = [], True
    exact = bool(by_name)
    others = len(read.hits) - (len(pool) - missed_count) - left_out
    if readings:
        # the words read as vocabulary are not names, and neither are the objects that merely wear them
        others = max(0, others - sum(len(one) for one in wearing.values()))
    if from_sentence:
        one = len(from_sentence) == 1
        notes.append(f"The user's sentence names {', '.join(repr(name) for name in from_sentence)}, and the searched "
                     f"{query!r} is only a part of {'that name' if one else 'those names'}: the objects wearing "
                     f"{'it' if one else 'one of them'} whole are the candidates"
                     + (f"; {others} more objects have {query!r} only inside another name and are not."
                        if others else ".")
                     + " Search a name the way the user wrote it, whole."
                     + ("" if one else " Each of the names is counted on its own."))
    elif exact and others:
        notes.append(f"{others} more objects have {query!r} inside a longer name; they are not candidates for the "
                     "name as written.")
    if not read.whole:
        notes.append(f"NG counts {read.total} objects whose name contains {query!r}; {len(read.hits)} were read"
                     + (", so more objects may wear the name exactly." if exact else "."))
        if checked is not None:
            # the read part may miss objects of the scope: the scope's own search lists them (never the status)
            known = {hit.item_id for hit, _s, _w, _n in pool}
            for params in checked.search_filters():
                for hit in read_search(ng, {"search": query, "limit": SEARCH_READ, **params}).hits:
                    if hit.item_id in known:
                        continue
                    name = next((one for one, _wearers in by_name if _same_name(hit.name, one)), None)
                    if exact and name is None:
                        continue
                    if name in kind_kept and hit.kind not in kind_kept[name]:
                        continue  # another kind than the person wrote before the name
                    known.add(hit.item_id)
                    pool.append((hit, "candidate", None, name or query))
    # how many objects the words found: per name the user wrote, or everything the searched words matched
    counted: dict[str, int] = {}
    for name in dict.fromkeys(one[3] for one in pool):
        members = [hit for hit, _s, _w, one in pool if one == name]
        counted[name] = count_objects(len(members), view_owners(members))
    if not exact:
        counted[query] = max(counted.get(query, 0), count_objects(read.total, view_owners(read.hits)))
    found = sum(counted.values())

    # the listing: the model's scope narrows what is shown, never the status or the count
    listed = [one for one in pool if checked is None or checked.admits(one[0])]
    narrowed = None
    if checked is not None and len(listed) < len(pool):
        narrowed = Narrowed(by="scope", asked=len(pool), outside=len(pool) - len(listed))
        notes.append(f"The scope lists {len(listed)} of the {len(pool)} objects the words matched; "
                     "candidates_found and the status count all of them.")
        if not listed:
            where = _counts(f"{hit.platform}/{hit.kind}" for hit, _s, _w, _n in pool)
            # live 11 Oct: 'storage SIM - eseries' read as the kind storage missed the E-Series device of that name
            grains = list(dict.fromkeys((hit.platform, hit.kind) for hit, _s, _w, _n in pool))
            notes.append("None of them lies in the asked scope; they are on: "
                         + ", ".join(f"{grain} ({count})" for grain, count in where.items()) + ". If the person "
                         "meant the object of that name, search_objects with scope "
                         + " or ".join(f"{{platform: {platform}, kind: {kind}}}" for platform, kind in grains[:3])
                         + " holds it.")
    if len(listed) > limit:
        notes.append(f"{len(listed)} objects match; the first {limit} are listed (limit {limit}).")
    listed = listed[:limit]

    turn = _turn_seq(tctx)
    # NG's labels of what was found, read through the one gate; the person's words above were read without them
    labels = (meta if meta is not None else labels_source(tctx, ng)) if listed else meta
    refs: list[tuple[ObjectRef, Hit]] = []
    for hit, status, words, name in listed:
        origin = Origin(turn_seq=turn, how="named", phrase=_said(tctx, name), matched_words=words or None)
        refs.append((keep_object_ref(tctx, store, hit, status=status, candidates_found=counted[name], origin=origin,
                                     verified_by="search", meta=labels, containers=places.get(hit.item_id)), hit))

    measures: dict[str, list[SummaryMeasure]] = {}
    created: list[MeasureRef] = []
    if args.get("include_capabilities") and refs:
        if len(refs) <= MAX_CAPABILITY_CANDIDATES:
            for obj, _hit in refs:
                grain = grain_of(tctx, ng, obj)
                offer = measure_offer(tctx, store, ng, grain, kinds=("metric",), how="search",
                                      limit=MEASURES_PER_CANDIDATE,
                                      first_key=tctx.catalog.default_measure(grain.platform, grain.kind))
                measures[obj.ref] = [SummaryMeasure(ref=one.ref, label=one.label or one.key or one.ref, unit=one.unit,
                                                    unit_shortcut=printable_unit(one.unit, shortcut=one.shortcut))
                                     for one in offer.refs]
                created += offer.created
            notes.append(f"Each candidate carries the first {MEASURES_PER_CANDIDATE} metrics NG lists for its grain; "
                         "capabilities offers all of them.")
        else:
            notes.append(f"Measures are attached only when at most {MAX_CAPABILITY_CANDIDATES} candidates come back; "
                         f"{len(refs)} did. Ask capabilities for the one meant.")

    # a view listed beside its object is said to be that object, so the model never asks which of the two is meant
    views: set[str] = set()
    for index, owner in enumerate(view_owners([hit for _obj, hit in refs])):
        if owner != index:
            view, obj = refs[index][0], refs[owner][0]
            views.add(view.ref)
            under = f" under {view.parent.name}" if view.parent else ""
            notes.append(f"{view.ref} ({view.platform} {view.kind}{under}) is the second view NG keeps of {obj.ref} "
                         f"({obj.platform} {obj.kind}): one object, not two candidates. Either ref may be read; "
                         f"{view.ref} carries the measures of the {view.kind} grain.")
    # one match listed under another of the same name is two objects, however close: only NG's proof folds a view
    linked: list[list[str]] = []
    for child, parent in linked_not_same([hit for _obj, hit in refs]):
        low, high = refs[child][0], refs[parent][0]
        linked.append([low.ref, high.ref])
        note = (f"{low.ref} ({low.platform} {low.kind}) is listed by NG under {high.ref} ({high.platform} "
                f"{high.kind}) of the same name. That link says where {low.ref} sits, not that the two are one "
                "object: nothing NG answered proves them the same, so they stay two objects")
        if low.status == high.status == "candidate":
            note += ", and which one is meant is the person's choice, each named by its own kind and place"
        notes.append(note + ".")

    groups: dict[str, list[str]] = {}
    spelled: dict[str, str] = {}
    for obj, _hit in refs:
        if obj.ref in views:
            continue  # the same object again, not a second object wearing the name
        key = " ".join(obj.name.casefold().split())
        groups.setdefault(key, []).append(obj.ref)
        spelled.setdefault(key, obj.name)
    same_name_groups = [{"name": spelled[key], "refs": group} for key, group in groups.items() if len(group) > 1]

    summaries = [summary_of(obj, hit, labels, measures.get(obj.ref)) for obj, hit in refs]
    matched = ("the whole name the user's sentence says" if from_sentence else "exact name" if exact
               else "name contains the query")
    summary: dict[str, Any] = {"query": query, "candidates_found": found if pool else 0, "listed": len(summaries),
                               "matched": matched, "order": SEARCH_ORDER}
    discovery_scope = dict(checked.as_read(scope)) if checked is not None and not listed else None
    if discovery_scope is not None:
        summary["scope_name_miss"] = {"scope": discovery_scope, "name_query": query,
                                      "stored_properties_unchecked": True}
        notes.append("No name match is shown in the requested scope. " + NAME_PROPERTY_DISCOVERY)
    if from_sentence:
        summary["names_written"] = from_sentence
    if kind_said:
        summary["kind_said"] = kind_said
    if readings or measure_words:
        summary["read_as"] = [one.to_json() for said in (*readings.values(), *measure_words.values())
                              for one in said]
    if linked:
        summary["linked_not_same"] = linked
    if split is not None:
        summary["under"] = split.to_json()
        notes.append(_under_note(query, split, refs))
        if split.matched:
            summary["matched"] = UNDER_MATCHED
        elif split.kinds:
            summary["matched"] = "the object named with a kind of what is under it"
    near_refs: list[tuple[ObjectRef, Hit]] = []
    if near:
        labels = labels if labels is not None else labels_source(tctx, ng)
        near_refs = _keep_near(tctx, store, query, near, labels)
        summary["near_names"] = _near_said(near_refs)
    empty = empty_meaning("search_objects") if not pool else None
    if empty is not None:
        if explicit or (split is not None and name_is_object(tctx, query)):
            summary["name_is_object"] = True
        connection = _named_connection(tctx, ng, query, summary, notes)
        if words_read and words_meta is not None:
            summary[WORDS_READ_AS] = words_read
            notes.append(_words_read_note(query, words_meta, words_read))
        empty = connection or (_words_read_empty(query, words_meta, words_read) if words_read and words_meta
                               else empty)
    result_ref = None
    if empty is not None:
        # the name matched nothing anywhere (the scope never narrows this search), which may be the answer itself
        result_ref = keep_empty_answer(tctx, store, tool_name="search_objects", args=args, empty=empty,
                                       subject=Subject(scope=scope or None), complete=read.whole,
                                       summary={**summary, **rows_are("object")}, columns=LISTING_COLUMNS)
        if near_refs:
            notes.append(_near_note(query, [obj for obj, _hit in near_refs], result_ref, near_whole))
    elif refs:
        # what the words found is a result like any listing: an answer that they exist, or a table of them, rests on
        # it; whole only when every object the words matched is a row of it
        result_ref = keep_found(tctx, store, tool_name="search_objects", args=args, found=refs, count=found,
                                complete=read.whole and narrowed is None and len(listed) == len(pool),
                                summary=summary, meta=labels)
    near_summaries = [summary_of(obj, hit, labels) for obj, hit in near_refs]
    return ToolAnswer(
        tool="search_objects",
        refs_out=RefsOut(object_refs=summaries + near_summaries, measure_refs=[_measure_out(one) for one in created],
                         result_ref=result_ref),
        summary=summary, narrowed=narrowed, also_platforms=checked.also if checked is not None else [],
        empty=empty,
        extras={"candidates": [one.to_json() for one in summaries], "same_name_groups": same_name_groups,
                **({"next_reads": _name_property_reads(discovery_scope)} if discovery_scope is not None else {})},
        notes=notes)


def _named_connection(tctx: ToolCtx, ng: NgClient, name: str, summary: dict[str, Any],
                      notes: list[str]) -> EmptyMeaning | None:
    """A name no object wears may be a configured connection's own: said as what NG knows of that connection."""
    try:
        found = [one for one in read_connections(ng, name=name) if _same_name(one.name, name)]
    except NgError:
        notes.append("NG did not answer whether a configured connection has this name.")
        return None
    if not found:
        return None
    summary["connections"] = [{"name": one.name, "platform": one.platform, "enabled": one.enabled,
                               "objects": one.objects, "open_problems": len(one.problems)} for one in found]
    notes.append(f"No object wears {name!r}, but NG has {len(found)} configured connection(s) of that name "
                 "(summary.connections); the empty answer's statement says what they are.")
    return named_but_no_object(name, found, tctx.call.timezone)


def _keep_near(tctx: ToolCtx, store: RefStore, query: str, near: Sequence[Hit],
               labels: NgMetadata | None) -> list[tuple[ObjectRef, Hit]]:
    """Close names are candidates even alone: the person is asked, never answered for."""
    origin = Origin(turn_seq=_turn_seq(tctx), how="near_name", phrase=_said(tctx, query))
    return [(keep_object_ref(tctx, store, hit, status="candidate", candidates_found=len(near), origin=origin,
                             verified_by="search", meta=labels), hit) for hit in near]


def _near_said(near: Sequence[tuple[ObjectRef, Hit]]) -> list[dict[str, Any]]:
    return [{"ref": obj.ref, "name": obj.name, "platform": obj.platform, "kind": obj.kind,
             "parent": obj.parent.name if obj.parent else hit.parent_name} for obj, hit in near]


def _near_note(query: str, near: Sequence[ObjectRef], result_ref: str | None, whole: bool) -> str:
    named = ", ".join(f"{obj.ref} ({obj.name})" for obj in near)
    which = "This object has a name" if len(near) == 1 else "These objects have names"
    return (f"No object is named {query!r}. {which} close to it: {named}. None of them is {query!r}, and nothing "
            f"was read about them: draft an absence over {result_ref} (the answer then asks the person whether one "
            f"of them is meant) and never read or answer about them as {query!r}."
            + ("" if whole else " Not every close name could be read, so more may exist."))


def _under_note(query: str, under: Under, refs: Sequence[tuple[ObjectRef, Hit]]) -> str:
    container = under.containers[0].name
    if under.matched:
        return (f"No object is named {query!r} whole: the words name {container!r} and, under it, {under.rest!r}. "
                "The objects found are the ones under it that the rest names; which one is meant is decided as for "
                "any name.")
    if under.kinds:
        held = ", ".join(obj.ref for obj, _hit in refs)
        return (f"{under.rest!r} names the kind ({', '.join(under.kinds)}) of the objects under {container!r}: list "
                f"them with list_objects, container_ref {held or 'the ref of ' + repr(container)} and that kind.")
    return (f"NG lists {container!r} with objects under it, but none of them is named {under.rest!r}; no other name "
            "was looked for.")


# ----------------------------------------------------------------------------- find_by_address

def _is_address(text: str) -> bool:
    try:
        ipaddress.ip_address(text)
    except ValueError:
        return False
    return True


def _is_address_start(text: str) -> bool:
    """The beginning of an address: one to three whole IPv4 parts (10.22, 10.22.111, with or without the last
    dot), or hex groups with a colon for IPv6."""
    if ":" in text:
        return all(ch in "0123456789abcdefABCDEF:" for ch in text)
    parts = text[:-1].split(".") if text.endswith(".") else text.split(".")
    if not 1 <= len(parts) <= 3:
        return False
    for part in parts:
        if not part or not all(ch in "0123456789" for ch in part) or int(part) > 255:
            return False
    # a lone number is as likely a piece from the middle of an address as its start
    return len(parts) > 1 or text.endswith(".")


def operator_from_shape(value: str, ip_from: str, ip_to: str, cidr: str) -> tuple[str, str]:
    """The search a value asks for by its shape alone, and the reason in words."""
    if cidr or "/" in value:
        return "subnet", "a network with a slash is a subnet search"
    if ip_from and ip_to:
        return "range", "two bounds are a range search"
    left, dash, right = value.partition("-")
    if dash and _is_address(left.strip()) and _is_address(right.strip()):
        return "range", "two addresses joined by a dash are a range search"
    if _is_address(value):
        return "eq", "a full address is an exact match"
    if _is_address_start(value):
        return "prefix", "the beginning of an address is a prefix search"
    return "contains", "the value is neither a full address nor its beginning, so it is matched anywhere"


#: The address operators that match a set of addresses: their answer is the set of objects found, never a choice
#: between them. Only eq asks for one address, so only several matches of eq are candidates of one question.
SET_OPERATORS = frozenset({"prefix", "suffix", "contains", "range", "subnet"})


_IDENTIFIER_SOURCES = {
    "wwn": "NG's storage mappings (port or host configuration WWPNs are not searched)",
    "mac": "NG's non-storage interface records",
    "volid": "NG's volume lun_id property records",
}


def _identifier_value(field: str, value: str) -> str:
    """The hexadecimal substring NG can search, without SQL wildcards or ambiguous punctuation."""
    compact = "".join(ch for ch in value if ch not in ":-." and not ch.isspace()).lower()
    maximum = {"wwn": 16, "mac": 12, "volid": 100}[field]
    if not compact or len(compact) > maximum or any(ch not in "0123456789abcdef" for ch in compact):
        raise Refusal("malformed_request", f"{field.upper()} needs a hexadecimal identifier or substring "
                      "(optional colon, dash or dot separators), without wildcard characters.")
    return compact


def _hardware_shape(value: str) -> bool:
    """A complete hardware-style identifier needs its field; eight hex pairs can also be IPv6."""
    if len(value) in (12, 16) and all(ch in "0123456789abcdefABCDEF" for ch in value):
        return True
    for separator, width, counts in ((":", 2, (6, 8)), ("-", 2, (6, 8)), (".", 4, (3, 4))):
        parts = value.split(separator)
        if len(parts) in counts and all(len(one) == width and all(ch in "0123456789abcdefABCDEF" for ch in one)
                                       for one in parts):
            return True
    return False


def _whole_bounds(ip_from: str, ip_to: str) -> None:
    """A range is read only between two whole addresses: a part of one ('10.22') is never filled in to a whole one
    (10.22.0.0 or 10.22.255.255), which would answer for addresses nobody named."""
    parts = [one for one in (ip_from, ip_to) if not _is_address(one)]
    if not parts:
        return
    said = " and ".join(repr(one) for one in parts)
    raise Refusal("malformed_request", f"A range needs two whole addresses, such as 10.0.0.1-10.0.0.254; {said} "
                                       f"{'is' if len(parts) == 1 else 'are'} only part of an address, and a part is "
                                       "never filled in.",
                  detail={"ip_from": ip_from, "ip_to": ip_to, "not_whole": parts},
                  next_step="Ask the person for the whole first and last address, or read the beginning of an "
                            "address with operator prefix when that is what they said.", for_person=True)


@tool("find_by_address")
@reads_ng
def find_by_address(tctx: ToolCtx, store: RefStore, ng: NgClient, args: dict[str, Any]) -> ToolAnswer:
    """Objects by an address. eq finds the objects of one address: every one of them carries it, so all of them
    answer who has it, whatever their status - a status only decides whether a later read about one of them asks
    which one is meant. Every other operator matches a set of addresses and answers the set it found - a selection
    of the listed objects, never a question which one; a range is read between two whole addresses only."""
    value = _text(args["value"])
    looked_up = value
    field = args.get("field") or "ip"
    if not args.get("field") and _hardware_shape(value):
        raise Refusal("malformed_request", "Specify field ip, wwn, mac or volid for this identifier; its shape "
                      "alone does not establish which address family was requested.")
    ip_from, ip_to, cidr = (_text(args.get(key)) for key in ("ip_from", "ip_to", "cidr"))
    operator = _text(args.get("operator"))
    limit = int(args.get("limit", 10))
    notes: list[str] = []
    if field != "ip":
        if any((ip_from, ip_to, cidr)):
            raise Refusal("malformed_request", "IP bounds and cidr cannot be used with an identifier field.")
        if operator not in ("", "contains"):
            raise Refusal("unsupported", f"{field.upper()} supports contains only: NG searches a substring, "
                          "not an exact address, prefix, range or subnet.")
        value, operator = _identifier_value(field, value), "contains"
        args = {**args, "field": field, "value": value, "operator": operator}
        notes.append(f"This is a {field.upper()} substring search in {_IDENTIFIER_SOURCES[field]}; "
                     "it does not prove exact equality or that an unmatched identifier is unused.")
    if not operator:
        operator, why = operator_from_shape(value, ip_from, ip_to, cidr)
        notes.append(f"operator not sent; {operator} chosen because {why}.")
    elif operator == "contains" and _is_address(value):
        notes.append(f"contains also matches longer addresses than {value}; send operator eq for this one address "
                     "only.")
    if operator == "range" and not (ip_from and ip_to) and "-" in value:
        left, _dash, right = value.partition("-")
        ip_from, ip_to = left.strip(), right.strip()
    # a set is read whole as far as one search reads, so it can be counted and listed
    params: dict[str, Any] = {"ip_op": operator, "limit": max(limit, SEARCH_READ) if operator in SET_OPERATORS
                              else limit}
    if field != "ip":
        params = {field: value, "limit": max(limit, SEARCH_READ)}
    elif operator == "range":
        if not ip_from or not ip_to:
            raise Refusal("malformed_request", "A range needs ip_from and ip_to (or two addresses joined by a dash).")
        _whole_bounds(ip_from, ip_to)
        params.update(ip_from=ip_from, ip_to=ip_to, ip=ip_from)
    elif operator == "subnet":
        network = cidr or value
        params.update(ip_cidr=network, ip=network)
    else:
        params["ip"] = value
    if operator in SET_OPERATORS:
        # the same law as every set read: what the call names, else what the person's words name among what matched
        scoped = set_scope(tctx, store, ng, args, looked_up=looked_up)
        found = read_set(tctx, ng, params, scoped, looked_up=looked_up, tool="find_by_address")
        notes += scoped.notes
        beside, person, words_notes = said_of_set(found, "objects")
        notes += words_notes
        other = scoped.beside.get(SET_NOTE)
        beside.update({key: val for key, val in scoped.beside.items() if key != SET_NOTE})
        person += [other] if other else []
        if person:
            beside[SET_NOTE] = " ".join(person)
        note = None
        if not found.whole:
            note = (f"NG counts {found.total} objects with a matching address; the first {len(found.hits)} were "
                    "read. Narrow the address for the rest.")
        checked = scoped.checked
        empty = None
        if field != "ip":
            beside.update(address_field=field, address_value=value, address_operator="contains",
                          address_source=_IDENTIFIER_SOURCES[field])
            source_note = (f"{field.upper()} substring matches in {_IDENTIFIER_SOURCES[field]}; "
                           "exact equality is not checked.")
            beside[SET_NOTE] = " ".join(one for one in (beside.get(SET_NOTE), source_note) if one)
            if found.total == 0:
                empty = EmptyMeaning(statement=f"No object matching the requested {field.upper()} substring was "
                                     f"returned from {_IDENTIFIER_SOURCES[field]}.",
                                     does_not_mean=["the identifier is unused", "all configuration properties were searched"])
        return listing_answer(tctx, store, ng, tool_name="find_by_address", args=args, hits=found.hits,
                              total=found.total, complete=found.whole,
                              scope=checked.as_read(args["scope"]) if checked is not None else None,
                              empty_key="find_by_address", empty=empty, note=note, notes=notes, beside=beside or None,
                              meta=scoped.meta or found.meta, also=checked.also if checked is not None else None,
                              extras={"operator_used": operator, "field_used": field, "value_normalized": value,
                                      "count": found.total, "count_only": False})
    if args.get("scope") or args.get("class") or args.get("platform"):
        raise Refusal("malformed_request", "scope, class and platform narrow a set of addresses (operator prefix, "
                                           "suffix, contains, range or subnet); eq finds the objects of one address.")
    read = read_search(ng, params)
    statuses = decide_statuses(tctx, read.hits, value, read.total, read.whole)
    # a VM and the ESXi VM row of it share an address: one object, counted once
    found = count_objects(read.total, view_owners(read.hits))
    if not read.whole:
        notes.append(f"NG counts {read.total} matching objects and this call read {len(read.hits)} (limit {limit}); "
                     "narrow the address for the rest.")
    phrase = _said(tctx, value)
    turn = _turn_seq(tctx)
    summaries = []
    kept: list[tuple[ObjectRef, Hit]] = []
    labels = labels_source(tctx, ng) if read.hits else None
    for hit, (status, words) in zip(read.hits, statuses):
        origin = Origin(turn_seq=turn, how="address", phrase=phrase, matched_words=words or None)
        obj = keep_object_ref(tctx, store, hit, status=status, candidates_found=found, origin=origin,
                              verified_by="search", meta=labels)
        summaries.append(summary_of(obj, hit, labels))
        kept.append((obj, hit))
    summary: dict[str, Any] = {"value": value, "operator": operator, "candidates_found": found,
                               "listed": len(summaries)}
    if found > 1:
        # the status of a row reads as an answer to the model unless the summary says what it is for
        summary["every_row"] = (f"carries {value}: all {found} objects answer who has it; a status only says "
                                "whether a read of that one object must first ask which one is meant")
        # live 11 Oct: "which vm or server has ip ..." was answered with a question between its five carriers
        notes.append(f"When the person asked which objects have {value}, these {found} are the answer: draft one "
                     "count over this result, which shows them all. Ask which one is meant only before reading "
                     "something of one of them.")
    empty = empty_meaning("find_by_address") if read.total == 0 else None
    result_ref = None
    if empty is not None:
        result_ref = keep_empty_answer(tctx, store, tool_name="find_by_address", args=args, empty=empty,
                                       subject=Subject(), summary={**summary, **rows_are("object")},
                                       columns=LISTING_COLUMNS)
    else:
        # the objects of the one address are kept as this read's result, with the address each matched; which of
        # them is meant stays their own status
        result_ref = keep_found(tctx, store, tool_name="find_by_address", args=args, found=kept, count=found,
                                complete=read.whole, summary=summary, meta=labels)
    return ToolAnswer(
        tool="find_by_address", refs_out=RefsOut(object_refs=summaries, result_ref=result_ref), summary=summary,
        empty=empty, extras={"candidates": [one.to_json() for one in summaries], "operator_used": operator},
        notes=notes)


# ----------------------------------------------------------------------------- list_objects

def _conditions(raw: Any) -> tuple[list[dict[str, Any]], list[Filter]]:
    """The conditions of a listing as NG's listing door takes them, and the filters the selection records."""
    sent: list[dict[str, Any]] = []
    filters: list[Filter] = []
    for one in raw or []:
        op = one["op"]
        if op not in _CONDITION_OPS:
            raise Refusal("unsupported", "A listing cannot match one condition against a list of values.",
                          next_step=f"op {op} has no listing form: send one condition with op eq per value, one call "
                                    "each.")
        value = one["value"]
        if isinstance(value, bool) or not isinstance(value, (str, int, float)):
            raise Refusal("malformed_request", f"The value of condition {one['key']!r} is a text or a number.")
        door: dict[str, Any] = {"key": one["key"], "op": _CONDITION_OPS[op], "value": value}
        if one.get("unit"):
            door["unit"] = one["unit"]
        if one.get("axis"):
            door["axis"] = one["axis"]
        sent.append(door)
        filters.append(Filter(axis=one.get("axis"), key=one["key"], op=op, value=value, unit=one.get("unit"),
                              source="user"))
    return sent, filters


def _listed_then_aged(tctx: ToolCtx, store: RefStore, ng: NgClient, args: dict[str, Any]) -> ToolAnswer | None:
    """A listing with conditions on the age of a stored date: NG lists the members by the other conditions, then
    narrow_selection keeps those whose date passes, read by code on the turn's clock; None for any other listing."""
    aged = [one for one in args.get("conditions") or [] if one.get("op") in AGE_OPS]
    if not aged:
        return None
    from .sets import narrow_selection  # the set tools load after this module

    rest = [one for one in args["conditions"] if one.get("op") not in AGE_OPS]
    listing = {key: value for key, value in args.items() if key not in ("conditions", "count_only")}
    listed = list_objects(tctx, store, ng, {**listing, **({"conditions": rest} if rest else {})})
    held = listed.refs_out.selection_ref
    if held and store.get_selection(tctx.call, held).item_ids:
        listed = narrow_selection(tctx, store, ng, {"selection_ref": held, "conditions": aged})
        listed.tool = "list_objects"
    # with nothing listed, nothing has an age to judge: the listing itself is the answer
    listed.extras = {**listed.extras, "count": int(listed.extras.get("kept", listed.extras.get("count")) or 0),
                     "count_only": bool(args.get("count_only"))}
    return listed


def _items_call(ng: NgClient, body: dict[str, Any], names: list[str], ids: list[str]) -> Any:
    try:
        return _unwrap(ng.post(ITEMS_PATH, body))
    except NgError as exc:
        if exc.status == 409 and names:
            raise Refusal("ambiguous_subject", f"More than one object of this kind wears one of the names "
                                               f"{', '.join(names[:5])}.",
                          detail={"status": 409, "path": exc.path, "names": names[:50]},
                          next_step="search_objects lists them apart.") from exc
        # a listing is always narrowed to a kind: a name no object of it wears may still be worn by another object
        subject = body.get("subject") if isinstance(body.get("subject"), dict) else {}
        within = " ".join(str(subject[key]) for key in ("subsystem",) if subject.get(key)) or "object"
        platform = f" of {subject['hw_type']}" if subject.get("hw_type") else ""
        refused = exc.refusal(asked_ids=ids, asked_names=names, within=f"{within} object{platform}" if names else None)
        if names and ids and refused.code == "unknown_item" and isinstance(refused.detail, dict):
            # under a container, the listing without the names shows what it does hold
            refused.detail[PUT_RIGHT] = {"names": None}
        raise refused from exc


def _read_items(ng: NgClient, body: dict[str, Any], names: list[str], ids: list[str],
                room: int) -> tuple[list[dict[str, Any]], int, Any]:
    """Every row of one listing call, page by page, up to `room` rows; the rows, NG's count and its last answer."""
    rows: list[dict[str, Any]] = []
    page = 1
    while True:
        data = _items_call(ng, {**body, "page": page, "limit": ITEMS_PAGE}, names, ids)
        count = _count_of(data)
        got = _dict_rows(data)
        rows.extend(got)
        if not got or len(rows) >= count or len(rows) >= room:
            return rows[:room], count, data
        page += 1


def _named_statuses(tctx: ToolCtx, ng: NgClient, names: Sequence[str], hits: Sequence[Hit],
                    notes: list[str] | None = None) -> dict[str, tuple[str, int, list[str] | None, str]]:
    """For listed objects wearing one of `names`: the status and the count each name earns on the unfiltered
    search, exactly as search_objects would give them - the model's scope around the listing decides nothing. A
    listed object the search did not read is one more object wearing the name, and a candidate. So is every object
    wearing a name the model shortened: when the user's sentence says the name only inside the whole name of other
    matches ('SIM' inside 'SIM - vmware'), the objects wearing the short name are not the ones the user wrote."""
    out: dict[str, tuple[str, int, list[str] | None, str]] = {}
    for name in names:
        wearing = [hit for hit in hits if _same_name(hit.name, name)]
        if not wearing:
            continue
        for hit, status, found, words in _name_wearers(tctx, ng, name, wearing, notes):
            out[hit.item_id] = (status, found, words, name)
    return out


def _name_wearers(tctx: ToolCtx, ng: NgClient, name: str, wearing: Sequence[Hit],
                  notes: list[str] | None) -> list[tuple[Hit, str, int, list[str] | None]]:
    """Every object known to wear `name` - by the unfiltered search, by NG's exact read of the name, or as one of the
    caller's own rows (`wearing`) - each with the status and the count the name earns, as search_objects gives them."""
    read = read_search(ng, {"search": name, "limit": SEARCH_READ})
    exact = [hit for hit in read.hits if _same_name(hit.name, name)]
    unread = [hit for hit in wearing if hit.item_id not in {one.item_id for one in exact}]
    written = names_written(tctx, name, read.hits)
    shortened = [one for one in written if not _same_name(one, name)]
    if shortened and notes is not None:
        notes.append(f"The user's sentence names {', '.join(repr(one) for one in shortened)}, not {name!r}: the "
                     f"objects listed as {name!r} are not the name the user wrote, so their refs stay candidates. "
                     "List or search a name the way the user wrote it, whole.")
    missed: list[Hit] = []
    if shortened:
        statuses: list[tuple[str, list[str] | None]] = [("candidate", None)] * len(exact)
    elif read.whole or unread:
        # an object the search missed could wear the user's narrowing words too, so nothing is singled out then
        statuses, missed = settle_name(tctx, ng, exact, name, len(exact) + len(unread), read.whole and not unread,
                                       notes)
    else:
        # a search read in part: one exact read of the name tells whether an unread match wears it
        whole = _all_wearers_read(ng, exact, notes if notes is not None else [])
        statuses = decide_statuses(tctx, exact, name, len(exact), whole)
    others = unread + [hit for hit in missed if hit.item_id not in {one.item_id for one in unread}]
    found = count_objects(len(exact) + len(others), view_owners(exact + others))
    return ([(hit, status, found, words) for hit, (status, words) in zip(exact, statuses)]
            + [(hit, "candidate", found, None) for hit in others])


def _hit_of_ref(obj: ObjectRef) -> Hit:
    """The object a held ref names, as a row of NG would."""
    parent = obj.parent
    return Hit(item_id=obj.item_id, name=obj.name, platform=obj.platform, kind=obj.kind, class_=obj.class_,
               parent_id=parent.item_id if parent else None, parent_name=parent.name if parent else None,
               parent_kind=parent.kind if parent else None)


#: What the assistant is told when a ref it read turns out to be one of several objects wearing the name written.
NAME_CHOICE_NEXT_STEP = ("Ask which one is meant: compose_answer with a question (why ambiguous_object) whose options "
                         "are these refs, and read only the ref the person picks.")


def named_now(tctx: ToolCtx, store: RefStore, ng: NgClient | None, objects: Sequence[ObjectRef], *,
              refuse: bool = True) -> list[ObjectRef]:
    """The refs a read is about, where a ref a listing made that the person's sentence now names by its name takes
    the status that name earns, as search_objects gives it. A row proves which object it is, never that no other
    object wears its name: when several do and the sentence does not single one out, all of them become candidates
    of one question, and (with `refuse`) nothing is read about any of them. A read about every object wearing the
    name chooses none of them, so it changes nothing."""
    if ng is None or not tctx.sentence:
        return list(objects)
    listed = [obj for obj in objects if obj.status == "determined" and obj.origin.how == "listed" and obj.name]
    held = {obj.item_id: obj for obj in [*store.list_object_refs(tctx.call), *listed] if obj.name}
    kind_words = _names_of_their_kind(metadata_in_cache(tctx), [(obj.name, obj.platform, obj.kind)
                                                                for obj in held.values()])
    said = [name for name in matched_words(tctx.sentence, [obj.name for obj in listed])
            if " ".join(name.casefold().split()) not in kind_words]
    if not said:
        return list(objects)
    asked = {obj.item_id for obj in objects}
    meta = metadata_in_cache(tctx)
    turn = _turn_seq(tctx)
    renewed: dict[str, ObjectRef] = {}
    waiting: list[ObjectRef] = []
    group: list[str] = []
    for name in said:
        wearing = [_hit_of_ref(obj) for obj in listed if _same_name(obj.name, name)]
        found = _name_wearers(tctx, ng, name, wearing, None)
        if {hit.item_id for hit, *_rest in found} <= asked:
            continue
        kept: list[ObjectRef] = []
        for hit, status, count, words in found:
            origin = Origin(turn_seq=turn, how="named", phrase=_said(tctx, name),
                            matched_words=words if status == "determined" and words else None)
            kept.append(keep_object_ref(tctx, store, hit, status=status, candidates_found=count, origin=origin,
                                        verified_by="search", meta=meta))
            renewed[hit.item_id] = kept[-1]
        unsure = [obj for obj in kept if obj.item_id in asked and obj.status == "candidate"]
        if unsure:
            waiting += unsure
            group += [obj.ref for obj in kept if obj.status == "candidate"]
    if waiting and refuse:
        names = list(dict.fromkeys(obj.name for obj in waiting))
        said_to = (waiting_said(waiting, "nothing was read about {them}")
                   if any(obj.candidates_found > 1 for obj in waiting)
                   else f"It is not known that {names[0]} is the only object of that name (NG matched more objects "
                        "than were read), so nothing was read about it.")
        raise Refusal("ambiguous_subject", said_to, detail={"object_refs": list(dict.fromkeys(group))},
                      next_step=NAME_CHOICE_NEXT_STEP, for_person=True)
    return [renewed.get(obj.item_id, obj) for obj in objects]


#: NG's configuration door: the values of a property for the objects of a scope, typed.
CONFIGURATION_PATH = "exporter/configuration"


@dataclass
class _NothingPassed:
    """What a listing whose conditions kept nothing learnt by reading the values of their keys for the scope: how
    many objects were judged, how many failed, the conditions in words, and - for a word no object carries - which
    values they do carry, in the person's words. `members` is how many objects the scope holds without the
    conditions, when the listing read that: 0 says the set itself is empty, so no condition had anything to judge."""

    asked: int
    failed: int
    by: str
    not_carried: str | None
    members: int | None = None


def _members_without_conditions(ng: NgClient, subject: dict[str, Any]) -> tuple[list[str], bool]:
    """The ids of the objects a listing subject holds before any condition, and whether all of them were read."""
    names = [str(one) for one in subject.get("names") or []]
    container = subject.get("container") if isinstance(subject.get("container"), dict) else {}
    ids = [str(container["item_id"])] if container.get("item_id") else []
    rows, count, _data = _read_items(ng, {"subject": subject}, names, ids, MAX_SELECTION_ROWS)
    found = [str(row["item_id"]) for row in rows if isinstance(row, dict) and row.get("item_id")]
    return list(dict.fromkeys(found)), len(rows) >= count


def _nothing_passed(tctx: ToolCtx, ng: NgClient, subjects: list[dict[str, Any]], raw: Any,
                    notes: list[str], *, says_unknown_key: bool = False) -> _NothingPassed | None:
    """A listing whose conditions kept nothing ("power_state is running") has not yet said that no object passed:
    NG filters by the value as it records it. The values of the condition keys are read once for the set, and
    every object is judged by the same law as a narrowing (sets): when every object with a value fails, "none
    passed" is the listing's result, said over the objects judged; a word no object carries is judged as asked, and
    the values the objects do carry are said beside it - never a refusal, never another word in its place.

    NG's configuration door names a set by its scope; a set under a container, or of named objects, it cannot name,
    so its members are listed once without the conditions and their values are read by their ids - the same
    judgement for every listing. A set that holds no object at all before any condition is judged too: nothing was
    there to pass, and the answer says that the set is empty (members 0), which is the absence of the set and not of
    what passed. When the values cannot be read, the answer says the conditions were not checked."""
    from .sets import (OP_SAID, _passes, _values_said, _values_seen,  # the set tools load after this module
                       not_carried_sentence, refuse_a_word_written_otherwise, unrecorded_words)

    conds = [one for one in raw or [] if isinstance(one, dict) and one.get("key")
             and one.get("axis") in (None, "property")]
    if not conds or len(conds) != len([one for one in raw or [] if isinstance(one, dict)]):
        return None
    keys = list(dict.fromkeys(str(cond["key"]) for cond in conds))
    rows: list[dict[str, Any]] = []
    members = 0
    try:
        for subject in subjects:
            if "container" in subject or "names" in subject:
                ids, whole = _members_without_conditions(ng, subject)
                if not whole:
                    notes.append("Whether any object passes these conditions was not checked beyond NG's own "
                                 "listing: the set holds more objects than one listing reads.")
                    return None
                members += len(ids)
                if ids:
                    data = _unwrap(ng.post(CONFIGURATION_PATH, {"uuids": ids, "typed": True, "properties": keys}))
                    rows += _dict_rows(data)
                continue
            data = _unwrap(ng.post(CONFIGURATION_PATH, {"subject": subject, "typed": True, "properties": keys}))
            got = _dict_rows(data)
            if not got:
                # no object answered by the scope: counted without the conditions, it is either an empty set or
                # values that could not be read
                members += _count_of(_items_call(ng, {"subject": subject, "count": True}, [], []))
            else:
                members += len(got)
            rows += got
    except NgError:
        notes.append("The values NG records for the condition keys could not be read, so whether no object passes "
                     "was not checked beyond NG's own listing.")
        return None
    if not rows and members:
        notes.append("NG answered no values of the condition keys for the objects of this set, so whether no object "
                     "passes was not checked beyond NG's own listing.")
        return None
    if fix_config_rows(tctx, rows, keys) is not None:
        return None
    labels: dict[str, str] = {}
    for row in rows:
        config = row.get("configuration") if isinstance(row.get("configuration"), dict) else {}
        for key in keys:
            typed = config.get(key)
            if key not in labels and isinstance(typed, dict) and _text(typed.get("label")):
                labels[key] = _text(typed.get("label"))
    failed = 0
    for row in rows:
        config = row.get("configuration") if isinstance(row.get("configuration"), dict) else {}
        verdicts = [_passes(cond, config.get(cond["key"])) for cond in conds]
        if all(verdict is True for verdict in verdicts):
            # NG kept nothing, yet the values say an object passes: the two reads disagree, and nothing is said
            notes.append("NG's listing kept no object, but the values read afterwards let one pass; the two reads "
                         "disagree, so it is not said that none passed.")
            return None
        if any(verdict is False for verdict in verdicts):
            failed += 1
    parts, sentences = [], []
    for cond in conds:
        label = labels.get(cond["key"]) or str(cond["key"]).replace("_", " ")
        value = cond["value"]
        parts.append(f"{label} {OP_SAID.get(cond['op'], cond['op'])} {value}"
                     f"{' ' + cond['unit'] if cond.get('unit') else ''}")
        values = [((row.get("configuration") or {}) if isinstance(row.get("configuration"), dict) else {}).get(
            cond["key"]) for row in rows]
        values = [one for one in values if one is not None]
        unseen = unrecorded_words(cond, values) if values else None
        if unseen:
            # the word as NG writes it is the call put right, not a "none passed"
            refuse_a_word_written_otherwise(list(raw or []), cond, unseen, label, _values_seen(values), whose="object")
            sentences.append(not_carried_sentence(label, unseen, _values_seen(values), whose="object"))
    # after the word was put right: a state most objects keep under other keys is what NG keeps there, not "unchecked"
    elsewhere = _state_kept_elsewhere(tctx, ng, conds, rows, labels)
    if elsewhere is not None and elsewhere.most:
        key, seen = elsewhere.cond["key"], elsewhere.kept
        keep = sum(one["members"] for one in seen)
        one = keep == 1
        # what the objects that keep the key sent hold under it stays said beside the others' keys
        held = sentences or ([f"The {keep} object{'' if one else 's'} that keep{'s' if one else ''} "
                              f"{labels.get(key) or key.replace('_', ' ')} {'has' if one else 'have'} "
                              f"{_values_said(seen)}."] if seen else [])
        raise Refusal("malformed_request", " ".join([*held, elsewhere.said]),
                      detail={"conditions": conds, "values_recorded": seen[:50], STATE_KEPT_ELSEWHERE: elsewhere.held,
                              AT_ARGS: ["conditions"]}, next_step=KEPT_ELSEWHERE_STEP)
    if elsewhere is not None:
        notes.append(elsewhere.said)
    if says_unknown_key and rows and not any(
            key in (row.get("configuration") if isinstance(row.get("configuration"), dict) else {})
            for row in rows for key in keys):
        # NG answers every object with no cell of the keys (OracleVM keeps the OS as os_type): said by the caller
        raise Refusal("unknown_measure", f"NG keeps no {listed_names(keys, 'or')} for these objects.",
                      detail={KEY_NOT_KEPT: keys})
    return _NothingPassed(asked=len(rows), failed=failed, by="; ".join(parts),
                          not_carried=" ".join(sentences) or None, members=members)


#: What the model is told when most objects of a listing keep the state it asked under other keys.
KEPT_ELSEWHERE_STEP = ("Most objects keep no value under the key sent. values_recorded is what the objects that keep "
                       "it hold under it; state_kept_elsewhere is what NG keeps for the others, by key, with the "
                       "values it writes on each platform. When one of those keys holds what the person asked, list "
                       "the objects without this condition and narrow_selection over them with that key and the "
                       "person's word: the narrowing reads the word on each platform by the values NG writes there, "
                       "and an object that keeps no value under that key stays undecided. When none of them holds it, "
                       "send the condition again with the value of values_recorded that the person's own words name, "
                       "as NG writes it; when none does, none of the objects that keep the key sent passed, and the "
                       "others keep no such value: say that with the values there are.")
#: Detail of a listing refused for a state most of its objects keep under other keys: what NG keeps there for them.
STATE_KEPT_ELSEWHERE = "state_kept_elsewhere"
#: Detail of a platform's judgement whose objects NG answered with none of the condition keys.
KEY_NOT_KEPT = "key_not_kept"
#: How many of a kind's properties are named to the model beside a key NG does not read for it.
MAX_PROPERTIES_NAMED = 16
#: How many platform kinds, and values of each, a sentence of a state kept under other keys names.
MAX_ELSEWHERE_GRAINS = 6
MAX_ELSEWHERE_VALUES = 4


@dataclass
class _KeptElsewhere:
    """What NG keeps, under other state keys of their kinds, for the objects a word condition's key is missing on."""

    cond: dict[str, Any]
    said: str
    #: Those objects are most of the set: judged by the key sent, the listing would mostly say "not checked".
    most: bool
    held: list[dict[str, Any]]
    #: What the objects that keep the condition's key hold under it, counted as `_values_seen` counts them.
    kept: list[dict[str, Any]]


def _state_kept_elsewhere(tctx: ToolCtx, ng: NgClient, conds: list[dict[str, Any]], rows: list[dict[str, Any]],
                          labels: dict[str, str]) -> _KeptElsewhere | None:
    """A word condition on a key some objects of the set keep no value of, where the catalogue reads its word as a
    state their kinds keep under other keys: the values NG returns under those keys for those objects, counted as
    NG writes them. Facts for the model, which picks the key; None when NG returns nothing there."""
    from .sets import (WORD_OPS, _grain_said, _passes, _typed_parts,  # the set tools load after this module
                       _values_seen, state_words_of)

    def config_of(row: dict[str, Any]) -> dict[str, Any]:
        return row.get("configuration") if isinstance(row.get("configuration"), dict) else {}

    for cond in conds:
        if cond["op"] not in WORD_OPS:
            continue
        # an object another condition fails is out whatever it keeps: only the others are judged by this one
        open_ = [row for row in rows if not any(_passes(other, config_of(row).get(other["key"])) is False
                                                for other in conds if other is not cond)]
        lacking = [row for row in open_ if row.get("item_id")
                   and _typed_parts(config_of(row).get(cond["key"]))[0] in (None, "")]
        words = {grain: state_words_of(tctx.catalog, *grain)
                 for grain in {(str(row.get("hw_type") or ""), str(row.get("subsystem") or "")) for row in lacking}}
        every = [one for held in words.values() for one in held.values()]
        # the kinds' state keys whose state words read the word: never one key for the set, each kind its own
        candidates = {grain: [key for key, one in held.items()
                              if key != cond["key"] and one.read_as({**cond, "key": key}, every) is not None]
                      for grain, held in words.items()}
        keys = sorted({key for held in candidates.values() for key in held})
        if not keys:
            continue
        try:
            data = _unwrap(ng.post(CONFIGURATION_PATH, {"uuids": [str(row["item_id"]) for row in lacking][
                :MAX_SELECTION_ROWS], "typed": True, "properties": keys}))
        except NgError:
            continue
        counts: dict[tuple[str, str, str], dict[str, int]] = {}
        named: dict[tuple[str, str, str], str] = {}
        covered = 0
        for row in _dict_rows(data):
            grain = (str(row.get("hw_type") or ""), str(row.get("subsystem") or ""))
            kept = False
            for key in candidates.get(grain, []):
                typed = config_of(row).get(key)
                value = _text(_typed_parts(typed)[0])
                if value:
                    kept = True
                    values = counts.setdefault((key, *grain), {})
                    values[value] = values.get(value, 0) + 1
                    if isinstance(typed, dict) and _text(typed.get("label")):
                        named.setdefault((key, *grain), _text(typed.get("label")))
            covered += kept
        if not counts:
            continue
        meta = metadata_in_cache(tctx)
        label = labels.get(cond["key"]) or str(cond["key"]).replace("_", " ")
        # most objects first; of two keys of a kind holding alike (power_state, powerState) the one NG labels
        ordered = [(entry, dict(sorted(values.items(), key=lambda one: -one[1])[:MAX_ELSEWHERE_VALUES]))
                   for entry, values in sorted(counts.items(), key=lambda one: (-sum(one[1].values()),
                                                                                one[0] not in named))]

        def key_said(entry: tuple[str, str, str], values: dict[str, int]) -> str:
            # a label the condition's own key, or another key of the kind holding other values, shares names its key
            said = named.get(entry) or entry[0]
            clash = said.casefold() == label.casefold() or any(
                other[0] != entry[0] and other[1:] == entry[1:] and held != values
                and (named.get(other) or other[0]).casefold() == said.casefold() for other, held in ordered)
            return f"{said} ({entry[0]})" if clash and said != entry[0] else said

        # two keys of a kind holding alike (power_state, powerState) are said once
        alike: dict[tuple[Any, ...], str] = {}
        for entry, values in ordered:
            alike.setdefault((*entry[1:], *values.items()), f"{key_said(entry, values)} on "
                             f"{_grain_said(meta, entry[1], entry[2])}: "
                             + ", ".join(f"{value} ({count})" for value, count in values.items()))
        said = list(alike.values())
        more = len(said) - MAX_ELSEWHERE_GRAINS
        whom = (f"{covered} of the first {MAX_SELECTION_ROWS} of them" if len(lacking) > MAX_SELECTION_ROWS
                else "them" if covered == len(lacking) else f"{covered} of them")
        among = (f"the {len(open_)} objects" if len(open_) == len(rows)
                 else f"the {len(open_)} objects no other condition rules out")
        return _KeptElsewhere(
            cond=cond,
            said=(f"{len(lacking)} of {among} {'keeps' if len(lacking) == 1 else 'keep'} no {label}; NG keeps for "
                  f"{whom} " + "; ".join(said[:MAX_ELSEWHERE_GRAINS]) + (f"; and {more} more" if more > 0 else "")
                  + "."),
            most=len(lacking) * 2 > len(open_),
            held=[{"key": key, "platform": platform, "kind": kind, "values": values}
                  for (key, platform, kind), values in ordered[:2 * MAX_ELSEWHERE_GRAINS]],
            kept=_values_seen(config_of(row).get(cond["key"]) for row in open_))
    return None


def _none_passed_on(tctx: ToolCtx, ng: NgClient, meta: NgMetadata, base: dict[str, Any], platforms: Sequence[str],
                    raw: Any, notes: list[str]) -> str | None:
    """The platforms where a listing's conditions kept nothing while others kept objects, each judged alone and said
    with the values its objects carry; None when nothing can be said of them."""
    said: list[str] = []
    unkept: list[str] = []
    for platform in platforms[:MAX_OTHER_PLATFORMS]:
        name, own = meta.name_of(platform), []
        try:
            judged = _nothing_passed(tctx, ng, [{**base, "hw_type": platform}], raw, own, says_unknown_key=True)
        except Refusal as exc:
            detail = exc.detail if isinstance(exc.detail, dict) else {}
            if KEY_NOT_KEPT in detail:
                unkept.append(platform)
            elif exc.code == "unknown_scope_value" or STATE_KEPT_ELSEWHERE in detail:
                said.append(f"On {name}: {exc.message}")  # the word as NG writes it there, or the keys it keeps
            continue
        notes.extend(f"On {name}: {one}" for one in own)
        if judged is None or not judged.members:
            continue
        if judged.not_carried:
            said.append(f"On {name}: {judged.not_carried}")
        elif judged.asked and judged.failed == judged.asked:
            said.append(f'On {name}, none of the {judged.asked} objects matched "{judged.by}".')
        elif judged.failed:
            # the objects with no value to compare are no failing ones: said beside the ones that failed
            said.append(f'On {name}, none of the {judged.failed} objects compared matched "{judged.by}"; '
                        f"{judged.asked - judged.failed} more could not be compared.")
    if unkept:
        # live 11 Oct: OracleVM keeps the OS as os_type, which NG does not read as 'os': said, never left out
        said.append(_keys_not_kept(meta, base, unkept, raw, notes))
    rest = [meta.name_of(platform) for platform in platforms[MAX_OTHER_PLATFORMS:]]
    if rest:
        said.append(f"On {listed_names(rest)}, NG's listing kept none; whether any passes was not checked.")
    return " ".join(said) or None


def _keys_not_kept(meta: NgMetadata, base: dict[str, Any], platforms: list[str], raw: Any, notes: list[str]) -> str:
    """The platforms whose objects NG reads none of a listing's condition keys for, said once; the model is told the
    properties NG does list for them, so it reads the one meant under its own key."""
    keys = list(dict.fromkeys(str(one["key"]) for one in raw or [] if isinstance(one, dict) and one.get("key")))
    kind = str(base.get("subsystem") or "")
    for platform in platforms:
        try:
            listed = [f"{row.get('label') or key} ({key})" for row in meta.view.properties(platform, kind)
                      if (key := str(row.get("property_name") or row.get("key") or ""))]
        except (NgError, Refusal, _CachedOnly.NotCached, KeyError):
            listed = []
        if listed:
            notes.append(f"On {meta.name_of(platform)}: NG lists these properties for its {kind} objects: "
                         f"{', '.join(listed[:MAX_PROPERTIES_NAMED])}. When one of them holds what was asked, list "
                         f"them again with that key.")
    labels = {_kind_label_of(meta, platform, kind) or kind for platform in platforms} if kind else set()
    what = plural_of(labels.pop()) if len(labels) == 1 else "objects"
    return (f"NG keeps no {listed_names(keys, 'or')} for the {what} of "
            f"{listed_names([meta.name_of(one) for one in platforms])}, so they were not checked.")


def _refuse_a_not_no_object_meets(ng: NgClient, subjects: list[dict[str, Any]], raw: Any) -> None:
    """A listing whose 'not' condition names a word no object of the set carries ("toolsStatus is not running" where
    the values are guestToolsRunning and guestToolsNotRunning) would list every object as passing. The values of
    its key are read once for the set, as for a listing that kept nothing, and the call is refused with the values
    the objects do carry (sets.refuse_a_not_on_an_unheld_word); when the values can't be read, NG's listing
    stands."""
    from .sets import (NEGATED_OPS, _values_seen,  # the set tools load after this module
                       refuse_a_not_on_an_unheld_word, unrecorded_words)

    conds = [one for one in raw or [] if isinstance(one, dict) and one.get("key") and one.get("op") in NEGATED_OPS
             and one.get("axis") in (None, "property") and isinstance(one.get("value"), str)]
    if not conds:
        return
    keys = list(dict.fromkeys(str(cond["key"]) for cond in conds))
    rows: list[dict[str, Any]] = []
    try:
        for subject in subjects:
            if "container" in subject or "names" in subject:
                ids, whole = _members_without_conditions(ng, subject)
                if not whole:
                    return
                if ids:
                    rows += _dict_rows(_unwrap(ng.post(CONFIGURATION_PATH, {"uuids": ids, "typed": True,
                                                                            "properties": keys})))
                continue
            rows += _dict_rows(_unwrap(ng.post(CONFIGURATION_PATH, {"subject": subject, "typed": True,
                                                                    "properties": keys})))
    except NgError:
        return
    for cond in conds:
        values = [config.get(cond["key"]) for config in
                  (row.get("configuration") if isinstance(row.get("configuration"), dict) else {} for row in rows)]
        values = [one for one in values if one is not None]
        unseen = unrecorded_words(cond, values) if values else []
        if not unseen:
            continue
        label = next((_text(one.get("label")) for one in values if isinstance(one, dict) and _text(one.get("label"))),
                     None) or str(cond["key"]).replace("_", " ")
        refuse_a_not_on_an_unheld_word(cond, unseen, label, _values_seen(values), whose="object")


def _is_number_text(text: str) -> bool:
    try:
        float(text)
    except ValueError:
        return False
    return True


def kind_word_also_a_class(tctx: ToolCtx, checked: CheckedScope) -> tuple[str, list[WordReading]] | None:
    """The run of the person's words that names the listed kind when it names a class as well ('containers': the
    kind container and the class Container), with both readings; None when no such word was said, or when the
    scope sits under a container the person named (only the kind can lie there). Read by the one reader of the
    words that narrow a listing (said_otherwise)."""
    if not tctx.sentence or checked.container is not None:
        return None
    found = said_otherwise(tctx, checked.meta, kind=checked.kind, platforms=checked.platforms or checked.covered)
    if found is None:
        return None
    word, taken, others = found
    return word.written, [*others, *taken]


def _kind_label_said(checked: CheckedScope) -> str:
    platform = checked.platforms[0] if checked.platforms else None
    label = _kind_label_of(checked.meta, platform, checked.kind) if platform else None
    return label or checked.kind


def _words_of(text: str) -> set[str]:
    """The words of a key or label, lower case and without a plural s."""
    return {word[:-1] if len(word) > 3 and word.endswith("s") else word
            for word in "".join(one if one.isalnum() else " " for one in text.casefold()).split()}


def _read_and_skipped(ng: NgClient, checked: CheckedScope) -> str | None:
    """A kind read over a class or every platform: the platforms read and those of their classes the installation
    has devices on with no kind of that name (one whose name holds the word, a zfs_volume, may hold the same objects
    and is never named); None when there are none of the latter or NG cannot say."""
    meta, covered = checked.meta, checked.covered
    if checked.platforms or checked.container is not None or not covered:
        return None
    word = _words_of(checked.kind)
    try:
        classes = [checked.class_] if checked.class_ else sorted({one for one in map(meta.class_of, covered) if one})
        others = [platform for class_ in classes for platform, kinds in meta.all_kinds(class_=class_).items()
                  if kinds and platform not in covered and platform != NG_BOOKKEEPING_PLATFORM
                  and not any(word <= _words_of(one["kind"]) | _words_of(one["label"])
                              for one in meta.kinds_of(platform))]
        # only platforms the installation has devices on, never the rest of NG's catalogue
        present = {hit.platform for class_ in classes for hit in read_devices(ng, class_)} if others else set()
    except (NgError, Refusal, _CachedOnly.NotCached):
        return None
    read = [one for one in covered if one in present]
    skipped = [one for one in others if one in present]
    if not read or not skipped:
        return None
    # one platform's label ('Azure Virtual Machine') never names the kind the others lack: NG's key does
    labels = {_kind_label_of(meta, platform, checked.kind) or checked.kind for platform in read}
    label = labels.pop() if len(labels) == 1 else checked.kind
    one = len(skipped) == 1
    return (f"Read on {listed_names([meta.platform_label(one) or one for one in read])}; "
            f"{listed_names([meta.platform_label(one) or one for one in skipped])} {'has' if one else 'have'} no "
            f"{label} kind in XorMon, so {'it was' if one else 'they were'} not read.")


def _across_classes(checked: CheckedScope) -> Refusal | None:
    """A listing under a container of another class than its kind (VMs under a storage array) that found nothing:
    NG keeps no such objects there, which says nothing about which of them use the container. None otherwise."""
    container, meta = checked.container, checked.meta
    own = meta.class_of(container.platform) if container is not None else None
    classes = {meta.class_of(platform) for platform in (checked.platforms or checked.covered)} - {None}
    if container is None or not own or not classes or own in classes:
        return None
    label = _kind_label(meta, (checked.platforms or checked.covered)[0], checked.kind)
    # the container's platform labels other kinds the same: what was most likely meant is named at the platform,
    # never left to read as 'no Port objects there' (5 Oct: FortiSwitch labels kind physical Port, kind port is SAN's)
    same = [row["kind"] for row in meta.kinds_of(container.platform)
            if row["kind"] != checked.kind and row.get("label") and row["label"].casefold() == label.casefold()]
    told = (f" On {meta.name_of(container.platform)}, NG labels {label} the objects of kind "
            f"{' and '.join(repr(one) for one in same)}: list such a kind under {container.ref}." if same else "")
    return Refusal("unsupported",
                   f"NG does not keep objects of kind '{checked.kind}' ({label}) under {container.name}, which is a "
                   f"{meta.class_label(own) or own} object, so this list cannot show which of them use it.{told}",
                   detail={"container_ref": container.ref, "kind": checked.kind, "container_class": own},
                   next_step=f"What uses {container.ref} is read with relations from {container.ref} (children or "
                             f"parents, kind {checked.kind} where it has them) or with topology; when NG gives no such "
                             "relation, answer unavailable - never that none uses it.")


def _holds_nothing(ng: NgClient, subjects: list[dict[str, Any]], judged: "_NothingPassed | None") -> bool:
    """True when a listing under a container holds no object of its kind there even before its conditions (network-1161,
    5 Oct: kind port under a FortiSwitch, health not ok, said as 'none of the ports under FSW-DC1-01')."""
    if judged is not None and judged.members is not None:
        return judged.members == 0
    for subject in subjects:
        if "container" not in subject:
            return False
        ids, whole = _members_without_conditions(ng, subject)
        if ids or not whole:
            return False
    return bool(subjects)


#: The summary field of a narrowed listing that kept nothing over a kind that holds no object anywhere.
KIND_EMPTY_EVERYWHERE = "kind_empty_everywhere"
#: The summary field of a plain listing that kept nothing while kinds of its platform whose label has its word hold
#: objects: each such kind with NG's label and how many objects it holds.
KINDS_HOLDING_THE_WORD = "kinds_holding_the_word"


def _kinds_holding_the_word(tctx: ToolCtx, ng: NgClient,
                            checked: CheckedScope) -> tuple[list[dict[str, Any]], str] | None:
    """A plain listing of a kind that holds no object on its platform, while kinds of that platform whose label has
    the kind's word hold them (Veeam B&R: the empty Jobs kind beside VM Backup Job 10, Agent Backup Job 3, ...): the
    summary field and the note that name those kinds and how many each holds, so an empty listing is never said as
    "there are none" alone. One count per such kind; None when none of them holds an object."""
    meta = checked.meta
    platforms = checked.platforms or checked.covered
    if len(platforms) != 1 or checked.container is not None or ng_bookkeeping(platforms[0], checked.kind):
        return None
    platform = platforms[0]
    label = _kind_label(meta, platform, checked.kind)
    like = [row for row in _kinds_like(tctx, meta, label, {platform: meta.kind_keys(platform)}, label_words=True)
            if row["kind"] != checked.kind]
    held: list[dict[str, Any]] = []
    try:
        for row in like:
            count = _counted_platform_wide(ng, meta, platform, row["kind"])
            if count:
                held.append({"kind": row["kind"], "label": row["label"], "objects": count})
    except Refusal:
        return None
    if not held:
        return None
    listed = _and_listed([f"{one['label']} ({one['kind']}) {one['objects']}" for one in held])
    return held, (f"NG holds no {label} ({checked.kind}) objects on {meta.name_of(platform)}, but kinds there whose "
                  f"name has the word do: {listed}. List the ones the person means (one list_objects per kind) "
                  "before saying there are none.")



def _empty_everywhere(tctx: ToolCtx, ng: NgClient, checked: CheckedScope, narrowed_by: Sequence[str],
                      known: int | None = None) -> tuple[dict[str, Any], str] | None:
    """A listing narrowed by a container, conditions or names that kept nothing, over a kind that holds no object
    anywhere NG records it: the summary field and the note that say so, so the answer is never "none under <the
    container>" alone. One count (none when `known` is that count already); None when the kind holds objects."""
    platforms = checked.platforms or checked.covered
    one = platforms[0] if len(platforms) == 1 else None
    if not narrowed_by or any(ng_bookkeeping(platform, checked.kind) for platform in platforms):
        return None
    try:
        total = known if known is not None else _counted_platform_wide(ng, checked.meta, one, checked.kind,
                                                                        checked.class_)
    except Refusal:
        return None
    if total:
        return None
    meta = checked.meta
    label = _kind_label(meta, platforms[0], checked.kind) if platforms else checked.kind
    said: dict[str, Any] = {**({"platform": one, "platform_label": meta.name_of(one)} if one else {}),
                            "kind": checked.kind, "label": label}
    where = f" on {meta.name_of(one)}" if one else ""
    note = (f"NG holds no {label} ({checked.kind}) objects{where} anywhere in this installation, so the listing was "
            f"empty before its {_and_listed(list(narrowed_by))} narrowed it.")
    class_ = meta.class_of(one) if one else checked.class_
    if class_:
        like = [row for row in _kinds_like(tctx, meta, label, meta.all_kinds(class_=class_), label_words=True)
                if (row["platform"], row["kind"]) not in {(platform, checked.kind) for platform in platforms}]
        if like:
            note += (" Kinds of the same class whose label has the word: "
                     + ", ".join(f"{row['label']} ({row['kind']}) on {meta.name_of(row['platform'])}" for row in like)
                     + ".")
    return said, note


@dataclass(frozen=True)
class WholeName:
    """A name the question said that stands for more platforms and kinds than a listing's scope, and all of them."""

    word: ScopeWord
    grains: list[tuple[str, str]]

    def coverage(self) -> Coverage:
        return Coverage(platforms=[CoveragePlatform(platform=platform, kind=kind, status="covered")
                                   for platform, kind in self.grains])

    def note(self, meta: NgMetadata, count_only: bool) -> str:
        rows = " Its rows were read, so the count comes with its set." if count_only else ""
        return (f"The name {self.word.label} in the question stands for {name_readings_said(meta, self.word)}; this "
                f"one read took in every one of them as one set, so there is nothing else to read or combine for "
                f"the name.{rows}")


def whole_name(tctx: ToolCtx, store: RefStore, ng: NgClient, read: Sequence[tuple[str, str]],
               siblings: Iterable[AlsoPlatform]) -> WholeName | None:
    """The name the question said when a plain listing reads only part of what it stands for."""
    if not tctx.sentence or not read:
        return None
    kinds_read_for_names(tctx, ng)
    found = family_whole(read, AskedScope(tctx, store).ask, {one.platform for one in siblings})
    # a name of one kind is one scope, whose platforms the call itself names
    if found is None or len({kind for _platform, kind in found[1]}) < 2:
        return None
    return WholeName(*found)


@tool("list_objects")
@reads_ng
def list_objects(tctx: ToolCtx, store: RefStore, ng: NgClient, args: dict[str, Any]) -> ToolAnswer:
    aged = _listed_then_aged(tctx, store, ng, args)
    if aged is not None:
        return aged
    checked = check_scope(tctx, store, ng, args["scope"])
    # the result keeps the scope as it was read, so a later read of its set names it the way NG knows it
    scope = checked.as_read(args["scope"])
    args = {**args, "scope": scope}
    beside: dict[str, Any] = {}
    names = list(dict.fromkeys(_text(one) for one in args.get("names") or [] if _text(one)))
    conditions, filters = _conditions(args.get("conditions"))
    # a condition on a key the catalogue marks not to use is refused before NG filters by it
    banned = next((found for cond in args.get("conditions") or [] if isinstance(cond, dict)
                   for platform in checked.platforms or checked.covered
                   if (found := not_used(tctx, platform, checked.kind, cond.get("key"), "property")) is not None), None)
    if banned is not None:
        raise refusal_for(tctx, ng, banned, None)
    whole = None if names or conditions or checked.container is not None else whole_name(
        tctx, store, ng, [(platform, checked.kind) for platform in checked.platforms or checked.covered], checked.also)
    # the name's reading of the words is the answer's, so a class they also name is not said beside it
    double = kind_word_also_a_class(tctx, checked) if whole is None else None
    if double is not None:
        # the word names a class too: this listing is one reading of it, and the answer says so - never silently
        word, readings = double
        classes = [one for one in readings if one.as_ == "class"]
        beside["also_reads_as"] = [one.to_json() for one in classes]
        beside[SET_NOTE] = (f"The word {word!r} names both the class {classes[0].label} and the kind of object "
                            f"{_kind_label_said(checked)}; this answer is about the kind only.")
    asked_count = bool(args.get("count_only", False))
    # a set over several kinds is only one answer once its rows are read
    count_only = asked_count and whole is None
    base: dict[str, Any] = {"subsystem": checked.kind}
    if checked.class_:
        base["class"] = checked.class_
    ids: list[str] = []
    if checked.container is not None:
        base["container"] = {"item_id": checked.container.item_id}
        ids = [checked.container.item_id]
    if names:
        # names are resolved in one call; several platforms are then kept from its rows
        subjects = [{**base, "names": names, **({"hw_type": checked.platforms[0]} if len(checked.platforms) == 1
                                                 else {})}]
    elif whole is not None:
        own = set(checked.platforms or checked.covered)
        # the platform decides the class, so the name's other kinds are read by platform and kind alone
        subjects = [{**base, "hw_type": platform} if kind == checked.kind and platform in own
                    else {"subsystem": kind, "hw_type": platform} for platform, kind in whole.grains]
    else:
        subjects = [{**base, "hw_type": platform} for platform in checked.platforms] or [base]
    read_platforms = {platform for platform, _kind in whole.grains} if whole is not None else set()
    if conditions:
        _refuse_a_not_no_object_meets(ng, subjects, args.get("conditions"))

    def inside(hit: Hit) -> bool:
        if whole is not None:
            return (hit.platform, hit.kind) in whole.grains
        return not checked.platforms or hit.platform in checked.platforms

    def body(subject: dict[str, Any], **more: Any) -> dict[str, Any]:
        out: dict[str, Any] = {"subject": subject}
        if conditions:
            out["conditions"] = conditions
        out.update(more)
        return out

    common = {"tool_name": "list_objects", "args": args, "scope": scope, "empty_key": "list_objects",
              "coverage": whole.coverage() if whole is not None else checked.coverage(),
              "also": [one for one in checked.also if one.platform not in read_platforms], "beside": beside}
    notes: list[str] = list(checked.notes)
    if double is not None:
        notes.append(both_readings_note(double[0], double[1]))
    if whole is not None:
        notes.append(whole.note(checked.meta, asked_count))
    spread = _read_and_skipped(ng, checked) if whole is None and not names else None
    if spread is not None:
        notes.append(spread)
        beside[SET_NOTE] = " ".join(one for one in (beside.get(SET_NOTE), spread) if one)
    # NG's own count would take in its bookkeeping rows: those scopes are counted from the rows read
    counted_by_ng = not any(ng_bookkeeping(subject.get("hw_type") or NG_BOOKKEEPING_PLATFORM, checked.kind)
                            for subject in subjects)
    narrowed_by = [word for word, held in (("container", checked.container is not None), ("conditions", conditions),
                                           ("names", names)) if held]

    def empty_everywhere(judged: "_NothingPassed | None") -> None:
        known = None
        if judged is not None and judged.members:
            return
        if narrowed_by == ["conditions"]:
            # the members judged without the conditions are the whole kind; unjudged, nothing more is read for it
            if judged is None or judged.members is None:
                return
            known = judged.members
        found = _empty_everywhere(tctx, ng, checked, narrowed_by, known)
        if found is not None:
            beside[KIND_EMPTY_EVERYWHERE], note = found
            notes.append(note)

    def worded_elsewhere() -> None:
        # a plain listing that kept nothing: kinds of its platform whose label has its word may hold the objects
        if conditions or checked.container is not None or whole is not None:
            return
        found = _kinds_holding_the_word(tctx, ng, checked)
        if found is not None:
            beside[KINDS_HOLDING_THE_WORD], note = found
            notes.append(note)

    asked_on = checked.platforms or checked.covered
    # a listing whose conditions kept objects on some platforms says what the others carry
    judges_elsewhere = (bool(conditions) and len(asked_on) > 1 and not names and whole is None
                        and checked.container is None)

    def none_passed_on(missed: list[str]) -> None:
        said = _none_passed_on(tctx, ng, checked.meta, base, missed, args.get("conditions"), notes) if missed else None
        if said is not None:
            beside[VALUES_NOT_CARRIED] = " ".join(one for one in (beside.get(VALUES_NOT_CARRIED), said) if one)
            notes.append(said)

    if count_only and not names and counted_by_ng:
        counts = [(subject, _count_of(_items_call(ng, body(subject, count=True), names, ids))) for subject in subjects]
        total = sum(count for _subject, count in counts)
        if total and judges_elsewhere:
            per = {subject.get("hw_type"): count for subject, count in counts if subject.get("hw_type")}
            none_passed_on([platform for platform in asked_on if not (per[platform] if platform in per else _count_of(
                _items_call(ng, body({**base, "hw_type": platform}, count=True), names, ids)))])
        across = _across_classes(checked) if total == 0 else None
        if across is not None and not conditions:
            raise across
        judged = (_nothing_passed(tctx, ng, subjects, args.get("conditions"), notes) if total == 0 and conditions
                  else None)
        if across is not None and _holds_nothing(ng, subjects, judged):
            raise across
        if total == 0:
            empty_everywhere(judged)
            worded_elsewhere()
        return count_answer(tctx, store, total=total, extras={"count": total, "count_only": True}, notes=notes,
                            judged=judged, **common)

    hits: list[Hit] = []
    seen: set[str] = set()
    total = 0
    complete = True
    dropped = 0
    for subject in subjects:
        try:
            rows, count, data = _read_items(ng, body(subject), names, ids, MAX_SELECTION_ROWS - len(hits))
        except Refusal as exc:
            detail = exc.detail if isinstance(exc.detail, dict) else {}
            if names and exc.code == "unknown_item" and detail.get("status") == 404 and detail.get("asked_names"):
                detail["scope_name_miss"] = {"scope": scope, "names": names, "stored_properties_unchecked": True}
                detail["next_reads"] = _name_property_reads(scope, args.get("conditions"))
                previous = detail.get(NEXT_STEP)
                detail[NEXT_STEP] = (NAME_PROPERTY_DISCOVERY
                                     + (" For an explicit object name: " + previous if previous else ""))
                exc.detail = detail
            raise
        total += count
        complete = complete and len(rows) >= count
        for row in rows:
            if bookkeeping_row(row):
                total -= 1
                continue
            hit = hit_of(row)
            if hit is None:
                dropped += 1
                continue
            if not inside(hit) or hit.item_id in seen:
                continue
            seen.add(hit.item_id)
            hits.append(hit)
        outside = (data.get("items_dropped") or {}).get("not_in_container") if isinstance(data, dict) else None
        if outside:
            notes.append(f"{outside} of the named objects are not directly under the container and were left out.")
    if names:
        total = len(hits)
    across = _across_classes(checked) if total == 0 and complete and not names else None
    if across is not None and not conditions:
        raise across
    judged = (_nothing_passed(tctx, ng, subjects, args.get("conditions"), notes) if total == 0 and conditions
              else None)
    if across is not None and _holds_nothing(ng, subjects, judged):
        raise across
    if total == 0 and complete:
        empty_everywhere(judged)
        if not names:
            worded_elsewhere()
    if dropped:
        notes.append(f"{dropped} rows NG answered without an id, a platform or a kind were left out.")
    if total and complete and judges_elsewhere:
        none_passed_on([platform for platform in asked_on if platform not in {hit.platform for hit in hits}])
    note = None
    if not complete:
        note = (f"NG counts {total} objects; the first {len(hits)} were read (at most {MAX_SELECTION_ROWS}). Narrow "
                "the scope or add conditions for the rest.")
    if count_only:
        return count_answer(tctx, store, total=total, extras={"count": total, "count_only": True}, notes=notes,
                            judged=judged, **common)
    named = _named_statuses(tctx, ng, names, hits[:DEFAULT_PAGE_SIZE], notes) if names else None
    return listing_answer(tctx, store, ng, hits=hits, total=total, complete=complete, meta=checked.meta, note=note,
                          filters=filters, notes=notes, named=named,
                          extras={"count": total, "count_only": False}, judged=judged, **common)


# ----------------------------------------------------------------------------- capabilities

@tool("capabilities")
@reads_ng
def capabilities(tctx: ToolCtx, store: RefStore, ng: NgClient, args: dict[str, Any]) -> ToolAnswer:
    has_object, has_scope = args.get("object_ref") is not None, args.get("scope") is not None
    if has_object == has_scope:
        raise Refusal("malformed_request", "capabilities takes object_ref (one object) or scope (a whole kind), "
                                           f"{'not both' if has_object else 'one of them'}.")
    kind_of = args.get("kind_of") or "both"
    query = _text(args.get("query")) or None
    if has_scope:
        return _scope_capabilities(tctx, store, ng, args, kind_of, query)
    obj = store.get_object_ref(tctx.call, args["object_ref"])
    grain = grain_of(tctx, ng, obj)
    # properties asked with a word that names a metric of the kind never hide that metric
    widened = (kind_of == "properties" and query is not None and _may_be_measured(tctx, ng, grain, query)
               and _names_a_metric(tctx, ng, grain, query))
    if widened:
        kind_of = "both"
    offer = measure_offer(tctx, store, ng, grain, kinds=_KIND_OF[kind_of], query=query, how="capabilities",
                          first_key=tctx.catalog.default_measure(grain.platform, grain.kind), as_metric=True)
    meta = ng_metadata(tctx, ng)
    charts, drawn, chart_notes = _page_charts_offered(tctx, store, ng, meta, obj, grain, offer, query)
    refs = offer.refs + drawn
    notes = list(offer.notes) + chart_notes
    if widened:
        notes.append(f"Properties were asked, but {query!r} also names metrics NG keeps for "
                     f"{_grain_words(meta, grain)}; they are offered beside the properties.")
    if offer.as_metric:
        notes.append(KEPT_BOTH_WAYS.format(keys=_and_listed(offer.as_metric), where=_grain_words(meta, grain),
                                           over="the objects asked"))
    if not refs and not offer.charts:
        notes.append(_metadata_offer_empty(kind_of, query, _grain_words(meta, grain)).statement)
    # the words the kind lacks may be on another kind of its platform: named, never left as an absence
    others = (_words_on_other_kinds(meta, grain.platform, grain.kind, list(offer.missing) or words_of(query), kind_of)
              if query and (offer.missing or offer.unmatched or not refs) else [])
    if others:
        notes.append(_other_kinds_note(meta, grain.platform, grain.kind, others))
    measures = [_offered(one, usual=offer.usual is not None and one.ref == offer.usual.ref) for one in refs]
    summary: dict[str, Any] = {
        "object": obj.ref, "grain": f"{grain.platform}/{grain.kind}", "offered": len(measures),
        "of": offer.total + len(drawn), "metrics": sum(1 for one in refs if one.measure_kind == "metric"),
        "properties": sum(1 for one in refs if one.measure_kind == "property")}
    if charts:
        summary["page_charts"] = charts
    if others:
        summary["on_other_kinds"] = others
    if offer.as_metric:
        summary["offered_as_metric"] = list(offer.as_metric)
    if offer.usual is not None:
        # NG's own mark of the kind's usual measure among what the word covered: read it when no unit was named
        summary["usual_measure"] = offer.usual.ref
    _mark_named_as_asked(refs, query, summary, notes)
    if query and names_health(query):
        # the word names two things NG keeps; the offer holds only one of them
        summary["also_reads_as"] = "health"
        notes.append(HEALTH_AND_PROPERTY_SAYS.format(word=query))
    if obj.status == "candidate":
        # what a kind records is metadata of the kind: it never picks one of the objects a name matched
        group = _candidate_offers(tctx, store, ng, obj, kind_of, query)
        if len(group) > 1:
            summary["candidate_of"] = {"name": obj.name, "candidates": group}
            notes.append(_candidate_offer_note(obj, group, query))
    if offer.missing:
        summary["no_measure_has"] = list(offer.missing)
    if offer.near:
        summary["near"] = [_near_entry(measure, shares) for measure, shares in offer.near]
        notes.append(NEAR_OFFER.format(words=_quoted(dict.fromkeys(word for _one, shares in offer.near
                                                                   for word in shares))))
    # a word no measure has may name a column NG stores and withholds
    withheld = (_withheld_for(meta, grain, query, offer.missing)
                if query and (offer.unmatched or offer.missing) and kind_of != "properties" else [])
    if withheld:
        # NG stores it and says why it does not offer it: that is the answer, never another metric in its place
        summary["withheld"] = withheld
        notes.append("NG stores " + ", ".join(f"{one['metric']} ({one['reason'] or 'no reason given'})"
                                              for one in withheld)
                     + f" for {grain.platform}/{grain.kind} but does not offer it as a metric: say that XorMon keeps "
                     "it but does not offer it, with NG's reason, and answer with no other metric in its place.")
    empty = _offer_empty(meta, grain, kind_of, query, offer)
    if (empty is not None and not summary["properties"] and not offer.charts and kind_of != "metrics"
            and not meta.view.properties(grain.platform, grain.kind)):
        notes.append(EMPTY_PROPERTY_OFFER)
        if obj.status != "candidate" and not summary.get("candidate_of") and not withheld:
            summary["stored_properties_unchecked"] = True
    if withheld:
        # the person reads NG's name of the column and its sentence for a person; NG's evidence (the reason, written
        # for whoever changes the definitions) stays in the summary, never in the sentence
        named = ", ".join(one.get("label") or one["metric"] for one in withheld)
        why = " ".join(one["said"] for one in withheld if one.get("said"))
        empty = EmptyMeaning(statement=f"XorMon stores {named} for {_grain_words(meta, grain)} but does not offer "
                                       f"{'it' if len(withheld) == 1 else 'them'} as a metric."
                                       + (f" {why}" if why else ""),
                             does_not_mean=["nothing is stored", "another metric answers the question"],
                             source="backend")
    # a measure with every word of the query, or a chart titled so, is NG's own: a catalogue gap is then stale
    covered = (bool(offer.refs) and not offer.unmatched and not offer.missing) or bool(offer.charts)
    gaps = (honest_gaps(tctx, grain.platform, grain.kind, [query], where=_grain_words(meta, grain))
            if query and not covered and not withheld else [])
    if gaps:
        # the catalogue says NG does not collect it here: that is the answer, never a look-alike measure
        measures, refs, offer.near[:] = [], [], []
        empty, notes = _gap_said(summary, gaps)
        if summary.get("candidate_of"):
            notes.append(_candidate_offer_note(obj, summary["candidate_of"]["candidates"], query))
        if summary.get("also_reads_as"):
            notes.append(HEALTH_AND_PROPERTY_SAYS.format(word=query))
    # the catalogue's reading of the model's word beside NG's offer
    entries, made = (concept_entries(tctx, store, ng, [query], [(grain.platform, grain.kind)])
                     if query and not gaps else ([], []))
    if entries:
        summary["concepts"] = [one["concept"] for one in entries]
        if parts_keyed(tctx, entries):
            notes[:] = [one for one in notes if not one.startswith(NO_MEASURE_NOTES)]
        notes.append(concepts_note(tctx, entries))
    each = query is not None and any(note.startswith(EACH_WORD_START) for note in notes)
    whole = (_whole_offer_beside(tctx, ng, args, [grain], kind_of, summary, notes, _grain_words(meta, grain))
             if ((empty is not None and not offer.unmatched and not withheld and not gaps) or each) and query
             and not parts_keyed(tctx, entries) else [])
    if each and summary.get("whole_offer"):
        summary["of"] = summary["whole_offer"]
    result_ref = None
    if empty is not None:
        rows = [{"ref": one["ref"], "label": one["label"], "unit": one["unit"], "measure_kind": one["measure_kind"]}
                for one in measures]
        result_ref = keep_empty_answer(tctx, store, tool_name="capabilities", args=args, empty=empty,
                                       subject=Subject(object_refs=[obj.ref], scope=grain.to_json()),
                                       summary={**summary, **rows_are("measure")}, rows=rows, columns=OFFER_COLUMNS)
    counted = next((one["over"]["members_ref"] for one in charts if (one.get("over") or {}).get("members_ref")), None)
    handed = refs + [one for one, _shares in offer.near if all(one.ref != listed.ref for listed in refs)]
    handed += [one for one in made if all(one.ref != listed.ref for listed in handed)]
    return ToolAnswer(tool="capabilities",
                      refs_out=RefsOut(measure_refs=[_measure_out(one) for one in handed], result_ref=result_ref,
                                       selection_ref=counted),
                      summary=summary, empty=empty,
                      extras={"measures": measures, "grain": grain.to_json(),
                              **({"next_reads": whole} if whole else {}), **({"concepts": entries} if entries else {})},
                      notes=notes)


#: What an offer says of measures it no longer lists once a catalogue gap is its answer.
_OFFER_ONLY = ("near", "no_measure_has", "on_other_kinds", "stored_properties_unchecked", "usual_measure",
               "offered_as_metric", "whole_offer")


def _gap_said(summary: dict[str, Any], gaps: list[dict[str, str]]) -> tuple[EmptyMeaning, list[str]]:
    """The answer of an offer whose words name what NG does not collect: the plain sentence, no measure."""
    for key in _OFFER_ONLY:
        summary.pop(key, None)
    summary.update(not_collected=gaps, offered=0, metrics=0, properties=0)
    said = " ".join(one["says"] for one in gaps)
    note = (f"{said} Say this to the person as the answer; answer with no other measure in its place. Why, for "
            "you only: " + "; ".join(one["reason"] for one in gaps))
    return EmptyMeaning(statement=said, does_not_mean=["another measure answers the question",
                                                       "the object is not monitored"]), [note]


#: How a title's place on NG's page is said to the model.
_PLACE_WORDS = {"overview": "chart", "tab": "tab", "table": "table", "totals": "totals tab"}


def _page_charts_offered(tctx: ToolCtx, store: RefStore, ng: NgClient, meta: NgMetadata, obj: ObjectRef,
                         grain: Grain, offer: Offer, query: str | None
                         ) -> tuple[list[dict[str, Any]], list[MeasureRef], list[str]]:
    """The titles an offer's word named on NG's pages of the object, each with the refs of the metrics it draws
    (summary.page_charts), the refs made on the kind of the children a title is drawn from, and one note per title
    for the model."""
    if not offer.charts:
        return [], [], []
    own = {one.key: one for one in offer.refs if one.measure_kind == "metric"}
    held = _held_measures(tctx, store)
    phrase = _said(tctx, query or "")
    under = query[:200] if query else None
    members = _chart_members(tctx, store, ng, meta, obj, grain, offer.charts, query)
    first: dict[tuple[str, str], PageChart] = {}
    for chart in offer.charts:
        counted = members.get(chart.title) if chart.children else None
        origin = chart.origin.model_copy(update={"members_ref": counted[0].ref}) if counted else chart.origin
        for key in chart.keys:
            first.setdefault((chart.kind, key), origin)
    entries: list[dict[str, Any]] = []
    drawn: list[MeasureRef] = []
    notes: list[str] = []
    for chart in offer.charts:
        over = None
        if not chart.children:
            refs = [own[key] for key in chart.keys if key in own]
        else:
            child = Grain(class_=grain.class_, platform=grain.platform, kind=chart.kind)
            rows, digest = grain_measures(tctx, ng, child, "metric")
            by_key = {row["key"]: row for row in rows}
            refs = []
            for key in chart.keys:
                if key in by_key:
                    measure, _made = _keep_measure(tctx, store, child, "metric", by_key[key], digest, held=held,
                                                   phrase=phrase, how="capabilities", offered_under=under,
                                                   page_chart=first[(chart.kind, key)])
                    refs.append(measure)
                    if all(one.ref != measure.ref for one in drawn):
                        drawn.append(measure)
            over = {"kind": chart.kind, "kind_label": _kind_label_of(meta, grain.platform, chart.kind),
                    "total": chart.total}
            counted = members.get(chart.title)
            if counted:
                over.update(members_ref=counted[0].ref, members_count=len(counted[1]),
                            members=[one.name for one in counted[1]][:MEMBERS_NAMED])
        if not refs:
            continue
        entries.append({"title": chart.title, "place": chart.place, "within": chart.within,
                        "measures": [one.ref for one in refs], "over": over})
        notes.append(_page_chart_note(obj, chart, refs, over))
    return entries, drawn, notes


#: How many of the children NG's chart counts are named to the model; the set holds them all.
MEMBERS_NAMED = 12


def _chart_members(tctx: ToolCtx, store: RefStore, ng: NgClient, meta: NgMetadata, obj: ObjectRef, grain: Grain,
                   charts: list[PageChartMatch], query: str | None
                   ) -> dict[str, tuple[Selection, list[ObjectRef]]]:
    """The children NG says each chart drawn from them counts on this object's page, as one set per title; empty
    when NG does not say (an NG before the route took item_id, or a page it could not open)."""
    class_ = grain.class_ or meta.class_of(grain.platform)
    if not class_ or not any(chart.children for chart in charts):
        return {}
    try:
        rows = _dict_rows(ng.get(grain_path(class_, grain.platform, grain.kind, "charts"), {"item_id": obj.item_id}))
    except NgError:
        return {}
    out: dict[str, tuple[Selection, list[ObjectRef]]] = {}
    for row in rows:
        title, listed = _text(row.get("title")), row.get("members")
        if row.get("children") is not True or not title or title in out or not isinstance(listed, list):
            continue
        hits = [hit for hit in (listed_hit(one) for one in listed if isinstance(one, dict)) if hit is not None]
        if hits:
            out[title] = _members_set(tctx, store, meta, obj, title, hits, query)
    return out


def _members_set(tctx: ToolCtx, store: RefStore, meta: NgMetadata, obj: ObjectRef, title: str, hits: list[Hit],
                 query: str | None) -> tuple[Selection, list[ObjectRef]]:
    """A complete set of exactly the children NG's chart counts, in NG's order, each with its ref."""
    ctx, now, turn = tctx.call, tctx.now_ms(), _turn_seq(tctx)
    refs = [keep_object_ref(tctx, store, hit, status="determined", candidates_found=1,
                            origin=Origin(turn_seq=turn, how="relation_of", from_ref=obj.ref), verified_by="relation",
                            keep_status=True, meta=meta) for hit in hits]
    grains: dict[tuple[str | None, str, str], int] = {}
    for one in refs:
        grains[(one.class_, one.platform, one.kind)] = grains.get((one.class_, one.platform, one.kind), 0) + 1
    selection = Selection(
        ref=store.allocate_ref(ctx, "s"),
        recipe=Recipe(tool="capabilities", args={"object_ref": obj.ref, **({"query": query} if query else {})}),
        item_ids=[one.item_id for one in refs],
        grains=[GrainCount(class_=class_, platform=platform, kind=kind, count=count)
                for (class_, platform, kind), count in grains.items()],
        order=Order(label="as NG's page lists them"), complete=True, total_count=len(refs),
        note=f"what NG's {title} chart on {obj.name} counts"[:500],
        origin=SelectionOrigin(turn_seq=turn, operation="tool"), created_at=now)
    store.put_selection(ctx, selection)
    return selection, refs


def _page_chart_note(obj: ObjectRef, chart: PageChartMatch, refs: list[MeasureRef],
                     over: dict[str, Any] | None) -> str:
    place = _PLACE_WORDS.get(chart.place, "chart") + (f" (in {chart.within})" if chart.within else "")
    drawn = ", ".join(f"{one.label or one.key} ({one.ref})" for one in refs)
    if over is None:
        return (f"{chart.title!r} is the title of a {place} on NG's page of {obj.name}; it draws {drawn}. Read each of "
                f"them for {obj.ref} over the same period: they are one chart, and the answer shows them under NG's "
                "title.")
    children = f"its {over['kind_label'] or over['kind']} children"
    if over.get("members_ref"):
        named = ", ".join(over["members"]) + (", ..." if over["members_count"] > len(over["members"]) else "")
        read = (f"NG's {place} counts {over['members_count']} of them ({named}): read {drawn} with subject "
                f"selection_ref {over['members_ref']} over the same period; for a graph use read_series.")
    else:
        read = (f"Read {drawn} with subject.scope {{kind: {over['kind']}, container_ref: {obj.ref}}} over the same "
                "period (read_series for a graph, read_metrics for one value each). NG does not say which of them its "
                f"{place} counts: read every one, say plainly that all are shown, and never pick some by their names "
                "on your own.")
    total = ("NG's chart shows their total; here each one is shown, so say that." if over["total"] is True
             else "NG's table shows each of them the same way." if over["total"] is False
             else "NG's page decides how it sums them; here each one is shown, so say that.")
    return (f"{chart.title!r} is a {place} on NG's page of {obj.name} drawn from {children}, not a measure of "
            f"{obj.name} itself. {read} {total}")


#: Said beside an offer where one measure is named by NG with the very words asked.
NAMED_AS_ASKED = ("{ref} is the measure NG names {name!r}, the words asked; read it unless the person names another "
                  "of the offer.")


def _mark_named_as_asked(refs: Sequence[MeasureRef], query: str | None, summary: dict[str, Any],
                         notes: list[str]) -> None:
    """The one measure of an offer whose NG name ('CPU Hz' for cpu_usage) is the query's words, marked."""
    asked = set(words_of(query or ""))
    # NG's fuller name first: Nutanix's peak CPU is labelled 'CPU' but named 'CPU % (Peak)'
    named = [(one, name) for one in refs if asked and (name := one.long_label or one.label)
             and set(words_of(name)) == asked]
    if len({one.ref for one, _name in named}) == 1:
        summary["named_as_asked"] = named[0][0].ref
        notes.append(NAMED_AS_ASKED.format(ref=named[0][0].ref, name=named[0][1]))


def _offered(measure: MeasureRef, *, usual: bool = False) -> dict[str, Any]:
    # NG's unit key rides in unit, and the short form a person reads beside it (the one border, printable_unit)
    return {"ref": measure.ref, "label": measure.label or measure.key or measure.ref, "unit": measure.unit,
            "unit_shortcut": printable_unit(measure.unit, shortcut=measure.shortcut),
            "measure_kind": measure.measure_kind, "family": measure.family, **({"usual": True} if usual else {})}


@dataclass
class _ScopeMeasure:
    """One measure of a scope's offer: the row whose ref stands for it and the platforms recording it."""

    grain: Grain
    measure_kind: str
    row: dict[str, Any]
    digest: str
    offered_under: str | None
    platforms: list[str]
    page_chart: Any = _KEEP_CHART


def _one_measure_of_a_scope(measure_kind: str, row: dict[str, Any], metrics: list[dict[str, Any]]) -> tuple:
    """One measure across platforms: family and unit where the key is what its family reads, else the key."""
    if (measure_kind == "metric" and row.get("unit")
            and reads_its_family(metrics, row.get("key"), row.get("family"))):
        return ("family", row["family"], row["unit"])
    return (measure_kind, row["key"], row.get("unit") if measure_kind == "metric" else None)


def _names_a_metric(tctx: ToolCtx, ng: NgClient, grain: Grain, query: str) -> bool:
    """True when the word names a metric of the grain, or a property of it whose key NG also keeps as a metric."""
    wanted, named = words_of(query), families_named(tctx, query)

    def said(row: dict[str, Any]) -> bool:
        return names_measure(row.get("key"), row.get("label"), row.get("shortcut"), wanted, family=row.get("family"),
                             families_named=named)

    metrics = grain_measures(tctx, ng, grain, "metric")[0]
    if any(said(row) for row in metrics):
        return True
    keys = {row["key"] for row in metrics}
    return any(row["key"] in keys and said(row) for row in grain_measures(tctx, ng, grain, "property")[0])


def _may_be_measured(tctx: ToolCtx, ng: NgClient, grain: Grain, query: str) -> bool:
    """True when the word covers a property of the grain NG gives a unit: only a quantity can be measured too."""
    wanted, named = words_of(query), families_named(tctx, query)
    return any(row.get("unit") and names_measure(row.get("key"), row.get("label"), row.get("shortcut"), wanted,
                                                 family=row.get("family"), families_named=named)
               for row in grain_measures(tctx, ng, grain, "property")[0])


#: Said where an offer gives a property key as the metric the grain keeps under the same key.
KEPT_BOTH_WAYS = ("NG keeps {keys} of {where} both as a metric and as a configuration property; each is offered as "
                  "the metric. Read it with read_metrics, period latest, over {over}, and test a threshold on it with "
                  "read_metrics' filter, never by narrowing on the property: its newest sample, with the sample time, "
                  "is what NG's own pages show, while the property is only a configuration snapshot.")


def _as_metrics(narrowed: _Narrowed) -> tuple[list[tuple[str, dict[str, Any], str]], list[str]]:
    """The offered rows, a property the grain also keeps as a metric swapped for that metric, and the keys swapped."""
    metrics = {row["key"]: row for row in narrowed.metrics}
    seen = {row["key"] for measure_kind, row, _digest in narrowed.rows if measure_kind == "metric"}
    rows: list[tuple[str, dict[str, Any], str]] = []
    replaced: list[str] = []
    for measure_kind, row, digest in narrowed.rows:
        if measure_kind != "property" or row["key"] not in metrics:
            rows.append((measure_kind, row, digest))
            continue
        replaced.append(row["key"])
        if row["key"] not in seen:
            seen.add(row["key"])
            rows.append(("metric", metrics[row["key"]], digest))
    return rows, replaced


@dataclass(frozen=True)
class KeptAsMetric:
    """A property key a grain also keeps as a metric, with NG's label and unit of the metric and the ref held for it."""

    key: str
    platform: str
    kind: str
    label: str | None = None
    ref: str | None = None
    unit: str | None = None


def kept_as_metric(tctx: ToolCtx, store: RefStore, grains: Iterable[tuple[str, str]],
                   keys: Iterable[str]) -> list[KeptAsMetric]:
    """Where each property key is kept as a metric too, from the cached definitions and held refs; NG is not read."""
    wanted = [key for key in dict.fromkeys(keys) if key]
    held: dict[tuple[str, str, str], MeasureRef] = {}
    for one in store.list_measure_refs(tctx.call):
        if one.measure_kind == "metric" and one.key in wanted:
            held.setdefault((one.grain.platform, one.grain.kind, one.key), one)
    meta = metadata_in_cache(tctx) if wanted else None
    out: list[KeptAsMetric] = []
    for platform, kind in dict.fromkeys(grains):
        rows: dict[str, dict[str, Any]] = {}
        if meta is not None and platform and kind:
            try:
                rows = {_text(row.get("metric")): row for row in meta.view.metrics(platform, kind)}
            except (_CachedOnly.NotCached, NgError, Refusal):
                rows = {}
        for key in wanted:
            ref, row = held.get((platform, kind, key)), rows.get(key)
            if ref is None and row is None:
                continue
            label = (ref.label if ref is not None else None) or (_text(row.get("label")) if row else "") or None
            unit = (ref.unit if ref is not None else None) or (_text(row.get("unit")) if row else "") or None
            out.append(KeptAsMetric(key=key, platform=platform, kind=kind, label=label,
                                    ref=ref.ref if ref is not None else None, unit=unit))
    return out


def _offer_platforms(checked: CheckedScope) -> list[str]:
    """Named platforms, else the container's own, else every platform recording the kind."""
    if checked.platforms:
        return list(checked.platforms)
    if checked.container is not None and checked.container.platform in checked.covered:
        return [checked.container.platform]
    return list(checked.covered)


def _platforms_said(meta: NgMetadata, platforms: Sequence[str]) -> str:
    names = [meta.platform_label(one) or one for one in platforms]
    shown = names[:CLASS_PLATFORMS_NAMED]
    if len(names) > len(shown):
        shown.append(f"{len(names) - len(shown)} more")
    return _and_listed(shown)


def _scope_words(meta: NgMetadata, kind: str, platforms: Sequence[str]) -> str:
    """'Host on Nutanix and VMware'."""
    label = next((row["label"] for platform in platforms for row in meta.kinds_of(platform)
                  if row["kind"] == kind and row.get("label")), kind)
    return f"{label} on {_platforms_said(meta, platforms)}" if platforms else label


#: The most other kinds of a platform named beside an offer that lacked the asked words, and measures of each.
MAX_OTHER_KINDS = 5
#: The most platforms of a scope whose other kinds are looked through.
MAX_OTHER_PLATFORMS = 6
MEASURES_PER_OTHER_KIND = 3


def _words_on_other_kinds(meta: NgMetadata, platform: str, kind: str, words: Sequence[str],
                          kind_of: str) -> list[dict[str, Any]]:
    """The other kinds of the platform whose label or whose measures (key or NG's label) have a word the asked kind's
    offer lacked (Huawei OceanStor keeps 'snapshot' as a kind of its own beside Volume; Cisco Firewall keeps BGP
    sessions as BGP objects): the kinds with the most words first, each with a few of its measures. NG's labels
    against the words of the query the model sent; [] when no other kind has one or the metadata can't be read."""
    wanted = [word for word in dict.fromkeys(words) if word]
    found: list[tuple[int, dict[str, Any]]] = []
    if not wanted:
        return []

    def has(text: Any) -> set[str]:
        own = words_of(str(text or ""))
        return {word for word in wanted if any(same_word(word, one) for one in own)}

    try:
        others = [one for one in meta.kind_keys(platform) if one != kind]
    except (NgError, Refusal):
        return []
    for other in others:
        label = meta.view.kind_label(platform, other) or other
        rows: list[dict[str, Any]] = []
        for read, wanted_here in ((meta.view.metrics, kind_of != "properties"),
                                  (meta.view.properties, kind_of != "metrics")):
            if not wanted_here:
                continue
            try:
                rows += list(read(platform, other))
            except (NgError, Refusal):
                continue  # a kind whose definitions NG does not answer is judged by its label alone
        measures = []
        covered = has(label) | has(other)
        for row in rows:
            key = row.get("metric") or row.get("property_name")
            hit = has(row.get("label")) | has(key)
            if hit:
                covered |= hit
                measures.append(str(row.get("label") or key))
        if covered:
            found.append((len(covered), {"platform": platform, "kind": other, "label": label,
                                         "words": sorted(covered), "measures": measures[:MEASURES_PER_OTHER_KIND]}))
    found.sort(key=lambda one: -one[0])
    return [entry for _count, entry in found[:MAX_OTHER_KINDS]]


def _other_kinds_note(meta: NgMetadata, platform: str, kind: str, others: list[dict[str, Any]]) -> str:
    said = "; ".join(f"{one['label']} ({one['kind']})" + (f": {', '.join(one['measures'])}" if one["measures"] else "")
                     for one in others)
    return (f"The words this offer of {_grain_words(meta, Grain(platform=platform, kind=kind))} lacks are on other "
            f"kinds of {meta.name_of(platform)}: {said}. Read the one meant with capabilities {{scope: {{platform: "
            f"{platform}, kind: <kind>}}}}; its objects under a named object come from relations (children, that kind). "
            "Never say NG has no such measure because this kind lacks it.")


def _other_kinds_of_scope_note(meta: NgMetadata, kind: str, platforms: Sequence[str],
                               others: list[dict[str, Any]]) -> str:
    said = "; ".join(f"{one['label']} ({one['kind']}) of {meta.name_of(one['platform'])}"
                     + (f": {', '.join(one['measures'])}" if one["measures"] else "") for one in others)
    return (f"The words this offer of {_scope_words(meta, kind, platforms)} lacks are on other kinds of the same "
            f"platforms: {said}. Read the one meant with capabilities over that kind (the same scope with kind: "
            "<kind>); its objects under a named object come from relations (children, that kind). Never say NG has "
            "no such measure because this kind lacks it.")


#: Said beside a word offer that came back empty while NG offers more measures for the kind than it lists.
WHOLE_OFFER_NOTE = ("This offer lists {offered} of the {whole} measures NG offers for {where}; the others are kept "
                    "under other words. extras.next_reads is this call without query, the whole offer: read it before "
                    "saying NG does not record what was asked.")


def _whole_offer_beside(tctx: ToolCtx, ng: NgClient, args: dict[str, Any], grains: Sequence[Grain], kind_of: str,
                        summary: dict[str, Any], notes: list[str], where: str) -> list[dict[str, Any]]:
    """The call without its word, when a word offer came back empty and the grains keep more measures than it lists
    (summary.whole_offer counts them); [] otherwise."""
    keys: set[tuple[str, str]] = set()
    for grain in grains:
        for measure_kind in _KIND_OF[kind_of]:
            try:
                rows, _version = grain_measures(tctx, ng, grain, measure_kind)
            except (NgError, Refusal, ValueError):
                continue
            keys.update((measure_kind, row["key"]) for row in rows)
    offered = int(summary.get("offered") or 0)
    if len(keys) <= offered:
        return []
    summary["whole_offer"] = len(keys)
    notes.append(WHOLE_OFFER_NOTE.format(offered=offered, whole=len(keys), where=where))
    return [{"tool": "capabilities", "arguments": {key: value for key, value in args.items() if key != "query"}}]


def _scope_capabilities(tctx: ToolCtx, store: RefStore, ng: NgClient, args: dict[str, Any], kind_of: str,
                        query: str | None) -> ToolAnswer:
    """The measures of a whole kind, one ref per measure over every platform the scope covers."""
    checked = check_scope(tctx, store, ng, args["scope"])
    meta, kind = checked.meta, checked.kind
    scope = checked.as_read(args["scope"])
    platforms = _offer_platforms(checked)
    grains = [Grain(class_=meta.class_of(platform), platform=platform, kind=kind) for platform in platforms]
    # properties asked with a word that names a metric of the kind never hide that metric
    widened = ([grain.platform for grain in grains if _names_a_metric(tctx, ng, grain, query)]
               if kind_of == "properties" and query is not None else [])

    def narrowed_of(grain: Grain, partial: bool = True) -> _Narrowed:
        return _narrowed(tctx, ng, grain, kinds=_KIND_OF["both" if grain.platform in widened else kind_of],
                         query=query, first_key=tctx.catalog.default_measure(grain.platform, kind), partial=partial)

    read = {grain.platform: narrowed_of(grain) for grain in grains}
    if query:
        # stand-ins are decided over the scope: none if a platform has every word, else where all the scope's words are
        present = (frozenset() if any(one.every_word for one in read.values())
                   else frozenset().union(*(one.present for one in read.values())))
        for grain in grains:
            if read[grain.platform].missing and read[grain.platform].present != present:
                read[grain.platform] = narrowed_of(grain, partial=False)
    if widened:
        kind_of = "both"
    matched = [grain for grain in grains if read[grain.platform].rows and not read[grain.platform].unmatched]
    # a title on NG's page named by the word is no absence, even where it draws the kind's children only
    charted = [grain for grain in grains if read[grain.platform].charts]
    # a word no platform records: the whole offer stands, as it does for one object
    nowhere = bool(query) and not matched and not charted
    offering = [grain for grain in grains if read[grain.platform].rows] if nowhere or not query else matched
    lacking = [grain.platform for grain in grains if grain not in offering and grain not in charted]
    groups: dict[tuple, _ScopeMeasure] = {}
    usual_of: dict[str, tuple | None] = {}
    as_metric: dict[str, list[str]] = {}
    # a key the catalogue tells apart from the others of one would-be measure is decided over every platform first
    alike: dict[tuple, list[tuple[str, str]]] = {}
    for grain in offering:
        for measure_kind, row, _digest in _as_metrics(read[grain.platform])[0]:
            alike.setdefault(_one_measure_of_a_scope(measure_kind, row, read[grain.platform].metrics), []).append(
                (grain.platform, row["key"]))
    told_apart = {one for members in alike.values() if len(members) > 1
                  for concepts in [bound_concepts(tctx, kind, members)] if concepts
                  for one in members if ruled_out(tctx, concepts, one[0], one[1], kind)}
    for grain in offering:
        narrowed = read[grain.platform]
        under = query[:200] if query and not narrowed.unmatched else None
        usual_of[grain.platform] = None
        rows, replaced = _as_metrics(narrowed)
        for key in replaced:
            as_metric.setdefault(key, []).append(grain.platform)
        for measure_kind, row, digest in rows:
            same = _one_measure_of_a_scope(measure_kind, row, narrowed.metrics)
            if (grain.platform, row["key"]) in told_apart or grain.platform in (
                    groups[same].platforms if same in groups else ()):
                # two measures of one platform, or one the catalogue tells apart, are never folded into one
                same = (measure_kind, row["key"], row.get("unit"))
            chart = (_KEEP_CHART if under is None else narrowed.chart_of(row["key"]) if measure_kind == "metric"
                     else None)
            found = groups.setdefault(same, _ScopeMeasure(grain, measure_kind, row, digest, under, [], chart))
            if grain.platform not in found.platforms:
                found.platforms.append(grain.platform)
            if measure_kind == "metric" and row["key"] == narrowed.usual_key:
                usual_of[grain.platform] = same
    # usual only when every offering platform marks one and they are the same measure
    marked = set(usual_of.values())
    usual_group = next(iter(marked)) if len(marked) == 1 and None not in marked else None
    ordered = sorted(groups.values(), key=lambda one: 0 if groups.get(usual_group) is one else 1)
    kept: list[_ScopeMeasure] = []
    used = 0
    for one in ordered:
        cost = _offer_entry_bytes(one.row) + json_bytes(one.platforms)
        if kept and used + cost > OFFER_BUDGET_BYTES:
            break
        used += cost
        kept.append(one)
    held = _held_measures(tctx, store)
    phrase = _said(tctx, query or "")
    refs: list[MeasureRef] = []
    measures: list[dict[str, Any]] = []
    for one in kept:
        measure, _made = _keep_measure(tctx, store, one.grain, one.measure_kind, one.row, one.digest, held=held,
                                       phrase=phrase, how="capabilities", offered_under=one.offered_under,
                                       page_chart=one.page_chart)
        refs.append(measure)
        measures.append({**_offered(measure, usual=groups.get(usual_group) is one), "platforms": one.platforms})
    notes = list(checked.notes)
    summary: dict[str, Any] = {
        "scope": scope, "grains": [f"{grain.platform}/{grain.kind}" for grain in grains], "offered": len(measures),
        "of": len(ordered), "metrics": sum(1 for one in refs if one.measure_kind == "metric"),
        "properties": sum(1 for one in refs if one.measure_kind == "property")}
    near, near_refs = _scope_near(tctx, store, grains, read, kept, refs, held, phrase)
    if near:
        summary["near"] = near
        notes.append(NEAR_OFFER.format(words=_quoted(dict.fromkeys(word for one in near for word in one["stem_of"]))))
    standing = [grain.platform for grain in offering if read[grain.platform].missing]
    if query and standing:
        missing = read[standing[0]].missing
        summary["no_measure_has"] = list(missing)
        notes.append(PARTIAL_OFFER.format(where=_scope_words(meta, kind, platforms), query=query,
                                          missing=_quoted(missing),
                                          said=_quoted(word for word in dict.fromkeys(words_of(query))
                                                       if word not in missing)))
    # the words the kind lacks may be on another kind of each platform: named beside the offer
    lacked = (list(read[standing[0]].missing) if query and standing
              else words_of(query) if query and (not refs or all(one.unmatched for one in read.values())) else [])
    others = [one for platform in platforms[:MAX_OTHER_PLATFORMS] if lacked
              for one in _words_on_other_kinds(meta, platform, kind, lacked, kind_of)][:2 * MAX_OTHER_KINDS]
    others_note = (_other_kinds_note(meta, platforms[0], kind, others) if len(platforms) == 1
                   else _other_kinds_of_scope_note(meta, kind, platforms, others)) if others else None
    if others_note is not None:
        summary["on_other_kinds"] = others
        notes.append(others_note)
    if usual_group is not None:
        summary["usual_measure"] = refs[0].ref
    _mark_named_as_asked(refs, query, summary, notes)
    charts, chart_notes = _scope_page_charts(meta, kind, grains, read, kept, refs)
    if charts:
        summary["page_charts"] = charts
        notes += chart_notes
    if len(platforms) > 1 and measures:
        notes.append("One ref per measure for the whole scope: read it with this same scope, and every platform "
                     "listed beside it is read.")
    if widened:
        notes.append(f"Properties were asked, but {query!r} also names metrics NG keeps for "
                     f"{_scope_words(meta, kind, widened)}; they are offered beside the properties.")
    if as_metric:
        summary["offered_as_metric"] = sorted(as_metric)
        where = [platform for platform in platforms if any(platform in on for on in as_metric.values())]
        notes.append(KEPT_BOTH_WAYS.format(keys=_and_listed(sorted(as_metric)), where=_scope_words(meta, kind, where),
                                           over="this same scope")
                     + " A property is offered only on a platform that keeps no metric of its key.")
    if lacking and not nowhere:
        summary["not_offered_on"] = lacking
        notes.append(_metadata_offer_empty(kind_of, query, _scope_words(meta, kind, lacking)).statement
                     + f" This offer leaves {'it' if len(lacking) == 1 else 'them'} out.")
    if nowhere:
        notes.append(f"No measure offered by NG's metadata for {_scope_words(meta, kind, platforms)} has the "
                     f"word(s) {query!r} in its key, label or shortcut; the whole offer is listed.")
    if len(kept) < len(ordered):
        notes.append(f"The scope offers {len(ordered)} measures; the first {len(kept)} are listed to stay within one "
                     "answer. Ask again with query (cpu, memory, latency, ...) or a platform for the rest.")
    if query and names_health(query):
        # the word names two things NG keeps; the offer holds only one of them
        summary["also_reads_as"] = "health"
        notes.append(HEALTH_AND_PROPERTY_SAYS.format(word=query))
    # a platform left out is checked for the whole word, one standing in also for the words none of its measures has
    withheld = ([{**found, "platform": grain.platform} for grain in grains
                 for found in (withheld_matching(meta, grain, query) if grain.platform in lacking or nowhere
                               else _withheld_for(meta, grain, query, read[grain.platform].missing)
                               if read[grain.platform].missing else [])]
                if query and kind_of != "properties" else [])
    if withheld:
        summary["withheld"] = withheld
        stored = ", ".join(f"{one['metric']} on {one['platform']} ({one['reason'] or 'no reason given'})"
                           for one in withheld)
        notes.append(f"NG stores {stored} for {kind} but does not offer it as a metric: say that XorMon keeps it but "
                     "does not offer it, with NG's reason.")
    empty = None
    if (not groups and not charted) or nowhere or (query and standing):
        empty = _metadata_offer_empty(kind_of, query, _scope_words(meta, kind, platforms))
    if (empty is not None and not summary["properties"] and not charted and kind_of != "metrics"
            and all(not meta.view.properties(one.platform, one.kind) for one in grains)):
        notes.append(EMPTY_PROPERTY_OFFER)
        if not withheld:
            summary["stored_properties_unchecked"] = True
    # a platform with a measure of every word, or a chart titled so, keeps it: no catalogue gap is said there
    gaps = ([gap for grain in grains if not (read[grain.platform].every_word or read[grain.platform].charts)
             for gap in honest_gaps(tctx, grain.platform, kind, [query], where=_grain_words(meta, grain))]
            if query and not withheld else [])
    if gaps and {gap["platform"] for gap in gaps} == set(platforms):
        measures, refs, near_refs = [], [], []
        empty, said = _gap_said(summary, gaps)
        notes = list(checked.notes) + said + ([others_note] if others_note is not None else [])
    elif gaps:
        lacking = {gap["platform"] for gap in gaps}
        kept_measures = [(one, ref) for one, ref in zip(measures, refs) if set(one["platforms"]) - lacking]
        measures = [{**one, "platforms": [p for p in one["platforms"] if p not in lacking]} for one, _ in kept_measures]
        refs = [ref for _, ref in kept_measures]
        near_refs = [ref for ref in near_refs if ref.grain.platform not in lacking]
        summary["offered"] = len(measures)
        summary["not_collected"] = gaps
        notes.append(" ".join(one["says"] for one in gaps) + " The measures offered are those of the other "
                     "platforms.")
    # no entry beside a gap: the platforms the catalogue says lack it get none, and a scope they all lack none
    lacking_it = {gap["platform"] for gap in gaps}
    kept_grains = [(grain.platform, kind) for grain in grains if grain.platform not in lacking_it]
    entries, made = (concept_entries(tctx, store, ng, [query], kept_grains) if query and kept_grains
                     else ([], []))
    if entries:
        summary["concepts"] = [one["concept"] for one in entries]
        if parts_keyed(tctx, entries):
            notes[:] = [one for one in notes if not one.startswith(NO_MEASURE_NOTES)]
        notes.append(concepts_note(tctx, entries))
        if len(kept_grains) > MAX_PLATFORMS:
            notes.append(CONCEPTS_CUT.format(count=MAX_PLATFORMS))
    # each word matched on its own: said, and the offer counted against the whole kind it was cut from
    each = list(dict.fromkeys(note for grain in offering for note in read[grain.platform].notes
                              if note.startswith(EACH_WORD_START))) if query and not nowhere else []
    notes += each
    whole = (_whole_offer_beside(tctx, ng, args, grains, kind_of, summary, notes, _scope_words(meta, kind, platforms))
             if ((empty is not None and not nowhere and not withheld and not gaps) or each) and query
             and not parts_keyed(tctx, entries) else [])
    if each and summary.get("whole_offer"):
        summary["of"] = summary["whole_offer"]
    result_ref = None
    if empty is not None:
        rows = [{"ref": one["ref"], "label": one["label"], "unit": one["unit"], "measure_kind": one["measure_kind"]}
                for one in measures]
        result_ref = keep_empty_answer(tctx, store, tool_name="capabilities", args=args, empty=empty,
                                       subject=Subject(scope=scope), summary={**summary, **rows_are("measure")},
                                       rows=rows, columns=OFFER_COLUMNS, also=checked.also)
    handed = refs + near_refs
    handed += [one for one in made if all(one.ref != listed.ref for listed in handed)]
    return ToolAnswer(tool="capabilities",
                      refs_out=RefsOut(measure_refs=[_measure_out(one) for one in handed], result_ref=result_ref),
                      summary=summary, empty=empty, also_platforms=checked.also,
                      extras={"measures": measures, "grains": [grain.to_json() for grain in grains],
                              **({"next_reads": whole} if whole else {}),
                              **({"concepts": entries} if entries else {})}, notes=notes)


def _scope_near(tctx: ToolCtx, store: RefStore, grains: list[Grain], read: dict[str, _Narrowed],
                kept: list[_ScopeMeasure], refs: list[MeasureRef], held: dict[tuple[str, str, str, str], MeasureRef],
                phrase: str | None) -> tuple[list[dict[str, Any]], list[MeasureRef]]:
    """One entry per measure of the scope sharing a word stem with a word no measure of its platform has (summary.near),
    with the scope's own ref when the offer lists it, else a ref kept under no word; and the refs made for it."""
    entries: dict[tuple[str, str], dict[str, Any]] = {}
    made: list[MeasureRef] = []
    for grain in grains:
        for measure_kind, row, digest, shares in read[grain.platform].near:
            entry = entries.get((measure_kind, row["key"]))
            if entry is None:
                if len(entries) >= MAX_NEAR_OFFERS:
                    continue
                measure = next((ref for one, ref in zip(kept, refs) if one.measure_kind == measure_kind
                                and one.row["key"] == row["key"] and grain.platform in one.platforms), None)
                if measure is None:
                    measure = _keep_measure(tctx, store, grain, measure_kind, row, digest, held=held, phrase=phrase,
                                            how="capabilities", offered_under=None)[0]
                    made.append(measure)
                entry = entries[(measure_kind, row["key"])] = {**_near_entry(measure, shares), "platforms": []}
            entry["stem_of"] = list(dict.fromkeys(entry["stem_of"] + list(shares)))
            if grain.platform not in entry["platforms"]:
                entry["platforms"].append(grain.platform)
    if len(grains) == 1:
        for entry in entries.values():
            del entry["platforms"]
    return list(entries.values()), made


def _scope_page_charts(meta: NgMetadata, kind: str, grains: list[Grain], read: dict[str, _Narrowed],
                       kept: list[_ScopeMeasure], refs: list[MeasureRef]) -> tuple[list[dict[str, Any]], list[str]]:
    """The titles a scope's word named on NG's pages of the kind (summary.page_charts) and one note per title: one
    drawn from the kind itself lists the scope's refs of its metrics; one drawn from the kind's children is read
    for one object at a time."""
    entries: dict[tuple[str, str, str | None, str], dict[str, Any]] = {}
    notes: list[str] = []
    for grain in grains:
        for chart in read[grain.platform].charts:
            place = (chart.title, chart.place, chart.within, chart.kind if chart.children else "")
            entry = entries.get(place)
            if entry is None:
                over = ({"kind": chart.kind, "kind_label": _kind_label_of(meta, grain.platform, chart.kind),
                         "total": chart.total} if chart.children else None)
                entry = entries[place] = {"title": chart.title, "place": chart.place, "within": chart.within,
                                          "measures": [], "over": over, "platforms": []}
                label = _kind_label_of(meta, grain.platform, kind) or kind
                if chart.children:
                    notes.append(f"{chart.title!r} is a {_PLACE_WORDS.get(chart.place, 'chart')} on NG's page of each "
                                 f"{label} drawn from its {over['kind_label'] or chart.kind} children, not a measure "
                                 f"of the {label} itself: offer it for one object (capabilities with object_ref) to "
                                 "read it.")
                else:
                    notes.append(f"{chart.title!r} is the title of a {_PLACE_WORDS.get(chart.place, 'chart')} on NG's "
                                 f"page of each {label}; read each of its measures with this same scope: they are one "
                                 "chart, and the answer shows them under NG's title.")
            if grain.platform not in entry["platforms"]:
                entry["platforms"].append(grain.platform)
            if not chart.children:
                for one, measure in zip(kept, refs):
                    if (one.measure_kind == "metric" and one.row["key"] in chart.keys
                            and grain.platform in one.platforms and measure.ref not in entry["measures"]):
                        entry["measures"].append(measure.ref)
    return list(entries.values()), notes


#: The words that name NG's health status of an object (read with the health tool), whatever else they may name.
HEALTH_WORDS = frozenset({"health", "state", "status"})
#: What an offer says when the asked word also names NG's health status: both are asked, and neither is the other.
HEALTH_AND_PROPERTY_SAYS = (
    "{word!r} names two things NG keeps, and the person asked for both: NG's health status of the object (read it "
    "with health, which keeps NG's reason) and the configuration properties offered here whose name has the word "
    "(a property such as State or Power state is a value NG records, like 'on' or 'operating', not health). Neither "
    "answers for the other: read both, let each be said under its own name, and never say a property as the "
    "object's health or health as a property.")


def names_health(word: str | None) -> bool:
    """True when every word of `word` is one that names NG's health status ('state', 'status', 'health')."""
    spoken = words_of(word)
    return bool(spoken) and all(one in HEALTH_WORDS for one in spoken)


def _candidate_offers(tctx: ToolCtx, store: RefStore, ng: NgClient, obj: ObjectRef, kind_of: str,
                      query: str | None) -> list[dict[str, Any]]:
    """For each candidate of the words that found `obj` (the thread's candidates of the same phrase, `obj` first):
    its grain and how many of that grain's measures match the asked word. Only NG's metadata of the kinds is read,
    never anything about the objects, so nothing is read about an object the person has not chosen."""
    group = candidate_group(tctx, store, obj)
    wanted = words_of(query) if query else []
    named = families_named(tctx, query)
    out: list[dict[str, Any]] = []
    for one in group:
        try:
            grain = grain_of(tctx, ng, one)
        except Refusal:
            continue
        rows: list[dict[str, Any]] = []
        for measure_kind in _KIND_OF[kind_of]:
            rows += grain_measures(tctx, ng, grain, measure_kind)[0]
        matching = ([row for row in rows if names_measure(row.get("key"), row.get("label"), row.get("shortcut"),
                                                          wanted, family=row.get("family"), families_named=named)]
                    if wanted else rows)
        # NG's own names of the measures that match, so the question can say what is recorded for which candidate
        labels = list(dict.fromkeys(_text(row.get("label")) or _text(row.get("key")) for row in matching))
        out.append({"ref": one.ref, "grain": f"{grain.platform}/{grain.kind}", "records_asked": bool(matching),
                    "measures": len(matching), "labels": [one for one in labels if one][:3]})
    return out


def _candidate_offer_note(obj: ObjectRef, group: list[dict[str, Any]], query: str | None) -> str:
    note = (f"{obj.ref} is one of {len(group)} candidates for {obj.name!r}, and which one is meant is the person's "
            "choice: what NG's metadata offers for a kind never chooses an object, not even when only one kind "
            "offers what was asked. This offer did not check stored values.")
    if query:
        having = [one["ref"] for one in group if one["records_asked"]]
        lacking = [one["ref"] for one in group if not one["records_asked"]]
        if having and lacking:
            note += (f" NG's metadata offers measures matching {query!r} for the kinds of {', '.join(having)}, "
                     f"and none for {', '.join(lacking)}: ask which one is meant and say which kinds offer it.")
        elif not having:
            note += (f" NG's metadata offers no measure matching {query!r} for the kind of any of them; the whole "
                     "offer of this kind is listed, so look for the measure under NG's own word.")
    return note


#: How the measures asked for are said, one and several.
_MEASURE_WORDS = {"metrics": ("metric", "metrics"), "properties": ("property", "properties"),
                  "both": ("metric or property", "metrics or properties")}
OFFER_COLUMNS = [
    Column(key="ref", label="Ref", kind="id"),
    Column(key="label", label="Measure", kind="text"),
    Column(key="unit", label="Unit", kind="text"),
    Column(key="measure_kind", label="Metric or property", kind="text"),
]


def _grain_words(meta: NgMetadata, grain: Grain) -> str:
    """A grain the way a person reads it: NG's name of the platform and NG's label of the kind ('VMware VMs')."""
    platform = meta.name_of(grain.platform) if grain.platform in meta.platforms else grain.platform
    label = next((str(row["label"]) for row in meta.kinds_of(grain.platform)
                  if row.get("kind") == grain.kind and row.get("label")), grain.kind)
    return f"{platform} {label}"


def _metadata_offer_empty(kind_of: str, query: str | None, where: str) -> EmptyMeaning:
    """A missing definition says nothing about stored values."""
    one, several = _MEASURE_WORDS[kind_of]
    what = f"{one} matching {query!r}" if query else several
    return EmptyMeaning(statement=f"NG's metadata offers no {what} for {where}. This offer did not check stored values.",
                        does_not_mean=["zero", "no stored values", "the objects are unknown",
                                       "no such measure under another name"])


def _offer_empty(meta: NgMetadata, grain: Grain, kind_of: str, query: str | None, offer: Offer) -> EmptyMeaning | None:
    """Only the metadata offer's absence, preserving the query even when its dictionary is empty."""
    if offer.charts:
        return None
    if not offer.total or (query and (offer.unmatched or offer.missing)):
        return _metadata_offer_empty(kind_of, query, _grain_words(meta, grain))
    return None


# ----------------------------------------------------------------------------- platforms

def kinds_named(meta: NgMetadata, word: str) -> set[str]:
    """The kind keys a word names by NG's key or label of the kind on any platform ("virtual machine" -> vm)."""
    wanted = word.casefold().strip()
    spoken = words_of(word)
    return {row["kind"] for platform in sorted(meta.platforms) for row in meta.kinds_of(platform)
            if wanted == row["kind"].lower() or (spoken and spoken == words_of(row["label"]))}


def _platforms_for_word(tctx: ToolCtx, meta: NgMetadata, word: str) -> dict[str, str]:
    """The platforms a word names, and how: a platform key or name, a class, a kind of the platform, or a catalog
    word. A catalog family is not one of them: its key is the key of one member platform and names that platform
    only ('linux' is the OS Agent, never also IBM i). The family stays visible on each row it belongs to."""
    wanted = word.casefold().strip()
    spoken = words_of(word)
    found: dict[str, str] = {}

    def take(platform: str, how: str) -> None:
        if platform in meta.platforms:
            found.setdefault(platform, how)

    for platform, info in sorted(meta.platforms.items()):
        if wanted == platform.lower() or (spoken and spoken == words_of(info.name)):
            take(platform, "platform")
    for class_, entry in sorted(meta.classes.items()):
        if wanted == class_.lower() or (spoken and spoken == words_of(entry["label"])):
            for platform, info in sorted(meta.platforms.items()):
                if info.class_ == class_:
                    take(platform, "class")
    # a word that names a kind names that kind wherever NG records it: its key, on every platform that has it - never
    # only the platform whose label happens to spell the word ("virtual machine" is the kind vm, not one platform)
    named = kinds_named(meta, word)
    for platform in sorted(meta.platforms):
        if named & set(meta.kind_keys(platform)):
            take(platform, "kind")
    for platform in tctx.catalog.platforms_by_word(word):
        take(platform, "catalog")
    for platform, _kind in tctx.catalog.kinds_by_word(word):
        take(platform, "catalog kind")
    return found


@tool("platforms")
@reads_ng
def platforms(tctx: ToolCtx, store: RefStore, ng: NgClient, args: dict[str, Any]) -> ToolAnswer:
    meta = ng_metadata(tctx, ng)
    kinds = meta.all_kinds()
    families = tctx.catalog.platform_families()
    family_of: dict[str, str] = {}
    for family, members in sorted(families.items()):
        for member in members:
            family_of.setdefault(member, family)
    query = _text(args.get("query"))
    notes = [VOCABULARY_SAYS]
    summary: dict[str, Any] = {"platforms_total": len(meta.platforms)}
    if query:
        matched = _platforms_for_word(tctx, meta, query)
        scoped = scoped_kinds(tctx, meta, query)
        # a class or platform word with its own kind ('storage pool') comes first: that is what the words say
        matched = {**{platform: SCOPE_WORD for one in scoped for platform in one.platforms}, **matched}
        # a vendor or model of XorMon's dictionary stands for every platform its models are monitored as
        present, said_of = vendor_words_said(tctx, meta, [query], as_name=True)
        matched.update({one: "vendor" for one in present if one not in matched})
        if said_of:
            summary["vendor_platforms"] = present
            notes += said_of
        chosen = list(matched)
        summary["query"] = query
        summary["matched_by"] = matched
        named = sorted(kinds_named(meta, query))
        if named:
            summary["kinds_named"] = named
        if named and not scoped:
            having = sum(1 for how in matched.values() if how == "kind")
            notes.append(f"{query!r} names the kind {' / '.join(named)}, recorded on {having} platforms: it is a "
                         "kind, never one platform - read it as the kind across those platforms (a scope with that "
                         "kind), unless the person named a platform too.")
        if scoped:
            summary["scoped_kinds"] = [{**one.scope_words(), "platforms": list(one.platforms)} for one in scoped]
            other = [kind for kind in named if kind not in {one.kind for one in scoped}]
            said = "; ".join(f"{one.said()} on {len(one.platforms)} platform(s)" for one in scoped)
            notes.append(f"{query!r} reads as {said}."
                         + (f" The kind {' / '.join(other)} that NG labels with the same words is another platform's "
                            "own and is meant only when the person names that platform." if other else ""))
        if not chosen:
            like = [one for one in platform_suggestions(tctx, meta, query) if one["from"] == "name"]
            said = f"No platform, class or kind of this installation is named {query!r}."
            if like:
                said += (" Platforms with the word inside their name or key: "
                         + ", ".join(f"{one['platform']} ({one['name']})" for one in like) + ".")
                summary["suggestions"] = like
            notes.append(said + " " + UNKNOWN_WORD_SAYS + " " + NAME_LOOKUP_NEXT)
    else:
        chosen = sorted(meta.platforms, key=lambda one: (meta.platforms[one].class_, one))
    rows: list[dict[str, Any]] = []
    used = 0
    for platform in chosen:
        info = meta.platforms[platform]
        row = {"platform": platform, "name": info.name, "class": info.class_, "kinds": kinds.get(platform, []),
               "family": family_of.get(platform)}
        cost = json_bytes(row) + 1
        if rows and used + cost > PLATFORMS_BUDGET_BYTES:
            break
        rows.append(row)
        used += cost
    if len(rows) < len(chosen):
        notes.append(f"{len(chosen)} platforms match; the first {len(rows)} are listed to stay within one answer. "
                     "Ask with query (a platform, class or kind word) for the rest.")
    summary["platforms_listed"] = len(rows)
    return ToolAnswer(tool="platforms", summary=summary, extras={"platforms": rows, "families": sorted(families)},
                      notes=notes)


# ----------------------------------------------------------------------------- devices

def _device_rows(ng: NgClient, class_: str | None, platform: str | None) -> tuple[list[dict[str, Any]], int]:
    """Every device row NG lists for the caller, narrowed by NG itself to a class or platform, and NG's count."""
    subject: dict[str, Any] = {"devices": True}
    if class_:
        subject["class"] = class_
    if platform:
        subject["hw_type"] = platform
    rows, count, _data = _read_items(ng, {"subject": subject}, [], [], MAX_SELECTION_ROWS)
    return rows, count


def read_devices(ng: NgClient, class_: str | None = None, platform: str | None = None) -> list[Hit]:
    """The devices NG's own screens list for the caller - of every class, also those under a group or a manager -
    narrowed by NG to a class or platform; NG's bookkeeping rows and rows that cannot be objects are left out."""
    rows, _count = _device_rows(ng, class_, platform)
    return [hit for hit in (listed_hit(row) for row in rows) if hit is not None]


@tool("devices")
@reads_ng
def devices(tctx: ToolCtx, store: RefStore, ng: NgClient, args: dict[str, Any]) -> ToolAnswer:
    """The devices NG lists for the caller, narrowed by NG to a class or platform."""
    class_ = _key_word(args.get("class"))
    platform = _key_word(args.get("platform"))
    meta = None
    also: list[AlsoPlatform] = []
    class_notes: list[str] = []
    if class_ or platform:
        meta = ng_metadata(tctx, ng)
        check_scope_words(tctx, meta, class_, [platform] if platform else [], single=True, ng=ng)
        if platform:
            own = meta.class_of(platform)
            if class_ and own and own != class_:
                # a platform says its class (check_scope): the class word beside it is read as the platform's own
                class_notes.append(f"The class {class_!r} sent beside the platform is not its own; NG lists "
                                   f"{platform} under {own}, so the devices were read under {own}.")
                class_ = own
            also = also_platforms(tctx, meta, [platform], ng=ng)
    rows, count = _device_rows(ng, class_ or None, platform or None)
    hits: list[Hit] = []
    dropped = 0
    for row in rows:
        if bookkeeping_row(row):
            continue
        hit = hit_of(row)
        if hit is None:
            dropped += 1
            continue
        hits.append(hit)
    complete = len(rows) >= count
    whole = whole_name(tctx, store, ng, list(dict.fromkeys((hit.platform, hit.kind) for hit in hits)), also) \
        if platform and complete and meta is not None else None
    if whole is not None:
        count = _read_whole_name(ng, whole, hits)
        complete = len(hits) >= count
        also = [one for one in also if one.platform not in {platform for platform, _kind in whole.grains}]
        class_notes.append(whole.note(meta, False))
    notes = class_notes + ([f"{dropped} rows NG answered without an id, a platform or a kind were left out."]
                           if dropped else [])
    note = None if complete else f"NG counts {count} devices; the first {len(rows)} were read."
    beside: dict[str, Any] = {}
    if class_ and not platform and meta is not None:
        # the devices of a class are one reading of a word that may name a kind too ('containers'): said beside
        beside, more = said_beside(tctx, meta, class_=class_, platforms=_class_platforms(meta, class_))
        notes += more
    total = len(hits) if complete else count
    return listing_answer(tctx, store, ng, tool_name="devices", args=args, hits=hits, total=total, complete=complete,
                          scope={"class": class_ or None, "platform": platform or None}, note=note,
                          extras={"count": total}, empty_key="devices", meta=meta, also=also, notes=notes,
                          row_kind="device", beside=beside or None,
                          coverage=whole.coverage() if whole is not None else None)


def _read_whole_name(ng: NgClient, whole: WholeName, hits: list[Hit]) -> int:
    """Adds the name's objects the hits do not hold yet, and gives the whole name's count."""
    held = {(hit.platform, hit.kind) for hit in hits}
    seen = {hit.item_id for hit in hits}
    total = len(hits)
    for platform, kind in whole.grains:
        if (platform, kind) in held:
            continue
        rows, count, _data = _read_items(ng, {"subject": {"subsystem": kind, "hw_type": platform}}, [], [],
                                         MAX_SELECTION_ROWS - len(hits))
        total += count
        for row in rows:
            if bookkeeping_row(row):
                total -= 1
                continue
            hit = hit_of(row)
            if hit is not None and (hit.platform, hit.kind) == (platform, kind) and hit.item_id not in seen:
                seen.add(hit.item_id)
                hits.append(hit)
    return total
