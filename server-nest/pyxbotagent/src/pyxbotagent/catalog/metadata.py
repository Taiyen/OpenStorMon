"""NG's definitions (classes, platforms, kinds, metrics, properties), cached in process memory only - metadata
about what can be monitored, never data about objects. An entry lives a day, or - with check_revisions on - is
invalidated by NG's definitions-revision fingerprint (polled at most once a minute per installation):
kinds/metrics/properties reset per revision, classes/platforms are re-read on the same interval, and a legacy NG
with no revision endpoint uses LEGACY_TTL_MS instead."""

from __future__ import annotations

import threading
from collections import OrderedDict
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Iterable, Mapping

from ..core.bounds import sha256_of
from ..core.clock import Clock, system_clock
from ..core.context import CallContext
from ..core.errors import NgError, Refusal
from ..core.protocols import NgClient

DAY_MS = 86_400_000
#: At most this many metadata entries (distinct keys) are kept; the least recently used goes first.
MAX_ENTRIES = 32
#: How many kind lists are read side by side when every platform's kinds are needed at once.
KIND_WORKERS = 8
#: How often NG's definitions revision is asked while the chat is in use, per installation (seconds).
REVISION_EVERY_S = 60.0
#: How long an NG without a version to ask (an older NG) has its definitions trusted before they are read again.
LEGACY_TTL_MS = 10 * 60 * 1000
#: How long a read of a definition another call has already started is waited for before reading it anew.
SHARED_READ_WAIT_S = 30.0


def _unwrap(answer: Any) -> Any:
    """NG's {statusCode, data} envelope, where a client left it on."""
    if isinstance(answer, dict) and "data" in answer and set(answer) <= {"statusCode", "data", "message"}:
        return answer["data"]
    return answer


def _rows(answer: Any) -> list[dict[str, Any]]:
    data = _unwrap(answer)
    return [dict(row) for row in data if isinstance(row, dict)] if isinstance(data, list) else []


def _plain_key(value: Any) -> str | None:
    """An NG key fit for a path segment (letters, digits, '_' and '-'); anything else is not asked for."""
    text = str(value or "")
    return text if text and all(ch.isascii() and (ch.isalnum() or ch in "_-") for ch in text) else None


def _iso(ms: int) -> str:
    return datetime.fromtimestamp(ms / 1000, tz=timezone.utc).isoformat().replace("+00:00", "Z")


def classes_path() -> str:
    return "architecture/classes"


def hw_types_path(class_: str) -> str:
    return f"architecture/class/{class_}/hw_types"


def subsystems_path(class_: str, platform: str) -> str:
    return f"architecture/class/{class_}/hw_type/{platform}/subsystems"


def grain_path(class_: str, platform: str, kind: str, what: str) -> str:
    return f"architecture/class/{class_}/hw_type/{platform}/subsystem/{kind}/{what}"


def version_path() -> str:
    return "architecture/metadata/version"


