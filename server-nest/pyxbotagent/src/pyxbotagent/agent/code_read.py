"""The read the model stopped one step short of, made by code: when the answer after the put-right round gives no
data (or only lists objects whose measures the sentence names), no question passed and no refusal of what the
sentence asks stands, while this turn listed the objects the sentence scopes, the measures the sentence names (the
catalogue's concepts, bound on every platform and kind of the set) are read as one table over them - through the
registry like any call of the model (loop.CodeCalls), composed and kept only when runner.better() takes it. Every
condition here is structural: no platform, kind or object is named in it, and no list of words reads the sentence
(Lukáš 11 Oct): what was asked is the model's declaration, the measures are the catalogue's concepts, the window and
the statistic the period reader's; an order or a ranking is left to the model."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from ..catalog.catalog import parts_of
from ..compose import ComposeEnv, Composed
from ..compose.asked import MAX_ASKED
from ..compose.base import own_selection, refusals_standing
from ..compose.concept_check import HEADLINE_ROLES, _usable
from ..compose.evidence import (_OBJECT_READS, _conditions_shown, _measures_of_read, _part_reads, _spoken,
                                sentence_concepts_unshown)
from ..core.errors import NgError, Refusal
from ..core.ids import is_ref
from ..core.model import Grain
from ..core.parts import SET_NOTE, STATISTIC_ASSUMED
from ..core.period import TurnWindow, is_window
from ..core.protocols import NgClient, ToolCtx
from ..core.refs import ObjectRef, Result, Selection
from ..core.units import output_unit_of, same_family, same_unit, units_in
from ..core.words import says, words_of
from ..tools.identity import _held_measures, _keep_measure, grain_measures
from ..tools.measure import _UNNAMED_SAID
from ..tools.tabular import MAX_ORDERED

#: At most this many objects are read: read_table asks NG once per column and platform for all their ids, which
#: stays one bounded request and a few seconds of the turn; a larger set is left to the model to narrow.
MAX_OBJECTS = 500
#: At most this many listings are joined into the set (a union call for each but the first).
MAX_LISTINGS = 4
#: read_table's own limits (schema/tools.json): columns, and refs in one column.
MAX_COLUMNS = 8
MAX_REFS = 64
#: The sides of a concept a column reads one by one, in this order.
SIDES = ("read", "write", "in", "out")
#: Said beside every table code reads: it applied nothing of the question but the listing (and the model's ranking).
READ_BY_CODE = ("This table was read by code over every object listed in this turn; no condition, order or limit of "
                "the question was applied to it.")
READ_BY_CODE_RANKED = ("This table was read by code over every object listed in this turn and ranked by the measure, "
                       "the direction and the count of this turn's ranking read; no other condition of the question "
                       "was applied to it.")
#: The forms of a declared ask a table of every object answers.
TABLE_FORMS = frozenset({"which", "contents", "other"})
#: Reasons of a draft that keep the model's own judgement: XorMon keeps no such thing, or a change is asked.
JUDGED_REASONS = frozenset({"unsupported", "not_collected", "change_requested"})
#: Claims that list or count objects: over reads of no measure they show none of what the sentence asks of them.
BARE_CLAIMS = frozenset({"count", "relation"})
#: The fields each kind of table period has (schema period.json TablePeriod), besides its words.
PERIOD_FIELDS = {"rolling": {"kind", "rolling", "count"}, "calendar": {"kind", "calendar", "timezone"},
                 "date": {"kind", "date", "through", "timezone"}, "explicit": {"kind", "start", "end"}}


@dataclass(frozen=True)
class Binding:
    """One platform and kind of a column: NG's definition of the key read there."""

    grain: Grain
    measure_kind: str
    row: dict[str, Any]
    digest: str


@dataclass(frozen=True)
class Column:
    concept: str
    role: str
    #: How the column is said in the ask ('read IOPS').
    said: str
    bindings: tuple[Binding, ...] = ()


