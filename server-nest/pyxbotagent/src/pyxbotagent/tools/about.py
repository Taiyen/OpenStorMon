"""What this assistant can do, built entirely from what the caller's key sees in NG, NG's own metadata, and which
tools are registered (QUESTION_KINDS/PLUMBING, checked by a test) - never a hand-written list. Example questions
use only labels/objects already known (one the conversation holds); nothing is invented or searched for."""

from __future__ import annotations

import string
from collections import Counter
from dataclasses import dataclass
from types import SimpleNamespace
from typing import Any, Callable, Iterable, Literal

from ..catalog.metadata import grain_default_of
from ..compose.names import VIEW_KINDS, measure_name
from ..compose.plain import program_words
from ..core.envelope import EmptyMeaning, RefsOut, ToolAnswer
from ..core.errors import NgError, Refusal
from ..core.protocols import NgClient, RefStore, ToolCtx
from ..core.refs import Column, Freshness, ObjectRef, Recipe, Result, Subject, pending_data
from ..core.words import words_of
from .connections import read_connections
from .identity import NgMetadata, check_scope_words, ng_metadata, read_devices, reads_ng
from .registry import REGISTRY, Registry
from .state import collecting_platforms

__all__ = [
    "QuestionKind", "QUESTION_KINDS", "PLUMBING", "SIGNATURE", "TOOL_NAME", "SEEN_BY_OWN", "SEEN_BY_SHARED",
    "AREAS_COUNT", "KINDS_COUNT", "about", "register", "offered_kinds", "limits_for", "registered_tools",
    "mapped_tools", "examples_for", "seen_by", "listed", "plural", "sayable", "held_object", "inventory_examples",
    "metric_label", "spread_examples", "installation_examples", "MAX_SPREAD", "ESTATE_KEYS",
]

TOOL_NAME = "about"
#: The most kinds of one platform an answer carries (NG's order); a platform that records more says how many.
MAX_KINDS = 60
#: How the numbers of an answer are meant, for the model and the log.
AREAS_COUNT = "devices NG lists for the caller's key, per platform"
KINDS_COUNT = "kinds NG records for the platform; the objects of each kind are not counted"
#: Whose view the numbers are - the caller's own key, or a key every user shares (then said on the chat's first block too).
SEEN_BY_OWN = "your account"
SEEN_BY_SHARED = "the shared key I read NG with"
#: What the model is told beside the answer.
ABOUT_SAYS = ("When the person asked what this chat can do or what they can ask, this answer is told by the about "
              "template, word for word: end the turn with one about draft over this result and do not restate it in "
              "other words. For a question about data it is only the map of what to read next: read the kind or "
              "platform the question names (capabilities, list_objects); this map alone is never a reason for "
              "unsupported. The numbers are devices the caller's key sees, not all objects; the kinds of a platform "
              "are what NG records for it, not counted.")


@dataclass(frozen=True)
class QuestionKind:
    """One askable kind of question and the tools that answer it. `says` fills {parts} from registered tools' own
    words (joined by `joiner`); `example` is filled from {platform}/{kinds}/{metric}/{name} and dropped if any
    field is missing."""

    key: str
    section: Literal["ask", "also"]
    says: str
    tools: tuple[str, ...]
    parts: tuple[tuple[str, str], ...] = ()
    joiner: str = "and"
    example: str | None = None

    def offered(self, registered: Iterable[str]) -> bool:
        held = set(registered)
        return any(tool in held for tool in self.tools)

    def said(self, registered: Iterable[str]) -> str | None:
        held = set(registered)
        if not self.offered(held):
            return None
        if not self.parts:
            return self.says
        words = list(dict.fromkeys(words for tool, words in self.parts if tool in held))
        return self.says.format(parts=listed(words, self.joiner)) if words else None


