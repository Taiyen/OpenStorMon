// MetadataRegistry is mocked here (its own logic is covered in MetadataRegistry.spec.ts); these tests check what the doors pass on
jest.mock('../../architecture/architecture.service', () => ({ ArchitectureService: class {} }));
jest.mock('../../../interceptor/architecture.interceptor', () => ({ ArchitectureInterceptor: class { intercept() {} } }));
jest.mock('../../metrics/MetricsWrapper', () => ({
  MetricsWrapper: { getConfiguration: jest.fn(), findClassKey: jest.fn() },
}));
jest.mock('../../metrics/MetadataRegistry', () => ({
  MetadataRegistry: { metricsOf: jest.fn(), withheldOf: jest.fn(), chartsOf: jest.fn(), propertyValuesOf: jest.fn(), revision: jest.fn() },
}));
jest.mock('../ApiKey', () => ({ ApiKey: {} }));
jest.mock('../../acl/ACLCheck', () => ({ ACLCheck: {} }));
jest.mock('../../configuration/Item', () => ({ Item: {} }));
jest.mock('./items.public.service', () => ({ ItemsPublicService: class {} }));
jest.mock('./relations.public.service', () => ({ RelationsPublicService: class {} }));
jest.mock('../common/public-caller', () => ({ requirePublicCaller: jest.fn() }));
jest.mock('../../../config/dataSource', () => ({ getDataSource: jest.fn() }));
jest.mock('../../../entity/itemIp.entity', () => ({ ItemIp: class {} }));
jest.mock('./object-display.public', () => ({ PublicObjectDisplay: { for: async () => ({ decorate: (row: object) => row }) } }));
jest.mock('./page-chart-members.public', () => ({ chartMembersOf: jest.fn() }));

import { MetadataRegistry } from '../../metrics/MetadataRegistry';
import { MetricFamilies, MetricFamilyTable } from '../../metrics/MetricFamilies';
import { MetricsWrapper } from '../../metrics/MetricsWrapper';
import { ArchitecturePublicController } from './architecture.public.controller';
import { requirePublicCaller } from '../common/public-caller';
import { chartMembersOf } from './page-chart-members.public';

const metricsOf = MetadataRegistry.metricsOf as jest.Mock;
const withheldOf = MetadataRegistry.withheldOf as jest.Mock;
const chartsOf = MetadataRegistry.chartsOf as jest.Mock;
const propertyValuesOf = MetadataRegistry.propertyValuesOf as jest.Mock;
const revision = MetadataRegistry.revision as jest.Mock;
const getConfiguration = MetricsWrapper.getConfiguration as jest.Mock;
const findClassKey = MetricsWrapper.findClassKey as jest.Mock;

const NORMALIZED = {
  metric: 'read_error_max',
  label: 'Corrected Read Errors',
  shortcut: 'count',
  unit: 'count',
  long_label: 'Corrected Read Errors',
  description: null,
  value_type: 'number',
  unit_state: 'needs_evidence',
  unit_note: 'The count is copied from one TS4500 report ...',
  precision: null,
  derived_from: { metric: 'read_error', aggregation: 'max_of_averages' },
  rollup: 'max',
};

function controller() {
  const architecture = { checkClassHwTypeSubsystem: jest.fn(async (c: string, h: string, s: string) => [c, h, s]) };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { controller: new ArchitecturePublicController(architecture as any, {} as any, {} as any), architecture };
}

/** A family table shaped like NG's: an ESXi host whose usual measure is CPU in %, a family without a default, and
 * two family defaults that are not the host's usual measure (a curated one and a unit choice). */
const FAMILIES: MetricFamilyTable = {
  version: 1,
  families: ['cpu_frequency', 'cpu_utilization', 'memory'],
  grains: {
    'vmware/esxi': {
      cpu_utilization: { keys: ['cpu_utilization_percent'], default: 'cpu_utilization_percent', default_from: 'defaultSuperlativeMetric' },
      cpu_frequency: { keys: ['cpu_alloc', 'cpu_usage', 'host_hz'], default: null },
      memory: { keys: ['memory_active', 'memory_granted'], default: 'memory_granted', default_from: 'curated' },
      throughput: { keys: ['bits_net_in', 'net_in'], default: 'bits_net_in', default_from: 'override' },
    },
  },
};

function metric(key: string) {
  return { ...NORMALIZED, metric: key, label: key, shortcut: '%', unit: 'percent' };
}

beforeEach(() => {
  jest.resetAllMocks();
  MetricFamilies.useTable({ version: 1, families: [], grains: {} });
});

afterAll(() => MetricFamilies.useTable(null));

