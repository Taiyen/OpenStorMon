"""An object's page in NG's UI only as NG gave it, never put together from its platform and kind."""

from __future__ import annotations

import contextlib
import json
import threading
import time
import unicodedata
from collections import OrderedDict
from contextvars import ContextVar
from functools import lru_cache
from pathlib import Path
from typing import Any, Callable, Iterable, Iterator, Mapping

from ..core.errors import NgError, Refusal

ROUTES_FILE = Path(__file__).with_name("ng_routes.json")
#: Where the path of a stored row came from, as the log line counts it.
FROM_NG = "from NG"
FROM_EARLIER = "from NG earlier"
NO_PAGE = "without a link"
#: The installations whose recorded answers show whether NG rows still arrive without ui_path.
CHECKED_INSTALLATIONS = ("lab40", "live39")
#: How many objects' pages are kept from NG's answers; the oldest go first.
MAX_REMEMBERED = 50_000

_GIVEN: OrderedDict[str, str] = OrderedDict()
_GIVEN_LOCK = threading.Lock()
#: The objects whose page NG gave inside the tool call now running (tallying opens it): their link is NG's word of
#: this answer, not of an earlier one, however it reached the row.
_GIVEN_NOW: ContextVar[set[str] | None] = ContextVar("pyxbotagent_pages_given_now", default=None)


@lru_cache(maxsize=1)
def routes() -> dict[str, Any]:
    return json.loads(ROUTES_FILE.read_text(encoding="utf-8"))


def page_path(class_: str | None, platform: str | None, word: str | None, item_id: str | None = None) -> str | None:
    """SAN/LAN/tape/storage nest under /<class>/type/<platform>/<page>; other classes skip the /type segment."""
    if not (class_ and platform and word):
        return None
    by_type = "/type" if class_ in routes()["type_nav_classes"] else ""
    path = f"/{class_}{by_type}/{platform}/{word}"
    if item_id:
        # unencoded, to match NG's own uiPathOf byte for byte
        path += f"?item_id={item_id}"
    return path


def ui_path_of(class_: str | None, platform: str | None, kind: str | None, item_id: str | None, *,
               class_of: Callable[[str], str | None] | None = None) -> str | None:
    """The page NG last gave for this object; its class, platform and kind are not enough to name it."""
    return path_given(item_id)


def row_ui_path(row: Mapping[str, Any]) -> str | None:
    """A row stored without ui_path keeps none; it is never looked up again. An OS agent's own page is shown as the
    serving caller's links show it (shown_page)."""
    return shown_page(row.get("item_id"), row.get("ui_path"))


def remember_path(item_id: Any, path: Any, *, given_now: set[str] | None = None) -> bool:
    """Keeps NG's word on an object's page; what is not a page leaves the kept word alone. True when a page is kept.
    `given_now`: the set of the tool call it was given in, for a call answered on another thread."""
    if not isinstance(item_id, str) or not item_id:
        return False
    page = _in_app(path)
    if page is None:
        # a null may be a stored row's own empty link, and NG gives an object the same page on every row it sends
        return False
    now = given_now if given_now is not None else _GIVEN_NOW.get()
    with _GIVEN_LOCK:
        _GIVEN[item_id] = page
        _GIVEN.move_to_end(item_id)
        while len(_GIVEN) > MAX_REMEMBERED:
            _GIVEN.popitem(last=False)
        if now is not None:
            now.add(item_id)
    return True


def kept_page(item_id: Any) -> str | None:
    """The page a stored row of this object links: the one NG gave for it (in this call's answers or before), None
    when NG gave none. Counted for the call's log line like a row display_fields writes."""
    path = path_given(item_id)
    if isinstance(item_id, str) and item_id:
        count_link((FROM_NG if given_now(item_id) else FROM_EARLIER) if path else NO_PAGE, item_id)
    return path


def page_field(item_id: Any) -> dict[str, str]:
    """{"ui_path": kept_page(item_id)} for a stored row, or nothing when NG gave the object no page."""
    path = kept_page(item_id)
    return {"ui_path": path} if path else {}


def given_now(item_id: Any) -> bool:
    """True when NG gave this object's page inside the tool call now running."""
    now = _GIVEN_NOW.get()
    if now is None or not isinstance(item_id, str):
        return False
    with _GIVEN_LOCK:
        return item_id in now


