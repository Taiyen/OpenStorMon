jest.mock('../../../config/dataSource', () => ({
  getDataSource: () => ({ getRepository: () => ({ find: (...args: unknown[]) => mockRelationFind(...args) }) }),
}));
jest.mock('../../../config/License', () => ({ License: { checkTechnology: (...args: unknown[]) => mockCheckTechnology(...args) } }));
jest.mock('../../../entity/itemRelation.entity', () => ({ ItemRelation: class ItemRelation {} }));
jest.mock('../../acl/ACLCheck', () => ({ ACLCheck: { filterItems: (...args: unknown[]) => mockFilterItems(...args) } }));
jest.mock('../../architecture/Architecture', () => ({
  Architecture: {
    getSubsystems: (...args: unknown[]) => mockGetSubsystems(...args),
    getHwTypes: (...args: unknown[]) => mockGetHwTypes(...args),
  },
}));
jest.mock('../../custom_group/ItemGroupWrapper', () => ({
  ItemGroupWrapper: { getItemsByData: (...args: unknown[]) => mockGetItemsByData(...args) },
}));
jest.mock('../../exporter/Exporter', () => ({ Exporter: { timeseries: (...args: unknown[]) => mockTimeseries(...args), finestInterval: () => 60 } }));
jest.mock('../../metrics/MetricsWrapper', () => ({
  MetricsWrapper: {
    getMetricFindClass: (...args: unknown[]) => mockGetMetricFindClass(...args),
    getMetrics: (...args: unknown[]) => mockGetMetrics(...args),
  },
}));
jest.mock('../common/public-item.resolver', () => ({ PublicItemResolver: class PublicItemResolver {} }));
jest.mock('../architecture/object-display.public', () => ({
  PublicObjectDisplay: { for: (...args: unknown[]) => mockDisplayFor(...args) },
}));

import { HttpStatus } from '@nestjs/common';
import type { Request } from 'express';
import type { PublicAggregateRequestDTO } from './exporter.public.dto';
import { ExporterValuesEnum, ExporterValuesInterval } from '@const/exporter.constants';
import { XormonException } from '../../../exception/xormon.exception';
import { UNIT } from '@const/subsystemMetricsResponse.constants';
import { metricTypes } from '../../metrics/Definitions';
import { MetricFamilies, MetricFamilyTable } from '../../metrics/MetricFamilies';
import { AggregateScopePublicService, aggregateValue } from './aggregate-scope.public.service';

const mockRelationFind = jest.fn();
const mockCheckTechnology = jest.fn();
const mockFilterItems = jest.fn();
const mockGetSubsystems = jest.fn();
const mockGetHwTypes = jest.fn();
const mockGetItemsByData = jest.fn();
const mockTimeseries = jest.fn();
const mockGetMetricFindClass = jest.fn();
const mockGetMetrics = jest.fn();
const mockDisplayFor = jest.fn();

type Keys = { item_id?: string; hw_type?: string; subsystem?: string };
/** NG's UI page as the fake display reads it: every vmware object has one, an azure VM none, and keys without a kind name none. */
function pageOf(keys: Keys): string | null {
  return keys.item_id && keys.hw_type && keys.subsystem && keys.hw_type !== 'azure'
    ? `/virtualization/${keys.hw_type}/${keys.subsystem}?item_id=${keys.item_id}`
    : null;
}

beforeEach(() => {
  mockDisplayFor.mockReset();
  mockDisplayFor.mockImplementation(async () => ({ displayOf: (keys: Keys) => ({ ui_path: pageOf(keys) }) }));
});

const TABLE: MetricFamilyTable = {
  version: 1,
  families: ['cpu_utilization'],
  grains: {
    'vmware/vm': { cpu_utilization: { keys: ['cpu_costop_percent', 'cpu_utilization_percent', 'vm_cpu_ready'], default: 'cpu_utilization_percent' } },
    'azure/vm': { cpu_utilization: { keys: ['cpu_util'], default: null } },
    'morpheus/vm': { cpu_utilization: { keys: ['cpu_system_percent', 'cpu_user_percent'], default: null } },
    'power/vm': { cpu_utilization: { keys: ['cpu_physical_hz'], default: 'cpu_physical_hz' } },
  },
};

const UNITS: { [key: string]: { unit: string; shortcut: string; label: string; defaultPrecision?: number; defaultPrefix?: string } } = {
  cpu_utilization_percent: { unit: 'percent', shortcut: '%', label: 'CPU', defaultPrecision: 0 },
  cpu_util: { unit: 'percent', shortcut: '%', label: 'CPU', defaultPrecision: 0 },
  cpu_physical_hz: { unit: 'hertz', shortcut: 'Hz', label: 'CPU', defaultPrecision: 1 },
  write_iops: { unit: 'io_per_second', shortcut: 'IOPS', label: 'Write', defaultPrecision: 0 },
  port_throughput: { unit: 'bits_per_second', shortcut: 'b/s', label: 'Throughput', defaultPrecision: 2, defaultPrefix: 'M' },
  // Silent on precision, like most definitions: print falls back to the unit's own digits, `value` stays unrounded.
  memory_used: { unit: 'bytes', shortcut: 'B', label: 'Memory', defaultPrefix: 'Gi' },
};

const VM_SUBSYSTEMS = [
  { subsystem: 'vm', hw_type: 'vmware', class: 'virtualization' },
  { subsystem: 'vm', hw_type: 'azure', class: 'virtualization' },
  { subsystem: 'vm', hw_type: 'morpheus', class: 'virtualization' },
  { subsystem: 'vm', hw_type: 'power', class: 'virtualization' },
  { subsystem: 'esxi', hw_type: 'vmware', class: 'virtualization' },
  { subsystem: 'device', hw_type: 'vspg', class: 'storage' },
];

const ITEMS: { [hwType: string]: { item_id: string; label: string; value: number }[] } = {
  vmware: [{ item_id: 'vm-1', label: 'db01', value: 91 }, { item_id: 'vm-2', label: 'web01', value: 42 }],
  azure: [{ item_id: 'az-1', label: 'azure-vm', value: 77 }],
  morpheus: [{ item_id: 'mo-1', label: 'morph-vm', value: 55 }],
  power: [{ item_id: 'pw-1', label: 'lpar01', value: 3 }],
};

const DEFINED_METRICS = [
  { metric: 'cpu_utilization_percent', label: 'CPU' },
  { metric: 'write_iops', label: 'Write' },
  { metric: 'cpu_costop_percent', label: 'Co-stop' },
];

const CALLER = { user_id: 1, group_ids: [5] };
const REQUEST = { headers: {} } as Request;

function bodyOf(extra: Partial<PublicAggregateRequestDTO> = {}): PublicAggregateRequestDTO {
  return {
    scope: { class: 'virtualization', kind: 'vm', platforms: 'all' },
    metric_family: 'cpu_utilization',
    unit: '%',
    values: ExporterValuesEnum.avg,
    valuesInterval: ExporterValuesInterval.WEEK,
    ...extra,
  } as PublicAggregateRequestDTO;
}

