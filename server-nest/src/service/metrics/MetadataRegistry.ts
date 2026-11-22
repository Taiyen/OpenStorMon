import { createHash } from 'crypto';
import { ClassKey } from '@const/class.constants';
import { UNIT } from '@const/subsystemMetricsResponse.constants';
import { getDataSource } from '@xormon/config/dataSource';
import { getSchemaOptions } from '../../entity/metrics/CustomSchema';
import { Class } from '../../entity/class.entity';
import { HwType } from '../../entity/hwType.entity';
import { Subsystem } from '../../entity/subsystem.entity';
import { IAllowedValue, IConfiguration, IDefaultSubsystem, IUnitEvidence, IWithheldColumn } from './Classes';
import { MetricFamilies } from './MetricFamilies';
import { MetricSource, MetricsWrapper } from './MetricsWrapper';
import { PageChart, PageCharts } from './PageCharts';

export type UnitState =
  | 'stated'
  | 'none' // an explicitly empty unit, not the same as absent
  | 'absent'
  | 'unrecognized'
  | 'needs_evidence';

export type ValueType = 'number' | 'text';

export type Rollup = 'avg' | 'max' | 'sum';

export type CapacityRole = 'total' | 'used' | 'free';

export interface NormalizedMetric {
  metric: string;
  label: string;
  shortcut: string;
  unit: string;
  long_label: string | null;
  description: string | null;
  value_type: ValueType | null;
  unit_state: UnitState;
  unit_note: string | null;
  unit_said: string | null;
  precision: number | null; // null when undeclared; NG's own charts then default to 0
  derived_from: { metric: string; aggregation: 'max_of_averages' } | null;
  rollup: Rollup | null;
  capacity_roles?: CapacityRole[];
}

// a stored column deliberately left out of the metrics list, with why
export interface WithheldColumn {
  metric: string;
  reason: string;
  label: string | null;
  said: string | null;
}

export function withheldColumnOf(metric: string, declared: string | IWithheldColumn): WithheldColumn {
  if (typeof declared === 'string') {
    return { metric, reason: declared, label: null, said: null };
  }
  return { metric, reason: declared.reason, label: statedText(declared.label), said: statedText(declared.said) };
}

export type ColumnTypes = ReadonlyMap<string, unknown>;

// pluggable so tests can supply a fixture instead of the real DataSource
export type ColumnTypeReader = (tableName: string) => ColumnTypes | undefined;

const NUMERIC_TYPES = new Set([
  'float', 'float4', 'float8', 'real', 'double', 'double precision', 'numeric', 'decimal',
  'int', 'int2', 'int4', 'int8', 'integer', 'smallint', 'bigint',
]);
const TEXT_TYPES = new Set(['varchar', 'character varying', 'text', 'char', 'character', 'string']);
const KNOWN_UNITS = new Set<string>(Object.values(UNIT));

export function valueTypeOf(columnType: unknown): ValueType | null {
  if (columnType === Number) {
    return 'number';
  }
  if (columnType === String) {
    return 'text';
  }
  if (typeof columnType !== 'string') {
    return null;
  }
  const name = columnType.toLowerCase();
  if (NUMERIC_TYPES.has(name)) {
    return 'number';
  }
  return TEXT_TYPES.has(name) ? 'text' : null;
}

// unit_note is the evidence for whoever settles it; unit_said is the short human-readable version, when given
export function unitStateOf(unit: unknown, openNote: string | IUnitEvidence | undefined): {
  unit_state: UnitState; unit_note: string | null; unit_said: string | null;
} {
  const evidence = typeof openNote === 'string' ? openNote : openNote?.evidence;
  if (typeof evidence === 'string' && evidence.trim() !== '') {
    const said = typeof openNote === 'object' && openNote !== null ? openNote.said : undefined;
    return { unit_state: 'needs_evidence', unit_note: evidence, unit_said: typeof said === 'string' && said.trim() !== '' ? said : null };
  }
  if (unit === undefined || unit === null) {
    return { unit_state: 'absent', unit_note: null, unit_said: null };
  }
  if (unit === '') {
    return { unit_state: 'none', unit_note: null, unit_said: null };
  }
  return { unit_state: KNOWN_UNITS.has(String(unit)) ? 'stated' : 'unrecognized', unit_note: null, unit_said: null };
}

