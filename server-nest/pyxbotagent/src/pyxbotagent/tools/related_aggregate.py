"""One figure per parent over its children: NG's relations, or its maps, give the children and code does the sums."""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Any

from ..compose.display import kind_nouns
from ..compose.links import page_field
from ..compose.sentences import listed_names, spoken
from ..core.envelope import DEFAULT_PAGE_SIZE, RefsOut, ToolAnswer, paged
from ..core.errors import NgError, Refusal
from ..core.parts import SET_NOTE, Coverage, CoveragePlatform, EmptyMeaning, ItemsDropped, Narrowed
from ..core.period import parse_period, statistics_in
from ..core.protocols import NgClient, RefStore, ToolCtx
from ..core.refs import Column, GrainCount, MeasureRef, Order, Recipe, Selection, SelectionOrigin, Subject
from ..core.units import is_count, printable_unit
from ..core.words import words_of
from .identity import bookkeeping_row, check_kind, list_objects, ng_metadata, reads_ng, rows_are
from .measure import _object_columns, _store_result, _Target, _values_mode, _window
from .registry import tool
from .relations import (NG_FAILING, RELATIONS_PATH, MapLinks, _dict_rows, _Found, _found_of, _kinds_counted, _quote,
                        _read, _whole_number, links_on_maps)
from .sets import _phrase, _turn_seq, narrow_selection
from .tabular import (_bind, _family, _operand_value, _property_column, _ties, _unit_words, exact_members,
                      metric_column)

#: The most parents one call reads the children of; past it the answer says how many were left out.
MAX_PARENTS = 64
MEASURED = ("sum", "avg", "max", "min")
#: How each statistic is said before the measure it is taken of, and as the figure the parents are ordered by.
STATISTIC_WORDS = {"sum": "sum", "avg": "average", "max": "highest", "min": "lowest"}
FIGURE_WORDS = {"sum": "total", "avg": "average", "max": "highest value", "min": "lowest value"}
CHILDREN_DOWN = {"direction": "children"}
RATIO = "ratio"
#: The statistics whose figure over no child at all is 0; the others have none.
ZERO_WHEN_NONE = ("count", "count_where", "sum")
#: How many parents' children of every kind are read to say what NG does relate below them.
KINDS_READ = 8


@dataclass
class _Parent:
    item_id: str
    name: str
    platform: str
    kind: str
    class_: str | None
    ref: str | None
    parent: str | None
    children: dict[str, _Found] = field(default_factory=dict)
    hidden: int = 0
    failed: str | None = None
    #: what a map not read, or a cell of one not checked, may link to it is not known
    unsure: bool = False


@dataclass
class _Values:
    """Each child's number of the measure, and why the others have none."""

    numbers: dict[str, float] = field(default_factory=dict)
    unit: str | None = None
    problems: dict[str, int] = field(default_factory=dict)
    label: str | None = None


def _checked(args: dict[str, Any]) -> None:
    """The combinations the schema leaves open, each said at once before anything is read."""
    statistic, measure = args["statistic"], args.get("measure_ref")
    problems = []
    if statistic in MEASURED and not measure:
        problems.append(f"statistic {statistic} takes a measure_ref (m_ or p_) of the child kind")
    if statistic in ("count", "count_where") and measure:
        problems.append(f"statistic {statistic} counts children and takes no measure_ref")
    if statistic == "count_where" and not args.get("conditions"):
        problems.append("statistic count_where takes conditions on the children")
    if args.get("preset") == "minus_largest_child" and statistic != "sum":
        problems.append("preset minus_largest_child takes statistic sum: the sum without the largest child")
    ratio = args.get("ratio_to")
    if isinstance(ratio, (int, float)) and not isinstance(ratio, bool) and ratio == 0:
        problems.append("ratio_to 0 divides by zero")
    if problems:
        raise Refusal("malformed_request", "; ".join(problems) + ".", detail={"problems": problems})


def _new_selection(tctx: ToolCtx, store: RefStore, args: dict[str, Any], ids: list[str], grains: list[GrainCount], *,
                   complete: bool, order: str, note: str | None = None, derived: list[str] | None = None,
                   result_ref: str | None = None) -> Selection:
    selection = Selection(
        ref=store.allocate_ref(tctx.call, "s"),
        recipe=Recipe(tool="aggregate_related", args=dict(args), catalog_version=tctx.catalog.catalog_version()),
        item_ids=ids, grains=grains, order=Order(label=order), complete=complete, total_count=len(ids), note=note,
        origin=SelectionOrigin(turn_seq=_turn_seq(tctx), phrase=_phrase(tctx), operation="tool",
                               derived_from=list(derived or [])),
        result_ref=result_ref, created_at=tctx.now_ms())
    store.put_selection(tctx.call, selection)
    return selection


