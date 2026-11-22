"""Name-completion suggestions while typing in the chat editor (POST /v1/suggest): at most 8 candidates from the
last answer's rows, the conversation's held objects, then one live NG search — never a ref until the person picks
and NG re-confirms it. Never asks a model, opens a thread or begins a turn."""

from __future__ import annotations

import time
from dataclasses import dataclass
from typing import Any, Callable, Mapping

from ..compose.links import caller_of, keeping_pages
from ..core.ask import SUGGEST_CONTRACT, SuggestRequest
from ..core.deadline import NgCallNotSent
from ..core.errors import NgError, Refusal
from ..core.protocols import NgClient, ToolCtx
from ..core.refs import ObjectRef
from ..core.threads import WorkingState, working_state
from .identity import Hit, display_fields, hit_of, labels_source, ng_bookkeeping, read_search, reading

__all__ = ["MAX_ROWS_SEARCHED", "MAX_SUGGESTIONS", "MEASURES_NOT_OFFERED", "MIN_FRAGMENT", "NG_BUDGET_S", "NG_LIMIT",
           "STALE_AFTER_S", "SUGGEST_REF", "match_of", "stored_hit", "suggest_for"]

MAX_SUGGESTIONS = 8
NG_LIMIT = 20
#: Fragments shorter than this aren't searched (an exact match may still be one character).
MIN_FRAGMENT = 2
#: Total NG time budget per answer; anything over this is answered without NG.
NG_BUDGET_S = 1.0
MAX_ROWS_SEARCHED = 2_000
#: Older last-answers aren't offered from - what NG showed then may have changed since.
STALE_AFTER_S = 900
SUGGEST_REF = "suggest#/$defs/SuggestResponse"
MEASURES_NOT_OFFERED = "Suggestions of measures are not offered yet; objects only."
MIN_CALL_S = 0.05
#: The longest name a pick can carry (Binding.text).
MAX_NAME_CHARS = 200
#: How many id characters distinguish two objects that share every other word.
ID_TAIL = 8

SOURCES = ("last_answer", "thread", "ng")
_SOURCE_ORDER = {name: at for at, name in enumerate(SOURCES)}
_OP_ORDER = {"eq": 0, "prefix": 1, "suffix": 2, "contains": 3}


def holds(name: str, fragment: str, op: str) -> bool:
    """Whether `name` matches `fragment` by the operation, case aside and literally - what NG's search does."""
    said, wanted = name.lower(), fragment.lower()
    if op == "eq":
        return said == wanted
    if op == "prefix":
        return said.startswith(wanted)
    if op == "suffix":
        return said.endswith(wanted)
    return wanted in said


def match_of(name: str, fragment: str) -> str | None:
    """The strongest operation `name` proves for `fragment` (eq, prefix, suffix, contains), None when it does not
    even hold it."""
    return next((op for op in ("eq", "prefix", "suffix", "contains") if fragment and holds(name, fragment, op)),
                None)


def _text(value: Any) -> str:
    return "" if value is None else str(value).strip()


def _is_key(value: str) -> bool:
    return bool(value) and all(ch.isascii() and (ch.isalnum() or ch in "_-") for ch in value)


def stored_hit(row: Mapping[str, Any]) -> Hit | None:
    """Builds a Hit from one stored row (NG's shape or a tool's); None if it names no item/platform/kind."""
    from ..compose.links import in_app_path  # the one rule for a page's path

    hit = hit_of(dict(row))
    if hit is not None:
        return hit
    item_id, platform, kind = _text(row.get("item_id")), _text(row.get("platform")), _text(row.get("kind"))
    if not item_id or len(item_id) > 128 or not _is_key(platform) or not _is_key(kind):
        return None
    class_ = _text(row.get("class"))
    cell = row.get("parent_cell") if isinstance(row.get("parent_cell"), dict) else {}
    parent = row.get("parent")
    parent_name = _text(cell.get("text")) or (_text(parent) if isinstance(parent, str) else "")
    path = row.get("ui_path")
    return Hit(item_id=item_id, name=_text(row.get("name")), platform=platform, kind=kind,
               class_=class_ if _is_key(class_) else None, parent_id=_text(cell.get("item_id")) or None,
               parent_name=parent_name or None,
               ui_path=in_app_path(path),
               ui_path_sent="ui_path" in row, class_label=_text(row.get("class_label")) or None,
               platform_label=_text(row.get("platform_label")) or None,
               kind_label=_text(row.get("kind_label")) or None)


