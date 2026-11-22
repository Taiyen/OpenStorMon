"""Tools for relations, topology maps, custom groups, tags and reports."""

from __future__ import annotations

import dataclasses
import urllib.parse
from dataclasses import dataclass, field
from typing import Any, Iterable, Sequence

from ..core.envelope import (DEFAULT_PAGE_SIZE, Coverage, EmptyMeaning, ItemsDropped, Narrowed, RefsOut,
                             ToolAnswer, empty_meaning, paged)
from ..core.errors import NEXT_STEP, PUT_RIGHT, NgError, Refusal
from ..core.parts import CELLS_NOT_VERIFIED, JUDGED, SET_NOTE
from ..core.protocols import NgClient, RefStore, ToolCtx
from ..core.refs import (Column, Freshness, GrainCount, ObjectRef, Order, Origin, Recipe, Result, Selection,
                         SelectionOrigin, Subject, pending_data)
from ..compose.display import link_cell
from ..compose.links import page_path
from ..compose.tables import declared_columns, rows_of
from .identity import (Hit, NgMetadata, alike_in_number, bookkeeping_row, check_class, check_kind, check_scope_words,
                       display_fields, held_definitions, hit_of, keep_object_ref, labels_source, ng_metadata,
                       parent_cell, rows_are, summary_of)
from ..core.words import says, words_of
from .registry import tool
from .sets import one_call_note, selection_scope

__all__ = [
    "RELATIONS_PATH", "TOPOLOGY_PATH", "TOPOLOGY_TYPES_PATH", "GROUPS_PATH", "TAGS_PATH", "REPORTS_PATH",
    "MAIL_GROUPS_PATH", "ACCESS_PATH", "TOPOLOGY_SAYS", "MEMBERS_SAY", "GROUP_READ_BY_IDS", "OBJECT_MAP_PAGES",
    "PLATFORM_MAP_PAGES", "MAP_PAGES_NOT_LINKED", "map_pages", "page_not_linked", "MAX_ACCESS_LOOKUPS",
    "type_said", "same_members", "links_on_maps", "MapLinks",
]

RELATIONS_PATH = "architecture/relations"
TOPOLOGY_PATH = "exporter/topology"
TOPOLOGY_TYPES_PATH = "exporter/topology/types"
GROUPS_PATH = "custom_groups"
TAGS_PATH = "tags"
REPORTS_PATH = "reports"
MAIL_GROUPS_PATH = "reports/mail-groups"
ACCESS_PATH = "exporter/configuration"

#: The most rows (related objects, members, chains) one answer keeps; past it the set says it is not complete.
MAX_ROWS = 5_000
#: The most ids of one column of a map that one lookup asks NG about; a column with more stays as the map names it.
MAX_END_OBJECTS = 500
#: How many names like an unknown one a refusal offers.
MAX_LIKE = 10
#: The most parents of one object whose own ancestry is read to name the branches above it.
MAX_BRANCHES = 8
#: The most classes and platforms whose map types are read: of a map's subject, or of the platforms recording a kind.
MAX_TYPE_GRAINS = 4
#: How many steps down the call put right follows NG's relations when the object's own children lack the kind.
WALK_DEPTH = 4
#: The most objects whose children one walk down reads; below the rest nothing is read, and the answer says so.
MAX_WALK_READS = 64

#: NG doesn't expose these topology page links via API; hand-copied from its menu source (line kept for re-checking).
OBJECT_MAP_PAGES: dict[tuple[str, str], tuple[str, str]] = {
    ("vmware", "vcenter"): ("vcenter-topology", "menu/menu/Vmware.ts:355"),
    ("vmware", "cluster"): ("cluster-topology", "menu/menu/Vmware.ts:414"),
    ("vmware", "esxi"): ("esxi-topology", "menu/menu/Vmware.ts:558"),
    ("proxmox", "cluster"): ("topology", "menu/menu/Proxmox.ts:282"),
    # NG adds the group of the menu the server was opened from; the page opens by the item id alone as well
    ("power", "server"): ("server-topology", "menu/menu/Power.ts:1380"),
    ("kubernetes", "cluster"): ("topology", "menu/menu/Kubernetes.ts:171"),
}
#: Platforms whose object topology page NG's menu links but this service doesn't build a link for (reason below).
MAP_PAGES_NOT_LINKED: dict[str, tuple[tuple[str, ...], str]] = {
    platform: (lines, "the tape library's device page: the kind of object it opens for is not read here, and NG "
                      "adds the tape group to its link")
    for platform, lines in {
        "quantumscalar": ("menu/menu/QuantumScalar.ts:127",),
        "ibmts4500": ("menu/menu/Ibmts4500.ts:123",),
        "ibmts3500": ("menu/menu/Ibmts3500.ts:68",),
        "ibmts4300": ("menu/menu/tapelibrary/base/AbstractTapeLibraryFolder.ts:66",),
    }.items()
}
PAGE_NOT_LINKED_SAYS = "NG's menu has a topology page for devices of {platform}, but this answer cannot link to it"
#: The topology page of a whole platform, where the root of the platform's menu links one: /<class>/<platform>/topology.
PLATFORM_MAP_PAGES: dict[str, str] = {
    "vmware": "menu/menu/Vmware.ts:214", "proxmox": "menu/menu/Proxmox.ts:198", "nutanix": "menu/menu/Nutanix.ts:249",
    "ovirt": "menu/menu/Ovirt.ts:482", "openshift": "menu/menu/Openshift.ts:52",
    "kubernetes": "menu/menu/Kubernetes.ts:115", "oracledb": "menu/menu/Oracledb.ts:69",
    "power": "menu/menu/Power.ts:549",
}

TOPOLOGY_SAYS = "A map of connections as NG records them now; it is not a measurement and has no period."
MEMBERS_SAY = "members NG shows to your key; a member you may not see is not listed or counted"
#: NG has no scope for a custom group, so members are read and named by id, not by scope.
GROUP_READ_BY_IDS = "NG has no scope for a custom group, so a read over these members names them by their ids."
NG_ORDER = "in the order NG listed them"
BY_NAME = "by name, as NG listed them"
NEAREST_FIRST = "nearest first, then by name, as NG listed them"
BY_KIND = "grouped by kind, then by name"

ROW_IS = {"parents": "parent", "children": "child", "ancestry": "ancestor"}
_AMONG = {"parents": "among its parents", "children": "among its children", "ancestry": "among its ancestors"}

OBJECT_COLUMNS = [
    Column(key="object_ref", label="Ref", kind="id"),
    Column(key="item_id", label="Item id", kind="id"),
    Column(key="name", label="Name", kind="text"),
    Column(key="class", label="Class", kind="text"),
    Column(key="platform", label="Platform", kind="text"),
    Column(key="kind", label="Kind", kind="text"),
]
#: Members of a group or a tag: members of one name are told apart by their parent (left out when none is named).
MEMBER_COLUMNS = OBJECT_COLUMNS + [Column(key="parent", label="Parent", kind="link")]
RELATION_COLUMNS = OBJECT_COLUMNS + [
    Column(key="depth", label="Depth", kind="number"),
    Column(key="is_root", label="Root", kind="text", show="export"),
]
HEALTH_COLUMNS = [
    Column(key="health", label="Health", kind="status", palette="health"),
    Column(key="health_note", label="Health note", kind="text", show="detail"),
]
#: branch: which of the object's own parents this level lies above.
ANCESTRY_COLUMNS = OBJECT_COLUMNS + [
    Column(key="depth", label="Depth", kind="number"),
    Column(key="branch", label="Branch", kind="names"),
    Column(key="is_root", label="Root", kind="text", show="export"),
]
#: A map is stored as its table: one column per level, keyed by the level's place and labelled as NG names it.
LEVEL_KEY = "level_{}"
#: legacy shape (chain rows), kept so old stored results still read.
CHAIN_COLUMNS = [
    Column(key="chain", label="Chain", kind="number"),
    Column(key="object_ref", label="Ref", kind="id"),
    Column(key="item_id", label="Item id", kind="id"),
    Column(key="name", label="Far end", kind="text"),
    Column(key="platform", label="Platform", kind="text"),
    Column(key="kind", label="Kind", kind="text"),
    Column(key="hops", label="Hops", kind="json", show="export"),
]
TYPE_COLUMNS = [Column(key="type", label="Type", kind="id"), Column(key="label", label="Label", kind="text")]
GROUP_COLUMNS = [
    Column(key="custom_group_id", label="Id", kind="id"),
    Column(key="name", label="Name", kind="text"),
    Column(key="class", label="Class", kind="text"),
    Column(key="platform", label="Platform", kind="text"),
    Column(key="kind", label="Kind", kind="text"),
    Column(key="shared", label="Shared", kind="text"),
]
TAG_COLUMNS = [
    Column(key="tag_id", label="Id", kind="id"),
    Column(key="name", label="Name", kind="text"),
    Column(key="category", label="Category", kind="text"),
]
CATEGORY_COLUMNS = [Column(key="category_id", label="Id", kind="id"), Column(key="name", label="Name", kind="text")]
#: item count and shared flag are detail-only; id is export-only.
REPORT_COLUMNS = [
    Column(key="report_id", label="Id", kind="id"),
    Column(key="name", label="Report", kind="text", show="row"),
    Column(key="schedule", label="Schedule", kind="schedule", show="row", empty_text="Not scheduled"),
    Column(key="status", label="Status", kind="status", show="row", palette="switch"),
    Column(key="recipients", label="Recipient groups", kind="names", show="row"),
    Column(key="last_run_at", label="Last run", kind="time", show="row", empty_text="No record"),
    Column(key="items_count", label="Items", kind="number", show="detail"),
    Column(key="shared", label="Shared", kind="text", show="detail"),
    Column(key="disabled", label="Disabled", kind="text", show="export"),
]
MAIL_GROUP_COLUMNS = [
    Column(key="mail_group_id", label="Id", kind="id"),
    Column(key="name", label="Mail group", kind="text", show="row"),
    Column(key="mails_count", label="Addresses", kind="number", show="row"),
    Column(key="reports_count", label="Reports", kind="number", show="row"),
    Column(key="shared", label="Shared", kind="text", show="detail"),
]
GROUP_DETAIL_COLUMNS = GROUP_COLUMNS + [Column(key="rule_blocks", label="Rule blocks", kind="number"),
                                        Column(key="rules", label="Rules", kind="json", show="export")]
REPORT_DETAIL_COLUMNS = REPORT_COLUMNS + [Column(key="time_range", label="Time range", kind="json", show="export"),
                                          Column(key="items", label="Contents", kind="json", show="export")]


def _text(value: Any) -> str:
    return "" if value is None else str(value).strip()


def _key_word(value: Any) -> str:
    return _text(value).lower()


def _quote(value: str) -> str:
    return urllib.parse.quote(value, safe="")


def _unwrap(data: Any) -> Any:
    """NG's data without its {statusCode, data} wrapper, whether or not the client already took it off."""
    if isinstance(data, dict) and "statusCode" in data and "data" in data:
        return data["data"]
    return data


def _dict_rows(value: Any, key: str | None = None) -> list[dict[str, Any]]:
    value = _unwrap(value)
    if isinstance(value, dict):
        for name in ([key] if key else []) + ["items", "data"]:
            if isinstance(value.get(name), list):
                value = value[name]
                break
    return [row for row in value if isinstance(row, dict)] if isinstance(value, list) else []


def _whole_number(value: Any) -> int:
    return value if isinstance(value, int) and not isinstance(value, bool) and value > 0 else 0


def _same_name(left: str, right: str) -> bool:
    return " ".join(left.casefold().split()) == " ".join(right.casefold().split())


def _turn_seq(tctx: ToolCtx) -> int:
    # outside a chat turn (MCP) there is no turn number; the first one stands in, as the service does
    return tctx.call.turn_seq or 1


def _kinds_counted(kinds: Iterable[str]) -> list[dict[str, Any]]:
    """[{kind, count}], the most frequent first; equal counts keep the order they were first seen in."""
    counts: dict[str, int] = {}
    for kind in kinds:
        if kind:
            counts[kind] = counts.get(kind, 0) + 1
    ordered = sorted(counts.items(), key=lambda pair: -pair[1])
    return [{"kind": kind, "count": count} for kind, count in ordered]


def _kind_labels(meta: NgMetadata, rows: Iterable[dict[str, Any]]) -> dict[str, str]:
    """Kind -> NG's label of it on the platform of the rows that carry it; a kind NG gives no label for is left out."""
    out: dict[str, str] = {}
    for row in rows:
        hit = hit_of(row)
        if hit is None or hit.kind in out:
            continue
        try:
            label = hit.kind_label or next((one["label"] for one in meta.kinds_of(hit.platform)
                                            if one["kind"] == hit.kind), "")
        except (NgError, Refusal):
            label = ""
        if label:
            out[hit.kind] = label
    return out


def _named_by(word: str, kind: str, label: str | None) -> bool:
    """Whether the kind word sent is NG's key or label of a kind, its number aside."""
    return alike_in_number(word, kind) or (bool(label) and alike_in_number(word, label))


def _recipe(tctx: ToolCtx, tool_name: str, args: dict[str, Any]) -> Recipe:
    return Recipe(tool=tool_name, args=dict(args), catalog_version=tctx.catalog.catalog_version())


def _objects_word(count: int) -> str:
    return "1 object" if count == 1 else f"{count} objects"


def _read(ng: NgClient, method: str, path: str, payload: Any = None, *, what: str, ids: Sequence[str] = (),
          forbidden_says: str | None = None) -> Any:
    """Maps NG's licence/permission/not-found errors to a Refusal in plain words."""
    try:
        data = ng.get(path, payload) if method == "GET" else ng.post(path, payload)
    except NgError as exc:
        detail = {"status": exc.status, "path": exc.path}
        if exc.status == 402:
            raise Refusal("no_access", f"NG has no active API licence for this technology, so it does not answer "
                                       f"{what}.", detail=detail, for_person=True) from exc
        if exc.status == 403 and forbidden_says:
            raise Refusal("no_access", forbidden_says, detail=detail, for_person=True) from exc
        raise exc.refusal(asked_ids=ids) from exc
    return _unwrap(data)


@dataclass
class _Found:
    """One object NG returned, plus extra row/cell data (e.g. branch info) beside what the model reads."""

    item_id: str
    name: str
    hit: Hit | None
    extra: dict[str, Any] = field(default_factory=dict)
    cells: dict[str, Any] = field(default_factory=dict)


def _found_of(row: dict[str, Any], *, parent: ObjectRef | None = None,
              extra: dict[str, Any] | None = None) -> _Found | None:
    item_id = _text(row.get("item_id"))
    if not item_id or len(item_id) > 128:
        return None
    hit = hit_of(row)
    if hit is not None and parent is not None:
        hit = dataclasses.replace(hit, parent_id=parent.item_id, parent_name=parent.name, parent_kind=parent.kind,
                                  parent_platform=parent.platform)
    name = hit.name if hit is not None else _text(row.get("label") or row.get("name"))
    return _Found(item_id=item_id, name=name, hit=hit, extra=dict(extra or {}))


def _health_cells(row: dict[str, Any]) -> dict[str, Any]:
    """The object's own health row as NG's relations give it (state and note); nothing from an NG without it."""
    held = row.get("health")
    if not isinstance(held, dict):
        return {}
    state = _key_word(held.get("status"))
    note = " ".join(_text(held.get("note")).split())
    return {"health": state if state and state != "undefined" else None, "health_note": note or None}


def _unique_found(rows: Iterable[_Found]) -> list[_Found]:
    seen: set[str] = set()
    out: list[_Found] = []
    for one in rows:
        if one.item_id not in seen:
            seen.add(one.item_id)
            out.append(one)
    return out


@dataclass
class _ObjectSet:
    """What an answer about a set of objects leaves behind: the selection, the result and the refs it made."""

    selection_ref: str
    result_ref: str | None
    refs: dict[str, ObjectRef]
    summaries: list[Any]


def _keep_object_set(tctx: ToolCtx, store: RefStore, *, tool_name: str, args: dict[str, Any], found: list[_Found],
                     complete: bool, note: str | None, order: str, subject: Subject, shape: str,
                     columns: list[Column], summary: dict[str, Any], empty_key: str | None,
                     coverage: Coverage | None, origin_how: str, origin_from: str | None, verified_by: str,
                     meta: NgMetadata | None, ng: NgClient | None = None, keep_rows: bool = True,
                     beside: dict[str, Any] | None = None) -> _ObjectSet:
    """Store a set of objects NG returned as a selection plus (optionally) a result of their rows."""
    ctx = tctx.call
    meta = meta if meta is not None else labels_source(tctx, ng)
    now = tctx.now_ms()
    turn = _turn_seq(tctx)
    result_ref = store.allocate_ref(ctx, "r") if keep_rows else None
    selection_ref = store.allocate_ref(ctx, "s")
    recipe = _recipe(tctx, tool_name, args)
    from_ref = origin_from or selection_ref

    refs: dict[str, ObjectRef] = {}
    summaries: list[Any] = []
    for one in found[:DEFAULT_PAGE_SIZE]:
        if one.hit is None:
            continue
        try:
            obj = keep_object_ref(tctx, store, one.hit, status="determined", candidates_found=1,
                                  origin=Origin(turn_seq=turn, how=origin_how, from_ref=from_ref),
                                  verified_by=verified_by, keep_status=True, meta=meta)
        except ValueError:
            continue  # a platform or kind NG spelled in a way a ref cannot hold stays a row without a ref
        refs[one.item_id] = obj
        summaries.append(summary_of(obj, one.hit, meta))

    def class_of(one: _Found) -> str | None:
        if one.hit is None:
            return None
        return one.hit.class_ or (meta.class_of(one.hit.platform) if meta is not None else None)

    stored = []
    grains: dict[tuple[str | None, str, str], int] = {}
    # labels/page path go on the stored row; the model-facing row (sets._page_row) strips them again
    for one in found:
        held = refs.get(one.item_id)
        shown = display_fields(meta, class_=class_of(one), platform=one.hit.platform, kind=one.hit.kind,
                               item_id=one.item_id, hit=one.hit) if one.hit is not None else {}
        stored.append({"object_ref": held.ref if held else None, "item_id": one.item_id, "name": one.name,
                       "class": class_of(one), "platform": one.hit.platform if one.hit else None,
                       "kind": one.hit.kind if one.hit else None, **_parent_fields(one.hit, meta), **shown,
                       **one.extra, **one.cells})
        if one.hit is not None:
            key = (class_of(one), one.hit.platform, one.hit.kind)
            grains[key] = grains.get(key, 0) + 1
    if result_ref is not None:
        empty = empty_meaning(empty_key) if empty_key and not found else None
        # the table declares the columns its rows fill: a depth nothing has, a class nothing names, is no column
        store.put_result(ctx, Result(
            ref=result_ref, tool=tool_name, recipe=recipe, subject=subject, shape=shape,
            columns=declared_columns(columns, stored), row_count=len(stored), summary=summary, empty=empty,
            coverage=coverage, complete=complete,
            freshness=Freshness(read_at=now), data=pending_data(now), created_at=now),
            {"rows": stored, **beside} if beside else stored)
    store.put_selection(ctx, Selection(
        ref=selection_ref, recipe=recipe, item_ids=[one.item_id for one in found],
        grains=[GrainCount(class_=klass, platform=platform, kind=kind, count=count)
                for (klass, platform, kind), count in grains.items()],
        order=Order(label=order), complete=complete, total_count=len(found), note=note, coverage=coverage,
        origin=SelectionOrigin(turn_seq=turn, operation="tool"), result_ref=result_ref, created_at=now))
    return _ObjectSet(selection_ref=selection_ref, result_ref=result_ref, refs=refs, summaries=summaries)


