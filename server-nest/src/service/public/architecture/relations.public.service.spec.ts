jest.mock('../common/public-item.resolver', () => ({
  PublicItemResolver: class PublicItemResolver {},
}));
jest.mock('../../acl/ACLCheck', () => ({
  ACLCheck: { filterItems: (...args: unknown[]) => mockFilterItems(...args) },
}));
jest.mock('../../../config/dataSource', () => ({
  getDataSource: () => ({ getRepository: (entity: { name?: string }) => repositories[entity?.name ?? ''] ?? relationRepo }),
}));
jest.mock('../../../entity/objectItem.entity', () => ({ ObjectItem: class ObjectItem {} }));
jest.mock('../../../entity/itemRelation.entity', () => ({ ItemRelation: class ItemRelation {} }));
jest.mock('../../../entity/healthStatus.entity', () => ({ HealthStatus: class HealthStatus {}, StatusType: { HEALTH: 'health' } }));

import { HttpStatus } from '@nestjs/common';
import { XormonException } from '../../../exception/xormon.exception';
import { RelationsPublicService } from './relations.public.service';

const mockFilterItems = jest.fn();

const VM = { item_id: 'vm-1', label: 'GitLab Runner', hw_type: 'vmware', subsystem: 'vm' };
const HOST = { item_id: 'host-1', label: 'esxi-hidden', hw_type: 'vmware', subsystem: 'esxi', hw_type_entity: { class: 'virtualization' } };
const VC = { item_id: 'vc-1', label: 'Merit_OL', hw_type: 'vmware', subsystem: 'vcenter', hw_type_entity: { class: 'virtualization' } };
const CYCLE_A = { item_id: 'a', label: 'A', hw_type: 'x', subsystem: 'one' };
const CYCLE_B = { item_id: 'b', label: 'B', hw_type: 'x', subsystem: 'two' };

type Node = { item_id: string; label: string; hw_type: string; subsystem: string; hw_type_entity?: { class: string } };
let edges: { parent: string; child: string; _parent?: Node; _child?: Node }[] = [];
const itemsById: Record<string, typeof VM> = {
  'vm-1': VM,
  'host-1': HOST,
  'vc-1': VC,
  a: CYCLE_A,
  b: CYCLE_B,
};

function asList(field: unknown): string[] {
  if (typeof field === 'string') {
    return [field];
  }
  if (field && typeof field === 'object') {
    const value = (field as { value?: unknown; _value?: unknown }).value ?? (field as { _value?: unknown })._value;
    if (Array.isArray(value)) {
      return value;
    }
    if (typeof value === 'string') {
      return [value];
    }
  }
  return [];
}

const relationRepo = {
  find: jest.fn(async ({ where }: { where: { child?: unknown; parent?: unknown } }) => {
    if (where.parent != null) {
      const parents = asList(where.parent);
      return edges.filter((edge) => parents.includes(edge.parent));
    }
    if (where.child != null) {
      const children = asList(where.child);
      return edges.filter((edge) => children.includes(edge.child));
    }
    return [];
  }),
};
let healthRows: { item_id: string; type: string; status: string; data?: string | null; updatedAt?: Date | null }[] = [];
const healthRepo = {
  find: jest.fn(async ({ where }: { where: { item_id?: unknown; type?: string } }) => {
    const ids = asList(where.item_id);
    return healthRows.filter((row) => ids.includes(row.item_id) && row.type === where.type);
  }),
};
const itemRepo = {
  findOneBy: jest.fn(async ({ item_id }: { item_id: string }) => itemsById[item_id] ?? null),
};
const repositories: Record<string, typeof relationRepo | typeof itemRepo | typeof healthRepo> = {
  ObjectItem: itemRepo,
  ItemRelation: relationRepo,
  HealthStatus: healthRepo,
};

const CALLER = { user_id: 1, group_ids: [5] };

