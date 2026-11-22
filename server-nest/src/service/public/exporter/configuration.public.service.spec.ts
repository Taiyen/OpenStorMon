jest.mock('../../../config/dataSource', () => ({
  getDataSource: () => ({ getRepository: () => ({ findBy: mockFindBy }) }),
}));
jest.mock('../../../entity/itemProperty.entity', () => ({ ItemProperty: class ItemProperty {} }));
jest.mock('../../metrics/MetricsWrapper', () => ({
  MetricsWrapper: { getConfigurationFindClass: (...args: unknown[]) => mockGetConfigurationFindClass(...args) },
}));
jest.mock('../common/public-item.resolver', () => ({ PublicItemResolver: class PublicItemResolver {} }));
jest.mock('../architecture/object-display.public', () => ({
  PublicObjectDisplay: { for: (...args: unknown[]) => mockDisplayFor(...args) },
}));
jest.mock('../../acl/ACLCheck', () => ({ ACLCheck: { filterItems: (...args: unknown[]) => mockFilterItems(...args) } }));
jest.mock('./ui-visible-properties', () => {
  const actual = jest.requireActual('./ui-visible-properties');
  return { ...actual, resolveUiVisibleKeys: (...args: unknown[]) => mockResolveUiVisibleKeys(...args) };
});

import { HttpStatus } from '@nestjs/common';
import type { Item } from '@dto/architecture.dto';
import type { PublicConfigurationRequestDTO } from './exporter.public.dto';
import { XormonException } from '../../../exception/xormon.exception';
import { PropertyConditionFilter } from '../common/property-filter';
import { ConfigurationPublicService } from './configuration.public.service';

const mockFindBy = jest.fn();
const mockGetConfigurationFindClass = jest.fn();
const mockResolveUiVisibleKeys = jest.fn();
const mockFilterItems = jest.fn();
const mockDisplayFor = jest.fn();

type Keys = { item_id?: string; hw_type?: string; subsystem?: string };
/** NG's UI page as the fake display reads it: none for a tape library, none for keys without a kind or platform. */
function pageOf(keys: Keys): string | null {
  return keys.item_id && keys.hw_type && keys.subsystem && keys.hw_type !== 'ibmts4500'
    ? `/class/${keys.hw_type}/${keys.subsystem}?item_id=${keys.item_id}`
    : null;
}

beforeEach(() => {
  mockDisplayFor.mockReset();
  mockDisplayFor.mockImplementation(async () => ({ displayOf: (keys: Keys) => ({ ui_path: pageOf(keys) }) }));
});

const ESXI_DICTIONARY = {
  hw_numCpuCores: { label: 'Cores' },
  host_memorySize_gb: { label: 'Memory', unit: 'bytes', defaultPrefix: 'Gi', decimal: 0 },
  sw_fullName: { label: 'Version' },
};
const HOST_17: Item = { item_id: 'host-17', label: '10.22.111.17', hw_type: 'vmware', subsystem: 'esxi', root_parent: { item_id: 'vc', label: 'Merit_OL' } };
const HOST_13: Item = { item_id: 'host-13', label: '10.22.111.13', hw_type: 'vmware', subsystem: 'esxi', root_parent: { item_id: 'vc', label: 'Merit_OL' } };
const PROPERTIES = [
  { item_id: 'host-17', property_name: 'hw_numCpuCores', property_value: '32' },
  { item_id: 'host-17', property_name: 'host_memorySize_gb', property_value: '549648439705.6' },
  { item_id: 'host-17', property_name: 'sw_fullName', property_value: 'VMware ESXi 7.0.0 build-15843807' },
  { item_id: 'host-13', property_name: 'hw_numCpuCores', property_value: '8' },
  { item_id: 'host-13', property_name: 'host_memorySize_gb', property_value: '137438953472' },
];
const CALLER = { user_id: 1, group_ids: [5] };

