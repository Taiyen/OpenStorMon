const mockRepositories: Record<string, { find: jest.Mock }> = {};
jest.mock('../../../config/dataSource', () => ({
  getDataSource: () => ({ getRepository: (entity: { name?: string }) => mockRepositories[entity?.name ?? ''] }),
}));
jest.mock('../../../entity/class.entity', () => ({ Class: class Class {} }));
jest.mock('../../../entity/hwType.entity', () => ({ HwType: class HwType {} }));
jest.mock('../../../entity/subsystem.entity', () => ({ Subsystem: class Subsystem {} }));
jest.mock('../../../entity/objectItem.entity', () => ({ ObjectItem: class ObjectItem {} }));
jest.mock('../../../entity/user.entity', () => ({ User: class User {} }));
jest.mock('../../../entity/itemIp.entity', () => ({ ItemIp: class ItemIp {} }));
jest.mock('../../architecture/architecture.service', () => ({ ArchitectureService: class {} }));
jest.mock('../../../interceptor/architecture.interceptor', () => ({ ArchitectureInterceptor: class { intercept() {} } }));
jest.mock('../../metrics/MetricsWrapper', () => ({ MetricsWrapper: {} }));
jest.mock('../ApiKey', () => ({ ApiKey: { getUserByRequest: async () => ({ groups: [{ group_id: 5 }] }) } }));
jest.mock('../../acl/ACLCheck', () => ({ ACLCheck: { filterItems: async (_groups: number[], ids: string[]) => ids, filter: async (_groups: number[], items: unknown[]) => items } }));
jest.mock('../../configuration/Item', () => ({ Item: { search: jest.fn() } }));
jest.mock('./items.public.service', () => ({ ItemsPublicService: class {} }));
jest.mock('./relations.public.service', () => ({ RelationsPublicService: class {} }));
jest.mock('../common/public-caller', () => ({ requirePublicCaller: async () => ({ user_id: 1, group_ids: [5] }) }));

import { ArchitecturePublicController, ITEMS_BODY_SCHEMA } from './architecture.public.controller';

const CLASSES = [
  { _class: 'virtualization', label: 'Server' },
  { _class: 'storage', label: 'Storage' },
];
const HW_TYPES = [
  { hw_type: 'vmware', label: 'VMware', class: 'virtualization' },
  { hw_type: 'ds8k', label: 'IBM DS8000', class: 'storage' },
];
const SUBSYSTEMS = [
  { hw_type: 'vmware', subsystem: 'vm', label: 'VM' },
  { hw_type: 'vmware', subsystem: 'vcenter', label: 'vCenter' },
  { hw_type: 'vmware', subsystem: 'respool', label: 'Resource Pool' },
  { hw_type: 'ds8k', subsystem: 'device', label: null },
];
const DISPLAY_FIELDS = ['class_label', 'hw_type_label', 'subsystem_label', 'ui_path'];

beforeEach(() => {
  mockRepositories.Class = { find: jest.fn(async () => CLASSES) };
  mockRepositories.HwType = { find: jest.fn(async () => HW_TYPES) };
  mockRepositories.Subsystem = { find: jest.fn(async () => SUBSYSTEMS) };
});

function queries(): number {
  return Object.values(mockRepositories).reduce((sum, repository) => sum + repository.find.mock.calls.length, 0);
}

/** Only the display fields and class were added: every field the row had before is still there, unchanged. */
function expectAdditive(before: Record<string, unknown>, after: Record<string, unknown>) {
  for (const [key, value] of Object.entries(before)) {
    expect(after[key]).toEqual(value);
  }
  // Keys holding undefined never reach the JSON, so they are not additions.
  const added = Object.keys(after).filter((key) => !(key in before) && after[key] !== undefined);
  expect(added.every((key) => key === 'class' || DISPLAY_FIELDS.includes(key))).toBe(true);
  for (const key of DISPLAY_FIELDS) {
    expect(after).toHaveProperty(key);
  }
  expect(after).not.toHaveProperty('url');
  expect(after).not.toHaveProperty('root_parent_url');
}

const VM_ROW = { item_id: 'vm-1', label: 'lnx-app-001', hw_type: 'vmware', subsystem: 'vm' };
const VC_ROW = { item_id: 'vc-1', label: 'SIM - vmware', hw_type: 'vmware', subsystem: 'vcenter' };

function controllerWith(parts: { architecture?: object; items?: object; relations?: object } = {}) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return new ArchitecturePublicController((parts.architecture ?? {}) as any, (parts.items ?? {}) as any, (parts.relations ?? {}) as any);
}

