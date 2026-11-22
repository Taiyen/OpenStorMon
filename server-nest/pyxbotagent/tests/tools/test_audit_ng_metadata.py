"""Tests for the NG metadata audit, on small fixture extracts and without network or Node.

The audit is run with --from-extracts, so each test states exactly what the extractors "said".
The two properties that matter most: a source that could not be read is reported as an
extraction error and never as a missing metric, and a key on two kinds stays two records.

    cd server-nest/pyxbotagent && .venv/bin/python -m pytest -q -p no:cacheprovider -c pytest.ini tests/tools/test_audit_ng_metadata.py
"""
from __future__ import annotations

import csv
import importlib.util
import json
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent))
from fake_ng_dist import write_fake_dist  # noqa: E402

TOOLS = Path(__file__).resolve().parents[2] / "tools"
AUDIT = TOOLS / "audit_ng_metadata.py"


def _load():
    spec = importlib.util.spec_from_file_location("audit_ng_metadata", AUDIT)
    module = importlib.util.module_from_spec(spec)
    # dataclasses look their module up by name while the file is still loading
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


audit = _load()

CSV_FIELDS = ["ID", "Class", "HW Type", "Subsystem", "Class Name", "HW Type Name", "Subsystem Name", "Path",
              "Name", "Label", "Long Label", "Type Label", "Type", "Unit", "Unit Shortcut", "Default Prefix",
              "Default Precision", "Min Y", "Stackable", "Imported", "Notes"]


def metric(label, unit, *, in_list=True, precision=None, long_label=None, source="class_tree_metrics", key=""):
    rec = {"label": label, "longLabel": long_label or label, "rawUnit": unit, "unit": unit,
           "labelSource": source, "path": f"metrics.{key}", "inNgMetricList": in_list}
    if precision is not None:
        rec["defaultPrecision"] = precision
    return rec


def labels_doc() -> dict:
    device = {
        "capacity_total": metric("Total", "bytes", precision=1, long_label="Capacity Total", key="capacity_total"),
        "capacity_compressed_total": metric("Total", "bytes", precision=1, long_label="Capacity Compressed Total",
                                            key="capacity_compressed_total"),
        "read_max": metric("Read", "terabytes_per_hour", key="read_max"),
        "ghost_max": metric("Ghost", "count", precision=0, key="ghost_max"),
        "cpu": metric("CPU", "percent", precision=1, key="cpu"),
        "temperature": metric("Temp", "temperature", precision=1, key="temperature"),
        "pageonly": metric("Page only", "count", in_list=False, precision=0, source="class_tree_single", key="pageonly"),
    }
    return {
        "sources": {"combinedSha256": "fixture", "fileCount": 1},
        "scopes": {
            "tape/libx/device": {
                "metrics": device,
                "configuration": {"operation": {"label": "Operation", "labelSource": "class_tree_configuration"}},
                "crossGrain": [{"metric": "cpu", "childSubsystem": ["cpu"], "labelSource": "class_tree_overview",
                                "path": "overview.graphs[0].partialMetrics[0]", "inNgMetricList": False}],
            },
            "tape/libx/drive": {"metrics": {"temperature": metric("Temp %", "percent", precision=1, key="temperature")},
                                "configuration": {}},
            "tape/libx/cpu": {"metrics": {"cpu": metric("CPU", "percent", precision=1, key="cpu")}, "configuration": {}},
            "tape/liby/device": {"metrics": {"z_metric": metric("Z", "count", precision=0, key="z_metric")},
                                 "configuration": {}},
        },
        "conflicts": [],
        "registry": {
            "classKeysDeclared": ["tape"],
            "classes": {"tape": {"exportName": "FixtureTapeThatDoesNotExist", "found": True, "label": "Tape"}},
            "platforms": {
                "tape/libx": {"label": "Lib X", "subsystems": {"device": {"label": "Device"}, "drive": {"label": "Drive"},
                                                               "cpu": {"label": "CPU"}}},
                "tape/liby": {"label": "Lib Y", "subsystems": {"device": {"label": "Device"}}},
            },
            "units": {"known": ["bytes", "count", "percent", "temperature", "terabytes_per_hour"], "shortcut": {}},
            "propertyFlags": {},
            "unclaimedByScope": {},
        },
    }


