#!/usr/bin/env python3
"""Offline checks of the metadata gate (tools/audit_ng_metadata.py --gate).

Every run replays a small hand-made set of extractor outputs (--from-extracts): one storage
platform with one kind and one stored column that has its definition. Nothing here reads NG over
the network or calls a model; every output goes to pytest's temporary folder.

    cd server-nest/pyxbotagent
    .venv/bin/python -m pytest -q -p no:cacheprovider -c pytest.ini tests/tools/test_metadata_gate.py
"""
from __future__ import annotations

import copy
import csv
import json
import shutil
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools"))
sys.path.insert(0, str(Path(__file__).resolve().parent))

import audit_ng_metadata as audit  # noqa: E402
from fake_ng_dist import write_fake_dist  # noqa: E402

SCOPE = "storage/gatedemo/volume"
TABLE = "metrics_gatedemo_volume"
DESCRIBED = "gatedemo_read_ops"
UNDESCRIBED = "gatedemo_write_ops"


# ------------------------------------------------------------------------------------------------ a small source tree

def _definition(key: str, label: str, *, precision: int | None = 0) -> dict:
    rec = {"metric": key, "label": label, "longLabel": f"{label} Operations", "unit": "IOPS", "rawUnit": "IOPS",
           "metricType": "iops", "labelSource": "class_tree_metrics", "path": f"metrics.{key}",
           "inNgMetricList": True}
    if precision is not None:
        rec["defaultPrecision"] = precision
    return rec


def _estate() -> dict:
    """What the extractors would read from a source tree with one described column."""
    labels = {
        "scopes": {SCOPE: {
            "subsystemLabel": "Volume", "definedIn": "class_tree",
            "metrics": {DESCRIBED: _definition(DESCRIBED, "Read")},
            "configuration": {"name": {"label": "Volume Name", "labelSource": "class_tree_configuration"}},
        }},
        "registry": {
            "classKeysDeclared": ["storage"],
            "classes": {"storage": {"exportName": "GateDemoStorage", "found": True, "label": "Storage"}},
            "platforms": {"storage/gatedemo": {"label": "Gate Demo Array", "definedIn": "class_tree",
                                               "subsystems": {"volume": {"label": "Volume"}}}},
            "units": {"known": ["IOPS", "percent"]},
            "propertyFlags": {},
            "unclaimedByScope": {},
        },
        "conflicts": [],
    }
    schemas = {"files": 1, "tables": 1, "failures": [], "byTable": {TABLE: {
        "table": TABLE, "schema": "metrics", "file": "gatedemo/GateDemoVolume.entity.ts",
        "columns": [DESCRIBED], "columnTypes": {DESCRIBED: {"type": "float4", "nullable": True}},
        "aggregation": {}, "registryFound": True}}}
    return {"labels": labels, "schemas": schemas, "views": {"views": [], "skipped": []},
            "occurrences": {"occurrences": []}}


def _with_undescribed_column(estate: dict) -> dict:
    """A change that stores a new column and does not define it."""
    out = copy.deepcopy(estate)
    table = out["schemas"]["byTable"][TABLE]
    table["columns"].append(UNDESCRIBED)
    table["columnTypes"][UNDESCRIBED] = {"type": "float4", "nullable": True}
    return out


def _with_definition(estate: dict, *, precision: int | None = 0) -> dict:
    """The same change after the author wrote the definition into the source."""
    out = copy.deepcopy(estate)
    out["labels"]["scopes"][SCOPE]["metrics"][UNDESCRIBED] = _definition(UNDESCRIBED, "Write", precision=precision)
    return out


def _write_extracts(folder: Path, estate: dict, *, without: tuple[str, ...] = ()) -> Path:
    files = {audit.LABELS_RAW: estate["labels"], audit.SCHEMAS_JSON: estate["schemas"],
             audit.VIEWS_JSON: estate["views"], audit.OCCURRENCES_JSON: estate["occurrences"]}
    if estate.get("views_unavailable"):
        files[audit.VIEWS_UNAVAILABLE_JSON] = estate["views_unavailable"]
    for name, doc in files.items():
        if name in without:
            continue
        path = folder / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(doc), encoding="utf-8")
    return folder


def _active_csv(folder: Path) -> Path:
    path = folder / "active.csv"
    path.parent.mkdir(parents=True, exist_ok=True)
    fields = ["ID", "Class Name", "HW Type Name", "Subsystem Name", "Name", "Label", "Unit", "Default Precision", "Notes"]
    with path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=fields)
        writer.writeheader()
        writer.writerow({"ID": "1", "Class Name": "storage", "HW Type Name": "gatedemo", "Subsystem Name": "volume",
                         "Name": DESCRIBED, "Label": "Read", "Unit": "IOPS", "Default Precision": "0", "Notes": ""})
    return path


