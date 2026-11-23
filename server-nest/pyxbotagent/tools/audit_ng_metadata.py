#!/usr/bin/env python3
"""Read-only audit of NG's metric and property metadata.

The audit joins what NG's build and sources state, per
(class, platform, kind, key), what is defined, what is stored, what is drawn, what the public
API returns and what client listings carry. Where they disagree it writes a finding with the
evidence it rests on and the NG source where a fix would belong. It never writes into NG, the
catalogs, the CSV exports or the extractors' default outputs: everything goes into one output
directory.

Sources (each run as its own stage; a stage that fails is reported as an extraction error and
the checks that need it are not run, so a broken extractor never looks like a missing metric):

* labels  - tools/read-ng-definitions.js over NG's build (server-nest/dist, no database):
            definitions as NG's MetadataRegistry publishes them plus every class-tree statement
            of a key, labels, units, precision, conflicts, cross-kind graphs, the
            class/platform/kind registry and NG's unit table;
* schemas - the same run: metric tables, columns, column types and aggregation rules from NG's
            entity schema registry;
* views   - tools/extract-product-metric-views.js and inventory-product-views.js, when present:
            graphs whose owner and members are proved, and every graph occurrence that is not
            proved. Without those scripts the stage is "unavailable": graph usage is not checked
            and the gate says so, but still decides on what it did check;
* api     - optional, read-only GETs of the public API for named scopes (metrics, typed
            properties, platform and kind labels); the key comes only from
            PYXBOT_AGENT_NG_OVERRIDE_API_KEY, the address from PYXBOT_AGENT_NG_OVERRIDE_BASE_URL;
* clients - optional: a CSV listing a client reads (--active-csv) and a client catalog JSON
            (--client-catalog). The chat reads NG's definitions live, so the gate names neither.

    cd server-nest/pyxbotagent
    .venv/bin/python tools/audit_ng_metadata.py \\
        --out-dir reports/ng-metadata-audit \\
        --api-scopes tape/ibmts4500/device,tape/ibmts4500/drive,tape/ibmts4500/logicallibrary

Outputs: inventory.csv, findings.csv, summary.md, manifest.json and the raw extractor outputs
under extract/.

Gate mode (local check before a build; no network, no model):

    .venv/bin/python tools/audit_ng_metadata.py --gate \\
        --baseline tools/ng-metadata-baseline/findings.csv --out-dir <scratch>

compares this run's findings with the accepted baseline by finding_id and exits 1 when the
change adds a finding of a class that blocks a definition (GATE_ROLES), when an extraction error
appears that the baseline does not have, or when a stage could not be read. It exits 3 without a
verdict only when nothing could be checked: the definition reader or NG's build is not there.
gate.md in the output directory names every new finding with the NG source where it gets fixed. A finding that is gone
passes with a note: the baseline is never corrected by the gate itself. --write-baseline replaces
it by hand after the difference in gate.md has been reviewed; tools/metadata_gate.sh is the one
command that runs the gate.
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import time
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from datetime import datetime, timezone
from functools import lru_cache
from pathlib import Path
from typing import Any, Iterable

TOOLS = Path(__file__).resolve().parent
ROOT = TOOLS.parent


def _find_server_nest(start: Path) -> Path:
    for parent in start.parents:
        if parent.name == "server-nest":
            return parent
    return start.parents[3]


SERVER_NEST = _find_server_nest(TOOLS)
REPO = SERVER_NEST.parent
SRC = SERVER_NEST / "src"

READER = TOOLS / "read-ng-definitions.js"
NG_DIST = SERVER_NEST / "dist"
# the build module the reader starts from; without it nothing of NG can be read
NG_BUILD_MARK = Path("service/metrics/MetadataRegistry.js")
VIEW_EXTRACTOR = TOOLS / "extract-product-metric-views.js"
VIEW_SOURCES = TOOLS / "product-view-sources.js"
VIEW_INVENTORY = TOOLS / "inventory-product-views.js"
VIEW_FILES = (VIEW_EXTRACTOR, VIEW_SOURCES, VIEW_INVENTORY)
DEFAULT_PILOT_EVIDENCE = TOOLS / "audit_ng_metadata_pilot_ts4500.json"
# without these nothing is checked; the view scripts are optional (their stage becomes "unavailable")
EXTRACTOR_FILES = (READER,)
# gate exit code when nothing could be checked: no verdict, never a pass
GATE_NOT_RUN = 3
API_KEY_VAR = "PYXBOT_AGENT_NG_OVERRIDE_API_KEY"
API_BASE_VAR = "PYXBOT_AGENT_NG_OVERRIDE_BASE_URL"

# Where each stage leaves its output inside <out>/extract/. --from-extracts reads the same layout.
LABELS_RAW = "labels/ng-labels.raw.json"
SCHEMAS_JSON = "ng-metric-schemas.json"
VIEWS_JSON = "product-metric-views.json"
OCCURRENCES_JSON = "view-occurrences/source-occurrences.json"
# left instead of the views output when the view scripts are not there, so a replay says the same
VIEWS_UNAVAILABLE_JSON = "product-metric-views.unavailable.json"
API_DIR = "api"

# Problem classes. The first nine are the plan's minimum; the next three come from the review
# of the plan; the rest name situations the join meets that none of those describe.
PROBLEMS = {
    "missing_definition": "a stored column, a drawn graph member or a child graph key has no metric definition in its kind",
    "missing_label": "a definition or property without any label",
    "unknown_unit": "a metric definition without a unit, or with a unit NG's unit table does not know",
    "unit_conflict": "two statements of the same key in the same kind disagree on unit or type, or the stored value's unit disagrees with the definition",
    "wrong_kind": "a key defined on one kind whose values are stored on another kind",
    "datatype_mismatch": "a non-numeric column in a metrics table, or a text value offered as a metric",
    "unpublished_definition": "a definition NG states on a page but does not return from its metric list",
    "unverified_calculation": "a published value whose source is not a stored column, or whose computation is not proven",
    "stale_client_listing": "a client listing (CSV export, client catalog) that disagrees with the current NG source",
    "missing_precision": "a published metric without Default Precision (NG falls back to 0 decimals)",
    "missing_enum_values": "a value with a closed set of states whose allowed values NG does not state",
    "missing_scope_label": "a class, platform or kind without a label",
    "label_conflict": "the same key in the same kind is named differently by two NG statements",
    "ambiguous_label": "two published metrics of one kind share the short label the public API returns",
    "undeclared_derivation": "a published `_max` companion whose relation to its base column the definition does not state",
    "label_meaning_mismatch": "the label says something other than what the collector stores",
    "api_source_mismatch": "the public API of the audited installation disagrees with the current source",
    "extraction_error": "a source that could not be read completely; checks that need it were not run",
}

# What the gate does with a finding of each class that the baseline does not have. "blocks": a
# change must not add it; the fix goes into the NG source, or the finding enters the baseline by
# an explicit, reviewed rewrite. "reported": historical debt that is listed and does not stop the
# build - no new gaps are allowed, but nobody has to repair the whole catalog first. Every class
# has a role, so a class added later cannot slip through; an unknown one would block anyway.
GATE_ROLES = {
    "missing_definition": "blocks",
    "missing_label": "blocks",
    "unknown_unit": "blocks",
    "unit_conflict": "blocks",
    "datatype_mismatch": "blocks",
    "unpublished_definition": "blocks",
    "missing_scope_label": "blocks",
    "wrong_kind": "blocks",
    "missing_enum_values": "blocks",
    # A part that could not be read was not checked, so its error is never a pass.
    "extraction_error": "blocks",
    "missing_precision": "reported",
    "ambiguous_label": "reported",
    "label_conflict": "reported",
    "stale_client_listing": "reported",
    "undeclared_derivation": "reported",
    "unverified_calculation": "reported",
    # Only the hand-read pilot evidence states this one; a change of the sources cannot add it.
    "label_meaning_mismatch": "reported",
    # Compares a deployed installation with the sources; the gate reads no installation.
    "api_source_mismatch": "reported",
}

# Written next to the baseline on every rewrite: the difference that rewrite accepted.
BASELINE_REWRITE_NOTE = "last-rewrite.md"

STATUSES = ("open", "needs_evidence", "exception_candidate", "extraction_error", "evidence_stale", "info")

NUMERIC_TYPES = {"float4", "float8", "int2", "int4", "int8", "numeric", "decimal", "real",
                 "double precision", "integer", "smallint", "bigint", "Number"}

INVENTORY_FIELDS = [
    "class", "platform", "kind", "key", "record_type",
    "definition", "definition_source", "definition_path", "in_ng_metric_list",
    "label", "long_label", "unit", "unit_shortcut", "unit_state", "metric_type",
    "default_precision", "default_prefix",
    "column_state", "column_type", "column_aggregate", "automatic_max", "table",
    "cross_kind_parents", "view_state", "view_refs",
    "active_csv_state", "active_csv_label", "active_csv_unit",
    "client_catalog_state", "client_catalog_label_source",
    "api_state", "api_label", "api_unit",
    "property_type", "property_flags", "problems",
]

FINDING_FIELDS = [
    "finding_id", "class", "platform", "kind", "key", "record_type", "problem", "status",
    "current", "evidence", "fix_location", "exception_reason", "detail", "rule", "pilot",
]


# ============================================================================ small helpers

def sha256_file(path: Path) -> str | None:
    try:
        return hashlib.sha256(path.read_bytes()).hexdigest()
    except OSError:
        return None


def rel(path: Path | str) -> str:
    """Repository-relative path for evidence and the manifest."""
    return _rel(str(path))


@lru_cache(maxsize=None)
def _rel(text: str) -> str:
    # cached: evidence names the same few hundred files tens of thousands of times
    p = Path(text)
    try:
        return str(p.resolve().relative_to(REPO.resolve()))
    except (ValueError, OSError):
        return str(p)


def _tail(text: str, lines: int = 12) -> str:
    return "\n".join((text or "").strip().splitlines()[-lines:])


def _yn(value: Any) -> str:
    if value is None:
        return ""
    return "yes" if value else "no"


def _text(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, (dict, list)):
        return json.dumps(value, ensure_ascii=False, sort_keys=True)
    return str(value)


class SourceLines:
    """Line lookups in NG sources, cached, so evidence can name a file and a line."""

    def __init__(self) -> None:
        self._cache: dict[Path, list[str]] = {}

    def lines(self, path: Path) -> list[str]:
        if path not in self._cache:
            try:
                self._cache[path] = path.read_text(encoding="utf-8", errors="replace").splitlines()
            except OSError:
                self._cache[path] = []
        return self._cache[path]

    def find(self, path: Path, needle: str) -> int | None:
        for number, line in enumerate(self.lines(path), 1):
            if needle in line:
                return number
        return None

    def cite(self, path: Path, needle: str) -> str:
        number = self.find(path, needle)
        return f"{rel(path)}:{number}" if number else f"{rel(path)} (text not found: {needle!r})"


# ============================================================================ stages

@dataclass
class Stage:
    name: str
    state: str = "not_run"          # ok | partial | failed | reused | skipped | unavailable | not_run
    command: list[str] | None = None
    exit_code: int | None = None
    stderr_tail: str = ""
    outputs: dict[str, dict[str, Any]] = field(default_factory=dict)
    notes: list[str] = field(default_factory=list)

    @property
    def usable(self) -> bool:
        return self.state in ("ok", "partial", "reused")

    def to_json(self) -> dict[str, Any]:
        return {"state": self.state, "command": self.command, "exitCode": self.exit_code,
                "stderrTail": self.stderr_tail, "outputs": self.outputs, "notes": self.notes}


def _run(cmd: list[str], cwd: Path, env: dict[str, str] | None = None) -> subprocess.CompletedProcess:
    return subprocess.run(cmd, cwd=str(cwd), capture_output=True, text=True,
                          env={**os.environ, **(env or {})})


def _record_output(stage: Stage, name: str, path: Path) -> None:
    stage.outputs[name] = {"path": rel(path), "sha256": sha256_file(path),
                           "bytes": path.stat().st_size if path.is_file() else None}


def _load_json(stage: Stage, path: Path, required_key: str | None = None) -> Any:
    """Read a stage output; a missing or broken file turns the stage into a failure."""
    if not path.is_file():
        stage.state = "failed"
        stage.notes.append(f"output missing: {rel(path)}")
        return None
    try:
        doc = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        stage.state = "failed"
        stage.notes.append(f"output not readable as JSON: {rel(path)}: {exc}")
        return None
    if required_key and (not isinstance(doc, dict) or required_key not in doc):
        stage.state = "failed"
        stage.notes.append(f"output lacks '{required_key}': {rel(path)}")
        return None
    _record_output(stage, path.name, path)
    return doc


def run_definitions(extract: Path, reuse: bool, ng_dist: Path) -> tuple[Stage, dict | None, Stage, dict | None]:
    """Definitions and table columns from NG's build, in one reader run that fills both stages."""
    stage = Stage("labels")
    schema_stage = Stage("schemas")
    target = extract / LABELS_RAW
    schemas_path = extract / SCHEMAS_JSON
    if reuse:
        stage.state = schema_stage.state = "reused"
    else:
        cmd = ["node", str(READER), "--dist", str(ng_dist), "--labels", str(target), "--schemas", str(schemas_path)]
        stage.command = schema_stage.command = ["node", rel(READER), "--dist", rel(ng_dist), "--labels",
                                                rel(target), "--schemas", rel(schemas_path)]
        try:
            proc = _run(cmd, ROOT)
            code, err = proc.returncode, proc.stderr
        except OSError as exc:
            code, err = None, f"node not runnable: {exc}"
        summary = [line for line in (err or "").splitlines() if line.startswith("[read-ng-definitions]")]
        for st in (stage, schema_stage):
            st.exit_code = code
            st.stderr_tail = _tail(err)
            st.state = "ok" if code == 0 else "failed"
            st.notes.extend(summary[-1:])
    raw = None
    if stage.state == "failed":
        # An output left by an earlier run is not this run's answer, so it is not read.
        stage.notes.append("reading NG's definitions failed; definitions, labels and units were not checked")
    else:
        raw = _load_json(stage, target, "scopes")
    if raw is not None:
        registry = raw.get("registry")
        sources = raw.get("sources") or {}
        if registry is None:
            stage.state = "partial"
            stage.notes.append("raw export has no registry (older extractor); scope labels and unit table not checked")
        elif registry.get("reader"):
            stage.notes.append(f"read from NG's build {rel(sources.get('dist') or ng_dist)}"
                               + (f", built {sources['builtAt']}" if sources.get("builtAt") else ""))
        unread = (registry or {}).get("unreadKinds") or []
        if unread:
            stage.state = "partial"
            stage.notes.append(f"{len(unread)} kind(s) could not be read from the build")
        warnings = raw.get("warnings") or []
        if warnings:
            stage.notes.append(f"{len(warnings)} NG warning(s) while loading, e.g. {warnings[0]}")
    schemas = None
    if schema_stage.state == "failed":
        schema_stage.notes.append("reading NG's entity schemas failed; stored columns were not checked")
    else:
        schemas = _load_json(schema_stage, schemas_path, "byTable")
    if schemas is not None and schemas.get("failures"):
        schema_stage.state = "partial"
        schema_stage.notes.append(f"{len(schemas['failures'])} entity file(s) could not be read")
    if schemas is not None and not any((t or {}).get("columnTypes") for t in (schemas.get("byTable") or {}).values()):
        schema_stage.notes.append("no column types in the schema export (older extractor); datatype checks not run")
    return stage, raw, schema_stage, schemas