#: The kinds of questions, in the order they are told. Each is offered only when one of its tools is registered.
QUESTION_KINDS: tuple[QuestionKind, ...] = (
    QuestionKind("list", "ask", "list things", ("list_objects", "devices"),
                 example="list all {platform} {kinds}"),
    QuestionKind("count", "ask", "count them", ("list_objects", "devices", "aggregate_objects"),
                 example="how many {platform} {kinds} are there?"),
    QuestionKind("find", "ask", "find an object {parts}", ("search_objects", "find_by_address"),
                 parts=(("search_objects", "by name"),
                        ("find_by_address", "by IP address, address range or subnet")),
                 joiner="or", example="find {name}"),
    QuestionKind("value", "ask", "read a single value of a metric over a period", ("read_metrics",),
                 example="what was the average {metric} of {name} yesterday?"),
    QuestionKind("capacity_table", "ask", "list pools, datastores or other storage with total, used and free capacity over a period",
                 ("read_capacity_table",)),
    QuestionKind("table", "ask", "read metrics and current configuration together as a table", ("read_table",)),
    QuestionKind("rank", "ask", "rank objects or show the top N", ("read_metrics",),
                 example="top 5 {platform} {kinds} by {metric} this week"),
    QuestionKind("compare", "ask", "compare objects or two periods", ("read_metrics",),
                 example="compare the {metric} of {name} this week with last week"),
    QuestionKind("trend", "ask", "show a trend over time", ("read_series",),
                 example="show the {metric} of {name} over the last 7 days"),
    QuestionKind("spread", "ask", "show how the values spread across a set", ("distribution",),
                 example="how is {metric} spread across {platform} {kinds}?"),
    QuestionKind("filter", "ask", "{parts}", ("narrow_selection", "combine_selections"),
                 parts=(("narrow_selection", "filter a set by a condition"),
                        ("combine_selections", "combine two sets"))),
    QuestionKind("configuration", "ask", "read configuration properties", ("read_properties",),
                 example="show the configuration of {name}"),
    QuestionKind("measures", "ask", "say which metrics and properties an object has", ("capabilities",),
                 example="which metrics does {name} have?"),
    QuestionKind("relations", "ask", "explore {parts}", ("relations", "topology", "list_topology_types"),
                 parts=(("relations", "relationships"), ("topology", "topology"),
                        ("list_topology_types", "topology")),
                 example="what are the parents of {name}?"),
    QuestionKind("per_parent", "ask", "compute one figure per object over the objects related to it, such as VMs per "
                 "cluster or vCPU per host against its cores", ("aggregate_related",)),
    QuestionKind("platforms", "ask", "say which systems and object types are monitored here", ("platforms",)),
    QuestionKind("alerts", "also", "{parts}", ("alerts_active", "alert_events", "alert_rules"),
                 parts=(("alerts_active", "the alerts active now"), ("alert_events", "the alert history"),
                        ("alert_rules", "the alert rules")),
                 example="which alerts are active on {name}?"),
    QuestionKind("health", "also", "{parts}", ("health", "data_status", "health_history"),
                 parts=(("health", "the health status NG keeps, with its reason"),
                        ("data_status", "whether NG collects an object's data, and since when it does not"),
                        ("health_history", "the health problems NG recorded over a period")),
                 example="what is the health of {name}?"),
    QuestionKind("vendor_events", "also", "the events and alerts devices report themselves", ("platform_events",)),
    QuestionKind("logs", "also", "log lines", ("logs",)),
    QuestionKind("changes", "also", "the configuration changes NG's Change Tracker recorded",
                 ("configuration_changes",)),
    QuestionKind("advice", "also", "NG's sizing advice", ("advisor",)),
    QuestionKind("forecast", "also", "NG's capacity forecasts", ("capacity_forecast",)),
    QuestionKind("groups", "also", "{parts}", ("tags", "custom_groups", "reports"),
                 parts=(("tags", "tags"), ("custom_groups", "custom groups"),
                        ("reports", "scheduled reports and who they are emailed to"))),
    QuestionKind("manual", "also", "the product manual", ("search_docs",)),
)

#: Tools that aren't their own question kind: they act on an existing answer, end the turn, or are this tool itself.
PLUMBING: dict[str, str] = {
    "pick_from_result": "picks one row of an answer already read",
    "reload_result": "reads an answer again whose data expired",
    "read_selection": "pages through a set already read",
    "read_result": "pages through an answer already read",
    "compose_answer": "ends every turn",
    "find_concepts": "looks up what NG calls the person's words before a read",
    TOOL_NAME: "is this answer itself",
}


def mapped_tools() -> set[str]:
    """Every tool named by a question kind or by PLUMBING."""
    return {tool for kind in QUESTION_KINDS for tool in kind.tools} | set(PLUMBING)


def registered_tools() -> list[str]:
    return REGISTRY.names()


def offered_kinds(registered: Iterable[str]) -> list[dict[str, Any]]:
    """The question kinds the registered tools answer, in order: {key, section, says}."""
    held = list(registered)
    out: list[dict[str, Any]] = []
    for kind in QUESTION_KINDS:
        said = kind.said(held)
        if said:
            out.append({"key": kind.key, "section": kind.section, "says": said})
    return out


def seen_by(ng: Any) -> str:
    """Whose view NG answers with through this client: the caller's own key, or a key every user shares."""
    return SEEN_BY_OWN if getattr(ng, "source", "credentials") == "credentials" else SEEN_BY_SHARED


