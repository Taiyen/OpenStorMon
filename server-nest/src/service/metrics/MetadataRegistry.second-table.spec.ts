// a kind's second table (metrics_<platform>_<kind>_1): the real definitions and table schemas, only the DB and modules that need a running NG are stand-ins
jest.mock('@xormon/config/dataSource', () => ({ getDataSource: jest.fn() }));
jest.mock('@xormon/service/architecture/Architecture', () => ({ Architecture: { getClasses: jest.fn(async () => []) } }));
jest.mock('./Heartbeat', () => ({ Heartbeat: {} }));
jest.mock('./Metric', () => ({ Metric: {} }));
jest.mock('../menu/menu/Top', () => ({}));
// uuid ships ESM only, and dayjs can't be resolved from the shared common/ folder under jest
jest.mock('uuid', () => ({ v4: () => '00000000-0000-4000-8000-000000000000', v5: () => '00000000-0000-5000-8000-000000000000' }));
jest.mock('@common/util/DateUtil', () => ({ DateUtil: {} }));

import * as fs from 'fs';
import * as path from 'path';
import { ClassKey } from '@const/class.constants';
import { createSchema } from '../../entity/metrics/CustomSchema';
import { ColumnTypes, MetadataRegistry, TableFacts, metricsTableOf, secondMetricsTableOf } from './MetadataRegistry';
import { MetricsWrapper } from './MetricsWrapper';

type Schema = { options: { name: string; columns: Record<string, { type?: unknown }> } };

const ENTITY_DIR = path.join(__dirname, '..', '..', 'entity', 'metrics');

function typesOf(schemas: Schema[]): Map<string, ColumnTypes> {
  return new Map(schemas.map((schema): [string, ColumnTypes] => [
    schema.options.name,
    new Map(Object.entries(schema.options.columns).map(([column, options]): [string, unknown] => [column, options.type])),
  ]));
}

function entityFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    return entry.isDirectory() ? entityFiles(file) : entry.name.endsWith('.entity.ts') ? [file] : [];
  });
}

function schemasIn(file: string): Schema[] {
  return Object.values(require(file) as Record<string, Schema>).filter((value) => typeof value?.options?.name === 'string');
}

// every second table NG has, with the first table of the same kind
function realTables(): Map<string, ColumnTypes> {
  const schemas: Schema[] = [];
  for (const file of entityFiles(ENTITY_DIR).filter((one) => one.endsWith('1.entity.ts'))) {
    const second = schemasIn(file).filter((schema) => schema.options.name.endsWith('_1'));
    if (second.length) {
      schemas.push(...second, ...schemasIn(file.slice(0, -'1.entity.ts'.length) + '.entity.ts'));
    }
  }
  return typesOf(schemas);
}

function realKinds(): { classKey: ClassKey; hwType: string; subsystem: string }[] {
  const kinds = [];
  for (const classKey of Object.values(ClassKey)) {
    const technology = MetricsWrapper.getClassDefinition(classKey) ?? {};
    for (const hwType of Object.keys(technology)) {
      for (const subsystem of Object.keys(technology[hwType]?.subsystems ?? {})) {
        kinds.push({ classKey, hwType, subsystem });
      }
    }
  }
  return kinds;
}

let warn: jest.SpyInstance;

beforeAll(() => {
  // NG's own warnings about missing page tabs aren't what this spec checks
  warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterAll(() => warn.mockRestore());

describe('a column the first table has no room for', () => {
  const tables = typesOf([
    createSchema({ name: 'metrics_twotables_kind', columns: { read: { automaticMax: true }, shared: {} } }),
    createSchema({
      name: 'metrics_twotables_kind_1',
      columns: { shared: { type: 'varchar' }, state: { type: 'varchar' }, errors: { metricType: 'sum' }, write: { automaticMax: true } },
    }),
  ]);
  const facts = TableFacts.of('twotables', 'kind', (table) => tables.get(table));

  it('is read from the second table: its type and how it rolls up', () => {
    expect(secondMetricsTableOf('twotables', 'kind')).toBe(`${metricsTableOf('twotables', 'kind')}_1`);
    expect([facts.stores('state'), facts.valueType('state'), facts.rollup('state')]).toEqual([true, 'text', 'avg']);
    expect([facts.valueType('errors'), facts.rollup('errors')]).toEqual(['number', 'sum']);
  });

  it('a column both tables have is the first table\'s, as PerformanceBuilder reads it', () => {
    expect(facts.valueType('shared')).toBe('number');
  });

  it('a _max companion counts only where PerformanceBuilder reads it: on a base in the first table', () => {
    expect(facts.baseOf('read_max')).toBe('read');
    expect(facts.baseOf('write_max')).toBeNull();
    expect(facts.rollup('write_max')).toBeNull();
  });

  it('counterexample: a column neither table stores has no type and no rollup', () => {
    expect([facts.stores('nosuch'), facts.valueType('nosuch'), facts.rollup('nosuch')]).toEqual([false, null, null]);
  });
});

describe('the real kinds with a second table', () => {
  const tables = realTables();

  beforeEach(() => {
    MetadataRegistry.useSources({ columnTypes: (table) => tables.get(table), scopeNames: async () => ({ classes: [], hw_types: [], subsystems: [] }) });
  });

  it('every published metric stored only in the second table gets its value type and rollup', () => {
    const kinds = realKinds().filter(({ hwType, subsystem }) => tables.has(secondMetricsTableOf(hwType, subsystem)));
    expect(kinds.length).toBe([...tables.keys()].filter((table) => table.endsWith('_1')).length);
    const second: string[] = [];
    const unread: string[] = [];
    for (const { classKey, hwType, subsystem } of kinds) {
      const first = tables.get(metricsTableOf(hwType, subsystem));
      const other = tables.get(secondMetricsTableOf(hwType, subsystem));
      for (const metric of MetadataRegistry.metricsOfClass(classKey, hwType, subsystem)) {
        if (first?.has(metric.metric) || !other.has(metric.metric)) {
          continue;
        }
        second.push(`${classKey}/${hwType}/${subsystem}: ${metric.metric}`);
        if (metric.value_type === null || metric.rollup === null) {
          unread.push(`${classKey}/${hwType}/${subsystem}: ${metric.metric}`);
        }
      }
    }
    expect(second).toEqual(expect.arrayContaining(['virtualization/vmware/cluster: vsan_iops_read', 'virtualization/linux/server: psi_cpu_some']));
    expect(unread).toEqual([]);
  });

  it('a second-table metric declared as a sum rolls up as a sum', () => {
    const vm = MetadataRegistry.metricsOfClass(ClassKey.VIRTUALIZATION, 'vmware', 'vm').find((metric) => metric.metric === 'cpu_costop_sec');
    expect([vm?.value_type, vm?.rollup]).toEqual(['number', 'sum']);
  });
});