def run_views(extract: Path, reuse: bool) -> tuple[Stage, dict | None, Stage, dict | None]:
    stage = Stage("views")
    occ_stage = Stage("view_occurrences")
    views_path = extract / VIEWS_JSON
    occ_dir = extract / Path(OCCURRENCES_JSON).parent
    marker = extract / VIEWS_UNAVAILABLE_JSON
    missing = [p for p in VIEW_FILES if not p.is_file()]
    if (reuse and marker.is_file() and not views_path.is_file()) or (not reuse and missing):
        note = ("graph usage not checked: the view extractor scripts are not here ("
                + ", ".join(p.name for p in missing or VIEW_FILES) + ")")
        if reuse:
            try:
                note = str(json.loads(marker.read_text(encoding="utf-8")).get("reason") or note)
            except (OSError, ValueError):
                pass
        else:
            marker.parent.mkdir(parents=True, exist_ok=True)
            marker.write_text(json.dumps({"reason": note}) + "\n", encoding="utf-8")
        for st in (stage, occ_stage):
            st.state = "unavailable"
            st.notes.append(note)
        return stage, None, occ_stage, None
    if reuse:
        stage.state = "reused"
        occ_stage.state = "reused"
    else:
        cmd = ["node", str(VIEW_EXTRACTOR), str(views_path)]
        stage.command = ["node", rel(VIEW_EXTRACTOR), rel(views_path)]
        proc = _run(cmd, ROOT)
        stage.exit_code = proc.returncode
        stage.stderr_tail = _tail(proc.stderr)
        stage.state = "ok" if proc.returncode == 0 else "failed"
        if stage.state == "ok":
            cmd = ["node", str(VIEW_INVENTORY), str(occ_dir), str(SRC / "service" / "menu"),
                   str(SRC / "service" / "metrics"), str(views_path)]
            occ_stage.command = ["node", rel(VIEW_INVENTORY), rel(occ_dir), rel(SRC / "service" / "menu"),
                                 rel(SRC / "service" / "metrics"), rel(views_path)]
            proc = _run(cmd, ROOT)
            occ_stage.exit_code = proc.returncode
            occ_stage.stderr_tail = _tail(proc.stderr)
            occ_stage.state = "ok" if proc.returncode == 0 else "failed"
        else:
            occ_stage.state = "skipped"
            occ_stage.notes.append("view extractor failed, occurrence inventory not run")
    views = _load_json(stage, views_path, "views") if stage.state != "failed" else None
    occurrences = None
    if occ_stage.state in ("ok", "reused"):
        occurrences = _load_json(occ_stage, extract / OCCURRENCES_JSON, "occurrences")
    if views is not None:
        stage.notes.append("only view owners and members are used here")
    return stage, views, occ_stage, occurrences


def run_api(extract: Path, scopes: list[tuple[str, str, str]], insecure: bool, reuse: bool) -> tuple[Stage, dict]:
    """Read-only GETs for the named scopes. The key is used only in the request header and is
    blanked out of anything that is written."""
    stage = Stage("api")
    api_dir = extract / API_DIR
    result: dict[str, Any] = {"calls": [], "scopes": {}, "platformLabels": {}, "kindLabels": {}}
    if not scopes:
        stage.state = "skipped"
        stage.notes.append("no --api-scopes given")
        return stage, result
    if reuse:
        stage.state = "reused"
        index = api_dir / "index.json"
        if not index.is_file():
            stage.state = "failed"
            stage.notes.append(f"reused API answers missing: {rel(index)}")
            return stage, result
        return stage, json.loads(index.read_text(encoding="utf-8"))

    try:
        sys.path.insert(0, str(ROOT / "src"))
        from pyxbotagent.ngclient.http import NgHttpClient  # noqa: PLC0415
    except Exception as exc:  # noqa: BLE001
        stage.state = "failed"
        stage.notes.append(f"NG client not importable: {type(exc).__name__}: {exc}")
        return stage, result
    key = (os.environ.get(API_KEY_VAR) or "").strip()
    base = (os.environ.get(API_BASE_VAR) or "").strip()
    if not key or not base:
        stage.state = "failed"
        stage.notes.append(f"API credentials not set: {API_KEY_VAR} and {API_BASE_VAR}")
        return stage, result
    result["base"] = re.sub(r"^(https?://[^/]+).*$", r"\1", base)
    api_dir.mkdir(parents=True, exist_ok=True)
    failures = 0

    def blank(text: str) -> str:
        return text.replace(key, "***") if key else text

    with NgHttpClient(base, key, insecure=insecure) as client:
        def get(path: str, params: dict[str, str] | None = None) -> Any:
            nonlocal failures
            shown = path + ("?" + "&".join(f"{k}={v}" for k, v in params.items()) if params else "")
            try:
                data = client.get(path, params)
                result["calls"].append({"path": shown, "ok": True})
                return data
            except Exception as exc:  # noqa: BLE001
                failures += 1
                result["calls"].append({"path": shown, "ok": False,
                                        "error": blank(f"{type(exc).__name__}: {exc}")[:400]})
                return None

        for cls, platform in sorted({(c, p) for c, p, _k in scopes}):
            rows = get(f"architecture/class/{cls}/hw_types")
            if isinstance(rows, list):
                for row in rows:
                    if isinstance(row, dict) and row.get("hw_type") == platform:
                        result["platformLabels"][f"{cls}/{platform}"] = row.get("label")
            rows = get(f"architecture/class/{cls}/hw_type/{platform}/subsystems")
            if isinstance(rows, list):
                result["kindLabels"][f"{cls}/{platform}"] = {
                    str(r.get("subsystem")): r.get("label") for r in rows if isinstance(r, dict)}
        for cls, platform, kind in scopes:
            base_path = f"architecture/class/{cls}/hw_type/{platform}/subsystem/{kind}"
            metrics = get(f"{base_path}/metrics")
            properties = get(f"{base_path}/properties", {"typed": "true"})
            result["scopes"][f"{cls}/{platform}/{kind}"] = {"metrics": metrics, "properties": properties}
    text = blank(json.dumps(result, ensure_ascii=False, indent=1))
    (api_dir / "index.json").write_text(text + "\n", encoding="utf-8")
    _record_output(stage, "index.json", api_dir / "index.json")
    stage.state = "ok" if failures == 0 else ("partial" if failures < len(result["calls"]) else "failed")
    if failures:
        stage.notes.append(f"{failures} of {len(result['calls'])} API calls failed")
    return stage, json.loads(text)


# ============================================================================ the model

Scope = tuple[str, str, str]


@dataclass
class Finding:
    cls: str
    platform: str
    kind: str
    key: str
    record_type: str
    problem: str
    status: str
    current: str = ""
    evidence: list[str] = field(default_factory=list)
    fix_location: str = ""
    exception_reason: str = ""
    detail: str = ""
    rule: str = ""
    pilot: bool = False

    @property
    def identity(self) -> tuple[str, ...]:
        return (self.problem, self.cls, self.platform, self.kind, self.key, self.record_type)

    @property
    def finding_id(self) -> str:
        return hashlib.sha1("|".join(self.identity).encode()).hexdigest()[:12]

    def row(self) -> dict[str, str]:
        return {
            "finding_id": self.finding_id, "class": self.cls, "platform": self.platform,
            "kind": self.kind, "key": self.key, "record_type": self.record_type,
            "problem": self.problem, "status": self.status, "current": self.current,
            "evidence": "; ".join(dict.fromkeys(e for e in self.evidence if e)),
            "fix_location": self.fix_location, "exception_reason": self.exception_reason,
            "detail": self.detail, "rule": self.rule, "pilot": "yes" if self.pilot else "",
        }


class Findings:
    """Findings keyed by identity; a second statement of the same finding adds its evidence."""

    def __init__(self) -> None:
        self.items: dict[tuple[str, ...], Finding] = {}

    def add(self, finding: Finding) -> Finding:
        prev = self.items.get(finding.identity)
        if prev is None:
            self.items[finding.identity] = finding
            return finding
        prev.evidence.extend(e for e in finding.evidence if e not in prev.evidence)
        if finding.detail and finding.detail not in prev.detail:
            prev.detail = f"{prev.detail} | {finding.detail}" if prev.detail else finding.detail
        if finding.pilot:
            # Hand-read evidence says more than a rule does, so its status and place of fix win.
            prev.pilot = True
            prev.status = finding.status
            prev.fix_location = finding.fix_location or prev.fix_location
            if finding.current and finding.current not in prev.current:
                prev.current = f"{prev.current} | {finding.current}" if prev.current else finding.current
        prev.rule = ",".join(dict.fromkeys(filter(None, (prev.rule + "," + finding.rule).split(","))))
        return prev

    def __iter__(self):
        return iter(sorted(self.items.values(), key=lambda f: (f.cls, f.platform, f.kind, f.key, f.problem)))

    def by_scope_key(self) -> dict[tuple[str, str, str, str, str], list[str]]:
        out: dict[tuple[str, str, str, str, str], list[str]] = defaultdict(list)
        for f in self.items.values():
            out[(f.cls, f.platform, f.kind, f.key, f.record_type)].append(f.problem)
        return out


class Model:
    """Everything the stages read, indexed by scope."""

    def __init__(self) -> None:
        self.defs: dict[Scope, dict[str, dict]] = defaultdict(dict)
        self.props: dict[Scope, dict[str, dict]] = defaultdict(dict)
        self.cross: dict[Scope, list[dict]] = defaultdict(list)
        self.conflicts: list[dict] = []
        self.registry: dict[str, Any] = {}
        self.kinds: dict[Scope, dict] = {}                    # every declared kind, also without metrics
        self.platform_labels: dict[tuple[str, str], str | None] = {}
        self.class_labels: dict[str, dict] = {}
        self.units_known: set[str] | None = None
        self.unclaimed: dict[Scope, list[dict]] = defaultdict(list)
        self.property_flags: dict[Scope, dict[str, dict]] = defaultdict(dict)
        # what NG itself states beyond the definitions (only the build reader supplies these)
        self.withheld: dict[Scope, dict[str, str]] = {}
        self.unread_kinds: dict[Scope, str] = {}
        self.metric_fields: set[str] = set()
        self.allowed_values_field: str | None = None
        self.labels_ok = False
        # schemas
        self.schemas_ok = False
        self.columns: dict[tuple[str, str], dict[str, dict]] = defaultdict(dict)   # (platform, kind) -> col -> info
        self.table_resolution: dict[str, str] = {}
        self.unattributed_tables: list[str] = []               # tables no declared platform explains
        self.schema_uncertain: set[str] = set()                # platforms whose entity files failed to load
        self.schema_failures: list[dict] = []
        self.unmapped_schema_failures = 0
        # views
        self.views_ok = False
        self.view_refs: dict[tuple[Scope, str], list[str]] = defaultdict(list)
        self.view_skipped_by_platform: Counter = Counter()
        self.unresolved_by_platform: Counter = Counter()
        # (platform directory or "(shared)", key) -> where an unproved graph names the key
        self.unresolved_keys: dict[tuple[str, str], list[str]] = defaultdict(list)
        self.occurrences_ok = False
        # clients
        self.csv_rows: dict[Scope, dict[str, dict]] = defaultdict(dict)
        self.csv_loaded = False
        self.client_rows: dict[Scope, dict[str, dict]] = defaultdict(dict)
        self.client_loaded = False
        # api
        self.api: dict[str, Any] = {}

    # -- scope helpers

    def classes_of(self, platform: str, kind: str) -> list[str]:
        return sorted({c for (c, p, k) in self.kinds if p == platform and k == kind})

    def platform_kinds(self, cls: str, platform: str) -> list[str]:
        return sorted({k for (c, p, k) in self.kinds if c == cls and p == platform})

    def column_state(self, scope: Scope, key: str) -> tuple[str, dict | None]:
        """column / derived_max / none / unknown - never 'none' when the schema read was incomplete."""
        _cls, platform, kind = scope
        if not self.schemas_ok or platform in self.schema_uncertain:
            return "unknown", None
        cols = self.columns.get((platform, kind), {})
        if key in cols:
            return "column", cols[key]
        if key.endswith("_max"):
            base = cols.get(key[:-4])
            if base and base.get("automaticMax"):
                return "derived_max", base
        if self.unmapped_schema_failures:
            return "unknown", None
        return "none", None


def load_labels(model: Model, raw: dict | None) -> None:
    if raw is None:
        return
    model.labels_ok = True
    for scope_key, scope in (raw.get("scopes") or {}).items():
        parts = tuple(scope_key.split("/"))
        if len(parts) != 3:
            continue
        model.defs[parts] = dict(scope.get("metrics") or {})
        model.props[parts] = dict(scope.get("configuration") or {})
        model.cross[parts] = list(scope.get("crossGrain") or [])
    model.conflicts = list(raw.get("conflicts") or [])
    registry = raw.get("registry") or {}
    model.registry = registry
    model.class_labels = dict(registry.get("classes") or {})
    units = (registry.get("units") or {}).get("known")
    model.units_known = set(units) if isinstance(units, list) else None
    for platform_key, entry in (registry.get("platforms") or {}).items():
        cls, _, platform = platform_key.partition("/")
        model.platform_labels[(cls, platform)] = entry.get("label")
        for kind, info in (entry.get("subsystems") or {}).items():
            model.kinds[(cls, platform, kind)] = info
    for scope_key, items in (registry.get("unclaimedByScope") or {}).items():
        parts = tuple(scope_key.split("/"))
        if len(parts) == 3:
            model.unclaimed[parts] = list(items)
    for scope_key, flags in (registry.get("propertyFlags") or {}).items():
        parts = tuple(scope_key.split("/"))
        if len(parts) == 3:
            model.property_flags[parts] = dict(flags)
    for scope_key, columns in (registry.get("withheldByScope") or {}).items():
        parts = tuple(scope_key.split("/"))
        if len(parts) == 3:
            model.withheld[parts] = dict(columns)
    for item in registry.get("unreadKinds") or []:
        parts = tuple(str(item.get("scope") or "").split("/"))
        if len(parts) == 3:
            model.unread_kinds[parts] = str(item.get("error") or "")
    model.metric_fields = set(registry.get("metricFields") or [])
    model.allowed_values_field = registry.get("allowedValuesField")
    # Without a registry (older export) the kinds are the scopes the export carries.
    if not model.kinds:
        for scope in model.defs:
            model.kinds[scope] = {"label": None}


