"""A bounded multi-column read: NG binds capacity roles; code owns membership and joins."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from ..catalog.metadata import is_family_default
from ..compose.sentences import listed_names, plural_of
from ..core.envelope import RefsOut, ToolAnswer, paged
from ..core.errors import NgError, Refusal
from ..core.model import Grain
from ..core.parts import JUDGED, SET_NOTE, STATISTIC_ASSUMED, EmptyMeaning, Narrowed
from ..core.period import Window, parse_period
from ..core.protocols import NgClient, RefStore, ToolCtx
from ..core.refs import Column, Filter, MeasureRef, Order, Recipe, SelectionOrigin, Subject
from ..core.units import printable_unit
from .identity import (_keep_measure, _kind_label_of, check_scope, grain_measures, list_objects, ng_metadata,
                       reads_ng, rows_are)
from .sets import _grains, _phrase, _turn_seq
from .measure import (SAMPLE_STATE, STALE, _Target, _object_columns, _store_result, _values_mode, _window,
                      stale_sentence, stale_times)
from .registry import tool
from .tabular import (COMPUTED_EVIDENCE, OP_ALIASES, PLAIN_EVIDENCE, _computed_cell, _computed_plan, _Condition,
                      _condition_words, _judged, _Operand, _order_key, _order_label, _shape_checked, _threshold, _ties,
                      _why_none, computed_said, exact_members, metric_column)

EVIDENCE = {
    "no_value": "No sample in the requested period",
    "role_unavailable": "NG does not declare this capacity column",
    "role_ambiguous": "NG declares multiple metrics for this column",
    "metadata_unread": "NG metric definitions could not be read",
    "unit_unconfirmed": "The capacity unit is not confirmed",
    "read_failed": "NG did not answer this column",
    "invalid_response": "NG returned inconsistent measurement data",
    "window_mismatch": "NG measured a different period",
    "metric_unavailable": "NG reports that this metric is unavailable",
    "measured": "Measured",
    "sample_time_unknown": "The sample time could not be confirmed",
    "invalid_value": "NG holds no valid value",
    "not_used": "Not used here: NG's value for this key is not reliable",
    STALE: "No sample near the end of the period: not a current value",
}
#: NG's family of a kind's capacity measures; the one it marks usual there is shown when no role is declared.
CAPACITY_FAMILY = "capacity"


@dataclass(frozen=True)
class CapacityRead:
    """One column read for one platform: a role, or NG's own usual capacity metric of a kind without roles."""
    role: str
    platform: str
    kind: str
    item_ids: tuple[str, ...]
    measure: MeasureRef | None
    unavailable: str | None = None
    own: bool = False


@dataclass(frozen=True)
class CapacityTask:
    columns: tuple[str, ...]
    members: tuple[tuple[str, str], ...]
    window: Window
    values: str
    period: dict[str, Any]
    reads: tuple[CapacityRead, ...]


