import { ColumnType, EntitySchema, EntitySchemaColumnOptions, EntitySchemaOptions } from "typeorm";

export interface CustomColumnOptions {
  type?: ColumnType; // defaults to 'float4'
  nullable?: boolean; // defaults to true
  metricType?: "sum" | "max" | "avg"; // default avg
  automaticMax?: boolean; // default false, if enabled it will automatically create a max column for this metric in the 5m interval
}

export type MetricClass = 'storage' | 'san' | 'tape';
export type ClassDefinedAutomaticMaxType = Record<MetricClass, Record<string, string[]>>;

export interface OverrideDefinition {
  interval?: {
    [key in interval]?: {
      start_offset?: string; // eg: '2 hours'
    }
  };
  withoutMinValues?: boolean; // default false, if enabled it allows aggregation even with missing data
  minInterval?: 1 | 5 | 20 | 60 | 360 | 1440; // in minutes, default 1, used to determine the minimum interval for aggregation
  class?: MetricClass; // optional class to determine automaticMax columns based on classDefinedAutomaticMax
}

type interval = '1m' | '5m' | '20m' | '1h' | '6h' | '1d';

export interface CreateSchemaInput {
  schema?: string;
  name: string;
  override?: OverrideDefinition;
  columns: Record<string, CustomColumnOptions>;
  tmpColumns?: { // [from, to] inclusive, auto-generates tmpN columns
    avg?: [number, number];
    max?: [number, number];
    sum?: [number, number];
  };
}

export interface RegistrySchemaOptions {
  override?: OverrideDefinition;
  columns: Record<string, CustomColumnOptions>;
  allColumns: string[];
  hw_type?: string;
  subsystem?: string;
}

const schemaRegistry = new Map<string, RegistrySchemaOptions>();

export function getSchemaOptions(entityName: string): RegistrySchemaOptions | undefined {
  return schemaRegistry.get(entityName);
}

export function findInSchema(opt: {
  minInterval?: number;
}): RegistrySchemaOptions[] {
  const matchingSchemas: RegistrySchemaOptions[] = [];
  for (const [name, options] of schemaRegistry.entries()) {
    if (opt.minInterval && options.override?.minInterval && options.override.minInterval === opt.minInterval) {
      matchingSchemas.push(options);
    }
  }
  return matchingSchemas;
}

export const min5MinDefinition: OverrideDefinition = {
  minInterval: 5
};

export const defaultStorageDefinition: OverrideDefinition = { ...min5MinDefinition, class: 'storage' };
export const defaultSANDefinition: OverrideDefinition = { ...min5MinDefinition, class: 'san' };
export const defaultTapeDefinition: OverrideDefinition = { ...min5MinDefinition, class: 'tape' };
export const defaultLANDefinition = min5MinDefinition;
export const defaultDatabaseDefinition = min5MinDefinition;
export const defaultServerSPDefinition = min5MinDefinition;
export const defaultBackupDefinition = min5MinDefinition;

export const classDefinedAutomaticMax: ClassDefinedAutomaticMaxType = {
  'storage': {
    'device': [
      'data_rate', 'read', 'write', 'io_rate', 'read_io', 'write_io', 'resp_t', 'resp_t_r', 'resp_t_w'
    ],
    'pool': [
      'data_rate', 'read', 'write', 'io_rate', 'read_io', 'write_io', 'resp_t', 'resp_t_r', 'resp_t_w'
    ],
    'port': [
      'data_rate', 'read', 'write'
    ],
    'fcoeport': [
      'data_rate', 'read', 'write'
    ],
    'fcport': [
      'data_rate', 'read', 'write'
    ],
    'iscsiport': [
      'data_rate', 'read', 'write'
    ],
    'sasport': [
      'data_rate', 'read', 'write'
    ],
    'ethport': [
      'data_rate', 'read', 'write'
    ],
    'logport': [
      'data_rate', 'read', 'write'
    ],
    'beport': [
      'data_rate', 'read', 'write'
    ],
    'feport': [
      'data_rate', 'read', 'write'
    ],
    'rdfport': [
      'data_rate', 'read', 'write'
    ],
    'cpu': [
      'cpu_system', 'cpu_busy'
    ],
    'node': [
      'cpu_system', 'cpu_busy'
    ],
    'fedirector': [
      'cpu_system', 'cpu_busy'
    ],
    'bedirector': [
      'cpu_system', 'cpu_busy'
    ],
    'rdfdirector': [
      'cpu_system', 'cpu_busy'
    ],
  },
  'san': {
    'device': [
      'data_in', 'data_out', 'cpu_system'
    ],
    'sanport': [
      'data_in', 'data_out'
    ],
  },
  'tape': {
    'device': [
      'mounts', 'imports', 'exports', 'moves', 'read', 'write', 'data_rate', 'compressed_data_write', 'compression_ratio'
    ],
    'drive': [
      'mounts', 'cleans', 'read', 'write', 'data_rate', 'compressed_data_write', 'read_error', 'write_error', 'uncorected_error', 'compression_ratio'
    ]
  }
};

