// TS4500 uses the real definitions and table schemas; the other classes are small stand-ins. DB is mocked at the module boundary.
jest.mock('@xormon/config/dataSource', () => ({ getDataSource: jest.fn() }));
jest.mock('@entity/objectItem.entity', () => ({ ObjectItem: class ObjectItem {} }));
jest.mock('@entity/itemRelation.entity', () => ({ ItemRelation: class ItemRelation {} }));
jest.mock('@entity/hwType.entity', () => ({ HwType: class HwType {} }));
jest.mock('@entity/customTable.entity', () => ({ CustomTable: class CustomTable {} }));
jest.mock('../../entity/class.entity', () => ({ Class: class Class {} }));
jest.mock('../../entity/hwType.entity', () => ({ HwType: class HwType {} }));
jest.mock('../../entity/subsystem.entity', () => ({ Subsystem: class Subsystem {} }));
jest.mock('@xormon/service/architecture/Architecture', () => ({
  Architecture: { getClasses: jest.fn(async () => [{ class: 'storage' }, { class: 'virtualization' }, { class: 'tape' }]) },
}));
jest.mock('./Heartbeat', () => ({ Heartbeat: {} }));
jest.mock('./Metric', () => ({ Metric: {} }));
jest.mock('../menu/menu/Top', () => ({}));
jest.mock('./Classes', () => {
  const { Tape } = jest.requireActual('./class/Tape');
  const empty = { technology: {} };
  return {
    Tape,
    Storage: {
      technology: {
        demostor: {
          label: 'Demo Storage',
          subsystems: {
            pool: {
              label: 'Pool',
              metrics: {
                used: { metric: 'used', label: 'Used', unit: 'percent', shortcut: '%' },
              },
              single: {
                perf: {
                  metrics: [
                    { metric: 'read_io', label: 'Read IO', unit: 'io_per_second', shortcut: 'IOPS', defaultPrecision: 2 },
                    { metric: 'used', label: 'Used again on a tab' },
                    { metric: 'odd', label: 'Odd', unit: 'furlongs', shortcut: 'fl' },
                    { metric: 'flat', label: 'Flat', unit: '', shortcut: '' },
                    { metric: 'bare', label: 'Bare' },
                  ],
                },
              },
            },
          },
        },
      },
    },
    Virtualization: {
      technology: {
        power: { label: 'IBM Power', subsystems: { agentstandalone: { label: 'Agent', metrics: {} } } },
      },
    },
    Cloud: empty, Container: empty, Database: empty, San: empty, Lan: empty, Backup: empty, Serversp: empty,
  };
});

import { ClassKey } from '@const/class.constants';
import { Ibmts4500Device } from '@entity/metrics/ibmts4500/ibmts4500Device.entity';
import { Ibmts4500Drive } from '@entity/metrics/ibmts4500/ibmts4500Drive.entity';
import { Ibmts4500LogicalLibrary } from '@entity/metrics/ibmts4500/ibmts4500Logicallibrary.entity';
import { Tape } from './class/Tape';
import {
  ColumnTypes,
  MetadataRegistry,
  NormalizedMetric,
  ScopeNames,
  TableFacts,
  canonicalJson,
  capacityRolesOf,
  revisionOf,
  unitStateOf,
  valueTypeOf,
} from './MetadataRegistry';
import { MetricFamilies } from './MetricFamilies';
import { PageChart } from './PageCharts';
import { MetricsWrapper } from './MetricsWrapper';

function typesOf(...schemas: { options: { name: string; columns: Record<string, { type?: unknown }> } }[]): (table: string) => ColumnTypes | undefined {
  const tables = new Map<string, ColumnTypes>();
  for (const schema of schemas) {
    tables.set(schema.options.name, new Map(Object.entries(schema.options.columns).map(([column, options]): [string, unknown] => [column, options.type])));
  }
  return (table) => tables.get(table);
}

const COLUMN_TYPES = typesOf(Ibmts4500Device as any, Ibmts4500Drive as any, Ibmts4500LogicalLibrary as any);

const NAMES: ScopeNames = {
  classes: [{ class: 'tape', label: 'Tape' }, { class: 'storage', label: 'Storage' }],
  hw_types: [{ hw_type: 'ibmts4500', class: 'tape', label: 'IBM TS4500' }],
  subsystems: [{ hw_type: 'ibmts4500', subsystem: 'drive', label: 'Drive' }],
};

function byKey(metrics: NormalizedMetric[]): Record<string, NormalizedMetric> {
  return Object.fromEntries(metrics.map((metric) => [metric.metric, metric]));
}