def schemas_doc(failures: list[dict] | None = None) -> dict:
    return {
        "files": 3,
        "tables": 3,
        "failures": failures or [],
        "byTable": {
            "metrics_libx_device": {
                "table": "metrics_libx_device", "file": "libx/libxDevice.entity.ts",
                "columns": ["capacity_compressed_total", "capacity_total", "cartridge_name", "ghost", "read", "temperature"],
                "columnTypes": {c: {"type": "varchar" if c == "cartridge_name" else "float4", "nullable": True}
                                for c in ["capacity_compressed_total", "capacity_total", "cartridge_name", "ghost",
                                          "read", "temperature"]},
                "aggregation": {"read": {"metricType": None, "automaticMax": True},
                                "cartridge_name": {"metricType": "max", "automaticMax": False}},
            },
            "metrics_libx_drive": {"table": "metrics_libx_drive", "file": "libx/libxDrive.entity.ts",
                                   "columns": ["temperature"],
                                   "columnTypes": {"temperature": {"type": "float4", "nullable": True}}, "aggregation": {}},
            "metrics_libx_cpu": {"table": "metrics_libx_cpu", "file": "libx/libxCpu.entity.ts", "columns": ["cpu"],
                                 "columnTypes": {"cpu": {"type": "float4", "nullable": True}}, "aggregation": {}},
        },
    }


def views_doc() -> dict:
    return {"views": [{"target": "tape/libx/device", "input": "tape/libx/device", "metrics": ["capacity_total"],
                       "source": "src/service/menu/menu/libx/Page.ts", "line": 3}],
            "skipped": [{"source": "src/service/menu/menu/libx/Page.ts", "line": 9, "reason": "dynamic"}]}


def occurrences_doc() -> dict:
    return {"occurrences": [
        {"status": "unresolved", "source": "src/service/menu/menu/libx/Page.ts", "line": 12,
         "expression": "tabFactory.addTab('Temp', { metric: 'temperature' })"},
        {"status": "exported", "source": "src/service/menu/menu/libx/Page.ts", "line": 3,
         "expression": "tabFactory.addTab('Cap', { metric: 'capacity_total' })"},
    ]}


def write_extracts(root: Path, *, labels=True, schemas=True, failures=None) -> Path:
    extract = root / "extract"
    (extract / "labels").mkdir(parents=True)
    (extract / "view-occurrences").mkdir(parents=True)
    if labels:
        (extract / "labels" / "ng-labels.raw.json").write_text(json.dumps(labels_doc()), encoding="utf-8")
    if schemas:
        (extract / "ng-metric-schemas.json").write_text(json.dumps(schemas_doc(failures)), encoding="utf-8")
    (extract / "product-metric-views.json").write_text(json.dumps(views_doc()), encoding="utf-8")
    (extract / "view-occurrences" / "source-occurrences.json").write_text(json.dumps(occurrences_doc()),
                                                                          encoding="utf-8")
    return extract


def write_csv(root: Path, rows: list[dict]) -> Path:
    path = root / "active.csv"
    with path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=CSV_FIELDS)
        writer.writeheader()
        for i, row in enumerate(rows, 1):
            writer.writerow({**{f: "" for f in CSV_FIELDS}, "ID": str(i), **row})
    return path


def csv_row(cls, platform, kind, key, label, unit, precision=""):
    return {"Class Name": cls, "HW Type Name": platform, "Subsystem Name": kind, "Name": key, "Label": label,
            "Unit": unit, "Default Precision": precision}


def run(tmp_path: Path, *, labels=True, schemas=True, failures=None, csv_rows=None, pilot="none") -> dict:
    extract = write_extracts(tmp_path, labels=labels, schemas=schemas, failures=failures)
    active = write_csv(tmp_path, csv_rows if csv_rows is not None else
                       [csv_row("tape", "libx", "device", "capacity_total", "Total", "bytes", "1")])
    out = tmp_path / "out"
    code = audit.main(["--out-dir", str(out), "--active-csv", str(active), "--from-extracts", str(extract),
                       "--pilot-evidence", str(pilot)])
    assert code == 0
    with (out / "findings.csv").open(encoding="utf-8") as handle:
        findings = list(csv.DictReader(handle))
    with (out / "inventory.csv").open(encoding="utf-8") as handle:
        inventory = list(csv.DictReader(handle))
    manifest = json.loads((out / "manifest.json").read_text(encoding="utf-8"))
    return {"findings": findings, "inventory": inventory, "manifest": manifest, "out": out}


