#!/usr/bin/env node
'use strict';
// Reads NG's metric definitions and metric table columns from NG's own build (server-nest/dist),
// without a database, and writes them in the layout tools/audit_ng_metadata.py reads:
//
//   node tools/read-ng-definitions.js --dist <server-nest/dist> --labels <out.json> --schemas <out.json>
//
// Exit 0 = both files written, 2 = the build is not there (nothing read), 1 = the read failed.

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const MODULES = {
  classKeys: 'common/constants/class.constants.js',
  units: 'common/constants/subsystemMetricsResponse.constants.js',
  wrapper: 'service/metrics/MetricsWrapper.js',
  registry: 'service/metrics/MetadataRegistry.js',
  schema: 'entity/metrics/CustomSchema.js',
};
const ENTITY_DIR = 'entity/metrics';

// labelSource per class-tree section; the order is NG's own when it picks one statement of a key
const PRIORITY = ['class_tree_metrics', 'class_tree_single', 'class_tree_single_subtab', 'class_tree_totals',
  'class_tree_overview'];
const SECTIONS = new Set(['metrics', 'single', 'totals', 'overview']);

// the message and where it was thrown, not the whole stack
function brief(error) {
  const lines = String((error && error.stack) || error).split('\n');
  return lines.slice(0, 2).map((l) => l.trim()).join(' ').slice(0, 400);
}

function args(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 2) {
    out[argv[i].replace(/^--/, '')] = argv[i + 1];
  }
  return out;
}

function stated(value) {
  return value === undefined ? null : value;
}

function list(value) {
  if (value === undefined || value === null) {
    return [];
  }
  return Array.isArray(value) ? value.map(String) : [String(value)];
}

function entityFiles(dir) {
  const found = [];
  const walk = (d) => {
    for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, entry.name);
      if (entry.isDirectory()) {
        walk(p);
      } else if (entry.name.endsWith('.entity.js')) {
        found.push(p);
      }
    }
  };
  walk(dir);
  return found.sort();
}

function columnType(type) {
  if (type === Number) {
    return 'Number';
  }
  if (type === String) {
    return 'String';
  }
  return typeof type === 'string' ? type : (type && type.name) || null;
}

function readSchemas(dist, getSchemaOptions) {
  const base = path.join(dist, ENTITY_DIR);
  const files = entityFiles(base);
  const byTable = {};
  const failures = [];
  for (const file of files) {
    // cited against the TypeScript source, as NG's sources name the file
    const source = path.relative(base, file).replace(/\.js$/, '.ts');
    let mod;
    try {
      mod = require(file);
    } catch (error) {
      failures.push({ file: source, error: brief(error) });
      continue;
    }
    for (const value of Object.values(mod)) {
      const options = value && value.options;
      if (!options || typeof options.name !== 'string' || !options.columns) {
        continue;
      }
      // createSchema's tmpColumns add spare columns tmp<N>; they hold no metric until someone names one
      const spare = Object.keys(options.columns).filter((c) => /^tmp\d+$/.test(c));
      const columns = Object.keys(options.columns).filter((c) => c !== 'time' && c !== 'item_id' && !spare.includes(c));
      const registered = getSchemaOptions(options.name);
      const aggregation = {};
      for (const [column, info] of Object.entries((registered && registered.columns) || {})) {
        aggregation[column] = { metricType: stated(info.metricType), automaticMax: info.automaticMax === true };
      }
      byTable[options.name] = {
        table: options.name,
        file: source,
        columns,
        columnTypes: Object.fromEntries(columns.map((c) => [c, {
          type: columnType(options.columns[c].type), nullable: options.columns[c].nullable !== false,
        }])),
        aggregation,
        spareColumns: spare.length,
        override: (registered && registered.override) || null,
        registryFound: Boolean(registered),
        types: new Map(Object.entries(options.columns).map(([c, info]) => [c, info.type])),
      };
    }
  }
  return { files: files.length, byTable, failures };
}

// every object with a string `metric` in the kind's definition, with where it sits
function statements(subsystem) {
  const found = [];
  const unclaimed = [];
  // only a cycle stops the walk: a definition object NG reuses in two places is two statements
  const open = new Set();
  const walk = (value, trail, child) => {
    if (!value || typeof value !== 'object' || open.has(value)) {
      return;
    }
    open.add(value);
    const here = child.concat(list(value.childSubsystem));
    if (!Array.isArray(value) && typeof value.metric === 'string') {
      const section = trail[0];
      const where = trail.map((t) => (typeof t === 'number' ? `[${t}]` : `.${t}`)).join('').slice(1);
      if (!SECTIONS.has(section)) {
        unclaimed.push({ metric: value.metric, shape: section, path: where });
      } else {
        let source = 'class_tree_overview';
        if (section === 'metrics') {
          source = 'class_tree_metrics';
        } else if (section === 'totals') {
          source = 'class_tree_totals';
        } else if (section === 'single') {
          source = trail.includes('subTabs') ? 'class_tree_single_subtab' : 'class_tree_single';
        }
        found.push({ value, path: where, source, child: here });
      }
    }
    for (const [key, next] of Object.entries(value)) {
      walk(next, trail.concat([Array.isArray(value) ? Number(key) : key]), here);
    }
    open.delete(value);
  };
  walk(subsystem, [], []);
  return { found, unclaimed };
}

