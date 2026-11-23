"""Claim rules for count, absence, none_passed, state, forecast, recommendation, property, existence, relation,
doc_answer and about. Key invariant: "nothing/none" claims rest only on the tool's own empty statement over a
complete, unfiltered read (R-EMPTY-STATEMENT/R-COMPLETE) - never inferred by this code."""

from __future__ import annotations

import json
import re
from typing import Any, NoReturn

from ..core.envelope import EMPTY_MEANINGS
from ..core.errors import Refusal
from ..core.health import assess_health
from ..core.ids import is_ref, parse_ref, refs_in
from ..core.parts import CONDITION_READ, judged_of
from ..core.period import span_words
from ..core.protocols import ToolCtx
from ..core.refs import MeasureRef, ObjectRef, Result, Selection
from .base import (NG_TOTAL_TOOLS, ComposeEnv, Composed, Failed, Part, all_shown_part, already_shown_whole,
                   asked_selection, checked_read, cover_of, draft_source, epoch_ms, first_field, held_object_of,
                   implied_object, is_number, measures_read, new_claim, one_of, own_selection, owners_of, page_shown,
                   result_badges, told_apart, told_label, told_parent_cells,
                   row_for, rows_of, seen_said, selection_hint, tools_for_kind, unavailable_part, window_label,
                   window_of)
from ..core.units import plain_number, printable_unit, quantity_of, unit_key_of
from ..core.words import words_of
from .display import (NO_NAMES, STRUCTURE_TEXT, DisplayNames, column, kind_label_of, kind_nouns, label_only,
                      names_cell, objects_words,
                      object_node, object_path, page_card, printed_unit, property_label, relation_node, row_label,
                      row_path, unit_key_for)
from .schedule import NOT_SCHEDULED, schedule_sentence, schedule_words
from .about import about_config, about_fallback
from .collection import fact_for, names_said, why_sentence
from .guard import Attempt, attempt
from .links import in_app_path
from .measures import (forecast_said, holds_set_total, no_forecast_for, related, related_part, set_total_part,
                       set_total_said, table_order)
from .asked import asked_of
from .questions import question_part
from .gaps import WindowCover, _times, stretches_of, window_cover
from .names import Merged, distinct_labels, kind_words, label_parts, measure_name, platform_words, shown_names
from .plain import program_words
from .sentences import (ARG_WORDS, ENTITY_WORDS, MODE_WORDS, NARROWED_BY_OTHER, NARROWED_NOTHING, NOT_SET,
                        NOTHING_TEMPLATES, NAME_MATCH_WORDS, PARTS_NAMED, RELATIVES, VerdictSaid, converts, count_sentence,
                        counted_noun, end_sentence,
                        existence_sentence, forecast_sentence, join_platform_kind, kept_sentence, key_words,
                        listed_names, moment, narrowed_nothing_sentence, ng_reason, no_forecast_sentence,
                        none_passed_sentence, nothing_sentence, one_line, parts_sentence, plural_of,
                        property_sentence, record_text, recommendation_sentence, relation_sentence,
                        relatives_sentence, spoken, spoken_span, state_sentence, table_subject, unit_said, value_words,
                        who, health_change_sentence, health_verdict_said, row_words, window_phrase,
                        VERDICT_WORDS)
from .tables import (INLINE_NODES, INLINE_ROWS, cells, columns_of, data_ref, id_key_of, in_shown_order, points_of,
                     shared_context, tested_direction, typed_text)
from ..docs.index import TAB_STEP
from ..docs.text import REST_ON_PAGE, REST_WORDS

#: What a count counts, per tool (and per operation of the tool): the claim's word and the sentence's noun.
COUNTED = {
    "list_objects": ("objects", "objects"), "devices": ("objects", "devices"),
    "find_by_address": ("objects", "objects with a matching address"),
    "search_objects": ("objects", "objects with a matching name"),
    "combine_selections": ("objects", "objects"), "narrow_selection": ("objects", "objects"),
    "relations": ("objects", "related objects"), "topology": ("rows", "topology rows"),
    "alerts_active": ("events", "active alert rules"), "alert_events": ("events", "alert events"),
    "alert_rules": ("rules", "alert rules"), "health": ("objects", "objects with a health status"),
    "advisor": ("objects", "objects with advice"), "logs": ("rows", "log lines"),
    "data_status": ("objects", "objects with their data collection state"),
    "health_history": ("objects", "objects with a recorded health problem"),
    "data_status/outages": ("events", "connection and data outages"),
    "platform_events": ("events", "vendor events"),
    "custom_groups": ("groups", "custom groups"), "custom_groups/members": ("members", "members"),
    "tags": ("tags", "tags"), "tags/items": ("objects", "objects carrying the tag"),
    "tags/categories": ("tags", "tag categories"), "reports": ("reports", "reports"),
    "reports/mail_groups": ("groups", "mail groups"), "read_metrics": ("objects", "objects"),
    "read_capacity_table": ("objects", "objects"), "read_table": ("objects", "objects"),
    "aggregate_objects": ("objects", "objects"),
    "distribution": ("objects", "objects with a value"), "pick_from_result": ("rows", "rows"),
    "configuration_changes": ("objects", "objects with a recorded configuration change"),
}
#: Which entity a listing tool lists (existence), and for which of its operations.
EXISTENCE_TOOLS = {
    "report": {"reports": ("list", "detail", None)}, "mail_group": {"reports": ("mail_groups",)},
    "alert_rule": {"alert_rules": None}, "custom_group": {"custom_groups": ("list", "detail", None)},
    "tag": {"tags": ("list", "categories", "of_object", None)}, "device": {"devices": None},
    "object": {"list_objects": None, "relations": None, "custom_groups": ("members",), "tags": ("items",),
               "combine_selections": None, "narrow_selection": None, "find_by_address": None,
               "search_objects": None},
    "topology_type": {"list_topology_types": None}, "platform": {},
}
#: Entity words a draft may use for what a result lists: a root device is also an object, so either word agrees
#: with a listing of objects or of devices.
_AGREEING_ENTITIES = frozenset({"object", "device"})
#: The relations a result can prove, by tool and the direction or operation it was read with.
RELATIONS_ALLOWED = {
    ("relations", "parents"): {"parent", "ancestor"}, ("relations", "ancestry"): {"parent", "ancestor"},
    ("relations", "children"): {"child", "contains", "topology_path"},
    ("topology", None): {"connected", "topology_path"},
    ("custom_groups", "members"): {"member_of"}, ("tags", "items"): {"member_of"},
    ("tags", "of_object"): {"member_of"},
}
#: How the other end of a membership is named, per tool.
MEMBERSHIP_WORDS = {"tags": "tag", "custom_groups": "custom group"}
#: How an edge of a relation is labelled where the person sees it; the steps of a path carry no label of their own.
EDGE_WORDS = {"parent": "parent", "ancestor": "above", "child": "child", "contains": "contains",
              "member_of": "member of", "connected": "connected", "topology_path": None}
#: The block palette of a state, per tool.
STATE_WORDS = {"health": ("health", "health"), "alerts_active": ("alert", "alerts"),
               "data_status": ("data collection", "health")}
#: Fields a stored row keeps a time under, in the order they are read.
TIME_FIELDS = ("as_of", "time", "at", "timestamp", "updated_at", "last_update", "last_updated", "triggered_at",
               "since", "created_at")
_ROW_NAME = ("name", "label", "title", "group", "tag", "report", "type", "category")
_DETAIL_SKIPPED = ("item_id", "object_ref", "ref", "id", "uuid", "name", "label", "title", "points", "bins",
                   "properties", "path", "hops")


def _args(result: Result) -> dict[str, Any]:
    return result.recipe.args if isinstance(result.recipe.args, dict) else {}


def _op(result: Result) -> str | None:
    op = _args(result).get("op")
    return str(op) if op else None


#: How a health condition is said when a connection or data error also puts a device in it.
CONDITION_WORDS = {"trouble": "in trouble", "not_ok": "not ok", "down": "with a connection or data error"}


def _condition_said(result: Result) -> str:
    summary = result.summary if isinstance(result.summary, dict) else {}
    state = one_line(summary.get("severity_asked") or _args(result).get("severity"))
    return CONDITION_WORDS.get(state) or f"with health {state}"


def _changes_counted(result: Result) -> tuple[str, str]:
    """What a read of NG's Change Tracker counts, named by the properties and event kinds it was narrowed to."""
    summary = result.summary if isinstance(result.summary, dict) else {}
    said = summary.get("changes_said") if isinstance(summary.get("changes_said"), dict) else {}
    one = one_line(said.get("one")) or "configuration change"
    if _args(result).get("view") != "events":
        return "objects", f"objects with a recorded {one}"
    # the noun is said with NG's own count, and its last word is not one a count of one makes singular
    many = one_line(said.get("many")) or "configuration changes"
    return "events", f"recorded {one if summary.get('count') == 1 else many}"


def _counted(result: Result) -> tuple[str, str]:
    """Names the specific state/level read, e.g. "objects in warning", not the generic "objects with a health status"."""
    op = _op(result)
    args = _args(result)
    if result.tool == "alert_rules" and not args.get("group"):
        return "groups", "alert rule groups"
    if result.tool == "data_status" and op != "outages" and not args.get("object_refs"):
        return "rows", "connections with a connection or data problem"
    if result.tool == "configuration_changes":
        return _changes_counted(result)
    counted, noun = COUNTED.get(f"{result.tool}/{op}") or COUNTED.get(result.tool) or ("rows", "rows")
    severity = args.get("severity") if result.tool in ("health", "logs") else args.get("level")
    summary = result.summary if isinstance(result.summary, dict) else {}
    if result.tool == "health" and isinstance(summary.get("severity_asked"), str):
        severity = summary["severity_asked"]  # the state read, whatever NG's other name for it was asked by
    if isinstance(severity, str) and severity.strip():
        if result.tool == "health":
            noun = f"objects {_condition_said(result)}"
        elif result.tool in ("alerts_active", "alert_events"):
            noun = f"{noun} of level {one_line(severity)}"
        elif result.tool == "logs":
            noun = f"{noun} of severity {one_line(severity)}"
    asked = args.get("severity") if result.tool == "platform_events" else None
    if isinstance(asked, list) and asked:
        noun = f"{noun} of severity {' or '.join(one_line(one) for one in asked)}"
    text = args.get("text") if result.tool == "platform_events" else None
    if isinstance(text, str) and text.strip():
        noun = f'{noun} containing "{one_line(text.strip())}"'
    return counted, noun


def _events_read_for(result: Result) -> tuple[str | None, str | None, list[str]]:
    """Whom a vendor events read covered beyond what was asked, where it read, and what it did not read."""
    summary = result.summary if isinstance(result.summary, dict) else {}
    if result.tool != "platform_events":
        return None, None, []
    read_for = one_line(summary["read_for"]) if isinstance(summary.get("read_for"), str) else None
    read_in = one_line(summary["read_in"]) if isinstance(summary.get("read_in"), str) else None
    unread = summary.get("not_read") if isinstance(summary.get("not_read"), list) else []
    return read_for, read_in or None, [one_line(one) for one in unread if isinstance(one, str) and one.strip()]


def _value_text(value: Any, unit: str | None = None, unit_key: str | None = None) -> dict[str, Any] | None:
    if value is None or value == "":
        return None
    if isinstance(value, dict):
        number = value.get("value") if is_number(value.get("value")) else None
        shown_unit = printable_unit(value.get("unit")) or unit
        key = unit_key_of(value.get("unit")) if printable_unit(value.get("unit")) else unit_key
        printed = isinstance(value.get("text"), str) and value.get("text") and not (
            number is not None and converts(shown_unit, key))
        text = value["text"] if printed else (
            spoken(number, shown_unit, unit_key=key) if number is not None else str(value.get("value") or ""))
        return {"number": number, "unit": shown_unit, "text": text} if text else None
    if is_number(value):
        return {"number": value, "unit": unit, "text": spoken(value, unit, unit_key=unit_key)}
    return {"number": None, "unit": unit, "text": str(value)}


def _filters(result: Result, own: Selection | None) -> list[dict[str, Any]]:
    """The filters that made a set this result was read for are that set's own definition, not this read's."""
    if own is not None and own.filters:
        return [one.model_dump(mode="json") for one in own.filters]
    args = _args(result)
    out: list[dict[str, Any]] = []
    metric = args.get("filter")
    if isinstance(metric, dict) and metric.get("op"):
        out.append({"axis": "measure", "key": str(args.get("measure_ref") or "value"), "op": str(metric["op"]),
                    "value": metric.get("value"), "unit": metric.get("unit"), "source": "user"})
    for cond in args.get("conditions") or []:
        if isinstance(cond, dict) and cond.get("key"):
            out.append({"axis": cond.get("axis"), "key": str(cond["key"]), "op": str(cond.get("op") or "eq"),
                        "value": cond.get("value"), "unit": cond.get("unit"), "source": "user"})
    if result.tool == "combine_selections" and args.get("op") in ("intersect", "subtract"):
        out.append({"axis": None, "key": "selection", "op": str(args["op"]), "value": args.get("b"), "unit": None,
                    "source": "tool"})
    # a condition the tool applied itself, e.g. a report's own schedule
    summary = result.summary if isinstance(result.summary, dict) else {}
    out += [dict(one) for one in summary.get("filters_applied") or [] if isinstance(one, dict) and one.get("key")]
    return out


def _about(env: ComposeEnv, result: Result, obj: ObjectRef, *, members: bool = True) -> bool:
    """Nothing a draft says makes a result about an object - only the result itself does."""
    if obj.ref in result.subject.object_refs or obj.ref in refs_in(_args(result)):
        return True
    return members and any(held is not None and obj.item_id in held.item_ids
                           for held in (own_selection(env, result), asked_selection(env, result)))


def _offer_covers(result: Result, obj: ObjectRef) -> bool:
    """An empty offer of NG's metadata read for a platform's kind covers every object of that kind (storage-file-
    object-2121, 5 Oct: 'no metric matching protection overhead for Pool on Isilon', drafted about the Isilon pools)."""
    scope = result.subject.scope or {}
    return (result.tool == "capabilities" and result.empty is not None and bool(obj.platform) and bool(obj.kind)
            and scope.get("platform") == obj.platform and scope.get("kind") == obj.kind)


def _scope_label(result: Result, own: Selection | None, asked: Selection | None = None,
                 names: DisplayNames = NO_NAMES) -> str | None:
    """Context for the count (never the count itself)."""
    # a count of a set's own members (an aggregate) says the kinds of that set, as a count of its listing would
    members = result.tool == "aggregate_objects" and own is None and asked is not None
    held = own if own is not None and own.grains else asked if members else None
    if held is not None and held.grains:
        counted: dict[str, int] = {}
        for one in held.grains:
            # a kind is said once, however its members were counted (a set stored before counted it per class)
            said = join_platform_kind(names.platform_label(one.platform) or key_words(one.platform),
                                      names.kind_label(one.platform, one.kind) or key_words(one.kind))
            counted[said] = counted.get(said, 0) + one.count
        return ", ".join(f"{said}: {count}" for said, count in counted.items())
    scope = result.subject.scope or {}
    several = [one for one in scope.get("platforms") or [] if isinstance(one, str)]
    if len(several) > 1 and isinstance(scope.get("kind"), str):
        # one kind over several platforms: its label, with the platforms it was read on
        labels = {names.kind_label(one, scope["kind"]) or key_words(scope["kind"]) for one in several}
        if len(labels) == 1:
            on = listed_names([names.platform_label(one) or key_words(one) for one in several])
            return f"{next(iter(labels))} on {on}"
    said = {"class": names.class_label(scope.get("class")), "platform": names.platform_label(scope.get("platform")),
            "kind": names.kind_label(scope.get("platform"), scope.get("kind"))}
    words = [said[key] or key_words(scope[key]) for key in ("class", "platform", "kind")
             if isinstance(scope.get(key), str)]
    if words:
        return " ".join(words)
    if asked is not None and own is None:
        return f"for the {asked.total_count} object{'s' if asked.total_count != 1 else ''} asked"
    return None


def _table_config(env: ComposeEnv, result: Result, rows: list[dict[str, Any]], *, order: str | None,
                  window: dict[str, Any] | None, palette: str | None = None, paged: bool = True) -> dict[str, Any]:
    columns = columns_of(result, rows)
    # rows picked out of a read are never at that read's page offset
    offset = page_shown(env, result, len(rows)) if paged else 0
    shown = rows[offset:offset + INLINE_ROWS]
    config = {"columns": columns,
              "rows_inline": told_parent_cells(env, rows, shown, columns, cells(
                  shown, columns, timezone=env.timezone, id_key=id_key_of(result))),
              "data_ref": data_ref(result, len(rows)), "total_rows": len(rows), "order": order,
              "status_palette": palette, "collapsed": False, "window": window_label(window)}
    if offset:
        config["offset"] = offset
    return config


def _text_part(claim: dict[str, Any], *, badges: list[dict[str, str]] | None = None, covers: list[str] | None = None,
               title: str | None = None) -> Part:
    return Part(claim=claim, block="text", badges=list(badges or []), covers=list(covers or []), title=title,
                merge=("text",))


#: How a relations read's direction is said after "for <object>".
_WAY_WORDS = {"children": "among its children", "parents": "among its parents", "ancestry": "above it"}
#: Arguments that narrow what a read asked for (a condition, a level, a kind, a ranking): an empty read made with one
#: says what it was narrowed to (ARG_WORDS), never "nothing" for the whole subject.
NARROWING_ARGS = ("filter", "ordering", "conditions", "name_contains", "level", "severity", "kind", "set_aggregate",
                  "platforms")


def _names(env: ComposeEnv, refs: list[str]) -> list[str]:
    names = []
    for ref in refs:
        try:
            names.append(env.store.get_object_ref(env.ctx, ref).name)
        except Refusal:
            continue
    return list(dict.fromkeys(names))


def _whom(env: ComposeEnv, result: Result, obj: ObjectRef | None, asked: Selection | None) -> str | None:
    """Never says the set's size - that would read as a count of this answer; objects of a scope are named by NG's
    labels, never by keys."""
    if obj is not None:
        return told_apart(env, obj)
    names = _names(env, list(result.subject.object_refs))
    if names:
        return listed_names(names)
    scope = result.subject.scope or {}
    # a read about one named thing (a tag, a custom group, a report) is about that thing
    named = [one_line(one["name"]) for one in scope.values() if isinstance(one, dict)
             and isinstance(one.get("name"), str) and one["name"].strip()]
    if named:
        return listed_names(named)
    if asked is not None:
        return "the objects asked"
    container = scope.get("container_ref")
    under = _names(env, [container]) if is_ref(container, "o") else []
    return objects_words(env.names, scope, env.store.list_object_refs(env.ctx), under[0] if under else None)


# Older stored results use the same scope and must keep the narrower current wording.
_PRIOR_EMPTY_STATEMENTS = {
    "read_properties": "No configuration was returned for these objects.",
    "alerts_active": "Nothing is firing now for this scope.",
    "alert_events": "No alert events were recorded for this scope in this window.",
}


def _plain_key(result: Result, statement: str | None) -> str | None:
    """None when the tool narrowed its statement to what was asked - only its own words carry that."""
    if statement is None:
        return None
    if _PRIOR_EMPTY_STATEMENTS.get(result.tool) == statement:
        return result.tool
    for key, (said, _does_not_mean) in EMPTY_MEANINGS.items():
        if key.split("/", 1)[0] == result.tool and said == statement:
            return key
    return None


def _narrowed_to(env: ComposeEnv, result: Result, key: str) -> dict[str, str]:
    """What a listing's own arguments narrowed it to, in words: the name the read settled on, else the word asked."""
    args = _args(result)
    scope = result.subject.scope or {}
    summary = result.summary if isinstance(result.summary, dict) else {}
    words: dict[str, str] = {}
    for name in NARROWED_NOTHING.get(key, ("", {}))[1]:
        asked = args.get(name)
        if not isinstance(asked, str) or not asked.strip():
            continue
        held = scope.get(name) if isinstance(scope.get(name), str) else summary.get(name)
        held = held.get("name") if isinstance(held, dict) else held
        value = held if isinstance(held, str) and held.strip() else asked
        if name == "class":
            value = env.names.class_label(value) or value
        elif name == "platform":
            value = platform_words(value, env.names) or value
        words[name] = value
    if words.get("platform"):
        words.pop("class", None)  # a platform names its own class
    return words


def _refused_before(env: ComposeEnv, result: Result) -> str | None:
    """What the same tool said this turn when it knew no object of the asked name: said before an empty listing
    that has no subject of its own, so the person hears what was looked for."""
    seen = next((one for one in reversed(env.refusals) if one.tool == result.tool and one.code == "unknown_item"),
                None)
    return end_sentence(seen_said(env, seen)) if seen is not None else None


def _arg_said(env: ComposeEnv, result: Result, name: str, value: Any) -> str:
    """A narrowing argument's value as a sentence says it: a kind or platform by NG's label."""
    values = value if isinstance(value, list) else [value]
    if name == "kind":
        platforms = [obj.platform for obj in (_held_ref(env, ref) for ref in result.subject.object_refs[:1]) if obj]
        scope = result.subject.scope or {}
        platform = scope.get("platform") if isinstance(scope.get("platform"), str) else (platforms or [None])[0]
        held = env.store.list_object_refs(env.ctx)
        return listed_names([kind_label_of(env.names, platform, one, held) or key_words(one) for one in values], "or")
    if name == "platforms":
        return listed_names([platform_words(str(one), env.names) or str(one) for one in values], "or")
    return listed_names([one_line(one) for one in values], "or")


def _held_ref(env: ComposeEnv, ref: str) -> ObjectRef | None:
    try:
        return env.store.get_object_ref(env.ctx, ref)
    except Refusal:
        return None


def _narrowed_words(env: ComposeEnv, result: Result) -> str | None:
    """What a read's own arguments narrowed it to, in words (ARG_WORDS); NARROWED_BY_OTHER for a condition without
    words of its own; None when nothing narrowed it, or only a ranking, which leaves an empty read as empty."""
    args = _args(result)
    said, other = [], False
    for name in NARROWING_ARGS:
        value = args.get(name)
        if value in (None, "", [], {}):
            continue
        template = ARG_WORDS.get(f"{result.tool}/{name}") or ARG_WORDS.get(name)
        if result.tool == "health" and name == "severity":
            said.append(_condition_said(result))
            continue
        if template is None:
            other = other or name in ("filter", "conditions")
            continue
        said.append(template.format(value=_arg_said(env, result, name, value)))
    return " ".join(said) if said else NARROWED_BY_OTHER if other else None


def _nothing_of(result: Result, subject: str | None, query: Any, kwargs: dict[str, Any] | None, said: str,
                key: str | None) -> dict[str, Any]:
    """An empty sentence's read context; similar labels never substitute for source, scope or time identity."""
    args = _args(result)
    summary = result.summary if isinstance(result.summary, dict) else {}
    skipped = {"measure_ref"} | ({"name_op"} if result.tool == "search_objects" else set())
    context = {"tool": result.tool, "subject": result.subject.model_dump(mode="json", exclude={"measure_refs"}),
               "args": {name: value for name, value in args.items() if name not in skipped},
               "source": summary.get("source"), "filters": summary.get("filters_applied"),
               "window": result.window.to_json() if result.window is not None else None,
               "under": summary.get("under"), "empty_source": result.empty.source if result.empty else None}
    search = None
    if result.tool == "search_objects" and query and not summary.get("under"):
        applied = summary.get("name_filter")
        match = applied.get("applied") if isinstance(applied, dict) else None
        if key == "search_objects" and args.get("name_op") in (None, "eq"):
            match = "eq"
        words = NAME_MATCH_WORDS.get(match)
        statement = result.empty.statement if result.empty else None
        usual = {f"No object visible to you has a name that {words} {query!r}.",
                 f"No object visible to you has a name that {words} {query!r} in the asked scope."}
        if words and (key == "search_objects" or statement in usual):
            search = {"match": match, "query": str(query), "subject": subject, "window": context["window"],
                      "narrowed": kwargs.get("narrowed") if kwargs else None}
    return {"tool": result.tool, "key": key, "subject": subject, "query": one_line(query) if query else None,
            "context": context, "search": search, "kwargs": kwargs, "said": said}


#: Narrowing arguments that pick one level or severity of what a state read returns.
LEVEL_ARGS = ("level", "severity")


def _by_level_only(args: dict[str, Any]) -> bool:
    held = [name for name in NARROWING_ARGS if args.get(name) not in (None, "", [], {})]
    return bool(held) and all(name in LEVEL_ARGS for name in held)


def _read_measure_name(env: ComposeEnv, result: Result) -> str | None:
    for ref in measures_read(result)[:1]:
        try:
            return measure_name(env.store.get_measure_ref(env.ctx, ref))
        except Refusal:
            return None
    return None


def _nothing_said(env: ComposeEnv, result: Result, obj: ObjectRef | None, asked: Selection | None, *,
                  statement: str | None, properties: list[str] | None = None) -> tuple[str, dict[str, Any] | None]:
    """An empty read in the person's words, always from NOTHING_TEMPLATES; the tool's own statement only when it
    narrowed it to what was asked in words no template has. `statement` None means an object the read came back
    without. The second item is what the sentence says (_nothing_of), None when it says more than the read."""
    args = _args(result)
    measure = _read_measure_name(env, result)
    summary = result.summary if isinstance(result.summary, dict) else {}
    selective = result.tool == "read_properties" and bool(summary.get("every_property") is False
                                                        or args.get("properties") or args.get("property_refs"))
    if selective and properties is None:
        properties = sorted(_asked_properties(env, result))
    key = _plain_key(result, statement) if statement is not None else f"{result.tool}/objects"
    if key is None and result.tool in NOTHING_TEMPLATES and _by_level_only(args):
        key = result.tool  # the tool's words for one level asked are the assistant's; ARG_WORDS say it
    query = args.get("query") or args.get("address") if result.tool in ("search_objects",
                                                                        "find_by_address") else None
    whom = _whom(env, result, obj, asked)
    if key is not None:
        tool_key = result.tool + ("/objects" if result.tool == "read_properties" and properties is not None else "")
        if result.tool != "read_properties" and key in NOTHING_TEMPLATES:
            tool_key = key  # the variant of the listing that came back empty (the items of a tag, ...)
        narrowed = _narrowed_to(env, result, tool_key)
        way = _WAY_WORDS.get(str(args.get("direction"))) if result.tool == "relations" else None
        under = _under_of(result)
        if under is not None:
            # a name said with the object it sits under: what is under that object is what was looked through
            tool_key, whom = "search_objects/under", under
        labels = _property_labels_of(env, result, {}) if properties is not None else {}
        properties_said = listed_names([(labels.get(one) or [_spelled_key(one)])[0] for one in properties or []])
        kwargs = {"subject": whom, "window": result.window.to_json() if result.window is not None else None,
                  "measure": measure, "query": str(query) if query else None, "way": way,
                  "properties": properties_said or ("the requested configuration properties" if selective else None),
                  "narrowed": _narrowed_words(env, result)}
        # a narrowed listing names what it was narrowed to, never "none" of the whole subject
        said = (narrowed_nothing_sentence(tool_key, narrowed) if narrowed
                else nothing_sentence(tool_key, **kwargs))
        if said:
            before = _refused_before(env, result) if whom is None and not narrowed else None
            if before:
                return f"{before} {said}", None
            return said, _nothing_of(result, whom, query, None if narrowed else {"key": tool_key, **kwargs}, said,
                                     tool_key)
    if statement and not program_words(statement):
        return statement, _nothing_of(result, whom, query, None, statement, None)
    return (f"NG has nothing for {told_apart(env, obj)} in this read." if obj is not None else
            "NG has nothing for this."), None


def _under_of(result: Result) -> str | None:
    """The object a name search looked under, when the name was said together with it."""
    summary = result.summary if isinstance(result.summary, dict) else {}
    under = summary.get("under") if result.tool == "search_objects" else None
    container = under.get("container") if isinstance(under, dict) else None
    return one_line(container) if isinstance(container, str) and container.strip() else None