def pick(rows, **want):
    return [r for r in rows if all(r.get(k) == v for k, v in want.items())]


# ----------------------------------------------------------------------------- extraction errors

def test_a_failed_schema_extraction_is_not_a_missing_metric(tmp_path):
    result = run(tmp_path, schemas=False)
    findings = result["findings"]
    assert pick(findings, problem="extraction_error", key="stage:schemas"), "the failed stage is reported"
    for problem in ("unverified_calculation", "wrong_kind", "undeclared_derivation", "datatype_mismatch"):
        assert not pick(findings, problem=problem), f"{problem} must not come from an unread schema"
    assert not [f for f in pick(findings, problem="missing_definition") if "column" in f["rule"]]
    states = {r["column_state"] for r in result["inventory"] if r["record_type"] == "metric"}
    assert states == {"unknown"}
    assert any(i["part"] == "stage schemas" for i in result["manifest"]["incomplete"])


def test_an_unreadable_entity_file_makes_only_its_platform_unknown(tmp_path):
    without = run(tmp_path / "a")
    assert pick(without["findings"], platform="liby", key="z_metric", problem="unverified_calculation"), \
        "a platform with no tables and no failure is reported"
    failed = run(tmp_path / "b", failures=[{"file": "liby/libyDevice.entity.ts", "error": "boom"}])
    assert not pick(failed["findings"], platform="liby", key="z_metric", problem="unverified_calculation")
    assert pick(failed["findings"], problem="extraction_error", rule="schema_failure")
    row = pick(failed["inventory"], platform="liby", kind="device", key="z_metric")[0]
    assert row["column_state"] == "unknown"
    assert pick(failed["findings"], platform="libx", key="ghost_max", problem="unverified_calculation"), \
        "the other platform is still checked"


def test_a_failed_label_extraction_reports_no_missing_definition_or_label(tmp_path):
    result = run(tmp_path, labels=False)
    findings = result["findings"]
    assert pick(findings, problem="extraction_error", key="stage:labels")
    for problem in ("missing_definition", "missing_label", "unknown_unit", "missing_precision", "stale_client_listing"):
        assert not pick(findings, problem=problem), f"{problem} must not come from unread definitions"
    text = pick(findings, problem="datatype_mismatch", key="cartridge_name")
    assert text and text[0]["class"] == "?", "stored types are still facts, with the class unknown"


# ----------------------------------------------------------------------------- kinds stay apart

def test_the_same_key_on_two_kinds_stays_two_records(tmp_path):
    result = run(tmp_path)
    rows = pick(result["inventory"], platform="libx", key="temperature", record_type="metric")
    assert {(r["kind"], r["unit"], r["label"]) for r in rows} == {("device", "temperature", "Temp"),
                                                                ("drive", "percent", "Temp %")}
    assert not pick(result["findings"], key="temperature", problem="unit_conflict")
    assert not pick(result["findings"], key="temperature", problem="label_conflict")


def test_a_parent_graph_reading_a_child_is_a_wrong_kind(tmp_path):
    result = run(tmp_path)
    hit = pick(result["findings"], platform="libx", kind="device", key="cpu", problem="wrong_kind")
    assert hit and hit[0]["status"] == "open" and "cpu" in hit[0]["current"]
    assert not pick(result["findings"], kind="cpu", key="cpu", problem="wrong_kind")


# ----------------------------------------------------------------------------- stored columns

def test_a_max_companion_is_derived_only_when_the_base_builds_one(tmp_path):
    findings = run(tmp_path)["findings"]
    assert pick(findings, kind="device", key="read_max", problem="undeclared_derivation")
    assert not pick(findings, kind="device", key="read_max", problem="unverified_calculation")
    base = pick(findings, kind="device", key="read", problem="missing_definition")
    assert base and base[0]["status"] == "exception_candidate"
    assert pick(findings, kind="device", key="ghost_max", problem="unverified_calculation"), \
        "a base column without automaticMax has no _max companion"


