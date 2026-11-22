"""Checks that the raw NG API, the chat's tools and the same tools over MCP agree on a grain's metrics.

Nothing is sent without --live. The NG key comes only from PYXBOT_AGENT_NG_OVERRIDE_API_KEY; MCP calls also need
PYXBOT_AGENT_SERVICE_TOKEN, PYXBOT_AGENT_MCP_INSTALLATION_ID and PYXBOT_AGENT_MCP_USER_ID. This never calls the worker under active
manual testing (port 8610) - only a temporary one."""

from __future__ import annotations

import argparse
import dataclasses
import hashlib
import json
import os
import sys
import time
from pathlib import Path
from typing import Any, Iterable, Mapping, Protocol, Sequence
from urllib.parse import urlsplit

import httpx

_HERE = Path(__file__).resolve().parent
_SRC = _HERE.parents[0] / "src"
if str(_SRC) not in sys.path:
    sys.path.insert(0, str(_SRC))
if str(_HERE) not in sys.path:
    sys.path.insert(0, str(_HERE))

from pyxbotagent.core.config import ConfigError, load_config  # noqa: E402
from pyxbotagent.core.context import CallContext, Client  # noqa: E402
from pyxbotagent.core.errors import NgError, Refusal  # noqa: E402
from pyxbotagent.core.ids import new_uuid  # noqa: E402
from pyxbotagent.core.protocols import ToolCtx  # noqa: E402
from pyxbotagent.core.runtime import find_entry  # noqa: E402
from pyxbotagent.catalog.metadata import grain_path  # noqa: E402
from pyxbotagent.testing import MemoryStore, StaticCatalog  # noqa: E402
from pyxbotagent.tools.registry import REGISTRY, load_tool_modules  # noqa: E402

import record_ng  # noqa: E402  (reuses record_ng's NG client bootstrap)

DEFAULT_TIMEZONE = "Europe/Prague"
# The temporary agent worker this script speaks MCP to by default.
DEFAULT_XBOT_BASE_URL = "http://127.0.0.1:8612"
# Never called: the worker a person is testing by hand.
FORBIDDEN_WORKER_PORT = 8610
DEFAULT_OUT_DIR = _HERE.parents[0] / "reports" / "metadata-m4-2026-09-27"
MCP_INSTALLATION_VAR = "PYXBOT_AGENT_MCP_INSTALLATION_ID"
MCP_USER_VAR = "PYXBOT_AGENT_MCP_USER_ID"
MCP_GROUPS_VAR = "PYXBOT_AGENT_MCP_GROUP_IDS"
MCP_TIMEZONE_VAR = "PYXBOT_AGENT_MCP_TIMEZONE"
# How long the McpCaller this script sends says its own claim is good for; only this run reads it.
CALLER_LIFETIME_MS = 10 * 60 * 1000

# Example pilot grains; not guaranteed to exist on this installation - swap via --grains.
PILOT_GRAINS = ("tape/ibmts4500/drive", "tape/ibmts4500/device", "tape/ibmts4500/logicallibrary",
                "virtualization/vmware/esxi", "storage/powerstore/volume")

TODAY = {"kind": "calendar", "calendar": "today"}


def _say(text: str) -> None:
    print(f"[verify_metadata_paths] {text}", file=sys.stderr)


def _text(value: Any) -> str | None:
    text = str(value).strip() if value is not None else ""
    return text or None


@dataclasses.dataclass(frozen=True)
class GrainSpec:
    """One NG grain, as the plan's pilot list writes it: class/platform/kind."""

    class_: str
    platform: str
    kind: str

    @classmethod
    def parse(cls, text: str) -> "GrainSpec":
        parts = text.strip().split("/")
        if len(parts) != 3 or not all(parts):
            raise ValueError(f"a grain is class/platform/kind, not {text!r}")
        return cls(class_=parts[0], platform=parts[1], kind=parts[2])

    def __str__(self) -> str:
        return f"{self.class_}/{self.platform}/{self.kind}"

    def scope(self) -> dict[str, str]:
        return {"class": self.class_, "platform": self.platform, "kind": self.kind}


