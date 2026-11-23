"""Records NG public API answers into FakeNg replay fixtures. Nothing is sent without --live; live recording
needs sign-off from the orchestrator.

The NG key comes only from PYXBOT_AGENT_NG_OVERRIDE_API_KEY, never a CLI arg, so it can't leak into shell history."""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path
from typing import Any, Mapping, Sequence

_SRC = Path(__file__).resolve().parents[1] / "src"
if str(_SRC) not in sys.path:
    sys.path.insert(0, str(_SRC))

from pyxbotagent.core.clock import ManualClock, system_clock  # noqa: E402
from pyxbotagent.core.config import Config, ConfigError, load_config  # noqa: E402
from pyxbotagent.core.context import CallContext, Client  # noqa: E402
from pyxbotagent.core.errors import NgError, Refusal  # noqa: E402
from pyxbotagent.core.ids import new_uuid  # noqa: E402
from pyxbotagent.ngclient.factory import check_base_url  # noqa: E402
from pyxbotagent.ngclient.http import NgHttpClient, api_root_of, clean_path  # noqa: E402
from pyxbotagent.ngclient.recorder import RecordingNg  # noqa: E402

# Where a recording finds its NG key and, when --base-url is not given, the NG address.
OVERRIDE_KEY_VAR = "PYXBOT_AGENT_NG_OVERRIDE_API_KEY"
OVERRIDE_BASE_VAR = "PYXBOT_AGENT_NG_OVERRIDE_BASE_URL"
# Matches the test samples' time zone, so a replay matches.
DEFAULT_TIMEZONE = "Europe/Prague"


class PlanError(ValueError):
    """The plan or the script is not one."""


def _say(text: str) -> None:
    print(f"[record_ng] {text}", file=sys.stderr)


def read_plan(path: str | Path) -> list[dict[str, Any]]:
    """The requests of a plan file, checked."""
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    items = data.get("requests") if isinstance(data, dict) else data
    if not isinstance(items, list) or not items:
        raise PlanError("a plan is {\"requests\": [...]} with at least one request")
    out = []
    for number, item in enumerate(items, 1):
        if not isinstance(item, dict):
            raise PlanError(f"request {number} is not an object")
        method = str(item.get("method") or "").upper()
        if method not in ("GET", "POST"):
            raise PlanError(f"request {number}: method is GET or POST, not {item.get('method')!r}")
        unknown = set(item) - {"method", "path", "params", "body", "note"}
        if unknown:
            raise PlanError(f"request {number}: unknown fields {sorted(unknown)}")
        try:
            path = clean_path(str(item.get("path") or ""))
        except ValueError as exc:
            raise PlanError(f"request {number}: {exc}") from None
        if method == "GET" and item.get("body") is not None:
            raise PlanError(f"request {number}: a GET carries params, not a body")
        if method == "POST" and item.get("params") is not None:
            raise PlanError(f"request {number}: a POST carries a body, not params")
        if item.get("params") is not None and not isinstance(item["params"], dict):
            raise PlanError(f"request {number}: params is an object")
        out.append({"method": method, "path": path, "params": item.get("params"), "body": item.get("body"),
                    "note": item.get("note")})
    return out


def read_script(path: str | Path) -> dict[str, Any]:
    """The tool calls of a script file, checked."""
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    calls = data.get("calls") if isinstance(data, dict) else None
    if not isinstance(calls, list) or not calls:
        raise PlanError("a script is {\"calls\": [{\"tool\": ..., \"args\": {...}}, ...]}")
    for number, call in enumerate(calls, 1):
        if not isinstance(call, dict) or not isinstance(call.get("tool"), str) \
                or not isinstance(call.get("args", {}), dict):
            raise PlanError(f"call {number} is not {{\"tool\": name, \"args\": {{...}}}}")
    return {"sentence": data.get("sentence"), "timezone": data.get("timezone") or DEFAULT_TIMEZONE,
            "calls": [{"tool": call["tool"], "args": call.get("args", {}), "sentence": call.get("sentence")}
                      for call in calls]}


def live_client(config: Config, *, base_url: str | None, insecure: bool, timeout_s: float | None,
                environ: Mapping[str, str] | None = None, transport: Any = None) -> tuple[NgHttpClient, str]:
    """The client a recording speaks through, and its key (to check the file against)."""
    env = os.environ if environ is None else environ
    key = (env.get(OVERRIDE_KEY_VAR) or "").strip()
    if not key:
        raise ConfigError(f"{OVERRIDE_KEY_VAR} is not set")
    base = check_base_url(base_url or (env.get(OVERRIDE_BASE_VAR) or "").strip() or config.ng_base_url)
    client = NgHttpClient(base, key, timeout_s=timeout_s or config.ng_timeout_s,
                          wide_timeout_s=config.ng_wide_timeout_s, insecure=insecure, source="env-override",
                          transport=transport)
    return client, key


def record_requests(recorder: RecordingNg, plan: list[dict[str, Any]]) -> dict[str, int]:
    counts = {"answered": 0, "refused": 0}
    for item in plan:
        try:
            if item["method"] == "GET":
                recorder.get(item["path"], item["params"])
            else:
                recorder.post(item["path"], item["body"])
            counts["answered"] += 1
            _say(f"{item['method']} {item['path']}: answered")
        except NgError as exc:
            counts["refused"] += 1
            _say(f"{item['method']} {item['path']}: {exc.status or '-'} {exc.kind} (recorded as an error)")
        recorder.note_last(item.get("note"))
    return counts


