"""Claims over measured values (value, ranking, comparison, distribution). Numbers are copied from stored
results, never computed by the model (R-PRESENT/R-DERIVED); a course with no statistic named gets one answer -
average and peak above its chart, never a single sample picked for the person (a course read for right now: its
newest sample)."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Iterable

from ..core.errors import Refusal
from ..core.ids import is_ref
from ..core.parts import judged_of
from ..core.period import step_took
from ..core.refs import MeasureRef, ObjectRef, Result
from ..core.units import printable_unit, quantity_of, unit_in_words, unit_key_of
from .base import (ComposeEnv, Composed, Failed, OnPage, Part, all_shown_part, already_shown_whole, checked_read,
                   draft_source, epoch_ms, implied_object, is_number, measure_label, measure_of, new_claim, one_of,
                   owners_of, result_badges, row_for, rows_of, rows_told_apart, selection_hint, selection_of,
                   source_of, told_apart, told_label, told_parent_cells, tools_for_kind, window_label, window_of)
from .display import (column, computed_label, histogram_head, kind_label_of, kind_nouns, label_only, printed_unit,
                      property_label, row_label, unit_key_for)
from .guard import Attempt, attempt
from .names import key_words, measure_name, shown_names
from .pairs import key_side, side_of
from .sentences import (MODE_WORDS, PREDICTION_SAYS, converts, course_sentence, distribution_sentence, is_time_unit,
                        join_platform_kind, listed_names, moment, ng_reason, objects_comparison_sentence,
                        one_line, ranking_sentence, said_number,
                        set_total_sentence, shown_with_sentence, spoken, spoken_pair, step_adjective, step_when,
                        table_subject, value_sentence, who, window_phrase, windows_comparison_sentence)
from .tables import (INLINE_POINTS, INLINE_ROWS, cells, columns_of, data_ref, id_key_of, points_of, shared_context,
                     typed_text)

VALUE_RULES = ("R-SUBJECT", "R-SOURCE", "R-MEASURE", "R-ROW-FOR-TARGET", "R-PRESENT", "R-DERIVED", "R-WINDOW")
RANKING_RULES = ("R-SOURCE", "R-ORDER", "R-COMPLETE-OR-NARROWED", "R-PRESENT", "R-WINDOW")
COMPARISON_RULES = ("R-SUBJECT", "R-SOURCE", "R-MEASURE", "R-COMPARABLE", "R-PRESENT", "R-WINDOW")
DISTRIBUTION_RULES = ("R-SOURCE", "R-PRESENT", "R-WINDOW")

# names for how a picked point was derived
PICK_OPERATION = {"max": "max", "min": "min", "first": "first", "oldest": "first", "last": "last",
                  "newest": "last", "at": "at_time", "avg": "avg"}
PICK_MODE = {"max": "max", "min": "min", "last": "last", "newest": "last", "avg": "avg"}


def mean_of(values: Iterable[Any]) -> float | None:
    """The mean of the values that are numbers; a missing sample is left out, never read as zero."""
    valued = [value for value in values if is_number(value)]
    return sum(valued) / len(valued) if valued else None


@dataclass
class Found:
    """One value read from a stored result."""

    number: float
    unit: str | None
    text: str
    at: int | None
    mode: str | None
    derived: dict[str, Any] | None
    # series row the value came from, for the chart
    series: dict[str, Any] | None = None
    series_index: int | None = None
    # start of the step this value averages, if any (said as "on Sep 25" etc.)
    step_start: int | None = None
    step: str | None = None
    # NG's unit key (e.g. bytes); scales the value onto NG's human-readable ladder
    unit_key: str | None = None
    # decimal places NG shows the measure with; 0 on a count says it whole
    precision: int | None = None
    # what NG shows beside the value, as the read stored it (tools.companions)
    beside: dict[str, Any] | None = None


def _said_text(said: Any, number: Any, unit: str | None, timezone: str | None = None,
               unit_key: str | None = None, precision: int | None = None) -> str:
    """NG's own printed value if given, else the number formatted the one way every sentence says a measured
    number."""
    return said_number(number, unit, said=said, timezone=timezone, unit_key=unit_key, precision=precision)


def _in_zone(found: Found, env: ComposeEnv) -> Found:
    found.text = said_number(found.number, found.unit, said=found.text, timezone=env.timezone,
                             unit_key=found.unit_key, precision=found.precision)
    return found


def read_value(env: ComposeEnv, result: Result, data: Any, obj: ObjectRef, row: dict[str, Any],
               measure: MeasureRef, checks: list[str], *, column: str = "value") -> Found:
    """The value of the subject's row or sample in a stored result; `column` reads the second window of a
    two-period read."""
    if result.tool == "pick_from_result":
        return _in_zone(_picked_value(result, data, obj, row, measure, checks), env)
    series = rows_of(data, "series")
    if series or result.shape == "series":
        return _in_zone(_series_value(result, series, obj, row, measure, checks), env)
    rows = rows_of(data, "rows")
    position = row.get("position")
    if position is not None:
        chosen = rows[position] if 0 <= position < len(rows) else None
        if chosen is None or chosen.get("item_id") != obj.item_id:
            raise Failed("R-ROW-FOR-TARGET", "malformed_request",
                         f"row {position} of {result.ref} is not the row of {obj.name}")
    else:
        chosen = next((one for one in rows if one.get("item_id") == obj.item_id), None)
    if chosen is None:
        raise Failed("R-ROW-FOR-TARGET", "malformed_request", f"{result.ref} holds no row for {obj.name}",
                     missing=f"it holds nothing for {obj.name}")
    checks.append(f"R-ROW-FOR-TARGET: the row of {obj.name} in {result.ref}")
    number = chosen.get(column)
    if not is_number(number):
        raise Failed("R-PRESENT", "malformed_request", f"no value was returned for {obj.name} in this window; a "
                                                       "missing sample is not zero",
                     missing=f"NG returned no value for {obj.name} in it; a missing sample is not zero")
    checks.append("R-PRESENT: the value is present")
    unit = printed_unit(chosen.get("unit"), measure)
    key = unit_key_for(unit, chosen.get("unit"), measure)
    said = chosen.get("text" if column == "value" else "compare_text")
    at = None
    if result.values_mode == "last":
        # the newest sample says when it was taken: its own time, or the result's newest sample of one object
        at = epoch_ms(chosen.get("at") or chosen.get("time") or chosen.get("sample_at"))
        if at is None and result.row_count <= 1 and column == "value":
            at = result.freshness.latest_sample_at
    beside = chosen.get("beside") if column == "value" and isinstance(chosen.get("beside"), dict) else None
    return Found(number=number, unit=unit, text=_said_text(said, number, unit, env.timezone, key, measure.precision),
                 at=at, mode=result.values_mode, derived=None, unit_key=key, precision=measure.precision,
                 beside=beside)


def _picked_value(result: Result, data: Any, obj: ObjectRef, row: dict[str, Any], measure: MeasureRef,
                  checks: list[str]) -> Found:
    """Value a pick_from_result stored: a series sample (with its time) or a source row (in its own values mode);
    must say how/from what it was derived, or nothing is returned."""
    summary = result.summary if isinstance(result.summary, dict) else {}
    derived = summary.get("derived")
    if not (isinstance(derived, dict) and derived.get("operation") and is_ref(derived.get("from_result"), "r")):
        raise Failed("R-DERIVED", "malformed_request", f"{result.ref} does not say how its value was picked or "
                                                       "from which result")
    derived = {"operation": derived["operation"], "from_result": derived["from_result"]}
    rows = rows_of(data, "rows")
    position = row.get("position")
    if position not in (None, 0):
        raise Failed("R-ROW-FOR-TARGET", "malformed_request", f"{result.ref} holds one picked row, not row {position}")
    record = rows[0] if rows else None
    if record is None:
        raise Failed("R-PRESENT", "malformed_request", f"{result.ref} picked nothing; a missing sample is not zero")
    if record.get("item_id") != obj.item_id:
        raise Failed("R-ROW-FOR-TARGET", "malformed_request", f"the row {result.ref} picked is not the row of "
                                                              f"{obj.name}")
    checks.append(f"R-ROW-FOR-TARGET: {result.ref} picked the row of {obj.name}")
    rule = str(record.get("rule") or summary.get("rule") or "")
    inner = record.get("row") if isinstance(record.get("row"), dict) else {}
    if rule == "avg":
        # the mean of one whole series: no sample was picked, so there is no time to say
        number, at, mode, said = record.get("value"), None, "avg", None
    elif "point_index" in record:
        # one sample of a series: its kind comes from the pick and its time is said with it
        number, at, mode = record.get("value"), record.get("time"), PICK_MODE.get(rule)
        said = None
        if not is_number(at):
            raise Failed("R-DERIVED", "malformed_request", f"the sample {result.ref} picked carries no time")
    else:
        # one row of the source: the pick chose the row, the value keeps the source's own mode
        column = record.get("column")
        if column not in (None, "value") and "value" in record:
            # a table's cell: said only as the measure the pick took from that column's own read (never a
            # computed column, which pick_from_result gives none)
            if summary.get("measure_ref") != measure.ref or not isinstance(inner.get(column), dict):
                raise Failed("R-DERIVED", "malformed_request", f"{result.ref} picked by the column "
                                                               f"{record['column']}, not by the row's value")
            cell = inner[column]
            number, mode, said = record.get("value"), result.values_mode, cell.get("text")
            at = inner.get(f"{column}_time")
            at = at if is_number(at) else None
        elif "value" not in inner:
            raise Failed("R-DERIVED", "malformed_request", f"{result.ref} picked a whole row or series by {rule}, "
                                                           "not one value")
        else:
            number, mode, said = inner.get("value"), result.values_mode, inner.get("text")
            at = record.get("time") if "time" in record else inner.get("time")
            at = at if is_number(at) else None
    if not is_number(number):
        raise Failed("R-PRESENT", "malformed_request", f"no value was returned for {obj.name} in this window; a "
                                                       "missing sample is not zero",
                     missing=f"NG returned no value for {obj.name} in it; a missing sample is not zero")
    checks.append("R-PRESENT: the picked value is present")
    checks.append(f"R-DERIVED: {rule} picked by code from {derived['from_result']}")
    unit = printed_unit(record.get("unit") or inner.get("unit"), measure)
    key = unit_key_for(unit, record.get("unit") or inner.get("unit"), measure)
    return Found(number=number, unit=unit, text=_said_text(said, number, unit, unit_key=key,
                                                           precision=measure.precision),
                 at=int(at) if at is not None else None, mode=mode, derived=derived, unit_key=key,
                 precision=measure.precision)


def _series_value(result: Result, series: list[dict[str, Any]], obj: ObjectRef, row: dict[str, Any],
                  measure: MeasureRef, checks: list[str]) -> Found:
    index = row.get("series_index")
    if index is not None:
        chosen = series[index] if 0 <= index < len(series) else None
        if chosen is None or chosen.get("item_id") != obj.item_id:
            raise Failed("R-ROW-FOR-TARGET", "malformed_request",
                         f"series {index} of {result.ref} is not the series of {obj.name}")
    else:
        index = next((at for at, one in enumerate(series) if one.get("item_id") == obj.item_id), None)
        chosen = series[index] if index is not None else None
    if chosen is None:
        raise Failed("R-ROW-FOR-TARGET", "malformed_request", f"{result.ref} holds no series for {obj.name}",
                     missing=f"it holds nothing for {obj.name}")
    checks.append(f"R-ROW-FOR-TARGET: the series of {obj.name} in {result.ref}")
    points = [point for point in points_of(chosen) if is_number(point[1])]
    if not points:
        raise Failed("R-PRESENT", "malformed_request", f"no sample was returned for {obj.name} in this window; a "
                                                       "missing sample is not zero",
                     missing=f"NG returned no sample for {obj.name} in it; a missing sample is not zero")
    pick = row.get("pick") or ("at" if row.get("at") is not None else "last")
    places = measure.precision
    if pick == "avg":
        unit = printed_unit(chosen.get("unit"), measure)
        key = unit_key_for(unit, chosen.get("unit"), measure)
        mean = mean_of(point[1] for point in points)
        checks.append("R-PRESENT: the samples are present")
        checks.append(f"R-DERIVED: the mean computed by code over {len(points)} samples of {result.ref}")
        return Found(number=mean, unit=unit, text=spoken(mean, unit, unit_key=key, precision=places), at=None,
                     mode="avg", derived={"operation": "mean", "from_result": result.ref}, series=chosen,
                     series_index=index, unit_key=key, precision=places)
    if pick == "at":
        wanted = row.get("at")
        chosen_point = next((point for point in points if point[0] == wanted), None)
        if chosen_point is None:
            raise Failed("R-ROW-FOR-TARGET", "malformed_request", f"{result.ref} holds no sample of {obj.name} at "
                                                                  "the asked time")
    elif pick == "max":
        chosen_point = max(points, key=lambda point: point[1])
    elif pick == "min":
        chosen_point = min(points, key=lambda point: point[1])
    elif pick in ("first", "oldest"):
        chosen_point = points[0]
    else:
        chosen_point = points[-1]
    checks.append(f"R-PRESENT: the {pick} sample is present")
    unit = printed_unit(chosen.get("unit"), measure)
    key = unit_key_for(unit, chosen.get("unit"), measure)
    at, number = int(chosen_point[0]), chosen_point[1]
    derived = {"operation": PICK_OPERATION.get(pick, "position"), "from_result": result.ref}
    checks.append(f"R-DERIVED: {pick} picked by code over {len(points)} samples")
    averaged = averaged_steps(result)
    if averaged is not None and pick in ("max", "min"):
        # points that average a whole step: highest of them is the highest average, not a peak at a moment
        end = "highest" if pick == "max" else "lowest"
        checks.append(f"R-DERIVED: the points hold averages of each {averaged}; said as the {end} average")
        text = f"{end} {step_adjective(averaged)} average {spoken(number, unit, unit_key=key, precision=places)}"
        return Found(number=number, unit=unit, text=text, at=None, mode=None, derived=derived, series=chosen,
                     series_index=index, step_start=at, step=averaged, unit_key=key, precision=places)
    return Found(number=number, unit=unit, text=spoken(number, unit, unit_key=key, precision=places), at=at,
                 mode=PICK_MODE.get(pick), derived=derived, series=chosen, series_index=index, unit_key=key,
                 precision=places)


# bucket length (minutes) that holds a whole day's samples
_DAY_MINUTES = 1440
# bucket length (minutes) above which a point is an average, not a raw sample
_AVERAGED_MINUTES = 60


def averaged_steps(result: Result) -> str | None:
    """Step each point averages ('hour', 'day', 'week', '6 hours'), when points are step-averages; None for raw
    samples/peaks/lows (whose highest IS a moment)."""
    summary = result.summary if isinstance(result.summary, dict) else {}
    step = summary.get("step")
    if isinstance(step, dict):
        return str(step.get("every")) if step.get("values") == "avg" and step.get("every") else None
    minutes = summary.get("bucket_minutes") or (result.window.bucket_minutes if result.window is not None else None)
    return minutes_step(minutes)


def minutes_step(minutes: Any) -> str | None:
    """The step points this many minutes apart each average ('hour', 'day', '6 hours'); None below an hour."""
    if not is_number(minutes) or minutes < _AVERAGED_MINUTES:
        return None
    if minutes >= 7 * _DAY_MINUTES:
        return "week"
    if minutes >= _DAY_MINUTES:
        return "day"
    if minutes == _AVERAGED_MINUTES:
        return "hour"
    return f"{int(minutes) // 60} hours" if minutes % 60 == 0 else f"{int(minutes)} minutes"


def _freshness_badges(env: ComposeEnv, result: Result, at: int | None) -> list[dict[str, str]]:
    """A newest value says when its sample was taken: without a time it is marked, past the limit it is stale."""
    latest = at if at is not None else result.freshness.latest_sample_at
    if latest is None:
        return [{"kind": "note", "text": "the time of the newest sample was not given"}]
    if env.clock() - latest > env.state_freshness_s * 1000:
        return [{"kind": "stale", "text": "the newest sample is older than the freshness limit"}]
    return []


def _stats(points: list[list[Any]], unit: str | None, unit_key: str | None = None,
           precision: int | None = None) -> dict[str, Any]:
    """Peak/min/mean/newest of a series, computed over its stored points and formatted like the sentence above it."""
    valued = [point for point in points if is_number(point[1])]
    if not valued:
        return {"peak": None, "min": None, "avg": None, "last": None}

    def text(number: float) -> dict[str, Any]:
        return {"number": number, "unit": unit, "text": spoken(number, unit, unit_key=unit_key, precision=precision)}

    top = max(valued, key=lambda point: (point[1], -point[0]))
    low = min(valued, key=lambda point: (point[1], point[0]))
    mean = mean_of(point[1] for point in valued)
    return {"peak": {"value": text(top[1]), "at": int(top[0])}, "min": {"value": text(low[1]), "at": int(low[0])},
            "avg": text(mean), "last": text(valued[-1][1])}


def _shown_name(env: ComposeEnv, result: Result, obj: ObjectRef) -> str:
    """Display name for a read's object: told apart from the objects of its name the read's rows and the
    conversation hold (base.told_apart), by the parent the read's own row names first."""
    read = checked_read(env, result.ref)
    data = read[1] if isinstance(read, tuple) else None
    among: list[ObjectRef] = []
    parents: dict[str, str] = {}
    by_item: dict[str, str] = {}
    for one in env.store.list_object_refs(env.ctx):
        by_item.setdefault(one.item_id, one.ref)
    for row in rows_of(data, "series") or rows_of(data, "rows"):
        # a row's own ref, or the one held for its object
        ref = row.get("object_ref") if is_ref(row.get("object_ref"), "o") else by_item.get(str(row.get("item_id")))
        if not is_ref(ref, "o"):
            continue
        if isinstance(row.get("parent"), str) and row["parent"].strip():
            parents[ref] = row["parent"].strip()
        if ref != obj.ref:
            try:
                among.append(env.store.get_object_ref(env.ctx, ref))
            except Refusal:
                continue
    return told_apart(env, obj, among, parents=parents)


def _series_config(env: ComposeEnv, result: Result, found: Found, obj: ObjectRef, measure: MeasureRef,
                   window: dict[str, Any]) -> dict[str, Any]:
    points = points_of(found.series or {})
    minutes = window.get("bucket_minutes") or result.summary.get("bucket_minutes") or 60
    told = _shown_name(env, result, obj)
    return {
        "series": [{"label": told, "subject": told_label(env, obj, told),
                    "measure": measure_label(measure, found.unit),
                    "points_inline": points[:INLINE_POINTS],
                    "data_ref": data_ref(result, len(points), series_index=found.series_index)}],
        "window": window_label(window), "bucket_minutes": int(minutes),
        # the peak and low of points that are averages of whole days would read as peaks: none is given for them
        "stats": None if averaged_steps(result) is not None else _stats(points, found.unit, found.unit_key,
                                                                             found.precision),
    }


def on_page(env: ComposeEnv, measure: MeasureRef) -> OnPage | None:
    """The chart on NG's page the measure was offered under, with every key of it the thread holds on its kind."""
    chart = measure.origin.page_chart
    if chart is None or not measure.key:
        return None
    keys = {one.key for one in env.store.list_measure_refs(env.ctx)
            if one.key and one.grain.platform == measure.grain.platform and one.grain.kind == measure.grain.kind
            and one.origin.page_chart is not None and one.origin.page_chart.title == chart.title}
    return OnPage(title=chart.title, key=measure.key, keys=frozenset(keys | {measure.key}), children=chart.children,
                  total=chart.total, members_ref=chart.members_ref)


def _read_objects(env: ComposeEnv, result: Result, *, ordered: bool = False) -> tuple[str, ...]:
    """The objects a series read holds: sorted, or in the order the read holds them (a ranked set's)."""
    read = checked_read(env, result.ref)
    data = read[1] if isinstance(read, tuple) else None
    refs = dict.fromkeys(row["object_ref"] for row in rows_of(data, "series") if is_ref(row.get("object_ref"), "o"))
    return tuple(refs) if ordered else tuple(sorted(refs))


#: How many names a note about NG's chart says before "and N more".
NAMES_SAID = 6


