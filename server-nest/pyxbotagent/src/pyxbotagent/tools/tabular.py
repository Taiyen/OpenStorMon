"""Bound columns and membership are executed together, independently of the model provider."""

import math
import re
from dataclasses import dataclass, replace
from itertools import groupby
from typing import Any

from ..compose.sentences import is_time_unit, moment, spoken, spoken_span
from ..compose.tables import epoch_ms, is_number, rows_of, value_at
from ..core.envelope import DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE, RefsOut, ToolAnswer, paged
from ..core.errors import NgError, Refusal
from ..core.model import Grain
from ..core.parts import JUDGED, SET_NOTE, EmptyMeaning, Narrowed
from ..core.period import Window, parse_period
from ..core.protocols import NgClient, RefStore, ToolCtx
from ..core.refs import Column, Filter, MeasureRef, Order, Recipe, Selection, SelectionOrigin, Subject
from ..core.units import BYTE_LADDER, YES_NO_TYPE, is_count, printable_unit
from .catalog_reads import fix_metric_rows
from .companions import ties_beyond
from .identity import _keep_measure, _one_measure_of_a_scope, grain_measures, ng_metadata, reads_ng, rows_are
from .measure import (AGGREGATE_PATH, MAX_SAMPLES_PER_READ, MAX_SERIES_OBJECTS, SAMPLE_STATE, SERIES_PATH, STALE,
                      stale_sentence, stale_times, _Target, _as_used, _ask_once, _door_bounds,
                      _items, _measure_body, _metric_rows, _object_columns, _points, _question, _stamp_sample_times,
                      _store_result, _target, _values_mode, _window, read_property_values)
from .registry import RICHER_PARSERS, say_in_answer, tool
from .sets import OP_SAID, _as_number, _grains, _in_metric_unit, _Members, _passes, _phrase, _read_access, _turn_seq


EVIDENCE = {
    "no_value": "NG returned no value",
    "not_offered": "No column binding for this platform and kind",
    "metadata_unread": "NG definitions could not be read",
    "metric_unavailable": "NG does not offer this metric",
    "unit_unconfirmed": "NG has not confirmed this unit",
    "read_failed": "NG could not read this column",
    "invalid_response": "NG returned inconsistent column data",
    "window_mismatch": "NG returned another period",
    "sample_time_unknown": "The sample time could not be confirmed",
    "measured": "Measured in the requested period",
    "configuration": "Current configuration, not historical data",
    "invalid_value": "NG holds no valid value",
    "not_used": "Not used here: NG's value for this key is not reliable",
    STALE: "No sample near the end of the period: not a current value",
}


def exact_members(tctx: ToolCtx, store: RefStore, ng: NgClient,
                  selection: Selection) -> list[dict[str, Any]]:
    _, seen = _read_access(tctx, ng, selection.item_ids, what=selection.ref)
    held = _Members(tctx, store)
    held.learn_selection(selection)
    held.learn(seen.values())
    members = []
    for item_id in dict.fromkeys(selection.item_ids):
        row = held.row(item_id)
        live = seen[item_id]
        row["ref"] = row.get("object_ref")
        row["parent"] = live.get("parent") or held.rows.get(item_id, {}).get("parent")
        if row["parent"] is None and (obj := held.refs.get(item_id)) is not None and obj.parent:
            row["parent"] = obj.parent.name
        row["class"] = held.grain_class(item_id) or ng_metadata(tctx, ng).class_of(row["platform"])
        members.append(row)
    return members