def _parent_fields(hit: Hit | None, meta: NgMetadata | None) -> dict[str, Any]:
    """The parent NG named for a stored row, with its linked cell when NG named it by id."""
    if hit is None or not hit.parent_name:
        return {}
    cell = parent_cell(hit, meta)
    return {"parent": hit.parent_name, **({"parent_cell": cell} if cell is not None else {})}


#: The most members of one name whose parents one read asks NG about.
MAX_PARENTS_ASKED = 1_000


def _name_key(row: dict[str, Any]) -> str:
    return " ".join(_text(row.get("label") or row.get("name")).casefold().split())


def _with_parents(ng: NgClient, rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Members that share a name and came without a parent get the parent NG records for each, in one read of their
    identity (exporter/configuration), so the table tells them apart; NG not answering leaves them as they came."""
    counted: dict[str, int] = {}
    for row in rows:
        counted[_name_key(row)] = counted.get(_name_key(row), 0) + 1
    ids = list(dict.fromkeys(_text(row.get("item_id")) for row in rows if counted[_name_key(row)] > 1
                             and not _text(row.get("parent")) and _text(row.get("item_id"))))[:MAX_PARENTS_ASKED]
    if not ids:
        return rows
    try:
        data = ng.post(ACCESS_PATH, {"uuids": ids, "typed": True, "properties": []})
    except NgError:
        return rows
    typed = {_text(row.get("item_id")): row for row in _dict_rows(data) if _text(row.get("parent"))}
    out = []
    for row in rows:
        found = typed.get(_text(row.get("item_id")))
        if found is not None and not _text(row.get("parent")):
            row = {**row, **{key: found[key] for key in ("parent", "parent_id", "parent_subsystem", "parent_hw_type")
                             if found.get(key)}}
        out.append(row)
    return out


def _object_rows(found: list[_Found], refs: dict[str, ObjectRef]) -> list[dict[str, Any]]:
    """The model-facing row: ref, name, platform, kind - never a raw item id."""
    rows = []
    for one in found:
        held = refs.get(one.item_id)
        row: dict[str, Any] = {"object_ref": held.ref} if held else {}
        row.update({"name": one.name, "platform": one.hit.platform if one.hit else None,
                    "kind": one.hit.kind if one.hit else None})
        row.update({key: value for key, value in one.extra.items() if value not in (None, False)})
        rows.append(row)
    return rows


def _objects_answer(tctx: ToolCtx, store: RefStore, *, tool_name: str, args: dict[str, Any], found: list[_Found],
                    complete: bool, note: str | None, order: str, subject: Subject, shape: str,
                    columns: list[Column], summary: dict[str, Any], empty_key: str, extras: dict[str, Any],
                    notes: list[str], coverage: Coverage | None, origin_how: str, origin_from: str | None,
                    verified_by: str, meta: NgMetadata | None, beside: dict[str, Any] | None = None,
                    ng: NgClient | None = None) -> ToolAnswer:
    kept = _keep_object_set(tctx, store, tool_name=tool_name, args=args, found=found, complete=complete, note=note,
                            order=order, subject=subject, shape=shape, columns=columns, summary=summary,
                            empty_key=empty_key, coverage=coverage, origin_how=origin_how, origin_from=origin_from,
                            verified_by=verified_by, meta=meta, ng=ng, beside=beside)
    # a set NG knows by one scope says so, so a read over all of it is one call over that scope, not its ids
    scope = selection_scope(tctx, store, store.get_selection(tctx.call, kept.selection_ref))
    if scope is not None:
        extras = {**extras, "scope": scope}
        notes = [*notes, one_call_note(kept.selection_ref)]
    answer = ToolAnswer(tool=tool_name,
                        refs_out=RefsOut(object_refs=kept.summaries, selection_ref=kept.selection_ref,
                                         result_ref=kept.result_ref),
                        summary=summary, empty=empty_meaning(empty_key) if not found else None, coverage=coverage,
                        extras=extras, notes=notes)
    return paged(answer, _object_rows(found, kept.refs), page_size=DEFAULT_PAGE_SIZE, complete=complete, note=note,
                 order=order)


def _rows_answer(tctx: ToolCtx, store: RefStore, *, tool_name: str, args: dict[str, Any], rows: list[dict[str, Any]],
                 columns: list[Column], summary: dict[str, Any], extras: dict[str, Any], empty_key: str | None,
                 order: str | None, stored: Any = None, subject: Subject | None = None, notes: Sequence[str] = (),
                 shape: str = "rows", narrowed: Narrowed | None = None,
                 empty: EmptyMeaning | None = None) -> ToolAnswer:
    """A listing of non-object rows (groups, tags, reports, map types) as a stored result and one page."""
    ctx = tctx.call
    now = tctx.now_ms()
    ref = store.allocate_ref(ctx, "r")
    if empty is None:
        empty = empty_meaning(empty_key) if empty_key and not rows else None
    kept = rows_of(stored) if stored is not None else rows
    store.put_result(ctx, Result(
        ref=ref, tool=tool_name, recipe=_recipe(tctx, tool_name, args), subject=subject or Subject(), shape=shape,
        columns=declared_columns(columns, kept), row_count=len(rows), summary=summary, empty=empty, complete=True,
        narrowed=narrowed,
        freshness=Freshness(read_at=now), data=pending_data(now), created_at=now),
        rows if stored is None else stored)
    answer = ToolAnswer(tool=tool_name, refs_out=RefsOut(result_ref=ref), summary=summary, empty=empty,
                        extras=extras, notes=list(notes), narrowed=narrowed)
    return paged(answer, rows, page_size=DEFAULT_PAGE_SIZE, order=order)


def _like(rows: list[dict[str, Any]], wanted: str) -> list[dict[str, Any]]:
    """The rows whose name holds the word, or is held in it (case and runs of spaces aside)."""
    spoken = " ".join(wanted.casefold().split())
    out = []
    for row in rows:
        name = " ".join(_text(row.get("name")).casefold().split())
        if spoken and name and (spoken in name or name in spoken):
            out.append(row)
    return out[:MAX_LIKE]


def _named_rows(rows: list[dict[str, Any]], wanted: str, notes: list[str]) -> list[dict[str, Any]]:
    """Rows matching one name exactly; if none match, a note suggests similar names."""
    if not wanted:
        return rows
    same = [row for row in rows if _same_name(_text(row.get("name")), wanted)]
    if not same:
        like = _like(rows, wanted)
        if like:
            notes.append(f"Nothing is named {wanted!r}; names like it: "
                         + ", ".join(repr(one["name"]) for one in like) + ".")
    return same


def _pick_named(rows: list[dict[str, Any]], wanted: str, *, id_key: str, what: str, listing: str,
                card: Any, narrow: Any = None, label_cards: Any = None) -> dict[str, Any]:
    """The one row matching an id or name; none or several refuse rather than guess, the several labelled."""
    for row in rows:
        if _text(row.get(id_key)) == wanted:
            return row
    same = [row for row in rows if _same_name(_text(row.get("name")), wanted)]
    if narrow is not None:
        same = [row for row in same if narrow(row)]
    if len(same) == 1:
        return same[0]
    if len(same) > 1:
        raise Refusal("ambiguous_subject", f"{len(same)} {what}s are named {wanted!r}.",
                      detail={"candidates": (label_cards or list)([card(row) for row in same[:50]])},
                      next_step="Send the id of the one meant (detail.candidates), or ask which one is meant.")
    like = [card(row) for row in _like(rows, wanted)]
    message = f"No {what} named {wanted!r} is visible to you."
    if like:
        message += " Names like it: " + ", ".join(repr(one["name"]) for one in like) + "."
    raise Refusal("unknown_item", message, detail={"asked": wanted, "like": like},
                  next_step=None if like else f"{listing} lists the ones there are.")


def _branch_word(one: _Found) -> str:
    kind = one.hit.kind if one.hit is not None else None
    return f"{one.name} ({kind})" if kind else one.name


def _branch_item(one: _Found, meta: NgMetadata | None) -> dict[str, Any]:
    """One branch's parent as a table cell: name, item id and a link to its page, if any."""
    link = None
    if one.hit is not None:
        class_ = one.hit.class_ or (meta.class_of(one.hit.platform) if meta is not None else None)
        link = display_fields(meta, class_=class_, platform=one.hit.platform, kind=one.hit.kind,
                              item_id=one.item_id, hit=one.hit)["ui_path"]
    return link_cell(one.name, item_id=one.item_id, link=link)


def _has_levels(found: list[_Found]) -> bool:
    """True when some row lies above another (depth > 1), i.e. the ancestry has levels to show."""
    return any(isinstance(one.extra.get("depth"), int) and one.extra["depth"] > 1 for one in found)


def _by_kind(found: list[_Found], available: list[dict[str, Any]]) -> list[_Found]:
    """The rows grouped by kind in the order of available_kinds, each kind in NG's own order (by name)."""
    order = {one["kind"]: index for index, one in enumerate(available)}
    return sorted(found, key=lambda one: order.get(one.hit.kind if one.hit is not None else None, len(order)))


def _name_branches(ng: NgClient, obj: ObjectRef, found: list[_Found], data: Any, notes: list[str],
                   meta: NgMetadata | None = None) -> int:
    """Attribute each ancestry row to a parent branch; NG's own ancestry doesn't say which parent a level came
    through, so with several parents we re-read each one's ancestry to tell branches apart. Returns branch count."""
    nearest = [one for one in found if one.extra.get("depth") == 1]
    if not nearest:
        return 0
    items = {parent.item_id: _branch_item(parent, meta) for parent in nearest}
    if len(nearest) == 1:
        word = _branch_word(nearest[0])
        for one in found:
            one.extra["branch"] = word
            one.cells["branch_cell"] = [items[nearest[0].item_id]]
        return 1
    depth_max = data.get("depth_max") if isinstance(data, dict) else None
    depth_max = depth_max if isinstance(depth_max, int) and not isinstance(depth_max, bool) else None
    above: dict[str, set[str]] = {}
    unread: list[str] = []
    reads = 0
    for parent in nearest:
        if parent.extra.get("is_root") or (depth_max is not None and depth_max <= 1):
            above[parent.item_id] = set()  # nothing above it, or nothing above it was asked
            continue
        if reads >= MAX_BRANCHES:
            unread.append(parent.name)
            continue
        params: dict[str, Any] = {"direction": "ancestry"}
        if depth_max is not None:
            params["depth"] = depth_max - 1
        reads += 1
        try:
            held = _read(ng, "GET", f"{RELATIONS_PATH}/{_quote(parent.item_id)}", params,
                         what=f"the relations of {parent.name}", ids=[parent.item_id])
        except Refusal:
            unread.append(parent.name)
            continue
        above[parent.item_id] = {_text(row.get("item_id")) for row in _dict_rows(held)}
    unnamed = 0
    for one in found:
        if one.extra.get("depth") == 1:
            one.extra["branch"] = _branch_word(one)
            one.cells["branch_cell"] = [items[one.item_id]]
            continue
        on = [parent for parent in nearest if one.item_id in above.get(parent.item_id, ())]
        one.extra["branch"] = ", ".join(_branch_word(parent) for parent in on) if on else None
        one.cells["branch_cell"] = [items[parent.item_id] for parent in on] if on else None
        unnamed += 0 if on else 1
    if unread:
        notes.append(f"What is above {', '.join(unread)} was not read, so the levels above {obj.name} that lie only "
                     "on those branches carry no branch.")
    elif unnamed:
        notes.append(f"{unnamed} of the levels above {obj.name} lie on no branch NG listed above its own parents "
                     "(NG hides part of what is above them from you, or lists them only through the object itself).")
    return len(nearest)


DOWN = {"direction": "children"}
UP = {"direction": "parents"}
#: The refusal codes of NG failing on a read, as NgError.refusal gives them, not of NG turning the read down.
NG_FAILING = frozenset({"timeout", "ng_error"})
#: What lies between the object and each row of a walk down, and how many ways lead to the row.
THROUGH_COLUMNS = [Column(key="through", label="Through", kind="names"),
                   Column(key="paths", label="Paths", kind="number", show="detail")]


@dataclass
class _Walk:
    """What a walk down NG's relations reached, and how much of the way it left unread."""

    found: list[_Found] = field(default_factory=list)
    others: list[_Found] = field(default_factory=list)
    #: every way that reached each one found, by its item id: the objects in between, the object's side first
    ways: dict[str, list[list[_Found]]] = field(default_factory=dict)
    #: found, but NG relates them as well to objects of a kind on the way, or new at their step, that lie off it
    aside: list[_Found] = field(default_factory=list)
    #: the kinds of those other parents, as NG names them
    aside_kinds: list[str] = field(default_factory=list)
    #: found, but their parents could not be read or were partly hidden, so where they lie is not known
    unchecked: list[_Found] = field(default_factory=list)
    unread: int = 0
    #: objects on the way whose children NG turned down, as for access or an object gone
    refused: int = 0
    #: objects of other kinds at the step that reached the kind; nothing is read below them
    beside: int = 0
    hidden: int = 0
    steps: int = 0
    reads: int = 0
    #: why the walk stopped before its end: its read limit, or the refusal code of the NG failure that stopped it
    cut: str | None = None
    #: the read NG failed on, when that is what stopped the walk
    late: NgError | None = None


def _in_turn(entries: list[Any], key: Any) -> list[Any]:
    """One entry of each key first, then the second of each, and so on, each key in the order it came."""
    turns: dict[Any, int] = {}
    keyed = []
    for at, entry in enumerate(entries):
        said = key(entry)
        keyed.append((turns.get(said, 0), at, entry))
        turns[said] = turns.get(said, 0) + 1
    return [entry for _turn, _at, entry in sorted(keyed, key=lambda one: (one[0], one[1]))]


def _in_turn_by_kind(frontier: list[tuple[_Found, list[_Found]]]) -> list[tuple[_Found, list[_Found]]]:
    # one of each kind first, so a walk cut short by its read limit has still looked below every kind
    return _in_turn(frontier, lambda entry: entry[0].hit.kind if entry[0].hit is not None else "")


def _found_below(row: dict[str, Any], above: _Found) -> _Found | None:
    one = _found_of(row, extra=_health_cells(row))
    if one is not None:
        _placed_below(one, above)
    return one


def _placed_below(one: _Found, above: _Found) -> None:
    if one.hit is not None and above.hit is not None:
        one.hit = dataclasses.replace(one.hit, parent_id=above.item_id, parent_name=above.name,
                                      parent_kind=above.hit.kind, parent_platform=above.hit.platform)


def _kind_key(one: _Found) -> tuple[str, str] | None:
    return (one.hit.platform, one.hit.kind) if one.hit is not None else None


def _read_below(ng: NgClient, walk: _Walk, one: _Found) -> Any:
    """One object's children; None when NG turned the read down, and the walk's cut set when NG failed on it."""
    try:
        return _unwrap(ng.get(f"{RELATIONS_PATH}/{_quote(one.item_id)}", DOWN))
    except NgError as exc:
        failed = exc.refusal(asked_ids=[one.item_id]).code
        # NG failing tells nothing of its relations and stops the walk; a read turned down is one branch
        if failed in NG_FAILING:
            walk.cut, walk.late = failed, exc
        else:
            walk.refused += 1
        return None


def _take_rows(walk: _Walk, data: Any, one: _Found, way: list[_Found], kind: str, step: int, seen: set[str],
               below: list[tuple[_Found, list[_Found]]]) -> list[_Found]:
    """The rows of one children read: a match is kept once with every way to it, the rest go on down."""
    walk.steps = step
    walk.hidden += _whole_number(data.get("items_dropped")) if isinstance(data, dict) else 0
    new: list[_Found] = []
    for row in _dict_rows(data):
        child = None if bookkeeping_row(row) else _found_below(row, one)
        if child is None:
            continue
        if child.item_id in seen:
            if child.item_id in walk.ways:
                walk.ways[child.item_id].append(way)
            continue
        seen.add(child.item_id)
        if child.hit is not None and child.hit.kind == kind:
            child.extra["depth"] = step
            walk.ways[child.item_id] = [way]
            walk.found.append(child)
            new.append(child)
        else:
            walk.others.append(child)
            below.append((child, way))
    return new


def _read_parents(ng: NgClient, walk: _Walk, item_ids: Iterable[str], ups: dict[str, Any]) -> bool:
    """One read of the parents of each object, so the step can tell one below the object from one beside it."""
    for item_id in item_ids:
        if walk.reads >= MAX_WALK_READS:
            walk.cut = "read_limit"
            return False
        walk.reads += 1
        try:
            ups[item_id] = _unwrap(ng.get(f"{RELATIONS_PATH}/{_quote(item_id)}", UP))
        except NgError as exc:
            failed = exc.refusal(asked_ids=[item_id]).code
            if failed in NG_FAILING:
                walk.cut, walk.late = failed, exc
                return False
    return True


def _parents_seen(data: Any) -> tuple[list[Hit], int]:
    """The parents one read gives, and how many more are hidden from you."""
    unseen = _whole_number(data.get("items_dropped")) if isinstance(data, dict) else 0
    hits: list[Hit] = []
    for row in _dict_rows(data):
        if bookkeeping_row(row):
            continue
        hit = hit_of(row)
        if hit is None:
            unseen += 1
        else:
            hits.append(hit)
    return hits, unseen


def _off_way(hits: list[Hit], on_way: set[tuple[str, str] | None], way: set[str]) -> list[str]:
    """The kinds on the way these parents are of where none of them was reached before the step."""
    met: dict[tuple[str, str], bool] = {}
    for hit in hits:
        if (hit.platform, hit.kind) in on_way:
            met[(hit.platform, hit.kind)] = met.get((hit.platform, hit.kind), False) or hit.item_id in way
    return [kind for (_platform, kind), yes in met.items() if not yes]


def _below_way(data: Any, on_way: set[tuple[str, str] | None], way: set[str]) -> bool | None:
    """Whether an object whose parents were read lies below the way; None when that is not known."""
    if data is None:
        return None
    hits, unseen = _parents_seen(data)
    if _off_way(hits, on_way, way):
        return False
    return None if unseen else True


def _first_reached(walk: _Walk, on_way: set[tuple[str, str] | None]) -> set[tuple[str, str] | None]:
    """The kinds this step reached that nothing before it had."""
    return {_kind_key(one) for one in walk.others} - on_way - {None}


def _parents_to_place(walk: _Walk, on_way: set[tuple[str, str] | None], way: set[str], seen: set[str],
                      ups: dict[str, Any]) -> list[str]:
    """The parents of the matches not yet set aside that are of a kind first reached at their step, once each."""
    fresh = _first_reached(walk, on_way)
    wanted: list[str] = []
    for one in walk.found:
        data = ups.get(one.item_id)
        if data is None or one.extra.get("depth", 1) < 2:
            continue
        hits, _unseen = _parents_seen(data)
        if _off_way(hits, on_way, way):
            continue
        wanted.extend(hit.item_id for hit in hits if (hit.platform, hit.kind) in fresh and hit.item_id in seen
                      and hit.item_id not in ups and hit.item_id not in wanted)
    return wanted


def _judge(walk: _Walk, on_way: set[tuple[str, str] | None], way: set[str], seen: set[str],
           ups: dict[str, Any]) -> None:
    """A match below the first step stays when each kind of its parents on the way or new at its step has one on it."""
    fresh = _first_reached(walk, on_way)
    kept: list[_Found] = []
    for one in walk.found:
        if one.extra.get("depth", 1) < 2:
            kept.append(one)
            continue
        data = ups.get(one.item_id)
        if data is None:
            walk.unchecked.append(one)
            continue
        hits, unseen = _parents_seen(data)
        # a host that mounts a datastore also runs VMs whose disks lie on datastores the way never reached
        missing = _off_way(hits, on_way, way)
        placed: dict[tuple[str, str], list[bool | None]] = {}
        for hit in hits:
            if (hit.platform, hit.kind) in fresh:
                # a parent of a kind first reached at this step is a way only when it lies below the way itself
                placed.setdefault((hit.platform, hit.kind), []).append(
                    _below_way(ups.get(hit.item_id), on_way, way) if hit.item_id in seen else False)
        missing += [kind for (_platform, kind), said in placed.items()
                    if True not in said and None not in said and kind not in missing]
        if missing:
            walk.aside.append(one)
            walk.aside_kinds.extend(kind for kind in missing if kind not in walk.aside_kinds)
        elif unseen or any(True not in said for said in placed.values()):
            # a parent hidden from you may be of a kind on the way and not reached
            walk.unchecked.append(one)
        else:
            kept.append(one)
    walk.found = kept


def _name_ways(walk: _Walk) -> None:
    """Through and paths of each match; a way through what also holds a match set aside is not counted."""
    held_aside = {way[-1].item_id for one in walk.aside for way in walk.ways[one.item_id] if way}
    for one in walk.found:
        ways = walk.ways[one.item_id]
        ways = [way for way in ways if not way or way[-1].item_id not in held_aside] or ways
        walk.ways[one.item_id] = ways
        one.extra["through"] = " → ".join(_branch_word(hop) for hop in ways[0]) or None
        if ways[0]:
            _placed_below(one, ways[0][-1])
        if len(ways) > 1:
            one.extra["paths"] = len(ways)


def _walk_down(ng: NgClient, obj: ObjectRef, kind: str, depth: int, first: Any) -> _Walk:
    """Children, then theirs, until a step reaches the kind; each match is kept once and nothing below it is read."""
    walk = _Walk()
    top = _Found(item_id=obj.item_id, name=obj.name,
                 hit=Hit(item_id=obj.item_id, name=obj.name, platform=obj.platform, kind=obj.kind,
                         class_=obj.class_))
    seen = {obj.item_id}
    ups: dict[str, Any] = {}
    frontier: list[tuple[_Found, list[_Found]]] = [(top, [])]
    for step in range(1, depth + 1):
        # what was reached before this step is the way; what this step reaches beside a match is not
        on_way = {_kind_key(one) for one in (top, *walk.others)}
        before = set(seen)
        below: list[tuple[_Found, list[_Found]]] = []
        queue = _in_turn_by_kind(frontier)
        stop = None
        for at, (one, path) in enumerate(queue):
            if walk.reads >= MAX_WALK_READS:
                walk.cut, stop = "read_limit", at
                break
            walk.reads += 1
            data = first if one is top else _read_below(ng, walk, one)
            if walk.cut:
                stop = at
                break
            if data is None:
                continue
            new = _take_rows(walk, data, one, path + [one] if one is not top else [], kind, step, seen, below)
            if step > 1 and not _read_parents(ng, walk, [one.item_id for one in new], ups):
                stop = at + 1
                break
        if stop is not None:
            walk.unread += len(queue) - stop + len(below)
        elif step > 1:
            # the step's children are all read by now, so a cut here leaves only checks undone
            _read_parents(ng, walk, _parents_to_place(walk, on_way, before, seen, ups), ups)
        reached_kind = bool(walk.found)
        _judge(walk, on_way, before, seen, ups)
        _name_ways(walk)
        if stop is not None or reached_kind:
            if stop is None:
                # what sits beside the nearest matches may only see the way, as a host that mounts a datastore does
                walk.beside = len(below)
            return walk
        frontier = below
        if not frontier:
            break
    walk.unread += len(frontier)
    return walk


def _walk_judged(walk: _Walk) -> dict[str, int]:
    """Matches kept passed, other kinds and matches set aside did not; only what is hidden or unchecked is undecided."""
    not_passed = len(walk.others) + len(walk.aside)
    undecided = walk.hidden + len(walk.unchecked)
    return {"set_size": len(walk.found) + not_passed + undecided, "passed": len(walk.found),
            "not_passed": not_passed, "undecided": undecided}


def _why_cut(walk: _Walk) -> str:
    """Why the walk stopped before its end, as the person reads it."""
    if walk.cut == "timeout":
        return ("the turn had no time left for more reads" if walk.late is not None and walk.late.unsent_for_time
                else "NG did not answer in time")
    if walk.cut == "ng_error":
        status = walk.late.status if walk.late is not None else None
        return "NG failed on a read" + (f", answering {status}" if status else "")
    return "the read limit of one answer"


def _map_labels(ng: NgClient, obj: ObjectRef, meta: NgMetadata | None) -> list[dict[str, str]]:
    class_ = obj.class_ or (meta.class_of(obj.platform) if meta is not None else None)
    if not class_:
        return []
    try:
        return _map_types(ng, class_, obj.platform)
    except (NgError, Refusal):
        return []


def _above_of_kind(ng: NgClient, obj: ObjectRef, kind: str) -> int:
    """How many objects of the kind NG lists among the object's parents, hidden ones too; 0 when that read fails."""
    try:
        data = _unwrap(ng.get(f"{RELATIONS_PATH}/{_quote(obj.item_id)}", {"direction": "parents", "kind": kind}))
    except NgError:
        return 0
    rows = [row for row in _dict_rows(data) if not bookkeeping_row(row)]
    return len(rows) + (_whole_number(data.get("items_dropped")) if isinstance(data, dict) else 0)


def _not_told(ng: NgClient, obj: ObjectRef, kind: str, depth: int | None, walk: _Walk,
              meta: NgMetadata | None) -> Refusal:
    """What NG's relations do not link to the object is not known to be unused, so it is said as not known."""
    reached = _kinds_counted(one.hit.kind for one in walk.others if one.hit is not None)
    if walk.cut:
        said = f"Reading NG's relations down from {obj.name} stopped before the end ({_why_cut(walk)})"
    else:
        said = f"NG's relations do not show which objects of kind {kind!r} lie below {obj.name}"
    left = []
    if walk.others:
        listed = ", ".join(f"{one['kind']} {one['count']}" for one in reached)
        said += (f": followed {walk.steps} step{'s' if walk.steps != 1 else ''} down from it, they reach "
                 f"{_objects_word(len(walk.others))}{f' ({listed})' if listed else ''} and ")
        matched = []
        if walk.aside:
            lies = "it lies" if len(walk.aside) == 1 else "they lie"
            matched.append(f"{_objects_word(len(walk.aside))} of kind {kind!r} that NG relates as well to objects of "
                           f"kind {', '.join(walk.aside_kinds)} the way does not reach, so {lies} beside {obj.name}, "
                           "not below it")
        if walk.unchecked:
            matched.append(f"{_objects_word(len(walk.unchecked))} of kind {kind!r} that could not be checked to lie "
                           "below it")
        said += ", and ".join(matched) if matched else f"none of kind {kind!r}" + (" so far" if walk.cut else "")
        if walk.unread:
            left.append(f"below {walk.unread} of them nothing was read")
        if walk.refused:
            left.append(f"NG did not give what lies below {walk.refused} of them")
        if walk.hidden:
            left.append(f"{walk.hidden} {'is' if walk.hidden == 1 else 'are'} not visible to you")
    elif walk.hidden:
        said += f": what NG relates below it ({_objects_word(walk.hidden)}) is not visible to you"
    else:
        said += ": NG relates nothing below it"
    said += (f"; {' and '.join(left)}." if left else ".")
    detail: dict[str, Any] = {"object_ref": obj.ref, "direction": "children", "kind": kind, "depth": depth,
                              "steps_read": walk.steps, "reached_kinds": reached, "not_read": walk.unread,
                              "not_given": walk.refused, "hidden": walk.hidden, "set_aside": len(walk.aside),
                              "aside_kinds": walk.aside_kinds, "not_checked": len(walk.unchecked)}
    never = f"never that {obj.name} has no {kind} below it or that no {kind} uses it"
    if walk.cut in NG_FAILING:
        if walk.late is not None:
            detail.update(status=walk.late.status, path=walk.late.path, ng_failed=walk.late.kind)
        return Refusal(walk.cut, said, detail=detail, next_step=f"The reading stopped before the end: {never}.")
    above = _above_of_kind(ng, obj, kind)
    if above:
        said += f" Among its parents NG lists {_objects_word(above)} of kind {kind!r}."
    types = _map_labels(ng, obj, meta)
    if types:
        said += f" NG draws these maps for {obj.name}: {', '.join(one['label'] for one in types)}."
    step = f"Say this as it stands (unavailable, unsupported); {never}."
    if above:
        step += f" What {obj.name} itself uses sits among its parents: detail.retry_with reads them."
    if types:
        step += (" The maps of detail.types may be offered as a question (why other, their type values), never read "
                 "unasked.")
    if walk.unread and not walk.cut and (depth or 1) < 10:
        step += " A larger depth, up to 10, reads further down."
    detail.update(parents_of_kind=above, types=offered_types(types), pages=map_pages(obj))
    if above:
        detail[PUT_RIGHT] = {"direction": "parents", "depth": None}
    return Refusal("unsupported", said, next_step=step, detail=detail)


def _walked(tctx: ToolCtx, store: RefStore, ng: NgClient, args: dict[str, Any], obj: ObjectRef, kind: str,
            depth: int, first: Any, meta: NgMetadata | None) -> ToolAnswer:
    """The objects of a kind up to depth steps down NG's relations of one object, with what each is reached through."""
    walk = _walk_down(ng, obj, kind, depth, first)
    if not walk.found:
        raise _not_told(ng, obj, kind, depth, walk, meta)
    found = sorted(walk.found, key=lambda one: one.name.casefold())
    for one in found:
        way = walk.ways[one.item_id][0]
        one.cells["through_cell"] = [_branch_item(hop, meta) for hop in way] or None
        one.cells["hops"] = [{"name": hop.name, "kind": hop.hit.kind if hop.hit else None, "item_id": hop.item_id}
                             for hop in way] or None
    complete = (not walk.unread and not walk.refused and not walk.beside and not walk.hidden and not walk.unchecked
                and len(found) <= MAX_ROWS)
    notes: list[str] = []
    left = []
    if walk.unread:
        left.append(f"below {_objects_word(walk.unread)} on the way nothing was read")
    if walk.refused:
        left.append(f"NG did not give what lies below {_objects_word(walk.refused)} on the way")
    if walk.beside:
        left.append(f"below {_objects_word(walk.beside)} of {'another kind' if walk.beside == 1 else 'other kinds'} "
                    "at their step nothing was read")
    if walk.hidden:
        left.append(f"{_objects_word(walk.hidden)} on the way {'is' if walk.hidden == 1 else 'are'} not visible "
                    "to you")
    if walk.unchecked:
        left.append(f"{_objects_word(len(walk.unchecked))} of kind {kind} that the way reaches could not be checked "
                    f"to lie below {obj.name}")
    said = "; ".join(left)
    note = f"{said[:1].upper()}{said[1:]}, so more may lie there." if left else None
    if walk.cut and note:
        note = f"The reading stopped before the end ({_why_cut(walk)}). {note}"
    if len(found) > MAX_ROWS:
        cut = f"NG's relations reach {len(found)} of them; the first {MAX_ROWS} were kept."
        note = f"{note} {cut}" if note else cut
        found = found[:MAX_ROWS]
    aside = ""
    if walk.aside:
        one_aside = len(walk.aside) == 1
        aside = (f" {_objects_word(len(walk.aside))} of kind {kind} that the way reaches "
                 f"{'is' if one_aside else 'are'} left out: NG relates {'it' if one_aside else 'them'} as well to "
                 f"objects of kind {', '.join(walk.aside_kinds)} the way does not reach, so "
                 f"{'it lies' if one_aside else 'they lie'} beside {obj.name}, not below it.")
    available = _kinds_counted(one.hit.kind for one in found if one.hit)
    steps = f"{walk.steps} step{'s' if walk.steps != 1 else ''}"
    summary: dict[str, Any] = {
        "of": {"ref": obj.ref, "name": obj.name, "kind": obj.kind}, "direction": "children",
        # not the object's own children, so no scope under the object stands for this set
        **rows_are("object", f"objects of kind {kind} that NG's relations reach {steps} below it, the nearest "
                             "step that has them; through names what lies between"),
        "count": len(found), "kind_asked": kind, "depth_asked": depth, "steps_read": walk.steps,
        "available_kinds": available,
        "reached_kinds": _kinds_counted(one.hit.kind for one in walk.others if one.hit is not None),
        JUDGED: _walk_judged(walk),
        SET_NOTE: f"Found by following NG's relations {steps} down from {obj.name}; Through names the objects in "
                  "between." + (f" {note}" if note else "") + aside,
    }
    if walk.hidden:
        summary["hidden"] = walk.hidden
    if walk.aside:
        summary["set_aside"] = len(walk.aside)
    if walk.unchecked:
        summary["not_checked"] = len(walk.unchecked)
    notes.append(f"These lie {steps} below {obj.name}, not its children: say them with a count over this result; "
                 "a relation per row is said as its path.")
    columns = RELATION_COLUMNS + THROUGH_COLUMNS
    if any("health" in one.extra for one in found):
        columns = columns + HEALTH_COLUMNS
    return _objects_answer(
        tctx, store, tool_name="relations", args=args, found=found, complete=complete, note=note,
        order=NEAREST_FIRST, subject=Subject(object_refs=[obj.ref]), shape="relations", columns=columns,
        summary=summary, empty_key="relations", extras={"available_kinds": available}, notes=notes,
        coverage=Coverage(items_dropped=ItemsDropped(acl=walk.hidden)) if walk.hidden else None,
        origin_how="relation_of", origin_from=obj.ref, verified_by="relation", meta=meta, ng=None)


def _relations_read(tctx: ToolCtx, store: RefStore, ng: NgClient, args: dict[str, Any]) -> ToolAnswer:
    obj = store.get_object_ref(tctx.call, args["object_ref"])
    direction = args["direction"]
    kind = _key_word(args.get("kind"))
    depth = args.get("depth")
    notes: list[str] = []
    if kind:
        # checked against NG's known kinds first, so a typo is refused rather than read as "nothing of that sort"
        meta = ng_metadata(tctx, ng)
        check_kind(tctx, meta, kind, [])
    else:
        # read for the labels and the page links of the rows kept, whatever the sentence said
        meta = labels_source(tctx, ng)
    params: dict[str, Any] = {"direction": direction}
    walk_depth = None
    if depth is not None:
        if direction == "ancestry":
            params["depth"] = depth
        elif direction == "children" and kind:
            # its own children of the kind answer: deeper, a host that mounts a datastore brings VMs that do not use it
            walk_depth = depth if depth > 1 else None
        elif direction == "children":
            notes.append("depth follows the children down only with a kind; without one they are one step away.")
        else:
            notes.append("Above the object, depth applies to ancestry only; parents are one step away.")
    path = f"{RELATIONS_PATH}/{_quote(obj.item_id)}"
    what = f"the relations of {obj.name}"

    data = _read(ng, "GET", path, {**params, "kind": kind} if kind else params, what=what, ids=[obj.item_id])
    rows = [row for row in _dict_rows(data) if not bookkeeping_row(row)]
    hidden = _whole_number(data.get("items_dropped")) if isinstance(data, dict) else 0
    if walk_depth and (rows or hidden):
        notes.append(f"{obj.name}'s own children hold kind {kind}: they answer, and nothing below them was read.")

    other_hidden = 0
    if kind and not rows and not hidden:
        # re-read without the kind filter to say what kinds the object does have
        whole = _read(ng, "GET", path, params, what=what, ids=[obj.item_id])
        whole_rows = [row for row in _dict_rows(whole) if not bookkeeping_row(row)]
        has = _kinds_counted(_text(row.get("subsystem")) for row in whole_rows)
        labels = _kind_labels(meta, whole_rows)
        # the word sent may be NG's label of a kind the object has under another key (FortiSwitch's Port is physical)
        named = [one for one in has if _named_by(kind, one["kind"], labels.get(one["kind"]))]
        # the asked kind has 0 hidden (NG narrows before hiding); anything hidden here is of other kinds
        other_hidden = _whole_number(whole.get("items_dropped")) if isinstance(whole, dict) else 0
        down = direction == "children"
        if down and walk_depth and (whole_rows or other_hidden) and not named:
            return _walked(tctx, store, ng, args, obj, kind, walk_depth, whole, meta)
        if down and not whole_rows and not other_hidden:
            # nothing NG relates below an object says nothing of what uses it, one step down or several
            raise _not_told(ng, obj, kind, depth, _Walk(steps=1), meta)
        if has:
            listed = ", ".join(f"{one['kind']} ({one['count']})" for one in has)
            more = (f" {_objects_word(other_hidden)} more {'is' if other_hidden == 1 else 'are'} not visible to "
                    "you." if other_hidden else "")
            detail: dict[str, Any] = {"object_ref": obj.ref, "direction": direction, "kind": kind,
                                      "available_kinds": has, "hidden_other_kinds": other_hidden}
            no_kind = f"{obj.name} ({obj.kind}) has no related object of kind {kind!r} {_AMONG[direction]}; "
            if labels:
                detail["kind_labels"] = labels
            if len(named) == 1:
                [one] = named
                detail[PUT_RIGHT] = {"kind": one["kind"]}
                raise Refusal("unknown_scope_value",
                              f"{no_kind}NG calls its {labels.get(one['kind'], one['kind'])} objects kind "
                              f"{one['kind']!r}, and it has {_objects_word(one['count'])} of that kind.{more}",
                              detail=detail,
                              next_step=f"Send kind {one['kind']}: detail.retry_with is the call put right, every "
                                        "other word of it kept.")
            said = (f" NG's labels of these kinds: {', '.join(f'{label} ({key})' for key, label in labels.items())}."
                    if labels else "")
            if named:
                raise Refusal("unknown_scope_value",
                              f"{no_kind}it has: {listed}.{more} NG labels more than one of them by the word: "
                              + ", ".join(f"{labels.get(one['kind'], one['kind'])} ({one['kind']})" for one in named)
                              + ".", detail=detail,
                              next_step="Send the one meant as kind, or ask which one when the question does not say.")
            if down:
                # what uses an object often lies further down it, so the call put right follows the relations there
                detail[PUT_RIGHT] = {"depth": WALK_DEPTH}
            raise Refusal("unknown_scope_value",
                          f"{no_kind}it has: {listed}.{more}{said}"
                          + (" What lies below them was not read." if down
                             else " Ask again with one of these kinds, or without a kind."),
                          detail=detail,
                          next_step=(f"detail.retry_with follows NG's relations down, up to {WALK_DEPTH} steps, to "
                                     f"the objects of kind {kind!r} below them; what {obj.name} itself uses is "
                                     "read with direction parents; or ask again with one of these kinds, or "
                                     "without a kind.") if down else None)
        if other_hidden:
            notes.append(f"{obj.name} has {_objects_word(other_hidden)} {_AMONG[direction]} that "
                         f"{'is' if other_hidden == 1 else 'are'} not visible to you; none of them is of kind "
                         f"{kind!r} (NG counts that kind as 0, visible or hidden).")

    parent = obj if direction == "children" else None
    found = _unique_found(one for one in (
        _found_of(row, parent=parent,
                  extra={"depth": row.get("depth") if direction == "ancestry" else None,
                         "is_root": row.get("is_root") is True, **_health_cells(row)})
        for row in rows) if one is not None)
    complete = hidden == 0 and len(found) <= MAX_ROWS
    # NG narrowed to the kind before it hid anything: what it hid of the kind is undecided, never none
    judged = ({"passed": len(found), "undecided": hidden} if found or hidden
              else {"set_size": other_hidden, "passed": 0, "not_passed": other_hidden, "undecided": 0})
    note = None
    coverage = None
    if hidden:
        coverage = Coverage(items_dropped=ItemsDropped(acl=hidden))
        note = (f"{_objects_word(hidden)} related to {obj.name} {'of kind ' + kind + ' ' if kind else ''}"
                "are not visible to you and are not in this set.")
    if len(found) > MAX_ROWS:
        cut = f"NG returned {len(found)} related objects; the first {MAX_ROWS} were kept."
        note = f"{note} {cut}" if note else cut
        found = found[:MAX_ROWS]
    branches = 0
    levels = _has_levels(found)
    if direction == "ancestry" and not kind and levels:
        # skipped when kind-filtered: the object's parents wouldn't all be present to name as branches
        branches = _name_branches(ng, obj, found, data, notes, meta)
    if direction == "ancestry" and not levels:
        for one in found:
            one.cells["depth"] = None  # every row a direct parent: a depth of 1 everywhere says nothing
    summary: dict[str, Any] = {
        "of": {"ref": obj.ref, "name": obj.name, "kind": obj.kind}, "direction": direction,
        **rows_are("related_object", ROW_IS[direction]), "count": len(found), "kind_asked": kind or None,
    }
    if kind:
        summary[JUDGED] = judged
    if hidden:
        summary["hidden"] = hidden
    if other_hidden:
        summary["hidden_other_kinds"] = other_hidden
    if direction == "ancestry" and isinstance(data, dict) and isinstance(data.get("depth_max"), int):
        summary["depth_max"] = data["depth_max"]
    if branches:
        summary["branches"] = branches
    available = _kinds_counted(one.hit.kind for one in found if one.hit)
    summary["available_kinds"] = available
    if not levels:
        # no level to order by, so group by kind instead
        found = _by_kind(found, available)
    columns = ANCESTRY_COLUMNS if branches else RELATION_COLUMNS
    if any("health" in one.extra for one in found):
        # NG gives each related object's own health row: the rows can be narrowed by it
        columns = columns + HEALTH_COLUMNS
        states = [one.extra.get("health") or "none" for one in found]
        summary["by_health"] = {state: states.count(state) for state in dict.fromkeys(states)}
    return _objects_answer(
        tctx, store, tool_name="relations", args=args, found=found, complete=complete, note=note,
        order=NEAREST_FIRST if levels else BY_KIND, subject=Subject(object_refs=[obj.ref]),
        shape="relations", columns=columns,
        summary=summary, empty_key="relations",
        extras={"available_kinds": available}, notes=notes, coverage=coverage, origin_how="relation_of",
        # the labels were read above, once: when NG failed on them, they are not asked again for the rows
        origin_from=obj.ref, verified_by="relation", meta=meta, ng=None)


@tool("relations")
def relations(tctx: ToolCtx, store: RefStore, ng: NgClient, args: dict[str, Any]) -> ToolAnswer:
    try:
        return _relations_read(tctx, store, ng, args)
    except Refusal as refused:
        if not _told_nothing_below(refused):
            raise
        return _through_maps(tctx, store, ng, args, refused)


#: The most maps of one object read for the objects of a kind its relations do not reach.
MAX_MEMBER_MAPS = 8
#: What the assistant is told when several maps of the object link it to objects of the kind asked.
MEMBER_MAP_STEP = ("Ask which map is meant: compose_answer with a question (why other) whose options are the type "
                   "values of detail.types; after the pick, send this relations call again as it stands.")
#: What the walk down NG's relations counts in its refusal as reached of the kind, hidden, or left unread.
WALK_LEFT = ("not_checked", "hidden", "not_read", "not_given", "set_aside")


@dataclass
class _MemberMap:
    """One map of an object, read for the objects of one kind on the paths that name the object or its parts."""

    one: dict[str, str]
    members: dict[str, _Found] = field(default_factory=dict)
    #: every path of the map to each member: the object's own part on it, in NG's column order
    ways: dict[str, list[list[_Found]]] = field(default_factory=dict)
    others: int = 0
    #: ids on its paths NG failed on or was not asked about, and ids NG did not confirm as ones the caller may see
    unchecked: int = 0
    unconfirmed: int = 0
    #: objects of the kind it links only by way of parts not checked to lie below the object, or set aside as beside it
    unplaced: int = 0
    aside: int = 0
    #: the parts set aside that those links run through
    aside_parts: list[str] = field(default_factory=list)
    complete: bool = True

    @property
    def undecided(self) -> int:
        return self.unchecked + self.unconfirmed + self.unplaced

    @property
    def unsure(self) -> bool:
        """Part of what its paths name was never typed or read, so finding no member there does not mean none."""
        return bool(self.undecided) or not self.complete


def _left_unsure(read: _MemberMap, obj: ObjectRef, kind: str) -> str:
    said = []
    if read.unchecked:
        said.append(f"{_objects_word(read.unchecked)} could not be checked")
    if read.unconfirmed:
        one = read.unconfirmed == 1
        said.append(f"{_objects_word(read.unconfirmed)} {'was' if one else 'were'} not confirmed as "
                    f"{'an object' if one else 'objects'} you may see")
    if read.unplaced:
        said.append(f"{_objects_word(read.unplaced)} of kind {kind!r} {'is' if read.unplaced == 1 else 'are'} linked "
                    f"only by way of what could not be checked to lie below {obj.name}")
    if not read.complete:
        said.append(f"only the first {MAX_ROWS} of them were read")
    return " and ".join(said)


def _why_not_read(failed: Refusal | None) -> str:
    """Why a map could not be read, as the person reads it; only NG's 402 is a missing licence."""
    if failed is None:
        return "not read"
    status = failed.detail.get("status") if isinstance(failed.detail, dict) else None
    if failed.code == "timeout":
        late = failed.__cause__
        return ("the turn had no time left to read it" if isinstance(late, NgError) and late.unsent_for_time
                else "NG did not answer in time")
    if status == 402:
        return "NG has no API licence for it"
    if failed.code == "no_access":
        return "NG did not confirm access to it"
    if failed.code == "ng_error":
        return "NG failed on it" + (f", answering {status}" if status else "")
    return f"NG answered {status}" if status else "not read"


def _told_nothing_below(refused: Refusal) -> bool:
    """The refusal of children of a kind NG's relations do not show and that NG lists none of among its parents."""
    detail = refused.detail if isinstance(refused.detail, dict) else {}
    put_right = detail.get(PUT_RIGHT) if isinstance(detail.get(PUT_RIGHT), dict) else {}
    # what the object itself uses sits among its parents, and the refusal already sends the call there
    above = bool(detail.get("parents_of_kind")) or put_right.get("direction") == "parents"
    return (refused.code == "unsupported" and detail.get("direction") == "children" and "steps_read" in detail
            and not above)


def _walk_left(detail: dict[str, Any], obj: ObjectRef, kind: str) -> tuple[list[str], int]:
    """What the walk down NG's relations reached and could not decide, worded as a walk's answer words it."""
    unchecked = _whole_number(detail.get("not_checked"))
    hidden = _whole_number(detail.get("hidden"))
    said = []
    if unchecked:
        said.append(f"{_objects_word(unchecked)} of kind {kind} that NG's relations reach could not be checked to "
                    f"lie below {obj.name}")
    if hidden:
        said.append(f"{_objects_word(hidden)} on the way down NG's relations {'is' if hidden == 1 else 'are'} not "
                    "visible to you")
    return said, unchecked + hidden


def _map_way(hops: list[dict[str, Any]], at: int, member_at: int, obj: ObjectRef, named: _Named,
             part: _Found | None) -> list[_Found]:
    """The object's part of one map path: the part named, then what follows in NG's columns on its platform."""
    way: list[_Found] = []
    for index in range(at if part is not None else at + 1, len(hops)):
        typed = named.rows.get(hops[index]["item_id"] or "")
        one = _found_of(typed) if typed is not None and index != member_at else None
        if part is not None and index == at:
            # NG's relations name the part even where its typed answer left it out
            way.append(one if one is not None and one.hit is not None else part)
            continue
        if one is None or one.hit is None or one.hit.platform != obj.platform:
            break
        way.append(one)
    return way


#: How a part stands to the object once its parents are read: below it, beside it, or not known.
BELOW, ASIDE, UNCHECKED = "below", "aside", "unchecked"


@dataclass
class _Parts:
    """What NG relates below an object down to the depth asked, and what of it could not be looked for on its maps."""

    #: each part by its item id: the objects NG relates from the object down to it, itself last
    ways: dict[str, list[_Found]] = field(default_factory=dict)
    #: parts past the limit kept, and parts hidden from you
    left: int = 0
    hidden: int = 0
    #: parts below which nothing was read (the depth, the read limit, NG failing), or NG turned that read down
    unread: int = 0
    refused: int = 0
    #: NG did not give what it relates directly below the object
    none_read: bool = False
    #: how each part a map links objects of the kind to stands on its own, and the kinds that set one aside
    judged: dict[str, str] = field(default_factory=dict)
    off_kinds: dict[str, list[str]] = field(default_factory=dict)
    reads: int = 0
    #: NG failed on a parents read, so no more are made
    failed: bool = False


def _own_standing(ng: NgClient, obj: ObjectRef, parts: _Parts, item_id: str) -> str:
    """Whether a part lies below the object, beside it, or is not known, read once from its parents as a match is."""
    if item_id in parts.judged:
        return parts.judged[item_id]
    parts.judged[item_id] = UNCHECKED
    if parts.reads >= MAX_WALK_READS or parts.failed:
        return UNCHECKED
    parts.reads += 1
    try:
        data = _unwrap(ng.get(f"{RELATIONS_PATH}/{_quote(item_id)}", UP))
    except NgError as exc:
        parts.failed = exc.refusal(asked_ids=[item_id]).code in NG_FAILING
        return UNCHECKED
    step = len(parts.ways[item_id])
    before = {obj.item_id, *(one for one, way in parts.ways.items() if len(way) < step)}
    on_way = {(obj.platform, obj.kind), *(_kind_key(way[-1]) for way in parts.ways.values() if len(way) < step)}
    hits, unseen = _parents_seen(data)
    # the object's own kind first: an ESXi host or a VM NG relates to another datastore as well lies beside this one
    off = list(dict.fromkeys(hit.kind for hit in hits
                             if (hit.platform, hit.kind) in on_way and hit.item_id not in before))
    if off:
        parts.off_kinds[item_id] = off
        parts.judged[item_id] = ASIDE
    elif not unseen:
        parts.judged[item_id] = BELOW
    return parts.judged[item_id]


def _standing(ng: NgClient, obj: ObjectRef, parts: _Parts, item_id: str) -> tuple[str, str | None]:
    """A part lies below the object when it and each part between them do; the first one set aside is named."""
    unsure = False
    for hop in parts.ways[item_id]:
        own = _own_standing(ng, obj, parts, hop.item_id)
        if own == ASIDE:
            return ASIDE, hop.item_id
        unsure = unsure or own == UNCHECKED
    return (UNCHECKED if unsure else BELOW), None


def _anchor_of(ng: NgClient, obj: ObjectRef, parts: _Parts | None, hops: list[dict[str, Any]],
               on_row: list[int]) -> tuple[int | None, str, list[str]]:
    """The first part on a map path that lies below the object; else how the path stands and the parts set aside."""
    if parts is None:
        return on_row[0], BELOW, []
    aside: list[str] = []
    unsure = False
    for index in on_row:
        standing, cause = _standing(ng, obj, parts, hops[index]["item_id"])
        if standing == BELOW:
            return index, BELOW, []
        aside += [cause] if cause else []
        unsure = unsure or standing == UNCHECKED
    return None, UNCHECKED if unsure else ASIDE, aside


def _read_member_map(ng: NgClient, obj: ObjectRef, kind: str, one: dict[str, str],
                     parts: _Parts | None) -> _MemberMap:
    body: dict[str, Any] = {"type": one["type"], "format": "json", "includeItemIds": True}
    if one.get("item_id"):
        body["item_id"] = one["item_id"]
    if parts is None:
        rows = _map_rows(ng, {**body, "row_item_id": obj.item_id}, [obj.item_id])
    else:
        # NG narrows a map to one id only, so the paths of the object's parts are kept from the whole map
        rows = [row for row in _map_rows(ng, body, []) if _row_ids(row) & parts.ways.keys()]
    anchors = {obj.item_id} if parts is None else set(parts.ways)
    read = _MemberMap(one=one, complete=len(rows) <= MAX_ROWS)
    chains = [hops for hops in (_chain_of(row) for row in rows[:MAX_ROWS]) if hops]
    columns = list(dict.fromkeys(hop["column"] for hops in chains for hop in hops))
    # every id but the object's own is asked, so each member carries the parent NG names for it
    named = _named_objects(ng, chains, columns, {obj.item_id: obj})
    read.unchecked = sum(named.not_checked.values())
    read.unconfirmed = sum(named.not_confirmed.values())
    others: set[str] = set()
    unplaced: set[str] = set()
    aside: dict[str, list[str]] = {}
    for hops in chains:
        on_row = [index for index, hop in enumerate(hops) if hop["item_id"] in anchors]
        if not on_row:
            continue
        found_at: dict[int, _Found] = {}
        for index, hop in enumerate(hops):
            typed = named.rows.get(hop["item_id"] or "") if hop["item_id"] != obj.item_id else None
            found = _found_of(typed) if typed is not None else None
            if found is not None and found.hit is not None:
                found_at[index] = found
        member_at = [index for index, found in found_at.items()
                     if found.hit is not None and found.hit.kind == kind and found.item_id not in anchors]
        others.update(found.item_id for index, found in found_at.items() if index not in member_at)
        if not member_at:
            continue
        # what a map links to a part that lies beside the object is not linked to the object
        at, standing, causes = _anchor_of(ng, obj, parts, hops, on_row)
        if at is None:
            for index in member_at:
                if standing == UNCHECKED:
                    unplaced.add(found_at[index].item_id)
                else:
                    aside.setdefault(found_at[index].item_id, []).extend(causes)
            continue
        # a part further down is reached through what NG relates between the object and it
        down = parts.ways[hops[at]["item_id"]] if parts is not None else []
        for index in member_at:
            found = found_at[index]
            read.members.setdefault(found.item_id, found)
            way = down[:-1] + _map_way(hops, at, index, obj, named, down[-1] if down else None)
            ways = read.ways.setdefault(found.item_id, [])
            # rows that differ only beside the object's part, as one row per VM of a datastore, are one way
            if [hop.item_id for hop in way] not in [[hop.item_id for hop in one] for one in ways]:
                ways.append(way)
    read.others = len(others)
    read.unplaced = len(unplaced - read.members.keys())
    left_aside = [member for member in aside if member not in read.members and member not in unplaced]
    read.aside = len(left_aside)
    read.aside_parts = list(dict.fromkeys(cause for member in left_aside for cause in aside[member]))
    return read


def _read_maps(ng: NgClient, obj: ObjectRef, kind: str, types: list[dict[str, str]], parts: _Parts | None
               ) -> tuple[list[_MemberMap], list[tuple[dict[str, str], Refusal | None]]]:
    reads: list[_MemberMap] = []
    unread: list[tuple[dict[str, str], Refusal | None]] = [(one, None) for one in types[MAX_MEMBER_MAPS:]]
    for one in types[:MAX_MEMBER_MAPS]:
        try:
            reads.append(_read_member_map(ng, obj, kind, one, parts))
        except Refusal as failed:
            unread.append((one, failed))
    return reads, unread


def _parts_below(ng: NgClient, obj: ObjectRef, kind: str, depth: int) -> _Parts:
    """Everything NG relates below the object, step by step as the walk read it; objects of the kind stay the walk's."""
    parts = _Parts()
    seen = {obj.item_id}
    frontier: list[tuple[str, list[_Found]]] = [(obj.item_id, [])]
    reads = 0
    for _step in range(max(1, depth)):
        below: list[tuple[str, list[_Found]]] = []
        for at, (item_id, way) in enumerate(frontier):
            if reads >= MAX_WALK_READS:
                parts.unread += len(frontier) - at + len(below)
                return parts
            reads += 1
            try:
                data = _unwrap(ng.get(f"{RELATIONS_PATH}/{_quote(item_id)}", DOWN))
            except NgError as exc:
                if item_id == obj.item_id:
                    parts.none_read = True
                    return parts
                if exc.refusal(asked_ids=[item_id]).code in NG_FAILING:
                    parts.unread += len(frontier) - at + len(below)
                    return parts
                parts.refused += 1
                continue
            parts.hidden += _whole_number(data.get("items_dropped")) if isinstance(data, dict) else 0
            for row in _dict_rows(data):
                one = None if bookkeeping_row(row) else _found_of(row)
                if one is None or one.item_id in seen or (one.hit is not None and one.hit.kind == kind):
                    continue
                seen.add(one.item_id)
                if len(parts.ways) >= MAX_END_OBJECTS:
                    parts.left += 1
                    continue
                parts.ways[one.item_id] = way + [one]
                below.append((one.item_id, way + [one]))
        frontier = below
        if not frontier:
            return parts
    parts.unread += len(frontier)
    return parts


def _parts_not_looked_for(count: int, obj: ObjectRef) -> str:
    return (f"{_objects_word(count)} more that NG relates below {obj.name} {'was' if count == 1 else 'were'} not "
            "looked for")


def _parts_unlooked(parts: _Parts | None, obj: ObjectRef) -> list[str]:
    """What NG relates below the object and was not looked for on its maps, as the person reads it."""
    if parts is None:
        return []
    said = []
    if parts.none_read:
        said.append(f"what NG relates below {obj.name} could not be read or looked for")
    if parts.left:
        said.append(_parts_not_looked_for(parts.left, obj))
    if parts.hidden:
        one = parts.hidden == 1
        said.append(f"{_objects_word(parts.hidden)} that NG relates below {obj.name} {'is' if one else 'are'} not "
                    f"visible to you and {'was' if one else 'were'} not looked for")
    if parts.unread:
        said.append(f"what lies below {_objects_word(parts.unread)} that NG relates below {obj.name} was not read "
                    "or looked for")
    if parts.refused:
        said.append(f"NG did not give what lies below {_objects_word(parts.refused)} that it relates below "
                    f"{obj.name}, so that was not looked for")
    return said


def _aside_said(parts: _Parts, ids: list[str], obj: ObjectRef) -> str:
    """The parts set aside that a map's links run through, and why they lie beside the object."""
    names = [parts.ways[one][-1].name for one in ids]
    listed = _listed_columns(names[:MAX_LIKE] + ([f"{len(names) - MAX_LIKE} more"] if len(names) > MAX_LIKE else []))
    kinds = ", ".join(dict.fromkeys(kind for one in ids for kind in parts.off_kinds.get(one, [])))
    return (f"{listed}, which NG relates as well to objects of kind {kinds} the way does not reach, so "
            f"{'it lies' if len(ids) == 1 else 'they lie'} beside {obj.name}, not below it")


def _kind_maps(ng: NgClient, meta: NgMetadata, kind: str, read: list[dict[str, str]]) -> list[dict[str, str]]:
    """The maps NG lists for a kind on the platforms that record it, past the maps already read; none when more
    platforms record it than MAX_TYPE_GRAINS, and a platform whose list NG does not give is passed over."""
    try:
        grains = [(meta.class_of(platform), platform) for platform, kinds in meta.all_kinds().items() if kind in kinds]
    except (NgError, Refusal):
        return []
    if len(grains) > MAX_TYPE_GRAINS:
        return []
    types: list[dict[str, str]] = []
    for class_, platform in grains:
        try:
            listed = _map_types(ng, class_, platform, kind) if class_ else []
        except (NgError, Refusal):
            continue
        types += [one for one in listed if not any(_same_map(one, held) for held in [*read, *types])]
    return types


def _holding(tctx: ToolCtx, obj: ObjectRef, kind: str, reads: list[_MemberMap], types: list[dict[str, str]],
             parts: _Parts | None) -> list[_MemberMap]:
    """The maps read that link the object to objects of the kind; maps that link different ones are asked."""
    holding = [read for read in reads if read.members]
    if len(holding) > 1:
        # after the person picked, the words of the question carry the label of the map picked
        said = [read for read in holding if tctx.sentence is not None and type_said(tctx.sentence, read.one)]
        holding = said if len(said) == 1 else holding
    if len(holding) > 1 and not same_members(holding):
        labels = _listed_columns([read.one["label"] for read in holding])
        linked = "it" if parts is None else "what NG relates below it"
        raise Refusal("ambiguous_subject", f"NG draws {len(holding)} maps for {obj.name} that link {linked} to "
                                           f"objects of kind {kind!r} ({labels}), and the question does not say "
                                           "which one is meant.",
                      detail={"types": offered_types([read.one for read in holding], types), "pages": map_pages(obj),
                              "object_ref": obj.ref, "kind": kind, "why": "kind_on_several_maps"},
                      next_step=MEMBER_MAP_STEP)
    return holding


def _through_maps(tctx: ToolCtx, store: RefStore, ng: NgClient, args: dict[str, Any],
                  refused: Refusal) -> ToolAnswer:
    """Objects of a kind NG links to the object only on maps: its own, else those NG lists for the kind; maps that
    link different objects are asked."""
    obj = store.get_object_ref(tctx.call, args["object_ref"])
    kind = _key_word(args.get("kind"))
    meta = ng_metadata(tctx, ng)
    types = _map_labels(ng, obj, meta)
    if not kind or not types:
        raise refused
    reads, unread = _read_maps(ng, obj, kind, types, None)
    parts: _Parts | None = None
    if not unread and not any(read.members or read.unsure for read in reads):
        # a map may draw what NG relates below the object and not the object itself, as it draws a pool's volumes
        parts = _parts_below(ng, obj, kind, _whole_number(args.get("depth")) or 1)
        if parts.ways:
            reads, unread = _read_maps(ng, obj, kind, types, parts)
    kind_reads: list[_MemberMap] = []
    kind_unread: list[tuple[dict[str, str], Refusal | None]] = []
    if not any(read.members for read in reads):
        # NG may draw a kind only on the maps of the platforms recording it, as VMware's name a datastore's array
        kind_types = _kind_maps(ng, meta, kind, types)
        kind_reads, kind_unread = _read_maps(ng, obj, kind, kind_types, None)
        if any(read.members for read in kind_reads):
            holding = _holding(tctx, obj, kind, kind_reads, kind_types, None)
            unsure = [read for read in [*reads, *kind_reads] if not read.members and read.unsure]
            return _member_answer(tctx, store, args, obj, kind, holding[0], unread + kind_unread, unsure, meta,
                                  refused, None, also=holding[1:], of_kind=True)
    holding = _holding(tctx, obj, kind, reads, types, parts)
    unsure = [read for read in reads if not read.members and read.unsure]
    if holding:
        return _member_answer(tctx, store, args, obj, kind, holding[0], unread, unsure, meta, refused, parts,
                              also=holding[1:])
    raise _no_map_holds(refused, obj, kind, reads, unread, types, parts, kind_reads, kind_unread)


def same_members(reads: list[_MemberMap]) -> bool:
    """Maps that link the very same objects give one answer, so which of them is read is no question."""
    return len({frozenset(read.members) for read in reads}) == 1


def _kind_maps_said(reads: list[_MemberMap], unread: list[tuple[dict[str, str], Refusal | None]], obj: ObjectRef,
                    kind: str) -> str:
    """What the maps NG lists for the kind hold on the paths that name the object, none of them linking it."""
    empty = [read.one["label"] for read in reads if not read.unsure]
    said = [f"the paths of {_listed_columns(empty)}, of the maps NG lists for kind {kind!r}, that name {obj.name} "
            "hold no object of that kind"] if empty else []
    said += [f"on the paths of {read.one['label']} that name {obj.name}, {_left_unsure(read, obj, kind)}, so whether "
             f"they hold an object of kind {kind!r} is not known" for read in reads if read.unsure]
    why = [f"{one['label']} ({_why_not_read(failed)})" for one, failed in unread]
    if why:
        said.append(f"{_listed_columns(why)}, of the maps NG lists for kind {kind!r}, could not be read")
    joined = "; ".join(said)
    return f" {joined[:1].upper()}{joined[1:]}." if said else ""


def _no_map_holds(refused: Refusal, obj: ObjectRef, kind: str, reads: list[_MemberMap],
                  unread: list[tuple[dict[str, str], Refusal | None]], types: list[dict[str, str]],
                  parts: _Parts | None, kind_reads: list[_MemberMap] | None = None,
                  kind_unread: list[tuple[dict[str, str], Refusal | None]] | None = None) -> Refusal:
    detail = dict(refused.detail)
    step = detail.pop(NEXT_STEP, None) or ""
    named = f"{obj.name} or what NG relates below it" if parts is not None and parts.ways else obj.name
    # what NG relates below the object and no map read looked for leaves every map open
    unlooked = " and ".join(_parts_unlooked(parts, obj))
    empty = [read.one["label"] for read in reads if not read.unsure and not read.aside]
    aside = [read for read in reads if not read.unsure and read.aside]
    unsure = [read for read in reads if read.unsure]
    listed = bool(unread or unsure or (empty and aside))
    said_of = []
    if empty:
        which = _listed_columns(empty) if listed else "this map" if len(empty) == 1 else "these maps"
        said_of.append(f"the paths of {which} that name {named} hold no object of kind {kind!r}"
                       + (f", but {unlooked} on them" if unlooked else ""))
    if aside and parts is not None:
        labels = [read.one["label"] for read in aside]
        which = _listed_columns(labels) if listed else "this map" if len(labels) == 1 else "these maps"
        by_way = list(dict.fromkeys(one for read in aside for one in read.aside_parts))
        said_of.append(f"the paths of {which} link objects of kind {kind!r} to what NG relates below {obj.name} only "
                       f"by way of {_aside_said(parts, by_way, obj)}")
    if unlooked and not empty:
        said_of.append(f"{unlooked} on the maps")
    said_of += [f"on the paths of {read.one['label']} that name {named}, {_left_unsure(read, obj, kind)}, so whether "
                f"they hold an object of kind {kind!r} is not known" for read in unsure]
    why = [f"{one['label']} ({_why_not_read(failed)})" for one, failed in unread]
    if why and said_of:
        said_of.append(f"{_listed_columns(why)} could not be read")
    joined = "; ".join(said_of)
    said = f" {joined[:1].upper()}{joined[1:]}." if said_of else f" They could not be read: {_listed_columns(why)}."
    if not unread and not unsure and not unlooked and not aside:
        step += " Every map of the object was read for this kind, so none is offered."
    still_open = [one for one, _failed in unread] + [read.one for read in reads
                                                     if read.unsure or read.aside or unlooked]
    # topology draws only the object's own maps, so a map of the kind is never offered to pick
    detail["types"] = offered_types([one for one in types if one in still_open], types)
    kind_reads, kind_unread = kind_reads or [], kind_unread or []
    detail["maps_read"] = (offered_types([one.one for one in reads], types)
                           + offered_types([one.one for one in kind_reads]))
    said += _kind_maps_said(kind_reads, kind_unread, obj, kind)
    return Refusal(refused.code, refused.message + said, detail=detail, next_step=step.strip() or None)


def _member_answer(tctx: ToolCtx, store: RefStore, args: dict[str, Any], obj: ObjectRef, kind: str,
                   read: _MemberMap, unread: list[tuple[dict[str, str], Refusal | None]], unsure: list[_MemberMap],
                   meta: NgMetadata | None, refused: Refusal, parts: _Parts | None,
                   also: list[_MemberMap] | None = None, of_kind: bool = False) -> ToolAnswer:
    label = read.one["label"]
    agreeing = [read, *(also or [])]
    labels = _listed_columns([one.one["label"] for one in agreeing])
    walked = refused.detail if isinstance(refused.detail, dict) else {}
    # what NG relates below the object was read again for the map, hidden parts with it, so those are said once
    hidden = parts.hidden if parts is not None else _whole_number(walked.get("hidden"))
    found = sorted(read.members.values(), key=lambda one: one.name.casefold())
    for one in found:
        ways = read.ways[one.item_id]
        way = ways[0]
        one.extra["through"] = " → ".join(_branch_word(hop) for hop in way) or None
        if len(ways) > 1:
            one.extra["paths"] = len(ways)
        one.cells["through_cell"] = [_branch_item(hop, meta) for hop in way] or None
        one.cells["hops"] = [{"name": hop.name, "kind": hop.hit.kind if hop.hit else None, "item_id": hop.item_id}
                             for hop in way] or None
        # a map links what NG's relations do not, so a member is never one step away: never a child
        one.cells["depth"] = max(2, len(way) + 1)
    # what the walk down NG's relations reached and could not decide may be of the kind and not on the map
    left, walk_undecided = _walk_left({**walked, "hidden": 0} if parts is not None else walked, obj, kind)
    left += [f"on the map's paths, {_left_unsure(read, obj, kind)}"] if read.unsure else []
    left += [f"on the paths of {other.one['label']}, {_left_unsure(other, obj, kind)}"
             for other in [*agreeing[1:], *unsure] if other.unsure]
    if unread:
        left.append(f"{_listed_columns([one['label'] for one, _failed in unread])} could not be read")
    unlooked = " and ".join(_parts_unlooked(parts, obj))
    if unlooked:
        left.append(f"{unlooked} on the map")
    if len(found) > MAX_ROWS:
        left.append(f"of the {len(found)} it links, the first {MAX_ROWS} were kept")
        found = found[:MAX_ROWS]
    said = "; ".join(left)
    note = f"{said[:1].upper()}{said[1:]}, so these may not be all of them." if left else None
    complete = not left
    aside = ""
    if read.aside and parts is not None:
        one_aside = read.aside == 1
        aside = (f" {_objects_word(read.aside)} of kind {kind} {'is' if one_aside else 'are'} left out: the map links "
                 f"{'it' if one_aside else 'them'} only by way of {_aside_said(parts, read.aside_parts, obj)}.")
    # what another map left untyped may be of the kind as well
    undecided = (read.undecided + sum(other.undecided for other in [*agreeing[1:], *unsure]) + walk_undecided
                 + (hidden if parts is not None else 0))
    # said as NG's relations not linking these only when the walk read to its end and reached none of the kind
    walk_whole = not any(_whole_number(walked.get(key)) for key in WALK_LEFT)
    if parts is None:
        linked = f"links these to {obj.name}" + (" where NG's relations do not" if walk_whole else "")
    else:
        linked = (f"links these to what NG relates below {obj.name}"
                  + ("; NG's relations do not link them to it" if walk_whole else ""))
    available = _kinds_counted(one.hit.kind for one in found if one.hit)
    drawn = f"NG's {label} map links" if len(agreeing) == 1 else f"NG's maps {labels} each link"
    summary: dict[str, Any] = {
        "of": {"ref": obj.ref, "name": obj.name, "kind": obj.kind}, "direction": "children",
        **rows_are("object", f"objects of kind {kind} that {drawn} "
                             f"{'to' if parts is None else 'to what NG relates below'} {obj.name}; "
                             f"through names the part of {obj.name} on the way"
                             + ("" if len(agreeing) == 1 else f" on {label}")),
        "count": len(found), "kind_asked": kind, "map": {"type": read.one["type"], "label": label},
        "available_kinds": available,
        JUDGED: {"set_size": len(found) + read.others + read.aside + undecided, "passed": len(found),
                 "not_passed": read.others + read.aside, "undecided": undecided},
        SET_NOTE: (f"Read from NG's {label} map, which {linked}." if len(agreeing) == 1 else
                   f"Read from NG's maps {labels}, which link the same objects; each {linked}.")
                  + (f" {note}" if note else "") + aside,
    }
    if len(agreeing) > 1:
        summary["maps"] = [{"type": one.one["type"], "label": one.one["label"]} for one in agreeing]
    if read.aside:
        summary["set_aside"] = read.aside
    from_maps = (f"{label} links {'it' if parts is None else 'what NG relates below it'} to these, so they were read "
                 "from that map" if len(agreeing) == 1 else
                 f"{labels} each link {'it' if parts is None else 'what NG relates below it'} to these same objects, "
                 "so they were read without asking which map")
    whose = (f"the maps NG lists for kind {kind!r} (the paths read of those it draws for {obj.name} hold none)"
             if of_kind else f"the maps NG draws for {obj.name}")
    notes = [f"NG's relations were read first: {refused.message} Of {whose}, {from_maps}. "
             "Say them with a count over this result."]
    return _objects_answer(
        tctx, store, tool_name="relations", args=args, found=found, complete=complete, note=note, order=BY_NAME,
        subject=Subject(object_refs=[obj.ref]), shape="relations", columns=MEMBER_COLUMNS + THROUGH_COLUMNS,
        summary=summary, empty_key="relations", extras={"available_kinds": available}, notes=notes,
        coverage=Coverage(items_dropped=ItemsDropped(acl=hidden)) if hidden else None,
        origin_how="relation_of", origin_from=obj.ref, verified_by="relation", meta=meta, ng=None)


#: What the assistant is told beside the maps of an object: a question of use is not a map to pick.
USE_IS_RELATIONS = ("A question of what uses the object, or of what it uses, is no map to pick: its relations with "
                    "the kind asked answer it (children for what uses it, parents for what it uses).")
#: What the assistant is told when a map is asked for without saying which of the maps NG draws for the subject.
ASK_MAP_STEP = ("Ask which map is meant: compose_answer with a question (why other) whose options are the type values "
                "of detail.types as values; the composer labels each as NG does, from this refusal. When the "
                "sentence already names one of them by its label, call topology with that type instead. Read no "
                "map before the person picks. " + USE_IS_RELATIONS)


def _chain_of(row: dict[str, Any]) -> list[dict[str, Any]]:
    """One map row as a chain of hops, each column paired with its '<column> ID' companion."""
    hops = []
    for key, value in row.items():
        if key.endswith(" ID") or key == "item_id":
            continue
        name = _text(value)
        beside = row.get(f"{key} ID")
        item_id = beside.strip() if isinstance(beside, str) and beside.strip() else None
        if not name and item_id is None:
            continue
        hops.append({"column": key, "name": name, "item_id": item_id})
    return hops


def _row_ids(row: dict[str, Any]) -> set[str]:
    return {value for key, value in row.items()
            if (key.endswith(" ID") or key == "item_id") and isinstance(value, str) and value}


def _topology_subject(tctx: ToolCtx, store: RefStore, subject: dict[str, Any] | None,
                      notes: list[str]) -> tuple[list[ObjectRef], list[str], Subject]:
    """The objects a map is narrowed to: their refs (the ones this thread holds) and their ids."""
    ctx = tctx.call
    if not subject:
        return [], [], Subject()
    if "scope" in subject:
        raise Refusal("malformed_request", "topology takes an object, objects or a selection as its subject, or no "
                                           "subject for the whole map of the type; a scope of a kind does not "
                                           "narrow a map.")
    if "selection_ref" in subject:
        selection = store.get_selection(ctx, subject["selection_ref"])
        if not selection.complete:
            notes.append(f"{selection.ref} is not complete ({selection.note or 'its source read only part of it'}); "
                         "the map is narrowed to the objects it holds.")
        objs = []
        for item_id in selection.item_ids:
            held = store.object_refs_for_item(ctx, item_id)
            if held:
                objs.append(held[0])
        return objs, list(dict.fromkeys(selection.item_ids)), Subject(selection_ref=selection.ref)
    refs = [subject["object_ref"]] if "object_ref" in subject else list(dict.fromkeys(subject["object_refs"]))
    objs = [store.get_object_ref(ctx, ref) for ref in refs]
    return objs, list(dict.fromkeys(obj.item_id for obj in objs)), Subject(object_refs=[obj.ref for obj in objs])


def _map_rows(ng: NgClient, body: dict[str, Any], ids: list[str]) -> list[dict[str, Any]]:
    try:
        data = ng.post(TOPOLOGY_PATH, body)
    except NgError as exc:
        said = exc.body.lower()
        if exc.status == 404 and "topology type" in said:
            raise Refusal("unknown_scope_value", f"topology type {body['type']!r} is not a map type NG knows.",
                          detail={"status": 404, "type": body["type"]},
                          next_step="list_topology_types names the types of a class; a map it lists by its label "
                                    "is read with that class (class).") from exc
        if exc.status == 402:
            raise Refusal("no_access", "NG has no active API licence for this technology, so it does not draw this "
                                       "map.", detail={"status": 402, "path": exc.path}, for_person=True) from exc
        raise exc.refusal(asked_ids=ids) from exc
    return _dict_rows(data)


def _end_index(hops: list[dict[str, Any]], subject_ids: set[str]) -> int | None:
    """The last hop that isn't the subject itself, or None if the chain names only the subject."""
    for at in range(len(hops) - 1, -1, -1):
        if hops[at]["item_id"] and hops[at]["item_id"] not in subject_ids:
            return at
    for at in range(len(hops) - 1, -1, -1):
        if hops[at]["item_id"] is None and hops[at]["name"]:
            return at
    return None


def _map_types(ng: NgClient, class_: str, platform: str | None, kind: str | None = None) -> list[dict[str, str]]:
    """The maps NG lists for a class (and one platform of it, and one kind of that), each with NG's own label; a map
    NG draws once per object (a fabric) carries that object's id, which only the map's read is sent."""
    params: dict[str, Any] = {"class": class_}
    if platform:
        params["hw_type"] = platform
    if kind:
        params["subsystem"] = kind
    data = _read(ng, "GET", TOPOLOGY_TYPES_PATH, params, what="the map types of this class")
    types: list[dict[str, str]] = []
    for row in _dict_rows(data):
        key = _text(row.get("type"))
        if not key:
            continue
        one = {"type": key, "label": _text(row.get("label")) or key}
        one.update({field: _text(row.get(field)) for field in ("item_id", "hw_type") if _text(row.get(field))})
        types.append(one)
    return types


def _same_map(one: dict[str, str], other: dict[str, str]) -> bool:
    return one["type"] == other["type"] and one.get("item_id") == other.get("item_id")


def _subject_types(ng: NgClient, objs: list[ObjectRef]) -> list[dict[str, str]] | None:
    """Map types for the subject's classes/platforms; None if unknown or spanning too many grains."""
    grains = list(dict.fromkeys((obj.class_, obj.platform) for obj in objs if obj.class_))
    if not grains or len(grains) > MAX_TYPE_GRAINS:
        return None
    types: list[dict[str, str]] = []
    for class_, platform in grains:
        for one in _map_types(ng, class_, platform):
            if not any(_same_map(one, held) for held in types):
                types.append(one)
    return types


def _shared(one: dict[str, str], types: list[dict[str, str]]) -> bool:
    return sum(1 for other in types if other["type"] == one["type"]) > 1


def offered_types(rows: list[dict[str, str]], among: list[dict[str, str]] | None = None) -> list[dict[str, str]]:
    """The maps as the model reads and asks them: by NG's type key, or by NG's label where maps share a key."""
    among = rows if among is None else among
    return [{"type": one["label"] if _shared(one, among) else one["type"], "label": one["label"]} for one in rows]


def _named_by_tail(asked: str, one: dict[str, str]) -> bool:
    """True when the asked words end the map's label ('fab-a' of 'Fabric: fab-a')."""
    wanted, own = words_of(asked), words_of(one["label"])
    return bool(wanted) and len(wanted) < len(own) and own[-len(wanted):] == wanted


def _asked_rows(asked: str, types: list[dict[str, str]], sentence: str | None = None) -> list[dict[str, str]]:
    """The listed maps the asked value names: its key (maps sharing it narrowed to the one whose label the sentence
    says), else a label, else the end of a label among maps sharing a key; more than one row is not told apart."""
    keyed = [one for one in types if one["type"] == asked]
    if len(keyed) > 1:
        said = [one for one in keyed if sentence is not None and says(sentence, one["label"])]
        return said if len(said) == 1 else keyed
    if keyed:
        return keyed
    labelled = [one for one in types if _same_name(one["label"], asked)]
    if labelled:
        return labelled
    return [one for one in types if _shared(one, types) and _named_by_tail(asked, one)]


def map_pages(obj: ObjectRef | None = None, *, class_: str | None = None,
              platform: str | None = None) -> list[dict[str, str]]:
    """NG's own topology pages for this object and/or its platform, only when its menu actually links one."""
    pages: list[dict[str, str]] = []
    if obj is not None:
        class_, platform = obj.class_, obj.platform
        own = OBJECT_MAP_PAGES.get((obj.platform, obj.kind))
        link = page_path(obj.class_, obj.platform, own[0], obj.item_id) if own is not None else None
        if link:
            pages.append({"whose": "object", "label": f"Topology of {obj.name}", "link": link})
    link = page_path(class_, platform, "topology") if platform in PLATFORM_MAP_PAGES else None
    if link:
        pages.append({"whose": "platform", "label": f"Topology of {platform}", "link": link})
    return pages


def page_not_linked(platform: str | None) -> str | None:
    """Message for a platform whose topology page exists but isn't linked here; None otherwise."""
    if platform and platform in MAP_PAGES_NOT_LINKED:
        return PAGE_NOT_LINKED_SAYS.format(platform=platform)
    return None


def _who(objs: list[ObjectRef], subject: Subject) -> str:
    """The subject of a map in words: its objects by name, or the set it was read for."""
    names = list(dict.fromkeys(obj.name for obj in objs))
    if subject.selection_ref and not names:
        return "the objects of the set asked about"
    if not names:
        return "the objects asked about"
    if len(names) <= 3:
        return names[0] if len(names) == 1 else ", ".join(names[:-1]) + " and " + names[-1]
    return f"{', '.join(names[:3])} and {len(names) - 3} more"


def type_said(sentence: str | None, one: dict[str, str]) -> bool:
    """True if the sentence names this type by label or key; no sentence means it was picked, so it stands."""
    if sentence is None:
        return True
    return says(sentence, one["label"]) or says(sentence, one["type"])


def _chosen_type(asked: str, types: list[dict[str, str]], who: str, pages: list[dict[str, str]],
                 notes: list[str], sentence: str | None = None) -> dict[str, str]:
    """The map type to draw: the one asked for, or NG's only listed type; ambiguous or unlisted is refused."""
    listed = ", ".join(one["label"] for one in types)
    detail = {"types": offered_types(types), "pages": pages}
    if not types:
        raise Refusal("unsupported", f"NG draws no topology map for {who}: it lists no map type for its class and "
                                     "platform.", detail=detail)
    if asked:
        rows = _asked_rows(asked, types, sentence)
        if not rows:
            raise Refusal("unknown_scope_value", f"NG draws no map of that type for {who}; the maps it draws for it "
                                                 f"are: {listed}.", detail={**detail, "asked": asked},
                          next_step=ASK_MAP_STEP if len(types) > 1 else
                          f"Call topology again with type {detail['types'][0]['type']!r}, the only map NG draws for "
                          "it.")
        if len(rows) > 1:
            # one key, one map per object (a fabric): which one is the person's choice, asked by NG's labels
            raise Refusal("ambiguous_subject", f"NG draws {len(rows)} maps of that type for {who} "
                                               f"({', '.join(one['label'] for one in rows)}), and the question does "
                                               "not say which one is meant.",
                          detail={"types": offered_types(rows, types), "pages": pages, "asked": asked,
                                  "why": "type_shared"}, next_step=ASK_MAP_STEP)
        chosen = rows[0]
        if len(types) > 1 and not type_said(sentence, chosen):
            raise Refusal("ambiguous_subject", f"NG draws {len(types)} maps for {who} ({listed}), and the question "
                                               "does not say which one is meant.",
                          detail={**detail, "asked": asked, "why": "type_not_said"}, next_step=ASK_MAP_STEP)
        return chosen
    if len(types) == 1:
        notes.append(f"NG draws one map for {who}, {types[0]['label']}; that map is the one read.")
        return types[0]
    raise Refusal("ambiguous_subject", f"NG draws {len(types)} maps for {who} ({listed}), and the question does not "
                                       "say which one is meant.", detail=detail, next_step=ASK_MAP_STEP)


def _own_map(ng: NgClient, objs: list[ObjectRef], ids: list[str], asked: str, refused: Refusal, who: str,
             pages: list[dict[str, str]], notes: list[str]) -> dict[str, str]:
    """The platform's maps left the choice open for one object: the map NG lists for its own kind, when it lists one,
    is drawn; several are asked by their labels; any other refusal stands."""
    why = (refused.detail or {}).get("why") if isinstance(refused.detail, dict) else None
    if refused.code != "ambiguous_subject" or why == "type_shared" or len(objs) != 1 or len(ids) != 1:
        raise refused
    obj = objs[0]
    if not (obj.class_ and obj.kind):
        raise refused
    try:
        own = _map_types(ng, obj.class_, obj.platform, obj.kind)
    except (NgError, Refusal):
        raise refused from None
    if asked and not _asked_rows(asked, own):
        raise refused
    if len(own) == 1:
        notes.append(f"NG draws one map for {who}, {own[0]['label']}; that map is the one read.")
        return own[0]
    if len(own) > 1:
        raise Refusal("ambiguous_subject", f"NG draws {len(own)} maps for {who} "
                                           f"({', '.join(one['label'] for one in own)}), and the question does not "
                                           "say which one is meant.",
                      detail={"types": offered_types(own), "pages": pages, **({"asked": asked} if asked else {}),
                              **({"why": why} if why else {})}, next_step=ASK_MAP_STEP)
    raise refused


@dataclass
class _Named:
    """Results of checking a map's ids against NG: confirmed rows, plus per-column counts of not-objects/unconfirmed/unchecked."""

    rows: dict[str, dict[str, Any]]
    not_objects: dict[str, int] = field(default_factory=dict)
    not_confirmed: dict[str, int] = field(default_factory=dict)
    not_checked: dict[str, int] = field(default_factory=dict)
    #: the ids counted as not confirmed or not checked
    unsure: set[str] = field(default_factory=set)

    @staticmethod
    def _add(where: dict[str, int], column: str, count: int) -> None:
        if count:
            where[column] = where.get(column, 0) + count


#: The most calls one map may make to ask NG which of its ids are objects (every batch and every half counted).
MAX_ACCESS_LOOKUPS = 64


def _no_items_found(exc: NgError) -> bool:
    return exc.status == 404 or (exc.status == 400 and "no items found" in exc.body.lower())


def _ask_column(ng: NgClient, column: str, ids: list[str], named: _Named, budget: list[int]) -> None:
    """NG answers a batch only whole (all-or-refused), so a 403'd batch is halved and retried until each id's status
    is known individually. Past the call budget, remaining ids are just left unchecked, not dropped."""
    stack = [ids[start:start + MAX_END_OBJECTS] for start in range(0, len(ids), MAX_END_OBJECTS)][::-1]
    while stack:
        batch = stack.pop()
        if budget[0] <= 0:
            named._add(named.not_checked, column, len(batch))
            named.unsure.update(batch)
            continue
        budget[0] -= 1
        try:
            data = ng.post(ACCESS_PATH, {"uuids": batch, "typed": True, "properties": []})
        except NgError as exc:
            if _no_items_found(exc):
                named._add(named.not_objects, column, len(batch))
            elif exc.status == 403 and len(batch) > 1:
                half = len(batch) // 2
                stack += [batch[half:], batch[:half]]
            elif exc.status == 403:
                named._add(named.not_confirmed, column, 1)
                named.unsure.update(batch)
            else:
                named._add(named.not_checked, column, len(batch))
                named.unsure.update(batch)
            continue
        typed = {_text(row.get("item_id")): row for row in _dict_rows(data) if _text(row.get("item_id"))}
        named.rows.update({one: typed[one] for one in batch if one in typed})
        named._add(named.not_objects, column, sum(1 for one in batch if one not in typed))


def _named_objects(ng: NgClient, chains: list[list[dict[str, Any]]], columns: list[str],
                   held: dict[str, Any]) -> _Named:
    """Check which map ids are objects the caller may see, column by column; ids already held aren't re-asked."""
    by_column: dict[str, dict[str, None]] = {column: {} for column in columns}
    for hops in chains:
        for hop in hops:
            if hop["item_id"] and hop["item_id"] not in held:
                by_column[hop["column"]].setdefault(hop["item_id"], None)
    named = _Named(rows={})
    budget = [MAX_ACCESS_LOOKUPS]
    for column, found in by_column.items():
        if found:
            _ask_column(ng, column, list(found), named, budget)
    return named


def _cells_said(counted: dict[str, int]) -> str:
    parts = [f"{count} of {column}" for column, count in counted.items()]
    return parts[0] if len(parts) == 1 else ", ".join(parts[:-1]) + " and " + parts[-1]


def cells_not_verified(named: _Named) -> str | None:
    """A sentence about the map's cells NG never confirmed as objects (shown unlinked); None if there are none."""
    unsure = dict(named.not_confirmed)
    for column, count in named.not_checked.items():
        unsure[column] = unsure.get(column, 0) + count
    if not unsure:
        return None
    total = sum(unsure.values())
    cells = "cell" if total == 1 else "cells"
    return (f"{total} {cells} of this map {'is' if total == 1 else 'are'} shown without a link: NG did not confirm "
            f"{'it' if total == 1 else 'them'} as {'an object' if total == 1 else 'objects'} you may see.")


def _listed_columns(columns: list[str]) -> str:
    return columns[0] if len(columns) == 1 else ", ".join(columns[:-1]) + " and " + columns[-1]


#: What the assistant is told when the maps of a set's objects link them to different objects of the kind asked.
SET_MAP_STEP = ("Ask which map is meant: compose_answer with a question (why other) whose options are the type values "
                "of detail.types; after the pick, send this call again as it stands.")


@dataclass
class MapLinks:
    """What NG's maps link to each of several objects: the objects of the kind per object id, and the maps read."""

    members: dict[str, dict[str, _Found]] = field(default_factory=dict)
    maps: list[dict[str, str]] = field(default_factory=list)
    #: ids on the paths naming the objects that NG did not type or confirm, on any map read
    undecided: int = 0
    unread: list[str] = field(default_factory=list)
    #: the objects whose paths hold such ids, or rows past the read limit, so what they link is not known whole
    unsure: set[str] = field(default_factory=set)
    #: the labels of the maps read whole or in part
    read: list[str] = field(default_factory=list)
    #: NG gave no list of the maps, so none was read
    types_not_read: bool = False
    #: the refusal code of NG's first failure on the list of maps or on a map
    failed: str | None = None


def links_on_maps(ng: NgClient, grain: tuple[str, str], ids: set[str], kind: str, platform: str | None,
                  sentence: str | None) -> MapLinks | None:
    """What each object's maps link it to of a kind, each map read once; maps linking different ones are asked."""
    try:
        types = _map_types(ng, *grain)
    except Refusal as refused:
        return MapLinks(types_not_read=True, failed=refused.code)
    except NgError:
        return MapLinks(types_not_read=True, failed="ng_error")
    if not types:
        return None
    objs = dict.fromkeys(ids)
    reads: list[tuple[dict[str, str], dict[str, dict[str, _Found]], int]] = []
    unread = [one["label"] for one in types[MAX_MEMBER_MAPS:]]
    unsure: set[str] = set()
    failed: str | None = None
    for one in types[:MAX_MEMBER_MAPS]:
        body: dict[str, Any] = {"type": one["type"], "format": "json", "includeItemIds": True}
        if one.get("item_id"):
            body["item_id"] = one["item_id"]
        try:
            rows = _map_rows(ng, body, [])
        except Refusal as refused:
            unread.append(one["label"])
            failed = failed or refused.code
            continue
        chains = [hops for hops in (_chain_of(row) for row in rows if _row_ids(row) & objs.keys()) if hops]
        named = _named_objects(ng, chains[:MAX_ROWS], list(dict.fromkeys(
            hop["column"] for hops in chains[:MAX_ROWS] for hop in hops)), objs)
        members: dict[str, dict[str, _Found]] = {}
        for at, hops in enumerate(chains):
            owners = [hop["item_id"] for hop in hops if hop["item_id"] in objs]
            if at >= MAX_ROWS or any(hop["item_id"] in named.unsure for hop in hops):
                unsure.update(owners)
            if at >= MAX_ROWS:
                continue
            typed = [_found_of(named.rows[hop["item_id"]]) for hop in hops if hop["item_id"] in named.rows]
            linked = [found for found in typed if found is not None and found.hit is not None
                      and found.hit.kind == kind and (not platform or found.hit.platform == platform)
                      and found.item_id not in objs]
            for owner in owners:
                for found in linked:
                    members.setdefault(owner, {}).setdefault(found.item_id, found)
        undecided = (sum(named.not_checked.values()) + sum(named.not_confirmed.values())
                     + max(0, len(chains) - MAX_ROWS))
        reads.append((one, members, undecided))
    holding = [read for read in reads if read[1]]
    if len(holding) > 1:
        said = [read for read in holding if type_said(sentence, read[0])] if sentence is not None else []
        holding = said if len(said) == 1 else holding
    answers = {tuple(sorted((owner, frozenset(found)) for owner, found in read[1].items())) for read in holding}
    if len(answers) > 1:
        labels = _listed_columns([read[0]["label"] for read in holding])
        raise Refusal("ambiguous_subject", f"NG draws {len(holding)} maps that link these objects to objects of kind "
                                           f"{kind!r} ({labels}), they link different ones, and the question does "
                                           "not say which map is meant.",
                      detail={"types": offered_types([read[0] for read in holding], types), "kind": kind,
                              "why": "kind_on_several_maps"}, next_step=SET_MAP_STEP)
    found = MapLinks(undecided=sum(read[2] for read in reads), unread=unread, unsure=unsure,
                     read=[read[0]["label"] for read in reads], failed=failed)
    if holding:
        found.members, found.maps = holding[0][1], [read[0] for read in holding]
    return found


def _empty_map(ng: NgClient, body: dict[str, Any], label: str | None, who: str, whole: list[dict[str, Any]] | None
               ) -> tuple[EmptyMeaning, int]:
    """Reads the whole map once (if not already) to tell 'NG draws nothing' apart from 'nothing names the subject'."""
    if whole is None:
        whole = _map_rows(ng, {key: value for key, value in body.items() if key != "row_item_id"}, [])
    the_map = f"the {label} map" if label else "this map"
    if not whole:
        statement = f"NG draws no path of {the_map} for any object in this installation now, so none names {who}."
    else:
        paths = "path" if len(whole) == 1 else "paths"
        statement = f"None of the {len(whole)} {paths} of {the_map} names {who}."
    return EmptyMeaning(statement=statement, does_not_mean=["not connected", "no dependencies"]), len(whole)


@tool("topology")
def topology(tctx: ToolCtx, store: RefStore, ng: NgClient, args: dict[str, Any]) -> ToolAnswer:
    ctx = tctx.call
    asked = _text(args["type"])
    require = bool(args.get("require_connection") or False)
    notes: list[str] = []
    objs, ids, subject = _topology_subject(tctx, store, args.get("subject"), notes)
    if args.get("subject") and not ids:
        raise Refusal("malformed_request", "The subject holds no object to narrow the map to.")
    who = _who(objs, subject)
    pages = map_pages(objs[0]) if len(objs) == 1 else []
    types = _subject_types(ng, objs) if objs else None
    class_ = _key_word(args.get("class"))
    if types is None and not objs and class_:
        # without a subject, the class's own maps tell apart a map NG draws once per object
        meta = ng_metadata(tctx, ng)
        check_class(meta, class_)
        who = f"the {(meta.classes.get(class_) or {}).get('label') or class_} class"
        types = _map_types(ng, class_, None)
    label: str | None = None
    map_item: str | None = None
    if types is not None:
        try:
            chosen = _chosen_type(asked, types, who, pages, notes, tctx.sentence)
        except Refusal as refused:
            chosen = _own_map(ng, objs, ids, asked, refused, who, pages, notes)
        kind_of_map, label, map_item = chosen["type"], chosen["label"], chosen.get("item_id")
    elif asked:
        kind_of_map = asked
    else:
        raise Refusal("malformed_request", "type is required: a map type from list_topology_types.")
    body: dict[str, Any] = {"type": kind_of_map, "format": "json", "includeItemIds": True}
    if map_item:
        # the map's own object (a fabric); NG narrows its rows to the subject with row_item_id as before
        body["item_id"] = map_item
    if require:
        body["requireConnection"] = True
    whole: list[dict[str, Any]] | None = None
    if len(ids) == 1:
        # NG keeps only the rows that name this object by id in one of their columns
        rows = _map_rows(ng, {**body, "row_item_id": ids[0]}, ids)
    else:
        rows = whole = _map_rows(ng, body, [])
        if ids:
            wanted = set(ids)
            rows = [row for row in rows if _row_ids(row) & wanted]
    complete = len(rows) <= MAX_ROWS
    note = None if complete else f"NG returned {len(rows)} paths; the first {MAX_ROWS} were kept."
    rows = rows[:MAX_ROWS]

    held: dict[str, ObjectRef] = {}
    for obj in store.list_object_refs(ctx):
        held[obj.item_id] = obj  # the newest ref of an item wins
    subject_ids = set(ids)
    chains = [hops for hops in (_chain_of(row) for row in rows) if hops]
    columns: list[str] = []
    for hops in chains:
        for hop in hops:
            if hop["column"] not in columns:
                columns.append(hop["column"])
    selected_column = args.get("select_column")
    if selected_column is not None and selected_column not in columns:
        raise Refusal("malformed_request", "select_column must be a column this map actually contains.",
                      detail={"columns": columns})
    # A cached ref is not fresh evidence that a newly selected object remains visible.
    if selected_column is not None:
        selecting = {hop["item_id"] for hops in chains for hop in hops if hop["column"] == selected_column}
        held = {key: value for key, value in held.items() if key not in selecting}
    verification_order = ([selected_column] + [column for column in columns if column != selected_column]
                          if selected_column is not None else columns)
    named = _named_objects(ng, chains, verification_order, held)

    # the far ends that are objects become a selection of exact objects, as the objects of a listing do
    end_at = [_end_index(hops, subject_ids) for hops in chains]
    end_ids = list(dict.fromkeys(hops[at]["item_id"] for hops, at in zip(chains, end_at)
                                 if at is not None and hops[at]["item_id"]))
    missing_cells = 0
    if selected_column is not None:
        selected_hops = [hop for hops in chains for hop in hops if hop["column"] == selected_column]
        end_ids = list(dict.fromkeys(hop["item_id"] for hop in selected_hops if hop["item_id"]))
        missing_cells = sum(not any(hop["column"] == selected_column and hop["item_id"] for hop in hops)
                            for hops in chains)
    found: list[_Found] = []
    for item_id in end_ids:
        if item_id in held:
            obj = held[item_id]
            found.append(_Found(item_id=item_id, name=obj.name, hit=Hit(item_id=item_id, name=obj.name,
                                                                         platform=obj.platform, kind=obj.kind,
                                                                         class_=obj.class_)))
        elif item_id in named.rows:
            one = _found_of(named.rows[item_id])
            if one is not None:
                found.append(one)
    kept = None
    object_refs: list[Any] = []
    if found:
        origin_from = objs[0].ref if len(objs) == 1 else None
        left_out = len(end_ids) - len(found) + missing_cells
        # the chains stay the result of this call, so the selection keeps no rows of its own
        kept = _keep_object_set(
            tctx, store, tool_name="topology", args=args, found=found, complete=complete and not left_out,
            note=note if not left_out else "Some selected cells of the paths are not confirmed NG objects (page notes).",
            order=NG_ORDER, subject=subject, shape="rows", columns=OBJECT_COLUMNS, summary={}, empty_key=None,
            coverage=None, origin_how="relation_of" if origin_from else "listed", origin_from=origin_from,
            verified_by="relation", meta=None, ng=ng, keep_rows=False)
        held.update(kept.refs)
        object_refs = kept.summaries

    def kind_of(item_id: str | None) -> str | None:
        if not item_id:
            return None
        if item_id in held:
            return held[item_id].kind
        typed = named.rows.get(item_id)
        return _text(typed.get("subsystem")) or None if typed else None

    def cell(hop: dict[str, Any]) -> dict[str, Any]:
        """A table cell: name, plus item_id only if confirmed as a visible object, else a bare node_id."""
        out: dict[str, Any] = {"text": hop["name"]}
        item_id = hop["item_id"]
        if item_id and len(item_id) <= 128 and (item_id in held or item_id in named.rows):
            out["item_id"] = item_id
            if item_id in held:
                out["object_ref"] = held[item_id].ref
        elif item_id:
            out["node_id"] = item_id
        return out

    def model_hop(hop: dict[str, Any]) -> dict[str, Any]:
        out: dict[str, Any] = {"column": hop["column"], "name": hop["name"]}
        if hop["item_id"] in held:
            out["object_ref"] = held[hop["item_id"]].ref
        kind = kind_of(hop["item_id"])
        if kind:
            out["kind"] = kind
        return out

    level_of = {column: LEVEL_KEY.format(at + 1) for at, column in enumerate(columns)}
    stored_rows = []
    model_rows = []
    for number, hops in enumerate(chains, start=1):
        stored = {"chain": number}
        stored.update({level_of[hop["column"]]: cell(hop) for hop in hops})
        stored_rows.append(stored)
        model_rows.append({"chain": number, "hops": [model_hop(hop) for hop in hops]})
    table_columns = [Column(key=level_of[column], label=column, kind="text") for column in columns]

    if named.not_objects:
        notes.append(f"NG does not name the ids of {_listed_columns(list(named.not_objects))} as objects (a label "
                     "such as 'Unknown volume', or an address); those cells are shown as the map names them.")
    if named.not_confirmed:
        notes.append(f"NG did not confirm some ids of {_listed_columns(list(named.not_confirmed))} as objects the "
                     "caller may see (it refuses unknown and hidden ids alike); those cells are shown as the map "
                     "names them, and the answer says so.")
    if named.not_checked:
        notes.append(f"Whether some ids of {_listed_columns(list(named.not_checked))} are objects was not checked "
                     "(NG did not answer, or the map had more ids than one answer asks about); those cells are "
                     "shown as the map names them, and the answer says so.")
    summary: dict[str, Any] = {"type": kind_of_map, "label": label, "chains": len(chains), "count": len(chains),
                               "columns": columns, "reads": TOPOLOGY_SAYS, "require_connection": require,
                               "order": "in the order NG's map listed them", "pages": pages,
                               # a stored row keeps each level under its place; this says which level each place is
                               "levels": {level_of[column]: column for column in columns}}
    if objs:
        summary["of"] = [{"ref": obj.ref, "name": obj.name} for obj in objs[:10]]
    if selected_column is not None:
        summary["selected_objects"] = {"column": selected_column, "count": len(found),
                                       "complete": complete and len(found) == len(end_ids) and not missing_cells,
                                       "unverified": len(end_ids) - len(found) + missing_cells}
        notes.append(f"The selection contains {len(found)} verified objects from {selected_column}, "
                     "deduplicated across all kept paths; the table still counts paths, not objects.")
    if named.not_objects:
        summary["cells_not_objects"] = list(named.not_objects)
    if named.not_confirmed:
        summary["cells_not_confirmed"] = dict(named.not_confirmed)
    if named.not_checked:
        summary["cells_not_checked"] = dict(named.not_checked)
    unsure = cells_not_verified(named)
    if unsure:
        summary[CELLS_NOT_VERIFIED] = unsure
    empty = None
    if not chains:
        if ids:
            empty, whole_count = _empty_map(ng, body, label, who, whole)
            summary["whole_map_paths"] = whole_count
        else:
            empty = empty_meaning("topology")
            notes.append("The map of this type holds no path in this installation now.")
        if require:
            notes.append("With require_connection only complete paths are returned.")
    unlinked = page_not_linked(objs[0].platform) if len(objs) == 1 else None
    if unlinked:
        summary["page_not_linked"] = unlinked
    if pages:
        notes.append((f"NG has its own page for the maps of {who} (summary.pages)" if pages[0]["whose"] == "object"
                      else f"NG has no topology page of its own for {who}; its platform has one (summary.pages)")
                     + "; the link is kept with this result, from NG's own menu.")
    result_ref = store.allocate_ref(ctx, "r")
    now = tctx.now_ms()
    store.put_result(ctx, Result(
        ref=result_ref, tool="topology", recipe=_recipe(tctx, "topology", args), subject=subject, shape="relations",
        columns=table_columns, row_count=len(stored_rows), summary=summary, empty=empty, complete=complete,
        freshness=Freshness(read_at=now), data=pending_data(now), created_at=now), stored_rows)
    # the stored result keeps the links for the composer; the model reads which pages there are, never an id
    told = {**summary, "pages": [{"whose": one["whose"], "label": one["label"]} for one in pages]}
    answer = ToolAnswer(tool="topology",
                        refs_out=RefsOut(object_refs=object_refs,
                                         selection_ref=kept.selection_ref if kept else None, result_ref=result_ref),
                        summary=told, empty=empty, extras={"chains": len(chains)}, notes=notes)
    return paged(answer, model_rows, page_size=DEFAULT_PAGE_SIZE, complete=complete, note=note,
                 order="in the order NG's map listed them")


@tool("list_topology_types")
def list_topology_types(tctx: ToolCtx, store: RefStore, ng: NgClient, args: dict[str, Any]) -> ToolAnswer:
    meta = ng_metadata(tctx, ng)
    class_ = _key_word(args["class"])
    if not class_:
        raise Refusal("malformed_request", "class is required: a class NG lists (platforms names them).")
    platform = _key_word(args.get("platform"))
    check_scope_words(tctx, meta, class_, [platform] if platform else [], single=True, ng=ng)
    if platform:
        if meta.class_of(platform) != class_:
            raise Refusal("unknown_scope_value", f"platform {platform!r} belongs to class "
                                                 f"{meta.class_of(platform)!r}, not {class_!r}.",
                          detail={"platform": platform, "class": meta.class_of(platform)})
    obj = store.get_object_ref(tctx.call, args["object_ref"]) if args.get("object_ref") else None
    if obj is not None and (obj.class_ not in (None, class_) or (platform and obj.platform != platform)):
        raise Refusal("malformed_request", f"{obj.name} is of class {obj.class_!r} and platform {obj.platform!r}; "
                                           "the map types are listed for the object's own class and platform.",
                      detail={"object_ref": obj.ref, "class": obj.class_, "platform": obj.platform})
    types = offered_types(_map_types(ng, class_, platform or None))
    # the object's own page, when NG's menu links one, then its platform's - never the platform's page for the object
    pages = map_pages(obj) if obj is not None else map_pages(class_=class_, platform=platform or None)
    summary: dict[str, Any] = {"class": class_, "platform": platform or None, "count": len(types), "pages": pages}
    if obj is not None:
        summary["of"] = [{"ref": obj.ref, "name": obj.name}]
    unlinked = page_not_linked(obj.platform if obj is not None else platform or None)
    if unlinked:
        summary["page_not_linked"] = unlinked
    notes = []
    if len(types) > 1:
        notes.append("When the question names none of these maps, which one is meant is asked (a question whose "
                     "options are these type values); with one named by its label, that one is read.")
    elif len(types) == 1:
        notes.append("NG lists one map type here; it is read without asking.")
    if obj is not None and types:
        notes.append(USE_IS_RELATIONS)
    subject = (Subject(object_refs=[obj.ref]) if obj is not None
               else Subject(scope={"class": class_, "platform": platform or None}))
    return _rows_answer(tctx, store, tool_name="list_topology_types", args=args, rows=types, columns=TYPE_COLUMNS,
                        summary=summary, extras={"types": types, "pages": pages}, empty_key="list_topology_types",
                        order=NG_ORDER, subject=subject, notes=notes)


def _group_card(row: dict[str, Any]) -> dict[str, Any]:
    return {"custom_group_id": _text(row.get("custom_group_id")), "name": _text(row.get("label")),
            "class": row.get("class"), "platform": row.get("hw_type"), "kind": row.get("subsystem"),
            "shared": row.get("shared") is True}


#: What the platform cell of a group NG keeps for a whole class says.
WHOLE_CLASS = "All platforms"


def _labelled_groups(tctx: ToolCtx, ng: NgClient, cards: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Each group with NG's labels of its class, platform and kind beside the keys, so no cell shows a key."""
    try:
        meta = ng_metadata(tctx, ng)
    except (NgError, Refusal):
        return cards
    kinds: dict[tuple[str, str, str], str | None] = {}
    out = []
    for card in cards:
        class_, platform, kind = (_key_word(card.get(key)) for key in ("class", "platform", "kind"))
        labels = {"class_label": meta.class_label(class_) if class_ else None,
                  "platform_label": meta.platform_label(platform) if platform else None,
                  "kind_label": _group_kind_label(meta, class_, platform, kind, kinds) if kind else None}
        extra: dict[str, Any] = {key: value for key, value in labels.items() if value}
        if class_ and not platform:
            extra["platform_cell"] = {"text": WHOLE_CLASS}
        out.append({**card, **extra})
    return out


def _group_kind_label(meta: NgMetadata, class_: str, platform: str, kind: str,
                      held: dict[tuple[str, str, str], str | None]) -> str | None:
    """NG's label of a group's kind: on its platform, or for a whole class on the first of its platforms that has
    the kind (at most MAX_TYPE_GRAINS read)."""
    key = (class_, platform, kind)
    if key not in held:
        platforms = [platform] if platform else [one for one, info in sorted(meta.platforms.items())
                                                 if info.class_ == class_][:MAX_TYPE_GRAINS]
        held[key] = None
        for one in platforms:
            try:
                rows = meta.kinds_of(one)
            except (NgError, Refusal):
                continue
            label = next((row["label"] for row in rows if row["kind"] == kind and row["label"] != kind), None)
            if label:
                held[key] = label
                break
    return held[key]


def _groups(ng: NgClient, params: dict[str, Any] | None = None) -> list[dict[str, Any]]:
    data = _read(ng, "GET", GROUPS_PATH, params, what="custom groups")
    return [_group_card(row) for row in _dict_rows(data) if _text(row.get("custom_group_id"))]


#: What custom groups can be narrowed to: the class, platform and kind NG says each group is for.
GROUP_SCOPE_KEYS = ("class", "platform", "kind")
#: The most things the groups left out are said to be for.
GROUPS_FOR_SAID = 8


def _group_verdict(card: dict[str, Any], scope: dict[str, str], meta: NgMetadata) -> bool:
    """A group is for the asked class, platform and kind; one NG keeps for a whole class is for every platform of
    that class."""
    for key, value in scope.items():
        own = _key_word(card.get(key))
        if own == value:
            continue
        if key == "platform" and not own and _key_word(card.get("class")) == (meta.class_of(value) or ""):
            continue
        if key == "kind" and not own:
            continue
        return False
    return True


def _group_for(card: dict[str, Any], meta: NgMetadata) -> str:
    platform, class_ = _key_word(card.get("platform")), _key_word(card.get("class"))
    if platform:
        return meta.platform_label(platform) or platform
    return meta.class_label(class_) or class_ or "no class"


def _scope_said(scope: dict[str, str], meta: NgMetadata) -> list[tuple[str, str]]:
    """Each asked key with NG's label of its value."""
    said = {"class": lambda key: meta.class_label(key) or key, "platform": lambda key: meta.platform_label(key) or key,
            "kind": lambda key: key}
    return [(key, said[key](value)) for key, value in scope.items()]


def _groups_for_scope(tctx: ToolCtx, store: RefStore, ng: NgClient, args: dict[str, Any],
                      cards: list[dict[str, Any]], scope: dict[str, str], wanted: str,
                      notes: list[str]) -> ToolAnswer:
    """The groups for a class, platform or kind; when none is, what the groups there are are for is said."""
    meta = ng_metadata(tctx, ng)
    check_scope_words(tctx, meta, scope.get("class", ""), [scope["platform"]] if "platform" in scope else [],
                      single=True, ng=ng)
    kept = [card for card in cards if _group_verdict(card, scope, meta)]
    others = [card for card in cards if card not in kept]
    labels = _scope_said(scope, meta)
    by = "; ".join(f"{key} is {label}" for key, label in labels)
    narrowed = Narrowed(by=by, asked=len(cards), outside=len(others))
    summary: dict[str, Any] = {
        "count": len(kept), "name_asked": wanted or None,
        JUDGED: {"set_size": len(cards), "passed": len(kept), "not_passed": len(others), "undecided": 0},
        "filters_applied": [{"axis": None, "key": key, "op": "eq", "value": value, "unit": None, "source": "user"}
                            for key, value in scope.items()]}
    whole = [card for card in kept if not _key_word(card.get("platform")) and "platform" in scope]
    if whole:
        notes.append(f"{len(whole)} of them NG keeps for a whole class, so they are for every platform of it.")
    empty = None
    if not kept:
        words = " and ".join(label if key == "platform" else f"the {key} {label}" for key, label in labels)
        said = f"No custom group visible to you is for {words}."
        empty = EmptyMeaning(statement=said, does_not_mean=["no custom groups exist"])
        fors = sorted({_group_for(card, meta) for card in others})
        if fors:
            listed = ", ".join(fors[:GROUPS_FOR_SAID]) + (" and more" if len(fors) > GROUPS_FOR_SAID else "")
            summary[SET_NOTE] = (f"The {len(others)} custom group{'s' if len(others) != 1 else ''} visible to you "
                                 f"{'are' if len(others) != 1 else 'is'} for {listed}.")
    return _rows_answer(tctx, store, tool_name="custom_groups", args=args, rows=kept, columns=GROUP_COLUMNS,
                        summary=summary, extras={"group": None}, empty_key="custom_groups", order=BY_NAME,
                        notes=notes, stored={"rows": kept, "not_passed": others}, narrowed=narrowed, empty=empty)


@tool("custom_groups")
def custom_groups(tctx: ToolCtx, store: RefStore, ng: NgClient, args: dict[str, Any]) -> ToolAnswer:
    op = args["op"]
    wanted = _text(args.get("group"))
    if op == "list":
        notes: list[str] = []
        cards = _labelled_groups(tctx, ng, _named_rows(_groups(ng), wanted, notes))
        scope = {key: _key_word(args.get(key)) for key in GROUP_SCOPE_KEYS if _key_word(args.get(key))}
        if scope:
            return _groups_for_scope(tctx, store, ng, args, cards, scope, wanted, notes)
        summary: dict[str, Any] = {"count": len(cards), "name_asked": wanted or None}
        return _rows_answer(tctx, store, tool_name="custom_groups", args=args, rows=cards, columns=GROUP_COLUMNS,
                            summary=summary, extras={"group": None}, empty_key="custom_groups", order=BY_NAME,
                            notes=notes)
    if not wanted:
        raise Refusal("malformed_request", f"op {op} names the group: its name or its id from op list.")
    card = _pick_named(_groups(ng), wanted, id_key="custom_group_id", what="custom group",
                       listing="custom_groups with op list", card=lambda row: row,
                       label_cards=lambda cards: _labelled_groups(tctx, ng, cards))
    group_path = f"{GROUPS_PATH}/{_quote(card['custom_group_id'])}"
    about = {"custom_group": {"id": card["custom_group_id"], "name": card["name"]}}

    if op == "detail":
        # the group itself is the one row: what an existence claim names, with its rules beside it
        definition = _read(ng, "GET", group_path, what=f"the custom group {card['name']!r}")
        blocks = definition.get("groups") if isinstance(definition, dict) else None
        rules = [block for block in blocks or [] if isinstance(block, dict)]
        row = {**card, "rule_blocks": len(rules), "rules": rules}
        summary = {"group": {"custom_group_id": card["custom_group_id"], "name": card["name"]},
                   "rule_blocks": len(rules)}
        return _rows_answer(tctx, store, tool_name="custom_groups", args=args, rows=[row],
                            columns=GROUP_DETAIL_COLUMNS, summary=summary, extras={"group": card}, empty_key=None,
                            order=None, stored={"rows": [row], "definition": definition},
                            subject=Subject(scope=about))

    members = _read(ng, "GET", f"{group_path}/items", what=f"the members of {card['name']!r}")
    listed = _with_parents(ng, [row for row in _dict_rows(members) if not bookkeeping_row(row)])
    found = _unique_found(one for one in (_found_of(row) for row in listed) if one is not None)
    complete = len(found) <= MAX_ROWS
    note = None if complete else f"NG returned {len(found)} members; the first {MAX_ROWS} were kept."
    found = found[:MAX_ROWS]
    summary = {"group": card, "count": len(found), **rows_are("member", "members of the group"),
               "counted": MEMBERS_SAY}
    return _objects_answer(
        tctx, store, tool_name="custom_groups", args=args, found=found, complete=complete, note=note, order=NG_ORDER,
        subject=Subject(scope=about), shape="rows", columns=MEMBER_COLUMNS, summary=summary,
        empty_key="custom_groups/items", extras={"group": card}, notes=[GROUP_READ_BY_IDS] if found else [],
        coverage=None, origin_how="listed", origin_from=None, verified_by="listing", meta=None,
        beside={"group": card}, ng=ng)


TAGS_NEED_ADMIN = "The public API refused the tags: NG answers them only to an admin API key."


def _tag_card(row: dict[str, Any]) -> dict[str, Any]:
    return {"tag_id": _text(row.get("tag_id")), "name": _text(row.get("label")),
            "category": _text(row.get("category")) or None}


def _all_tags(ng: NgClient) -> list[dict[str, Any]]:
    data = _read(ng, "GET", TAGS_PATH, what="tags", forbidden_says=TAGS_NEED_ADMIN)
    return [_tag_card(row) for row in _dict_rows(data) if _text(row.get("tag_id"))]


def _check_category(tags: list[dict[str, Any]], category: str) -> None:
    """Refuse a category no tag has, with the ones there are - a filter by a wrong word is never an empty answer."""
    known = sorted({one["category"] for one in tags if one["category"]})
    if not any(_same_name(one, category) for one in known):
        raise Refusal("unknown_scope_value", f"No tag has the category {category!r}.",
                      detail={"category": category, "categories": known},
                      next_step="detail.categories are the ones tags have.")


@tool("tags")
def tags(tctx: ToolCtx, store: RefStore, ng: NgClient, args: dict[str, Any]) -> ToolAnswer:
    op = args["op"]
    wanted = _text(args.get("tag"))
    category = _text(args.get("category"))

    if op == "categories":
        data = _read(ng, "GET", f"{TAGS_PATH}/categories", what="tag categories", forbidden_says=TAGS_NEED_ADMIN)
        rows = [{"category_id": _text(row.get("category_id")), "name": _text(row.get("category_label"))}
                for row in _dict_rows(data) if _text(row.get("category_id"))]
        return _rows_answer(tctx, store, tool_name="tags", args=args, rows=rows, columns=CATEGORY_COLUMNS,
                            summary={"count": len(rows)}, extras={"tag": None}, empty_key="tags/categories",
                            order=NG_ORDER)

    if op == "list":
        rows = _all_tags(ng)
        if category:
            _check_category(rows, category)
            rows = [one for one in rows if one["category"] and _same_name(one["category"], category)]
        return _rows_answer(tctx, store, tool_name="tags", args=args, rows=rows, columns=TAG_COLUMNS,
                            summary={"count": len(rows), "category_asked": category or None}, extras={"tag": None},
                            empty_key="tags", order=NG_ORDER)

    if op == "of_object":
        if not args.get("object_ref"):
            raise Refusal("malformed_request", "op of_object names the object: object_ref.")
        obj = store.get_object_ref(tctx.call, args["object_ref"])
        data = _read(ng, "GET", f"{TAGS_PATH}/items/{_quote(obj.item_id)}", what=f"the tags of {obj.name}",
                     ids=[obj.item_id], forbidden_says=TAGS_NEED_ADMIN)
        held = data.get("tags") if isinstance(data, dict) else None
        rows = [_tag_card(row) for row in (held if isinstance(held, list) else []) if isinstance(row, dict)]
        summary = {"of": {"ref": obj.ref, "name": obj.name}, "count": len(rows), "rows_are": "tags the object carries"}
        return _rows_answer(tctx, store, tool_name="tags", args=args, rows=rows, columns=TAG_COLUMNS,
                            summary=summary, extras={"tag": None}, empty_key="tags/item_tags", order=BY_NAME,
                            subject=Subject(object_refs=[obj.ref]))

    # op items: the objects carrying one tag
    if not wanted:
        raise Refusal("malformed_request", "op items names the tag: its name or its id from op list.")
    every = _all_tags(ng)
    if category:
        _check_category(every, category)
    card = _pick_named(every, wanted, id_key="tag_id", what="tag", listing="tags with op list",
                       card=lambda row: row,
                       narrow=(lambda row: bool(row["category"]) and _same_name(row["category"], category))
                       if category else None)
    data = _read(ng, "GET", f"{TAGS_PATH}/{_quote(card['tag_id'])}/items", what=f"the objects tagged {card['name']!r}",
                 forbidden_says=TAGS_NEED_ADMIN)
    items = data.get("items") if isinstance(data, dict) else data
    listed = _with_parents(ng, [row for row in _dict_rows(items) if not bookkeeping_row(row)])
    found = _unique_found(one for one in (_found_of(row) for row in listed) if one is not None)
    complete = len(found) <= MAX_ROWS
    note = None if complete else f"NG returned {len(found)} objects; the first {MAX_ROWS} were kept."
    found = found[:MAX_ROWS]
    summary = {"tag": card, "count": len(found), **rows_are("tag_item", "objects carrying the tag")}
    return _objects_answer(
        tctx, store, tool_name="tags", args=args, found=found, complete=complete, note=note, order=NG_ORDER,
        subject=Subject(scope={"tag": card}), shape="rows", columns=MEMBER_COLUMNS, summary=summary,
        empty_key="tags/items", extras={"tag": card}, notes=[], coverage=None, origin_how="listed",
        origin_from=None, verified_by="listing", meta=None, beside={"tag": card}, ng=ng)


def _addresses_note(count: Any) -> str | None:
    """Renders as "1 address" / "3 addresses", or None if NG gave no count."""
    if isinstance(count, bool) or not isinstance(count, int) or count < 0:
        return None
    return "1 address" if count == 1 else f"{count} addresses"


def _recipients(value: Any) -> list[dict[str, Any]]:
    """Recipient groups as named items: group name and address count, never the addresses themselves."""
    out = []
    for row in value if isinstance(value, list) else []:
        if not isinstance(row, dict):
            continue
        item = {"mail_group_id": row.get("mail_group_id"), "name": _text(row.get("label")),
                "addresses": row.get("mails_count")}
        note = _addresses_note(row.get("mails_count"))
        if note:
            item["note"] = note
        out.append(item)
    return out


def _report_card(row: dict[str, Any]) -> dict[str, Any]:
    disabled = row.get("disabled") is True
    return {"report_id": _text(row.get("report_id")), "name": _text(row.get("label")),
            "disabled": disabled, "status": "disabled" if disabled else "enabled", "schedule": row.get("schedule"),
            "last_run_at": row.get("last_run_at"), "recipients": _recipients(row.get("recipients")),
            "items_count": row.get("items_count"), "shared": row.get("shared") is True}


def _disabled_note(count: int, schedule: str) -> str:
    one = count == 1
    has = f"{'has' if one else 'have'} a {schedule} schedule" if schedule in REPORT_SCHEDULES else \
        f"{'has' if one else 'have'} the schedule {schedule}"
    return (f"{count} more report{'' if one else 's'} {has} but {'is' if one else 'are'} disabled, so "
            f"{'it does' if one else 'they do'} not run.")


#: The schedules NG's reports door knows, in its own words (besides "every <N> minutes|hours|days|weeks|months|years").
REPORT_SCHEDULES = ("none", "once", "minutely", "hourly", "daily", "weekly", "monthly", "yearly")


def _reports_on_schedule(tctx: ToolCtx, store: RefStore, ng: NgClient, args: dict[str, Any], schedule: str,
                         wanted: str, notes: list[str]) -> ToolAnswer:
    """Reports on a schedule; every visible report is judged, so "none run yearly" is a real result, not a guess."""
    try:
        kept_data = ng.get(REPORTS_PATH, {"schedule": schedule})
    except NgError as exc:
        if exc.status == 400:
            raise Refusal("unknown_scope_value", f"NG knows no report schedule {schedule!r}; the ones it knows are "
                                                 f"{', '.join(REPORT_SCHEDULES)}, or every <N> minutes, hours, "
                                                 "days, weeks, months or years.",
                          detail={"schedule": schedule, "vocabulary": list(REPORT_SCHEDULES), "ng_said": exc.body},
                          next_step="Send the schedule NG knows that the person's words name (every day is daily); "
                                    "when none does, say which schedules there are.") from exc
        raise exc.refusal() from exc
    every = [_report_card(row) for row in _dict_rows(_read(ng, "GET", REPORTS_PATH, what="reports"))
             if _text(row.get("report_id"))]
    kept_ids = {_text(row.get("report_id")) for row in _dict_rows(_unwrap(kept_data)) if _text(row.get("report_id"))}
    on_schedule = _named_rows([one for one in every if one["report_id"] in kept_ids], wanted, notes)
    # a report runs on its schedule only while it is enabled: one switched off is said apart, never counted as run
    rows = [one for one in on_schedule if not one["disabled"]]
    switched_off = [one for one in on_schedule if one["disabled"]]
    judged = _named_rows(every, wanted, []) if wanted else every
    passed = {one["report_id"] for one in rows}
    not_passed = [one for one in judged if one["report_id"] not in passed]
    by = f"schedule is {schedule}" + (" and the report is enabled" if switched_off else "")
    narrowed = Narrowed(by=by, asked=len(judged), outside=len(not_passed))
    summary = {"count": len(rows), "name_asked": wanted or None, "schedule_asked": schedule,
               JUDGED: {"set_size": len(judged), "passed": len(rows), "not_passed": len(not_passed), "undecided": 0,
                        "on_schedule_but_disabled": len(switched_off)},
               "filters_applied": [{"axis": None, "key": "schedule", "op": "eq", "value": schedule, "unit": None,
                                    "source": "user"}],
               "rows_are": f"enabled reports that run {schedule}, as NG decides the schedule"}
    if switched_off:
        summary[SET_NOTE] = _disabled_note(len(switched_off), schedule)
    empty = None
    if not rows:
        empty = EmptyMeaning(statement=f"None of the {len(judged)} reports visible to you runs {schedule}.",
                             does_not_mean=["no reports exist", "the reports are unknown"])
    return _rows_answer(tctx, store, tool_name="reports", args=args, rows=rows, columns=REPORT_COLUMNS,
                        summary=summary, extras={"report": None}, empty_key="reports", order=NG_ORDER, notes=notes,
                        stored={"rows": rows, "not_passed": not_passed, "disabled": switched_off},
                        narrowed=narrowed, empty=empty)


def _report_item(tctx: ToolCtx, row: dict[str, Any]) -> dict[str, Any]:
    """One item of a report with what NG's data says it shows: its metrics (by NG's label where the cache holds
    it), properties, interval, limit and title."""
    data = row.get("data") if isinstance(row.get("data"), dict) else {}
    platform, kind = row.get("hw_type"), row.get("subsystem")
    metrics = [data["metric"]] if isinstance(data.get("metric"), str) else [
        one for one in data.get("metrics") or [] if isinstance(one, str)]
    labels = {_text(one.get("metric")): _text(one.get("label"))
              for one in held_definitions(tctx, "metrics", platform, kind)} if metrics else {}
    properties = data.get("property_keys") or data.get("properties_key") or []
    limit = data.get("maxItems", data.get("limit"))
    return {"report_item_id": _text(row.get("report_item_id")), "class": row.get("class"), "platform": platform,
            "kind": kind, "type": row.get("type"), "format": row.get("format"),
            "title": _text(data.get("overrideLabel")) or None,
            "metrics": [labels.get(one) or one for one in metrics],
            "properties": [str(one) for one in properties if isinstance(one, str)],
            "interval": data.get("interval") if isinstance(data.get("interval"), str) else None,
            "limit": limit if isinstance(limit, int) and not isinstance(limit, bool) else None,
            "custom_group_id": _text(row.get("custom_group_id")) or None}


@tool("reports")
def reports(tctx: ToolCtx, store: RefStore, ng: NgClient, args: dict[str, Any]) -> ToolAnswer:
    op = args["op"]
    wanted = _text(args.get("report"))
    notes: list[str] = []
    if op == "mail_groups":
        data = _read(ng, "GET", MAIL_GROUPS_PATH, what="mail groups")
        rows = _named_rows([{"mail_group_id": row.get("mail_group_id"), "name": _text(row.get("label")),
                             "mails_count": row.get("mails_count"), "reports_count": row.get("reports_count"),
                             "shared": row.get("shared") is True} for row in _dict_rows(data)], wanted, notes)
        return _rows_answer(tctx, store, tool_name="reports", args=args, rows=rows, columns=MAIL_GROUP_COLUMNS,
                            summary={"count": len(rows), "name_asked": wanted or None,
                                     "addresses": "counted by NG, never listed"},
                            extras={"report": None}, empty_key="reports/mail_groups", order=NG_ORDER, notes=notes)

    if op == "list":
        schedule = _text(args.get("schedule"))
        if schedule:
            return _reports_on_schedule(tctx, store, ng, args, schedule, wanted, notes)
        data = _read(ng, "GET", REPORTS_PATH, what="reports")
        rows = _named_rows([_report_card(row) for row in _dict_rows(data) if _text(row.get("report_id"))], wanted,
                           notes)
        return _rows_answer(tctx, store, tool_name="reports", args=args, rows=rows, columns=REPORT_COLUMNS,
                            summary={"count": len(rows), "name_asked": wanted or None}, extras={"report": None},
                            empty_key="reports", order=NG_ORDER, notes=notes)

    # op detail: one report that exists, read as it is
    if not wanted:
        raise Refusal("malformed_request", "op detail names the report: its name or its id from op list.")
    every = [_report_card(row) for row in _dict_rows(_read(ng, "GET", REPORTS_PATH, what="reports"))
             if _text(row.get("report_id"))]
    card = _pick_named(every, wanted, id_key="report_id", what="report", listing="reports with op list",
                       card=lambda row: {"report_id": row["report_id"], "name": row["name"],
                                         "schedule": row["schedule"]})
    detail = _read(ng, "GET", f"{REPORTS_PATH}/{_quote(card['report_id'])}", what=f"the report {card['name']!r}")
    detail = detail if isinstance(detail, dict) else {}
    report = {**card, **_report_card({**detail, "report_id": detail.get("report_id") or card["report_id"],
                                      "label": detail.get("label") or card["name"]})}
    report["time_range"] = detail.get("time_range")
    contents = [_report_item(tctx, row) for row in _dict_rows(detail.get("items"))]
    # the report itself is the one row: what existence and property claims (schedule, recipients, last run) name
    row = {**report, "items": contents}
    summary = {"report": {"report_id": report["report_id"], "name": report["name"]}, "contents": len(contents),
               "changes": "none: the report was read, not made or changed"}
    return _rows_answer(tctx, store, tool_name="reports", args=args, rows=[row], columns=REPORT_DETAIL_COLUMNS,
                        summary=summary, extras={"report": report}, empty_key=None, order=None,
                        stored={"rows": [row], "detail": detail},
                        subject=Subject(scope={"report": {"id": report["report_id"], "name": report["name"]}}))