def _few_named(names: list[str]) -> str:
    said = names[:NAMES_SAID] + ([f"{len(names) - NAMES_SAID} more"] if len(names) > NAMES_SAID else [])
    return said[0] if len(said) == 1 else f"{', '.join(said[:-1])} and {said[-1]}"


def _counted_members(env: ComposeEnv, members_ref: str) -> tuple[list[str], ObjectRef] | None:
    """The item ids NG says its chart counts and the object whose page that chart is on; None when either is gone."""
    try:
        selection = env.store.get_selection(env.ctx, members_ref)
        owner_ref = selection.recipe.args.get("object_ref")
        owner = env.store.get_object_ref(env.ctx, owner_ref) if is_ref(owner_ref, "o") else None
    except Refusal:
        return None
    return (list(dict.fromkeys(selection.item_ids)), owner) if owner is not None else None


def _item_name(env: ComposeEnv, item_id: str) -> str:
    held = env.store.object_refs_for_item(env.ctx, item_id)
    return held[0].name if held else item_id


def page_total_note(env: ComposeEnv, measure: MeasureRef, shown: OnPage,
                    read: list[str]) -> tuple[dict[str, str], list[str]] | None:
    """What a chart NG's page draws over the children as one total says beside an answer that shows each of them
    (`read`, object refs), with the refs it speaks of: which of them NG's chart on its object counts, when NG says
    so. None when NG draws each one itself, and when NG named a set that holds none of them (or is gone): the chart
    is then not about them."""
    if not shown.children or shown.total is False:
        return None
    label = kind_label_of(env.names, measure.grain.platform, measure.grain.kind, env.store.list_object_refs(env.ctx))
    noun, nouns = kind_nouns(label, None)  # never NG's key in a sentence
    if len(noun) > 1 and noun[0].isupper() and noun[1:].islower():
        noun, nouns = noun.lower(), nouns.lower()
    item_of: dict[str, str] = {}
    for ref in read:
        try:
            item_of[ref] = env.store.get_object_ref(env.ctx, ref).item_id
        except Refusal:
            continue
    ids = list(dict.fromkeys(item_of.values()))
    each = (f"here each of these {len(ids)} {nouns} is shown on its own" if len(ids) > 1
            else f"here {_item_name(env, ids[0])} is shown on its own" if ids
            else f"here each {noun} is shown on its own")
    if not shown.members_ref:
        return {"kind": "note", "text": f"XorMon's own {shown.title} chart shows one total over the {nouns} its page "
                                        f"picks, without saying which; {each}."}, list(read)
    counted = _counted_members(env, shown.members_ref)
    if counted is None or not set(counted[0]) & set(ids):
        return None
    members, owner = counted
    # the set is of one object's page: named, so its members' bare names are never read as another object's
    head = f"XorMon's own {shown.title} chart of {owner.name}"
    if set(members) == set(ids):
        text = (f"{head} shows the total of these {len(ids)} {nouns}; here each is shown on its own." if len(ids) > 1
                else f"{head} counts only {_item_name(env, ids[0])}, shown here.")
    else:
        extra = [one for one in ids if one not in members]
        missing = [one for one in members if one not in ids]
        text = f"{head} shows the total of its {_few_named([_item_name(env, one) for one in members])}"
        text += " only" if extra else ""
        if missing:
            gone = [_item_name(env, one) for one in missing]
            # another shown object of the same name would read as the one missing
            whose = f" of {owner.name}" if set(gone) & {_item_name(env, one) for one in extra} else ""
            text += (f"; {_few_named(gone)}{whose} {'is' if len(missing) == 1 else 'are'} not in this answer, "
                     f"and {each}.")
        else:
            text += f"; {each}."
    return {"kind": "note", "text": text}, [ref for ref, item in item_of.items() if item in members]


def _chart(env: ComposeEnv, result: Result, found: Found, obj: ObjectRef, measure: MeasureRef,
           window: dict[str, Any], **part: Any) -> Part:
    """A one-object chart; it knows which side of an in/out (read/write) pair it is, so the other side joins it. A
    measure offered under a chart of NG's page carries it: the other measures of that chart read alike join it, the
    chart takes NG's title when it shows all of it, and the reads of its sides over the same several objects are one
    chart."""
    config = _series_config(env, result, found, obj, measure, window)
    step = step_of(result) or {}
    shown = on_page(env, measure)
    together = _read_objects(env, result) if shown is not None else ()
    return Part(block="timeseries", config=config, covers=[obj.ref], merge=("timeseries", result.ref),
                pair=side_of(measure, obj, config, (step.get("every"), step.get("values")),
                             objects=together if len(together) > 1 else None, shown=shown),
                page_chart=shown, **part)


def value_draft(draft: dict[str, Any], env: ComposeEnv, composed: Composed) -> None:
    subject = draft.get("subject") or {}
    row = draft.get("row") or {}
    targets = list(subject.get("object_refs") or [])
    if draft.get("derived"):
        named = row.get("object_ref") or (targets[0] if len(targets) == 1 else None)
        attempt(env, composed, draft, lambda run: _derived_value(draft, env, run, named))
        return
    if row.get("object_ref"):
        if targets and row["object_ref"] not in targets:
            def mismatch(run: Attempt) -> None:
                raise Failed("R-ROW-FOR-TARGET", "malformed_request",
                             f"the row names {row['object_ref']}, which is not the subject ({', '.join(targets)})")
            attempt(env, composed, draft, mismatch)
            return
        targets = [row["object_ref"]]
    if not targets and not row:
        # the charts of a set: every object the series read holds (a ranked set over one chart, its first ones)
        targets = list(_series_set(env, draft, subject))
    if not targets:
        attempt(env, composed, draft, lambda run: _implied_value(draft, env, run, composed))
        return
    # one value is about one object: several targets make one claim per object
    for target in targets:
        attempt(env, composed, draft, lambda run, target=target: _one_value(draft, target, env, run,
                                                                             notes=composed.notes))


def _series_set(env: ComposeEnv, draft: dict[str, Any], subject: dict[str, Any]) -> tuple[str, ...]:
    """The objects of one read_series result over several objects, when the draft names no other set than the one it
    was read for; else none."""
    refs = draft.get("result_refs") or []
    read = checked_read(env, str(refs[0])) if len(refs) == 1 else None
    if not isinstance(read, tuple) or read[0].tool != "read_series":
        return ()
    if subject.get("selection_ref") and subject["selection_ref"] != read[0].subject.selection_ref:
        return ()
    objects = _read_objects(env, read[0], ordered=True)
    return objects if len(objects) > 1 else ()


def _implied_value(draft: dict[str, Any], env: ComposeEnv, run: Attempt, composed: Composed) -> Part | None:
    """Value for a draft naming no object: the set total if the result has one, else the object the result
    implies."""
    row = draft.get("row") or {}
    whole = row.get("position") is None
    result, data = draft_source(env, draft, "value", [], tools=set_total_sources(env, draft) if whole else None)
    if whole and holds_set_total(data):
        return set_total_part(draft, env, run, said_in=composed)
    target = implied_object(env, result, data, row)
    if target is None:
        raise Failed("R-SUBJECT", "malformed_request", f"the draft names no object, and {result.ref} holds several "
                                                       "objects and no value over the whole set",
                     missing="could not tell which of its objects the answer is about")
    run.checks.append(f"R-SUBJECT: the object is read from {result.ref}, not from the draft")
    return _one_value(draft, target, env, run, notes=composed.notes)


def _one_value(draft: dict[str, Any], target: str, env: ComposeEnv, run: Attempt,
               notes: list[str] | None = None) -> Part | None:
    checks = run.checks
    obj = run.subject(target)
    result, data = draft_source(env, draft, "value", checks)
    if result.tool in TABLE_ORDERED:
        return _table_value(env, run, draft, obj, result, data)
    measure = measure_of(env, draft.get("measure_ref"), result, checks)
    row = draft.get("row") or {}
    if step_of(result) is not None and not row.get("pick") and row.get("at") is None:
        # a read step by step answers "per day": its steps are the answer, never one of them alone
        return _step_values(env, run, obj, result, data, measure)
    course = course_of(env, result, data, row)
    if course is not None:
        taken = course_taken(env, draft, course.result, course.pick, about=obj.ref)
        if taken == DROPPED:
            if notes is not None:
                notes.append(_left_out(course))
            return None
        if taken == COURSE:
            # no statistic named: average+peak above the chart, never one sample picked for the person
            return _course(env, run, draft, obj, *_course_read(env, course, data, row, checks), measure)
        if taken in COURSE_STATISTICS and not (course.through is not None and course.pick == taken):
            # one statistic named: that value first, the course's other statistic beside it, no chart
            return _course_statistic(env, run, draft, obj, *_course_read(env, course, data, row, checks),
                                     measure, taken)
        # otherwise stands as drafted: a named pick, or a draft with no words behind it
    found = read_value(env, result, data, obj, row, measure, checks)
    if (course is not None and course.through is not None and course.pick in ("avg", "max")
            and _named_of_course(env) == {course.pick}):
        # a named statistic picked with the tool: the course it was taken from says the other one beside it
        source, source_data, source_row = _course_read(env, course, data, row, checks)
        whole = read_value(env, source, source_data, obj, {**source_row, "pick": "max"}, measure, [])
        found.beside = _course_beside(source, whole.series or {}, course.pick)
    return _value_part(env, run, draft, obj, result, measure, found)


#: How a value computed from two values of one object is named (as a table names its computed columns).
DERIVED_WORDS = {"ratio": "ratio of {a} to {b}", "difference": "{a} minus {b}", "percent_of": "{a} as % of {b}",
                 "sum": "{a} plus {b}"}
#: Two reads of a latest value or of one rolling window taken this far apart still read the same time.
SAME_TIME_MS = 10 * 60_000


def _same_window(first: Result, second: Result) -> bool:
    """Two reads over one window: both of the newest sample, or the same bounds (a rolling window read a few minutes
    apart keeps its length)."""
    one, other = first.window, second.window
    if one is None or other is None:
        return one is None and other is None
    if one.kind == "latest" and other.kind == "latest":
        return True
    return (abs((one.to - one.from_) - (other.to - other.from_)) <= SAME_TIME_MS and abs(one.to - other.to)
            <= SAME_TIME_MS)


def _derived_value(draft: dict[str, Any], env: ComposeEnv, run: Attempt, target: str | None) -> Part:
    """One value code computes from two values of one object read apart ('read to write ratio', 'connection table
    usage in percent'): the first value's read and the second's, over one window and statistic and in one unit. The
    answer says it with both values (R-DERIVED); a missing value or a zero divisor gives none, never 0."""
    checks = run.checks
    op = draft.get("derived")
    if op not in DERIVED_WORDS:
        raise Failed("R-DERIVED", "malformed_request", f"derived is {op!r}; it is one of {', '.join(DERIVED_WORDS)}")
    refs = [ref for ref in draft.get("result_refs") or [] if isinstance(ref, str)]
    if len(refs) != 2:
        raise Failed("R-DERIVED", "malformed_request", "a derived value takes two result_refs: the read of the first "
                                                       "value, then the read of the second")
    first, first_data = draft_source(env, draft, "value", checks, index=0)
    if target is None:
        target = implied_object(env, first, first_data, None)
    if target is None:
        raise Failed("R-SUBJECT", "malformed_request", f"the draft names no object, and {first.ref} holds several",
                     missing="could not tell which object the value is about")
    obj = run.subject(target)
    sides = []
    for index in (0, 1):
        result, data = (first, first_data) if index == 0 else draft_source(env, draft, "value", checks, index=1)
        if result.tool in TABLE_ORDERED:
            raise Failed("R-DERIVED", "malformed_request", f"{result.ref} is a table: compute in it with derived and "
                                                           "draft a value of its column")
        if step_of(result) is not None:
            raise Failed("R-DERIVED", "malformed_request", f"{result.ref} holds a value of each step, not one value")
        measure = measure_of(env, None, result, checks)
        row = {key: value for key, value in (draft.get("row") or {}).items() if key in ("pick", "at") and value}
        sides.append((result, measure, read_value(env, result, data, obj, row, measure, checks)))
    (one, one_measure, a), (other, other_measure, b) = sides
    if not _same_window(one, other):
        raise Failed("R-COMPARABLE", "malformed_request", f"{one.ref} and {other.ref} were read over different "
                                                          "windows; read both over one window")
    if (a.mode or None) != (b.mode or None):
        raise Failed("R-COMPARABLE", "malformed_request", f"{one.ref} holds the {a.mode or 'value'} and {other.ref} "
                                                          f"the {b.mode or 'value'}; read both with one statistic")
    if (a.unit_key or a.unit) != (b.unit_key or b.unit):
        raise Failed("R-COMPARABLE", "malformed_request", f"{measure_name(one_measure)} is in {a.unit or 'plain numbers'} "
                     f"and {measure_name(other_measure)} in {b.unit or 'plain numbers'}; code computes only between "
                     "values of one unit", missing="the two values are in different units, so nothing was computed")
    mode = MODE_WORDS.get(a.mode or "", "")
    names = [" ".join(part for part in (mode, measure_name(measure)) if part) for measure in (one_measure,
                                                                                              other_measure)]
    if op in ("ratio", "percent_of") and b.number == 0:
        raise Failed("R-PRESENT", "malformed_request", f"{names[1]} of {obj.name} is 0, so no {op} exists",
                     missing=f"{names[1]} is 0, so no {'ratio' if op == 'ratio' else 'share'} exists")
    number = {"ratio": lambda: a.number / b.number, "percent_of": lambda: a.number / b.number * 100,
              "difference": lambda: a.number - b.number, "sum": lambda: a.number + b.number}[op]()
    if op == "ratio":
        value = {"number": number, "unit": None, "text": f"{spoken(number)} : 1"}
    elif op == "percent_of":
        value = {"number": number, "unit": "%", "text": spoken(number, "%", unit_key="percent")}
    else:
        value = {"number": number, "unit": a.unit, "text": spoken(number, a.unit, unit_key=a.unit_key,
                                                                 precision=a.precision)}
    window = window_of(one, checks, required=False)
    zone = (window or {}).get("timezone") or env.timezone
    taken = [f"{name} {found.text}" + (f" ({moment(found.at, zone)})" if found.at is not None else "")
             for name, found in zip(names, (a, b))]
    checks.append(f"R-DERIVED: {op} of {one.ref} and {other.ref} for {obj.name}, computed by code: {', '.join(taken)}")
    label = DERIVED_WORDS[op].format(a=names[0], b=names[1])
    name = label[:1].upper() + label[1:]
    subject = _shown_name(env, one, obj)
    count = one_of(env, obj)
    how = f" Computed by code from {taken[0]} and {taken[1]}."
    text = value_sentence(measure=name, subject=subject, window=window, mode=None, value=value["text"],
                          one_of=count) + how
    short = value_sentence(measure=name, subject=subject, window=None, mode=None, value=value["text"], one_of=count,
                           timezone=zone) + how
    claim = new_claim(env, "value", text=text, rule=" ".join(VALUE_RULES), checks=checks, failed=[], passed=True,
                      object_refs=[obj.ref], selection_ref=(draft.get("subject") or {}).get("selection_ref"),
                      count_found=obj.candidates_found, result_refs=[one.ref, other.ref], tool=one.tool, rows_used=2,
                      reloaded=one.reloaded_from is not None or other.reloaded_from is not None, derived=None,
                      measure_ref=None, window=window, values_mode=a.mode)
    claim.update({"value": value, "at": None})
    config = {"subject": told_label(env, obj, subject), "measure": computed_label(name, unit=value["unit"]),
              "window": window_label(window), "value": value, "at": None, "delta": None, "status": None,
              "status_palette": None}
    return Part(claim=claim, block="value", config=config, title=name, badges=result_badges(one, window, objects=1,
                                                                                           env=env),
                covers=[obj.ref], carries=(subject, name, window["label"] if window else "as read now", [obj.ref]),
                short=short, said_above=True, computed_of=(one_measure.ref, other_measure.ref))


def _beside_value(found: Found, zone: str | None, source: str, checks: list[str]
                  ) -> tuple[list[dict[str, Any]], str | None, list[str]]:
    """What stands beside one value, as the read stored it: the window's other statistic (the peak beside an
    average, the average beside a maximum), then the other lines of NG's chart and its capacity row. Answers the
    claim's beside items, the words said right after the value and the sentences said after its own."""
    beside = found.beside or {}
    items: list[dict[str, Any]] = []
    words: str | None = None
    unit, key, places = found.unit, found.unit_key, found.precision

    def valued(number: Any) -> dict[str, Any]:
        return {"number": number, "unit": unit, "text": spoken(number, unit, unit_key=key, precision=places)}

    statistic = beside.get("statistic") or found.mode
    if is_number(beside.get("average")) and is_number(beside.get("peak")) and statistic in ("avg", "max"):
        samples = beside.get("samples") if isinstance(beside.get("samples"), dict) else {}
        of_step = minutes_step(beside.get("sample_minutes"))
        low = beside.get("low")
        if is_number(low) and spoken(low, unit, unit_key=key) == spoken(beside["peak"], unit, unit_key=key):
            words = "the same at every sample"
        elif statistic == "avg":
            at = beside.get("peak_at") if is_number(beside.get("peak_at")) else None
            peak = valued(beside["peak"])
            items.append({"what": "peak", "label": None, "value": peak, "at": at, "of_step": of_step})
            if at is None:
                took = "sample" if of_step is None else f"{step_adjective(of_step)} average"
                words = f"highest {took} {peak['text']}"
            elif of_step:
                words = f"highest {step_adjective(of_step)} average {peak['text']} {step_when(of_step, at, zone)}"
            else:
                words = f"peak {peak['text']} at {moment(at, zone)}"
        else:
            if found.at is None and found.step_start is None and is_number(beside.get("peak_at")):
                found.at = int(beside["peak_at"])  # a sample is NG's maximum: its time is the maximum's
            average = valued(beside["average"])
            items.append({"what": "average", "label": None, "value": average, "at": None, "of_step": None})
            words = f"average {average['text']}"
        checks.append(f"R-DERIVED: said beside the {statistic} from {samples.get('valued', '?')} of NG's samples "
                      f"in {source}" + (f"; {beside['time_dropped']}" if beside.get("time_dropped") else ""))
    after: list[str] = []
    mode = MODE_WORDS.get(found.mode or "", "")
    shown = beside.get("shown_with") if isinstance(beside.get("shown_with"), dict) else None
    if shown and shown.get("lines"):
        lines = [one for one in shown["lines"] if isinstance(one, dict) and is_number(one.get("value"))]
        items += [{"what": "shown_with", "label": one["label"], "chart": shown["chart"], **_key_of(one),
                   "value": {"number": one["value"], "unit": None, "text": one["text"]}, "at": None,
                   "of_step": None} for one in lines]
        if lines:
            after.append(shown_with_sentence(shown["chart"], [(one["label"], f"{mode} {one['text']}".strip())
                                                              for one in lines]))
            checks.append(f"R-SOURCE: NG's page draws {shown['chart']} with it; its other lines read in {source}")
    capacity = [one for one in beside.get("capacity") or [] if isinstance(one, dict) and is_number(one.get("value"))]
    if capacity:
        items += [{"what": "capacity", "label": one["label"], **_key_of(one),
                   "value": {"number": one["value"], "unit": None, "text": one["text"]},
                   "at": None, "of_step": None} for one in capacity]
        after.append(shown_with_sentence(None, [(one["label"], one["text"]) for one in capacity]))
        checks.append(f"R-SOURCE: NG's capacity row of the object, read with the value in {source}")
    return items, words, after


def _key_of(line: dict[str, Any]) -> dict[str, str]:
    """NG's key of a line said beside a value, so the notes count it as shown."""
    return {"key": line["key"]} if isinstance(line.get("key"), str) and line["key"] else {}