def test_a_text_column_is_a_datatype_finding(tmp_path):
    findings = run(tmp_path)["findings"]
    hit = pick(findings, kind="device", key="cartridge_name", problem="datatype_mismatch")
    assert hit and "varchar" in hit[0]["current"]


# ----------------------------------------------------------------------------- definitions

def test_precision_labels_and_publication(tmp_path):
    findings = run(tmp_path)["findings"]
    assert pick(findings, kind="device", key="read_max", problem="missing_precision")
    assert not pick(findings, kind="device", key="capacity_total", problem="missing_precision")
    shared = pick(findings, kind="device", problem="ambiguous_label")
    assert {f["key"] for f in shared} == {"capacity_total", "capacity_compressed_total"}
    assert pick(findings, kind="device", key="pageonly", problem="unpublished_definition")
    assert pick(findings, problem="missing_enum_values", record_type="format")


# ----------------------------------------------------------------------------- usage is never "unused"

def test_unproved_graphs_make_usage_unproved_not_unused(tmp_path):
    inventory = run(tmp_path)["inventory"]
    states = {r["view_state"] for r in inventory if r["record_type"] == "metric"}
    assert "unused" not in states
    cap = pick(inventory, kind="device", key="capacity_total", record_type="metric")[0]
    assert cap["view_state"] == "proved"
    temp = pick(inventory, kind="drive", key="temperature", record_type="metric")[0]
    assert temp["view_state"] == "unproved_graph_on_platform"
    assert "Page.ts:12" in temp["view_refs"]
    ghost = pick(inventory, kind="device", key="ghost_max", record_type="metric")[0]
    assert ghost["view_state"] == "not_proved"


# ----------------------------------------------------------------------------- client listings

def test_a_client_listing_that_disagrees_with_the_source_is_stale(tmp_path):
    rows = [csv_row("tape", "libx", "device", "capacity_total", "Total", "bytes", "1"),
            csv_row("tape", "libx", "device", "old_key", "Old", "count"),
            csv_row("tape", "libz", "device", "k", "K", "count"),
            csv_row("tape", "libx", "device", "cpu", "CPU", "percent", "1")]
    findings = run(tmp_path, csv_rows=rows)["findings"]
    assert pick(findings, key="old_key", problem="stale_client_listing", rule="csv_key_gone")
    assert pick(findings, platform="libz", problem="stale_client_listing", rule="csv_kind_gone")
    assert not pick(findings, key="capacity_total", problem="stale_client_listing")
    assert pick(findings, kind="device", key="read_max", problem="stale_client_listing", rule="csv_key_missing")


# ----------------------------------------------------------------------------- pilot evidence

def test_pilot_evidence_is_re_read_and_goes_stale(tmp_path):
    source = tmp_path / "Collector.ts"
    source.write_text("line one\n  value: compute(x) / 1024\n", encoding="utf-8")
    pilot = tmp_path / "pilot.json"
    pilot.write_text(json.dumps({
        "class": "tape", "platform": "libx", "kinds": ["device"],
        "findings": [{"id": "p1", "problem": "unit_conflict", "status": "needs_evidence",
                      "targets": {"device": ["read_max"]}, "current": "c", "detail": "d",
                      "fix_location": "somewhere",
                      "evidence": [{"file": str(source), "line": 2, "contains": "compute(x) / 1024"}]}],
        "checks": [],
    }), encoding="utf-8")
    fresh = run(tmp_path / "fresh", pilot=pilot)
    hit = pick(fresh["findings"], key="read_max", problem="unit_conflict")[0]
    assert hit["status"] == "needs_evidence" and f"{source}:2" in hit["evidence"]
    source.write_text("line one\n  value: somethingElse(x)\n", encoding="utf-8")
    stale = run(tmp_path / "stale", pilot=pilot)
    hit = pick(stale["findings"], key="read_max", problem="unit_conflict")[0]
    assert hit["status"] == "evidence_stale"


# ----------------------------------------------------------------------------- the audited installation