def limits_for(registered: Iterable[str], who: str = SEEN_BY_OWN) -> list[str]:
    """The service's limits/disclaimers as sentences, adjusted to which tools are registered (forecasting, docs, whose key is used)."""
    held = set(registered)
    out = [
        "I only read NG; I never change a setting, an alert rule, a group or a report.",
        "I don't diagnose causes; I say what NG recorded, not why.",
        "I don't detect anomalies or judge what is normal.",
    ]
    if {"advisor", "capacity_forecast"} & held:
        out.append("Forecasts and sizing advice are NG's own; I make none of my own.")
    else:
        out.append("I don't forecast capacity or give sizing advice.")
    if "search_docs" not in held:
        out.append("I don't explain how to use the product or what a term means.")
    if who == SEEN_BY_OWN:
        out.append("I see only what your account may see in NG.")
    else:
        out.append("I read NG with a key every user shares, so I see what that key may see, not what your own "
                   "access rights allow.")
    return out


#: Signature carried in tools.json; kept here too so a test can check the two match.
SIGNATURE: dict[str, Any] = {
    "type": "object",
    "description": "Signature of the tool 'about': input is what the model sends, output_extras what the "
                   "ToolAnswer.extras carries.",
    "properties": {
        "input": {
            "type": "object",
            "properties": {
                "class": {"anyOf": [{"$ref": "urn:xormon:pyxbot:agent:schema:common#/$defs/ClassKey"},
                                    {"type": "null"}]},
                "platform": {"anyOf": [{"$ref": "urn:xormon:pyxbot:agent:schema:common#/$defs/PlatformKey"},
                                       {"type": "null"}]},
            },
            "additionalProperties": False,
        },
        "output_extras": {
            "type": "object",
            "properties": {
                "view": {"enum": ["installation", "class", "platform"]},
                "seen_by": {"enum": [SEEN_BY_OWN, SEEN_BY_SHARED]},
                "class": {"type": ["string", "null"]},
                "class_label": {"type": ["string", "null"]},
                "platform": {"type": ["string", "null"]},
                "platform_label": {"type": ["string", "null"]},
                "devices_seen": {"type": ["integer", "null"], "minimum": 0},
                "areas": {"type": "array", "items": {
                    "type": "object",
                    "properties": {
                        "class": {"type": "string"}, "class_label": {"type": "string"},
                        "devices": {"type": "integer", "minimum": 1},
                        "platforms": {"type": "array", "items": {
                            "type": "object",
                            "properties": {"platform": {"type": "string"}, "label": {"type": "string"},
                                           "devices": {"type": "integer", "minimum": 1}},
                            "required": ["platform", "label", "devices"],
                            "additionalProperties": False}},
                    },
                    "required": ["class", "class_label", "devices", "platforms"],
                    "additionalProperties": False}},
                "kinds": {"type": "array", "items": {
                    "type": "object",
                    "properties": {"kind": {"type": "string"}, "label": {"type": "string"}},
                    "required": ["kind", "label"],
                    "additionalProperties": False}},
                "kinds_total": {"type": ["integer", "null"], "minimum": 0},
                "connections_without_objects": {"type": "array", "items": {
                    "type": "object",
                    "properties": {"name": {"type": "string"}, "platform_label": {"type": "string"},
                                   "class_label": {"type": ["string", "null"]}},
                    "required": ["name", "platform_label", "class_label"],
                    "additionalProperties": False}},
                "capabilities": {"type": "array", "items": {
                    "type": "object",
                    "properties": {"key": {"type": "string"}, "section": {"enum": ["ask", "also"]},
                                   "says": {"type": "string"}, "example": {"type": ["string", "null"]}},
                    "required": ["key", "section", "says", "example"],
                    "additionalProperties": False}},
                "limits": {"type": "array", "items": {"type": "string"}},
                "examples": {"type": "array", "items": {"type": "string"}},
            },
            "required": ["view", "seen_by", "class", "class_label", "platform", "platform_label", "devices_seen",
                         "areas", "kinds", "kinds_total", "connections_without_objects", "capabilities", "limits",
                         "examples"],
            "additionalProperties": False,
        },
    },
    "required": ["input", "output_extras"],
    "additionalProperties": False,
    "x-ng": ["POST api/public/v1/architecture/items (subject.devices, narrowed by NG to the class or platform: the "
             "devices the key sees)",
             "GET api/public/v1/connections (the configured connections of the same scope; none from an NG without "
             "the door)",
             "GET api/public/v1/architecture/classes (cached)",
             "GET api/public/v1/architecture/class/:class/hw_types (cached)",
             "GET api/public/v1/architecture/class/:class/hw_type/:hw_type/subsystems (cached)",
             "GET api/public/v1/architecture/class/:class/hw_type/:hw_type/subsystem/:subsystem/metrics "
             "(cached, the example's kind only)"],
    "x-code": ["question kinds from the registered tools",
               "example questions name only an object the conversation holds; the inventory is never searched"],
    "x-claims": ["about"],
    "x-stage": "S1",
    "x-area": "help",
    "x-summary": "Says what you can ask here and what this assistant does not do.",
}