def metric_column(tctx: ToolCtx, ng: NgClient, *, measure: MeasureRef, item_ids: tuple[str, ...],
                  window: Window, values: str, period: dict[str, Any], subject: dict[str, Any],
                  tool_name: str) -> tuple[dict[str, dict[str, Any]], str | None]:
    platform, kind = measure.grain.platform, measure.grain.kind
    target = _Target(how="selection", subject=subject, item_ids=list(item_ids), kinds=[kind],
                     platforms=[platform], grains=[(platform, kind)])
    body = {"values": values, **_measure_body(measure), "scope": target.door_scope(kind),
            "start": window.from_, "end": window.to}
    question = _question(tool_name, measure, target, {"values": values, "period": period},
                         window=window, values=values)
    try:
        data = _ask_once(tctx, question, ng, AGGREGATE_PATH, body, ids=list(item_ids))
    except Refusal as exc:
        if exc.code == "no_access":
            raise
        return {}, "read_failed"
    if not isinstance(data, dict) or not isinstance(data.get("items"), list):
        return {}, "invalid_response"
    metadata = data.get("metadata") if isinstance(data.get("metadata"), dict) else {}
    coverage = metadata.get("coverage")
    if isinstance(coverage, list) and any(isinstance(one, dict) and one.get("reason")
                                        and one.get("platform") == platform for one in coverage):
        return {}, "metric_unavailable"
    used = _as_used(window, *_door_bounds(metadata, 0))
    if (used.from_ // 1000, used.to // 1000) != (window.from_ // 1000, window.to // 1000):
        return {}, "window_mismatch"
    rows = _metric_rows(data, target, compare=False, precision=measure.precision)
    if len(rows) != len(data["items"]):
        return {}, "invalid_response"
    found = {}
    for row in rows:
        if (row["item_id"] not in item_ids or row["platform"] != platform or row["kind"] != kind
                or row.get("key") not in (None, measure.key)
                or row.get("unit") != printable_unit(measure.unit, shortcut=measure.shortcut)
                or row["item_id"] in found):
            return {}, "invalid_response"
        found[row["item_id"]] = row
    for note in fix_metric_rows(tctx, rows, measure):
        say_in_answer(note)
    if values == "last":
        _stamp_sample_times(ng, rows, window, measure)
        if any(row.get("time") is not None and not window.from_ <= row["time"] <= window.to for row in rows):
            return {}, "window_mismatch"
    return found, None


def _why_none(value: Any) -> str:
    """Why a cell has no value: NG holds an impossible one, the catalogue does not use the key, or none came."""
    if isinstance(value, dict) and (value.get("not_used") or value.get("no_value_reason") or value.get("invalid")):
        return "not_used" if value.get("not_used") else "invalid_value"
    return "no_value"


@dataclass(frozen=True)
class BoundColumn:
    key: str
    label: str
    measures: tuple[MeasureRef, ...]
    problems: tuple[str | None, ...]


def _spread(tctx: ToolCtx, store: RefStore, ng: NgClient, measures: list[MeasureRef],
            selection: Selection) -> list[MeasureRef]:
    """Expand grouped capabilities by exactly the same NG key/family rules used to group their offer."""
    explicit = {(one.grain.platform, one.grain.kind) for one in measures}
    sources = []
    for measure in measures:
        grain = measure.grain.model_copy(update={"class_": measure.grain.class_
                                                or ng_metadata(tctx, ng).class_of(measure.grain.platform)})
        if not grain.class_:
            continue
        try:
            definitions, _ = grain_measures(tctx, ng, grain, measure.measure_kind)
        except (NgError, Refusal) as exc:
            if (exc.refusal() if isinstance(exc, NgError) else exc).code == "no_access":
                raise
            continue
        row = next((one for one in definitions if one["key"] == measure.key), None)
        if row is not None:
            sources.append((measure, _one_measure_of_a_scope(measure.measure_kind, row, definitions)))
    expanded = list(measures)
    for member in selection.grains:
        if (member.platform, member.kind) in explicit:
            continue
        grain = Grain(class_=member.class_ or ng_metadata(tctx, ng).class_of(member.platform),
                      platform=member.platform, kind=member.kind)
        if not grain.class_:
            continue
        source_kind = measures[0].measure_kind
        try:
            offered, version = grain_measures(tctx, ng, grain, source_kind)
        except (NgError, Refusal) as exc:
            if (exc.refusal() if isinstance(exc, NgError) else exc).code == "no_access":
                raise
            continue
        candidates = [row for row in offered if row.get("unit") == measures[0].unit and any(
            original.grain.kind == member.kind and identity == _one_measure_of_a_scope(source_kind, row, offered)
            for original, identity in sources)]
        if len(candidates) == 1:
            ref, _ = _keep_measure(tctx, store, grain, source_kind, candidates[0], version, held={},
                                  phrase=None, how="capabilities", offered_under=None)
            expanded.append(ref)
    return expanded


def _bind(tctx: ToolCtx, store: RefStore, ng: NgClient, columns: list[list[str]],
          selection: Selection) -> tuple[BoundColumn, ...]:
    bound = []
    used: set[str] = set()
    for index, refs in enumerate(columns):
        measures = [store.get_measure_ref(tctx.call, ref) for ref in refs]
        grains = {(one.grain.platform, one.grain.kind) for one in measures}
        if (len(grains) != len(measures) or used.intersection(refs)
                or len({(one.measure_kind, one.unit) for one in measures}) != 1
                or any(not one.key for one in measures)):
            raise Refusal("malformed_request", "Each column needs distinct platform/kind bindings of one source "
                          "kind and unit; a measure cannot be used twice. Use concrete refs from capabilities.")
        used.update(refs)
        measures = _spread(tctx, store, ng, measures, selection)
        problems = []
        for at, measure in enumerate(measures):
            if not measure.grain.class_:
                class_ = ng_metadata(tctx, ng).class_of(measure.grain.platform)
                if not class_:
                    raise Refusal("malformed_request", "The column's platform has no known NG class.")
                measure = measure.model_copy(update={"grain": measure.grain.model_copy(update={"class_": class_})})
                measures[at] = measure
            try:
                offered, version = grain_measures(tctx, ng, measure.grain, measure.measure_kind)
            except (NgError, Refusal) as exc:
                refusal = exc.refusal() if isinstance(exc, NgError) else exc
                if refusal.code == "no_access":
                    raise refusal
                problems.append("metadata_unread")
                continue
            definition = next((row for row in offered if row["key"] == measure.key), None)
            reason = None
            if definition is None:
                reason = "metric_unavailable"
            elif definition.get("unit") != measure.unit:
                reason = "unit_unconfirmed"
            elif measure.measure_kind == "metric" and definition.get("unit_state") not in ("stated", "none"):
                reason = "unit_unconfirmed"
            if definition is not None:
                measures[at] = measure.model_copy(update={
                    "label": definition.get("label"), "long_label": definition.get("long_label"),
                    "precision": definition.get("precision"), "shortcut": definition.get("shortcut"),
                    "ng_metadata_version": version})
            problems.append(reason)
        labels = list(dict.fromkeys(one.long_label or one.label or one.key for one in measures))
        bound.append(BoundColumn(f"column_{index + 1}", " / ".join(labels), tuple(measures), tuple(problems)))
    return tuple(bound)


def _property_column(tctx: ToolCtx, store: RefStore, ng: NgClient, selection: Selection,
                     measure: MeasureRef, item_ids: tuple[str, ...]) -> tuple[dict[str, Any], Column | None, str | None]:
    part = selection.model_copy(deep=True, update={
        "ref": store.allocate_ref(tctx.call, "s"), "item_ids": list(item_ids), "total_count": len(item_ids),
        "grains": [one.model_copy(update={"count": len(item_ids)}) for one in selection.grains
                   if (one.platform, one.kind) == (measure.grain.platform, measure.grain.kind)],
        "origin": SelectionOrigin(turn_seq=_turn_seq(tctx), operation="tool", derived_from=[selection.ref]),
    })
    store.put_selection(tctx.call, part)
    try:
        answer = read_property_values(tctx, store, ng, {"subject": {"selection_ref": part.ref},
                                      "property_refs": [measure.ref]}, exact_selection=True)
    except (NgError, Refusal) as exc:
        refusal = exc.refusal() if isinstance(exc, NgError) else exc
        if refusal.code == "no_access":
            raise refusal
        return {}, None, "read_failed"
    result = store.get_result(tctx.call, answer.refs_out.result_ref)
    column = next((one for one in result.columns if one.key == f"properties.{measure.key}"), None)
    rows = rows_of(store.read_result_data(tctx.call, result.ref))
    found = {}
    for row in rows:
        if row["item_id"] not in item_ids or row["item_id"] in found:
            return {}, None, "invalid_response"
        found[row["item_id"]] = value_at(row, f"properties.{measure.key}")
    return found, column, None


#: How a computed column is named from what it is computed of.
COMPUTED_WORDS = {"ratio": "ratio of {a} to {b}", "difference": "{a} minus {b}", "percent_of": "{a} as % of {b}",
                  "sum": "{a} plus {b}"}
#: Evidence that only says the value is there; a column of it alone is not sent.
PLAIN_EVIDENCE = frozenset({"measured", "configuration"})
SAMPLES_COMPUTED = "Computed by code from the object's samples"
COMPUTED_EVIDENCE = {
    "computed": "Computed by code from this row's values",
    "operand_missing": "An input has no value, so nothing was computed",
    "operand_not_number": "An input is not a number, so nothing was computed",
    "zero_divisor": "The divisor is zero, so no value exists",
}
NATURAL_NOTE = ("text is ordered alphabetically, case aside, with the numbers in it compared as numbers "
                "(9.0.1 before 10.0)")


@dataclass(frozen=True)
class _Operand:
    """A column of this call as later steps read it: its words, its NG unit key and when its values hold."""

    key: str
    name: str
    formula: str
    unit: str | None
    metric: bool
    current: bool
    numeric: bool
    #: False until the unit is known: NG types a configuration value without a dictionary unit from its own print
    settled: bool = True
    #: The different units the typed values of one configuration column carry; empty when they carry one
    units: tuple[str | None, ...] = ()


@dataclass(frozen=True)
class _Computed:
    key: str
    op: str
    a: str
    b: str | None
    number: float | None
    label: str
    unit: str | None


@dataclass(frozen=True)
class _Condition:
    column: str
    op: str
    value: Any
    unit: str | None


@dataclass(frozen=True)
class _Option:
    """A list option's fields, its operators and what each side holds."""

    needed: tuple[str, ...]
    ops: tuple[str, ...]
    keyed: str
    other: str


MAX_OPTIONS = 4
MAX_ORDERED = 100
FILTER_OPS = ("gt", "ge", "lt", "le", "eq", "ne")
#: The conditions of narrow_selection spell "is not" as neq; a filter takes that spelling too.
OP_ALIASES = {"neq": "ne"}
OPTIONS = {"derived": _Option(("op", "a", "b"), tuple(COMPUTED_WORDS), "a", "b"),
           "filter": _Option(("column", "op", "value"), FILTER_OPS + tuple(OP_ALIASES), "column", "value")}
#: The whole shape of each option; the tool's description only names their fields, so a refusal says the rest.
SHAPES = {
    "derived": f"a list of 1 to {MAX_OPTIONS} {{op: {', '.join(COMPUTED_WORDS)}; a: column_N or derived_N; "
               "b: column_N, derived_N or a number; unit: the unit of a number b, optional}, kept as derived_N in "
               "their order",
    "filter": f"a list of 1 to {MAX_OPTIONS} {{column: column_N or derived_N; op: {', '.join(FILTER_OPS)}; "
              "value: a number, a date and time in ISO form, or a word for eq and ne; unit: the unit of a number "
              "value, optional}",
    "order_by": f"{{column: column_N or derived_N; direction: asc or desc; limit: 1 to {MAX_ORDERED}}}",
}


def _field_problems(where: str, given: Any, needed: tuple[str, ...], optional: tuple[str, ...]) -> list[str]:
    if not isinstance(given, dict):
        return [f"{where} is no object"]
    missing = [one for one in needed if one not in given]
    other = [one for one in given if one not in needed + optional]
    return (([f"{where} lacks {', '.join(missing)}"] if missing else [])
            + ([f"{where} has no field {', '.join(other)}"] if other else [])
            + ([f"{where}.unit is {given['unit']!r}, not a unit name"]
               if not isinstance(given.get("unit"), (str, type(None))) else []))


def _option_problems(name: str, given: Any) -> list[str]:
    option = OPTIONS[name]
    if not isinstance(given, list) or not 1 <= len(given) <= MAX_OPTIONS:
        return [f"{name} is not a list of 1 to {MAX_OPTIONS} objects"]
    problems = []
    for at, one in enumerate(given, start=1):
        where = f"{name}[{at}]"
        found = _field_problems(where, one, option.needed, ("unit",))
        problems += found
        if found:
            continue
        if one["op"] not in option.ops:
            problems.append(f"{where}.op is {one['op']!r}")
        if not isinstance(one[option.keyed], str):
            problems.append(f"{where}.{option.keyed} is {one[option.keyed]!r}, not a column key")
        value = one[option.other]
        if not (isinstance(value, str) or is_number(value) or (name == "filter" and isinstance(value, bool))):
            problems.append(f"{where}.{option.other} is {value!r}")
    return problems


def _order_problems(order: Any) -> list[str]:
    problems = _field_problems("order_by", order, ("column", "direction", "limit"), ())
    if problems:
        return problems
    limit = order["limit"]
    return (([f"order_by.column is {order['column']!r}, not a column key"] if not isinstance(order["column"], str)
             else [])
            + ([f"order_by.direction is {order['direction']!r}"] if order["direction"] not in ("asc", "desc") else [])
            + ([f"order_by.limit is {limit!r}"]
               if isinstance(limit, bool) or not isinstance(limit, int) or not 1 <= limit <= MAX_ORDERED else []))


def _shape_checked(args: dict[str, Any]) -> None:
    """Every problem of every option is said at once, each with the option's whole shape."""
    problems = {name: (_order_problems(given) if name == "order_by" else _option_problems(name, given))
                for name in SHAPES if (given := args.get(name)) is not None}
    faulty = {name: found for name, found in problems.items() if found}
    if faulty:
        raise Refusal("malformed_request", " ".join(f"{'; '.join(found)}; {name} is {SHAPES[name]}."
                                                    for name, found in faulty.items()),
                      detail={"problems": [one for found in faulty.values() for one in found],
                              "shapes": {name: SHAPES[name] for name in faulty}})


#: The schema refuses a misshapen option before the tool runs; its refusal still says the option's whole shape.
RICHER_PARSERS.update({f"tools#/$defs/{shape}": (lambda given, name=name: _shape_checked({name: given}))
                       for name, shape in (("derived", "TableDerived"), ("filter", "TableFilter"),
                                           ("order_by", "TableOrder"))})


def _read_as_meant(args: dict[str, Any], where: str) -> dict[str, Any]:
    """A filter or order column given as a number or as a column's measure ref names the one column it can mean."""
    derived = args.get("derived") if isinstance(args.get("derived"), list) else []
    known = ([f"column_{index + 1}" for index in range(len(args["columns"]))]
             + [f"derived_{index + 1}" for index in range(len(derived))])

    def meant(given: Any, said: str) -> Any:
        if isinstance(given, bool) or not isinstance(given, (int, str)) or given in known:
            return given
        if isinstance(given, int):
            # counted from 1, as the keys are, or from 0: only a number both counts read alike names a column
            named = {known[at] for at in (given - 1, given) if 0 <= at < len(known)}
            if len(named) != 1:
                raise Refusal("malformed_request", f"{said} is {given}, which names "
                              f"{' or '.join(sorted(named)) or 'no column'} of this call; name it as one of "
                              f"{', '.join(known)} ({where}).", detail={"columns": known})
        else:
            named = {known[at] for at, refs in enumerate(args["columns"]) if isinstance(refs, list) and given in refs}
            if len(named) != 1:
                return given
        key = named.pop()
        say_in_answer(f"{said} {given!r} is read as {key}")
        return key

    fixed = dict(args)
    if isinstance(args.get("series"), dict) and "column" in args["series"]:
        fixed["series"] = {**args["series"], "column": meant(args["series"]["column"], "series.column")}
    if isinstance(args.get("order_by"), dict) and "column" in args["order_by"]:
        fixed["order_by"] = {**args["order_by"], "column": meant(args["order_by"]["column"], "order_by.column")}
    if isinstance(args.get("filter"), list):
        fixed["filter"] = [{**one, "column": meant(one["column"], f"filter[{at}].column")}
                           if isinstance(one, dict) and "column" in one else one
                           for at, one in enumerate(args["filter"], start=1)]
    return fixed


#: What one table read of a column's series computes, by analysis: the columns it adds, in order (key, words, kind).
SERIES_COLUMNS = {
    "hour_of_day": (("series_busiest", "highest hourly average by hour of the day", "number"),
                    ("series_busiest_hour", "busiest hour", "text"),
                    ("series_quietest", "lowest hourly average by hour of the day", "number"),
                    ("series_quietest_hour", "quietest hour", "text"),
                    ("series_daily_peak", "hour of each day's peak", "text"),
                    ("series_days", "days with samples", "count")),
    "same_hour_baseline": (("series_deviation_percent", "latest against the usual level at this hour", "percent"),
                           ("series_now", "latest", "number"),
                           ("series_usual", "average of the same hour on the days before", "number"),
                           ("series_usual_range", "range of the same hour on the days before", "text"),
                           ("series_verdict", "level against the usual range at this hour", "text"),
                           ("series_deviation", "latest minus the usual level", "number"),
                           ("series_deviation_size", "size of the deviation from the usual level", "percent"),
                           ("series_days", "earlier days with a sample at this hour", "count")),
    "trend": (("series_per_period", "trend", "number"),
              ("series_direction", "direction", "text"),
              ("series_latest", "latest", "number"),
              ("series_threshold", "threshold", "number"),
              ("series_days_to", "days until the threshold", "days"),
              ("series_reaches_on", "date the trend reaches the threshold", "text"),
              ("series_fit", "fit of the line", "text")),
}
#: The column each analysis is said by; the others are said as what it was computed of.
SERIES_MAIN = {"hour_of_day": "series_busiest_hour", "same_hour_baseline": "series_verdict",
               "trend": "series_per_period"}
#: The columns each analysis can be said by, each with what it was computed of: the first is said when a draft
#: names none (the hour, the verdict, the rate), the others when a draft names them (the quietest hour, the
#: deviation, the date the threshold is reached).
SERIES_SAID = {
    "hour_of_day": {"series_busiest_hour": ("series_busiest", "series_quietest_hour", "series_quietest",
                                            "series_daily_peak", "series_days"),
                    "series_quietest_hour": ("series_quietest", "series_busiest_hour", "series_busiest",
                                             "series_daily_peak", "series_days")},
    "same_hour_baseline": {"series_verdict": ("series_now", "series_usual", "series_usual_range",
                                              "series_deviation_percent", "series_days"),
                           "series_deviation_percent": ("series_now", "series_usual", "series_usual_range",
                                                        "series_verdict", "series_deviation", "series_days")},
    "trend": {"series_per_period": ("series_direction", "series_latest", "series_threshold", "series_days_to",
                                    "series_reaches_on", "series_fit"),
              "series_reaches_on": ("series_threshold", "series_days_to", "series_per_period", "series_direction",
                                    "series_latest", "series_fit")}}
SERIES_SHAPE = ("{column: column_N (a metric column of this call); analysis: hour_of_day, same_hour_baseline or "
                "trend; per: day, week or month (trend, optional); threshold (trend, optional): {value: a number, "
                "unit} or {percent: a number, of: column_N of the same objects}, with crossing: up (reaches it, the "
                "default) or down (drops to it)}")
#: Days a series analysis needs in its period at the least.
SERIES_MIN_DAYS = {"hour_of_day": 3, "same_hour_baseline": 4, "trend": 2}


def series_keys(args: dict[str, Any]) -> list[str]:
    """The columns a call's series option adds, in order."""
    spec = args.get("series")
    if not isinstance(spec, dict) or spec.get("analysis") not in SERIES_COLUMNS:
        return []
    return [key for key, _words, _kind in SERIES_COLUMNS[spec["analysis"]]]


def _series_checked(args: dict[str, Any], known: list[str]) -> None:
    """A series option is one analysis of one metric column of the call, said whole when misshapen."""
    spec = args.get("series")
    if spec is None:
        return
    problems = []
    if not isinstance(spec, dict):
        problems.append("series is no object")
    else:
        problems += _field_problems("series", spec, ("column", "analysis"), ("per", "threshold"))
        if spec.get("analysis") not in SERIES_COLUMNS:
            problems.append(f"series.analysis is {spec.get('analysis')!r}")
        if spec.get("column") not in known or not str(spec.get("column")).startswith("column_"):
            problems.append(f"series.column is {spec.get('column')!r}, not a column_N of this call")
        if spec.get("per") is not None and spec.get("per") not in ("day", "week", "month"):
            problems.append(f"series.per is {spec.get('per')!r}")
        threshold = spec.get("threshold")
        if threshold is not None:
            if spec.get("analysis") != "trend":
                problems.append("series.threshold goes with trend only")
            elif isinstance(threshold, dict) and "percent" in threshold and threshold.get("of") not in known:
                # database-0774 (5 Oct): refused without a word of what a share needs, the model worked out '80 % of
                # the volume' itself from the database's own maximum size and sent it as a value
                problems.append(f"series.threshold {threshold!r} names no total: a share needs of: column_N, a column "
                                "of this call that holds the object's total (its capacity, read as another column); a "
                                "column that is itself a percentage takes {value: N} instead; when NG keeps no total "
                                "for it, say that the total is not known - never work out the level yourself")
            elif not isinstance(threshold, dict) or not (
                    (set(threshold) - {"crossing"} <= {"value", "unit"} and is_number(threshold.get("value")))
                    or (set(threshold) - {"crossing"} == {"percent", "of"} and is_number(threshold.get("percent"))
                        and threshold.get("of") in known)) or threshold.get("crossing") not in (None, "up", "down"):
                problems.append(f"series.threshold is {threshold!r}")
    if problems:
        raise Refusal("malformed_request", f"{'; '.join(problems)}; series is {SERIES_SHAPE}.",
                      detail={"problems": problems, "shapes": {"series": SERIES_SHAPE}})


def _series_operands(args: dict[str, Any], known: dict[str, _Operand], columns: tuple["BoundColumn", ...],
                     window: Window | None = None) -> dict[str, _Operand]:
    """The columns a series analysis adds, as later steps (filter, order_by, derived) read them. A window the
    analysis reads in place of the person's ('now' names no days) goes with every name, so a ranking or a value of
    them never reads as over the asked period."""
    spec = args.get("series")
    if not isinstance(spec, dict) or spec.get("analysis") not in SERIES_COLUMNS:
        return {}
    source = known[spec["column"]]
    plain = next((one.label for one in columns if one.key == spec["column"]), source.name)
    if window is not None:
        plain = f"{plain} over {window.label}"
    out = {}
    for key, words, kind in SERIES_COLUMNS[spec["analysis"]]:
        unit = (source.unit if kind == "number" else "percent" if kind == "percent" else "count" if kind == "count"
                else "days" if kind == "days" else None)
        name = (f"{words} of {plain}" if key in SERIES_SAID[spec["analysis"]] or kind != "text" else words)
        if key == "series_per_period":
            name = f"trend of {plain} per {spec.get('per') or 'day'}"
        out[key] = _Operand(key, name, name, unit, True, False, kind != "text")
    return out


#: The longest a series read for a table asks NG per object, in samples.
SERIES_SAMPLES = 2000
#: The sample intervals NG keeps a series in, in minutes, from 1 hour up (any other is read from its daily table).
SERIES_INTERVALS = (60, 360, 1440)
#: How the interval of the samples read is said.
INTERVAL_WORDS = {60: "hourly", 360: "6-hourly", 1440: "daily"}
#: How the inputs of a series analysis are named when the answer says what it was computed of.
SERIES_INPUT_WORDS = {"series_busiest_hour": "busiest hour", "series_quietest": "lowest hourly average",
                      "series_busiest": "highest hourly average", "series_deviation_percent": "against the usual level",
                      "series_per_period": "trend",
                      "series_quietest_hour": "quietest hour", "series_daily_peak": "daily peak",
                      "series_days": "days", "series_now": "latest", "series_usual": "same-hour average before",
                      "series_usual_range": "same-hour range before", "series_verdict": "verdict",
                      "series_deviation": "difference", "series_direction": "direction", "series_latest": "latest",
                      "series_days_to": "days until the threshold", "series_reaches_on": "date",
                      "series_threshold": "threshold",
                      "series_fit": "fit"}


def _signed(text: str, number: float) -> str:
    return f"+{text}" if number > 0 and not text.startswith("+") else text


def _series_threshold(spec: dict[str, Any], row: dict[str, Any], unit: str | None,
                      known: dict[str, _Operand]) -> tuple[float | None, str | None, str]:
    """The level a trend is followed to, in the metric's unit: a number the call gave with its unit, or a share of
    another column of the same object (80 % of its total); None with why when the row lacks it. The third value says
    how a share was taken, for the answer."""
    threshold = spec.get("threshold")
    if not isinstance(threshold, dict):
        return None, None, ""
    if "value" in threshold:
        return _in_unit(threshold["value"], threshold.get("unit"), unit, "series.threshold"), None, ""
    other = known[threshold["of"]]
    total, why = _operand_value(row.get(threshold["of"]))
    if total is None:
        return None, f"{other.name} has no value, so there is no threshold", ""
    printed = printable_unit(unit)
    return (total * float(threshold["percent"]) / 100, None,
            f" ({spoken(float(threshold['percent']))} % of {other.name} {spoken(total, printed, unit_key=unit)})")


def _threshold_checked(spec: dict[str, Any], known: dict[str, _Operand], column: str) -> None:
    """A trend's threshold is said in a unit: a bare number only for a percentage or a count; a share of a total
    only for an amount (a share of a percentage would be a percentage of a percentage)."""
    threshold = spec.get("threshold")
    if not isinstance(threshold, dict):
        return
    unit = known[column].unit
    if "value" in threshold:
        if threshold.get("unit") is None and unit is not None and unit != "percent" and not is_count(unit_key=unit):
            raise Refusal("malformed_request", f"series.threshold.value {threshold['value']} has no unit, and "
                          f"{known[column].name} is in {_unit_words(unit)}: give its unit, or a share of the "
                          "object's total as {percent: 80, of: column_N}.")
        return
    other = known[threshold["of"]]
    if unit == "percent":
        raise Refusal("malformed_request", f"{known[column].name} is already a percentage: give the threshold as "
                      "{value: 80} (percent), not as a share of another column.")
    if threshold["of"] == column:
        # '80 %' of the used capacity itself is no level at all: the share is of the object's total
        raise Refusal("malformed_request", f"series.threshold takes a share of the object's total, never of "
                      f"{known[column].name} itself: read its total capacity as another column and name that "
                      "column in of.", next_step="Add the total (capacity) measure of the same objects as a column "
                                                 "(capabilities 'total'), then send threshold {percent: 80, of: that "
                                                 "column}.")
    if _family(other.unit) != _family(unit):
        raise Refusal("malformed_request", f"series.threshold takes a share of a column of the metric's unit: "
                      f"{other.key} is in {_unit_words(other.unit)}, the series in {_unit_words(unit)}.")


#: The days a series analysis reads back from the end of the table's period when that period is too short for it
#: ('normal for this time' names no period; the usual level is the days before).
SERIES_LOOKBACK_DAYS = {"hour_of_day": 7, "same_hour_baseline": 7, "trend": 30}
SERIES_WORDS = {"hour_of_day": "the profile by hour", "same_hour_baseline": "the usual level at this hour",
                "trend": "the trend"}


def _series_rate(series: dict[str, Any]) -> str | None:
    """The unit a series analysis is said per, which the person's words name without asking for steps: a trend's
    'per week', the profile's 'every day'."""
    if series.get("analysis") == "trend":
        return series.get("per") or "day"
    return "day" if series.get("analysis") == "hour_of_day" else None


#: Periods that name no day: an analysis over them reads the days it needs back from their end.
NO_DAY_PERIODS = frozenset({("latest", None), ("calendar", "this_hour"), ("calendar", "previous_hour"),
                            ("rolling", "lastMinute"), ("rolling", "lastHour")})


def _series_window(args: dict[str, Any], window: Window, period: Any = None) -> tuple[Window, str | None]:
    """The window a series analysis reads: the table's own when the person named a day or more ('busiest hour
    today' is today's, never a week's); a period that names no day ('now', 'this hour') makes the analysis read the
    days it needs back from its end, which the note and its claims say; the table's other columns keep the asked
    period."""
    spec = args.get("series")
    if not isinstance(spec, dict):
        return window, None
    analysis = spec["analysis"]
    named = (getattr(period, "kind", None), getattr(period, "calendar", None) or getattr(period, "rolling", None))
    # the usual level is that of the days before by what it is: a day or two asked never hold enough of them
    inherent = analysis == "same_hour_baseline" and window.to - window.from_ < SERIES_MIN_DAYS[analysis] * 86_400_000
    if not inherent and period is not None and (named[0], None if named[0] == "latest" else named[1]) not in (
            NO_DAY_PERIODS):
        return window, None
    if not inherent and period is None and window.to - window.from_ >= 86_400_000:
        return window, None
    back = SERIES_LOOKBACK_DAYS[analysis]
    label = f"the {back} days up to {moment(window.to, window.timezone)}"
    wider = Window(kind="explicit", label=label, from_=window.to - back * 86_400_000, to=window.to,
                   timezone=window.timezone)
    return wider, (f"{SERIES_WORDS[analysis]} is read from the samples of {label}, since {window.label} alone is "
                   "too short for it")


@dataclass(frozen=True)
class _SeriesPlan:
    """How a series analysis reads its samples: the window (the table's, one read back from it, or its newest days
    when hourly samples of all of it are too many), the interval, and what the note says of both."""

    window: Window
    minutes: int
    notes: tuple[str, ...]

    def differs(self, table: Window) -> bool:
        return (self.window.from_, self.window.to) != (table.from_, table.to)


def _series_plan(args: dict[str, Any], window: Window, period: Any, columns: tuple["BoundColumn", ...],
                 members: list[dict[str, Any]]) -> _SeriesPlan | None:
    spec = args.get("series")
    if not isinstance(spec, dict):
        return None
    analysis = spec["analysis"]
    column = next(one for one in columns if one.key == spec["column"])
    read, wider = _series_window(args, window, period)
    groups = [[row["item_id"] for row in members
               if (row["platform"], row["kind"]) == (measure.grain.platform, measure.grain.kind)]
              for measure in column.measures if measure.key]
    budget = max(1, min(SERIES_SAMPLES, MAX_SAMPLES_PER_READ // max([len(one) for one in groups] + [1])))
    days = (read.to - read.from_) / 86_400_000
    notes = [one for one in (wider,) if one]
    if analysis == "trend":
        # NG keeps samples at a few intervals only; any other is answered from its daily table
        minutes = next((one for one in SERIES_INTERVALS if days * 1440 / one <= budget), SERIES_INTERVALS[-1])
    else:
        # an hour of the day needs hourly samples: a longer window is read for its newest days only, and said
        minutes = 60
        if days * 24 > budget:
            hours = budget
            label = f"the {hours // 24} days up to {moment(read.to, read.timezone)}"
            notes.append(f"{SERIES_WORDS[analysis]} is read from the hourly samples of {label} of {read.label} "
                         f"({max(len(one) for one in groups) if groups else 0} objects in one read)")
            read = Window(kind="explicit", label=label, from_=read.to - hours * 3_600_000, to=read.to,
                          timezone=read.timezone)
    return _SeriesPlan(read, minutes, tuple(notes))


def _series_cells(tctx: ToolCtx, ng: NgClient, args: dict[str, Any], columns: tuple["BoundColumn", ...],
                  members: list[dict[str, Any]], plan: _SeriesPlan | None, known: dict[str, _Operand],
                  table_window: Window) -> tuple[list[Column], dict[str, Any], list[str]]:
    """The samples of the series option's column for every member, and the columns its analysis adds: their
    declared columns, the computed-summary entry of the one it is said by, and what the note says."""
    from .series_stats import PER_DAYS, hour_profile, hour_words, same_hour, trend

    spec = args.get("series")
    if not isinstance(spec, dict) or plan is None:
        return [], {}, []
    analysis, per = spec["analysis"], spec.get("per") or "day"
    column = next(one for one in columns if one.key == spec["column"])
    first = column.measures[0]
    if first.measure_kind != "metric":
        raise Refusal("malformed_request", f"series.column {column.key} ({column.label}) is current configuration; a "
                                           "series is read of a metric.")
    window, minutes = plan.window, plan.minutes
    wider = plan.differs(table_window)
    keys = [key for key, _words, _kind in SERIES_COLUMNS[analysis]]
    main = SERIES_MAIN[analysis]
    for row in members:
        for key in keys:
            row[key], row[f"{key}_evidence"] = None, "No samples were read for this object"
    points: dict[str, list[list[Any]]] = {}
    said: list[str] = list(plan.notes)
    for measure in column.measures:
        ids = [row["item_id"] for row in members
               if (row["platform"], row["kind"]) == (measure.grain.platform, measure.grain.kind)]
        if not ids or not measure.key:
            continue
        if len(ids) > MAX_SERIES_OBJECTS:
            raise Refusal("malformed_request", f"series reads the samples of at most {MAX_SERIES_OBJECTS} objects; "
                                               f"this table holds {len(ids)} of one kind.",
                          next_step="Narrow the selection first, or read the table without series.")
        start, end = window.from_ // 1000, max(window.to // 1000, window.from_ // 1000 + 1)
        try:
            data = ng.post(SERIES_PATH, {"uuids": ids, "metric": [measure.key], "start": start, "end": end,
                                         "overrideInterval": minutes, "format": "json"})
        except NgError as exc:
            said.append(f"NG could not read the samples of {column.label} for {len(ids)} objects "
                        f"({exc.refusal().message})")
            for row in members:
                if row["item_id"] in ids:
                    for key in keys:
                        row[f"{key}_evidence"] = "NG could not read the samples"
            continue
        for item in _items(data):
            item_id = str(item.get("item_id") or "")
            if item_id in ids and item_id not in points:
                points[item_id] = _points(item.get("timeseries"))
    unit = first.unit
    printed = printable_unit(unit, shortcut=first.shortcut)
    zone = window.timezone

    in_percent = unit == "percent"

    def number(value: float, *, signed: bool = False, at: int | None = None, points: bool = False) -> dict[str, Any]:
        # a difference or a rate of a percentage is in percentage points, never in percent of itself
        text = f"{spoken(value)} percentage points" if points and in_percent else spoken(value, printed, unit_key=unit)
        text = _signed(text, value) if signed else text
        return {"value": value, "text": text + (f" ({moment(at, zone)})" if at is not None else ""), "unit": printed}

    def percent(value: float, *, signed: bool = True) -> dict[str, Any]:
        text = spoken(value, "%", unit_key="percent")
        return {"value": value, "text": _signed(text, value) if signed else text, "unit": "%"}

    def count(value: int) -> dict[str, Any]:
        return {"value": value, "text": str(value), "unit": None}

    def fill(row: dict[str, Any], key: str, cell: Any) -> None:
        row[key] = cell
        if cell is not None:
            row[f"{key}_evidence"] = SAMPLES_COMPUTED

    for row in members:
        found = points.get(row["item_id"])
        if found is None:
            continue
        if analysis == "hour_of_day":
            got = hour_profile(found, zone, min_days=3 if wider else 1)
            if "why" in got:
                for key in keys:
                    row[f"{key}_evidence"] = got["why"][:1].upper() + got["why"][1:]
                continue
            fill(row, "series_busiest", number(got["busiest"]))
            fill(row, "series_busiest_hour", hour_words(got["busiest_hour"]))
            fill(row, "series_quietest", number(got["quietest"]))
            fill(row, "series_quietest_hour", hour_words(got["quietest_hour"]))
            if got["peak_of"]:
                fill(row, "series_daily_peak", f"{got['peak_days']} of {got['peak_of']} days peak within an hour of "
                                               f"{hour_words(got['peak_hour'])}")
            else:
                row["series_daily_peak_evidence"] = "No day holds enough hours of samples to tell its peak hour"
            fill(row, "series_days", count(got["days"]))
        elif analysis == "same_hour_baseline":
            got = same_hour(found, zone)
            if got.get("now") is not None:
                fill(row, "series_now", number(got["now"], at=got["now_at"]))
            if "why" in got:
                for key in keys:
                    if row[key] is None:
                        row[f"{key}_evidence"] = got["why"][:1].upper() + got["why"][1:]
                continue
            if got["deviation_percent"] is not None:
                fill(row, "series_deviation_percent", percent(got["deviation_percent"]))
                fill(row, "series_deviation_size", percent(abs(got["deviation_percent"]), signed=False))
            else:
                for key in ("series_deviation_percent", "series_deviation_size"):
                    row[f"{key}_evidence"] = "The usual level is 0, so no percent exists"
            fill(row, "series_usual", number(got["usual"]))
            fill(row, "series_usual_range", spoken_span(got["low"], got["high"], printed, unit_key=unit))
            fill(row, "series_verdict", got["verdict"])
            fill(row, "series_deviation", number(got["deviation"], signed=True, points=True))
            fill(row, "series_days", count(got["days"]))
        else:
            threshold, lacking, said_of = _series_threshold(spec, row, unit, known)
            asked_way = (spec.get("threshold") or {}).get("crossing")
            way = asked_way or "up"
            got = trend(found, per=per, threshold=threshold, crossing=asked_way)
            if "why" in got:
                for key in keys:
                    row[f"{key}_evidence"] = got["why"][:1].upper() + got["why"][1:]
                continue
            cell = number(got["per_period"], signed=True, points=True)
            cell["text"] += f" per {per}"
            fill(row, "series_per_period", cell)
            fill(row, "series_direction", got["direction"])
            fill(row, "series_latest", number(got["latest"], at=got["latest_at"]))
            fit = f"{got['points']} {INTERVAL_WORDS[minutes]} samples over {spoken(got['span_days'])} days"
            fill(row, "series_fit", fit + (f", r\u00b2 {got['fit']:.2f}" if got["fit"] is not None else ""))
            if threshold is not None:
                # the level followed is said with how it was taken, so a wrong one shows
                fill(row, "series_threshold", {**number(threshold), "text": number(threshold)["text"] + said_of
                                               + (", crossed downward" if way == "down" else ", crossed upward")})
            if got.get("days_to") is not None:
                fill(row, "series_days_to", {"value": got["days_to"], "text": f"{spoken(got['days_to'])} days",
                                             "unit": "days"})
                fill(row, "series_reaches_on", (f"{got.get('crossing') or 'reaches it'} on "
                                                f"{moment(got['reaches_at'], zone)}") if got.get("reaches_at")
                     else str(got.get("reaches")))
            else:
                why = lacking or got.get("reaches") or "no threshold was given"
                for key in ("series_days_to", "series_reaches_on"):
                    row[f"{key}_evidence"] = f"No date: {why}"
    declared: list[Column] = []
    for key, _words, kind in SERIES_COLUMNS[analysis]:
        operand = known[key]
        shown = printable_unit(operand.unit, shortcut=first.shortcut) if operand.unit == unit else (
            "%" if kind == "percent" else "days" if kind == "days" else None)
        declared.append(Column(key=key, label=operand.name[:1].upper() + operand.name[1:] + f", {window.label}",
                               kind="text" if kind == "text" else "number", unit=shown,
                               unit_key=unit if operand.unit == unit else None, empty_text="Unavailable"))
        if any(row.get(f"{key}_evidence") not in (None, SAMPLES_COMPUTED) for row in members):
            declared.append(Column(key=f"{key}_evidence", label=f"{operand.name}: evidence", kind="text",
                                   show="detail"))
    valued = sum(row[main] is not None for row in members)
    why: dict[str, int] = {}
    for row in members:
        if row[main] is None:
            why[row[f"{main}_evidence"]] = why.get(row[f"{main}_evidence"], 0) + 1
    said_by = SERIES_SAID[analysis]
    texts = {key for key, _words, kind in SERIES_COLUMNS[analysis] if kind == "text"}
    summary = {key: {"label": known[key].name, "op": analysis,
                     "unit": None if key in texts else "%" if key == "series_deviation_percent" else printed,
                     **({"text": True} if key in texts else {}), **({"default": True} if key == main else {}),
                     "inputs": [{"column": one, "name": SERIES_INPUT_WORDS.get(one, known[one].name)} for one in inputs],
                     "series": {"column": column.key, "sample_minutes": minutes, "window": window.to_json(),
                                "per": per if analysis == "trend" else None},
                     "with_value": sum(row[key] is not None for row in members), "without_value": why}
               for key, inputs in said_by.items()}
    said.append(f"{known[main].name} is computed by code from the samples of {column.label} "
                f"({INTERVAL_WORDS[minutes]} samples over {window.label}, "
                f"times in {zone}) for {valued} of {len(members)}"
                + "".join(f"; {count} without a value: {reason[:1].lower()}{reason[1:]}"
                          for reason, count in why.items()))
    return declared, summary, said


def _named_keys(args: dict[str, Any]) -> dict[str, Any]:
    """Every column a computed column, a filter or an order names belongs to this call; checked before any read."""
    where = "column_N is the Nth columns entry, derived_N an earlier computed column, series_* a column of series"
    args = _read_as_meant(args, where)
    _shape_checked(args)
    known = [f"column_{index + 1}" for index in range(len(args["columns"]))]
    _series_checked(args, known)
    known += series_keys(args)
    for index, spec in enumerate(args.get("derived") or []):
        key = f"derived_{index + 1}"
        for side in ("a", "b"):
            named = spec[side]
            if named not in known and isinstance(named, str):
                raise Refusal("malformed_request", f"{key}.{side} is {named!r}, which is no column of this call; "
                              f"use one of {', '.join(known)} ({where}).", detail={"columns": known})
        if isinstance(spec["b"], str) and spec.get("unit"):
            raise Refusal("malformed_request", f"{key}.unit is the unit of a number b; its b is a column.")
        known.append(key)
    named = [one["column"] for one in args.get("filter") or []]
    if args.get("order_by"):
        named.append(args["order_by"]["column"])
    for one in named:
        if one not in known:
            raise Refusal("malformed_request", f"{one!r} is no column of this call; use one of {', '.join(known)} "
                          f"({where}).", detail={"columns": known})
    return args


def _operands(columns: tuple["BoundColumn", ...], values: str) -> dict[str, _Operand]:
    out = {}
    for column in columns:
        first = column.measures[0]
        metric = first.measure_kind == "metric"
        name = f"{values} {column.label}" if metric else column.label
        out[column.key] = _Operand(column.key, name, name if metric else f"{column.label} (current configuration)",
                                   first.unit, metric, not metric, metric, settled=metric or first.unit is not None)
    return out


def _family(unit: str | None) -> str:
    return "number" if unit is None or is_count(unit_key=unit) else unit


def _unit_words(unit: str | None) -> str:
    return printable_unit(unit) or (unit if unit and not is_count(unit_key=unit) else "plain numbers")


def _typed_number(cell: Any) -> bool:
    """A cell NG typed as a number and gave as one, so its unit is the one NG gives it."""
    return (isinstance(cell, dict) and cell.get("type") not in ("timestamp", YES_NO_TYPE)
            and not is_time_unit(cell.get("unit")) and is_number(cell.get("value")))


def _settled(operand: _Operand, rows: list[dict[str, Any]]) -> _Operand:
    """A configuration column's unit as NG's typed values carry it, checked against its dictionary unit."""
    units = {cell.get("unit") or None for row in rows if _typed_number(cell := row.get(operand.key))}
    if operand.unit is not None:
        units.add(operand.unit)
    if len({_family(unit) for unit in units}) > 1:
        return replace(operand, settled=True, units=tuple(sorted(units, key=lambda one: one or "")))
    unit = operand.unit if operand.unit is not None or not units else max(units, key=lambda one: one or "")
    return replace(operand, unit=unit, settled=True)


def _one_unit(operand: _Operand, where: str, done: str) -> None:
    """A column whose values NG gives in different units is never computed, compared or ordered as one."""
    if operand.units:
        said = ", ".join(_unit_words(unit) for unit in operand.units)
        raise Refusal("malformed_request", f"{where}: the values NG gives for {operand.name} carry different units "
                      f"({said}), so code does not {done} them.",
                      detail={"column": operand.key, "units": [printable_unit(unit) for unit in operand.units]},
                      next_step="Read the column without this option and list its values as NG gives them; say "
                                "that they carry different units.")


def _uncoerced(cell: Any) -> bool:
    """A value NG types as a number or a time but could not read as one, such as 'N/A'."""
    if not isinstance(cell, dict) or cell.get("value") is None or cell.get("value") == "":
        return False
    if cell.get("type") == "number":
        return not is_number(cell["value"])
    return cell.get("type") == "timestamp" and epoch_ms(cell["value"]) is None


def _in_unit(number: Any, said: str | None, unit: str | None, where: str) -> float:
    """A number the call gives, in the unit of the column it is set against."""
    converted = _in_metric_unit(number, said, unit) if said else _as_number(number)
    if converted is None:
        raise Refusal("malformed_request", f"{where}: {number!r} {said or ''} does not convert to "
                      f"{_unit_words(unit)}, the unit of the column it is set against.".replace("  ", " "),
                      detail={"value": number, "unit": said, "column_unit": printable_unit(unit)})
    return float(converted)


def _computed_plan(args: dict[str, Any], known: dict[str, _Operand]) -> list[_Computed]:
    """Each computed column checked for the units known so far; a later one may use an earlier one."""
    plan = []
    for index, spec in enumerate(args.get("derived") or []):
        key, op = f"derived_{index + 1}", spec["op"]
        a = known[spec["a"]]
        b = known.get(spec["b"]) if isinstance(spec["b"], str) else None
        for one in (a, b):
            if one is not None:
                _one_unit(one, f"{key} ({op})", "compute with")
        units = [one.unit for one in (a, b) if one is not None]
        if any(is_time_unit(unit) for unit in units):
            raise Refusal("malformed_request", f"{key} ({op}) is computed of numbers, not of times.")
        unit = "percent" if op == "percent_of" else "ratio" if op == "ratio" else a.unit
        metric, current = a.metric or bool(b and b.metric), a.current or bool(b and b.current)
        if not a.settled or (b is not None and not b.settled):
            # checked again once NG's typed values have given the unit
            known[key] = _Operand(key, key, key, unit, metric, current, True, settled=op in ("percent_of", "ratio"))
            continue
        if b is not None and _family(a.unit) != _family(b.unit):
            raise Refusal("malformed_request", f"{key} ({op}) takes two values of one unit: {a.key} is in "
                          f"{_unit_words(a.unit)} and {b.key} in {_unit_words(b.unit)}, so it is not computed.",
                          detail={"derived": key, "units": {a.key: a.unit, b.key: b.unit}},
                          next_step="Compute only between columns of one unit; say the two values side by side.")
        number = None if b is not None else _in_unit(spec["b"], spec.get("unit"), a.unit, key)
        said_b = (f"({b.name})" if b.key.startswith("derived_") else b.formula) if b is not None else (
            spoken(number, printable_unit(a.unit), unit_key=a.unit))
        said_a = f"({a.name})" if a.key.startswith("derived_") else a.formula
        label = COMPUTED_WORDS[op].format(a=said_a, b=said_b)
        plan.append(_Computed(key, op, a.key, b.key if b is not None else None, number, label, unit))
        known[key] = _Operand(key, label, label, unit, metric, current, True)
    return plan


def _operand_value(cell: Any) -> tuple[float | None, str | None]:
    if cell is None:
        return None, "operand_missing"
    value = cell.get("value") if isinstance(cell, dict) else cell
    if isinstance(cell, dict) and (cell.get("type") in ("timestamp", YES_NO_TYPE) or is_time_unit(cell.get("unit"))):
        return None, "operand_not_number"
    if value is None or value == "":
        return None, "operand_missing"
    # NG types a number property as a number; a value it kept as text is no number, whatever it spells
    return (float(value), None) if is_number(value) else (None, "operand_not_number")


def _computed_cell(spec: _Computed, row: dict[str, Any]) -> tuple[dict[str, Any] | None, str]:
    """The value of one computed cell, or none with why: a missing input or a zero divisor is never 0."""
    a, why = _operand_value(row.get(spec.a))
    b, why_b = (spec.number, None) if spec.b is None else _operand_value(row.get(spec.b))
    if why or why_b:
        return None, str(why or why_b)
    if spec.op in ("ratio", "percent_of") and b == 0:
        return None, "zero_divisor"
    value = {"sum": lambda: a + b, "difference": lambda: a - b, "ratio": lambda: a / b,
             "percent_of": lambda: a / b * 100}[spec.op]()
    if not math.isfinite(value):
        return None, "operand_not_number"
    printed = printable_unit(spec.unit)
    return {"value": value, "text": spoken(value, printed, unit_key=spec.unit), "unit": printed}, "computed"


def computed_said(spec: _Computed, known: dict[str, _Operand]) -> dict[str, Any]:
    """What a computed column is computed of, for the answer that says one of its values: the operation and each
    input as a column of the table (its key and words) or as the number the call gave."""
    inputs: list[dict[str, Any]] = [{"column": spec.a, "name": known[spec.a].name}]
    if spec.b is not None:
        inputs.append({"column": spec.b, "name": known[spec.b].name})
    else:
        inputs.append({"number": spec.number, "unit": printable_unit(known[spec.a].unit)})
    return {"label": spec.label, "op": spec.op, "unit": printable_unit(spec.unit), "inputs": inputs}


def _cell_value(cell: Any) -> Any:
    value = cell.get("value") if isinstance(cell, dict) else cell
    return None if value is None or value == "" or _uncoerced(cell) else value


def _cell_kind(cell: Any) -> str | None:
    value = _cell_value(cell)
    if value is None:
        return None
    if isinstance(cell, dict) and (cell.get("type") == "timestamp" or is_time_unit(cell.get("unit"))):
        return "time" if epoch_ms(value) is not None else "text"
    return "number" if is_number(value) else "text"


def _kind_of(rows: list[dict[str, Any]], operand: _Operand) -> str | None:
    """How a column's values compare: all numbers, all times NG typed as times, else as text; None without values."""
    if operand.numeric:
        return "number"
    kinds = {_cell_kind(row.get(operand.key)) for row in rows} - {None}
    return (kinds.pop() if len(kinds) == 1 else "text") if kinds else None


def _natural(text: str) -> tuple[tuple[int, int, str], ...]:
    """Text case-folded with each run of digits compared as a number."""
    return tuple((0, int(run), "") if digits else (1, 0, run)
                 for digits, chars in groupby(text.casefold(), str.isdecimal) for run in ["".join(chars)])


def _order_key(cell: Any, kind: str | None) -> Any:
    value = _cell_value(cell)
    if value is None:
        return None
    if kind == "number":
        return float(value) if is_number(value) else None
    if kind == "time":
        return epoch_ms(value)
    raw = cell.get("raw") if isinstance(cell, dict) else None
    return _natural(raw if isinstance(raw, str) and raw.strip() else str(value))


def _instant(value: Any) -> int | None:
    """A date and time the call names in ISO form; a bare number is none."""
    text = value.strip() if isinstance(value, str) else ""
    return None if not text or text.isdigit() else epoch_ms(text)


def _threshold(cond: _Condition, kind: str | None, operand: _Operand) -> Any:
    """The value a condition compares with, as the column's values compare; text is only ever equal or not."""
    instant = _instant(cond.value)
    if kind == "text" and (instant is not None or cond.op not in ("eq", "ne")):
        # as in NG's own conditions and narrow_selection, an order on text never decides a row, however it is spelled
        why = ("as times, so code does not compare them with a date and time" if instant is not None else
               f"as numbers or times, so code does not judge whether they are {OP_SAID[cond.op]} {cond.value!r}; "
               "text has no order a threshold could be set against")
        raise Refusal("malformed_request", f"filter on {cond.column}: NG does not type the values of {operand.name} "
                      f"{why}.", detail={"column": cond.column, "compared_as": "text", "op": cond.op,
                                         "value": cond.value},
                      next_step="Read the column without this filter and list its values as NG gives them; say that "
                                "code could not compare them with that value.")
    if kind == "number":
        _one_unit(operand, f"filter on {cond.column}", "compare")
        small = is_number(cond.value) and not isinstance(cond.value, bool) and abs(float(cond.value)) < 1024
        if cond.unit is None and operand.unit in BYTE_LADDER and small:
            # 'above 80 %' sent as 0.8 or 80 on a column of bytes would let every row pass: an amount is said in a unit
            raise Refusal("malformed_request", f"filter on {cond.column}: {cond.value!r} has no unit, and "
                          f"{operand.name} is in {_unit_words(operand.unit)}; give the value's unit "
                          f"({', '.join(BYTE_LADDER[operand.unit][1][2:5])}).",
                          detail={"column": cond.column, "value": cond.value, "column_unit": operand.unit},
                          next_step="For a share of a total ('more than 80 % full'), compute it with derived "
                                    "percent_of (used of total) and filter that column.")
        return _in_unit(cond.value, cond.unit, operand.unit, f"filter on {cond.column}")
    if kind == "time":
        if instant is None:
            raise Refusal("malformed_request", f"filter on {cond.column}: the column holds times; compare it with a "
                          "date and time in ISO form (2026-09-01T00:00:00Z), not a number.")
        return instant
    return cond.value


def _judged(cond: _Condition, cell: Any, kind: str | None, threshold: Any) -> bool | None:
    """Whether a row passes; None when its value cannot tell."""
    if _cell_value(cell) is None:
        return None
    if kind == "text" and cond.op in ("eq", "ne"):
        same = _passes({"op": "eq", "value": threshold}, cell)
        return None if same is None else same == (cond.op == "eq")
    key = _order_key(cell, kind)
    if key is None:
        return None
    return {"eq": key == threshold, "ne": key != threshold, "gt": key > threshold, "ge": key >= threshold,
            "lt": key < threshold, "le": key <= threshold}[cond.op]


#: How a comparison with a time is said.
TIME_SAID = {"gt": "after", "ge": "at or after", "lt": "before", "le": "at or before"}


def _condition_words(cond: _Condition, operand: _Operand, threshold: Any, kind: str | None) -> str:
    said = (spoken(threshold, printable_unit(operand.unit), unit_key=operand.unit) if kind == "number"
            else str(cond.value))
    op = TIME_SAID.get(cond.op, OP_SAID[cond.op]) if kind == "time" else OP_SAID[cond.op]
    return f"{operand.name} {op} {said}"


def _same_key(key: Any, other: Any) -> bool:
    """Two order keys that tie: equal, or numbers code computed that differ only by floating-point noise (a share of
    one day's curve computed for two interfaces)."""
    if key == other:
        return True
    if isinstance(key, float) and isinstance(other, float):
        return math.isclose(key, other, rel_tol=1e-9, abs_tol=1e-12)
    return False


def _ties(valued: list[dict[str, Any]], keys: list[Any], limit: int, column: str) -> dict[str, Any] | None:
    """Rows past the cut sharing its last place, compared by rank so that text and times tie as numbers do."""
    if not 0 < limit < len(valued):
        return None
    ranks, rank = [], 0
    for index, key in enumerate(keys):
        rank += 1 if index and not _same_key(key, keys[index - 1]) else 0
        ranks.append(rank)
    proxies = [{"value": place, "name": row.get("name"), "parent": row.get("parent"),
                "text": (row.get(column) or {}).get("text") if isinstance(row.get(column), dict) else None}
               for place, row in zip(ranks, valued)]
    found = ties_beyond(proxies[:limit], proxies[limit:], len(proxies) - limit + 1)
    if found is not None:
        found["value"] = _cell_value(valued[limit - 1].get(column))
    return found


#: Text that is one whole number and at most a unit word, the same in every cell ("278 Day"): ranked by that number.
_NUMBER_AS_TEXT = re.compile(r"\s*\d+\s*([^\W\d_]*)\s*")


def _numbers_as_text(rows: list[dict[str, Any]], column: str) -> bool:
    units: set[str] = set()
    for row in rows:
        cell = row.get(column)
        value = _cell_value(cell)
        if value is None:
            continue
        raw = cell.get("raw") if isinstance(cell, dict) else None
        text = raw if isinstance(raw, str) and raw.strip() else value
        found = _NUMBER_AS_TEXT.fullmatch(text) if isinstance(text, str) else None
        if found is None:
            return False
        units.add(found[1].casefold())
    return len(units) == 1


def _order_label(operand: _Operand, kind: str | None, direction: str, numbers: bool = False) -> str:
    if kind == "text" and not numbers:
        # text has no highest or earliest: a date NG keeps as text is ordered by its letters, never by its time
        return f"{operand.name} in text order, {'A to Z' if direction == 'asc' else 'Z to A'}"
    end = (("latest", "earliest") if kind == "time" else ("highest", "lowest"))[direction != "desc"]
    return f"{end} {operand.name} first"


#: At most this many columns in one table (the schema's columns.maxItems).
MAX_TABLE_COLUMNS = 8


def _one_column_per_ref(tctx: ToolCtx, store: RefStore, args: dict[str, Any]) -> dict[str, Any]:
    """A columns entry of several refs of one platform and kind is read as one column per ref. A column holds one
    ref per platform and kind (_bind refuses two), so such an entry can only be several columns sent inside one list
    ('columns: [["m_4", "m_5"]]' beside a computed column over column_1 and column_2). An entry whose refs are of
    different platforms or kinds is one column as sent, and a ref the thread does not hold is left to the read's own
    refusal."""
    columns = args.get("columns")
    if not isinstance(columns, list):
        return args
    out: list[Any] = []
    split: list[list[str]] = []
    for refs in columns:
        if isinstance(refs, list) and len(refs) > 1 and all(isinstance(one, str) for one in refs):
            try:
                grains = {(held.grain.platform, held.grain.kind)
                          for held in (store.get_measure_ref(tctx.call, one) for one in refs)}
            except Refusal:
                grains = set()
            if len(grains) == 1:
                out += [[one] for one in refs]
                split.append(refs)
                continue
        out.append(refs)
    if not split or len(out) > MAX_TABLE_COLUMNS:
        return args
    said = "; ".join("[" + ", ".join(refs) + "]" for refs in split)
    say_in_answer(f"columns {said} {'was' if len(split) == 1 else 'were'} read as one column per ref: a column holds "
                  "one ref per platform and kind, so refs of one platform and kind are separate columns, counted "
                  "as column_N in the order sent")
    return {**args, "columns": out}


def _objects_selection(tctx: ToolCtx, store: RefStore, ng: NgClient, args: dict[str, Any]) -> dict[str, Any]:
    """A table over objects the call names by their refs reads the exact set of them, each once in the order named:
    one object's two quantities computed against each other ('read to write ratio of vol_db_25') need no listing
    first. A call names its set one way only."""
    refs = args.get("object_refs")
    if refs is None:
        if not args.get("selection_ref"):
            raise Refusal("malformed_request", "read_table needs selection_ref (a held set) or object_refs (the "
                                               "objects themselves).")
        return args
    if args.get("selection_ref"):
        raise Refusal("malformed_request", "read_table takes selection_ref or object_refs, not both.")
    target = _target(tctx, store, {"object_refs": list(refs)}, ng)
    rows = [{"item_id": obj.item_id, "platform": obj.platform, "kind": obj.kind} for obj in target.objects]
    item_ids = list(dict.fromkeys(row["item_id"] for row in rows))
    now = tctx.now_ms()
    selection = Selection(ref=store.allocate_ref(tctx.call, "s"),
                          recipe=Recipe(tool="read_table", args={"object_refs": list(refs)}, window=None,
                                        period_asked=None, catalog_version=tctx.catalog.catalog_version()),
                          item_ids=item_ids, grains=_grains(rows), order=Order(label="in the order named"),
                          filters=[], complete=True, total_count=len(item_ids), note=None, narrowed=None,
                          coverage=None, origin=SelectionOrigin(turn_seq=_turn_seq(tctx), phrase=_phrase(tctx),
                                                                operation="tool", derived_from=[]),
                          related_to=None, result_ref=None, created_at=now)
    store.put_selection(tctx.call, selection)
    return {**{key: value for key, value in args.items() if key != "object_refs"}, "selection_ref": selection.ref}


@tool("read_table")
@reads_ng
def read_table(tctx: ToolCtx, store: RefStore, ng: NgClient, args: dict[str, Any]) -> ToolAnswer:
    args = _named_keys(_one_column_per_ref(tctx, store, _objects_selection(tctx, store, ng, args)))
    selection = store.get_selection(tctx.call, args["selection_ref"])
    period = parse_period(args["period"])
    series = args.get("series") if isinstance(args.get("series"), dict) else {}
    # 'per week' of a trend is the unit of its rate, not a step of the table
    window = _window(tctx, period, rate_per=_series_rate(series))
    # the table's filter is no metric threshold: the statistic is chosen as for a plain table
    read = {key: value for key, value in args.items() if key not in ("derived", "filter", "order_by")}
    values, _assumed = _values_mode(tctx, read, period, _Target(how="scope", subject={}))
    members = exact_members(tctx, store, ng, selection)
    columns = _bind(tctx, store, ng, args["columns"], selection)
    known = _operands(columns, values)
    plan = _series_plan(args, window, period, columns, members) if isinstance(args.get("series"), dict) else None
    known.update(_series_operands(args, known, columns, plan.window if plan and plan.differs(window) else None))
    if isinstance(args.get("series"), dict) and args["series"].get("analysis") == "trend":
        _threshold_checked(args["series"], known, args["series"]["column"])
    _computed_plan(args, known)
    conditions = [_Condition(one["column"], OP_ALIASES.get(one["op"], one["op"]), one["value"], one.get("unit"))
                  for one in args.get("filter") or []]
    for cond in conditions:
        if known[cond.column].settled and (known[cond.column].numeric or (is_number(cond.value) and cond.unit)):
            _threshold(cond, "number", known[cond.column])
    joined = {(row["platform"], row["item_id"]): row for row in members}
    declared = _object_columns()
    coverage, sources, measure_refs = {}, [], []
    stale: dict[str, str] = {}
    for column in columns:
        first = column.measures[0]
        is_metric = first.measure_kind == "metric"
        label = column.label + (f", {values}, {window.label}" if is_metric else " (current configuration)")
        display = Column(key=column.key, label=label, kind="number" if is_metric else "text",
                         unit=printable_unit(first.unit), unit_key=first.unit, precision=first.precision,
                         empty_text="Unavailable")
        for row in members:
            row[column.key] = None
            row[f"{column.key}_status"] = "not_offered"
            row[f"{column.key}_time"] = None
        for measure, problem in zip(column.measures, column.problems):
            ids = tuple(row["item_id"] for row in members if
                        (row["platform"], row["kind"]) == (measure.grain.platform, measure.grain.kind))
            measure_refs.append(measure.ref)
            got = {}
            if ids and not problem:
                if is_metric:
                    got, problem = metric_column(tctx, ng, measure=measure, item_ids=ids, window=window,
                        values=values, period=period.to_json(), subject={"selection_ref": selection.ref},
                        tool_name="read_table")
                else:
                    got, prop, problem = _property_column(tctx, store, ng, selection, measure, ids)
                    if prop is not None:
                        display = prop.model_copy(update={"key": column.key, "label": label, "empty_text": "Unavailable"})
            for item_id in ids:
                row = joined[(measure.grain.platform, item_id)]
                value = got.get(item_id)
                status = problem or _why_none(value)
                if not problem and value is not None and value.get("value") is not None:
                    row[column.key] = ({"value": value["value"], "text": value["text"], "unit": value["unit"]}
                                       if is_metric else value)
                    row[f"{column.key}_time"] = value.get("time") if is_metric else tctx.now_ms()
                    status = ("measured" if values != "last" or value.get("time") is not None
                              else "sample_time_unknown") if is_metric else "configuration"
                row[f"{column.key}_status"] = status
            sources.append({"column": column.key, "measure_ref": measure.ref, "kind": measure.measure_kind,
                            "platform": measure.grain.platform, "object_kind": measure.grain.kind,
                            "key": measure.key, "unit": measure.unit, "metadata_version": measure.ng_metadata_version,
                            "asked": len(ids), "problem": problem})
        # a newest sample far behind the column's others or the period's end is marked stale, never current
        late = (stale_times({row["item_id"]: row[f"{column.key}_time"] for row in members
                             if row[f"{column.key}_status"] == "measured"}, window, tctx.now_ms())
                if is_metric and values == "last" else set())
        for row in members:
            if row["item_id"] in late:
                row[f"{column.key}_status"] = row[SAMPLE_STATE.key] = STALE
                stale[row["item_id"]] = (row.get("name") or row["item_id"], row[f"{column.key}_time"])
        coverage[column.key] = {"asked": len(members),
                               "with_value": sum(row[column.key] is not None for row in members),
                               "confirmed": sum(row[f"{column.key}_status"] in ("measured", "configuration")
                                                for row in members)}
        declared.append(display)
        # evidence and time go out only when they tell something; the rows keep them for the composer
        if any(row[f"{column.key}_status"] not in PLAIN_EVIDENCE for row in members):
            declared.append(Column(key=f"{column.key}_evidence", label=f"{column.label}: evidence", kind="text",
                                   show="detail"))
        if is_metric and any(row[f"{column.key}_time"] is not None for row in members):
            declared.append(Column(key=f"{column.key}_time", label=f"{column.label}: time", kind="time", show="detail"))
        for row in members:
            row[f"{column.key}_evidence"] = EVIDENCE[row[f"{column.key}_status"]]
    for column in columns:
        if column.measures[0].measure_kind == "property":
            known[column.key] = _settled(known[column.key], members)
    computed = _computed_plan(args, known)
    series_declared, series_summary, said = _series_cells(tctx, ng, args, columns, members, plan, known, window)
    declared += series_declared
    if stale:
        declared.append(SAMPLE_STATE)
        said.insert(0, stale_sentence(list(stale.values()), window, tctx.now_ms(), tctx.call.timezone).rstrip("."))
    used = ({one for spec in computed for one in (spec.a, spec.b) if one} | {cond.column for cond in conditions}
            | ({args["order_by"]["column"]} if args.get("order_by") else set()))
    for column in columns:
        held = [row[column.key] for row in members if column.key in used and _uncoerced(row[column.key])]
        if held:
            shown = ", ".join(repr(one) for one in list(dict.fromkeys(str(cell.get("raw") or cell["value"])
                                                                      for cell in held))[:3])
            said.append(f"{column.label}: {len(held)} of {len(members)} values NG types as numbers or times hold "
                        f"none ({shown}), so they count as without a value")
    computed_summary = {}
    for spec in computed:
        for row in members:
            row[spec.key], row[f"{spec.key}_status"] = _computed_cell(spec, row)
            row[f"{spec.key}_evidence"] = COMPUTED_EVIDENCE[row[f"{spec.key}_status"]]
        operand = known[spec.key]
        label = spec.label + (f", {window.label}" if operand.metric else "")
        declared.append(Column(key=spec.key, label=label, kind="number", unit=printable_unit(spec.unit),
                               unit_key=spec.unit, empty_text="Unavailable"))
        if any(row[f"{spec.key}_status"] != "computed" for row in members):
            declared.append(Column(key=f"{spec.key}_evidence", label=f"{spec.label}: evidence", kind="text",
                                   show="detail"))
        why = {status: sum(row[f"{spec.key}_status"] == status for row in members)
               for status in COMPUTED_EVIDENCE if status != "computed"}
        valued = sum(row[spec.key] is not None for row in members)
        computed_summary[spec.key] = {**computed_said(spec, known), "with_value": valued,
                                      "without_value": {k: v for k, v in why.items() if v}}
        said.append(f"{spec.label} is computed by code for {valued} of {len(members)}" + "".join(
            f"; {count} without a value: {COMPUTED_EVIDENCE[status].split(',')[0].lower()}"
            for status, count in why.items() if count))
        if operand.metric and operand.current:
            said.append(f"{spec.label} sets values over {window.label} against configuration as read now")
    kinds = {key: _kind_of(members, known[key]) for key in
             {cond.column for cond in conditions} | ({args["order_by"]["column"]} if args.get("order_by") else set())}
    kept, judged, filtered, cut = members, None, None, None
    if conditions:
        thresholds = [_threshold(cond, kinds[cond.column], known[cond.column]) for cond in conditions]
        verdicts = [[_judged(cond, row.get(cond.column), kinds[cond.column], threshold)
                     for cond, threshold in zip(conditions, thresholds)] for row in members]
        kept = [row for row, one in zip(members, verdicts) if all(one)]
        failed = sum(False in one for one in verdicts)
        judged = {"set_size": len(members), "passed": len(kept), "not_passed": failed,
                  "undecided": len(members) - len(kept) - failed}
        filtered = " and ".join(_condition_words(cond, known[cond.column], threshold, kinds[cond.column])
                                for cond, threshold in zip(conditions, thresholds))
        said.append(f'filter "{filtered}": {judged["passed"]} passed, {failed} did not'
                    + (f", {judged['undecided']} could not be judged without a value" if judged["undecided"] else ""))
    rows, ordered, ties = kept, None, None
    if args.get("order_by"):
        order_by = args["order_by"]
        column, kind = order_by["column"], kinds[order_by["column"]]
        if kind == "number":
            _one_unit(known[column], "order_by", "order")
        keyed = [(key, row) for row in kept if (key := _order_key(row.get(column), kind)) is not None]
        keyed.sort(key=lambda one: one[0], reverse=order_by["direction"] == "desc")
        valued = [row for _key, row in keyed]
        placed = {id(row) for row in valued}
        rest = [row for row in kept if id(row) not in placed]
        rows = (valued + rest)[:order_by["limit"]]
        ties = _ties(valued, [key for key, _row in keyed], order_by["limit"], column)
        as_text = kind == "text" and not _numbers_as_text(valued, column)
        label = _order_label(known[column], kind, order_by["direction"], numbers=not as_text)
        ordered = {"column": column, "name": known[column].name, "direction": order_by["direction"],
                   "limit": order_by["limit"], "kind": kind, "ranked": len(valued), "without_value": len(rest),
                   "cut": len(rows) < len(kept), "label": label, "metric": known[column].metric}
        if ordered["cut"]:
            cut = f"ranking: the {f'first {len(rows)} by' if as_text else len(rows)} {label}"
        said.append(f"Ordered by code over all {len(kept)}, {label}"
                    + (f"; {len(rest)} without a value are listed last" if rest else "")
                    + (f"; the first {len(rows)} are kept" if ordered["cut"] else "")
                    + (f"; {NATURAL_NOTE}" if as_text else ""))
    if selection.narrowed is not None and (conditions or ordered):
        said.append(f'the source set was itself narrowed ("{selection.narrowed.by}"), so only its {len(members)} '
                    "were filtered and ordered, not the whole scope")
    complete = selection.complete and all(one["confirmed"] == one["asked"] for one in coverage.values())
    note = ("Column coverage: " if complete else "Incomplete table: ") + "; ".join(
        f"{column.label}: {coverage[column.key]['with_value']} of {len(members)} with a value" for column in columns)
    if not selection.complete:
        note += ". The source selection is incomplete; only its known members were read"
    if any(one.measures[0].measure_kind == "property" for one in columns):
        note += ". Configuration columns are current, not historical"
    note += "".join(f". {one[0].upper()}{one[1:]}" for one in said)
    summary = {"count": len(members), **rows_are("object"), "columns": coverage, "sources": sources,
               "task_complete": complete, "values": values, SET_NOTE: note}
    computed_summary.update(series_summary)
    if computed_summary:
        summary["computed"] = computed_summary
    narrowed, filters, empty = selection.narrowed, list(selection.filters), None
    if judged is not None:
        summary[JUDGED] = judged
        summary["filter"] = filtered
        summary["filters_applied"] = [{"axis": "column", "key": cond.column, "op": cond.op, "value": cond.value,
                                       "unit": cond.unit, "source": "user"} for cond in conditions]
        filters += [Filter(axis="column", key=cond.column, op=cond.op, value=cond.value, unit=cond.unit,
                           source="user") for cond in conditions]
    if ordered is not None:
        summary["order"], summary["ordered_by"] = ordered["label"], ordered
        if ties is not None:
            summary["ties_beyond"] = {key: ties[key] for key in ("position", "count", "at_least", "text")}
    # a set that was itself cut or filtered is said with that, so an order within it never reads as over all
    within = [one for one in (selection.narrowed.by if selection.narrowed else None, filtered) if one]
    if ordered is not None and within:
        summary["kept_by"] = "; ".join(within)
    if filtered or cut:
        outside = len(members) - len(rows) if cut else judged["not_passed"]
        narrowed = Narrowed(by="; ".join(within + ([cut] if cut else [])), asked=len(members), outside=outside)
        if members and not rows:
            undecided = judged["undecided"] if judged else 0
            empty = EmptyMeaning(statement=f'No member of the list matched "{summary["filter"]}"' + (
                f"; {undecided} could not be judged without a value, so they are neither kept nor counted as failing."
                if undecided else "."), does_not_mean=["the members are unknown", "none exist"]
                + (["no member passed"] if undecided else []))
    ref = store.allocate_ref(tctx.call, "r")
    recipe = Recipe(tool="read_table", args=args, window=window, period_asked=period,
                    catalog_version=tctx.catalog.catalog_version())
    update: dict[str, Any] = {
        "ref": store.allocate_ref(tctx.call, "s"), "recipe": recipe, "result_ref": ref,
        "origin": SelectionOrigin(turn_seq=_turn_seq(tctx), phrase=_phrase(tctx), operation="tool",
                                  derived_from=[selection.ref]), "created_at": tctx.now_ms()}
    if rows is not members:
        update.update({"item_ids": [row["item_id"] for row in rows], "total_count": len(rows),
                       "grains": _grains(rows), "narrowed": narrowed, "filters": filters})
    if ordered is not None:
        update["order"] = Order(by=ordered["column"], direction=ordered["direction"], label=ordered["label"])
    measured = selection.model_copy(deep=True, update=update)
    store.put_selection(tctx.call, measured)
    if not members and selection.result_ref:
        empty = store.get_result(tctx.call, selection.result_ref).empty
    data: dict[str, Any] = {"rows": rows, "sources": sources}
    if ties is not None:
        data["ties_beyond"] = ties
    _store_result(tctx, store, ref=ref, tool_name="read_table", recipe=recipe,
                  subject=Subject(selection_ref=measured.ref, measure_refs=measure_refs), shape="rows",
                  columns=declared, data=data, summary=summary,
                  window=window, values_mode=values, empty=empty, narrowed=narrowed,
                  coverage=selection.coverage, missing=[], complete=selection.complete, row_count=len(rows))
    answer = ToolAnswer(tool="read_table", refs_out=RefsOut(result_ref=ref, selection_ref=measured.ref),
                        summary=summary, window=window, empty=empty, narrowed=narrowed,
                        coverage=selection.coverage, notes=[note])
    page_size = max(DEFAULT_PAGE_SIZE, min(MAX_PAGE_SIZE, ordered["limit"])) if ordered else DEFAULT_PAGE_SIZE
    return paged(answer, [{key: value for key, value in row.items()
                          if key in {"ref", "name", "platform", "kind", "parent", SAMPLE_STATE.key}
                          or key.startswith(("column_", "derived_", "series_"))}
                         for row in rows], complete=selection.complete, page_size=page_size,
                 order=ordered["label"] if ordered else None)