def _near_names_of(env: ComposeEnv, result: Result) -> list[ObjectRef]:
    """The names close to one nothing wears that a name search offers and nobody has picked yet."""
    summary = result.summary if isinstance(result.summary, dict) else {}
    said = summary.get("near_names") if result.tool == "search_objects" else None
    out: list[ObjectRef] = []
    for one in said if isinstance(said, list) else []:
        ref = one.get("ref") if isinstance(one, dict) else None
        try:
            held = env.store.get_object_ref(env.ctx, str(ref))
        except Refusal:
            continue
        if held.status == "candidate" and held.origin.how == "near_name" and all(one.ref != held.ref for one in out):
            out.append(held)
    return out


def _detected(env: ComposeEnv, draft: dict[str, Any]) -> bool:
    """A draft over a series read with detect: what it counts, or finds none of, is that read's events."""
    refs = draft.get("result_refs") or []
    if not refs or not is_ref(refs[0], "r"):
        return False
    try:
        result = env.store.get_result(env.ctx, refs[0])
    except Refusal:
        return False
    return result.tool == "read_series" and isinstance(_args(result).get("detect"), dict)


def _event_said(row: dict[str, Any], kind: str, timezone: str, name: str | None = None) -> str:
    """One event in words, by the sample times it rests on; `name` says whose it is when several objects were read."""
    start, end = moment(int(row["start"]), timezone), moment(int(row["end"]), timezone)
    whose = f"{name} " if name else ""
    if kind == "jump":
        return (f"{whose}from {row.get('before_text')} at {start} to {row.get('after_text')} at {end} "
                f"({row.get('change_text')})")
    begins = f"from the first sample at {start}" if row.get("from_start") else f"from {start}"
    if kind == "gap":
        begins = f"from the start of the window at {start}" if row.get("from_start") else begins
        ends = f"to {end}, the end of the window" if row.get("to_end") else f"to the next sample at {end}"
    else:
        ends = f"to the last sample at {end}" if row.get("to_end") else f"to {end}"
    beside = [str(row["duration"])]
    if row.get("peak_text"):
        beside.append(f"peak {row['peak_text']}")
    if row.get("low_text"):
        beside.append(f"lowest {row['low_text']}")
    if row.get("value_text"):
        beside.append(f"at {row['value_text']}")
    if kind != "gap" and row["start"] == row["end"]:
        return f"{whose}in the one sample at {start} ({', '.join(beside)})"
    return f"{whose}{begins} {ends} ({', '.join(beside)})"


#: Events, and objects, a sentence names; the table holds them all.
EVENTS_NAMED = 3


def _missing(cover: WindowCover) -> tuple[int, list[int]]:
    """The samples missing from the window and their times, but the newest one NG may still be writing."""
    routine = cover.spacing_ms < cover.end - cover.last_at <= 2 * cover.spacing_ms
    times = [at for at in cover.missing_at if at < cover.last_at] if routine else list(cover.missing_at)
    return cover.missing - (1 if routine else 0), times


def _cover_said(names: list[str], cover: WindowCover, timezone: str) -> str:
    """What the samples of objects with one cover hold of the window, said where their events, or none, are said."""
    who = listed_names(names)
    missing, times = _missing(cover)
    if len(times) == missing and missing <= EVENTS_NAMED:
        return (f"{who} {'has' if len(names) == 1 else 'have'} no sample at "
                f"{_times(times, timezone)} ({missing} of the {cover.expected} samples "
                "of the window); no event is looked for across a missing sample.")
    late = cover.first_at - cover.start > cover.spacing_ms
    early = cover.end - cover.last_at > 2 * cover.spacing_ms
    if cover.one_run and late and not early:
        span = f"all from {moment(cover.first_at, timezone)} on"
    elif cover.one_run and early and not late:
        span = f"all until {moment(cover.last_at, timezone)}"
    else:
        span = f"between {moment(cover.first_at, timezone)} and {moment(cover.last_at, timezone)}"
    return (f"NG holds only {cover.valued} of the {cover.expected} samples of the window for {who}, {span}; events "
            "were looked for in those samples only, and the rest of the window is not known.")