def test_api_answers_are_compared_and_failed_calls_are_extraction_errors(tmp_path):
    extract = write_extracts(tmp_path)
    (extract / "api").mkdir()
    (extract / "api" / "index.json").write_text(json.dumps({
        "base": "https://fixture",
        "calls": [{"path": "architecture/class/tape/hw_type/libx/subsystem/drive/metrics", "ok": False,
                   "error": "NgHttpError: timeout"}],
        "scopes": {
            "tape/libx/device": {
                "metrics": [{"metric": "capacity_total", "label": "Capacity", "unit": "bytes"},
                            {"metric": "extra_key", "label": "Extra", "unit": "count"}],
                "properties": [{"property_name": "operation", "label": "Operation", "type": None, "unit": None}],
            },
            "tape/libx/drive": {"metrics": None, "properties": None},
        },
        "platformLabels": {}, "kindLabels": {},
    }), encoding="utf-8")
    active = write_csv(tmp_path, [])
    out = tmp_path / "out"
    assert audit.main(["--out-dir", str(out), "--active-csv", str(active), "--from-extracts", str(extract),
                       "--pilot-evidence", "none", "--api-scopes", "tape/libx/device,tape/libx/drive"]) == 0
    with (out / "findings.csv").open(encoding="utf-8") as handle:
        findings = list(csv.DictReader(handle))
    assert pick(findings, kind="device", key="extra_key", problem="api_source_mismatch")
    assert pick(findings, kind="device", key="read_max", problem="api_source_mismatch", rule="api_missing_key")
    label = pick(findings, kind="device", key="capacity_total", problem="api_source_mismatch")
    assert label and "Capacity" in label[0]["current"]
    assert pick(findings, problem="extraction_error", rule="api_call")
    assert not pick(findings, kind="drive", problem="api_source_mismatch"), "a failed call is not a difference"
    with (out / "inventory.csv").open(encoding="utf-8") as handle:
        drive = pick(list(csv.DictReader(handle)), kind="drive", key="temperature", record_type="metric")[0]
    assert drive["api_state"] == "error"


# ----------------------------------------------------------------------------- the output contract

def test_every_finding_names_a_known_problem_and_carries_evidence(tmp_path):
    result = run(tmp_path)
    assert result["findings"]
    for row in result["findings"]:
        assert row["problem"] in audit.PROBLEMS
        assert row["status"] in audit.STATUSES
        assert row["evidence"].strip(), row
    names = sorted(p.name for p in result["out"].iterdir())
    assert {"inventory.csv", "findings.csv", "summary.md", "manifest.json"} <= set(names)
    assert result["manifest"]["mode"] == "reused extracts"
    assert "Counts of unique keys per platform are not evidence" in (result["out"] / "summary.md").read_text()


def test_without_a_listing_no_listing_check_runs_and_the_run_says_so(tmp_path):
    extract = write_extracts(tmp_path)
    out = tmp_path / "out"
    assert audit.main(["--out-dir", str(out), "--from-extracts", str(extract), "--pilot-evidence", "none"]) == 0
    with (out / "findings.csv").open(encoding="utf-8") as handle:
        findings = list(csv.DictReader(handle))
    with (out / "inventory.csv").open(encoding="utf-8") as handle:
        inventory = list(csv.DictReader(handle))
    manifest = json.loads((out / "manifest.json").read_text(encoding="utf-8"))
    assert not pick(findings, problem="stale_client_listing")
    assert {r["active_csv_state"] for r in inventory} == {""}
    assert manifest["inputs"]["activeCsv"] is None
    assert any(i["part"] == "client listing" for i in manifest["incomplete"])


def test_a_table_resolves_to_its_declared_kind_even_with_underscores():
    known = {"ovirt/vm_nic", "ovirt/vm", "libx/device"}
    resolved = audit.resolve_tables(["metrics_ovirt_vm_nic", "metrics_ovirt_vm", "metrics_newhw_disk",
                                     "metrics_single", "custom_table"], known)
    assert resolved == {"metrics_ovirt_vm_nic": "ovirt/vm_nic (declared)", "metrics_ovirt_vm": "ovirt/vm (declared)",
                        "metrics_newhw_disk": "newhw/disk (by name)", "metrics_single": "unresolved",
                        "custom_table": "unresolved"}


