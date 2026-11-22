jest.mock('../common/public-item.resolver', () => ({
  PublicItemResolver: class PublicItemResolver {},
}));
jest.mock('../../architecture/architecture.service', () => ({
  ArchitectureService: class ArchitectureService {},
}));
jest.mock('../../acl/ACLCheck', () => ({
  ACLCheck: { filterItems: (...args: unknown[]) => mockFilterItems(...args) },
}));
jest.mock('../../../config/dataSource', () => ({
  getDataSource: () => ({ getRepository: () => ({ findBy: mockFindBy, findOneBy: jest.fn() }) }),
}));
jest.mock('../../../entity/itemProperty.entity', () => ({ ItemProperty: class ItemProperty {} }));
jest.mock('../../metrics/MetricsWrapper', () => ({
  MetricsWrapper: { getConfigurationFindClass: jest.fn(async () => ({ working_state: { label: 'Working State' } })) },
}));
jest.mock('./device-level.public', () => ({
  deviceLevelItems: (...args: unknown[]) => mockDeviceLevelItems(...args),
}));
jest.mock('../../metrics/Definitions', () => ({
  addRootParent: (items: unknown[]) => items,
  ObjectItemToArchItem: (items: { item_id: string; label: string; hw_type: string; subsystem: string; parents?: { item_id: string }[] }[]) =>
    items.map((item) => ({ ...item, root_parent: { label: 'brocade01' } })),
}));

import { HttpStatus } from '@nestjs/common';
import { XormonException } from '../../../exception/xormon.exception';
import { PropertyConditionFilter } from '../common/property-filter';
import { ItemsPublicService } from './items.public.service';

const mockFilterItems = jest.fn();
const mockFindBy = jest.fn();
const mockDeviceLevelItems = jest.fn();

const CALLER = { user_id: 1, group_ids: [5] };
const PORT_UNUSED = {
  item_id: 'port-1',
  label: 'port1',
  hw_type: 'sanbrcd',
  subsystem: 'sanport',
  parents: [{ item_id: 'sw-1', label: 'brocade01' }],
  root_parent: { item_id: 'sw-1', label: 'brocade01' },
};
const PORT_USED = {
  item_id: 'port-2',
  label: 'port2',
  hw_type: 'sanbrcd',
  subsystem: 'sanport',
  parents: [{ item_id: 'sw-1', label: 'brocade01' }],
  root_parent: { item_id: 'sw-1', label: 'brocade01' },
};
const CONTAINER = { item_id: 'sw-1', label: 'brocade01', hw_type: 'sanbrcd', subsystem: 'device' };

function serviceWith(resolver: Record<string, jest.Mock> = {}, rows = [PORT_UNUSED, PORT_USED]) {
  const itemResolver = {
    validateSubject: jest.fn(async (subject) => ({
      class: subject.class?.toLowerCase(),
      hw_type: subject.hw_type?.toLowerCase(),
      subsystem: subject.subsystem?.toLowerCase(),
    })),
    requireVisibleByIds: jest.fn(async () => [CONTAINER]),
    resolveNames: jest.fn(async () => [CONTAINER]),
    ...resolver,
  };
  const architecture = {
    getItems: jest.fn(async () => rows),
  };
  return {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    service: new ItemsPublicService(itemResolver as any, architecture as any, new PropertyConditionFilter()),
    itemResolver,
    architecture,
  };
}

async function statusOf(promise: Promise<unknown>): Promise<number> {
  const error = await promise.then(() => null, (e) => e);
  expect(error).toBeInstanceOf(XormonException);
  return (error as XormonException).getStatus();
}