def read_grains(path: str | Path) -> list[GrainSpec]:
    """A plan file's grains: {"grains": ["class/platform/kind", ...]}."""
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    items = data.get("grains") if isinstance(data, dict) else data
    if not isinstance(items, list) or not items:
        raise ValueError('a grains file is {"grains": ["class/platform/kind", ...]}, at least one')
    return [GrainSpec.parse(str(one)) for one in items]


@dataclasses.dataclass(frozen=True)
class MeasureRow:
    """One metric as one road told it; `ref` is only set for chat/MCP, `grain_default` only ever from the API road."""

    key: str
    label: str | None = None
    unit: str | None = None
    family: str | None = None
    grain_default: bool | None = None
    ref: str | None = None


@dataclasses.dataclass
class PathResult:
    """What one road found for one grain; `incomplete` marks a road that couldn't be asked at all (open item,
    not a silent match)."""

    rows: dict[str, MeasureRow] = dataclasses.field(default_factory=dict)
    usual_keys: set[str] = dataclasses.field(default_factory=set)
    object_ref: str | None = None
    incomplete: str | None = None


@dataclasses.dataclass
class ReadCheck:
    read_metrics_ok: bool | None = None
    read_metrics_note: str | None = None
    read_series_ok: bool | None = None
    read_series_note: str | None = None


@dataclasses.dataclass
class GrainReport:
    grain: str
    api: PathResult
    chat: PathResult
    mcp: PathResult
    read: ReadCheck | None
    verdict: str  # "match" | "differ" | "empty" | "incomplete"
    problems: list[str] = dataclasses.field(default_factory=list)
    open_items: list[str] = dataclasses.field(default_factory=list)


def fetch_api_rows(ng: Any, grain: GrainSpec) -> dict[str, MeasureRow]:
    """The grain's metric rows straight from NG's metrics endpoint, no agent cache or tool code in between."""
    raw = ng.get(grain_path(grain.class_, grain.platform, grain.kind, "metrics"))
    rows: dict[str, MeasureRow] = {}
    for row in raw or []:
        key = _text(row.get("metric"))
        if not key:
            continue
        rows[key] = MeasureRow(key=key, label=_text(row.get("label")), unit=_text(row.get("unit")),
                               family=_text(row.get("family")), grain_default=row.get("grain_default") is True)
    return rows


class ToolCaller(Protocol):
    """Common shape for the chat road (in-process) and MCP road (HTTP), so collect_measures doesn't care which
    it's using."""

    def find_one_object(self, grain: GrainSpec) -> str | None:
        """One object of the grain, or None when NG (or this installation) has none live - a fact, not a failure."""

    def capabilities(self, object_ref: str, *, query: str | None) -> tuple[dict[str, Any] | None, str | None]:
        """The tool's JSON answer, or a refusal sentence - exactly one is not None."""


@dataclasses.dataclass
class InProcessCaller:
    """The chat road: the same tool registry a turn calls, on a live NG client, with no sentence and no model."""

    registry: Any
    tctx: ToolCtx
    store: Any
    ng: Any

    def find_one_object(self, grain: GrainSpec) -> str | None:
        outcome = self.registry.call("list_objects", self.tctx, self.store, self.ng, {"scope": grain.scope()})
        if not outcome.ok:
            return None
        refs = outcome.answer.to_json().get("refs_out", {}).get("object_refs", [])
        return refs[0]["ref"] if refs else None

    def capabilities(self, object_ref: str, *, query: str | None) -> tuple[dict[str, Any] | None, str | None]:
        args: dict[str, Any] = {"object_ref": object_ref, "kind_of": "metrics"}
        if query:
            args["query"] = query
        outcome = self.registry.call("capabilities", self.tctx, self.store, self.ng, args)
        if outcome.ok:
            assert outcome.answer is not None
            return outcome.answer.to_json(), None
        return None, outcome.refusal.message if outcome.refusal is not None else "refused"


