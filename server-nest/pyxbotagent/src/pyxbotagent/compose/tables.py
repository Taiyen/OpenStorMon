"""Stored results as a client draws them: the same functions build a block's inline rows and every later page (page_of), so a table is consistent throughout; item_id/object_ref never become columns, but ride on the name cell for its link.
A cell is never raw JSON: a column's kind says a structure in words or sends it to the export only; data shapes are a list of rows, or rows/series/items/bins/nodes/hits inside an object."""

from __future__ import annotations

import json
import math
from datetime import datetime, timezone as utc_zone
from typing import Any, Sequence

from ..core.asked_unit import asked_unit
from ..core.datapage import LINK_ONLY
from ..core.model import DATA_PAGE_CONTRACT
from ..core.refs import Column, Result
from ..core.units import (YES_NO_TYPE, conversion_from, convert, drawn_as_said, flag_of, human_amount,
                          output_unit_of, prefix_ladder, printable_unit, unit_key_of, yes_no)
from ..core.words import words_of
from .display import (column, column_of, named_cell, names_cell, schedule_cell, status_cell,
                      structure_cell)
from .links import in_app_path, row_ui_path
from .plain import plain_cells, plain_columns
from .sentences import (MODE_WORDS, NOT_SET, converts, is_time_unit, key_words, moment, one_line, record_text, spoken,
                        times_of, unit_said, value_words)

#: What a block carries inline; the rest is read through its DataRef.
INLINE_ROWS = 20
INLINE_POINTS = 200
INLINE_NODES = 200
#: The page size a DataRef suggests (the data route takes at most 1000).
PAGE_SIZE = 100
MAX_PAGE = 1000
#: Where an object holding stored data keeps its rows, in the order they are looked for.
ROW_LIST_KEYS = ("rows", "series", "items", "bins", "nodes", "hits")
#: Row fields that identify a row for code, never a column of a table.
IDENTITY_FIELDS = ("item_id", "object_ref")
IDENTITY_COLUMNS = ("item_id", "object_ref", "ref")
#: Row fields that hold inner lists, never a cell.
INNER_FIELDS = ("points", "bins", "properties", "path", "hops")
#: The row field that holds the path of the object's page; it is the link of the name cell, never a column.
PATH_FIELD = "ui_path"
#: The suffix of the row field that holds NG's label of the key in the field before it (platform_label).
LABEL_SUFFIX = "_label"
#: Suffix of the row field holding the person's cell for the field before it (e.g. parent_cell names an object); drawn in that field's column, never sent to the model.
CELL_SUFFIX = "_cell"


def is_number(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def epoch_ms(value: Any) -> int | None:
    """A time as epoch milliseconds: a number (seconds or milliseconds, told apart by size) or an ISO text."""
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float)) and math.isfinite(value):
        number = int(value)
        return number if number >= 100_000_000_000 else number * 1000
    text = str(value or "").strip()
    if not text:
        return None
    if text.isdigit():
        return epoch_ms(int(text))
    try:
        stamp = datetime.fromisoformat(text.replace("Z", "+00:00"))
    except ValueError:
        return None
    if stamp.tzinfo is None:
        stamp = stamp.replace(tzinfo=utc_zone.utc)
    return int(stamp.timestamp() * 1000)


def rows_of(data: Any, name: str | None = None) -> list[dict[str, Any]]:
    """The rows of stored data: under `name` when given, else the first row-list key present; a bare list is its own rows."""
    if isinstance(data, list):
        held: Any = data
    elif isinstance(data, dict):
        keys = (name,) if name else ROW_LIST_KEYS
        held = next((data[key] for key in keys if isinstance(data.get(key), list)), None)
    else:
        held = None
    return [row for row in held if isinstance(row, dict)] if isinstance(held, list) else []


def value_at(row: dict[str, Any], key: str) -> Any:
    """A row field by its column key; a dotted key (properties.os) reads a field inside the row."""
    if key in row:
        return row[key]
    current: Any = row
    for part in key.split("."):
        if not isinstance(current, dict) or part not in current:
            return None
        current = current[part]
    return current