def _value_part(env: ComposeEnv, run: Attempt, draft: dict[str, Any], obj: ObjectRef, result: Result,
                measure: MeasureRef, found: Found, *, subject: str | None = None, said_above: bool = False) -> Part:
    """The claim and block of one value read for one object: a value card, or the chart it was read from when the
    value is one sample of a series (its sentence shown above it when `said_above`). What NG shows beside the value
    is said with it, the sentence then standing above the card."""
    checks = run.checks
    window = window_of(result, checks)
    zone = window.get("timezone") or env.timezone
    beside, words, after = _beside_value(found, zone, result.ref, checks)
    if found.step_start is not None:
        found.text += " " + step_when(found.step or "day", found.step_start, env.timezone)
    name = measure_name(measure)
    count = one_of(env, obj)
    if count:
        checks.append(f"R-CARDINALITY: the words matched {count} objects; the claim covers one")
    subject = subject or _shown_name(env, result, obj)
    text = " ".join([value_sentence(measure=name, subject=subject, window=window, mode=found.mode,
                                    value=found.text, at=found.at, one_of=count, beside=words)] + after)
    short = " ".join([value_sentence(measure=name, subject=subject, window=None, mode=found.mode, value=found.text,
                                     at=found.at, one_of=count, timezone=zone, beside=words)] + after)
    said_above = said_above or bool(words or after)
    claim = new_claim(env, "value", text=text, rule=" ".join(VALUE_RULES), checks=checks, failed=[], passed=True,
                      object_refs=[obj.ref], selection_ref=(draft.get("subject") or {}).get("selection_ref"),
                      count_found=obj.candidates_found, result_refs=[result.ref], tool=result.tool, rows_used=1,
                      reloaded=result.reloaded_from is not None, derived=found.derived, measure_ref=measure.ref,
                      window=window, values_mode=found.mode)
    value = {"number": found.number, "unit": found.unit, "text": found.text}
    claim.update({"value": value, "at": found.at})
    if beside:
        claim["beside"] = beside
    badges = result_badges(result, window, objects=1, env=env)
    if found.mode == "last":
        badges += _freshness_badges(env, result, found.at)
    carries = (subject, name, window["label"], [obj.ref, measure.ref])
    if found.series is not None:
        return _chart(env, result, found, obj, measure, window, claim=claim, title=name, badges=badges,
                      carries=carries, said_above=said_above, short=short)
    config = {"subject": told_label(env, obj, subject), "measure": measure_label(measure, found.unit),
              "window": window_label(window), "value": value, "at": found.at, "delta": None, "status": None,
              "status_palette": None}
    return Part(claim=claim, block="value", config=config, title=name, badges=badges, covers=[obj.ref],
                carries=carries, short=short, said_above=said_above)


# course_taken's possible results: the chart (COURSE), one statistic, as drafted, or DROPPED
COURSE = "course"
DROPPED = "dropped"
AS_DRAFTED = "as drafted"
# statistics that are one value of a course (core.period.statistics_in)
COURSE_STATISTICS = ("avg", "max", "min")
# picks the words can name: a statistic, or "latest"
_PICK_STATISTIC = {"max": "max", "min": "min", "avg": "avg"}
_LATEST_PICKS = ("last", "newest")
# takes the course law weighs; an un-nameable take (oldest, at a position/time) stands as drafted instead
_WEIGHED_TAKES = frozenset(_PICK_STATISTIC) | frozenset(_LATEST_PICKS)


def _pick_named(env: ComposeEnv, pick: str) -> bool:
    said = env.said
    if said is None:
        return True
    if pick in _PICK_STATISTIC:
        return _PICK_STATISTIC[pick] in said.statistics
    if pick in _LATEST_PICKS:
        return said.latest
    return False


@dataclass(frozen=True)
class Course:
    """Course a draft stands over; `pick` is what's taken of it, `through` is set when the draft pointed at that
    pick rather than the course itself."""

    result: Result
    pick: str | None
    through: Result | None = None


def course_of(env: ComposeEnv, result: Result, data: Any, row: dict[str, Any]) -> Course | None:
    """Course a value draft stands on, if any: a read_series result directly, or a pick_from_result that took a
    nameable whole-window statistic of one (not a stepped read). None for rankings, un-nameable picks, or a
    drafted time (row.at)."""
    if row.get("at") is not None:
        return None
    if result.tool != "pick_from_result":
        pick = row.get("pick") or None
        if not _is_course(result, data) or (pick is not None and pick not in _WEIGHED_TAKES):
            return None
        return Course(result=result, pick=pick)
    summary = result.summary if isinstance(result.summary, dict) else {}
    derived = summary.get("derived") if isinstance(summary.get("derived"), dict) else {}
    took = PICK_OPERATION.get(str(summary.get("rule") or ""))
    source_ref = derived.get("from_result")
    if took not in _WEIGHED_TAKES or not is_ref(source_ref, "r"):
        return None
    try:
        source = env.store.get_result(env.ctx, source_ref)
    except Refusal:
        return None
    if step_of(source) is not None or not _is_course(source, None):
        return None
    return Course(result=source, pick=took, through=result)


def _course_read(env: ComposeEnv, course: Course, data: Any, row: dict[str, Any],
                 checks: list[str]) -> tuple[Result, Any, dict[str, Any]]:
    """Course result/data/row to read from: the draft's own if it points at the course directly, else the course
    a pick_from_result took its sample from."""
    if course.through is None:
        return course.result, data, row
    checks.append(f"R-SOURCE: {course.through.ref} took the {course.pick} of the course {course.result.ref}; the "
                  "course is what the person's words are weighed against")
    picked = rows_of(data, "rows")
    index = picked[0].get("series_index") if len(picked) == 1 and isinstance(picked[0], dict) else None
    source, source_data = source_of(env, course.result.ref, "value", checks)
    return source, source_data, ({"series_index": index} if isinstance(index, int) else {})


def _drafted_objects(draft: dict[str, Any]) -> list[str]:
    """The objects a draft names: its row's object, else its subject's; none when it leaves them to the result."""
    row = draft.get("row") if isinstance(draft.get("row"), dict) else {}
    if isinstance(row.get("object_ref"), str):
        return [row["object_ref"]]
    subject = draft.get("subject") if isinstance(draft.get("subject"), dict) else {}
    return [ref for ref in subject.get("object_refs") or [] if isinstance(ref, str)]


def _course_under(env: ComposeEnv, draft: dict[str, Any]) -> Course | None:
    """The course a value draft of this answer stands over, from the stored results alone (none is read here)."""
    refs = draft.get("result_refs")
    if not isinstance(refs, list) or not refs or not isinstance(refs[0], str):
        return None
    try:
        result = env.store.get_result(env.ctx, refs[0])
    except Refusal:
        return None
    row = draft.get("row") if isinstance(draft.get("row"), dict) else {}
    return course_of(env, result, None, row)


def _named_of_course(env: ComposeEnv) -> set[str]:
    """Course takes the person's words name: statistics (max/min/avg) plus "last" if they asked for the newest."""
    said = env.said
    if said is None:
        return set()
    named = {one for one in said.statistics if one in COURSE_STATISTICS}
    return named | {"last"} if said.latest else named


def _take_said(pick: str) -> str:
    """The statistic a take says: 'newest' says the newest sample, like 'last'."""
    return "last" if pick in _LATEST_PICKS else pick


def _course_answered_beside(env: ComposeEnv, draft: dict[str, Any], course: Result, about: str | None) -> bool:
    """True if another draft over the same course (and object) already answers it: one course gets one answer, so
    duplicate picks nobody asked for are dropped rather than said twice."""
    over: list[tuple[dict[str, Any], str | None]] = []
    for other in env.drafts:
        if not isinstance(other, dict) or other.get("kind") != "value":
            continue
        under = _course_under(env, other)
        if under is None or under.result.ref != course.ref:
            continue
        objects = _drafted_objects(other)
        if about is not None and objects and about not in objects:
            continue
        over.append((other, under.pick))
    named = [(one, pick) for one, pick in over if pick and _pick_named(env, pick)]
    wanted = _named_of_course(env)
    if wanted and wanted <= {_take_said(pick) for _one, pick in named if pick}:
        return all(one is not draft for one, _pick in named)
    answering = [one for one, pick in over if not pick or _pick_named(env, pick)]
    first = answering[0] if answering else over[0][0] if over else None
    return first is not None and first is not draft


def course_taken(env: ComposeEnv, draft: dict[str, Any], course: Result, pick: str | None, *,
                 about: str | None = None) -> str:
    """What a course draft answers, decided by the person's words, not the draft: one named statistic -> that
    statistic; none or several named -> the course (chart with average+peak). An un-named take is dropped if
    another draft already answers the course. Without words to check against, the draft stands as sent."""
    said = env.said
    if said is None:
        return AS_DRAFTED if pick else COURSE
    if pick and _pick_named(env, pick):
        return _PICK_STATISTIC.get(pick, AS_DRAFTED)
    if _course_answered_beside(env, draft, course, about):
        return DROPPED
    named = [one for one in said.statistics if one in COURSE_STATISTICS]
    return named[0] if len(named) == 1 else COURSE


def _left_out(course: Course) -> str:
    """The trace of a draft left out (a note for the log, never something to put right)."""
    if course.pick is None:
        return (f"a draft of the course {course.result.ref} was left out: another draft answers that course as the "
                "person's words ask")
    over = (f"{course.through.ref} (from {course.result.ref})" if course.through is not None
            else course.result.ref)
    return (f"a {course.pick} pick over {over} was left out: the person's words do not name it, and another draft "
            "over that course answers it")


def _course_statistic(env: ComposeEnv, run: Attempt, draft: dict[str, Any], obj: ObjectRef, result: Result,
                      data: Any, row: dict[str, Any], measure: MeasureRef, statistic: str) -> Part:
    """One named course statistic (mean for "average", else the max/min point), computed here; a value card, no
    chart. The course's other statistic is said beside it (the peak beside the average, the average beside the
    peak), from the same points."""
    checks = run.checks
    found = read_value(env, result, data, obj, {**row, "pick": "max" if statistic == "avg" else statistic}, measure,
                       checks)
    points = [point for point in points_of(found.series or {}) if is_number(point[1])]
    beside = _course_beside(result, found.series or {}, statistic)
    mean = beside["average"]
    # the other statistic joins only one named alone; several named are said as named
    alone = _named_of_course(env) - {"last"} == {statistic}
    if statistic == "avg":
        checks.append(f"R-DERIVED: the mean computed by code over {len(points)} points of {result.ref}; the person "
                      "named the average")
        found = Found(number=mean, unit=found.unit, text=spoken(mean, found.unit, unit_key=found.unit_key,
                                                                precision=found.precision), at=None,
                      mode="avg", derived={"operation": "mean", "from_result": result.ref}, unit_key=found.unit_key,
                      precision=found.precision, beside=beside if alone else None)
    else:
        checks.append(f"R-DERIVED: the person named the {statistic} of the course; it is said first")
        found = Found(number=found.number, unit=found.unit, text=found.text, at=found.at, mode=found.mode,
                      derived=found.derived, step_start=found.step_start, step=found.step, unit_key=found.unit_key,
                      precision=found.precision, beside=beside if statistic == "max" and alone else None)
    return _value_part(env, run, draft, obj, result, measure, found)


def _course_beside(result: Result, series: dict[str, Any], statistic: str) -> dict[str, Any]:
    """A course's other statistics from its own points, shaped as a read stores them beside a value."""
    all_points = points_of(series)
    points = [point for point in all_points if is_number(point[1])]
    top = max(points, key=lambda point: (point[1], -point[0]))
    summary = result.summary if isinstance(result.summary, dict) else {}
    beside = {"statistic": statistic, "average": mean_of(point[1] for point in points), "peak": top[1],
              "peak_at": int(top[0]), "low": min(point[1] for point in points),
              "sample_minutes": summary.get("bucket_minutes") or (result.window.bucket_minutes
                                                                  if result.window is not None else None),
              "samples": {"valued": len(points), "expected": len(all_points)}}
    if isinstance(series.get("shown_with"), dict):
        beside["shown_with"] = series["shown_with"]
    return beside


def _is_course(result: Result, data: Any) -> bool:
    """True if the result holds a series (points over time), not a single picked value."""
    return result.shape == "series" or bool(rows_of(data, "series"))


def _course(env: ComposeEnv, run: Attempt, draft: dict[str, Any], obj: ObjectRef, result: Result, data: Any,
            row: dict[str, Any], measure: MeasureRef) -> Part:
    """Course with no statistic named: average and peak sentence above the chart, both computed here over the
    stored points - answers "what was it" and "show it" without picking one for the person. A course read for
    right now says its newest sample and when it was taken instead."""
    checks = run.checks
    if result.window is not None and result.window.kind == "latest":
        # the hour read for "right now" only stands in for it: its average and peak are not what "now" asks
        newest = read_value(env, result, data, obj, {**row, "pick": "last"}, measure, checks)
        checks.append(f"R-DERIVED: {result.ref} was read for right now, so its newest sample is said, not the "
                      "average or peak of the hour that stands in for it")
        if isinstance((newest.series or {}).get("shown_with"), dict):
            newest.beside = {"shown_with": newest.series["shown_with"]}
        return _value_part(env, run, draft, obj, result, measure, newest, subject=_shown_name(env, result, obj),
                           said_above=True)
    peak = read_value(env, result, data, obj, {**row, "pick": "max"}, measure, checks)
    points = [point for point in points_of(peak.series or {}) if is_number(point[1])]
    mean = mean_of(point[1] for point in points)
    checks.append(f"R-DERIVED: the mean and the highest point computed by code over {len(points)} points of "
                  f"{result.ref}; no statistic was read from the question, so both are said")
    window = window_of(result, checks)
    name = measure_name(measure)
    count = one_of(env, obj)
    if count:
        checks.append(f"R-CARDINALITY: the words matched {count} objects; the claim covers one")
    # step-average points have no peak moment: highest is said as that step's highest average
    of_step = averaged_steps(result)
    peak_at = peak.at if peak.at is not None else peak.step_start
    average = {"number": mean, "unit": peak.unit,
               "text": spoken(mean, peak.unit, unit_key=peak.unit_key, precision=peak.precision)}
    highest = {"number": peak.number, "unit": peak.unit,
               "text": spoken(peak.number, peak.unit, unit_key=peak.unit_key, precision=peak.precision)}
    # flat only when its lowest and highest points read alike in digits; two whole counts 'under 1' may still differ
    flat = len(points) > 1 and (spoken(min(point[1] for point in points), peak.unit, unit_key=peak.unit_key)
                                == spoken(peak.number, peak.unit, unit_key=peak.unit_key))
    if flat:
        checks.append("R-DERIVED: the lowest and the highest point read alike, so the course is said as flat")
    told = _shown_name(env, result, obj)
    shown = (peak.series or {}).get("shown_with")
    beside: list[dict[str, Any]] = []
    after: list[str] = []
    if isinstance(shown, dict):
        # what NG's own chart draws with the measure, over the same window
        said = Found(number=mean, unit=peak.unit, text=average["text"], at=None, mode="avg", derived=None,
                     beside={"shown_with": shown})
        beside, _words, after = _beside_value(said, env.timezone, result.ref, checks)
    text = " ".join([course_sentence(measure=name, subject=told, window=window, average=average["text"],
                                     peak=highest["text"], peak_at=int(peak_at), of_step=of_step, one_of=count,
                                     timezone=env.timezone, flat=flat)] + after)
    short = " ".join([course_sentence(measure=name, subject=told, window=None,
                                      average=average["text"], peak=highest["text"], peak_at=int(peak_at),
                                      of_step=of_step, one_of=count, timezone=window.get("timezone") or env.timezone,
                                      flat=flat)] + after)
    claim = new_claim(env, "value", text=text, rule=" ".join(VALUE_RULES), checks=checks, failed=[], passed=True,
                      object_refs=[obj.ref], selection_ref=(draft.get("subject") or {}).get("selection_ref"),
                      count_found=obj.candidates_found, result_refs=[result.ref], tool=result.tool,
                      rows_used=1, reloaded=result.reloaded_from is not None,
                      derived={"operation": "mean", "from_result": result.ref}, measure_ref=measure.ref,
                      window=window, values_mode="avg")
    claim.update({"value": average, "at": None,
                  "peak": {"value": highest, "at": int(peak_at), "of_step": of_step}})
    if beside:
        claim["beside"] = beside
    carries = (told, name, window["label"], [obj.ref, measure.ref])
    return _chart(env, result, peak, obj, measure, window, claim=claim, title=name,
                  badges=result_badges(result, window, objects=1, env=env), carries=carries, said_above=True,
                  short=short)


# how each step's value is named in a sentence
STEP_TOOK = {"avg": "the average", "max": "the highest sample", "min": "the lowest sample"}
STEPS_SAID = 7


def step_of(result: Result) -> dict[str, Any] | None:
    """The step a series was read in (summary.step: every, values), or None for a read that was not stepped."""
    summary = result.summary if isinstance(result.summary, dict) else {}
    step = summary.get("step")
    if isinstance(step, dict) and step.get("every") and step.get("values") in STEP_TOOK:
        return step
    return None


def _step_words(cell: dict[str, Any], timezone: str | None) -> str:
    """One step as a sentence names it: label and value, plus the sample's time for a peak/low (never for an
    average)."""
    said = f"{cell['label']} {cell['value']['text']}"
    if cell["at"] is not None:
        said += f" at {moment(cell['at'], timezone).rsplit(' ', 1)[1]}"
    if cell["partial"]:
        said += " (part of it)"
    return said


def _step_values(env: ComposeEnv, run: Attempt, obj: ObjectRef, result: Result, data: Any,
                 measure: MeasureRef) -> Part:
    """Every step of a stepped read, each with its value; a table if it fits inline, else the chart. A step
    without a sample says so, never zero."""
    checks = run.checks
    step = step_of(result) or {}
    every, took = str(step["every"]), str(step["values"])
    series = rows_of(data, "series")
    index = next((at for at, one in enumerate(series) if one.get("item_id") == obj.item_id), None)
    if index is None:
        raise Failed("R-ROW-FOR-TARGET", "malformed_request", f"{result.ref} holds no series for {obj.name}",
                     missing=f"it holds nothing for {obj.name}")
    chosen = series[index]
    checks.append(f"R-ROW-FOR-TARGET: the series of {obj.name} in {result.ref}")
    unit = printed_unit(chosen.get("unit"), measure)
    key = unit_key_for(unit, chosen.get("unit"), measure)
    cells_ = []
    for cell in chosen.get("steps") or []:
        if not isinstance(cell, dict) or not isinstance(cell.get("label"), str):
            continue
        number = cell.get("value") if is_number(cell.get("value")) else None
        at = int(cell["at"]) if took != "avg" and number is not None and is_number(cell.get("at")) else None
        cells_.append({"label": cell["label"], "from": cell.get("from"), "to": cell.get("to"),
                       "partial": bool(cell.get("partial")), "at": at,
                       "value": {"number": number, "unit": unit,
                                 "text": spoken(number, unit, unit_key=key, precision=measure.precision)
                                 if number is not None
                                 else "no sample"}})
    if not any(cell["value"]["number"] is not None for cell in cells_):
        raise Failed("R-PRESENT", "malformed_request", f"no step of {obj.name} holds a sample; a missing sample is "
                                                       "not zero",
                     missing=f"NG returned no sample for {obj.name} in any {every} of it; a missing sample is not "
                             "zero")
    checks.append(f"R-PRESENT: {len(cells_)} {every} step(s) copied from {result.ref}, "
                  f"{sum(1 for cell in cells_ if cell['value']['number'] is not None)} with a sample")
    checks.append(f"R-DERIVED: each step holds {STEP_TOOK[took]} of its {every}, taken by code from the samples")
    window = window_of(result, checks)
    name = measure_name(measure)
    sample = step.get("sample_minutes") if isinstance(step.get("sample_minutes"), int) else None
    per = f"{step_took(took, sample)} of each {every}"
    listed = "; ".join(_step_words(cell, env.timezone) for cell in cells_[:STEPS_SAID])
    if len(cells_) > STEPS_SAID:
        listed += f"; and {len(cells_) - STEPS_SAID} more"
    count = one_of(env, obj)
    told = told_apart(env, obj, checks=checks)
    text = f"{name} of {who(told, count)} {window_phrase(window)}, {per}: {listed}."
    claim = new_claim(env, "value", text=text, rule=" ".join(VALUE_RULES), checks=checks, failed=[], passed=True,
                      object_refs=[obj.ref], count_found=obj.candidates_found, result_refs=[result.ref],
                      tool=result.tool, rows_used=len(cells_), reloaded=result.reloaded_from is not None,
                      measure_ref=measure.ref, window=window, values_mode=took)
    claim.update({"value": {"number": None, "unit": unit, "text": per}, "at": None, "steps": cells_})
    badges = result_badges(result, window, objects=1, env=env)
    carries = (told, name, window["label"], [obj.ref, measure.ref])
    if len(cells_) <= INLINE_ROWS:
        columns = [column("step", every.capitalize()),
                   column("value", f"{name}, {per}", kind="number", unit=unit,
                          unit_key=measure_label(measure, unit)["unit_key"])]
        if took != "avg":
            columns.append(column("at", "Time of the sample", kind="time"))
        rows = []
        for cell in cells_:
            label = cell["label"] + (" (part)" if cell["partial"] else "")
            row: list[Any] = [label, cell["value"]["number"]]
            if took != "avg":
                row.append({"text": moment(cell["at"], env.timezone), "time": cell["at"]}
                           if cell["at"] is not None else None)
            rows.append(row)
        # every step is inline (never paged); data_ref still names the read they came from
        config = {"columns": columns, "rows_inline": rows,
                  "data_ref": data_ref(result, len(points_of(chosen)), series_index=index),
                  "total_rows": len(rows), "order": f"{every} by {every}", "status_palette": None,
                  "collapsed": False, "window": window_label(window)}
        return Part(claim=claim, block="table", config=config, title=f"{name} of {obj.name}, {per}", badges=badges,
                    covers=[obj.ref], carries=carries)
    found = Found(number=0.0, unit=unit, text=per, at=None, mode=took, derived=None, series=chosen,
                  series_index=index, unit_key=key, precision=measure.precision)
    return _chart(env, result, found, obj, measure, window, claim=claim, title=name, badges=badges, carries=carries)