function serviceWith(resolver: Record<string, jest.Mock> = {}) {
  const itemResolver = {
    validateSubject: jest.fn(async (subject) => subject),
    requireVisibleByIds: jest.fn(async (_caller, ids: string[]) => ids.map((id) => itemsById[id])),
    resolveNames: jest.fn(async () => [VM]),
    ...resolver,
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { service: new RelationsPublicService(itemResolver as any), itemResolver };
}

async function statusOf(promise: Promise<unknown>): Promise<number> {
  const error = await promise.then(() => null, (e) => e);
  expect(error).toBeInstanceOf(XormonException);
  return (error as XormonException).getStatus();
}

describe('RelationsPublicService', () => {
  beforeEach(() => {
    mockFilterItems.mockReset();
    mockFilterItems.mockImplementation(async (_groups: number[], ids: string[]) => ids);
    edges = [
      { parent: 'host-1', child: 'vm-1', _parent: HOST },
      { parent: 'vc-1', child: 'host-1', _parent: VC },
    ];
    healthRows = [];
  });

  it('each row and the source item carry their own health row; a row without one says null', async () => {
    edges = [
      { parent: 'vc-1', child: 'host-1', _child: HOST },
      { parent: 'vc-1', child: 'vm-1', _child: VM },
    ];
    const at = new Date('2026-09-29T08:00:00Z');
    healthRows = [
      { item_id: 'vc-1', type: 'health', status: 'warning', data: '1 host in error', updatedAt: at },
      { item_id: 'host-1', type: 'health', status: 'error', data: 'Host not responding', updatedAt: at },
      { item_id: 'host-1', type: 'data', status: 'ok', data: null, updatedAt: at },
    ];
    const { service } = serviceWith();
    const data = await service.query(CALLER, 'vc-1', { direction: 'children' });
    const byId = Object.fromEntries(data.items.map((row) => [row.item_id, (row as { health?: unknown }).health]));
    expect(byId['host-1']).toEqual({ status: 'error', note: 'Host not responding', updated_at: at.getTime() });
    expect(byId['vm-1']).toBeNull();
    expect((data.item as { health?: unknown }).health).toEqual({ status: 'warning', note: '1 host in error', updated_at: at.getTime() });
  });

  it('walks through a hidden middle node and still reaches the root', async () => {
    mockFilterItems.mockImplementation(async (_groups: number[], ids: string[]) => ids.filter((id) => id !== 'host-1'));
    const { service } = serviceWith();
    const data = await service.query(CALLER, 'vm-1', { direction: 'ancestry' });
    expect(data.item.label).toBe('GitLab Runner');
    expect(data.items.map((item) => item.label)).toEqual(['Merit_OL']);
    expect(data.items[0]).toEqual(expect.objectContaining({ depth: 2, hw_type: 'vmware', subsystem: 'vcenter', is_root: true }));
    expect(data.items_dropped).toBe(1);
    expect(data.items.find((item) => item.item_id === 'host-1')).toBeUndefined();
  });

  it('a cycle in the graph terminates', async () => {
    edges = [
      { parent: 'b', child: 'a', _parent: CYCLE_B },
      { parent: 'a', child: 'b', _parent: CYCLE_A },
    ];
    const { service } = serviceWith({
      requireVisibleByIds: jest.fn(async () => [CYCLE_A]),
    });
    const data = await service.query(CALLER, 'a', { direction: 'ancestry' });
    expect(data.items.map((item) => item.item_id).sort()).toEqual(['b']);
  });

  it('children of one kind stay at depth 1; a hidden source id is 403', async () => {
    edges = [
      { parent: 'vc-1', child: 'host-1', _child: HOST },
      { parent: 'vc-1', child: 'vm-1', _child: VM },
    ];
    const { service, itemResolver } = serviceWith();
    const kids = await service.query(CALLER, 'vc-1', { direction: 'children', kind: 'esxi' });
    expect(kids.items).toEqual([expect.objectContaining({ item_id: 'host-1', depth: 1 })]);

    itemResolver.requireVisibleByIds.mockRejectedValue(new XormonException('Item not visible', HttpStatus.FORBIDDEN));
    expect(await statusOf(service.query(CALLER, 'vm-1', { direction: 'parents' }))).toBe(HttpStatus.FORBIDDEN);
  });
});