def _beside_a_key(key: str, row: dict[str, Any]) -> bool:
    """True for a row field that's NG's label, the person's cell, or the page path of another field: shown in that field's cell, never as its own column."""
    return key == PATH_FIELD or any(key.endswith(suffix) and key[:-len(suffix)] in row
                                    for suffix in (LABEL_SUFFIX, CELL_SUFFIX))


def shown_value(row: dict[str, Any], key: str) -> Any:
    """The person's cell for a column: the row's kept `key_cell`, else the field itself."""
    kept = row.get(key + CELL_SUFFIX)
    return kept if kept is not None else value_at(row, key)


def id_key_of(result: Result) -> str | None:
    """The column key of the id NG keeps a row's item by, if the result declares one; never drawn, but rides on the row's name cell as its key."""
    for one in result.columns or ():
        if one.kind == "id" and one.key not in IDENTITY_COLUMNS:
            return one.key
    return None


def _fills(value: Any) -> bool:
    """True for a value a cell says something with: anything but nothing, an empty word or an empty list."""
    return value is not None and value != "" and value != [] and value != {}


def declared_columns(columns: Sequence[Column], rows: Sequence[dict[str, Any]]) -> list[Column]:
    """The columns a table declares that some row fills, plus id columns and any with empty_text; a table with no rows keeps everything declared."""
    if not rows:
        return list(columns)
    return [one for one in columns
            if one.kind == "id" or one.empty_text or any(_fills(shown_value(row, one.key)) for row in rows)]


#: The columns that say what an object is and where it stands; never a measured or status column, whose one value
#: on every row is the answer, not its context.
CONTEXT_COLUMNS = ("class", "platform", "kind", "parent")
#: Context columns said by NG's label of a key; a bare key is never folded into a title.
_LABELLED_CONTEXT = ("class", "platform", "kind")


def _same_cell(one: Any, other: Any) -> bool:
    if isinstance(one, dict) and isinstance(other, dict):
        return (one.get("text"), one.get("item_id"), one.get("key")) == (other.get("text"), other.get("item_id"),
                                                                         other.get("key"))
    return one == other


def _sayable(key: str, cell: Any) -> bool:
    """A context cell a title can say: NG's label for a class, platform or kind; a name for a parent."""
    if key in _LABELLED_CONTEXT:
        return isinstance(cell, dict) and bool(cell.get("key")) and bool(one_line(cell.get("text")))
    text = cell.get("text") if isinstance(cell, dict) else cell
    return isinstance(text, str) and bool(one_line(text))


def shared_context(result: Result, rows: Sequence[dict[str, Any]]) -> dict[str, Any]:
    """The context columns that hold one sayable value on every row of a whole answer (or its declared narrowing), by
    key, with that cell; a title says them once and the rows leave them out."""
    if len(rows) < 2 or not all(isinstance(row.get("item_id"), str) and row["item_id"] for row in rows):
        return {}
    if not result.complete and result.narrowed is None:
        return {}
    shared: dict[str, Any] = {}
    for one in result.columns or ():
        if one.key not in CONTEXT_COLUMNS or one.kind == "id":
            continue
        held = column_of(one)
        first = cell_of(rows[0], held)
        if _sayable(one.key, first) and all(_same_cell(first, cell_of(row, held)) for row in rows[1:]):
            shared[one.key] = first
    return shared


def _links_somewhere(rows: Sequence[dict[str, Any]], column: dict[str, Any]) -> bool:
    """True when some row's cell names an object NG can link to (its id or its page)."""
    for row in rows:
        cell = cell_of(row, column)
        if isinstance(cell, dict) and (cell.get("item_id") or cell.get("link")):
            return True
    return False