def holds_set_total(data: Any) -> bool:
    """True when a read was asked for one value over its whole set (set_aggregate) and kept it."""
    return isinstance(data, dict) and isinstance(data.get("set"), dict)


def set_total_sources(env: ComposeEnv, draft: dict[str, Any]) -> set[str]:
    """The reads a value over a whole set may rest on: any that gives values, and any that holds a set total."""
    allowed = tools_for_kind("value")
    refs = draft.get("result_refs") or []
    if not refs:
        return allowed
    try:
        result = env.store.get_result(env.ctx, str(refs[0]))
        # only which reads may be named is decided here; R-SOURCE still checks access before the data is used
        if result.tool not in allowed and holds_set_total(env.store.read_result_data(env.ctx, result.ref)):
            allowed.add(result.tool)
    except Refusal:
        pass
    return allowed


def set_total_said(composed: Composed, result_ref: str) -> bool:
    """True when the answer already says the set total of this read, so a second draft over it adds nothing."""
    return any(part.claim.get("kind") == "value" and not part.claim["subject"]["object_refs"]
               and part.claim["source"]["result_refs"] == [result_ref] and part.claim["verification"]["passed"]
               for part in composed.parts)


@dataclass(frozen=True)
class _Counted:
    """What a set total is of: the objects with a value in it, and those left out of it."""

    known: int
    without: int
    unread: int
    whole: bool

    @property
    def of(self) -> int:
        return self.known + self.without + self.unread


def _counted(held: dict[str, Any], result: Result) -> _Counted:
    known = int(held["items_count"]) if is_number(held.get("items_count")) else 0
    if "without_value" in held:
        # a total the tool made from configuration: objects without a number, and held ones NG did not return
        return _Counted(known=known, without=int(held.get("without_value") or 0),
                        unread=int(held.get("not_returned") or 0), whole=bool(held.get("complete", True)))
    dropped = held.get("items_dropped") if isinstance(held.get("items_dropped"), dict) else {}
    return _Counted(known=known, without=int(dropped.get("no_data") or 0), unread=int(dropped.get("acl") or 0),
                    whole=result.complete)


def _set_noun(env: ComposeEnv, result: Result, data: Any, count: int) -> str:
    """The objects of a set as NG labels their kind, e.g. 'VMware ESXis'; 'objects' for several kinds."""
    grains = {(row.get("platform"), row.get("kind")): row for row in rows_of(data) if row.get("kind")}
    if not grains:
        selection = selection_of(env, result)
        scope = result.subject.scope or {}
        pairs = ([(one.platform, one.kind) for one in selection.grains] if selection is not None and selection.grains
                 else [(scope.get("platform"), scope.get("kind"))] if scope.get("kind") else [])
        grains = {pair: {"platform": pair[0], "kind": pair[1]} for pair in pairs}
    held = env.store.list_object_refs(env.ctx)
    nouns = {kind_nouns(row_label(row, "kind", env.names, held), row.get("kind"))[0 if count == 1 else 1]
             for row in grains.values()}
    if len(nouns) != 1:
        return "object" if count == 1 else "objects"
    if len(grains) > 1:
        return nouns.pop()  # hosts of several platforms are still hosts
    return join_platform_kind(row_label(next(iter(grains.values())), "platform", env.names), nouns.pop())


def _property_measure(env: ComposeEnv, draft: dict[str, Any], result: Result, key: str,
                      checks: list[str], data: Any = None) -> tuple[str | None, str]:
    """R-MEASURE for a property total: its p_ ref and name as the read handed them out; another one named fails."""
    summary = result.summary if isinstance(result.summary, dict) else {}
    said = next((one for one in summary.get("property_refs") or [] if isinstance(one, dict)
                 and one.get("key") == key), {})
    ref = said.get("ref") if is_ref(said.get("ref"), "p") else _read_by(env, result, key)
    asked = draft.get("measure_ref")
    if asked and asked != ref:
        raise Failed("R-MEASURE", "malformed_request", f"the set total of {result.ref} is of {ref or key}, not of "
                                                       f"{asked}")
    measure = None
    if ref is not None:
        try:
            measure = env.store.get_measure_ref(env.ctx, ref)
        except Refusal:
            measure = None
    checks.append(f"R-MEASURE: the set total is of the property {key}")
    # said under the name NG's own configuration table heads the property with, never by its key's words
    label = " ".join(str(said.get("label") or (measure.label if measure is not None else "") or "").split())
    name = (label or _label_in_rows(data, key) or (measure_name(measure) if measure is not None else None)
            or key_words(key))
    return ref, name


def _read_by(env: ComposeEnv, result: Result, key: str) -> str | None:
    """The p_ ref a read of a property was asked with, when its summary does not name one."""
    for ref in result.subject.measure_refs:
        if not is_ref(ref, "p"):
            continue
        try:
            if env.store.get_measure_ref(env.ctx, ref).key == key:
                return ref
        except Refusal:
            continue
    return None


def _label_in_rows(data: Any, key: str) -> str | None:
    """NG's label of a property as its typed values in the rows carry it."""
    for row in rows_of(data):
        cell = (row.get("properties") or {}).get(key) if isinstance(row.get("properties"), dict) else None
        label = " ".join(str(cell.get("label") or "").split()) if isinstance(cell, dict) else ""
        if label:
            return label
    return None


def set_total_part(draft: dict[str, Any], env: ComposeEnv, run: Attempt,
                   said_in: Composed | None = None) -> Part | None:
    """One value over the whole set a result was read for, said with how many of its objects carry a value."""
    checks = run.checks
    result, data = draft_source(env, draft, "value", checks, tools=set_total_sources(env, draft))
    selection_hint(env, draft, result, checks)
    held = data.get("set") if isinstance(data, dict) else None
    if not isinstance(held, dict):
        raise Failed("R-SUBJECT", "malformed_request", f"the draft names no object, and {result.ref} holds no value "
                                                       "over the whole set")
    key = held.get("property")
    if key:
        measure_ref, name = _property_measure(env, draft, result, str(key), checks, data)
        window = None
        unit = printable_unit(held.get("unit"))
        unit_key, precision = unit_key_of(held.get("unit")), None
        shown = property_label(measure_ref, name, key=str(key), unit=held.get("unit"))
    else:
        measure = measure_of(env, draft.get("measure_ref"), result, checks)
        measure_ref, name, window = measure.ref, measure_name(measure), window_of(result, checks)
        unit = printed_unit(held.get("unit"), measure)
        unit_key, precision = unit_key_for(unit, held.get("unit"), measure), measure.precision
        shown = measure_label(measure, unit)
    number = held.get("value")
    if not is_number(number):
        raise Failed("R-PRESENT", "malformed_request", "no value over the set was returned; a missing value is not "
                                                       "zero")
    if said_in is not None and set_total_said(said_in, result.ref):
        return None  # the draft's own set and measure passed, and the answer already says this total
    counted = _counted(held, result)
    said = _said_text(held.get("text"), number, unit, env.timezone, unit_key, precision)
    mode = held.get("mode") if held.get("mode") in MODE_WORDS else None
    checks.append(f"R-PRESENT: the value over the set is present ({held.get('mode')}), of {counted.known} of "
                  f"{counted.of} objects")
    selection = selection_of(env, result)
    objects = f"{counted.of} {_set_noun(env, result, data, counted.of)}"
    words = {"measure": name, "objects": objects, "mode": mode, "value": said, "known": counted.known,
             "of": counted.of, "without": counted.without, "unread": counted.unread, "whole": counted.whole}
    text = set_total_sentence(window=window, **words)
    claim = new_claim(env, "value", text=text, rule=" ".join(VALUE_RULES), checks=checks, failed=[], passed=True,
                      selection_ref=selection.ref if selection else None, result_refs=[result.ref], tool=result.tool,
                      rows_used=counted.known, reloaded=result.reloaded_from is not None, measure_ref=measure_ref,
                      window=window, values_mode=mode)
    value = {"number": number, "unit": unit, "text": said}
    claim.update({"value": value, "at": None})
    badges = result_badges(result, window, selection=selection, env=env)
    left = counted.without + counted.unread
    if left:
        # the value block shows no sentence, so what was left out of the total is said beside it
        badges.append({"kind": "note", "text": f"{left} object{'s' if left != 1 else ''} of the set had no value or "
                                               f"could not be read and {'are' if left != 1 else 'is'} not in it"})
    config = {"subject": label_only(objects, ref=selection.ref if selection else None), "measure": shown,
              "window": window_label(window), "value": value, "at": None, "delta": None, "status": None,
              "status_palette": None}
    title = f"{MODE_WORDS[mode].capitalize()} of {name}" if mode else name
    return Part(claim=claim, block="value", config=config, title=title, badges=badges,
                short=set_total_sentence(window=None, **words),
                carries=(objects, name, window["label"] if window else "as read now",
                         [ref for ref in (selection.ref if selection else None, measure_ref) if ref]))


#: The tools whose rows code orders by one of their columns (order_by), saying how in summary.ordered_by.
TABLE_ORDERED = ("read_table", "read_capacity_table")


def table_order(result: Result) -> dict[str, Any] | None:
    """How code ordered a table's rows by one of its columns (read_table, read_capacity_table); None for any other
    result."""
    args = result.recipe.args if isinstance(result.recipe.args, dict) else {}
    ordered = result.summary.get("ordered_by") if isinstance(result.summary, dict) else None
    if result.tool not in TABLE_ORDERED or not isinstance(args.get("order_by"), dict) or not isinstance(ordered, dict):
        return None
    return ordered


def order_of(env: ComposeEnv, result: Result, measure: MeasureRef | None = None) -> dict[str, Any]:
    """R-ORDER: the order a result's rows were ranked in, said with the measure's full name; a result not read as a
    ranking has none."""
    args = result.recipe.args if isinstance(result.recipe.args, dict) else {}
    ordering = args.get("ordering")
    summary = result.summary if isinstance(result.summary, dict) else {}
    table = table_order(result)
    if table is not None:
        return {"by": table["column"], "direction": table["direction"], "label": table["label"]}
    ranked = summary.get("ranked") if result.tool == FORECAST_TOOL else None
    if isinstance(ranked, dict) and ranked.get("direction") in ("asc", "desc"):
        return {"by": ranked.get("by"), "direction": ranked["direction"], "label": str(summary.get("order"))}
    if isinstance(ordering, dict) and ordering.get("direction") in ("asc", "desc"):
        said = summary.get("measure") if isinstance(summary.get("measure"), dict) else {}
        end = "highest" if ordering["direction"] == "desc" else "lowest"
        if ordering.get("by") in CHANGE_WORDS:
            label = f"{end} {CHANGE_WORDS[ordering['by']]} first"
            return {"by": ordering["by"], "direction": ordering["direction"], "label": label}
        if measure is not None:
            mode = MODE_WORDS.get(result.values_mode or "", "")
            label = " ".join(part for part in (end, mode, measure_name(measure), "first") if part)
        elif isinstance(summary.get("order"), str) and summary.get("order"):
            label = summary["order"]
        else:
            label = f"{end} first"
        return {"by": said.get("key") or said.get("family") or (measure.key if measure else None),
                "direction": ordering["direction"], "label": label}
    if result.tool == "alert_events":
        order = args.get("order") or "newest_first"
        if order in ("newest_first", "oldest_first"):
            label = summary.get("order") if isinstance(summary.get("order"), str) and summary.get("order") else (
                order.replace("_", " "))
            return {"by": "time", "direction": "desc" if order == "newest_first" else "asc", "label": label}
    selection = selection_of(env, result)
    said = selection.order.label if selection is not None else "in the order NG returned them"
    raise Failed("R-ORDER", "malformed_request", f"{result.ref} was not read as a ranking; its rows are {said}")


#: What a ranking by change ranks, in words; the rows carry the number and its text under the same key.
CHANGE_WORDS = {"change": "change", "change_percent": "change in percent", "change_per_day": "change per day"}


def _change_entry(row: dict[str, Any], by: str, unit: str | None) -> dict[str, Any] | None:
    number, text = row.get(by), row.get(f"{by}_text")
    if not is_number(number) or not isinstance(text, str):
        return None
    shown = "%" if by == "change_percent" else printed_unit(row.get("unit")) or unit
    if by != "change_percent" and converts(shown):
        sign = "+" if number > 0 else "-" if number < 0 else ""
        text = f"{sign}{spoken(abs(number), shown, exact=True)}{' per day' if by == 'change_per_day' else ''}"
    return {"number": number, "unit": shown, "text": text}


def _period_said(window: dict[str, Any]) -> str:
    said = window_phrase(window)
    return said[3:] if said.startswith("in ") else said


def _change_ranking_text(entries: list[tuple[int, str, str]], nouns: tuple[str, str], name: str,
                         order: dict[str, Any], said: dict[str, Any], of_total: int, unit: str | None) -> str:
    """'Top 3 Pools by change of Used (highest change first), from A to B: 1. a +7 TiB; of 49.' and the unranked."""
    statistic = MODE_WORDS.get(str(said.get("values") or ""), "")
    measured = " ".join(one for one in (statistic, name) if one)
    # a percentage's own change is said in points, so its change in percent is the relative one
    by = "relative change in percent" if order["by"] == "change_percent" and unit == "%" else CHANGE_WORDS[order["by"]]
    head = f"Top {len(entries)} {nouns[0] if len(entries) == 1 else nouns[1]} by {by} of {measured}"
    head += f" ({order['label']}), from {_period_said(said['earlier'])} to {_period_said(said['later'])}"
    if said.get("days_said"):
        head += f"; per day is the change divided by the {said['days_said']} between the middles of the two periods"
    body = "; ".join(f"{position}. {label} {value}" for position, label, value in entries)
    text = f"{head}: {body}; of {of_total}."
    if said.get("without_both_periods"):
        count = int(said["without_both_periods"])
        text += (" 1 object has no value in one of the two periods and is not ranked." if count == 1 else
                 f" {count} objects have no value in one of the two periods and are not ranked.")
    if said.get("from_zero"):
        count = int(said["from_zero"])
        text += (f" {count} {'object starts' if count == 1 else 'objects start'} from 0 in the earlier period, "
                 f"which gives no change in percent; {'it is' if count == 1 else 'they are'} not ranked.")
    return text


def _nothing_to_rank(said: dict[str, Any]) -> str:
    """Why a ranking by change ranks no object, said after 'I read ..., but'."""
    lacking, from_zero = int(said.get("without_both_periods") or 0), int(said.get("from_zero") or 0)
    why = []
    if lacking:
        why.append(f"{lacking} {'has' if lacking == 1 else 'have'} a value in only one of the two periods")
    if from_zero:
        why.append(f"{from_zero} {'starts' if from_zero == 1 else 'start'} from 0, which gives no change in percent")
    return "no object has a change to rank" + (f": {' and '.join(why)}" if why else "")


def _entry_value(row: dict[str, Any], unit: str | None, timezone: str) -> dict[str, Any] | None:
    number = row.get("value")
    if is_number(number):
        shown = printed_unit(row.get("unit")) or unit
        return {"number": number, "unit": shown, "text": _said_text(row.get("text"), number, shown, timezone)}
    for key in ("time", "at", "triggered_at", "timestamp"):
        at = epoch_ms(row.get(key))
        if at is not None:
            level = row.get("level") or row.get("severity")
            said = f"{level} at {moment(at, timezone)}" if level else moment(at, timezone)
            return {"number": None, "unit": None, "text": said}
    return None


def _table_entry(row: dict[str, Any], column: str, timezone: str) -> dict[str, Any] | None:
    """The ranked cell of a table row, as the read stored it: a number with its unit, else its words."""
    cell = row.get(column)
    value = cell.get("value") if isinstance(cell, dict) else cell
    if value is None or value == "":
        return None
    if not isinstance(cell, dict):
        return {"number": value if is_number(value) else None, "unit": None, "text": str(value)}
    timed = cell.get("type") == "timestamp" or is_time_unit(cell.get("unit"))
    typed = "raw" in cell or "type" in cell
    if is_number(value) and not timed:
        shown = printed_unit(cell.get("unit"))
        return {"number": value, "unit": shown, "text": typed_text(cell, timezone) if typed
                else _said_text(cell.get("text"), value, shown, timezone)}
    return {"number": None, "unit": None, "text": typed_text(cell, timezone)}


def _table_measure(env: ComposeEnv, draft: dict[str, Any], result: Result, table: dict[str, Any],
                   checks: list[str]) -> MeasureRef | None:
    """The measure bound to the column a table was ordered by; a draft naming another measure ranks something else."""
    refs = [one.get("measure_ref") for one in result.summary.get("sources") or []
            if isinstance(one, dict) and one.get("column") == table["column"]]
    named = draft.get("measure_ref")
    if named and named not in refs:
        raise Failed("R-ORDER", "malformed_request", f"{result.ref} is ordered by {table['column']} "
                     f"({table['name']}), not by {named}; draft the ranking without measure_ref or read the table "
                     "ordered by that column")
    if not refs:
        checks.append(f"R-DERIVED: {table['column']} ({table['name']}) was computed by code from the table's columns")
        return None
    return measure_of(env, named or refs[0], result, checks)


def _ranked_names(env: ComposeEnv, rows: list[dict[str, Any]], ranked: list[dict[str, Any]]) -> list[str]:
    """Names of the ranked rows, each told apart from every row of the read wearing its name, not only from the
    rows shown (base.rows_told_apart)."""
    wanted = {id(row) for row in ranked}
    shown = [index for index, row in enumerate(rows) if id(row) in wanted]
    told = {id(row): label for row, label in zip(rows, rows_told_apart(env, rows, shown))}
    return [told.get(id(row)) or str(row.get("name") or row.get("label") or "unnamed") for row in ranked]


def _value_columns(result: Result) -> list[str]:
    """The columns of a table that hold values: what NG gave (column_N, capacity roles, NG's own columns), then
    what code computed (derived_N)."""
    summary = result.summary if isinstance(result.summary, dict) else {}
    given = [key for key in (summary.get("columns") or {}) if isinstance(key, str)]
    given += [str(one.get("column")) for one in summary.get("sources") or []
              if isinstance(one, dict) and one.get("column") and one.get("column") not in given]
    computed = summary.get("computed") if isinstance(summary.get("computed"), dict) else {}
    return list(dict.fromkeys(given + [key for key in computed if isinstance(key, str)]))


def _column_words(result: Result, column: str) -> str:
    """A column as the table heads it, or as code named what it computed."""
    computed = (result.summary.get("computed") or {}) if isinstance(result.summary, dict) else {}
    said = computed.get(column) if isinstance(computed, dict) else None
    if isinstance(said, dict) and said.get("label"):
        return str(said["label"])
    held = next((one for one in result.columns if one.key == column), None)
    return held.label if held is not None else column