@dataclasses.dataclass
class McpHttpCaller:
    """The MCP road: calls the same tools over POST /v1/mcp/call. One instance holds one tool context
    (begin_context in begin()), so its refs stay valid across its own later calls."""

    http: Any  # an httpx.Client (or, in a test, a Starlette TestClient) based at the agent
    token: str = dataclasses.field(repr=False)
    caller: dict[str, Any] = dataclasses.field(default_factory=dict)
    ng_api_key: str = dataclasses.field(repr=False, default="")
    context_id: str | None = None

    def _call(self, tool: str, args: dict[str, Any]) -> dict[str, Any]:
        payload = dict(args)
        if self.context_id is not None and tool != "begin_context":
            payload["context_id"] = self.context_id
        body = {"schema_version": "agent.mcp/1", "tool": tool, "arguments": payload, "caller": self.caller,
               "credentials": {"ng_api_key": self.ng_api_key, "ng_base_url": None, "model": None}}
        response = self.http.post("/v1/mcp/call", json=body, headers={"Authorization": f"Bearer {self.token}"})
        response.raise_for_status()
        return response.json()

    def begin(self) -> None:
        answer = self._call("begin_context", {})
        if answer["is_error"]:
            raise RuntimeError(f"begin_context was refused: {answer['body']['error']['message']}")
        self.context_id = answer["body"]["answer"]["context_id"]

    def find_one_object(self, grain: GrainSpec) -> str | None:
        answer = self._call("list_objects", {"scope": grain.scope()})
        if answer["is_error"]:
            return None
        refs = answer["body"]["answer"]["refs_out"]["object_refs"]
        return refs[0]["ref"] if refs else None

    def capabilities(self, object_ref: str, *, query: str | None) -> tuple[dict[str, Any] | None, str | None]:
        args: dict[str, Any] = {"object_ref": object_ref, "kind_of": "metrics"}
        if query:
            args["query"] = query
        answer = self._call("capabilities", args)
        if answer["is_error"]:
            return None, answer["body"]["error"]["message"]
        return answer["body"]["answer"], None


def _absorb(result: PathResult, answer: dict[str, Any], *, only_keys: set[str] | None) -> None:
    """Merges one capabilities answer into `result`; a key already held is left as-is, so a later, narrower
    query never overwrites it."""
    refs_out = answer.get("refs_out") or {}
    extras = answer.get("extras") or {}
    key_by_ref = {row.get("ref"): row.get("key") for row in refs_out.get("measure_refs") or []}
    for extra in extras.get("measures") or []:
        ref = extra.get("ref")
        key = key_by_ref.get(ref)
        if not key or key in result.rows or (only_keys is not None and key not in only_keys):
            continue
        result.rows[key] = MeasureRow(key=key, label=extra.get("label"), unit=extra.get("unit"),
                                      family=extra.get("family"), ref=ref)


def collect_measures(caller: ToolCaller, grain: GrainSpec, known_keys: Iterable[str],
                     usual_candidates: Iterable[str]) -> PathResult:
    """One road's reading of a grain: one query-free call, then one call per missing key (the key itself as the
    query), then a check that usual_measure agrees."""
    object_ref = caller.find_one_object(grain)
    if object_ref is None:
        return PathResult(incomplete=f"no live object of {grain} was found; capabilities was not asked")
    result = PathResult(object_ref=object_ref)
    known = list(dict.fromkeys(known_keys))
    answer, refusal = caller.capabilities(object_ref, query=None)
    if answer is None:
        result.incomplete = f"capabilities(query=None) was refused: {refusal}"
        return result
    _absorb(result, answer, only_keys=None)
    for key in (k for k in known if k not in result.rows):
        answer, refusal = caller.capabilities(object_ref, query=key)
        if answer is None:
            result.incomplete = f"capabilities(query={key!r}) was refused: {refusal}"
            return result
        _absorb(result, answer, only_keys={key})
    for key in dict.fromkeys(usual_candidates):
        answer, refusal = caller.capabilities(object_ref, query=key)
        if answer is None:
            result.incomplete = f"capabilities(query={key!r}) was refused: {refusal}"
            return result
        usual_ref = (answer.get("summary") or {}).get("usual_measure")
        row = result.rows.get(key)
        if usual_ref is not None and row is not None and usual_ref == row.ref:
            result.usual_keys.add(key)
    return result


def check_read(caller: McpHttpCaller, grain: GrainSpec, object_ref: str, measure_ref: str) -> ReadCheck:
    """Checks read_metrics and read_series both actually work, not just that the measure is offered."""
    metrics = caller._call("read_metrics", {"subject": {"scope": grain.scope()}, "measure_ref": measure_ref,
                                            "period": TODAY})
    series = caller._call("read_series", {"subject": {"object_ref": object_ref}, "measure_ref": measure_ref,
                                          "period": TODAY})
    return ReadCheck(
        read_metrics_ok=not metrics["is_error"],
        read_metrics_note=None if not metrics["is_error"] else metrics["body"]["error"]["message"],
        read_series_ok=not series["is_error"],
        read_series_note=None if not series["is_error"] else series["body"]["error"]["message"])