def columns_of(result: Result, rows: Sequence[dict[str, Any]]) -> list[dict[str, Any]]:
    """The result's own columns minus id/identity columns, each with its printable unit; for a result declaring none, one column per plain field of its rows. A context column every row shares goes to the export only (the title says it), and a link column whose cells link nowhere is sent as text."""
    if result.columns:
        made = [column_of(one) for one in result.columns if one.key not in IDENTITY_COLUMNS and one.kind != "id"]
        shared = shared_context(result, rows)
        # the platform tells the class, so the class is shown only for a row that names no platform
        platform_says_class = any(held["key"] == "platform" for held in made) and bool(rows) and all(
            _fills(value_at(row, "platform")) for row in rows if _fills(value_at(row, "class")))
        for held in made:
            if held["key"] in shared or (held["key"] == "class" and platform_says_class):
                held["show"] = "export"
            if held["kind"] == "link" and rows and not _links_somewhere(rows, held):
                held["kind"] = "text"
        _one_prefix(rows, made)
        _in_asked_unit(result, made)
        _measured_as_read(result, rows, made)
        return made
    seen: dict[str, dict[str, Any]] = {}
    for row in rows[:INLINE_ROWS]:
        for key, value in row.items():
            if key in IDENTITY_FIELDS or key in INNER_FIELDS or isinstance(value, (dict, list)) \
                    or _beside_a_key(key, row):
                continue
            held = seen.setdefault(key, column(key, key.replace("_", " ").capitalize(), kind="number"))
            if value is not None and not is_number(value):
                held["kind"] = "text"
    made = list(seen.values())
    _in_asked_unit(result, made)
    return made


#: Units whose column is read on one prefix that fits its numbers (2400000000 Hz as 2.4 GHz), with their step.
ONE_PREFIX_UNITS: dict[str, tuple[int, tuple[str, ...]]] = {"Hz": prefix_ladder("hertz")}
#: How a column's numbers are scaled for the person; taken off the column before it is sent (plain_columns).
SCALE_KEY = "_scale"


def _number_in(value: Any, unit: str) -> float | None:
    if is_number(value):
        return value
    if isinstance(value, dict) and is_number(value.get("value")) and printable_unit(value.get("unit")) == unit:
        return value["value"]
    return None


def _one_prefix(rows: Sequence[dict[str, Any]], made: list[dict[str, Any]]) -> None:
    """The columns of one unit get the prefix that fits their largest number, the same on every page."""
    by_unit: dict[str, list[dict[str, Any]]] = {}
    for held in made:
        unit = held.get("unit") or ""
        if held.get("kind") == "number" and any(unit.endswith(base) and unit[:len(unit) - len(base)] in prefixes
                                                for base, (_step, prefixes) in ONE_PREFIX_UNITS.items()):
            by_unit.setdefault(unit, []).append(held)
    for unit, held in by_unit.items():
        base, (step, prefixes) = next((base, ladder) for base, ladder in ONE_PREFIX_UNITS.items()
                                      if unit.endswith(base))
        at = prefixes.index(unit[:len(unit) - len(base)])
        numbers = [abs(number) for one in held for row in rows
                   if (number := _number_in(shown_value(row, one["key"]), unit))]
        if not numbers:
            continue
        top, index = max(numbers) * step ** at, 0
        while index + 1 < len(prefixes) and top >= step ** (index + 1):
            index += 1
        if index != at:
            for one in held:
                # NG's precision is for its own default prefix, so the client rounds by size instead
                one.pop("precision", None)
                one.update({"unit": prefixes[index] + base, SCALE_KEY: {"by": step ** (index - at), "from": unit}})


def _in_asked_unit(result: Result, made: list[dict[str, Any]]) -> None:
    """The number columns the asked unit converts are drawn in it, on every page alike; the unit goes without its key,
    so the window does not step the numbers again."""
    asked = asked_unit(result)
    if asked is None:
        return
    output, shown = asked
    for held in made:
        unit = (held.get(SCALE_KEY) or {}).get("from") or held.get("unit")
        if held.get("kind") == "number" and held["key"] in MEASURED_KEYS and not unit and not held.get("unit_key"):
            # numbers in several units are converted row by row, beside the row's unit
            held.pop("precision", None)
            held[SCALE_KEY] = {"per_row": shown, "asked": True}
            for one in made:
                if one["key"] == "unit" and one.get("kind") == "text":
                    one[SCALE_KEY] = {"per_row": shown}
            continue
        conversion = conversion_from(held.get("unit_key") or unit, output) if held.get("kind") == "number" else None
        if conversion is None:
            continue
        held.pop("precision", None)
        held.update({"unit": shown, "unit_key": None, SCALE_KEY: {"by": float(1 / conversion.factor), "from": unit,
                                                                   "asked": True}})