TABLE_PREFIX = "metrics_"


_PART = re.compile(r"(.+)_(\d+)")


def resolve_tables(tables: Iterable[str], known: set[str]) -> dict[str, str]:
    """table -> "platform/kind (declared|part table|by name)" or "unresolved", by NG's rule
    metrics_<hw_type>_<subsystem> (MetadataRegistry.metricsTableOf). A declared kind wins; then a second
    table metrics_<hw_type>_<subsystem>_1 of a declared kind (PerformanceBuilder reads it with the first);
    otherwise the name is cut at its first underscore."""
    out: dict[str, str] = {}
    for table in tables:
        rest = table[len(TABLE_PREFIX):] if table.startswith(TABLE_PREFIX) else ""
        declared = [scope for scope in known if scope.replace("/", "_", 1) == rest]
        part = _PART.fullmatch(rest)
        base = [scope for scope in known if part and scope.replace("/", "_", 1) == part.group(1)]
        if len(declared) == 1:
            out[table] = f"{declared[0]} (declared)"
        elif not declared and len(base) == 1:
            out[table] = f"{base[0]} (part table)"
        elif not declared and "_" in rest.strip("_"):
            platform, _, kind = rest.partition("_")
            out[table] = f"{platform}/{kind} (by name)"
        else:
            out[table] = "unresolved"
    return out


def load_schemas(model: Model, doc: dict | None) -> None:
    if doc is None:
        return
    model.schemas_ok = True
    by_table = doc.get("byTable") or {}
    known = {f"{p}/{k}" for (_c, p, k) in model.kinds} | {f"{p}/{k}" for (_c, p, k) in model.defs}
    resolution = resolve_tables(by_table, known)
    model.table_resolution = resolution
    for table, how in resolution.items():
        if how == "unresolved":
            continue
        scope_part = how.split(" ", 1)[0]
        platform, _, kind = scope_part.partition("/")
        row = by_table.get(table) or {}
        types = row.get("columnTypes") or {}
        aggregation = row.get("aggregation") or {}
        for col in row.get("columns") or []:
            info = {
                "table": table, "file": row.get("file"),
                "type": (types.get(col) or {}).get("type") if types else None,
                "metricType": (aggregation.get(col) or {}).get("metricType"),
                "automaticMax": bool((aggregation.get(col) or {}).get("automaticMax")),
                "typesKnown": bool(types),
            }
            model.columns[(platform, kind)].setdefault(col, info)
    # A file that failed to load hides its tables. Its directory names the platform in NG's
    # layout (entity/metrics/<platform>/...), so that platform's columns become "unknown".
    model.schema_failures = list(doc.get("failures") or [])
    dirs_of_platform: dict[str, set[str]] = defaultdict(set)
    for table, how in resolution.items():
        if how == "unresolved":
            continue
        file = (by_table.get(table) or {}).get("file") or ""
        dirs_of_platform[how.split("/", 1)[0]].add(file.split("/", 1)[0] if "/" in file else "")
    for failure in model.schema_failures:
        file = str(failure.get("file") or "")
        directory = file.split("/", 1)[0] if "/" in file else ""
        if not directory:
            model.unmapped_schema_failures += 1
            continue
        model.schema_uncertain.add(directory)
        for platform, dirs in dirs_of_platform.items():
            if directory in dirs:
                model.schema_uncertain.add(platform)


_PLATFORM_DIR = re.compile(r"src/service/menu/menu/([^/]+)/")


def load_views(model: Model, views: dict | None, occurrences: dict | None) -> None:
    if views is not None:
        model.views_ok = True
        for view in views.get("views") or []:
            target = tuple(str(view.get("target") or "").split("/"))
            if len(target) != 3:
                continue
            ref = f"{view.get('source')}:{view.get('line')}"
            for key in view.get("metrics") or []:
                model.view_refs[(target, str(key))].append(ref)
        for skipped in views.get("skipped") or []:
            m = _PLATFORM_DIR.search(str(skipped.get("source") or ""))
            model.view_skipped_by_platform[m.group(1) if m else "(shared)"] += 1
    if occurrences is not None:
        model.occurrences_ok = True
        literal = re.compile(r"""['"]([a-z][a-z0-9_]*)['"]""")
        for occ in occurrences.get("occurrences") or []:
            if occ.get("status") != "unresolved":
                continue
            m = _PLATFORM_DIR.search(str(occ.get("source") or ""))
            owner = m.group(1).lower() if m else "(shared)"
            model.unresolved_by_platform[owner] += 1
            where = f"{occ.get('source')}:{occ.get('line')}"
            for key in set(literal.findall(str(occ.get("expression") or ""))):
                if len(model.unresolved_keys[(owner, key)]) < 5:
                    model.unresolved_keys[(owner, key)].append(where)


def load_active_csv(model: Model, path: Path | None) -> int | None:
    if path is None:
        return None
    model.csv_loaded = True
    with path.open(encoding="utf-8", newline="") as handle:
        rows = list(csv.DictReader(handle))
    for row in rows:
        scope = (str(row.get("Class Name") or row.get("Class") or "").lower(),
                 str(row.get("HW Type Name") or row.get("HW Type") or ""),
                 str(row.get("Subsystem Name") or row.get("Subsystem") or ""))
        key = str(row.get("Name") or "")
        if key:
            model.csv_rows[scope].setdefault(key, row)
    return len(rows)


def load_client_catalog(model: Model, path: Path) -> int:
    doc = json.loads(path.read_text(encoding="utf-8"))
    n = 0
    for entity in doc.get("entities") or []:
        if not isinstance(entity, dict):
            continue
        scope = (str(entity.get("className") or ""), str(entity.get("hwType") or ""),
                 str(entity.get("subsystem") or ""))
        generated = ((entity.get("auto") or {}).get("generated") or {})
        for metric in generated.get("metrics") or []:
            if isinstance(metric, dict) and metric.get("key"):
                model.client_rows[scope].setdefault(str(metric["key"]), metric)
                n += 1
    model.client_loaded = True
    return n


def load_api(model: Model, api: dict) -> None:
    model.api = api or {}


# ============================================================================ evidence locations

class Locator:
    """file:line citations for class-tree definitions and entity columns."""

    DEF_RE = re.compile(r"""metric\s*:\s*['"]([A-Za-z0-9_.:-]+)['"]""")

    def __init__(self, lines: SourceLines) -> None:
        self.lines = lines
        self.class_dir = SRC / "service" / "metrics" / "class"
        self.builder = self.class_dir / "SubsystemConfigBuilder.ts"
        self._class_file: dict[str, Path | None] = {}
        self._platform_block: dict[tuple[Path, str], tuple[int, int] | None] = {}
        self._def_hits: dict[Path, dict[str, list[int]]] = {}
        self._imported: dict[Path, set[str]] = {}

    def class_file(self, export_name: str | None) -> Path | None:
        if not export_name:
            return None
        if export_name not in self._class_file:
            found = None
            for path in sorted(self.class_dir.glob("*.ts")):
                if re.search(rf"export class {re.escape(export_name)}\b", "\n".join(self.lines.lines(path))):
                    found = path
                    break
            self._class_file[export_name] = found
        return self._class_file[export_name]

    def _hits(self, path: Path) -> dict[str, list[int]]:
        if path not in self._def_hits:
            hits: dict[str, list[int]] = defaultdict(list)
            for number, line in enumerate(self.lines.lines(path), 1):
                for key in self.DEF_RE.findall(line):
                    hits[key].append(number)
            self._def_hits[path] = hits
        return self._def_hits[path]

    _KEY_LINE = re.compile(r"""^\s*['"]?([A-Za-z0-9_]+)['"]?\s*:""")

    def _block(self, path: Path, name: str, siblings: Iterable[str], within: tuple[int, int] | None,
               after: str | None) -> tuple[int, int] | None:
        """Lines of the object literal `name: ...` inside `within`, ended by a sibling key at the same
        indentation or by a line indented less (the parent closing)."""
        cache_key = (path, name, within, after)
        if cache_key in self._platform_block:
            return self._platform_block[cache_key]
        text = self.lines.lines(path)
        lo, hi = within or (1, len(text))
        if after:
            marker = next((i for i in range(lo, hi + 1) if re.search(after, text[i - 1])), None)
            lo = marker or lo
        start_re = re.compile(rf"""^\s*['"]?{re.escape(name)}['"]?\s*:""")
        start = next((i for i in range(lo, hi + 1) if start_re.match(text[i - 1])), None)
        block = None
        if start:
            indent = len(text[start - 1]) - len(text[start - 1].lstrip())
            others = set(siblings) - {name}
            end = hi
            for i in range(start + 1, hi + 1):
                line = text[i - 1]
                if not line.strip():
                    continue
                lead = len(line) - len(line.lstrip())
                m = self._KEY_LINE.match(line)
                if lead < indent or (lead == indent and m and m.group(1) in others):
                    end = i - 1
                    break
            block = (start, end)
        self._platform_block[cache_key] = block
        return block

    _IMPORTED = re.compile(r"""^\s*['"]?([A-Za-z0-9_]+)['"]?\s*:\s*[A-Za-z_$][\w$]*\s*,?\s*$""")

    def platform_imported(self, cls: str, platform: str, class_labels: dict) -> bool:
        """The class file names the platform only by an imported value (`commvault: commvaultTechnology,`)."""
        path = self.class_file((class_labels.get(cls) or {}).get("exportName"))
        if not path:
            return False
        if path not in self._imported:
            self._imported[path] = {m.group(1) for line in self.lines.lines(path) if (m := self._IMPORTED.match(line))}
        return platform in self._imported[path]

    def definition(self, cls: str, platform: str, kind: str, key: str, class_labels: dict,
                   platforms: Iterable[str], kinds: Iterable[str]) -> tuple[list[str], str]:
        """Evidence lines for a definition, and the file where it is written: the kind's own block
        in the class file first, then the shared builder the class trees call."""
        path = self.class_file((class_labels.get(cls) or {}).get("exportName"))
        cites: list[str] = []
        fix = ""
        if path:
            fix = rel(path)
            platform_block = self._block(path, platform, platforms, None, r"static\s+technology\b")
            kind_block = (self._block(path, kind, kinds, platform_block, r"\bsubsystems\s*:")
                          if platform_block and kind and kind != "*" else None)
            block = kind_block or platform_block
            numbers = self._hits(path).get(key, []) if key else []
            inside = [n for n in numbers if block and block[0] <= n <= block[1]]
            cites.extend(f"{rel(path)}:{n}" for n in inside[:2])
            if block and not inside:
                what = f"{platform}/{kind}" if kind_block else platform
                cites.append(f"{rel(path)}:{block[0]} ({what} block)")
        if key and (not cites or all("block)" in c for c in cites)):
            numbers = self._hits(self.builder).get(key, [])
            if numbers:
                cites.extend(f"{rel(self.builder)}:{n}" for n in numbers[:2])
                fix = rel(self.builder) if not fix else f"{fix} or {rel(self.builder)}"
        return cites, fix

    def column(self, info: dict | None, key: str) -> str:
        if not info or not info.get("file"):
            return ""
        path = SRC / "entity" / "metrics" / str(info["file"])
        number = None
        pattern = re.compile(rf"""^\s*['"]?{re.escape(key)}['"]?\s*:""")
        for i, line in enumerate(self.lines.lines(path), 1):
            if pattern.match(line):
                number = i
                break
        return f"{rel(path)}:{number}" if number else f"{rel(path)} (table {info.get('table')})"


# ============================================================================ the checks