#: The keys of an NG answer that hold its object rows ({items}, {data}, {rows}, {objects}, the platform events'
#: {sources} - each listing its objects as items - and {events}), the single objects beside them (a relation's item,
#: a listing's container) and a map of rows by id (a topology's nodes).
ROW_LISTS = ("items", "data", "rows", "objects", "sources", "events")
ROW_OBJECTS = ("item", "container")
ROW_MAPS = ("nodes",)


def _answer_rows(answer: Any, depth: int = 0) -> Iterator[dict[str, Any]]:
    """The object rows of an NG answer and the parents each lists with it, however NG wrapped them."""
    if depth > 2:
        return
    if isinstance(answer, dict) and "statusCode" in answer and "data" in answer:
        answer = answer["data"]
    if isinstance(answer, list):
        rows: list[Any] = answer
    elif isinstance(answer, dict):
        rows = [one for key in ROW_OBJECTS if isinstance(one := answer.get(key), dict)]
        for key in ROW_MAPS:
            if isinstance(answer.get(key), dict):
                rows += list(answer[key].values())
        for key in ROW_LISTS:
            value = answer.get(key)
            if isinstance(value, list):
                rows += value
            elif isinstance(value, dict) and key == "data":
                yield from _answer_rows(value, depth + 1)
    else:
        return
    for row in rows:
        if not isinstance(row, dict):
            continue
        yield row
        # the parents a search row lists, the objects of an event, the items of an alert, the devices of a connection
        # (beside its count of objects) or of a data status row
        for key in ("parents", "objects", "items", "devices"):
            value = row.get(key)
            if isinstance(value, dict):
                value = value.get("devices")
            yield from (one for one in value if isinstance(one, dict)) if isinstance(value, list) else ()
        # the object a data status row is recorded for, and the root parent a row names
        for key in ("recorded_for", "root_parent"):
            if isinstance(row.get(key), dict):
                yield row[key]


def remember_pages(answer: Any, *, given_now: set[str] | None = None) -> int:
    """Keeps every page an NG answer gives: an object's ui_path beside its item_id, the ui_path of each parent a row
    lists or names as its root parent. Read where NG's answers come in, so a link never hangs on an earlier listing
    and a restart only empties what the next answer fills again. How many pages were kept."""
    kept = 0
    for row in _answer_rows(answer):
        if "ui_path" in row:
            kept += remember_path(row.get("item_id"), row.get("ui_path"), given_now=given_now)
    return kept


#: The keys the chat reads a row's one parent by: its name, id, kind, platform and page.
PARENT_KEYS = ("parent", "parent_id", "parent_subsystem", "parent_hw_type", "parent_ui_path")


def _parent_named(row: Mapping[str, Any]) -> Mapping[str, Any] | None:
    """The one parent NG names in a row: its root_parent, else the first of its parents."""
    root = row.get("root_parent")
    if isinstance(root, Mapping):
        return root
    parents = row.get("parents")
    if isinstance(parents, list):
        return next((one for one in parents if isinstance(one, Mapping)), None)
    return None


def name_parents(answer: Any) -> int:
    """Copies the parent NG names in each row to the flat keys the chat reads (PARENT_KEYS); keys already set stay."""
    named = 0
    for row in _answer_rows(answer):
        parent = _parent_named(row)
        if parent is None:
            continue
        said = {"parent": parent.get("label"), "parent_id": parent.get("item_id"),
                "parent_subsystem": parent.get("subsystem"), "parent_hw_type": parent.get("hw_type")}
        if "ui_path" in parent:
            said["parent_ui_path"] = parent.get("ui_path")
        for key, value in said.items():
            row.setdefault(key, value)
        named += 1
    return named


#: NG's list of the OS agents a caller may see; its mapped_to is the VM, LPAR or domain page XorMon shows one on.
OS_AGENTS_PATH = "architecture/os_agents"
#: NG's own pages of the OS agents its tree shows under their VM (platform, page); NG's UI holds none of them there.
AGENT_PAGES = frozenset({("linux", "server"), ("solaris", "standalone"), ("solaris", "osagent"),
                         ("solaris", "osagent_zone")})