def register(registry: Registry = REGISTRY) -> None:
    """Registers the tool (idempotent); kept separate from import so tests can build their own registry."""
    if TOOL_NAME in registry:
        return
    registry.tool(TOOL_NAME)(about)


def listed(words: Iterable[str], joiner: str = "and") -> str:
    """'a', 'a and b', 'a, b and c'."""
    items = [one for one in words if one]
    if len(items) <= 1:
        return "".join(items)
    return f"{', '.join(items[:-1])} {joiner} {items[-1]}"


def plural(label: str) -> str:
    """Pluralizes a label for an example question ('VM'->'VMs', 'Library'->'Libraries'); falls back to '<label> objects' if unclear."""
    text = label.strip()
    if not text:
        return text
    last = text[-1]
    if not last.isalpha():
        return f"{text} objects"
    if last in "sS":
        return text
    lower = text.lower()
    if lower.endswith(("ch", "sh", "x", "z")):
        return text + "es"
    if lower.endswith("y") and len(lower) > 1 and lower[-2] not in "aeiou":
        return text[:-1] + "ies"
    return text + "s"


def _text(value: Any) -> str:
    return "" if value is None else " ".join(str(value).split())


def _key(value: Any) -> str:
    return _text(value).lower()


def sayable(name: str) -> bool:
    """True when a name is safe to put in a sentence: non-empty, one line, and not something the plain-text gate would mistake for program internals (an id, a ref, a tool name)."""
    return bool(name) and "\n" not in name and '"' not in name and not program_words(name)


def _fields(template: str) -> set[str]:
    return {field for _text_part, field, _spec, _conv in string.Formatter().parse(template) if field}


def examples_for(registered: Iterable[str], names: dict[str, str | None]) -> dict[str, str]:
    """Kind key -> its example question, for the offered kinds whose example needs only fields NG gave."""
    held = list(registered)
    given = {key: value for key, value in names.items() if value}
    out: dict[str, str] = {}
    for kind in QUESTION_KINDS:
        if kind.example is None or not kind.offered(held):
            continue
        if _fields(kind.example) <= set(given):
            out[kind.key] = kind.example.format(**given)
    return out


def _metric_label(tctx: ToolCtx, meta: NgMetadata, platform: str, kind: str) -> str | None:
    """A metric label for the grain (the catalog's default if NG records it, else the first labelled one in NG's
    order); None if NG gave nothing usable, which just drops that example question."""
    try:
        rows = meta.view.metrics(platform, kind)
    except NgError:
        return None
    named: list[tuple[str, str]] = []
    for row in rows:
        key, label = _text(row.get("metric")), _text(row.get("label"))
        if not key or not label:
            continue
        name = measure_name(SimpleNamespace(ref=key, key=key, label=label, shortcut=_text(row.get("shortcut")),
                                            long_label=_text(row.get("long_label")) or None,
                                            family=None))  # type: ignore[arg-type]
        if sayable(name):
            named.append((key, name))
    if not named:
        return None
    default = tctx.catalog.default_measure(platform, kind)
    return next((name for key, name in named if key == default), named[0][1])


#: The name other modules read a grain's example metric by.
metric_label = _metric_label


def _kind_label(meta: NgMetadata, platform: str, kind: str) -> str | None:
    """NG's label of a kind, for example questions only; None when NG did not answer or does not list it."""
    try:
        rows = meta.kinds_of(platform)
    except NgError:
        return None
    return next((row["label"] for row in rows if row["kind"] == kind and row["label"]), None)


def _usual_metric_label(meta: NgMetadata, platform: str, kind: str) -> str | None:
    """The label of the measure NG marks as the kind's usual one (grain_default); None when it marks none."""
    try:
        rows = meta.view.metrics(platform, kind)
    except NgError:
        return None
    key = grain_default_of(rows)
    row = next((one for one in rows if _text(one.get("metric")) == key), None) if key else None
    if row is None or not _text(row.get("label")):
        return None
    name = measure_name(SimpleNamespace(ref=key, key=key, label=_text(row.get("label")),
                                        shortcut=_text(row.get("shortcut")),
                                        long_label=_text(row.get("long_label")) or None,
                                        family=None))  # type: ignore[arg-type]
    return name if sayable(name) else None