#: The columns of a read that each hold one statistic of an object's measure over the window.
MEASURED_KEYS = ("value", "compare_value", "change")
#: The most decimals a value beside a tested threshold is given to stay apart from it.
MAX_APART_DECIMALS = 4


def _measured_as_read(result: Result, rows: Sequence[dict[str, Any]], made: list[dict[str, Any]]) -> None:
    """A measured column names the statistic read and keeps its values apart from a tested threshold."""
    if result.tool != "read_metrics":
        return
    statistic = MODE_WORDS.get(result.values_mode or "")
    # a read of the newest sample says so in its window already
    latest = result.window is not None and result.window.kind == "latest"
    for held in made:
        label = str(held.get("label") or "")
        if (held["key"] in MEASURED_KEYS and held["kind"] == "number" and statistic and not latest and label
                and words_of(label)[:1] != [statistic]):
            held["label"] = f"{statistic.capitalize()} {label}"
    tested = next((one for one in made if one["key"] == "value" and one["kind"] == "number"), None)
    places = _apart_from_threshold(result, rows, tested) if tested is not None else None
    if places is not None:
        tested["precision"] = places


def _apart_from_threshold(result: Result, rows: Sequence[dict[str, Any]], column: dict[str, Any]) -> int | None:
    """Decimals that show each value's distance from the tested threshold down to its first digit."""
    args = result.recipe.args if isinstance(result.recipe.args, dict) else {}
    tested = args.get("filter")
    if not isinstance(tested, dict) or not is_number(tested.get("value")):
        return None
    unit = tested.get("unit")
    if unit and unit_key_of(unit) != column.get("unit_key") and printable_unit(unit) != column.get("unit"):
        return None
    if (unit and (column.get(SCALE_KEY) or {}).get("asked")) or (column.get(SCALE_KEY) or {}).get("per_row"):
        return None
    if human_amount(1, column.get("unit_key"))[1] is not None:
        return None  # a stepped amount such as bytes is drawn in its own steps
    by = (column.get(SCALE_KEY) or {}).get("by", 1)
    threshold = float(tested["value"]) / by
    needed: list[tuple[int, int]] = []
    for row in rows:
        value = value_at(row, "value")
        number = value.get("value") if isinstance(value, dict) else value
        number = number / by if is_number(number) else number
        if is_number(number) and number != threshold:
            needed.append((max(0, -math.floor(math.log10(abs(number - threshold)))), _drawn_decimals(number)))
    declared = column.get("precision")
    most = min(max((one for one, _drawn in needed), default=0), MAX_APART_DECIMALS)
    if declared is not None:
        return most if most > declared else None
    # without NG's precision the client rounds by size, which may already show the digits needed
    return most if any(one > drawn for one, drawn in needed) else None


def _drawn_decimals(number: float) -> int:
    """The decimals the chat draws a number with when NG gives no precision."""
    size = abs(number)
    if size >= 100:
        return 1
    if size >= 1 or size == 0:
        return 2
    return 2 - math.floor(math.log10(size))


def _plain(value: Any) -> Any:
    """A value as a plain cell: text, number, or yes/no; a structure goes to the export instead (structure_cell)."""
    if isinstance(value, str):
        return one_line(value)  # a cell is one line; NG's trailing line breaks are not part of the value
    if value is None or isinstance(value, bool) or is_number(value):
        return value
    if isinstance(value, float):
        return None  # a number that is not finite is no value
    return structure_cell(json.loads(json.dumps(value, default=str)))