def _counted_grains(rows: list[tuple[str | None, str, str]]) -> list[GrainCount]:
    counted: dict[tuple[str | None, str, str], int] = {}
    for one in rows:
        counted[one] = counted.get(one, 0) + 1
    return [GrainCount(class_=class_, platform=platform, kind=kind, count=count)
            for (class_, platform, kind), count in counted.items()]


def _parents(tctx: ToolCtx, store: RefStore, ng: NgClient, args: dict[str, Any]
             ) -> tuple[list[_Parent], Selection, int, bool]:
    """The parents asked, at most MAX_PARENTS of them in their own order, with how many were asked."""
    given = args["parent"]
    if "scope" in given:
        listed = list_objects(tctx, store, ng, {"scope": given["scope"], "count_only": False})
        source = store.get_selection(tctx.call, str(listed.refs_out.selection_ref))
    elif "selection_ref" in given:
        source = store.get_selection(tctx.call, given["selection_ref"])
    else:
        refs = [given["object_ref"]] if "object_ref" in given else list(dict.fromkeys(given["object_refs"]))
        objs = [store.get_object_ref(tctx.call, ref) for ref in refs]
        source = _new_selection(tctx, store, args, list(dict.fromkeys(obj.item_id for obj in objs)),
                                _counted_grains([(obj.class_, obj.platform, obj.kind) for obj in objs]),
                                complete=True, order="as asked")
    ids = list(dict.fromkeys(source.item_ids))
    read = source
    if len(ids) > MAX_PARENTS:
        read = source.model_copy(deep=True, update={
            "ref": store.allocate_ref(tctx.call, "s"), "item_ids": ids[:MAX_PARENTS], "total_count": MAX_PARENTS,
            "complete": False, "result_ref": None,
            "origin": SelectionOrigin(turn_seq=_turn_seq(tctx), operation="tool", derived_from=[source.ref])})
        store.put_selection(tctx.call, read)
    parents = [_Parent(item_id=row["item_id"], name=str(row.get("name") or row["item_id"]),
                       platform=str(row.get("platform") or ""), kind=str(row.get("kind") or ""),
                       class_=row.get("class"), ref=row.get("object_ref") or row.get("ref"),
                       parent=str(row["parent"]) if row.get("parent") else None)
               for row in exact_members(tctx, store, ng, read)]
    return parents, read, len(ids), source.complete


def _read_children(ng: NgClient, parent: _Parent, kind: str, platform: str | None) -> None:
    try:
        data = _read(ng, "GET", f"{RELATIONS_PATH}/{_quote(parent.item_id)}", {**CHILDREN_DOWN, "kind": kind},
                     what=f"the relations of {parent.name}", ids=[parent.item_id])
    except Refusal as refused:
        if refused.code == "no_access":
            raise
        parent.failed = refused.code
        return
    parent.hidden = _whole_number(data.get("items_dropped")) if isinstance(data, dict) else 0
    for row in _dict_rows(data):
        found = None if bookkeeping_row(row) else _found_of(row)
        if (found is None or found.hit is None or found.hit.kind != kind
                or (platform and found.hit.platform != platform)):
            continue
        parent.children.setdefault(found.item_id, found)


def _bound(tctx: ToolCtx, store: RefStore, ng: NgClient, ref: str, selection: Selection,
           of: dict[str, tuple[str, str]], *, window: Any, values: str | None, period: Any) -> _Values:
    """Every member's number of one measure, read by the readers of read_table; a member without one is said why."""
    [column] = _bind(tctx, store, ng, [[ref]], selection)
    out = _Values(label=column.label)
    units: set[str | None] = set()
    for measure, problem in zip(column.measures, column.problems):
        ids = tuple(item for item, grain in of.items() if grain == (measure.grain.platform, measure.grain.kind))
        got: dict[str, Any] = {}
        if ids and not problem:
            if measure.measure_kind == "metric":
                got, problem = metric_column(tctx, ng, measure=measure, item_ids=ids, window=window,
                                             values=str(values), period=period.to_json(),
                                             subject={"selection_ref": selection.ref}, tool_name="aggregate_related")
            else:
                got, _column, problem = _property_column(tctx, store, ng, selection, measure, ids)
        for item in ids:
            cell = got.get(item)
            number, why = _operand_value(cell) if not problem else (None, problem)
            if number is None:
                reason = why if cell is not None or problem else "no_value"
                out.problems[str(reason)] = out.problems.get(str(reason), 0) + 1
                continue
            out.numbers[item] = number
            unit = measure.unit if measure.measure_kind == "metric" else (
                cell.get("unit") if isinstance(cell, dict) and cell.get("unit") else measure.unit)
            units.add(unit or None)
    missing = len(of) - len(out.numbers) - sum(out.problems.values())
    if missing > 0:
        out.problems["not_offered"] = out.problems.get("not_offered", 0) + missing
    if len({_family(unit) for unit in units}) > 1:
        said = ", ".join(sorted(printable_unit(unit) or "plain numbers" for unit in units))
        raise Refusal("malformed_request", f"The values NG gives for {column.label} carry different units ({said}), "
                      "so code does not add or compare them.", detail={"units": sorted(str(one) for one in units)},
                      next_step="Read the measure with read_table over the children and list the values as NG gives "
                                "them; say that they carry different units.")
    out.unit = next(iter(units)) if units else (column.measures[0].unit if column.measures else None)
    return out