#: The most example questions of the whole installation the chat window offers.
MAX_SPREAD = 4
#: The kinds of question the window offers first: a list and a count always, a ranking where a usual metric has data.
SPREAD_ORDER = ("list", "count", "rank")
#: The example questions of the whole installation that name no object, in the order the about answer tells them.
ESTATE_KEYS = tuple(kind.key for kind in QUESTION_KINDS if kind.example and "name" not in _fields(kind.example))
#: The fewest objects of a kind a ranking or a spread is offered over.
MIN_SET = 2


def _words_of(label: str | None) -> frozenset[str]:
    return frozenset(words_of(label or ""))


@dataclass(frozen=True)
class _Apart:
    """The names of every platform NG lists and the labels of their kinds, as words, to tell what a question names."""

    names: dict[str, frozenset[str]]
    kinds: dict[str, frozenset[frozenset[str]]]

    def clashes(self, platform: str) -> bool:
        """True when the platform's name reads as another platform, a kind of another, or one of its own kinds."""
        words = self.names.get(platform)
        if not words:
            return False
        # the name reads as an own kind whose label is only a part of it, whatever kind the question adds
        if any(kind and kind < words for kind in self.kinds.get(platform, frozenset())):
            return True
        return any(one <= words or words in self.kinds.get(other, frozenset())
                   for other, one in self.names.items() if other != platform)

    def as_other(self, platform: str, label: str | None) -> bool:
        """True when the kind's label reads as the name of another platform."""
        words, own = _words_of(label), self.names.get(platform)
        return bool(words) and any(one == words for one in self.names.values() if one != own)

    def nested(self, platform: str, label: str | None) -> bool:
        """True when a platform whose name holds this one's records a kind of the same label."""
        own, words = self.names.get(platform) or frozenset(), _words_of(label)
        return bool(own) and any(own < one and words in self.kinds.get(other, frozenset())
                                 for other, one in self.names.items() if other != platform)

    def one_way(self, platform: str, label: str | None) -> bool:
        """True when the platform's name with this kind's label names nothing else NG lists."""
        return not (self.clashes(platform) or self.as_other(platform, label) or self.nested(platform, label))


def _read_apart(meta: NgMetadata, platforms: Iterable[str]) -> _Apart:
    """Every platform NG lists, and the ones given, with the labels of their kinds."""
    platforms = list(platforms)
    try:
        meta.all_kinds()
    except NgError:
        pass  # the platforms whose kinds NG did not give are compared by their names only
    # a person may name any platform or kind NG lists, monitored here or not, so all of them are compared
    names = {platform: _words_of(meta.name_of(platform)) for platform in [*meta.platforms, *platforms]}
    kinds: dict[str, frozenset[frozenset[str]]] = {}
    for platform in meta.platforms:
        try:
            kinds[platform] = frozenset(_words_of(row["label"]) for row in meta.kinds_of(platform))
        except NgError:
            kinds[platform] = frozenset()
    return _Apart({platform: words for platform, words in names.items() if words}, kinds)


def spread_examples(tctx: ToolCtx, meta: NgMetadata, registered: Iterable[str], by_grain: Counter[tuple[str, str]],
                    collecting: Callable[[], set[str] | None], *, keys: Iterable[str] = SPREAD_ORDER,
                    fill: bool = True) -> list[tuple[str, str]]:
    """Example questions spread over the installation's platforms, busiest first, each worded to be read one way."""
    held = list(registered)
    own = [grain for grain in by_grain if grain not in VIEW_KINDS] or list(by_grain)
    apart = _read_apart(meta, {platform for platform, _kind in own})
    ordered = sorted(own, key=lambda grain: (-by_grain[grain], meta.name_of(grain[0]).casefold(), grain[1]))
    clean: list[tuple[str, str]] = []
    held_back: list[tuple[str, str]] = []
    for platform, kind in ordered:
        label = _kind_label(meta, platform, kind)
        fields = _fields_for(tctx, meta, platform, kind, None, metric=False)
        if apart.clashes(platform) or apart.as_other(platform, label) or not (fields["platform"] and fields["kinds"]):
            continue
        # a kind that a platform named around this one records too may read as both, so it comes last
        chosen = held_back if apart.nested(platform, label) else clean
        if not any(one[0] == platform for one in chosen):
            chosen.append((platform, kind))  # the busiest kind of each platform
    grains = clean or held_back
    out: list[tuple[str, str]] = []
    used: set[str] = set()
    fresh: list[set[str] | None] = []

    def collects(platform: str) -> bool:
        if not fresh:
            fresh.append(collecting())
        return fresh[0] is not None and platform in fresh[0]

    def offer(key: str, *, new_only: bool = False) -> bool:
        template = next((kind.example for kind in QUESTION_KINDS if kind.key == key), None) or ""
        metric = "metric" in _fields(template)
        for platform, kind in sorted(grains, key=lambda one: one[0] in used):
            if (new_only and platform in used) or (metric and by_grain[(platform, kind)] < MIN_SET):
                continue
            fields = _fields_for(tctx, meta, platform, kind, None, metric=False)
            if metric:
                fields["metric"] = _usual_metric_label(meta, platform, kind)
                if not fields["metric"] or not collects(platform):
                    continue
            said = examples_for(held, fields).get(key)
            if said:
                out.append((key, said))
                used.add(platform)
                return True
        return False

    for key in keys:
        offer(key)
    if fill:
        # the rest of the room goes to platforms not asked about yet
        for key in ("list", "count") * MAX_SPREAD:
            if len(out) >= MAX_SPREAD or not offer(key, new_only=True):
                break
        return out[:MAX_SPREAD]
    return out