def compare_grain(grain: str, api: PathResult, chat: PathResult, mcp: PathResult,
                  read: ReadCheck | None) -> GrainReport:
    """Compares key sets, family/unit/usual_measure and the read check across all three roads; a road that
    couldn't be asked is an open item, not a match or a mismatch."""
    problems: list[str] = []
    open_items: list[str] = []
    for name, path in (("API", api), ("chat", chat), ("MCP", mcp)):
        if path.incomplete:
            open_items.append(f"{name}: {path.incomplete}")

    if not api.incomplete and not api.rows and not chat.rows and not mcp.rows \
            and not chat.incomplete and not mcp.incomplete:
        return GrainReport(grain=grain, api=api, chat=chat, mcp=mcp, read=read, verdict="empty",
                           open_items=open_items)

    if not api.incomplete:
        api_keys = set(api.rows)
        for name, path in (("chat", chat), ("MCP", mcp)):
            if path.incomplete:
                continue
            path_keys = set(path.rows)
            missing = api_keys - path_keys
            extra = path_keys - api_keys
            if missing:
                problems.append(f"{name} is missing {sorted(missing)} that the API lists for {grain}")
            if extra:
                problems.append(f"{name} lists {sorted(extra)} for {grain} that the API does not")
            for key in sorted(api_keys & path_keys):
                api_row, path_row = api.rows[key], path.rows[key]
                if path_row.family != api_row.family:
                    problems.append(f"{name}: {grain} {key} family is {path_row.family!r}, "
                                    f"the API says {api_row.family!r}")
                if path_row.unit != api_row.unit:
                    problems.append(f"{name}: {grain} {key} unit is {path_row.unit!r}, "
                                    f"the API says {api_row.unit!r}")
            expected_usual = {key for key in api.usual_keys if key in path_keys}
            seen_usual = {key for key in path.usual_keys if key in path_keys}
            if seen_usual != expected_usual:
                problems.append(f"{name} marks {sorted(seen_usual)} as {grain}'s usual measure, "
                                f"the API's grain_default says {sorted(expected_usual)}")

    if read is not None:
        if read.read_metrics_ok is False:
            problems.append(f"read_metrics on {grain} failed: {read.read_metrics_note}")
        if read.read_series_ok is False:
            problems.append(f"read_series on {grain} failed: {read.read_series_note}")

    if problems:
        verdict = "differ"
    elif open_items:
        verdict = "incomplete"
    else:
        verdict = "match"
    return GrainReport(grain=grain, api=api, chat=chat, mcp=mcp, read=read, verdict=verdict, problems=problems,
                       open_items=open_items)


def verify_grain(grain: GrainSpec, *, ng: Any, registry: Any, tctx: ToolCtx, store: Any,
                 mcp_caller: McpHttpCaller | None) -> GrainReport:
    """All three roads for one grain; `mcp_caller` is None only in tests of the API/chat roads alone."""
    api = PathResult()
    try:
        api.rows = fetch_api_rows(ng, grain)
        api.usual_keys = {key for key, row in api.rows.items() if row.grain_default}
    except NgError as exc:
        api.incomplete = f"the raw API call failed: {exc}"

    if api.incomplete:
        chat = PathResult(incomplete="the API road failed; the chat road was not asked")
        mcp = PathResult(incomplete="the API road failed; the MCP road was not asked")
    else:
        chat = collect_measures(InProcessCaller(registry, tctx, store, ng), grain, api.rows.keys(), api.usual_keys)
        mcp = (collect_measures(mcp_caller, grain, api.rows.keys(), api.usual_keys) if mcp_caller is not None
              else PathResult(incomplete="no MCP caller was given to this check"))

    read: ReadCheck | None = None
    if mcp_caller is not None and not mcp.incomplete and mcp.rows and mcp.object_ref is not None:
        key = next(iter(sorted(mcp.usual_keys)), None) or next(iter(sorted(mcp.rows)), None)
        if key is not None:
            read = check_read(mcp_caller, grain, mcp.object_ref, mcp.rows[key].ref or "")

    return compare_grain(str(grain), api, chat, mcp, read)