class Audit:
    def __init__(self, model: Model, lines: SourceLines) -> None:
        self.m = model
        self.lines = lines
        self.loc = Locator(lines)
        self.findings = Findings()
        self.metrics_wrapper = SRC / "service" / "metrics" / "MetricsWrapper.ts"
        self.table_generator = SRC / "service" / "metrics" / "TableGenerator.ts"
        self.classes_ts = SRC / "service" / "metrics" / "Classes.ts"
        self.controller = SRC / "service" / "public" / "architecture" / "architecture.public.controller.ts"

    # -- helpers

    def siblings(self, cls: str) -> list[str]:
        return sorted({p for (c, p, _k) in self.m.kinds if c == cls})

    def def_evidence(self, scope: Scope, key: str, rec: dict | None = None) -> tuple[list[str], str]:
        cls, platform, kind = scope
        cites, fix = self.loc.definition(cls, platform, kind, key, self.m.class_labels, self.siblings(cls),
                                         self.m.platform_kinds(cls, platform))
        if rec and rec.get("path"):
            cites.insert(0, f"class tree {cls}/{platform}/{kind} › {rec['path']} ({rec.get('labelSource')})")
        # A platform the class file only imports (commvault, veeambr) keeps its kinds and metrics
        # in its own menu config; the class file line is just the import.
        entry = (self.m.registry.get("platforms") or {}).get(f"{cls}/{platform}") or {}
        config_dir = SRC / "service" / "menu" / "menu" / platform / "config"
        imported = entry.get("definedIn") == "menu_config" or (
            "definedIn" not in entry and self.loc.platform_imported(cls, platform, self.m.class_labels))
        if imported:
            if config_dir.is_dir():
                fix = f"{rel(config_dir)}/ (subsystems wired in index.ts)" + (f", imported by {fix}" if fix else "")
        return cites, fix

    def platform_classes(self, platform: str) -> list[str]:
        """Classes that declare the platform at all, also when the kind asked for is unknown."""
        return sorted({c for (c, p) in self.m.platform_labels if p == platform})

    def add(self, scope: Scope, key: str, problem: str, status: str, *, record_type: str = "metric",
            current: str = "", evidence: list[str] | None = None, fix: str = "", reason: str = "",
            detail: str = "", rule: str = "") -> Finding:
        cls, platform, kind = scope
        return self.findings.add(Finding(cls, platform, kind, key, record_type, problem, status, current,
                                         list(evidence or []), fix, reason, detail, rule))

    @staticmethod
    def describe(rec: dict | None) -> str:
        if not rec:
            return ""
        parts = []
        for name in ("label", "longLabel", "rawUnit", "unit", "metricType", "defaultPrecision"):
            if rec.get(name) not in (None, ""):
                parts.append(f"{name}={rec[name]}")
        return ", ".join(parts)

    # -- extraction problems first: they decide which checks may run

    def extraction(self, stages: dict[str, Stage]) -> None:
        star = ("*", "*", "*")
        for stage in stages.values():
            if stage.state in ("failed",):
                self.add(star, f"stage:{stage.name}", "extraction_error", "extraction_error",
                         record_type="source", current=f"stage {stage.name} failed (exit {stage.exit_code})",
                         evidence=[" ".join(stage.command or [])] + stage.notes,
                         fix="the extractor of this stage", detail=stage.stderr_tail[:600], rule="stage")
        if self.m.labels_ok:
            declared = self.m.registry.get("classKeysDeclared")
            classes = self.m.class_labels
            if isinstance(declared, list):
                for key in declared:
                    if not (classes.get(key) or {}).get("found"):
                        self.add((key, "*", "*"), "*", "extraction_error", "extraction_error", record_type="source",
                                 current="NG declares this class; its definitions were not read",
                                 evidence=[rel(READER)], fix=f"{rel(self.classes_ts)} or {rel(READER)}",
                                 rule="class_not_read")
                for key, info in classes.items():
                    if key not in declared and not info.get("found"):
                        self.add((key, "*", "*"), "*", "extraction_error", "info", record_type="source",
                                 current=f"the extractor lists class export {info.get('exportName')}, which NG no longer has",
                                 evidence=[rel(READER)],
                                 fix=rel(READER), rule="stale_extractor_class",
                                 detail="nothing is missing in NG; the extractor's class list is out of date")
            for scope, items in self.m.unclaimed.items():
                for item in items:
                    self.add(scope, str(item.get("metric")), "extraction_error", "extraction_error",
                             current=f"definition in shape {item.get('shape')} not read by the definition reader",
                             evidence=[f"class tree {'/'.join(scope)} › {item.get('path')}"],
                             fix=rel(READER), rule="unclaimed_definition")
            for scope, error in sorted(self.m.unread_kinds.items()):
                self.add(scope, "*", "extraction_error", "extraction_error", record_type="kind",
                         current="the kind's definitions could not be read from NG's build",
                         evidence=[error[:300]], fix=self.def_evidence(scope, "")[1] or rel(READER),
                         rule="kind_not_read", detail="its columns and definitions are not checked")
        for failure in self.m.schema_failures:
            self.add(("*", str(failure.get("file", "")).split("/", 1)[0] or "*", "*"), str(failure.get("file")),
                     "extraction_error", "extraction_error", record_type="source",
                     current="entity file could not be loaded", evidence=[str(failure.get("error"))[:300]],
                     fix=rel(SRC / "entity" / "metrics" / str(failure.get("file") or "")), rule="schema_failure",
                     detail="columns of this platform are 'unknown', not missing")
        if self.m.views_ok or self.m.occurrences_ok:
            platforms = set(self.m.unresolved_by_platform) | set(self.m.view_skipped_by_platform)
            for platform in sorted(platforms):
                n_unres = self.m.unresolved_by_platform.get(platform, 0)
                n_skip = self.m.view_skipped_by_platform.get(platform, 0)
                self.add(("*", platform, "*"), "*", "extraction_error", "info", record_type="views",
                         current=f"{n_unres} graph occurrence(s) not proved, {n_skip} skipped by the view extractor",
                         evidence=[rel(VIEW_INVENTORY), rel(VIEW_EXTRACTOR)], fix=rel(VIEW_EXTRACTOR),
                         rule="views_unproved",
                         detail="usage of keys on these pages is 'not proved', never 'unused'")
        api_calls = (self.m.api or {}).get("calls") or []
        for call in api_calls:
            if not call.get("ok"):
                self.add(("*", "*", "*"), call.get("path", ""), "extraction_error", "extraction_error",
                         record_type="api", current="API call failed", evidence=[call.get("error", "")],
                         fix="the audited installation or its API", rule="api_call")

    # -- definitions, labels, units, precision

    def definitions(self) -> None:
        if not self.m.labels_ok:
            return
        fallback = self.lines.cite(self.metrics_wrapper, "defaultPrecision: metrics[index]['defaultPrecision'] !== undefined")
        api_fields = self.lines.cite(self.controller, "async getHwTypeSubsystemMetrics")
        units = self.m.units_known
        # once the public answer carries long_label, only keys with the same label and long label are ambiguous
        long_label_published = "long_label" in self.m.metric_fields
        for scope, defs in sorted(self.m.defs.items()):
            published_labels: dict[str, list[str]] = defaultdict(list)
            for key, rec in sorted(defs.items()):
                in_list = bool(rec.get("inNgMetricList"))
                ev, fix = self.def_evidence(scope, key, rec)
                if not (rec.get("label") or rec.get("longLabel")):
                    self.add(scope, key, "missing_label", "open", current=self.describe(rec) or "no label",
                             evidence=ev, fix=fix, rule="definition_label")
                raw_unit = rec.get("rawUnit")
                if rec.get("unitState") == "none":
                    pass  # NG states "no unit" (UNIT.empty), which is not an absent unit
                elif not raw_unit and not rec.get("unit"):
                    self.add(scope, key, "unknown_unit", "open", current=self.describe(rec) or "no unit",
                             evidence=ev, fix=fix, rule="definition_unit",
                             detail="no unit stated in any statement of this key in this kind")
                elif raw_unit and units is not None and raw_unit not in units:
                    self.add(scope, key, "unknown_unit", "open", current=f"unit={raw_unit}",
                             evidence=ev, fix=fix, rule="unit_not_in_table",
                             detail="the unit is not in NG's UNIT table (common/constants/subsystemMetricsResponse.constants.ts)")
                if in_list:
                    if rec.get("longLabel") and not rec.get("label"):
                        self.add(scope, key, "missing_label", "open",
                                 current=f"longLabel={rec.get('longLabel')!r}, label absent",
                                 evidence=ev + [api_fields], fix=fix, rule="api_label_absent",
                                 detail="the public metrics endpoint returns `label` only, so it answers without a label")
                    if rec.get("defaultPrecision") in (None, ""):
                        self.add(scope, key, "missing_precision", "open",
                                 current=f"unit={raw_unit or rec.get('unit') or '-'}, defaultPrecision absent",
                                 evidence=ev + [fallback], fix=fix, rule="precision",
                                 detail="getMetrics fills an absent Default Precision with 0")
                    label = str(rec.get("label") or "")
                    # NG shows the label where no long label is stated
                    shown = f"{label} / {rec.get('longLabel') or label}" if long_label_published and label else label
                    published_labels[shown].append(key)
                else:
                    self.add(scope, key, "unpublished_definition", "open",
                             current=f"defined in {rec.get('labelSource')}, not in NG's metric list",
                             evidence=ev, fix=fix, rule="not_in_metric_list",
                             detail="the page states the definition; the public metrics endpoint does not return it")
            for label, keys in published_labels.items():
                if len(keys) < 2 or not label:
                    continue
                for key in keys:
                    ev, fix = self.def_evidence(scope, key, defs[key])
                    if long_label_published:
                        current = (f"label={defs[key].get('label')!r}, long label {defs[key].get('longLabel')!r}; "
                                   f"the same for {', '.join(k for k in keys if k != key)}")
                        detail = "the public metrics endpoint returns label and long_label; neither tells these apart"
                    else:
                        current = f"label={label!r} shared with {', '.join(k for k in keys if k != key)}"
                        detail = ("the public metrics endpoint returns only metric, label, shortcut and unit; "
                                  "longLabel differs or is absent")
                    self.add(scope, key, "ambiguous_label", "open", current=current,
                             evidence=ev + [api_fields], fix=fix, rule="shared_short_label", detail=detail)
        for conflict in self.m.conflicts:
            scope = tuple(str(conflict.get("scope") or "").split("/"))
            if len(scope) != 3:
                continue
            fieldname = conflict.get("field")
            problem = "label_conflict" if fieldname == "name" else "unit_conflict"
            kept, other = conflict.get("kept") or {}, conflict.get("other") or {}
            self.add(scope, str(conflict.get("metric")), problem, "open",
                     current=f"{fieldname}: {kept.get('value')!r} ({kept.get('labelSource')}) vs "
                             f"{other.get('value')!r} ({other.get('labelSource')})",
                     evidence=[f"class tree {'/'.join(scope)} › {kept.get('path')}",
                               f"class tree {'/'.join(scope)} › {other.get('path')}"],
                     fix=self.def_evidence(scope, str(conflict.get("metric")))[1], rule="walk_conflict")
        for scope, props in sorted(self.m.props.items()):
            for key, rec in sorted(props.items()):
                if not rec.get("label"):
                    self.add(scope, key, "missing_label", "open", record_type="property",
                             current="property without label", evidence=[f"class tree {'/'.join(scope)} › configuration.{key}"],
                             fix=self.def_evidence(scope, key)[1], rule="property_label")

    def scope_labels(self) -> None:
        if not self.m.labels_ok or not self.m.registry:
            return
        for cls, info in sorted(self.m.class_labels.items()):
            if info.get("found") and not info.get("label"):
                path = self.loc.class_file(info.get("exportName"))
                self.add((cls, "*", "*"), "*", "missing_scope_label", "open", record_type="class",
                         current=f"class {info.get('exportName')} has no static label",
                         evidence=[f"{rel(path)} (no 'static label')" if path else info.get("exportName", ""),
                                   self.lines.cite(SRC / "service" / "metrics" / "class" / "Tape.ts", "static label")],
                         fix=rel(path) if path else "", rule="class_label")
        for (cls, platform), label in sorted(self.m.platform_labels.items()):
            if not label:
                self.add((cls, platform, "*"), "*", "missing_scope_label", "open", record_type="platform",
                         current="platform without label", evidence=self.def_evidence((cls, platform, "*"), "")[0],
                         fix=self.def_evidence((cls, platform, "*"), "")[1], rule="platform_label")
        for scope, info in sorted(self.m.kinds.items()):
            if not info.get("label"):
                cites, fix = self.def_evidence(scope, "")
                self.add(scope, "*", "missing_scope_label", "open", record_type="kind",
                         current="kind without label", evidence=cites, fix=fix, rule="kind_label")

    def enum_values(self) -> None:
        if not self.m.labels_ok:
            return
        if not self.m.allowed_values_field:
            interface = self.lines.cite(self.classes_ts, "export interface IConfiguration")
            checker = self.lines.cite(self.classes_ts, "export interface IValueChecker")
            self.add(("*", "*", "*"), "*", "missing_enum_values", "open", record_type="format",
                     current="the property definition format has no field for allowed values",
                     evidence=[interface, checker], fix=rel(self.classes_ts) + " (IConfiguration)",
                     rule="format",
                     detail="only valueChecker.correct/incorrect exists, a partial list used for colouring; no "
                            "property or metric in NG states its full set of allowed values")
        for scope, flags in sorted(self.m.property_flags.items()):
            for key, info in sorted(flags.items()):
                if info.get("valueChecker") and not info.get("values"):
                    self.add(scope, key, "missing_enum_values", "open", record_type="property",
                             current=f"valueChecker={_text(info['valueChecker'])} (partial list only)",
                             evidence=[f"class tree {'/'.join(scope)} › configuration.{key}.valueChecker"],
                             fix=self.def_evidence(scope, key)[1], rule="value_checker",
                             detail="NG knows some of the values of this property but not the whole set")

    # -- stored columns against definitions

    def columns(self) -> None:
        if not self.m.schemas_ok:
            return
        table_generator = self.lines.cite(self.table_generator, "metadata?.columns?.[column]?.automaticMax")
        text_aggregate = self.lines.cite(self.table_generator, "metricType === 'max'")
        for (platform, kind), cols in sorted(self.m.columns.items()):
            classes = self.m.classes_of(platform, kind) if self.m.labels_ok else []
            if self.m.labels_ok and not classes:
                any_info = next(iter(cols.values()))
                col_ev = self.loc.column(any_info, next(iter(cols)))
                owners = self.platform_classes(platform)
                if not owners:
                    # The schema reader cut the table name by NG's rule, but the platform it names
                    # is not one any class declares (entity/metrics/xormon, random). That is a table
                    # the audit cannot attribute, not a kind without definitions.
                    self.m.unattributed_tables.append(str(any_info.get("table")))
                    self.add(("?", platform, kind), "*", "extraction_error", "info", record_type="table",
                             current=f"table {any_info.get('table')} ({any_info.get('file')}) is not attributable "
                                     f"to a declared platform; its {len(cols)} column(s) are left out of the checks",
                             evidence=[col_ev, rel(Path(__file__)) + " (resolve_tables)"],
                             fix=rel(Path(__file__)), rule="table_unattributed",
                             detail="the table name was split into platform/kind by name only; treated as internal "
                                    "or test data, never as a missing definition")
                    continue
                fix = " or ".join(dict.fromkeys(
                    filter(None, (self.def_evidence((c, platform, kind), "")[1] for c in owners))))
                self.add(("?", platform, kind), "*", "missing_definition", "open", record_type="kind",
                         current=f"table {any_info.get('table')} with {len(cols)} column(s); no class tree declares "
                                 f"{platform}/{kind} (platform declared by {', '.join(owners)})",
                         evidence=[col_ev], fix=fix or "the class tree of the platform", rule="table_without_kind")
            # Without the label export the class is unknown; the stored types are still facts.
            for cls in classes or ["?"]:
                scope = (cls, platform, kind)
                if scope in self.m.unread_kinds:
                    continue
                defs = self.m.defs.get(scope, {})
                props = self.m.props.get(scope, {})
                withheld = self.m.withheld.get(scope, {})
                unclaimed = {str(i.get("metric")) for i in self.m.unclaimed.get(scope, [])}
                for col, info in sorted(cols.items()):
                    col_ev = self.loc.column(info, col)
                    col_type = info.get("type")
                    if col_type and col_type not in NUMERIC_TYPES:
                        published = bool(defs.get(col, {}).get("inNgMetricList"))
                        state = ("published as a metric" if published else "defined" if col in defs
                                 else "withheld by NG" if col in withheld
                                 else "no definition" if self.m.labels_ok else "definitions not read")
                        self.add(scope, col, "datatype_mismatch", "open",
                                 current=f"column type {col_type}, aggregate {(info.get('metricType') or 'avg').upper()}, {state}",
                                 evidence=[col_ev, text_aggregate], fix=col_ev.split(":")[0], rule="non_numeric_column",
                                 detail="a non-numeric value in a numeric metrics table; continuous aggregates apply "
                                        "MAX/AVG to it; it must not be offered or read as a number")
                    # a withheld column is one NG says why it keeps internal
                    if not self.m.labels_ok or cls == "?" or col in defs or col in unclaimed or col in withheld:
                        continue
                    companion = f"{col}_max"
                    if companion in defs and info.get("automaticMax"):
                        self.add(scope, col, "missing_definition", "exception_candidate",
                                 current=f"stored column ({col_type or 'type unknown'}); only {companion} is defined",
                                 evidence=[col_ev] + self.def_evidence(scope, companion, defs[companion])[0],
                                 fix=self.def_evidence(scope, companion)[1],
                                 reason="published through its _max companion; the reason for leaving the base out is not written anywhere",
                                 rule="base_column_behind_max")
                        continue
                    note = " A property of the same name exists in this kind." if col in props else ""
                    self.add(scope, col, "missing_definition", "open",
                             current=f"stored column ({col_type or 'type unknown'}), no definition in {cls}/{platform}/{kind}",
                             evidence=[col_ev], fix=self.def_evidence(scope, col)[1], rule="column_without_definition",
                             detail=("either define it or record why it stays internal." + note).strip())
        # Published definitions without a stored column in their own kind.
        if not self.m.labels_ok:
            return
        for scope, defs in sorted(self.m.defs.items()):
            cls, platform, kind = scope
            for key, rec in sorted(defs.items()):
                state, base = self.m.column_state(scope, key)
                if state == "derived_max" and rec.get("derivedFrom"):
                    continue  # NG publishes derived_from for it
                ev, fix = self.def_evidence(scope, key, rec)
                if state == "derived_max":
                    self.add(scope, key, "undeclared_derivation", "open",
                             current=f"{key} = maximum of 5-minute averages of {key[:-4]}; label {rec.get('label')!r}",
                             evidence=ev + [table_generator, self.lines.cite(self.classes_ts, "export interface IMetric extends")],
                             fix=fix, rule="max_companion",
                             detail="the continuous aggregate stores AVG of the base in the first bucket and MAX of the "
                                    "lower level above it; the definition has no field for the base metric or the reduction")
                    continue
                if state != "none":
                    continue
                crossed = [c for c in self.m.cross.get(scope, []) if c.get("metric") == key]
                elsewhere = []
                for other in self.m.platform_kinds(cls, platform):
                    if other == kind:
                        continue
                    other_state, _ = self.m.column_state((cls, platform, other), key)
                    if other_state in ("column", "derived_max"):
                        elsewhere.append(other)
                if crossed and any(set(c.get("childSubsystem") or []) & set(elsewhere) for c in crossed):
                    self.add(scope, key, "wrong_kind", "open",
                             current=f"defined on {kind}; stored on {', '.join(elsewhere)}; a graph of {kind} reads the child",
                             evidence=ev + [f"class tree {cls}/{platform}/{kind} › {c.get('path')}" for c in crossed],
                             fix=fix, rule="parent_reads_child")
                elif elsewhere:
                    self.add(scope, key, "wrong_kind", "needs_evidence",
                             current=f"defined on {kind}; no column in its own table; stored on {', '.join(elsewhere)}",
                             evidence=ev, fix=fix, rule="stored_on_other_kind",
                             detail="the same key is a column of another kind of this platform; whether this kind's value "
                                    "is read from there is not proven by the source")
                elif rec.get("inNgMetricList"):
                    has_tables = any(p == platform for (p, _k) in self.m.columns)
                    self.add(scope, key, "unverified_calculation", "needs_evidence",
                             current="published; no stored column in any kind of this platform"
                                     + ("" if has_tables else " (the platform declares no metric table)"),
                             evidence=ev, fix=fix, rule="no_stored_column",
                             detail="the value may be computed at read time; the schema does not show how")

    def cross_kind(self) -> None:
        if not self.m.labels_ok:
            return
        for scope, records in sorted(self.m.cross.items()):
            cls, platform, _kind = scope
            for rec in records:
                key = str(rec.get("metric"))
                for child in rec.get("childSubsystem") or []:
                    child_scope = (cls, platform, child)
                    if child_scope in self.m.unread_kinds:
                        continue
                    if child_scope not in self.m.kinds and child_scope not in self.m.defs:
                        self.add(child_scope, key, "missing_definition", "open",
                                 current=f"a graph of {scope[2]} draws {key} from kind {child}, which is not declared",
                                 evidence=[f"class tree {'/'.join(scope)} › {rec.get('path')}"],
                                 fix=self.def_evidence(scope, key)[1], rule="cross_kind_child_missing")
                    elif key not in self.m.defs.get(child_scope, {}):
                        self.add(child_scope, key, "missing_definition", "open",
                                 current=f"a graph of {scope[2]} draws {key} from {child}; {child} does not define it",
                                 evidence=[f"class tree {'/'.join(scope)} › {rec.get('path')}"],
                                 fix=self.def_evidence(child_scope, key)[1], rule="cross_kind_child_key")

    def views(self) -> None:
        if not (self.m.views_ok and self.m.labels_ok):
            return
        for (scope, key), refs in sorted(self.m.view_refs.items()):
            if key in self.m.defs.get(scope, {}):
                continue
            if scope not in self.m.kinds and scope not in self.m.defs:
                continue
            self.add(scope, key, "missing_definition", "open",
                     current=f"drawn by {len(refs)} proved graph(s), no definition in the kind",
                     evidence=refs[:3], fix=self.def_evidence(scope, key)[1], rule="drawn_without_definition")

    # -- clients

    def active_csv(self, csv_path: Path | None) -> None:
        if csv_path is None or not self.m.labels_ok:
            return
        where = rel(csv_path)
        for scope, rows in sorted(self.m.csv_rows.items()):
            if scope not in self.m.kinds and scope not in self.m.defs:
                self.add(scope, "*", "stale_client_listing", "open", record_type="kind",
                         current=f"{len(rows)} row(s) for a kind the current source does not declare",
                         evidence=[where], fix=f"regenerate {where} from the NG source", rule="csv_kind_gone")
                continue
            defs = self.m.defs.get(scope, {})
            for key, row in sorted(rows.items()):
                rec = defs.get(key)
                if rec is None:
                    self.add(scope, key, "stale_client_listing", "open",
                             current=f"listed (label {row.get('Label')!r}, unit {row.get('Unit')!r}; notes: "
                                     f"{(row.get('Notes') or '')[:120]}); not defined in the current source",
                             evidence=[f"{where} row ID {row.get('ID')}"], fix=f"regenerate {where} from the NG source",
                             rule="csv_key_gone")
                    continue
                diffs, source_blank = [], []
                precision = "" if rec.get("defaultPrecision") is None else str(rec.get("defaultPrecision"))
                for name, listed, stated in (("label", row.get("Label"), rec.get("label")),
                                             ("unit", row.get("Unit"), rec.get("rawUnit")),
                                             ("precision", row.get("Default Precision"), precision)):
                    if (listed or "") != str(stated if stated is not None else ""):
                        diffs.append(f"{name} {listed!r} vs {stated!r}")
                        if listed and stated in (None, ""):
                            source_blank.append(name)
                if diffs:
                    cites, def_fix = self.def_evidence(scope, key, rec)
                    fix = f"regenerate {where} from the NG source"
                    detail = ""
                    if source_blank:
                        # The listing says something the current source does not say under this key.
                        # Regenerating keeps that gap; the definition is where the value belongs.
                        fix = (f"{def_fix or 'the NG definition of this key'} (state the {', '.join(source_blank)}), "
                               f"then regenerate {where}")
                        detail = (f"the listing carries a {', '.join(source_blank)} the current source does not state "
                                  f"under this key")
                    notes = (row.get("Notes") or "").strip()
                    if notes:
                        detail = f"{detail} | listing notes: {notes[:200]}" if detail else f"listing notes: {notes[:200]}"
                    self.add(scope, key, "stale_client_listing", "open", current="; ".join(diffs),
                             evidence=[f"{where} row ID {row.get('ID')}"] + cites[:1],
                             fix=fix, rule="csv_differs", detail=detail)
        for scope, defs in sorted(self.m.defs.items()):
            listed = self.m.csv_rows.get(scope, {})
            for key, rec in sorted(defs.items()):
                if rec.get("inNgMetricList") and key not in listed:
                    self.add(scope, key, "stale_client_listing", "open",
                             current="in NG's metric list; missing from the listing",
                             evidence=[where] + self.def_evidence(scope, key, rec)[0][:1],
                             fix=f"regenerate {where} from the NG source", rule="csv_key_missing")

    def client_catalog(self, path: Path) -> None:
        if not (self.m.labels_ok and self.m.client_loaded):
            return
        where = rel(path)
        for scope, rows in sorted(self.m.client_rows.items()):
            if scope not in self.m.kinds and scope not in self.m.defs:
                self.add(scope, "*", "stale_client_listing", "open", record_type="kind",
                         current=f"client catalog lists {len(rows)} metric(s) for a kind the current source does not declare",
                         evidence=[where], fix=f"regenerate {where} from the NG source", rule="client_kind_gone")
                continue
            defs = self.m.defs.get(scope, {})
            for key, row in sorted(rows.items()):
                if key in defs:
                    # The client may spell the unit by its key or by its symbol; both are NG's.
                    unit = row.get("unit")
                    ng_units = {str(defs[key].get("rawUnit") or ""), str(defs[key].get("unit") or "")} - {""}
                    if unit and ng_units and unit not in ng_units:
                        self.add(scope, key, "stale_client_listing", "open",
                                 current=f"client unit {unit!r} vs NG {defs[key].get('rawUnit')!r} ({defs[key].get('unit')!r})",
                                 evidence=[where], fix=f"regenerate {where} from the NG source",
                                 rule="client_unit_differs")
                    continue
                invented = row.get("labelSource") == "column-key"
                self.add(scope, key, "stale_client_listing", "open",
                         current=f"client catalog offers it as a metric (source {row.get('source')}, label "
                                 f"{row.get('label')!r} from {row.get('labelSource')}); NG does not define it",
                         evidence=[where], fix=f"regenerate {where} from the NG source",
                         rule="client_key_not_defined",
                         detail="the label was made from the column key, not taken from NG" if invented else "")

    # -- the audited installation

    def api(self) -> None:
        api = self.m.api or {}
        if not self.m.labels_ok:
            return
        for scope_key, answer in sorted((api.get("scopes") or {}).items()):
            scope = tuple(scope_key.split("/"))
            if len(scope) != 3:
                continue
            base = (api.get("base") or "API")
            metrics = answer.get("metrics")
            if isinstance(metrics, list):
                api_keys = {str(r.get("metric")): r for r in metrics if isinstance(r, dict)}
                src = {k: r for k, r in self.m.defs.get(scope, {}).items() if r.get("inNgMetricList")}
                for key in sorted(set(api_keys) - set(src)):
                    self.add(scope, key, "api_source_mismatch", "open",
                             current=f"{base} returns it; the current source does not publish it",
                             evidence=[f"GET architecture/class/{'/'.join(scope[:1])}/hw_type/{scope[1]}/subsystem/{scope[2]}/metrics"],
                             fix="deployment of the installation vs current source", rule="api_extra_key")
                for key in sorted(set(src) - set(api_keys)):
                    self.add(scope, key, "api_source_mismatch", "open",
                             current=f"the current source publishes it; {base} does not return it",
                             evidence=[f"GET .../{scope[1]}/subsystem/{scope[2]}/metrics"],
                             fix="deployment of the installation vs current source", rule="api_missing_key")
                for key in sorted(set(src) & set(api_keys)):
                    row, rec = api_keys[key], src[key]
                    diffs = []
                    if str(row.get("label") or "") != str(rec.get("label") or ""):
                        diffs.append(f"label {row.get('label')!r} vs source {rec.get('label')!r}")
                    if str(row.get("unit") or "") != str(rec.get("rawUnit") or ""):
                        diffs.append(f"unit {row.get('unit')!r} vs source {rec.get('rawUnit')!r}")
                    if diffs:
                        self.add(scope, key, "api_source_mismatch", "open", current="; ".join(diffs),
                                 evidence=[f"GET .../{scope[1]}/subsystem/{scope[2]}/metrics"],
                                 fix="deployment of the installation vs current source", rule="api_differs")
            props = answer.get("properties")
            if isinstance(props, list):
                api_props = {str(r.get("property_name") or r.get("property") or r.get("key")): r
                             for r in props if isinstance(r, dict)}
                src_props = self.m.props.get(scope, {})
                for key in sorted(set(api_props) ^ set(src_props)):
                    side = "API only" if key in api_props else "source only"
                    self.add(scope, key, "api_source_mismatch", "open", record_type="property",
                             current=f"property {side}",
                             evidence=[f"GET .../{scope[1]}/subsystem/{scope[2]}/properties?typed=true"],
                             fix="deployment of the installation vs current source", rule="api_property_set")
                for key in sorted(set(api_props) & set(src_props)):
                    row, rec = api_props[key], src_props[key]
                    diffs = [f"{name} {row.get(api_name)!r} vs source {rec.get(src_name)!r}"
                             for name, api_name, src_name in (("label", "label", "label"), ("unit", "unit", "rawUnit"),
                                                              ("type", "type", "type"))
                             if (row.get(api_name) or None) != (rec.get(src_name) or None)]
                    if diffs:
                        self.add(scope, key, "api_source_mismatch", "open", record_type="property",
                                 current="; ".join(diffs),
                                 evidence=[f"GET .../{scope[1]}/subsystem/{scope[2]}/properties?typed=true"],
                                 fix="deployment of the installation vs current source", rule="api_property_differs")
        for platform_key, label in sorted((api.get("platformLabels") or {}).items()):
            cls, _, platform = platform_key.partition("/")
            src = self.m.platform_labels.get((cls, platform))
            if src is not None and label != src:
                self.add((cls, platform, "*"), "*", "api_source_mismatch", "info", record_type="platform",
                         current=f"API label {label!r} (database) vs class tree {src!r}",
                         evidence=[f"GET architecture/class/{cls}/hw_types"], fix="one registry for platform labels",
                         rule="api_platform_label")
        for platform_key, kinds in sorted((api.get("kindLabels") or {}).items()):
            cls, _, platform = platform_key.partition("/")
            for kind, label in sorted(kinds.items()):
                src = (self.m.kinds.get((cls, platform, kind)) or {}).get("label")
                if (cls, platform, kind) not in self.m.kinds:
                    self.add((cls, platform, kind), "*", "api_source_mismatch", "open", record_type="kind",
                             current=f"API lists kind {kind!r} ({label!r}); the current source does not declare it",
                             evidence=[f"GET architecture/class/{cls}/hw_type/{platform}/subsystems"],
                             fix="deployment of the installation vs current source", rule="api_kind_extra")
                elif src and label != src:
                    self.add((cls, platform, kind), "*", "api_source_mismatch", "info", record_type="kind",
                             current=f"API label {label!r} vs class tree {src!r}",
                             evidence=[f"GET architecture/class/{cls}/hw_type/{platform}/subsystems"],
                             fix="one registry for kind labels", rule="api_kind_label")

    # -- the pilot

    def pilot(self, evidence_doc: dict | None, evidence_path: Path | None) -> list[dict]:
        """Hand-read pilot findings. Each cited line is re-read; a claim whose line changed is stale."""
        if not evidence_doc:
            return []
        cls = evidence_doc.get("class", "")
        platform = evidence_doc.get("platform", "")
        checks_out: list[dict] = []

        def verify(items: list[dict]) -> tuple[list[str], list[str]]:
            cites, stale = [], []
            for item in items:
                path = REPO / item["file"]
                wanted = item.get("contains", "")
                lines = self.lines.lines(path)
                line_no = int(item.get("line") or 0)
                if 0 < line_no <= len(lines) and wanted in lines[line_no - 1]:
                    cites.append(f"{item['file']}:{line_no}")
                    continue
                moved = next((i for i, text in enumerate(lines, 1) if wanted and wanted in text), None)
                if moved:
                    cites.append(f"{item['file']}:{moved} (was {line_no})")
                else:
                    stale.append(f"{item['file']}:{line_no} no longer contains {wanted!r}")
            return cites, stale

        for claim in evidence_doc.get("findings") or []:
            cites, stale = verify(claim.get("evidence") or [])
            status = "evidence_stale" if stale else claim.get("status", "open")
            for kind, keys in (claim.get("targets") or {}).items():
                for key in keys:
                    record_type, _, name = key.rpartition(":")
                    record_type = record_type or "metric"
                    finding = Finding(cls, platform, kind, name, record_type, claim["problem"], status,
                                      claim.get("current", ""), cites + stale,
                                      claim.get("fix_location", ""), claim.get("exception_reason", ""),
                                      (claim.get("detail", "") + (" Proposal: " + claim["proposal"] if claim.get("proposal") else "")),
                                      f"pilot:{claim.get('id')}", True)
                    self.findings.add(finding)
        for check in evidence_doc.get("checks") or []:
            cites, stale = verify(check.get("evidence") or [])
            checks_out.append({"id": check.get("id"), "targets": check.get("targets"),
                               "result": "evidence_stale" if stale else check.get("result"),
                               "detail": check.get("detail"), "evidence": cites + stale})
        return checks_out