def _hit_of_ref(obj: ObjectRef) -> Hit:
    parent = obj.parent
    return Hit(item_id=obj.item_id, name=obj.name, platform=obj.platform, kind=obj.kind, class_=obj.class_,
               parent_id=parent.item_id if parent is not None else None,
               parent_name=parent.name if parent is not None and parent.name else None,
               parent_kind=parent.kind if parent is not None else None, kind_label=obj.kind_label)


class _Budget:
    """NG client capped to what's left of the answer's NG_BUDGET_S (separate from TimedNg's own budget, which needs
    a 2 s minimum)."""

    def __init__(self, inner: NgClient, ends_at: float, clock: Callable[[], float] = time.monotonic) -> None:
        self._inner = inner
        self._ends_at = ends_at
        self._clock = clock

    def _left(self, path: str, asked_s: float | None) -> float:
        left = self._ends_at - self._clock()
        if left < MIN_CALL_S:
            raise NgCallNotSent(path, left)
        return min(float(asked_s), left) if asked_s else left

    def get(self, path: str, params: Mapping[str, Any] | None = None, *, timeout_s: float | None = None) -> Any:
        return self._inner.get(path, params, timeout_s=self._left(path, timeout_s))

    def post(self, path: str, body: Any = None, *, timeout_s: float | None = None) -> Any:
        return self._inner.post(path, body, timeout_s=self._left(path, timeout_s))

    def take_calls(self) -> list[Any]:
        return self._inner.take_calls()

    def __getattr__(self, name: str) -> Any:
        if name.startswith("_"):
            raise AttributeError(name)
        return getattr(self._inner, name)


@dataclass
class _Candidate:
    hit: Hit
    source: str
    op: str
    ref: str | None = None


def _state(state: str, *, reason: str | None = None, searched: int | None = None, read: int | None = None,
           total: int | None = None, turn_seq: int | None = None,
           name_filter: dict[str, Any] | None = None) -> dict[str, Any]:
    return {"state": state, "reason": reason, "searched": searched, "read": read, "total": total,
            "turn_seq": turn_seq, "name_filter": name_filter}


def _ng_failed(exc: NgError | Refusal) -> dict[str, Any]:
    """What a source says when NG failed on it: its state, and a reason that repeats nothing NG said."""
    if isinstance(exc, NgError):
        if exc.kind == "timeout":
            return _state("timeout")
        return _state("error", reason=f"ng_status_{exc.status}" if exc.status else f"ng_{exc.kind}")
    return _state("timeout" if exc.code == "timeout" else "error", reason=exc.code)