def _path_json(path: PathResult) -> dict[str, Any]:
    return {"rows": {key: dataclasses.asdict(row) for key, row in sorted(path.rows.items())},
            "usual_keys": sorted(path.usual_keys), "object_ref": path.object_ref, "incomplete": path.incomplete}


def report_json(report: GrainReport) -> dict[str, Any]:
    return {"grain": report.grain, "verdict": report.verdict, "problems": report.problems,
            "open_items": report.open_items, "api": _path_json(report.api), "chat": _path_json(report.chat),
            "mcp": _path_json(report.mcp),
            "read": dataclasses.asdict(report.read) if report.read is not None else None}


def render_summary(reports: Sequence[GrainReport]) -> str:
    lines = ["# The same metadata by three roads", "",
            "One row per grain: whether the raw NG API, the chat's own tools and the same tools over MCP name the "
            "same keys, families, units and usual measure, and whether a value could be read for it.", "",
            "| grain | verdict | problems | open items |", "|---|---|---|---|"]
    for report in reports:
        problems = "; ".join(report.problems) or "-"
        open_items = "; ".join(report.open_items) or "-"
        lines.append(f"| {report.grain} | {report.verdict} | {problems} | {open_items} |")
    counts = {verdict: sum(1 for r in reports if r.verdict == verdict)
             for verdict in ("match", "differ", "incomplete", "empty")}
    lines += ["", f"{len(reports)} grain(s): {counts['match']} match, {counts['differ']} differ, "
                 f"{counts['incomplete']} incomplete, {counts['empty']} empty."]
    return "\n".join(lines) + "\n"