def _table_column(draft: dict[str, Any], result: Result, checks: list[str]) -> str:
    """R-MEASURE for a value over a table: the column the draft names, else the column of the measure it names,
    else the one computed column a chain of computed columns ends in, else the table's only column. Anything else
    is a choice the draft has to make."""
    summary = result.summary if isinstance(result.summary, dict) else {}
    columns = _value_columns(result)
    computed = summary.get("computed") if isinstance(summary.get("computed"), dict) else {}
    said = ", ".join(f"{key} ({_column_words(result, key)})" for key in columns)
    named = draft.get("column")
    if isinstance(named, str) and named.strip():
        named = named.strip()
        if named not in columns:
            # a column a computed value is said with (the usual level beside the verdict) is said by that value
            within = [key for key, spec in computed.items() if isinstance(spec, dict) and any(
                isinstance(one, dict) and one.get("column") == named for one in spec.get("inputs") or [])]
            # the value it is said first with (the quietest hour for its lowest average), else the one said by default
            first = [key for key in within if (computed[key].get("inputs") or [{}])[0].get("column") == named]
            chosen = next(iter(first), next((key for key in within if computed[key].get("default")),
                                            within[0] if within else None))
            if chosen is None:
                raise Failed("R-MEASURE", "malformed_request", f"{result.ref} has no column {named}; its columns "
                                                               f"are {said}")
            checks.append(f"R-MEASURE: {named} of {result.ref} is said with {chosen}, which is computed of it")
            return chosen
        checks.append(f"R-MEASURE: column {named} of {result.ref}, as the draft names it")
        return named
    measure_ref = draft.get("measure_ref")
    if measure_ref:
        held = [str(one.get("column")) for one in summary.get("sources") or []
                if isinstance(one, dict) and one.get("measure_ref") == measure_ref]
        if not held:
            raise Failed("R-MEASURE", "malformed_request", f"{result.ref} holds no column of {measure_ref}; its "
                                                           f"columns are {said}")
        checks.append(f"R-MEASURE: column {held[0]} of {result.ref} is the column of {measure_ref}")
        return held[0]
    if computed:
        used = {str(one.get("column")) for spec in computed.values() if isinstance(spec, dict)
                for one in spec.get("inputs") or [] if isinstance(one, dict) and one.get("column")}
        ends = [key for key in computed if key not in used]
        defaults = [key for key in computed if isinstance(computed[key], dict) and computed[key].get("default")]
        # a computed column no other one takes, and the column a series analysis is said by: one of them is said
        # when the draft names none; with both a computation and a series, the draft has to choose
        chosen = [key for key in ends if str(key).startswith("derived_")] + defaults
        if not defaults and len(ends) == 1:
            chosen = ends
        if len(chosen) == 1:
            end = chosen[0]
            checks.append(f"R-MEASURE: {end} is the computed column of {result.ref} said when no column is named")
            return end
    elif len(columns) == 1:
        checks.append(f"R-MEASURE: {columns[0]} is the only column of {result.ref}")
        return columns[0]
    raise Failed("R-MEASURE", "malformed_request", f"{result.ref} holds several columns ({said}); name the one the "
                                                   "value is about in the draft's column")


def _metric_column(result: Result, column: str, seen: frozenset[str] = frozenset()) -> bool:
    """True when a column is a metric over the table's window, or is computed of one."""
    summary = result.summary if isinstance(result.summary, dict) else {}
    if (result.tool == "read_capacity_table" and not str(column).startswith("derived_")) or str(column).startswith(
            "series_"):
        return True  # a capacity role, or a column computed from a metric's samples over the window
    computed = summary.get("computed") if isinstance(summary.get("computed"), dict) else {}
    spec = computed.get(column)
    if isinstance(spec, dict):
        inputs = [str(one["column"]) for one in spec.get("inputs") or [] if isinstance(one, dict) and one.get("column")]
        return any(_metric_column(result, one, seen | {column}) for one in inputs if one not in seen)
    return any(one.get("kind") == "metric" for one in summary.get("sources") or []
               if isinstance(one, dict) and one.get("column") == column)


def _plain_column_name(env: ComposeEnv, result: Result, words: str, measure_ref: str | None) -> str:
    """A plain column by its measure's own name (NG's labels may hold commas: 'Read, hot region'), else its heading
    without the statistic and window the table added to it."""
    if measure_ref:
        try:
            return measure_name(env.store.get_measure_ref(env.ctx, measure_ref))
        except Refusal:
            pass
    for tail in ([f", {result.values_mode}, {result.window.label}"] if result.window is not None else []) + [
            " (current configuration)"]:
        if words.endswith(tail):
            return words[:-len(tail)]
    return words


def _inputs_measured(result: Result, column: str, seen: frozenset[str] = frozenset()) -> list[str]:
    """The measure refs a computed column was computed of, through the computed columns it takes."""
    summary = result.summary if isinstance(result.summary, dict) else {}
    computed = summary.get("computed") if isinstance(summary.get("computed"), dict) else {}
    spec = computed.get(column)
    if not isinstance(spec, dict):
        return [str(one["measure_ref"]) for one in summary.get("sources") or []
                if isinstance(one, dict) and one.get("column") == column and one.get("measure_ref")]
    refs: list[str] = []
    for one in spec.get("inputs") or []:
        if isinstance(one, dict) and one.get("column") and one["column"] not in seen:
            refs += _inputs_measured(result, str(one["column"]), seen | {column})
    return list(dict.fromkeys(refs))


def _ratio_said(entry: dict[str, Any], unit: str | None) -> dict[str, Any]:
    """A ratio said as 'x : 1' rather than with the word ratio as its unit."""
    if unit == "ratio" and is_number(entry.get("number")):
        return {"number": entry["number"], "unit": None, "text": f"{spoken(entry['number'])} : 1"}
    return entry


def _table_value(env: ComposeEnv, run: Attempt, draft: dict[str, Any], obj: ObjectRef, result: Result,
                 data: Any) -> Part:
    """One cell of a table for one object (read_table, read_capacity_table): a column NG gave, or one code computed
    from the row's own columns, said with what it was computed of and the values it took (R-DERIVED). The draft
    names the row and the column, never the number."""
    checks = run.checks
    rows = rows_of(data, "rows")
    selector = draft.get("row") if isinstance(draft.get("row"), dict) else {}
    _index, row = row_for(result, rows, obj, {"position": selector["position"]}
                          if isinstance(selector.get("position"), int) else {}, checks)
    column = _table_column(draft, result, checks)
    summary = result.summary if isinstance(result.summary, dict) else {}
    computed = (summary.get("computed") or {}).get(column) if isinstance(summary.get("computed"), dict) else None
    words = _column_words(result, column)
    entry = _table_entry(row, column, env.timezone)
    if entry is None or (computed is not None and not computed.get("text") and not is_number(entry.get("number"))):
        why = str(row.get(f"{column}_evidence") or "NG returned no value")
        empty = [str(one.get("name") or one["column"]) for one in (computed or {}).get("inputs") or []
                 if isinstance(one, dict) and one.get("column") and _table_entry(row, str(one["column"]),
                                                                                 env.timezone) is None]
        if empty:
            why = f"{listed_names(empty)} {'has' if len(empty) == 1 else 'have'} no value, so nothing was computed"
        raise Failed("R-PRESENT", "malformed_request", f"{result.ref} holds no value of {column} for {obj.name}: "
                                                       f"{why}", missing=f"{words} has no value for {obj.name}: "
                                                                         f"{why[:1].lower()}{why[1:]}")
    metric = _metric_column(result, column)
    window = window_of(result, checks) if metric else None
    series = computed.get("series") if isinstance(computed, dict) and isinstance(computed.get("series"), dict) else {}
    if isinstance(series.get("window"), dict) and window is not None:
        # the samples of a series analysis may span other days than the table's period ('now' names none)
        window = series["window"]
        checks.append(f"R-WINDOW: {column} is computed from the samples of {window.get('label')}")
    measure_ref, unit_key, ng_key, at = None, None, None, None
    if computed is not None:
        unit = computed.get("unit") if isinstance(computed.get("unit"), str) else None
        value = _ratio_said(entry, unit) if not computed.get("text") else {"number": None, "unit": None,
                                                                            "text": entry["text"]}
        taken = []
        for one in computed.get("inputs") or []:
            if isinstance(one, dict) and one.get("column"):
                cell = _table_entry(row, str(one["column"]), env.timezone)
                if cell is not None:
                    taken.append(f"{one.get('name') or _column_words(result, str(one['column']))} {cell['text']}")
        checks.append(f"R-DERIVED: {column} ({words}) computed by code from the row of {obj.name} in {result.ref}"
                      + (f": {', '.join(taken)}" if taken else ""))
        # every input is said: what a value was computed of is part of it, never 'and 3 more'
        how = (f" Computed by code from {', '.join(taken[:-1])} and {taken[-1]}." if len(taken) > 1
               else f" Computed by code from {taken[0]}." if taken else "")
        if isinstance(window, dict) and window.get("label") and isinstance(series.get("window"), dict):
            # the window the samples were read in is said once, after the name, never also inside it
            words = words.replace(f" over {window['label']}", "")
        if metric and any(not _metric_column(result, str(one.get("column"))) for one in computed.get("inputs") or []
                          if isinstance(one, dict) and one.get("column")):
            how += " The configuration value is as read now."
        name = words[:1].upper() + words[1:]
    else:
        value = entry
        source = next((one for one in summary.get("sources") or [] if isinstance(one, dict)
                       and one.get("column") == column and one.get("platform") == row.get("platform")
                       and one.get("measure_ref")), None)
        measure_ref = source.get("measure_ref") if source else None
        unit_key = source.get("unit") if source else None
        ng_key = source.get("key") if source else None
        statistic = MODE_WORDS.get(str(result.values_mode or ""), "") if metric else ""
        plain = _plain_column_name(env, result, words, measure_ref)
        name = f"{statistic.capitalize()} {plain}" if statistic else plain
        how = "" if metric else " This is its current configuration."
        if metric and result.values_mode == "last":
            at = epoch_ms(row.get(f"{column}_time"))
            if row.get(f"{column}_status") == "sample_time_unknown":
                how += " NG did not confirm when this sample was taken."
        checks.append(f"R-PRESENT: {column} of the row of {obj.name} in {result.ref}")
    subject = _shown_name(env, result, obj)
    count = one_of(env, obj)
    zone = (window or {}).get("timezone") or env.timezone
    text = value_sentence(measure=name, subject=subject, window=window, mode=None, value=value["text"],
                          one_of=count) + how
    if at is not None:
        text = text[:-len(how)] if how and text.endswith(how) else text
        text = text.rstrip(".") + f" (sample of {moment(at, zone)})." + how
    short = value_sentence(measure=name, subject=subject, window=None, mode=None, value=value["text"],
                           one_of=count, timezone=env.timezone) + how
    claim = new_claim(env, "value", text=text, rule=" ".join(VALUE_RULES), checks=checks, failed=[], passed=True,
                      object_refs=[obj.ref], selection_ref=(draft.get("subject") or {}).get("selection_ref"),
                      count_found=obj.candidates_found, result_refs=[result.ref], tool=result.tool, rows_used=1,
                      reloaded=result.reloaded_from is not None, derived=None, measure_ref=measure_ref,
                      window=window, values_mode=result.values_mode if metric else None)
    shown = {"number": value.get("number"), "unit": value.get("unit"), "text": value["text"]}
    claim.update({"value": shown, "at": at})
    badges = result_badges(result, window, objects=1, env=env)
    if metric and result.values_mode == "last" and computed is None:
        badges += _freshness_badges(env, result, at)
    config = {"subject": told_label(env, obj, subject),
              "measure": computed_label(name, ref=measure_ref, key=ng_key, unit=value.get("unit"), unit_key=unit_key),
              "window": window_label(window), "value": shown, "at": at, "delta": None, "status": None,
              "status_palette": None}
    return Part(claim=claim, block="value", config=config, title=name, badges=badges, covers=[obj.ref],
                carries=(subject, name, window["label"] if window else "as read now", [obj.ref]), short=short,
                said_above=bool(how),
                computed_of=tuple(_inputs_measured(result, column)) if computed is not None else ())


def ranking_draft(draft: dict[str, Any], env: ComposeEnv, composed: Composed) -> None:
    attempt(env, composed, draft, lambda run: _ranking(draft, env, run))


#: How a statistic over each parent's children is said before the measure.
RELATED_STATISTIC = {"sum": "total", "avg": "average", "max": "highest", "min": "lowest"}
RELATED_RULES = ("R-SOURCE", "R-COMPLETE-OR-NARROWED", "R-PRESENT", "R-DERIVED")
#: The most parents a per-parent sentence names; the table holds the rest.
RELATED_SAID = 5
#: The statistics whose figure over no child at all is 0.
RELATED_ZERO = ("count", "count_where", "sum")


def related(result: Result) -> bool:
    """A result holding one figure per parent over its children."""
    summary = result.summary if isinstance(result.summary, dict) else {}
    return result.tool == "aggregate_related" and isinstance(summary.get("related"), dict)


def _related_nouns(env: ComposeEnv, related: dict[str, Any]) -> tuple[str, str, str, str]:
    """The parents and the children as NG labels their kinds: singular and plural of each."""
    kinds = [one for one in related["parents"].get("kinds") or [] if isinstance(one, dict)]
    parent = ("object", "objects")
    if len({one.get("kind") for one in kinds}) == 1:
        one = kinds[0]
        parent = kind_nouns(one.get("label") or env.names.kind_label(one.get("platform"), one.get("kind")),
                            one.get("kind"))
    children = related["children"]
    platforms = children.get("platforms") or []
    label = children.get("label") or (env.names.kind_label(platforms[0], children["kind"])
                                      if len(platforms) == 1 else None)
    child = kind_nouns(label, children["kind"])
    return parent[0], parent[1], child[0], child[1]


def _related_what(related: dict[str, Any], nouns: tuple[str, str, str, str]) -> str:
    """What each parent's figure is, in words: 'number of LPARs per Server', 'total vCPU of the VMs of each ESXi'."""
    parent, _parents, child, children = nouns
    statistic = related["statistic"]
    by = (related.get("conditions") or {}).get("by")
    which = f'{children} matching "{by}"' if by else children
    if statistic in ("count", "count_where"):
        what = f"number of {which} per {parent}"
    elif related.get("preset") == "minus_largest_child":
        what = f"total {related['measure']['label']} of the {which} of each {parent} without its largest {child}"
    else:
        what = f"{RELATED_STATISTIC[statistic]} {related['measure']['label']} of the {which} of each {parent}"
    ratio = related.get("ratio_to")
    if isinstance(ratio, dict):
        what += (f", against {ratio['label']} of the {parent}" if "ref" in ratio
                 else f", as a ratio to {said_number(ratio['number'])}")
    return what


def _related_entry(row: dict[str, Any], related: dict[str, Any], nouns: tuple[str, str, str, str]) -> str:
    """One parent as the sentence names it: its value with what it was computed from, then its ratio."""
    _parent, _parents, child, children = nouns
    value = row.get("value") if isinstance(row.get("value"), dict) else None
    if row.get("not_read"):
        return f"{row.get('name')} no figure (NG did not give its {children})"
    if row.get("not_known"):
        return f"{row.get('name')} no figure (not known from NG's maps)"
    hidden = int(row.get("hidden") or 0)
    unseen = f"{hidden} {child if hidden == 1 else children} not visible to you"
    if value is None and not row.get("children"):
        return f"{row.get('name')} no {child}" + (f" ({unseen})" if hidden else "")
    said = f"{row.get('name')} {_cell_said(value) if value else 'no value'}"
    beside = []
    if related.get("preset") == "minus_largest_child" and isinstance(row.get("total"), dict):
        beside.append(f"{_cell_said(row['total'])} in all")
        if row.get("child_named") and isinstance(row.get("child_value"), dict):
            beside.append(f"largest {row['child_named']} {_cell_said(row['child_value'])}")
    elif row.get("child_named") and value:
        beside.append(str(row["child_named"]))
    if hidden:
        beside.append(unseen)
    if beside:
        said += f" ({'; '.join(beside)})"
    if isinstance(related.get("ratio_to"), dict) and value:
        parent_value = row.get("parent_value")
        ratio = row.get("ratio") if isinstance(row.get("ratio"), dict) else None
        against = f", against {parent_value['text']}" if isinstance(parent_value, dict) else ""
        said += f"{against}: ratio {ratio['text'] if ratio else 'not computed'}"
        if isinstance(row.get("headroom"), dict):
            said += f", headroom {row['headroom']['text']}"
    return said


def _related_coverage(related: dict[str, Any], nouns: tuple[str, str, str, str]) -> list[str]:
    """What the figures rest on and what they leave out, each said as a count."""
    parent, parents, child, children = nouns
    said_parents, said_children = related["parents"], related["children"]

    def many(count: int, one: str, more: str) -> str:
        return f"{count} {one if count == 1 else more}"

    said = []
    if related["statistic"] in ("count", "count_where"):
        count = int(said_children.get("count") or 0)
        cond = related.get("conditions") if isinstance(related.get("conditions"), dict) else None
        under = (f" under the {said_parents['read']} {parent if said_parents['read'] == 1 else parents} ranked"
                 if related.get("cut_at") else "")
        said.append(f"{cond['passed']} of the {count} {children}{under} match." if cond else
                    f"{many(count, child, children)}{under or ' in all'}"
                    + (", each counted once." if said_children.get("shared") else "."))
    via = related.get("via") or {}
    if via.get("how") == "maps":
        labels = [str(one.get("label")) for one in via.get("maps") or [] if isinstance(one, dict)]
        said.append(f"The {children} were read from NG's {'map' if len(labels) == 1 else 'maps'} "
                    f"{listed_names(labels)}, which {'links' if len(labels) == 1 else 'link'} them to each {parent}.")
        unread = [str(one) for one in via.get("unread") or []]
        if unread:
            said.append(f"NG's {'map' if len(unread) == 1 else 'maps'} {listed_names(unread)} could not be read.")
        if via.get("undecided"):
            said.append(f"{many(int(via['undecided']), 'cell', 'cells')} on NG's maps could not be checked.")
    if said_parents.get("cut"):
        said.append(f"Only the first {said_parents['read']} of the {said_parents['asked']} {parents} were read, so "
                    "the rest are not in it.")
    if not said_parents.get("source_complete", True):
        said.append(f"The set of {parents} it was read for was not complete.")
    if said_parents.get("not_read"):
        count = said_parents["not_read"]
        said.append(f"NG did not give the {children} of {many(count, parent, parents)}, so "
                    f"{'it has' if count == 1 else 'they have'} no figure.")
    if said_parents.get("not_known"):
        count = said_parents["not_known"]
        said.append(f"Whether {many(count, parent, parents)} {'has' if count == 1 else 'have'} {children} is not "
                    f"known from NG's maps, so {'it has' if count == 1 else 'they have'} no figure.")
    if said_parents.get("without_children"):
        count = said_parents["without_children"]
        said.append(f"{many(count, parent, parents)} {'has' if count == 1 else 'have'} no {child}"
                    + (f" and {'is' if count == 1 else 'are'} listed with 0." if related["statistic"] in RELATED_ZERO
                       else f", so no {RELATED_STATISTIC[related['statistic']]} is computed for "
                            f"{'it' if count == 1 else 'them'}."))
    if said_children.get("shared"):
        count = said_children["shared"]
        said.append(f"{many(count, child, children)} {'lies' if count == 1 else 'lie'} under more than one {parent} "
                    "and " + ("is" if count == 1 else "are") + " counted under each.")
    if said_children.get("hidden"):
        count = said_children["hidden"]
        upto = "Up to " if said_children.get("hidden_at_most") else ""
        said.append(f"{upto}{many(count, child, children)} {'is' if count == 1 else 'are'} not visible to you and "
                    f"{'is' if count == 1 else 'are'} not counted.")
    cond = related.get("conditions")
    if isinstance(cond, dict) and cond.get("undecided"):
        count = cond["undecided"]
        said.append(f"{many(count, child, children)} could not be judged against the conditions and "
                    f"{'is' if count == 1 else 'are'} not counted.")
    measure = related.get("measure")
    without = sum(int(one) for one in (said_children.get("without_value") or {}).values())
    if isinstance(measure, dict) and without:
        said.append(f"{without} of the {said_children.get('counted')} {children} {'has' if without == 1 else 'have'} "
                    f"no value of {measure['label']} and {'is' if without == 1 else 'are'} left out of the figures, "
                    "never counted as 0.")
    ratio = related.get("ratio_to")
    if isinstance(ratio, dict) and sum(int(one) for one in (ratio.get("without_value") or {}).values()):
        count = sum(int(one) for one in ratio["without_value"].values())
        said.append(f"{many(count, parent, parents)} {'has' if count == 1 else 'have'} no value of {ratio['label']}, "
                    "so no ratio.")
    if related.get("preset") == "minus_largest_child":
        said.append("This is arithmetic over NG's values, not a guarantee of failover, placement or licences.")
    return said