function serviceWith(resolver: Partial<Record<'requireVisibleByIds' | 'resolveNames' | 'itemsOfSubject' | 'validateSubject', jest.Mock>> = {}) {
  const fake = {
    requireVisibleByIds: jest.fn(async () => []),
    resolveNames: jest.fn(async () => []),
    itemsOfSubject: jest.fn(async () => []),
    validateSubject: jest.fn(async (subject) => subject),
    ...resolver,
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { service: new ConfigurationPublicService(fake as any, new PropertyConditionFilter()), fake };
}

async function statusOf(promise: Promise<unknown>): Promise<number> {
  const error = await promise.then(() => null, (e) => e);
  expect(error).toBeInstanceOf(XormonException);
  return (error as XormonException).getStatus();
}

describe('ConfigurationPublicService', () => {
  beforeEach(() => {
    mockFindBy.mockReset();
    mockFindBy.mockImplementation(async (where: { item_id: { value: string[] }; property_name?: { value: string[] } }) =>
      PROPERTIES.filter((row) => where.item_id.value.includes(row.item_id) && (!where.property_name || where.property_name.value.includes(row.property_name))),
    );
    mockGetConfigurationFindClass.mockReset();
    mockGetConfigurationFindClass.mockResolvedValue(ESXI_DICTIONARY);
    mockResolveUiVisibleKeys.mockReset();
    mockResolveUiVisibleKeys.mockResolvedValue(null);
    mockFilterItems.mockReset();
    mockFilterItems.mockImplementation(async (_groups: number[], ids: string[]) => ids);
  });

  it('mode: a legacy body stays legacy; any new field or typed: true is typed', () => {
    expect(ConfigurationPublicService.isTypedRequest({ uuids: ['host-17'], properties: ['hw_numCpuCores'] })).toBe(false);
    expect(ConfigurationPublicService.isTypedRequest({ uuids: ['host-17'] })).toBe(false);
    expect(ConfigurationPublicService.isTypedRequest({ uuids: ['host-17'], typed: true })).toBe(true);
    expect(ConfigurationPublicService.isTypedRequest({ uuids: ['host-17'], uiVisible: true })).toBe(true);
    expect(ConfigurationPublicService.isTypedRequest({ uuids: ['host-17'], view: 'ui' })).toBe(true);
    expect(ConfigurationPublicService.isTypedRequest({ names: ['10.22.111.17'] })).toBe(true);
    expect(ConfigurationPublicService.isTypedRequest({ uuids: ['host-17'], properties: '*' })).toBe(true);
    expect(ConfigurationPublicService.isTypedRequest({ subject: { hw_type: 'vmware', subsystem: 'esxi' } })).toBe(true);
    expect(ConfigurationPublicService.isTypedRequest({ uuids: ['host-17'], conditions: [{ key: 'hw_numCpuCores', op: 'gt', value: 8 }] })).toBe(true);
  });

  it('canonical: names + one property → one typed row with the inferred number and unit null', async () => {
    const { service, fake } = serviceWith({ resolveNames: jest.fn(async () => [HOST_17]) });
    const body: PublicConfigurationRequestDTO = { names: ['10.22.111.17'], properties: ['hw_numCpuCores'] };

    const items = await service.resolveItems(CALLER, body);
    expect(fake.resolveNames).toHaveBeenCalledWith(CALLER, ['10.22.111.17'], undefined);

    expect(await service.typedRows(items, body)).toEqual([{
      item_id: 'host-17',
      label: '10.22.111.17',
      hw_type: 'vmware',
      subsystem: 'esxi',
      // fixture parent has no subsystem or platform, so no page
      root_parent: { item_id: 'vc', label: 'Merit_OL', hw_type: null, subsystem: null, ui_path: null },
      configuration: { hw_numCpuCores: { raw: '32', value: 32, unit: null, type: 'number', label: 'Cores' } },
      ui_path: '/class/vmware/esxi?item_id=host-17',
    }]);
    expect(mockFindBy.mock.calls[0][0].property_name.value).toEqual(['hw_numCpuCores']);
  });

  it('card: properties "*" loads every property; unit and display only where the dictionary has them', async () => {
    const { service } = serviceWith();
    const rows = await service.typedRows([HOST_17], { uuids: ['host-17'], properties: '*' });
    expect(mockFindBy.mock.calls[0][0].property_name).toBeUndefined();
    expect(Object.keys(rows[0].configuration).sort()).toEqual(['host_memorySize_gb', 'hw_numCpuCores', 'sw_fullName']);
    expect(rows[0].configuration.host_memorySize_gb).toEqual({
      raw: '549648439705.6', value: 549648439705.6, unit: 'bytes', type: 'number', label: 'Memory', display: { value: 512, unit: 'GiB' },
    });
    expect(rows[0].configuration.sw_fullName).toEqual({ raw: 'VMware ESXi 7.0.0 build-15843807', value: 'VMware ESXi 7.0.0 build-15843807', unit: null, type: 'string', label: 'Version' });
  });

  it('conditions: bare-number gt keeps only matching hosts; a condition key outside properties is still loaded and not rendered', async () => {
    const { service } = serviceWith();
    const body: PublicConfigurationRequestDTO = {
      subject: { hw_type: 'vmware', subsystem: 'esxi' },
      properties: ['sw_fullName'],
      conditions: [{ axis: 'property', key: 'hw_numCpuCores', op: 'gt', value: 8 }],
    };
    const rows = await service.typedRows([HOST_13, HOST_17], body);
    expect(rows.map((row) => row.item_id)).toEqual(['host-17']);
    expect(Object.keys(rows[0].configuration)).toEqual(['sw_fullName']);
    expect(mockFindBy.mock.calls[0][0].property_name.value.sort()).toEqual(['hw_numCpuCores', 'sw_fullName']);
  });

  it('conditions with a dictionary unit: 256 GB is coerced to bytes with base 1024; a wrong unit is 400 with property and reason', async () => {
    const { service } = serviceWith();
    const rows = await service.typedRows([HOST_13, HOST_17], {
      uuids: ['host-13', 'host-17'], properties: ['host_memorySize_gb'],
      conditions: [{ key: 'host_memorySize_gb', op: 'gt', value: 256, unit: 'GB' }],
    });
    expect(rows.map((row) => row.item_id)).toEqual(['host-17']);

    const error = await service.typedRows([HOST_17], {
      uuids: ['host-17'], conditions: [{ key: 'host_memorySize_gb', op: 'gt', value: 1, unit: 'MHz' }],
    }).then(() => null, (e) => e);
    expect(error).toBeInstanceOf(XormonException);
    expect(error.getStatus()).toBe(HttpStatus.BAD_REQUEST);
    expect(error.getResponse().data).toEqual({ property: 'host_memorySize_gb', reason: "unit 'MHz' does not match dictionary unit 'bytes'" });
  });

  it('nothing matches → []; unknown condition key → 400; measure axis → 400 pointing at timeseries/aggregate', async () => {
    const { service } = serviceWith();
    expect(await service.typedRows([HOST_13, HOST_17], { uuids: ['x'], conditions: [{ key: 'hw_numCpuCores', op: 'gt', value: 64 }] })).toEqual([]);
    expect(await statusOf(service.typedRows([HOST_17], { uuids: ['x'], conditions: [{ key: 'no_such_key', op: 'eq', value: 1 }] }))).toBe(HttpStatus.BAD_REQUEST);

    const measure = await service.resolveItems(CALLER, { uuids: ['host-17'], conditions: [{ axis: 'measure' as 'property', key: 'cpu', op: 'gt', value: 1 }] }).then(() => null, (e) => e);
    expect(measure.getStatus()).toBe(HttpStatus.BAD_REQUEST);
    expect(measure.getResponse().message).toContain('timeseries/aggregate');
  });

  it('addressing: uuids, names and subject are combined, de-duplicated and sorted like the UI; subject is validated first', async () => {
    const { service, fake } = serviceWith({
      requireVisibleByIds: jest.fn(async () => [HOST_17]),
      resolveNames: jest.fn(async () => [HOST_13]),
      itemsOfSubject: jest.fn(async () => [HOST_17, HOST_13]),
      validateSubject: jest.fn(async () => ({ hw_type: 'vmware', subsystem: 'esxi' })),
    });

    const both = await service.resolveItems(CALLER, { uuids: ['host-17'], names: ['10.22.111.13'], subject: { hw_type: 'VMware', subsystem: 'esxi' } });
    expect(both.map((item) => item.item_id)).toEqual(['host-13', 'host-17']);
    expect(fake.validateSubject).toHaveBeenCalledWith({ hw_type: 'VMware', subsystem: 'esxi' });
    expect(fake.resolveNames).toHaveBeenCalledWith(CALLER, ['10.22.111.13'], { hw_type: 'vmware', subsystem: 'esxi' });
    expect(fake.itemsOfSubject).not.toHaveBeenCalled();

    const kind = await service.resolveItems(CALLER, { subject: { hw_type: 'vmware', subsystem: 'esxi' } });
    expect(kind.map((item) => item.item_id)).toEqual(['host-13', 'host-17']);

    expect(await statusOf(service.resolveItems(CALLER, { properties: '*' }))).toBe(HttpStatus.BAD_REQUEST);
    const plain = serviceWith().service; // validateSubject returns the subject as given
    expect(await statusOf(plain.resolveItems(CALLER, { subject: { class: 'virtualization' } }))).toBe(HttpStatus.BAD_REQUEST);
  });

  it('ui view: full card keeps NG-visible keys; without the flag the store stays whole; a spoken column wins', async () => {
    const { service } = serviceWith();
    const library: Item = { item_id: 'lib-1', label: 'SIM - ibmts4500', hw_type: 'ibmts4500', subsystem: 'device', root_parent: null };
    mockFindBy.mockImplementation(async () => [
      { item_id: 'lib-1', property_name: 'model', property_value: 'TS4500' },
      { item_id: 'lib-1', property_name: 'street', property_value: 'Example Street' },
      { item_id: 'lib-1', property_name: 'city', property_value: 'Prague' },
    ]);
    mockGetConfigurationFindClass.mockResolvedValue({ model: { label: 'Model' }, street: { label: 'Street' }, city: { label: 'City' } });

    const warehouse = await service.typedRows([library], { uuids: ['lib-1'], typed: true });
    expect(Object.keys(warehouse[0].configuration).sort()).toEqual(['city', 'model', 'street']);

    mockResolveUiVisibleKeys.mockResolvedValue(new Set(['model']));
    const card = await service.typedRows([library], { uuids: ['lib-1'], typed: true, uiVisible: true });
    expect(Object.keys(card[0].configuration)).toEqual(['model']);
    expect(card[0].label).toBe('SIM - ibmts4500');

    const asked = await service.typedRows([library], { uuids: ['lib-1'], typed: true, uiVisible: true, properties: ['street'] });
    expect(Object.keys(asked[0].configuration)).toEqual(['street']);
  });

  it('law 3.12 gate: a hidden item never reaches the rows — the resolver decides 403 for uuids and 404 for names', async () => {
    const { service } = serviceWith({
      requireVisibleByIds: jest.fn(async () => { throw new XormonException('Item not visible', HttpStatus.FORBIDDEN); }),
      resolveNames: jest.fn(async () => { throw new XormonException("Item 'hidden' not found", HttpStatus.NOT_FOUND); }),
    });
    expect(await statusOf(service.resolveItems(CALLER, { uuids: ['host-hidden'], typed: true }))).toBe(HttpStatus.FORBIDDEN);
    expect(await statusOf(service.resolveItems(CALLER, { names: ['hidden'] }))).toBe(HttpStatus.NOT_FOUND);
  });
});

// root_parent comes from NG's own root parent
describe('ConfigurationPublicService (the root parent as one object)', () => {
  const FLAT = ['parent', 'parent_id', 'parent_subsystem', 'parent_hw_type', 'parent_ui_path'];
  const HOST_21: Item = {
    item_id: 'host-21', label: '10.22.111.21', hw_type: 'vmware', subsystem: 'esxi',
    root_parent: { item_id: 'vc-1', label: 'Merit_OL', subsystem: 'vcenter', hw_type: 'vmware' },
  };
  const LIBRARY: Item = { item_id: 'lib-1', label: 'SIM - ibmts4500', hw_type: 'ibmts4500', subsystem: 'device', root_parent: null };
  const DEVICE: Item = { item_id: 'dev-1', label: 'array-1', hw_type: 'vspg', subsystem: 'device' };
  const VCENTER_PAGE = '/class/vmware/vcenter?item_id=vc-1';

  beforeEach(() => {
    mockFindBy.mockReset();
    mockFindBy.mockImplementation(async () => [{ item_id: 'host-21', property_name: 'hw_numCpuCores', property_value: '16' }]);
    mockGetConfigurationFindClass.mockReset();
    mockGetConfigurationFindClass.mockResolvedValue(ESXI_DICTIONARY);
    mockResolveUiVisibleKeys.mockReset();
    mockResolveUiVisibleKeys.mockResolvedValue(null);
    mockFilterItems.mockReset();
    mockFilterItems.mockImplementation(async (_groups: number[], ids: string[]) => ids);
  });

  it('a row names its root parent by id, name, subsystem and platform in root_parent; no root parent is null; no flat parent fields', async () => {
    const { service } = serviceWith();
    const rows = await service.typedRows([HOST_21, LIBRARY, DEVICE], { uuids: ['host-21', 'lib-1', 'dev-1'], typed: true });

    expect(rows.map((row) => [row.item_id, row.root_parent])).toEqual([
      ['host-21', { item_id: 'vc-1', label: 'Merit_OL', hw_type: 'vmware', subsystem: 'vcenter', ui_path: VCENTER_PAGE }],
      ['lib-1', null],
      ['dev-1', null],
    ]);
    for (const row of rows) {
      expect(FLAT.filter((key) => key in row)).toEqual([]);
    }
  });

  it('the row keeps its fields in their order: identity, root_parent, configuration, then its page', async () => {
    const { service } = serviceWith();
    const [row] = await service.typedRows([HOST_21], { uuids: ['host-21'], properties: ['hw_numCpuCores'] });

    expect(Object.entries(row)).toEqual(Object.entries({
      item_id: 'host-21', label: '10.22.111.21', hw_type: 'vmware', subsystem: 'esxi',
      root_parent: { item_id: 'vc-1', label: 'Merit_OL', hw_type: 'vmware', subsystem: 'vcenter', ui_path: VCENTER_PAGE },
      configuration: { hw_numCpuCores: { raw: '16', value: 16, unit: null, type: 'number', label: 'Cores' } },
      ui_path: '/class/vmware/esxi?item_id=host-21',
    }));
  });

  it("each row ends with its object's page and its root parent carries its own, both read once for the answer", async () => {
    const { service } = serviceWith();
    const rows = await service.typedRows([HOST_21, LIBRARY, DEVICE], { uuids: ['host-21', 'lib-1', 'dev-1'], typed: true });

    expect(rows.map((row) => [row.item_id, row.ui_path, row.root_parent?.ui_path ?? null])).toEqual([
      ['host-21', '/class/vmware/esxi?item_id=host-21', VCENTER_PAGE],
      // NG has no page for the library, and neither row has a root parent
      ['lib-1', null, null],
      ['dev-1', '/class/vspg/device?item_id=dev-1', null],
    ]);
    expect(mockDisplayFor).toHaveBeenCalledTimes(1);
    expect(mockDisplayFor.mock.calls[0][0]).toContainEqual(expect.objectContaining({ item_id: 'vc-1', hw_type: 'vmware', subsystem: 'vcenter' }));
  });

  it('a root parent the caller may not see is null; one it may see is kept', async () => {
    mockFilterItems.mockImplementation(async (_groups: number[], ids: string[]) => ids.filter((id) => id !== 'vc-1'));
    const { service } = serviceWith();
    const [row] = await service.typedRows([HOST_21], { uuids: ['host-21'], typed: true }, CALLER);

    expect(row.root_parent).toBeNull();
    expect(mockFilterItems).toHaveBeenCalledWith(CALLER.group_ids, ['vc-1']);

    mockFilterItems.mockImplementation(async (_groups: number[], ids: string[]) => ids);
    const [shown] = await service.typedRows([HOST_21], { uuids: ['host-21'], typed: true }, CALLER);
    expect(shown.root_parent).toEqual({ item_id: 'vc-1', label: 'Merit_OL', hw_type: 'vmware', subsystem: 'vcenter', ui_path: VCENTER_PAGE });
  });

  it('rows without a root parent ask the ACL nothing more', async () => {
    const { service } = serviceWith();
    await service.typedRows([LIBRARY, DEVICE], { uuids: ['lib-1', 'dev-1'], typed: true }, CALLER);
    expect(mockFilterItems).not.toHaveBeenCalled();
  });
});