describe('metrics of a kind', () => {
  it('passes declared capacity roles through without substituting metric families', async () => {
    metricsOf.mockResolvedValue([{ ...NORMALIZED, metric: 'disk_capacity', capacity_roles: ['total'] }]);
    const { controller: door } = controller();
    const answer = await door.getHwTypeSubsystemMetrics('virtualization', 'vmware', 'datastore');
    expect(answer.data[0].capacity_roles).toEqual(['total']);
    expect(answer.data[0].family).toBeNull();
  });

  it('keep metric, label, shortcut and unit first and as they were; the rest is what the definition states', async () => {
    metricsOf.mockResolvedValue([NORMALIZED]);
    const { controller: door, architecture } = controller();

    const answer = await door.getHwTypeSubsystemMetrics('tape', 'ibmts4500', 'drive');

    expect(architecture.checkClassHwTypeSubsystem).toHaveBeenCalledWith('tape', 'ibmts4500', 'drive');
    expect(metricsOf).toHaveBeenCalledWith('ibmts4500', 'drive');
    expect(answer.statusCode).toBe(200);
    expect(Object.keys(answer.data[0]).slice(0, 4)).toEqual(['metric', 'label', 'shortcut', 'unit']);
    // every field the door gave before is given as it was; a kind the family table does not know adds no family
    expect(answer.data[0]).toEqual({ ...NORMALIZED, family: null, grain_default: false, family_default: false });
    // The envelope stays {statusCode, data}: a client that unwraps only that envelope still finds the list.
    expect(Object.keys(answer).sort()).toEqual(['data', 'statusCode']);
  });

  it('say each metric\'s family, the usual measure of the kind and the usual metric of each family, as the family table has them', async () => {
    MetricFamilies.useTable(FAMILIES);
    metricsOf.mockResolvedValue([metric('cpu_utilization_percent'), metric('cpu_usage'), metric('memory_granted'), metric('memory_active'),
      metric('bits_net_in'), metric('net_in'), metric('cpu_ready')]);
    const { controller: door } = controller();

    const answer = await door.getHwTypeSubsystemMetrics('virtualization', 'vmware', 'esxi');

    expect(answer.data.map((row) => [row.metric, row.family, row.grain_default, row.family_default])).toEqual([
      ['cpu_utilization_percent', 'cpu_utilization', true, true],
      ['cpu_usage', 'cpu_frequency', false, false],
      // a family default the curation chose is the family's, not the kind's usual measure
      ['memory_granted', 'memory', false, true],
      ['memory_active', 'memory', false, false],
      // so is the usual unit of one traffic stored in two units
      ['bits_net_in', 'throughput', false, true],
      ['net_in', 'throughput', false, false],
      // a key in no family has none; nothing is made up for it
      ['cpu_ready', null, false, false],
    ]);
    expect(answer.data[0]).toEqual({ ...metric('cpu_utilization_percent'), family: 'cpu_utilization', grain_default: true, family_default: true });
  });

  it('counterexample: a kind the family table does not know gives every metric no family and no usual measure', async () => {
    MetricFamilies.useTable(FAMILIES);
    metricsOf.mockResolvedValue([metric('cpu_utilization_percent')]);
    const { controller: door } = controller();

    const answer = await door.getHwTypeSubsystemMetrics('virtualization', 'vmware', 'vm');

    expect(answer.data[0]).toEqual({ ...metric('cpu_utilization_percent'), family: null, grain_default: false, family_default: false });
  });

  it('the withheld columns come with their reasons; a kind without a class has none', async () => {
    findClassKey.mockResolvedValueOnce('tape');
    withheldOf.mockReturnValue([{ metric: 'utilization_percent', reason: 'Not measured.' }]);
    const { controller: door } = controller();
    expect((await door.getHwTypeSubsystemWithheldMetrics('tape', 'ibmts4500', 'drive')).data)
      .toEqual([{ metric: 'utilization_percent', reason: 'Not measured.' }]);
    expect(withheldOf).toHaveBeenCalledWith('tape', 'ibmts4500', 'drive');

    findClassKey.mockResolvedValueOnce(undefined);
    expect((await door.getHwTypeSubsystemWithheldMetrics('tape', 'nosuch', 'drive')).data).toEqual([]);
  });
});

