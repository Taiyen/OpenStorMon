jest.mock('../../custom_group/custom_group.service', () => ({
  CustomGroupService: class {},
}));
jest.mock('../../custom_group/ItemGroupWrapper', () => ({
  ItemGroupWrapper: {
    transformItemGroupEntity: jest.fn((rule) => rule),
    getItemsByData: jest.fn(),
    formatItemGroups: jest.fn(() => ['formatted']),
  },
}));
jest.mock('../../acl/ACLCheck', () => ({
  ACLCheck: {
    filterItemsByRulesTopDown: jest.fn(),
  },
}));
jest.mock('../../../config/dataSource', () => ({
  getDataSource: () => ({ getRepository: () => ({ findOneBy: (where: { item_id: string }) => mockItemById(where) }) }),
}));
jest.mock('../../../entity/objectItem.entity', () => ({ ObjectItem: class ObjectItem {} }));
jest.mock('../common/public-item.resolver', () => ({ PublicItemResolver: class PublicItemResolver {} }));

import { HttpStatus } from '@nestjs/common';
import { ACLCheck } from '../../acl/ACLCheck';
import { ItemGroupWrapper } from '../../custom_group/ItemGroupWrapper';
import { XormonException } from '../../../exception/xormon.exception';
import { CustomGroupPublicService, PublicCustomGroupCaller } from './custom_group.public.service';

const UUID_PERSONAL = '3d2c1b0a-9f8e-4d3c-8b7a-6c5d4e3f2a10';
const UUID_SHARED = '4e3d2c1b-0a9f-4e8d-9c7b-5d4e3f2a1b00';
const UUID_UNKNOWN = '00000000-0000-4000-8000-000000000000';

const mockItemById = jest.fn();
const getItemsByData = ItemGroupWrapper.getItemsByData as jest.Mock;
const filterItemsByRulesTopDown = ACLCheck.filterItemsByRulesTopDown as jest.Mock;

type FakeGroupRow = {
  custom_group_id: string;
  label: string;
  class: string;
  hw_type: string | null;
  subsystem: string;
  user_id?: number | null;
  group_id?: number | null;
  custom_group_folder_id: string | null;
  groups: Record<string, unknown>[];
};

function group(partial: Partial<FakeGroupRow> & { custom_group_id: string; label: string }): FakeGroupRow {
  return {
    class: 'virtualization',
    hw_type: 'power',
    subsystem: 'vm',
    custom_group_folder_id: null,
    groups: [{ regex: ['.*'] }],
    ...partial,
  };
}

const PERSONAL_OF_1 = group({ custom_group_id: UUID_PERSONAL, label: 'pk-power-lpar', user_id: 1, group_id: null });
const SHARED_OF_1490 = group({ custom_group_id: UUID_SHARED, label: 'MajklovaSharedGroupa', user_id: 7, group_id: 1490, class: 'tape', hw_type: 'quantumscalar', subsystem: 'device' });