# ----------------------------------------------------------------------------- tables and listings the source cannot explain

def _patch_json(path: Path, change) -> None:
    doc = json.loads(path.read_text(encoding="utf-8"))
    change(doc)
    path.write_text(json.dumps(doc), encoding="utf-8")


def test_a_table_of_an_undeclared_platform_is_not_a_missing_definition(tmp_path):
    extract = write_extracts(tmp_path)

    def add_tables(doc):
        doc["byTable"]["metrics_xormon_task"] = {
            "table": "metrics_xormon_task", "file": "xormon/xormonTask.entity.ts", "columns": ["duration"],
            "columnTypes": {"duration": {"type": "float4", "nullable": True}}, "aggregation": {}}
        doc["byTable"]["metrics_libx_ghostkind"] = {
            "table": "metrics_libx_ghostkind", "file": "libx/libxGhostkind.entity.ts", "columns": ["x"],
            "columnTypes": {"x": {"type": "float4", "nullable": True}}, "aggregation": {}}
    _patch_json(extract / "ng-metric-schemas.json", add_tables)
    active = write_csv(tmp_path, [])
    out = tmp_path / "out"
    assert audit.main(["--out-dir", str(out), "--active-csv", str(active), "--from-extracts", str(extract),
                       "--pilot-evidence", "none"]) == 0
    with (out / "findings.csv").open(encoding="utf-8") as handle:
        findings = list(csv.DictReader(handle))
    # no class declares a platform "xormon": the table is unattributed, never a kind without definitions
    assert not pick(findings, platform="xormon", problem="missing_definition")
    hit = pick(findings, platform="xormon", kind="task", problem="extraction_error", rule="table_unattributed")
    assert hit and hit[0]["status"] == "info" and "metrics_xormon_task" in hit[0]["current"]
    # a kind the declared platform libx does not have is still a missing definition
    ghost = pick(findings, platform="libx", kind="ghostkind", problem="missing_definition", rule="table_without_kind")
    assert ghost and ghost[0]["status"] == "open" and "declared by tape" in ghost[0]["current"]
    manifest = json.loads((out / "manifest.json").read_text(encoding="utf-8"))
    assert any(i["part"] == "metric tables" and "metrics_xormon_task" in i["reason"] for i in manifest["incomplete"])


def test_a_listing_value_the_source_does_not_state_points_to_the_definition(tmp_path):
    extract = write_extracts(tmp_path)

    def add_blank_unit(doc):
        doc["scopes"]["tape/libx/device"]["metrics"]["blankunit"] = {
            "label": "Blank", "longLabel": "Blank", "rawUnit": None, "unit": None,
            "labelSource": "class_tree_overview", "path": "overview.graphs[0].partialMetrics[1]", "inNgMetricList": False}
    _patch_json(extract / "labels" / "ng-labels.raw.json", add_blank_unit)
    rows = [{**csv_row("tape", "libx", "device", "blankunit", "Blank", "percent"),
             "Notes": "active unit kept, walk said ''"},
            csv_row("tape", "libx", "device", "capacity_total", "Total", "B", "1")]
    active = write_csv(tmp_path, rows)
    out = tmp_path / "out"
    assert audit.main(["--out-dir", str(out), "--active-csv", str(active), "--from-extracts", str(extract),
                       "--pilot-evidence", "none"]) == 0
    with (out / "findings.csv").open(encoding="utf-8") as handle:
        findings = list(csv.DictReader(handle))
    blank = pick(findings, key="blankunit", problem="stale_client_listing", rule="csv_differs")
    assert blank and "unit 'percent' vs None" in blank[0]["current"]
    assert not blank[0]["fix_location"].startswith("regenerate"), "regenerating alone keeps the gap"
    assert "then regenerate" in blank[0]["fix_location"]
    assert "does not state" in blank[0]["detail"] and "listing notes" in blank[0]["detail"]
    # a plain disagreement (source states bytes, listing says B) still asks for a regeneration first
    plain = pick(findings, key="capacity_total", problem="stale_client_listing", rule="csv_differs")
    assert plain and plain[0]["fix_location"].startswith("regenerate")