describe('page titles of a kind', () => {
  const WAN = {
    title: 'WAN Data [b]', within: null, place: 'overview', children: true, total: true,
    metrics: [{ metric: 'bits_data_in', subsystem: 'physical' }, { metric: 'bits_data_out', subsystem: 'physical' }],
  };

  it('pass through as the registry gives them, in the usual envelope', async () => {
    findClassKey.mockResolvedValueOnce('lan');
    chartsOf.mockReturnValue([WAN]);
    const { controller: door, architecture } = controller();

    expect(await door.getHwTypeSubsystemCharts('lan', 'fortigate', 'device')).toEqual({ statusCode: 200, data: [WAN] });
    expect(architecture.checkClassHwTypeSubsystem).toHaveBeenCalledWith('lan', 'fortigate', 'device');
    expect(chartsOf).toHaveBeenCalledWith('lan', 'fortigate', 'device');
  });

  it('counterexample: a kind without a class has none, and the registry is not asked', async () => {
    findClassKey.mockResolvedValueOnce(undefined);
    const { controller: door } = controller();

    expect((await door.getHwTypeSubsystemCharts('lan', 'nosuch', 'device')).data).toEqual([]);
    expect(chartsOf).not.toHaveBeenCalled();
  });

  it('asked for one object, hand the rows on for its page\'s members, as the checked caller', async () => {
    findClassKey.mockResolvedValueOnce('lan');
    chartsOf.mockReturnValue([WAN]);
    const caller = { user_id: 7, group_ids: [3] };
    (requirePublicCaller as jest.Mock).mockResolvedValue(caller);
    const counted = [{ ...WAN, members: [{ item_id: 'fgt-wan1', label: 'wan1', hw_type: 'fortigate', subsystem: 'physical' }] }];
    (chartMembersOf as jest.Mock).mockResolvedValue(counted);
    const request = { headers: {} };
    const { controller: door } = controller();

    expect(await door.getHwTypeSubsystemCharts('lan', 'fortigate', 'device', 'fgt-1', request as never)).toEqual({ statusCode: 200, data: counted });
    expect(requirePublicCaller).toHaveBeenCalledWith(request);
    expect(chartMembersOf).toHaveBeenCalledWith([WAN], caller, 'fgt-1', 'fortigate', 'device', request);
  });

  it('counterexample: without item_id no caller is asked and no page is opened', async () => {
    findClassKey.mockResolvedValueOnce('lan');
    chartsOf.mockReturnValue([WAN]);
    const { controller: door } = controller();

    expect((await door.getHwTypeSubsystemCharts('lan', 'fortigate', 'device')).data).toEqual([WAN]);
    expect(requirePublicCaller).not.toHaveBeenCalled();
    expect(chartMembersOf).not.toHaveBeenCalled();
  });
});

describe('properties', () => {
  const CONFIGURATION = {
    operation: { label: 'Operation', values: [{ value: 'ready', meaning: 'Cartridge is loaded and ready for host operations.' }] },
    location: { label: 'Location' },
  };

  it('uses the canonical subsystem returned by validation for both metadata readers', async () => {
    const { controller: door, architecture } = controller();
    architecture.checkClassHwTypeSubsystem.mockResolvedValue(['virtualization', 'morpheus', 'resourcePool']);
    getConfiguration.mockReturnValue({});
    propertyValuesOf.mockReturnValue(new Map());
    await door.getHwTypeSubsystemProperties('virtualization', 'morpheus', 'resourcepool', 'true');
    expect(getConfiguration).toHaveBeenCalledWith('virtualization', 'morpheus', 'resourcePool');
    expect(propertyValuesOf).toHaveBeenCalledWith('virtualization', 'morpheus', 'resourcePool');
  });

  it('typed rows carry the allowed values where a documented set exists, and null where it does not', async () => {
    getConfiguration.mockReturnValue(CONFIGURATION);
    propertyValuesOf.mockReturnValue(new Map([['operation', CONFIGURATION.operation.values]]));
    const { controller: door } = controller();

    const typed = await door.getHwTypeSubsystemProperties('tape', 'ibmts4500', 'drive', 'true');

    expect(typed.data).toEqual([
      { property_name: 'operation', label: 'Operation', type: null, unit: null, defaultPrefix: null, allowed_values: CONFIGURATION.operation.values },
      { property_name: 'location', label: 'Location', type: null, unit: null, defaultPrefix: null, allowed_values: null },
    ]);
  });

  it('counterexample: the untyped rows stay {property_name, label} as before', async () => {
    getConfiguration.mockReturnValue(CONFIGURATION);
    const { controller: door } = controller();

    const plain = await door.getHwTypeSubsystemProperties('tape', 'ibmts4500', 'drive');

    expect(plain.data).toEqual([
      { property_name: 'operation', label: 'Operation' },
      { property_name: 'location', label: 'Location' },
    ]);
    expect(propertyValuesOf).not.toHaveBeenCalled();
  });
});

describe('the revision', () => {
  it('is the registry\'s fingerprint, in the usual envelope', async () => {
    revision.mockResolvedValue('sha256:abc');
    const { controller: door } = controller();
    expect(await door.getMetadataVersion()).toEqual({ statusCode: 200, data: { definitions_revision: 'sha256:abc' } });
  });

  it('a failed build is an error, never a revision of nothing', async () => {
    revision.mockRejectedValue(new Error('database down'));
    const { controller: door } = controller();
    await expect(door.getMetadataVersion()).rejects.toThrow('database down');
  });
});