class _Suggesting:
    def __init__(self, request: SuggestRequest, runtime: Any, catalog: Any) -> None:
        self.request = request
        self.asked = request.suggest
        self.runtime = runtime
        self.ctx = request.context
        self.store = runtime.store
        self.fragment = self.asked.fragment.strip()
        self.op = self.asked.name_op
        self.filter = self.asked.filter
        self.tctx = ToolCtx(call=self.ctx, sentence=None, catalog=catalog, now=runtime.clock)
        self.ends_at = time.monotonic() + NG_BUDGET_S
        self.thread: Any = None
        self.working: WorkingState | None = None
        self.objects: list[ObjectRef] = []
        self._client: Any = None
        self._ng: NgClient | None = None
        self._meta: Any = None
        self._meta_read = False

    def ng(self) -> NgClient:
        if self._ng is None:
            self._client = self.runtime.ng_factory(self.ctx, self.request.credentials)
            # rows name their parents as the chat reads them
            # the caller's OS agents as already kept: a suggestion never waits for NG's list of them
            self._ng = reading(keeping_pages(_Budget(self._client, self.ends_at), caller_of(self.ctx), read=False))
        return self._ng

    def meta(self) -> Any:
        """NG's metadata, read once, lazily; falls back to the cache if no NG client can be made (a label isn't
        worth a failed answer)."""
        if not self._meta_read:
            self._meta_read = True
            try:
                ng = self.ng()
            except Refusal:
                ng = None
            self._meta = labels_source(self.tctx, ng)
        return self._meta

    def close(self) -> None:
        close = getattr(self._client, "close", None)
        if callable(close):
            try:
                close()
            except Exception:  # noqa: BLE001 - a client that does not close cleanly changes no answer
                pass

    def admitted(self, hit: Hit) -> bool:
        """Whether the object is of the platform, kind and class the person narrowed the offer to, has a name a pick
        can carry, and is no bookkeeping row of NG's."""
        wanted = self.filter
        if not hit.name or len(hit.name) > MAX_NAME_CHARS or ng_bookkeeping(hit.platform, hit.kind):
            return False
        if (wanted.platform and hit.platform != wanted.platform) or (wanted.kind and hit.kind != wanted.kind):
            return False
        if wanted.class_:
            class_ = hit.class_
            if class_ is None:
                meta = self.meta()
                class_ = meta.class_of(hit.platform) if meta is not None else None
            if class_ != wanted.class_:
                return False
        return True

    def local(self, hit: Hit, source: str, ref: str | None = None) -> _Candidate | None:
        """A candidate of the conversation's own: matched here by the operation asked."""
        if not holds(hit.name, self.fragment, self.op) or not self.admitted(hit):
            return None
        return _Candidate(hit, source, match_of(hit.name, self.fragment) or self.op, ref)

    def last_answer(self) -> tuple[dict[str, Any], list[_Candidate]]:
        store, ctx = self.store, self.ctx
        if store is None:
            return _state("no_thread", reason="no_store"), []
        thread = store.get_thread(ctx)  # another person's thread is refused here, before anything is read
        if thread is None:
            return _state("no_thread"), []
        self.thread = thread
        self.objects = store.list_object_refs(ctx)
        self.working = working_state(store.list_messages(ctx), turn_seq=thread.last_seq + 1, objects=self.objects,
                                     selections=store.list_selections(ctx), results=store.list_results(ctx))
        shown = self.working.shown
        if not shown:
            return _state("empty", searched=0), []
        turn_seq = shown[0].turn_seq
        now = int(self.runtime.clock())
        results = []
        for one in shown:
            try:
                result = store.get_result(ctx, one.result_ref)
            except Refusal:
                continue
            if result.data.state != "present":
                continue
            if now - result.freshness.read_at > STALE_AFTER_S * 1000:
                return _state("stale", turn_seq=turn_seq), []
            results.append(result)
        from ..compose.tables import rows_of  # the rows of stored data, found the way a table's page finds them

        searched, found = 0, []
        for result in results:
            if searched >= MAX_ROWS_SEARCHED:
                break
            try:
                data = store.read_result_data(ctx, result.ref)
            except Refusal:
                continue
            for row in rows_of(data)[:MAX_ROWS_SEARCHED - searched]:
                searched += 1
                hit = stored_hit(row)
                candidate = self.local(hit, "last_answer") if hit is not None else None
                if candidate is not None:
                    found.append(candidate)
        return _state("ok" if found else "empty", searched=searched, turn_seq=turn_seq), found

    def held(self) -> tuple[dict[str, Any], list[_Candidate]]:
        if self.working is None:
            return _state("no_thread", reason="no_store" if self.store is None else None), []
        visible = [obj for obj in self.objects if obj.ref in self.working.visible]
        found = [one for one in (self.local(_hit_of_ref(obj), "thread", obj.ref) for obj in visible)
                 if one is not None]
        return _state("ok" if found else "empty", searched=len(visible)), found

    def ng_source(self, local_found: bool) -> tuple[dict[str, Any], list[_Candidate]]:
        if self.filter.scope == "last_answer" and local_found:
            return _state("skipped", reason="scope"), []
        params: dict[str, Any] = {"search": self.fragment, "name_op": self.op, "limit": NG_LIMIT}
        for key, value in (("hw_type", self.filter.platform), ("subsystem", self.filter.kind),
                           ("class", self.filter.class_)):
            if value:
                params[key] = value
        try:
            read = read_search(self.ng(), params)
        except (NgError, Refusal) as exc:
            return _ng_failed(exc), []
        confirmed = _text((read.name_filter or {}).get("op")) == self.op
        name_filter = {"asked": self.op, "applied": self.op if confirmed else "contains", "confirmed": confirmed}
        found = []
        for hit in read.hits:
            op = match_of(hit.name, self.fragment)
            if op is not None and self.admitted(hit):
                found.append(_Candidate(hit, "ng", op))
        return _state("ok" if found else "empty", read=len(read.hits) + read.dropped, total=read.total,
                      name_filter=name_filter), found

    def ordered(self, candidates: list[_Candidate]) -> list[_Candidate]:
        chosen = self.asked.selected

        def sibling(one: _Candidate) -> bool:
            return (chosen is not None and chosen.platform is not None and chosen.kind is not None
                    and one.hit.platform == chosen.platform and one.hit.kind == chosen.kind)

        ranked = sorted(candidates, key=lambda one: (0 if one.op == "eq" else 1, _SOURCE_ORDER[one.source],
                                                     0 if sibling(one) else 1, _OP_ORDER[one.op],
                                                     one.hit.name.lower(), one.hit.name, one.hit.item_id))
        seen: set[str] = set()
        unique = []
        for one in ranked:
            if one.hit.item_id not in seen:
                seen.add(one.hit.item_id)
                unique.append(one)
        return unique

    def ref_of(self, one: _Candidate) -> str | None:
        if one.ref is not None:
            return one.ref
        if self.thread is None:
            return None
        held = self.store.object_refs_for_item(self.ctx, one.hit.item_id)
        return held[0].ref if held else None

    def suggestion(self, one: _Candidate) -> dict[str, Any]:
        hit = one.hit
        labelled = (hit.class_ and hit.class_label and hit.platform_label and hit.kind_label
                    and (hit.ui_path_sent or hit.ui_path))
        meta = None if labelled else self.meta()
        class_ = hit.class_ or (meta.class_of(hit.platform) if meta is not None else None)
        shown = display_fields(meta, class_=class_, platform=hit.platform, kind=hit.kind, item_id=hit.item_id,
                               hit=hit, remember=one.source == "ng")
        parent = ({"item_id": hit.parent_id, "name": hit.parent_name, "kind": hit.parent_kind}
                  if hit.parent_id and hit.parent_name else None)
        words = [shown["kind_label"] or hit.kind, shown["platform_label"] or hit.platform, hit.parent_name]
        return {"type": "object", "label": hit.name, "insert_text": hit.name,
                "target": {"item_id": hit.item_id, "platform": hit.platform, "kind": hit.kind,
                           "class": class_ if class_ and _is_key(class_) else None},
                "labels": {"platform_label": shown["platform_label"], "kind_label": shown["kind_label"],
                           "class_label": shown["class_label"]},
                "parent": parent, "distinguish": [word for word in words if word], "ui_path": shown["ui_path"],
                "source": one.source, "match": {"field": "name", "op": one.op, "text": self.asked.fragment},
                "ref": self.ref_of(one)}

    def answer(self) -> dict[str, Any]:
        last_state, last = self.last_answer()
        thread_state, held = self.held()
        ng_state, found = self.ng_source(bool(last or held))
        unique = self.ordered(last + held + found)
        offered = [self.suggestion(one) for one in unique[:MAX_SUGGESTIONS]]
        told_apart(offered)
        sources = {"last_answer": last_state, "thread": thread_state, "ng": ng_state}
        partial = (any(one["state"] in ("timeout", "error") for one in sources.values())
                   or (ng_state["total"] or 0) > (ng_state["read"] or 0) or len(unique) > MAX_SUGGESTIONS)
        return {**_head(self.request), "suggestions": offered, "sources": sources, "partial": partial}


