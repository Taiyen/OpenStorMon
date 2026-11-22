const mockRepositories: Record<string, { find: jest.Mock }> = {};
jest.mock('../../../config/dataSource', () => ({
  getDataSource: () => ({ getRepository: (entity: { name?: string }) => mockRepositories[entity?.name ?? ''] }),
}));
jest.mock('../../../entity/class.entity', () => ({ Class: class Class {} }));
jest.mock('../../../entity/hwType.entity', () => ({ HwType: class HwType {} }));
jest.mock('../../../entity/subsystem.entity', () => ({ Subsystem: class Subsystem {} }));
jest.mock('../../../entity/objectItem.entity', () => ({ ObjectItem: class ObjectItem {} }));
jest.mock('../../../entity/user.entity', () => ({ User: class User {} }));

import { PublicObjectDisplay } from './object-display.public';

// class label is what the menu/architecture-classes show ("Server"), not the UI constant ("Virtualization")
const CLASSES = [
  { _class: 'virtualization', label: 'Server' },
  { _class: 'storage', label: 'Storage' },
  { _class: 'san', label: 'SAN' },
];
const HW_TYPES = [
  { hw_type: 'vmware', label: 'VMware', class: 'virtualization' },
  { hw_type: 'linux', label: 'Linux', class: 'virtualization' },
  { hw_type: 'power', label: 'IBM Power Systems', class: 'virtualization' },
  { hw_type: 'ds8k', label: 'IBM DS8000', class: 'storage' },
  { hw_type: 'sanbrcd', label: '   ', class: 'san' },
];
const SUBSYSTEMS = [
  { hw_type: 'vmware', subsystem: 'vm', label: 'VM' },
  { hw_type: 'vmware', subsystem: 'esxi', label: 'ESXi' },
  { hw_type: 'vmware', subsystem: 'datastore_vm', label: null },
  { hw_type: 'linux', subsystem: 'linux', label: 'Linux' },
  { hw_type: 'ds8k', subsystem: 'volume', label: 'Volume' },
  { hw_type: 'sanbrcd', subsystem: 'device', label: 'Switch' },
  { hw_type: 'power', subsystem: 'agentstandalone', label: 'Standalone agent' },
];

function valuesOf(field: unknown): string[] {
  const value = (field as { value?: unknown; _value?: unknown })?.value ?? (field as { _value?: unknown })?._value;
  return Array.isArray(value) ? value : [];
}

beforeEach(() => {
  mockRepositories.Class = { find: jest.fn(async () => CLASSES) };
  mockRepositories.HwType = { find: jest.fn(async () => HW_TYPES) };
  mockRepositories.Subsystem = {
    find: jest.fn(async ({ where }: { where: { hw_type: unknown } }) => SUBSYSTEMS.filter((row) => valuesOf(where.hw_type).includes(row.hw_type))),
  };
});

function queries(): number {
  return Object.values(mockRepositories).reduce((sum, repository) => sum + repository.find.mock.calls.length, 0);
}

const VM = { item_id: '50000000-1000-2000-3000-14b48a004000', label: 'lnx-app-001', hw_type: 'vmware', subsystem: 'vm' };