function statedText(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value : null;
}

function statedNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** The table a kind's raw samples are stored in, as TableGenerator and getTableByInterval name it. */
export function metricsTableOf(hwType: string, subsystem: string): string {
  return `metrics_${hwType}_${subsystem}`;
}

/** The kind's second table, for columns the first one has no room for; PerformanceBuilder reads it the same way. */
export function secondMetricsTableOf(hwType: string, subsystem: string): string {
  return `${metricsTableOf(hwType, subsystem)}_1`;
}

type TableSchema = { types: ColumnTypes | undefined; options: ReturnType<typeof getSchemaOptions> };

// what a kind's table schemas say about its columns: types, aggregation, and generated `_max` companions
export class TableFacts {
  private constructor(private readonly first: TableSchema, private readonly second: TableSchema) {}

  static of(hwType: string, subsystem: string, readTypes: ColumnTypeReader): TableFacts {
    const schema = (table: string): TableSchema => ({ types: readTypes(table), options: getSchemaOptions(table) });
    return new TableFacts(schema(metricsTableOf(hwType, subsystem)), schema(secondMetricsTableOf(hwType, subsystem)));
  }

  stores(column: string): boolean {
    return this.tableOf(column) !== null;
  }

  valueType(column: string): ValueType | null {
    const table = this.tableOf(column);
    return table ? valueTypeOf(table.types?.get(column)) : null;
  }

  // mirrors TableGenerator: declared max/sum stay as-is, everything else averages; a generated companion is always max
  rollup(column: string): Rollup | null {
    if (this.baseOf(column)) {
      return 'max';
    }
    const table = this.tableOf(column);
    if (!table) {
      return null;
    }
    const declared = table.options?.columns?.[column]?.metricType;
    return declared === 'max' || declared === 'sum' ? declared : 'avg';
  }

  // the _max suffix alone isn't enough; only a real automaticMax column counts
  baseOf(metric: string): string | null {
    if (!metric.endsWith('_max')) {
      return null;
    }
    const base = metric.slice(0, -'_max'.length);
    // PerformanceBuilder reads every _max from the first table, so only a base there has a companion it can read
    return this.first.options?.columns?.[base]?.automaticMax === true ? base : null;
  }

  // the first table wins, as in PerformanceBuilder; the second only holds what the first has no column for
  private tableOf(column: string): TableSchema | null {
    return [this.first, this.second].find((table) => table.types?.has(column)) ?? null;
  }
}

export function normalizeMetric(source: MetricSource, table: TableFacts, subsystem: IDefaultSubsystem | undefined): NormalizedMetric {
  const definition = source.definition;
  const declared = source.declared ?? {};
  const base = table.baseOf(definition.metric);
  const valueType = base
    ? (table.valueType(base) === 'number' ? 'number' : null)
    : table.valueType(definition.metric);
  const roles = capacityRolesOf(definition.metric, subsystem);
  return {
    metric: definition.metric,
    label: definition.label,
    shortcut: definition.shortcut,
    unit: definition.unit,
    long_label: statedText(declared.longLabel),
    description: statedText(declared.description),
    value_type: valueType,
    ...unitStateOf(definition.unit, subsystem?.metadata?.unitNeedsEvidence?.[definition.metric]),
    precision: statedNumber(declared.defaultPrecision),
    derived_from: base ? { metric: base, aggregation: 'max_of_averages' } : null,
    rollup: table.rollup(definition.metric),
    ...(roles.length ? { capacity_roles: roles } : {}),
  };
}

export function capacityRolesOf(
  metric: string,
  subsystem: (IDefaultSubsystem & { prediction?: { capacity?: { used: string; total: string; free?: string } } }) | undefined,
): CapacityRole[] {
  // The declaration CapacityTableBuilder and Prediction read; labels and families are not role declarations.
  const declared = subsystem?.prediction?.capacity;
  const keys = declared
    ? { total: declared.total, used: declared.used, free: declared.free ?? 'capacity_free' }
    : { total: 'capacity_total', used: 'capacity_used', free: 'capacity_free' };
  return (['total', 'used', 'free'] as const).filter((role) => keys[role] === metric);
}