function serviceWith(groups: ReturnType<typeof group>[]) {
  const fake = {
    getCustomGroup: jest.fn(async (id: string) => groups.find((g) => g.custom_group_id === id) ?? null),
    getAllCustomGroups: jest.fn(async (userId: number, groupIds: number[]) =>
      groups.filter((g) => (g.group_id == null ? g.user_id === userId : groupIds.includes(g.group_id as number))),
    ),
  };
  const resolver = {
    requireVisibleByIds: jest.fn(async (_caller: unknown, ids: string[]) => ids.map((id) => ({ item_id: id }))),
    resolveNames: jest.fn(async () => {
      throw new XormonException('Item not found', HttpStatus.NOT_FOUND);
    }),
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { service: new CustomGroupPublicService(fake as any, resolver as any), fake, resolver };
}

async function statusOf(promise: Promise<unknown>): Promise<number> {
  const error = await promise.then(() => null, (e) => e);
  expect(error).toBeInstanceOf(XormonException);
  return (error as XormonException).getStatus();
}

const CALLER_1: PublicCustomGroupCaller = { user_id: 1, group_ids: [5] };
const CALLER_9_IN_1490: PublicCustomGroupCaller = { user_id: 9, group_ids: [1490] };

describe('CustomGroupPublicService', () => {
  beforeEach(() => {
    getItemsByData.mockReset();
    filterItemsByRulesTopDown.mockReset();
    mockItemById.mockReset();
  });

  it('unknown, foreign personal and shared-outside-my-groups UUIDs are all 403', async () => {
    const { service } = serviceWith([PERSONAL_OF_1, SHARED_OF_1490]);

    expect(await statusOf(service.getVisibleGroup(CALLER_1, UUID_UNKNOWN))).toBe(HttpStatus.FORBIDDEN);
    expect(await statusOf(service.getVisibleGroup({ user_id: 2, group_ids: [] }, UUID_PERSONAL))).toBe(HttpStatus.FORBIDDEN);
    expect(await statusOf(service.getVisibleGroup(CALLER_1, UUID_SHARED))).toBe(HttpStatus.FORBIDDEN);
    expect(await service.getVisibleGroup(CALLER_1, UUID_PERSONAL)).toBe(PERSONAL_OF_1);
    expect(await service.getVisibleGroup(CALLER_9_IN_1490, UUID_SHARED)).toBe(SHARED_OF_1490);
  });

  it('members: every rule resolved live, duplicates dropped, then the caller ACL applied even on a shared group', async () => {
    const twoRules = group({ ...SHARED_OF_1490, groups: [{ regex: ['a.*'] }, { item_ids: ['x'] }] });
    const { service } = serviceWith([twoRules]);
    getItemsByData
      .mockResolvedValueOnce([
        { item_id: 'a1', label: 'A1', hw_type: 'quantumscalar', subsystem: 'device' },
        { item_id: 'hidden', label: 'Hidden', hw_type: 'quantumscalar', subsystem: 'device' },
      ])
      .mockResolvedValueOnce([{ item_id: 'a1', label: 'A1', hw_type: 'quantumscalar', subsystem: 'device' }]);
    filterItemsByRulesTopDown.mockImplementation(async (_groupIds: number[], ids: string[]) => ids.filter((id) => id !== 'hidden'));

    const members = await service.getMembers(CALLER_9_IN_1490, UUID_SHARED);

    expect(getItemsByData).toHaveBeenCalledTimes(2);
    expect(getItemsByData.mock.calls[0].slice(1, 4)).toEqual(['device', 'quantumscalar', 'tape']);
    expect(filterItemsByRulesTopDown).toHaveBeenCalledWith([1490], ['a1', 'hidden']);
    expect(members).toEqual([{ item_id: 'a1', label: 'A1', hw_type: 'quantumscalar', subsystem: 'device' }]);
  });

  it('members of a visible group with nothing matching are an empty list, not an error', async () => {
    const { service } = serviceWith([PERSONAL_OF_1]);
    getItemsByData.mockResolvedValue([]);
    filterItemsByRulesTopDown.mockResolvedValue([]);

    expect(await service.getMembers(CALLER_1, UUID_PERSONAL)).toEqual([]);
  });

  it('label addressing goes through the visible set: 404, one, 409 with candidates', async () => {
    const secondTest = group({ custom_group_id: '11111111-1111-4111-8111-111111111111', label: 'test', user_id: 1, group_id: null, class: 'storage', hw_type: null, subsystem: 'volume' });
    const firstTest = group({ ...PERSONAL_OF_1, label: 'test' });
    const { service } = serviceWith([firstTest, secondTest, SHARED_OF_1490]);

    expect(await statusOf(service.getVisibleGroup(CALLER_1, 'MajklovaSharedGroupa'))).toBe(HttpStatus.NOT_FOUND);
    expect(await service.getVisibleGroup(CALLER_9_IN_1490, 'MajklovaSharedGroupa')).toBe(SHARED_OF_1490);
    expect(await statusOf(service.getVisibleGroup(CALLER_1, 'test'))).toBe(HttpStatus.CONFLICT);
  });

  it('definition keeps the internal one-group shape with formatted rules', async () => {
    const { service } = serviceWith([PERSONAL_OF_1]);

    const definition = await service.getDefinition(CALLER_1, UUID_PERSONAL);

    expect(definition.custom_group_id).toBe(UUID_PERSONAL);
    expect(definition.groups).toEqual(['formatted']);
    expect(ItemGroupWrapper.formatItemGroups).toHaveBeenCalledWith(PERSONAL_OF_1.groups);
  });

  it('item=: only the visible groups whose live members contain the addressed item', async () => {
    const other = group({ custom_group_id: '33333333-3333-4333-8333-333333333333', label: 'no-esxi', user_id: 1, group_id: null });
    const { service, resolver } = serviceWith([group({ ...PERSONAL_OF_1, label: 'with-esxi' }), other]);
    mockItemById.mockResolvedValue({ item_id: 'esxi-1' });
    getItemsByData
      .mockResolvedValueOnce([{ item_id: 'esxi-1', label: 'esxi-01.production.lab.local' }])
      .mockResolvedValueOnce([{ item_id: 'nimble-1', label: 'NIMBLE-AF40-PROD01' }]);

    const cards = await service.listVisible(CALLER_1, { item: 'esxi-1' });

    expect(resolver.requireVisibleByIds).toHaveBeenCalledWith(CALLER_1, ['esxi-1']);
    expect(cards.map((card) => card.label)).toEqual(['with-esxi']);
  });

  it('item=: a visible item in no group is an empty list, not an error', async () => {
    const { service } = serviceWith([PERSONAL_OF_1]);
    mockItemById.mockResolvedValue({ item_id: 'lonely-1' });
    getItemsByData.mockResolvedValue([{ item_id: 'someone-else', label: 'other' }]);

    expect(await service.listVisible(CALLER_1, { item: 'lonely-1' })).toEqual([]);
  });

  it('item=: a name with no visible match is 404, a name with several is 409, a foreign id is 403', async () => {
    const { service, resolver } = serviceWith([PERSONAL_OF_1]);
    mockItemById.mockResolvedValue(null);

    expect(await statusOf(service.listVisible(CALLER_1, { item: 'ghost' }))).toBe(HttpStatus.NOT_FOUND);

    resolver.resolveNames.mockImplementation(async () => {
      throw new XormonException('Multiple items match the name', HttpStatus.CONFLICT, 'Multiple items match the name', [
        { item_id: 'a', label: 'esxi-02.production.lab.local' },
        { item_id: 'b', label: 'esxi-02.production.lab.local' },
      ]);
    });
    expect(await statusOf(service.listVisible(CALLER_1, { item: 'esxi-02.production.lab.local' }))).toBe(HttpStatus.CONFLICT);

    mockItemById.mockResolvedValue({ item_id: 'foreign-1' });
    resolver.requireVisibleByIds.mockImplementation(async () => {
      throw new XormonException('Item not visible', HttpStatus.FORBIDDEN);
    });
    expect(await statusOf(service.listVisible(CALLER_1, { item: 'foreign-1' }))).toBe(HttpStatus.FORBIDDEN);
  });

  it('list: exact label filter keeps every visible match, cards say shared from group_id only', async () => {
    const otherTest = group({ custom_group_id: '22222222-2222-4222-8222-222222222222', label: 'test', user_id: 1, group_id: null });
    const { service } = serviceWith([group({ ...PERSONAL_OF_1, label: 'test' }), otherTest, SHARED_OF_1490]);

    const cards = await service.listVisible(CALLER_1, { label: 'test' });

    expect(cards.map((c) => c.custom_group_id).sort()).toEqual([UUID_PERSONAL, otherTest.custom_group_id].sort());
    expect(cards.every((c) => c.shared === false)).toBe(true);
  });
});
