jest.mock('../common/public-item.resolver', () => ({
  PublicItemResolver: class PublicItemResolver {},
}));
jest.mock('../../acl/ACLCheck', () => ({
  ACLCheck: { filterItems: (...args: unknown[]) => mockFilterItems(...args) },
}));
jest.mock('../../../config/dataSource', () => ({
  getDataSource: () => ({ getRepository: () => relationRepo }),
}));
jest.mock('../../../entity/objectItem.entity', () => ({ ObjectItem: class ObjectItem {} }));
jest.mock('../../../entity/itemRelation.entity', () => ({ ItemRelation: class ItemRelation {} }));

import type { Item } from '@dto/architecture.dto';
import { RelationsPublicService } from './relations.public.service';

const mockFilterItems = jest.fn();

// Three ports of one name on three switches: the row is unreadable until it names the switch.
const SW_1 = { item_id: 'sw-1', label: 'sw-acc-dc1-01', hw_type: 'lancisco', subsystem: 'device' };
const SW_2 = { item_id: 'sw-2', label: 'sw-acc-dc1-02', hw_type: 'lancisco', subsystem: 'device' };
const SW_3 = { item_id: 'sw-3', label: 'sw-acc-dc1-03', hw_type: 'lancisco', subsystem: 'device' };

type Edge = { parent: string; child: string; _parent?: { item_id: string; label: string; hw_type: string; subsystem: string } };
let edges: Edge[] = [];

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
  find: jest.fn(async ({ where }: { where: { child?: unknown } }) => {
    const children = asList(where.child);
    return edges.filter((edge) => children.includes(edge.child));
  }),
};

const GROUPS = [5];

function service(): RelationsPublicService {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return new RelationsPublicService({} as any);
}

function port(id: string, label = 'TenGigE1/0/15'): Item {
  return { item_id: id, label, hw_type: 'lancisco', subsystem: 'physical' };
}

describe('search rows list their direct parents', () => {
  beforeEach(() => {
    relationRepo.find.mockClear();
    mockFilterItems.mockReset();
    mockFilterItems.mockImplementation(async (_groups: number[], ids: string[]) => ids);
    edges = [
      { parent: 'sw-1', child: 'port-a', _parent: SW_1 },
      { parent: 'sw-2', child: 'port-b', _parent: SW_2 },
      { parent: 'sw-3', child: 'port-c', _parent: SW_3 },
    ];
  });

  it('a child row lists its parent, a root row lists none; no flat parent fields', async () => {
    const rows: Item[] = [port('port-a'), { item_id: 'sw-1', label: 'sw-acc-dc1-01', hw_type: 'lancisco', subsystem: 'device' }];
    await service().fillParents(GROUPS, rows);

    expect(rows[0].parents).toEqual([SW_1]);
    expect(rows[1].parents).toEqual([]);
    expect(rows[1].label).toBe('sw-acc-dc1-01');
    for (const key of ['parent', 'parent_id', 'parent_subsystem', 'parent_hw_type', 'parent_ui_path']) {
      expect(rows[0]).not.toHaveProperty(key);
      expect(rows[1]).not.toHaveProperty(key);
    }
  });

  it('a page of mixed rows resolves its parents in one query', async () => {
    const rows: Item[] = [port('port-a'), port('port-b'), port('port-c'), { item_id: 'sw-9', label: 'sw-core-01', hw_type: 'lancisco', subsystem: 'device' }];
    await service().fillParents(GROUPS, rows);

    expect(relationRepo.find).toHaveBeenCalledTimes(1);
    const where = relationRepo.find.mock.calls[0][0].where as { child?: unknown };
    expect(asList(where.child).sort()).toEqual(['port-a', 'port-b', 'port-c', 'sw-9']);
    expect(rows.map((row) => row.parents.map((parent) => parent.label))).toEqual([['sw-acc-dc1-01'], ['sw-acc-dc1-02'], ['sw-acc-dc1-03'], []]);
    expect(mockFilterItems).toHaveBeenCalledTimes(1);
  });

  it('a parent the caller may not see is not listed', async () => {
    mockFilterItems.mockImplementation(async (_groups: number[], ids: string[]) => ids.filter((id) => id !== 'sw-2'));
    const rows: Item[] = [port('port-a'), port('port-b')];
    await service().fillParents(GROUPS, rows);

    expect(rows[0].parents).toEqual([SW_1]);
    expect(rows[1].parents).toEqual([]);
  });

  it('an item with two parents lists both by label, the same first one every call', async () => {
    edges = [
      { parent: 'sw-3', child: 'port-a', _parent: SW_3 },
      { parent: 'sw-1', child: 'port-a', _parent: SW_1 },
    ];
    const rows: Item[] = [port('port-a')];
    await service().fillParents(GROUPS, rows);

    expect(rows[0].parents).toEqual([SW_1, SW_3]);

    edges = edges.reverse();
    const again: Item[] = [port('port-a')];
    await service().fillParents(GROUPS, again);
    expect(again[0].parents).toEqual([SW_1, SW_3]);
  });

  it('a parent related twice is listed once', async () => {
    edges = [
      { parent: 'sw-1', child: 'port-a', _parent: SW_1 },
      { parent: 'sw-1', child: 'port-a', _parent: SW_1 },
    ];
    const rows: Item[] = [port('port-a')];
    await service().fillParents(GROUPS, rows);
    expect(rows[0].parents).toEqual([SW_1]);
  });

  // a parent can be on a different platform than its child (e.g. a FortiGate managing a FortiSwitch)
  it('a parent on another platform than its child is listed with its own platform', async () => {
    edges = [{
      parent: 'fg-1',
      child: 'fsw-1',
      _parent: { item_id: 'fg-1', label: 'SIM - fortigate', hw_type: 'fortigate', subsystem: 'device' },
    }];
    const rows: Item[] = [{ item_id: 'fsw-1', label: 'FSW-DC1-01', hw_type: 'fortiswitch', subsystem: 'device' }];
    await service().fillParents(GROUPS, rows);

    expect(rows[0].hw_type).toBe('fortiswitch');
    expect(rows[0].parents).toEqual([{ item_id: 'fg-1', label: 'SIM - fortigate', hw_type: 'fortigate', subsystem: 'device' }]);
  });

  it('an empty page asks nothing', async () => {
    await service().fillParents(GROUPS, []);
    expect(relationRepo.find).not.toHaveBeenCalled();
  });
});