def _ratio_units(unit: str | None, against: str | None, what: str, over: str) -> None:
    # a plain number or a count divides by anything; two amounts only when NG gives them in one unit
    if unit is None or against is None or is_count(unit_key=unit) or is_count(unit_key=against):
        return
    if _family(unit) != _family(against):
        raise Refusal("malformed_request", f"ratio_to would divide {what} in {_unit_words(unit)} by {over} in "
                      f"{_unit_words(against)}; these units do not compare, so no ratio is computed.",
                      detail={"units": {"children": unit, "parents": against}},
                      next_step="Send the call again without ratio_to and read the parents' measure with read_table; "
                                "say the two values side by side.")


def _cell(number: float | int | None, unit: str | None) -> dict[str, Any] | None:
    if number is None or (isinstance(number, float) and not math.isfinite(number)):
        return None
    printed = printable_unit(unit)
    # a ratio is said as a bare number; its unit only tells the table how to draw it
    said = spoken(number, None) if unit == RATIO else spoken(number, printed, unit_key=unit)
    return {"value": number, "text": said, "unit": printed}


def _figure(statistic: str, numbers: list[tuple[str, float]], preset: str | None, counted: int
            ) -> tuple[float | None, tuple[str, float] | None, float | None]:
    """The statistic over the children with a value; for the preset the sum without the largest, which is named."""
    if not numbers:
        # a sum over no children at all is 0; over children none of which has a value it is not known
        return (0, None, 0 if preset else None) if statistic == "sum" and not counted else (None, None, None)
    values = [one for _item, one in numbers]
    if statistic == "avg":
        return sum(values) / len(values), None, None
    if statistic in ("max", "min"):
        pick = (max if statistic == "max" else min)(numbers, key=lambda one: one[1])
        return pick[1], pick, None
    total = sum(values)
    if preset == "minus_largest_child":
        largest = max(numbers, key=lambda one: one[1])
        return total - largest[1], largest, total
    return total, None, None


def _kind_label(meta: Any, platform: str | None, kind: str) -> str | None:
    if not platform:
        return None
    try:
        return next((row["label"] for row in meta.kinds_of(platform) if row["kind"] == kind), None)
    except (NgError, Refusal):
        return None


def _measure_said(measure: MeasureRef, label: str | None, values: str | None, window: Any, *,
                  assumed: bool = False) -> str:
    name = label or measure.long_label or measure.label or measure.key or measure.ref
    if measure.measure_kind != "metric":
        return f"{name} (current configuration)"
    return f"{name}, {values} over {window.label}" + (" (no statistic was read from the question)" if assumed else "")