def _bindings(tctx: ToolCtx, store: RefStore, ng: NgClient, rows: list[dict[str, Any]],
              roles: tuple[str, ...]) -> tuple[CapacityRead, ...]:
    groups: dict[tuple[str, str, str], list[str]] = {}
    for row in rows:
        groups.setdefault((row["class"], row["platform"], row["kind"]), []).append(row["item_id"])
    reads: list[CapacityRead] = []
    held: dict = {}
    own: dict[tuple[Any, ...], str] = {}
    taken = {*roles, *(key for row in rows for key in row)}
    for (class_, platform, kind), ids in groups.items():
        grain = Grain(class_=class_, platform=platform, kind=kind)
        try:
            offered, digest = grain_measures(tctx, ng, grain, "metric")
        except (NgError, Refusal) as exc:
            refusal = exc.refusal() if isinstance(exc, NgError) else exc
            if refusal.code == "no_access":
                raise refusal
            reads.extend(CapacityRead(role, platform, kind, tuple(ids), None, "metadata_unread") for role in roles)
            continue
        undeclared = 0
        for role in roles:
            options = [row for row in offered if role in row.get("capacity_roles", [])]
            reason = "role_unavailable" if not options else "role_ambiguous" if len(options) != 1 else None
            undeclared += reason == "role_unavailable"
            definition = options[0] if len(options) == 1 else None
            if definition is not None and (definition.get("unit") != "bytes"
                                           or definition.get("unit_state") != "stated"):
                reason = "unit_unconfirmed"
            measure = None
            if reason is None:
                measure, _ = _keep_measure(tctx, store, grain, "metric", definition, digest, held=held,
                                           phrase=None, how="capabilities", offered_under=None)
            reads.append(CapacityRead(role, platform, kind, tuple(ids), measure, reason))
        if undeclared < len(roles):
            continue
        for definition in offered:
            if (definition.get("family") != CAPACITY_FAMILY or not is_family_default(definition)
                    or definition.get("unit_state") != "stated"):
                continue
            spec = (definition["key"], definition.get("label"), definition.get("unit"))
            if spec not in own:
                # one column per metric NG names alike; a key taken by another meaning gets the platform beside it
                own[spec] = definition["key"] if definition["key"] not in taken else f"{definition['key']}_{platform}"
                taken.add(own[spec])
            measure, _ = _keep_measure(tctx, store, grain, "metric", definition, digest, held=held,
                                       phrase=None, how="capabilities", offered_under=None)
            reads.append(CapacityRead(own[spec], platform, kind, tuple(ids), measure, own=True))
    return tuple(reads)


def _read_column(tctx: ToolCtx, ng: NgClient, task: CapacityTask, read: CapacityRead,
                 subject: dict[str, Any]) -> tuple[dict[str, dict[str, Any]], str | None]:
    measure = read.measure
    assert measure is not None
    return metric_column(tctx, ng, measure=measure, item_ids=read.item_ids, window=task.window,
                         values=task.values, period=task.period, subject=subject, tool_name="read_capacity_table")


def _undeclared(tctx: ToolCtx, ng: NgClient, task: CapacityTask) -> list[str]:
    """For each platform and kind NG declares an asked column not for, the sentence a person reads beside the table."""
    meta = ng_metadata(tctx, ng)
    said = []
    for platform, kind in dict.fromkeys((read.platform, read.kind) for read in task.reads):
        reads = [read for read in task.reads if (read.platform, read.kind) == (platform, kind)]
        missing = [read.role for read in reads if read.unavailable == "role_unavailable"]
        if not missing:
            continue
        shown = list(dict.fromkeys(read.measure.label or read.measure.key for read in reads
                                   if read.own and read.measure is not None))
        kinds = plural_of(_kind_label_of(meta, platform, kind) or kind)
        # 'no used capacity' beside a metric NG labels Used would contradict it: the roles are what NG lacks
        sentence = (f"NG declares no metric of {meta.platform_label(platform) or platform} {kinds} as their "
                    f"{listed_names(missing, 'or')} capacity")
        if shown:
            sentence += (f"; its own capacity metric{'s are' if len(shown) > 1 else ' is'} shown instead: "
                         f"{listed_names(shown)}")
        # the capacity metrics NG lists for them, so the blank cells are not read as nothing there
        listed = [one for one in _capacity_metrics(meta, platform, kind) if one not in shown]
        if listed:
            named = (listed if len(listed) <= MAX_LISTED
                     else [*listed[:MAX_LISTED - 1], f"{len(listed) - MAX_LISTED + 1} more"])
            sentence += (f"; NG lists {', '.join(named[:-1]) + ' and ' if len(named) > 1 else ''}{named[-1]} for "
                         f"them but {'marks none of them' if len(listed) > 1 else 'does not mark it'} as such")
        said.append(sentence + ".")
    return said


#: How many of a kind's capacity metrics without a role the sentence beside a table names in full.
MAX_LISTED = 8