beforeEach(() => {
  MetadataRegistry.useSources({ columnTypes: COLUMN_TYPES, scopeNames: async () => NAMES });
});

describe('capacity roles come from the keys NG uses, not from labels', () => {
  it('uses canonical defaults only without an explicit mapping', () => {
    expect(capacityRolesOf('capacity_total', {})).toEqual(['total']);
    expect(capacityRolesOf('capacity_used', {})).toEqual(['used']);
    expect(capacityRolesOf('capacity_free', {})).toEqual(['free']);
    expect(capacityRolesOf('capacity_allocated', {})).toEqual([]);
    expect(capacityRolesOf('sum_capacity_used', {})).toEqual([]);
  });

  it('an explicit mapping replaces defaults, and may give a metric several roles', () => {
    const mapped = { prediction: { capacity: { total: 'disk_capacity', used: 'disk_used', free: 'free_space' } } };
    expect(capacityRolesOf('disk_capacity', mapped)).toEqual(['total']);
    expect(capacityRolesOf('disk_used', mapped)).toEqual(['used']);
    expect(capacityRolesOf('free_space', mapped)).toEqual(['free']);
    expect(capacityRolesOf('capacity_total', mapped)).toEqual([]);
    expect(capacityRolesOf('capacity_free', mapped)).toEqual([]);
    expect(capacityRolesOf('capacity_free', { prediction: { capacity: { total: 'size', used: 'used' } } })).toEqual(['free']);
    expect(capacityRolesOf('size', { prediction: { capacity: { total: 'size', used: 'size' } } })).toEqual(['total', 'used']);
  });

  it('reads the mapping NG declares for its capacity tables, never the key no subsystem has', () => {
    // 11 Oct: the mapping was read from subsystem.capacity, which no subsystem has (MetadataRegistry.all-classes.spec)
    const declared = { total: 'disk_capacity', used: 'disk_used', free: 'free_space' };
    expect(capacityRolesOf('disk_capacity', { prediction: { capacity: declared } })).toEqual(['total']);
    expect(capacityRolesOf('disk_capacity', { capacity: declared } as never)).toEqual([]);
  });

  it('only offered metrics carry roles, and a role change changes the revision', async () => {
    const definition: Parameters<typeof capacityRolesOf>[1] = MetricsWrapper.getSubsystemDefinition(ClassKey.STORAGE, 'demostor', 'pool');
    const before = await MetadataRegistry.revision();
    const held = definition.prediction;
    try {
      definition.prediction = { ...(held ?? {}), capacity: { total: 'not_offered', used: 'used' } };
      const metrics = MetadataRegistry.metricsOfClass(ClassKey.STORAGE, 'demostor', 'pool');
      expect(metrics.filter((metric) => metric.capacity_roles)).toEqual([
        expect.objectContaining({ metric: 'used', capacity_roles: ['used'] }),
      ]);
      expect(metrics.some((metric) => metric.metric === 'not_offered')).toBe(false);
      MetadataRegistry.useSources({});
      expect(await MetadataRegistry.revision()).not.toBe(before);
    } finally {
      if (held === undefined) delete definition.prediction;
      else definition.prediction = held;
      MetadataRegistry.useSources({});
    }
    expect(await MetadataRegistry.revision()).toBe(before);
  });
});

describe('the public fields stay what getMetrics gives', () => {
  it.each([
    ['ibmts4500', 'device'],
    ['ibmts4500', 'drive'],
    ['ibmts4500', 'logicallibrary'],
    ['demostor', 'pool'],
  ])('%s/%s: metric, label, shortcut and unit, in the same order', async (hwType, subsystem) => {
    const before = await MetricsWrapper.getMetrics(hwType, subsystem);
    const after = await MetadataRegistry.metricsOf(hwType, subsystem);

    expect(after.map(({ metric, label, shortcut, unit }) => ({ metric, label, shortcut, unit })))
      .toEqual(before.map(({ metric, label, shortcut, unit }) => ({ metric, label, shortcut, unit })));
    expect(after.length).toBeGreaterThan(0);
  });

  it('a kind whose metrics come from page tabs keeps the kind\'s own definition first and skips the tab\'s copy', async () => {
    const metrics = await MetadataRegistry.metricsOf('demostor', 'pool');
    expect(metrics.map((metric) => metric.metric)).toEqual(['used', 'read_io', 'odd', 'flat', 'bare']);
    expect(metrics[0].label).toBe('Used');
  });

  it('getMetrics still fills the precision it was never given; only the registry tells that apart', async () => {
    const filled = (await MetricsWrapper.getMetrics('ibmts4500', 'drive')).find((metric) => metric.metric === 'read_error_max');
    const stated = byKey(await MetadataRegistry.metricsOf('ibmts4500', 'drive')).read_error_max;
    expect(filled.defaultPrecision).toBe(0);
    expect(stated.precision).toBeNull();
  });

  it('a platform no class defines has no metrics, not an error', async () => {
    expect(await MetadataRegistry.metricsOf('nosuchplatform', 'device')).toEqual([]);
  });
});

