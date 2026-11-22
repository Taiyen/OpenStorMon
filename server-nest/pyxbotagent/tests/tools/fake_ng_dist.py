"""A tiny stand-in for NG's build (server-nest/dist) that tools/read-ng-definitions.js can read.

One tape platform `libx` with three kinds. The device kind carries one of each thing the reader and
the audit tell apart: a definition, a `_max` companion, an explicit "no unit", a withheld column, a
spare tmp column, a column in a second `_1` table, a page-only definition, a child graph, a label
conflict and two properties. Options add a column without a definition, a kind whose read throws,
an entity file that fails to load, or a build that fails as a whole.
"""
from __future__ import annotations

import json
import shutil
from pathlib import Path

CLASS_KEYS = """exports.ClassKey = { TAPE: 'tape' };
"""

UNITS = """exports.UNIT = { count: 'count', percent: 'percent', empty: '' };
exports.SHORTCUT = {};
"""

CUSTOM_SCHEMA = """const registry = new Map();
exports.getSchemaOptions = (name) => registry.get(name);
exports.createSchema = (input) => {
  const columns = { time: { type: 'timestamp with time zone' }, item_id: { type: String } };
  const flagged = {};
  for (const [key, col] of Object.entries(input.columns)) {
    columns[key] = { type: col.type || 'float4', nullable: true };
    if (col.metricType || col.automaticMax) flagged[key] = col;
  }
  for (const i of input.spare || []) columns[`tmp${i}`] = { type: 'float4', nullable: true };
  registry.set(input.name, { columns: flagged, allColumns: Object.keys(columns) });
  return { options: { name: input.name, columns } };
};
"""

WRAPPER = """const { TREE } = require('./tree');
class Tape {}
Tape.label = 'Tape';
Tape.technology = TREE;
exports.MetricsWrapper = {
  getFullClassDefinition: (key) => (key === 'tape' ? Tape : undefined),
  getClassDefinition: (key) => (key === 'tape' ? Tape.technology : undefined),
  getConfiguration: (key, hw, kind) => ((Tape.technology[hw] || {}).subsystems[kind] || {}).configuration || {},
};
"""

# like NG: the kind's metrics first, then the single-page tabs (a child tab included)
REGISTRY = """const { MetricsWrapper } = require('./MetricsWrapper');
const { getSchemaOptions } = require('../../entity/metrics/CustomSchema');
let readTypes = () => undefined;
exports.allowedValuesOf = () => new Map();
exports.MetadataRegistry = {
  useSources(sources) { if (sources.columnTypes) readTypes = sources.columnTypes; },
  metricsOfClass(key, hw, kind) {
    const sub = MetricsWrapper.getClassDefinition(key)[hw].subsystems[kind];
    if (sub.explode) throw new Error('this kind does not load');
    const sources = Object.values(sub.metrics || {});
    for (const tab of Object.values(sub.single || {})) {
      for (const m of tab.metrics || []) if (!sources.find((s) => s.metric === m.metric)) sources.push(m);
    }
    const table = `metrics_${hw}_${kind}`;
    const types = readTypes(table);
    const options = getSchemaOptions(table) || { columns: {} };
    return sources.map((m) => {
      const base = m.metric.endsWith('_max') && (options.columns[m.metric.slice(0, -4)] || {}).automaticMax
        ? m.metric.slice(0, -4) : null;
      return {
        metric: m.metric, label: m.label, shortcut: m.shortcut, unit: m.unit, long_label: m.longLabel || null,
        description: null, value_type: types && types.has(base || m.metric) ? 'number' : null,
        unit_state: m.unit === undefined ? 'absent' : m.unit === '' ? 'none' : 'stated',
        unit_note: null, unit_said: null, precision: m.defaultPrecision === undefined ? null : m.defaultPrecision,
        derived_from: base ? { metric: base, aggregation: 'max_of_averages' } : null, rollup: base ? 'max' : 'avg',
      };
    });
  },
  withheldOf(key, hw, kind) {
    const sub = MetricsWrapper.getClassDefinition(key)[hw].subsystems[kind];
    return Object.entries((sub.metadata || {}).withheld || {}).map(([metric, w]) => ({ metric, reason: w.reason }));
  },
};
"""