def write_report(out_dir: Path, reports: Sequence[GrainReport]) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "summary.md").write_text(render_summary(reports), encoding="utf-8")
    (out_dir / "paths.json").write_text(
        json.dumps({"grains": [report_json(r) for r in reports]}, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8")


def _key_digest(key: str) -> str:
    """Nest's own formula (pyxbot-mcp.service.ts mcpApiKeyDigest): the agent is told this, never the key."""
    return hashlib.sha256(f"pyxbotagent-mcp-key/v1:{key}".encode("utf-8")).hexdigest()


def _parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Check that the raw NG API, the chat's tools and the same tools over MCP agree on a "
                   "grain's metrics, for a short pilot list of grains.")
    parser.add_argument("--grains", default=None,
                        help='a JSON file {"grains": ["class/platform/kind", ...]}; default: the pilot grains')
    parser.add_argument("--xbot-base-url", default=DEFAULT_XBOT_BASE_URL,
                        help=f"the agent to call over MCP (default: the temporary worker, "
                             f"{DEFAULT_XBOT_BASE_URL}); port {FORBIDDEN_WORKER_PORT} is refused outright")
    parser.add_argument("--out-dir", default=str(DEFAULT_OUT_DIR), help="where summary.md and paths.json are written")
    parser.add_argument("--live", action="store_true",
                        help="really call NG and the agent; without it, list what would run and stop")
    parser.add_argument("--base-url", default=None,
                        help=f"NG address (else {record_ng.OVERRIDE_BASE_VAR}, else PYXBOT_AGENT_NG_BASE_URL)")
    parser.add_argument("--insecure", action="store_true", help="skip the certificate check (a lab NG)")
    parser.add_argument("--timeout", type=float, default=None, help="seconds per call")
    return parser


def _read_pilot_grains(path: str | None) -> list[GrainSpec]:
    if path:
        return read_grains(path)
    return [GrainSpec.parse(one) for one in PILOT_GRAINS]


def main(argv: Sequence[str] | None = None, *, environ: Mapping[str, str] | None = None,
        ng_transport: Any = None, mcp_http: Any = None) -> int:
    args = _parser().parse_args(argv)
    env = dict(os.environ if environ is None else environ)
    try:
        grains = _read_pilot_grains(args.grains)
    except (OSError, ValueError) as exc:
        _say(str(exc))
        return 2

    if not args.live:
        _say(f"would check {len(grains)} grain(s): {', '.join(str(one) for one in grains)}")
        _say("would read NG's metrics endpoint directly, ask the chat's own tools in this process, and call "
            f"{args.xbot_base_url}/v1/mcp/call for the same tools")
        _say("nothing was sent: add --live to run this (only against an NG whose metric rows carry the family "
            "fields)")
        return 0

    port = urlsplit(args.xbot_base_url).port
    if port == FORBIDDEN_WORKER_PORT:
        _say(f"refusing {args.xbot_base_url}: port {FORBIDDEN_WORKER_PORT} is the worker a person is testing by "
            f"hand; this script only ever calls a temporary worker ({DEFAULT_XBOT_BASE_URL} by default)")
        return 2

    try:
        config = load_config(env)
    except ConfigError as exc:
        _say(str(exc))
        return 2
    if not config.service_token:
        _say("PYXBOT_AGENT_SERVICE_TOKEN is not set; the MCP road cannot be called")
        return 2
    installation_id = env.get(MCP_INSTALLATION_VAR)
    user_id_text = env.get(MCP_USER_VAR)
    if not installation_id or not user_id_text:
        _say(f"{MCP_INSTALLATION_VAR} and {MCP_USER_VAR} must name the installation and user this NG key belongs "
            f"to on the worker at {args.xbot_base_url}")
        return 2
    try:
        user_id = int(user_id_text)
    except ValueError:
        _say(f"{MCP_USER_VAR} is a number, not {user_id_text!r}")
        return 2
    group_ids = [int(one) for one in env.get(MCP_GROUPS_VAR, "").split(",") if one.strip()]
    timezone = env.get(MCP_TIMEZONE_VAR) or DEFAULT_TIMEZONE

    try:
        ng, key = record_ng.live_client(config, base_url=args.base_url, insecure=args.insecure,
                                        timeout_s=args.timeout, environ=env, transport=ng_transport)
    except (ConfigError, Refusal) as exc:
        _say(getattr(exc, "message", None) or str(exc))
        return 2

    now = int(time.time() * 1000)
    mcp_caller_fields = {"installation_id": installation_id, "user_id": user_id, "group_ids": group_ids,
                        "timezone": timezone, "api_key_digest": _key_digest(key),
                        "client": {"kind": "mcp-client", "name": "verify_metadata_paths", "version": None},
                        "issued_at": now, "expires_at": now + CALLER_LIFETIME_MS, "ui_base": None}
    http = mcp_http or httpx.Client(base_url=args.xbot_base_url, timeout=args.timeout or 60.0)

    load_tool_modules()
    registry = REGISTRY
    load_catalog = find_entry("pyxbotagent.catalog", "load_catalog")
    catalog = load_catalog(config) if load_catalog is not None else StaticCatalog()
    if load_catalog is None:
        _say("no agent catalog is installed: the tools see an empty catalog")

    reports: list[GrainReport] = []
    with ng:
        for grain in grains:
            ctx = CallContext(installation_id=installation_id, user_id=user_id, group_ids=group_ids,
                              thread_id=new_uuid(), timezone=timezone, channel="dev",
                              client=Client(kind="dev", name="verify_metadata_paths"), issued_at=now,
                              expires_at=now + config.context_max_lifetime_s * 1000)
            tctx = ToolCtx(call=ctx, sentence=None, catalog=catalog, now=lambda: now)
            store = MemoryStore(clock=lambda: now)
            store.open_thread(ctx)
            mcp_caller = McpHttpCaller(http=http, token=config.service_token, caller=mcp_caller_fields,
                                      ng_api_key=key)
            mcp_caller.begin()
            reports.append(verify_grain(grain, ng=ng, registry=registry, tctx=tctx, store=store,
                                        mcp_caller=mcp_caller))

    out_dir = Path(args.out_dir)
    write_report(out_dir, reports)
    for report in reports:
        tail = f" - {'; '.join(report.problems)}" if report.problems else \
            (f" ({'; '.join(report.open_items)})" if report.open_items else "")
        _say(f"{report.grain}: {report.verdict}{tail}")
    _say(f"wrote {out_dir / 'summary.md'} and {out_dir / 'paths.json'}")
    return 1 if any(report.verdict == "differ" for report in reports) else 0


if __name__ == "__main__":
    sys.exit(main())