describe('what a definition states, and nothing it does not', () => {
  it('precision: a stated number, else null (a stated 0 stays 0)', () => {
    const drive = byKey(MetadataRegistry.metricsOfClass(ClassKey.TAPE, 'ibmts4500', 'drive'));
    expect(drive.data_rate_max.precision).toBe(1);
    expect(drive.mounts_max.precision).toBe(0);
    expect(drive.read_error_max.precision).toBeNull();
    const pool = byKey(MetadataRegistry.metricsOfClass(ClassKey.STORAGE, 'demostor', 'pool'));
    expect(pool.read_io.precision).toBe(2);
    expect(pool.used.precision).toBeNull();
  });

  it('unit state: a known unit, a stated "no unit", no unit at all and an unknown unit are four different things', () => {
    const pool = byKey(MetadataRegistry.metricsOfClass(ClassKey.STORAGE, 'demostor', 'pool'));
    expect(pool.used.unit_state).toBe('stated');
    expect(pool.flat.unit_state).toBe('none');
    expect(pool.bare.unit_state).toBe('absent');
    expect(pool.odd.unit_state).toBe('unrecognized');
    for (const metric of Object.values(pool)) {
      expect(metric.unit_note).toBeNull();
    }
    expect(unitStateOf('percent', undefined)).toEqual({ unit_state: 'stated', unit_note: null, unit_said: null });
    expect(unitStateOf('percent', '  ')).toEqual({ unit_state: 'stated', unit_note: null, unit_said: null });
  });

  it('long label and description only where the definition writes them', () => {
    const drive = byKey(MetadataRegistry.metricsOfClass(ClassKey.TAPE, 'ibmts4500', 'drive'));
    expect(drive.read_max.long_label).toBe('Data Read');
    expect(drive.data_rate_max.long_label).toBeNull();
    expect(drive.read_max.description).toBeNull();
  });

  it('a _max companion is tied to its base only where the table schema generates it', () => {
    const drive = byKey(MetadataRegistry.metricsOfClass(ClassKey.TAPE, 'ibmts4500', 'drive'));
    expect(drive.write_max.derived_from).toEqual({ metric: 'write', aggregation: 'max_of_averages' });
    expect(drive.write_max.rollup).toBe('max');
    expect(drive.write_max.value_type).toBe('number');
    expect(drive.drive_has_cartridge.derived_from).toBeNull();
    expect(drive.drive_has_cartridge.rollup).toBe('avg');
    expect(drive.drive_has_cartridge.value_type).toBe('number');
    const unknownTable = TableFacts.of('nosuch', 'kind', () => undefined);
    expect(unknownTable.baseOf('write_max')).toBeNull();
    expect(unknownTable.rollup('write_max')).toBeNull();
  });

  it('value type comes from the column type; a key NG stores no column for has none', () => {
    expect(valueTypeOf('float4')).toBe('number');
    expect(valueTypeOf('varchar')).toBe('text');
    expect(valueTypeOf(Number)).toBe('number');
    expect(valueTypeOf(String)).toBe('text');
    expect(valueTypeOf('timestamp with time zone')).toBeNull();
    const pool = byKey(MetadataRegistry.metricsOfClass(ClassKey.STORAGE, 'demostor', 'pool'));
    expect(pool.read_io.value_type).toBeNull();
    expect(pool.read_io.rollup).toBeNull();
  });
});