def installation_examples(tctx: ToolCtx, ng: NgClient, meta: NgMetadata, registered: Iterable[str],
                          by_grain: Counter[tuple[str, str]], *, keys: Iterable[str] = SPREAD_ORDER,
                          fill: bool = True) -> list[tuple[str, str]]:
    """NG's status page is read only once a metric example needs it."""
    return spread_examples(tctx, meta, registered, by_grain, lambda: collecting_platforms(ng), keys=keys, fill=fill)


def _areas(meta: NgMetadata, hits: list[Any]) -> tuple[list[dict[str, Any]], Counter[tuple[str, str]]]:
    """Areas (classes) with their platforms and device counts, busiest first, and the devices per grain."""
    by_platform: Counter[str] = Counter()
    by_grain: Counter[tuple[str, str]] = Counter()
    class_of: dict[str, str] = {}
    for hit in hits:
        class_ = hit.class_ or meta.class_of(hit.platform)
        if not class_:
            continue
        by_platform[hit.platform] += 1
        by_grain[(hit.platform, hit.kind)] += 1
        class_of.setdefault(hit.platform, class_)
    grouped: dict[str, list[dict[str, Any]]] = {}
    for platform, count in by_platform.items():
        label = meta.name_of(platform)
        grouped.setdefault(class_of[platform], []).append(
            {"platform": platform, "label": label if sayable(label) else platform, "devices": count})
    order = {key: index for index, key in enumerate(meta.classes)}
    areas = []
    for class_, platforms in grouped.items():
        platforms.sort(key=lambda row: (-row["devices"], row["label"].casefold()))
        label = (meta.classes.get(class_) or {}).get("label") or class_
        areas.append({"class": class_, "class_label": label, "devices": sum(row["devices"] for row in platforms),
                      "platforms": platforms})
    areas.sort(key=lambda area: (-area["devices"], order.get(area["class"], len(order)), area["class"]))
    return areas, by_grain


def _own_kind(meta: NgMetadata, platform: str, apart: _Apart) -> str | None:
    """The first own kind of a platform in NG's order whose label, said with the platform's name, names nothing else."""
    kinds = meta.kind_keys(platform)
    own = [kind for kind in kinds if (platform, kind) not in VIEW_KINDS] or kinds
    labels = {kind: _kind_label(meta, platform, kind) or "" for kind in own}
    return next((kind for kind in own if sayable(labels[kind]) and apart.one_way(platform, labels[kind])), None)


def held_object(store: RefStore, tctx: ToolCtx, meta: NgMetadata, *, class_: str | None = None,
                platform: str | None = None) -> ObjectRef | None:
    """The newest confirmed/determined object the conversation already holds (candidates last resort), matching the
    asked class/platform and sayable; None if it holds none - the inventory is never searched."""
    try:
        held = list(store.list_object_refs(tctx.call))
    except Refusal:
        return None
    fits = [obj for obj in held if sayable(obj.name)
            and (platform is None or obj.platform == platform)
            and (class_ is None or (obj.class_ or meta.class_of(obj.platform)) == class_)]
    settled = [obj for obj in fits if obj.status != "candidate"]
    chosen = settled or fits
    return chosen[-1] if chosen else None


def _fields_for(tctx: ToolCtx, meta: NgMetadata, platform: str, kind: str,
                name: str | None, *, metric: bool = True) -> dict[str, str | None]:
    """Fields to fill an example question from one grain: NG's platform/kind labels, a metric for it, and the held object's name (or none)."""
    label = meta.name_of(platform)
    kind_label = _kind_label(meta, platform, kind)
    return {"platform": label if sayable(label) else None,
            "kinds": plural(kind_label) if kind_label and sayable(kind_label) else None, "name": name,
            "metric": _metric_label(tctx, meta, platform, kind) if metric else None}