export function createSchema<T = any>(options: CreateSchemaInput) {
  const inputColumns: [string, CustomColumnOptions][] = Object.entries(options.columns);

  // Determine which columns should have automaticMax based on classDefinedAutomaticMax
  const autoMaxColumns = new Set<string>();
  const entityClass = options.override?.class;
  if (entityClass) {
    const subsystems = classDefinedAutomaticMax[entityClass];
    if (subsystems) {
      for (const [subsystem, columns] of Object.entries(subsystems)) {
        if (options.name.endsWith(`_${subsystem}`)) {
          columns.forEach(col => autoMaxColumns.add(col));
        }
      }
    }
  }

  // Build tmp registry columns
  const tmpRegistryColumns: Record<string, CustomColumnOptions> = {};
  if (options.tmpColumns) {
    for (const [metricType, range] of Object.entries(options.tmpColumns) as ['avg' | 'max' | 'sum', [number, number]][]) {
      if (range) {
        const [from, to] = range;
        for (let i = from; i <= to; i++) {
          tmpRegistryColumns[`tmp${i}`] = metricType !== 'avg' ? { metricType } : {};
        }
      }
    }
  }

  const inputRegistryColumns = Object.fromEntries(
    inputColumns
      .filter(([key, col]) => key !== 'time' && key !== 'item_id' && (col.metricType || col.automaticMax || autoMaxColumns.has(key)))
      .map(([key, col]) => [key, autoMaxColumns.has(key) ? { ...col, automaticMax: true } : col])
  ) as Record<string, CustomColumnOptions>;

  // Build full EntitySchema columns: auto-inject time and item_id, apply float4 defaults
  const fullColumns: Record<string, EntitySchemaColumnOptions> = {
    time: { type: 'timestamp with time zone', primary: true, nullable: false },
    item_id: { type: String, primary: true, nullable: false },
    ...Object.fromEntries(
      inputColumns
        .filter(([key]) => key !== 'time' && key !== 'item_id')
        .map(([key, col]) => [key, {
          type: col.type ?? 'float4',
          nullable: col.nullable ?? true,
        } as EntitySchemaColumnOptions])
    ),
  };

  // Auto-generate tmp columns from range
  if (options.tmpColumns) {
    for (const range of Object.values(options.tmpColumns) as [number, number][]) {
      if (range) {
        const [from, to] = range;
        for (let i = from; i <= to; i++) {
          fullColumns[`tmp${i}`] = { type: 'float4', nullable: true };
        }
      }
    }
  }

  const hw_type = options.name.split('_')[1];
  const subsystem = options.name.replace(`metrics_${hw_type}_`, "");

  schemaRegistry.set(options.name, {
    override: options.override,
    columns: { ...inputRegistryColumns, ...tmpRegistryColumns },
    allColumns: Object.keys(fullColumns),
    hw_type,
    subsystem,
  });

  return new EntitySchema<T>({
    schema: options.schema,
    name: options.name,
    columns: fullColumns,
  } as EntitySchemaOptions<T>);
}
