const mockRepositories: Record<string, { find: jest.Mock }> = {};
jest.mock('../../../config/dataSource', () => ({
  getDataSource: () => ({ getRepository: (entity: { name?: string }) => mockRepositories[entity?.name ?? ''] }),
}));
jest.mock('../../../entity/class.entity', () => ({ Class: class Class {} }));
jest.mock('../../../entity/hwType.entity', () => ({ HwType: class HwType {} }));
jest.mock('../../../entity/subsystem.entity', () => ({ Subsystem: class Subsystem {} }));
jest.mock('../../../entity/objectItem.entity', () => ({ ObjectItem: class ObjectItem {} }));
jest.mock('../../../entity/user.entity', () => ({ User: class User {} }));
jest.mock('../../acl/ACLCheck', () => ({ ACLCheck: { filterItems: jest.fn() } }));

import { ACLCheck } from '../../acl/ACLCheck';
import { topologyRowIds, topologyWithNodes } from './topology-nodes.public';

const filterItems = ACLCheck.filterItems as jest.Mock;

const ROWS = [
  { 'VM': 'app01', 'VM ID': 'vm-1', 'ESXi': 'esxi-01', 'ESXi ID': 'esxi-1', 'Datastore': 'ds1', 'Datastore ID': 'hidden' },
  { 'VM': 'app02', 'VM ID': 'vm-2', 'ESXi': 'esxi-01', 'ESXi ID': 'esxi-1', 'Datastore': '', 'Datastore ID': '' },
];

function tablesRead(): number {
  return Object.values(mockRepositories).reduce((sum, repository) => sum + repository.find.mock.calls.length, 0);
}

beforeEach(() => {
  filterItems.mockReset();
  filterItems.mockImplementation(async (_groups: number[], ids: string[]) => ids.filter((id) => id !== 'hidden'));
  mockRepositories.ObjectItem = {
    find: jest.fn(async () => [
      { item_id: 'vm-1', label: 'app01', hw_type: 'vmware', subsystem: 'vm' },
      { item_id: 'vm-2', label: 'app02', hw_type: 'vmware', subsystem: 'vm' },
      { item_id: 'esxi-1', label: 'esxi-01', hw_type: 'vmware', subsystem: 'esxi' },
    ]),
  };
  mockRepositories.Class = { find: jest.fn(async () => [{ _class: 'virtualization', label: 'Server' }]) };
  mockRepositories.HwType = { find: jest.fn(async () => [{ hw_type: 'vmware', label: 'VMware', class: 'virtualization' }]) };
  mockRepositories.Subsystem = { find: jest.fn(async () => [{ hw_type: 'vmware', subsystem: 'vm', label: 'VM' }, { hw_type: 'vmware', subsystem: 'esxi', label: 'ESXi' }]) };
});

describe('topology with nodes', () => {
  it('keeps the rows as they were and describes every visible object they name, once', async () => {
    const rows = JSON.parse(JSON.stringify(ROWS));

    const answer = await topologyWithNodes(rows, [5]);

    expect(answer.rows).toEqual(ROWS);
    expect(Object.keys(answer.nodes).sort()).toEqual(['esxi-1', 'vm-1', 'vm-2']);
    expect(answer.nodes['esxi-1']).toEqual({
      item_id: 'esxi-1', label: 'esxi-01', hw_type: 'vmware', subsystem: 'esxi',
      class: 'virtualization', class_label: 'Server', hw_type_label: 'VMware', subsystem_label: 'ESXi',
      ui_path: '/virtualization/vmware/esxi-cpu?item_id=esxi-1',
    });
    expect(filterItems).toHaveBeenCalledWith([5], ['vm-1', 'esxi-1', 'hidden', 'vm-2']);
  });

  it('an object the caller may not see gets no node, and its id stays in its row as before', async () => {
    const answer = await topologyWithNodes(JSON.parse(JSON.stringify(ROWS)), [5]);
    expect(answer.nodes).not.toHaveProperty('hidden');
    expect(answer.rows[0]['Datastore ID']).toBe('hidden');
  });

  it('counterexample: rows without id columns have no nodes, and nothing is read', async () => {
    const answer = await topologyWithNodes([{ VM: 'app01', ESXi: 'esxi-01' }], [5]);
    expect(answer).toEqual({ rows: [{ VM: 'app01', ESXi: 'esxi-01' }], nodes: {} });
    expect(filterItems).not.toHaveBeenCalled();
    expect(tablesRead()).toBe(0);
  });

  it('the ids are read the way the row filter reads them: "<column> ID" and item_id columns only', () => {
    expect(topologyRowIds([{ 'VM': 'vm-name-not-an-id', 'VM ID': 'vm-1', item_id: 'x-1', 'IDs': 'not-this' }])).toEqual(['vm-1', 'x-1']);
  });

  it('an export that is not a JSON array is refused, not described', async () => {
    await expect(topologyWithNodes('VM;ESXi\napp01;esxi-01', [5])).rejects.toThrow(TypeError);
  });
});