export function allowedValuesOf(configuration: IConfiguration | undefined): Map<string, IAllowedValue[]> {
  const found = new Map<string, IAllowedValue[]>();
  for (const [key, definition] of Object.entries(configuration ?? {})) {
    if (Array.isArray(definition?.values) && definition.values.length > 0) {
      found.set(key, definition.values.map((entry) => ({ value: entry.value, meaning: entry.meaning })));
    }
  }
  return found;
}

/** A stable text of a value: object keys sorted, so the same definitions always give the same fingerprint. */
export function canonicalJson(value: unknown): string {
  if (value === undefined) {
    return 'null';
  }
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value) ?? 'null';
  }
  if (Array.isArray(value)) {
    return `[${value.map((entry) => canonicalJson(entry)).join(',')}]`;
  }
  const keys = Object.keys(value as Record<string, unknown>).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson((value as Record<string, unknown>)[key])}`).join(',')}}`;
}

export function revisionOf(definitions: unknown): string {
  return `sha256:${createHash('sha256').update(canonicalJson(definitions)).digest('hex')}`;
}

export function columnTypesFromDataSource(tableName: string): ColumnTypes | undefined {
  const dataSource = getDataSource();
  // fail fast: before entities load every table looks absent, and a revision built then would stick for the process
  if (!dataSource.isInitialized) {
    throw new Error('The metrics tables are not known before the database connection is up');
  }
  const metadata = dataSource.entityMetadatas.find((entity) => entity.tableName === tableName);
  if (!metadata) {
    return undefined;
  }
  return new Map(metadata.columns.map((column): [string, unknown] => [column.propertyName, column.type]));
}

// included in the revision so a class/platform/kind name change also changes the fingerprint
export type ScopeNames = {
  classes: { class: string; label: string | null }[];
  hw_types: { hw_type: string; class: string | null; label: string | null }[];
  subsystems: { hw_type: string; subsystem: string; label: string | null }[];
};

export type ScopeNamesReader = () => Promise<ScopeNames>;

async function scopeNamesFromDataSource(): Promise<ScopeNames> {
  const dataSource = getDataSource();
  const [classes, hwTypes, subsystems] = await Promise.all([
    dataSource.getRepository(Class).find({ select: { _class: true, label: true } }),
    dataSource.getRepository(HwType).find({ select: { hw_type: true, class: true, label: true } }),
    dataSource.getRepository(Subsystem).find({ select: { hw_type: true, subsystem: true, label: true } }),
  ]);
  return {
    classes: classes.map((row) => ({ class: row._class, label: row.label ?? null })),
    hw_types: hwTypes.map((row) => ({ hw_type: row.hw_type, class: row.class ?? null, label: row.label ?? null })),
    subsystems: subsystems.map((row) => ({ hw_type: row.hw_type, subsystem: row.subsystem, label: row.label ?? null })),
  };
}

function byKey<T>(rows: T[], key: (row: T) => string): T[] {
  return [...rows].sort((a, b) => key(a).localeCompare(key(b)));
}

// normalizes metric definitions (unit/precision/rollup/labels) for the public API/audit; revision() fingerprints them for change detection
export class MetadataRegistry {
  private static readTypes: ColumnTypeReader = columnTypesFromDataSource;
  private static readScopeNames: ScopeNamesReader = scopeNamesFromDataSource;
  private static built: Promise<string> | null = null;

  // test seam: override the sources and drop any cached revision
  static useSources(sources: { columnTypes?: ColumnTypeReader; scopeNames?: ScopeNamesReader }): void {
    if (sources.columnTypes) {
      this.readTypes = sources.columnTypes;
    }
    if (sources.scopeNames) {
      this.readScopeNames = sources.scopeNames;
    }
    this.built = null;
  }

  static async metricsOf(hwType: string, subsystem: string): Promise<NormalizedMetric[]> {
    const classKey = await MetricsWrapper.findClassKey(hwType);
    return classKey ? this.metricsOfClass(classKey, hwType, subsystem) : [];
  }