# ============================================================================ inventory

def build_inventory(model: Model, audit: Audit) -> list[dict[str, str]]:
    problems = audit.findings.by_scope_key()
    rows: list[dict[str, str]] = []
    scopes: set[Scope] = set(model.kinds) | set(model.defs) | set(model.props)
    for (platform, kind) in model.columns:
        classes = model.classes_of(platform, kind) or ["?"]
        scopes.update((c, platform, kind) for c in classes)
    scopes.update(model.csv_rows)
    scopes.update(tuple(s.split("/")) for s in ((model.api or {}).get("scopes") or {}))
    api_scopes = (model.api or {}).get("scopes") or {}
    for scope in sorted(scopes):
        cls, platform, kind = scope
        defs = model.defs.get(scope, {})
        cols = model.columns.get((platform, kind), {}) if model.schemas_ok else {}
        csv_rows = model.csv_rows.get(scope, {})
        client = model.client_rows.get(scope, {})
        api_answer = api_scopes.get("/".join(scope)) or {}
        api_metrics = {str(r.get("metric")): r for r in (api_answer.get("metrics") or []) if isinstance(r, dict)}
        cross_parents: dict[str, list[str]] = defaultdict(list)
        for parent_scope, records in model.cross.items():
            if parent_scope[:2] != scope[:2]:
                continue
            for rec in records:
                if kind in (rec.get("childSubsystem") or []):
                    cross_parents[str(rec.get("metric"))].append(parent_scope[2])
        keys = set(defs) | set(cols) | set(csv_rows) | set(api_metrics) | set(cross_parents)
        keys |= {k for (s, k) in model.view_refs if s == scope}
        keys |= {k + "_max" for k, info in cols.items() if info.get("automaticMax") and k + "_max" in defs}
        for key in sorted(keys):
            rec = defs.get(key) or {}
            state, info = model.column_state(scope, key) if model.schemas_ok else ("unknown", None)
            raw_unit = rec.get("rawUnit")
            if not rec:
                unit_state = ""
            elif not raw_unit and not rec.get("unit"):
                unit_state = "absent"
            elif raw_unit and model.units_known is not None and raw_unit not in model.units_known:
                unit_state = "unregistered"
            else:
                unit_state = "known"
            refs = model.view_refs.get((scope, key), [])
            if refs:
                view_state = "proved"
            elif not model.views_ok:
                view_state = "unknown"
            elif (platform.lower(), key) in model.unresolved_keys:
                view_state = "unproved_graph_on_platform"
                refs = model.unresolved_keys[(platform.lower(), key)]
            elif ("(shared)", key) in model.unresolved_keys:
                view_state = "unproved_shared_graph"
            else:
                view_state = "not_proved"
            csv_row = csv_rows.get(key)
            if not model.csv_loaded:
                csv_state = ""
            elif csv_row is None:
                csv_state = "absent"
            elif not rec:
                csv_state = "not_in_source"
            else:
                same = ((csv_row.get("Label") or "") == str(rec.get("label") or "")
                        and (csv_row.get("Unit") or "") == str(rec.get("rawUnit") or ""))
                csv_state = "same" if same else "differs"
            client_row = client.get(key)
            client_state = "" if not model.client_loaded else (
                "absent" if client_row is None else ("listed" if rec else "not_in_source"))
            if not api_answer:
                api_state = "not_queried"
            elif not isinstance(api_answer.get("metrics"), list):
                api_state = "error"
            else:
                api_state = "listed" if key in api_metrics else "not_listed"
            api_row = api_metrics.get(key) or {}
            rows.append({
                "class": cls, "platform": platform, "kind": kind, "key": key, "record_type": "metric",
                "definition": _yn(bool(rec)) if model.labels_ok else "unknown",
                "definition_source": rec.get("labelSource", ""), "definition_path": rec.get("path", ""),
                "in_ng_metric_list": _yn(rec.get("inNgMetricList")) if rec else "",
                "label": _text(rec.get("label")), "long_label": _text(rec.get("longLabel")),
                "unit": _text(raw_unit), "unit_shortcut": _text(rec.get("unit")), "unit_state": unit_state,
                "metric_type": _text(rec.get("metricType")),
                "default_precision": _text(rec.get("defaultPrecision")),
                "default_prefix": _text(rec.get("defaultPrefix")),
                "column_state": state, "column_type": _text((info or {}).get("type")) if state == "column" else "",
                "column_aggregate": ((info or {}).get("metricType") or "avg") if state == "column" else
                                    ("max_of_5min_avg" if state == "derived_max" else ""),
                "automatic_max": _yn((info or {}).get("automaticMax")) if state == "column" else "",
                "table": _text((info or {}).get("table")),
                "cross_kind_parents": ",".join(sorted(set(cross_parents.get(key, [])))),
                "view_state": view_state, "view_refs": "; ".join(refs[:3]),
                "active_csv_state": csv_state,
                "active_csv_label": _text((csv_row or {}).get("Label")), "active_csv_unit": _text((csv_row or {}).get("Unit")),
                "client_catalog_state": client_state,
                "client_catalog_label_source": _text((client_row or {}).get("labelSource")),
                "api_state": api_state, "api_label": _text(api_row.get("label")), "api_unit": _text(api_row.get("unit")),
                "property_type": "", "property_flags": "",
                "problems": ",".join(sorted(set(problems.get((cls, platform, kind, key, "metric"), [])))),
            })
        api_props = {str(r.get("property_name") or r.get("property") or r.get("key")): r
                     for r in (api_answer.get("properties") or []) if isinstance(r, dict)}
        props = model.props.get(scope, {})
        for key in sorted(set(props) | set(api_props)):
            rec = props.get(key) or {}
            api_row = api_props.get(key) or {}
            rows.append({
                "class": cls, "platform": platform, "kind": kind, "key": key, "record_type": "property",
                "definition": _yn(bool(rec)), "definition_source": rec.get("labelSource", ""),
                "definition_path": f"configuration.{key}" if rec else "", "in_ng_metric_list": "",
                "label": _text(rec.get("label")), "long_label": "", "unit": _text(rec.get("rawUnit")),
                "unit_shortcut": _text(rec.get("unit")), "unit_state": "", "metric_type": "",
                "default_precision": _text(rec.get("decimal")), "default_prefix": _text(rec.get("defaultPrefix")),
                "column_state": "", "column_type": "", "column_aggregate": "", "automatic_max": "", "table": "",
                "cross_kind_parents": "", "view_state": "", "view_refs": "",
                "active_csv_state": "", "active_csv_label": "", "active_csv_unit": "",
                "client_catalog_state": "", "client_catalog_label_source": "",
                "api_state": ("listed" if key in api_props else "not_listed") if api_answer else "not_queried",
                "api_label": _text(api_row.get("label")), "api_unit": _text(api_row.get("unit")),
                "property_type": _text(rec.get("type")),
                "property_flags": _text(model.property_flags.get(scope, {}).get(key)),
                "problems": ",".join(sorted(set(problems.get((cls, platform, kind, key, "property"), [])))),
            })
    return rows