def _capacity_metrics(meta: Any, platform: str, kind: str) -> list[str]:
    """The labels of the metrics in bytes NG puts in a kind's capacity family without a capacity role, in NG's
    order: sizes a role could be, never a percent or a ratio of the family."""
    try:
        rows = meta.view.metrics(platform, kind)
    except (NgError, Refusal, KeyError, ValueError):
        return []
    return list(dict.fromkeys(str(row.get("label") or row.get("metric")) for row in rows
                              if isinstance(row, dict) and row.get("family") == CAPACITY_FAMILY
                              and row.get("unit") == "bytes" and (row.get("label") or row.get("metric"))
                              and not row.get("capacity_roles")))


def _refuse_undeclared(tctx: ToolCtx, ng: NgClient, task: CapacityTask, selection_ref: str | None) -> None:
    """No member's kind has an asked column NG declares, nor a usual capacity metric of its own: no table to show."""
    grains = list(dict.fromkeys((read.platform, read.kind) for read in task.reads))
    scopes = "; ".join(f"{{platform: {platform}, kind: {kind}}}" for platform, kind in grains)
    over = f" over selection_ref {selection_ref}" if selection_ref else ""
    raise Refusal("unknown_measure", " ".join(_undeclared(tctx, ng, task)),
                  detail={"columns": list(task.columns), "grains": [list(one) for one in grains]},
                  next_step=f"capabilities with scope {scopes} and kind_of metrics names what NG measures for them; "
                            f"read what the question asks{over} under the names NG gives it.")


def _roles_named(args: dict[str, Any]) -> dict[str, Any]:
    """derived, filter and order_by name the table's columns by their role (total, used, free) or, as read_table
    does, as column_N in the order of columns; derived_N is an earlier computed column. Every name is checked before
    any read, and a column_N is kept as its role."""
    if not args.get("derived") and not args.get("order_by") and not args.get("filter"):
        return args
    roles = list(args["columns"])
    alias = {f"column_{index + 1}": role for index, role in enumerate(roles)}

    def role(value: Any) -> Any:
        return alias.get(value, value) if isinstance(value, str) else value

    fixed = dict(args)
    if isinstance(args.get("derived"), list):
        fixed["derived"] = [{**one, "a": role(one.get("a")), "b": role(one.get("b"))} if isinstance(one, dict) else one
                            for one in args["derived"]]
    if isinstance(args.get("order_by"), dict):
        fixed["order_by"] = {**args["order_by"], "column": role(args["order_by"].get("column"))}
    if isinstance(args.get("filter"), list):
        fixed["filter"] = [{**one, "column": role(one.get("column"))} if isinstance(one, dict) else one
                           for one in args["filter"]]
    _shape_checked(fixed)
    known = list(roles)
    where = (f"the columns asked ({', '.join(roles)}), column_N in their order, or derived_N, an earlier computed "
             "column")
    for index, spec in enumerate(fixed.get("derived") or []):
        for side in ("a", "b"):
            if isinstance(spec[side], str) and spec[side] not in known:
                raise Refusal("malformed_request", f"derived_{index + 1}.{side} is {spec[side]!r}, which is no "
                              f"column of this table; use one of {where}.", detail={"columns": known})
        known.append(f"derived_{index + 1}")
    named = [("order_by.column", fixed["order_by"]["column"])] if fixed.get("order_by") else []
    named += [(f"filter[{at}].column", one["column"]) for at, one in enumerate(fixed.get("filter") or [], start=1)]
    for said, column in named:
        if column not in known:
            raise Refusal("malformed_request", f"{said} is {column!r}, which is no column of this table; use one of "
                          f"{where}.", detail={"columns": known})
    return fixed