@tool("aggregate_related")
@reads_ng
def aggregate_related(tctx: ToolCtx, store: RefStore, ng: NgClient, args: dict[str, Any]) -> ToolAnswer:
    _checked(args)
    ctx = tctx.call
    kind = str(args["child_kind"]).strip().lower()
    platform = str(args.get("child_platform") or "").strip().lower() or None
    statistic = "count_where" if args["statistic"] == "count" and args.get("conditions") else args["statistic"]
    preset = args.get("preset")
    meta = ng_metadata(tctx, ng)
    recording = check_kind(tctx, meta, kind, [platform] if platform else [], ng=ng)
    measure = store.get_measure_ref(ctx, args["measure_ref"]) if args.get("measure_ref") else None
    if measure is not None and measure.grain.kind != kind:
        raise Refusal("malformed_request", f"{measure.ref} is a measure of kind {measure.grain.kind}, not of the child "
                      f"kind {kind}.", next_step="Take the measure_ref capabilities offers for the child kind.")
    ratio = args.get("ratio_to")
    over = store.get_measure_ref(ctx, ratio) if isinstance(ratio, str) else None
    metric = any(one is not None and one.measure_kind == "metric" for one in (measure, over))
    window = period = values = None
    assumed = False
    if metric:
        if not args.get("period"):
            raise Refusal("malformed_request", "A metric (m_) is read over a period: send period, and values when "
                          "the question names a statistic of the window.")
        period = parse_period(args["period"])
        window = _window(tctx, period)
        # the words of the sentence say the statistic across the children, never the one over the window
        values, _ = _values_mode(tctx, {"values": args.get("values"), "set_aggregate": statistic}, period,
                                 _Target(how="scope", subject={}))
        # said as assumed only when no statistic was sent and none was read from the sentence either
        assumed = args.get("values") is None and not statistics_in(tctx.sentence)

    parents, parent_set, asked, source_complete = _parents(tctx, store, ng, args)
    if over is not None and over.grain.kind not in {one.kind for one in parents}:
        raise Refusal("malformed_request", f"ratio_to {over.ref} is a measure of kind {over.grain.kind}, not of the "
                      "parents.", next_step="Take the measure_ref capabilities offers for the parent kind.")
    for one in parents:
        _read_children(ng, one, kind, platform)
    via: dict[str, Any] = {"how": "relations"}
    grains = {(one.class_ or meta.class_of(one.platform), one.platform) for one in parents}
    looked: MapLinks | None = None
    on_maps = len(grains) == 1 and all(next(iter(grains))) and not any(one.children or one.hidden or one.failed
                                                                      for one in parents)
    if on_maps:
        # a link NG keeps only on a map, such as a host and its switch port, is read from the parents' maps
        looked = links_on_maps(ng, next(iter(grains)), {one.item_id for one in parents}, kind, platform,
                               tctx.sentence)
        if looked is not None:
            for one in parents:
                one.children = dict(looked.members.get(one.item_id, {}))
                one.unsure = not one.children and bool(looked.unread or looked.types_not_read
                                                       or one.item_id in looked.unsure)
        if looked is not None and looked.members:
            via = {"how": "maps", "maps": looked.maps, "undecided": looked.undecided, "unread": looked.unread}
    if parents and not any(one.children or one.hidden for one in parents):
        raise _none_found(ng, meta, parents, kind, looked, on_maps, asked)

    union: dict[str, _Found] = {}
    owners: dict[str, list[str]] = {}
    for one in parents:
        for item, found in one.children.items():
            union.setdefault(item, found)
            owners.setdefault(item, []).append(one.item_id)
    shared = {item for item, held in owners.items() if len(held) > 1}
    children = sorted(union.values(), key=lambda one: one.name.casefold())
    child_grains = {one.item_id: (one.hit.platform, one.hit.kind) for one in children if one.hit is not None}
    children_set = _new_selection(
        tctx, store, args, [one.item_id for one in children],
        _counted_grains([(one.hit.class_ or meta.class_of(one.hit.platform), one.hit.platform, one.hit.kind)
                         for one in children if one.hit is not None]),
        complete=all(not one.failed and not one.hidden and not one.unsure for one in parents), order="by name",
        derived=[parent_set.ref])

    passing: set[str] | None = None
    judged: dict[str, Any] | None = None
    if args.get("conditions") and children:
        narrowed = narrow_selection(tctx, store, ng, {"selection_ref": children_set.ref,
                                                      "conditions": args["conditions"]})
        kept = store.get_selection(ctx, str(narrowed.refs_out.selection_ref))
        passing = set(kept.item_ids)
        judged = {"by": narrowed.narrowed.by if narrowed.narrowed else None, "passed": len(passing),
                  "not_passed": int(narrowed.summary.get("dropped") or 0),
                  "undecided": int(narrowed.summary.get("undecided") or 0)
                  + int(narrowed.summary.get("not_returned") or 0)}
    elif args.get("conditions"):
        passing = set()
        judged = {"by": None, "passed": 0, "not_passed": 0, "undecided": 0}

    valued = _Values()
    if measure is not None and children:
        measured_ids = {item: grain for item, grain in child_grains.items() if passing is None or item in passing}
        valued = _bound(tctx, store, ng, measure.ref, children_set, measured_ids, window=window, values=values,
                        period=period)
    parent_values = _Values()
    if over is not None and parents:
        parent_values = _bound(tctx, store, ng, over.ref, parent_set,
                               {one.item_id: (one.platform, one.kind) for one in parents}, window=window,
                               values=values, period=period)
    unit = (valued.unit or measure.unit) if measure is not None else None
    if over is not None:
        _ratio_units(unit, parent_values.unit or over.unit,
                     (valued.label or measure.label or measure.ref) if measure is not None else "the count",
                     parent_values.label or over.label or over.ref)

    rows: list[dict[str, Any]] = []
    for one in parents:
        counted = [item for item in one.children if passing is None or item in passing]
        row: dict[str, Any] = {"item_id": one.item_id, "object_ref": one.ref, "name": one.name,
                               "platform": one.platform, "kind": one.kind, "parent": one.parent,
                               "children": len(one.children), "shared": sum(item in shared for item in one.children)}
        if one.failed:
            row["not_read"] = True
        if one.unsure:
            row["not_known"] = True
        if one.hidden:
            row["hidden"] = one.hidden
        known = not one.failed and not one.unsure
        number: float | int | None = None
        if statistic in ("count", "count_where"):
            number = len(counted) if known else None
            if statistic == "count_where":
                row["matching"] = number
        elif known:
            numbers = [(item, valued.numbers[item]) for item in counted if item in valued.numbers]
            row["with_value"] = len(numbers)
            row["without_value"] = len(counted) - len(numbers)
            number, picked, total = _figure(statistic, numbers, preset, len(counted))
            if picked is not None:
                row["child_named"] = union[picked[0]].name
                row["child_value"] = _cell(picked[1], unit)
            if total is not None:
                row["total"] = _cell(total, unit)
        row["value"] = _cell(number, unit)
        figure = row["value"]
        if ratio is not None:
            divisor = (float(ratio) if not isinstance(ratio, str) else parent_values.numbers.get(one.item_id))
            if isinstance(ratio, str):
                row["parent_value"] = _cell(divisor, parent_values.unit)
            share = None if number is None or not divisor else number / divisor
            row["ratio"] = _cell(share, RATIO)
            figure = row["ratio"]
            if (preset and isinstance(ratio, str) and number is not None and divisor is not None
                    and _family(unit) == _family(parent_values.unit)):
                row["headroom"] = _cell(number - divisor, unit)
        row["figure"] = figure
        rows.append(row)

    ordering = args.get("ordering") or {}
    direction = ordering.get("direction") or "desc"
    keyed = sorted(((row["figure"]["value"], at) for at, row in enumerate(rows) if row["figure"] is not None),
                   key=lambda one: one[0], reverse=direction == "desc")
    ranked = [rows[at] for _value, at in keyed]
    rest = [row for row in rows if row["figure"] is None]
    ordered = ranked + rest
    limit = ordering.get("limit")
    kept_rows = ordered[:limit] if limit else ordered
    for row in kept_rows:
        # the parent's page as NG's relations answer gave it beside its children, for the rows the table keeps
        row.update(page_field(row["item_id"]))
    ties = _ties(ranked, [value for value, _at in keyed], int(limit), "figure") if limit else None
    figure_name = ("ratio" if ratio is not None else "count" if statistic in ("count", "count_where")
                   else "total without the largest child" if preset else FIGURE_WORDS[statistic])
    end = "highest" if direction == "desc" else "lowest"
    order_label = f"{end} {figure_name} first"

    for row in rows:
        members = [item for item in (next(one for one in parents if one.item_id == row["item_id"]).children)]
        held = [union[item] for item in members if union[item].hit is not None]
        row["members"] = _new_selection(
            tctx, store, args, members,
            _counted_grains([(one.hit.class_ or meta.class_of(one.hit.platform), one.hit.platform, one.hit.kind)
                             for one in held if one.hit is not None]),
            complete=not row.get("not_read") and not row.get("not_known"), order="by name",
            derived=[children_set.ref]).ref

    failed = sum(1 for one in parents if one.failed)
    not_known = sum(1 for one in parents if one.unsure)
    hidden = sum(one.hidden for one in parents)
    cut = asked - len(parents)
    without_children = sum(1 for one in parents if not one.children and not one.failed and not one.unsure
                           and not one.hidden)
    complete = bool(source_complete and not cut and not failed and not not_known and not hidden
                    and not via.get("undecided") and not via.get("unread"))
    counted_children = [item for item in union if passing is None or item in passing]
    child_platforms = sorted({one.hit.platform for one in children if one.hit is not None} | (
        {platform} if platform else set()))
    related = {
        "parents": {"asked": asked, "read": len(parents), "cut": cut, "not_read": failed, "not_known": not_known,
                    "without_children": without_children, "source_complete": source_complete,
                    "kinds": [{"platform": grain[0], "kind": grain[1], "label": _kind_label(meta, *grain)}
                              for grain in sorted({(one.platform, one.kind) for one in parents})]},
        "children": {"kind": kind, "platform": platform, "platforms": child_platforms,
                     "label": _kind_label(meta, child_platforms[0], kind) if len(child_platforms) == 1 else None,
                     "count": len(union), "pairs": sum(len(one.children) for one in parents),
                     "shared": len(shared), "hidden": hidden, "counted": len(counted_children)},
        "statistic": statistic, "preset": preset, "via": via, "order": order_label, "direction": direction,
        "figure": figure_name, "children_ref": children_set.ref,
    }
    if sum(1 for one in parents if one.hidden) > 1:
        # NG counts what it hides per parent without saying which, so one hidden under two parents is in both counts
        related["children"]["hidden_at_most"] = True
    if judged is not None:
        related["conditions"] = judged
    if measure is not None:
        related["measure"] = {"ref": measure.ref, "key": measure.key, "kind": measure.measure_kind,
                              "label": _measure_said(measure, valued.label, values, window, assumed=assumed),
                              "unit": printable_unit(unit), "unit_key": unit, "values": values,
                              "assumed": assumed}
        related["children"]["with_value"] = len([item for item in counted_children if item in valued.numbers])
        related["children"]["without_value"] = valued.problems
    if ratio is not None:
        related["ratio_to"] = ({"number": ratio} if not isinstance(ratio, str) else
                               {"ref": over.ref if over else ratio, "kind": over.measure_kind if over else None,
                                "label": _measure_said(over, parent_values.label, values, window) if over else ratio,
                                "unit": printable_unit(parent_values.unit), "unit_key": parent_values.unit,
                                "without_value": parent_values.problems})
    if window is not None:
        related["window"] = window.label
    if limit and len(kept_rows) < len(ordered):
        related["cut_at"] = limit
    if ties is not None:
        related["ties_beyond"] = {key: ties[key] for key in ("position", "count", "at_least")}

    note = _note(related)
    columns = _columns(related, statistic, preset, ratio is not None, measure is not None)
    ref = store.allocate_ref(ctx, "r")
    kept_ids = {row["item_id"] for row in kept_rows}
    out_set = _new_selection(
        tctx, store, args, [row["item_id"] for row in kept_rows],
        _counted_grains([(one.class_, one.platform, one.kind) for one in parents if one.item_id in kept_ids]),
        complete=complete and len(kept_rows) == len(ordered), order=order_label, derived=[parent_set.ref],
        result_ref=ref)
    narrowed = (Narrowed(by=f"the {len(kept_rows)} with the {end} {figure_name}", asked=len(ordered),
                         outside=len(ordered) - len(kept_rows)) if len(kept_rows) < len(ordered) else None)
    summary: dict[str, Any] = {"count": len(kept_rows), **rows_are(
        "object", f"parents, each with what code computed over its children of kind {kind}"),
        "related": related, "order": order_label, SET_NOTE: note}
    empty = None if parents else EmptyMeaning(
        statement="The set of parents asked holds no object, so no figure per parent was computed.",
        does_not_mean=["no children exist", "every figure is 0"])
    # the read is about the children's kind as well, though its rows are the parents
    coverage = Coverage(platforms=[CoveragePlatform(platform=one, kind=kind, status="covered")
                                   for one in child_platforms or recording],
                        items_dropped=ItemsDropped(acl=hidden))
    data: dict[str, Any] = {"rows": kept_rows}
    if ties is not None:
        data["ties_beyond"] = ties
    recipe = Recipe(tool="aggregate_related", args=dict(args), window=window, period_asked=period,
                    catalog_version=tctx.catalog.catalog_version())
    _store_result(tctx, store, ref=ref, tool_name="aggregate_related", recipe=recipe,
                  subject=Subject(selection_ref=out_set.ref,
                                  measure_refs=[one.ref for one in (measure, over) if one is not None]),
                  shape="rows", columns=columns, data=data, summary=summary, window=window, values_mode=values,
                  empty=empty, narrowed=narrowed,
                  coverage=coverage, missing=[],
                  complete=complete, row_count=len(kept_rows))
    answer = ToolAnswer(tool="aggregate_related", refs_out=RefsOut(result_ref=ref, selection_ref=out_set.ref),
                        summary=summary, window=window, empty=empty, narrowed=narrowed,
                        notes=[note, "A count over this result shows the table per parent and a ranking orders "
                                     "the parents; the figures, the path and the coverage are said with them."])
    shown = [{key: (value.get("text") if isinstance(value, dict) else value) for key, value in row.items()
              if key in ("object_ref", "name", "children", "matching", "with_value", "value", "ratio", "headroom",
                         "members", "not_read", "not_known", "hidden") and value is not None}
             for row in kept_rows]
    return paged(answer, shown, complete=complete, page_size=DEFAULT_PAGE_SIZE, order=order_label)