def inventory_examples(tctx: ToolCtx, ng: NgClient, meta: NgMetadata, registered: Iterable[str]) -> dict[str, str]:
    """Example questions of the whole installation when the conversation holds no object, never with a name."""
    _areas_seen, by_grain = _areas(meta, read_devices(ng))
    return dict(installation_examples(tctx, ng, meta, registered, by_grain, keys=ESTATE_KEYS, fill=False))


def _estate_view(tctx: ToolCtx, store: RefStore, ng: NgClient, meta: NgMetadata, class_: str | None,
                 registered: list[str], notes: list[str]) -> dict[str, Any]:
    hits = read_devices(ng, class_=class_ or None)
    areas, by_grain = _areas(meta, hits)
    obj = held_object(store, tctx, meta, class_=class_ or None)
    fields: dict[str, str | None] = {}
    examples = None
    if obj is not None:
        fields = _fields_for(tctx, meta, obj.platform, obj.kind, obj.name)
        if not _read_apart(meta, [obj.platform]).one_way(obj.platform, _kind_label(meta, obj.platform, obj.kind)):
            fields["platform"] = None
        examples = examples_for(registered, fields)
        if by_grain and not set(ESTATE_KEYS) & set(examples):
            # the questions by the object's name stay; the ones by a platform come from the installation instead
            examples.update(installation_examples(tctx, ng, meta, registered, by_grain, keys=ESTATE_KEYS, fill=False))
    elif by_grain:
        examples = dict(installation_examples(tctx, ng, meta, registered, by_grain, keys=ESTATE_KEYS, fill=False))
    class_label = (meta.classes.get(class_) or {}).get("label") if class_ else None
    return _payload("class" if class_ else "installation", registered, fields, who=seen_by(ng),
                    class_=class_ or None, class_label=class_label or class_ or None,
                    devices_seen=sum(area["devices"] for area in areas), areas=areas,
                    connections=_without_objects(ng, notes, class_=class_ or None), examples=examples)


def _platform_view(tctx: ToolCtx, store: RefStore, ng: NgClient, meta: NgMetadata, platform: str,
                   registered: list[str]) -> tuple[dict[str, Any], list[str]]:
    class_ = meta.class_of(platform)
    notes: list[str] = []
    hits = read_devices(ng, platform=platform)
    recorded = meta.kinds_of(platform)
    if len(recorded) > MAX_KINDS:
        notes.append(f"NG records {len(recorded)} kinds for this platform; the first {MAX_KINDS} in NG's order are "
                     "listed.")
    kinds = [{"kind": row["kind"], "label": row["label"] if sayable(row["label"]) else row["kind"]}
             for row in recorded[:MAX_KINDS]]
    apart = _read_apart(meta, [platform])
    obj = held_object(store, tctx, meta, platform=platform)
    fields: dict[str, str | None] = {}
    if obj is not None:
        fields = _fields_for(tctx, meta, platform, obj.kind, obj.name)
        if not apart.one_way(platform, _kind_label(meta, platform, obj.kind)):
            fields["platform"] = None
    examples = examples_for(registered, fields)
    if not set(ESTATE_KEYS) & set(examples):
        kind = _own_kind(meta, platform, apart)
        if kind is not None:
            examples = {**examples_for(registered, _fields_for(tctx, meta, platform, kind, None)), **examples}
    platform_label = meta.name_of(platform)
    class_label = (meta.classes.get(class_ or "") or {}).get("label") if class_ else None
    payload = _payload("platform", registered, fields, who=seen_by(ng), class_=class_,
                       class_label=class_label or class_, platform=platform,
                       platform_label=platform_label if sayable(platform_label) else platform,
                       devices_seen=len(hits), kinds=kinds, kinds_total=len(recorded),
                       connections=_without_objects(ng, notes, platform=platform), examples=examples)
    return payload, notes


def _payload(view: str, registered: list[str], fields: dict[str, str | None], *, who: str,
             class_: str | None = None, class_label: str | None = None, platform: str | None = None,
             platform_label: str | None = None, devices_seen: int | None = None,
             areas: list[dict[str, Any]] | None = None, kinds: list[dict[str, Any]] | None = None,
             kinds_total: int | None = None, connections: list[dict[str, Any]] | None = None,
             examples: dict[str, str] | None = None) -> dict[str, Any]:
    examples = examples_for(registered, fields) if examples is None else examples
    capabilities = [{**one, "example": examples.get(one["key"])} for one in offered_kinds(registered)]
    return {"view": view, "seen_by": who, "class": class_, "class_label": class_label, "platform": platform,
            "platform_label": platform_label, "devices_seen": devices_seen, "areas": list(areas or []),
            "kinds": list(kinds or []), "kinds_total": kinds_total,
            "connections_without_objects": list(connections or []), "capabilities": capabilities,
            "limits": limits_for(registered, who),
            "examples": [one["example"] for one in capabilities if one["example"]]}