def _computed_and_ordered(args: dict[str, Any], rows: list[dict[str, Any]], roles: tuple[str, ...],
                          columns: list[Column], window: Window) -> tuple[list[dict[str, Any]], dict[str, Any],
                                                                          list[str]]:
    """The computed columns of every row, the rows a filter keeps and those ordered by code over the whole table, as
    read_table computes, filters and orders them: a missing value or a zero divisor computes nothing, a row whose
    value cannot tell is neither kept nor counted as failing, and rows without a value come last."""
    known = {role: _Operand(role, role.title(), role.title(), "bytes", True, False, True) for role in roles}
    said: list[str] = []
    summary: dict[str, Any] = {}
    computed_summary: dict[str, Any] = {}
    for spec in _computed_plan(args, known):
        for row in rows:
            row[spec.key], row[f"{spec.key}_status"] = _computed_cell(spec, row)
            row[f"{spec.key}_evidence"] = COMPUTED_EVIDENCE[row[f"{spec.key}_status"]]
        columns.append(Column(key=spec.key, label=f"{spec.label}, {window.label}", kind="number",
                              unit=printable_unit(spec.unit), unit_key=spec.unit, empty_text="Unavailable"))
        if any(row[f"{spec.key}_status"] != "computed" for row in rows):
            columns.append(Column(key=f"{spec.key}_evidence", label=f"{spec.label}: evidence", kind="text",
                                  show="detail"))
        why = {status: sum(row[f"{spec.key}_status"] == status for row in rows)
               for status in COMPUTED_EVIDENCE if status != "computed"}
        valued = sum(row[spec.key] is not None for row in rows)
        computed_summary[spec.key] = {**computed_said(spec, known), "with_value": valued,
                                      "without_value": {k: v for k, v in why.items() if v}}
        said.append(f"{spec.label} is computed by code for {valued} of {len(rows)}" + "".join(
            f"; {count} without a value: {COMPUTED_EVIDENCE[status].split(',')[0].lower()}"
            for status, count in why.items() if count))
    if computed_summary:
        summary["computed"] = computed_summary
    conditions = [_Condition(one["column"], OP_ALIASES.get(one["op"], one["op"]), one["value"], one.get("unit"))
                  for one in args.get("filter") or []]
    if conditions:
        thresholds = [_threshold(cond, "number", known[cond.column]) for cond in conditions]
        verdicts = [[_judged(cond, row.get(cond.column), "number", threshold)
                     for cond, threshold in zip(conditions, thresholds)] for row in rows]
        kept_rows = [row for row, one in zip(rows, verdicts) if all(one)]
        failed = sum(False in one for one in verdicts)
        judged = {"set_size": len(rows), "passed": len(kept_rows), "not_passed": failed,
                  "undecided": len(rows) - len(kept_rows) - failed}
        filtered = " and ".join(_condition_words(cond, known[cond.column], threshold, "number")
                                for cond, threshold in zip(conditions, thresholds))
        summary[JUDGED], summary["filter"] = judged, filtered
        summary["filters_applied"] = [{"axis": "column", "key": cond.column, "op": cond.op, "value": cond.value,
                                       "unit": cond.unit, "source": "user"} for cond in conditions]
        said.append(f'filter "{filtered}": {judged["passed"]} passed, {failed} did not'
                    + (f", {judged['undecided']} could not be judged without a value" if judged["undecided"] else ""))
        rows = kept_rows
    order_by = args.get("order_by")
    if not order_by:
        return rows, summary, said
    column = order_by["column"]
    keyed = [(key, row) for row in rows if (key := _order_key(row.get(column), "number")) is not None]
    keyed.sort(key=lambda one: one[0], reverse=order_by["direction"] == "desc")
    valued_rows = [row for _key, row in keyed]
    placed = {id(row) for row in valued_rows}
    rest = [row for row in rows if id(row) not in placed]
    kept = (valued_rows + rest)[:order_by["limit"]]
    ties = _ties(valued_rows, [key for key, _row in keyed], order_by["limit"], column)
    label = _order_label(known[column], "number", order_by["direction"])
    summary["order"] = label
    summary["ordered_by"] = {"column": column, "name": known[column].name, "direction": order_by["direction"],
                             "limit": order_by["limit"], "kind": "number", "ranked": len(valued_rows),
                             "without_value": len(rest), "cut": len(kept) < len(rows), "label": label,
                             "metric": True}
    if ties is not None:
        summary["ties_beyond"] = {key: ties[key] for key in ("position", "count", "at_least", "text")}
    said.append(f"Ordered by code over all {len(rows)}, {label}"
                + (f"; {len(rest)} without a value are listed last" if rest else "")
                + (f"; the first {len(kept)} are kept" if len(kept) < len(rows) else ""))
    return kept, summary, said