# ============================================================================ outputs

def write_csv(path: Path, fields: list[str], rows: Iterable[dict[str, str]]) -> int:
    n = 0
    with path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=fields, extrasaction="ignore")
        writer.writeheader()
        for row in rows:
            writer.writerow(row)
            n += 1
    return n


def _git_head() -> str | None:
    try:
        proc = subprocess.run(["git", "rev-parse", "HEAD"], cwd=str(ROOT), capture_output=True, text=True)
    except OSError:
        return None
    return proc.stdout.strip() or None if proc.returncode == 0 else None


def _md_table(header: list[str], rows: list[list[Any]]) -> str:
    out = ["| " + " | ".join(header) + " |", "|" + "---|" * len(header)]
    for row in rows:
        out.append("| " + " | ".join(str(c).replace("|", "\\|").replace("\n", " ") for c in row) + " |")
    return "\n".join(out)


def write_summary(path: Path, *, findings: list[Finding], inventory: list[dict], stages: dict[str, Stage],
                  incomplete: list[dict], pilot_doc: dict | None, pilot_checks: list[dict],
                  args: argparse.Namespace, manifest_counts: dict) -> None:
    by_problem = Counter(f.problem for f in findings)
    by_status = Counter(f.status for f in findings)
    lines = ["# NG metadata audit", "",
             f"Generated {datetime.now(timezone.utc).isoformat(timespec='seconds')} by `tools/audit_ng_metadata.py` "
             "(read-only). Nothing in NG, the catalogs or the CSV exports was changed.", "",
             "Counts of unique keys per platform are not evidence of completeness and are not given here.", "",
             "## Sources", ""]
    lines.append(_md_table(["stage", "state", "notes"],
                           [[s.name, s.state, "; ".join(s.notes)[:300]] for s in stages.values()]))
    lines += ["", "## Findings by problem class (whole inventory)", ""]
    lines.append(_md_table(["problem", "findings", "open", "needs evidence", "exception candidate", "other", "meaning"],
                           [[p, by_problem.get(p, 0),
                             sum(1 for f in findings if f.problem == p and f.status == "open"),
                             sum(1 for f in findings if f.problem == p and f.status == "needs_evidence"),
                             sum(1 for f in findings if f.problem == p and f.status == "exception_candidate"),
                             sum(1 for f in findings if f.problem == p and f.status not in ("open", "needs_evidence", "exception_candidate")),
                             PROBLEMS[p]] for p in PROBLEMS]))
    lines += ["", f"By status: " + ", ".join(f"{k} {v}" for k, v in sorted(by_status.items())) + ".",
              f"Inventory rows: {manifest_counts['inventoryRows']} ({manifest_counts['inventoryMetrics']} metric, "
              f"{manifest_counts['inventoryProperties']} property).", ""]
    if pilot_doc:
        cls, platform = pilot_doc.get("class"), pilot_doc.get("platform")
        kinds = list(pilot_doc.get("kinds") or [])
        pilot_findings = [f for f in findings if f.cls == cls and f.platform == platform]
        others = sorted({f.kind for f in pilot_findings} - set(kinds) - {"*"})
        lines += [f"## Pilot {cls}/{platform}", "",
                  "Each kind is audited on its own; nothing is merged across kinds.", ""]
        for kind in kinds + others:
            rows_k = [f for f in pilot_findings if f.kind == kind]
            inv_k = [r for r in inventory if r["class"] == cls and r["platform"] == platform and r["kind"] == kind]
            title = kind if kind in kinds else f"{kind} (same platform, outside the pilot kinds)"
            lines += [f"### {title}", "",
                      f"Inventory rows: {sum(1 for r in inv_k if r['record_type'] == 'metric')} metric, "
                      f"{sum(1 for r in inv_k if r['record_type'] == 'property')} property. "
                      f"Findings: {len(rows_k)} (" + ", ".join(f"{p} {n}" for p, n in sorted(Counter(f.problem for f in rows_k).items())) + ").", ""]
            if rows_k:
                lines.append(_md_table(["key", "problem", "status", "current", "fix location"],
                                       [[f.key if f.record_type == "metric" else f"{f.record_type}:{f.key}",
                                         f.problem, f.status, f.current[:160], f.fix_location[:120]]
                                        for f in sorted(rows_k, key=lambda x: (x.key, x.problem))]))
                lines.append("")
        pilot_claims = pilot_doc.get("findings") or []
        if pilot_claims:
            lines += ["### Proposed corrections (hand-read evidence, re-verified on this run)", ""]
            for claim in pilot_claims:
                stale = any(f.status == "evidence_stale" for f in pilot_findings if f.rule.endswith(f"pilot:{claim.get('id')}") or f"pilot:{claim.get('id')}" in f.rule)
                lines += [f"- **{claim.get('id')}** ({claim.get('problem')}, {'EVIDENCE STALE' if stale else claim.get('status')}): "
                          f"{claim.get('detail')}",
                          f"  - proposal: {claim.get('proposal', '-')}",
                          f"  - where: {claim.get('fix_location')}",
                          "  - evidence: " + "; ".join(f"{e['file']}:{e['line']}" for e in claim.get("evidence") or [])]
            lines.append("")
        if pilot_checks:
            lines += ["### Checked and consistent", ""]
            for check in pilot_checks:
                lines.append(f"- **{check['id']}** ({check['result']}): {check['detail']} Evidence: {'; '.join(check['evidence'])}")
            lines.append("")
    lines += ["## Not processed or processed only in part", ""]
    if incomplete:
        for item in incomplete:
            lines.append(f"- **{item['part']}**: {item['reason']} Effect: {item['effect']}")
    else:
        lines.append("- nothing")
    lines += ["", "## Re-run", "", "```", "cd server-nest/pyxbotagent",
              ".venv/bin/python tools/audit_ng_metadata.py " + " ".join(args.argv_echo), "```", ""]
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def incomplete_parts(model: Model, stages: dict[str, Stage], args: argparse.Namespace) -> list[dict]:
    out: list[dict] = []
    for stage in stages.values():
        if stage.state == "failed":
            out.append({"part": f"stage {stage.name}", "reason": "; ".join(stage.notes) or "failed",
                        "effect": "the checks that need this source were not run; nothing is reported as missing because of it"})
        elif stage.state == "skipped":
            out.append({"part": f"stage {stage.name}", "reason": "; ".join(stage.notes) or "skipped",
                        "effect": "not compared"})
        elif stage.state == "unavailable":
            out.append({"part": f"stage {stage.name}", "reason": "; ".join(stage.notes) or "unavailable",
                        "effect": "graphs are not checked against definitions; the other checks ran"})
    if model.schema_uncertain:
        out.append({"part": "entity files", "reason": f"platforms with unreadable entity files: {sorted(model.schema_uncertain)}",
                    "effect": "their columns are 'unknown'"})
    if model.unmapped_schema_failures:
        out.append({"part": "entity files", "reason": f"{model.unmapped_schema_failures} failure(s) not attributable to a platform",
                    "effect": "no column is reported missing anywhere"})
    if model.unattributed_tables:
        out.append({"part": "metric tables", "reason": f"{len(model.unattributed_tables)} table(s) whose name maps to no "
                    f"declared platform: {', '.join(sorted(model.unattributed_tables))}",
                    "effect": "treated as internal or test tables; their columns are not counted as missing definitions"})
    declared = model.registry.get("classKeysDeclared") if model.registry else None
    for cls, info in sorted(model.class_labels.items()):
        if info.get("found"):
            continue
        if isinstance(declared, list) and cls not in declared:
            out.append({"part": f"class {cls}", "reason": f"the label extractor lists class export {info.get('exportName')}, "
                        "which NG does not declare (common/constants/class.constants.ts)",
                        "effect": "nothing in NG is missed; the extractor's class list is out of date"})
        else:
            out.append({"part": f"class {cls}", "reason": f"class export {info.get('exportName')} not found by the label extractor",
                        "effect": "no definitions read for it; nothing is reported missing for it"})
    n_unclaimed = sum(len(v) for v in model.unclaimed.values())
    if n_unclaimed:
        out.append({"part": "class-tree definitions", "reason": f"{n_unclaimed} definition(s) in shapes the label walk does not read",
                    "effect": "listed as extraction errors; not reported as missing"})
    if model.views_ok:
        out.append({"part": "graph usage", "reason": f"{sum(model.unresolved_by_platform.values())} graph occurrence(s) not proved and "
                    f"{sum(model.view_skipped_by_platform.values())} skipped by the view extractor",
                    "effect": "view_state 'not_proved' means not proved, never unused; TabFactory calls with non-literal "
                              "arguments are not seen by the view extractor at all"})
    if not any("unitState" in rec for defs in model.defs.values() for rec in defs.values()):
        out.append({"part": "empty unit", "reason": "an explicit empty unit (UNIT.empty) is not told apart from an absent unit by the label walk",
                    "effect": "such definitions count as unknown_unit"})
    if model.unread_kinds:
        out.append({"part": "kinds", "reason": f"{len(model.unread_kinds)} kind(s) could not be read from NG's build",
                    "effect": "listed as extraction errors; their columns are not reported missing"})
    out.append({"part": "collector code", "reason": "the audit reads no collector code except the hand-read pilot evidence",
                "effect": "units and meanings of stored values are verified only for the pilot"})
    if not args.api_scopes:
        out.append({"part": "public API", "reason": "not queried", "effect": "no api_source_mismatch checks"})
    else:
        out.append({"part": "public API", "reason": f"queried only for {args.api_scopes}",
                    "effect": "other scopes are compared against the source only"})
    if not model.csv_loaded:
        out.append({"part": "client listing", "reason": "no --active-csv given",
                    "effect": "no stale_client_listing checks against a CSV"})
    return out