  static metricsOfClass(classKey: ClassKey, hwType: string, subsystem: string): NormalizedMetric[] {
    // an entry with no metric name isn't a measured metric (Commvault's Gantt fields); NG's page metrics skip those too
    const sources = MetricsWrapper.metricSourcesOf(classKey, hwType, subsystem)
      .filter((source) => statedText(source.definition.metric) !== null);
    if (sources.length === 0) {
      return [];
    }
    const table = TableFacts.of(hwType, subsystem, this.readTypes);
    const definition = MetricsWrapper.getSubsystemDefinition(classKey, hwType, subsystem);
    return sources.map((source) => normalizeMetric(source, table, definition));
  }

  static withheldOf(classKey: ClassKey, hwType: string, subsystem: string): WithheldColumn[] {
    const declared = MetricsWrapper.getSubsystemDefinition(classKey, hwType, subsystem)?.metadata?.withheld ?? {};
    return Object.entries(declared).map(([metric, column]) => withheldColumnOf(metric, column));
  }

  static chartsOf(classKey: ClassKey, hwType: string, subsystem: string): PageChart[] {
    return PageCharts.of(classKey, hwType, subsystem);
  }

  static propertyValuesOf(classKey: ClassKey, hwType: string, subsystem: string): Map<string, IAllowedValue[]> {
    return allowedValuesOf(MetricsWrapper.getConfiguration(classKey, hwType, subsystem));
  }

  // first ClassKey (in enum order, matching the menus) that defines this hwType; null if none does
  static classOfHwType(hwType: string): ClassKey | null {
    if (!hwType) {
      return null;
    }
    for (const classKey of Object.values(ClassKey)) {
      if (MetricsWrapper.getHwTypeDefinition(classKey, hwType)) {
        return classKey;
      }
    }
    return null;
  }

  // cached per process; concurrent callers share the in-flight build, and a failed build isn't cached so the next call retries
  static revision(): Promise<string> {
    if (!this.built) {
      const build = this.buildRevision();
      this.built = build;
      build.catch(() => {
        if (this.built === build) {
          this.built = null;
        }
      });
    }
    return this.built;
  }

  // exposed for the audit endpoint and for tests
  static async definitions(): Promise<unknown> {
    const kinds: unknown[] = [];
    for (const classKey of Object.values(ClassKey)) {
      const technology = MetricsWrapper.getClassDefinition(classKey) ?? {};
      for (const hwType of Object.keys(technology).sort()) {
        const subsystems = technology[hwType]?.subsystems ?? {};
        for (const subsystem of Object.keys(subsystems).sort()) {
          const values = this.propertyValuesOf(classKey, hwType, subsystem);
          const configuration = MetricsWrapper.getConfiguration(classKey, hwType, subsystem) ?? {};
          kinds.push({
            class: classKey,
            hw_type: hwType,
            hw_type_label: technology[hwType]?.label ?? null,
            subsystem,
            subsystem_label: subsystems[subsystem]?.label ?? null,
            metrics: this.metricsOfClass(classKey, hwType, subsystem),
            families: MetricFamilies.table().grains[MetricFamilies.grainKey(hwType, subsystem)] ?? null,
            withheld: this.withheldOf(classKey, hwType, subsystem),
            charts: this.chartsOf(classKey, hwType, subsystem),
            properties: Object.keys(configuration).map((key) => ({
              key,
              label: configuration[key]?.label ?? null,
              type: configuration[key]?.type ?? null,
              unit: configuration[key]?.unit ?? null,
              default_prefix: configuration[key]?.defaultPrefix ?? null,
              allowed_values: values.get(key) ?? null,
            })),
          });
        }
      }
    }
    const names = await this.readScopeNames();
    return {
      kinds,
      names: {
        classes: byKey(names.classes, (row) => row.class),
        hw_types: byKey(names.hw_types, (row) => row.hw_type),
        subsystems: byKey(names.subsystems, (row) => `${row.hw_type}/${row.subsystem}`),
      },
    };
  }

  private static async buildRevision(): Promise<string> {
    return revisionOf(await this.definitions());
  }
}