describe('PublicObjectDisplay', () => {
  it('adds the class, the three names and the UI page next to the keys, which stay as they were', async () => {
    const display = await PublicObjectDisplay.for([VM]);
    const row = display.decorate(VM);
    expect(row).toEqual({
      ...VM,
      class: 'virtualization',
      class_label: 'Server',
      hw_type_label: 'VMware',
      subsystem_label: 'VM',
      ui_path: '/virtualization/vmware/vm?item_id=50000000-1000-2000-3000-14b48a004000',
    });
    expect(Object.keys(row).slice(0, 4)).toEqual(Object.keys(VM));
    expect(row).not.toHaveProperty('url');
    expect(row).not.toHaveProperty('root_parent_url');
  });

  it('keeps a class the row already carries', async () => {
    const display = await PublicObjectDisplay.for([VM]);
    expect(display.decorate({ ...VM, class: 'virtualization' }).class).toBe('virtualization');
  });

  it('does not touch the row it is given', async () => {
    const display = await PublicObjectDisplay.for([VM]);
    const row = Object.freeze({ ...VM });
    display.decorate(row);
    expect(row).toEqual(VM);
  });

  it('reads three small tables once, however many rows the answer has', async () => {
    await PublicObjectDisplay.for([VM]);
    const one = queries();
    const many = Array.from({ length: 250 }, (_, n) => ({ ...VM, item_id: `vm-${n}` }));
    for (const repository of Object.values(mockRepositories)) {
      repository.find.mockClear();
    }
    const display = await PublicObjectDisplay.for(many);
    many.forEach((row) => display.decorate(row));
    expect(one).toBe(3);
    expect(queries()).toBe(3);
  });

  it('an answer without objects reads nothing', async () => {
    const display = await PublicObjectDisplay.for([]);
    expect(queries()).toBe(0);
    expect(display.decorate({ item_id: 'x', hw_type: 'vmware', subsystem: 'vm' }).class_label).toBeNull();
  });

  it('asks the subsystems table only for the platforms in the answer', async () => {
    await PublicObjectDisplay.for([VM, { item_id: 'v', hw_type: 'ds8k', subsystem: 'volume' }, VM]);
    const [[{ where }]] = mockRepositories.Subsystem.find.mock.calls;
    expect(valuesOf(where.hw_type).sort()).toEqual(['ds8k', 'vmware']);
  });

  it('a kind without a page keeps its names but gets ui_path null; a missing kind name is null, not a guess', async () => {
    const pair = { item_id: 'vmware_x_datastore_vm_y', label: 'vmfs-prod-01 / lnx-app-001', hw_type: 'vmware', subsystem: 'datastore_vm' };
    const display = await PublicObjectDisplay.for([pair]);
    expect(display.decorate(pair)).toMatchObject({ hw_type_label: 'VMware', subsystem_label: null, ui_path: null });
  });

  it('a blank name counts as no name', async () => {
    const port = { item_id: 'sw-1', label: 'brocade01', hw_type: 'sanbrcd', subsystem: 'device' };
    const display = await PublicObjectDisplay.for([port]);
    expect(display.decorate(port)).toMatchObject({
      class: 'san', class_label: 'SAN', hw_type_label: null, subsystem_label: 'Switch',
      ui_path: '/san/type/sanbrcd/device-totals?item_id=sw-1',
    });
  });

  it('a storage object opens in the type tree', async () => {
    const volume = { item_id: 'ds8k_vol_1030', label: 'AIX_ORACLE_PROD 1030', hw_type: 'ds8k', subsystem: 'volume' };
    const display = await PublicObjectDisplay.for([volume]);
    expect(display.decorate(volume).ui_path).toBe('/storage/type/ds8k/volume?item_id=ds8k_vol_1030');
  });

  it('an ESXi-side VM links under the short id while the row keeps the full one', async () => {
    const vm = { item_id: 'vmware_h_esxi_host-1_vm_5000c1a2', label: 'lnx-app-001', hw_type: 'vmware', subsystem: 'esxi_vm' };
    const display = await PublicObjectDisplay.for([vm]);
    const row = display.decorate(vm);
    expect(row.item_id).toBe('vmware_h_esxi_host-1_vm_5000c1a2');
    expect(row.ui_path).toBe('/virtualization/vmware/vm?item_id=5000c1a2');
  });

  it('a POWER agent without an HMC links to the power page with the power platform\'s class', async () => {
    const agent = { item_id: 'nohmc_host7', label: 'host7', hw_type: 'linux', subsystem: 'linux' };
    const display = await PublicObjectDisplay.for([agent]);
    expect(display.decorate(agent)).toMatchObject({
      hw_type: 'linux', subsystem: 'linux', hw_type_label: 'Linux',
      ui_path: '/virtualization/power/agentstandalone?item_id=nohmc_host7',
    });
  });

  it('a platform the tables do not know gets nulls everywhere and no link', async () => {
    const odd = { item_id: 'odd-1', label: 'odd', hw_type: 'unheard', subsystem: 'thing' };
    const display = await PublicObjectDisplay.for([odd]);
    expect(display.decorate(odd)).toEqual({ ...odd, class: null, class_label: null, hw_type_label: null, subsystem_label: null, ui_path: null });
  });
});