describe('the TS4500 pilot, from its sources', () => {
  it('the drive\'s corrected errors are labelled as corrected; the keys stay', () => {
    const drive = byKey(MetadataRegistry.metricsOfClass(ClassKey.TAPE, 'ibmts4500', 'drive'));
    expect(drive.read_error_max.label).toBe('Corrected Read Errors');
    expect(drive.write_error_max.label).toBe('Corrected Write Errors');
    // "uncorected" (misspelled) is the real, stable key
    expect(drive.uncorected_error_max.label).toBe('Uncorrected Errors');
  });

  it('utilization, the cartridge name and the state code are stored but withheld, each with its reason', () => {
    const withheld = MetadataRegistry.withheldOf(ClassKey.TAPE, 'ibmts4500', 'drive');
    expect(withheld.map((column) => column.metric).sort()).toEqual(['drive_cartridge_name', 'drive_operation', 'utilization_percent']);
    for (const column of withheld) {
      expect(column.reason.length).toBeGreaterThan(40);
    }
    const offered = MetadataRegistry.metricsOfClass(ClassKey.TAPE, 'ibmts4500', 'drive').map((metric) => metric.metric);
    for (const column of withheld) {
      expect(offered).not.toContain(column.metric);
    }
    expect(TableFacts.of('ibmts4500', 'drive', COLUMN_TYPES).valueType('drive_cartridge_name')).toBe('text');
    expect(MetadataRegistry.withheldOf(ClassKey.TAPE, 'ibmts4500', 'device')).toEqual([]);
  });

  it('the units of throughput and counts are kept as defined and marked as not settled, with the reason', () => {
    for (const kind of ['device', 'drive']) {
      const metrics = byKey(MetadataRegistry.metricsOfClass(ClassKey.TAPE, 'ibmts4500', kind));
      expect(metrics.read_max.unit).toBe('terabytes_per_hour');
      expect(metrics.read_max.shortcut).toBe('TB/h');
      expect(metrics.read_max.unit_state).toBe('needs_evidence');
      expect(metrics.read_max.unit_note).toContain('1024*1024');
      expect(metrics.mounts_max.unit).toBe('count');
      expect(metrics.mounts_max.unit_state).toBe('needs_evidence');
      expect(metrics.mounts_max.unit_note).toContain('report interval');
      expect(metrics.compression_ratio_max.unit_state).toBe('stated');
      expect(metrics.capacity_total?.unit_state ?? 'stated').toBe('stated');
    }
  });

  it('the library kind has no metrics of its own; the same keys stay on the device, where the values are', () => {
    expect(MetadataRegistry.metricsOfClass(ClassKey.TAPE, 'ibmts4500', 'library')).toEqual([]);
    const device = MetadataRegistry.metricsOfClass(ClassKey.TAPE, 'ibmts4500', 'device').map((metric) => metric.metric);
    expect(device).toEqual(expect.arrayContaining(['capacity_total', 'capacity_compressed_total', 'drives_total', 'drives_with_cartridge']));
    expect(Object.keys(MetricsWrapper.getConfiguration(ClassKey.TAPE, 'ibmts4500', 'library'))).toContain('totalSlots');
  });

  it('the drive state property lists the states the collector stores; a free text property lists none', () => {
    const values = MetadataRegistry.propertyValuesOf(ClassKey.TAPE, 'ibmts4500', 'drive');
    // 'null' is never sent by the library; 'unknown' is declared but never actually stored
    expect(values.get('operation').map((entry) => entry.value)).toEqual(['empty', 'loading', 'ready', 'unloading', 'unloaded', 'unknown']);
    expect(values.has('location')).toBe(false);
    expect(values.has('currentVolser')).toBe(false);
  });

  it('a device graph that draws the drives\' values does not make them the device\'s metrics', () => {
    const graphs = Tape.technology.ibmts4500.subsystems.device.overview.graphs as unknown as { label: string; childSubsystem?: string | string[] }[];
    expect(graphs.filter((graph) => graph.childSubsystem?.includes('drive')).length).toBeGreaterThan(0);
    const device = MetadataRegistry.metricsOfClass(ClassKey.TAPE, 'ibmts4500', 'device').map((metric) => metric.metric);
    const drive = MetadataRegistry.metricsOfClass(ClassKey.TAPE, 'ibmts4500', 'drive').map((metric) => metric.metric);
    for (const key of ['drive_has_cartridge', 'cleans_max', 'read_error_max', 'write_error_max', 'uncorected_error_max']) {
      expect(drive).toContain(key);
      expect(device).not.toContain(key);
    }
  });
});

