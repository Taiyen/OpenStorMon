"""The four kinds of refs a thread keeps: objects (o_), measures (m_ / p_), selections (s_) and results (r_)."""

from __future__ import annotations

from typing import Annotated, Any, ClassVar, Literal

from pydantic import Field, model_validator

from .bounds import json_bytes, sha256_of
from .ids import AnyRefId, MeasureRefId, ObjectRefId, ResultRefId, SelectionRefId
from .model import (TOOLS_CONTRACT, Bytes, ClassKey, EpochMs, Grain, ItemId, KindKey, NonNegInt, PlatformKey,
                    PositiveInt, SchemaVersion, Sha256Hex, ToolName, XbotModel)
from .parts import AlsoPlatform, Coverage, EmptyMeaning, Narrowed
from .period import Period, Window
from .units import printable_unit

HOUR_MS = 3_600_000
Phrase = Annotated[str, Field(max_length=200)]

ObjectStatus = Literal["candidate", "determined", "confirmed"]
#: composer_pick: confirms who is meant, not what to do with it. near_name: only ever offered, never decided.
OriginHow = Literal["named", "address", "page", "relation_of", "listed", "picked", "corrected", "composer_pick",
                    "near_name"]
VerifiedBy = Literal["search", "listing", "relation", "page", "selection_member", "user_pick", "access_check"]


class Parent(XbotModel):
    """An object NG lists above another. `platform` is NG's own for it, when the read named one: a parent may sit
    on another platform than its child (a FortiGate above its FortiSwitches)."""

    omit_when_none: ClassVar[frozenset[str]] = frozenset({"platform"})

    item_id: ItemId
    name: str
    kind: str | None = None
    platform: str | None = None


class Origin(XbotModel):
    """The link between the user's words and a ref."""

    turn_seq: PositiveInt
    how: OriginHow
    phrase: Phrase | None = None
    from_ref: AnyRefId | None = None
    matched_words: list[str] | None = None


class SummaryMeasure(XbotModel):
    ref: MeasureRefId
    label: str
    unit: str | None = None
    #: printable unit; defaults to NG's own if the caller doesn't give one.
    unit_shortcut: str | None = None

    @model_validator(mode="before")
    @classmethod
    def _printed_unit(cls, data: Any) -> Any:
        if isinstance(data, dict) and "unit_shortcut" not in data:
            data = {**data, "unit_shortcut": printable_unit(data.get("unit"))}
        return data


class ObjectRefSummary(XbotModel):
    """The short form a tool returns to the model: enough to choose, nothing to copy."""

    omit_when_none: ClassVar[frozenset[str]] = frozenset({"measures"})

    ref: ObjectRefId
    name: str
    class_: str | None = Field(default=None, alias="class")
    platform: str
    platform_label: str | None = None
    kind: str
    kind_label: str | None = None
    parent: str | None = None
    status: ObjectStatus
    measures: list[SummaryMeasure] | None = None
    ui_path: str | None = None


class ObjectRef(XbotModel):
    """One verified NG object as the thread knows it. The status is set by code only: a candidate is one of several
    unfiltered matches, determined is the only match (or the page, or a narrowing word said by the user), confirmed
    is a pick or a free-text answer that matched one candidate. A model never promotes a ref.

    `containers` are the objects NG lists once above this one, nearest first, read only when objects of the same
    name had to be told apart; None until then."""

    omit_when_none: ClassVar[frozenset[str]] = frozenset({"containers", "kind_label"})
    MAX_CONTAINERS: ClassVar[int] = 16

    ref: ObjectRefId
    item_id: ItemId
    class_: ClassKey | None = Field(default=None, alias="class")
    platform: PlatformKey
    kind: KindKey
    name: str
    parent: Parent | None = None
    containers: list[Parent] | None = None
    verified_by: VerifiedBy
    verified_at: EpochMs
    status: ObjectStatus
    candidates_found: PositiveInt
    origin: Origin
    access_checked_at: EpochMs | None = None
    kind_label: Annotated[str, Field(min_length=1, max_length=200)] | None = None

    def summary(self, *, platform_label: str | None = None, measures: list[SummaryMeasure] | None = None,
                ui_path: str | None = None, platform_name: str | None = None) -> ObjectRefSummary:
        """Short form of this ref; `platform_name` is kept as an older alias for `platform_label`."""
        return ObjectRefSummary(ref=self.ref, name=self.name, class_=self.class_, platform=self.platform,
                                platform_label=platform_label if platform_label is not None else platform_name,
                                kind=self.kind, kind_label=self.kind_label,
                                parent=self.parent.name if self.parent else None, status=self.status,
                                measures=measures, ui_path=ui_path)