@dataclass(frozen=True)
class Plan:
    #: The listings the set is made of, in the order this turn made them; `union` holds exactly them when held.
    listings: tuple[str, ...]
    union: str | None
    size: int
    columns: tuple[Column, ...]
    period: dict[str, Any]
    values: str
    #: What the answer says of a statistic none was read for from the sentence (the usual assumed badge).
    assumed: str | None = None
    #: (column index, direction, limit) of the model's own ranking this turn, read over the set; None for a table.
    order: tuple[int, str, int] | None = None

    def refs(self, tctx: ToolCtx, store: Any) -> list[list[str]]:
        """The measure refs of each column, kept as capabilities keeps the measures it offers."""
        held = _held_measures(tctx, store)
        return [[_keep_measure(tctx, store, one.grain, one.measure_kind, one.row, one.digest, held=held, phrase=None,
                               how="capabilities", offered_under=None)[0].ref for one in column.bindings]
                for column in self.columns]

    def table_args(self, set_ref: str, refs: list[list[str]]) -> dict[str, Any]:
        args: dict[str, Any] = {"selection_ref": set_ref, "columns": refs, "period": dict(self.period),
                                "values": self.values}
        if self.order is not None:
            at, direction, limit = self.order
            args["order_by"] = {"column": f"column_{at + 1}", "direction": direction, "limit": limit}
        return args

    def mark_read_by_code(self, store: Any, ctx: Any, ref: str) -> None:
        """The table says it was read by code over every object listed, with no condition, order or limit of the
        question applied but the ranking the model read: what it shows is never taken for more than that."""
        result = store.get_result(ctx, ref)
        said = READ_BY_CODE_RANKED if self.order is not None else READ_BY_CODE
        held = result.summary.get(SET_NOTE)
        result.summary[SET_NOTE] = f"{str(held).rstrip('. ')}. {said}" if held else said
        store.put_result(ctx, result, store.read_result_data(ctx, ref))

    def mark_assumed(self, store: Any, ctx: Any, ref: str) -> None:
        """The table says the statistic it read was assumed, as a read of one value per object says it."""
        if not self.assumed:
            return
        result = store.get_result(ctx, ref)
        result.summary[STATISTIC_ASSUMED] = self.assumed
        store.put_result(ctx, result, store.read_result_data(ctx, ref))

    def drafts(self, table: str) -> list[dict[str, Any]]:
        """The draft over the table, as the model drafts one: its ranking, else one count over it, which renders every
        column."""
        if self.order is not None:
            return [{"kind": "ranking", "result_refs": [table], "top_n": self.order[2]}]
        return [{"kind": "count", "result_refs": [table]}]

    def asked(self, set_ref: str) -> dict[str, Any]:
        """The ask restated from the sentence, as a model declares one over a table."""
        kinds = {one.measure_kind for column in self.columns for one in column.bindings}
        said = [one.said for one in self.columns]
        return {"form": "which", "about": [set_ref],
                "evidence": "metric" if kinds == {"metric"} else "property" if kinds == {"property"} else None,
                "quantity": said[0] if len(said) == 1 else ", ".join(said[:-1]) + " and " + said[-1]}


class NotMade(Exception):
    """A condition of the code read does not hold; its message says which."""


def gave_no_data(composed: Composed, env: ComposeEnv | None = None) -> bool:
    """Condition 1: every part is an unavailable claim or failed (a gap the catalogue states is a reason of its own),
    or, with `env`, the parts left only list objects whose measures the sentence names and none is read (F1)."""
    left = [part for part in composed.parts if part.claim["verification"]["passed"]
            and not (part.claim["kind"] == "unavailable" and not part.limits)]
    if not composed.parts or not left:
        return bool(composed.parts)
    return (env is not None and all(_bare_listing(env, part) for part in left)
            and bool(sentence_concepts_unshown(env, left)))


def _bare_listing(env: ComposeEnv, part: Any) -> bool:
    """A list or count of objects over reads of no measure and no condition on one."""
    reads = _part_reads(env, part)
    return part.claim["kind"] in BARE_CLAIMS and bool(reads) and all(
        result.tool in _OBJECT_READS and not _measures_of_read(env, result, data) and not _conditions_shown(env, result)
        for result, data in reads)


def nothing_stands(env: ComposeEnv, composed: Composed) -> bool:
    """Condition 2: no question passed, and no refusal of what was read still stands (base.refusals_standing)."""
    asked = composed.questions or any(part.claim["kind"] == "question" and part.claim["verification"]["passed"]
                                      for part in composed.parts)
    return not asked and not refusals_standing(env)