# ============================================================================ the gate

@dataclass
class GateVerdict:
    baseline: Path
    baseline_found: bool
    baseline_count: int
    new_blocking: list[Finding]
    new_reported: list[Finding]
    gone: list[dict[str, str]]
    unread: list[Stage]
    errors_now: int
    errors_before: int
    # baseline findings of a stage that did not run: not gone, just not looked at
    unchecked: list[dict[str, str]] = field(default_factory=list)

    @property
    def passed(self) -> bool:
        return self.baseline_found and not self.new_blocking and not self.unread


def read_baseline(path: Path) -> list[dict[str, str]] | None:
    if not path.is_file():
        return None
    with path.open(encoding="utf-8", newline="") as handle:
        return list(csv.DictReader(handle))


def unread_stages(stages: dict[str, Stage], api_asked: bool) -> list[Stage]:
    """Stages whose source the gate cannot count as read. Replayed extracts count as read (gate.md
    says the sources themselves were not); the API may be skipped only when no scope was asked."""
    out = []
    for name, stage in stages.items():
        if stage.state in ("ok", "reused", "unavailable"):
            continue
        if name == "api" and stage.state == "skipped" and not api_asked:
            continue
        out.append(stage)
    return out


# rules whose findings only a given stage produces
STAGE_RULES = {
    "views": ("drawn_without_definition", "views_unproved"),
    "view_occurrences": ("views_unproved",),
}


def unavailable_stages(stages: dict[str, Stage]) -> list[Stage]:
    """Stages whose tool is not there. The gate decides without them and says so."""
    return [s for s in stages.values() if s.state == "unavailable"]


def unavailable_line(stages: dict[str, Stage]) -> str:
    names = [s.name for s in unavailable_stages(stages)]
    if not names:
        return ""
    return (f"Not checked: {', '.join(names)} (the graph extractor is not ported); the verdict rests on the "
            "definitions and table columns only.")


def gate_verdict(findings: list[Finding], baseline_rows: list[dict[str, str]] | None, stages: dict[str, Stage], *,
                 baseline: Path, api_asked: bool) -> GateVerdict:
    rows = baseline_rows or []
    known = {r.get("finding_id") for r in rows}
    current = {f.finding_id for f in findings}
    new = [f for f in findings if f.finding_id not in known]

    def blocks(f: Finding) -> bool:
        return GATE_ROLES.get(f.problem, "blocks") == "blocks"

    skipped_rules = {rule for s in unavailable_stages(stages) for rule in STAGE_RULES.get(s.name, ())}

    def unchecked(r: dict[str, str]) -> bool:
        return bool(set(filter(None, (r.get("rule") or "").split(","))) & skipped_rules)

    missing = [r for r in rows if r.get("finding_id") not in current]
    return GateVerdict(
        baseline=baseline, baseline_found=baseline_rows is not None, baseline_count=len(rows),
        new_blocking=[f for f in new if blocks(f)], new_reported=[f for f in new if not blocks(f)],
        gone=[r for r in missing if not unchecked(r)], unchecked=[r for r in missing if unchecked(r)],
        unread=unread_stages(stages, api_asked),
        # Every extraction error the baseline lacks already blocks by identity; the counts are
        # shown so a reader sees the same thing from the other side.
        errors_now=sum(1 for f in findings if f.problem == "extraction_error"),
        errors_before=sum(1 for r in rows if r.get("problem") == "extraction_error"),
    )


def _input_marks(manifest: dict) -> dict[str, str]:
    """The inputs a run's findings depend on, besides the NG sources themselves."""
    inputs = manifest.get("inputs") or {}

    def digest(entry: Any) -> str:
        return str((entry or {}).get("sha256") or "none")[:12]

    marks = {"active CSV": digest(inputs.get("activeCsv")),
             "client catalog": digest(inputs.get("clientCatalog")),
             "pilot evidence": digest(inputs.get("pilotEvidence")),
             "API scopes": ",".join((inputs.get("api") or {}).get("scopes") or []) or "none"}
    for path, sha in sorted((manifest.get("extractors") or {}).items()):
        marks[f"extractor {path}"] = str(sha or "missing")[:12]
    return marks


def _finding_line(f: Finding) -> str:
    where = "/".join((f.cls, f.platform, f.kind))
    what = f.key if f.record_type == "metric" else f"{f.record_type}:{f.key}"
    fix = f.fix_location or "not located by the audit"
    if f.problem == "extraction_error":
        place = f"Fix in the extractor or what it reads: {fix}. What it could not read was not checked."
    elif f.problem == "stale_client_listing":
        place = f"Where: {fix}. A listing follows the NG source; it is regenerated, never edited by hand."
    elif f.problem == "api_source_mismatch":
        place = f"Where: {fix}."
    else:
        place = (f"Fix in the NG source: {fix}. The chat catalog and any listing follow the source and are "
                 "not the place for it.")
    evidence = "; ".join(dict.fromkeys(e for e in f.evidence if e))
    return (f"- **{f.problem}** `{where}` `{what}` ({f.status}): {f.current or PROBLEMS.get(f.problem, '')}. {place}"
            + (f" Evidence: {evidence[:400]}." if evidence else ""))


def _row_line(r: dict[str, str]) -> str:
    where = "/".join((r.get("class", ""), r.get("platform", ""), r.get("kind", "")))
    what = r.get("key", "") if r.get("record_type") == "metric" else f"{r.get('record_type')}:{r.get('key')}"
    return f"- {r.get('problem')} `{where}` `{what}` ({r.get('status')}): {r.get('current', '')[:300]}"


def write_gate(path: Path, verdict: GateVerdict, *, stages: dict[str, Stage], manifest: dict,
               reused_from: Path | None, writing: bool, duration: float) -> None:
    v = verdict
    if writing:
        head = ("**BASELINE NOT WRITTEN**: a baseline is made only from a run whose every stage was read."
                if v.unread else
                f"**BASELINE REWRITTEN** from this run ({rel(v.baseline)}). The difference below is what the "
                "rewrite accepts; review it before this file is kept.")
    elif not v.baseline_found:
        head = (f"**FAILED**: no baseline at {rel(v.baseline)}; without one the gate cannot tell a new gap from "
                "an old one.")
    elif v.passed:
        head = "**PASSED**: the change adds no gap that blocks a definition."
    else:
        head = (f"**FAILED**: {len(v.new_blocking)} new finding(s) that block, "
                f"{len(v.unread)} stage(s) not read.")
    mode = (f"replayed extracts from `{rel(reused_from)}`; the NG sources were not read on this run, so a "
            "pass says nothing about the current sources" if reused_from else "NG's build and sources read on this run")
    lines = ["# NG metadata gate", "", head, ""]
    if unavailable_line(stages):
        lines += [unavailable_line(stages), ""]
    lines += [f"Run {datetime.now(timezone.utc).isoformat(timespec='seconds')}, {duration:.1f} s; mode: {mode}.",
              f"Baseline: `{rel(v.baseline)}`" + (f" ({v.baseline_count} finding(s))." if v.baseline_found else " (none)."),
              f"Extraction errors: {v.errors_now} in this run, {v.errors_before} in the baseline.", "",
              "## Stages", ""]
    unread = {s.name for s in v.unread}

    def read(stage: Stage) -> str:
        if stage.name in unread:
            return "NO"
        return {"ok": "yes", "reused": "replayed", "skipped": "not asked",
                "unavailable": "not checked"}.get(stage.state, stage.state)

    lines.append(_md_table(["stage", "state", "read", "notes"],
                           [[s.name, s.state, read(s), "; ".join(s.notes)[:300]] for s in stages.values()]))
    if v.unread:
        lines += ["", "A stage that was not read is never a pass: the checks that need it did not run, and a "
                      "gap in that part would look like no gap at all. An error the baseline carries does not "
                      "excuse it."]
    lines += ["", f"## New findings that block ({len(v.new_blocking)})", ""]
    if v.new_blocking:
        if any(f.problem == "extraction_error" for f in v.new_blocking):
            lines += ["An extraction error is never a pass: the part it names was not checked.", ""]
        lines += [_finding_line(f) for f in v.new_blocking]
    else:
        lines.append("- none")
    lines += ["", f"## New findings reported, not blocking ({len(v.new_reported)})", ""]
    if v.new_reported:
        counts = Counter(f.problem for f in v.new_reported)
        lines += [_md_table(["problem", "new"], [[p, n] for p, n in sorted(counts.items())]), ""]
        lines += [_finding_line(f) for f in v.new_reported]
    else:
        lines.append("- none")
    lines += ["", f"## Gone from the run, baseline stale ({len(v.gone)})", ""]
    if v.gone:
        lines += ["These findings are in the baseline and not in this run. The gate does not correct the "
                  "baseline by itself: review the difference and rewrite it with --write-baseline.", ""]
        counts = Counter(r.get("problem", "") for r in v.gone)
        lines += [_md_table(["problem", "gone"], [[p, n] for p, n in sorted(counts.items())]), ""]
        lines += [_row_line(r) for r in v.gone]
    else:
        lines.append("- none")
    if v.unchecked:
        lines += ["", f"## In the baseline, not checked on this run ({len(v.unchecked)})", "",
                  "Their stage did not run, so they are neither confirmed nor gone.", ""]
        lines += [_row_line(r) for r in v.unchecked]
    baseline_manifest = v.baseline.parent / "manifest.json"
    if v.baseline_found and baseline_manifest.is_file():
        try:
            before = _input_marks(json.loads(baseline_manifest.read_text(encoding="utf-8")))
        except (OSError, ValueError):
            before = None
        now = _input_marks(manifest)
        lines += ["", "## Inputs that differ from the baseline's", ""]
        if before is None:
            lines.append(f"- the baseline manifest `{rel(baseline_manifest)}` is not readable")
        else:
            differ = [k for k in sorted(set(before) | set(now)) if before.get(k) != now.get(k)]
            lines += [f"- {k}: baseline {before.get(k, 'absent')}, this run {now.get(k, 'absent')}" for k in differ] or ["- none"]
            if differ:
                lines += ["", "Findings that depend on these inputs move with them, not with the NG sources."]
    lines += ["", "## Where a fix goes", "",
              "- A blocking finding is fixed in the NG source it names (class tree, entity file, menu config), then "
              "the gate runs again. Never in the chat catalog or a listing: they follow the source.",
              "- A finding that is a deliberate exception (an internal column, a limit NG cannot state yet) enters "
              "the baseline only by an explicit rewrite with --write-baseline, after this difference was reviewed.",
              ""]
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def write_not_run(path: Path, missing: list[Path]) -> None:
    lines = ["# NG metadata gate", "",
             "**NOT RUN**: the definition reader or NG's build is not here, so nothing of NG was read or checked. "
             "This is no verdict and never a pass.", "", "## Missing", ""]
    lines += [f"- `{rel(p)}`" for p in missing]
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def write_rewrite_note(path: Path, verdict: GateVerdict, *, stages: dict[str, Stage], findings: list[Finding],
                       reason: str) -> None:
    """A short record of what a rewrite accepted: counts per class, the blocking rows by name, and why."""
    v = verdict
    new_by = Counter(f.problem for f in v.new_blocking + v.new_reported)
    gone_by = Counter(r.get("problem", "") for r in v.gone)
    unchecked_by = Counter(r.get("problem", "") for r in v.unchecked)
    rows = [[p, GATE_ROLES.get(p, "blocks"), new_by.get(p, 0), gone_by.get(p, 0), unchecked_by.get(p, 0)]
            for p in PROBLEMS if new_by.get(p) or gone_by.get(p) or unchecked_by.get(p)]
    lines = ["# NG metadata baseline, last rewrite", "",
             f"Rewritten {datetime.now(timezone.utc).isoformat(timespec='seconds')}: {v.baseline_count} finding(s) "
             f"before, {len(findings)} now. Every current row is in `findings.csv`; the run's gate.md lists every "
             "changed row.", ""]
    if unavailable_line(stages):
        lines += [unavailable_line(stages), ""]
    lines += ["## Accepted difference", "",
              _md_table(["problem", "role", "new", "gone", "not checked"], rows) if rows else "- none", ""]
    lines += [f"## New findings that block, accepted ({len(v.new_blocking)})", ""]
    lines += [f"- {f.problem} `{'/'.join((f.cls, f.platform, f.kind))}` `{f.key}`: {f.current[:200]}"
              for f in v.new_blocking] or ["- none"]
    lines += ["", "## Why", "", reason.strip() or "- no reason was given with --reason-file", ""]
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def write_baseline(out: Path, verdict: GateVerdict, *, stages: dict[str, Stage], findings: list[Finding],
                   reason: str) -> None:
    target = verdict.baseline
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(out / "findings.csv", target)
    shutil.copyfile(out / "manifest.json", target.parent / "manifest.json")
    write_rewrite_note(target.parent / BASELINE_REWRITE_NOTE, verdict, stages=stages, findings=findings,
                       reason=reason)