function record(statement) {
  const v = statement.value;
  const rec = {
    label: stated(v.label),
    longLabel: stated(v.longLabel),
    rawUnit: stated(v.unit),
    unit: stated(v.shortcut),
    metricType: stated(v.metricType),
    defaultPrefix: stated(v.defaultPrefix),
    labelSource: statement.source,
    path: statement.path,
  };
  if (v.defaultPrecision !== undefined) {
    rec.defaultPrecision = v.defaultPrecision;
  }
  return rec;
}

function readKind(ng, scope, classKey, hwType, kind, subsystem, out) {
  const { MetadataRegistry, MetricsWrapper } = ng;
  const published = new Map();
  for (const metric of MetadataRegistry.metricsOfClass(classKey, hwType, kind)) {
    if (!out.registry.metricFields.length) {
      out.registry.metricFields = Object.keys(metric);
    }
    if (!published.has(metric.metric)) {
      published.set(metric.metric, metric);
    }
  }
  const { found, unclaimed } = statements(subsystem);
  if (unclaimed.length) {
    out.registry.unclaimedByScope[scope] = unclaimed;
  }
  const byKey = new Map();
  const cross = [];
  for (const statement of found) {
    if (statement.child.length) {
      cross.push({ metric: statement.value.metric, childSubsystem: statement.child,
        labelSource: `${statement.source}_cross_grain`, path: statement.path, inNgMetricList: false });
      // NG still lists some of these on the parent; then the parent states them too
      if (!published.has(statement.value.metric)) {
        continue;
      }
    }
    if (!byKey.has(statement.value.metric)) {
      byKey.set(statement.value.metric, []);
    }
    byKey.get(statement.value.metric).push(statement);
  }
  const metrics = {};
  for (const [key, all] of byKey) {
    const ordered = all.slice().sort((a, b) => PRIORITY.indexOf(a.source) - PRIORITY.indexOf(b.source));
    const kept = ordered[0];
    const rec = record(kept);
    if (kept.child.length) {
      rec.labelSource = `${kept.source}_cross_grain`;
    }
    const normalized = published.get(key);
    rec.inNgMetricList = Boolean(normalized);
    if (normalized) {
      rec.unitState = normalized.unit_state;
      rec.derivedFrom = normalized.derived_from;
      rec.valueType = normalized.value_type;
      rec.rollup = normalized.rollup;
    }
    metrics[key] = rec;
    for (const other of ordered.slice(1)) {
      for (const [field, name] of [['label', 'name'], ['unit', 'unit']]) {
        const a = kept.value[field];
        const b = other.value[field];
        if (a !== undefined && b !== undefined && a !== null && b !== null && a !== b) {
          out.conflicts.push({ scope, metric: key, field: name,
            kept: { value: a, labelSource: kept.source, path: kept.path },
            other: { value: b, labelSource: other.source, path: other.path } });
        }
      }
    }
  }
  // a published key no statement carries would be NG's merge doing something the walk does not see
  for (const key of published.keys()) {
    if (!metrics[key]) {
      (out.registry.unclaimedByScope[scope] = out.registry.unclaimedByScope[scope] || [])
        .push({ metric: key, shape: 'published_without_statement', path: null });
    }
  }
  const configuration = {};
  const flags = {};
  for (const [key, conf] of Object.entries(MetricsWrapper.getConfiguration(classKey, hwType, kind) || {})) {
    if (!conf) {
      continue;
    }
    configuration[key] = {
      label: stated(conf.label), rawUnit: stated(conf.unit), unit: stated(conf.shortcut), type: stated(conf.type),
      decimal: stated(conf.decimal), defaultPrefix: stated(conf.defaultPrefix),
      labelSource: 'class_tree_configuration', path: `configuration.${key}`,
    };
    const values = Array.isArray(conf.values) && conf.values.length ? conf.values : null;
    if (conf.valueChecker || values) {
      flags[key] = { valueChecker: stated(conf.valueChecker), values };
    }
  }
  if (Object.keys(flags).length) {
    out.registry.propertyFlags[scope] = flags;
  }
  const withheld = MetadataRegistry.withheldOf(classKey, hwType, kind);
  if (withheld.length) {
    out.registry.withheldByScope[scope] = Object.fromEntries(withheld.map((w) => [w.metric, w.reason]));
  }
  out.scopes[scope] = { metrics, configuration, crossGrain: cross };
}

function fingerprint(dist) {
  const files = Object.keys(require.cache).filter((f) => f.startsWith(dist + path.sep)).sort();
  const hash = crypto.createHash('sha256');
  for (const file of files) {
    hash.update(path.relative(dist, file));
    hash.update(fs.readFileSync(file));
  }
  return { combinedSha256: hash.digest('hex'), fileCount: files.length };
}

