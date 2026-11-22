import { withVisibleRootParents } from './root-parent';

jest.mock('../../acl/ACLCheck', () => ({
  ACLCheck: { filterItems: jest.fn(async (_groups: number[], ids: string[]) => ids.filter((id) => id !== 'vc-hidden')) },
}));

const caller = { user_id: 7, group_ids: [3] } as any;
const parent = (item_id: string) => ({ item_id, label: item_id, hw_type: 'vmware', subsystem: 'vcenter' });

describe('withVisibleRootParents', () => {
  it('drops a root parent the caller may not see and keeps the others', async () => {
    const rows = [
      { item_id: 'vm-1', root_parent: parent('vc-shown') },
      { item_id: 'vm-2', root_parent: parent('vc-hidden') },
      { item_id: 'vm-3', root_parent: null },
    ];
    expect(await withVisibleRootParents(caller, rows)).toEqual([
      { item_id: 'vm-1', root_parent: parent('vc-shown') },
      { item_id: 'vm-2', root_parent: null },
      { item_id: 'vm-3', root_parent: null },
    ]);
  });

  it('reads nothing when no row has a root parent', async () => {
    const { ACLCheck } = jest.requireMock('../../acl/ACLCheck');
    ACLCheck.filterItems.mockClear();
    expect(await withVisibleRootParents(caller, [{ item_id: 'vm-3', root_parent: null }])).toHaveLength(1);
    expect(ACLCheck.filterItems).not.toHaveBeenCalled();
  });
});