def _kinds_below(ng: NgClient, parents: list[_Parent]) -> tuple[list[dict[str, Any]], int]:
    """The kinds NG relates below the first parents it answers for, each with how many, and how many were read."""
    kinds: list[str] = []
    read = 0
    for one in [one for one in parents if not one.failed][:KINDS_READ]:
        try:
            data = _read(ng, "GET", f"{RELATIONS_PATH}/{_quote(one.item_id)}", CHILDREN_DOWN,
                         what=f"the relations of {one.name}", ids=[one.item_id])
        except Refusal:
            continue
        read += 1
        kinds += [found.hit.kind for found in (None if bookkeeping_row(row) else _found_of(row)
                                               for row in _dict_rows(data)) if found is not None and found.hit]
    return _kinds_counted(kinds), read


def _none_found(ng: NgClient, meta: Any, parents: list[_Parent], kind: str, looked: MapLinks | None,
                on_maps: bool, asked: int) -> Refusal:
    """No parent has a child of the kind NG gave or links: what was read is said, never that each has none."""
    grains = {(one.platform, one.kind) for one in parents}
    plural = (kind_nouns(_kind_label(meta, *next(iter(grains))), next(iter(grains))[1]) if len(grains) == 1
              else ("parent", "parents"))[1]
    count = len(parents)
    named = listed_names([one.name for one in parents])
    failed = [one for one in parents if one.failed]
    answered = count - len(failed)
    if not answered:
        said = [f"NG did not give the children of {named}" if count == 1 else
                f"NG did not give the children of any of the {count} {plural} read ({named})"]
    else:
        said = [f"NG's relations relate no object of kind {kind!r} below "
                + (named if count == 1 else f"any of the {answered} {plural} it answered for" if failed
                   else f"any of the {count} {plural} read ({named})")]
        if failed:
            said.append(f"NG did not give the children of the other {len(failed)}")
    if asked > count:
        said.append(f"only the first {count} of the {asked} {plural} were read")
    unsure = sum(1 for one in parents if one.unsure)
    if on_maps and looked is None:
        said.append("NG draws no map for them")
    elif looked is not None and looked.types_not_read:
        said.append("NG did not give the list of their maps, so no map was read")
    elif looked is not None:
        if looked.read:
            said.append(f"the paths of NG's map{'s' if len(looked.read) > 1 else ''} {listed_names(looked.read)} that "
                        f"name them hold no object of kind {kind!r}")
        if looked.unread:
            said.append(f"the map{'s' if len(looked.unread) > 1 else ''} {listed_names(looked.unread)} could not be "
                        "read")
        if looked.undecided:
            said.append(f"{looked.undecided} cells on the paths naming {len(looked.unsure)} of them could not be "
                        "checked")
    elif not failed and len({one.platform for one in parents}) > 1:
        said.append("their maps were not read, as they are not all of one platform")
    kinds, read = _kinds_below(ng, parents)
    text = "; ".join(said) + "."
    below = "it" if answered == 1 else "them" if read == answered else f"the first {read} of them"
    if kinds:
        text += f" Below {below} NG relates " + ", ".join(f"{one['count']} of kind {one['kind']}"
                                                         for one in kinds) + "."
    elif read:
        text += f" NG relates nothing below {below}."
    failure = next((one.failed for one in failed), None) or (looked.failed if looked is not None else None)
    step = f"Say this as it stands; never that {'it has' if count == 1 else 'these have'} no {kind}."
    if kinds:
        step += " When a kind of detail.available_kinds is what the question means, send the call again with it."
    if failure in NG_FAILING:
        step += " NG failed on a read: the same call may be sent once more."
    beside, named_by = _properties_naming_the_parent(meta, parents, kind)
    if named_by is not None:
        step += (f" The {kind} objects name their {named_by['parent_kind']} in the property {named_by['label']} "
                 f"({named_by['key']}): detail.suggested_call counts them per its value.")
    return Refusal(failure if failure in NG_FAILING else "unsupported", text, next_step=step,
                   detail={"kind": kind, "parents_read": count, "not_given": len(failed), "not_known": unsure,
                           "available_kinds": kinds, "maps_read": looked.read if looked is not None else [],
                           "maps_not_read": looked.unread if looked is not None else [],
                           "why": "kind_related_to_none", **beside})