class PageChart(XbotModel):
    """The chart on NG's page whose title a word matched: its title as NG writes it, whether NG draws it over the
    object's children, and whether that drawing is their total (None: NG's page decides). `members_ref` is the set of
    the children NG says that chart counts on the object it was offered for; left out when NG does not say."""

    omit_when_none: ClassVar[frozenset[str]] = frozenset({"members_ref"})

    title: Annotated[str, Field(min_length=1, max_length=200)]
    children: bool
    total: bool | None = None
    members_ref: SelectionRefId | None = None


class MeasureOrigin(XbotModel):
    """Where a measure ref came from. `turn_seq`, `how` and `phrase` are its birth: `phrase` only when the
    person's sentence said the words literally. `offered_under` is what the latest offer that listed it was narrowed
    by - capabilities' query, as the tool was sent it, whether the person's words or the assistant's - so the answer
    can offer what else that word covered; an offer without a word, or whose word matched nothing, leaves it as it
    was. `page_chart` is the chart of NG's page that latest worded offer found it under, None when it found it by
    its own name."""

    omit_when_none: ClassVar[frozenset[str]] = frozenset({"offered_under", "page_chart"})

    turn_seq: PositiveInt
    phrase: Phrase | None = None
    how: Literal["capabilities", "search", "alias", "default_of_grain", "carried"]
    offered_under: Phrase | None = None
    page_chart: PageChart | None = None


class MeasureRef(XbotModel):
    """A metric (m_) or a configuration property (p_) on a grain, from NG metadata or NG's family table, with the
    catalog's language on top. The model picks one from an offer; it never types a metric key into a tool."""

    omit_when_none: ClassVar[frozenset[str]] = frozenset({"precision", "long_label"})

    ref: MeasureRefId
    measure_kind: Literal["metric", "property"]
    grain: Grain
    key: str | None = None
    family: str | None = None
    unit: str | None = None
    label: str | None = None
    #: NG's fuller name of the measure, where its definition states one ('CPU %' beside the label 'Usage').
    long_label: Annotated[str, Field(min_length=1, max_length=200)] | None = None
    shortcut: str | None = None
    #: decimal places NG shows the metric with; None if NG didn't send one (including refs saved before it did).
    precision: Annotated[int, Field(ge=0, le=12)] | None = None
    direction: Literal["higher_is_worse", "lower_is_worse", "neutral", "unknown"] = "unknown"
    source: Literal["ng-metadata", "ng-family-table", "catalog"]
    ng_metadata_version: str | None = None
    catalog_version: str | None = None
    origin: MeasureOrigin

    @model_validator(mode="after")
    def _key_or_family(self) -> "MeasureRef":
        if self.key is None and self.family is None:
            raise ValueError("a measure names a key or a family")
        expected = "m" if self.measure_kind == "metric" else "p"
        if not self.ref.startswith(expected + "_"):
            raise ValueError(f"a {self.measure_kind} ref starts with {expected}_, not {self.ref}")
        return self


class Recipe(XbotModel):
    """How a set or a result was made: the tool, its arguments without paging (refs stay refs), the actual window
    and the period as asked, so a reload knows whether the bounds stay (calendar, explicit) or move (rolling)."""

    tool: ToolName
    args: dict[str, Any]
    window: Window | None = None
    period_asked: Period | None = None
    tool_contract: SchemaVersion = TOOLS_CONTRACT
    catalog_version: str | None = None


class Order(XbotModel):
    by: str | None = None
    direction: Literal["asc", "desc"] | None = None
    label: str


class Filter(XbotModel):
    axis: str | None = None
    key: str
    op: str
    value: Any
    unit: str | None = None
    source: Literal["user", "tool", "narrow"]


class GrainCount(XbotModel):
    class_: str | None = Field(default=None, alias="class")
    platform: str
    kind: str
    count: NonNegInt


class SelectionOrigin(XbotModel):
    turn_seq: PositiveInt
    phrase: Phrase | None = None
    operation: Literal["tool", "intersect", "subtract", "union", "narrow", "rerun"]
    derived_from: list[SelectionRefId] = Field(default_factory=list)


class RelatedTo(XbotModel):
    ref: SelectionRefId
    relation: Literal["rerun_of_same_recipe", "narrowed_from", "intersection_of", "explicit_new_selection"]