# ----------------------------------------------------------------------------- the build reader

needs_node = pytest.mark.skipif(shutil.which("node") is None, reason="node is not installed")


def read_build(tmp_path: Path, **fake) -> tuple[dict, dict]:
    dist = write_fake_dist(tmp_path, **fake)
    labels, schemas = tmp_path / "labels.json", tmp_path / "schemas.json"
    proc = subprocess.run(["node", str(audit.READER), "--dist", str(dist), "--labels", str(labels),
                           "--schemas", str(schemas)], capture_output=True, text=True)
    assert proc.returncode == 0, proc.stderr
    return json.loads(labels.read_text(encoding="utf-8")), json.loads(schemas.read_text(encoding="utf-8"))


def audit_build(tmp_path: Path, **fake) -> dict:
    dist = write_fake_dist(tmp_path / "ng", **fake)
    out = tmp_path / "out"
    assert audit.main(["--out-dir", str(out), "--ng-dist", str(dist), "--pilot-evidence", "none"]) == 0
    with (out / "findings.csv").open(encoding="utf-8") as handle:
        findings = list(csv.DictReader(handle))
    return {"findings": findings, "manifest": json.loads((out / "manifest.json").read_text(encoding="utf-8"))}


@needs_node
def test_the_reader_writes_what_ng_publishes_and_every_class_tree_statement(tmp_path):
    labels, schemas = read_build(tmp_path)

    scope = labels["scopes"]["tape/libx/device"]
    device = scope["metrics"]
    assert device["cpu"]["labelSource"] == "class_tree_metrics" and device["cpu"]["inNgMetricList"] is True
    assert device["page_only"]["labelSource"] == "class_tree_single_subtab"
    assert device["page_only"]["inNgMetricList"] is False
    assert device["ratio"]["unitState"] == "none"
    assert device["read_max"]["derivedFrom"] == {"metric": "read", "aggregation": "max_of_averages"}
    # NG lists a child tab's metric on the parent too; the reader keeps where it is drawn from
    assert device["temperature"]["labelSource"] == "class_tree_single_cross_grain"
    assert {(c["metric"], tuple(c["childSubsystem"])) for c in scope["crossGrain"]} == {("temperature", ("drive",))}
    assert [(c["metric"], c["kept"]["value"], c["other"]["value"]) for c in labels["conflicts"]] == [
        ("cpu", "CPU", "CPU busy")]
    registry = labels["registry"]
    assert registry["classes"]["tape"] == {"exportName": "Tape", "label": "Tape", "found": True}
    assert registry["platforms"]["tape/libx"]["subsystems"]["drive"] == {"label": "Drive"}
    assert registry["withheldByScope"] == {"tape/libx/device": {"secret_col": "not a measure"}}
    assert registry["propertyFlags"]["tape/libx/device"]["state"]["values"] == [{"value": "ok", "meaning": "fine"}]
    assert "long_label" in registry["metricFields"] and registry["allowedValuesField"]
    assert registry["unreadKinds"] == [] and registry["unclaimedByScope"] == {}
    table = schemas["byTable"]["metrics_libx_device"]
    assert "time" not in table["columns"] and "tmp0" not in table["columns"] and table["spareColumns"] == 2
    assert table["aggregation"]["read"] == {"metricType": None, "automaticMax": True}
    assert table["file"] == "libx/libxDevice.entity.ts", "cited as NG's TypeScript source"
    assert "metrics_libx_device_1" in schemas["byTable"]


@needs_node
def test_the_reader_names_what_it_could_not_read(tmp_path):
    labels, schemas = read_build(tmp_path, broken_kind=True, broken_entity=True)

    assert [k["scope"] for k in labels["registry"]["unreadKinds"]] == ["tape/libx/broken"]
    assert "does not load" in labels["registry"]["unreadKinds"][0]["error"]
    assert [f["file"] for f in schemas["failures"]] == ["libx/libxBad.entity.ts"]
    assert "tape/libx/device" in labels["scopes"], "one kind that fails does not stop the others"