# ============================================================================ main

def parse_scopes(text: str | None) -> list[Scope]:
    out: list[Scope] = []
    for part in (text or "").split(","):
        bits = tuple(p.strip() for p in part.strip().split("/"))
        if len(bits) == 3 and all(bits):
            out.append(bits)  # type: ignore[arg-type]
        elif part.strip():
            raise SystemExit(f"--api-scopes: {part!r} is not class/platform/kind")
    return out


def build_parser() -> argparse.ArgumentParser:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--out-dir", type=Path, required=True, help="the one directory everything is written into")
    ap.add_argument("--active-csv", type=Path, default=None,
                    help="optional CSV listing a client reads (Class Name, HW Type Name, Subsystem Name, Name, Label, "
                         "Unit, Default Precision), compared with the source")
    ap.add_argument("--client-catalog", type=Path, default=None,
                    help="optional client catalog JSON (entities[].auto.generated.metrics)")
    ap.add_argument("--api-scopes", default="",
                    help=f"class/platform/kind,... to read from the public API (read-only; {API_KEY_VAR} and "
                         f"{API_BASE_VAR} must be set)")
    ap.add_argument("--api-insecure", action="store_true", help="do not verify NG's TLS certificate")
    ap.add_argument("--pilot-evidence", type=Path, default=DEFAULT_PILOT_EVIDENCE,
                    help="hand-read pilot evidence (re-verified on every run); 'none' to skip")
    ap.add_argument("--ng-dist", type=Path, default=NG_DIST,
                    help="NG's build the definitions are read from (default: server-nest/dist)")
    ap.add_argument("--from-extracts", type=Path, default=None,
                    help="read extractor outputs from this directory (same layout as <out>/extract) instead of running them")
    ap.add_argument("--gate", action="store_true",
                    help="compare the findings with --baseline by finding_id; exit 1 on a new finding of a blocking "
                         "class, on a new extraction error or on a stage that was not read (writes gate.md)")
    ap.add_argument("--baseline", type=Path, default=None,
                    help="findings.csv of the accepted baseline; its manifest.json sits next to it")
    ap.add_argument("--write-baseline", action="store_true",
                    help="replace the baseline with this run, by hand, after the difference in gate.md was reviewed")
    ap.add_argument("--reason-file", type=Path, default=None,
                    help="with --write-baseline: a short text on why the difference is accepted, kept in last-rewrite.md")
    return ap


def main(argv: list[str] | None = None) -> int:
    started = time.monotonic()
    argv = list(sys.argv[1:] if argv is None else argv)
    parser = build_parser()
    args = parser.parse_args(argv)
    if (args.gate or args.write_baseline) and args.baseline is None:
        parser.error("--gate and --write-baseline need --baseline")
    args.argv_echo = argv
    out = args.out_dir.resolve()
    out.mkdir(parents=True, exist_ok=True)
    reuse = args.from_extracts is not None
    extract = args.from_extracts.resolve() if reuse else out / "extract"
    extract.mkdir(parents=True, exist_ok=True)
    active_csv = args.active_csv.resolve() if args.active_csv else None
    if active_csv is not None and not active_csv.is_file():
        raise SystemExit(f"--active-csv {active_csv} does not exist")
    api_scopes = parse_scopes(args.api_scopes)
    ng_dist = args.ng_dist.resolve()
    missing = [p for p in EXTRACTOR_FILES if not p.is_file()]
    if not (ng_dist / NG_BUILD_MARK).is_file():
        missing.append(ng_dist / NG_BUILD_MARK)
    if (args.gate or args.write_baseline) and not reuse and missing:
        write_not_run(out / "gate.md", missing)
        print(f"[metadata gate] NOT RUN: nothing checked, missing {', '.join(rel(p) for p in missing)} "
              f"-> {rel(out / 'gate.md')}")
        return GATE_NOT_RUN

    stages: dict[str, Stage] = {}
    stages["labels"], raw, stages["schemas"], schemas = run_definitions(extract, reuse, ng_dist)
    stages["views"], views, stages["view_occurrences"], occurrences = run_views(extract, reuse)
    stages["api"], api = run_api(extract, api_scopes, args.api_insecure, reuse)

    model = Model()
    load_labels(model, raw if stages["labels"].usable else None)
    load_schemas(model, schemas if stages["schemas"].usable else None)
    load_views(model, views if stages["views"].usable else None,
               occurrences if stages["view_occurrences"].usable else None)
    csv_rows = load_active_csv(model, active_csv)
    client_rows = None
    if args.client_catalog:
        client_rows = load_client_catalog(model, args.client_catalog.resolve())
    load_api(model, api if stages["api"].usable else {"calls": api.get("calls", [])})

    lines = SourceLines()
    audit = Audit(model, lines)
    audit.extraction(stages)
    audit.definitions()
    audit.scope_labels()
    audit.enum_values()
    audit.columns()
    audit.cross_kind()
    audit.views()
    audit.active_csv(active_csv)
    if args.client_catalog:
        audit.client_catalog(args.client_catalog.resolve())
    audit.api()
    pilot_doc = None
    pilot_checks: list[dict] = []
    if args.pilot_evidence and str(args.pilot_evidence) != "none":
        pilot_doc = json.loads(args.pilot_evidence.read_text(encoding="utf-8"))
        pilot_checks = audit.pilot(pilot_doc, args.pilot_evidence)
        for f in audit.findings.items.values():
            if f.cls == pilot_doc.get("class") and f.platform == pilot_doc.get("platform"):
                f.pilot = True

    findings = list(audit.findings)
    inventory = build_inventory(model, audit)
    n_inv = write_csv(out / "inventory.csv", INVENTORY_FIELDS, inventory)
    n_find = write_csv(out / "findings.csv", FINDING_FIELDS, (f.row() for f in findings))
    incomplete = incomplete_parts(model, stages, args)
    counts = {
        "inventoryRows": n_inv,
        "inventoryMetrics": sum(1 for r in inventory if r["record_type"] == "metric"),
        "inventoryProperties": sum(1 for r in inventory if r["record_type"] == "property"),
        "findings": n_find,
        "byProblem": dict(sorted(Counter(f.problem for f in findings).items())),
        "byStatus": dict(sorted(Counter(f.status for f in findings).items())),
    }
    if pilot_doc:
        pf = [f for f in findings if f.cls == pilot_doc.get("class") and f.platform == pilot_doc.get("platform")]
        counts["pilot"] = {kind: dict(sorted(Counter(f.problem for f in pf if f.kind == kind).items()))
                           for kind in sorted({f.kind for f in pf})}
    manifest = {
        "tool": {"path": rel(Path(__file__)), "sha256": sha256_file(Path(__file__))},
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "gitHead": _git_head(),
        "arguments": argv,
        "mode": "reused extracts" if reuse else "extractors run",
        "inputs": {
            "activeCsv": ({"path": rel(active_csv), "sha256": sha256_file(active_csv), "rows": csv_rows}
                          if active_csv else None),
            "clientCatalog": ({"path": rel(args.client_catalog.resolve()), "sha256": sha256_file(args.client_catalog.resolve()),
                               "metricRows": client_rows} if args.client_catalog else None),
            "pilotEvidence": ({"path": rel(args.pilot_evidence), "sha256": sha256_file(args.pilot_evidence)}
                              if pilot_doc else None),
            "ngSources": {
                "labelsCombinedSha256": ((raw or {}).get("sources") or {}).get("combinedSha256"),
                "labelsSourceFileCount": ((raw or {}).get("sources") or {}).get("fileCount"),
                "ngBuiltAt": ((raw or {}).get("sources") or {}).get("builtAt"),
                "entityFiles": (schemas or {}).get("files"),
                "entityTables": (schemas or {}).get("tables"),
                "entityFailures": len((schemas or {}).get("failures") or []),
                "views": len((views or {}).get("views") or []),
                "viewsSkipped": len((views or {}).get("skipped") or []),
                "viewOccurrences": len((occurrences or {}).get("occurrences") or []),
                "viewOccurrencesUnresolved": sum(1 for o in (occurrences or {}).get("occurrences") or []
                                                 if o.get("status") == "unresolved"),
            },
            "api": {"base": (api or {}).get("base"), "scopes": ["/".join(s) for s in api_scopes],
                    "calls": (api or {}).get("calls", [])},
        },
        "extractors": {rel(p): sha256_file(p) for p in EXTRACTOR_FILES + VIEW_FILES},
        "extractorExtensions": {
            rel(READER): "reads NG's build (MetadataRegistry, MetricsWrapper class trees, entity schema registry) and "
                         "writes the labels and schemas layouts; adds per metric `unitState`, `derivedFrom`, "
                         "`valueType`, `rollup` and to the registry `withheldByScope`, `unreadKinds`, `metricFields`, "
                         "`allowedValuesField`",
        },
        "stages": {name: stage.to_json() for name, stage in stages.items()},
        "incomplete": incomplete,
        "counts": counts,
        "problemClasses": PROBLEMS,
        "outputs": {name: {"path": rel(out / name), "sha256": sha256_file(out / name)}
                    for name in ("inventory.csv", "findings.csv")},
    }
    write_summary(out / "summary.md", findings=findings, inventory=inventory, stages=stages,
                  incomplete=incomplete, pilot_doc=pilot_doc, pilot_checks=pilot_checks, args=args,
                  manifest_counts=counts)
    manifest["outputs"]["summary.md"] = {"path": rel(out / "summary.md"), "sha256": sha256_file(out / "summary.md")}
    manifest["pilotChecks"] = pilot_checks
    verdict = None
    if args.gate or args.write_baseline:
        baseline = args.baseline.resolve()
        verdict = gate_verdict(findings, read_baseline(baseline), stages, baseline=baseline, api_asked=bool(api_scopes))
        manifest["gate"] = {
            "baseline": rel(baseline), "baselineFound": verdict.baseline_found, "baselineFindings": verdict.baseline_count,
            "passed": verdict.passed, "newBlocking": len(verdict.new_blocking), "newReported": len(verdict.new_reported),
            "gone": len(verdict.gone), "stagesNotRead": [s.name for s in verdict.unread],
            "extractionErrors": {"run": verdict.errors_now, "baseline": verdict.errors_before},
        }
    duration = time.monotonic() - started
    manifest["durationSeconds"] = round(duration, 1)
    (out / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"[audit_ng_metadata] {n_inv} inventory rows, {n_find} findings -> {rel(out)} ({duration:.1f} s)")
    for name, stage in stages.items():
        print(f"  stage {name}: {stage.state}")
    if verdict is None:
        return 0
    if unavailable_line(stages):
        print(f"[metadata gate] {unavailable_line(stages)}")

    writing = bool(args.write_baseline)
    write_gate(out / "gate.md", verdict, stages=stages, manifest=manifest,
               reused_from=extract if reuse else None, writing=writing, duration=duration)
    summary = (f"{len(verdict.new_blocking)} new blocking, {len(verdict.new_reported)} new reported, "
               f"{len(verdict.gone)} gone from the baseline, stages not read: "
               f"{', '.join(s.name for s in verdict.unread) or 'none'}, extraction errors "
               f"{verdict.errors_now} (baseline {verdict.errors_before})")
    if writing:
        if verdict.unread:
            print(f"[metadata gate] baseline NOT written ({summary}) -> {rel(out / 'gate.md')}")
            return 1
        reason = args.reason_file.read_text(encoding="utf-8") if args.reason_file else ""
        write_baseline(out, verdict, stages=stages, findings=findings, reason=reason)
        print(f"[metadata gate] baseline rewritten: {rel(verdict.baseline)} ({summary}); "
              f"the accepted difference is in {rel(verdict.baseline.parent / BASELINE_REWRITE_NOTE)}")
        return 0
    word = "PASSED" if verdict.passed else ("FAILED (no baseline)" if not verdict.baseline_found else "FAILED")
    print(f"[metadata gate] {word}: {summary} -> {rel(out / 'gate.md')}")
    return 0 if verdict.passed else 1


if __name__ == "__main__":
    raise SystemExit(main())