describe('ItemsPublicService', () => {
  beforeEach(() => {
    mockFilterItems.mockReset();
    mockFilterItems.mockImplementation(async (_groups: number[], ids: string[]) => ids);
    mockFindBy.mockReset();
    mockFindBy.mockResolvedValue([
      { item_id: 'port-1', property_name: 'working_state', property_value: 'unused' },
      { item_id: 'port-2', property_name: 'working_state', property_value: 'used' },
    ]);
  });

  it('lists children after ACL and the property filter; count:true drops the rows', async () => {
    const { service, architecture } = serviceWith();
    const listed = await service.query(CALLER, {
      subject: { subsystem: 'sanport', container: { label: 'brocade01' } },
      conditions: [{ key: 'working_state', op: 'eq', value: 'unused' }],
    });
    expect(architecture.getItems).toHaveBeenCalledWith(expect.objectContaining({
      subsystem: 'sanport',
      parents: ['sw-1'],
    }));
    expect(mockFilterItems).toHaveBeenCalled();
    expect(listed.count).toBe(1);
    expect(listed.items).toEqual([{
      item_id: 'port-1',
      label: 'port1',
      hw_type: 'sanbrcd',
      subsystem: 'sanport',
      // the fixture's root parent has only a label
      root_parent: { item_id: null, label: 'brocade01', hw_type: null, subsystem: null },
    }]);
    expect(listed.container).toEqual({ item_id: 'sw-1', label: 'brocade01', hw_type: 'sanbrcd', subsystem: 'device' });

    const counted = await service.query(CALLER, {
      subject: { subsystem: 'sanport', container: { label: 'brocade01' } },
      conditions: [{ key: 'working_state', op: 'eq', value: 'unused' }],
      count: true,
    });
    expect(counted).toEqual({
      count: 1,
      container: { item_id: 'sw-1', label: 'brocade01', hw_type: 'sanbrcd', subsystem: 'device' },
    });
  });

  it('a hidden child is out of count and items; a hidden container name is 404, an id is 403', async () => {
    mockFilterItems.mockResolvedValue(['port-1']);
    const { service } = serviceWith();
    const data = await service.query(CALLER, { subject: { subsystem: 'sanport', container: { label: 'brocade01' } } });
    expect(data.count).toBe(1);
    expect(data.items.map((item) => item.item_id)).toEqual(['port-1']);

    const hiddenName = serviceWith({
      resolveNames: jest.fn(async () => { throw new XormonException("Item 'ghost' not found", HttpStatus.NOT_FOUND); }),
    });
    expect(await statusOf(hiddenName.service.query(CALLER, { subject: { subsystem: 'sanport', container: { label: 'ghost' } } }))).toBe(HttpStatus.NOT_FOUND);

    const hiddenId = serviceWith({
      requireVisibleByIds: jest.fn(async () => { throw new XormonException('Item not visible', HttpStatus.FORBIDDEN); }),
    });
    expect(await statusOf(hiddenId.service.query(CALLER, { subject: { subsystem: 'sanport', container: { item_id: '00000000-0000-4000-8000-000000000000' } } }))).toBe(HttpStatus.FORBIDDEN);
  });

  it('a row names its root parent by id, name, kind and platform in root_parent; no root parent is null; no flat parent fields', async () => {
    const volume = {
      item_id: 'vol-1',
      label: 'vol1',
      hw_type: 'compellent',
      subsystem: 'volume',
      parents: [{ item_id: 'cmp-1', label: 'compellent01' }],
      root_parent: { item_id: 'cmp-1', label: 'compellent01', subsystem: 'device', hw_type: 'compellent' },
    };
    const orphan = { item_id: 'vol-2', label: 'vol2', hw_type: 'compellent', subsystem: 'volume' };
    const { service } = serviceWith({ resolveNames: jest.fn(async () => [volume, orphan]) });
    const data = await service.query(CALLER, { subject: { names: ['vol1', 'vol2'] } });
    const byId = Object.fromEntries(data.items.map((row) => [row.item_id, row]));
    expect(byId['vol-1'].root_parent).toEqual({ item_id: 'cmp-1', label: 'compellent01', hw_type: 'compellent', subsystem: 'device' });
    expect(byId['vol-2'].root_parent).toBeNull();
    for (const row of data.items) {
      expect(['parent', 'parent_id', 'parent_subsystem', 'parent_hw_type', 'parent_ui_path'].filter((key) => key in row)).toEqual([]);
    }
  });

  it('a class alone is 400; names not under the container are dropped', async () => {
    const { service, itemResolver } = serviceWith({
      resolveNames: jest.fn(async (_caller, names: string[]) => {
        if (names[0] === 'brocade01') {
          return [CONTAINER];
        }
        return [
          { ...PORT_UNUSED, parents: [{ item_id: 'other' }] },
          PORT_USED,
        ];
      }),
    });
    expect(await statusOf(service.query(CALLER, { subject: { class: 'san' } }))).toBe(HttpStatus.BAD_REQUEST);

    const dropped = await service.query(CALLER, {
      subject: { names: ['port1', 'port2'], container: { label: 'brocade01' } },
    });
    expect(itemResolver.resolveNames).toHaveBeenCalled();
    expect(dropped.count).toBe(1);
    expect(dropped.items_dropped).toEqual({ not_in_container: 1 });
  });

  describe('subject.devices', () => {
    const TAPE = { item_id: 'tape-1', label: 'ts4500-a', hw_type: 'ibmts4500', subsystem: 'device', root_parent: undefined };
    const TAPE_B = { item_id: 'tape-2', label: 'ts4500-b', hw_type: 'ibmts4500', subsystem: 'device', root_parent: undefined };
    const VBR = { item_id: 'vbr-1', label: 'Primary-VBR', hw_type: 'veeambr', subsystem: 'device', root_parent: undefined };

    beforeEach(() => {
      mockDeviceLevelItems.mockReset();
      mockDeviceLevelItems.mockResolvedValue([TAPE_B, VBR, TAPE]);
    });

    it('lists the device-level objects after ACL, sorted and paged like any listing', async () => {
      mockFilterItems.mockImplementation(async (_groups: number[], ids: string[]) => ids.filter((id) => id !== 'vbr-1'));
      const { service, architecture } = serviceWith();
      const data = await service.query(CALLER, { subject: { devices: true }, page: 2, limit: 1 });
      expect(mockDeviceLevelItems).toHaveBeenCalledWith(architecture, { class: undefined, hw_type: undefined, subsystem: undefined });
      expect(architecture.getItems).not.toHaveBeenCalled();
      expect(data.count).toBe(2);
      expect(data.items.map((row) => row.item_id)).toEqual(['tape-2']);
      expect(data.items[0]).toEqual(expect.objectContaining({ root_parent: null }));
    });

    it('sends the class and platform to the device read and counts without rows', async () => {
      mockDeviceLevelItems.mockResolvedValue([TAPE, TAPE_B]);
      const { service, itemResolver } = serviceWith();
      const counted = await service.query(CALLER, { subject: { devices: true, class: 'Tape', hw_type: 'ibmts4500' }, count: true });
      expect(itemResolver.validateSubject).toHaveBeenCalledWith({ class: 'Tape', hw_type: 'ibmts4500', subsystem: undefined });
      expect(mockDeviceLevelItems).toHaveBeenCalledWith(expect.anything(), { class: 'tape', hw_type: 'ibmts4500', subsystem: undefined });
      expect(counted).toEqual({ count: 2 });
    });

    it('a device the key cannot see is out of the count too', async () => {
      mockFilterItems.mockResolvedValue(['tape-1']);
      const { service } = serviceWith();
      expect(await service.query(CALLER, { subject: { devices: true, class: 'tape' }, count: true })).toEqual({ count: 1 });
    });

    it('devices with names or a container is 400', async () => {
      const { service } = serviceWith();
      expect(await statusOf(service.query(CALLER, { subject: { devices: true, names: ['ts4500-a'] } }))).toBe(HttpStatus.BAD_REQUEST);
      expect(await statusOf(service.query(CALLER, { subject: { devices: true, container: { label: 'tapea' } } }))).toBe(HttpStatus.BAD_REQUEST);
      expect(mockDeviceLevelItems).not.toHaveBeenCalled();
    });
  });
});