def _tree(*, broken_kind: bool) -> dict:
    device = {
        "label": "Device",
        "metrics": {
            "read_max": {"metric": "read_max", "label": "Read", "unit": "count", "defaultPrecision": 0},
            "cpu": {"metric": "cpu", "label": "CPU", "longLabel": "CPU load", "unit": "percent", "defaultPrecision": 1},
            "ratio": {"metric": "ratio", "label": "Ratio", "unit": "", "defaultPrecision": 2},
            "vsan_ops": {"metric": "vsan_ops", "label": "vSAN ops", "unit": "count", "defaultPrecision": 0},
            # same short label: told apart by their long labels, or not at all
            "iops_read": {"metric": "iops_read", "label": "Read", "longLabel": "Read IOPS", "unit": "count",
                          "defaultPrecision": 0},
            "data_read": {"metric": "data_read", "label": "Read", "longLabel": "Read data", "unit": "count",
                          "defaultPrecision": 0},
            "free_a": {"metric": "free_a", "label": "Free", "unit": "count", "defaultPrecision": 0},
            "free_b": {"metric": "free_b", "label": "Free", "unit": "count", "defaultPrecision": 0},
        },
        "single": {
            "io": {"label": "IO", "metrics": [{"metric": "cpu", "label": "CPU busy", "unit": "percent"}]},
            "temp": {"label": "Temp", "childSubsystem": "drive",
                     "metrics": [{"metric": "temperature", "label": "Temp", "unit": "count", "defaultPrecision": 0}]},
            "extra": {"label": "Extra", "subTabs": [
                {"label": "Sub", "metrics": [{"metric": "page_only", "label": "Page only", "unit": "count"}]}]},
        },
        "overview": {
            "simpleGraphs": [{"metric": "cpu", "label": "CPU"}],
            "graphs": [{"label": "Drive temp", "childSubsystem": "drive", "partialMetrics": [{"metric": "temperature"}]}],
        },
        "configuration": {
            "operation": {"label": "Operation", "valueChecker": {"correct": ["ready"]}},
            "state": {"label": "State", "valueChecker": {"correct": ["ok"]}, "values": [{"value": "ok", "meaning": "fine"}]},
        },
        "metadata": {"withheld": {"secret_col": {"label": "Secret", "said": "internal", "reason": "not a measure"}}},
    }
    kinds = {
        "device": device,
        "drive": {"label": "Drive", "metrics": {
            "temperature": {"metric": "temperature", "label": "Temp", "unit": "count", "defaultPrecision": 0}}},
    }
    if broken_kind:
        kinds["broken"] = {"label": "Broken", "explode": True, "metrics": {}}
    return {"libx": {"label": "Lib X", "subsystems": kinds}}


def _entity(name: str, columns: dict, spare: list[int] | None = None) -> str:
    spec = json.dumps({"schema": "metrics", "name": name, "columns": columns, "spare": spare or []})
    return f"exports.Entity = require('../CustomSchema').createSchema({spec});\n"


def write_fake_dist(root: Path, *, undefined_column: bool = False, broken_kind: bool = False,
                    broken_entity: bool = False, broken_build: bool = False) -> Path:
    """Writes the stand-in build under root and returns its dist folder."""
    dist = root / "dist"
    if dist.exists():
        shutil.rmtree(dist)
    files = {
        "common/constants/class.constants.js": CLASS_KEYS,
        "common/constants/subsystemMetricsResponse.constants.js": UNITS,
        "entity/metrics/CustomSchema.js": CUSTOM_SCHEMA,
        "service/metrics/tree.js": "exports.TREE = " + json.dumps(_tree(broken_kind=broken_kind)) + ";\n",
        "service/metrics/MetricsWrapper.js": WRAPPER,
        "service/metrics/MetadataRegistry.js": ("throw new Error('the build is broken');\n" if broken_build
                                                else REGISTRY),
    }
    device_columns = {"read": {"automaticMax": True}, "cpu": {}, "ratio": {}, "secret_col": {}, "iops_read": {},
                      "data_read": {}, "free_a": {}, "free_b": {}}
    if undefined_column:
        device_columns["undefined_col"] = {}
    files["entity/metrics/libx/libxDevice.entity.js"] = _entity("metrics_libx_device", device_columns, spare=[0, 1])
    files["entity/metrics/libx/libxDevice1.entity.js"] = _entity("metrics_libx_device_1", {"vsan_ops": {}})
    files["entity/metrics/libx/libxDrive.entity.js"] = _entity("metrics_libx_drive", {"temperature": {}})
    if broken_kind:
        files["entity/metrics/libx/libxBroken.entity.js"] = _entity("metrics_libx_broken", {"some_col": {}})
    if broken_entity:
        files["entity/metrics/libx/libxBad.entity.js"] = "throw new Error('entity does not load');\n"
    for name, text in files.items():
        path = dist / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")
    return dist
