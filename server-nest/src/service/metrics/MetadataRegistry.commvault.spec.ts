// the real Commvault definitions; the other classes and the DB are stand-ins
jest.mock('@xormon/config/dataSource', () => ({ getDataSource: jest.fn() }));
jest.mock('@entity/objectItem.entity', () => ({ ObjectItem: class ObjectItem {} }));
jest.mock('@entity/itemRelation.entity', () => ({ ItemRelation: class ItemRelation {} }));
jest.mock('@entity/hwType.entity', () => ({ HwType: class HwType {} }));
jest.mock('@entity/customTable.entity', () => ({ CustomTable: class CustomTable {} }));
jest.mock('../../entity/class.entity', () => ({ Class: class Class {} }));
jest.mock('../../entity/hwType.entity', () => ({ HwType: class HwType {} }));
jest.mock('../../entity/subsystem.entity', () => ({ Subsystem: class Subsystem {} }));
jest.mock('@xormon/service/architecture/Architecture', () => ({
  Architecture: { getClasses: jest.fn(async () => [{ class: 'backup' }]) },
}));
jest.mock('./Heartbeat', () => ({ Heartbeat: {} }));
jest.mock('./Metric', () => ({ Metric: {} }));
jest.mock('../menu/menu/Top', () => ({}));
jest.mock('./Classes', () => {
  const { commvaultTechnology } = jest.requireActual('@xormon/service/menu/menu/commvault/config');
  const empty = { technology: {} };
  return {
    Backup: { technology: { commvault: commvaultTechnology } },
    Storage: empty, Virtualization: empty, Cloud: empty, Container: empty, Database: empty, San: empty, Lan: empty, Serversp: empty, Tape: empty,
  };
});

import { ClassKey } from '@const/class.constants';
import { MetadataRegistry, NormalizedMetric } from './MetadataRegistry';
import { MetricsWrapper } from './MetricsWrapper';

type Kind = { hw_type: string; subsystem: string; metrics: NormalizedMetric[]; properties: { key: string }[] };

beforeEach(() => {
  MetadataRegistry.useSources({ columnTypes: () => undefined, scopeNames: async () => ({ classes: [], hw_types: [], subsystems: [] }) });
});

describe('Commvault job timeline: Gantt fields defined without a metric name', () => {
  it('NG itself lists them with no metric name', () => {
    const sources = MetricsWrapper.metricSourcesOf(ClassKey.BACKUP, 'commvault', 'jobtimeline');
    expect(sources.map((source) => [source.definition.label, source.definition.metric])).toEqual([
      ['Job Status', undefined],
      ['Job Name', undefined],
    ]);
  });

  it('the registry leaves them out instead of throwing', async () => {
    expect(MetadataRegistry.metricsOfClass(ClassKey.BACKUP, 'commvault', 'jobtimeline')).toEqual([]);
    expect(await MetadataRegistry.metricsOf('commvault', 'jobtimeline')).toEqual([]);
  });

  it('only the unnamed entries go; a named one next to them stays', () => {
    const timeline = MetricsWrapper.metricSourcesOf(ClassKey.BACKUP, 'commvault', 'jobtimeline');
    const named = MetricsWrapper.metricSourcesOf(ClassKey.BACKUP, 'commvault', 'vmbackup')[0];
    const spy = jest.spyOn(MetricsWrapper, 'metricSourcesOf').mockReturnValue([...timeline, named]);
    try {
      expect(MetadataRegistry.metricsOfClass(ClassKey.BACKUP, 'commvault', 'jobtimeline').map((metric) => metric.metric))
        .toEqual([named.definition.metric]);
    } finally {
      spy.mockRestore();
    }
  });

  it('the kind stays in the definitions with its properties, and the revision builds', async () => {
    const { kinds } = (await MetadataRegistry.definitions()) as { kinds: Kind[] };
    const timeline = kinds.find((kind) => kind.hw_type === 'commvault' && kind.subsystem === 'jobtimeline');
    expect(timeline.metrics).toEqual([]);
    expect(timeline.properties.map((property) => property.key)).toEqual(['job_name', 'job_status']);
    await expect(MetadataRegistry.revision()).resolves.toMatch(/^sha256:[0-9a-f]{64}$/);
  });

  it('the other Commvault kinds keep every metric NG names', () => {
    const vmBackup = MetadataRegistry.metricsOfClass(ClassKey.BACKUP, 'commvault', 'vmbackup').map((metric) => metric.metric);
    const named = MetricsWrapper.metricSourcesOf(ClassKey.BACKUP, 'commvault', 'vmbackup').map((source) => source.definition.metric);
    expect(vmBackup.length).toBeGreaterThan(0);
    expect(vmBackup).toEqual(named);
  });
});