def _without_objects(ng: NgClient, notes: list[str], *, class_: str | None = None,
                     platform: str | None = None) -> list[dict[str, Any]]:
    """The configured connections of the scope that brought no object yet, as NG names them."""
    try:
        found = read_connections(ng, class_=class_, platform=platform)
    except NgError:
        notes.append("NG did not answer which configured connections have no objects yet; that line is left out.")
        return []
    return [{"name": one.name, "platform_label": one.platform_label if sayable(one.platform_label or "")
             else one.platform, "class_label": one.class_label if sayable(one.class_label or "") else None}
            for one in found if not one.objects and sayable(one.name)]


_AREA_COLUMNS = [Column(key="class_label", label="Area", kind="text"),
                 Column(key="label", label="Platform", kind="text"),
                 Column(key="devices", label="Devices", kind="number")]
_KIND_COLUMNS = [Column(key="label", label="Kind", kind="text")]


def _empty(payload: dict[str, Any]) -> EmptyMeaning | None:
    """What an answer with nothing seen means: the key sees nothing there, which is not that nothing is there."""
    view = payload["view"]
    who = payload["seen_by"][:1].upper() + payload["seen_by"][1:]
    if view == "platform" and not payload["devices_seen"]:
        return EmptyMeaning(statement=f"{who} sees no {payload['platform_label']} devices.",
                            does_not_mean=["none exist", "the platform is not monitored"])
    if view == "class" and not payload["areas"]:
        return EmptyMeaning(statement=f"{who} sees no devices in the {payload['class_label']} area.",
                            does_not_mean=["none exist", "the area is not monitored"])
    if view == "installation" and not payload["areas"]:
        return EmptyMeaning(statement=f"{who} sees no monitored devices in this installation.",
                            does_not_mean=["nothing is monitored"])
    return None


@reads_ng
def about(tctx: ToolCtx, store: RefStore, ng: NgClient, args: dict[str, Any]) -> ToolAnswer:
    """What the caller can ask about: the whole installation, one class, or one platform."""
    if ng is None:
        raise Refusal("ng_not_configured", "The public API is not configured for this call, so nothing can be read "
                                           "about what is monitored.")
    class_ = _key(args.get("class"))
    platform = _key(args.get("platform"))
    meta = ng_metadata(tctx, ng)
    check_scope_words(tctx, meta, class_, [platform] if platform else [], single=True, ng=ng)
    if platform:
        if class_ and meta.class_of(platform) != class_:
            raise Refusal("unknown_scope_value", f"platform {platform!r} belongs to class "
                                                 f"{meta.class_of(platform)!r}, not {class_!r}.",
                          detail={"platform": platform, "class": meta.class_of(platform)})
    registered = registered_tools()
    notes = [ABOUT_SAYS]
    if platform:
        payload, more = _platform_view(tctx, store, ng, meta, platform, registered)
        notes += more
        rows: list[dict[str, Any]] = [dict(one) for one in payload["kinds"]]
        columns, counts = _KIND_COLUMNS, KINDS_COUNT
    else:
        payload = _estate_view(tctx, store, ng, meta, class_ or None, registered, notes)
        rows = [{"class": area["class"], "class_label": area["class_label"], **one}
                for area in payload["areas"] for one in area["platforms"]]
        columns, counts = _AREA_COLUMNS, AREAS_COUNT
    empty = _empty(payload)
    summary: dict[str, Any] = {"view": payload["view"], "counts_are": counts,
                               "areas": len(payload["areas"]), "platforms": sum(len(area["platforms"])
                                                                                for area in payload["areas"]),
                               "kinds": len(payload["kinds"]), "question_kinds": len(payload["capabilities"])}
    if payload["devices_seen"] is not None:
        summary["devices_seen"] = payload["devices_seen"]

    ctx = tctx.call
    now = tctx.now_ms()
    result_ref = store.allocate_ref(ctx, "r")
    store.put_result(ctx, Result(
        ref=result_ref, tool=TOOL_NAME, recipe=Recipe(tool=TOOL_NAME, args=dict(args),
                                                      catalog_version=tctx.catalog.catalog_version()),
        subject=Subject(scope={"class": payload["class"], "platform": payload["platform"]}), shape="rows",
        columns=columns, row_count=len(rows), summary=summary, empty=empty, complete=True,
        freshness=Freshness(read_at=now), data=pending_data(now), created_at=now), {"rows": rows, "about": payload})
    return ToolAnswer(tool=TOOL_NAME, refs_out=RefsOut(result_ref=result_ref), summary=summary, empty=empty,
                      extras=payload, notes=notes)