@tool("read_capacity_table")
@reads_ng
def read_capacity_table(tctx: ToolCtx, store: RefStore, ng: NgClient, args: dict[str, Any]) -> ToolAnswer:
    """A scope or exactly the held membership, without re-listing or widening it; the columns are the capacity roles
    NG declares for each member's kind."""
    args = _roles_named(args)
    if "scope" in args:
        check_scope(tctx, store, ng, args["scope"])
    period = parse_period(args["period"])
    window = _window(tctx, period)
    subject = {key: args[key] for key in ("scope", "selection_ref") if key in args}
    values, assumed = _values_mode(tctx, args, period, _Target(how="scope", subject=subject))
    if "scope" in args:
        listing = list_objects(tctx, store, ng, subject)
        inventory = store.get_result(tctx.call, listing.refs_out.result_ref)
        selection_ref = listing.refs_out.selection_ref
        members = store.read_result_data(tctx.call, inventory.ref)
        if not isinstance(members, list):
            raise Refusal("malformed_request", "The capacity table needs an object inventory, not a count.")
        notes, scope = listing.notes, inventory.subject.scope
    else:
        selection_ref = args["selection_ref"]
        inventory = store.get_selection(tctx.call, selection_ref)
        members = exact_members(tctx, store, ng, inventory)
        for row in members:
            if not row["class"]:
                raise Refusal("malformed_request", "Every member must be an object NG knows the class of.")
        notes = [inventory.note] if inventory.note else []
        scope = None
    empty = inventory.empty if "scope" in args else None
    if "selection_ref" in args and not inventory.item_ids and inventory.result_ref:
        empty = store.get_result(tctx.call, inventory.result_ref).empty
    rows = list({(row["platform"], row["item_id"]): dict(row) for row in members}.values())
    task = CapacityTask(tuple(args["columns"]), tuple((row["platform"], row["item_id"]) for row in rows),
                        window, values, period.to_json(), _bindings(tctx, store, ng, rows, tuple(args["columns"])))
    # Binding ends here: no subsequent model choice can change the subject, column or period of a read.
    if task.reads and all(read.unavailable == "role_unavailable" for read in task.reads):
        _refuse_undeclared(tctx, ng, task, args.get("selection_ref"))
    roles = task.columns
    own = {read.role: read.measure for read in task.reads if read.own and read.measure is not None}
    joined = dict(zip(task.members, rows))
    for row in rows:
        for role in (*roles, *own):
            row[role] = None
            row[f"{role}_time"] = None
            # NG's own column is no column at all for the other platforms' rows
            row[f"{role}_status"] = "no_value" if role in roles else None
    sources: list[dict[str, Any]] = []
    measures: list[str] = []
    for read in task.reads:
        got, problem = ({}, read.unavailable) if read.unavailable else _read_column(
            tctx, ng, task, read, {"selection_ref": selection_ref})
        measure = read.measure
        if measure is not None:
            measures.append(measure.ref)
        unit = printable_unit(measure.unit, shortcut=measure.shortcut) if read.own and measure else "B"
        filled = 0
        for item_id in read.item_ids:
            row = joined[(read.platform, item_id)]
            value = got.get(item_id)
            if problem:
                row[f"{read.role}_status"] = problem
            elif value is not None and value["value"] is not None:
                filled += 1
                row[read.role] = {"value": value["value"], "text": value["text"], "unit": unit}
                row[f"{read.role}_time"] = value.get("time")
                row[f"{read.role}_status"] = ("measured" if values != "last" or value.get("time") is not None
                                             else "sample_time_unknown")
            else:
                row[f"{read.role}_status"] = _why_none(value)
        sources.append({"column": read.role, "platform": read.platform, "kind": read.kind,
                        "measure_ref": measure.ref if measure else None, "key": measure.key if measure else None,
                        "unit": measure.unit if measure else None,
                        "metadata_version": measure.ng_metadata_version if measure else None,
                        "asked": len(read.item_ids), "with_value": filled, "problem": problem,
                        **({"label": measure.label} if read.own and measure else {})})
    # a newest sample far behind the others or the period's end is shown, but marked stale and never taken as current
    late = stale_times({(row["item_id"], role): row[f"{role}_time"] for row in rows for role in (*roles, *own)
                        if row[f"{role}_status"] == "measured"}, window, tctx.now_ms()) if values == "last" else set()
    stale: dict[str, tuple[str, int]] = {}
    for row in rows:
        for role in (*roles, *own):
            if (row["item_id"], role) in late:
                row[f"{role}_status"] = row[SAMPLE_STATE.key] = STALE
                at = max(row[f"{role}_time"], stale.get(row["item_id"], ("", 0))[1])
                stale[row["item_id"]] = (row.get("name") or row["item_id"], at)
    coverage = {role: {"asked": len(rows), "with_value": sum(row[role] is not None for row in rows),
                       "with_time": sum(row[f"{role}_time"] is not None for row in rows)} for role in roles}
    for role, one in coverage.items():
        if counted := sum(row[f"{role}_status"] == STALE for row in rows):
            one["stale"] = counted
    complete = not stale and inventory.complete and all(one["asked"] == one["with_value"]
                                                        and (values != "last" or one["with_time"] == one["asked"])
                                                        for one in coverage.values())
    detail = "; ".join(f"{role.title()}: {one['with_value']} of {one['asked']} objects have a value"
                       + (f", {one['with_time']} have a confirmed sample time" if values == "last" else "")
                       + (f", {one['stale']} stale" if one.get("stale") else "")
                       for role, one in coverage.items())
    note = " ".join([("Capacity coverage: " if complete else "Incomplete capacity data: ") + detail + ".",
                     *([stale_sentence(list(stale.values()), window, tctx.now_ms(), tctx.call.timezone)]
                       if stale else []),
                     *_undeclared(tctx, ng, task)])
    if not inventory.complete:
        note += " The source set is incomplete; this table covers only its known members."
    members = rows
    computed_columns: list[Column] = []
    rows, ordered_summary, said = _computed_and_ordered(args, rows, roles, computed_columns, window)
    note += "".join(f" {one[0].upper()}{one[1:]}." for one in said)
    summary = {"count": len(members), **rows_are("object"), "columns": coverage, "sources": sources,
               "task_complete": complete, "values": values, SET_NOTE: note, **ordered_summary}
    if assumed:
        summary[STATISTIC_ASSUMED] = assumed
    for row in members:
        for role in (*roles, *own):
            status = row[f"{role}_status"]
            row[f"{role}_evidence"] = EVIDENCE[status] if status else None
    labels = {role: role.title() for role in roles} | {key: measure.label or key for key, measure in own.items()}
    columns = _object_columns()
    for role in roles:
        columns.append(Column(key=role, label=role.title(), kind="number", unit="B", unit_key="bytes",
                              empty_text="Unavailable"))
    for key, measure in own.items():
        columns.append(Column(key=key, label=labels[key], kind="number", unit_key=measure.unit,
                              unit=printable_unit(measure.unit, shortcut=measure.shortcut),
                              precision=measure.precision))
    for role in (*roles, *own):
        if values == "last":
            columns.append(Column(key=f"{role}_time", label=f"{labels[role]} sample time", kind="time",
                                  show="detail"))
        if any(row[f"{role}_status"] not in (None, *PLAIN_EVIDENCE) for row in members):
            columns.append(Column(key=f"{role}_evidence", label=f"{labels[role]} evidence", kind="text",
                                  show="detail"))
    if stale:
        columns.append(SAMPLE_STATE)
    columns += computed_columns
    ordered = ordered_summary.get("ordered_by")
    judged = ordered_summary.get(JUDGED)
    filtered = ordered_summary.get("filter")
    narrowed = inventory.narrowed
    update: dict[str, Any] = {}
    if ordered is not None:
        # an ordered set holds its members in that order, cut or not
        update["order"] = Order(by=ordered["column"], direction=ordered["direction"], label=ordered["label"])
        update["item_ids"] = [row["item_id"] for row in rows]
    cut = f"ranking: the {len(rows)} {ordered['label']}" if ordered is not None and ordered["cut"] else None
    within = [one for one in (inventory.narrowed.by if inventory.narrowed else None, filtered) if one]
    if ordered is not None and within:
        summary["kept_by"] = "; ".join(within)
    if filtered or cut:
        narrowed = Narrowed(by="; ".join(within + ([cut] if cut else [])), asked=len(members),
                            outside=len(members) - len(rows))
        update.update({"item_ids": [row["item_id"] for row in rows], "total_count": len(rows),
                       "grains": _grains(rows), "narrowed": narrowed})
        if filtered:
            update["filters"] = [*store.get_selection(tctx.call, selection_ref).filters,
                                 *(Filter(axis="column", key=one["key"], op=one["op"], value=one["value"],
                                          unit=one["unit"], source="user")
                                   for one in ordered_summary["filters_applied"])]
    if members and not rows and judged is not None:
        undecided = judged["undecided"]
        empty = EmptyMeaning(statement=f'No member of the list matched "{filtered}"' + (
            f"; {undecided} could not be judged without a value, so they are neither kept nor counted as failing."
            if undecided else "."), does_not_mean=["the members are unknown", "none exist"]
            + (["no member passed"] if undecided else []))
    result_ref = store.allocate_ref(tctx.call, "r")
    recipe = Recipe(tool="read_capacity_table", args=args, window=window, period_asked=period,
                    catalog_version=tctx.catalog.catalog_version())
    # Same membership, new evidence: never redirect the original selection's stored rows.
    original = store.get_selection(tctx.call, selection_ref)
    measured = original.model_copy(deep=True, update={
        "ref": store.allocate_ref(tctx.call, "s"), "recipe": recipe, "result_ref": result_ref,
        "origin": SelectionOrigin(turn_seq=_turn_seq(tctx), phrase=_phrase(tctx), operation="tool",
                                  derived_from=[selection_ref]),
        "created_at": tctx.now_ms(), **update,
    })
    store.put_selection(tctx.call, measured)
    selection_ref = measured.ref
    _store_result(tctx, store, ref=result_ref, tool_name="read_capacity_table", recipe=recipe,
                  subject=Subject(scope=scope, selection_ref=selection_ref,
                                  measure_refs=list(dict.fromkeys(measures))),
                  shape="rows", columns=columns, data={"rows": rows, "sources": sources}, summary=summary,
                  window=window, values_mode=values, empty=empty, narrowed=narrowed,
                  coverage=inventory.coverage, missing=[], complete=inventory.complete, row_count=len(rows))
    answer = ToolAnswer(tool="read_capacity_table", refs_out=RefsOut(result_ref=result_ref,
                        selection_ref=selection_ref), summary=summary, window=window,
                        empty=empty, narrowed=narrowed, coverage=inventory.coverage, notes=[*notes, note])
    shown = {"ref", "name", "platform", "kind", "parent", SAMPLE_STATE.key, *roles, *own,
             *(f"{role}_time" for role in (*roles, *own)), *(f"{role}_status" for role in (*roles, *own)),
             *(one.key for one in computed_columns if not one.key.endswith("_evidence"))}
    return paged(answer, [{key: value for key, value in row.items() if key in shown} for row in rows],
                 complete=inventory.complete, order=ordered["label"] if ordered else None)