def _cell_said(cell: dict[str, Any]) -> str:
    """A computed figure's words as the read said them, or in the unit the person asked (sentences.converts)."""
    if is_number(cell.get("value")) and converts(cell.get("unit")):
        return spoken(cell["value"], cell.get("unit"))
    return cell["text"]


def _value_text(cell: dict[str, Any]) -> dict[str, Any]:
    return {"number": cell.get("value"), "unit": cell.get("unit"), "text": _cell_said(cell)}


def related_part(draft: dict[str, Any], env: ComposeEnv, run: Attempt, result: Result, data: Any,
                 kind: str) -> Part:
    """One figure per parent as a table; the sentence names parents, children, statistic, window and coverage."""
    checks = run.checks
    related = result.summary["related"]
    rows = rows_of(data)
    if len(rows) != result.summary.get("count"):
        raise Failed("R-COMPLETE", "malformed_request", f"{result.ref} does not hold the parents it counted")
    if kind == "count" and result.narrowed is not None:
        raise Failed("R-COMPLETE", "malformed_request", f"{result.ref} is a ranking; its rows are its limit, not a "
                     f'count, so draft {{"kind": "ranking", "result_refs": ["{result.ref}"]}} instead')
    if not rows and kind == "count" and result.empty is not None:
        checks.append(f"R-SOURCE: {result.ref} from aggregate_related read no parent")
        claim = new_claim(env, "count", text=result.empty.statement, rule="R-SOURCE", checks=checks, failed=[],
                          passed=True, result_refs=[result.ref], tool=result.tool, rows_used=0,
                          reloaded=result.reloaded_from is not None)
        claim.update({"count": 0, "counted": "objects", "count_only": False, "complete": bool(result.complete)})
        return Part(claim=claim, block="text", merge=("text",))
    nouns = _related_nouns(env, related)
    parent, parents, _child, children = nouns
    what = _related_what(related, nouns)
    ranked = [row for row in rows if isinstance(row.get("figure"), dict)]
    checks.append(f"R-SOURCE: {result.ref} from aggregate_related, {len(rows)} {parents} with their {children}")
    checks.append(f"R-DERIVED: each figure computed by code over the {children} NG relates to each {parent}")
    shown_n = min(len(rows), int(draft.get("top_n") or RELATED_SAID))
    entries = [_related_entry(row, related, nouns) for row in rows[:shown_n]]
    more = len(rows) - shown_n
    direction = related.get("direction") or "desc"
    end = "highest" if direction == "desc" else "lowest"
    order_label = str(related.get("order") or f"{end} first")
    cut = (f" (top {len(rows)} of {result.narrowed.asked}, {order_label})" if result.narrowed is not None else "")
    text = (f"{what[:1].upper()}{what[1:]}{cut}: {'; '.join(entries)}"
            + (f"; {more} more in the table" if more else "") + ".")
    if len(ranked) > 1:
        best = ranked[0]["figure"]["value"]
        top = [str(row.get("name")) for row in ranked if row["figure"]["value"] == best]
        named = (f"{', '.join(top[:-1])} and {top[-1]}" if len(top) <= RELATED_SAID else listed_names(top))
        text += (f" The {end} is {top[0]}." if len(top) == 1 else
                 f" {named} share the {end}, {_cell_said(ranked[0]['figure'])} each.")
    tie = _tie_at_cut(data, [{"value": _value_text(row["figure"])} for row in ranked], (parent, parents), checks)
    if tie is not None:
        text += f" {tie[1]}"
    coverage = _related_coverage(related, nouns)
    if coverage:
        text += " " + " ".join(coverage)
    checks.append(f"R-PRESENT: {len(ranked)} of {len(rows)} {parents} have a figure")
    complete = bool(result.complete)
    checks.append("R-COMPLETE-OR-NARROWED: " + ("every parent asked was read whole" if complete else
                                               "what was not read is said in the sentence"))
    window = window_of(result, checks, required=False)
    selection = selection_of(env, result)
    refs = [str(row["object_ref"]) for row in rows if is_ref(row.get("object_ref"), "o")]
    measure_ref = (related.get("measure") or {}).get("ref")
    common = dict(text=text, rule=" ".join(RELATED_RULES), checks=checks, failed=[], passed=True,
                  object_refs=refs[:shown_n], selection_ref=selection.ref if selection else None,
                  result_refs=[result.ref], tool=result.tool, rows_used=len(rows),
                  reloaded=result.reloaded_from is not None, measure_ref=measure_ref, window=window,
                  values_mode=result.values_mode)
    order = {"by": "figure", "direction": direction, "label": order_label}
    if kind == "ranking":
        if not ranked:
            raise Failed("R-PRESENT", "malformed_request", f"{result.ref} holds no parent with a figure")
        top_rows = ranked[:shown_n]
        labels = _ranked_names(env, rows, top_rows)
        claim = new_claim(env, "ranking", **common)
        claim.update({"order": order, "of_total": int(related["parents"]["read"]),
                      "narrowed": result.narrowed.model_dump(mode="json") if result.narrowed is not None else None,
                      "top": [{"position": index, "object_ref": row.get("object_ref")
                               if is_ref(row.get("object_ref"), "o") else None, "label": label,
                               "value": _value_text(row["figure"])}
                              for index, (row, label) in enumerate(zip(top_rows, labels), start=1)]})
        if tie is not None:
            claim["ties"] = tie[0]
    else:
        claim = new_claim(env, "count", **common)
        claim.update({"count": len(rows), "counted": "objects", "count_only": False, "complete": complete})
    columns = columns_of(result, rows)
    inline = rows[:INLINE_ROWS]
    config = {"columns": columns, "rows_inline": told_parent_cells(env, rows, inline, columns, cells(
                  inline, columns, timezone=env.timezone, id_key=id_key_of(result))),
              "data_ref": data_ref(result, len(rows)), "total_rows": len(rows), "order": order["label"],
              "status_palette": None, "collapsed": False, "window": window_label(window)}
    title = f"{what[:1].upper()}{what[1:]}"
    return Part(claim=claim, block="table", config=config, title=title,
                badges=result_badges(result, window, selection=selection, env=env), covers=refs[:shown_n],
                carries=(parents, what, window["label"] if window else "", [selection.ref] if selection else []),
                said_above=True)


def _answered_total(result: Result, data: Any, rows: list[dict[str, Any]]) -> int:
    """Total the ranked result answered (NG's own count, else the row count) when it names no narrowing - never
    the size of a set it was only read for."""
    held = data.get("count") if isinstance(data, dict) else None
    if is_number(held) and held >= len(rows):
        return int(held)
    summary = result.summary if isinstance(result.summary, dict) else {}
    if is_number(summary.get("count")) and summary["count"] >= len(rows):
        return int(summary["count"])
    return len(rows)


def _filter_said(env: ComposeEnv, result: Result, data: Any) -> str | None:
    """The threshold a metric read kept its rows by ('average CPU usage above 35 %'), in the words a none passed
    answer says it, else as the read said it; None for a read without one."""
    said = result.summary.get("filter") if result.tool == "read_metrics" and isinstance(result.summary, dict) else None
    if not isinstance(said, str) or not said.strip():
        return None
    from .facts import _filter_words  # facts imports this module

    return (_filter_words(env, result, data)
            or said.removeprefix("filter: ").split("; the values shown are")[0].strip() or None)


def _ranking(draft: dict[str, Any], env: ComposeEnv, run: Attempt) -> Part:
    checks = run.checks
    result, data = draft_source(env, draft, "ranking", checks)
    selection_hint(env, draft, result, checks)
    if related(result):
        return related_part(draft, env, run, result, data, "ranking")
    measure = None
    table = table_order(result)
    if table is not None:
        measure = _table_measure(env, draft, result, table, checks)
    elif draft.get("measure_ref"):
        measure = measure_of(env, draft["measure_ref"], result, checks)
    elif result.subject.measure_refs:
        try:
            measure = env.store.get_measure_ref(env.ctx, result.subject.measure_refs[0])
        except Exception:  # a measure the thread no longer holds is only not named
            measure = None
    order = order_of(env, result, measure)
    checks.append(f"R-ORDER: {order['label']}")
    if not result.complete and result.narrowed is None:
        raise Failed("R-COMPLETE-OR-NARROWED", "malformed_request", f"{result.ref} did not read the whole set and "
                                                                    "says nothing of what it left out")
    rows = rows_of(data, "rows") or rows_of(data)
    if already_shown_whole(env, result, len(rows)):
        # "show more" over a ranking the person already has whole: nothing is drawn again
        return all_shown_part(env, result, len(rows))
    if result.tool == FORECAST_TOOL:
        return _forecast_ranking(draft, env, checks, result, data, order, rows)
    unit = printed_unit(None, measure) if measure else None
    # a table stores the rows it ranked first, then the ones it had no value to rank by
    placed = rows[:int(table["ranked"])] if table is not None and is_number(table.get("ranked")) else rows
    by_change = (data.get("ranked_by_change") if table is None and isinstance(data, dict)
                 and order["by"] in CHANGE_WORDS else None)
    if table is None and order["by"] in CHANGE_WORDS and not isinstance(by_change, dict):
        raise Failed("R-ORDER", "malformed_request", f"{result.ref} was ranked by {order['by']} but holds no change "
                                                     "computed over both periods")
    ranked = [(row, value) for row in placed
              if (value := (_table_entry(row, table["column"], env.timezone) if table
                            else _change_entry(row, order["by"], unit) if by_change is not None
                            else _entry_value(row, unit, env.timezone))) is not None]
    if len(ranked) < len(rows):
        checks.append(f"R-PRESENT: {len(rows) - len(ranked)} row(s) without a value are not ranked")
    top_n = draft.get("top_n") or len(ranked)
    valued = len(ranked)
    ranked = ranked[:top_n]
    if not ranked and by_change is not None:
        raise Failed("R-PRESENT", "malformed_request", f"{result.ref} holds no object with a change to rank",
                     missing=_nothing_to_rank(by_change))
    if not ranked:
        raise Failed("R-PRESENT", "malformed_request", f"{result.ref} holds no ranked row with a value")
    labels = _ranked_names(env, rows, [row for row, _value in ranked])
    top = [{"position": index, "object_ref": row.get("object_ref") if is_ref(row.get("object_ref"), "o") else None,
            "label": label, "value": value}
           for index, ((row, value), label) in enumerate(zip(ranked, labels), start=1)]
    window = window_of(result, checks, required=False) if table is None or table.get("metric") else None
    selection = selection_of(env, result)
    narrowed = result.narrowed.model_dump(mode="json") if result.narrowed is not None else None
    # "of how many": the set narrowed, else what the result answered - never a set it was merely read for
    of_total = narrowed["asked"] if narrowed else _answered_total(result, data, rows)
    passed = (judged_of(result.summary) or {}).get("passed") if table is not None else None
    if table is not None:
        # a table ranks every row it kept: what passed its filter, else each of its members
        of_total = passed if passed is not None else result.summary.get("count")
    # a metric read with a threshold ranks only what passed it: the threshold goes with the noun, the count with "of"
    filtered = _filter_said(env, result, data) if table is None else None
    if filtered is not None:
        passed = (judged_of(result.summary) or {}).get("passed")
        of_total = passed if passed is not None else of_total
    checks.append(f"R-COMPLETE-OR-NARROWED: of {of_total}, "
                  + ("what passed the table's filter" if passed is not None and table is not None else
                     "what passed the read's filter" if passed is not None else
                     "the members of the table" if table is not None else
                     "the set the ranking narrowed" if narrowed else f"what {result.ref} answered"))
    kinds = {(row.get("platform"), str(row.get("kind"))) for row, _value in ranked if row.get("kind")}
    kind = label = None
    if len({kind for _platform, kind in kinds}) == 1:
        _platform, kind = next(iter(kinds))
        label = row_label(ranked[0][0], "kind", env.names, env.store.list_object_refs(env.ctx))
        singular, noun = kind_nouns(label, kind)
    else:
        noun = "events" if result.tool == "alert_events" else "objects"
        singular = noun[:-1]
    # a read that ranks by a quantity of its own (health_history) names it in its summary
    own = result.summary.get("ranked_by") if isinstance(result.summary, dict) else None
    name = table["name"] if table else measure_name(measure) if measure else own if isinstance(own, str) and own else (
        "time" if order["by"] == "time" else "value")
    # a table ranks only the rows its source set and its filter kept: those words go with the noun
    kept_by = result.summary.get("kept_by") if table else filtered
    entries = [(one["position"], one["label"], one["value"]["text"]) for one in top]
    single, every_noun = _set_nouns(env, result, kind, label, (singular, noun))
    if by_change is not None:
        checks.append(f"R-ORDER: ranked in code by {order['by']} over every object with a value in both periods "
                      f"({by_change.get('ranked')}), cut after")
        text = _change_ranking_text(entries, (singular, noun), name, order,
                                    {**by_change, "values": result.values_mode}, int(of_total), unit)
        name = f"{CHANGE_WORDS[order['by']]} of {name}"
    else:
        # the shown rows' noun is not what the total counts when another platform labels the kind otherwise
        text = ranking_sentence(entries=entries,
                                noun=f'{noun} matching "{kept_by}"' if isinstance(kept_by, str) else noun,
                                measure=name, order=order["label"], window=window, of_total=of_total,
                                of_noun=every_noun if every_noun != noun else None)
    without = int(table.get("without_value") or 0) if table else 0
    if without:
        checks.append(f"R-PRESENT: {without} of the {of_total} rows the table kept have no value of {table['column']}")
        text += (f" {without} of the {of_total} had no value for {name}, so "
                 f"{'it is' if without == 1 else 'they are'} not ranked.")
    claim = new_claim(env, "ranking", text=text, rule=" ".join(RANKING_RULES), checks=checks, failed=[],
                      passed=True, object_refs=[one["object_ref"] for one in top if one["object_ref"]],
                      selection_ref=selection.ref if selection else None, result_refs=[result.ref],
                      tool=result.tool, rows_used=len(top), reloaded=result.reloaded_from is not None,
                      measure_ref=measure.ref if measure else None, window=window, values_mode=result.values_mode)
    claim.update({"order": order, "top": top, "of_total": int(of_total), "narrowed": narrowed})
    tie = _tie_at_cut(data, top, (singular, noun), checks)
    # one number in every place (never its rounded words: 150.2 and 149.9 ms both read "150 ms"), ranked by value
    one_value = (by_change is None and order["by"] != "time" and len(top) > 1
                 and len({one["value"].get("number") for one in top} - {None}) == 1
                 and all(one["value"].get("number") is not None for one in top))
    counted = every_noun + (f' matching "{one_line(kept_by)}"' if isinstance(kept_by, str) else "")
    when = f", {window_phrase(window)}" if window else ""
    no_ranking = False
    if tie is not None:
        claim["ties"] = tie[0]
        if one_value:
            # every place shown and more past the cut hold one value: no object ranks above another, so the
            # answer never reads as a top list (182 VMs with 0 snapshots shown as "the top 10")
            many = (f"at least {len(top) + tie[0]['count']}" if tie[0]["at_least"]
                    else str(len(top) + tie[0]["count"]))
            claim["text"] = text = (f"No {single} ranks above another by {name}{when}: {many} of the {of_total} "
                                    f"{counted} have the same {top[0]['value']['text']}, so there is no top "
                                    f"{len(top)}.")
            checks.append("R-ORDER: every place shown and the rows past the cut hold one value; said as no ranking")
            no_ranking = True
    elif one_value and len(top) == valued == int(of_total):
        # the whole set shown holds one value: no ranking either (5 Oct: "Top 8 Devices by health problems begun"
        # with 0 changes each)
        every = "both" if len(top) == 2 else f"all {len(top)}"
        claim["text"] = text = (f"No {single} ranks above another by {name}{when}: {every} {counted} have the same "
                                f"{top[0]['value']['text']}.")
        checks.append("R-ORDER: every place of the whole set holds one value; said as no ranking")
        no_ranking = True
    columns = columns_of(result, rows)
    shown_rows = rows[:min(len(top), INLINE_ROWS)]
    config = {"columns": columns, "rows_inline": told_parent_cells(env, rows, shown_rows, columns, cells(
                  shown_rows, columns, timezone=env.timezone, id_key=id_key_of(result))),
              "data_ref": data_ref(result, len(rows)), "total_rows": len(rows), "order": order["label"],
              "status_palette": "alerts" if result.tool == "alert_events" else None, "collapsed": False,
              "window": window_label(window)}
    title = _ranking_title(env, result, rows, len(top), int(of_total), name,
                           kept_by=kept_by if isinstance(kept_by, str) else None, no_ranking=no_ranking)
    shown = [one["object_ref"] for one in top if one["object_ref"]]
    cut = len(top) < valued or (selection is not None and len(top) < len(selection.item_ids))
    # a follow-up 'those' means the rows shown, not the whole ranked set behind them
    held = shown if cut and len(shown) == len(top) else [selection.ref] if selection else []
    badges = result_badges(result, window, selection=selection, env=env)
    if tie is not None:
        badges.append({"kind": "note", "text": tie[1]})
    return Part(claim=claim, block="table", config=config, title=title, badges=badges,
                covers=shown,
                carries=(f"top {len(top)} {noun}", name, window["label"] if window else "",
                         held + ([measure.ref] if measure else [])))


#: The tool whose rows are NG's capacity forecast, ranked by the days until one level.
FORECAST_TOOL = "capacity_forecast"


def forecast_said(value: Any) -> tuple[float | None, str | None]:
    """Days until a level as NG gives them and how they are said; nothing when NG gives no forecast."""
    from ..tools.state import forecast_days  # the tools load with the registry, not with the composer
    days, beyond = forecast_days(value)
    if days is not None:
        return days, f"{spoken(days)} day{'' if days == 1 else 's'}"
    return None, (f"more than {beyond} days" if beyond is not None else None)


def no_forecast_for(blind: list[dict[str, Any]]) -> str:
    """'NG gives no capacity forecast for VMware Datastores: none of the 19 it read has a capacity value.'"""
    said = [str(one.get("said")) for one in blind]
    kinds = said[0] if len(said) == 1 else f"{', '.join(said[:-1])} and {said[-1]}"
    read = sum(int(one.get("objects") or 0) for one in blind)
    found = "the one it read has no capacity value" if read == 1 else f"none of the {read} it read has a capacity value"
    return f"NG gives no capacity forecast for {kinds}: {found}."


def _forecast_nouns(env: ComposeEnv, ranked_by: dict[str, Any]) -> tuple[str, str]:
    """How the ranking counts what the forecast read held: by the one kind the result says it read."""
    kind = ranked_by.get("kind")
    if not isinstance(kind, str) or not kind:
        return "object", "objects"
    held = env.store.list_object_refs(env.ctx)
    label = ranked_by.get("kind_label") or next((one for platform in ranked_by.get("platforms") or [None]
                                                 if (one := kind_label_of(env.names, platform, kind, held))), None)
    return kind_nouns(label, kind)