function main() {
  const opts = args(process.argv.slice(2));
  const dist = path.resolve(opts.dist || path.join(__dirname, '..', '..', 'dist'));
  const missing = Object.values(MODULES).filter((m) => !fs.existsSync(path.join(dist, m)));
  if (missing.length || !opts.labels || !opts.schemas) {
    process.stderr.write(`[read-ng-definitions] NG build not usable at ${dist}; missing: ${missing.join(', ') || '--labels/--schemas'}\n`);
    return 2;
  }
  const labelsOut = path.resolve(opts.labels);
  const schemasOut = path.resolve(opts.schemas);
  // NG's modules log into ./logs of the working folder; a scratch folder keeps that out of the caller's
  process.chdir(fs.mkdtempSync(path.join(os.tmpdir(), 'read-ng-definitions-')));
  const started = Date.now();
  const warnings = [];
  // NG warns about its own page gaps while it loads; they are kept as notes, not printed
  console.warn = (...parts) => warnings.push(parts.join(' ').slice(0, 300));
  console.error = console.warn;
  const load = (name) => require(path.join(dist, MODULES[name]));
  const { ClassKey } = load('classKeys');
  const { UNIT } = load('units');
  const { getSchemaOptions } = load('schema');
  const { MetadataRegistry, allowedValuesOf } = load('registry');
  const { MetricsWrapper } = load('wrapper');
  const schemas = readSchemas(dist, getSchemaOptions);
  const types = new Map(Object.values(schemas.byTable).map((t) => [t.table, t.types]));
  MetadataRegistry.useSources({
    columnTypes: (table) => types.get(table),
    scopeNames: async () => ({ classes: [], hw_types: [], subsystems: [] }),
  });
  const ng = { MetadataRegistry, MetricsWrapper };
  const out = {
    scopes: {},
    conflicts: [],
    registry: {
      reader: 'tools/read-ng-definitions.js',
      classKeysDeclared: Object.values(ClassKey),
      classes: {},
      platforms: {},
      units: { known: Object.values(UNIT) },
      propertyFlags: {},
      unclaimedByScope: {},
      withheldByScope: {},
      unreadKinds: [],
      // what NG's public metrics endpoint carries per metric, as the registry builds it
      metricFields: [],
      allowedValuesField: typeof allowedValuesOf === 'function' ? 'configuration.<key>.values' : null,
    },
  };
  let kinds = 0;
  for (const classKey of Object.values(ClassKey)) {
    const full = MetricsWrapper.getFullClassDefinition(classKey);
    const technology = (full && MetricsWrapper.getClassDefinition(classKey)) || null;
    out.registry.classes[classKey] = {
      exportName: (full && full.name) || null, label: (full && typeof full.label === 'string') ? full.label : null,
      found: Boolean(technology),
    };
    for (const hwType of Object.keys(technology || {}).sort()) {
      const platform = technology[hwType] || {};
      const subsystems = platform.subsystems || {};
      out.registry.platforms[`${classKey}/${hwType}`] = {
        label: stated(platform.label),
        subsystems: Object.fromEntries(Object.keys(subsystems).sort()
          .map((k) => [k, { label: stated((subsystems[k] || {}).label) }])),
      };
      for (const kind of Object.keys(subsystems).sort()) {
        kinds += 1;
        const scope = `${classKey}/${hwType}/${kind}`;
        try {
          readKind(ng, scope, classKey, hwType, kind, subsystems[kind] || {}, out);
        } catch (error) {
          out.registry.unreadKinds.push({ scope, error: brief(error) });
        }
      }
    }
  }
  out.sources = { ...fingerprint(dist), dist, builtAt: fs.statSync(path.join(dist, MODULES.registry)).mtime.toISOString() };
  out.warnings = [...new Set(warnings)];
  for (const table of Object.values(schemas.byTable)) {
    delete table.types;
  }
  const schemaDoc = { files: schemas.files, tables: Object.keys(schemas.byTable).length, failures: schemas.failures,
    byTable: schemas.byTable };
  fs.mkdirSync(path.dirname(labelsOut), { recursive: true });
  fs.mkdirSync(path.dirname(schemasOut), { recursive: true });
  fs.writeFileSync(labelsOut, JSON.stringify(out));
  fs.writeFileSync(schemasOut, JSON.stringify(schemaDoc));
  const published = Object.values(out.scopes).reduce((n, s) => n + Object.values(s.metrics)
    .filter((m) => m.inNgMetricList).length, 0);
  process.stderr.write(`[read-ng-definitions] ${kinds} kinds (${out.registry.unreadKinds.length} not read), `
    + `${published} published metrics, ${schemaDoc.tables} tables (${schemas.failures.length} entity file(s) failed), `
    + `${out.warnings.length} NG warning(s), ${((Date.now() - started) / 1000).toFixed(1)} s\n`);
  return 0;
}

let code = 1;
try {
  code = main();
} catch (error) {
  process.stderr.write(`[read-ng-definitions] failed: ${error && error.stack || error}\n`);
}
// a timer some NG module starts on load must not keep the gate waiting
process.exit(code);