#: The most properties of the children's kind a refusal lists.
MAX_CHILD_PROPERTIES = 20


def _properties_naming_the_parent(meta: Any, parents: list[_Parent], kind: str
                                  ) -> tuple[dict[str, Any], dict[str, str] | None]:
    """The properties NG defines for the children's kind on the parents' one platform, and the one whose key or label
    has a word of the parents' kind (a snapshot's source_volume names its volume) as a grouping to count by;
    nothing when the parents are of several platforms and kinds or NG's definitions cannot be read."""
    grains = {(one.platform, one.kind) for one in parents}
    if len(grains) != 1:
        return {}, None
    platform, parent_kind = next(iter(grains))
    try:
        if kind not in meta.kind_keys(platform):
            return {}, None
        rows = [row for row in meta.view.properties(platform, kind) if isinstance(row, dict) and row.get("property_name")]
    except (NgError, Refusal):
        return {}, None
    if not rows:
        return {}, None
    parent_words = set(words_of(parent_kind)) | set(words_of(meta.view.kind_label(platform, parent_kind) or ""))
    naming = [row for row in rows if parent_words & (set(words_of(row["property_name"]))
                                                     | set(words_of(str(row.get("label") or ""))))]
    beside: dict[str, Any] = {"child_properties": [{"key": row["property_name"], "label": row.get("label")}
                                                   for row in rows[:MAX_CHILD_PROPERTIES]]}
    if len(naming) != 1:
        return beside, None
    key = naming[0]["property_name"]
    beside["suggested_call"] = {"tool": "aggregate_objects", "arguments": {
        "operation": "count", "scope": {"platform": platform, "kind": kind}, "group_by": {"key": key}}}
    return beside, {"parent_kind": parent_kind, "key": key, "label": str(naming[0].get("label") or key)}