def typed_text(cell: Any, timezone: str | None = None, *, empty: str = NOT_SET) -> str:
    """How a configuration value is said: a quantity uses NG's own print (or a rounded number), a value without a unit is said as stored (never rounded; a word stored for programs said as a word), a time as a time, a yes/no flag as yes or no, nothing as `empty`."""
    if not isinstance(cell, dict):
        return record_text(cell)
    value = cell.get("value", cell.get("number"))
    unit, raw, shown = printable_unit(cell.get("unit")), cell.get("raw"), cell.get("text")
    if cell.get("type") == YES_NO_TYPE:
        flag = flag_of(value) if value is not None else flag_of(raw)
        if flag is not None:
            return yes_no(flag)
    if cell.get("type") == "timestamp" or is_time_unit(unit):
        at = epoch_ms(value if value not in (None, "") else raw)
        if at is not None:
            return moment(at, timezone)
    if is_number(value) and unit_said(unit) is not None:
        # NG's own print first, unless the person asked another unit; a bare number of bytes is put on NG's ladder
        # by the key of its unit
        key = unit_key_of(cell.get("unit"))
        return (one_line(shown) if isinstance(shown, str) and shown.strip() and not converts(unit, key)
                else spoken(value, unit, unit_key=key))
    if cell.get("unit_unknown") is True and not unit and isinstance(shown, str) and shown.strip():
        return one_line(shown)
    if isinstance(raw, str) and raw.strip():
        return value_words(raw)
    if isinstance(value, str) and value.strip():
        return value_words(value)
    if value is not None and value != "":
        return record_text(value)
    return (one_line(shown) if isinstance(shown, str) else "") or empty


#: The longest item id a cell carries (common.json ItemId).
MAX_ITEM_ID = 128
#: Fields of a stored value that make it a measured or configured value (said by typed_text), not a named cell.
_VALUE_FIELDS = ("value", "raw", "unit", "number", "type")


_in_app = in_app_path


#: Column kinds whose cells are said by their own cell type, whatever the stored value's shape.
_TYPED_KINDS = ("json", "schedule", "names")


def _typed_kind_cell(value: Any, kind: str) -> Any:
    """The cell for a column whose kind says its structured values: a schedule in words, named items, or (kind unspecified) an export-only cell."""
    if value is None or value == "":
        return None
    if kind == "schedule":
        return schedule_cell(value)
    if kind == "names":
        return names_cell(value)
    return structure_cell(json.loads(json.dumps(value, default=str)))


def _named_cell(value: Any) -> dict[str, Any] | None:
    """A stored cell naming an object: its text, item id, NG link and key, kept identical across pages; None for anything else or a link outside NG."""
    if not isinstance(value, dict) or not isinstance(value.get("text"), str) \
            or any(key in value for key in _VALUE_FIELDS):
        return None
    out: dict[str, Any] = {"text": one_line(value["text"])}
    item_id = value.get("item_id")
    if isinstance(item_id, str) and item_id.strip() and len(item_id) <= MAX_ITEM_ID:
        out["item_id"] = item_id
        if value.get(LINK_ONLY) is True:
            out[LINK_ONLY] = True  # the id is where a link goes (display.link_cell), on every page alike
    link = _in_app(value.get("link")) or _in_app(value.get(PATH_FIELD))
    if link:
        out["link"] = link
    if isinstance(value.get("key"), str) and value["key"]:
        out["key"] = value["key"]
    return out if len(out) > 1 else None


def _labelled_cell(row: dict[str, Any], key: str, value: Any) -> dict[str, Any] | None:
    """A key NG labelled in the row (e.g. platform/platform_label): the label to show, the key beside it; None if unlabelled."""
    label = row.get(key + LABEL_SUFFIX)
    if not isinstance(value, str) or not value or not isinstance(label, str) or not one_line(label):
        return None
    return {"text": one_line(label), "key": value}


def _in_column_unit(value: Any, column: dict[str, Any]) -> bool:
    """A number goes in raw only when it is in the column's unit and the window will show it as its words say."""
    if (not isinstance(value, dict) or not is_number(value.get("value"))
            or value.get("type") in (YES_NO_TYPE, "timestamp") or is_time_unit(value.get("unit"))
            or not drawn_as_said(value.get("unit"), value.get("stepped"))):
        return False
    unit = value.get("unit")
    key = unit_key_of(unit)
    if key is not None:
        return key == column.get("unit_key")
    return printable_unit(unit) is not None and printable_unit(unit) == column.get("unit")