def plan_read(env: ComposeEnv, composed: Composed, *, window: TurnWindow, tctx: ToolCtx, ng: NgClient,
              reasons: list[Any] = (), named_set: str | None = None) -> Plan:
    """The read code makes, or NotMade naming the condition that does not hold. `reasons` are the unavailable
    reasons the model's drafts of this turn gave."""
    if not env.sentence or env.catalog is None:
        raise NotMade("no sentence or no catalogue")
    if not gave_no_data(composed, env):
        raise NotMade("the answer gives data")
    if not nothing_stands(env, composed):
        raise NotMade("a question passed or a refusal stands")
    if JUDGED_REASONS & set(reasons):
        raise NotMade("a draft of the turn said XorMon keeps no such thing or a change is asked")
    held = [one for one in env.asked or [] if isinstance(one, dict)]
    if len(held) >= MAX_ASKED:
        raise NotMade("the turn declared as many asks as are checked")
    # the model's own reading of the sentence says a table of every object answers it: never a word list
    if not held:
        raise NotMade("the turn declared no ask")
    if any(one.get("form") not in TABLE_FORMS | {"priority"} for one in held):
        raise NotMade("the turn declared an ask a table of every object does not answer")
    if any(one.get("form") == "priority" for one in held) and len(held) != 1:
        raise NotMade("a ranking was declared beside other asks: one ranking answers one of them")
    listings, size, grains = _the_set(env)
    union = _held_union(env, listings)
    # the set read is exactly the one the model declared it asks about (the union, or every listing), or the one code
    # itself listed for the objects the person named: never one code picks
    exact = [{union}] if union else []
    exact.append({one.ref for one in listings})
    for one in held:
        about = set(one.get("about") or [])
        if not about and named_set is not None and union == named_set:
            continue
        if about not in exact:
            raise NotMade("the declared ask is not about exactly the set this turn listed")
    columns = _columns(env, grains, tctx, ng)
    period = _period(window)
    values, assumed = _values(window)
    order = None
    if any(one.get("form") == "priority" for one in held):
        # the ranking and its window are the model's own; its statistic too, unless the period reader read one
        columns, order, period, model_values = _the_models_ranking(env, columns)
        if not window.said.statistics:
            values, assumed = model_values, _UNNAMED_SAID.get(model_values)
    return Plan(listings=tuple(one.ref for one in listings), union=union, size=size,
                columns=tuple(columns), period=period, values=values, assumed=assumed, order=order)


# ----------------------------------------------------------------------------- condition 3: one set the sentence scopes

def _named_objects(env: ComposeEnv) -> dict[str, ObjectRef]:
    """The objects the sentence names by their whole name, or picked for this turn, by NG item id."""
    out: dict[str, ObjectRef] = {}
    for obj in env.store.list_object_refs(env.ctx):
        if obj.status not in ("determined", "confirmed") or not obj.name:
            continue
        picked = obj.origin.turn_seq == env.turn_seq and obj.origin.how in ("picked", "corrected", "composer_pick")
        if picked or says(env.sentence, obj.name):
            out.setdefault(obj.item_id, obj)
    return out


def _item_of(env: ComposeEnv, ref: Any) -> str | None:
    if not is_ref(ref, "o"):
        return None
    try:
        return env.store.get_object_ref(env.ctx, ref).item_id
    except Refusal:
        return None


def _listing(env: ComposeEnv, result: Result) -> tuple[Selection, str | None, list[str]] | None:
    """A whole listing of one kind this turn made: its set, the item it was listed under and the platforms its scope
    named; None for any other read (a filter, names, a count, a page of an earlier one)."""
    held = own_selection(env, result)
    args = result.recipe.args if isinstance(result.recipe.args, dict) else {}
    if (held is None or not held.complete or held.filters or not held.total_count or held.narrowed is not None
            or len({one.kind for one in held.grains}) != 1):
        return None
    if result.tool == "list_objects":
        scope = args.get("scope") if isinstance(args.get("scope"), dict) else {}
        if args.get("names") or args.get("conditions") or args.get("count_only") or scope.get("kind") != \
                held.grains[0].kind:
            return None
        platforms = [scope["platform"]] if scope.get("platform") else list(scope.get("platforms") or [])
        return held, _item_of(env, scope.get("container_ref")), platforms
    if result.tool == "relations" and args.get("direction") == "children" and args.get("kind") == held.grains[0].kind:
        under = _item_of(env, args.get("object_ref"))
        return (held, under, []) if under else None
    return None