#: How long a caller's list, or a failed read of it, is kept, and how long a read may take (s).
AGENTS_KEPT_S = 300.0
AGENTS_READ_S = 10.0
#: The most agents one tool answer notes.
AGENTS_NAMED = 3
_NOTED = "os agents noted"
#: Per caller: until when its list holds, {agent id: (the page XorMon shows it on, that object's name, agent's name)}.
_SHOWN_ON: dict[Any, tuple[float, dict[str, tuple[str, str, str]]]] = {}
_SHOWN_ON_LOCK = threading.Lock()
_READING: dict[Any, threading.RLock] = {}
#: The client whose caller's OS agent pages the links read now (serving, keeping_pages).
_SERVING: ContextVar["PagesKept | None"] = ContextVar("pyxbotagent_agent_pages_serving", default=None)
_clock = time.monotonic


def caller_of(ctx: Any) -> tuple[str, int] | None:
    """The key a caller's list of OS agents is kept by: installation and user, as NG's ACL shows that user."""
    try:
        return str(ctx.installation_id), int(ctx.user_id)
    except (AttributeError, TypeError, ValueError):
        return None


def agent_page(item_id: Any, path: Any) -> bool:
    """NG's own page of an OS agent its tree shows under a VM (AGENT_PAGES), naming the agent's own id."""
    page = _in_app(path)
    if not page or not isinstance(item_id, str) or not item_id:
        return False
    where, _, query = page.partition("?")
    return tuple(where.split("/")[-2:]) in AGENT_PAGES and f"item_id={item_id}" in query.split("&")


def shown_page(item_id: Any, path: Any) -> str | None:
    """The page a row or a name of this object links: NG's word, but for an OS agent on its own page the one the
    serving caller's list of OS agents shows it on (mapped_to); kept as NG gave it when the list maps it to nothing
    or names no page the caller may see."""
    page = _in_app(path)
    kept = _SERVING.get()
    if page is None or kept is None or not agent_page(item_id, page):
        return page
    shown = kept.shown_on().get(item_id)
    if shown is None:
        return page
    _note_shown_on(item_id, shown)
    return shown[0]


def _agents_listed(answer: Any) -> dict[str, tuple[str, str, str]]:
    """{agent id: (page, object name, agent name)} of each agent NG's list maps to an object with a page."""
    shown: dict[str, tuple[str, str, str]] = {}
    for row in _answer_rows(answer):
        mapped, item_id = row.get("mapped_to"), row.get("item_id")
        page = _in_app(mapped.get("ui_path")) if isinstance(mapped, Mapping) else None
        if page and isinstance(item_id, str) and item_id:
            shown[item_id] = (page, " ".join(str(mapped.get("label") or "").split()),
                              " ".join(str(row.get("label") or item_id).split()))
    return shown


def _held(caller: Any) -> dict[str, tuple[str, str, str]] | None:
    with _SHOWN_ON_LOCK:
        held = _SHOWN_ON.get(caller)
    return held[1] if held is not None and held[0] > _clock() else None


def _hold(caller: Any, shown: dict[str, tuple[str, str, str]]) -> None:
    now = _clock()
    with _SHOWN_ON_LOCK:
        for gone in [one for one, (until, _shown) in _SHOWN_ON.items() if until <= now]:
            del _SHOWN_ON[gone]
        _SHOWN_ON[caller] = (now + AGENTS_KEPT_S, shown)


def _unread(caller: Any, exc: NgError | Refusal) -> None:
    # a read the turn had no time left for says nothing of the list; any other failure is kept like an answer
    if not getattr(exc, "unsent_for_time", False):
        _hold(caller, {})


def _the_list(path: Any) -> bool:
    return isinstance(path, str) and path.strip().strip("/").partition("?")[0] == OS_AGENTS_PATH


def _note_shown_on(item_id: str, shown: tuple[str, str, str]) -> None:
    """Tells the tool's answer, for its first few agents, which page their links open and how it may be said."""
    tally = _TALLY.get()
    noted = tally.setdefault(_NOTED, set()) if tally is not None else None
    if noted is None or item_id in noted or len(noted) >= AGENTS_NAMED:
        return
    noted.add(item_id)
    from ..tools.registry import say_in_answer  # the tools load with the registry, not with the composer

    page_of = f"{shown[1]}'s page" if shown[1] else "the page of the VM it runs on"
    say_in_answer(f"The link of OS agent {shown[2]} opens {page_of}: XorMon shows this OS agent there. Where the "
                  f"answer names it with that link it may add once \"(XorMon shows this OS agent on {page_of})\".")