describe('the revision', () => {
  it('is stable for the same definitions and opaque', async () => {
    const first = await MetadataRegistry.revision();
    MetadataRegistry.useSources({ scopeNames: async () => NAMES });
    const second = await MetadataRegistry.revision();
    expect(first).toBe(second);
    expect(first).toMatch(/^sha256:[0-9a-f]{64}$/);
  });

  it('changes with a metric\'s label, and with a kind\'s name', async () => {
    const before = await MetadataRegistry.revision();
    const definition = Tape.technology.ibmts4500.subsystems.drive.metrics.read_error_max;
    const label = definition.label;
    try {
      definition.label = 'Changed';
      MetadataRegistry.useSources({});
      expect(await MetadataRegistry.revision()).not.toBe(before);
    } finally {
      definition.label = label;
    }
    MetadataRegistry.useSources({});
    expect(await MetadataRegistry.revision()).toBe(before);

    MetadataRegistry.useSources({ scopeNames: async () => ({ ...NAMES, subsystems: [{ hw_type: 'ibmts4500', subsystem: 'drive', label: 'Tape Drive' }] }) });
    expect(await MetadataRegistry.revision()).not.toBe(before);
  });

  it('changes with the family table, whose family and usual measure the metrics door says of each metric', async () => {
    MetricFamilies.useTable({ version: 1, families: [], grains: {} });
    try {
      MetadataRegistry.useSources({});
      const before = await MetadataRegistry.revision();
      MetricFamilies.useTable({
        version: 1,
        families: ['errors'],
        grains: { 'ibmts4500/drive': { errors: { keys: ['read_error_max'], default: 'read_error_max', default_from: 'busiestMetric' } } },
      });
      MetadataRegistry.useSources({});
      expect(await MetadataRegistry.revision()).not.toBe(before);
    } finally {
      MetricFamilies.useTable(null);
      MetadataRegistry.useSources({});
    }
  });

  it('is built once per process: concurrent callers share one build', async () => {
    const reader = jest.fn(async () => NAMES);
    MetadataRegistry.useSources({ scopeNames: reader });
    const [a, b] = await Promise.all([MetadataRegistry.revision(), MetadataRegistry.revision()]);
    expect(a).toBe(b);
    await MetadataRegistry.revision();
    expect(reader).toHaveBeenCalledTimes(1);
  });

  it('a failed build is not kept: the next caller builds again instead of getting a revision of nothing', async () => {
    const reader = jest.fn()
      .mockRejectedValueOnce(new Error('database down'))
      .mockResolvedValue(NAMES);
    MetadataRegistry.useSources({ scopeNames: reader });
    await expect(MetadataRegistry.revision()).rejects.toThrow('database down');
    await expect(MetadataRegistry.revision()).resolves.toMatch(/^sha256:/);
    expect(reader).toHaveBeenCalledTimes(2);
  });

  it('the fingerprint does not depend on the order of object keys', () => {
    expect(canonicalJson({ b: 1, a: [{ d: 2, c: null }] })).toBe(canonicalJson({ a: [{ c: null, d: 2 }], b: 1 }));
    expect(revisionOf({ a: 1 })).not.toBe(revisionOf({ a: 2 }));
  });
});

describe('page titles', () => {
  it('each kind of the definitions carries its page titles, so a renamed chart changes the revision', async () => {
    const { kinds } = (await MetadataRegistry.definitions()) as { kinds: { hw_type: string; subsystem: string; charts: PageChart[] }[] };
    const device = kinds.find((kind) => kind.hw_type === 'ibmts4500' && kind.subsystem === 'device');
    expect(device.charts).toEqual(MetadataRegistry.chartsOf(ClassKey.TAPE, 'ibmts4500', 'device'));
    expect(device.charts.find((chart) => chart.title === 'Drives Write'))
      .toMatchObject({ metrics: [{ metric: 'write_max', subsystem: 'drive' }], children: true, total: true });

    const before = await MetadataRegistry.revision();
    const graph = (Tape.technology.ibmts4500.subsystems.device.overview.graphs as unknown as { label: string }[])
      .find((one) => one.label === 'Drives Write');
    try {
      graph.label = 'Drives Written';
      MetadataRegistry.useSources({});
      expect(await MetadataRegistry.revision()).not.toBe(before);
    } finally {
      graph.label = 'Drives Write';
      MetadataRegistry.useSources({});
    }
    expect(await MetadataRegistry.revision()).toBe(before);
  });
});

describe('the class of a platform, from the definitions', () => {
  it('names the class that defines the platform, and null for one no class defines', () => {
    expect(MetadataRegistry.classOfHwType('ibmts4500')).toBe('tape');
    expect(MetadataRegistry.classOfHwType('power')).toBe('virtualization');
    expect(MetadataRegistry.classOfHwType('nosuchplatform')).toBeNull();
    expect(MetadataRegistry.classOfHwType('')).toBeNull();
  });
});