def _the_set(env: ComposeEnv) -> tuple[list[Selection], int, list[Grain]]:
    """The listings of this turn the sentence scopes, of one kind and covering what it names; their size and grains."""
    words = list(env.named or [])
    kinds = {one.kind for one in words if one.as_ == "kind" and one.kind}
    platform_words = [one for one in words if one.as_ == "platform"]
    said_platforms = {platform for one in platform_words for platform in one.platforms}
    classes = {one.class_ for one in words if one.as_ == "class" and one.class_}
    named = _named_objects(env)
    listings: list[tuple[Selection, str | None]] = []
    for ref in sorted(env.fresh_results, key=lambda one: (len(one), one)):
        try:
            result = env.store.get_result(env.ctx, ref)
        except Refusal:
            continue
        found = _listing(env, result) if result.tool in ("list_objects", "relations") else None
        if found is None:
            continue
        held, under, platforms = found
        if held.grains[0].kind not in kinds:
            continue  # a listing of a kind the sentence does not name is a look around
        if under is not None:
            scoped = under in named
        elif platforms:
            scoped = set(platforms) <= said_platforms
        else:
            scoped = not said_platforms and not named and (
                not isinstance(result.recipe.args.get("scope"), dict)
                or result.recipe.args["scope"].get("class") in (None, *classes))
        if scoped and not any(set(other.item_ids) == set(held.item_ids) for other, _under in listings):
            listings.append((held, under))
    if not listings:
        raise NotMade("this turn listed nothing the sentence scopes")
    if len({held.grains[0].kind for held, _under in listings}) != 1:
        raise NotMade("the listings are of different kinds")
    if len(listings) > MAX_LISTINGS:
        raise NotMade("too many listings")
    kind = listings[0][0].grains[0].kind
    members = {item for held, _under in listings for item in held.item_ids}
    grains = {(one.platform, one.kind): one for held, _under in listings for one in held.grains}
    unders = {under for _held, under in listings if under}
    # a kind the set's platforms record beside it ('with snapshots', 'per pool') is a qualifier code cannot apply
    platforms = {platform for platform, _kind in grains}
    if any(one.kind not in {kind, *(obj.kind for obj in named.values())} and set(one.platforms) & platforms
           for one in words if one.as_ == "kind" and one.kind):
        raise NotMade("the sentence names a kind the set is not of")
    for item in named:
        if item in members:
            raise NotMade("the sentence names an object of the set itself")
        if item not in unders:
            raise NotMade("the sentence names an object the listings are not of")
    for word in platform_words:
        records = {platform for platform in word.platforms if word.records_kind(platform, kind)}
        if records and not records & {platform for platform, _kind in grains}:
            raise NotMade("the sentence names a platform the listings leave out")
    if len(members) > MAX_OBJECTS:
        raise NotMade("the set is larger than code reads")
    return ([held for held, _under in listings], len(members),
            [Grain(class_=one.class_, platform=one.platform, kind=one.kind) for one in grains.values()])


def _held_union(env: ComposeEnv, listings: list[Selection]) -> str | None:
    """The one listing, or a union of exactly the listings this turn already made."""
    if len(listings) == 1:
        return listings[0].ref
    members = {item for one in listings for item in one.item_ids}
    for ref in sorted(env.fresh_results, key=lambda one: (len(one), one)):
        try:
            result = env.store.get_result(env.ctx, ref)
        except Refusal:
            continue
        held = own_selection(env, result) if result.tool == "combine_selections" else None
        if (held is not None and held.complete and held.origin.operation == "union" and not held.filters
                and set(held.item_ids) == members and len(held.item_ids) == len(members)):
            return held.ref
    return None


# ----------------------------------------------------------------------------- condition 4: a column per concept

