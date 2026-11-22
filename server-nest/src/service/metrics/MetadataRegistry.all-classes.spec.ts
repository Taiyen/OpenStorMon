// every real class definition, as NG loads them; only the DB and modules that need a running NG are stand-ins
jest.mock('@xormon/config/dataSource', () => ({ getDataSource: jest.fn() }));
jest.mock('@xormon/service/architecture/Architecture', () => ({ Architecture: { getClasses: jest.fn(async () => []) } }));
jest.mock('./Heartbeat', () => ({ Heartbeat: {} }));
jest.mock('./Metric', () => ({ Metric: {} }));
jest.mock('../menu/menu/Top', () => ({}));
// uuid ships ESM only, and dayjs can't be resolved from the shared common/ folder under jest
jest.mock('uuid', () => ({ v4: () => '00000000-0000-4000-8000-000000000000', v5: () => '00000000-0000-5000-8000-000000000000' }));
jest.mock('@common/util/DateUtil', () => ({ DateUtil: {} }));

import { ClassKey } from '@const/class.constants';
import { MetadataRegistry, NormalizedMetric, capacityRolesOf } from './MetadataRegistry';
import { MetricsWrapper } from './MetricsWrapper';

type Kind = { class: string; hw_type: string; subsystem: string; metrics: NormalizedMetric[] };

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

beforeEach(() => {
  MetadataRegistry.useSources({ columnTypes: () => undefined, scopeNames: async () => ({ classes: [], hw_types: [], subsystems: [] }) });
});

describe('the registry over every real class definition', () => {
  it('definitions() and revision() build, with every kind of every class', async () => {
    const { kinds } = (await MetadataRegistry.definitions()) as { kinds: Kind[] };
    const expected = realKinds();
    expect(expected.length).toBeGreaterThan(0);
    expect(kinds.map((kind) => `${kind.class}/${kind.hw_type}/${kind.subsystem}`).sort())
      .toEqual(expected.map((kind) => `${kind.classKey}/${kind.hwType}/${kind.subsystem}`).sort());
    await expect(MetadataRegistry.revision()).resolves.toMatch(/^sha256:[0-9a-f]{64}$/);
  });

  it('every metric it returns has a name', async () => {
    const { kinds } = (await MetadataRegistry.definitions()) as { kinds: Kind[] };
    const unnamed = kinds.flatMap((kind) => kind.metrics
      .filter((metric) => typeof metric.metric !== 'string' || metric.metric.trim() === '')
      .map((metric) => `${kind.class}/${kind.hw_type}/${kind.subsystem}: ${metric.label}`));
    expect(unnamed).toEqual([]);
    expect(kinds.some((kind) => kind.metrics.length > 0)).toBe(true);
  });

  // the registry drops unnamed entries quietly, so a new one should show up here
  it('in today\'s definitions, only Commvault\'s two Gantt fields come without a metric name', () => {
    const unnamed = realKinds().flatMap(({ classKey, hwType, subsystem }) => MetricsWrapper.metricSourcesOf(classKey, hwType, subsystem)
      .filter((source) => typeof source.definition.metric !== 'string' || source.definition.metric.trim() === '')
      .map((source) => `${classKey}/${hwType}/${subsystem}: ${source.definition.label}`));
    expect(unnamed).toEqual(['backup/commvault/jobtimeline: Job Status', 'backup/commvault/jobtimeline: Job Name']);
  });

  it('it leaves out only what NG lists without a metric name', () => {
    const differ = realKinds().filter(({ classKey, hwType, subsystem }) => {
      const named = MetricsWrapper.metricSourcesOf(classKey, hwType, subsystem)
        .map((source) => source.definition.metric)
        .filter((metric) => typeof metric === 'string' && metric.trim() !== '');
      const offered = MetadataRegistry.metricsOfClass(classKey, hwType, subsystem).map((metric) => metric.metric);
      return JSON.stringify(offered) !== JSON.stringify(named);
    });
    expect(differ).toEqual([]);
  });
});


describe('capacity roles of the real definitions', () => {
  it('come from the mapping each capacity table declares (prediction.capacity)', () => {
    // 11 Oct: VMware datastores, XenServer SRs, Proxmox storage and the others had no roles at all
    const subsystem = (classKey: ClassKey, hwType: string, kind: string): any =>
      (MetricsWrapper.getClassDefinition(classKey) as any)?.[hwType]?.subsystems?.[kind];
    for (const [classKey, hwType, kind, total, used, free] of [
      [ClassKey.VIRTUALIZATION, 'vmware', 'datastore', 'disk_capacity', 'disk_used', 'free_space'],
      [ClassKey.VIRTUALIZATION, 'xenserver', 'storage', 'physical_capacity_total', 'physical_capacity_used',
        'physical_capacity_free'],
    ] as const) {
      const definition = subsystem(classKey, hwType, kind);
      expect(definition?.prediction?.capacity).toBeDefined();
      expect([total, used, free].map((key) => capacityRolesOf(key, definition))).toEqual([['total'], ['used'], ['free']]);
    }
  });
});