def cell_of(row: dict[str, Any], column: dict[str, Any], *, timezone: str | None = None,
            id_key: str | None = None) -> Any:
    """One cell (data-ref.json Cell): a primitive, or a typed shape per column kind; a structure is said by the kind or sent to the export, never raw JSON. `id_key` (id_key_of) supplies an id for a name that has none of its own."""
    value = shown_value(row, column["key"])
    kind = column.get("kind")
    if kind in _TYPED_KINDS:
        return _typed_kind_cell(value, kind)
    named = _named_cell(value)
    if named is not None:
        return named
    scaled = column.get(SCALE_KEY)
    if scaled and scaled.get("per_row"):
        output = output_unit_of(scaled["per_row"])
        conversion = conversion_from(row.get("unit"), output) if output is not None else None
        if column["key"] == "unit" and kind != "number":
            return scaled["per_row"] if conversion is not None else _plain(value)
        if conversion is not None and is_number(value):
            return float(f"{convert(value, conversion):.12g}")
    elif kind == "number" and scaled and (number := _number_in(value, scaled["from"])) is not None:
        return float(f"{number / scaled['by']:.12g}")
    if kind == "number" and _in_column_unit(value, column):
        return value["value"]
    if isinstance(value, dict) and any(key in value for key in ("text", "value", "raw")):
        # a typed value (a configuration property): said the way its sentence says it
        value = typed_text(value, timezone, empty="") or None
    if value is None:
        return None
    if isinstance(value, (dict, list)):
        return _plain(value)
    if kind == "status":
        return status_cell(value, palette=column.get("palette"))
    if kind == "time":
        at = epoch_ms(value)
        return {"text": moment(at, timezone), "time": at} if at is not None else str(value)
    if kind == "number":
        return value if is_number(value) else _plain(value)
    kept_by = row.get(id_key) if id_key else None
    has_item_id = isinstance(row.get("item_id"), str)
    if column["key"] == "name" and isinstance(value, str) and (has_item_id or _in_app(row.get(PATH_FIELD))
                                                              or kept_by not in (None, "")):
        # a named item carries its NG item id and link on every page; one kept by another id (report, mail group) carries that id as the key instead
        return named_cell(one_line(value), link=row_ui_path(row), item_id=row.get("item_id"),
                          key=None if has_item_id else kept_by)
    labelled = _labelled_cell(row, column["key"], value)
    if labelled is not None:
        return labelled
    if column["key"] in _LABELLED_CONTEXT and isinstance(value, str):
        return key_words(value)  # a key NG gave no label for, said as words
    return _plain(value)


def cells(rows: Sequence[dict[str, Any]], columns: Sequence[dict[str, Any]], *,
          timezone: str | None = None, id_key: str | None = None) -> list[list[Any]]:
    return [[cell_of(row, column, timezone=timezone, id_key=id_key) for column in columns] for row in rows]


def page_kind(result: Result) -> str:
    """What a page of the result is, as page_of serves it: series points, distribution items, relation nodes, else rows."""
    return {"series": "points", "distribution": "items", "relations": "nodes"}.get(result.shape, "rows")


#: Which way the rows of a threshold listing are shown: what passed "above" highest first, "below" lowest first.
TESTED_FIRST = {"gt": "desc", "ge": "desc", "lt": "asc", "le": "asc"}


def by_tested_value(rows: list[dict[str, Any]], direction: str) -> list[dict[str, Any]]:
    """The rows by value, 'desc' highest first, rows without a value last and equal values as they came."""
    valued = [row for row in rows if is_number(row.get("value"))]
    rest = [row for row in rows if not is_number(row.get("value"))]
    return sorted(valued, key=lambda row: row["value"], reverse=direction == "desc") + rest