@needs_node
def test_the_reader_reads_nothing_without_a_build(tmp_path):
    proc = subprocess.run(["node", str(audit.READER), "--dist", str(tmp_path / "nowhere"),
                           "--labels", str(tmp_path / "l.json"), "--schemas", str(tmp_path / "s.json")],
                          capture_output=True, text=True)

    assert proc.returncode == 2
    assert not (tmp_path / "l.json").exists() and not (tmp_path / "s.json").exists()


@needs_node
def test_the_reader_leaves_no_logs_of_ngs_modules_where_it_is_run(tmp_path):
    dist = write_fake_dist(tmp_path)
    registry = dist / "service" / "metrics" / "MetadataRegistry.js"
    # like NG's reporter: a module that opens its logs under ./logs of the working folder as it loads
    registry.write_text("require('fs').mkdirSync('logs', { recursive: true });\n"
                        "require('fs').writeFileSync('logs/reporter.log', '');\n"
                        + registry.read_text(encoding="utf-8"), encoding="utf-8")
    work = tmp_path / "work"
    work.mkdir()

    proc = subprocess.run(["node", str(audit.READER), "--dist", str(dist), "--labels", "labels.json",
                           "--schemas", "out/schemas.json"], cwd=work, capture_output=True, text=True)

    assert proc.returncode == 0, proc.stderr
    # the outputs named relative to the caller still land there, and nothing else does
    assert sorted(one.name for one in work.iterdir()) == ["labels.json", "out"]
    assert [one.name for one in (work / "out").iterdir()] == ["schemas.json"]


@needs_node
def test_the_audit_over_the_build_counts_what_ng_now_states(tmp_path):
    result = audit_build(tmp_path, undefined_column=True)
    f = result["findings"]

    assert result["manifest"]["stages"]["labels"]["state"] == "ok"
    assert result["manifest"]["stages"]["schemas"]["state"] == "ok"
    assert pick(f, key="undefined_col", problem="missing_definition", rule="column_without_definition")
    assert not pick(f, key="secret_col", problem="missing_definition"), "NG says why it keeps a withheld column"
    assert not [r for r in f if r["key"].startswith("tmp")], "spare columns are no metrics"
    assert not pick(f, key="ratio", problem="unknown_unit"), "an explicit empty unit is a stated unit"
    assert not pick(f, key="read_max", problem="undeclared_derivation"), "NG publishes derived_from"
    assert not [r for r in f if r["key"] == "vsan_ops" and r["problem"] in ("unverified_calculation", "wrong_kind")], \
        "a column in the kind's _1 table is stored in the kind"
    assert pick(f, kind="device", key="temperature", problem="wrong_kind", rule="parent_reads_child")
    assert pick(f, key="page_only", problem="unpublished_definition")
    assert pick(f, key="cpu", problem="label_conflict")
    assert pick(f, key="operation", record_type="property", problem="missing_enum_values")
    assert not pick(f, key="state", problem="missing_enum_values"), "a property with its allowed values is complete"
    assert not pick(f, record_type="format"), "NG's property format has a field for allowed values"
    ambiguous = {r["key"] for r in pick(f, kind="device", problem="ambiguous_label")}
    assert ambiguous == {"free_a", "free_b"}, "the long label tells iops_read and data_read apart"


@needs_node
def test_a_kind_that_does_not_load_is_an_extraction_error_not_missing_definitions(tmp_path):
    result = audit_build(tmp_path, broken_kind=True)
    f = result["findings"]

    assert pick(f, kind="broken", problem="extraction_error", rule="kind_not_read")
    assert not pick(f, kind="broken", problem="missing_definition")
    assert result["manifest"]["stages"]["labels"]["state"] == "partial"


def test_a_second_table_of_a_kind_belongs_to_that_kind():
    known = {"vmware/cluster", "vmware/vm"}
    resolved = audit.resolve_tables(["metrics_vmware_cluster_1", "metrics_vmware_cluster", "metrics_vmware_host_1"],
                                    known)

    assert resolved["metrics_vmware_cluster_1"] == "vmware/cluster (part table)"
    assert resolved["metrics_vmware_cluster"] == "vmware/cluster (declared)"
    assert resolved["metrics_vmware_host_1"] == "vmware/host_1 (by name)", "no declared base, no part table"