def _grid_cover(points: list[list[Any]], window: dict[str, Any] | None, step_ms: int,
                now_ms: int) -> WindowCover | None:
    """The cover at the series' own spacing: NG's empty points on that grid, but none inside a stretch it joins."""
    from ..tools.series_events import JITTER_STEPS, bridged, missing_on_grid
    if not isinstance(window, dict) or window.get("kind") == "latest" or step_ms <= 0:
        return None
    start, to = window.get("from"), window.get("to")
    if not isinstance(start, int) or not isinstance(to, int):
        return None
    end = min(to, now_ms)
    inside = [point for point in points if start <= point[0] <= end]
    valued = [int(point[0]) for point in inside if is_number(point[1])]
    if not valued or end <= start:
        return None
    unsure = set(bridged(inside, step_ms))
    stamps = sorted({int(point[0]) for point in inside})
    grid = min((later - earlier for earlier, later in zip(stamps, stamps[1:])), default=step_ms)
    phases = {at % step_ms for at in valued}
    # samples on both NG points of their slots may hold the first slot's sample one NG step before the window
    if step_ms > JITTER_STEPS * grid and {stamps[0] % step_ms, (stamps[0] - grid) % step_ms} <= phases:
        unsure.add(stamps[0])
    missing = tuple(at for at in missing_on_grid(inside, step_ms) if at not in unsure)
    return WindowCover(expected=max(len(valued) + len(missing), (end - start) // step_ms), valued=len(valued),
                       spacing_ms=step_ms, first_at=valued[0], last_at=valued[-1], missing_at=missing,
                       one_run=all(later - earlier < 2 * step_ms for earlier, later in zip(valued, valued[1:])),
                       start=start, end=end)


def _covers_said(env: ComposeEnv, result: Result, data: dict[str, Any], looked: list[tuple[dict[str, Any], str]],
                 minutes_of: dict[str, int], checks: list[str]) -> str:
    """R-COVERAGE for an event claim: objects whose samples cover only part of the window, each at its own spacing."""
    points = {str(one.get("item_id")): points_of(one) for one in rows_of(data, "series")}
    window = result.window.to_json() if result.window is not None else None
    short: dict[tuple[Any, ...], tuple[WindowCover, list[str]]] = {}
    for one, name in looked:
        item_id = str(one.get("item_id"))
        if one.get("spacing_by") in ("common_grid", "few_samples", "most_gaps") and is_number(one.get("spacing_ms")):
            cover = _grid_cover(points.get(item_id, []), window, int(one["spacing_ms"]), env.clock())
        else:
            cover = window_cover(points.get(item_id, []), window, minutes_of[item_id], env.clock(),
                                 spans=stretches_of(result.window))
        if cover is not None and _missing(cover)[0] > 0:
            short.setdefault(cover.key, (cover, []))[1].append(name)
            checks.append(f"R-COVERAGE: {cover.valued} of the {cover.expected} samples of {name} in {result.ref} "
                          "have a value; said in the claim's own sentence")
    if len(short) <= EVENTS_NAMED:
        return " ".join(_cover_said(names, cover, env.timezone) for cover, names in short.values())
    names = [name for _cover, members in short.values() for name in members]
    return (f"{len(names)} of the {len(looked)} objects have samples for only part of the window: "
            f"{listed_names(names)}; events were looked for in the samples NG holds only.")


def _unsure_said(env: ComposeEnv, result: Result, data: dict[str, Any], looked: list[tuple[dict[str, Any], str]],
                 checks: list[str]) -> str:
    """Objects with too few samples to tell their spacing: NG's empty points that events were looked for across."""
    from ..tools.series_events import bridged
    points = {str(one.get("item_id")): points_of(one) for one in rows_of(data, "series")}
    said: list[str] = []
    names: list[str] = []
    for one, name in looked:
        if one.get("spacing_by") != "few_samples" or not is_number(one.get("spacing_ms")):
            continue
        empty = bridged(points.get(str(one.get("item_id")), []), int(one["spacing_ms"]))
        if not empty:
            continue
        samples = int(one.get("samples") or 0)
        at = _times(empty, env.timezone) if len(empty) <= EVENTS_NAMED else f"{len(empty)} times"
        said.append(f"{name} has only {samples} samples in the window, too few to tell how far apart they are: NG "
                    f"holds no value at {at} between them, and a sample missing there would not show.")
        names.append(name)
        checks.append(f"R-COVERAGE: {name} in {result.ref} has {samples} samples, too few to tell their spacing; "
                      f"the {len(empty)} empty points between them are said")
    if len(said) <= EVENTS_NAMED:
        return " ".join(said)
    return (f"{len(names)} objects have too few samples in the window to tell how far apart they are, and NG holds no "
            f"value between them: {listed_names(names)}; a sample missing there would not show.")


def _event_names(env: ComposeEnv, data: dict[str, Any], objects: list[dict[str, Any]]) -> dict[str, str]:
    """How the claim names each object read, told apart where two wear one name, by object ref."""
    held = []
    for one in objects:
        if is_ref(one.get("object_ref"), "o"):
            try:
                held.append(env.store.get_object_ref(env.ctx, str(one["object_ref"])))
            except Refusal:
                continue
    parents = {str(one["object_ref"]): str(one["parent"]) for one in rows_of(data, "series")
               if is_ref(one.get("object_ref"), "o") and isinstance(one.get("parent"), str)}
    return shown_names(held, env.names, parents=parents) if held else {}


def _events(draft: dict[str, Any], env: ComposeEnv, run: Attempt) -> Part:
    """The events a series read found, or none, with the window, NG's resolution and what its samples cover."""
    from ..tools.measure import RESOLUTION_RULE, apart_by_object  # the tools load with the registry
    checks = run.checks
    result, data = draft_source(env, draft, "count", checks, tools=("read_series",))
    held = data.get("events") if isinstance(data, dict) else None
    if not isinstance(held, dict) or not isinstance(held.get("rows"), list) or not held.get("looked_for"):
        raise Failed("R-SOURCE", "malformed_request", f"{result.ref} holds no events looked for")
    rows = [row for row in held["rows"] if isinstance(row, dict)]
    objects = [one for one in held.get("objects") or [] if isinstance(one, dict)]
    kind, (singular, plural) = str(held.get("kind")), held["looked_for"]
    without = [str(one) for one in held.get("without_samples") or []]
    # a gap is found in a series without a single sample too
    looked = [one for one in objects if one.get("samples") or kind == "gap"]
    if not looked:
        who_not = listed_names(without) if without else "the objects asked"
        raise Failed("R-PRESENT", "malformed_request", f"no sample was returned for {who_not} in this window, so no "
                                                       f"{singular} was looked for; a missing sample is not zero",
                     missing=f"NG returned no sample for {who_not} in it, so no {singular} could be looked for; a "
                             "missing sample is not zero")
    checks.append(f"R-COMPLETE: every event found in the samples {result.ref} read, at NG's resolution")
    window = window_of(result, checks, required=False)
    shown = _event_names(env, data, looked)
    named = [(one, shown.get(str(one.get("object_ref"))) or str(one.get("name") or "an unnamed object"))
             for one in looked]
    name_of = {str(one.get("item_id")): name for one, name in named}
    several = len(named) > 1
    subject = (listed_names([name for _one, name in named]) if len(named) <= EVENTS_NAMED
               else f"{len(named)} objects")
    where = " ".join(part for part in (f"for {subject}", window_phrase(window)) if part)
    minutes_of = {str(one.get("item_id")): int(one.get("resolution_minutes") or held.get("resolution_minutes") or 1)
                  for one, _name in named}
    # an object without a sample has no spacing of its own to tell
    with_samples = {str(one.get("item_id")) for one, _name in named if one.get("samples")}
    spaced = {item_id: minutes for item_id, minutes in minutes_of.items() if item_id in with_samples} or minutes_of
    spacings = sorted(set(spaced.values()))
    if len(spacings) == 1:
        samples = f"in NG's samples {span_words(spacings[0] * 60_000)} apart"
        resolution = str(held.get("resolution") or samples.removeprefix("in "))
    else:
        apart = apart_by_object({item_id: minutes * 60_000 for item_id, minutes in spaced.items()}, name_of)
        samples = f"in NG's samples, {apart}"
        resolution = f"NG's samples, {apart}, each object's events found at its own spacing: {RESOLUTION_RULE}"
        rows = [{**row, "apart": span_words(minutes_of.get(str(row.get("item_id")), spacings[-1]) * 60_000)}
                for row in rows]

    def said(row: dict[str, Any]) -> str:
        return _event_said(row, kind, env.timezone, name_of.get(str(row.get("item_id"))) if several else None)

    count = len(rows)
    if kind == "longest_above":
        # each object's longest stretch is held; the longest of all is the one said
        rows = sorted(rows, key=lambda row: (-int(row.get("minutes") or 0), int(row["start"])))
    if count == 0:
        text = f"No {singular} was found {where}, {samples}."
    elif kind == "longest_above":
        top = [row for row in rows if row.get("minutes") == rows[0].get("minutes")]
        stretches = sum(int(one.get("stretches") or 0) for one in looked)
        alike = f", {len(top)} of the same length" if len(top) > 1 else ""
        text = (f"The longest {singular if len(top) == 1 else plural} {where}, {samples}{alike}: "
                f"{'; '.join(said(row) for row in top[:EVENTS_NAMED])}; "
                f"{stretches} such {'stretch' if stretches == 1 else 'stretches'} in all.")
    else:
        listed = "; ".join(said(row) for row in rows[:EVENTS_NAMED])
        more = f"; {count - EVENTS_NAMED} more in the table" if count > EVENTS_NAMED else ""
        text = f"{count} {singular if count == 1 else plural} found {where}, {samples}: {listed}{more}."
        past = [(name, str(one["past_said"])) for one, name in named if one.get("past_said")]
        if kind == "count_above" and past and (not several or len(past) <= EVENTS_NAMED):
            text += (f" In all: {', '.join(f'{name} {spent}' for name, spent in past)}." if several
                     else f" In all {past[0][1]}.")
    if several and count:
        none_for = [name for one, name in named if not one.get("found")]
        if none_for:
            text += (f" None for {listed_names(none_for)}." if len(none_for) <= EVENTS_NAMED
                     else f" {len(none_for)} of the objects have none.")
    from_zero = sum(int(one.get("from_zero") or 0) for one in looked)
    if from_zero:
        text += (f" {from_zero} {'change starts' if from_zero == 1 else 'changes start'} from a sample at 0, which "
                 f"gives no percent; {'it is' if from_zero == 1 else 'they are'} not counted.")
    if kind != "gap":
        covered_part = _covers_said(env, result, data, named, minutes_of, checks)
        text += f" {covered_part}" if covered_part else ""
    unsure = _unsure_said(env, result, data, named, checks)
    text += f" {unsure}" if unsure else ""
    if not result.complete:
        text += " The read holds only part of the objects asked; the events of the others are not known."
    if without:
        text += (f" {listed_names(without)} {'has' if len(without) == 1 else 'have'} no sample in the window, so "
                 "nothing was looked for there.")
    covered = [str(one["object_ref"]) for one in looked if is_ref(one.get("object_ref"), "o")]
    badges = result_badges(result, window, env=env)
    badges.append({"kind": "note", "text": f"Times are those of {resolution}."})
    claim = new_claim(env, "count", text=text, rule="R-SOURCE R-COMPLETE", checks=checks, failed=[], passed=True,
                      object_refs=covered, result_refs=[result.ref], tool=result.tool, rows_used=count,
                      reloaded=result.reloaded_from is not None, window=window,
                      measure_ref=(measures_read(result) or [None])[0])
    claim.update({"count": count, "counted": "events", "count_only": False, "complete": bool(result.complete)})
    if not rows:
        return _text_part(claim, badges=badges, covers=covered)
    keys = [("name", "Object", "text"), ("apart", "Samples apart", "text"), ("start", "Start", "time"),
            ("end", "End", "time"), ("duration", "Duration", "text"), ("before_text", "Before", "text"),
            ("change_text", "Change", "text"), ("after_text", "After", "text"), ("peak_text", "Peak", "text"),
            ("low_text", "Lowest", "text"), ("value_text", "Value", "text")]
    columns = [column(key, label, kind=shown_as) for key, label, shown_as in keys
               if any(row.get(key) not in (None, "") for row in rows)]
    inline = [{**row, "name": name_of.get(str(row.get("item_id"))) or row.get("name")} for row in rows[:INLINE_ROWS]]
    order = "longest first" if kind == "longest_above" else "by object, then by time"
    config = {"columns": columns, "rows_inline": cells(inline, columns, timezone=env.timezone),
              "data_ref": data_ref(result, len(inline)), "total_rows": len(inline), "order": order,
              "status_palette": None, "collapsed": False, "window": window_label(window)}
    title = f"{count} {singular if count == 1 else plural}" + (f", {len(inline)} listed" if len(inline) < count else "")
    return Part(claim=claim, block="table", title=title, badges=badges, config=config, covers=covered)


def count_draft(draft: dict[str, Any], env: ComposeEnv, composed: Composed) -> None:
    if _ranked_cut(env, draft):
        # a top N that code ranked and cut is that ranking, never a count (9 Oct: "8 servers with highest uptime")
        from .measures import ranking_draft  # the measure composers load after this module

        ref = str(draft["result_refs"][0])
        if any(isinstance(other, dict) and other is not draft and other.get("kind") == "ranking"
               and ref in (other.get("result_refs") or []) for other in env.drafts):
            composed.notes.append(f"a count draft over {ref} was left out: a ranking of this answer already shows it")
            return
        ranking_draft({"kind": "ranking", "result_refs": [ref]}, env, composed)
        return
    if _detected(env, draft):
        attempt(env, composed, draft, lambda run: _events(draft, env, run))
        return
    if verdict_draft(env, draft):
        attempt(env, composed, draft, lambda run: _health_verdict(draft, env, run))
        return
    before = len(composed.parts)
    attempt(env, composed, draft, lambda run: _count_under_total(draft, env, run, composed))
    _ask_near_names(env, composed, composed.parts[before:])


def _ranked_cut(env: ComposeEnv, draft: dict[str, Any]) -> bool:
    """A count naming no object, row or other set, over one table code ranked and cut to its limit."""
    refs = draft.get("result_refs") or []
    subject = draft.get("subject") or {}
    if len(refs) != 1 or draft.get("row") or subject.get("object_refs"):
        return False
    read = checked_read(env, str(refs[0]))
    if isinstance(read, Refusal) or not (table_order(read[0]) or {}).get("cut"):
        return False
    # a set the draft names that the cut kept only part of stays a count of that set (refused)
    own = own_selection(env, read[0])
    return not subject.get("selection_ref") or (own is not None and subject["selection_ref"] == own.ref)


def _count_under_total(draft: dict[str, Any], env: ComposeEnv, run: Attempt, composed: Composed) -> list[Part]:
    """A set total is said when a total or nothing is asked, or read this turn with no count asked; never as a count."""
    refs = draft.get("result_refs") or []
    read = checked_read(env, str(refs[0])) if refs else None
    held = read if isinstance(read, tuple) else None
    forms = _forms_asked_of(env, held[0]) if held is not None and holds_set_total(held[1]) else set()
    counts = "count" in forms
    total_asked = not forms or "total" in forms or (not counts and held is not None
                                                    and held[0].ref in env.fresh_results)
    total = _set_total_above(env, draft, held[0], held[1], composed) if held and total_asked else []
    try:
        objects = _set_objects_counted(draft, env, run, held[0], held[1]) if held and counts else None
        counted = objects or _count(draft, env, run)
    except Failed as exc:
        if held is None or counts or not total_asked or not (total or set_total_said(composed, held[0].ref)):
            raise
        if not total:
            # an earlier draft said the total; the set and measure this one names must still be the total's
            set_total_part(_as_total(draft, held[0]), env, run, said_in=composed)
        composed.notes.append(f"a count draft over {held[0].ref} was answered by its set total ({exc.check})")
        return total
    return [*total, counted]


def _forms_asked_of(env: ComposeEnv, result: Result) -> set[str]:
    """The forms the turn's stated ask gives for the set a read was made over, or for nothing named."""
    selection = own_selection(env, result) or asked_selection(env, result)
    ref = selection.ref if selection is not None else None
    return {one["form"] for one in asked_of(env.asked, env) if not one["about"] or ref in one["about"]}


def _set_objects_counted(draft: dict[str, Any], env: ComposeEnv, run: Attempt, result: Result,
                         data: Any) -> Part | None:
    """The count of a set's objects from a read holding a row for each of them and testing nothing, else None."""
    named: list[str] = []
    selection_hint(env, draft, result, named)
    own = own_selection(env, result)
    selection = own or asked_selection(env, result)
    rows = rows_of(data, "rows") if result.tool == "read_metrics" else rows_of(data)
    items = {row.get("item_id") for row in rows if row.get("item_id")}
    if (selection is None or not selection.complete or not result.complete or not items
            or items != set(selection.item_ids) or _filters(result, own)):
        return None
    count = len(items)
    checks = run.checks
    checks.extend(named)
    checks.append(f"R-SOURCE: {result.ref} from {result.tool}, a row for each object of {selection.ref}")
    checks.append(f"R-COMPLETE: the {count} objects of {selection.ref}, which is complete, each with a row in "
                  f"{result.ref}")
    noun = _one_kind_noun(env, result, selection, "objects", count) or "objects"
    qualifier = _scope_label(result, selection, None, env.names) if noun == "objects" else None
    text = count_sentence(count=count, noun=noun, qualifier=qualifier, window=None, count_only=False)
    claim = new_claim(env, "count", text=text, rule="R-SOURCE R-COMPLETE", checks=checks, failed=[], passed=True,
                      rows_used=count, selection_ref=selection.ref, result_refs=[result.ref], tool=result.tool,
                      reloaded=result.reloaded_from is not None, derived=None, window=None)
    claim.update({"count": count, "counted": "objects", "count_only": False, "complete": True})
    return _text_part(claim, badges=result_badges(result, None, selection=selection, env=env))


def _partly_instead(draft: dict[str, Any], env: ComposeEnv, run: Attempt, result: Result, data: Any) -> Part | None:
    """A none or an absence drafted over a condition that could not decide every object is said as a count of what
    passed ('at least'), or as why none passing cannot be said."""
    own = own_selection(env, result)
    if _partly(env, result, own, asked_selection(env, result), data) is None:
        return None
    run.checks.append(f"R-COMPLETE: a {draft.get('kind')} over {result.ref}, which could not decide every object, is "
                      "said as what passed")
    return _count({**draft, "kind": "count"}, env, run, redirect=False)


def _judged_in_part(env: ComposeEnv, result: Result, own: Selection | None) -> dict[str, int] | None:
    """A narrowing that could not judge every member answers for what it compared, never as a count of the whole set."""
    if result.tool != "narrow_selection" or own is None or own.complete:
        return None
    summary = result.summary if isinstance(result.summary, dict) else {}
    parents = own.origin.derived_from
    try:
        parent = env.store.get_selection(env.ctx, parents[0]) if parents else None
    except Refusal:
        parent = None
    if parent is None or not parent.complete:
        return None
    unjudged = int(summary.get("undecided") or 0) + int(summary.get("not_returned") or 0)
    if not unjudged:
        return None
    passed = own.total_count
    return {"passed": passed, "compared": passed + int(summary.get("dropped") or 0), "unjudged": unjudged}


#: Narrowings of a held set say what they could not compare themselves (_judged_in_part).
_JUDGED_BY_SETS = frozenset({"narrow_selection", "combine_selections"})


def _partly(env: ComposeEnv, result: Result, own: Selection | None, asked: Selection | None,
            data: Any) -> dict[str, Any] | None:
    """A condition applied over a read that is not whole (contract 3): what passed is 'at least', never a total,
    and none passing is never 'none'. None for a whole read, or one that applied no condition."""
    judged = judged_of(result.summary)
    if result.tool in _JUDGED_BY_SETS or (judged is None and not _filters(result, own)):
        return None
    cover = cover_of(result, own, asked)
    if cover == "complete" or (isinstance(_args(result).get("ordering"), dict) and judged is None):
        return None
    judged = judged or {}
    if "passed" in judged:
        passed = judged["passed"]
    else:
        rows = rows_of(data, "rows") if result.tool == "read_metrics" else rows_of(data)
        valued = [row for row in rows if result.tool != "read_metrics" or is_number(row.get("value"))]
        ids = [row.get("item_id") for row in valued]
        passed = len(set(ids)) if valued and all(ids) else len(valued)
    undecided = judged.get("undecided", 0)
    checked = judged.get("passed", passed) + judged["not_passed"] if "not_passed" in judged else None
    return {"cover": cover, "passed": passed, "undecided": undecided, "ignored": judged.get("ignored", 0),
            "checked": checked}


def _passing_noun(env: ComposeEnv, result: Result, noun: str, data: Any = None) -> str:
    """What passed a condition, named with the condition: 'objects with average CPU above 90 %'."""
    if result.tool == "read_metrics":
        by = _filter_words(env, result, data)
        return f"objects with {by}" if by else "objects that passed"
    by = result.narrowed.by if result.narrowed is not None else None
    return f'{noun} matching "{one_line(by)}"' if by else noun


def _not_checked(partly: dict[str, Any]) -> str:
    undecided = partly["undecided"]
    return f"{undecided} more could not be checked" if undecided else "not every object could be checked"


def _partly_said(partly: dict[str, Any], noun: str) -> str:
    """What a condition over a read that is not whole says when nothing passed: never none, only what was checked."""
    if partly["cover"] == "unknown":
        left = partly["undecided"] + partly["ignored"]
        why = (f"none of the {left} could be checked" if left and partly["undecided"]
               else f"all {left} are left out of watching" if left else "none of them could be checked")
        return f"Whether there are {noun} cannot be said: {why}."
    among = f"among the {partly['checked']} checked" if partly["checked"] else "among the objects checked"
    return f"None found {among}; {_not_checked(partly)}, so {noun} cannot be ruled out."


#: Health states in the order an overview says them, worst first.
STATES_SAID = (("error", "in error"), ("warning", "in warning"), ("unknown", "unknown"), ("ok", "ok"),
               ("ignored", "ignored"), ("test", "in test"), ("(none)", "without a health state"))


def _states_said(result: Result) -> str | None:
    """'1 in error, 1 in warning, 3 ok, 64 ignored': a health read of several devices by NG's states, none left out."""
    summary = result.summary if isinstance(result.summary, dict) else {}
    held = summary.get("by_status")
    missing = summary.get("objects_without_a_row")
    missing = missing if is_number(missing) and missing > 0 else 0
    if result.tool != "health" or summary.get("severity_asked") or not isinstance(held, dict) \
            or len(held) + bool(missing) < 2:
        return None
    said = ", ".join(f"{held[state]} {words}" for state, words in STATES_SAID
                     if is_number(held.get(state)) and held[state] > 0)
    if missing:
        has = "has" if missing == 1 else "have"
        said = "; ".join(one for one in (said, f"{missing} more asked about {has} no health state in NG") if one)
    return said or None


# ----------------------------------------------------------------------------- the verdict of a health read of a set

#: The asks a verdict answers with yes or no first; a list, a count or what comes first is answered with the count.
YES_NO_FORMS = ("yes_no", "state")
#: The rows of a verdict's devices a table lists by itself; past it the classes stand for them unless asked.
VERDICT_ROWS = 10
#: How many devices one verdict keeps in detail, and how many of those it names apart from its own.
VERDICT_NAMED = 20
VERDICT_NAMED_APART = 5
#: The class table's columns; connection and data errors are counted apart from the health states.
CLASS_COLUMNS = (("objects", "Objects"), ("error", "Error"), ("warning", "Warning"), ("ok", "OK"),
                 ("unknown", "Unknown"), ("ignored", "Ignored"), ("test", "Test"), ("(none)", "No health state"),
                 ("connection_error", "Connection error"), ("data_error", "Data error"))
_ALWAYS_COUNTED = ("objects", "error", "warning", "ok", "unknown", "ignored")


def _verdict_of(result: Result) -> dict[str, Any] | None:
    summary = result.summary if isinstance(result.summary, dict) else {}
    verdict = summary.get("verdict")
    return verdict if (result.tool == "health" and summary.get("view") != "all_states"
                       and isinstance(verdict, dict) and "by_class" in verdict) else None


def verdict_draft(env: ComposeEnv, draft: dict[str, Any]) -> bool:
    """A set read's count, absence or none-passed all mean its verdict, so the answer leads with one."""
    refs = draft.get("result_refs") or []
    if not refs or not is_ref(refs[0], "r") or (draft.get("subject") or {}).get("object_refs"):
        return False
    try:
        result = env.store.get_result(env.ctx, str(refs[0]))
    except Refusal:
        return False
    return _verdict_of(result) is not None


def said_in_verdict(env: ComposeEnv, draft: dict[str, Any]) -> bool:
    """A state the verdict already names is shown in its block, never said twice."""
    refs = draft.get("result_refs") or []
    row = draft.get("row") if isinstance(draft.get("row"), dict) else {}
    held_ref = row.get("object_ref") or next(iter((draft.get("subject") or {}).get("object_refs") or []), None)
    if not refs or not is_ref(refs[0], "r") or not is_ref(held_ref, "o"):
        return False
    if not any(isinstance(one, dict) and one is not draft and one.get("kind") in ("count", "absence", "none_passed")
               and verdict_draft(env, one) and (one.get("result_refs") or [None])[0] == refs[0]
               for one in env.drafts):
        return False
    try:
        result = env.store.get_result(env.ctx, str(refs[0]))
        obj = env.store.get_object_ref(env.ctx, str(held_ref))
    except Refusal:
        return False
    verdict = _verdict_of(result) or {}
    named = {one.get("item_id") for one in verdict.get("hits") or [] if isinstance(one, dict)}
    told = {one.get("name") for key in ("watched_others", "unknown") for one in verdict.get(key) or []
            if isinstance(one, dict)}
    return obj.item_id in named or obj.name in told


def _no_state_absence(env: ComposeEnv, draft: dict[str, Any]) -> tuple[str, bool] | None:
    """Held objects with no page row are said once, in their read's verdict, not as one absence each."""
    def held_without(one: Any) -> str | None:
        refs = one.get("result_refs") or [] if isinstance(one, dict) else []
        named = (one.get("subject") or {}).get("object_refs") or [] if isinstance(one, dict) else []
        if one.get("kind") != "absence" or len(named) != 1 or not refs or not is_ref(refs[0], "r"):
            return None
        try:
            result = env.store.get_result(env.ctx, str(refs[0]))
            obj = env.store.get_object_ref(env.ctx, str(named[0]))
        except Refusal:
            return None
        verdict = _verdict_of(result) or {}
        no_state = verdict.get("no_state") if isinstance(verdict.get("no_state"), dict) else {}
        return result.ref if obj.item_id in (no_state.get("item_ids") or []) else None

    ref = held_without(draft)
    if ref is None:
        return None
    said = any(isinstance(one, dict) and verdict_draft(env, one) and (one.get("result_refs") or [None])[0] == ref
               for one in env.drafts)
    first = next((one for one in env.drafts if held_without(one) == ref), None) is draft
    return ref, first and not said


def _asks_which(env: ComposeEnv) -> bool:
    return any(isinstance(one, dict) and one.get("form") == "which" for one in env.asked or [])


def _verdict_rows(result: Result, rows: list[dict[str, Any]], verdict: dict[str, Any]) -> list[dict[str, Any]]:
    if verdict.get("asked"):
        return rows
    wanted = {one.get("item_id") for one in verdict.get("hits") or [] if isinstance(one, dict)}
    return [row for row in rows if row.get("item_id") in wanted]


def class_table(result: Result, verdict: dict[str, Any]) -> dict[str, Any]:
    """Each object is counted once, in its class and its health state."""
    by_class = {label: counts for label, counts in (verdict.get("by_class") or {}).items() if isinstance(counts, dict)}
    shown = [(key, label) for key, label in CLASS_COLUMNS
             if key in _ALWAYS_COUNTED or any(counts.get(key) for counts in by_class.values())]
    ordered = sorted(by_class.items(), key=lambda one: (-int(one[1].get("objects") or 0), one[0]))
    rows = [[one_line(label)] + [int(counts.get(key) or 0) for key, _label in shown] for label, counts in ordered]
    if len(rows) > 1:
        rows.append(["All"] + [sum(int(counts.get(key) or 0) for counts in by_class.values()) for key, _label in shown])
    columns = [column("class", "Class")] + [column(key.replace("(none)", "no_state"), label, kind="number")
                                            for key, label in shown]
    return {"columns": columns, "rows_inline": rows, "data_ref": data_ref(result, len(rows)),
            "total_rows": len(rows), "order": "most objects first", "status_palette": None, "collapsed": False,
            "window": None}


def _devices_table(env: ComposeEnv, result: Result, rows: list[dict[str, Any]],
                   devices: list[dict[str, Any]]) -> dict[str, Any]:
    """The verdict's devices first; a read of every state keeps the rest of its rows behind them to page."""
    if len(devices) == len(rows):
        return _table_config(env, result, rows, order=result.summary.get("order") if isinstance(result.summary,
                                                                                             dict) else None,
                             window=None, palette="health")
    columns = columns_of(result, devices)
    shown = devices[:INLINE_ROWS]
    return {"columns": columns, "rows_inline": cells(shown, columns, timezone=env.timezone,
                                                     id_key=id_key_of(result)),
            "data_ref": data_ref(result, len(rows)), "total_rows": len(rows),
            "order": "the devices of the verdict first, then the other rows worst first", "status_palette": "health",
            "collapsed": False, "window": None}


def _health_verdict(draft: dict[str, Any], env: ComposeEnv, run: Attempt) -> Part:
    """R-VERDICT: the person reads first whether anything is wrong, then one table of devices or classes."""
    checks = run.checks
    result, data = draft_source(env, draft, str(draft.get("kind") or "count"), checks)
    verdict = _verdict_of(result)
    if verdict is None:
        raise Failed("R-SOURCE", "malformed_request", f"{result.ref} is no health read of a set")
    hint = (draft.get("subject") or {}).get("selection_ref")
    if hint and hint not in refs_in(_args(result)):
        selection_hint(env, draft, result, checks)
    rows = rows_of(data)
    devices = _verdict_rows(result, rows, verdict)
    later = result.ref not in env.fresh_results
    count = int(verdict.get("hit_count") or 0)
    undecided = int(verdict.get("unknown_count") or 0) if verdict.get("condition") in ("error", "warning",
                                                                                        "trouble") else 0
    scope = _scope_label(result, None, None, env.names)
    said = verdict_said(env, verdict, scope, complete=bool(result.complete))
    text = said.sentence()
    checks.append(f"R-VERDICT: {result.ref} read NG's Health status page once; {count} device(s) of "
                  f"{verdict.get('base')} {'are' if count != 1 else 'is'} in {verdict.get('condition')}, "
                  f"{verdict.get('watched')} watched, {verdict.get('ignored')} ignored, {undecided} undecided")
    complete = verdict_complete(bool(result.complete), verdict)
    selection = asked_selection(env, result)
    claim = new_claim(env, "count", text=text, rule="R-SOURCE R-COMPLETE R-VERDICT", checks=checks, failed=[],
                      passed=True, selection_ref=selection.ref if selection else None, result_refs=[result.ref],
                      tool=result.tool, rows_used=len(devices), reloaded=result.reloaded_from is not None)
    claim.update({"count": count, "counted": "objects", "count_only": False, "complete": complete})
    badges = result_badges(result, None, selection=selection, env=env)
    listed = bool(devices) and (_asks_which(env) or later or (bool(verdict.get("asked")) and
                                                               len(devices) <= VERDICT_ROWS))
    if listed:
        config = _devices_table(env, result, rows, devices)
        title = f"{len(devices)} {counted_noun('devices', len(devices))} {_verdict_words(verdict, len(devices))}"
    else:
        config = class_table(result, verdict)
        title = class_title(verdict, scope)
    env.title_names.update(one_line(one.get("name")) for one in verdict.get("hits") or []
                           if isinstance(one, dict) and one.get("name"))
    for key in ("watched_others", "unknown"):
        env.title_names.update(one_line(one.get("name")) for one in verdict.get(key) or []
                               if isinstance(one, dict) and one.get("name"))
    for one in verdict.get("hits") or []:
        for part in one.get("parts") or [] if isinstance(one, dict) else []:
            if isinstance(part, dict) and part.get("name"):
                env.title_names.add(one_line(part["name"]))
    covers = [str(one.get("object_ref")) for one in verdict.get("hits") or []
              if isinstance(one, dict) and is_ref(one.get("object_ref"), "o")]
    return Part(claim=claim, block="table", config=config, title=title, badges=badges, covers=covers,
                said_above=True, merge=("health_verdict", result.ref), layout=said)


def verdict_said(env: ComposeEnv, verdict: dict[str, Any], scope: str | None, *,
                 complete: bool = True) -> VerdictSaid:
    """The verdict's pieces, led by yes or no when the person asked one."""
    yes_no = any(isinstance(one, dict) and one.get("form") in YES_NO_FORMS for one in env.asked or [])
    return health_verdict_said(verdict, timezone=env.timezone, yes_no=yes_no, scope=scope, complete=complete)


def class_title(verdict: dict[str, Any], scope: str | None) -> str:
    return f"{verdict.get('base')} objects on NG's Health status page" + (f" ({scope})" if scope else "") + ", by class"


def verdict_scope(env: ComposeEnv, result: Result) -> str | None:
    return _scope_label(result, None, None, env.names)


def merged_verdict(verdicts: list[dict[str, Any]], pages: list[list[dict[str, Any]]], *,
                   covered: bool = False, owned: list[set[str]] | None = None,
                   complete: bool = True) -> dict[str, Any]:
    """Reads of one condition may overlap, so their rows are counted once and the covering read leads."""
    from ..tools.state import verdict_counts  # the tools load with the registry, not with the composer

    held = [set(one) for one in owned] if owned is not None else None
    union: dict[str, dict[str, Any]] = {}
    for at, page in enumerate(pages):
        for one in page:
            if held is None or str(one.get("key")) in held[at]:
                union.setdefault(str(one.get("key")), one)

    def joined(key: str, limit: int) -> list[dict[str, Any]]:
        out: dict[Any, dict[str, Any]] = {}
        for at, verdict in enumerate(verdicts):
            for item in verdict.get(key) or []:
                mark = item.get("item_id") or item.get("name") if isinstance(item, dict) else None
                if held is not None and _row_key(item, pages[at]) not in held[at]:
                    continue
                if mark is not None and (mark not in out or (item.get("parts") and not out[mark].get("parts"))):
                    out[mark] = item
        return list(out.values())[:limit]

    merged = {**verdicts[0], **verdict_counts(list(union.values())), "hits": joined("hits", VERDICT_NAMED),
              "unknown": joined("unknown", VERDICT_NAMED_APART),
              "of_set": verdicts[0].get("of_set") if covered else any(one.get("of_set") for one in verdicts),
              "watched_others": joined("watched_others", VERDICT_NAMED_APART)}
    # Collection records have no shared device key. Preserve their existence without adding device counts
    # or claiming an exact deduplicated total across overlapping reads.
    merged["collection_problem_count"] = max(int(one.get("collection_problem_count") or 0) for one in verdicts)
    merged["collection_problem_count_is_lower_bound"] = len(verdicts) > 1
    merged["collection_unread"] = any(one.get("collection_unread") for one in verdicts)
    # A page covering every returned row need not cover requested scopes that returned no rows.
    # Retain those parts even when the leading read is a healthy parent or another platform.
    unassessed = []
    for verdict in verdicts:
        for scope in verdict.get("unassessed_scopes") or []:
            if isinstance(scope, dict) and scope not in unassessed:
                unassessed.append(scope)
    if unassessed:
        merged["unassessed_scopes"] = unassessed
    merged.pop("no_state", None)
    no_state = _no_state_merged(verdicts, held, set(union))
    if no_state is not None:
        merged["no_state"] = no_state
    unread = sorted({one for verdict in verdicts for one in verdict.get("unread_ids") or []} - set(union)
                    - set((no_state or {}).get("item_ids") or []))
    merged.pop("unread", None)
    merged.pop("unread_ids", None)
    if unread:
        merged["unread"], merged["unread_ids"] = len(unread), unread
    assessment = assess_health(merged, complete=complete and not unassessed)
    merged.update(outcome=assessment.outcome, complete=assessment.complete)
    return merged


def _row_key(item: Any, page: list[dict[str, Any]]) -> str | None:
    """The page row a verdict names a device by, so only the read that says that row now names it."""
    if not isinstance(item, dict):
        return None
    if item.get("item_id") and any(str(one.get("key")) == str(item["item_id"]) for one in page):
        return str(item["item_id"])
    name = item.get("name")
    return next((str(one.get("key")) for one in page if name and (one.get("name") == name
                                                                  or str(one.get("key")).endswith(f":{name}"))), None)


def _no_state_merged(verdicts: list[dict[str, Any]], held: list[set[str]] | None,
                     rows: set[str]) -> dict[str, Any] | None:
    """Held objects no merged read has a row for are one no-state line; platforms split it only for one set."""
    kept = [(at, one["no_state"]) for at, one in enumerate(verdicts) if isinstance(one.get("no_state"), dict)]
    if not kept:
        return None
    ids = list(dict.fromkeys(str(one) for at, no_state in kept for one in no_state.get("item_ids") or []
                             if (held is None or str(one) in held[at]) and str(one) not in rows))
    first = kept[0][1]
    objects = {one["item_id"]: one for _at, no_state in kept for one in no_state.get("objects") or []
               if isinstance(one, dict) and one.get("item_id") in ids}
    first = {**first, "objects": list(objects.values())[:VERDICT_NAMED]}
    if all(set(no_state.get("item_ids") or []) == set(ids) for _at, no_state in kept):
        return first
    if not ids:
        return None
    cut = any(int(no_state.get("count") or 0) > len(no_state.get("item_ids") or []) for _at, no_state in kept)
    count = max([len(ids), *(int(no_state.get("count") or 0) for _at, no_state in kept)]) if cut else len(ids)
    return {**first, "count": count, "item_ids": ids, "absent_platforms": [], "of_absent_platforms": 0,
            "others": count}


#: What a page row shows; two reads that show one row otherwise were taken at two moments.
_ROW_SAYS = ("state", "connection", "data", "ignored")


def _row_says(entry: dict[str, Any] | None) -> tuple[Any, ...]:
    return ("no row",) if entry is None else tuple(entry.get(key) for key in _ROW_SAYS)


def _spoken(verdict: dict[str, Any], page: list[dict[str, Any]]) -> dict[str, dict[str, Any] | None]:
    """The rows a read says, with the held objects it found no row for as None."""
    out: dict[str, dict[str, Any] | None] = {str(one.get("key")): one for one in page}
    no_state = verdict.get("no_state") if isinstance(verdict.get("no_state"), dict) else {}
    for one in no_state.get("item_ids") or []:
        out.setdefault(str(one), None)
    return out


def read_order(result: Result) -> tuple[int, int]:
    return int(result.created_at), (parse_ref(result.ref) or ("", 0))[1]


def spoken_keys(verdict: dict[str, Any], page: list[dict[str, Any]]) -> set[str]:
    return set(_spoken(verdict, page))


def verdict_owners(reads: list[tuple[Result, dict[str, Any], list[dict[str, Any]]]]
                   ) -> tuple[dict[str, str], dict[str, list[tuple[str, Any, Any]]]]:
    """Each row is said by the freshest read that holds it; a row an older read shows otherwise is a change."""
    said: dict[str, tuple[str, dict[str, Any] | None]] = {}
    for result, verdict, page in sorted(reads, key=lambda one: read_order(one[0]), reverse=True):
        for key, entry in _spoken(verdict, page).items():
            said.setdefault(key, (result.ref, entry))
    changed: dict[str, list[tuple[str, Any, Any]]] = {}
    for result, verdict, page in reads:
        for key, entry in _spoken(verdict, page).items():
            ref, now = said[key]
            if ref != result.ref and _row_says(entry) != _row_says(now):
                changed.setdefault(result.ref, []).append((key, entry, now))
    return {key: ref for key, (ref, _entry) in said.items()}, changed


def change_said(env: ComposeEnv, result: Result, changes: list[tuple[str, Any, Any]],
                verdicts: list[dict[str, Any]]) -> str:
    """The rows an earlier read showed otherwise, by name and both states, with when that read was taken."""
    names = {str(item["item_id"]): str(item["name"]) for verdict in verdicts
             for key in ("hits", "unknown", "watched_others") for item in verdict.get(key) or []
             if isinstance(item, dict) and item.get("item_id") and item.get("name")}
    said: list[tuple[str, str, str]] = []
    for key, then, now in changes:
        name = next((one.get("name") for one in (now, then) if isinstance(one, dict) and one.get("name")), None) \
            or names.get(key) or (key.split(":", 1)[1] if ":" in key else None)
        if name and len(said) < VERDICT_NAMED_APART:
            said.append((one_line(name), row_words(then), row_words(now)))
    return health_change_sentence(moment(int(result.created_at), env.timezone), said, len(changes) - len(said))


def meaning_badges(result: Result) -> list[dict[str, str]]:
    """What the person's word for a state means in NG, said even when that read's rows are not."""
    from ..tools.state import named_as_said  # the tools load with the registry, not with the composer

    summary = result.summary if isinstance(result.summary, dict) else {}
    verdict = _verdict_of(result) or {}
    named, state = summary.get("severity_named_as"), verdict.get("asked")
    return [{"kind": "note", "text": named_as_said(str(named), str(state))}] if named and state else []


def verdict_page(env: ComposeEnv, ref: str) -> list[dict[str, Any]] | None:
    """A read stored before its rows were kept gives None, and its verdict is then said alone."""
    read = checked_read(env, ref)
    page = read[1].get("page") if isinstance(read, tuple) and isinstance(read[1], dict) else None
    return [one for one in page if isinstance(one, dict)] if isinstance(page, list) else None


def verdict_complete(complete: bool, verdict: dict[str, Any]) -> bool:
    """A verdict is whole when its reads are, nothing it holds is unknown or unread, and NG watches some of it."""
    return assess_health(verdict, complete=complete and not verdict.get("unassessed_scopes")).complete


def verdict_of_ref(env: ComposeEnv, ref: str) -> tuple[Result, dict[str, Any]] | None:
    try:
        result = env.store.get_result(env.ctx, ref)
    except Refusal:
        return None
    verdict = _verdict_of(result)
    return (result, verdict) if verdict is not None else None


def _verdict_words(verdict: dict[str, Any], count: int) -> str:
    one, many, _noun = VERDICT_WORDS.get(str(verdict.get("condition")), VERDICT_WORDS["trouble"])
    return one if count == 1 else many


def _one_of_many_missing(env: ComposeEnv, draft: dict[str, Any]) -> tuple[Result, bool] | None:
    """An absence of one object a state read of several came back without: (the read, whether this draft is the
    first such one of the answer). None for any other draft, or when it is the only one over that read."""
    refs = draft.get("result_refs") or []
    named = (draft.get("subject") or {}).get("object_refs") or []
    if draft.get("kind") != "absence" or len(named) != 1 or not refs or not is_ref(refs[0], "r"):
        return None
    read = checked_read(env, str(refs[0]))
    if isinstance(read, Refusal) or read[0].tool != "health" or read[0].empty is not None:
        return None
    result, data = read

    def missing(one: Any) -> bool:
        held = (one.get("subject") or {}).get("object_refs") or [] if isinstance(one, dict) else []
        if one.get("kind") != "absence" or (one.get("result_refs") or [None])[0] != result.ref or len(held) != 1:
            return False
        try:
            return _came_back_without(result, data, env.store.get_object_ref(env.ctx, str(held[0])))
        except Refusal:
            return False

    alike = [one for one in env.drafts if isinstance(one, dict) and missing(one)]
    if len(alike) < 2 or not missing(draft):
        return None
    return result, alike[0] is draft


def kind_empty_everywhere(result: Result) -> dict[str, Any] | None:
    """What an empty listing says when its kind holds no object anywhere in the installation, not only where the
    listing looked (list_objects' kind_empty_everywhere)."""
    summary = result.summary if isinstance(result.summary, dict) else {}
    held = summary.get("kind_empty_everywhere")
    return held if result.empty is not None and isinstance(held, dict) and held.get("label") else None


def kinds_holding_the_word(result: Result) -> str | None:
    """The sentence that names where else NG keeps what an empty answer found nothing of: the kinds of an empty
    listing's platform whose label has its kind's word and that hold objects (list_objects' kinds_holding_the_word,
    so NG's empty Jobs kind is never said alone while VM Backup Jobs exist), or the other kinds NG declares a metric
    for that a read found no value of (kept_on_other_kinds: Paging Usage Device on the server's Paging Devices);
    None for any other result."""
    summary = result.summary if isinstance(result.summary, dict) else {}
    if result.empty is None:
        return None
    held = summary.get("kinds_holding_the_word")
    if isinstance(held, list):
        listed = [f"{one['label']} ({one['objects']})" for one in held
                  if isinstance(one, dict) and one.get("label") and one.get("objects")]
        if listed:
            return f"NG keeps such objects under kinds whose name has the word: {', '.join(listed)}."
    others = summary.get("kept_on_other_kinds")
    if isinstance(others, list):
        listed = [str(one["label"]) for one in others if isinstance(one, dict) and one.get("label")]
        if listed:
            return f"NG keeps this measure also for {', '.join(listed)} objects, which were not read."
    return None


def set_was_empty(result: Result) -> bool:
    """The set itself was empty (judged set_size 0, or a kind with no object anywhere), so it's an absence, not
    "none passed" (which implies objects existed and failed the condition)."""
    summary = result.summary if isinstance(result.summary, dict) else {}
    judged = summary.get("judged") if isinstance(summary.get("judged"), dict) else {}
    return kind_empty_everywhere(result) is not None or (
        result.empty is not None and result.narrowed is not None and result.narrowed.asked == 0
        and judged.get("set_size") == 0)


#: What a read with rows answers in place of an absence or a none-passed, by its tool.
INSTEAD_OF_NONE = {
    "capacity_forecast": "a ranking over it says which have a forecast, and that none has one when none has",
    "read_metrics": "to say that none meets a condition, read it again with filter (op, value) and draft none_passed "
                    "over the new read",
    "read_series": "to say that none meets a condition, read it with detect and draft count over that read",
    "list_objects": "to say that none meets a condition, list it again with conditions or narrow_selection and draft "
                    "none_passed over that read",
    "read_properties": "to say that none has a value, narrow_selection with the condition and draft none_passed over "
                       "it",
}


def _instead_of_none(result: Result) -> str:
    """The exact way to the answer a read with rows gives, said when an absence or a none-passed was drafted over it
    (4 Oct: models drafted an absence over a forecast read with rows, and stopped there)."""
    rows = result.row_count if isinstance(result.row_count, int) else None
    held = f"it holds {rows} rows of {result.tool}" if rows else f"it holds rows of {result.tool}"
    way = INSTEAD_OF_NONE.get(result.tool, "draft count, ranking or value over what it holds")
    return (f"{held}; {way}; when NG records nothing of what was asked, draft unavailable with reason "
            "unsupported")


def _zero_checks(result: Result, own: Selection | None, asked: Selection | None, checks: list[str],
                 rule: str) -> dict[str, Any]:
    """A zero count/absence needs a complete, unfiltered read - unless the filter had nothing to judge because the
    set itself was empty."""
    if result.empty is None:
        raise Failed(rule, "malformed_request", f"{result.ref} is not an empty answer: {_instead_of_none(result)}")
    checks.append(f"R-EMPTY-STATEMENT: the statement of {result.tool}'s empty answer")
    if not result.complete or any(held is not None and not held.complete for held in (own, asked)):
        raise Failed("R-COMPLETE", "malformed_request", f"{result.ref} did not read the whole set, so its emptiness "
                                                        "says nothing about the rest")
    if cover_of(result, own, asked) != "complete":
        raise Failed("R-COMPLETE", "malformed_request", f"{result.ref} could not decide every object of the set, so "
                                                        "its emptiness says nothing about the rest")
    checks.append(f"R-COMPLETE: {result.ref} read the whole set")
    checks.append(f"R-KIND-VALID: {result.tool} accepted the platform, kind and relation it was asked for (a "
                  "refused call keeps no result)")
    filters = _filters(result, own)
    if kind_empty_everywhere(result) is not None:
        checks.append(f"R-EMPTY-EVERYWHERE: NG counts no object of this kind anywhere, not only where {result.ref} "
                      "looked")
    if filters and set_was_empty(result):
        checks.append(f"R-NARROWED: {result.ref} lists no object even without its conditions; the set is empty, so "
                      "the conditions had nothing to judge")
    elif filters:
        raise Failed(rule, "malformed_request", f"{result.ref} was read under a filter; an empty answer under a filter "
                                                "is not an absence - say that nothing passed it (none_passed)",
                     missing="it was read under a condition, so it says only that nothing passed that condition")
    return {"statement": result.empty.statement, "does_not_mean": list(result.empty.does_not_mean),
            "reason": ng_reason(result.empty.reason) if result.empty.source == "backend" else None}


def _empty_set_text(env: ComposeEnv, result: Result, asked: Selection | None, statement: str) -> str:
    """E.g. 'NG lists none of the VMware Datastores under Production now, so nothing could match "free space percent
    below 10".'; a kind with no object anywhere is said as that."""
    everywhere = kind_empty_everywhere(result)
    if everywhere is not None:
        platform = everywhere.get("platform") if isinstance(everywhere.get("platform"), str) else None
        named = everywhere.get("platform_label") if isinstance(everywhere.get("platform_label"), str) else None
        words = " ".join(one for one in (named or platform_words(platform, env.names), str(everywhere["label"]))
                         if one)
        said = f"NG records no {words} objects anywhere in this installation."
    else:
        said = nothing_sentence(result.tool, subject=_whom(env, result, None, asked),
                                measure=_read_measure_name(env, result),
                                window=result.window.to_json() if result.window is not None else None)
    base = (said or statement).rstrip(".")
    by = result.narrowed.by if result.narrowed is not None else ""
    return f'{base}, so nothing could match "{one_line(by)}".' if by else f"{base}."


def _objects_fired_on(env: ComposeEnv, result: Result, data: Any) -> str | None:
    """E.g. "on 6 objects", "on 6 VMware VMs" when every row is of one kind. None for a partial read, which gives no
    reliable number."""
    if result.tool not in ("alerts_active", "alert_events") or not result.complete:
        return None
    rows = rows_of(data)
    ids = {row.get("item_id") for row in rows if row.get("item_id")}
    if not ids:
        return None
    return f"on {len(ids)} {table_subject(_said_context(env, result, rows), noun='objects', count=len(ids))}"


def _said_context(env: ComposeEnv, result: Result, rows: list[dict[str, Any]]) -> dict[str, Any]:
    """The context every row shares (tables.shared_context), its parent's name known to the plain-words gate."""
    shared = shared_context(result, rows)
    parent = shared.get("parent")
    name = parent.get("text") if isinstance(parent, dict) else parent
    if isinstance(name, str) and name.strip():
        env.title_names.add(one_line(name))
    return shared


#: How a listing's noun is said in a title over rows of one kind: the head the kind replaces and what stays beside
#: it; a noun not listed here is split at "objects ".
TITLE_WORDS = {"related objects": ("objects", None), "objects carrying the tag": ("objects", None)}
#: What a count counts when its rows are the objects themselves (not events or lines about them).
OBJECT_COUNTS = frozenset({"objects", "members"})


def _title_head(noun: str) -> tuple[str, str | None]:
    if noun in TITLE_WORDS:
        return TITLE_WORDS[noun]
    head, _gap, rest = noun.partition(" ")
    return (head, rest or None) if head == "objects" else (noun, None)


def _measure_named(env: ComposeEnv, result: Result) -> str | None:
    """The name of the measure a read measured, from its held ref; None when the read names none."""
    said = result.summary.get("measure") if isinstance(result.summary, dict) else None
    if not isinstance(said, dict) or not is_ref(said.get("ref"), "m"):
        return None
    try:
        return measure_name(env.store.get_measure_ref(env.ctx, str(said["ref"])))
    except Refusal:
        return one_line(said.get("label")) or None


def listing_title(env: ComposeEnv, result: Result, rows: list[dict[str, Any]], *, counted: str, noun: str,
                  count: int, on_objects: str | None = None, condition: str | None = None) -> str:
    """A table's title over a whole listing: how many of what, and whose ('8 Dell Compellent Hosts on
    compellent01'), saying once what every row shares (the rows leave it out)."""
    owners = owners_of(env, result)
    if counted in OBJECT_COUNTS:
        head, qualifier = _title_head(noun)
        said = table_subject(_said_context(env, result, rows), noun=head, count=count, qualifier=qualifier,
                             owners=owners)
        return " ".join(one for one in (str(count), said, condition or "") if one)
    return " ".join(one for one in (str(count), counted_noun(noun, count), on_objects or "", *owners, condition or "")
                    if one)


def _tested_over(tested: str, window: dict[str, Any] | None) -> str:
    """A threshold with the window it was tested over, e.g. 'with average CPU % above 25 % in the last 24 hours'."""
    label = one_line((window or {}).get("label"))
    over = f"in {label}" if label[:4].casefold() == "the " else label
    return " ".join(one for one in ("with", tested, over) if one)


def _tested_order(env: ComposeEnv, result: Result, data: Any) -> str | None:
    """The order a threshold listing's rows are shown in, e.g. 'highest average CPU % first'; None for NG's order."""
    direction = tested_direction(result, data)
    if direction is None:
        return None
    statistic = TESTED_WORDS.get(str(data["filter"]["statistic"]))
    said = " ".join(one for one in (statistic, _measure_named(env, result)) if one)
    return f"{'highest' if direction == 'desc' else 'lowest'} {said or 'value'} first"


def _kept_by(result: Result, count: int, noun: str) -> str | None:
    """E.g. '2 of the 3 reports match "schedule is daily".', so a count of what passed a filter the listing applied
    itself is never read as the whole list."""
    summary = result.summary if isinstance(result.summary, dict) else {}
    if not summary.get("filters_applied") or result.narrowed is None:
        return None
    return kept_sentence(count=count, of=result.narrowed.asked, noun=noun, by=result.narrowed.by)


def _relatives(env: ComposeEnv, result: Result, data: Any, count: int) -> str | None:
    """E.g. "esxi-04 has 7 parents: 4 Datastores, 1 Datacenter, 1 Cluster, 1 vCenter.". None for a partial read."""
    summary = result.summary if isinstance(result.summary, dict) else {}
    of, relation, kinds = summary.get("of"), summary.get("rows_are"), summary.get("available_kinds")
    if (result.tool != "relations" or not result.complete or relation not in RELATIVES or not isinstance(of, dict)
            or not isinstance(of.get("name"), str) or not isinstance(kinds, list)):
        return None
    counted = [(one.get("count"), one.get("kind")) for one in kinds if isinstance(one, dict)]
    if sum(number for number, _kind in counted if is_number(number)) != count:
        return None
    rows = rows_of(data)
    if relation == "ancestor" and not any(is_number(row.get("depth")) and row["depth"] > 1 for row in rows):
        relation = "parent"  # every ancestor NG listed is a direct parent, and is said as one
    said = []
    for number, kind in counted:
        row = next((one for one in rows if one.get("kind") == kind), {})
        label = row_label(row, "kind", env.names) if row else None
        singular, plural = kind_nouns(label, kind)
        said.append((int(number), singular, plural))
    return relatives_sentence(name=one_line(of["name"]), count=count, relation=relation, kinds=said)


def _one_kind_noun(env: ComposeEnv, result: Result, own: Selection | None, noun: str, count: int) -> str | None:
    """The count's noun when one kind covers the whole count: '4 Commvault MediaAgents', '15 FortiGate Interfaces
    with a value'; None for a count of several kinds, or of what is not the objects themselves."""
    head, rest = _title_head(noun)
    if head not in OBJECT_COUNTS:
        return None
    if own is not None and own.grains:
        grains = {(one.platform, one.kind) for one in own.grains}
    else:
        scope = result.subject.scope or {}
        grains = ({(scope["platform"], scope["kind"])} if isinstance(scope.get("platform"), str)
                  and isinstance(scope.get("kind"), str) else set())
    held = env.store.list_object_refs(env.ctx)
    labels = {(env.names.platform_label(platform) or key_words(platform),
               kind_label_of(env.names, platform, kind, held)) for platform, kind in grains}
    if len(labels) != 1:
        return None
    platform, kind = next(iter(labels))
    if not kind:
        return None
    said = join_platform_kind(platform, kind if count == 1 else plural_of(kind))
    return f"{said} {rest}" if rest else said


def _whole_counted(result: Result, asked: Selection | None) -> int | None:
    """How many objects NG counted in the set a read measured only part of; None when NG gave no count of it."""
    if result.subject.selection_ref and (asked is None or not asked.complete):
        # a held set that is not whole is read by its ids only: a page, never said beside any whole
        return None
    summary = result.summary if isinstance(result.summary, dict) else {}
    objects = summary.get("objects") if isinstance(summary.get("objects"), dict) else {}
    counts = [int(objects["asked"])] if is_number(objects.get("asked")) else []
    if asked is not None:
        counts.append(asked.total_count)
    return max(counts) if counts else None


def _inventory_count_condition(result: Result) -> str | None:
    """Name an inventory count's own predicates, including a count-only read with no stored selection."""
    args = _args(result)
    conditions = args.get("conditions")
    said = (result.summary or {}).get(CONDITION_READ) if isinstance(result.summary, dict) else None
    if result.tool == "narrow_selection" and isinstance(said, str) and said:
        return f'matching "{one_line(said)}"'  # the key it was counted by is not the one first sent
    if result.tool == "narrow_selection" and result.narrowed is not None and one_line(result.narrowed.by):
        # what the members were judged by is said, all of them passing too: the count is never the whole set's
        return f'matching "{one_line(result.narrowed.by)}"'

    if result.tool == "aggregate_objects":
        from ..tools.aggregate import AggregateTask, executed_task

        task = executed_task(result)
        if (args.get("operation") != "count" or task is None
                or task != AggregateTask.of(args).to_json()):
            return None
        conditions = task.get("conditions")
    elif result.tool != "list_objects":
        return None
    if not conditions:
        return None
    from ..tools.sets import _narrow_words  # deferred: set tools also use the composer

    by = one_line(_narrow_words({"conditions": conditions}, {}, {}))
    return f'matching "{by}"' if by else None


def grouped(result: Result) -> bool:
    """A result holding the groups an aggregate made of its set by one key."""
    summary = result.summary if isinstance(result.summary, dict) else {}
    return result.tool == "aggregate_objects" and isinstance(summary.get("group_by"), dict)


def _grouped_condition(result: Result) -> str | None:
    """The conditions the grouped task applied before grouping, said as a count says them."""
    from ..tools.aggregate import AggregateTask, executed_task
    from ..tools.sets import _narrow_words  # deferred: set tools also use the composer

    task = executed_task(result)
    if task is None or task != AggregateTask.of(_args(result)).to_json() or not task.get("conditions"):
        return None
    by = one_line(_narrow_words({"conditions": task["conditions"]}, {}, {}))
    return f'matching "{by}"' if by else None


def _group_said(env: ComposeEnv, row: dict[str, Any]) -> str:
    """A group's value as its table cell shows it: stored text as stored, a platform or kind by NG's label."""
    if isinstance(row.get("group"), str):
        return one_line(row.get("group_label")) or one_line(row["group"])
    return typed_text(row.get("group"), env.timezone)


def _kinds_counted(env: ComposeEnv, kinds: list[dict[str, Any]]) -> str:
    """'Kind A: 2, Kind B: 4', each kind by NG's platform and kind labels."""
    said = []
    for one in kinds:
        platform, kind = str(one.get("platform")), str(one.get("kind"))
        named = join_platform_kind(env.names.platform_label(platform) or key_words(platform),
                                   env.names.kind_label(platform, kind) or key_words(kind))
        said.append(f"{named}: {one.get('count')}")
    return ", ".join(said)


def _without_said(env: ComposeEnv, grouping: dict[str, Any], label: str, *, kinds: int) -> list[str]:
    """Members without a value: those of kinds that record the key apart from those of kinds that do not."""
    by_kind = [one for one in grouping.get("no_value_by_kind") or [] if isinstance(one, dict)]
    unrecorded = [one for one in by_kind if one.get("records_key") is False]
    empty = int(grouping.get("no_value") or 0) - sum(int(one.get("count") or 0) for one in unrecorded)
    said = []
    if empty > 0:
        per_kind = _kinds_counted(env, [one for one in by_kind if one not in unrecorded]) if kinds > 1 else ""
        unread = int(grouping.get("not_returned") or 0)
        said.append(f"{empty} {'has' if empty == 1 else 'have'} no {label}" + (f" ({per_kind})" if per_kind else "")
                    + (f", {unread} of them not returned by NG" if unread else ""))
    kept_as = [one for one in unrecorded if one.get("kept_as")]
    unrecorded = [one for one in unrecorded if not one.get("kept_as")]
    if kept_as:
        # the same fact under the kind's own key: said as that, never as a kind that does not record it
        apart = sum(int(one.get("count") or 0) for one in kept_as)
        keys = sorted({str(alike.get("label")) for one in kept_as for alike in one["kept_as"]
                       if isinstance(alike, dict) and alike.get("label")})
        said.append(f"{apart} {'is' if apart == 1 else 'are'} of "
                    f"{'a kind that keeps' if len(kept_as) == 1 else 'kinds that keep'} it as {' or '.join(keys)} "
                    f"instead and {'is' if apart == 1 else 'are'} not grouped here ({_kinds_counted(env, kept_as)})")
    if unrecorded:
        apart = sum(int(one.get("count") or 0) for one in unrecorded)
        said.append(f"{apart} {'is' if apart == 1 else 'are'} of "
                    f"{'a kind that does' if len(unrecorded) == 1 else 'kinds that do'} not record {label} "
                    f"({_kinds_counted(env, unrecorded)})")
    return said


def _grouping_sentence(env: ComposeEnv, rows: list[dict[str, Any]], grouping: dict[str, Any], *, kinds: int) -> str:
    """'grouped by <label> into 2 values; the largest group is <value> with 4; 3 have no <label>'."""
    label, groups = one_line(grouping.get("label")), int(grouping.get("groups") or 0)
    said = [f"grouped by {label} into {groups} {'value' if groups == 1 else 'values'}"]
    weighed = [row for row in rows if not row.get("no_value") and is_number(row.get("count"))]
    if groups > 1 and weighed:
        most = max(row["count"] for row in weighed)
        top = [_group_said(env, row) for row in weighed if row["count"] == most]
        said.append(f"the largest group is {top[0]} with {most}" if len(top) == 1 else
                    f"the largest groups are {listed_names(top)} with {most} each")
    said += _without_said(env, grouping, label, kinds=kinds)
    left = grouping.get("not_listed") if isinstance(grouping.get("not_listed"), dict) else {}
    if left.get("groups"):
        more = int(left["groups"])
        said.append(f"{more} more {'value' if more == 1 else 'values'} with {left.get('members')} objects "
                    f"{'is' if more == 1 else 'are'} not listed")
    return "; ".join(said)


def grouped_part(draft: dict[str, Any], env: ComposeEnv, run: Attempt, result: Result, data: Any) -> Part:
    """The groups of an aggregate as one table; its sentence names the key, the conditions, the total and the rest."""
    checks = run.checks
    summary = result.summary
    grouping = summary["group_by"]
    rows = rows_of(data)
    asked = asked_selection(env, result)
    count = summary.get("count")
    left = grouping.get("not_listed") if isinstance(grouping.get("not_listed"), dict) else {}
    if not is_number(count) or sum(int(row.get("count") or 0) for row in rows) + int(left.get("members") or 0) != count:
        raise Failed("R-COMPLETE", "malformed_request", f"the groups of {result.ref} do not hold its {count} members")
    count, label = int(count), one_line(grouping.get("label"))
    checks.append(f"R-SOURCE: {result.ref} from aggregate_objects, the members of {result.subject.selection_ref} "
                  f"grouped by {label}")
    checks.append(f"R-COMPLETE: each of the {count} members is in one group, {grouping.get('no_value')} in the group "
                  "without a value")
    noun = _one_kind_noun(env, result, asked, "objects", count) or "objects"
    qualifier = _scope_label(result, asked, None, env.names) if noun == "objects" else None
    complete = bool(result.complete and (asked is None or asked.complete))
    head = count_sentence(count=count, noun=noun, qualifier=qualifier, window=None, count_only=False,
                          condition=_grouped_condition(result))
    text = f"{head[:-1]}, {_grouping_sentence(env, rows, grouping, kinds=len(asked.grains) if asked else 0)}."
    if not complete:
        # the members held are not the whole set asked, so each count is a floor
        text = f"At least {text}"
    claim = new_claim(env, "count", text=text, rule="R-SOURCE R-COMPLETE", checks=checks, failed=[], passed=True,
                      rows_used=count, selection_ref=asked.ref if asked else None, result_refs=[result.ref],
                      tool=result.tool, reloaded=result.reloaded_from is not None, derived=None, window=None)
    claim.update({"count": count, "counted": "objects", "count_only": False, "complete": complete})
    config = _table_config(env, result, rows, order=grouping.get("order"), window=None)
    return Part(claim=claim, block="table", title=f"{count} {counted_noun(noun, count)} by {label}",
                badges=result_badges(result, None, selection=asked, env=env), config=config, said_above=True)


def _count(draft: dict[str, Any], env: ComposeEnv, run: Attempt, *, redirect: bool = True) -> Part:
    """The set a result was read for is context beside the count; its size is never the count itself."""
    checks = run.checks
    if redirect and _kept_nothing(env, draft):
        return _none_passed(draft, env, run)
    result, data = draft_source(env, draft, "count", checks)
    selection_hint(env, draft, result, checks)
    if grouped(result):
        return grouped_part(draft, env, run, result, data)
    if related(result):
        return related_part(draft, env, run, result, data, "count")
    own = own_selection(env, result)
    asked = asked_selection(env, result)
    summary = result.summary if isinstance(result.summary, dict) else {}
    if (table_order(result) or {}).get("cut"):
        raise Failed("R-COMPLETE", "malformed_request", f"{result.ref} is a ranking; its rows are its limit, not a "
                     f'count, so draft {{"kind": "ranking", "result_refs": ["{result.ref}"]}} instead')
    counted, noun = _counted(result)
    condition = _inventory_count_condition(result)
    read_for, read_in, not_read = _events_read_for(result)
    if read_for:
        condition = " ".join(one for one in (condition, f"for {read_for}") if one)
    count_only = False
    bin_words: str | None = None
    on_objects: str | None = None
    of_whole: int | None = None
    tested: str | None = None
    checked_of: int | None = None
    judged = _judged_in_part(env, result, own)
    partly = _partly(env, result, own, asked, data) if judged is None else None
    if result.tool in ("read_capacity_table", "read_table") and not result.complete:
        partly = {"cover": "partial", "passed": len(rows_of(data)), "undecided": 0, "ignored": 0,
                  "checked": len(rows_of(data))}
    states = _states_said(result) if judged is None and partly is None else None
    if partly is not None:
        # only what passed is said, as 'at least'; what was not checked is said beside it
        count = partly["passed"]
        if condition and count > 0 and partly["cover"] != "unknown":
            # A tool-labelled predicate is already trusted; say it once, outside the counted noun.
            if result.narrowed is not None:
                condition = f'matching "{one_line(result.narrowed.by)}"'
        else:
            noun = _passing_noun(env, result, noun, data)
        checks.append(f"R-COMPLETE: {result.ref} is {partly['cover']}: {count} passed is said as at least, never as "
                      "a total or as none")
    elif judged is not None:
        # a count of what the narrowing decided, never of the whole set
        count = judged["passed"]
        noun = "objects that passed"
        bin_words = (f"of the {judged['compared']} that could be compared; {judged['unjudged']} could not be "
                     "compared")
        checks.append(f"R-COMPLETE: every member of the whole set {own.origin.derived_from[0]} was judged: "
                      f"{judged['passed']} passed, {judged['compared'] - judged['passed']} did not, "
                      f"{judged['unjudged']} could not be compared")
    elif (isinstance(data, dict) and data.get("count_only")) or summary.get("count_only"):
        held = data.get("count") if isinstance(data, dict) and "count" in data else summary.get("count")
        if not (is_number(held) and held >= 0):
            raise Failed("R-COUNT-ONLY", "malformed_request", f"{result.ref} holds no count")
        count, count_only = int(held), True
        checks.append("R-COUNT-ONLY: NG counted without reading rows")
    elif result.tool == "pick_from_result":
        # counts only the objects of the fullest bin it chose
        picked = (rows_of(data, "rows") or [None])[0]
        held_bin = picked.get("bin") if isinstance(picked, dict) else None
        if not (isinstance(held_bin, dict) and is_number(picked.get("value"))
                and is_number(held_bin.get("lower")) and is_number(held_bin.get("upper"))):
            raise Failed("R-DERIVED", "malformed_request", f"{result.ref} picked no bin; a pick counts only the "
                                                           "objects of the bin it chose")
        group = picked.get("group") if isinstance(picked.get("group"), dict) else {}
        unit = printable_unit(group.get("unit"), shortcut=group.get("unit_shortcut"))
        key = unit_key_of(group.get("unit")) if printable_unit(group.get("unit")) == unit else None
        count, noun = int(picked["value"]), "objects"
        span = spoken_span(held_bin["lower"], held_bin["upper"], unit, unit_key=key, dash="-")
        bin_words = f"in the fullest bin, {span}"
        source = (summary.get("derived") or {}).get("from_result")
        checks.append(f"R-DERIVED: the fullest bin, picked by code from {source}")
    elif result.tool in ("alert_events", "alerts_active", "logs", "platform_events"):
        # counts events, not rows per object - "1 active alert rule" over six rows is one rule on six objects
        held = data if isinstance(data, dict) else {}
        events = held.get("events")
        if is_number(held.get("count")) and result.tool == "platform_events":
            count = int(held["count"])
            checks.append(f"R-COMPLETE: the events {result.ref} counted over what it read"
                          + (f", for {read_for}" if read_for else ""))
        elif is_number(held.get("count")):
            count = int(held["count"])
            checks.append(f"R-COMPLETE: NG's own count in {result.ref}")
        elif isinstance(events, list) and result.complete:
            count = len(events)
            checks.append(f"R-COMPLETE: every event of {result.ref}, which is complete")
        elif result.complete:
            count = len(rows_of(data))
            checks.append(f"R-COMPLETE: every row of {result.ref}, which is complete")
        else:
            raise Failed("R-COMPLETE", "malformed_request", f"{result.ref} holds only part of what it counts")
        on_objects = _objects_fired_on(env, result, data)
    elif result.tool == "configuration_changes" and is_number(summary.get("count")):
        # NG counts the whole window itself, and the tool keeps no count when the set read was not whole
        count = int(summary["count"])
        checks.append(f"R-COMPLETE: NG's own total in {result.ref}")
    elif result.tool == "read_metrics":
        if isinstance(_args(result).get("ordering"), dict):
            raise Failed("R-COMPLETE", "malformed_request", f"{result.ref} is a ranking; its rows are its limit, "
                                                            "not a count")
        rows = rows_of(data, "rows")
        count = len({row.get("item_id") for row in rows if is_number(row.get("value"))})
        measured = _measure_named(env, result)
        tested = _filter_words(env, result, data)
        # what passed is named by the condition tested and any other listing by its measure, so two never read alike
        noun = (f"objects with {tested}" if tested else "objects that passed" if _args(result).get("filter")
                else f"objects with a value of {measured}" if measured else "objects with a value")
        if _args(result).get("filter") and result.narrowed is not None and result.narrowed.asked > count:
            checked_of = result.narrowed.asked
        if result.complete:
            checks.append(f"R-COMPLETE: the objects with a value in {result.ref}, which measured the whole set")
        else:
            # a read of part of a set NG counted is said as that part beside NG's count, never as the whole
            of_whole = _whole_counted(result, asked)
            if of_whole is None or of_whole <= count:
                raise Failed("R-COMPLETE", "malformed_request", f"{result.ref} did not measure the whole set")
            checks.append(f"R-COMPLETE: {result.ref} measured part of the {of_whole} objects NG counted; its {count} "
                          "with a value are said as that part")
    elif result.tool == "distribution":
        raw = data.get("histograms") if isinstance(data, dict) else None
        count = sum(int(one.get("measured_count") or 0) for one in raw or [] if isinstance(one, dict))
        if not result.complete:
            raise Failed("R-COMPLETE", "malformed_request", f"{result.ref} did not measure the whole set")
        checks.append(f"R-COMPLETE: the measured objects of {result.ref}")
    elif own is not None and own.complete:
        count = own.total_count
        checks.append(f"R-COMPLETE: the whole of {own.ref}, the set {result.ref} made")
    elif is_number(summary.get("count")) and (result.tool in NG_TOTAL_TOOLS or result.complete):
        count = int(summary["count"])
        checks.append(f"R-COMPLETE: NG's own total in {result.ref}" if result.tool in NG_TOTAL_TOOLS
                      else f"R-COMPLETE: the count of {result.ref}, which is complete")
    elif result.complete:
        rows = rows_of(data)
        ids = [row.get("item_id") for row in rows]
        count = len(set(ids)) if rows and all(ids) else len(rows)
        checks.append(f"R-COMPLETE: every row of {result.ref}, which is complete")
    else:
        raise Failed("R-COMPLETE", "malformed_request", f"{result.ref} holds only part of the set; its rows are not "
                                                        "a count")
    window = window_of(result, checks, required=False)
    selection = own or asked
    badges = result_badges(result, window, selection=selection, env=env)
    derived = summary.get("derived") if isinstance(summary.get("derived"), dict) else None
    if derived is not None:
        derived = {"operation": derived.get("operation"), "from_result": derived.get("from_result")}
        if derived["operation"] not in ("intersect", "subtract", "union", "narrow", "bin_count", "max", "min",
                                        "first", "last", "at_time", "position", "delta"):
            derived = None
    common = dict(selection_ref=selection.ref if selection else None, result_refs=[result.ref], tool=result.tool,
                  reloaded=result.reloaded_from is not None, derived=derived, window=window)
    if partly is not None and (count == 0 or partly["cover"] == "unknown"):
        claim = new_claim(env, "count", text=_partly_said(partly, counted_noun(noun, 2)),
                          rule="R-SOURCE R-COMPLETE", checks=checks, failed=[], passed=True, rows_used=0, **common)
        claim.update({"count": 0, "counted": counted, "count_only": False, "complete": False})
        return _text_part(claim, badges=badges)
    if count == 0 and judged is not None and result.empty is not None:
        # the narrowing's own statement names the members not compared
        checks.append("R-EMPTY-STATEMENT: the statement of the narrowing, which names the members not compared")
        claim = new_claim(env, "count", text=result.empty.statement, rule="R-SOURCE R-EMPTY-STATEMENT R-COMPLETE",
                          checks=checks, failed=[], passed=True, rows_used=0, **common)
        claim.update({"count": 0, "counted": counted, "count_only": False, "complete": False})
        return _text_part(claim, badges=badges)
    if count == 0:
        said = _zero_checks(result, own, asked, checks, "R-COUNT-ZERO")
        text, nothing = ((_empty_set_text(env, result, asked, said["statement"]), None) if set_was_empty(result)
                         else _nothing_said(env, result, None, asked, statement=said["statement"]))
        about = _empty_for(env, result, data)
        elsewhere = kinds_holding_the_word(result)
        if elsewhere:
            checks.append("R-EMPTY-STATEMENT: kinds whose label has the listed kind's word hold objects; said beside")
            text = f"{end_sentence(text)} {elsewhere}"
        claim = new_claim(env, "count", text=text, rule="R-SOURCE R-COUNT-ZERO R-EMPTY-STATEMENT "
                          "R-COMPLETE R-KIND-VALID", checks=checks, failed=[], passed=True, rows_used=0,
                          object_refs=about, **common)
        claim.update({"count": 0, "counted": counted, "count_only": count_only, "complete": True})
        part = _text_part(claim, badges=badges, covers=about)
        part.nothing = nothing if nothing is not None and nothing["said"] == claim["text"] else None
        return part
    kept = None if bin_words or partly is not None else _kept_by(result, count, noun)
    one_kind = None if bin_words or kept or states else _one_kind_noun(env, result, own or asked, noun, count)
    qualifier = bin_words or states or (None if one_kind else _scope_label(result, own, asked, env.names))
    if checked_of is not None:
        # what passed a threshold is said beside how many it was checked from, as the title says it
        qualifier = "; ".join(one for one in (qualifier, f"of the {checked_of} checked") if one)
    if of_whole is not None:
        qualifier = f"of the {of_whole} objects asked"
    if on_objects:
        qualifier = "; ".join(one for one in (on_objects, qualifier) if one)
    text = (_relatives(env, result, data, count) or kept
            or count_sentence(count=count, noun=one_kind or noun, qualifier=qualifier, window=window,
                              count_only=count_only, at_least=_not_checked(partly) if partly else None,
                              condition=condition))
    if (read_in or not_read) and text.endswith("."):
        text = text[:-1] + (f", read in {read_in}" if read_in else "") + "".join(f"; {one}" for one in not_read) + "."
    complete = (bool(result.complete and (selection is None or selection.complete)) or count_only) \
        and partly is None
    claim = new_claim(env, "count", text=text, rule="R-SOURCE " + ("R-COUNT-ONLY" if count_only else "R-COMPLETE"),
                      checks=checks, failed=[], passed=True, rows_used=None if count_only else count, **common)
    claim.update({"count": count, "counted": counted, "count_only": count_only, "complete": complete})
    if summary.get("presentation") == "number":
        return _text_part(claim, badges=badges)
    rows = [] if count_only else in_shown_order(result, data, rows_of(data))
    title = f"{count} {counted_noun(noun, count)}" + (f" {on_objects}" if on_objects else "")
    if partly is not None:
        title = f"At least {title}"
    if rows and result.shape in ("rows", "relations") and already_shown_whole(env, result, len(rows)):
        # "show more" over a list the person already has whole: nothing is drawn again
        return all_shown_part(env, result, len(rows), selection_ref=selection.ref if selection else None)
    if rows and result.shape in ("rows", "relations"):
        order = _tested_order(env, result, data) or (own.order.label if own is not None else (
            summary.get("order") if isinstance(summary.get("order"), str) else None))
        config = _table_config(env, result, rows, order=order, window=window,
                               palette="alerts" if result.tool in ("alerts_active", "alert_events")
                               else "health" if result.tool == "health" else None)
        if len(rows) < count:
            # the title says both numbers, so "Show all" ending at the rows kept is never read as the count
            title += f", {len(rows)} listed"
        elif of_whole is not None:
            title += f", of {of_whole} asked"
        elif partly is None:
            title = listing_title(env, result, rows, counted=counted, noun="objects" if tested else noun, count=count,
                                  on_objects=on_objects, condition=_tested_over(tested, window) if tested else None)
        else:
            title += f", not all checked ({_not_checked(partly)})"
        if judged is None and partly is None and result.narrowed is not None and result.narrowed.asked > count:
            # what passed a filter is never read as the whole set it was checked from
            title += f", of {result.narrowed.asked} checked"
        if config.get("offset"):
            shown = len(config["rows_inline"])
            title += f", rows {config['offset'] + 1}-{config['offset'] + shown} of {len(rows)}"
        if condition:
            title += f" {condition}"
        return Part(claim=claim, block="table", title=title, badges=badges, config=config,
                    covers=_record_covers(result, whole=complete and len(rows) >= count
                                          and (result.narrowed is None or not result.narrowed.outside)))
    if one_kind:
        # the block is named by what was counted, as the sentence names it
        title = ("At least " if partly is not None else "") + f"{count} {one_kind}" + (
            f" {on_objects}" if on_objects else "")
    if condition:
        title += f" {condition}"
    config = {"subject": label_only(qualifier or one_kind or noun, ref=selection.ref if selection else None),
              "measure": None, "window": window_label(window),
              "value": {"number": count, "unit": None, "text": str(count)}, "at": None, "delta": None,
              "status": None, "status_palette": None}
    return Part(claim=claim, block="value", config=config, title=title, badges=badges)


#: Readers whose rows name the object, platform and kind of each event, recorded change or health history; log lines
#: name none.
RECORD_READERS = ("alert_events", "alerts_active", "platform_events", "configuration_changes", "health_history")


def _record_covers(result: Result, *, whole: bool) -> list[str]:
    """Listed records read for one object answer for it; over several, only a whole listing shows each one's."""
    read_for = list(result.subject.object_refs) if result.tool in RECORD_READERS else []
    return read_for if whole or len(read_for) == 1 else []


def absence_draft(draft: dict[str, Any], env: ComposeEnv, composed: Composed) -> None:
    if _detected(env, draft):
        attempt(env, composed, draft, lambda run: _events(draft, env, run))
        return
    if verdict_draft(env, draft):
        attempt(env, composed, draft, lambda run: _health_verdict(draft, env, run))
        return
    no_state = _no_state_absence(env, draft)
    if no_state is not None:
        # held objects NG's status page has no row for are said once, in the verdict of that read
        ref, first = no_state
        composed.notes.append(f"an absence of an object {ref} has no row for was said in that read's verdict")
        if first:
            verdict = {"kind": "count", "result_refs": [ref]}
            attempt(env, composed, verdict, lambda run: _health_verdict(verdict, env, run))
        return
    many = _one_of_many_missing(env, draft)
    if many is not None:
        # objects one state read came back without are said once, as that read's overview
        result, first = many
        counted = any(isinstance(one, dict) and one.get("kind") == "count"
                      and result.ref in (one.get("result_refs") or []) for one in env.drafts)
        if first and not counted:
            composed.notes.append(f"absences of several objects {result.ref} came back without were said as its "
                                  "overview")
            attempt(env, composed, {"kind": "count", "result_refs": [result.ref], "subject": draft.get("subject")},
                    lambda run: _count({"kind": "count", "result_refs": [result.ref],
                                        "subject": {"object_refs": [], "selection_ref": None}}, env, run))
        return
    if not _kept_nothing(env, draft):
        said = _said_per_object(env, draft)
        if said is not None:
            kind, redrafts = said
            composed.notes.append(f"an absence drafted over rows of {redrafts[0]['result_refs'][0]} was said as "
                                  f"{kind}, the answer its read gives per object")
            for one in redrafts:
                PER_OBJECT_COMPOSERS[kind](one, env, composed)
            return
    before = len(composed.parts)
    attempt(env, composed, draft, lambda run: _absence(draft, env, run))
    _ask_near_names(env, composed, composed.parts[before:])


def _ask_near_names(env: ComposeEnv, composed: Composed, made: list[Part]) -> None:
    """Names close to one nothing wears are offered right after the absence that says so, never answered for it."""
    other_question = any(isinstance(one, dict) and one.get("kind") == "question"
                         and isinstance(one.get("question"), dict)
                         and one["question"].get("why") != "near_name" for one in env.drafts)
    for part in made:
        claim = part.claim
        empty = claim.get("kind") == "absence" or (claim.get("kind") == "count" and claim.get("count") == 0
                                                   and claim.get("complete") is True)
        if not empty or not (claim.get("verification") or {}).get("passed"):
            continue
        for ref in (claim.get("source") or {}).get("result_refs") or []:
            try:
                result = env.store.get_result(env.ctx, str(ref))
            except Refusal:
                continue
            near = _near_names_of(env, result)
            if not near:
                continue
            query = _args(result).get("query")
            if env._question_made or other_question:
                already = any(one.claim.get("kind") == "question" and one.claim.get("why") == "near_name"
                              and result.ref in (one.claim.get("source") or {}).get("result_refs", [])
                              for one in composed.parts)
                if already:
                    continue
                held_labels = [label_parts(Merged(kept=one), env.names) for one in near]
                labels = distinct_labels([(base, extras, None) for base, extras in held_labels],
                                         containers=[one.containers for one in near], names=env.names,
                                         platforms=[one.platform for one in near], ids=False)
                shown = [f"{labels.count(label)} objects named {label}" if labels.count(label) > 1 else label
                         for label in dict.fromkeys(labels)]
                claim["text"] = f"{end_sentence(claim['text'])} Similar names (not confirmed): {listed_names(shown)}."
                claim["verification"]["checks"].append(f"R-SOURCE: {result.ref} offers these near-name candidates")
                part.nothing = None
                continue
            asked = question_part(env, composed, why="near_name", options=[{"object_ref": one.ref} for one in near],
                                  allow_free_text=True, result_refs=[result.ref], alone=False,
                                  checks=[f"{result.ref} found no object of the name; names close to it are asked "
                                          "about, never read in its place"],
                                  phrase=str(query) if isinstance(query, str) and query.strip() else None)
            if asked is not None:
                composed.parts.append(asked)
            return


#: The claim kinds a read gives for each object it holds a row of: an absence over such rows is said as that kind.
PER_OBJECT_KINDS = ("forecast", "recommendation", "state")


def _said_per_object(env: ComposeEnv, draft: dict[str, Any]) -> tuple[str, list[dict[str, Any]]] | None:
    """An absence drafted over a read that holds rows is said as what the read gives per object (a forecast, advice,
    a state), one draft per object; None when the read is truly empty or gives no such answer."""
    refs = draft.get("result_refs") or []
    if draft.get("kind") != "absence" or not refs or not is_ref(refs[0], "r"):
        return None
    try:
        result = env.store.get_result(env.ctx, refs[0])
    except Refusal:
        return None
    read = checked_read(env, result.ref)
    if isinstance(read, Refusal):
        return None
    result, data = read
    kinds = [kind for kind in PER_OBJECT_KINDS if result.tool in tools_for_kind(kind)]
    if result.empty is not None or len(kinds) != 1:
        return None
    named = [str(one) for one in (draft.get("subject") or {}).get("object_refs") or [] if is_ref(one, "o")]
    targets: list[str] = []
    for ref in named:
        try:
            obj = env.store.get_object_ref(env.ctx, ref)
        except Refusal:
            return None
        if _came_back_without(result, data, obj):
            return None  # the read truly holds nothing for it: that absence is said as it is
        targets.append(obj.ref)
    if not named:
        held = [held_object_of(env, row) for row in rows_of(data)]
        if None in held:
            return None  # said for some rows only, the rest of the read would go unsaid
        targets = list(dict.fromkeys(one.ref for one in held if one is not None))
        if not 1 <= len(targets) <= INLINE_ROWS:
            return None
    return kinds[0], [{"kind": kinds[0], "result_refs": [result.ref],
                       "subject": {"object_refs": [ref], "selection_ref": None}, "row": {"object_ref": ref}}
                      for ref in targets]


def _kept_nothing(env: ComposeEnv, draft: dict[str, Any]) -> bool:
    """A narrowing that judged everything and kept none is none_passed, whatever kind of claim was drafted over it."""
    refs = draft.get("result_refs") or []
    if not refs or not is_ref(refs[0], "r"):
        return False
    try:
        result = env.store.get_result(env.ctx, refs[0])
    except Refusal:
        return False
    narrowed = result.narrowed
    return (result.tool in tools_for_kind("none_passed") and narrowed is not None and result.empty is not None
            and narrowed.asked > 0 and narrowed.outside == narrowed.asked
            and bool(_filters(result, own_selection(env, result))))


def _came_back_without(result: Result, data: Any, obj: ObjectRef) -> bool:
    if obj.item_id not in result.missing_ids:
        return False
    rows = rows_of(data, "rows") or rows_of(data, "series") or rows_of(data)
    return not any(row.get("item_id") == obj.item_id and (is_number(row.get("value")) or row.get("points"))
                   for row in rows)


def _empty_for(env: ComposeEnv, result: Result, data: Any) -> list[str]:
    """The objects an empty answer is about, from the read itself: all it was read for, or those it lacks."""
    held = []
    for ref in result.subject.object_refs:
        try:
            held.append(env.store.get_object_ref(env.ctx, ref))
        except Refusal:
            continue
    if result.empty is None:
        held = [one for one in held if _came_back_without(result, data, one)]
    return [one.ref for one in held]


def _missing_properties(env: ComposeEnv, result: Result, data: Any, obj: ObjectRef) -> list[str]:
    """The asked properties NG did not return for this object (all of them when it returned no row of it)."""
    asked = sorted(_asked_properties(env, result))
    row = next((one for one in rows_of(data) if one.get("item_id") == obj.item_id), None)
    held = row.get("properties") if isinstance(row, dict) and isinstance(row.get("properties"), dict) else {}
    return [one for one in asked if one not in held] or asked


#: The most objects of one absence whose missing data is explained, one sentence each.
WHY_SAID = 3


def _why_no_data(env: ComposeEnv, result: Result, data: Any, refs: list[str],
                 checks: list[str]) -> tuple[str | None, str | None]:
    """Why NG has no data of these objects, from NG's own data status the read kept (a lost connection, a failing
    collection, no connection at all); (sentences, NG's reason). Nothing when the read kept no such facts."""
    if result.tool == CAPACITY_ROW_TOOL:
        grains: set[tuple[Any, Any]] | None = set() if refs else None
        for ref in refs:
            try:
                obj = env.store.get_object_ref(env.ctx, ref)
            except Refusal:
                continue
            grains.add((obj.platform, obj.kind))
        return _kinds_said_without(result, grains, checks), None
    if result.tool not in ("read_series", "read_metrics"):
        return None, None
    measure = None
    for ref in measures_read(result)[:1]:
        try:
            measure = measure_name(env.store.get_measure_ref(env.ctx, ref))
        except Refusal:
            measure = None
    said: list[str] = []
    reason = None
    for ref in refs[:WHY_SAID]:
        try:
            obj = env.store.get_object_ref(env.ctx, ref)
        except Refusal:
            continue
        fact = fact_for(data, obj.item_id)
        sentence = why_sentence({**fact, "name": obj.name} if fact else None, env.timezone, measure)
        if sentence:
            said.append(sentence)
            reason = reason or (fact or {}).get("why")
            env.title_names.update(names_said([fact]))
    if said:
        checks.append(f"R-COLLECTION: why {result.ref} holds no data is said from NG's own data status kept with it")
    return " ".join(said) or None, reason


def _same_quantity(unit: str | None, other: str | None) -> bool:
    return bool(unit) and (unit == other or quantity_of(unit) is not None and quantity_of(unit) == quantity_of(other))


def _offered_beside(env: ComposeEnv, keys: list[str],
                    grains: list[tuple[str, str]]) -> dict[tuple[str, str, str], list[MeasureRef]]:
    """Per property key and grain, the metrics that the same capabilities word offered beside it, in its unit."""
    held = env.store.list_measure_refs(env.ctx)
    out: dict[tuple[str, str, str], dict[str, MeasureRef]] = {}
    for prop in held:
        grain, word = (prop.grain.platform, prop.grain.kind), prop.origin.offered_under
        if prop.measure_kind != "property" or prop.key not in keys or grain not in grains or not word:
            continue
        for one in held:
            if (one.measure_kind == "metric" and (one.grain.platform, one.grain.kind) == grain
                    and one.origin.offered_under == word and _same_quantity(prop.unit, one.unit)):
                out.setdefault((str(prop.key), *grain), {})[one.ref] = one
    return {key: list(found.values()) for key, found in out.items()}


#: The tool that reads NG's capacity row of each object, the row NG's Capacity page shows.
CAPACITY_ROW_TOOL = "capacity_forecast"


def _capacity_row_keys(env: ComposeEnv, keys: list[str], grains: list[tuple[str, str]]) -> list[str]:
    """The keys of sizes NG names as capacity, kept in NG's capacity row; none while no count rests on its tool."""
    if not keys or CAPACITY_ROW_TOOL not in tools_for_kind("count"):
        return []
    from ..tools.state import CAPACITY_WORD  # the tools load with the registry, not with the composer
    sized = {str(one.key) for one in env.store.list_measure_refs(env.ctx)
             if one.measure_kind == "property" and one.key in keys and (one.grain.platform, one.grain.kind) in grains
             and quantity_of(one.unit) == "data amount" and CAPACITY_WORD in words_of(one.key)}
    return [key for key in keys if key in sized]


def _metric_not_read(env: ComposeEnv, result: Result, data: Any, obj: ObjectRef | None,
                     selection: Selection | None) -> None:
    """R-EMPTY-STATEMENT: a property NG did not return is no absence of a quantity the kind measures."""
    summary = result.summary if isinstance(result.summary, dict) else {}
    if result.tool != "read_properties" or summary.get("every_property") is not False:
        return
    if obj is not None:
        if result.empty is None and not _came_back_without(result, data, obj):
            return
        unreturned, grains = _missing_properties(env, result, data, obj), [(obj.platform, obj.kind)]
    elif result.empty is None:
        return
    else:
        held = summary.get("not_returned") if isinstance(summary.get("not_returned"), dict) else {}
        unreturned = [str(key) for key, count in held.items() if is_number(count) and count > 0]
        grains = [(str(row.get("platform") or ""), str(row.get("kind") or "")) for row in rows_of(data)]
        grains += [(one.platform, one.kind) for one in (selection.grains if selection is not None else [])]
    from ..tools.identity import kept_as_metric  # the tools load with the registry, not with the composer
    tctx = ToolCtx(call=env.ctx, sentence=None, catalog=env.catalog, now=env.clock)  # type: ignore[arg-type]
    kept = kept_as_metric(tctx, env.store, grains, unreturned)
    same_key = list(dict.fromkeys(one.key for one in kept))
    beside = _offered_beside(env, [key for key in unreturned if key not in same_key], grains)
    keys = [key for key in unreturned if key in same_key or any(one[0] == key for one in beside)]
    if not keys:
        return
    # a size NG's capacity row keeps is read from that row: a metric beside it in the same unit may be another size
    in_row = _capacity_row_keys(env, [key for key in keys if key not in same_key], grains)
    beside = {key: metrics for key, metrics in beside.items() if key[0] not in in_row}
    labels = {one["key"]: one["label"] for one in summary.get("property_refs") or []
              if isinstance(one, dict) and isinstance(one.get("key"), str) and one.get("label")}

    def said(of: list[str]) -> str:
        return listed_names([labels.get(key) or key.replace("_", " ") for key in of])

    told: list[str] = []
    if kept:
        refs = list(dict.fromkeys(one.ref for one in kept if one.ref))
        read = (f"measure_ref {', '.join(refs)}" if refs else
                "the metric of the same key, offered by capabilities with kind_of metrics")
        where = ", ".join(dict.fromkeys(f"{one.platform}/{one.kind}" for one in kept))
        told.append(f"{where} keeps {', '.join(same_key)} under the same key as a metric ({read})")
    grouped: dict[tuple[str, ...], tuple[list[MeasureRef], list[str]]] = {}
    for (key, *_grain), metrics in beside.items():
        grouped.setdefault(tuple(one.ref for one in metrics), (metrics, []))[1].append(key)
    for metrics, props in grouped.values():
        told.append(f"for {', '.join(props)}, the same capabilities word {metrics[0].origin.offered_under!r} offered "
                    f"what {metrics[0].grain.platform}/{metrics[0].grain.kind} measures in the same unit, which may "
                    "be the same quantity under another key: "
                    + ", ".join(f"{measure_name(one)} (measure_ref {one.ref})" for one in metrics))
    if in_row:
        told.append(f"{', '.join(in_row)} {'is a size' if len(in_row) == 1 else 'are sizes'} NG names as capacity, "
                    "and NG's capacity row of each object holds the sizes its Capacity page shows")
    over = (f"subject selection_ref {selection.ref}" if selection is not None
            else f"subject object_refs {', '.join(result.subject.object_refs)}" if result.subject.object_refs
            else "over the same subject")
    others = [key for key in unreturned if key not in keys]
    rest = (f"; for {', '.join(others)}, capabilities with kind_of metrics and the person's word lists what the kind "
            "measures" if others else "")
    steps: list[str] = []
    if kept or beside:
        steps.append(f"read with read_metrics the ones that give what the person asked, one measure_ref per read, "
                     f"period latest, {over}, and draft over those reads")
    if in_row:
        steps.append(f"read {CAPACITY_ROW_TOOL} over {over} and draft one count over that read, whose table holds "
                     "the sizes of every object; if its rows hold none of them, capabilities with kind_of metrics "
                     "and the person's word lists what the kind measures")
    on_metric = [key for key in keys if key in same_key]
    may_be = [key for key in keys if key not in same_key and key not in in_row]
    missing = ([f"NG measures {said(on_metric)} as {'a metric' if len(on_metric) == 1 else 'metrics'} too"]
               if on_metric else [])
    missing += [f"NG may measure {said(may_be)} as metrics under other keys"] if may_be else []
    missing += [f"NG's capacity row may hold {said(in_row)}"] if in_row else []
    one_read = len(keys) == 1 or not (on_metric or may_be)
    step = "; ".join(steps)
    raise Failed("R-EMPTY-STATEMENT", "malformed_request",
                 f"{result.ref} is no absence of {', '.join(keys)}: NG did not return the propert"
                 f"{'y' if len(keys) == 1 else 'ies'}, but NG {'may keep' if may_be else 'keeps'} "
                 f"{'it' if len(keys) == 1 else 'them'} elsewhere: {'; '.join(told)}. "
                 f"{step[:1].upper()}{step[1:]}{rest}",
                 missing=f"{'; '.join(missing)}, and {'that was' if one_read else 'those were'} not read")


def _absence(draft: dict[str, Any], env: ComposeEnv, run: Attempt) -> Part:
    checks = run.checks
    if _kept_nothing(env, draft):
        return _none_passed(draft, env, run)
    named = list((draft.get("subject") or {}).get("object_refs") or [])
    obj = run.subject(named[0]) if named else None
    result, data = draft_source(env, draft, "absence", checks)
    kept = result.summary.get("kept_in_records") if isinstance(result.summary, dict) else None
    if result.tool == "read_properties" and isinstance(kept, dict) and kept:
        # the asked keys are fields of records NG keeps in another property: not returned is no absence of them
        where = ", ".join(sorted(kept))
        raise Failed("R-EMPTY-STATEMENT", "malformed_request",
                     f"{result.ref} did not return them because NG keeps them inside the records of {where}: read "
                     f"those records with read_properties rows {{property: {sorted(kept)[0]}}} and answer from them",
                     missing=f"NG keeps these values inside the records of {where}, which were not read")
    instead = _partly_instead(draft, env, run, result, data) if obj is None else None
    if instead is not None:
        return instead
    covered = [obj.ref] if obj is not None else _empty_for(env, result, data)
    if obj is None and covered:
        checks.append(f"R-SUBJECT: the object{'s are' if len(covered) > 1 else ' is'} read from {result.ref}, not "
                      "from the draft")
        if len(covered) == 1:
            obj = run.subject(covered[0])
    selection_hint(env, draft, result, checks)
    own, asked = own_selection(env, result), asked_selection(env, result)
    selection = own or asked
    _metric_not_read(env, result, data, obj, selection)
    if obj is not None:
        if not (_about(env, result, obj) or _offer_covers(result, obj)):
            raise Failed("R-ROW-FOR-TARGET", "malformed_request", f"{result.ref} was not read for {obj.name}",
                         missing=f"not for {obj.name}")
        checks.append(f"R-ROW-FOR-TARGET: {result.ref} was read for {obj.name}")
        if result.empty is None:
            if _came_back_without(result, data, obj):
                return _object_absence(env, result, data, obj, selection, checks)
            raise Failed("R-EMPTY-STATEMENT", "malformed_request", f"{result.ref} holds data for {obj.name}; it is "
                                                                   "not an empty answer for it")
    said = _zero_checks(result, own, asked, checks, "R-EMPTY-STATEMENT")
    scope = _scope_label(result, own, asked, env.names)
    checked_kind = f"{result.tool}: {obj.kind if obj is not None else scope or 'as asked'}"
    count = one_of(env, obj) if obj is not None else None
    if count:
        checks.append(f"R-CARDINALITY: the words matched {count} objects; the claim covers one")
    text, nothing = ((_empty_set_text(env, result, asked, said["statement"]), None)
                     if not named and set_was_empty(result)
                     else _nothing_said(env, result, obj, asked, statement=said["statement"]))
    why, ng_said = _why_no_data(env, result, data, covered, checks)
    if why:
        text = f"{end_sentence(text)} {why}"
    elsewhere = kinds_holding_the_word(result)
    if elsewhere:
        checks.append("R-EMPTY-STATEMENT: kinds whose label has the listed kind's word hold objects; said beside")
        text = f"{end_sentence(text)} {elsewhere}"
    claim = new_claim(env, "absence", text=text, rule="R-SOURCE R-EMPTY-STATEMENT R-COMPLETE "
                      "R-KIND-VALID", checks=checks, failed=[], passed=True,
                      object_refs=covered, selection_ref=selection.ref if selection else None,
                      count_found=obj.candidates_found if obj else None, result_refs=[result.ref], tool=result.tool,
                      rows_used=0, reloaded=result.reloaded_from is not None,
                      window=window_of(result, checks, required=False))
    claim.update({**said, "checked": {"kind": checked_kind, "complete": True, "filters": []}})
    if ng_said and not claim.get("reason"):
        claim["reason"] = ng_said
    badges = result_badges(result, claim["window"], env=env)
    if count and obj is not None:
        # the statement stays the tool's own words; that it is about one of several objects is said beside it
        badges.append({"kind": "note", "text": f"{told_apart(env, obj)} is one of {count} found"})
    part = _text_part(claim, covers=covered, badges=badges)
    part.nothing = nothing if nothing is not None and nothing["said"] == claim["text"] else None
    return part


def _object_absence(env: ComposeEnv, result: Result, data: Any, obj: ObjectRef, selection: Selection | None,
                    checks: list[str]) -> Part:
    """One object a read came back without, while other objects of the same read got data."""
    checks.append(f"R-EMPTY-STATEMENT: {obj.name} is among the objects {result.ref} returned nothing for")
    missing = _missing_properties(env, result, data, obj) if result.tool == "read_properties" else None
    key = f"{result.tool}/objects"
    statement, does_not_mean = EMPTY_MEANINGS.get(key) or EMPTY_MEANINGS.get(result.tool) or (
        "Nothing was returned for this object.", ())
    text, nothing = _nothing_said(env, result, obj, None, statement=None, properties=missing)
    why, ng_said = _why_no_data(env, result, data, [obj.ref], checks)
    if why:
        text = f"{end_sentence(text)} {why}"
    count = one_of(env, obj)
    if count:
        checks.append(f"R-CARDINALITY: the words matched {count} objects; the claim covers one")
    claim = new_claim(env, "absence", text=text, rule="R-SOURCE R-ROW-FOR-TARGET R-EMPTY-STATEMENT", checks=checks,
                      failed=[], passed=True, object_refs=[obj.ref],
                      selection_ref=selection.ref if selection else None, count_found=obj.candidates_found,
                      result_refs=[result.ref], tool=result.tool, rows_used=0,
                      reloaded=result.reloaded_from is not None, window=window_of(result, checks, required=False))
    claim.update({"statement": statement, "does_not_mean": list(does_not_mean), "reason": ng_said,
                  "checked": {"kind": f"{result.tool}: {obj.kind}", "complete": True, "filters": []}})
    # the other objects' own claims cover the rest of the read; this one is only about the missing object
    badges = result_badges(result, claim["window"], env=env, whole_set=False)
    if count:
        badges.append({"kind": "note", "text": f"{told_apart(env, obj)} is one of {count} found"})
    part = _text_part(claim, covers=[obj.ref], badges=badges)
    part.nothing = nothing if nothing is not None and nothing["said"] == claim["text"] else None
    return part


#: How a threshold filter's operator is said.
OP_WORDS = {"gt": "above", "ge": "at or above", "lt": "below", "le": "at or below", "eq": "equal to"}


#: How the statistic a threshold tested is said (read_metrics data.filter).
TESTED_WORDS = {"avg": "average", "max": "peak", "min": "lowest", "last": "latest"}


def _filter_words(env: ComposeEnv, result: Result, data: Any = None) -> str | None:
    """E.g. "average CPU usage above 25 %": what the read says it tested, else what its call asked."""
    args = _args(result)
    held = args.get("filter")
    if result.tool != "read_metrics" or not isinstance(held, dict) or held.get("op") not in OP_WORDS:
        return None
    try:
        measure = env.store.get_measure_ref(env.ctx, str(args.get("measure_ref")))
    except Refusal:
        return None
    if not is_number(held.get("value")):
        return None
    unit = unit_said(printed_unit(held.get("unit"), measure))
    # a threshold is said exactly as given, never rounded or converted
    threshold = (OP_WORDS[held["op"]], f"{plain_number(held['value'], 15)} {unit}" if unit
                 else plain_number(held["value"], 15))
    tested = data.get("filter") if isinstance(data, dict) else None
    if isinstance(tested, dict) and tested.get("statistic") in TESTED_WORDS:
        return " ".join((TESTED_WORDS[tested["statistic"]], measure_name(measure), *threshold))
    if isinstance(tested, dict) and tested.get("sample") in ("any", "every"):
        return " ".join((measure_name(measure), *threshold, f"at {tested['sample']} sample"))
    # a result kept before reads said what they tested
    mode = MODE_WORDS.get(result.values_mode or "", "")
    where = "at any sample" if held.get("any_sample", True) else "at every sample"
    return " ".join(part for part in (mode, measure_name(measure), *threshold, where) if part)


def none_passed_draft(draft: dict[str, Any], env: ComposeEnv, composed: Composed) -> None:
    if verdict_draft(env, draft):
        attempt(env, composed, draft, lambda run: _health_verdict(draft, env, run))
        return
    attempt(env, composed, draft, lambda run: _none_passed(draft, env, run))


def _none_passed(draft: dict[str, Any], env: ComposeEnv, run: Attempt) -> Part:
    checks = run.checks
    result, data = draft_source(env, draft, "none_passed", checks)
    instead = _partly_instead(draft, env, run, result, data) if not set_was_empty(result) else None
    if instead is not None:
        return instead
    if set_was_empty(result):
        # nothing was there to pass: the set's own absence is the answer, never "none of 0 passed"
        checks.append(f"R-NARROWED: {result.ref} holds no object even without its conditions; said as the absence of "
                      "the set")
        return _absence({**draft, "kind": "absence"}, env, run)
    narrowed = result.narrowed
    if narrowed is None:
        raise Failed("R-NARROWED", "malformed_request", f"{result.ref} was not narrowed by a filter, a ranking or a "
                                                        f"narrowing: {_instead_of_none(result)}",
                     missing="it was not narrowed by a condition")
    if result.empty is None:
        raise Failed("R-NARROWED", "malformed_request", f"{narrowed.asked - narrowed.outside} of the "
                                                        f"{narrowed.asked} passed; this is not none passing")
    if narrowed.outside != narrowed.asked:
        raise Failed("R-NARROWED", "malformed_request", f"{narrowed.outside} of the {narrowed.asked} were left out, "
                                                        "not all of them",
                     missing="not every object of the set could be judged, so it is not known that none passed")
    selection_hint(env, draft, result, checks)
    own = own_selection(env, result)
    selection = own or asked_selection(env, result)
    filters = _filters(result, own)
    if not filters:
        raise Failed("R-NARROWED", "malformed_request", f"{result.ref} names no explicit filter the set failed",
                     missing="it does not say which condition the set did not pass")
    by = _filter_words(env, result, data) or narrowed.by
    checks.append(f"R-NARROWED: none of the {narrowed.asked} passed ({by})")
    window = window_of(result, checks, required=False)
    # what was judged is said as what the read lists (reports, alert rule groups, objects)
    own_rows = result.tool not in ("narrow_selection", "combine_selections")
    noun = _counted(result)[1] if own_rows else "objects"
    text = none_passed_sentence(set_size=narrowed.asked, noun=noun, by=by, window=window, over_span=own_rows)
    claim = new_claim(env, "none_passed", text=text, rule="R-SOURCE R-NARROWED", checks=checks, failed=[],
                      passed=True, selection_ref=selection.ref if selection else None, result_refs=[result.ref],
                      tool=result.tool, rows_used=0, reloaded=result.reloaded_from is not None, window=window)
    claim.update({"filter": filters[-1], "set_size": narrowed.asked, "narrowed": narrowed.model_dump(mode="json")})
    return _text_part(claim, badges=result_badges(result, window, selection=selection, env=env))


def _row_of_subject(env: ComposeEnv, run: Attempt, draft: dict[str, Any], kind: str,
                    tools: set[str] | None = None) -> tuple[ObjectRef, Result, Any, dict[str, Any]]:
    """Falls back to the object the result implies (row pointed at, or the one object read for) when the draft names none."""
    refs = list((draft.get("subject") or {}).get("object_refs") or [])
    selector = draft.get("row") or {}
    wanted = selector.get("object_ref") or (refs[0] if refs else None)
    result, data = draft_source(env, draft, kind, run.checks, tools=tools)
    if not wanted:
        wanted = implied_object(env, result, data, selector)
        if wanted:
            run.checks.append(f"R-SUBJECT: the object is read from {result.ref}, not from the draft")
    obj = run.subject(wanted)
    rows = rows_of(data)
    _index, row = row_for(result, rows, obj, selector, run.checks)
    return obj, result, data, row


def state_draft(draft: dict[str, Any], env: ComposeEnv, composed: Composed) -> None:
    before = len(composed.parts)
    attempt(env, composed, draft, lambda run: _state(draft, env, run))
    if said_in_verdict(env, draft):
        # checked on its own, shown in the verdict's block: the verdict already says this device and its state
        ref = str(draft["result_refs"][0])
        for part in composed.parts[before:]:
            if part.claim["verification"]["passed"]:
                part.block, part.merge, part.badges, part.carries, part.config = "table", ("health_verdict", ref), \
                    [], None, None
        composed.notes.append(f"a state draft over a row of {ref} is shown in that read's verdict")


def _state(draft: dict[str, Any], env: ComposeEnv, run: Attempt) -> Part:
    checks = run.checks
    obj, result, data, row = _row_of_subject(env, run, draft, "state")
    what, palette = STATE_WORDS.get(result.tool, ("state", None))
    state = first_field(row, "state", "status", "health", "health_status", "level", "severity")
    if not isinstance(state, (str, int)) or isinstance(state, bool):
        raise Failed("R-PRESENT", "malformed_request", f"the row of {obj.name} in {result.ref} carries no state word")
    state = str(state)
    severity = first_field(row, "severity", "level")
    severity = str(severity) if isinstance(severity, (str, int)) and not isinstance(severity, bool) else None
    # a row with the field but empty means NG gave no reason; a row missing the field says nothing about it
    explained = next((key for key in ("note", "reason", "detail", "message", "description", "summary", "text")
                      if key in row), None)
    detail = first_field(row, "note", "reason", "detail", "message", "description", "summary", "text",
                         "metric_label", "group")
    detail = str(detail) if isinstance(detail, str) and detail.strip() else None
    if detail is None and explained is not None and state.casefold() not in ("ok", "normal", "healthy"):
        detail = "NG gives no reason for it"
    if result.tool == "alerts_active":
        # what fires is a fact of the moment NG computed it (its own time, else the moment it was asked); the time
        # the alert fired says since when
        held = data if isinstance(data, dict) else {}
        as_of = epoch_ms(row.get("as_of")) or epoch_ms(held.get("as_of")) or result.freshness.read_at
        since = epoch_ms(first_field(row, "triggered_at", "since"))
    else:
        as_of, since = epoch_ms(first_field(row, *TIME_FIELDS)), None
        if result.tool == "data_status":
            since = epoch_ms(row.get("since"))
    fresh = as_of is not None and env.clock() - as_of <= env.state_freshness_s * 1000
    checks.append("R-FRESH: " + ("time not given" if as_of is None else "fresh" if fresh else "older than the limit"))
    count = one_of(env, obj)
    parts = _parts_not_ok(env, row)
    total = row.get("parts_not_ok") if isinstance(row.get("parts_not_ok"), int) else len(parts)
    if parts:
        checks.append(f"R-SOURCE: {total} part(s) of {obj.name} not ok, each by NG's own health row of it")
    told = told_apart(env, obj, checks=checks)
    text = state_sentence(subject=told, what=what, state=state, severity=severity, detail=detail, as_of=as_of,
                          fresh=fresh, limit_s=env.state_freshness_s, timezone=env.timezone, since=since,
                          since_at_least=row.get("since_at_least") is True, one_of=count,
                          parts=parts_sentence([(one["name"], one["kind"], one["state"], one["note"])
                                                for one in parts], total))
    claim = new_claim(env, "state", text=text, rule="R-SUBJECT R-SOURCE R-ROW-FOR-TARGET R-FRESH", checks=checks,
                      failed=[], passed=True, object_refs=[obj.ref], count_found=obj.candidates_found,
                      result_refs=[result.ref], tool=result.tool, rows_used=1,
                      reloaded=result.reloaded_from is not None)
    claim.update({"state": state, "severity": severity, "detail": detail, "as_of": as_of, "fresh": fresh})
    if parts:
        claim["parts"] = parts[:PARTS_NAMED]
    badges = result_badges(result, None, env=env)
    if as_of is None:
        badges.append({"kind": "note", "text": "the time of this state was not given"})
    elif not fresh:
        badges.append({"kind": "stale", "text": "this state is older than the freshness limit"})
    config = {"subject": told_label(env, obj, told), "measure": None, "window": None,
              "value": {"number": None, "unit": None, "text": state}, "at": as_of, "delta": None, "status": state,
              "status_palette": palette}
    return Part(claim=claim, block="value", config=config, title=what.capitalize(), badges=badges, covers=[obj.ref],
                carries=(told, what, "now", [obj.ref]))


def _parts_not_ok(env: ComposeEnv, row: dict[str, Any]) -> list[dict[str, Any]]:
    """The parts of an object its health row keeps as not ok, each named with NG's label of its kind."""
    out = []
    for one in row.get("parts") or []:
        if not isinstance(one, dict) or not isinstance(one.get("name"), str) or not isinstance(one.get("state"), str):
            continue
        kind = env.names.kind_label(one.get("platform"), one.get("kind"))
        if not kind and isinstance(one.get("kind"), str):
            kind = " ".join(one["kind"].replace("_", " ").split())  # NG's key, said as words
        out.append({"name": one["name"], "kind": kind or None, "state": one["state"],
                    "note": one.get("note") if isinstance(one.get("note"), str) else None})
    return out


def forecast_draft(draft: dict[str, Any], env: ComposeEnv, composed: Composed) -> None:
    if _over_the_whole_read(env, draft):
        # a forecast naming no object over a read asked for 'within N days' is that read's ranking: which reach the
        # level in time, or that none does (5 Oct, q21c-2: "what will be full within 30 days?" went unanswered)
        from .measures import ranking_draft  # the measure composers load after this module

        ranking_draft({"kind": "ranking", "result_refs": list(draft.get("result_refs") or [])}, env, composed)
        return
    said = _kinds_said_before(env, composed)
    attempt(env, composed, draft, lambda run: _forecast(draft, env, run, said))


def _over_the_whole_read(env: ComposeEnv, draft: dict[str, Any]) -> bool:
    """True for a forecast draft that names no object and points at no row, over one capacity_forecast read for 'within
    N days' that holds several objects."""
    refs = draft.get("result_refs") or []
    if (draft.get("subject") or {}).get("object_refs") or draft.get("row") or len(refs) != 1:
        return False
    try:
        result = env.store.get_result(env.ctx, str(refs[0]))
    except Refusal:
        return False
    ranked = (result.summary or {}).get("ranked") if result.tool == "capacity_forecast" else None
    return (isinstance(ranked, dict) and is_number(ranked.get("within_days")) and len(result.subject.object_refs) != 1
            and result.row_count > 1)


def _kinds_said_before(env: ComposeEnv, composed: Composed) -> set[tuple[Any, ...]]:
    """(result, platform, kind) of the objects earlier forecasts of this answer said, so a kind is said once."""
    said: set[tuple[Any, ...]] = set()
    for part in composed.parts:
        claim = part.claim
        if claim["kind"] != "forecast" or not claim["verification"]["passed"] or not claim["subject"]["object_refs"]:
            continue
        try:
            obj = env.store.get_object_ref(env.ctx, claim["subject"]["object_refs"][0])
        except Refusal:
            continue
        said |= {(ref, obj.platform, obj.kind) for ref in claim["source"]["result_refs"]}
    return said


#: The capacity levels NG forecasts, and the row field that holds the days until each.
FORECAST_LEVELS = (("days_to_90", 90), ("days_to_100", 100))


def _days_said(value: Any) -> tuple[float | None, str | None]:
    """Days until a level as NG gives them: a number, or 'N+' (further away than NG forecasts)."""
    return forecast_said(value)


def _kinds_said_without(result: Result, grains: set[tuple[Any, Any]] | None, checks: list[str]) -> str | None:
    """That NG gives no forecast for these objects' kinds (None: the whole read's), when none of a kind is valued."""
    blind = [one for one in (result.summary or {}).get("kinds_without_forecast") or []
             if isinstance(one, dict) and (grains is None or (one.get("platform"), one.get("kind")) in grains)]
    if not blind:
        return None
    checks.append(f"R-PRESENT: {result.ref} found no capacity value for any object of the kind it read")
    return no_forecast_for(blind)


def _due_within(result: Result, row: dict[str, Any], subject: str, checks: list[str]) -> str | None:
    """Whether NG's forecast puts the object at the level within the days the read was asked for, if it was."""
    ranked = (result.summary or {}).get("ranked")
    if not isinstance(ranked, dict) or not is_number(ranked.get("within_days")) or not ranked.get("by"):
        return None
    days, said = forecast_said(row.get(ranked["by"]))
    if said is None:
        return None
    within, level = ranked["within_days"], ranked.get("level")
    reaches = days is not None and days <= within
    checks.append(f"R-SOURCE: {said} to {level} % in {result.ref}, {'within' if reaches else 'beyond'} the "
                  f"{within} days it was read for")
    return f"By NG's forecast, {subject} {'reaches' if reaches else 'does not reach'} {level} % within {within} days."


def _forecast(draft: dict[str, Any], env: ComposeEnv, run: Attempt, said_before: set[tuple[Any, ...]]) -> Part:
    checks = run.checks
    obj, result, data, row = _row_of_subject(env, run, draft, "forecast", tools={"capacity_forecast"})
    unit, unit_key = printable_unit(row.get("unit")), unit_key_of(row.get("unit"))
    levels: list[tuple[float | None, str, dict[str, Any]]] = []
    for field_name, level in FORECAST_LEVELS:
        days, said = _days_said(row.get(field_name))
        if said is not None:
            levels.append((days, said, {"number": level, "unit": "%", "text": f"{level} %"}))
    held_days = first_field(row, "days_to_threshold", "days_to_full", "days_left", "days")
    if not levels and held_days is not None:
        days, said = _days_said(held_days)
        threshold = _value_text(first_field(row, "threshold", "limit"), unit, unit_key)
        if said is not None:
            levels.append((days, said, threshold or {"number": None, "unit": None, "text": "the threshold"}))
    predicted = _value_text(first_field(row, "predicted", "prediction", "predicted_value", "forecast"), unit,
                            unit_key)
    held = data if isinstance(data, dict) else {}
    computed_at = (epoch_ms(first_field(row, "computed_at", "calculated_at"))
                   or epoch_ms(result.summary.get("computed_at")) or epoch_ms(held.get("computed_at")))
    horizon = first_field(row, "horizon", "horizon_days")
    horizon = f"{horizon} days" if is_number(horizon) else (str(horizon) if horizon is not None else None)
    count = one_of(env, obj)
    told = told_apart(env, obj, checks=checks)
    if levels or predicted is not None:
        checks.append("R-PREDICTION-FLAG: from capacity_forecast, said as a prediction")
        text = forecast_sentence(subject=told, levels=[(said, threshold["text"]) for _d, said, threshold in levels],
                                 predicted=predicted["text"] if predicted else None, horizon=None,
                                 computed_at=computed_at, timezone=env.timezone, one_of=count)
        due = _due_within(result, row, told, checks)
        if due is not None:
            text = f"{text} {due}"
    else:
        # NG gives no forecast for this object; its reason is said, and nothing is predicted
        reason = first_field(row, "days_reason", "reason")
        checks.append("R-PRESENT: NG gives no forecast for this object" + (f" ({reason})" if reason else ""))
        now = _capacity_now(row)
        grain = (row.get("platform"), row.get("kind"))
        kind_said = _kinds_said_without(result, {grain}, checks)
        alone = no_forecast_sentence(subject=told, reason=None, now=list(now.values()))
        text = ((alone if (result.ref, *grain) in said_before else f"{alone} {kind_said}") if kind_said
                else no_forecast_sentence(subject=told, reason=str(reason) if reason else None,
                                          now=list(now.values())))
    days, threshold = (levels[0][0], levels[0][2]) if levels else (None, None)
    claim = new_claim(env, "forecast", text=text, rule="R-SUBJECT R-SOURCE R-ROW-FOR-TARGET R-PREDICTION-FLAG",
                      checks=checks, failed=[], passed=True, object_refs=[obj.ref],
                      count_found=obj.candidates_found, result_refs=[result.ref], tool=result.tool, rows_used=1,
                      reloaded=result.reloaded_from is not None)
    claim.update({"horizon": horizon, "predicted": predicted, "days_to_threshold": days, "threshold": threshold,
                  "computed_at": computed_at, "is_prediction": True,
                  "capacity_now": None if levels or predicted is not None else (_capacity_now(row) or None)})
    if levels:
        shown = {"number": levels[0][0], "unit": "days" if levels[0][0] is not None else None,
                 "text": f"{levels[0][1]} to {levels[0][2]['text']}"}
    elif predicted is not None:
        shown = predicted
    else:
        shown = {"number": None, "unit": None, "text": "no forecast"}
    config = {"subject": told_label(env, obj, told), "measure": None, "window": None, "value": shown, "at": computed_at,
              "delta": None, "status": None, "status_palette": None}
    badges = result_badges(result, None, env=env)
    if levels or predicted is not None:
        badges.append({"kind": "note", "text": "a prediction, not a measurement"})
    return Part(claim=claim, block="value", config=config, title="Forecast", badges=badges, covers=[obj.ref])


def _capacity_now(row: dict[str, Any]) -> dict[str, str]:
    """What the forecast's row holds now, each value under NG's label and unit of its metric, in NG's order."""
    said = row.get("capacity_said")
    held = said if isinstance(said, list) else [{"key": key, "value": value} for key, value in
                                                (row.get("capacity") or {}).items()]
    out: dict[str, str] = {}
    for one in held:
        if not isinstance(one, dict) or not is_number(one.get("value")) or not isinstance(one.get("key"), str):
            continue
        label = one_line(one.get("label")) or _spelled_key(one["key"])
        unit = one.get("unit")
        out[one["key"]] = f"{label} {spoken(one['value'], printable_unit(unit), unit_key=unit_key_of(unit))}"
    return out


def recommendation_draft(draft: dict[str, Any], env: ComposeEnv, composed: Composed) -> None:
    attempt(env, composed, draft, lambda run: _recommendation(draft, env, run))


#: The resources NG's advisor advises on, as a sentence names them.
ADVISED = (("cpu", "CPU"), ("memory", "memory"))


def _advice_of(row: dict[str, Any], wanted: str | None) -> list[tuple[str, dict[str, Any]]]:
    """The advice a row holds: per resource (cpu, memory) as the advisor keeps it, or one advice of the row itself."""
    out = []
    for key, name in ADVISED:
        held = row.get(key)
        if isinstance(held, dict) and (wanted is None or wanted == key):
            if first_field(held, "status", "advice", "reason") is not None:
                out.append((name, held))
    if not out and wanted is None:
        advice = first_field(row, "advice", "recommendation", "action", "suggestion", "message", "text")
        if isinstance(advice, str):
            out.append(("", {"status": advice, "current": first_field(row, "current", "current_value"),
                             "advice": first_field(row, "recommended", "recommended_value", "target"),
                             "reason": first_field(row, "reason", "why", "justification")}))
    return out


def _recommendation(draft: dict[str, Any], env: ComposeEnv, run: Attempt) -> list[Part]:
    checks = run.checks
    obj, result, _data, row = _row_of_subject(env, run, draft, "recommendation", tools={"advisor"})
    wanted = str(draft.get("property") or "").casefold() or None
    advised = _advice_of(row, wanted if wanted in dict(ADVISED) else None)
    if not advised:
        raise Failed("R-PRESENT", "malformed_request", f"the row of {obj.name} in {result.ref} holds no advice"
                     + (f" on {wanted}" if wanted else ""))
    window = row.get("advisor_window") or _args(result).get("window")
    checks.append("R-ADVICE-FLAG: from advisor, said as advice; nothing is ever changed")
    parts = []
    for name, held in advised:
        status = first_field(held, "status")
        advice = " ".join(part for part in (name, str(status) if status is not None else "change advised") if part)
        current = _value_text(held.get("current"))
        recommended = _value_text(held.get("advice"))
        reason = ng_reason(held.get("reason")) if isinstance(held.get("reason"), str) else None
        text = recommendation_sentence(subject=told_apart(env, obj, checks=checks), advice=advice, current=current["text"] if current else None,
                                       recommended=recommended["text"] if recommended else None, reason=reason,
                                       one_of=one_of(env, obj))
        claim = new_claim(env, "recommendation", text=text,
                          rule="R-SUBJECT R-SOURCE R-ROW-FOR-TARGET R-ADVICE-FLAG", checks=checks, failed=[],
                          passed=True, object_refs=[obj.ref], count_found=obj.candidates_found,
                          result_refs=[result.ref], tool=result.tool, rows_used=1,
                          reloaded=result.reloaded_from is not None)
        claim.update({"advice": advice, "current": current, "recommended": recommended, "reason": reason,
                      "advisor_window": str(window) if window else None, "applied": False})
        parts.append(_text_part(claim, covers=[obj.ref], badges=result_badges(result, None, env=env),
                                title="Advice"))
    return parts


def property_draft(draft: dict[str, Any], env: ComposeEnv, composed: Composed) -> None:
    try:
        by_hand = _ranked_by_hand(env, draft)
    except Refusal:
        by_hand = None
    if by_hand is not None:
        attempt(env, composed, draft, lambda run: _rank_by_code(by_hand))
        return
    attempt(env, composed, draft, lambda run: _property(draft, env, run, composed))


def _ranked_by_hand(env: ComposeEnv, draft: dict[str, Any]) -> str | None:
    """A ranking the model made of a property read itself over several objects: the edge it picked (max, min: the
    first one, ranked by code with the call said), or rows picked one by one by position, all at one edge of the read's
    values, for an ask it declared as which or priority (what to read, sent by the model with the count it read from
    the person); else None. Objects the draft names and the whole read are never sent back."""
    # a row of nulls names no row (9 Oct: {"object_ref": null, "pick": null})
    row = {key: value for key, value in (draft.get("row") or {}).items() if value is not None}
    refs = draft.get("result_refs") or []
    picked = row.get("pick") if row.get("pick") in ("max", "min") else None
    ranking = any(isinstance(item, dict) and item.get("form") in ("which", "priority") for item in env.asked or [])
    if (len(refs) != 1 or row.get("object_ref") or (draft.get("subject") or {}).get("object_refs")
            or not (picked or (ranking and isinstance(row.get("position"), int)))
            or any(isinstance(one, dict) and one.get("kind") == "ranking" for one in env.drafts)):
        return None
    ref = str(refs[0])
    read = checked_read(env, ref)
    if isinstance(read, Refusal) or read[0].tool != "read_properties" or not _several_objects(env, *read):
        return None
    result, data = read
    asked = sorted(_asked_properties(env, result))
    named = _named_property(env, result, data, str(draft.get("property") or ""), [])
    prop = named or (asked[0] if len(asked) == 1 else None)
    prop_ref = _property_refs_of(env, result).get(prop) if prop in asked else None
    selection = own_selection(env, result) or asked_selection(env, result)
    if prop_ref is None or selection is None:
        return None
    values = [cell.get("value") if isinstance(cell, dict) else cell for one in rows_of(data)
              for cell in [(one.get("properties") or {}).get(prop) if isinstance(one.get("properties"), dict)
                           else None]]
    if not any(is_number(one) for one in values):
        return None
    call = {"selection_ref": selection.ref, "columns": [[prop_ref]], "period": {"kind": "latest"}, "values": "last"}
    if not picked:
        # rows of this property at several positions, all at one edge of the read's values: the data says which end
        at = sorted({one["row"]["position"] for one in env.drafts if isinstance(one, dict)
                     and one.get("kind") == "property" and [str(r) for r in one.get("result_refs") or []] == [ref]
                     and isinstance((one.get("row") or {}).get("position"), int)
                     and not (one.get("row") or {}).get("object_ref")})
        chosen = [values[one] for one in at if 0 <= one < len(values) and is_number(values[one])]
        numbers = sorted(one for one in values if is_number(one))
        middle = numbers[len(numbers) // 2]
        if len(at) < 2 or len(chosen) != len(at) or not (all(one >= middle for one in chosen)
                                                          or all(one <= middle for one in chosen)):
            return None
        highest = all(one >= middle for one in chosen)
    if picked:
        # the edge the model picked is the first of a ranking: the call is exact, and code reads it
        call["order_by"] = {"column": "column_1", "direction": "desc" if picked == "max" else "asc", "limit": 1}
        return (f"{ref} is not ranked: objects are ranked by code, never picked one by one; call read_table "
                f"{json.dumps(call)} and draft {{\"kind\": \"ranking\", \"result_refs\": [its result_ref]}}")
    call["order_by"] = {"column": "column_1", "direction": "desc" if highest else "asc",
                        "limit": "<how many the person asked>"}
    return (f"{ref} is not ranked: objects are ranked by code, never picked one by one; read_table "
            f"{json.dumps(call)} ranks them, then draft {{\"kind\": \"ranking\", \"result_refs\": [its result_ref]}}")


def _rank_by_code(said: str) -> NoReturn:
    raise Failed("R-ORDER", "malformed_request", said, missing="not the ranking: the objects were picked one by one")


def _asked_properties(env: ComposeEnv, result: Result) -> set[str]:
    args = _args(result)
    asked = {str(one) for one in args.get("properties") or []}
    resolved = result.summary.get("properties") if isinstance(result.summary, dict) else None
    asked |= {str(one) for one in resolved or [] if isinstance(one, str)}
    for ref in args.get("property_refs") or []:
        try:
            measure = env.store.get_measure_ref(env.ctx, ref)
        except Refusal:
            continue
        if measure.key:
            asked.add(measure.key)
    return asked


def _property_refs_of(env: ComposeEnv, result: Result) -> dict[str, str]:
    """Key -> the property ref (p_) it was named by."""
    out: dict[str, str] = {}
    for ref in _args(result).get("property_refs") or []:
        key = _prop_key(env, ref)
        if key:
            out.setdefault(key, str(ref))
    summary = result.summary if isinstance(result.summary, dict) else {}
    for one in summary.get("property_refs") or []:
        if isinstance(one, dict) and isinstance(one.get("key"), str) and is_ref(one.get("ref"), "p"):
            out.setdefault(one["key"], one["ref"])
    return out


def _property_labels_of(env: ComposeEnv, result: Result, data: Any) -> dict[str, list[str]]:
    """Key -> every label this read gives it (ref, tool, and typed-value labels)."""
    out: dict[str, list[str]] = {}

    def add(key: Any, label: Any) -> None:
        if isinstance(key, str) and isinstance(label, str) and label.strip():
            held = out.setdefault(key, [])
            if one_line(label) not in held:
                held.append(one_line(label))

    for key, ref in _property_refs_of(env, result).items():
        try:
            measure = env.store.get_measure_ref(env.ctx, ref)
        except Refusal:
            continue
        add(key, measure.label)
        add(key, measure_name(measure))
    summary = result.summary if isinstance(result.summary, dict) else {}
    for one in summary.get("property_refs") or []:
        if isinstance(one, dict):
            add(one.get("key"), one.get("label"))
    for row in rows_of(data):
        held = row.get("properties") if isinstance(row.get("properties"), dict) else {}
        for key, cell in held.items():
            if isinstance(cell, dict):
                add(key, cell.get("label"))
    return out


def _named_property(env: ComposeEnv, result: Result, data: Any, prop: str, checks: list[str]) -> str:
    """A label resolves to a key only inside this result, and only when exactly one property wears it - never
    guessed across results or from words alone."""
    if not prop:
        return prop
    if is_ref(prop, "p"):
        by_ref = {ref: key for key, ref in _property_refs_of(env, result).items()}
        key = by_ref.get(prop) or _prop_key(env, prop)
        if key:
            checks.append(f"R-PROPERTY-ASKED: {prop} names {key}")
            return key
        return prop
    if prop in _asked_properties(env, result):
        return prop
    wanted = " ".join(prop.casefold().split())
    wearing = sorted(key for key, labels in _property_labels_of(env, result, data).items()
                     if any(" ".join(label.casefold().split()) == wanted for label in labels))
    if len(wearing) == 1:
        checks.append(f"R-PROPERTY-ASKED: {prop!r} is NG's label of {wearing[0]} in {result.ref}, the only property "
                      "of it with that label")
        return wearing[0]
    return prop


#: The most field names of a list of records said in the instruction to read them as rows.
RECORD_KEYS_SAID = 8


def _record_fields_of(cell: Any) -> list[str] | None:
    """The field names of the records a property stores as a list (or a map) of records, from the stored JSON;
    None for a plain value or a list of plain values (IP addresses stay a value)."""
    held = cell.get("raw") if isinstance(cell, dict) and cell.get("raw") is not None else (
        cell.get("value") if isinstance(cell, dict) else cell)
    if isinstance(held, str) and held.lstrip()[:1] in ("[", "{"):
        try:
            held = json.loads(held)
        except ValueError:
            return None
    records = (held if isinstance(held, list) else list(held.values()) if isinstance(held, dict) else [])
    if not records or not all(isinstance(one, dict) and one for one in records):
        return None
    return list(dict.fromkeys(str(key) for one in records[:20] for key in one))


def _records_not_rows(result: Result, data: Any, prop: str) -> None:
    """R-PROPERTY-ASKED: a property whose stored value is a list of records is answered from those records read as
    rows, never as one value said "in the JSON export" (4 Oct: tablespaces, relations and dead tuples of Postgres
    kept as lists and never shown)."""
    if not prop or _records_read(result):
        return
    for row in rows_of(data):
        held = row.get("properties") if isinstance(row.get("properties"), dict) else {}
        fields = _record_fields_of(held.get(prop)) if prop in held else None
        if fields:
            keys = ", ".join(fields[:RECORD_KEYS_SAID]) + (", ..." if len(fields) > RECORD_KEYS_SAID else "")
            raise Failed("R-PROPERTY-ASKED", "malformed_request",
                         f"{result.ref} keeps {prop} as a list of records (fields {keys}): read it as rows - "
                         f"read_properties with the same subject and rows {{property: {prop!r}}} (where, order_by "
                         "and limit by those fields) - and draft over that read",
                         missing=f"the records NG keeps in {prop} were not read as rows")


def _property(draft: dict[str, Any], env: ComposeEnv, run: Attempt, composed: Composed) -> Part | list[Part]:
    checks = run.checks
    prop = str(draft.get("property") or "")
    refs = list((draft.get("subject") or {}).get("object_refs") or [])
    result, data = draft_source(env, draft, "property", checks)
    if result.tool != "reports":
        prop = _named_property(env, result, data, prop, checks)
        only = sorted(_asked_properties(env, result))
        _records_not_rows(result, data, prop or (only[0] if len(only) == 1 else ""))
    # the records one property stores are said as their table, never one record as the value of its object
    if result.tool != "reports" and not draft.get("row") and (_records_read(result)
                                                              or not refs and _several_objects(env, result, data)):
        table = _property_table(env, draft, result, data, prop, run)
        return [*_set_total_above(env, draft, result, data, composed), table]
    if result.tool != "reports" and not draft.get("row") and len(refs) > 1:
        # several objects named: the table of their rows, never the first one alone; too many for one page, the read's
        if len(refs) > INLINE_ROWS:
            return _property_table(env, draft, result, data, prop, run)
        return _property_table(env, draft, result, _of_objects(env, result, data, refs), prop, run, named=True)
    if not prop and result.tool != "reports":
        # a read of one property needs no name for it in the draft; of several, the draft says which
        asked = sorted(_asked_properties(env, result))
        if len(asked) != 1:
            raise Failed("R-PROPERTY-ASKED", "malformed_request", f"{result.ref} was read for "
                                                                  f"{', '.join(asked) or 'no property'}; the draft "
                                                                  "must name which",
                         missing="not which of its properties the answer is about")
        prop = asked[0]
    rows = rows_of(data)
    obj: ObjectRef | None = None
    if result.tool == "reports":
        _index, row = row_for(result, rows, None, draft.get("row") or {}, checks)
        subject_label = str(first_field(row, *_ROW_NAME) or "the report")
        held = row
        if prop not in row:
            raise Failed("R-PROPERTY-ASKED", "malformed_request", f"the report row holds no field {prop!r}")
        checks.append(f"R-PROPERTY-ASKED: {prop} is a field of the report as read")
    else:
        selector = draft.get("row") or {}
        wanted = selector.get("object_ref") or (refs[0] if refs else None) or implied_object(env, result, data,
                                                                                             selector)
        obj = run.subject(wanted)
        _index, row = row_for(result, rows, obj, selector, checks)
        asked = _asked_properties(env, result)
        if prop not in asked:
            raise Failed("R-PROPERTY-ASKED", "malformed_request", f"{result.ref} was read for "
                                                                  f"{', '.join(sorted(asked)) or 'no property'}, "
                                                                  f"not for {prop}")
        checks.append(f"R-PROPERTY-ASKED: {prop} was asked for in {result.ref}")
        held = row.get("properties") if isinstance(row.get("properties"), dict) else {}
        if prop not in held:
            raise Failed("R-PRESENT", "malformed_request", f"{prop} was not returned for {obj.name}; not returned is "
                                                           "not 'not set'")
    cell = held[prop]
    typed = isinstance(cell, dict) and any(key in cell for key in ("value", "raw", "text"))
    raw = cell.get("value") if typed else cell
    unit_given = cell.get("unit") if typed else None
    unit = printable_unit(unit_given)
    measure_ref = _property_refs_of(env, result).get(prop)
    label = property_name(_prop_label(env, measure_ref) or (_property_labels_of(env, result, data).get(prop)
                                                            or [None])[0] or _spelled_key(prop))
    if raw is None or isinstance(raw, bool) or is_number(raw):
        value = raw
    elif isinstance(raw, str):
        value = one_line(raw)  # the value is its words; NG's trailing line breaks are not part of it
    else:
        value = json.dumps(raw, ensure_ascii=False, sort_keys=True, default=str)
    # a value of record (a version, a serial, an id) is said exactly as NG stored it, never rounded
    declared = next((one for one in result.columns if one.key == prop), None)
    said = _declared_words(result, prop, cell) or _cell_words(cell, env.timezone, empty="")
    # an empty cell says what empty means for its column
    text_value = said or (declared.empty_text if declared is not None and declared.empty_text else NOT_SET)
    if obj is not None:
        # the subject is never placed by the value the claim says
        subject_label = told_apart(env, obj, checks=checks, avoid=[text_value])
    quantity = is_number(value) and unit_said(unit) is not None
    held_data = data if isinstance(data, dict) else {}
    as_of = epoch_ms(held_data.get("read_at")) or result.freshness.read_at
    checks.append(f"R-PRESENT: {prop} as read at the moment of reading, not over a period")
    count = one_of(env, obj) if obj is not None else None
    scheduled = schedule_sentence(who(subject_label, count), cell) if declared is not None \
        and declared.kind == "schedule" else None
    if scheduled is not None:
        words = schedule_words(cell)[0] or ""
        text_value = words[:1].upper() + words[1:] if words == NOT_SCHEDULED else words
        text = scheduled
    else:
        text = property_sentence(subject=subject_label, prop=label, value=text_value, as_of=as_of,
                                 timezone=env.timezone, one_of=count)
    claim = new_claim(env, "property", text=text, rule="R-SUBJECT R-SOURCE R-ROW-FOR-TARGET R-PROPERTY-ASKED",
                      checks=checks, failed=[], passed=True, object_refs=[obj.ref] if obj else [],
                      count_found=obj.candidates_found if obj else None, result_refs=[result.ref], tool=result.tool,
                      rows_used=1, reloaded=result.reloaded_from is not None)
    claim.update({"property": prop, "value": value, "unit": unit, "as_of": as_of})
    subject = told_label(env, obj, subject_label) if obj is not None else label_only(subject_label)
    config = {"subject": subject, "measure": property_label(measure_ref, label, key=prop, unit=unit_given),
              "window": None,
              "value": {"number": value if quantity else None, "unit": unit, "text": text_value},
              "at": as_of, "delta": None, "status": None, "status_palette": None}
    part = Part(claim=claim, block="value", config=config, title=label, badges=result_badges(result, None, env=env),
                covers=[obj.ref] if obj else [],
                carries=(subject_label, label, "as read now", [ref for ref in (obj.ref if obj else None, measure_ref)
                                                                if ref]))
    # the properties of one object are one card: every property claim about it is a row of one block
    part.merge = ("property", obj.ref if obj is not None else f"{result.ref}/{subject_label}")
    part.card = {"subject": subject_label, "property": label, "value": text_value, "as_of": as_of,
                 "as_read": moment(as_of, env.timezone), "data_ref": data_ref(result, len(rows))}
    return part


def _set_total_above(env: ComposeEnv, draft: dict[str, Any], result: Result, data: Any,
                     composed: Composed) -> list[Part]:
    """A read asked for its set total says it above its rows, whichever draft rests on it; said once per answer."""
    if not holds_set_total(data):
        return []
    try:
        part = set_total_part(_as_total(draft, result), env, Attempt(env), said_in=composed)
    except Failed:
        return []  # no total could be said: the rows below say what each object holds
    return [part] if part is not None else []


def _as_total(draft: dict[str, Any], result: Result) -> dict[str, Any]:
    """The value draft of a read's set total, carrying the set and measure the draft over it names."""
    return {"kind": "value", "result_refs": [result.ref], "subject": draft.get("subject"),
            "measure_ref": draft.get("measure_ref")}


def _records_read(result: Result) -> bool:
    """True for a read of the records one property stores as a list (read_properties rows): rows are records."""
    args = result.recipe.args if isinstance(result.recipe.args, dict) else {}
    return result.tool == "read_properties" and args.get("rows") is not None


def _several_objects(env: ComposeEnv, result: Result, data: Any) -> bool:
    """True when a read holds rows of more than one object and does not tell one of them on its own."""
    rows = rows_of(data)
    objects = {row.get("item_id") for row in rows if row.get("item_id")}
    return len(objects) > 1 and implied_object(env, result, data, None) is None


def _of_objects(env: ComposeEnv, result: Result, data: Any, refs: list[str]) -> dict[str, Any]:
    """The read's rows of the named objects only; a named object the read holds no row of is refused by name."""
    held = data if isinstance(data, dict) else {}
    rows = rows_of(data)
    kept: list[dict[str, Any]] = []
    missing: list[str] = []
    for ref in refs:
        try:
            obj = env.store.get_object_ref(env.ctx, ref)
        except Refusal:
            continue
        own = [row for row in rows if row.get("item_id") == obj.item_id or row.get("object_ref") == ref]
        kept += [row for row in own if row not in kept]
        if not own:
            missing.append(obj.name)
    if missing:
        raise Failed("R-ROW-FOR-TARGET", "malformed_request",
                     f"{result.ref} holds no row for {', '.join(missing)}: read them, or name only the objects it holds")
    return {**held, "rows": kept}


def _property_table(env: ComposeEnv, draft: dict[str, Any], result: Result, data: Any, prop: str,
                    run: Attempt, *, named: bool = False) -> Part:
    """A property drafted without one object: the table of the whole read (with `named`, of the named objects' rows
    only), never more than it holds."""
    checks = run.checks
    rows = rows_of(data)
    if not named and already_shown_whole(env, result, len(rows)):
        return all_shown_part(env, result, len(rows))
    asked = _asked_properties(env, result)
    if prop and prop not in asked:
        raise Failed("R-PROPERTY-ASKED", "malformed_request", f"{result.ref} was read for "
                                                              f"{', '.join(sorted(asked)) or 'no property'}, not for "
                                                              f"{prop}")
    present = [key for key in sorted(asked)
               if any(isinstance(row.get("properties"), dict) and key in row["properties"] for row in rows)]
    shown = [prop] if prop else present
    if not shown or not any(isinstance(row.get("properties"), dict) and shown[0] in row["properties"]
                            for row in rows):
        raise Failed("R-PRESENT", "malformed_request", f"{result.ref} holds no value of "
                                                       f"{prop or 'any asked property'} for its objects",
                     missing="NG returned none of the asked properties for them")
    checks.append(f"R-PROPERTY-ASKED: {', '.join(shown)} asked for in {result.ref}, shown for every object it holds")
    held_data = data if isinstance(data, dict) else {}
    as_of = epoch_ms(held_data.get("read_at")) or result.freshness.read_at
    said_parts = []
    refs_of = _property_refs_of(env, result)
    labels_of = _property_labels_of(env, result, data)
    for key in shown:
        ref = refs_of.get(key)
        label = property_name(_prop_label(env, ref) or (labels_of.get(key) or [None])[0] or _spelled_key(key))
        declared = next((one for one in result.columns if one.key == f"properties.{key}"), None)
        in_unit = declared is not None and declared.kind == "number" and bool(declared.unit or declared.unit_key)
        values = []
        for row in rows:
            cell = (row.get("properties") or {}).get(key) if isinstance(row.get("properties"), dict) else None
            name = first_field(row, "name", "label")
            if cell is None or not name:
                continue
            said = _cell_words(cell, env.timezone)
            # beside numbers in a unit, a bare number must not read as if it were in that unit too
            if in_unit and isinstance(cell, dict) and is_number(cell.get("value")) and not cell.get("unit"):
                said = f"{said} ({NO_UNIT_IN_NG})"
            values.append(f"{one_line(name)} {said}")
        more = len(values) - INLINE_SAID
        listed_values = ", ".join(values[:INLINE_SAID]) + (f" and {more} more" if more > 0 else "")
        said_parts.append(f"{label}: {listed_values}" if listed_values else f"{label}: none returned")
    objects = [row.get("object_ref") for row in rows if is_ref(row.get("object_ref"), "o")]
    count = len({row.get("item_id") for row in rows if row.get("item_id")})
    text = f"{'; '.join(said_parts)} (as read {moment(as_of, env.timezone)})."
    selection = own_selection(env, result) or asked_selection(env, result)
    claim = new_claim(env, "property", text=text, rule="R-SOURCE R-PROPERTY-ASKED R-PRESENT", checks=checks,
                      failed=[], passed=True, object_refs=objects, selection_ref=selection.ref if selection else None,
                      result_refs=[result.ref], tool=result.tool, rows_used=len(rows),
                      reloaded=result.reloaded_from is not None)
    claim.update({"property": prop or ",".join(present), "value": None, "unit": None, "as_of": as_of})
    whole = (listing_title(env, result, rows, counted="objects", noun="objects", count=count) if len(rows) == count
             else f"{count} {counted_noun('objects', count)}")
    title = (f"Records of {result.summary.get('label')} on {whole}" if _records_read(result)
             else f"Configuration of {whole}")
    part = Part(claim=claim, block="table", title=title,
                config=_table_config(env, result, rows, order=None, window=None, paged=not named),
                badges=result_badges(result, None, selection=selection, env=env), covers=objects,
                merge=("property_set", result.ref, *(sorted(objects) if named else [])))
    return part


#: How many objects' values a sentence over a set's table names before it says how many more.
INLINE_SAID = 3
#: Said after a number NG keeps without a unit, where the other values of it have one.
NO_UNIT_IN_NG = "no unit in NG"


def _declared_words(result: Result, key: str, value: Any) -> str | None:
    """None for any other column, so a sentence and a table cell never say one value two ways."""
    held = next((one for one in result.columns if one.key == key), None)
    if held is None or held.kind not in ("schedule", "names"):
        return None
    if held.kind == "schedule":
        return schedule_words(value)[0]  # None when it cannot be said in words: its fields are said instead
    cell = names_cell(value)
    return cell["text"] if isinstance(cell, dict) and cell.get("text") != STRUCTURE_TEXT else None


def _cell_words(cell: Any, timezone: str, *, empty: str = NOT_SET) -> str:
    """A structure is said in words, never as raw JSON; nothing is said as `empty`."""
    typed = isinstance(cell, dict) and any(key in cell for key in ("value", "raw", "text"))
    if isinstance(cell, str) and cell.strip()[:1] in ("{", "["):
        # NG sometimes keeps a structure as JSON text
        try:
            cell = json.loads(cell)
        except ValueError:
            pass
    if typed or not isinstance(cell, (dict, list)):
        return typed_text(cell, timezone, empty=empty) or empty
    return _structure_words(cell, empty=empty)


def _structure_words(value: Any, *, empty: str = NOT_SET) -> str:
    """E.g. 'Freq: Daily; Time: 06:00'."""
    if isinstance(value, dict):
        parts = [f"{_spelled_key(str(key))}: {_structure_words(inner)}" for key, inner in value.items()
                 if inner not in (None, "", [], {})]
        return "; ".join(parts) or empty
    if isinstance(value, list):
        return ", ".join(_structure_words(one) for one in value) or empty
    return value_words(value) if isinstance(value, str) else record_text(value)


def _spelled_key(key: str) -> str:
    """E.g. 'server_type' -> 'Server type', when NG gives no label - so no raw program word reaches a sentence."""
    words = " ".join(key.replace("_", " ").split())
    return words[:1].upper() + words[1:] if words else key


def _prop_key(env: ComposeEnv, ref: Any) -> str | None:
    try:
        return env.store.get_measure_ref(env.ctx, str(ref)).key
    except Refusal:
        return None


def _prop_label(env: ComposeEnv, ref: Any) -> str | None:
    """A property's name as NG labels it, from the property ref it was read by."""
    if ref is None:
        return None
    try:
        return measure_name(env.store.get_measure_ref(env.ctx, str(ref)))
    except Refusal:
        return None


#: A configuration property named only by one of these ("State", "Status") is a recorded value like "operating",
#: not the object's actual health.
HEALTH_NAMES = frozenset({"health", "state", "status"})
PROPERTY_MARK = "Reported"


def property_name(label: str) -> str:
    """Marks a health-word label as a value NG records, e.g. "Reported state", so it's never mistaken for the
    object's health."""
    words = [word.strip(".,:;()").casefold() for word in label.split()]
    if words and all(word in HEALTH_NAMES for word in words):
        said = label[:1].lower() + label[1:] if label[1:2].islower() else label
        return f"{PROPERTY_MARK} {said}"
    return label


def existence_draft(draft: dict[str, Any], env: ComposeEnv, composed: Composed) -> None:
    attempt(env, composed, draft, lambda run: _existence(draft, env, run))


def _details(result: Result, row: dict[str, Any], timezone: str,
             names: DisplayNames = NO_NAMES) -> list[tuple[str, str]]:
    """Never an id or an inner list; a row's own labels and page path are not facts of their own."""
    columns = {one.key: one for one in result.columns}
    out = []
    for key, value in row.items():
        column = columns.get(key)
        if (key in _DETAIL_SKIPPED or key.endswith("_label") or key == "ui_path" or value in (None, "")
                or isinstance(value, (dict, list))):
            continue
        if column is not None and column.kind in ("id", "json"):
            continue
        labelled = row_label(row, key, names) if key in ("class", "platform", "kind") else None
        if labelled:
            said = labelled
        elif column is not None and column.kind == "time" and epoch_ms(value) is not None:
            said = moment(epoch_ms(value), timezone)
        elif isinstance(value, bool):
            said = "yes" if value else "no"
        else:
            # any detail without a unit is a value of record, said exactly as listed
            unit = printable_unit(column.unit) if column is not None else None
            of_unit = (unit_key_of(column.unit_key) or unit_key_of(column.unit)) if column is not None else None
            quantity = is_number(value) and unit_said(unit) is not None
            said = spoken(value, unit, unit_key=of_unit) if quantity else typed_text(value, timezone)
        out.append((column.label if column is not None else key.replace("_", " "), one_line(said)))
        if len(out) == 3:
            break
    return out


def listed_entity(result: Result) -> str | None:
    """Read from the result's tool and operation, never from a draft."""
    for entity, tools in EXISTENCE_TOOLS.items():
        ops = tools.get(result.tool, ())
        if result.tool in tools and (ops is None or _op(result) in ops):
            return entity
    return None


MAP_PAGE_TOOLS = frozenset({"topology", "list_topology_types"})


def _map_pages(result: Result) -> list[dict[str, str]]:
    """The pages a map result names, each with a link that is a path inside NG; nothing else is ever a page."""
    summary = result.summary if isinstance(result.summary, dict) else {}
    pages = []
    for one in summary.get("pages") or []:
        if not isinstance(one, dict):
            continue
        link, label = one.get("link"), one_line(one.get("label"))
        if in_app_path(link) and label:
            pages.append({"whose": str(one.get("whose") or ""), "label": label, "link": link})
    return pages


def _map_subject(env: ComposeEnv, result: Result) -> ObjectRef | None:
    """The one object a map was read for, when it was read for one."""
    refs = list(result.subject.object_refs)
    if len(refs) != 1:
        return None
    try:
        return env.store.get_object_ref(env.ctx, refs[0])
    except Refusal:
        return None


def page_parts(env: ComposeEnv, result: Result, checks: list[str] | None = None) -> list[Part]:
    """Empty when the result names no page."""
    pages = _map_pages(result)
    if not pages:
        return []
    page = pages[0]
    obj = _map_subject(env, result)
    if page["whose"] == "object" and obj is not None:
        text = f"NG draws the maps of {obj.name} on its own page, {page['label']}."
    elif obj is not None:
        text = (f"NG has no topology page of its own for {obj.name}; the maps of its platform are on the page "
                f"{page['label']}.")
    else:
        text = f"NG draws these maps on the page {page['label']}."
    claim = new_claim(env, "existence", text=text, rule="R-SOURCE",
                      checks=list(checks or []) + [f"R-SOURCE: the page is the one {result.ref} names, a link from "
                                                   "NG's own menu"],
                      failed=[], passed=True, object_refs=[obj.ref] if obj is not None else [],
                      result_refs=[result.ref], tool=result.tool, rows_used=0)
    claim.update({"entity_kind": "page", "name": page["label"], "details": {"link": page["link"],
                                                                           "whose": page["whose"] or None}})
    return [Part(claim=claim, block="value", config=page_card(page["label"], page["link"]), title="Page in NG",
                 covers=[obj.ref] if obj is not None else [])]


def _no_page(env: ComposeEnv, result: Result, checks: list[str], obj: ObjectRef | None = None) -> Part:
    """A page NG's menu has but links nowhere (page_not_linked) is said as that, never as "NG has no page"."""
    obj = obj or _map_subject(env, result)
    summary = result.summary if isinstance(result.summary, dict) else {}
    scope = result.subject.scope or {}
    if isinstance(summary.get("page_not_linked"), str) and summary["page_not_linked"]:
        said = summary["page_not_linked"]
        checks.append(f"R-SOURCE: {result.ref} says NG's menu has the page, and no link to it is put together")
    else:
        if obj is not None:
            whose = f"{kind_words(obj, env.names)} objects of {platform_words(obj.platform, env.names)}"
        elif isinstance(scope.get("platform"), str):
            whose = str(platform_words(scope["platform"], env.names))
        else:
            whose = (f"the {env.names.class_label(scope['class']) or scope['class']} class"
                     if isinstance(scope.get("class"), str) else "these maps")
        said = f"NG has no topology page for {whose}"
        checks.append(f"R-SOURCE: {result.ref} names no page NG draws its maps on")
    return unavailable_part(env, "unsupported", said, rule="R-SOURCE", checks=checks, tool=result.tool, about=obj,
                            result_refs=[result.ref], said=said)


def _object_page(env: ComposeEnv, result: Result, obj: ObjectRef, checks: list[str]) -> list[Part]:
    """Never falls back to the platform's page in place of the object's own."""
    if obj.ref not in result.subject.object_refs:
        raise Failed("R-ROW-FOR-TARGET", "malformed_request",
                     f"{result.ref} was not read for {obj.name}, so it names no page of it; list_topology_types with "
                     f"object_ref {obj.ref} (its class and platform) names the object's own page",
                     missing=f"not for {obj.name}")
    checks.append(f"R-ROW-FOR-TARGET: {result.ref} was read for {obj.name}")
    own = [one for one in _map_pages(result) if one["whose"] == "object"]
    if not own:
        return [_no_page(env, result, checks, obj)]
    page = own[0]
    claim = new_claim(env, "existence", text=f"NG draws the maps of {obj.name} on its own page, {page['label']}.",
                      rule="R-SOURCE", checks=checks + [f"R-SOURCE: the page of {obj.name} that {result.ref} names, "
                                                        "a link from NG's own menu"],
                      failed=[], passed=True, object_refs=[obj.ref], result_refs=[result.ref], tool=result.tool,
                      rows_used=0)
    claim.update({"entity_kind": "page", "name": page["label"], "details": {"link": page["link"], "whose": "object"}})
    return [Part(claim=claim, block="value", config=page_card(page["label"], page["link"]), title="Page in NG",
                 covers=[obj.ref])]


def _page(draft: dict[str, Any], env: ComposeEnv, run: Attempt) -> list[Part]:
    """Only a result read for that object can name its own page."""
    result, _data = draft_source(env, draft, "existence", run.checks, tools=MAP_PAGE_TOOLS)
    refs = list((draft.get("subject") or {}).get("object_refs") or [])
    if refs:
        return _object_page(env, result, run.subject(refs[0]), run.checks)
    return page_parts(env, result, run.checks) or [_no_page(env, result, run.checks)]


def _row_label(row: dict[str, Any], field: str) -> str | None:
    """A label NG's row carries beside its key (kind_label, platform_label), as one line; None without one."""
    said = row.get(field)
    return one_line(said) or None if isinstance(said, str) else None


#: The tools whose results hold objects with their configuration: what "what is X" is answered with, as a card.
CARD_TOOLS = frozenset({"read_properties"})


def card_object_refs(env: ComposeEnv, draft: dict[str, Any], result: Result, data: Any,
                     checks: list[str]) -> list[str]:
    """Falls back to the row selector (row_for) when the draft names no subject; empty means no card."""
    refs = list((draft.get("subject") or {}).get("object_refs") or [])
    if refs:
        return refs
    selector = draft.get("row") if isinstance(draft.get("row"), dict) else {}
    if not any(selector.get(key) is not None for key in ("position", "object_ref", "pick")):
        return []
    _index, row = row_for(result, rows_of(data), None, selector, checks)
    held = held_object_of(env, row)
    if held is None:
        raise Failed("R-ROW-FOR-TARGET", "malformed_request", f"the row the draft points at in {result.ref} is no "
                                                              "object this conversation holds")
    return [held.ref]


def _summary_rows(data: Any, obj: ObjectRef, checks: list[str]
                  ) -> tuple[list[list[Any]], dict[str, Any] | None, list[dict[str, Any]]]:
    """The health and capacity rows the read kept beside an object's configuration, as the card's first rows."""
    held = (data.get("beside") or {}).get(obj.item_id) if isinstance(data, dict) else None
    if not isinstance(held, dict):
        return [], None, []
    health = held.get("health") if isinstance(held.get("health"), dict) and held["health"].get("state") else None
    capacity = [one for one in held.get("capacity") or [] if isinstance(one, dict) and one.get("text")]
    rows: list[list[Any]] = [["Health", health["state"]]] if health is not None else []
    rows += [[one["label"], one["text"]] for one in capacity]
    if rows:
        checks.append(f"R-SOURCE: NG's own health and capacity rows of {obj.name}, read with its configuration")
    return rows, health, capacity


def _object_card(env: ComposeEnv, run: Attempt, draft: dict[str, Any], result: Result, data: Any) -> Part:
    """"What is X": more properties than the card shows are said to be there, never dropped silently."""
    checks = run.checks
    refs = card_object_refs(env, draft, result, data, checks)
    obj = run.subject(refs[0])
    # the row is found again for the object itself: a selector that named it by position points at that very row
    _index, row = row_for(result, rows_of(data), obj, draft.get("row") or {}, checks)
    held = row.get("properties") if isinstance(row.get("properties"), dict) else {}
    order = [one.key[len("properties."):] for one in result.columns if one.key.startswith("properties.")]
    names = [name for name in order if name in held] + [name for name in held if name not in order]
    if not names:
        raise Failed("R-PRESENT", "malformed_request", f"{result.ref} holds no property of {obj.name}",
                     missing=f"NG returned none of the properties of {obj.name}")
    labels = {one.key[len("properties."):]: one.label for one in result.columns if one.key.startswith("properties.")}
    rows: list[list[Any]] = []
    for name in names:
        cell = held[name]
        own = cell.get("label") if isinstance(cell, dict) and isinstance(cell.get("label"), str) else None
        label = property_name(one_line(own) or labels.get(name) or _spelled_key(name))
        rows.append([label, _cell_words(cell, env.timezone, empty="") or None])
    checks.append(f"R-SOURCE: the configuration of {obj.name} as {result.ref} holds it ({len(rows)} properties)")
    as_of = epoch_ms((data if isinstance(data, dict) else {}).get("read_at")) or result.freshness.read_at
    kind = kind_words(obj, env.names)
    platform = platform_words(obj.platform, env.names)
    when = moment(as_of, env.timezone)
    told = told_apart(env, obj, checks=checks)
    text = f"Here is what NG shows for {told} ({kind}, {platform}), read {when}."
    first, health, capacity = _summary_rows(data, obj, checks)
    if health is not None:
        text += f" Its health is {health['state']}" + (f" ({one_line(health['reason'])})."
                                                        if health.get("reason") else ".")
    claim = new_claim(env, "existence", text=text, rule="R-SUBJECT R-SOURCE R-ROW-FOR-TARGET", checks=checks,
                      failed=[], passed=True, object_refs=[obj.ref], count_found=obj.candidates_found,
                      result_refs=[result.ref], tool=result.tool, rows_used=1,
                      reloaded=result.reloaded_from is not None)
    details: dict[str, Any] = {"kind": kind, "platform": platform, "properties": len(rows)}
    if health is not None:
        details["health"] = health["state"]
    if capacity:
        details["capacity"] = {one["label"]: one["text"] for one in capacity}
    claim.update({"entity_kind": "object", "name": obj.name, "details": details})
    # what NG's summary shows first, then filled properties in NG's order: an empty one never takes a filled one's place
    ordered = first + [row for row in rows if row[1] is not None] + [row for row in rows if row[1] is None]
    shown, hidden = ordered[:INLINE_ROWS], ordered[INLINE_ROWS:]
    badges = result_badges(result, None, env=env)
    if hidden:
        more = len(hidden)
        read = f"{more} more propert{'ies were' if more != 1 else 'y was'} read"
        named = [row[0] for row in hidden if row[1] is not None][:3]
        badges.append({"kind": "note", "text": f"{read}, such as {listed_names(named)}; ask for any of them by name"
                       if named else f"{read}; ask for one by its name"})
    config = {"columns": [column("property", "Property"), column("value", "Value")], "rows_inline": shown,
              "data_ref": data_ref(result, result.row_count or len(rows_of(data))), "total_rows": len(shown),
              "order": None, "status_palette": None, "collapsed": False, "window": None}
    return Part(claim=claim, block="table", config=config, title=f"{told} (as read {when})", badges=badges,
                covers=[obj.ref], said_above=True,
                carries=(told, "configuration", "as read now", [obj.ref]))


def _existence(draft: dict[str, Any], env: ComposeEnv, run: Attempt) -> Part | list[Part]:
    checks = run.checks
    hint = str(draft.get("entity_kind") or "")
    if hint == "page":
        return _page(draft, env, run)
    result, data = draft_source(env, draft, "existence", checks)
    if result.tool in CARD_TOOLS and card_object_refs(env, draft, result, data, []):
        # "what is X" over the configuration read for X: the object and a card of its properties
        return _object_card(env, run, draft, result, data)
    entity = listed_entity(result)
    if entity is None:
        raise Failed("R-SOURCE", "malformed_request", f"{result.ref} was read as {result.tool}"
                                                      + (f" ({_op(result)})" if _op(result) else "")
                                                      + ", which lists nothing that exists on its own",
                     missing="it is not a listing of things that exist")
    if hint and hint != entity and not {hint, entity} <= _AGREEING_ENTITIES:
        raise Failed("R-SOURCE", "malformed_request", f"{result.ref} lists {entity.replace('_', ' ')}s, not "
                                                      f"{hint.replace('_', ' ')}s",
                     missing=f"it lists {entity.replace('_', ' ')}s, not {hint.replace('_', ' ')}s")
    checks.append(f"R-SOURCE: {result.ref} lists {entity.replace('_', ' ')}s (read from the result)")
    rows = rows_of(data)
    if _op(result) == "detail" and rows:
        # one thing read whole: every setting it has, and what it holds
        return _detail_card(env, run, draft, result, rows, entity)
    if already_shown_whole(env, result, len(rows)):
        # "show more" over a listing the person already has whole: nothing is drawn again
        return all_shown_part(env, result, len(rows))
    _index, row = row_for(result, rows, None, draft.get("row") or {}, checks)
    name = first_field(row, *_ROW_NAME)
    if not isinstance(name, (str, int)) or isinstance(name, bool):
        raise Failed("R-PRESENT", "malformed_request", f"the row of {result.ref} carries no name",
                     missing="the listed row carries no name")
    name = one_line(name)
    details = _details(result, row, env.timezone, env.names)
    checks.append(f"R-SOURCE: '{name}' is listed by {result.tool}; nothing was created")
    what = None
    held = None
    if entity in _AGREEING_ENTITIES:
        # an object is said as what NG lists it as (its kind, by NG's label of it, and platform), never as a word
        # the draft chose
        held = held_object_of(env, row)
        platform = first_field(row, "platform", "hw_type")
        row_kind = first_field(row, "kind", "subsystem")
        # falls back to the raw key only when no label is held anywhere
        kind = kind_words(held, env.names) if held is not None else (
            _row_label(row, "kind_label") or (env.names.kind_label(platform, row_kind) if platform and row_kind
                                              else None) or (key_words(row_kind) if row_kind else None))
        platform_said = _row_label(row, "platform_label") or platform_words(platform, env.names)
        what = ", ".join(one_line(part) for part in (kind, platform_said) if part) or None
        # the platform tells the class too
        said = ("kind", "platform", "subsystem", "hw type") + (("class",) if platform_said else ())
        details = [(key, value) for key, value in details if key.casefold() not in said]
    text = existence_sentence(entity_kind=entity, name=str(name), details=details, what=what)
    # the existence of an object the conversation holds is a claim about that object: its subject names it
    claim = new_claim(env, "existence", text=text, rule="R-SOURCE", checks=checks, failed=[], passed=True,
                      object_refs=[held.ref] if held is not None else None,
                      count_found=held.candidates_found if held is not None else None,
                      result_refs=[result.ref], tool=result.tool, rows_used=1,
                      reloaded=result.reloaded_from is not None)
    claim.update({"entity_kind": entity, "name": str(name), "details": dict(details) or None})
    part = _text_part(claim, badges=result_badges(result, None, env=env))
    # several things of one listing are drawn as that listing's table, titled by what it lists when it is whole
    part.merge = ("existence", result.ref)
    part.config = _table_config(env, result, rows, order=None, window=None)
    if result.complete and rows:
        counted, noun = _counted(result)
        part.title = listing_title(env, result, rows, counted=counted, noun=noun, count=len(rows))
    return part


#: What a report item shows, as columns of the table of what the report holds (key in the item, label).
CONTENTS_COLUMNS = (("title", "Title"), ("type", "Item"), ("class", "Class"), ("platform", "Platform"),
                    ("kind", "Kind"), ("metrics", "Metrics"), ("properties", "Properties"), ("interval", "Interval"),
                    ("limit", "Limit"), ("format", "Format"))


def _setting_words(env: ComposeEnv, result: Result, row: dict[str, Any], key: str) -> str | None:
    """One setting of a thing read whole, in words; None when it holds nothing and NG gives no word for that."""
    column = next((one for one in result.columns if one.key == key), None)
    value = row.get(key)
    if value in (None, "", [], {}):
        return column.empty_text if column is not None and column.empty_text else None
    declared = _declared_words(result, key, value)
    if declared:
        return declared
    if key in ("class", "platform", "kind"):
        return row_label(row, key, env.names) or str(value)
    if column is not None and column.kind == "time" and epoch_ms(value) is not None:
        return moment(epoch_ms(value), env.timezone)
    if isinstance(value, bool):
        return "yes" if value else "no"
    if isinstance(value, (dict, list)):
        return _cell_words(value, env.timezone, empty="") or None
    return typed_text(value, env.timezone)


def _item_words(env: ComposeEnv, item: dict[str, Any], key: str) -> str | None:
    value = item.get(key)
    if value in (None, "", []):
        return None
    if key in ("class", "platform", "kind"):
        return row_label(item, key, env.names) or str(value)
    if isinstance(value, list):
        return ", ".join(_spelled_key(str(one)) if "_" in str(one) else str(one) for one in value)
    if key in ("type", "interval", "format"):
        return _spelled_key(str(value))
    return str(value)


def _detail_card(env: ComposeEnv, run: Attempt, draft: dict[str, Any], result: Result, rows: list[dict[str, Any]],
                 entity: str) -> list[Part]:
    """A report or a group read whole: a card of every setting NG keeps for it, and a table of what it holds."""
    checks = run.checks
    _index, row = row_for(result, rows, None, draft.get("row") or {}, checks)
    name = first_field(row, *_ROW_NAME)
    if not isinstance(name, (str, int)) or isinstance(name, bool):
        raise Failed("R-PRESENT", "malformed_request", f"the row of {result.ref} carries no name",
                     missing="the listed row carries no name")
    name = one_line(name)
    card = []
    for column_ in result.columns:
        if column_.kind in ("id", "json") or column_.show == "export" or column_.key in _ROW_NAME:
            continue
        said = _setting_words(env, result, row, column_.key)
        if said:
            card.append([column_.label, one_line(said)])
    word = ENTITY_WORDS.get(entity, entity.replace("_", " ").capitalize())
    checks.append(f"R-SOURCE: {word.lower()} '{name}' as {result.ref} read it whole ({len(card)} settings)")
    claim = new_claim(env, "existence", text=f"{word} '{name}' as NG keeps it:", rule="R-SOURCE", checks=checks,
                      failed=[], passed=True, result_refs=[result.ref], tool=result.tool, rows_used=1,
                      reloaded=result.reloaded_from is not None)
    claim.update({"entity_kind": entity, "name": name, "details": {label: value for label, value in card} or None})
    config = {"columns": [column("property", "Setting"), column("value", "Value")], "rows_inline": card,
              "data_ref": data_ref(result, result.row_count or 1), "total_rows": len(card), "order": None,
              "status_palette": None, "collapsed": False, "window": None}
    parts = [Part(claim=claim, block="table", config=config, title=name, badges=result_badges(result, None, env=env),
                  said_above=True)]
    items = [one for one in row.get("items") or [] if isinstance(one, dict)]
    if not items:
        return parts
    keys = [(key, label) for key, label in CONTENTS_COLUMNS if any(_item_words(env, one, key) for one in items)]
    table = [[_item_words(env, one, key) for key, _label in keys] for one in items]
    shown = table[:INLINE_ROWS]
    text = f"{word} '{name}' holds {len(items)} item{'s' if len(items) != 1 else ''}."
    held = new_claim(env, "existence", text=text, rule="R-SOURCE",
                     checks=[f"R-SOURCE: the items {result.ref} read for '{name}'"], failed=[], passed=True,
                     result_refs=[result.ref], tool=result.tool, rows_used=1,
                     reloaded=result.reloaded_from is not None)
    held.update({"entity_kind": entity, "name": name, "details": {"items": len(items)}})
    badges = [{"kind": "note", "text": f"{len(table) - len(shown)} more items are not shown here."}] \
        if len(table) > len(shown) else []
    contents = {"columns": [column(key, label) for key, label in keys], "rows_inline": shown,
                "data_ref": data_ref(result, result.row_count or 1), "total_rows": len(shown), "order": None,
                "status_palette": None, "collapsed": False, "window": None}
    parts.append(Part(claim=held, block="table", config=contents, title=f"What {name} holds", badges=badges,
                      said_above=True))
    return parts


def relation_draft(draft: dict[str, Any], env: ComposeEnv, composed: Composed) -> None:
    attempt(env, composed, draft, lambda run: _relation(draft, env, run))


def _held_ref_of(env: ComposeEnv, row: dict[str, Any]) -> ObjectRef | None:
    return held_object_of(env, row)


def _row_node(env: ComposeEnv, ref: ObjectRef | None, label: str, row: dict[str, Any] | None, kind: Any,
              platform: Any, item_id: Any, *, asked: bool) -> dict:
    row = row or {}
    link = (object_path(ref, env.names) if ref is not None else None) or (row_path(row, env.names) if row else None)
    kind_label = (ref.kind_label if ref is not None and ref.kind == kind else None) or row_label(row, "kind",
                                                                                                env.names)
    return relation_node(node_id=ref.ref if ref else str(item_id or label), label=label, kind=kind, platform=platform,
                         item_id=item_id, link=link, asked=asked, kind_label=kind_label, names=env.names)


def _relation_read(result: Result, row: dict[str, Any] | None) -> str | None:
    """None when the row does not tell; the draft must then name it."""
    args = _args(result)
    way = args.get("direction") if result.tool == "relations" else _op(result)
    row = row or {}
    if result.tool == "relations":
        if way == "children":
            # a walk down keeps the step it reached a row at and what lies between; one step is a child
            depth, hops = row.get("depth"), first_field(row, "path", "hops", "chain")
            return "topology_path" if is_number(depth) and depth > 1 and isinstance(hops, list) and hops else "child"
        if way in ("parents", "ancestry"):
            depth = row.get("depth")
            if is_number(depth):
                return "parent" if depth == 1 else "ancestor"
            return "parent" if way == "parents" else None
        return None
    if (result.tool, way) in (("custom_groups", "members"), ("tags", "items"), ("tags", "of_object")):
        return "member_of"
    if result.tool == "topology":
        return "topology_path" if isinstance(first_field(row, "path", "hops", "chain"), list) else "connected"
    return None


def _relation_subject(env: ComposeEnv, draft: dict[str, Any], result: Result, data: Any) -> str | None:
    """Used when the draft names no subject."""
    selector = draft.get("row") or {}
    way = _op(result)
    if (result.tool, way) in (("custom_groups", "members"), ("tags", "items")):
        if selector.get("object_ref"):
            return str(selector["object_ref"])
        return implied_object(env, result, data, selector) if selector.get("position") is not None else None
    if len(result.subject.object_refs) == 1:
        return result.subject.object_refs[0]
    named = [ref for ref in refs_in(_args(result)) if is_ref(ref, "o")]
    return named[0] if len(named) == 1 else None


def _relation(draft: dict[str, Any], env: ComposeEnv, run: Attempt) -> Part:
    checks = run.checks
    refs = list((draft.get("subject") or {}).get("object_refs") or [])
    result, data = draft_source(env, draft, "relation", checks)
    obj = run.subject(refs[0] if refs else _relation_subject(env, draft, result, data))
    args = _args(result)
    way = args.get("direction") if result.tool == "relations" else _op(result)
    allowed = RELATIONS_ALLOWED.get((result.tool, way if result.tool != "topology" else None), set())
    relation = str(draft.get("relation") or "")
    if not relation:
        peek_rows = rows_of(data)
        selector = draft.get("row") or {}
        peek = None
        if isinstance(selector.get("position"), int) and 0 <= selector["position"] < len(peek_rows):
            peek = peek_rows[selector["position"]]
        elif selector.get("object_ref"):
            peek = next((one for one in peek_rows if one.get("object_ref") == selector["object_ref"]), None)
        relation = _relation_read(result, peek) or ""
        if not relation:
            raise Failed("R-SOURCE", "malformed_request", f"{result.ref} does not tell which relation its row is",
                         missing="not which relation the answer is about")
        checks.append(f"R-SOURCE: the relation {relation} is read from how {result.ref} was read")
    if relation not in allowed:
        raise Failed("R-SOURCE", "malformed_request", f"{result.ref} was read as {result.tool}"
                                                      + (f" ({way})" if way else "") + f"; it proves "
                                                      + (", ".join(sorted(allowed)) or "no relation")
                                                      + f", not {relation}")
    rows = rows_of(data)
    selector = draft.get("row") or {}
    hops: list[dict[str, Any]] | None = None
    to_ref: ObjectRef | None = None
    if result.tool in ("custom_groups", "tags") and way in ("members", "items"):
        # the subject is one of the listed members; the other end is the group or the tag itself
        if not any(row.get("item_id") == obj.item_id for row in rows):
            raise Failed("R-ROW-FOR-TARGET", "malformed_request", f"{obj.name} is not among the members {result.ref} "
                                                                  "holds")
        held = data.get("group" if result.tool == "custom_groups" else "tag") if isinstance(data, dict) else None
        name = first_field(held, "name", "label") if isinstance(held, dict) else None
        name = name or args.get("group" if result.tool == "custom_groups" else "tag")
        if not name:
            raise Failed("R-PRESENT", "malformed_request", f"{result.ref} does not name its group or tag")
        to_label, to_kind, to_platform, to_item = str(name), None, None, None
        to_row = None
        checks.append(f"R-ROW-FOR-TARGET: {obj.name} is a listed member of {to_label}")
    else:
        if not _about(env, result, obj, members=False):
            row_ids = {row.get("item_id") for row in rows}
            if result.tool != "topology" or obj.item_id not in row_ids:
                raise Failed("R-SOURCE", "malformed_request", f"{result.ref} was not read for {obj.name}")
        checks.append(f"R-SOURCE: {result.ref} was read for {obj.name}")
        _index, row = row_for(result, rows, None, selector, checks)
        name = first_field(row, "name", "label", "tag")
        if not isinstance(name, str) or not one_line(name):
            raise Failed("R-PRESENT", "malformed_request", f"the row of {result.ref} names no object")
        name = one_line(name)
        if result.tool == "relations" and way == "ancestry" and relation == "parent":
            # an ancestry read lists every level above; only its nearest level is the parent
            depth = row.get("depth")
            if not (is_number(depth) and depth == 1):
                said = f"an ancestor at depth {depth}" if is_number(depth) else "an ancestor whose depth was not given"
                raise Failed("R-ROW-FOR-TARGET", "malformed_request", f"{name} is {said}, not a parent")
            checks.append(f"R-ROW-FOR-TARGET: {name} is at depth 1 of the ancestry, the parent")
        if result.tool == "relations" and way == "children":
            # a row several steps down is no child of the object: only its path says how the two are related
            depth, walked = row.get("depth"), first_field(row, "path", "hops", "chain")
            below = is_number(depth) and depth > 1
            if relation in ("child", "contains") and below:
                raise Failed("R-ROW-FOR-TARGET", "malformed_request",
                             f"{name} lies {depth} steps below {obj.name}, not among its children")
            if relation == "topology_path":
                if not (below and isinstance(walked, list) and walked):
                    raise Failed("R-ROW-FOR-TARGET", "malformed_request",
                                 f"{name} is a child of {obj.name}, reached by no path")
                checks.append(f"R-ROW-FOR-TARGET: {name} lies {depth} steps below {obj.name}, by its path")
        to_label = name
        to_kind, to_platform = first_field(row, "kind", "subsystem"), first_field(row, "platform", "hw_type")
        to_item = row.get("item_id")
        to_row = row
        to_ref = _held_ref_of(env, row)
        path = first_field(row, "path", "hops", "chain")
        if relation == "topology_path" and isinstance(path, list):
            hops = []
            for step in path:
                if isinstance(step, dict) and first_field(step, "name", "label"):
                    held_step = _held_ref_of(env, step)
                    hops.append({"label": str(first_field(step, "name", "label")),
                                 "kind": str(first_field(step, "kind", "subsystem") or "") or None,
                                 "object_ref": held_step.ref if held_step else None})
    checks.append(f"R-SOURCE: both ends are in {result.ref}")
    kind_said = to_kind
    if relation == "member_of" and result.tool in MEMBERSHIP_WORDS:
        to_kind = kind_said = MEMBERSHIP_WORDS[result.tool]  # a tag or a custom group is said as what it is
    elif to_row:
        # the kind is said by NG's label of it, by its key when NG gives none
        kind_said = row_label(to_row, "kind", env.names) or to_kind
    to_said = f"{to_label}" + (f" ({kind_said})" if kind_said else "")
    count = one_of(env, obj)
    if count:
        checks.append(f"R-CARDINALITY: the words matched {count} objects; the claim covers one")
    # the subject is never placed by what the relation answers
    told = told_apart(env, obj, checks=checks, avoid=[to_label, *(one["label"] for one in hops or [])])
    text = relation_sentence(relation=relation, from_=who(told, count), to=to_said,
                             hops=[one["label"] for one in hops or []])
    claim = new_claim(env, "relation", text=text, rule="R-SUBJECT R-SOURCE R-ROW-FOR-TARGET", checks=checks,
                      failed=[], passed=True, object_refs=[obj.ref], count_found=obj.candidates_found,
                      result_refs=[result.ref], tool=result.tool, rows_used=1,
                      reloaded=result.reloaded_from is not None)
    claim.update({"relation": relation, "from_ref": obj.ref, "to_ref": to_ref.ref if to_ref else None,
                  "to_label": to_label, "hops": hops})
    root = told_label(env, obj, told)
    nodes = [object_node(obj, asked=True, names=env.names)]
    edges = []
    previous = nodes[0]["id"]
    for hop in hops or []:
        node = relation_node(node_id=str(hop["label"]), label=hop["label"], kind=hop["kind"], asked=False,
                             names=env.names)
        if hop["object_ref"]:
            node["id"] = hop["object_ref"]
        nodes.append(node)
        edges.append({"from": previous, "to": node["id"], "kind": EDGE_WORDS.get(relation)})
        previous = node["id"]
    target = _row_node(env, to_ref, to_label, to_row, to_kind, to_platform, to_item, asked=True)
    nodes.append(target)
    edges.append({"from": previous, "to": target["id"], "kind": EDGE_WORDS.get(relation)})
    direction = str(way) if way else ("path" if relation == "topology_path" else relation)
    config = {"root": root, "direction": direction, "nodes": nodes[:INLINE_NODES],
              "edges": edges, "data_ref": data_ref(result, len(rows)) if len(rows) > 1 else None}
    return Part(claim=claim, block="relations", config=config, title=f"Related to {obj.name}",
                badges=result_badges(result, None, env=env), covers=[obj.ref] + ([to_ref.ref] if to_ref else []),
                merge=("relations", result.ref, obj.ref))


#: The most pictures one passage brings into its block.
MAX_PASSAGE_IMAGES = 8


def _page_url(hit: dict[str, Any]) -> str | None:
    """None for an in-house page, or a hit stored before addresses were kept."""
    url = hit.get("url")
    return url if isinstance(url, str) and url.startswith(("https://", "http://")) else None


def _passage_images(hit: dict[str, Any]) -> list[str]:
    """Paths inside this installation only."""
    images = hit.get("images")
    kept = [one for one in images if isinstance(one, str) and one.startswith("/") and not one.startswith("//")] \
        if isinstance(images, list) else []
    return kept[:MAX_PASSAGE_IMAGES]


def _passage_captions(hit: dict[str, Any]) -> dict[str, str]:
    """Each of the passage's pictures' caption in the manual, by picture path."""
    images, captions = hit.get("images"), hit.get("image_captions")
    if not isinstance(images, list) or not isinstance(captions, list):
        return {}
    return {image: caption.strip() for image, caption in zip(images, captions)
            if isinstance(image, str) and isinstance(caption, str) and caption.strip()}


def doc_answer_draft(draft: dict[str, Any], env: ComposeEnv, composed: Composed) -> None:
    attempt(env, composed, draft, lambda run: _doc_answer(draft, env, run))


def _quotable(one: Any) -> bool:
    return isinstance(one, dict) and isinstance(one.get("chunk_id"), str) and isinstance(one.get("text"), str)


def _quoted_passages(env: ComposeEnv, draft: dict[str, Any], result: Result, held: dict[str, Any],
                     hit: dict[str, Any]) -> list[dict[str, Any]] | None:
    """What one answer from the manual quotes: the look-up's sections plus the hit of every doc_answer draft over
    it, in page order; None when the look-up stored no sections (the named hit alone is quoted)."""
    sections = [one for one in held.get("sections") or [] if _quotable(one)]
    if not sections:
        return None
    named = {draft.get("doc_hit")} | {
        one.get("doc_hit") for one in env.drafts
        if isinstance(one, dict) and one.get("kind") == "doc_answer" and result.ref in (one.get("result_refs") or [])}
    quoted = {one["chunk_id"]: one for one in sections}
    for one in [hit, *(held.get("hits") or [])]:
        if _quotable(one) and one["chunk_id"] in named:
            quoted.setdefault(one["chunk_id"], one)
    return sorted(quoted.values(), key=lambda one: (0, one["position"]) if is_number(one.get("position")) else (1, 0))


def _section_body(one: dict[str, Any]) -> tuple[str, bool]:
    """A section's block text without its own pointer to the page, and whether it was cut short."""
    plain = one.get("plain")
    if isinstance(plain, str) and plain.strip():
        body = plain.strip()
        cut = body.endswith(REST_ON_PAGE)
        return (body[: -len(REST_ON_PAGE)].rstrip() if cut else body), cut
    body = one["text"].strip()
    cut = body.endswith("\n\n…") or body == "…"
    return (body[:-1].rstrip() if cut else body), cut


def _sections_markdown(quoted: list[dict[str, Any]], more_on_page: bool) -> str:
    """The sections one after another; one line at the end says where the rest of the page is."""
    said: list[str] = []
    cut = False
    for number, one in enumerate(quoted):
        body, short = _section_body(one)
        cut = cut or short
        if short and number < len(quoted) - 1:
            body = f"{body}\n\n…" if body else "…"
        if body:
            said.append(body)
    last_cut = bool(quoted) and _section_body(quoted[-1])[1]
    if last_cut:
        said.append(REST_ON_PAGE)
    elif cut or more_on_page:
        said.append(REST_WORDS)
    return "\n\n".join(said)


def _doc_answer(draft: dict[str, Any], env: ComposeEnv, run: Attempt) -> Part:
    checks = run.checks
    result, data = draft_source(env, draft, "doc_answer", checks, tools={"search_docs"})
    held = data if isinstance(data, dict) else {}
    if held.get("band") != "accept":
        raise Failed("R-DOC-ACCEPT", "unsupported", "I have no passage in the manual for that")
    hit = next((one for one in held.get("hits") or [] if isinstance(one, dict)
                and one.get("chunk_id") == draft.get("doc_hit")), None)
    if hit is None or not isinstance(hit.get("text"), str) or not isinstance(hit.get("citation"), str):
        raise Failed("R-DOC-ACCEPT", "malformed_request", f"{result.ref} holds no passage {draft.get('doc_hit')!r}")
    checks.append("R-DOC-ACCEPT: the passage and its citation come from the index, band accept")
    quoted = _quoted_passages(env, draft, result, held, hit)
    best = hit if quoted is None else next((one for one in held.get("hits") or [] if _quotable(one)), hit)
    citation = hit["citation"].strip()
    if quoted is None:
        passage = hit["text"].strip()
        shown = hit.get("plain") if isinstance(hit.get("plain"), str) and hit["plain"].strip() else passage
    else:
        passage = "\n\n".join(one["text"].strip() for one in quoted)
        shown = _sections_markdown(quoted, held.get("more_on_page") is not False)
    title = str(hit.get("title") or hit.get("page") or "XorMon documentation")
    url = _page_url(hit)
    # the tab of the look-up's own sections (else the hit's): the block and its source name it, the address opens it
    tabbed = [one for one in [*(held.get("sections") or []), hit]
              if isinstance(one, dict) and isinstance(one.get("tab"), str)]
    if tabbed:
        title = f"{title} {TAB_STEP} {tabbed[0]['tab']}"
        url = _page_url(tabbed[0]) or url
    # the source line the claim carries says what the block shows: the same title and address
    if url:
        citation = f"Source: [{title}]({url})"
    claim = new_claim(env, "doc_answer", text=f"{passage}\n\n{citation}", rule="R-DOC-ACCEPT", checks=checks,
                      failed=[], passed=True, result_refs=[result.ref], tool=result.tool, rows_used=1)
    claim.update({"page": {"file": str(hit.get("page") or ""), "title": title, "url": url}, "citation": citation,
                  "passage": passage, "heading": best.get("heading") if isinstance(best.get("heading"), str) else None,
                  "band": "accept", "score": best.get("score") if is_number(best.get("score")) else None,
                  "docs_index_version": str(held.get("index_version") or "")})
    part = _text_part(claim, title=title)
    # the citation is drawn once below the text, never as a line of the text itself
    part.merge = ("doc_answer", result.ref)
    # the page the text is quoted from; the addresses the text links to are links in the text itself
    citations = [{"title": title, "url": url}]
    images: list[str] = []
    captions: dict[str, str] = {}
    for one in quoted or [hit]:
        images += [image for image in _passage_images(one) if image not in images]
        captions.update(_passage_captions(one))
    part.config = {"markdown": shown.strip(), "citations": citations}
    if images:
        part.config["images"] = images[:MAX_PASSAGE_IMAGES]
        named = [captions.get(image, "")[:300] for image in part.config["images"]]
        if any(named):
            part.config["image_captions"] = named
    return part


#: How each per-object kind an absence may be said as is composed.
PER_OBJECT_COMPOSERS = {"forecast": forecast_draft, "recommendation": recommendation_draft, "state": state_draft}


def about_draft(draft: dict[str, Any], env: ComposeEnv, composed: Composed) -> None:
    attempt(env, composed, draft, lambda run: _about_answer(draft, env, run))


def _about_answer(draft: dict[str, Any], env: ComposeEnv, run: Attempt) -> Part:
    """R-ABOUT: the answer to "what can you do" is the about result, laid out by its template word for word."""
    checks = run.checks
    result, data = draft_source(env, draft, "about", checks, tools={"about"})
    payload = data.get("about") if isinstance(data, dict) else None
    if not isinstance(payload, dict) or payload.get("view") not in ("installation", "class", "platform"):
        raise Failed("R-SOURCE", "malformed_request", f"{result.ref} holds no answer of what I can help with")
    checks.append("R-ABOUT: every area, platform, kind, number and example is the about result's own")
    claim = new_claim(env, "about", text=about_fallback(payload), rule="R-ABOUT", checks=checks, failed=[],
                      passed=True, result_refs=[result.ref], tool=result.tool)
    claim.update({"view": payload["view"], "seen_by": str(payload.get("seen_by") or "")})
    part = _text_part(claim)
    part.merge = None
    part.config = about_config(payload)
    return part