def forget_agent_pages() -> None:
    with _SHOWN_ON_LOCK:
        _SHOWN_ON.clear()
        _READING.clear()
    _SERVING.set(None)


class PagesKept:
    """An NgClient whose every answer names its rows' parents (name_parents) and leaves NG's pages in the memory
    above (remember_pages) before the tool reads it. With its caller it also keeps what that caller's list of OS agents
    says (read by the call itself, or once when a link asks: shown_on). Everything else is the wrapped client's own."""

    def __init__(self, inner: Any, caller: Any = None, *, read: bool = True) -> None:
        self._inner = inner
        self._caller = caller
        self._read = read
        # the call's set, kept here for answers that come in on a worker thread (a call split by platform)
        self._given_now = _GIVEN_NOW.get()

    def __repr__(self) -> str:
        return f"PagesKept({self._inner!r})"

    @property
    def inner(self) -> Any:
        return self._inner

    @property
    def caller(self) -> Any:
        return self._caller

    def get(self, path: str, params: Mapping[str, Any] | None = None, *, timeout_s: float | None = None) -> Any:
        try:
            answer = self._inner.get(path, params, timeout_s=timeout_s)
        except (NgError, Refusal) as exc:
            if self._caller is not None and _the_list(path):
                _unread(self._caller, exc)  # the call's own read of the list failed: links do not ask again
            raise
        if self._caller is not None and _the_list(path):
            _hold(self._caller, _agents_listed(answer))
        return self._kept(answer)

    def post(self, path: str, body: Any = None, *, timeout_s: float | None = None) -> Any:
        return self._kept(self._inner.post(path, body, timeout_s=timeout_s))

    def take_calls(self) -> list[Any]:
        return self._inner.take_calls()

    def __getattr__(self, name: str) -> Any:
        # only reached for what this wrapper does not define itself: the wrapped client's own attributes
        if name.startswith("_"):
            raise AttributeError(name)
        return getattr(self._inner, name)

    def _kept(self, answer: Any) -> Any:
        name_parents(answer)
        remember_pages(answer, given_now=self._given_now)
        return answer

    def shown_on(self) -> dict[str, tuple[str, str, str]]:
        """The caller's agents XorMon shows on another object's page: as kept, else read from NG once (through the
        wrapped client and its time limit) unless this client never reads it."""
        if self._caller is None:
            return {}
        held = _held(self._caller)
        if held is not None or not self._read:
            return held or {}
        with _SHOWN_ON_LOCK:
            reading = _READING.setdefault(self._caller, threading.RLock())
        with reading:
            held = _held(self._caller)
            if held is not None:
                return held
            try:
                self.get(OS_AGENTS_PATH, timeout_s=AGENTS_READ_S)
            except (NgError, Refusal, RuntimeError):  # RuntimeError: a client closed after its request
                return {}
            return _held(self._caller) or {}


def _pages_kept(ng: Any, caller: Any, read: bool, *, fresh: bool = False) -> Any:
    # a call's context stands for its key
    caller = caller if caller is None or isinstance(caller, tuple) else caller_of(caller)
    if ng is None:
        return ng
    if isinstance(ng, PagesKept):
        if not fresh and (caller is None or (ng.caller == caller and ng._read == read)):
            return ng
        ng = ng.inner
    return PagesKept(ng, caller, read=read)


def keeping_pages(ng: Any, caller: Any = None, *, read: bool = True) -> Any:
    """The client as a request uses it: every page NG answers is kept (PagesKept). With the caller (its context, or
    caller_of's key) the links read in the rest of this request (its context) show that caller's OS agents on the
    page XorMon shows them on, the list read through this client (read=False: only a list already kept). None and a
    client that keeps pages for the same caller already are left as they are."""
    kept = _pages_kept(ng, caller, read)
    if isinstance(kept, PagesKept) and kept.caller is not None:
        _SERVING.set(kept)
    return kept


@contextlib.contextmanager
def serving(ng: Any, caller: Any, *, read: bool = True) -> Iterator[Any]:
    """keeping_pages for one block (a tool call): the links read inside it are this caller's."""
    kept = _pages_kept(ng, caller, read, fresh=True)
    token = _SERVING.set(kept if isinstance(kept, PagesKept) and kept.caller is not None else _SERVING.get())
    try:
        yield kept
    finally:
        _SERVING.reset(token)