def record_tools(recorder: RecordingNg, script: dict[str, Any], *, config: Config, clock: ManualClock,
                 registry: Any = None, catalog: Any = None) -> dict[str, int]:
    from pyxbotagent.core.protocols import ToolCtx
    from pyxbotagent.core.runtime import find_entry
    from pyxbotagent.testing import MemoryStore, StaticCatalog
    from pyxbotagent.tools.registry import REGISTRY, load_tool_modules

    if registry is None:
        load_tool_modules()
        registry = REGISTRY
    if catalog is None:
        load_catalog = find_entry("pyxbotagent.catalog", "load_catalog")
        if load_catalog is not None:
            catalog = load_catalog(config)
        else:
            _say("no agent catalog is installed: the tools see an empty catalog")
            catalog = StaticCatalog()
    now = clock()
    ctx = CallContext(installation_id="record-ng", user_id=1, thread_id=new_uuid(), timezone=script["timezone"],
                      channel="dev", client=Client(kind="dev", name="record_ng"), issued_at=now,
                      expires_at=now + config.context_max_lifetime_s * 1000)
    store = MemoryStore(clock=clock)
    store.open_thread(ctx)
    counts = {"answered": 0, "refused": 0}
    for call in script["calls"]:
        sentence = call.get("sentence") or script.get("sentence")
        tctx = ToolCtx(call=ctx, sentence=sentence, catalog=catalog, now=clock)
        outcome = registry.call(call["tool"], tctx, store, recorder, call["args"])
        if outcome.ok:
            counts["answered"] += 1
            _say(f"{call['tool']}: answered, refs {outcome.refs_out() or '-'}")
        else:
            counts["refused"] += 1
            _say(f"{call['tool']}: refused {outcome.refusal_code}: {outcome.refusal.message}")
    return counts


def _parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Record NG public API answers for the agent replay tests.")
    sub = parser.add_subparsers(dest="mode", required=True)
    for name, source, helptext in (("requests", "--plan", "a plan file of requests"),
                                   ("tools", "--script", "a script of tool calls")):
        one = sub.add_parser(name, help=f"record from {helptext}")
        one.add_argument(source, required=True, dest="source", help=helptext)
        one.add_argument("--out", required=True, help="the replay file to write (tests/fixtures/ng/<set>/...)")
        one.add_argument("--live", action="store_true", help="really call NG; without it the plan is only listed")
        one.add_argument("--force", action="store_true", help="replace an existing file")
        one.add_argument("--base-url", default=None,
                         help=f"NG address (else {OVERRIDE_BASE_VAR}, else PYXBOT_AGENT_NG_BASE_URL)")
        one.add_argument("--insecure", action="store_true", help="skip the certificate check (lab NG)")
        one.add_argument("--timeout", type=float, default=None, help="seconds per call (default: 40)")
        one.add_argument("--note", default=None, help="a sentence about the set, kept in the file's meta")
    return parser


def main(argv: Sequence[str] | None = None, *, environ: Mapping[str, str] | None = None, transport: Any = None,
         registry: Any = None, catalog: Any = None) -> int:
    args = _parser().parse_args(argv)
    env = dict(os.environ if environ is None else environ)
    try:
        config = load_config(env)
        plan = read_plan(args.source) if args.mode == "requests" else None
        script = read_script(args.source) if args.mode == "tools" else None
    except (ConfigError, PlanError, OSError, ValueError) as exc:
        _say(str(exc))
        return 2
    out = Path(args.out)
    if out.exists() and not args.force:
        _say(f"{out} exists; pass --force to replace it")
        return 2
    if not args.live:
        if plan is not None:
            for item in plan:
                payload = item["params"] if item["method"] == "GET" else item["body"]
                _say(f"would ask {item['method']} {item['path']} {json.dumps(payload, ensure_ascii=False)}")
        else:
            for call in script["calls"]:
                _say(f"would run {call['tool']} {json.dumps(call['args'], ensure_ascii=False)}")
        _say("nothing was sent: add --live to record (on the orchestrator's word only)")
        return 0
    try:
        client, key = live_client(config, base_url=args.base_url, insecure=args.insecure, timeout_s=args.timeout,
                                  environ=env, transport=transport)
    except (ConfigError, Refusal) as exc:
        _say(getattr(exc, "message", None) or str(exc))
        return 2
    clock = ManualClock(system_clock())
    recorder = RecordingNg(client, clock=clock)
    _say(f"recording live from {client.api_root}")
    try:
        with client:
            if plan is not None:
                counts = record_requests(recorder, plan)
            else:
                counts = record_tools(recorder, script, config=config, clock=clock, registry=registry,
                                      catalog=catalog)
    except KeyboardInterrupt:
        _say("stopped; nothing was written")
        return 130
    meta: dict[str, Any] = {"recorded_by": "pyxbotagent/tools/record_ng.py", "mode": args.mode, "now_ms": clock(),
                            "api_root": api_root_of(client.api_root), **counts}
    if args.note:
        meta["note"] = args.note
    if script is not None:
        meta.update({"sentence": script["sentence"], "timezone": script["timezone"], "calls": script["calls"]})
    try:
        written = recorder.write(out, meta=meta, secrets=[key], overwrite=args.force)
    except (ValueError, OSError) as exc:
        _say(str(exc))
        return 1
    _say(f"wrote {written} recordings to {out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
