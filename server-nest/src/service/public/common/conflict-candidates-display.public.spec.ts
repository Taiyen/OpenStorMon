// 409 candidates carry display names and UI page like any public object row, so a client can offer the choice
const mockRepositories: Record<string, { find?: jest.Mock; findOneBy?: jest.Mock }> = {};
jest.mock('../../../config/dataSource', () => ({
  getDataSource: () => ({ getRepository: (entity: { name?: string }) => mockRepositories[entity?.name ?? ''] }),
}));
jest.mock('../../../entity/class.entity', () => ({ Class: class Class {} }));
jest.mock('../../../entity/hwType.entity', () => ({ HwType: class HwType {} }));
jest.mock('../../../entity/subsystem.entity', () => ({ Subsystem: class Subsystem {} }));
jest.mock('../../../entity/objectItem.entity', () => ({ ObjectItem: class ObjectItem {} }));
jest.mock('../../../entity/user.entity', () => ({ User: class User {} }));
jest.mock('../../acl/ACLCheck', () => ({ ACLCheck: { filterItems: async (_groups: number[], ids: string[]) => ids } }));
jest.mock('../../metrics/Definitions', () => ({
  ObjectItemToArchItem: (rows: Record<string, unknown>[]) => rows.map((row) => ({ ...row })),
  addRootParent: (items: Record<string, unknown>[]) => items,
}));

import { HttpStatus } from '@nestjs/common';
import { XormonException } from '../../../exception/xormon.exception';
import { pickUniqueVisibleByName } from './item.public.resolve';
import { PublicItemResolver } from './public-item.resolver';

const CALLER = { user_id: 1, group_ids: [5] };
const VM = { item_id: 'vm-1', label: 'app01', class: 'virtualization', hw_type: 'vmware', subsystem: 'vm' };
const VOLUME = { item_id: 'vol-1', label: 'app01', class: 'storage', hw_type: 'ds8k', subsystem: 'volume' };

function tablesRead(): number {
  return ['Class', 'HwType', 'Subsystem'].reduce((sum, name) => sum + (mockRepositories[name].find as jest.Mock).mock.calls.length, 0);
}

beforeEach(() => {
  mockRepositories.ObjectItem = { find: jest.fn() };
  mockRepositories.Class = { find: jest.fn(async () => [{ _class: 'virtualization', label: 'Server' }, { _class: 'storage', label: 'Storage' }]) };
  mockRepositories.HwType = { find: jest.fn(async () => [{ hw_type: 'vmware', label: 'VMware', class: 'virtualization' }, { hw_type: 'ds8k', label: 'IBM DS8000', class: 'storage' }]) };
  mockRepositories.Subsystem = { find: jest.fn(async () => [{ hw_type: 'vmware', subsystem: 'vm', label: 'VM' }, { hw_type: 'ds8k', subsystem: 'volume', label: 'Volume' }]) };
});

async function conflictOf(promise: Promise<unknown>): Promise<XormonException> {
  const error = await promise.then(() => null, (e) => e);
  expect(error).toBeInstanceOf(XormonException);
  return error as XormonException;
}

describe('409 candidates', () => {
  it('carry their keys as before plus display names and the UI page', async () => {
    (mockRepositories.ObjectItem.find as jest.Mock).mockResolvedValueOnce([VM, VOLUME]);

    const conflict = await conflictOf(new PublicItemResolver().resolveNames(CALLER, ['app01']));

    expect(conflict.getStatus()).toBe(HttpStatus.CONFLICT);
    expect((conflict.getResponse() as { data: unknown }).data).toEqual([
      {
        item_id: 'vm-1', label: 'app01', class: 'virtualization', hw_type: 'vmware', subsystem: 'vm', parent: null,
        class_label: 'Server', hw_type_label: 'VMware', subsystem_label: 'VM', ui_path: '/virtualization/vmware/vm?item_id=vm-1',
      },
      {
        item_id: 'vol-1', label: 'app01', class: 'storage', hw_type: 'ds8k', subsystem: 'volume', parent: null,
        class_label: 'Storage', hw_type_label: 'IBM DS8000', subsystem_label: 'Volume', ui_path: '/storage/type/ds8k/volume?item_id=vol-1',
      },
    ]);
    expect(tablesRead()).toBe(3);
  });

  it('counterexample: one match is the item, and no display table is read', async () => {
    (mockRepositories.ObjectItem.find as jest.Mock).mockResolvedValueOnce([VM]);
    expect(await new PublicItemResolver().resolveNames(CALLER, ['app01'])).toEqual([VM]);
    expect(tablesRead()).toBe(0);
  });

  it('the pure pick keeps its candidates as they were when nobody adds display names', () => {
    const conflict = (() => {
      try {
        pickUniqueVisibleByName([VM, VOLUME], 'app01');
      } catch (error) {
        return error as XormonException;
      }
      throw new Error('expected a conflict');
    })();
    expect((conflict.getResponse() as { data: Record<string, unknown>[] }).data[0]).toEqual({
      item_id: 'vm-1', label: 'app01', class: 'virtualization', hw_type: 'vmware', subsystem: 'vm', parent: null,
    });
  });
});