def _note(related: dict[str, Any]) -> str:
    """What the figures rest on, in the words the answer uses: the path, the parents read and the children counted."""
    parents_said, children = related["parents"], related["children"]
    via = related["via"]
    said = [("Children read through NG's relations" if via["how"] == "relations" else
             "Children read from NG's map" + ("s " if len(via["maps"]) > 1 else " ")
             + " and ".join(one["label"] for one in via["maps"]))
            + f": {children['count']} distinct of kind {children.get('label') or children['kind']} under "
              f"{parents_said['read']} parent{'' if parents_said['read'] == 1 else 's'}"]
    if via.get("unread"):
        said.append(f"the map{'s' if len(via['unread']) > 1 else ''} {listed_names(via['unread'])} could not be read")
    if parents_said["cut"]:
        said.append(f"only the first {parents_said['read']} of {parents_said['asked']} parents were read")
    if not parents_said["source_complete"]:
        said.append("the set of parents was itself not complete")
    if parents_said["not_read"]:
        said.append(f"NG did not give the children of {parents_said['not_read']}, so they have no figure")
    if parents_said.get("not_known"):
        said.append(f"what links {parents_said['not_known']} to that kind is not known from the maps read, so they "
                    "have no figure")
    if parents_said["without_children"]:
        one = parents_said["without_children"] == 1
        said.append(f"{parents_said['without_children']} {'has' if one else 'have'} none and "
                    + (f"{'is' if one else 'are'} listed with 0" if related["statistic"] in ZERO_WHEN_NONE else
                       f"{'has' if one else 'have'} no figure"))
    if children["shared"]:
        said.append(f"{children['shared']} lie under more than one parent and are counted under each")
    if children["hidden"]:
        said.append(f"{'up to ' if children.get('hidden_at_most') else ''}{children['hidden']} are not visible to "
                    "you and are not counted")
    if via.get("undecided"):
        said.append(f"{via['undecided']} cells of the map could not be checked")
    if related.get("conditions"):
        cond = related["conditions"]
        said.append(f"{cond['passed']} pass the conditions, {cond['not_passed']} do not"
                    + (f", {cond['undecided']} could not be judged" if cond["undecided"] else ""))
    if related.get("measure"):
        without = sum(children.get("without_value", {}).values())
        one = without == 1
        said.append(f"{children.get('with_value', 0)} with a value of {related['measure']['label']}"
                    + (f", {without} {'has' if one else 'have'} none and {'is' if one else 'are'} left out of the "
                       "figures, never counted as 0" if without else ""))
    return "; ".join(said) + "."