class Gate:
    """Runs the audit in gate mode over one replayed source tree at a time."""

    def __init__(self, root: Path) -> None:
        self.root = root
        self.baseline = root / "baseline" / "findings.csv"
        self.active_csv = _active_csv(root / "inputs")
        self.runs = 0

    def run(self, estate: dict, *extra: str, without: tuple[str, ...] = ()) -> tuple[int, str, Path]:
        self.runs += 1
        run_dir = self.root / f"run{self.runs}"
        extract = _write_extracts(run_dir / "extract", estate, without=without)
        out = run_dir / "out"
        code = audit.main(["--out-dir", str(out), "--active-csv", str(self.active_csv),
                           "--pilot-evidence", "none", "--from-extracts", str(extract),
                           "--baseline", str(self.baseline), *extra])
        gate_md = out / "gate.md"
        return code, gate_md.read_text(encoding="utf-8") if gate_md.is_file() else "", out

    def check(self, estate: dict, **kw) -> tuple[int, str, Path]:
        return self.run(estate, "--gate", **kw)

    def write_baseline(self, estate: dict, **kw) -> tuple[int, str, Path]:
        return self.run(estate, "--write-baseline", **kw)

    def baseline_rows(self) -> list[dict[str, str]]:
        with self.baseline.open(encoding="utf-8", newline="") as handle:
            return list(csv.DictReader(handle))

    def add_baseline_rows(self, *findings: audit.Finding) -> None:
        with self.baseline.open("a", encoding="utf-8", newline="") as handle:
            writer = csv.DictWriter(handle, fieldnames=audit.FINDING_FIELDS)
            for finding in findings:
                writer.writerow(finding.row())


@pytest.fixture()
def gate(tmp_path: Path) -> Gate:
    return Gate(tmp_path)


# ------------------------------------------------------------------------------------------------ the gate

def test_a_new_missing_definition_fails_the_gate_and_is_named_in_gate_md(gate: Gate) -> None:
    code, _md, _out = gate.write_baseline(_estate())
    assert code == 0

    code, md, out = gate.check(_with_undescribed_column(_estate()))

    assert code == 1
    assert "FAILED" in md
    blocking = md.split("## New findings that block", 1)[1].split("\n## ", 1)[0]
    assert UNDESCRIBED in blocking and "missing_definition" in blocking
    assert "NG source" in blocking, "the line says the fix belongs in the NG source, not in a CSV"
    assert (out / "findings.csv").is_file(), "the audit outputs are still written in gate mode"


def test_a_finding_the_baseline_carries_passes(gate: Gate) -> None:
    changed = _with_undescribed_column(_estate())
    gate.write_baseline(changed)
    assert any(r["key"] == UNDESCRIBED and r["problem"] == "missing_definition" for r in gate.baseline_rows())

    code, md, _out = gate.check(changed)

    assert code == 0
    assert "PASSED" in md


def test_an_extraction_error_the_baseline_does_not_have_is_never_a_pass(gate: Gate) -> None:
    gate.write_baseline(_estate())
    unread = copy.deepcopy(_estate())
    unread["labels"]["registry"]["unclaimedByScope"] = {
        SCOPE: [{"metric": "gatedemo_spread_ops", "shape": "spread", "path": "metrics[...spread]"}]}

    code, md, _out = gate.check(unread)

    assert code == 1
    blocking = md.split("## New findings that block", 1)[1].split("\n## ", 1)[0]
    assert "extraction_error" in blocking and "gatedemo_spread_ops" in blocking
    assert "an extraction error is never a pass" in md.lower()


def test_a_stage_that_could_not_be_read_fails_even_when_the_baseline_carries_its_error(gate: Gate) -> None:
    gate.write_baseline(_estate())
    # Someone copied the failed stage's error into the baseline; the gate still does not pass.
    gate.add_baseline_rows(audit.Finding("*", "*", "*", "stage:schemas", "source", "extraction_error",
                                         "extraction_error"))

    code, md, _out = gate.check(_estate(), without=(audit.SCHEMAS_JSON,))

    assert code == 1
    assert "schemas" in md.split("## Stages", 1)[1].split("\n## ", 1)[0]
    assert "failed" in md


def test_a_finding_gone_from_the_run_passes_with_a_stale_baseline_note(gate: Gate) -> None:
    gate.write_baseline(_estate())
    gone = audit.Finding("storage", "gatedemo", "volume", "gatedemo_retired_ops", "metric", "missing_label", "open")
    gate.add_baseline_rows(gone)
    before = gate.baseline.read_bytes()

    code, md, _out = gate.check(_estate())

    assert code == 0
    assert "baseline stale" in md.lower()
    assert "gatedemo_retired_ops" in md
    assert gate.baseline.read_bytes() == before, "a vanished finding never corrects the baseline by itself"