def _forecast_ranking(draft: dict[str, Any], env: ComposeEnv, checks: list[str], result: Result, data: Any,
                      order: dict[str, Any], rows: list[dict[str, Any]]) -> Part:
    """NG's capacity forecast ranked by the days until one level; rows without a forecast are counted apart."""
    from ..tools.state import OUTSIDE_FIELD  # the tools load with the registry, not with the composer
    stored, rows = rows, [row for row in rows if not row.get(OUTSIDE_FIELD)]
    summary = result.summary if isinstance(result.summary, dict) else {}
    ranked_by = summary.get("ranked") if isinstance(summary.get("ranked"), dict) else {}
    level, within, judged = ranked_by.get("level"), ranked_by.get("within_days"), ranked_by.get("with_forecast")
    if not rows and not (within is not None and judged):
        raise Failed("R-PRESENT", "malformed_request", f"{result.ref} holds no row to rank")
    valued: list[tuple[dict[str, Any], dict[str, Any]]] = []
    without: list[dict[str, Any]] = []
    for row in rows:
        days, said = forecast_said(row.get(order["by"]))
        if said is None:
            without.append(row)
        else:
            valued.append((row, {"number": days, "unit": "days", "text": said}))
    shown = valued[:draft.get("top_n") or len(valued)]
    labels = _ranked_names(env, rows, [row for row, _value in shown])
    top = [{"position": index, "object_ref": row.get("object_ref") if is_ref(row.get("object_ref"), "o") else None,
            "label": label, "value": value}
           for index, ((row, value), label) in enumerate(zip(shown, labels), start=1)]
    narrowed = result.narrowed.model_dump(mode="json") if result.narrowed is not None else None
    of_total = narrowed["asked"] if narrowed else len(valued)
    singular, noun = _forecast_nouns(env, ranked_by)
    measure = f"days to {level} %"
    blind = [one for one in summary.get("kinds_without_forecast") or [] if isinstance(one, dict)]
    blind_grains = {(one.get("platform"), one.get("kind")) for one in blind}
    plain = [row for row in without if (row.get("platform"), row.get("kind")) not in blind_grains]
    read_at = moment(result.freshness.read_at, env.timezone)
    predicted = f"This is NG's capacity forecast, read {read_at}: {PREDICTION_SAYS[:1].lower()}{PREDICTION_SAYS[1:]}"
    reasons = _counted_reasons(plain)
    counted = "; ".join(f"{count} because {words}" for count, words in reasons)
    why = reasons[0][1] if len(reasons) == 1 else counted
    many = len(plain) != 1
    apart = (f"{len(plain)} {noun if many else singular} {'have' if many else 'has'} no forecast and "
             f"{'are' if many else 'is'} not ranked: {why}.") if plain else None
    if top:
        parts = [ranking_sentence(entries=[(one["position"], one["label"], one["value"]["text"]) for one in top],
                                  noun=noun if len(top) != 1 else singular, measure=measure, order=order["label"],
                                  window=None, of_total=of_total)
                 + (f" Listed: those reaching {level} % within {within} days." if within is not None else ""),
                 predicted, apart]
    elif within is not None and judged:
        parts = [(f"None of the {judged} {noun} with a forecast reaches" if judged != 1 else
                  f"The one {singular} with a forecast does not reach") + f" {level} % within {within} days.",
                 predicted, apart]
    elif blind and not plain:
        parts = [no_forecast_for(blind), f"Nothing is ranked (read {read_at})."]
        blind = []
    else:
        # NG's reason goes without a count only when it stands for every row read
        parts = [f"None of the {len(rows)} {noun if len(rows) != 1 else singular} read has a forecast to {level} % "
                 f"from NG, so nothing is ranked (read {read_at})"
                 + (f": {counted if blind else why}." if plain else ".")]
    if blind:
        parts.append(no_forecast_for(blind))
    parts = [one for one in parts if one]
    text = " ".join(parts)
    checks.append(f"R-PREDICTION-FLAG: from {FORECAST_TOOL}, said as a prediction read at {read_at}")
    checks.append(f"R-COMPLETE-OR-NARROWED: of {of_total}, "
                  + ("the set the ranking narrowed" if narrowed else "the rows with a forecast at this level"))
    selection = selection_of(env, result)
    claim = new_claim(env, "ranking", text=text, rule=" ".join((*RANKING_RULES, "R-PREDICTION-FLAG")), checks=checks,
                      failed=[], passed=True, object_refs=[one["object_ref"] for one in top if one["object_ref"]],
                      selection_ref=selection.ref if selection else None, result_refs=[result.ref], tool=result.tool,
                      rows_used=len(top), reloaded=result.reloaded_from is not None, measure_ref=None, window=None,
                      values_mode=None)
    claim.update({"order": order, "top": top, "of_total": int(of_total), "narrowed": narrowed})
    badges = result_badges(result, None, selection=selection, env=env)
    if predicted in parts:
        badges.append({"kind": "note", "text": "a prediction, not a measurement"})
    tie = _tie_at_cut(_forecast_ties(data, valued, len(top)), top, (singular, noun), checks)
    if tie is not None:
        claim["ties"] = tie[0]
        badges.append({"kind": "note", "text": tie[1]})
    if not top:
        return Part(claim=claim, block="text", badges=badges, merge=("text",))
    columns = columns_of(result, rows)
    shown_rows = rows[:min(len(top), INLINE_ROWS)]
    # the held rows the read's cut leaves out after its listing are never paged in under the ranking
    listed = data.get("listed") if isinstance(data, dict) and isinstance(data.get("listed"), int) else len(stored)
    config = {"columns": columns, "rows_inline": told_parent_cells(env, rows, shown_rows, columns, cells(
                  shown_rows, columns, timezone=env.timezone, id_key=id_key_of(result))),
              "data_ref": data_ref(result, listed), "total_rows": listed, "order": order["label"],
              "status_palette": None, "collapsed": False, "window": None}
    covered = [one["object_ref"] for one in top if one["object_ref"]]
    held = covered if len(covered) == len(top) else [selection.ref] if selection else []
    return Part(claim=claim, block="table", config=config,
                title=_ranking_title(env, result, rows, len(top), int(of_total), measure), badges=badges,
                covers=covered, carries=(f"top {len(top)} {noun}", measure, "", held))


def _counted_reasons(rows: list[dict[str, Any]]) -> list[tuple[int, str]]:
    """How many rows NG gave each reason for having no forecast, the reason in words, most first."""
    counts: dict[str, int] = {}
    for row in rows:
        words = ng_reason(row.get("days_reason")) or "NG gives no reason"
        counts[words] = counts.get(words, 0) + 1
    return sorted(((count, words) for words, count in counts.items()), key=lambda one: -one[0])


def _forecast_ties(data: Any, valued: list[tuple[dict[str, Any], dict[str, Any]]], shown: int) -> dict[str, Any]:
    """Rows predicted the same days as the last place shown, past this cut or past the read's own limit."""
    if shown >= len(valued):
        return data if isinstance(data, dict) else {}
    last = valued[shown - 1][1] if shown else None
    tied = [row for row, value in valued[shown:] if value == last]
    if not tied:
        return {}
    return {"ties_beyond": {"position": shown, "count": len(tied), "at_least": False,
                            "names": [{"name": row.get("name"), "parent": row.get("parent")} for row in tied]}}


def _tie_at_cut(data: Any, top: list[dict[str, Any]], nouns: tuple[str, str],
                checks: list[str]) -> tuple[dict[str, Any], str] | None:
    """Rows past the cut that NG ranked with exactly the last shown value: said, so the last place is never read as
    that row's alone. None when the cut shown is not the one read, or nothing ties."""
    ties = data.get("ties_beyond") if isinstance(data, dict) else None
    if not isinstance(ties, dict) or not top or ties.get("position") != len(top) or not ties.get("count"):
        return None
    count, last = int(ties["count"]), top[-1]["value"]
    names = [" on ".join(part for part in (one.get("name"), one.get("parent")) if isinstance(part, str) and part)
             for one in ties.get("names") or [] if isinstance(one, dict)]
    names = [one for one in names if one]
    more = f"at least {count}" if ties.get("at_least") else str(count)
    noun = nouns[0] if count == 1 and not ties.get("at_least") else nouns[1]
    has = "has" if noun == nouns[0] else "have"
    text = (f"Place {len(top)} is shared: {more} more {noun} {has} the same {last['text']}"
            + (f" ({listed_names(names)})." if names else "."))
    checks.append(f"R-ORDER: {count} row(s) past the cut have exactly the value of place {len(top)}; said beside")
    return {"count": count, "at_least": bool(ties.get("at_least")), "value": last, "names": names}, text


def _is_container(env: ComposeEnv, parent: Any, ref: Any) -> bool:
    """True when a shared parent cell is the object a scope's container_ref names."""
    if parent is None or not is_ref(ref, "o"):
        return False
    try:
        held = env.store.get_object_ref(env.ctx, str(ref))
    except Refusal:
        return False
    if isinstance(parent, dict) and parent.get("item_id"):
        return parent["item_id"] == held.item_id
    return one_line(parent.get("text") if isinstance(parent, dict) else parent) == held.name


def _set_nouns(env: ComposeEnv, result: Result, kind: str | None, label: str | None,
               nouns: tuple[str, str]) -> tuple[str, str]:
    """The nouns a sentence counts the whole ranked set by: the shown rows' label of their kind, unless a platform the
    read covered labels that kind otherwise (5 Oct: "309 LPARs" over every platform's VMs); then objects."""
    covered = {one.platform for one in (result.coverage.platforms if result.coverage is not None else [])
               if one.status == "covered"}
    if kind and label and any((other := env.names.kind_label(platform, kind)) and other != label
                              for platform in covered):
        return "object", "objects"
    return nouns


def _ranking_title(env: ComposeEnv, result: Result, rows: list[dict[str, Any]], shown: int, of_total: int,
                   measure: str, *, kept_by: str | None = None, no_ranking: bool = False) -> str:
    """'Top 5 of 13 Dell Compellent Volumes on compellent01 by IO': what was ranked and whose, said once for every
    row (the rows leave it out), and of how many when the table does not hold them all; a ranking of only what passed
    a condition says the condition ('Top 3 VMs matching "average CPU above 35 %" by CPU')."""
    shared = shared_context(result, rows)
    covered = {one.platform for one in (result.coverage.platforms if result.coverage is not None else [])
               if one.status == "covered"}
    if of_total > shown:
        # a cut says of the whole set only what the set itself is narrowed to: the platform or the parent its shown
        # rows share is not the set's (4 Oct: "Top 10 of 182 VMware VMs" over VMware and Nutanix VMs)
        if len(covered) > 1:
            shared.pop("platform", None)
            # nor the kind label its shown rows share when another platform labels that kind otherwise (5 Oct: "Top 5
            # of 309 LPARs" over the VMs of every platform)
            kind = shared.get("kind")
            if isinstance(kind, dict) and any((label := env.names.kind_label(platform, kind.get("key")))
                                              and label != kind.get("text") for platform in covered):
                shared.pop("kind", None)
        subject = (result.recipe.args.get("subject") if result.recipe is not None else None) or {}
        scope = subject.get("scope") if isinstance(subject, dict) else None
        # nor the parent of the shown rows, unless the rows read are the whole set or it is the container the set was
        # read under (review of 5 Oct: "Top 5 of 309 VMware VMs on esx-1" read under vc-north)
        if len(rows) < of_total and not _is_container(env, shared.get("parent"), (scope or {}).get("container_ref")
                                                      if isinstance(scope, dict) else None):
            shared.pop("parent", None)
    parent = shared.get("parent")
    if isinstance(parent, dict) and isinstance(parent.get("text"), str):
        env.title_names.add(parent["text"])
    owners = owners_of(env, result)
    if result.tool == "alert_events":
        objects = table_subject(shared, noun="objects", count=2) if shared else ""
        what = " ".join(one for one in ("events", f"on {objects}" if objects else "", *owners) if one)
    else:
        # 'Top 1 of 5 pools': the noun counts the objects it is said of
        what = table_subject(shared, noun="objects", count=max(shown, of_total), owners=owners)
    of = f" of {of_total}" if of_total > shown else ""
    matching = f' matching "{one_line(kept_by)}"' if kept_by else ""
    if no_ranking:
        # one value in every place shown: never titled a top list (live 11 Oct: "Top 5 of 12 ESXis by Memory")
        return f"{shown}{of} {what}{matching} by {measure}, none ranks above another"
    return f"Top {shown}{of} {what}{matching} by {measure}"


def _folded_same(labels: list[str]) -> bool:
    return len({" ".join(one.casefold().split()) for one in labels}) < len(labels)


def delta_of(first: float, second: float, unit: str | None, *, unit_key: str | None = None) -> dict[str, Any]:
    """The change from the first side to the second, computed here."""
    diff = second - first
    direction = "up" if diff > 0 else "down" if diff < 0 else "flat"
    percent = round(diff / abs(first) * 100, 1) if first else None
    if direction == "flat":
        text = "no change"
    else:
        sign = "+" if diff > 0 else "-"
        if unit == "%":
            text = f"{sign}{spoken(abs(diff))} percentage points"
        else:
            text = f"{sign}{spoken(abs(diff), unit, unit_key=unit_key, exact=True)}"
            if percent is not None:
                text += f", {sign}{spoken(abs(percent))} %"
    return {"number": diff, "unit": unit, "percent": percent, "direction": direction, "text": text}


def comparison_draft(draft: dict[str, Any], env: ComposeEnv, composed: Composed) -> None:
    if _set_sides(env, draft):
        attempt(env, composed, draft, lambda run: _set_comparison(draft, env, run))
        return
    over = _set_over_two_windows(env, draft)
    if over is not None:
        # every object of the set in both windows is its table, as a count over that read shows it
        from .facts import count_draft
        composed.notes.append(f"a comparison naming no object over {over}, a set read in two windows, is said as "
                              "its table: each object in both windows")
        count_draft({"kind": "count", "result_refs": [over]}, env, composed)
        return
    attempt(env, composed, draft, lambda run: _comparison(draft, env, run))


def _names_an_object(draft: dict[str, Any]) -> bool:
    """True when a comparison draft names an object or a row of a side."""
    subject = draft.get("subject") or {}
    rows = [draft.get("row") or {}, draft.get("row_b") or {}]
    return bool(subject.get("object_refs") or draft.get("row_b") is not None
                or any(row.get("object_ref") or row.get("position") is not None for row in rows))


def _set_sides(env: ComposeEnv, draft: dict[str, Any]) -> bool:
    """True when a comparison naming no object compares values over whole sets of several objects: two reads holding
    one each, or one read holding its set's value in two windows."""
    refs = list(dict.fromkeys(str(ref) for ref in draft.get("result_refs") or []))
    if _names_an_object(draft) or len(refs) not in (1, 2):
        return False
    reads = [checked_read(env, ref) for ref in refs]
    if not all(isinstance(read, tuple) and holds_set_total(read[1]) for read in reads):
        return False
    if any(implied_object(env, result, data, None) is not None for result, data in reads):
        return False  # one object read with a set total is still that object
    return len(refs) == 2 or (_two_windows(reads[0][1]) and is_number(reads[0][1]["set"].get("compare_value")))


def _same_set(first: Result, data_a: Any, second: Result, data_b: Any) -> bool:
    """True when two reads were of one set: the same selection, scope or objects asked, or the same objects in their
    rows."""
    one, other = first.subject, second.subject
    if (one.selection_ref, one.scope, sorted(one.object_refs)) == (other.selection_ref, other.scope,
                                                                   sorted(other.object_refs)):
        return True  # one set asked, whatever rows each window had
    held = [sorted(str(row.get("item_id")) for row in rows_of(data)) for data in (data_a, data_b)]
    return all(held) and held[0] == held[1]


def _set_comparison(draft: dict[str, Any], env: ComposeEnv, run: Attempt) -> Part:
    """Two values over whole sets: two sets in one window, or one set in two windows."""
    checks = run.checks
    draft = {**draft, "result_refs": list(dict.fromkeys(draft["result_refs"]))}
    first, data_a = draft_source(env, draft, "comparison", checks)
    measure = measure_of(env, draft.get("measure_ref"), first, checks)
    selection_hint(env, draft, first, checks)
    reads = [(first, data_a)]
    one_set = len(draft["result_refs"]) == 1
    if not one_set:
        second, data_b = draft_source(env, draft, "comparison", checks, index=1)
        other = measure_of(env, None, second, checks)
        if other.ref != measure.ref and not (other.unit == measure.unit and (
                other.key == measure.key or (other.family and other.family == measure.family
                                             and other.label == measure.label))):
            raise Failed("R-MEASURE", "malformed_request", f"{second.ref} was read for {other.ref}, another measure "
                                                           f"than {measure.ref}",
                         missing="the two sides are of different measures")
        if _two_windows(data_a) or _two_windows(data_b):
            raise Failed("R-COMPARABLE", "malformed_request", f"{first.ref} or {second.ref} holds two windows: "
                                                              "compare two sets over one window, or one set's two "
                                                              "windows over one read",
                         missing="two sets in two periods are not one comparison")
        same_set = _same_set(first, data_a, second, data_b)
        if same_set and _same_window(first, second):
            raise Failed("R-COMPARABLE", "malformed_request", f"{first.ref} and {second.ref} are one set over one "
                                                              "window: there is nothing to compare",
                         missing="both sides are the same values")
        if not same_set and not _same_window(first, second):
            raise Failed("R-WINDOW", "malformed_request", f"{first.ref} and {second.ref} were read over different "
                                                          "windows; read both sets over the same one",
                         missing="the two sets were read over different periods")
        one_set = same_set
        reads.append((second, data_b))
    held = [data["set"] for _result, data in reads]
    labels = [_set_label(env, result, data) for result, data in reads]
    if len(reads) == 2 and not one_set and labels[0] == labels[1]:
        raise Failed("R-COMPARABLE", "malformed_request", f"{first.ref} and {reads[1][0].ref} are said the same "
                                                          f"({labels[0]}): name the object each set is under",
                     missing="the two sets cannot be told apart")
    if len(reads) == 2:
        sides = [(label, window_of(result, checks), one.get("value"), result)
                 for label, (result, _data), one in zip(labels, reads, held)]
        if one_set:
            sides.sort(key=lambda side: side[1]["from"])
    else:
        windows = data_a["windows"]
        sides = [(labels[0], dict(windows[0]), held[0].get("value"), first),
                 (labels[0], dict(windows[1]), held[0].get("compare_value"), first)]
        sides.sort(key=lambda side: side[1]["from"])  # a change runs from the earlier window to the later one
        checks.append(f"R-WINDOW: both windows copied from {first.ref}")
    if not all(is_number(number) for _label, _window, number, _result in sides):
        raise Failed("R-PRESENT", "malformed_request", "a side has no value over its set; a missing value is not zero",
                     missing="a side has no value over its set")
    units = {one.get("unit") for one in held}
    # each object's statistic and the statistic over the set must both match
    modes = {(one.get("mode"), result.values_mode) for one, (result, _data) in zip(held, reads)}
    if len(units) != 1 or len(modes) != 1:
        raise Failed("R-COMPARABLE", "malformed_request", "the two sets hold values in different units or of "
                                                          "different statistics: read both with the same set_aggregate",
                     missing="the two sides are different kinds of value, so they cannot be compared")
    raw, mode = units.pop(), modes.pop()[0]
    unit = printed_unit(raw, measure)
    unit_key = unit_key_for(unit, raw, measure)
    kind = MODE_WORDS.get(mode) if mode else None
    checks.append(f"R-COMPARABLE: {measure.ref} over whole sets on both sides, unit {unit or 'none'}, values "
                  f"{kind or 'as read'}")
    (_l1, _w1, number1, _r1), (_l2, _w2, number2, _r2) = sides
    delta = delta_of(number1, number2, unit, unit_key=unit_key)
    texts = spoken_pair(number1, number2, unit, unit_key=unit_key)
    shown = [(label, window, {"number": number, "unit": unit, "text": text})
             for (label, window, number, _result), text in zip(sides, texts)]
    name = measure_name(measure)
    if one_set:
        text = windows_comparison_sentence(measure=name, subject=labels[0], delta=delta["text"], statistic=kind,
                                           sides=[(window, value["text"]) for _label, window, value in shown])
        claim_window = None
    else:
        text = objects_comparison_sentence(measure=name, window=sides[0][1], delta=delta["text"], statistic=kind,
                                           sides=[(label, value["text"]) for label, _window, value in shown])
        claim_window = sides[0][1]
    results = [result.ref for result, _data in reads]
    claim = new_claim(env, "comparison", text=text, rule=" ".join(COMPARISON_RULES), checks=checks, failed=[],
                      passed=True, object_refs=[], result_refs=results, tool=first.tool, rows_used=2,
                      reloaded=any(result.reloaded_from is not None for result, _data in reads),
                      measure_ref=measure.ref, window=claim_window, values_mode=mode)
    claim.update({"sides": [{"object_ref": None, "label": label, "window": window, "value": value}
                            for label, window, value in shown], "delta": delta, "comparable": True})
    config = {"measure": measure_label(measure, unit), "delta": delta,
              "sides": [{"subject": label_only(label), "window": window_label(window), "value": value}
                        for label, window, value in shown]}
    badges: list[dict[str, str]] = []
    for result, data in reads:
        badges += [one for one in result_badges(result, None, env=env) if one not in badges]
        counted = _counted(data["set"], result)
        left = counted.without + counted.unread
        if left:
            badges.append({"kind": "note", "text": f"{left} object{'s' if left != 1 else ''} of "
                                                   f"{labels[reads.index((result, data))]} had no value or could "
                                                   f"not be read and {'are' if left != 1 else 'is'} not in it"})
    windows_said = " vs ".join(dict.fromkeys(window["label"] for _label, window, _value in shown))
    selections = [selection.ref for selection in (selection_of(env, result) for result, _data in reads) if selection]
    return Part(claim=claim, block="comparison", config=config, title=name, badges=badges, covers=[],
                carries=(" and ".join(dict.fromkeys(labels)), name, windows_said,
                         list(dict.fromkeys(selections)) + [measure.ref]))