def _columns(related: dict[str, Any], statistic: str, preset: str | None, ratio: bool, measured: bool) -> list[Column]:
    children = related["children"]
    columns = _object_columns()
    columns.append(Column(key="children", label=children.get("label") or children["kind"], kind="number"))
    if statistic == "count_where":
        columns.append(Column(key="matching", label="Matching the conditions", kind="number"))
    if measured:
        measure = related["measure"]
        label, unit, key = measure["label"], measure["unit"], measure.get("unit_key")
        said = f"{STATISTIC_WORDS[statistic].capitalize()} of {label}"
        if preset == "minus_largest_child":
            columns.append(Column(key="total", label=f"Sum of {label}", kind="number", unit=unit, unit_key=key))
            columns.append(Column(key="child_named", label="Largest child", kind="text"))
            columns.append(Column(key="child_value", label="Its value", kind="number", unit=unit, unit_key=key))
            said = "Sum without the largest child"
        elif statistic in ("max", "min"):
            columns.append(Column(key="child_named", label=f"{STATISTIC_WORDS[statistic].capitalize()} child",
                                  kind="text"))
        columns.append(Column(key="value", label=said, kind="number", unit=unit, unit_key=key))
        columns.append(Column(key="with_value", label="Children with a value", kind="number", show="detail"))
    if ratio:
        held = related["ratio_to"]
        if "ref" in held:
            columns.append(Column(key="parent_value", label=held["label"], kind="number", unit=held["unit"],
                                  unit_key=held.get("unit_key")))
        columns.append(Column(key="ratio", label="Ratio", kind="number", unit=printable_unit(RATIO), unit_key=RATIO))
        if preset:
            columns.append(Column(key="headroom", label="Headroom", kind="number",
                                  unit=related.get("measure", {}).get("unit"),
                                  unit_key=related.get("measure", {}).get("unit_key")))
    columns.append(Column(key="members", label="Children", kind="id", show="export"))
    return columns