def test_an_undescribed_column_fails_and_passes_once_its_definition_is_written(gate: Gate) -> None:
    # The plan's acceptance: a trial change adding an undescribed metric does not pass; after the
    # source definition is written it passes, and nothing in the chat catalog or MCP changes for it.
    gate.write_baseline(_estate())

    code, _md, _out = gate.check(_with_undescribed_column(_estate()))
    assert code == 1

    code, md, _out = gate.check(_with_definition(_with_undescribed_column(_estate())))
    assert code == 0, md
    assert "PASSED" in md


def test_counterexample_a_new_finding_of_a_reported_class_is_listed_and_does_not_block(gate: Gate) -> None:
    # Historical debt is reported, not blocking: a definition without Default Precision passes, and
    # the listing that does not carry the new key yet is named as stale.
    gate.write_baseline(_estate())

    code, md, _out = gate.check(_with_definition(_with_undescribed_column(_estate()), precision=None))

    assert code == 0, md
    reported = md.split("## New findings reported, not blocking", 1)[1].split("\n## ", 1)[0]
    assert "missing_precision" in reported and UNDESCRIBED in reported
    assert "stale_client_listing" in reported


def test_write_baseline_refuses_a_run_whose_stage_could_not_be_read(gate: Gate) -> None:
    gate.write_baseline(_estate())
    before = gate.baseline.read_bytes()

    code, md, _out = gate.write_baseline(_estate(), without=(audit.VIEWS_JSON,))

    assert code == 1
    assert gate.baseline.read_bytes() == before
    assert "not written" in md.lower()


def test_write_baseline_keeps_the_accepted_difference_next_to_the_baseline(gate: Gate) -> None:
    gate.write_baseline(_estate())

    code, _md, _out = gate.write_baseline(_with_undescribed_column(_estate()))

    assert code == 0
    assert (gate.baseline.parent / "manifest.json").is_file()
    accepted = (gate.baseline.parent / audit.BASELINE_REWRITE_NOTE).read_text(encoding="utf-8")
    assert UNDESCRIBED in accepted and "missing_definition" in accepted
    assert any(r["key"] == UNDESCRIBED for r in gate.baseline_rows())


def test_the_gate_without_a_baseline_does_not_pass(gate: Gate) -> None:
    code, md, _out = gate.check(_estate())

    assert code == 1
    assert "no baseline" in md.lower()


def test_a_replayed_run_says_the_sources_were_not_read(gate: Gate) -> None:
    gate.write_baseline(_estate())

    _code, md, _out = gate.check(_estate())

    assert "replayed extracts" in md
    assert "sources were not read" in md


def test_every_problem_class_has_a_gate_role() -> None:
    assert set(audit.GATE_ROLES) == set(audit.PROBLEMS)
    blocking = {p for p, role in audit.GATE_ROLES.items() if role == "blocks"}
    assert blocking == {"missing_definition", "missing_label", "unknown_unit", "unit_conflict", "datatype_mismatch",
                        "unpublished_definition", "missing_scope_label", "wrong_kind", "missing_enum_values",
                        "extraction_error"}
    assert {"missing_precision", "ambiguous_label", "label_conflict", "stale_client_listing",
            "undeclared_derivation", "unverified_calculation"} <= set(audit.GATE_ROLES) - blocking