def _columns(env: ComposeEnv, grains: list[Grain], tctx: ToolCtx, ng: NgClient) -> list[Column]:
    """One column per concept and side the sentence names, each bound on every platform and kind of the set."""
    catalog = env.catalog
    mentions = _spoken(env, env.sentence)
    if not mentions:
        raise NotMade("the sentence names no concept of the catalogue")
    if len(grains) > MAX_REFS:
        raise NotMade("too many platforms and kinds for one column")
    rows: dict[tuple[str, str, str], tuple[list[dict[str, Any]], str]] = {}

    def defined(grain: Grain, measure_kind: str) -> tuple[list[dict[str, Any]], str]:
        key = (grain.platform, grain.kind, measure_kind)
        if key not in rows:
            try:
                rows[key] = grain_measures(tctx, ng, grain, measure_kind)
            except (NgError, Refusal, ValueError) as exc:
                raise NotMade(f"XorMon's definitions were not read ({type(exc).__name__})") from None
        return rows[key]

    columns: list[Column] = []
    for mention in mentions:
        if len(mention.concepts) != 1:
            raise NotMade("a phrase names several concepts")
        name = next(iter(mention.concepts))
        concept = catalog.concept(name)
        if parts_of(catalog, concept):
            raise NotMade("a concept made of others")
        usable = {(grain.platform, grain.kind): _usable(catalog, grain.platform, grain.kind, name) for grain in grains}
        if not all(usable.values()):
            raise NotMade("a concept is not bound on every platform and kind of the set")
        roles = _roles(concept, mention.directions, usable)
        if not roles:
            raise NotMade("no role of a concept is bound on every platform and kind of the set")
        for role in roles:
            if any(one.concept == name and one.role == role for one in columns):
                continue
            said = (f"{role} {concept.name}" if role in ("read", "write") else
                    f"{concept.name} {role}" if role in SIDES else concept.name)
            columns.append(Column(name, role, said, _bound(grains, usable, role, defined)))
    if len(columns) > MAX_COLUMNS:
        raise NotMade("more columns than one table reads")
    asked = [found for _spelling, found in units_in(env.sentence)]
    for one in (binding for column in columns for binding in column.bindings):
        own = output_unit_of(one.row.get("unit"))
        if own is not None and any(same_family(found, own) and not same_unit(found, own) for found in asked):
            raise NotMade("the sentence asks a unit the measures are not kept in")
    _all_said_are_read(env, grains, mentions, defined)
    return columns


def _roles(concept: Any, directions: frozenset[str], usable: dict[tuple[str, str], list[Any]]) -> list[str]:
    """The roles one mention reads: each side said; else every side bound everywhere, the total, or its first
    headline role bound everywhere."""
    def everywhere(role: str) -> bool:
        return all(any(one.role == role for one in held) for held in usable.values())

    if directions:
        said = [one for one in SIDES if one in directions]
        return said if all(everywhere(one) for one in said) else []
    sides = [one for one in SIDES if any(any(bound.role == one for bound in held) for held in usable.values())]
    if sides and all(everywhere(one) for one in sides):
        return sides
    if everywhere("total"):
        return ["total"]
    return next(([one] for one in concept.roles if one in HEADLINE_ROLES and everywhere(one)), [])


def _bound(grains: list[Grain], usable: dict[tuple[str, str], list[Any]], role: str, defined: Any
           ) -> tuple[Binding, ...]:
    """The key of one role on each grain: a metric NG declares everywhere before a property, the catalogue's first,
    one unit across the column (read_table reads one unit per column)."""
    for measure_kind in ("metric", "property"):
        found: list[list[Binding]] = []
        for grain in grains:
            held, digest = defined(grain, measure_kind)
            by_key = {row["key"]: row for row in held}
            # a metric whose unit XorMon has not settled is no column read_table reads
            found.append([Binding(grain, measure_kind, by_key[one.key], digest)
                          for one in usable[(grain.platform, grain.kind)]
                          if one.role == role and one.measure_kind == measure_kind and one.key in by_key
                          and (measure_kind != "metric" or by_key[one.key].get("unit_state") in ("stated", "none"))])
        if not all(found):
            continue
        for unit in [one.row.get("unit") for one in found[0]]:
            if all(any(one.row.get("unit") == unit for one in rest) for rest in found[1:]):
                return tuple(next(one for one in rest if one.row.get("unit") == unit) for rest in found)
    raise NotMade("a role has no key of one unit that XorMon declares on every platform and kind of the set")


def _all_said_are_read(env: ComposeEnv, grains: list[Grain], mentions: list[Any], defined: Any) -> None:
    """A measure the sentence names by NG's own label (two words or more) that no concept said covers would be left
    out of the table without a word: then code reads nothing."""
    named = {name for one in mentions for name in one.concepts}
    for grain in grains:
        bound = {(one.measure_kind, one.key) for one in env.catalog.bindings_of(grain.platform, grain.kind)
                 if one.concept in named}
        for measure_kind in ("metric", "property"):
            for row in defined(grain, measure_kind)[0]:
                label = str(row.get("label") or "")
                if (len(words_of(label)) > 1 and says(env.sentence, label)
                        and (measure_kind, row["key"]) not in bound):
                    raise NotMade("the sentence names a measure no concept of it covers")


# ----------------------------------------------------------------------------- condition 5: period and statistic