def tested_direction(result: Result, data: Any) -> str | None:
    """Which way a threshold listing's rows go; None for a ranking, mixed units or a value that was not the one tested."""
    args = result.recipe.args if isinstance(result.recipe.args, dict) else {}
    held = args.get("filter")
    tested = data.get("filter") if isinstance(data, dict) else None
    summary = result.summary if isinstance(result.summary, dict) else {}
    if (result.tool != "read_metrics" or isinstance(args.get("ordering"), dict) or not isinstance(held, dict)
            or not isinstance(tested, dict) or not tested.get("statistic")
            or tested.get("statistic") != result.values_mode or summary.get("units")):
        return None
    return TESTED_FIRST.get(held.get("op"))


def in_shown_order(result: Result, data: Any, rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """The rows in the order every table and page of the result shows them."""
    direction = tested_direction(result, data)
    return rows if direction is None else by_tested_value(rows, direction)


def data_ref(result: Result, total: int, *, series_index: int | None = None) -> dict[str, Any]:
    """A DataRef to the stored result; its kind is always what /v1/data serves (page_kind), never what the block draws."""
    return {"ref": result.ref, "kind": page_kind(result), "total": max(0, int(total)), "series_index": series_index,
            "page_size": PAGE_SIZE, "state": result.data.state}


def points_of(row: dict[str, Any]) -> list[list[Any]]:
    """The points of a series row as [epoch ms, value | null], in time order; a point without a time is left out."""
    points = []
    for raw in row.get("points") or []:
        if isinstance(raw, (list, tuple)) and len(raw) >= 2:
            at, value = raw[0], raw[1]
        elif isinstance(raw, dict):
            at, value = raw.get("time", raw.get("at")), raw.get("value")
        else:
            continue
        stamp = epoch_ms(at)
        if stamp is not None:
            points.append([stamp, value if is_number(value) else None])
    points.sort(key=lambda point: point[0])
    return points


def page_of(result: Result, data: Any, *, offset: int = 0, limit: int = PAGE_SIZE, series_index: int | None = None,
            timezone: str | None = None, access_checked_at: int) -> dict[str, Any]:
    """One page of a stored result as a DataPage: table rows with the block's columns, series points, distribution values, or relation nodes."""
    # a time of another year than the page's is said with its year
    with times_of(access_checked_at):
        return _page_of(result, data, offset=offset, limit=limit, series_index=series_index, timezone=timezone,
                        access_checked_at=access_checked_at)


def _page_of(result: Result, data: Any, *, offset: int, limit: int, series_index: int | None, timezone: str | None,
             access_checked_at: int) -> dict[str, Any]:
    limit = max(1, min(MAX_PAGE, int(limit)))
    offset = max(0, int(offset))
    page: dict[str, Any] = {"schema_version": DATA_PAGE_CONTRACT, "ref": result.ref, "offset": offset,
                            "limit": limit, "state": result.data.state, "access_checked_at": access_checked_at}
    if result.shape == "series":
        series = rows_of(data, "series") or rows_of(data)
        index = series_index or 0
        points = points_of(series[index]) if 0 <= index < len(series) else []
        chunk = points[offset:offset + limit]
        page.update({"kind": "points", "total": len(points), "points": chunk})
        total = len(points)
    elif result.shape == "distribution":
        rows = rows_of(data, "rows")
        columns = columns_of(result, rows)
        chunk = rows[offset:offset + limit]
        page.update({"kind": "items", "total": len(rows), "columns": columns,
                     "items": [{column["key"]: cell_of(row, column, timezone=timezone, id_key=id_key_of(result))
                                for column in columns}
                               for row in chunk]})
        plain_columns(columns, f"page of {result.ref}")
        total = len(rows)
    else:
        rows = in_shown_order(result, data, rows_of(data))
        columns = columns_of(result, rows)
        chunk = rows[offset:offset + limit]
        kind = "nodes" if result.shape == "relations" else "rows"
        page.update({"kind": kind, "total": len(rows), "columns": columns,
                     "rows": cells(chunk, columns, timezone=timezone, id_key=id_key_of(result))})
        # the same gate a message's table passes: no key for a header, no raw JSON in a cell on a later page
        plain_columns(columns, f"page of {result.ref}")
        plain_cells(page["rows"], f"page of {result.ref}")
        total = len(rows)
    page["next_offset"] = offset + limit if offset + limit < total else None
    return page