def path_given(item_id: Any) -> str | None:
    """The page NG gave for this object, as the serving caller's links show it (shown_page)."""
    if not isinstance(item_id, str) or not item_id:
        return None
    with _GIVEN_LOCK:
        page = _GIVEN.get(item_id)
    return shown_page(item_id, page)


def forget_paths() -> None:
    with _GIVEN_LOCK:
        _GIVEN.clear()
    forget_agent_pages()


def in_app_path(path: Any) -> str | None:
    """A path inside NG's UI, or None: it starts with "/", its second character is neither "/" nor "\\" (a browser
    takes "//host" and "/\\host" to another site), and it holds no control character and no whitespace but a plain space (a
    browser drops a tab or a line break from an address, so "/\\t/host" is "//host" too; a plain space it encodes, and one
    item id of NG holds one). The one rule for every link the chat sends;
    the window applies the same (ui-react .../agent/parts.tsx inAppPath)."""
    if not isinstance(path, str) or not path.startswith("/") or path[1:2] in ("/", "\\"):
        return None
    return None if any(char != " " and unicodedata.category(char)[0] in "CZ" for char in path) else path


_in_app = in_app_path


def object_rows_of(answer: Any) -> list[dict[str, Any]]:
    """Unwraps a bare list, a {statusCode, data} wrapper, or a page of items; also picks up parents on search rows."""
    if isinstance(answer, dict) and "statusCode" in answer and "data" in answer:
        answer = answer["data"]
    if isinstance(answer, dict):
        answer = answer.get("items") if isinstance(answer.get("items"), list) else answer.get("data")
    rows: list[dict[str, Any]] = []
    for row in answer if isinstance(answer, list) else []:
        if not isinstance(row, dict):
            continue
        if row.get("item_id") and (row.get("hw_type") or row.get("hw_type_key")):
            rows.append(row)
        rows += [one for one in row.get("parents") or [] if isinstance(one, dict) and one.get("item_id")]
    return rows


def table_still_needed(samples: Mapping[str, Iterable[Any]],
                       installations: Iterable[str] = CHECKED_INSTALLATIONS) -> bool:
    """True while some NG object row still arrives without the ui_path key; a null is NG saying there is no page."""
    for installation in installations:
        rows = [row for answer in samples.get(installation) or [] for row in object_rows_of(answer)]
        if not rows or any("ui_path" not in row for row in rows):
            return True
    return False


_TALLY: ContextVar[dict[str, set[str]] | None] = ContextVar("pyxbotagent_link_tally", default=None)


def count_link(source: str, item_id: str | None) -> None:
    """A set, so an object is counted once however many times its row is written."""
    tally = _TALLY.get()
    if tally is not None:
        tally.setdefault(source, set()).add(str(item_id or ""))


@contextlib.contextmanager
def tallying() -> Iterator[dict[str, set[str]]]:
    """Fills as object rows are written inside the block; the pages NG gives inside it count as given now."""
    tally: dict[str, set[str]] = {}
    token = _TALLY.set(tally)
    now_token = _GIVEN_NOW.set(set())
    try:
        yield tally
    finally:
        _GIVEN_NOW.reset(now_token)
        _TALLY.reset(token)


def tally_said(tally: Mapping[str, Iterable[str]]) -> str | None:
    """'link: 3 from NG, 17 from NG earlier, 2 without a link' - None when no object row was written."""
    counts = {source: len(set(tally.get(source) or ())) for source in (FROM_NG, FROM_EARLIER, NO_PAGE)}
    parts = [f"{count} {source}" for source, count in counts.items() if count]
    return f"link: {', '.join(parts)}" if parts else None


__all__ = ["AGENT_PAGES", "CHECKED_INSTALLATIONS", "FROM_EARLIER", "FROM_NG", "NO_PAGE", "OS_AGENTS_PATH",
           "PARENT_KEYS", "PagesKept", "ROUTES_FILE", "agent_page", "caller_of", "count_link", "forget_agent_pages",
           "forget_paths", "given_now", "in_app_path", "keeping_pages", "kept_page", "name_parents", "serving",
           "shown_page", "object_rows_of", "page_field", "page_path", "path_given", "remember_pages", "remember_path",
           "routes", "row_ui_path", "table_still_needed", "tally_said", "tallying", "ui_path_of"]