describe('public architecture rows carry display names and the UI page', () => {
  it('search: every row and every parent it lists', async () => {
    const found = [
      { ...VM_ROW, hw_type_entity: { class: 'virtualization' } },
      { ...VC_ROW, hw_type_entity: { class: 'virtualization' } },
    ];
    const architecture = { getItems: jest.fn(async () => found) };
    const relations = { fillParents: jest.fn(async (_groups: number[], rows: { item_id: string; parents?: object[] }[]) => rows.forEach((row) => {
      row.parents = row.item_id === 'vm-1' ? [{ ...VC_ROW }] : [];
    })) };
    const controller = controllerWith({ architecture, relations });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const answer = await controller.search({} as any, 'vm', 'vmware');
    const [vm, vc] = answer.data.items as unknown as Record<string, unknown>[];

    expect(vm).toMatchObject({
      item_id: 'vm-1', class: 'virtualization', class_label: 'Server', hw_type_label: 'VMware', subsystem_label: 'VM',
      ui_path: '/virtualization/vmware/vm?item_id=vm-1',
    });
    expect(vc).toMatchObject({ subsystem_label: 'vCenter', ui_path: '/virtualization/vmware/vcenter-totals?item_id=vc-1' });
    expect((vm.parents as Record<string, unknown>[])[0]).toMatchObject({
      item_id: 'vc-1', label: 'SIM - vmware', subsystem_label: 'vCenter', ui_path: '/virtualization/vmware/vcenter-totals?item_id=vc-1',
    });
    expect(vc.parents).toEqual([]);
    expect(queries()).toBe(3);
  });

  it('search: the fields it returned before are unchanged', async () => {
    const found = [{ ...VM_ROW, hw_type_entity: { class: 'virtualization' } }];
    const plainRow = { label: 'lnx-app-001', item_id: 'vm-1', hw_type: 'vmware', class: 'virtualization', subsystem: 'vm', parents: [] };
    const relations = { fillParents: jest.fn(async (_groups: number[], rows: { parents?: object[] }[]) => rows.forEach((row) => { row.parents = []; })) };
    const controller = controllerWith({ architecture: { getItems: jest.fn(async () => found) }, relations });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const answer = await controller.search({} as any, 'vm', 'vmware');
    const row = answer.data.items[0] as unknown as Record<string, unknown>;
    expectAdditive(plainRow, row);
    expect(answer.data.metadata).toEqual({ start: 0, end: 49, max: 0, page: 0 });
  });

  it('devices: roots keep hostcfg_id and gain the names; a missing kind name stays null', async () => {
    const architecture = {
      getRootItems: jest.fn(async () => [
        { item_id: 'ds8k_dev_1', label: 'DS8K-01', hw_type: 'ds8k', subsystem: 'device', hw_type_entity: { class: 'storage' }, hostcfg_relations: [{ _hostcfg: { hostcfg_id: 7 } }] },
      ]),
    };
    const answer = await controllerWith({ architecture }).getDevices({} as never);
    const row = answer.data[0] as unknown as Record<string, unknown>;
    expectAdditive({ item_id: 'ds8k_dev_1', label: 'DS8K-01', hw_type: 'ds8k', class: 'storage', subsystem: 'device', hostcfg_id: 7 }, row);
    expect(row).toMatchObject({ class_label: 'Storage', hw_type_label: 'IBM DS8000', subsystem_label: null, ui_path: '/storage/type/ds8k/device?item_id=ds8k_dev_1' });
  });

  it('items of a kind: rows gain the class they did not carry before', async () => {
    const architecture = {
      checkClassHwTypeSubsystem: jest.fn(async (...args: string[]) => args),
      getByHwTypeAndSubsystem: jest.fn(async () => [{ ...VM_ROW }]),
    };
    const answer = await controllerWith({ architecture }).itemsByHwTypeAndSubsystem({} as never, 'virtualization', 'vmware', 'vm');
    const row = answer.data[0] as unknown as Record<string, unknown>;
    expectAdditive(VM_ROW, row);
    expect(row).toMatchObject({ class: 'virtualization', class_label: 'Server', ui_path: '/virtualization/vmware/vm?item_id=vm-1' });
  });

  it('POST items: rows and the named container', async () => {
    const data = {
      count: 1, page: 1, limit: 100,
      items: [{ ...VM_ROW, root_parent: null }],
      container: { ...VC_ROW },
    };
    const items = { query: jest.fn(async () => data) };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const answer = await controllerWith({ items }).listItems({} as any, { subject: { names: ['lnx-app-001'] } });
    expectAdditive(data.items[0], answer.data.items[0] as unknown as Record<string, unknown>);
    expectAdditive(data.container, answer.data.container as unknown as Record<string, unknown>);
    expect(answer.data).toMatchObject({ count: 1, page: 1, limit: 100 });
    expect(answer.data.container).toMatchObject({ ui_path: '/virtualization/vmware/vcenter-totals?item_id=vc-1' });
  });

  it("POST items: a row's root parent carries its own display names and page; no root parent is null", async () => {
    const data = {
      count: 2, page: 1, limit: 100,
      items: [
        { ...VM_ROW, root_parent: { ...VC_ROW } },
        { ...VC_ROW, root_parent: null },
      ],
    };
    const items = { query: jest.fn(async () => data) };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const answer = await controllerWith({ items }).listItems({} as any, { subject: { hw_type: 'vmware' } });
    const rows = answer.data.items as unknown as Record<string, unknown>[];

    expect(rows.map((row) => [row.item_id, row.ui_path, row.root_parent])).toEqual([
      ['vm-1', '/virtualization/vmware/vm?item_id=vm-1', {
        ...VC_ROW, class: 'virtualization', class_label: 'Server', hw_type_label: 'VMware', subsystem_label: 'vCenter',
        ui_path: '/virtualization/vmware/vcenter-totals?item_id=vc-1',
      }],
      ['vc-1', '/virtualization/vmware/vcenter-totals?item_id=vc-1', null],
    ]);
    for (const row of rows) {
      expect(['parent', 'parent_id', 'parent_subsystem', 'parent_hw_type', 'parent_ui_path'].filter((key) => key in row)).toEqual([]);
    }
    expect(Object.keys(rows[0]).slice(-1)).toEqual(['ui_path']);
    expect(queries()).toBe(3);
  });

  it("search: the parents a row lists carry their own pages; a row without parents lists none, and no flat parent field is sent", async () => {
    const found = [
      { ...VM_ROW, hw_type_entity: { class: 'virtualization' } },
      { ...VC_ROW, hw_type_entity: { class: 'virtualization' } },
    ];
    const relations = {
      fillParents: jest.fn(async (_groups: number[], rows: { item_id: string; parents?: object[] }[]) => rows.forEach((row) => {
        row.parents = row.item_id === 'vm-1' ? [{ ...VC_ROW }] : [];
      })),
    };
    const controller = controllerWith({ architecture: { getItems: jest.fn(async () => found) }, relations });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const answer = await controller.search({} as any, 'vm', 'vmware');
    const [vm, vc] = answer.data.items as unknown as Record<string, unknown>[];

    expect((vm.parents as Record<string, unknown>[]).map((parent) => [parent.item_id, parent.ui_path])).toEqual([
      ['vc-1', '/virtualization/vmware/vcenter-totals?item_id=vc-1'],
    ]);
    expect(vc.parents).toEqual([]);
    for (const row of [vm, vc]) {
      expect(['parent', 'parent_id', 'parent_subsystem', 'parent_hw_type', 'parent_ui_path'].filter((key) => key in row)).toEqual([]);
    }
  });

  it('POST items: the container is named by its label, as the answer echoes it, or by its item_id; the old `name` is a 400', () => {
    const refusal = (container: object) => ITEMS_BODY_SCHEMA.validate({ subject: { subsystem: 'sanport', container } }).error?.message ?? null;
    expect(refusal({ label: 'brocade01' })).toBeNull();
    expect(refusal({ item_id: 'sw-1' })).toBeNull();
    expect(refusal({ name: 'brocade01' })).toContain('"subject.container.name" is not allowed');
    expect(refusal({})).toContain('must contain at least one of [label, item_id]');
  });

  it('POST items: a count-only answer carries no objects and reads nothing', async () => {
    const items = { query: jest.fn(async () => ({ count: 12 })) };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const answer = await controllerWith({ items }).listItems({} as any, { subject: { hw_type: 'vmware' }, count: true });
    expect(answer.data).toEqual({ count: 12 });
    expect(queries()).toBe(0);
  });

  it('relations: the source item and every related row', async () => {
    const data = {
      item: { ...VM_ROW },
      direction: 'ancestry',
      depth_max: 6,
      items: [
        { item_id: 'rp-1', label: 'App-Tier', hw_type: 'vmware', subsystem: 'respool', depth: 1, is_root: false },
        { item_id: 'vc-1', label: 'SIM - vmware', hw_type: 'vmware', subsystem: 'vcenter', depth: 2, is_root: true },
      ],
      items_dropped: 0,
    };
    const relations = { query: jest.fn(async () => data) };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const answer = await controllerWith({ relations }).getRelations({} as any, 'vm-1', { direction: 'ancestry' });
    expectAdditive(data.item, answer.data.item as unknown as Record<string, unknown>);
    data.items.forEach((row, n) => expectAdditive(row, answer.data.items[n] as unknown as Record<string, unknown>));
    expect(answer.data).toMatchObject({ direction: 'ancestry', depth_max: 6, items_dropped: 0 });
    expect(answer.data.items.map((row) => row.ui_path)).toEqual([
      '/virtualization/vmware/resource-pool?item_id=rp-1',
      '/virtualization/vmware/vcenter-totals?item_id=vc-1',
    ]);
    expect(queries()).toBe(3);
  });
});