class Definitions:
    """Kinds, metrics and properties as NG defines them, for one installation and one revision of its definitions
    (or, without revisions, for one entry). Two calls that need the same definition at once share one read."""

    def __init__(self) -> None:
        self.kinds: dict[str, list[dict[str, Any]]] = {}
        self.metrics: dict[str, list[dict[str, Any]]] = {}
        self.properties: dict[str, list[dict[str, Any]]] = {}
        #: platform/kind -> the stored columns NG withholds, with its reasons (an NG that names its revision).
        self.withheld: dict[str, list[dict[str, Any]]] = {}
        #: platform/kind -> the chart, tab and table titles on NG's pages, each with the metrics it draws.
        self.charts: dict[str, list[dict[str, Any]]] = {}
        #: (platform, kind, measure kind, key) -> whether NG declares a key the catalog binds, once per revision.
        self.catalog_checked: dict[tuple[str, str, str, str], bool] = {}
        self.lock = threading.Lock()
        self._reading: dict[tuple[int, str], threading.Event] = {}

    def load(self, table: dict[str, list[dict[str, Any]]], key: str,
             read: Any) -> list[dict[str, Any]]:
        """The definition `key` of `table`: held, or read once by `read()` while other calls for it wait. A read
        that fails is not kept; a waiting call then reads for itself."""
        slot = (id(table), key)
        with self.lock:
            held = table.get(key)
            if held is not None:
                return [dict(row) for row in held]
            waiting = self._reading.get(slot)
            if waiting is None:
                waiting = self._reading[slot] = threading.Event()
                mine = True
            else:
                mine = False
        if not mine:
            waiting.wait(SHARED_READ_WAIT_S)
            with self.lock:
                held = table.get(key)
            if held is not None:
                return [dict(row) for row in held]
            rows = read()
            with self.lock:
                table.setdefault(key, rows)
            return [dict(row) for row in rows]
        try:
            rows = read()
            with self.lock:
                table.setdefault(key, rows)
            return [dict(row) for row in rows]
        finally:
            with self.lock:
                self._reading.pop(slot, None)
            waiting.set()


@dataclass
class RevisionState:
    """An installation's definitions revision: mode (versioned/legacy/unknown), the revision, when it was last
    checked, and the tag its definitions are kept under."""

    mode: str
    revision: str | None
    checked_at: int
    tag: str
    failed: str | None = None


@dataclass
class MetadataEntry:
    """One cache key's definitions: classes and platforms read at once, the rest filled on first use. With
    revision checks, `definitions` is shared by every entry of the same installation and revision."""

    cache_key: str
    fetched_at: int
    expires_at: int
    classes: list[dict[str, Any]]
    platforms: list[dict[str, Any]]
    definitions: Definitions = field(default_factory=Definitions, repr=False, compare=False)
    installation: str = ""
    tag: str = ""

    @property
    def kinds(self) -> dict[str, list[dict[str, Any]]]:
        return self.definitions.kinds

    @property
    def metrics(self) -> dict[str, list[dict[str, Any]]]:
        return self.definitions.metrics

    @property
    def properties(self) -> dict[str, list[dict[str, Any]]]:
        return self.definitions.properties

    @property
    def lock(self) -> threading.Lock:
        return self.definitions.lock

    def class_of(self, platform: str) -> str | None:
        for row in self.platforms:
            if row.get("hw_type") == platform:
                return row.get("class")
        return None