def test_the_gate_does_not_run_without_its_extractors(gate: Gate, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(audit, "EXTRACTOR_FILES", (gate.root / "missing-extractor.js",))
    out = gate.root / "out"

    code = audit.main(["--gate", "--baseline", str(gate.baseline), "--out-dir", str(out)])

    assert code == audit.GATE_NOT_RUN
    md = (out / "gate.md").read_text(encoding="utf-8")
    assert "NOT RUN" in md and "missing-extractor.js" in md
    assert "PASSED" not in md


# ------------------------------------------------------------------------------------------------ over a build, no graphs

needs_node = pytest.mark.skipif(shutil.which("node") is None, reason="node is not installed")


class BuildGate:
    """Runs the gate for real over a stand-in NG build, without the graph extractor."""

    def __init__(self, root: Path) -> None:
        self.root = root
        self.baseline = root / "baseline" / "findings.csv"
        self.runs = 0

    def run(self, *extra: str, **fake) -> tuple[int, str]:
        self.runs += 1
        dist = write_fake_dist(self.root / "ng", **fake)
        out = self.root / f"run{self.runs}"
        code = audit.main(["--out-dir", str(out), "--ng-dist", str(dist), "--pilot-evidence", "none",
                           "--baseline", str(self.baseline), *extra])
        gate_md = out / "gate.md"
        return code, gate_md.read_text(encoding="utf-8") if gate_md.is_file() else ""


@pytest.fixture()
def build_gate(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> BuildGate:
    monkeypatch.setattr(audit, "VIEW_FILES", (tmp_path / "extract-product-metric-views.js",))
    return BuildGate(tmp_path)


def _section(md: str, title: str) -> str:
    return md.split(f"## {title}", 1)[1].split("\n## ", 1)[0]


@needs_node
def test_without_the_graph_stage_the_gate_decides_on_what_it_checked_and_says_so_once(
        build_gate: BuildGate, capsys: pytest.CaptureFixture) -> None:
    code, md = build_gate.run("--write-baseline")
    assert code == 0, md
    capsys.readouterr()

    code, md = build_gate.run("--gate")

    assert code == 0, md
    said = [line for line in capsys.readouterr().out.splitlines() if "Not checked" in line]
    assert len(said) == 1 and "views" in said[0]
    assert "PASSED" in md and "Not checked: views" in md
    stages = _section(md, "Stages")
    assert "| views | unavailable | not checked |" in stages
    assert "| labels | ok | yes |" in stages and "| schemas | ok | yes |" in stages


@needs_node
def test_without_the_graph_stage_a_new_gap_still_fails(build_gate: BuildGate) -> None:
    build_gate.run("--write-baseline")

    code, md = build_gate.run("--gate", undefined_column=True)

    assert code == 1
    assert "undefined_col" in _section(md, "New findings that block") and "Not checked: views" in md


@needs_node
def test_baseline_rows_of_the_graph_stage_are_not_called_gone(build_gate: BuildGate) -> None:
    build_gate.run("--write-baseline")
    drawn = audit.Finding("tape", "libx", "device", "drawn_only", "metric", "missing_definition", "open",
                          rule="drawn_without_definition")
    with build_gate.baseline.open("a", encoding="utf-8", newline="") as handle:
        csv.DictWriter(handle, fieldnames=audit.FINDING_FIELDS).writerow(drawn.row())

    code, md = build_gate.run("--gate")

    assert code == 0
    assert "drawn_only" in _section(md, "In the baseline, not checked on this run")
    assert "drawn_only" not in _section(md, "Gone from the run")


@needs_node
def test_a_rewrite_note_is_short_and_says_why(build_gate: BuildGate, tmp_path: Path) -> None:
    build_gate.run("--write-baseline")
    reason = tmp_path / "why.md"
    reason.write_text("The new column is a known gap, fixed in the next change.", encoding="utf-8")

    code, _md = build_gate.run("--write-baseline", "--reason-file", str(reason), undefined_column=True)

    assert code == 0
    note = (build_gate.baseline.parent / audit.BASELINE_REWRITE_NOTE).read_text(encoding="utf-8")
    assert "undefined_col" in note and "known gap" in note and "Not checked: views" in note
    assert len(note.splitlines()) < 40


@needs_node
def test_a_build_that_fails_to_load_fails_the_gate_and_is_not_skipped(build_gate: BuildGate) -> None:
    build_gate.run("--write-baseline")
    before = build_gate.baseline.read_bytes()

    code, md = build_gate.run("--gate", broken_build=True)
    assert code == 1
    assert "| labels | failed | NO |" in _section(md, "Stages")

    code, _md = build_gate.run("--write-baseline", broken_build=True)
    assert code == 1 and build_gate.baseline.read_bytes() == before


def test_the_gate_does_not_run_without_the_ng_build(gate: Gate) -> None:
    out = gate.root / "out"

    code = audit.main(["--gate", "--baseline", str(gate.baseline), "--out-dir", str(out),
                       "--ng-dist", str(gate.root / "no-build")])

    assert code == audit.GATE_NOT_RUN
    md = (out / "gate.md").read_text(encoding="utf-8")
    assert "NOT RUN" in md and "MetadataRegistry.js" in md


def test_a_replay_keeps_the_graph_stage_unavailable(gate: Gate) -> None:
    estate = {**_estate(), "views_unavailable": {"reason": "graph usage not checked: no view extractor here"}}
    gate.write_baseline(estate, without=(audit.VIEWS_JSON, audit.OCCURRENCES_JSON))

    code, md, _out = gate.check(estate, without=(audit.VIEWS_JSON, audit.OCCURRENCES_JSON))

    assert code == 0, md
    assert "no view extractor here" in _section(md, "Stages")