def _period(window: TurnWindow) -> dict[str, Any]:
    """The one window the sentence names; with no word of time, the window this turn already reads; else none: code
    never chooses a window nobody named (Lukáš 11 Oct)."""
    said = window.said
    if said.names_window:
        windows = said.windows
        if len(windows) != 1 or said.days or said.steps or said.latest or said.open_end:
            raise NotMade("the sentence names no single window")
        return dict(windows[0])
    if not said.silent:
        raise NotMade("the sentence says time in words no window is read from")
    bound = next((one for one in window.named if is_window(one)), None) or (
        window.standing if window.standing is not None and is_window(window.standing) else None) or window.chosen
    if bound is None:
        raise NotMade("the sentence names no window and this turn reads none")
    held = {key: value for key, value in bound.to_json().items() if key != "words" and value is not None}
    if set(held) - PERIOD_FIELDS.get(str(held.get("kind")), set()):
        raise NotMade("the window this turn reads is no table period")
    return held


def _values(window: TurnWindow) -> tuple[str, str | None]:
    """The statistic the period reader read from the sentence (it reads read_table's own); else the average. With
    none read, what the answer says it assumed."""
    said = list(dict.fromkeys(window.said.statistics))
    if len(said) > 1:
        raise NotMade("the sentence names several statistics")
    values = said[0] if said else "avg"
    if values not in ("avg", "max"):
        raise NotMade("read_table reads no such statistic of a window")
    return values, None if said else _UNNAMED_SAID.get(values)


# ----------------------------------------------------------------------------- condition 6: a ranking the model made

def _the_models_ranking(env: ComposeEnv, columns: list[Column]
                        ) -> tuple[list[Column], tuple[int, str, int], dict[str, Any], str]:
    """A declared priority is answered only as the ranking the model itself read last in this turn: by value, of one
    measure that is exactly one column of the table on the same platform and kind, nothing filtered, computed or
    compared; its direction, how many, its window and its statistic. Never one read from the sentence's words, and
    never a ranking code makes up. Its column comes first."""
    newest = None
    for ref in sorted(env.fresh_results, key=lambda one: (len(one), one), reverse=True):
        try:
            result = env.store.get_result(env.ctx, ref)
        except Refusal:
            continue
        args = result.recipe.args
        ordering = args.get("ordering") or args.get("order_by")
        if isinstance(ordering, dict) and ordering.get("direction"):
            newest = (result, args, ordering)
            break
    if newest is None:
        raise NotMade("a ranking was declared and the model read no ranking this turn")
    result, args, ordering = newest
    if ordering.get("direction") not in ("asc", "desc") or any(args.get(one) for one in (
            "filter", "filters", "derived", "series", "compare_period", "set_aggregate")):
        raise NotMade("the model's last ranking is not one of values code can read again")
    if result.tool == "read_metrics" and ordering.get("by") in (None, "value"):
        refs = [args.get("measure_ref")]
    elif result.tool == "read_table" and str(ordering.get("column") or "")[7:].isdigit() \
            and str(ordering.get("column")).startswith("column_"):
        at = int(str(ordering["column"])[7:]) - 1
        held = args.get("columns") if isinstance(args.get("columns"), list) else []
        refs = held[at] if 0 <= at < len(held) and isinstance(held[at], list) else []
    else:
        raise NotMade("the model's last ranking is by what no column of a table reads")
    measures = set()
    for one in refs:
        try:
            measure = env.store.get_measure_ref(env.ctx, str(one))
        except Refusal:
            continue
        measures.add((measure.grain.platform, measure.grain.kind, measure.measure_kind, measure.key))
    hits = [at for at, column in enumerate(columns)
            if any((one.grain.platform, one.grain.kind, one.measure_kind, one.row.get("key")) in measures
                   for one in column.bindings)]
    if len(hits) != 1:
        raise NotMade("the model's ranking is by no one column of the table")
    period = {key: value for key, value in (args.get("period") or {}).items() if key != "words" and value is not None}
    if not period or set(period) - PERIOD_FIELDS.get(str(period.get("kind")), set()):
        raise NotMade("the model's ranking read no window a table reads")
    values = str(result.values_mode or args.get("values") or "avg")
    if values not in ("avg", "max"):
        raise NotMade("read_table reads no such statistic of a window")
    limit = ordering.get("limit") if isinstance(ordering.get("limit"), int) else None
    if limit is None or limit > MAX_ORDERED:
        raise NotMade("read_table orders at most a hundred rows")
    at = hits[0]
    return ([columns[at], *(one for index, one in enumerate(columns) if index != at)], (0, ordering["direction"], limit),
            period, values)


__all__ = ["MAX_OBJECTS", "NotMade", "Plan", "gave_no_data", "nothing_stands", "plan_read"]