def _set_label(env: ComposeEnv, result: Result, data: Any) -> str:
    """'2 E-series Devices', with the object a set was read under when its scope names one."""
    counted = _counted(data["set"], result)
    label = f"{counted.of} {_set_noun(env, result, data, counted.of)}"
    under = (result.subject.scope or {}).get("container_ref")
    if is_ref(under, "o"):
        try:
            label += f" under {env.store.get_object_ref(env.ctx, str(under)).name}"
        except Refusal:
            pass
    return label


def _set_over_two_windows(env: ComposeEnv, draft: dict[str, Any]) -> str | None:
    """The one read a comparison draft names when it names no object and the read holds several objects in two
    windows; else None."""
    refs = draft.get("result_refs") or []
    if len(refs) != 1 or _names_an_object(draft):
        return None
    read = checked_read(env, str(refs[0]))
    if not isinstance(read, tuple) or not _two_windows(read[1]) or implied_object(env, *read, None) is not None:
        return None
    try:
        measure_of(env, draft.get("measure_ref"), read[0], [])
        selection_hint(env, draft, read[0], [])
    except Failed:
        return None  # another measure or set named: the comparison's own checks say so
    held = read[1].get("rows") if isinstance(read[1], dict) else None
    return str(refs[0]) if isinstance(held, list) and len(held) > 1 else None


def _two_windows(data: Any) -> bool:
    """True when a stored read holds two periods side by side (a read with a compare period)."""
    windows = data.get("windows") if isinstance(data, dict) else None
    return isinstance(windows, list) and len(windows) >= 2


def _side_object(run: Attempt, draft: dict[str, Any], row: dict[str, Any] | None, index: int, result: Result,
                 data: Any) -> ObjectRef:
    """Object for one side: its row's ref, the draft's subject for that index, else what the result implies."""
    subject = draft.get("subject") or {}
    refs = list(subject.get("object_refs") or [])
    row = row or {}
    ref = row.get("object_ref")
    if not ref and row.get("position") is not None:
        ref = implied_object(run.env, result, data, row)
    if not ref:
        ref = refs[index] if len(refs) > index else refs[0] if refs else implied_object(run.env, result, data, None)
    if not ref and len(rows_of(data, "rows")) > 1:
        raise Failed("R-SUBJECT", "malformed_request", f"the draft names no object, and {result.ref} holds several: "
                                                       "name the object of each side (row.object_ref, row_b.object_ref)"
                                                       ", or read each side again with set_aggregate (one value over "
                                                       "its set, e.g. avg) and draft the comparison over those reads",
                     missing="could not tell which objects are compared")
    return run.subject(ref)


def _compared_take(env: ComposeEnv, pick: str | None) -> str:
    """Each side of a course: what the words name, the newest sample when they ask for now, else the average."""
    said = env.said
    if said is None:
        return pick or "avg"
    if pick and _pick_named(env, pick):
        return pick
    named = [one for one in said.statistics if one in COURSE_STATISTICS]
    if len(named) == 1:
        return named[0]
    return "last" if said.latest and not named else "avg"


def _compared_value(env: ComposeEnv, result: Result, data: Any, obj: ObjectRef, row: dict[str, Any],
                    measure: MeasureRef, checks: list[str]) -> Found:
    """One side of a comparison: over a course the take _compared_take decides, else the value as read."""
    course = course_of(env, result, data, row)
    if course is None or course.through is not None or step_of(result) is not None:
        return read_value(env, result, data, obj, row, measure, checks)
    take = _compared_take(env, course.pick)
    if course.pick is None or _take_said(take) != _take_said(course.pick):
        checks.append(f"R-DERIVED: the {MODE_WORDS[_take_said(take)]} of the course {result.ref} is compared")
    return read_value(env, result, data, obj, {**row, "pick": take}, measure, checks)


def _value_kind(found: Found) -> str | None:
    """Which statistic a compared value is, in words: 'average', 'latest', 'highest hourly average'."""
    if found.mode in MODE_WORDS:
        return MODE_WORDS[found.mode]
    operation = (found.derived or {}).get("operation")
    if found.step and operation in ("max", "min"):
        return f"{'highest' if operation == 'max' else 'lowest'} {step_adjective(found.step)} average"
    return None


def _comparison(draft: dict[str, Any], env: ComposeEnv, run: Attempt) -> Part:
    checks = run.checks
    refs = list(draft.get("result_refs") or [])
    row_a = draft.get("row") or {}
    row_b = draft.get("row_b")
    first, data_a = draft_source(env, draft, "comparison", checks)
    measure = measure_of(env, draft.get("measure_ref"), first, checks)
    sides: list[tuple[ObjectRef, dict[str, Any], Found, Result]] = []
    obj_a = _side_object(run, draft, row_a, 0, first, data_a)
    if row_b is None and len(refs) < 2 and _two_windows(data_a):
        # read already holds both sides (one object, two periods); no need to name the second side again
        row_b = dict(row_a)
        checks.append(f"R-COMPARABLE: {first.ref} holds both periods; the second side is read from it")
    if row_b is None:
        if len(refs) < 2:
            raise Failed("R-COMPARABLE", "malformed_request", "a comparison needs a second row (row_b) or a second "
                                                              "result", missing="only one side of the comparison")
        second, data_b = draft_source(env, draft, "comparison", checks, index=1)
        measure_of(env, measure.ref, second, checks)
        found_a = _compared_value(env, first, data_a, obj_a, row_a, measure, checks)
        found_b = _compared_value(env, second, data_b, obj_a, {"object_ref": obj_a.ref, "pick": row_a.get("pick")},
                                  measure, checks)
        sides = [(obj_a, window_of(first, checks), found_a, first), (obj_a, window_of(second, checks), found_b,
                                                                       second)]
    else:
        obj_b = _side_object(run, draft, row_b, 1, first, data_a)
        if obj_b.ref == obj_a.ref:
            # one object in the two windows of one read (a compare period)
            windows = data_a.get("windows") if isinstance(data_a, dict) else None
            if not (isinstance(windows, list) and len(windows) >= 2):
                raise Failed("R-COMPARABLE", "malformed_request", f"{first.ref} holds one window; two sides of "
                                                                  f"{obj_a.name} need two")
            found_a = read_value(env, first, data_a, obj_a, row_a, measure, checks)
            found_b = read_value(env, first, data_a, obj_a, row_a, measure, checks, column="compare_value")
            checks.append(f"R-WINDOW: both windows copied from {first.ref}")
            sides = [(obj_a, dict(windows[0]), found_a, first), (obj_a, dict(windows[1]), found_b, first)]
        else:
            found_a = _compared_value(env, first, data_a, obj_a, row_a, measure, checks)
            found_b = _compared_value(env, first, data_a, obj_b, row_b, measure, checks)
            window = window_of(first, checks)
            sides = [(obj_a, window, found_a, first), (obj_b, window, found_b, first)]
    one_object = sides[0][0].ref == sides[1][0].ref
    if one_object:
        sides.sort(key=lambda side: side[1]["from"])  # a change runs from the earlier window to the later one
    (_obj1, _w1, found1, _r1), (_obj2, _w2, found2, _r2) = sides
    if (found1.unit or None) != (found2.unit or None):
        raise Failed("R-COMPARABLE", "malformed_request", f"the two sides are in different units ({found1.unit} and "
                                                          f"{found2.unit})",
                     missing=f"the two sides are in different units ({found1.unit or 'none'} and "
                             f"{found2.unit or 'none'}), so they cannot be compared")
    kind = _value_kind(found1)
    if found1.mode != found2.mode or kind != _value_kind(found2):
        raise Failed("R-COMPARABLE", "malformed_request", f"the two sides are different values ({found1.mode} and "
                                                          f"{found2.mode})",
                     missing=f"the two sides are different kinds of value "
                             f"({kind or 'as read'} and {_value_kind(found2) or 'as read'}), so they cannot be "
                             "compared")
    checks.append(f"R-COMPARABLE: {measure.ref} on both sides, unit {found1.unit or 'none'}, values "
                  f"{kind or 'as read'}")
    unit_key = found1.unit_key if found1.unit_key == found2.unit_key else None
    delta = delta_of(found1.number, found2.number, found1.unit, unit_key=unit_key)
    name = measure_name(measure)
    # shown with enough precision to tell the sides apart; NG's own scaled print could hide the change
    texts = ((found1.text, found2.text) if is_time_unit(found1.unit)
             else spoken_pair(found1.number, found2.number, found1.unit, unit_key=unit_key))
    shown_sides = [(obj, window, {"number": found.number, "unit": found.unit, "text": text})
                   for (obj, window, found, _result), text in zip(sides, texts)]
    # a side that is one of several objects the user's words found says so (R-CARDINALITY)
    counts = [one_of(env, obj) for obj, _w, _v in shown_sides]
    for obj, count in {obj.ref: (obj, count) for (obj, _w, _v), count in zip(shown_sides, counts)}.values():
        if count:
            checks.append(f"R-CARDINALITY: the words for {obj.name} matched {count} objects; the claim covers one")
    objects = [obj for obj, _w, _v in shown_sides]
    told = [told_apart(env, obj, objects, checks) for obj in objects]
    if not one_object and _folded_same(told):
        # nothing NG records about where they are tells the two apart: their kind or platform may
        shown = shown_names(objects, env.names)
        told = [shown[obj.ref] for obj in objects]
    if one_object:
        text = windows_comparison_sentence(measure=name, subject=who(told[0], counts[0]),
                                           sides=[(window, value["text"]) for _o, window, value in shown_sides],
                                           delta=delta["text"], statistic=kind)
        claim_window = None
    else:
        text = objects_comparison_sentence(measure=name, window=sides[0][1],
                                           sides=[(who(label, count), value["text"]) for label, count, (_o, _w, value)
                                                  in zip(told, counts, shown_sides)], delta=delta["text"],
                                           statistic=kind)
        claim_window = sides[0][1]
    results = list(dict.fromkeys(result.ref for _o, _w, _f, result in sides))
    derived = found1.derived or found2.derived
    claim = new_claim(env, "comparison", text=text, rule=" ".join(COMPARISON_RULES), checks=checks, failed=[],
                      passed=True, object_refs=[obj.ref for obj, _w, _v in shown_sides],
                      count_found=max(obj.candidates_found for obj, _w, _v in shown_sides), result_refs=results,
                      tool=first.tool, rows_used=2, reloaded=any(result.reloaded_from is not None
                                                                 for _o, _w, _f, result in sides),
                      derived=derived, measure_ref=measure.ref, window=claim_window, values_mode=found1.mode)
    claim.update({"sides": [{"object_ref": obj.ref, "label": obj.name, "window": window, "value": value}
                            for obj, window, value in shown_sides], "delta": delta, "comparable": True})
    config = {"measure": measure_label(measure, found1.unit),
              "sides": [{"subject": told_label(env, obj, label), "window": window_label(window), "value": value}
                        for (obj, window, value), label in zip(shown_sides, told)], "delta": delta}
    badges: list[dict[str, str]] = []
    for result in {result.ref: result for _o, _w, _f, result in sides}.values():
        badges += [one for one in result_badges(result, None, env=env) if one not in badges]
    if found1.mode == "last":
        for _o, _w, found, result in sides:
            badges += [one for one in _freshness_badges(env, result, found.at) if one not in badges]
    for _obj, window, _value in shown_sides:
        if window.get("note") and {"kind": "assumed", "text": str(window["note"])} not in badges:
            badges.append({"kind": "assumed", "text": str(window["note"])})
    covers = list(dict.fromkeys(obj.ref for obj, _w, _v in shown_sides))
    windows_said = " vs ".join(dict.fromkeys(window["label"] for _o, window, _v in shown_sides))
    return Part(claim=claim, block="comparison", config=config, title=name, badges=badges, covers=covers,
                carries=(", ".join(dict.fromkeys(told)), name, windows_said,
                         covers + [measure.ref]))


def distribution_draft(draft: dict[str, Any], env: ComposeEnv, composed: Composed) -> None:
    attempt(env, composed, draft, lambda run: _distribution(draft, env, run))


def _distribution(draft: dict[str, Any], env: ComposeEnv, run: Attempt) -> list[Part]:
    checks = run.checks
    result, data = draft_source(env, draft, "distribution", checks)
    measure = None
    if draft.get("measure_ref"):
        measure = measure_of(env, draft["measure_ref"], result, checks)
    elif result.subject.measure_refs:
        try:
            measure = env.store.get_measure_ref(env.ctx, result.subject.measure_refs[0])
        except Exception:  # a measure the thread no longer holds is only not named
            measure = None
    raw = data.get("histograms") if isinstance(data, dict) else None
    held = env.store.list_object_refs(env.ctx)
    shaped = [(histogram_head(one, env.names, held), one.get("unit")) for one in raw or [] if isinstance(one, dict)]
    histograms = [one for one, _unit in shaped]
    # NG may print a histogram already scaled, and then its edges must not be stepped again
    keys = {id(one): unit_key_for(one["unit"], unit if printable_unit(unit) == one["unit"] else None, measure)
            for one, unit in shaped}
    index = (draft.get("row") or {}).get("series_index")
    if index is not None:
        if not 0 <= index < len(histograms):
            raise Failed("R-ROW-FOR-TARGET", "malformed_request", f"{result.ref} has no histogram {index}")
        histograms = [histograms[index]]
    histograms = [one for one in histograms if one["bins"]]
    if not histograms:
        raise Failed("R-PRESENT", "malformed_request", f"{result.ref} holds no bin; nothing was measured in this "
                                                       "window, which is not zero")
    window = window_of(result, checks)
    checks.append(f"R-PRESENT: {len(histograms)} histogram(s) with counts copied from {result.ref}")
    selection_hint(env, draft, result, checks)
    selection = selection_of(env, result)
    rows = rows_of(data, "rows")
    items_ref = data_ref(result, len(rows)) if rows else None
    parts = []
    for histogram in histograms:
        unit = histogram["unit"] or printed_unit(None, measure)
        name = measure_name(measure) if measure else (histogram["label"] or histogram["key"] or "value")
        singular, plural = kind_nouns(histogram["kind_label"], histogram["kind"])
        noun = plural
        text = distribution_sentence(measure=name, items=histogram["item_count"], singular=singular, plural=plural,
                                     window=window, bins=[(one["lower"], one["upper"], one["count"])
                                                          for one in histogram["bins"]],
                                     unit=unit, missing=histogram["missing_count"],
                                     unit_key=keys.get(id(histogram)) or unit_key_for(unit, None, measure))
        claim = new_claim(env, "distribution", text=text, rule=" ".join(DISTRIBUTION_RULES), checks=checks,
                          failed=[], passed=True, selection_ref=selection.ref if selection else None,
                          result_refs=[result.ref], tool=result.tool, rows_used=histogram["item_count"],
                          reloaded=result.reloaded_from is not None,
                          measure_ref=measure.ref if measure else None, window=window,
                          values_mode=result.values_mode)
        claim.update({"bins": histogram["bins"], "item_count": histogram["item_count"],
                      "measured_count": histogram["measured_count"], "missing_count": histogram["missing_count"],
                      "unit": unit})
        config = {"histograms": [histogram], "window": window_label(window), "items_data_ref": items_ref}
        parts.append(Part(claim=claim, block="distribution", config=config, title=name,
                          badges=result_badges(result, window, selection=selection, env=env),
                          carries=(f"{histogram['item_count']} {noun}", name, window["label"],
                                   [ref for ref in (selection.ref if selection else None,
                                                    measure.ref if measure else None) if ref]),
                          merge=("distribution", result.ref)))
    return parts


#: What the answer adds once when it leaves out the same data in another unit.
OTHER_UNIT_NOTE = "Also available in {units}."
#: What the trace says when it does.
OTHER_UNIT_TRACE = ("{count} read(s) of the same data in another unit were left out; the unit NG shows by default "
                    "is kept")


def _variant_of(part: Part, measures: dict[str, MeasureRef]) -> tuple[tuple[Any, ...], MeasureRef] | None:
    """What a value card or chart must share with another to be the same data in another unit (object, kind,
    family, window, statistic), and its measure; None for anything else."""
    claim = part.claim
    if claim["kind"] != "value" or not claim["verification"]["passed"] or part.block not in ("value", "timeseries"):
        return None
    measure = measures.get(str(claim.get("measure_ref")))
    objects = claim["subject"]["object_refs"]
    if (measure is None or measure.measure_kind != "metric" or not measure.family or len(objects) != 1
            or quantity_of(measure.unit) is None):
        return None
    window = claim.get("window") or {}
    return ((objects[0], measure.grain.platform, measure.grain.kind, measure.family, window.get("label"),
             window.get("timezone"), claim.get("values_mode")), measure)


def _side(measure: MeasureRef) -> int | None:
    found = key_side(measure.key)
    return found[1] if found is not None else None


def one_unit(env: ComposeEnv, composed: Composed) -> set[tuple[str, str, str, str]]:
    """R-ONE-UNIT: one object's measures of one family that tell the same quantity in two units (a FortiGate's data
    in bits and in bytes per second) are shown in the unit of the metric NG marks as the family's usual one; the
    other unit's cards and charts are left out and one note says that unit exists. A side (in/out) is left out only
    when the kept unit shows that side. Returns the (platform, kind, family, unit) left out."""
    measures = {one.ref: one for one in env.store.list_measure_refs(env.ctx)}
    groups: dict[tuple[Any, ...], list[tuple[Part, MeasureRef]]] = {}
    for part in composed.parts:
        found = _variant_of(part, measures)
        if found is not None:
            groups.setdefault(found[0], []).append((part, found[1]))
    dropped: set[int] = set()
    told: set[tuple[str, str, str, str]] = set()
    for (_obj, platform, kind, family, *_rest), members in groups.items():
        usual = env.names.usual_of(platform, kind, family)
        if usual is None or len({measure.unit for _part, measure in members}) < 2:
            continue
        usual_key, usual_unit = usual
        usual_unit = usual_unit or next((one.unit for _part, one in members if one.key == usual_key), None)
        kept = [(part, one) for part, one in members if one.unit == usual_unit]
        if not kept or quantity_of(usual_unit) is None:
            continue
        sides = {_side(one) for _part, one in kept}
        gone = [(part, one) for part, one in members if one.unit != usual_unit
                and quantity_of(one.unit) == quantity_of(usual_unit) and _side(one) in sides]
        if not gone:
            continue
        units = list(dict.fromkeys(str(one.unit) for _part, one in gone))
        first = kept[0][0]
        note = {"kind": "note", "text": OTHER_UNIT_NOTE.format(units=listed_names(
            [unit_in_words(one) or one for one in units]))}
        if note not in first.badges:
            first.badges.append(note)
        first.claim["verification"]["checks"].append(
            f"R-ONE-UNIT: {len(gone)} read(s) of {family} in {', '.join(units)} left out; NG marks {usual_key} "
            f"({usual_unit}) as the usual metric of {family} on {platform} {kind}")
        composed.notes.append(OTHER_UNIT_TRACE.format(count=len(gone)))
        dropped |= {id(part) for part, _one in gone}
        told |= {(platform, kind, family, unit) for unit in units}
    if dropped:
        composed.parts = [part for part in composed.parts if id(part) not in dropped]
    return told