def told_apart(offered: list[dict[str, Any]]) -> None:
    """Adds an id-tail word to distinguish objects that share name, kind, platform and parent."""
    keys = [(one["label"], *one["distinguish"]) for one in offered]
    for one, key in zip(offered, keys):
        if keys.count(key) > 1:
            one["distinguish"] = one["distinguish"][:3] + [one["target"]["item_id"][-ID_TAIL:]]


def _head(request: SuggestRequest) -> dict[str, Any]:
    asked = request.suggest
    return {"schema_version": SUGGEST_CONTRACT, "draft_id": asked.draft_id, "request_id": asked.request_id,
            "range": asked.range.to_json()}


def suggest_for(request: SuggestRequest, runtime: Any) -> dict[str, Any]:
    """Builds the SuggestResponse for one request. Raises Refusal for measures, another person's thread, or no NG
    client; NG failing on the search is reported in the answer instead."""
    asked = request.suggest
    if asked.mode == "measures":
        raise Refusal("unsupported", MEASURES_NOT_OFFERED)
    if len(asked.fragment.strip()) < (1 if asked.name_op == "eq" else MIN_FRAGMENT):
        skipped = _state("skipped", reason="too_short")
        return {**_head(request), "suggestions": [], "sources": {name: dict(skipped) for name in SOURCES},
                "partial": False}
    if runtime.ng_factory is None:
        raise Refusal("ng_not_configured", "No NG client is installed in this service, so nothing can be suggested.")
    catalog = runtime.catalog
    if catalog is None:
        from ..agent.runner import _NoCatalog

        catalog = _NoCatalog()
    work = _Suggesting(request, runtime, catalog)
    try:
        return work.answer()
    finally:
        work.close()