function serviceWith(resolver: Record<string, jest.Mock> = {}) {
  const fake = {
    requireVisibleByIds: jest.fn(async () => []),
    resolveNames: jest.fn(async () => []),
    itemsOfSubject: jest.fn(async (_caller, subject: { hw_type: string }) =>
      (ITEMS[subject.hw_type] ?? []).map((item) => ({ item_id: item.item_id, label: item.label, hw_type: subject.hw_type, subsystem: 'vm' }))),
    validateSubject: jest.fn(async (subject) => subject),
    ...resolver,
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { service: new AggregateScopePublicService(fake as any), fake };
}

function exporterAnswers(): void {
  mockTimeseries.mockImplementation(async (exportRequest: { uuids: string[]; metric: string[] }) => {
    const rows = Object.entries(ITEMS)
      .flatMap(([hwType, items]) => items.map((item) => ({ ...item, hw_type: hwType })))
      .filter((item) => exportRequest.uuids.includes(item.item_id));
    return {
      items: rows.map((item) => ({ item_id: item.item_id, label: item.label, root_parent: { item_id: 'root', label: `${item.hw_type}-root` } })),
      metricsItems: Object.fromEntries(rows.map((item) => [item.item_id, { [exportRequest.metric[0]]: { '2026-09-12T00:00:00.000Z': item.value } }])),
      partialTable: { values: {}, headers: [] },
      filtered: false,
      interval: 60,
    };
  });
}

async function statusOf(promise: Promise<unknown>): Promise<number> {
  const error = await promise.then(() => null, (e) => e);
  expect(error).toBeInstanceOf(XormonException);
  return (error as XormonException).getStatus();
}

describe('AggregateScopePublicService (metric family + unit)', () => {
  beforeEach(() => {
    MetricFamilies.useTable(TABLE);
    [mockRelationFind, mockCheckTechnology, mockFilterItems, mockGetSubsystems, mockGetHwTypes, mockGetItemsByData, mockTimeseries, mockGetMetricFindClass, mockGetMetrics]
      .forEach((mock) => mock.mockReset());
    mockGetSubsystems.mockResolvedValue(VM_SUBSYSTEMS);
    mockGetHwTypes.mockResolvedValue(VM_SUBSYSTEMS.map(({ hw_type, class: _class }) => ({ hw_type, class: _class })));
    mockCheckTechnology.mockResolvedValue(true);
    mockFilterItems.mockImplementation(async (_groups: number[], ids: string[]) => ids);
    mockGetMetricFindClass.mockImplementation(async (_hwType: string, _subsystem: string, metric: string) => UNITS[metric] ?? {});
    mockGetMetrics.mockResolvedValue(DEFINED_METRICS);
    exporterAnswers();
  });

  afterAll(() => MetricFamilies.useTable(null));

  it('exact scopes preserve identities and never expand an empty set', async () => {
    const { service, fake } = serviceWith({ requireVisibleByIds: jest.fn(async () => [
      { item_id: 'vm-2', label: 'web01', hw_type: 'vmware', subsystem: 'vm' },
    ]) });
    const scope = { kind: 'vm', platforms: ['vmware'], item_ids: ['vm-2'] };
    const answer = await service.aggregate(CALLER, bodyOf({ scope, ordering: { direction: 'desc', limit: 1 } }), REQUEST);
    expect(answer.items.map(row => row.item_id)).toEqual(['vm-2']);
    expect(fake.requireVisibleByIds).toHaveBeenCalledWith(CALLER, ['vm-2']);
    const empty = await service.aggregate(CALLER, bodyOf({ scope: { ...scope, item_ids: [] }, set_aggregate: 'sum' }), REQUEST);
    expect(empty.items).toEqual([]);
    expect(empty.set).toBeNull();
    expect(fake.itemsOfSubject).not.toHaveBeenCalled();
  });

  it('exact identities require visibility and intersect other scope restrictions', async () => {
    const item = { item_id: 'vm-2', label: 'web01', hw_type: 'vmware', subsystem: 'vm' };
    const { service, fake } = serviceWith({ requireVisibleByIds: jest.fn(async () => [item]), resolveNames: jest.fn(async () => []) });
    const request = bodyOf({ scope: { kind: 'vm', platforms: ['vmware'], item_ids: ['vm-2'], names: ['different'] } });
    expect((await service.aggregate(CALLER, request, REQUEST)).items).toEqual([]);
    expect(mockTimeseries).not.toHaveBeenCalled();
    fake.requireVisibleByIds.mockRejectedValueOnce(new XormonException('not visible', HttpStatus.FORBIDDEN));
    await expect(service.aggregate(CALLER, request, REQUEST)).rejects.toThrow('not visible');
    expect(mockTimeseries).not.toHaveBeenCalled();
  });

  it.each([['cpu_utilization_percent', 'memory_used'], ['memory_used', 'cpu_utilization_percent']])(
    'ranks objects by an explicit key independently of projection order %s / %s', async (a, b) => {
      mockTimeseries.mockImplementation(async request => ({
        items: ITEMS.vmware,
        metricsItems: Object.fromEntries(ITEMS.vmware.map((item, i) => [item.item_id,
          Object.fromEntries(request.metric.map(key => [key, { t: key === 'memory_used' ? [1, 9][i] : [91, 42][i] }]))])),
      }));
      const { service } = serviceWith();
      const answer = await service.aggregate(CALLER, bodyOf({ metric_family: undefined, unit: undefined, metric: [a, b],
        scope: { kind: 'vm', platforms: ['vmware'] }, ordering: { by: 'memory_used', direction: 'desc', limit: 1 },
      }), REQUEST);
      expect(answer.items.map(row => row.item_id)).toEqual(['vm-2', 'vm-2']);
      expect(new Set(answer.items.map(row => row.contributed_key))).toEqual(new Set([a, b]));
    },
  );

  it('each field keeps its temporal operator', async () => {
    mockTimeseries.mockImplementation(async request => ({ items: ITEMS.vmware,
      metricsItems: Object.fromEntries(ITEMS.vmware.map(item => [item.item_id,
        Object.fromEntries(request.metric.map(key => [key, { t: request.values === 'max' ? 99 : 11 }]))])),
    }));
    const { service } = serviceWith();
    const answer = await service.aggregate(CALLER, bodyOf({ metric_family: undefined, unit: undefined,
      metric: ['cpu_utilization_percent', 'memory_used'], scope: { kind: 'vm', platforms: ['vmware'] },
      metric_values: { memory_used: ExporterValuesEnum.max },
    }), REQUEST);
    expect(answer.items.filter(row => row.contributed_key === 'cpu_utilization_percent').map(row => row.value)).toEqual([11, 11]);
    expect(answer.items.filter(row => row.contributed_key === 'memory_used').map(row => row.value)).toEqual([99, 99]);
  });

  it('mode: the body speaks the family variant as soon as scope / metric_family / unit is there', () => {
    expect(AggregateScopePublicService.isFamilyRequest({ uuids: ['a'], metric: ['x'] } as PublicAggregateRequestDTO)).toBe(false);
    expect(AggregateScopePublicService.isFamilyRequest(bodyOf())).toBe(true);
  });

  it('canonical: top 5 VMs by cpu% across every platform — one key per platform, coverage for all of them', async () => {
    const { service } = serviceWith();
    const answer = await service.aggregate(CALLER, bodyOf({ ordering: { direction: 'desc', limit: 5 } }), REQUEST);

    expect(answer.items.map((row) => [row.label, row.contributed_key, row.value])).toEqual([
      ['db01', 'cpu_utilization_percent', 91],
      ['azure-vm', 'cpu_util', 77],
      ['web01', 'cpu_utilization_percent', 42],
    ]);
    expect(answer.items[0]).toEqual({
      item_id: 'vm-1', label: 'db01', hw_type: 'vmware', subsystem: 'vm',
      // fixture parent has no kind or platform, so no page
      root_parent: { item_id: 'root', label: 'vmware-root', hw_type: null, subsystem: null, ui_path: null },
      metric_family: 'cpu_utilization', contributed_key: 'cpu_utilization_percent', metric_label: 'CPU',
      unit: 'percent', unit_shortcut: '%', value: 91, display: { value: 91, unit: '%' },
      ui_path: '/virtualization/vmware/vm?item_id=vm-1',
    });
    // an object NG has no page for says so with a null
    expect(answer.items.map((row) => row.ui_path)).toEqual(['/virtualization/vmware/vm?item_id=vm-1', null, '/virtualization/vmware/vm?item_id=vm-2']);
    expect(answer.metadata.windows).toHaveLength(1);
    expect(answer.metadata.windows[0].label).toBe(ExporterValuesInterval.WEEK);
    expect(answer.metadata.windows[0].start).toBeLessThan(answer.metadata.windows[0].end);
    expect(answer.metadata).toEqual({
      total: 3,
      returned: 3,
      interval: 60,
      metric_family: 'cpu_utilization',
      unit: 'percent',
      coverage: [
        { platform: 'vmware', key: 'cpu_utilization_percent', items_count: 2 },
        { platform: 'azure', key: 'cpu_util', items_count: 1 },
        { platform: 'morpheus', key: null, reason: 'ambiguous', keys: ['cpu_system_percent', 'cpu_user_percent'], items_count: 1 },
        { platform: 'power', key: null, reason: 'unit', keys: ['cpu_physical_hz'], items_count: 1 },
      ],
      windows: answer.metadata.windows,
    });
  });

  it('§9.4 — % never meets GHz, and an ambiguous platform is never asked for values', async () => {
    const { service } = serviceWith();
    await service.aggregate(CALLER, bodyOf(), REQUEST);
    const askedKeys = mockTimeseries.mock.calls.map((call) => call[0].metric[0]);
    expect(askedKeys.sort()).toEqual(['cpu_util', 'cpu_utilization_percent']);
    expect(askedKeys).not.toContain('cpu_physical_hz');
  });

  it('law §3.12 — the caller ACL decides the items and the HTTP request goes to the exporter', async () => {
    const { service, fake } = serviceWith({
      itemsOfSubject: jest.fn(async (_caller, subject: { hw_type: string }) => (subject.hw_type === 'vmware'
        ? []
        : (ITEMS[subject.hw_type] ?? []).map((item) => ({ item_id: item.item_id, label: item.label, hw_type: subject.hw_type, subsystem: 'vm' })))),
    });

    const answer = await service.aggregate(CALLER, bodyOf(), REQUEST);
    expect(fake.itemsOfSubject).toHaveBeenCalledWith(CALLER, { hw_type: 'vmware', subsystem: 'vm' });
    expect(answer.metadata.coverage.find((row) => row.platform === 'vmware')).toEqual({ platform: 'vmware', key: 'cpu_utilization_percent', items_count: 0 });
    expect(answer.items.map((row) => row.hw_type)).toEqual(['azure']);
    expect(mockTimeseries).toHaveBeenCalledTimes(1);
    expect(mockTimeseries.mock.calls[0][1]).toBe(REQUEST);
  });

  it('ordering sorts and cuts, metadata.total counts the rows before the cut; without ordering nothing is cut', async () => {
    const { service } = serviceWith();
    const top = await service.aggregate(CALLER, bodyOf({ ordering: { direction: 'desc', limit: 1 } }), REQUEST);
    expect(top.items.map((row) => row.label)).toEqual(['db01']);
    expect(top.metadata.total).toBe(3);
    expect(top.metadata.returned).toBe(1);

    const asc = await service.aggregate(CALLER, bodyOf({ ordering: { direction: 'asc', limit: 2 } }), REQUEST);
    expect(asc.items.map((row) => row.label)).toEqual(['web01', 'azure-vm']);

    const plain = await service.aggregate(CALLER, bodyOf(), REQUEST);
    expect(plain.metadata.total).toBe(3);
    expect(plain.metadata.returned).toBe(3);
  });

  it('a family no platform of the scope carries: 200 with [] and a coverage that says why (§6)', async () => {
    MetricFamilies.useTable({ version: 1, families: ['cpu_utilization'], grains: { 'other/vm': { cpu_utilization: { keys: ['x'], default: 'x' } } } });
    const { service } = serviceWith();
    const answer = await service.aggregate(CALLER, bodyOf(), REQUEST);

    expect(answer.items).toEqual([]);
    expect(answer.metadata.total).toBe(0);
    expect(answer.metadata.coverage.every((row) => row.key === null && row.reason === 'no_family')).toBe(true);
    expect(mockTimeseries).not.toHaveBeenCalled();
  });

  it('400s: an unknown family, an unknown unit word, a scope without kind', async () => {
    const { service } = serviceWith();
    expect(await statusOf(service.aggregate(CALLER, bodyOf({ metric_family: 'cpu' }), REQUEST))).toBe(HttpStatus.BAD_REQUEST);
    expect(await statusOf(service.aggregate(CALLER, bodyOf({ unit: 'bananas' }), REQUEST))).toBe(HttpStatus.BAD_REQUEST);
    expect(await statusOf(service.aggregate(CALLER, bodyOf({ scope: { kind: undefined } as never }), REQUEST))).toBe(HttpStatus.BAD_REQUEST);
  });

  it('metricFilter: the value reaches the exporter in the metric base unit; a foreign unit word is 400 (Q24)', async () => {
    const { service } = serviceWith();
    await service.aggregate(CALLER, bodyOf({ metricFilter: { operator: 'gt', value: 80, any: true } as never }), REQUEST);
    expect(mockTimeseries.mock.calls[0][0].metricFilter).toEqual({ metric: 'cpu_utilization_percent', operator: 'gt', value: 80, any: true });

    mockTimeseries.mockClear();
    const hertz = bodyOf({ unit: 'GHz', metricFilter: { operator: 'gt', value: 1, unit: 'GHz', any: true } as never });
    MetricFamilies.useTable({ version: 1, families: ['cpu_utilization'], grains: { 'power/vm': { cpu_utilization: { keys: ['cpu_physical_hz'], default: 'cpu_physical_hz' } } } });
    await service.aggregate(CALLER, hertz, REQUEST);
    expect(mockTimeseries.mock.calls[0][0].metricFilter).toEqual({ metric: 'cpu_physical_hz', operator: 'gt', value: 1_000_000_000, any: true });

    MetricFamilies.useTable(TABLE);
    expect(await statusOf(service.aggregate(CALLER, bodyOf({ metricFilter: { operator: 'gt', value: 1, unit: 'GHz', any: true } as never }), REQUEST)))
      .toBe(HttpStatus.BAD_REQUEST);
  });

  it('unknown metricFilter.metric is 400, not a silent empty set', async () => {
    const { service } = serviceWith();
    const body = bodyOf({
      metric_family: undefined,
      unit: undefined,
      metric: ['cpu_utilization_percent'],
      metricFilter: { operator: 'gt', value: 80, metric: 'vcpu', any: true } as never,
    });
    expect(await statusOf(service.aggregate(CALLER, body, REQUEST))).toBe(HttpStatus.BAD_REQUEST);
    expect(mockTimeseries).not.toHaveBeenCalled();
  });

  it('a contributing platform without an API licence is 402', async () => {
    const { service } = serviceWith();
    mockCheckTechnology.mockImplementation(async (technology: string) => technology !== 'azure');
    expect(await statusOf(service.aggregate(CALLER, bodyOf(), REQUEST))).toBe(HttpStatus.PAYMENT_REQUIRED);
  });

  it('an explicit platform list is validated field by field and narrows the answer', async () => {
    const { service, fake } = serviceWith();
    const answer = await service.aggregate(CALLER, bodyOf({ scope: { class: 'virtualization', kind: 'vm', platforms: ['vmware'] } }), REQUEST);
    expect(fake.validateSubject).toHaveBeenCalledWith({ class: 'virtualization', hw_type: 'vmware', subsystem: 'vm' });
    expect(answer.metadata.coverage.map((row) => row.platform)).toEqual(['vmware']);
    expect(answer.items.map((row) => row.label)).toEqual(['db01', 'web01']);
  });

  it('tags take the product own item-group rule, then the caller ACL', async () => {
    const { service } = serviceWith();
    mockGetItemsByData.mockImplementation(async (_group, _subsystem, hwType: string) =>
      (ITEMS[hwType] ?? []).map((item) => ({ item_id: item.item_id, label: item.label })));
    mockFilterItems.mockImplementation(async (_groups: number[], ids: string[]) => ids.filter((id) => id !== 'vm-2'));

    const answer = await service.aggregate(CALLER, bodyOf({ scope: { class: 'virtualization', kind: 'vm', platforms: ['vmware'], tags: ['Production'] } }), REQUEST);
    expect(mockGetItemsByData).toHaveBeenCalledWith({ tags: ['Production'] }, 'vm', 'vmware');
    expect(answer.metadata.coverage[0].items_count).toBe(1);
    expect(answer.items.map((row) => row.label)).toEqual(['db01']);
  });

  it('a container gives its children of that kind, resolved and ACL-filtered before any metrics query', async () => {
    const { service, fake } = serviceWith({
      resolveNames: jest.fn(async () => [{ item_id: 'vc-1', label: 'vCenter', hw_type: 'vmware', subsystem: 'vcenter' }]),
    });
    mockRelationFind.mockResolvedValue([
      { _child: { item_id: 'vm-1', label: 'db01', hw_type: 'vmware', subsystem: 'vm', hw_type_entity: { class: 'virtualization' } } },
      { _child: { item_id: 'ds-1', label: 'datastore1', hw_type: 'vmware', subsystem: 'datastore', hw_type_entity: { class: 'virtualization' } } },
    ]);

    const answer = await service.aggregate(CALLER, bodyOf({ scope: { class: 'virtualization', kind: 'vm', platforms: ['vmware'], container: { label: 'vCenter' } } }), REQUEST);
    expect(fake.resolveNames).toHaveBeenCalledWith(CALLER, ['vCenter']);
    expect(mockFilterItems).toHaveBeenCalledWith([5], ['vm-1']);
    expect(answer.items.map((row) => row.item_id)).toEqual(['vm-1']);
    expect(answer.metadata.coverage[0].items_count).toBe(1);
  });

  it('a named item outside the addressed platforms is named, not silently dropped', async () => {
    const { service } = serviceWith({
      resolveNames: jest.fn(async () => [{ item_id: 'az-1', label: 'azure-vm', hw_type: 'azure', subsystem: 'vm' }]),
    });
    const status = await statusOf(service.aggregate(CALLER, bodyOf({ scope: { kind: 'vm', platforms: ['vmware'], names: ['azure-vm'] } }), REQUEST));
    expect(status).toBe(HttpStatus.BAD_REQUEST);
  });

  it.each(['0/33', 'Gi1/0/2', 'db-01'])('container and child name %s both reach the metrics selection', async name => {
    const child = { item_id: 'vm-2', label: name, hw_type: 'vmware', subsystem: 'vm', hw_type_entity: { class: 'virtualization' } };
    mockRelationFind.mockResolvedValue([
      { _child: child },
      { _child: { ...child, item_id: 'vm-1', label: 'another-child' } },
      { _child: { ...child, item_id: 'hidden' } },
    ]);
    mockFilterItems.mockImplementation(async (_groups, ids) => ids.filter(id => id !== 'hidden'));
    const { service, fake } = serviceWith({
      requireVisibleByIds: jest.fn(async () => [{ item_id: 'parent-1', label: 'parent', hw_type: 'vmware', subsystem: 'esxi' }]),
      resolveNames: jest.fn(async () => [child]),
    });
    const answer = await service.aggregate(CALLER, bodyOf({ scope: { kind: 'vm', platforms: ['vmware'], names: [name], container: { item_id: 'parent-1' } } }), REQUEST);
    expect(fake.resolveNames).toHaveBeenCalledWith(CALLER, [name], { subsystem: 'vm' }, ['vm-2', 'vm-1']);
    expect(mockTimeseries.mock.calls[0][0].uuids).toEqual(['vm-2']);
    expect(answer.items.map(row => row.item_id)).toEqual(['vm-2']);
  });

  it('an unresolved child name cannot widen to all children of the container', async () => {
    mockRelationFind.mockResolvedValue([{ _child: { item_id: 'vm-1', label: 'other', hw_type: 'vmware', subsystem: 'vm' } }]);
    const { service } = serviceWith({
      requireVisibleByIds: jest.fn(async () => [{ item_id: 'parent-1', hw_type: 'vmware', subsystem: 'esxi' }]),
      resolveNames: jest.fn(async () => { throw new XormonException('Item not found', HttpStatus.NOT_FOUND); }),
    });
    expect(await statusOf(service.aggregate(CALLER, bodyOf({ scope: { kind: 'vm', platforms: ['vmware'], names: ['missing'], container: { item_id: 'parent-1' } } }), REQUEST))).toBe(HttpStatus.NOT_FOUND);
    expect(mockTimeseries).not.toHaveBeenCalled();
  });

  it.each([true, false])('tags also restrict a named selection, with container=%s', async held => {
    const child = { item_id: 'vm-2', label: 'web01', hw_type: 'vmware', subsystem: 'vm' };
    mockRelationFind.mockResolvedValue([{ _child: child }]);
    mockGetItemsByData.mockResolvedValue([{ item_id: 'vm-1', label: 'db01' }]);
    const { service } = serviceWith({
      requireVisibleByIds: jest.fn(async () => [{ item_id: 'parent-1', hw_type: 'vmware', subsystem: 'esxi' }]),
      resolveNames: jest.fn(async () => [child]),
    });
    const answer = await service.aggregate(CALLER, bodyOf({ scope: {
      kind: 'vm', platforms: ['vmware'], names: ['web01'], tags: ['Production'],
      ...(held ? { container: { item_id: 'parent-1' } } : {}),
    } }), REQUEST);
    expect(answer.items).toEqual([]);
    expect(mockTimeseries).not.toHaveBeenCalled();
  });

  it('the window is milliseconds on the wire and seconds for the exporter, as this handler has always taken it', async () => {
    const { service } = serviceWith();
    await service.aggregate(CALLER, bodyOf({ valuesInterval: undefined, start: 1_757_000_000_000, end: 1_757_600_000_000 }), REQUEST);
    expect(mockTimeseries.mock.calls[0][0]).toMatchObject({ start: 1_757_000_000, end: 1_757_600_000 });
    expect(await statusOf(service.aggregate(CALLER, bodyOf({ valuesInterval: undefined }), REQUEST))).toBe(HttpStatus.BAD_REQUEST);
  });

  it('IOPS display rounds like the graph (0 decimals, no prefix); value stays raw', async () => {
    mockTimeseries.mockImplementation(async (exportRequest: { uuids: string[]; metric: string[] }) => ({
      items: [{ item_id: 'vm-1', label: 'vm12-1', root_parent: { item_id: 'root', label: 'cluster12' } }],
      metricsItems: { 'vm-1': { [exportRequest.metric[0]]: { '2026-09-12T00:00:00.000Z': 0.0029791459781529966 } } },
      partialTable: { values: {}, headers: [] },
      filtered: false,
    }));
    const { service } = serviceWith();
    const answer = await service.aggregate(CALLER, {
      scope: { kind: 'vm', platforms: ['vmware'] },
      metric: ['write_iops'],
      values: ExporterValuesEnum.avg,
      valuesInterval: ExporterValuesInterval.WEEK,
    } as PublicAggregateRequestDTO, REQUEST);

    expect(answer.items[0].value).toBe(0.0029791459781529966);
    expect(answer.items[0].metric_label).toBe('Write');
    expect(answer.items[0].display).toEqual({ value: 0, unit: 'IOPS' });
    expect(answer.metadata.windows[0].label).toBe(ExporterValuesInterval.WEEK);
  });

  it('the aggregate of an item is its latest point, string columns included; no data is null', () => {
    expect(aggregateValue({ '2026-09-11T00:00:00.000Z': 1, '2026-09-12T00:00:00.000Z': 2 })).toBe(2);
    expect(aggregateValue({ '2026-09-12T00:00:00.000Z': '42.5' })).toBe(42.5);
    expect(aggregateValue({ '2026-09-12T00:00:00.000Z': null })).toBeNull();
    expect(aggregateValue(undefined)).toBeNull();
  });

  it('canonical A — sum over the container equals the sum of the visible rows; a hidden child is items_dropped.acl', async () => {
    const { service, fake } = serviceWith({
      resolveNames: jest.fn(async () => [{ item_id: 'cl-12', label: 'cluster12', hw_type: 'morpheus', subsystem: 'cluster' }]),
    });
    mockRelationFind.mockResolvedValue([
      { _child: { item_id: 'vm-1', label: 'db01', hw_type: 'vmware', subsystem: 'vm', hw_type_entity: { class: 'virtualization' } } },
      { _child: { item_id: 'vm-2', label: 'web01', hw_type: 'vmware', subsystem: 'vm', hw_type_entity: { class: 'virtualization' } } },
    ]);
    mockFilterItems.mockImplementation(async (_groups: number[], ids: string[]) => ids.filter((id) => id !== 'vm-2'));

    const answer = await service.aggregate(CALLER, {
      scope: { kind: 'vm', platforms: ['vmware'], container: { label: 'cluster12' } },
      metric: ['write_iops'],
      values: ExporterValuesEnum.avg,
      set_aggregate: 'sum',
      valuesInterval: ExporterValuesInterval.WEEK,
    } as PublicAggregateRequestDTO, REQUEST);

    expect(fake.resolveNames).toHaveBeenCalledWith(CALLER, ['cluster12']);
    expect(answer.items.map((row) => [row.label, row.value, row.contributed_key])).toEqual([['db01', 91, 'write_iops']]);
    expect(answer.set).toEqual({
      label: 'cluster12',
      value: 91,
      metric_label: 'Write',
      display: { value: 91, unit: 'IOPS' },
      unit: 'io_per_second',
      unit_shortcut: 'IOPS',
      items_count: 1,
      items_dropped: { acl: 1, no_data: 0 },
    });
    expect(answer.metadata.aggregation).toEqual({ per_item: ExporterValuesEnum.avg, set: 'sum' });
    expect(answer.metadata.metric).toEqual(['write_iops']);
    expect(mockTimeseries.mock.calls[0][1]).toBe(REQUEST);
    expect(answer.items.reduce((sum, row) => sum + (row.value ?? 0), 0)).toBe(answer.set.value);
  });

  it('an empty addressed set is 200 + items [] + set null, never a zero (§3)', async () => {
    const { service } = serviceWith({
      resolveNames: jest.fn(async () => [{ item_id: 'cl-12', label: 'cluster12', hw_type: 'morpheus', subsystem: 'cluster' }]),
    });
    mockRelationFind.mockResolvedValue([]);

    const answer = await service.aggregate(CALLER, {
      scope: { kind: 'vm', platforms: ['vmware'], container: { label: 'cluster12' } },
      metric: ['write_iops'],
      values: ExporterValuesEnum.avg,
      set_aggregate: 'sum',
      valuesInterval: ExporterValuesInterval.WEEK,
    } as PublicAggregateRequestDTO, REQUEST);

    expect(answer.items).toEqual([]);
    expect(answer.set).toBeNull();
    expect(answer.metadata.total).toBe(0);
    expect(mockTimeseries).not.toHaveBeenCalled();
  });

  it('two windows are two exporter runs over the same set; each row carries values + delta (§9.4)', async () => {
    const { service } = serviceWith();
    mockTimeseries.mockImplementation(async (exportRequest: { uuids: string[]; metric: string[] }) => {
      const windowIndex = mockTimeseries.mock.calls.length - 1;
      const value = windowIndex === 0 ? 91 : 70;
      return {
        items: [{ item_id: 'vm-1', label: 'db01', root_parent: { item_id: 'root', label: 'vmware-root' } }],
        metricsItems: { 'vm-1': { [exportRequest.metric[0]]: { '2026-09-12T00:00:00.000Z': value } } },
        partialTable: { values: {}, headers: [] },
        filtered: false,
      };
    });

    const answer = await service.aggregate(CALLER, bodyOf({
      scope: { class: 'virtualization', kind: 'vm', platforms: ['vmware'] },
      valuesInterval: undefined,
      windows: [{ last_days: 7 }, { previous_days: 7 }],
    }), REQUEST);

    expect(mockTimeseries).toHaveBeenCalledTimes(2);
    expect(mockTimeseries.mock.calls[0][0].uuids).toEqual(mockTimeseries.mock.calls[1][0].uuids);
    expect(mockTimeseries.mock.calls[0][0].start).not.toBe(mockTimeseries.mock.calls[1][0].start);
    expect(mockTimeseries.mock.calls[0][1]).toBe(REQUEST);
    expect(mockTimeseries.mock.calls[1][1]).toBe(REQUEST);
    expect(answer.items).toHaveLength(1);
    expect(answer.items[0].values).toEqual([91, 70]);
    expect(answer.items[0].displays).toEqual([{ value: 91, unit: '%' }, { value: 70, unit: '%' }]);
    expect(answer.items[0].delta).toEqual({ absolute: -21, percent: (-21 / 91) * 100 });
    expect(answer.items[0].value).toBeUndefined();
    expect(answer.metadata.windows).toHaveLength(2);
    expect(answer.metadata.windows[0].start).toBe(answer.metadata.windows[1].end);
    expect(answer.metadata.aggregation).toEqual({ per_item: ExporterValuesEnum.avg, set: null });
  });

  it('set_aggregate over two windows is one set row with values + delta over the same population', async () => {
    const { service } = serviceWith();
    mockTimeseries.mockImplementation(async (exportRequest: { uuids: string[]; metric: string[] }) => {
      const value = mockTimeseries.mock.calls.length === 1 ? 91 : 70;
      return {
        items: [{ item_id: 'vm-1', label: 'db01', root_parent: { item_id: 'root', label: 'vmware-root' } }],
        metricsItems: { 'vm-1': { [exportRequest.metric[0]]: { '2026-09-12T00:00:00.000Z': value } } },
        partialTable: { values: {}, headers: [] },
        filtered: false,
      };
    });

    const answer = await service.aggregate(CALLER, bodyOf({
      scope: { class: 'virtualization', kind: 'vm', platforms: ['vmware'] },
      valuesInterval: undefined,
      set_aggregate: 'sum',
      windows: [{ last_days: 7 }, { previous_days: 7 }],
    }), REQUEST);

    expect(answer.set).toEqual({
      label: 'virtualization/vm',
      values: [91, 70],
      metric_label: 'CPU',
      displays: [{ value: 91, unit: '%' }, { value: 70, unit: '%' }],
      delta: { absolute: -21, percent: (-21 / 91) * 100 },
      unit: 'percent',
      unit_shortcut: '%',
      items_count: 1,
      items_dropped: { acl: 0, no_data: 0 },
    });
    expect(answer.metadata.aggregation).toEqual({ per_item: ExporterValuesEnum.avg, set: 'sum' });
  });

  it('set_aggregate over mixed units is 400, never a silent sum (§3)', async () => {
    mockGetMetricFindClass.mockImplementation(async (hwType: string) => (
      hwType === 'azure' ? { unit: 'percent', shortcut: '%' } : { unit: 'io_per_second', shortcut: 'IOPS' }
    ));
    const { service } = serviceWith();
    const status = await statusOf(service.aggregate(CALLER, {
      scope: { kind: 'vm', platforms: ['vmware', 'azure'] },
      metric: ['write_iops'],
      values: ExporterValuesEnum.avg,
      set_aggregate: 'sum',
      valuesInterval: ExporterValuesInterval.WEEK,
    } as PublicAggregateRequestDTO, REQUEST));
    expect(status).toBe(HttpStatus.BAD_REQUEST);
  });

  // A key the grain doesn't record is 200 + coverage (reason: no_metric), not a 400, so the caller can retry with a sister measure.
  it('a key the platform does not have says so and lists the keys it defines for that kind', async () => {
    mockGetMetricFindClass.mockImplementation(async (_hwType: string, _subsystem: string, metric: string) =>
      (metric === 'md_capacity_used_proc' ? {} : UNITS[metric] ?? {}));
    const { service } = serviceWith();
    const answer = await service.aggregate(CALLER, {
      scope: { kind: 'vm', platforms: ['vmware'] },
      metric: ['md_capacity_used_proc'],
      values: ExporterValuesEnum.avg,
      valuesInterval: ExporterValuesInterval.WEEK,
    } as PublicAggregateRequestDTO, REQUEST);

    expect(answer.items).toEqual([]);
    expect(answer.metadata.coverage).toEqual([{
      platform: 'vmware',
      key: null,
      reason: 'no_metric',
      keys: ['md_capacity_used_proc'],
      available: ['cpu_costop_percent', 'cpu_utilization_percent', 'write_iops'],
      items_count: 2,
    }]);
    expect(mockGetMetrics).toHaveBeenCalledTimes(1);
  });

  it('a key one platform of a wider scope does have stays 200; the platform without it says so in coverage', async () => {
    mockGetMetricFindClass.mockImplementation(async (hwType: string, _subsystem: string, metric: string) =>
      (hwType === 'vmware' ? UNITS[metric] ?? {} : {}));
    const { service } = serviceWith();
    const answer = await service.aggregate(CALLER, {
      scope: { kind: 'vm', platforms: ['vmware', 'azure'] },
      metric: ['write_iops'],
      values: ExporterValuesEnum.avg,
      valuesInterval: ExporterValuesInterval.WEEK,
    } as PublicAggregateRequestDTO, REQUEST);

    expect(answer.items.map((row) => row.item_id)).toEqual(['vm-1', 'vm-2']);
    expect(answer.metadata.coverage).toEqual([
      { platform: 'vmware', key: 'write_iops', items_count: 2 },
      {
        platform: 'azure',
        key: null,
        reason: 'no_metric',
        keys: ['write_iops'],
        available: ['cpu_costop_percent', 'cpu_utilization_percent', 'write_iops'],
        items_count: 1,
      },
    ]);
  });

  // Guards a lookup that used to throw a TypeError (500) when a grain records no metrics at all; it now returns {}.
  it('the family path over a grain that records nothing is 200 + coverage, never a 500 out of the definition lookup', async () => {
    mockGetMetricFindClass.mockImplementation(async (hwType: string, _subsystem: string, metric: string) =>
      (hwType === 'vmware' ? {} : UNITS[metric] ?? {}));
    const { service } = serviceWith();
    const answer = await service.aggregate(CALLER, bodyOf(), REQUEST);

    expect(answer.metadata.coverage.find((row) => row.platform === 'vmware')).toEqual({
      platform: 'vmware',
      key: null,
      reason: 'unit',
      keys: ['cpu_utilization_percent'],
      items_count: 2,
    });
    expect(answer.items.map((row) => row.hw_type)).toEqual(['azure']);
  });

  it('a named key on a grain that records nothing is 200 + coverage, never a 500', async () => {
    mockGetMetricFindClass.mockImplementation(async () => ({}));
    mockGetMetrics.mockResolvedValue([]);
    const { service } = serviceWith();
    const answer = await service.aggregate(CALLER, {
      scope: { kind: 'vm', platforms: ['vmware'] },
      metric: ['write'],
      values: ExporterValuesEnum.avg,
      valuesInterval: ExporterValuesInterval.WEEK,
    } as PublicAggregateRequestDTO, REQUEST);

    expect(answer.items).toEqual([]);
    expect(answer.metadata.coverage).toEqual([
      { platform: 'vmware', key: null, reason: 'no_metric', keys: ['write'], available: [], items_count: 2 },
    ]);
  });

  it('a key the platform does have carries no available list', async () => {
    const { service } = serviceWith();
    const answer = await service.aggregate(CALLER, {
      scope: { kind: 'vm', platforms: ['vmware'] },
      metric: ['write_iops'],
      values: ExporterValuesEnum.avg,
      valuesInterval: ExporterValuesInterval.WEEK,
    } as PublicAggregateRequestDTO, REQUEST);

    expect(answer.metadata.coverage[0]).toEqual({ platform: 'vmware', key: 'write_iops', items_count: 2 });
    expect(mockGetMetrics).not.toHaveBeenCalled();
  });
});

// output_unit converts the answer when it's of the metric's own family, else refuses by name; absent, nothing changes.
describe('AggregateScopePublicService (output_unit)', () => {
  beforeEach(() => {
    MetricFamilies.useTable(TABLE);
    [mockRelationFind, mockCheckTechnology, mockFilterItems, mockGetSubsystems, mockGetHwTypes, mockGetItemsByData, mockTimeseries, mockGetMetricFindClass, mockGetMetrics]
      .forEach((mock) => mock.mockReset());
    mockGetSubsystems.mockResolvedValue(VM_SUBSYSTEMS);
    mockGetHwTypes.mockResolvedValue(VM_SUBSYSTEMS.map(({ hw_type, class: _class }) => ({ hw_type, class: _class })));
    mockCheckTechnology.mockResolvedValue(true);
    mockFilterItems.mockImplementation(async (_groups: number[], ids: string[]) => ids);
    mockGetMetricFindClass.mockImplementation(async (_hwType: string, _subsystem: string, metric: string) => UNITS[metric] ?? {});
    mockGetMetrics.mockResolvedValue(DEFINED_METRICS);
    exporterAnswers();
  });

  afterAll(() => MetricFamilies.useTable(null));

  function valuesAre(byItem: { [itemId: string]: number }): void {
    mockTimeseries.mockImplementation(async (exportRequest: { uuids: string[]; metric: string[] }) => ({
      items: Object.keys(byItem)
        .filter((itemId) => exportRequest.uuids.includes(itemId))
        .map((itemId) => ({ item_id: itemId, label: itemId === 'vm-1' ? 'db01' : 'web01', root_parent: { item_id: 'root', label: 'vmware-root' } })),
      metricsItems: Object.fromEntries(Object.entries(byItem)
        .map(([itemId, value]) => [itemId, { [exportRequest.metric[0]]: { '2026-09-12T00:00:00.000Z': value } }])),
      partialTable: { values: {}, headers: [] },
      filtered: false,
    }));
  }

  function throughputBody(extra: Partial<PublicAggregateRequestDTO> = {}): PublicAggregateRequestDTO {
    return {
      scope: { kind: 'vm', platforms: ['vmware'] },
      metric: ['port_throughput'],
      values: ExporterValuesEnum.avg,
      valuesInterval: ExporterValuesInterval.WEEK,
      ...extra,
    } as PublicAggregateRequestDTO;
  }

  it("the owner's number: 11611.58 Mb/s read in B/s is 1 451 447 500 B/s", async () => {
    valuesAre({ 'vm-1': 11_611_580_000 });
    const { service } = serviceWith();
    const answer = await service.aggregate(CALLER, throughputBody({ output_unit: 'B/s' }), REQUEST);

    expect(answer.items[0]).toEqual({
      item_id: 'vm-1', label: 'db01', hw_type: 'vmware', subsystem: 'vm',
      // fixture parent has no kind or platform, so no page
      root_parent: { item_id: 'root', label: 'vmware-root', hw_type: null, subsystem: null, ui_path: null },
      contributed_key: 'port_throughput', metric_label: 'Throughput',
      unit: 'bytes_per_second', unit_shortcut: 'B/s',
      value: 1_451_447_500, display: { value: 1_451_447_500, unit: 'B/s' },
      ui_path: '/virtualization/vmware/vm?item_id=vm-1',
    });
    expect(answer.metadata.output_unit).toBe('B/s');
    expect(answer.metadata.coverage).toEqual([{ platform: 'vmware', key: 'port_throughput', items_count: 2 }]);
  });

  it('bytes are read in GiB, the set with them; the product counts 1024 and a silent definition prints 1.5, not 2', async () => {
    valuesAre({ 'vm-1': 1_610_612_736, 'vm-2': 3_221_225_472 });
    const { service } = serviceWith();
    const answer = await service.aggregate(CALLER, throughputBody({
      metric: ['memory_used'],
      output_unit: 'GiB',
      set_aggregate: 'sum',
    }), REQUEST);

    expect(answer.items.map((row) => [row.label, row.value, row.unit, row.unit_shortcut]))
      .toEqual([['db01', 1.5, 'bytes', 'GiB'], ['web01', 3, 'bytes', 'GiB']]);
    // The definition names no precision, so the print takes the product's own digits for bytes (UnitUtil: 1).
    expect(answer.items[0].display).toEqual({ value: 1.5, unit: 'GiB' });
    expect(answer.set).toEqual({
      label: 'vm',
      value: 4.5,
      metric_label: 'Memory',
      display: { value: 4.5, unit: 'GiB' },
      unit: 'bytes',
      unit_shortcut: 'GiB',
      items_count: 2,
      items_dropped: { acl: 0, no_data: 0 },
    });
  });

  it('the wire value is never rounded: a definition that prints whole GiB still carries 1.5 and sums 4.5', async () => {
    // Rounding `value` to defaultPrecision would sum already-rounded rows; precision belongs to `display` alone.
    valuesAre({ 'vm-1': 1_610_612_736, 'vm-2': 3_221_225_472 });
    mockGetMetricFindClass.mockImplementation(async (_hwType: string, _subsystem: string, metric: string) =>
      (metric === 'memory_used' ? { ...UNITS[metric], defaultPrecision: 0 } : UNITS[metric] ?? {}));
    const { service } = serviceWith();
    const answer = await service.aggregate(CALLER, throughputBody({
      metric: ['memory_used'],
      output_unit: 'GiB',
      set_aggregate: 'sum',
    }), REQUEST);

    expect(answer.items.map((row) => row.value)).toEqual([1.5, 3]);
    expect(answer.items[0].display).toEqual({ value: 2, unit: 'GiB' });
    expect(answer.set.value).toBe(4.5);
    expect(answer.set.display).toEqual({ value: 5, unit: 'GiB' });
  });

  it('% is not W: the door refuses by name, keeps the key and answers in the unit it records', async () => {
    const { service } = serviceWith();
    const answer = await service.aggregate(CALLER, bodyOf({ output_unit: 'W' }), REQUEST);

    expect(answer.items.map((row) => [row.label, row.value, row.unit_shortcut]))
      .toEqual([['db01', 91, '%'], ['web01', 42, '%'], ['azure-vm', 77, '%']]);
    expect(answer.metadata.coverage).toEqual([
      {
        platform: 'vmware', key: 'cpu_utilization_percent', reason: 'unit', items_count: 2,
        message: 'cpu_utilization_percent is recorded in % (percent); W is power',
      },
      {
        platform: 'azure', key: 'cpu_util', reason: 'unit', items_count: 1,
        message: 'cpu_util is recorded in % (percent); W is power',
      },
      { platform: 'morpheus', key: null, reason: 'ambiguous', keys: ['cpu_system_percent', 'cpu_user_percent'], items_count: 1 },
      { platform: 'power', key: null, reason: 'unit', keys: ['cpu_physical_hz'], items_count: 1 },
    ]);
    expect(answer.metadata.output_unit).toBe('W');
  });

  it('no output_unit changes nothing: the same rows, the same display, no output_unit in the metadata', async () => {
    valuesAre({ 'vm-1': 11_611_580_000 });
    const { service } = serviceWith();
    const answer = await service.aggregate(CALLER, throughputBody(), REQUEST);

    expect(answer.items[0]).toEqual({
      item_id: 'vm-1', label: 'db01', hw_type: 'vmware', subsystem: 'vm',
      // fixture parent has no kind or platform, so no page
      root_parent: { item_id: 'root', label: 'vmware-root', hw_type: null, subsystem: null, ui_path: null },
      contributed_key: 'port_throughput', metric_label: 'Throughput',
      unit: 'bits_per_second', unit_shortcut: 'b/s',
      value: 11_611_580_000, display: { value: 11_611.58, unit: 'Mb/s' },
      ui_path: '/virtualization/vmware/vm?item_id=vm-1',
    });
    expect('output_unit' in answer.metadata).toBe(false);
  });

  it('the unit a metric already carries moves no number (the same measure, no prefix)', async () => {
    const { service } = serviceWith();
    const plain = await service.aggregate(CALLER, bodyOf(), REQUEST);
    const asked = await service.aggregate(CALLER, bodyOf({ output_unit: '%' }), REQUEST);

    expect(asked.items.map((row) => [row.label, row.value, row.unit, row.unit_shortcut]))
      .toEqual(plain.items.map((row) => [row.label, row.value, row.unit, row.unit_shortcut]));
    expect(asked.items[0].display).toEqual({ value: 91, unit: '%' });
    expect(asked.metadata.output_unit).toBe('%');
  });

  it('a word the product does not know is a 400, never a guessed unit', async () => {
    const { service } = serviceWith();
    expect(await statusOf(service.aggregate(CALLER, throughputBody({ output_unit: 'bananas' }), REQUEST))).toBe(HttpStatus.BAD_REQUEST);
    expect(mockTimeseries).not.toHaveBeenCalled();
  });
});

// metric_family scope keyed by NG's own unit metadata ('percent', not '%'); uses the real shipped families table.
describe('AggregateScopePublicService (family read with the unit key of NG metadata)', () => {
  const DEFINITIONS: { [key: string]: { unit: string; shortcut: string; label: string } } = {
    // vmware/vm and windows/vm define these two with the percent and cpu_percent metric types
    cpu_utilization_percent: { unit: metricTypes.percent.unit, shortcut: metricTypes.percent.shortcut, label: 'Usage' },
    cpu_usage_perc: { unit: metricTypes.cpu_percent.unit, shortcut: metricTypes.cpu_percent.shortcut, label: 'Usage' },
  };
  const SUBSYSTEMS = [
    { subsystem: 'vm', hw_type: 'vmware', class: 'virtualization' },
    { subsystem: 'vm', hw_type: 'windows', class: 'virtualization' },
  ];

  beforeEach(() => {
    MetricFamilies.useTable(null);
    [mockRelationFind, mockCheckTechnology, mockFilterItems, mockGetSubsystems, mockGetHwTypes, mockGetItemsByData, mockTimeseries, mockGetMetricFindClass, mockGetMetrics]
      .forEach((mock) => mock.mockReset());
    mockGetSubsystems.mockResolvedValue(SUBSYSTEMS);
    mockGetHwTypes.mockResolvedValue(SUBSYSTEMS.map(({ hw_type, class: _class }) => ({ hw_type, class: _class })));
    mockCheckTechnology.mockResolvedValue(true);
    mockFilterItems.mockImplementation(async (_groups: number[], ids: string[]) => ids);
    mockGetMetricFindClass.mockImplementation(async (_hwType: string, _subsystem: string, metric: string) => DEFINITIONS[metric] ?? {});
    mockGetMetrics.mockResolvedValue([]);
    exporterAnswers();
  });

  afterAll(() => MetricFamilies.useTable(null));

  it('the unit key a metric row carries is a unit the door knows, every one of them', () => {
    expect(MetricFamilies.unitOf('percent')).toBe(UNIT.percent);
    // an empty unit isn't a unit to read a family in; unitless measures are read by their key
    const unknown = Object.values(UNIT).filter((unit) => unit && MetricFamilies.unitOf(unit) !== unit);
    expect(unknown).toEqual([]);
  });

  it('the shipped table reads cpu_utilization in percent with each platform its own key', async () => {
    await expect(MetricFamilies.metricFor('vmware', 'vm', 'cpu_utilization', 'percent'))
      .resolves.toMatchObject({ key: 'cpu_utilization_percent', unit: UNIT.percent });
    await expect(MetricFamilies.metricFor('windows', 'vm', 'cpu_utilization', 'percent'))
      .resolves.toMatchObject({ key: 'cpu_usage_perc', unit: UNIT.percent });
  });

  it('the body the agent sends is read with the key of each platform, and coverage says which one', async () => {
    const { service } = serviceWith();
    const answer = await service.aggregate(CALLER, {
      scope: { class: 'virtualization', kind: 'vm', platforms: ['vmware', 'windows'] },
      metric_family: 'cpu_utilization',
      unit: 'percent',
      values: ExporterValuesEnum.avg,
      valuesInterval: ExporterValuesInterval.WEEK,
    } as PublicAggregateRequestDTO, REQUEST);

    expect(answer.metadata.coverage).toEqual([
      { platform: 'vmware', key: 'cpu_utilization_percent', items_count: 2 },
      { platform: 'windows', key: 'cpu_usage_perc', items_count: 0 },
    ]);
    expect(answer.items.map((row) => [row.label, row.contributed_key, row.unit])).toEqual([
      ['db01', 'cpu_utilization_percent', 'percent'],
      ['web01', 'cpu_utilization_percent', 'percent'],
    ]);
  });
});

// root_parent comes from NG's own root parent
describe('AggregateScopePublicService (the root parent as one object)', () => {
  const VCENTER = { item_id: 'vc-1', label: 'vcenter-a', hw_type: 'vmware', subsystem: 'vcenter' };
  const VCENTER_PAGE = '/virtualization/vmware/vcenter?item_id=vc-1';
  const FLAT = ['parent', 'parent_id', 'parent_subsystem', 'parent_hw_type', 'parent_ui_path'];
  const VMWARE_ONLY = { class: 'virtualization', kind: 'vm', platforms: ['vmware'] };

  beforeEach(() => {
    MetricFamilies.useTable(TABLE);
    [mockRelationFind, mockCheckTechnology, mockFilterItems, mockGetSubsystems, mockGetHwTypes, mockGetItemsByData, mockTimeseries, mockGetMetricFindClass, mockGetMetrics]
      .forEach((mock) => mock.mockReset());
    mockGetSubsystems.mockResolvedValue(VM_SUBSYSTEMS);
    mockGetHwTypes.mockResolvedValue(VM_SUBSYSTEMS.map(({ hw_type, class: _class }) => ({ hw_type, class: _class })));
    mockCheckTechnology.mockResolvedValue(true);
    mockFilterItems.mockImplementation(async (_groups: number[], ids: string[]) => ids);
    mockGetMetricFindClass.mockImplementation(async (_hwType: string, _subsystem: string, metric: string) => UNITS[metric] ?? {});
    mockGetMetrics.mockResolvedValue(DEFINED_METRICS);
    // what Exporter.timeseries hands over: the item with the root parent addRootParent found, or none
    mockTimeseries.mockImplementation(async (exportRequest: { uuids: string[]; metric: string[] }) => ({
      items: [
        { item_id: 'vm-1', label: 'db01', root_parent: VCENTER },
        { item_id: 'vm-2', label: 'web01' },
      ].filter((item) => exportRequest.uuids.includes(item.item_id)),
      metricsItems: {
        'vm-1': { [exportRequest.metric[0]]: { '2026-09-12T00:00:00.000Z': 91 } },
        'vm-2': { [exportRequest.metric[0]]: { '2026-09-12T00:00:00.000Z': 42 } },
      },
      partialTable: { values: {}, headers: [] },
      filtered: false,
    }));
  });

  afterAll(() => MetricFamilies.useTable(null));

  it('a row names its root parent by id, name, subsystem and platform in root_parent; no root parent is null; no flat parent fields', async () => {
    const { service } = serviceWith();
    const answer = await service.aggregate(CALLER, bodyOf({ scope: VMWARE_ONLY }), REQUEST);

    expect(answer.items.map((row) => [row.item_id, row.root_parent])).toEqual([
      ['vm-1', { ...VCENTER, ui_path: VCENTER_PAGE }],
      ['vm-2', null],
    ]);
    for (const row of answer.items) {
      expect(FLAT.filter((key) => key in row)).toEqual([]);
    }
  });

  it('the row keeps its fields in their order: identity, root_parent, the measure, then its page', async () => {
    const { service } = serviceWith();
    const answer = await service.aggregate(CALLER, bodyOf({ scope: VMWARE_ONLY }), REQUEST);

    expect(Object.entries(answer.items[0])).toEqual(Object.entries({
      item_id: 'vm-1', label: 'db01', hw_type: 'vmware', subsystem: 'vm', root_parent: { ...VCENTER, ui_path: VCENTER_PAGE },
      metric_family: 'cpu_utilization', contributed_key: 'cpu_utilization_percent',
      unit: 'percent', unit_shortcut: '%', value: 91, metric_label: 'CPU', display: { value: 91, unit: '%' },
      ui_path: '/virtualization/vmware/vm?item_id=vm-1',
    }));
  });

  it("each row ends with its object's page and its root parent carries its own, both read once for the answer", async () => {
    const { service } = serviceWith();
    const answer = await service.aggregate(CALLER, bodyOf({ scope: VMWARE_ONLY }), REQUEST);

    expect(answer.items.map((row) => [row.item_id, row.ui_path, row.root_parent?.ui_path ?? null])).toEqual([
      ['vm-1', '/virtualization/vmware/vm?item_id=vm-1', VCENTER_PAGE],
      // no root parent: no parent page
      ['vm-2', '/virtualization/vmware/vm?item_id=vm-2', null],
    ]);
    expect(mockDisplayFor).toHaveBeenCalledTimes(1);
    const read = mockDisplayFor.mock.calls[0][0] as (Keys | null)[];
    expect(read).toContainEqual(expect.objectContaining({ item_id: 'vc-1', hw_type: 'vmware', subsystem: 'vcenter' }));
  });

  it('the pages are read for the rows the ranking returns, and two windows keep them on each paired row', async () => {
    const { service } = serviceWith();
    const ranked = await service.aggregate(CALLER, bodyOf({ scope: VMWARE_ONLY, ordering: { direction: 'asc', limit: 1 } }), REQUEST);
    expect(ranked.items.map((row) => [row.item_id, row.ui_path, row.root_parent])).toEqual([['vm-2', '/virtualization/vmware/vm?item_id=vm-2', null]]);
    expect((mockDisplayFor.mock.calls[0][0] as (Keys | null)[]).filter((keys): keys is Keys => !!keys).map((keys) => keys.item_id)).toEqual(['vm-2']);

    const paired = await service.aggregate(CALLER, bodyOf({
      scope: VMWARE_ONLY, valuesInterval: undefined, windows: [{ last_days: 7 }, { previous_days: 7 }],
    }), REQUEST);
    expect(paired.items.map((row) => [row.item_id, row.ui_path, row.root_parent?.ui_path ?? null, row.values])).toEqual([
      ['vm-1', '/virtualization/vmware/vm?item_id=vm-1', VCENTER_PAGE, [91, 91]],
      ['vm-2', '/virtualization/vmware/vm?item_id=vm-2', null, [42, 42]],
    ]);
  });

  it('two windows keep the root parent on each paired row', async () => {
    const { service } = serviceWith();
    const answer = await service.aggregate(CALLER, bodyOf({
      scope: VMWARE_ONLY, valuesInterval: undefined, windows: [{ last_days: 7 }, { previous_days: 7 }],
    }), REQUEST);

    expect(answer.items.map((row) => [row.item_id, row.root_parent?.item_id ?? null, row.root_parent?.subsystem ?? null, row.root_parent?.hw_type ?? null, row.values])).toEqual([
      ['vm-1', 'vc-1', 'vcenter', 'vmware', [91, 91]],
      ['vm-2', null, null, null, [42, 42]],
    ]);
  });

  it('a parent the caller may not see is not sent', async () => {
    mockFilterItems.mockImplementation(async (_groups: number[], ids: string[]) => ids.filter((id) => id !== 'vc-1'));
    const { service } = serviceWith();
    const answer = await service.aggregate(CALLER, bodyOf({ scope: VMWARE_ONLY }), REQUEST);

    expect(answer.items[0]).toMatchObject({ item_id: 'vm-1', root_parent: null });
    expect(mockFilterItems).toHaveBeenCalledWith(CALLER.group_ids, ['vc-1']);
  });
});

// The threshold tests one statistic of each item over the window; the exporter judges, this door sums what it judged.
describe('AggregateScopePublicService (a filter by the window statistic)', () => {
  /** The exporter as it filters by a statistic: an item without a value is judged by no side. */
  function judgingExporter(missing: string[] = [], resolution: { [hwType: string]: number } = {}): void {
    mockTimeseries.mockImplementation(async (exportRequest: { uuids: string[]; metric: string[]; metricFilter?: { operator: string; value: number; statistic?: string } }) => {
      const rows = Object.entries(ITEMS)
        .flatMap(([hwType, items]) => items.map((item) => ({ ...item, hw_type: hwType })))
        .filter((item) => exportRequest.uuids.includes(item.item_id) && !missing.includes(item.item_id));
      const filter = exportRequest.metricFilter;
      const passed = rows.filter((item) => !filter || (filter.operator === 'gt' ? item.value > filter.value : item.value < filter.value));
      return {
        items: passed.map((item) => ({ item_id: item.item_id, label: item.label, root_parent: null })),
        metricsItems: Object.fromEntries(passed.map((item) => [item.item_id, { [exportRequest.metric[0]]: { '2026-09-12T00:00:00.000Z': item.value } }])),
        partialTable: { values: {}, headers: [] },
        filtered: !!filter,
        ...(filter?.statistic ? {
          judged: { evaluated: rows.length, passed: passed.length, no_data: 0, resolution_minutes: resolution[rows[0]?.hw_type] ?? 5 },
        } : {}),
      };
    });
  }

  beforeEach(() => {
    MetricFamilies.useTable(TABLE);
    [mockRelationFind, mockCheckTechnology, mockFilterItems, mockGetSubsystems, mockGetHwTypes, mockGetItemsByData, mockTimeseries, mockGetMetricFindClass, mockGetMetrics]
      .forEach((mock) => mock.mockReset());
    mockGetSubsystems.mockResolvedValue(VM_SUBSYSTEMS);
    mockGetHwTypes.mockResolvedValue(VM_SUBSYSTEMS.map(({ hw_type, class: _class }) => ({ hw_type, class: _class })));
    mockCheckTechnology.mockResolvedValue(true);
    mockFilterItems.mockImplementation(async (_groups: number[], ids: string[]) => ids);
    mockGetMetricFindClass.mockImplementation(async (_hwType: string, _subsystem: string, metric: string) => UNITS[metric] ?? {});
    mockGetMetrics.mockResolvedValue(DEFINED_METRICS);
  });

  afterAll(() => MetricFamilies.useTable(null));

  it('the statistic reaches the exporter in place of any, for a family and for a named key', async () => {
    judgingExporter();
    const { service } = serviceWith();
    await service.aggregate(CALLER, bodyOf({ scope: { kind: 'vm', platforms: ['vmware'] }, metricFilter: { operator: 'gt', value: 25, statistic: 'avg' } as never }), REQUEST);
    expect(mockTimeseries.mock.calls[0][0].metricFilter).toEqual({ metric: 'cpu_utilization_percent', operator: 'gt', value: 25, statistic: 'avg' });

    mockTimeseries.mockClear();
    await service.aggregate(CALLER, bodyOf({
      scope: { kind: 'vm', platforms: ['azure'] }, metric_family: undefined, unit: undefined, metric: ['cpu_util'],
      metricFilter: { operator: 'lt', value: 5, statistic: 'min' } as never,
    }), REQUEST);
    expect(mockTimeseries.mock.calls[0][0].metricFilter).toEqual({ operator: 'lt', value: 5, statistic: 'min' });
  });

  it('counterexample: without a statistic the old any keeps its default for the clients that send it', async () => {
    judgingExporter();
    const { service } = serviceWith();
    const answer = await service.aggregate(CALLER, bodyOf({ scope: { kind: 'vm', platforms: ['vmware'] }, metricFilter: { operator: 'gt', value: 80 } as never }), REQUEST);
    expect(mockTimeseries.mock.calls[0][0].metricFilter).toEqual({ metric: 'cpu_utilization_percent', operator: 'gt', value: 80, any: false });
    expect(answer.metadata.filter).toBeUndefined();
  });

  it('metadata.filter sums what each platform judged; the points are the coarsest any platform was read at', async () => {
    judgingExporter([], { vmware: 1, azure: 5 });
    const { service } = serviceWith();
    const answer = await service.aggregate(CALLER, bodyOf({ metricFilter: { operator: 'gt', value: 80, unit: '%', statistic: 'max' } as never }), REQUEST);
    expect(answer.items.map((row) => row.item_id)).toEqual(['vm-1']);
    expect(answer.metadata.filter).toEqual({
      statistic: 'max', operator: 'gt', value: 80, unit: '%', evaluated: 3, passed: 1, no_data: 0, resolution_minutes: 5,
    });
    // the platforms read none of the family's measure are not judged: coverage says why
    expect(answer.metadata.coverage.filter((row) => row.reason).map((row) => row.platform)).toEqual(['morpheus', 'power']);
  });

  it('an addressed item the read did not reach has no value: never passed, never failed', async () => {
    judgingExporter(['vm-2']);
    const { service } = serviceWith();
    const answer = await service.aggregate(CALLER, bodyOf({ scope: { kind: 'vm', platforms: ['vmware', 'azure'] }, metricFilter: { operator: 'gt', value: 50, statistic: 'avg' } as never }), REQUEST);
    expect(answer.items.map((row) => row.item_id).sort()).toEqual(['az-1', 'vm-1']);
    expect(answer.metadata.filter).toMatchObject({ evaluated: 2, passed: 2, no_data: 1 });
  });

  it('ranks and counts only what passed', async () => {
    judgingExporter();
    const { service } = serviceWith();
    const answer = await service.aggregate(CALLER, bodyOf({
      metricFilter: { operator: 'gt', value: 50, statistic: 'avg' } as never, ordering: { direction: 'asc', limit: 5 },
    }), REQUEST);
    expect(answer.items.map((row) => row.item_id)).toEqual(['az-1', 'vm-1']);
    expect(answer.metadata.total).toBe(2);
  });

  it('a statistic with two windows is 400: it tests one window', async () => {
    judgingExporter();
    const { service } = serviceWith();
    const body = bodyOf({
      valuesInterval: undefined, windows: [{ last_days: 7 }, { previous_days: 7 }],
      metricFilter: { operator: 'gt', value: 50, statistic: 'avg' } as never,
    });
    expect(await statusOf(service.aggregate(CALLER, body, REQUEST))).toBe(HttpStatus.BAD_REQUEST);
    expect(mockTimeseries).not.toHaveBeenCalled();
  });
});