class NgMetadataCache:
    """The process-wide cache. `view(ctx, ng)` answers the metadata the calling user sees. Revision checks are off
    unless `revision_every_s` is given (or check_revisions switches them on): an entry then lives a day."""

    def __init__(self, *, clock: Clock = system_clock, ttl_ms: int = DAY_MS, max_entries: int = MAX_ENTRIES,
                 kind_workers: int = KIND_WORKERS, revision_every_s: float | None = None,
                 legacy_ttl_ms: int = LEGACY_TTL_MS) -> None:
        self._clock = clock
        self._ttl_ms = int(ttl_ms)
        self._max_entries = int(max_entries)
        self._kind_workers = max(1, int(kind_workers))
        self._entries: OrderedDict[str, MetadataEntry] = OrderedDict()
        #: user -> (the key of their entry, when what they see was read)
        self._users: dict[tuple[str, int], tuple[str, int]] = {}
        self._lock = threading.Lock()
        self._every_ms: int | None = None
        self._legacy_ttl_ms = int(legacy_ttl_ms)
        self._revisions: dict[str, RevisionState] = {}
        #: (installation, tag) -> the definitions kept under it and when they were started
        self._definitions: dict[tuple[str, str], tuple[Definitions, int]] = {}
        self._checking: dict[str, threading.Lock] = {}
        if revision_every_s is not None:
            self.check_revisions(revision_every_s)

    def check_revisions(self, every_s: float | None = REVISION_EVERY_S) -> None:
        """Ask NG for its definitions revision at most every `every_s` seconds per installation while in use, and
        read again what users see after the same interval; None switches the checks off."""
        with self._lock:
            self._every_ms = None if every_s is None else max(1, int(float(every_s) * 1000))

    @property
    def checks_revisions(self) -> bool:
        return self._every_ms is not None

    def _revision_of(self, installation: str, ng: NgClient, now: int) -> RevisionState:
        """The revision state of an installation, asked of NG when the last answer is older than the interval.
        One call per installation asks at a time; the others wait and take its answer."""
        every = self._every_ms or 0
        with self._lock:
            state = self._revisions.get(installation)
            if state is not None and now - state.checked_at < every:
                return state
            gate = self._checking.setdefault(installation, threading.Lock())
        with gate:
            with self._lock:
                state = self._revisions.get(installation)
                if state is not None and now - state.checked_at < every:
                    return state
            fresh = self._ask_revision(ng, now, state)
            with self._lock:
                self._revisions[installation] = fresh
                if state is not None and state.tag != fresh.tag:
                    # a new revision: what users see is read again with the new definitions
                    for key in [key for key, entry in self._entries.items() if entry.installation == installation]:
                        self._entries.pop(key, None)
                    for pair in [pair for pair in self._definitions if pair[0] == installation
                                 and pair[1] != fresh.tag]:
                        self._definitions.pop(pair, None)
            return fresh

    @staticmethod
    def _ask_revision(ng: NgClient, now: int, before: RevisionState | None) -> RevisionState:
        try:
            answer = _unwrap(ng.get(version_path()))
        except NgError as exc:
            if exc.status in (404, 405):
                # an older NG: no version to ask, so its definitions are trusted for a limited time
                return RevisionState(mode="legacy", revision=None, checked_at=now, tag="legacy")
            return RevisionState(mode="unknown", revision=before.revision if before else None, checked_at=now,
                                 tag=before.tag if before else "unknown",
                                 failed=f"NG answered {exc.status}" if exc.status else f"NG did not answer ({exc.kind})")
        except Refusal as exc:
            return RevisionState(mode="unknown", revision=before.revision if before else None, checked_at=now,
                                 tag=before.tag if before else "unknown", failed=exc.code)
        revision = answer.get("definitions_revision") if isinstance(answer, dict) else None
        if not isinstance(revision, str) or not revision.strip():
            return RevisionState(mode="unknown", revision=before.revision if before else None, checked_at=now,
                                 tag=before.tag if before else "unknown", failed="NG answered no revision")
        revision = revision.strip()
        return RevisionState(mode="versioned", revision=revision, checked_at=now, tag=f"rev:{revision}")

    def _definitions_for(self, installation: str, state: RevisionState, now: int) -> Definitions:
        """Definitions of an installation under its revision (called under the lock); without a revision to go by
        they restart once older than the legacy TTL."""
        held = self._definitions.get((installation, state.tag))
        if held is not None and (state.mode == "versioned" or now - held[1] < self._legacy_ttl_ms):
            return held[0]
        fresh = Definitions()
        self._definitions[(installation, state.tag)] = (fresh, now)
        return fresh

    def diagnostics(self) -> dict[str, Any]:
        """Health-page summary: whether/how often revisions are checked and the mode counts - never an
        installation, user or key."""
        with self._lock:
            modes: dict[str, int] = {}
            failed = 0
            for state in self._revisions.values():
                modes[state.mode] = modes.get(state.mode, 0) + 1
                failed += 1 if state.failed else 0
            return {"revision_checks": (f"every {self._every_ms / 1000:g} s" if self._every_ms else "off"),
                    "installations_by_mode": modes, "last_check_failed": failed,
                    "legacy_refresh_s": self._legacy_ttl_ms // 1000, "entries": len(self._entries)}

    def _live(self, key: str | None, now: int) -> MetadataEntry | None:
        entry = self._entries.get(key) if key else None
        if entry is None:
            return None
        if entry.expires_at <= now:
            self._entries.pop(entry.cache_key, None)
            return None
        self._entries.move_to_end(entry.cache_key)
        return entry

    def _read_top(self, ng: NgClient) -> tuple[list[dict[str, Any]], list[dict[str, Any]], str]:
        """Classes and the platforms of every class in use, and the key they digest to. NG 404s hw_types of an
        unused class, so it's kept in the list but its platforms aren't fetched; the whole classes answer still
        feeds the key, so a class coming into use starts a new entry."""
        classes = _rows(ng.get(classes_path()))
        answers: dict[str, list[dict[str, Any]]] = {}
        platforms: list[dict[str, Any]] = []
        for row in classes:
            class_ = _plain_key(row.get("class"))
            if class_ is None or row.get("active") is False:
                continue
            listed = _rows(ng.get(hw_types_path(class_)))
            answers[class_] = listed
            for one in listed:
                if _plain_key(one.get("hw_type")):
                    platforms.append({**one, "class": one.get("class") or class_})
        return classes, platforms, sha256_of({"classes": classes, "hw_types": answers})

    def entry(self, ctx: CallContext, ng: NgClient) -> MetadataEntry:
        """The entry for the calling user: the one they were last given while still live and up to date, else read
        NG's classes and platforms and take (or make) the entry of that key."""
        installation = str(ctx.installation_id)
        user = (installation, int(ctx.user_id))
        now = int(self._clock())
        state = self._revision_of(installation, ng, now) if self._every_ms is not None else None
        with self._lock:
            pointer = self._users.get(user)
            held = self._live(pointer[0], now) if pointer is not None else None
            if held is not None and state is not None and (
                    held.tag != state.tag or now - pointer[1] >= (self._every_ms or 0)):
                held = None  # a new revision, or what the user sees is due to be read again
        if held is not None:
            return held
        classes, platforms, key = self._read_top(ng)
        ttl = self._ttl_ms
        tag = ""
        if state is not None:
            tag = state.tag
            key = sha256_of({"answers": key, "installation": installation, "definitions": tag})
            if state.mode != "versioned":
                ttl = min(ttl, self._legacy_ttl_ms)
        with self._lock:
            entry = self._live(key, now)
            if entry is None:
                definitions = (self._definitions_for(installation, state, now) if state is not None
                               else Definitions())
                entry = MetadataEntry(cache_key=key, fetched_at=now, expires_at=now + ttl, classes=classes,
                                      platforms=platforms, definitions=definitions,
                                      installation=installation if state is not None else "", tag=tag)
                self._entries[key] = entry
                while len(self._entries) > self._max_entries:
                    self._entries.popitem(last=False)
            self._users[user] = (key, now)
            return entry

    def view(self, ctx: CallContext, ng: NgClient) -> "MetadataView":
        return MetadataView(self.entry(ctx, ng), ng, kind_workers=self._kind_workers)

    def forget(self, ctx: CallContext | None = None) -> None:
        """Drop one user's pointer (the next question re-reads the key), or everything."""
        with self._lock:
            if ctx is None:
                self._entries.clear()
                self._users.clear()
                self._revisions.clear()
                self._definitions.clear()
            else:
                self._users.pop((str(ctx.installation_id), int(ctx.user_id)), None)

    def keys(self) -> list[str]:
        with self._lock:
            return list(self._entries)


class MetadataView:
    """One user's metadata through one NG client. Reads it makes go through that client and are cached in the
    shared entry."""

    def __init__(self, entry: MetadataEntry, ng: NgClient, *, kind_workers: int = KIND_WORKERS) -> None:
        self.entry = entry
        self._ng = ng
        self._kind_workers = kind_workers

    @property
    def version(self) -> str:
        """The cache key: what a measure ref records as the NG metadata it was read from."""
        return self.entry.cache_key

    def classes(self) -> list[dict[str, Any]]:
        return [dict(row) for row in self.entry.classes]

    def platforms(self) -> list[dict[str, Any]]:
        return [dict(row) for row in self.entry.platforms]

    def platform_keys(self) -> list[str]:
        return [str(row["hw_type"]) for row in self.entry.platforms]

    def platform_names(self) -> dict[str, str]:
        """hw_type -> NG's display label (a platform without a label is left out)."""
        return {str(row["hw_type"]): str(row["label"]).strip() for row in self.entry.platforms
                if str(row.get("label") or "").strip()}

    def class_of(self, platform: str) -> str | None:
        return self.entry.class_of(platform)

    def kinds(self, platform: str) -> list[dict[str, Any]]:
        """The kinds of one platform as NG lists them ({subsystem, label}); empty for a platform NG did not list."""
        with self.entry.lock:
            held = self.entry.kinds.get(platform)
        if held is not None:
            return [dict(row) for row in held]
        class_ = _plain_key(self.class_of(platform))
        if class_ is None or _plain_key(platform) is None:
            return []
        return self.entry.definitions.load(
            self.entry.kinds, platform,
            lambda: [row for row in _rows(self._ng.get(subsystems_path(class_, platform)))
                     if _plain_key(row.get("subsystem"))])

    def kind_keys(self, platform: str) -> list[str]:
        return [str(row["subsystem"]) for row in self.kinds(platform)]

    def kinds_by_platform(self, platforms: Iterable[str] | None = None) -> dict[str, list[str]]:
        """Kind keys per platform, for every platform (or the ones given); the missing lists are read side by
        side, a few at a time."""
        wanted = list(platforms) if platforms is not None else self.platform_keys()
        with self.entry.lock:
            missing = [one for one in wanted if one not in self.entry.kinds]
        if len(missing) > 1 and self._kind_workers > 1:
            with ThreadPoolExecutor(max_workers=min(self._kind_workers, len(missing))) as pool:
                list(pool.map(self.kinds, missing))
        else:
            for one in missing:
                self.kinds(one)
        return {one: self.kind_keys(one) for one in wanted}

    def kind_label(self, platform: str, kind: str) -> str | None:
        for row in self.kinds(platform):
            if row.get("subsystem") == kind:
                label = str(row.get("label") or "").strip()
                return label or None
        return None

    def _grain(self, platform: str, kind: str, what: str, store: dict[str, list[dict[str, Any]]],
               params: dict[str, Any] | None, *, none_when: tuple[int, ...] = ()) -> list[dict[str, Any]]:
        grain = f"{platform}/{kind}"
        with self.entry.lock:
            held = store.get(grain)
        if held is not None:
            return [dict(row) for row in held]
        class_ = _plain_key(self.class_of(platform))
        if class_ is None or _plain_key(platform) is None or _plain_key(kind) is None:
            return []

        def read() -> list[dict[str, Any]]:
            try:
                return _rows(self._ng.get(grain_path(class_, platform, kind, what), params))
            except NgError as exc:
                if exc.status in none_when:
                    return []
                raise

        return self.entry.definitions.load(store, grain, read)

    def metrics(self, platform: str, kind: str) -> list[dict[str, Any]]:
        """Metric definitions of a grain as NG gives them ({metric, label, shortcut, unit, ...}); a newer NG also
        states family, grain_default and family_default."""
        return self._grain(platform, kind, "metrics", self.entry.metrics, None)

    @property
    def versioned(self) -> bool:
        """True when NG names a definitions revision for this entry (then it also states withheld columns and
        property value sets)."""
        return self.entry.tag.startswith("rev:")

    def withheld(self, platform: str, kind: str) -> list[dict[str, Any]]:
        """Stored columns of a grain NG deliberately hides from metrics, with its reason; only for an NG that
        names its revision."""
        if not self.versioned:
            return []
        try:
            return self._grain(platform, kind, "metrics/withheld", self.entry.definitions.withheld, None)
        except NgError as exc:
            if exc.status in (404, 405):
                return []
            raise

    def charts(self, platform: str, kind: str) -> list[dict[str, Any]]:
        """The chart, tab and table titles on NG's pages of a grain, each with the metrics it draws ({title, within,
        place, metrics: [{metric, subsystem}], children, total}); only for an NG that names its revision. An NG
        without the route (404/405) has none, and that is kept like an answer."""
        if not self.versioned:
            return []
        return self._grain(platform, kind, "charts", self.entry.definitions.charts, None, none_when=(404, 405))

    def properties(self, platform: str, kind: str) -> list[dict[str, Any]]:
        """Configuration properties of a grain, typed where NG's dictionary has type/unit/defaultPrefix."""
        return self._grain(platform, kind, "properties", self.entry.properties, {"typed": "true"})

    def snapshot(self) -> dict[str, Any]:
        """The entry for a trace or a test (never written to a file); `families` collects the families named on
        held metric rows, since NG publishes no family table of its own."""
        with self.entry.lock:
            kinds = {platform: [str(row["subsystem"]) for row in rows] for platform, rows in self.entry.kinds.items()}
            metrics = {grain: [dict(row) for row in rows] for grain, rows in self.entry.metrics.items()}
            properties = {grain: [dict(row) for row in rows] for grain, rows in self.entry.properties.items()}
            charts = {grain: [dict(row) for row in rows] for grain, rows in self.entry.definitions.charts.items()}
        families = sorted({str(row["family"]) for rows in metrics.values() for row in rows
                           if isinstance(row.get("family"), str) and row["family"]})
        return {
            "cache_key": self.entry.cache_key, "fetched_at": _iso(self.entry.fetched_at),
            "expires_at": self.entry.expires_at, "classes": self.classes(), "platforms": self.platforms(),
            "kinds_by_platform": kinds, "metrics_by_grain": metrics, "properties_by_grain": properties,
            "families": families, "charts_by_grain": charts,
        }


def grain_default_of(rows: Iterable[dict[str, Any]], key: str = "metric") -> str | None:
    """The kind's usual measure: the one row marked grain_default. None if no row is marked or several are (two
    usual measures decide nothing)."""
    marked = [row.get(key) for row in rows if row.get("grain_default") is True and isinstance(row.get(key), str)]
    return marked[0] if len(set(marked)) == 1 else None


def is_family_default(row: Mapping[str, Any]) -> bool:
    """Whether NG marks the row its family's usual metric on the kind (family_default, e.g. the usual unit of one
    traffic kept in bits and in bytes). An NG that doesn't state family_default yet said it with grain_default."""
    said = row.get("family_default")
    return said if isinstance(said, bool) else row.get("grain_default") is True


def family_default_of(rows: Iterable[Mapping[str, Any]], key: str = "metric") -> str | None:
    """The usual metric among rows of one family: the one row NG marks so (is_family_default); None if none or
    several are."""
    marked = [row.get(key) for row in rows if is_family_default(row) and isinstance(row.get(key), str)]
    return marked[0] if len(set(marked)) == 1 else None


#: The process cache; tests/tools with their own clock pass their own cache instead.
DEFAULT_CACHE = NgMetadataCache()


def check_service_revisions() -> None:
    """Switch the revision checks of the process cache on, as the service does when it starts."""
    DEFAULT_CACHE.check_revisions(REVISION_EVERY_S)


def metadata_for(ctx: CallContext, ng: NgClient, *, cache: NgMetadataCache | None = None) -> MetadataView:
    """The metadata the calling user sees, from the process cache unless another is given."""
    return (cache or DEFAULT_CACHE).view(ctx, ng)