class Selection(XbotModel):
    """An exact, ordered set of objects with the recipe that produced it. Never silently replaced: a rerun makes a
    new s_ and says so. Empty is a valid selection - a proven empty set stays empty."""

    ref: SelectionRefId
    recipe: Recipe
    item_ids: list[ItemId]
    grains: list[GrainCount] = Field(default_factory=list)
    order: Order
    filters: list[Filter] = Field(default_factory=list)
    complete: bool
    total_count: NonNegInt
    note: str | None = None
    narrowed: Narrowed | None = None
    coverage: Coverage | None = None
    origin: SelectionOrigin
    related_to: RelatedTo | None = None
    result_ref: ResultRefId | None = None
    created_at: EpochMs


ColumnKind = Literal["text", "number", "status", "time", "link", "id", "json", "schedule", "names"]
#: The palettes a column of state words can be drawn with (switch: enabled, disabled, unknown).
ColumnPalette = Literal["health", "advisor", "alerts", "switch"]


class Column(XbotModel):
    """One column of a result. `unit` is what a person reads after the numbers of the column ("%"); `unit_key` is
    NG's key of it ("percent") when NG gave one. A result stored before the key was kept loads with it None.

    A tool says how a person reads the column: `show` puts it in the rows, in the details a row opens to, or only in
    exports (a column of ids or of raw structures is always export only); `palette` colours its state words;
    `empty_text` is what an empty cell says ("No record"); `precision` the decimal places of its numbers, from NG's
    metric definition. Each is left out while it holds nothing, so a column stored before them reads as it did."""

    omit_when_none: ClassVar[frozenset[str]] = frozenset({"show", "palette", "empty_text", "precision"})

    key: str
    label: str
    unit: str | None = None
    kind: ColumnKind
    unit_key: str | None = None
    show: Literal["row", "detail", "export"] | None = None
    palette: ColumnPalette | None = None
    empty_text: Annotated[str, Field(min_length=1, max_length=60)] | None = None
    precision: Annotated[int, Field(ge=0, le=12)] | None = None


class DataState(XbotModel):
    state: Literal["present", "expired", "purged"]
    stored_at: EpochMs
    expires_at: EpochMs | None = None
    last_read_at: EpochMs | None = None
    bytes: Bytes
    sha256: Sha256Hex | None = None


class Subject(XbotModel):
    object_refs: list[ObjectRefId] = Field(default_factory=list)
    selection_ref: SelectionRefId | None = None
    scope: dict[str, Any] | None = None
    measure_refs: list[MeasureRefId] = Field(default_factory=list)


class Freshness(XbotModel):
    read_at: EpochMs
    latest_sample_at: EpochMs | None = None


class Result(XbotModel):
    """The identity of the data one tool call produced. The bulk (rows, points, items, nodes) is stored apart with
    its own expiry; `data` says in which state it is."""

    ref: ResultRefId
    tool: ToolName
    recipe: Recipe
    subject: Subject
    shape: Literal["rows", "series", "distribution", "relations", "value", "hits"]
    columns: list[Column] = Field(default_factory=list)
    row_count: NonNegInt = 0
    point_count: NonNegInt = 0
    series_count: NonNegInt = 0
    summary: dict[str, Any] = Field(default_factory=dict)
    window: Window | None = None
    values_mode: Literal["avg", "max", "last", "sum", "min"] | None = None
    empty: EmptyMeaning | None = None
    narrowed: Narrowed | None = None
    coverage: Coverage | None = None
    also_platforms: list[AlsoPlatform] = Field(default_factory=list)
    missing_ids: list[ItemId] = Field(default_factory=list)
    complete: bool
    freshness: Freshness
    data: DataState
    reloaded_from: ResultRefId | None = None
    created_at: EpochMs


class ResultAccess(XbotModel):
    """What a reader of a stored result gets: the three recovery cases, never merged."""

    ref: ResultRefId
    outcome: Literal["data_present", "data_expired_identity_present", "identity_expired", "forbidden", "unknown_ref"]
    reload_possible: bool
    selection_ref: SelectionRefId | None = None


def pending_data(now_ms: int) -> DataState:
    """What a result carries before the store has it: the store replaces it with the real state on put_result."""
    return DataState(state="present", stored_at=now_ms, bytes=0)


def data_state_of(data: Any, *, now_ms: int, hours: int) -> DataState:
    """The state of bulk data stored now: present, expiring after `hours`, with its size and digest."""
    return DataState(state="present", stored_at=now_ms, expires_at=now_ms + hours * HOUR_MS, last_read_at=None,
                     bytes=json_bytes(data), sha256=sha256_of(data))
